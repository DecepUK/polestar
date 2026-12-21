'use strict';
// Regression pins for PR C:
// - Explicit `preview = true` on coarse sketches (dashed in RouteLines, skipped by GroundTrail,
//   replaced by live walk once checked search finishes).
// - Verified upcoming-leg XYZ walk promotion across zone/leg transitions with policy, floor,
//   freshness, and dry-sight validation.
// - Bounded 2-slot background route-ahead tile warmup (Path.WarmTile / Path.CancelWarmup)
//   that skips loaded/missing tiles, never disturbs foreground Path.Prefetch, and pauses in combat.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon, tocFiles } = require('./helpers/lua');

test('coarse sketches carry preview=true (dashed in RouteLines, skipped in GroundTrail) until checked walk lands', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: [
			'Polestar',
			{ name: 'Polestar_GroundTrail', files: ['Looks.lua', 'Math.lua', 'Terrain.lua'] },
		],
		login: true,
		script: `
local w, N, R = stub.world, Polestar.Nav, Polestar.RouteLines
local Trail = Polestar.WorldTrail.Trail

w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 200, right = -200, top = 200, bottom = -200 })
Polestar.Set("nav.navRouting", true)
Polestar.Set("nav.travel", false)
Polestar.Set("nav.routeLines", true)
Polestar.Set("nav.minimapPins", true)
Polestar.Set("nav.minimapRoute", true)
Polestar.Set("nav.drawIn", false)

local pendingFind
N.Path = {
	Available = function() return true end,
	Resident = function() return true end,
	Find = function(_, _, _, done)
		pendingFind = done
		return { held = true }
	end,
	FindCoarse = function(_, _, _, done)
		done({
			{ x = 0, y = 0 },
			{ x = 40, y = 10 },
			{ x = 80, y = 0 },
		}, 85, { coarse = true })
		return { done = true }
	end,
	Cancel = function() end,
}

local function moveWorld(wx, wy)
	local x, y = Polestar.Compat.WorldToMap(0, wx, wy, 1429)
	w.moveTo(1429, x, y, 0)
end

moveWorld(0, 0)
local gx, gy = Polestar.Compat.WorldToMap(0, 80, 0, 1429)
N.SetTarget(1429, gx, gy, "Across Forest")
stub.advance(0.1)
N.Sample()

local geomPreview = N.GetRouteGeometry()
local legPreview = geomPreview and geomPreview.legs and geomPreview.legs[1]
Polestar.Fire("NAV_ROUTE_GEOMETRY")
local rlPreview = R.GetPaths()[1]
local gtPreview = Trail.BuildPaths(geomPreview, false)

-- Now complete the checked walk.
assert(pendingFind, "Find callback captured")
pendingFind({
	{ x = 0, y = 0, z = 0 },
	{ x = 40, y = 2, z = 0 },
	{ x = 80, y = 0, z = 0 },
}, 80, { walkChecked = true, yards = 80 })
stub.advance(0.1)
N.Sample()

local geomChecked = N.GetRouteGeometry()
local legChecked = geomChecked and geomChecked.legs and geomChecked.legs[1]
Polestar.Fire("NAV_ROUTE_GEOMETRY")
local rlChecked = R.GetPaths()[1]
local gtChecked = Trail.BuildPaths(geomChecked, false)

emit({
	previewPts = legPreview and #legPreview.pts or 0,
	previewFlag = legPreview and legPreview.preview or false,
	previewGuess = rlPreview and rlPreview.guess or false,
	previewTrailCount = #gtPreview,
	checkedFlag = legChecked and legChecked.preview or false,
	checkedLive = legChecked and legChecked.walkLive or false,
	checkedGuess = rlChecked and rlChecked.guess or false,
	checkedTrailCount = #gtChecked,
})`,
	}).emitted;

	assert.equal(out.previewPts, 3, 'coarse sketch keeps >= 3 points in GetRouteGeometry');
	assert.equal(out.previewFlag, true, 'coarse sketch leg exports preview = true');
	assert.equal(out.previewGuess, true, 'RouteLines marks preview sketch as guess (dashed/faded)');
	assert.equal(out.previewTrailCount, 0, 'GroundTrail skips provisional preview sketches');
	assert.equal(out.checkedFlag, false, 'checked walk clears preview flag');
	assert.equal(out.checkedLive, true, 'checked walk sets walkLive');
	assert.equal(out.checkedGuess, false, 'RouteLines draws checked walk solid/normal');
	assert.equal(out.checkedTrailCount, 1, 'GroundTrail builds path once checked walk lands');
});

