'use strict';
// `goto … nearest` in the real Engine: a "Go to an anvil" step's places are smart-target `candidates`. The arrow leads
// to the nearest of the character's faction, and arriving at any of them (the one the arrow picked or another)
// finishes the step. The compiler side: tests/dsl-goto-nearest.test.js. Real Core manifest, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');

const WORLD = `
local w = stub.world
w.addMap(1411, { name = "Durotar", c = 1, left = -1000, right = -3000, top = 0, bottom = -2000 })
w.addMap(1454, { name = "Orgrimmar", c = 1, left = -1500, right = -2000, top = 2000, bottom = 1500 })
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = -1000, right = -3000, top = -3000, bottom = -5000 })
w.race, w.raceName, w.faction, w.class, w.className = "Orc", "Orc", "Horde", "WARRIOR", "Warrior"
w.level = 20
w.moveTo(1411, 50, 50)
w.zone, w.subzone = "Durotar", "Razor Hill"
`;

// Anvils: Orgrimmar and Razor Hill (Horde), Goldshire (Alliance).
const GUIDE = `
Polestar.RegisterGuide({ id = "test/anvil", pack = "test", title = "Blacksmithing", category = "Professions", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Go to an anvil", goals = { { t = "goto", text = "Anvil", candidates = {
		{ map = 1454, x = 80, y = 23, faction = "H" },
		{ map = 1411, x = 52, y = 41, faction = "H" },
		{ map = 1429, x = 41, y = 65, faction = "A" },
	} } } },
	{ goals = { { t = "level", level = 60 } } },
} })
`;

function run(script) {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		before: WORLD,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		script: `${TEST_PACK}
${TEST_SOURCE}
${GUIDE}
E = Polestar.Engine
local w = stub.world
stub.login()
E.SetGuide("test/anvil")
stub.advance(0.6)
local function here() local wp = E.GetWaypoint(); return wp and { wp.map, wp.x, wp.y } or false end
${script}`,
	});
	return emitted[0];
}

test('the arrow takes the nearest anvil of the faction: Razor Hill for an Orc in Durotar', () => {
	const out = run('emit({ wp = here(), step = E.GetStepIndex() })');
	assert.deepEqual(out.wp, [1411, 52, 41]);
	assert.equal(out.step, 1);
});

test('arriving at any of the places finishes the step, the one the arrow picked or another', () => {
	const picked = run(`
w.moveTo(1411, 52, 41); stub.advance(1.2)
emit({ step = E.GetStepIndex() })`);
	assert.equal(picked.step, 2, 'at Razor Hill');
	const other = run(`
w.moveTo(1454, 80, 23); w.zone, w.subzone = "Orgrimmar", "Valley of Honor"
stub.fire("ZONE_CHANGED_NEW_AREA"); stub.advance(1.2)
emit({ step = E.GetStepIndex() })`);
	assert.equal(other.step, 2, 'at Orgrimmar, which the arrow did not pick first');
});

test("another faction's anvil does not count", () => {
	const out = run(`
w.moveTo(1429, 41, 65); w.zone, w.subzone = "Elwynn Forest", "Goldshire"
stub.fire("ZONE_CHANGED_NEW_AREA"); stub.advance(1.2)
emit({ step = E.GetStepIndex() })`);
	assert.equal(out.step, 1);
});

test('walking closer to a city candidate re-ranks without a zone change (#5778)', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		before: `
local w = stub.world
w.addMap(1453, { name = "Stormwind City", c = 0, top = -7995.83, bottom = -9154.17, left = 1722.92, right = -14.584 })
w.addMap(1429, { name = "Elwynn Forest", c = 0, top = -7900, bottom = -11900, left = 2000, right = -2000 })
w.race, w.raceName, w.faction, w.class, w.className = "Human", "Human", "Alliance", "WARRIOR", "Warrior"
w.level = 20
w.moveTo(1453, 60, 75)
w.zone, w.subzone = "Stormwind City", "Trade District"
`,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		script: `${TEST_PACK}
${TEST_SOURCE}
local ns
for _, f in pairs(Polestar) do
	if type(f) == "function" then
		for i = 1, 60 do local n, v = debug.getupvalue(f, i); if not n then break end; if n == "ns" then ns = v end end
	end
	if ns then break end
end
assert(ns)
local realCost = ns.TravelCost
ns.TravelCost = function(from, to, coarse)
	if from == nil and to and to.map == 1429 then return 27 end
	if from == nil and to then return ns.DirectTravelCost(ns.PlayerPoint(), to) * 1.25 end
	return realCost(from, to, coarse)
end
Polestar.RegisterGuide({ id = "test/sw-anvil", pack = "test", title = "Blacksmithing", category = "Professions", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Go to an anvil", goals = { { t = "goto", text = "Anvil", candidates = {
		{ map = 1453, x = 59.8, y = 33.9, faction = "A" },
		{ map = 1429, x = 41.3, y = 65.7, faction = "A" },
	} } } },
	{ goals = { { t = "level", level = 60 } } },
} })
local E, w = Polestar.Engine, stub.world
local function here() local wp = E.GetWaypoint(); return wp and { wp.map, wp.x, wp.y } or false end
stub.login()
E.SetGuide("test/sw-anvil")
stub.advance(0.6)
local start = here()
-- A small move (< PICK_MOVE) keeps the initial pick.
w.moveTo(1453, 60, 72)
stub.advance(0.8)
local nearby = here()
-- Walking across the city to the Dwarven District bridge (~390 yd) without a zone change re-ranks to Stormwind.
w.moveTo(1453, 59.6, 41.2)
stub.advance(0.8)
local bridge = here()
-- A manual CycleCandidate choice is preserved across further movement in the same context.
E.CycleCandidate(1, 1)
stub.advance(0.2)
local cycled = here()
w.moveTo(1453, 60, 60)
stub.advance(0.8)
local afterCycleMove = here()
emit({ start = start, nearby = nearby, bridge = bridge, cycled = cycled, afterCycleMove = afterCycleMove })`,
	});
	const out = emitted[0];
	assert.deepEqual(out.start, [1429, 41.3, 65.7]);
	assert.deepEqual(out.nearby, [1429, 41.3, 65.7]);
	assert.deepEqual(out.bridge, [1453, 59.8, 33.9]);
	assert.deepEqual(out.cycled, [1429, 41.3, 65.7]);
	assert.deepEqual(out.afterCycleMove, [1429, 41.3, 65.7]);
});

