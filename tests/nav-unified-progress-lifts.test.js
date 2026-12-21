'use strict';
// Regression pins for unified live walk progress across Arrow, RouteLines,
// RouteSparkle and GroundTrail, and deck-aware lift boarding / exit handling.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('Walk.LiveProgress keeps Arrow, Minimap, Sparkles and GroundTrail on the active stacked ramp with zero per-call allocation', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua', 'stub_alloc.lua'],
		addons: [
			'Polestar',
			{
				name: 'Polestar_GroundTrail',
				files: ['Looks.lua', 'Math.lua', 'Terrain.lua'],
			},
		],
		login: true,
		script: `
local w, N, R, A = stub.world, Polestar.Nav, Polestar.RouteLines, stub.alloc
local W, F = N.walk, N.follow
local Trail = Polestar.WorldTrail.Trail
local Sparkle = Polestar.RouteSparkle

w.addMap(1458, { name = "Undercity", c = 0, left = 200, right = -200, top = 200, bottom = -200 })
Polestar.Set("nav.navRouting", true)
Polestar.Set("nav.travel", false)
Polestar.Set("nav.routeLines", true)
Polestar.Set("nav.minimapPins", true)
Polestar.Set("nav.minimapRoute", true)
Polestar.Set("nav.lineStyle", "line")
Polestar.Set("nav.drawIn", false)
Polestar.Set("nav.walkedFade", true)

-- Stacked ramp: lower run x=0..40 at y=0, z=0; turn at x=40..44; upper return x=40..0 at y=1.5, z=12.
local ramp = {
	{ x = 0, y = 0, z = 0 },
	{ x = 20, y = 0, z = 0 },
	{ x = 40, y = 0, z = 0 },
	{ x = 44, y = 0.75, z = 6 },
	{ x = 40, y = 1.5, z = 12 },
	{ x = 20, y = 1.5, z = 12 },
	{ x = 0, y = 1.5, z = 12 },
}

N.Path = {
	Available = function() return true end,
	Resident = function() return true end,
	Find = function(_, _, _, done)
		done(ramp, 88, { walkChecked = true, yards = 88 })
		return { done = true }
	end,
	Cancel = function() end,
}

local function moveWorld(wx, wy, z)
	local x, y = Polestar.Compat.WorldToMap(0, wx, wy, 1458)
	w.moveTo(1458, x, y, z or 0)
end

moveWorld(10, 0, 0)
local gx, gy = Polestar.Compat.WorldToMap(0, 0, 1.5, 1458)
N.SetTarget(1458, gx, gy, "Upper Ramp Goal")
stub.advance(0.1)
N.Sample()

-- Step laterally at x=20 to y=1.35: in 2D XY we are 0.15 yd from the upper return ramp (y=1.5)
-- and 1.35 yd from the lower ramp (y=0), while still on the lower ramp.
moveWorld(20, 1.35, 0)
stub.advance(0.1)
local state, _, _, dn, dw = N.Sample()
local p1 = W.LiveProgress()
local p2 = W.LiveProgress()
local _, allocKB = A.measure(function()
	for _ = 1, 200 do W.LiveProgress() end
end)

local geom = N.GetRouteGeometry()
local leg = geom and geom.legs and geom.legs[1]
local gtPaths = Trail.BuildPaths(geom, false)
local gtSmooth = gtPaths[1] and Trail.Smooth(gtPaths[1], 2)
local gtAlong = gtSmooth and Trail.NearestLocal(gtSmooth, 20, 1.35, p1.along, 15)
local gtGlobal = gtSmooth and Trail.Nearest(gtSmooth, 0, 20, 1.35)

-- Verify minimap strokes use the lower-ramp segment (not jumping to the upper return run).
local origMM = Polestar.RouteStrokes.Minimap
local capturedFromIdx, capturedLeadX, capturedLeadY
Polestar.RouteStrokes.Minimap = function(buf, paths, view)
	capturedFromIdx = view.fromIndex
	capturedLeadX, capturedLeadY = view.leadX, view.leadY
	return origMM(buf, paths, view)
end
Polestar.Fire("NAV_ROUTE_GEOMETRY")
stub.advance(0.1)
Polestar.RouteStrokes.Minimap = origMM

-- Verify sparkle mode uses LiveProgress along (lower ramp ~20 yd, not return run ~64 yd).
local origEmit = Sparkle.Emit
local capturedSparkleFrom
Sparkle.Emit = function(run, from, ...)
	capturedSparkleFrom = from
	return origEmit(run, from, ...)
end
Polestar.Set("nav.lineStyle", "sparkle")
stub.advance(0.1)
Sparkle.Emit = origEmit

-- Verify dynamic walks keep Walk.WorldTrail() == nil (baked-only contract).
local bakedSnap = W.WorldTrail()

-- Verify stale progress (> FRESH) returns nil.
stub.advance(3)
local staleProg = W.LiveProgress()

emit({
	body = F.BODY,
	state = state,
	arrowForwardX = dn,
	sameTable = p1 ~= nil and p1 == p2,
	allocKB = allocKB,
	progIdx = p1 and p1.idx,
	progAlong = p1 and p1.along,
	legWalkLive = leg and leg.walkLive,
	legWalkGen = leg and leg.walkGen,
	progGen = p1 and p1.generation,
	gtAlong = gtAlong,
	gtGlobal = gtGlobal,
	gtWalkLive = gtSmooth and gtSmooth.walkLive,
	mmFromIdx = capturedFromIdx,
	sparkleFrom = capturedSparkleFrom,
	bakedNil = bakedSnap == nil,
	staleNil = staleProg == nil,
})`,
	}).emitted;

	assert.equal(out.body, 24, 'Follow.BODY exported as 24');
	assert.ok(out.arrowForwardX > 0, `arrow points forward (+X) on lower ramp (dn=${out.arrowForwardX})`);
	assert.equal(out.sameTable, true, 'Walk.LiveProgress reuses one table');
	assert.ok(out.allocKB < 1, `Walk.LiveProgress allocates zero per call (${out.allocKB} KB over 200 calls)`);
	assert.equal(out.legWalkLive, true, 'live walk geometry carries walkLive');
	assert.equal(out.legWalkGen, out.progGen, 'geometry walkGen matches LiveProgress generation');
	assert.ok(out.progIdx <= 3, `follower stays on lower ramp segment (idx=${out.progIdx})`);
	assert.ok(out.progAlong >= 15 && out.progAlong <= 25, `follower along stays on lower ramp (${out.progAlong})`);
	assert.ok(out.mmFromIdx <= 3, `minimap stays on lower ramp instead of jumping to return run (fromIndex=${out.mmFromIdx})`);
	assert.ok(out.sparkleFrom >= 15 && out.sparkleFrom <= 25, `sparkle progress stays on lower ramp (${out.sparkleFrom})`);
	assert.equal(out.gtWalkLive, true, 'Trail.Smooth preserves walkLive metadata');
	assert.ok(out.gtGlobal > 50, `sanity: unguided 2D Nearest would jump to return run (${out.gtGlobal})`);
	assert.ok(out.gtAlong >= 15 && out.gtAlong <= 25, `GroundTrail local projection stays on lower ramp (${out.gtAlong})`);
	assert.equal(out.bakedNil, true, 'Walk.WorldTrail stays nil on dynamic walks');
	assert.equal(out.staleNil, true, 'Walk.LiveProgress returns nil once stale');
});

