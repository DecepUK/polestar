'use strict';
// Regression tests for walking-router (Polestar_Nav/PathJobs) idle & live-questing churn:
//   1. Arrow stillness fast path keeps Walk's floor freshness and guiding cluster alive on 1 s ticks
//      (no 2 s ReleaseSurfaces eviction/re-prefetch loop, no Walk.Floor nil-flip triggering extra FindMany
//      batches when a measure finishes while standing still), while hidden/arrived/taxi states still release.
//   2. Travel.PlanRoute filters p.places on zone-covered continents to zones Dijkstra can actually walk
//      into the target from, skipping closed-border cross-mountain places (e.g. Thunder Bluff from Desolace).
//   3. PathJobs only queues FindMany job.progress callbacks when batch state actually changes (preserving
//      bgBudget and avoiding per-slice foreground notify coroutines) and defers heavy notify callbacks to
//      the next frame when a search slice has already spent >= Path.sliceMin.
//   4. PathGrid blob() / block() check Path.Checkpoint() around zlib decompression so a single coroutine
//      slice yields instead of chaining multiple decompressions past its frame budget.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { runAddon, tocFiles } = require('./helpers/lua');

function navCoreFiles() {
	return tocFiles('Polestar_Nav').filter((f) => /Routing\/(?:Costs|PathGrid|Path|PathJobs)\.lua$/.test(f) || /API\.lua$/.test(f));
}