test('nearest candidates do not burn Hearthstone over a nearby option and cap savings via altTrip (#7048)', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		before: `
local w = stub.world
w.addMap(1453, { name = "Stormwind City", c = 0, top = -7995.83, bottom = -9154.17, left = 1722.92, right = -14.584 })
w.addMap(1429, { name = "Elwynn Forest", c = 0, top = -7900, bottom = -11900, left = 2000, right = -2000 })
w.race, w.raceName, w.faction, w.class, w.className = "Human", "Human", "Alliance", "WARRIOR", "Warrior"
w.level = 20
w.moveTo(1453, 60, 75)
w.zone, w.subzone = "Stormwind City", "Trade District"
`,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		script: `${TEST_PACK}
${TEST_SOURCE}
local ns
for _, f in pairs(Polestar) do
	if type(f) == "function" then
		for i = 1, 60 do local n, v = debug.getupvalue(f, i); if not n then break end; if n == "ns" then ns = v end end
	end
	if ns then break end
end
assert(ns)
local localTime = 60
local N = ns.Nav or {}
ns.Nav = N
Polestar.Nav = N
N.EstimateUsesHearth = function(to) return to and to.map == 1429 end
ns.TravelCost = function(from, to, _, noHearth)
	if from == nil and to and to.map == 1429 then return noHearth and 500 or 20 end
	return localTime
end
Polestar.RegisterGuide({ id = "test/hearth-nearest", pack = "test", title = "Engineering", category = "Professions", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Go to an anvil", goals = { { t = "goto", text = "Anvil", candidates = {
		{ map = 1453, x = 59.8, y = 33.9, faction = "A" },
		{ map = 1429, x = 41.3, y = 65.7, faction = "A" },
	} } } },
	{ goals = { { t = "level", level = 60 } } },
} })
local E = Polestar.Engine
stub.login()
E.SetGuide("test/hearth-nearest")
stub.advance(0.6)
local nearWp = E.GetWaypoint()
localTime = 300
stub.world.moveTo(1429, 41, 65)
stub.fire("ZONE_CHANGED_NEW_AREA")
stub.advance(0.6)
local farWp = E.GetWaypoint()
emit({
	nearMap = nearWp and nearWp.map,
	nearAlt = (nearWp and nearWp.altTrip) or false,
	farMap = farWp and farWp.map,
	farAlt = farWp and farWp.altTrip,
})`,
	});
	assert.deepEqual(emitted[0], { nearMap: 1453, nearAlt: false, farMap: 1429, farAlt: 300 });
});

test('Travel.PlanRoute uses p.altTrip to measure and gate Hearthstone savings (#7048)', () => {
	const [out] = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
local N = Polestar.Nav
local nav = stub.nav
nav.items[6948] = 1
nav.bind = "Hillsbrad Inn"
local hm, hx, hy = nav.mapPoint(1800, 0)
local pc, px, py = 0, 0, 0
local legsLong = N.PlanRoute({
	c = pc, wx = px, wy = py, speed = 7,
	target = { c = 0, wx = 1800, wy = 0, map = hm, x = hx, y = hy, label = "Anvil" },
	hearth = { c = 0, wx = 1800, wy = 0, map = hm, x = hx, y = hy, name = "Hillsbrad Inn" },
	hearthName = "Hillsbrad Inn",
	known = {}, seen = {}, level = 35, faction = "A",
})
local legsCapped = N.PlanRoute({
	c = pc, wx = px, wy = py, speed = 7,
	target = { c = 0, wx = 1800, wy = 0, map = hm, x = hx, y = hy, label = "Anvil" },
	hearth = { c = 0, wx = 1800, wy = 0, map = hm, x = hx, y = hy, name = "Hillsbrad Inn" },
	hearthName = "Hillsbrad Inn",
	known = {}, seen = {}, level = 35, faction = "A",
	altTrip = 240,
})
local legsRejected = N.PlanRoute({
	c = pc, wx = px, wy = py, speed = 7,
	target = { c = 0, wx = 1800, wy = 0, map = hm, x = hx, y = hy, label = "Anvil" },
	hearth = { c = 0, wx = 1800, wy = 0, map = hm, x = hx, y = hy, name = "Hillsbrad Inn" },
	hearthName = "Hillsbrad Inn",
	known = {}, seen = {}, level = 35, faction = "A",
	altTrip = 60,
})
emit({
	longKind = legsLong and legsLong[1] and legsLong[1].kind,
	cappedKind = legsCapped and legsCapped[1] and legsCapped[1].kind,
	cappedLabel = legsCapped and legsCapped[1] and legsCapped[1].label,
	rejectedKind = legsRejected and legsRejected[1] and legsRejected[1].kind,
})`,
	}).emitted;
	assert.equal(out.longKind, 'hearth');
	assert.equal(out.cappedKind, 'hearth');
	assert.match(out.cappedLabel, /: saves 3 min$/);
	assert.equal(out.rejectedKind, 'walk');
});