test('verified upcoming leg walk promotes immediately across transitions and rejects mismatched sight, floor, policy, or age', () => {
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

local findCalls, drySight = 0, true
N.Path = {
	Available = function() return true end,
	Resident = function() return true end,
	FinalDrySight = function() return drySight end,
	Sight = function() return drySight end,
	Find = function(_, from, to, done)
		findCalls = findCalls + 1
		done({
			{ x = from.x, y = from.y, z = from.z or 10 },
			{ x = to.x, y = to.y, z = to.z or 10 },
		}, 100, { walkChecked = true, yards = 100 })
		return { done = true }
	end,
	Cancel = function() end,
}

local function makeCached(overrides)
	local base = {
		c = 0,
		fromX = 0, fromY = 0, fromZ = 10,
		toX = 100, toY = 0, toZ = false,
		pts = {
			{ x = 0, y = 0, z = 10 },
			{ x = 25, y = 0, z = 10 },
			{ x = 50, y = 0, z = 10 },
			{ x = 100, y = 0, z = 10 },
		},
		o = {
			waterWalking = false,
			profile = "Alliance",
			style = "balanced",
			walkLevel = 60,
		},
		at = GetTime(),
	}
	for k, v in pairs(overrides or {}) do base[k] = v end
	return base
end

w.faction = "Alliance"
w.level = 60
local origUnitPos = UnitPosition
local clientZ = 10
UnitPosition = function(unit)
	if unit ~= "player" then return origUnitPos(unit) end
	local x, y, _, c = origUnitPos(unit)
	return x, y, clientZ, c
end
local function moveWorld(wx, wy, z)
	clientZ = z
	local x, y = Polestar.Compat.WorldToMap(0, wx, wy, 1429)
	w.moveTo(1429, x, y, z)
end

-- 1) Happy path: 4 yd from cached leg start on matching floor & clear dry sight promotes with 0 Find calls.
W.Clear()
moveWorld(4, 0, 10)
W.trail.nextWalk = makeCached()
findCalls = 0
local c1, ax1 = W.Aim(0, 4, 0, 0, 100, 0)
local promotedCalls = findCalls
local consumed = W.trail.nextWalk == nil

-- 2) Blocked dry sight refuses promotion and falls back to Path.Find.
W.Clear()
drySight = false
moveWorld(6, 0, 10)
W.trail.nextWalk = makeCached()
findCalls = 0
W.Aim(0, 6, 0, 0, 100, 0)
local blockedCalls = findCalls

-- 3) Different floor (> 6.5 yd Z gap) refuses promotion.
W.Clear()
drySight = true
moveWorld(4, 0, 30)
W.trail.nextWalk = makeCached()
findCalls = 0
W.Aim(0, 4, 0, 0, 100, 0)
local diffFloorCalls = findCalls

-- 4) Policy mismatch (routeStyle changed) refuses promotion.
W.Clear()
moveWorld(4, 0, 10)
Polestar.Set("nav.routeStyle", "roads")
W.trail.nextWalk = makeCached()
findCalls = 0
W.Aim(0, 4, 0, 0, 100, 0)
local policyCalls = findCalls
Polestar.Set("nav.routeStyle", "balanced")

-- 5) Stale (> 180s) cached walk refuses promotion.
W.Clear()
moveWorld(4, 0, 10)
W.trail.nextWalk = makeCached({ at = GetTime() - 200 })
findCalls = 0
W.Aim(0, 4, 0, 0, 100, 0)
local staleCalls = findCalls