function luaQuote(buf) {
	return '"' + buf.toString('latin1').replace(/[\x00-\x1f"\\\x7f-\xff]/g, (c) => '\\' + String(c.charCodeAt(0)).padStart(3, '0')) + '"';
}

test('Standing still in Desolace keeps floor & cluster fresh and avoids FindMany / ReleaseSurfaces churn', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local P, Nav, Walk, T = Polestar, Polestar.Nav, Polestar.Nav.walk, Polestar.Nav.travel
local w = stub.world
w.faction, w.race, w.raceName, w.level = "Horde", "Orc", "Orc", 32
local b = (P.MapFrames and P.MapFrames.era and P.MapFrames.era[1443]) or { left = 3745.8, right = -750, top = 429.2, bottom = -2568.8 }
w.addMap(1443, { name = "Desolace", c = 1, left = b.left, right = b.right, top = b.top, bottom = b.bottom })
-- Heightless UnitPosition (z = 0), so Walk tracks the player's floor from SurfacesAt.
w.moveTo(1443, 75.7, 26.6, 0)

local decoded = true
local findN, manyN, releaseN, surfNilN, routeN = 0, 0, 0, 0, 0
P.On("ROUTE_CHANGED", function() routeN = routeN + 1 end)

Nav.Path = {
	Available = function() return true end,
	Resident = function() return true end,
	SurfacesAt = function(c, x, y, out)
		if not decoded then
			surfNilN = surfNilN + 1
			P.After(0.1, function() decoded = true end)
			return nil
		end
		out[1], out[-1] = 160, 0
		return 1
	end,
	ReleaseSurfaces = function()
		releaseN = releaseN + 1
		decoded = false
	end,
	Find = function(c, from, to, cb)
		findN = findN + 1
		local job = {}
		P.After(0.15, function()
			if job.cancelled then return end
			cb({ { x = from.x, y = from.y, z = 160 }, { x = to.x, y = to.y, z = 112 } }, 1500, { yards = 1500, walkChecked = true })
		end)
		return job
	end,
	FindCoarse = function(c, from, to, cb)
		local job = {}
		P.After(0.05, function() if not job.cancelled then cb(nil, "cluster", {}) end end)
		return job
	end,
	FindMany = function(c, from, pts, cb)
		manyN = manyN + 1
		local job = {}
		-- Takes > FRESH (2s) so the player is standing still for >2s before the batch settles.
		P.After(2.5, function()
			if job.cancelled then return end
			local costs, yards = {}, {}
			for i, q in ipairs(pts) do
				if q.bound or #pts == 1 then costs[i], yards[i] = 1500, 1500 end
			end
			cb(costs, nil, { yards = yards, walkChecked = true, pruned = #pts > 1 or nil })
		end)
		return job
	end,
	Cancel = function(j) j.cancelled = true end,
	Wake = function() end,
}

-- Seed floor at starting spot before targeting a distant point (simulating normal gameplay after initial load).
Nav.SetTarget(1443, 52.2, 53.5, "Maurin Bonesplitter")
for _ = 1, 20 do stub.advance(0.05) end -- initial Walk.Aim reads SurfacesAt -> floorZ=160; FindMany #1 running
local pc, px, py = P.Compat.GetPlayerWorldPosition()
local floorAt1s = Walk.Floor(pc, px, py)

-- Stand completely still for 12 more seconds while FindMany settles and 1 s ticks fire.
for _ = 1, 240 do stub.advance(0.05) end
local floorWhileStill = Walk.Floor(pc, px, py)
local releaseWhileStill = releaseN
local manyAfterStill = manyN
local surfNilWhileStill = surfNilN

-- Turn camera and take a 2-yard step after standing still: cluster was not evicted so zero Prefetch churn.
w.facing = 1.5
for _ = 1, 80 do stub.advance(0.05) end
w.moveTo(1443, 75.65, 26.6, 0)
for _ = 1, 80 do stub.advance(0.05) end
local surfNilAfterStep = surfNilN
local releaseAfterStep = releaseN

-- Clearing the target stops guiding and releases the floor cluster after FRESH seconds.
Nav.ClearTarget()
for _ = 1, 80 do stub.advance(0.05) end
local releaseAfterClear = releaseN

emit({
	floorAt1s = floorAt1s,
	floorWhileStill = floorWhileStill,
	releaseWhileStill = releaseWhileStill,
	manyAfterStill = manyAfterStill,
	surfNilWhileStill = surfNilWhileStill,
	surfNilAfterStep = surfNilAfterStep,
	releaseAfterStep = releaseAfterStep,
	releaseAfterClear = releaseAfterClear,
})`,
	}).emitted;

	assert.equal(out.floorAt1s, 160, 'floor is tracked from SurfacesAt');
	assert.equal(out.floorWhileStill, 160, 'Walk.Floor stays fresh while standing still with active guiding arrow');
	assert.equal(out.releaseWhileStill, 0, 'standing still in guiding mode does not evict the floor cluster');
	assert.equal(out.manyAfterStill, 2, 'batch settles without floorless re-measure loop (initial nil + 1 settled floor)');
	assert.equal(out.surfNilWhileStill, 0, 'no SurfacesAt cache misses while standing still');
	assert.equal(out.surfNilAfterStep, 0, 'turning camera and stepping after stillness hits the kept cluster');
	assert.equal(out.releaseAfterStep, 0, 'still zero spurious cluster evictions after stepping and stopping');
	assert.ok(out.releaseAfterClear >= 1, 'clearing the target still releases the floor cluster after FRESH seconds');
});

test('Travel.PlanRoute filters Walk.Measure places on zone-covered continents to zones that can walk to the target', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local P, Nav, Walk, T = Polestar, Polestar.Nav, Polestar.Nav.walk, Polestar.Nav.travel
local w = stub.world
w.faction, w.race, w.raceName, w.level = "Horde", "Orc", "Orc", 32
local b = (P.MapFrames and P.MapFrames.era and P.MapFrames.era[1443]) or { left = 3745.8, right = -750, top = 429.2, bottom = -2568.8 }
w.addMap(1443, { name = "Desolace", c = 1, left = b.left, right = b.right, top = b.top, bottom = b.bottom })
w.moveTo(1443, 75.7, 26.6, 0)

local captured
Walk.Measure = function(c, x, y, water, places, goalZ)
	captured = { count = #places, badZones = {}, playerPresent = false }
	for _, p in ipairs(places) do
		if p.start then
			captured.playerPresent = true
		else
			-- Pass target map hint 1443 so Desolace border crossing ends resolve to Desolace,
			-- while closed-border foreign zones (e.g. Thunder Bluff 1456, Mulgore 1412, Stonetalon 1442)
			-- resolve to their own zone.
			local z = T.ZoneOf(1443, c, p.wx, p.wy)
			if z ~= nil and z ~= 1443 then
				captured.badZones[tostring(z)] = (captured.badZones[tostring(z)] or 0) + 1
			end
		end
	end
	return false
end

Nav.SetTarget(1443, 52.2, 53.5, "Maurin Bonesplitter")
emit(captured)`,
	}).emitted;

	assert.equal(out.playerPresent, true, 'player start vertex is still included in Walk.Measure places');
	assert.ok(out.count > 1 && out.count <= 10, `only Desolace-reachable places collected for Walk.Measure (got ${out.count})`);
	assert.deepEqual(out.badZones, {}, 'no closed-border foreign-zone places (e.g. Thunder Bluff 1456) leak into Desolace Walk.Measure');
});

test('PathJobs skips unchanged FindMany progress notifies (keeping bgBudget) and defers notify after spent slices', () => {
	const [out] = runAddon({
		addons: [{ name: 'Polestar_Nav', files: navCoreFiles() }],
		login: false,
		script: `
local Path = Polestar_NavEngine
local fake = 0
Path.clock = function() return fake end
local frames = {}
Path.after = function(fn) frames[#frames + 1] = fn end

local function findUp(fn, want)
	for i = 1, 20 do
		local k, v = debug.getupvalue(fn, i)
		if not k then break end
		if k == want then return i, v end
	end
end
local _, enqueueFn = findUp(Path.Find, "enqueue")
local startIdx = findUp(enqueueFn, "start")
debug.setupvalue(enqueueFn, startIdx, function(job)
	if job.notify then
		job.notify(job.points, job.cost, job.owner)
		return
	end
	if job.targets then
		-- 5 slices of work; only slice 3 settles a target (bumping revision).
		for step = 1, 5 do
			fake = fake + 1.6
			if step == 3 then
				job.costs[1] = 100
				job.valid = true
				job.revision = job.revision + 1
			end
			if step < 5 then coroutine.yield() end
		end
		return job.costs, nil
	end
	-- Foreground Find spending 2.8 ms before returning.
	fake = fake + 2.8
	return { { x = 0, y = 0 }, { x = 10, y = 0 } }, 10
end)

local progressCalls, doneCalls = 0, 0
local lastSlices = {}
Path.FindMany(1, { x = 0, y = 0 }, { { x = 10, y = 0 }, { x = 20, y = 0 } }, function()
	doneCalls = doneCalls + 1
end, { walkLevel = 32 }, true, function()
	progressCalls = progressCalls + 1
end)

for _ = 1, 20 do
	if #frames == 0 then break end
	table.remove(frames, 1)()
	lastSlices[#lastSlices + 1] = Path.lastSlice
	fake = fake + 16.67 -- 60 fps frame interval
end

-- Now test notify deferral after a 2.8 ms foreground search slice.
local findDoneAtFrame, frameNo = nil, 0
Path.Find(1, { x = 0, y = 0 }, { x = 10, y = 0 }, function()
	findDoneAtFrame = frameNo
end)
for _ = 1, 5 do
	if #frames == 0 then break end
	frameNo = frameNo + 1
	table.remove(frames, 1)()
	fake = fake + 16.67
end

emit({
	progressCalls = progressCalls,
	doneCalls = doneCalls,
	lastSlices = lastSlices,
	bgBudget = Path.bgBudget,
	findDoneAtFrame = findDoneAtFrame,
})`,
	}).emitted;

	assert.equal(out.progressCalls, 1, 'progress callback fires only on the slice where batch state changed (not all 4 yield slices)');
	assert.equal(out.doneCalls, 1, 'FindMany completion callback still fires once');
	assert.ok(out.lastSlices[0] <= out.bgBudget + 0.01, `first FindMany slice uses bgBudget (${out.lastSlices[0]} <= ${out.bgBudget})`);
	assert.ok(out.lastSlices[1] <= out.bgBudget + 0.01, `second unchanged FindMany slice stays at bgBudget (${out.lastSlices[1]} <= ${out.bgBudget})`);
	assert.equal(out.findDoneAtFrame, 2, 'completion notify after a 2.8 ms search slice defers cleanly to the next frame');
});

test('PathGrid blob() checks Path.Checkpoint() around zlib decompression inside coroutine slices', () => {
	// Build a minimal 16-entry nativeTerrain page blob (two distinct pages) so blob() decompresses twice.
	const pageBuf = Buffer.alloc(32); // 16 zero offsets -> returns nil after decompressing
	const z1 = zlib.deflateSync(pageBuf);
	const z2 = zlib.deflateSync(Buffer.concat([pageBuf, Buffer.alloc(4)]));

	const [out] = runAddon({
		stubs: ['stub_encoding.lua'],
		addons: [{ name: 'Polestar_Nav', files: navCoreFiles() }],
		login: false,
		script: `
local Path = Polestar_NavEngine
local fake = 0
Path.clock = function() return fake end
local origDecomp = C_EncodingUtil.DecompressString
local decompsInSlice, maxDecompsPerSlice, slices = 0, 0, 0
C_EncodingUtil.DecompressString = function(...)
	decompsInSlice = decompsInSlice + 1
	fake = fake + 2.0 -- each decompression spends 2 ms
	return origDecomp(...)
end

PolestarPathData = PolestarPathData or {}
PolestarPathData[996] = {
	nativeTerrain = {
		directory = true,
		[0] = ${luaQuote(z1)},
		[1] = ${luaQuote(z2)},
	},
}

-- Run two nativeGround reads across two different compressed pages inside a coroutine with a 1.5 ms deadline.
local frames = {}
Path.after = function(fn) frames[#frames + 1] = fn end
local function findUp(fn, want)
	for i = 1, 20 do
		local k, v = debug.getupvalue(fn, i)
		if not k then break end
		if k == want then return i, v end
	end
end
local _, enqueueFn = findUp(Path.Find, "enqueue")
local startIdx = findUp(enqueueFn, "start")
local _, nsGrid = findUp(Path.Checkpoint, "deadline")
-- Call PathGrid's ns.nativeGround via a tiny Find coroutine (PathSearch.start replaced).
local nativeGround
-- Locate nativeGround from Path.lua's ns via Path.FindSync's upvalue chain or trigger via provenGround.
local done = false
local _, searchTable = findUp(Path.Find, "enqueue")
-- Actually invoke Path.FindCost which runs start(job) in PathJobs with active deadline!
local realStart
_, realStart = findUp(enqueueFn, "start")
-- Grab ns.nativeGround through Path.FinalDrySight (which calls ns.nativeTerrainWalk -> nativePage -> blob).
debug.setupvalue(enqueueFn, startIdx, function(job)
	if job.notify then job.notify(job.points, job.cost, job.owner); return end
	-- Two distinct chunk keys: key 0 (r=0,c=0) and key 1 (r=0,c=4).
	local unit = 100 / 3
	local x0, y0 = (512 - 0.5) * unit, (512 - 0.5) * unit
	local x1, y1 = (512 - 0.5) * unit, (512 - 4.5) * unit
	Path.FinalDrySight(996, x0, y0, 10, x0 + 1, y0, 10)
	Path.FinalDrySight(996, x1, y1, 10, x1 + 1, y1, 10)
	done = true
	return nil, "ok"
end)
Path.budget = 1.5
Path.Find(996, { x = 0, y = 0 }, { x = 1, y = 1 }, function() end)
for _ = 1, 10 do
	if #frames == 0 then break end
	decompsInSlice = 0
	table.remove(frames, 1)()
	slices = slices + 1
	if decompsInSlice > maxDecompsPerSlice then maxDecompsPerSlice = decompsInSlice end
	fake = fake + 16.67
end
emit({ done = done, slices = slices, maxDecompsPerSlice = maxDecompsPerSlice })`,
	}).emitted;

	assert.equal(out.done, true, 'coroutine completed both compressed page reads');
	assert.equal(out.maxDecompsPerSlice, 1, 'Path.Checkpoint() yields after one 2 ms decompression instead of running both in one slice');
	assert.ok(out.slices >= 2, `decompression split across multiple slices (slices=${out.slices})`);
});
