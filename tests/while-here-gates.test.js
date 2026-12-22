'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// Keep another goal open so the pickup is still ahead after the rank changes.
function pickups(gate, pickup, before, after, intervening = false) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local w, E = stub.world, Polestar.Engine
local pickup = { t = "accept", ${pickup} }
w.addMap(pickup.map, { name = "Test", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(pickup.map, pickup.x, pickup.y)
w.setLevel(60)
${before}
local gate = { ${gate} }
local steps = { { title = "Live", goals = { { t = "collect", item = 12844, itemName = "Argent Dawn Valor Token", count = 25 } } } }
if ${intervening} then steps[2] = { title = "Training", goals = {} } end
table.insert(steps[#steps].goals, gate)
steps[#steps + 1] = { title = "Pickup", goals = { pickup } }
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.Set("behavior.suggestFrom", "test")
assert(Polestar.RegisterGuide({ id = "test/gate", pack = "test", title = "Test", category = "Leveling", minLevel = 1, maxLevel = 60, steps = steps }))
stub.login()
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)
Polestar.Set("ui.shown", true)
E.OpenTab("test/gate", true)
local function offered()
	stub.advance(0.6); stub.advance(0.6)
	assert(E.GetStepIndex() == 1)
	for _, c in ipairs(E.GetWhileHereCandidates()) do
		if c.kind == "take" then return steps[c.step].goals[c.index].quest end
	end
	return false
end
local before = offered()
${after}
emit({ before, offered() })`,
	}).emitted[0];
}

const exalted = 't = "rep", faction = 529, factionName = "Argent Dawn", standing = 8';
const mantle = 'quest = 5517, npc = 11536, title = "Chromatic Mantle of the Dawn", map = 1423, x = 71.7, y = 50.23';
const revered = 'w.setRep(529, "Argent Dawn", 7, 21172, 21000, 42000)';
const rankUp = 'w.setRep(529, "Argent Dawn", 8, 42000, 42000, 43000)';

test('#7104: Argent Dawn step 14 holds the step 15 pickup until Exalted', () => {
	assert.deepEqual(pickups(exalted, mantle, revered, rankUp), [false, 5517]);
});

test('a required skill on an intervening step holds a later pickup until trained', () => {
	assert.deepEqual(pickups('t = "skill", skill = "Fishing", skillLine = 356, level = 225',
		'quest = 6607, npc = 12919, title = "Nat Pagle, Angler Extreme", map = 1445, x = 58.48, y = 59.97',
		'w.learnSkill(356, "Fishing", 224, 225)', 'w.skillUp(356, 225)', true), [false, 6607]);
});

test('an optional reputation goal leaves early pickups available', () => {
	assert.deepEqual(pickups(exalted + ', optional = true', mantle, revered, rankUp), [5517, 5517]);
});