emit({
	c1 = c1,
	ax1 = ax1,
	promotedCalls = promotedCalls,
	consumed = consumed,
	blockedCalls = blockedCalls,
	diffFloorCalls = diffFloorCalls,
	policyCalls = policyCalls,
	staleCalls = staleCalls,
})`,
	}).emitted;

	assert.equal(out.c1, 0, 'promoted walk immediately returns valid aim continent');
	assert.ok(out.ax1 > 10, `promoted walk aims forward along the cached path (ax1=${out.ax1})`);
	assert.equal(out.promotedCalls, 0, 'matching upcoming walk promotes with zero Path.Find calls');
	assert.equal(out.consumed, true, 'promoted walk is consumed on adoption');
	assert.equal(out.blockedCalls, 1, 'blocked dry sight falls back to fresh Path.Find');
	assert.equal(out.diffFloorCalls, 1, 'floor mismatch falls back to fresh Path.Find');
	assert.equal(out.policyCalls, 1, 'route-style policy mismatch falls back to fresh Path.Find');
	assert.equal(out.staleCalls, 1, 'stale cached walk (> 180s) falls back to fresh Path.Find');
});

test('Path.WarmTile enforces a 2-slot background cap, skips loaded/missing tiles, preserves foreground Prefetch, and pauses in combat', () => {
	const toLua = v => JSON.stringify(v);
	const before = ['Polestar_Nav', 'Polestar_Nav_EK']
		.map(n => `stub.packs[${toLua(n)}] = {${tocFiles(n).map(toLua).join(',')}}`)
		.join('\n');

	const [out] = runAddon({
		stubs: ['stub_encoding.lua', 'stub_packs.lua'],
		before,
		addons: ['Polestar_Nav'],
		script: `
