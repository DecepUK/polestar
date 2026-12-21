'use strict';
// A step that waits for a standing (`rep`, which has no place) in the real Engine: the arrow leads to the optional
// work written before it that raises the standing (#6659). The hand-in there is its own group, to another NPC, so
// the `rep` after it took the focus alone and the arrow showed nothing. Real Core manifest, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');

const WORLD = `
local w = stub.world
w.addMap(1423, { name = "Eastern Plaguelands", c = 0, left = -2000, right = -6000, top = 3000, bottom = 800 })
w.race, w.raceName, w.faction, w.class, w.className = "Orc", "Orc", "Horde", "WARRIOR", "Warrior"
w.level = 60
w.moveTo(1423, 20, 20)
w.setRep(76, "Orgrimmar", 5, 100, 0, 6000)
`;

// As the reputation guides compile: a farm spot, a purchase, a repeatable hand-in, the standing to reach.
const GUIDE = `
Polestar.RegisterGuide({ id = "test/rep", pack = "test", title = "Reputation", category = "Reputation", minLevel = 1, maxLevel = 60, steps = {
	{ title = "To Honored", goals = {
		{ t = "buy", item = 4470, itemName = "Simple Wood", npc = 3000, npcName = "Vendor", optional = true, map = 1423, x = 71, y = 50 },
		{ t = "collect", item = 14047, itemName = "Runecloth", count = 20, optional = true, map = 1423, x = 68, y = 69 },
		{ t = "turnin", quest = 7832, title = "Additional Runecloth", direct = true, optional = true, npc = 14726, npcName = "Rashona Straglash", map = 1423, x = 72, y = 51 },
		{ t = "rep", faction = 76, factionName = "Orgrimmar", standing = 6 },
	} },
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
E.SetGuide("test/rep")
stub.advance(0.6)
local function here() local wp = E.GetWaypoint(); return wp and { wp.map, wp.x, wp.y } or false end
${script}`,
	});
	return emitted[0];
}

test('#6659: a standing to reach leads to the farm spot, never to the purchase', () => {
	const out = run('emit({ wp = here() })');
	assert.deepEqual(out.wp, [1423, 68, 69]);
});

test('#6659: with the items carried it leads to the hand-in that pays the standing', () => {
	const out = run('w.addItem(14047, 20); stub.advance(0.6); emit({ wp = here() })');
	assert.deepEqual(out.wp, [1423, 72, 51]);
});