test('Parallel lane lead shares shifted aim with RouteLines and RouteStrokes without pulling sideways to the line', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N = stub.world, Polestar.Nav
local W = N.walk

w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 200, right = -200, top = 200, bottom = -200 })
Polestar.Set("nav.navRouting", true)
Polestar.Set("nav.travel", false)
Polestar.Set("nav.routeLines", true)
Polestar.Set("nav.minimapPins", true)
Polestar.Set("nav.minimapRoute", true)
Polestar.Set("nav.lineStyle", "dots")
Polestar.Set("nav.drawIn", false)

local road = {
	{ x = 0, y = 0, z = 0 },
	{ x = 25, y = 0, z = 0 },
	{ x = 50, y = 0, z = 0 },
	{ x = 75, y = 0, z = 0 },
	{ x = 100, y = 0, z = 0 },
	{ x = 125, y = 0, z = 0 },
}
N.Path = {
	Available = function() return true end,
	Resident = function() return true end,
	Find = function(_, _, _, done)
		done(road, 125, { walkChecked = true, yards = 125 })
		return { done = true }
	end,
	Cancel = function() end,
}

local function moveWorld(wx, wy)
	local x, y = Polestar.Compat.WorldToMap(0, wx, wy, 1429)
	w.moveTo(1429, x, y, 0)