assert(C_AddOns.LoadAddOn("Polestar_Nav_EK"))
local Path = Polestar_NavEngine
local frames = {}
Path.after = function(fn) frames[#frames + 1] = fn end

-- Hold foreground Prefetch at Undercity, then queue warmups across distinct EK tiles.
local fg = Path.Prefetch(0, 1575, 240)
assert(fg and fg.prefetch and not fg.background, "foreground Prefetch queued")

-- Same tile as foreground Prefetch returns the foreground job (no duplicate).
local sameAsFg = Path.WarmTile(0, 1575, 240)

-- Queue 3 distinct distant EK tiles (Elwynn, Wetlands, Plaguelands): cap holds at 2.
local w1 = Path.WarmTile(0, -8900, -130)
local w1Dup = Path.WarmTile(0, -8905, -135)
local w2 = Path.WarmTile(0, -3500, -2500)
local w3 = Path.WarmTile(0, 2200, -4500)

-- Missing/out-of-bounds ocean tile returns nil in O(1) without queuing.
local missing = Path.WarmTile(0, 16000, 16000)

-- CancelWarmup cancels background warmups without cancelling foreground Prefetch.
Path.CancelWarmup()
local fgAliveAfterCancel = not fg.cancelled
local w1Cancelled = w1 and w1.cancelled or false
local w2Cancelled = w2 and w2.cancelled or false

-- Combat blocks Path.WarmTile completely.
local origCombat = InCombatLockdown
InCombatLockdown = function() return true end
local inCombatJob = Path.WarmTile(0, -8900, -130)
InCombatLockdown = origCombat

-- Pump foreground Prefetch to completion, then verify loaded tile skips WarmTile.
while #frames > 0 do table.remove(frames, 1)() end
local loadedSkip = Path.WarmTile(0, 1575, 240)

emit({
	sameAsFg = sameAsFg == fg,
	w1Queued = w1 ~= nil and w1.background == true and w1.warmup == true,
	w1Dedup = w1Dup == w1,
	w2Queued = w2 ~= nil and w2.background == true and w2.warmup == true,
	w3Capped = w3 == nil,
	missingSkipped = missing == nil,
	fgAliveAfterCancel = fgAliveAfterCancel,
	w1Cancelled = w1Cancelled,
	w2Cancelled = w2Cancelled,
	inCombatSkipped = inCombatJob == nil,
	loadedSkip = loadedSkip == nil,
})`,
	}).emitted;

	assert.equal(out.sameAsFg, true, 'WarmTile reuses active foreground Prefetch for the same tile');
	assert.equal(out.w1Queued, true, 'first background warmup queues with background=true, warmup=true');
	assert.equal(out.w1Dedup, true, 'repeated WarmTile on same tile deduplicates');
	assert.equal(out.w2Queued, true, 'second distinct tile queues within 2-slot cap');
	assert.equal(out.w3Capped, true, 'third simultaneous tile respects strict 2-slot cap');
	assert.equal(out.missingSkipped, true, 'missing/absent chunk tile is skipped in O(1)');
	assert.equal(out.fgAliveAfterCancel, true, 'CancelWarmup never cancels foreground demand Prefetch');
	assert.equal(out.w1Cancelled, true, 'CancelWarmup cancels first warmup slot');
	assert.equal(out.w2Cancelled, true, 'CancelWarmup cancels second warmup slot');
	assert.equal(out.inCombatSkipped, true, 'WarmTile queues nothing in combat');
	assert.equal(out.loadedSkip, true, 'already-loaded tile is skipped by WarmTile');
});

test('Walk.Aim warms upcoming tiles along confirmed active walk and pauses in combat or on taxi', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N = stub.world, Polestar.Nav
local W = N.walk

w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 500, right = -500, top = 500, bottom = -500 })
Polestar.Set("nav.navRouting", true)
Polestar.Set("nav.travel", false)

local warmed, cancelled = {}, 0
local pts = {}
for i = 0, 12 do pts[#pts + 1] = { x = i * 30, y = 0, z = 10 } end

N.Path = {
	Available = function() return true end,
	Resident = function() return true end,
	WarmTile = function(c, x, y)
		warmed[#warmed + 1] = { c = c, x = x, y = y }
		return { warmup = true }
	end,
	CancelWarmup = function() cancelled = cancelled + 1 end,
	Find = function(_, _, _, done)
		done(pts, 360, { walkChecked = true, yards = 360 })
		return { done = true }
	end,
	Cancel = function() end,
}

local function moveWorld(wx, wy)
	local x, y = Polestar.Compat.WorldToMap(0, wx, wy, 1429)
	w.moveTo(1429, x, y, 10)
end

moveWorld(0, 0)
local gx, gy = Polestar.Compat.WorldToMap(0, 360, 0, 1429)
N.SetTarget(1429, gx, gy, "Long Road")
stub.advance(0.1)
N.Sample()
local afterFirst = #warmed

-- Moving only 5 yd (< 20 yd throttle) triggers no extra WarmTile calls.
moveWorld(5, 0)
stub.advance(0.1)
N.Sample()
local afterShortMove = #warmed

-- In combat, even a 30 yd move triggers no WarmTile calls.
stub.inCombat = true
moveWorld(35, 0)
stub.advance(0.1)
N.Sample()
local afterCombatMove = #warmed
stub.inCombat = false

-- Moving out of combat refreshes warmup ahead.
moveWorld(60, 0)
stub.advance(0.1)
N.Sample()
local afterClearMove = #warmed

-- Clearing the target cancels warmups.
N.ClearTarget()
local cancelCalls = cancelled

emit({
	afterFirst = afterFirst,
	afterShortMove = afterShortMove,
	afterCombatMove = afterCombatMove,
	afterClearMove = afterClearMove,
	cancelCalls = cancelCalls,
})`,
	}).emitted;

	assert.ok(out.afterFirst > 0, `confirmed active walk queues route-ahead tile warmup (${out.afterFirst})`);
	assert.equal(out.afterShortMove, out.afterFirst, 'short move (< 20 yd) throttles warmup scans');
	assert.equal(out.afterCombatMove, out.afterShortMove, 'combat pauses route-ahead tile warmup');
	assert.ok(out.afterClearMove > out.afterCombatMove, 'leaving combat and advancing refreshes warmup');
	assert.ok(out.cancelCalls >= 1, 'clearing target calls Path.CancelWarmup');
});