end

moveWorld(10, 12)
local gx, gy = Polestar.Compat.WorldToMap(0, 125, 0, 1429)
N.SetTarget(1429, gx, gy, "Down The Road")
stub.advance(0.1)
N.Sample()
local prog = W.LiveProgress()

local origMM = Polestar.RouteStrokes.Minimap
local cap = {}
Polestar.RouteStrokes.Minimap = function(buf, paths, view)
	cap.from = view.from
	cap.fromIndex = view.fromIndex
	cap.tailIndex = view.tailIndex
	cap.leadX = view.leadX
	cap.leadY = view.leadY
	return origMM(buf, paths, view)
end
Polestar.Fire("NAV_ROUTE_GEOMETRY")
stub.advance(0.1)
Polestar.RouteStrokes.Minimap = origMM

emit({
	parLeadX = prog and prog.parLeadX,
	parLeadY = prog and prog.parLeadY,
	parNext = prog and prog.parNext,
	cap = cap,
})`,
	}).emitted;

	assert.ok(out.parLeadX > 30, `parallel lead projects forward along the road (parLeadX=${out.parLeadX})`);
	assert.ok(Math.abs(out.parLeadY - 12) < 1, `parallel lead preserves player lateral offset (parLeadY=${out.parLeadY})`);
	assert.equal(out.cap.from, true);
	assert.equal(out.cap.leadX, out.parLeadX, 'minimap receives exact parallel lead X');
	assert.equal(out.cap.leadY, out.parLeadY, 'minimap receives exact parallel lead Y');
	assert.ok(out.cap.fromIndex >= out.cap.tailIndex, 'parallel lead advances fromIndex to parNext while keeping tailIndex behind player');
});

test('Lift boarding caption blocks wrong-deck substitution without client Z, keeps hallway copy with client Z, and blocks no-height wrong-way lift exit', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N = stub.world, Polestar.Nav
local T, W = N.travel, N.walk

w.addMap(1458, { name = "Undercity", c = 0, left = 2000, right = 1000, top = 2000, bottom = 1000 })
Polestar.Set("nav.navRouting", false)
Polestar.Set("nav.travel", true)

local mockFloor = nil
W.Floor = function() return mockFloor end
W.TrackedFloor = function() return mockFloor end
W.Track = function() end
IsFalling = function() return false end

local origUnitPos = UnitPosition
local clientZ = 0
UnitPosition = function(unit)
	if unit ~= "player" then return origUnitPos(unit) end
	local x, y, _, c = origUnitPos(unit)
	return x, y, clientZ, c
end

local function moveWorld(wx, wy, z)
	clientZ = z or 0
	local x, y = Polestar.Compat.WorldToMap(0, wx, wy, 1458)
	w.moveTo(1458, x, y, clientZ)
end

-- Direct unit check of boardingRide & lift exit using Travel's active route.
local walkLeg = {
	kind = "walk",
	label = "Walk to the lift",
	from = { c = 0, wx = 1500, wy = 1240, z = -41.4 },
	to = { c = 0, wx = 1545, wy = 1240, z = -41.4 },
	radius = 8,
	seconds = 10,
}
local liftLeg = {
	kind = "lift",
	label = "Ride the elevator up",
	from = { c = 0, wx = 1545, wy = 1240, z = -41.4 },
	to = { c = 0, wx = 1545, wy = 1240, z = 55.2 },
	seconds = 20,
}
local afterLeg = {
	kind = "walk",
	label = "Follow the path out",
	from = { c = 0, wx = 1545, wy = 1240, z = 55.2 },
	to = { c = 0, wx = 1640, wy = 1240, z = 55.2 },
	seconds = 15,
}

-- Inject route via debug upvalues of Travel.CurrentLabel / Travel.Aim.
local function setUpvalue(fn, name, val)
	for i = 1, 60 do
		local k = debug.getupvalue(fn, i)
		if not k then break end
		if k == name then debug.setupvalue(fn, i, val); return true end
	end
	return false
end
assert(setUpvalue(T.CurrentLabel, "legs", { walkLeg, liftLeg, afterLeg }))
assert(setUpvalue(T.CurrentLabel, "ci", 1))

-- 1) Forever client (z=0), player 10 yd from lift on UPPER deck (Walk.Floor = 55.2): must NOT show lift ride.
moveWorld(1555, 1240, 0)
mockFloor = 55.2
local wrongDeckNoZ = T.CurrentLabel()

-- 2) Forever client (z=0), player 25 yd from lift on LOWER deck (Walk.Floor = -41.4): preserves unknownApproach.
moveWorld(1520, 1240, 0)
mockFloor = -41.4
local sameDeckNoZ = T.CurrentLabel()

-- 3) Observed client Z = -41.4, player 25 yd down hallway: keeps "Walk to the lift".
moveWorld(1520, 1240, -41.4)
mockFloor = -41.4
local hallwayWithZ = T.CurrentLabel()

-- 4) Observed client Z = -41.4, player 8 yd at boarding stop: shows "Ride the elevator up".
moveWorld(1537, 1240, -41.4)
mockFloor = -41.4
local boardingWithZ = T.CurrentLabel()

-- 5) On the lift leg without client Z (z=0), walking 35 yd BACK on departure deck (-41.4) does NOT advance.
assert(setUpvalue(T.CurrentLabel, "ci", 2))
moveWorld(1510, 1240, 0)
mockFloor = -41.4
local stateBack = T.Aim(0, 1510, 1240)
local legAfterBack = T.CurrentLeg() and T.CurrentLeg().kind

-- 6) Walking 35 yd out on destination deck (+55.2) without client Z DOES complete the lift and advance.
assert(setUpvalue(T.CurrentLabel, "ci", 2))
moveWorld(1580, 1240, 0)
mockFloor = 55.2
local stateOut = T.Aim(0, 1580, 1240)
local legAfterOut = T.CurrentLeg() and T.CurrentLeg().kind

emit({
	wrongDeckNoZ = wrongDeckNoZ,
	sameDeckNoZ = sameDeckNoZ,
	hallwayWithZ = hallwayWithZ,
	boardingWithZ = boardingWithZ,
	stateBack = stateBack,
	legAfterBack = legAfterBack,
	stateOut = stateOut,
	legAfterOut = legAfterOut,
})`,
	}).emitted;

	assert.equal(out.wrongDeckNoZ, 'Walk to the lift', 'wrong-deck Walk.Floor blocks premature lift caption when client Z is nil');
	assert.equal(out.sameDeckNoZ, 'Ride the elevator up', 'same-deck unknown-Z approach preserves standing 2D approach caption');
	assert.equal(out.hallwayWithZ, 'Walk to the lift', 'observed client Z keeps hallway walking copy 25 yd away');
	assert.equal(out.boardingWithZ, 'Ride the elevator up', 'observed client Z shows lift caption within boarding stop radius');
	assert.equal(out.stateBack, 'instruction', 'wrong-way departure-floor backtrack does not advance past lift');
	assert.equal(out.legAfterBack, 'lift', 'stays on lift leg until replan when backtracking on departure floor');
	assert.equal(out.legAfterOut, 'walk', 'walking away on the destination floor completes the lift leg');
});
