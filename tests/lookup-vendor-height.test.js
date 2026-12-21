'use strict';
// A Lookup source row stands where its spawn is, height included: without it a
// guide to a vendor in Undercity (Thomas Mordan 4562, at z -43 in the Codex) can't
// be told from the Ruins of Lordaeron over him, and the walk to him leaves
// through the lift. A spawn the data has no height for leaves the row without
// one rather than making one up.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(spawn) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		before: `
local w = stub.world
w.addMap(1458, { name = "Undercity", c = 0, left = 1800, right = 1200, top = 500, bottom = 0 })
w.faction, w.race, w.raceName, w.class, w.className = "Horde", "Scourge", "Undead", "MAGE", "Mage"
w.level = 30
w.moveTo(1458, 69.0, 39.5, -43)`,
		login: true,
		script: `
local C = Polestar.Codex
local Lk = Polestar.Lookup
local mordan = { id = 4562, name = "Thomas Mordan", level = 30, roles = { "vendor" }, loot = {},
	spawns = { ${spawn} } }
local rune = { id = 17031, name = "Rune of Teleportation", kind = "item", quality = 1,
	sources = { { type = "vendor", npc = 4562 } } }
C.IsLoaded = function() return true end
C.Instance = function() return nil end
C.Npc = function(id) if id == 4562 then return mordan end end
C.Object = function() return nil end
C.Quest = function() return nil end
C.Item = function(id) if id == 17031 then return rune end end
C.Name = function(kind, id)
	if kind == "npc" and id == 4562 then return mordan.name end
	if kind == "item" and id == 17031 then return rune.name end
end

local rows = Lk.Sources("item", 17031, true)
local guide, err = Lk.BuildGuide("item", 17031)
local goals = {}
for _, step in ipairs(guide and guide.steps or {}) do
	for _, g in ipairs(step.goals) do
		if g.map then goals[#goals + 1] = { t = g.t, map = g.map, x = g.x, y = g.y, z = g.z or false } end
	end
end
emit({
	row = rows[1] and { type = rows[1].type, map = rows[1].map, x = rows[1].x, y = rows[1].y, z = rows[1].z or false } or false,
	goals = goals,
	err = err or false,
})`,
	}).emitted[0];
}

test('A vendor guide keeps the height of the spawn: a vendor in Undercity is not on the surface', () => {
	const out = run('{ map = 1458, x = 69.2, y = 39.1, z = -43 }');
	assert.deepEqual(out.row, { type: 'vendor', map: 1458, x: 69.2, y: 39.1, z: -43 });
	assert.equal(out.err, false);
	assert.deepEqual(out.goals.map((g) => g.t), ['goto', 'buy']);
	for (const g of out.goals) assert.deepEqual([g.map, g.x, g.y, g.z], [1458, 69.2, 39.1, -43], g.t);
});

test('A spawn without a height leaves the vendor guide without one', () => {
	const out = run('{ map = 1458, x = 69.2, y = 39.1 }');
	assert.deepEqual(out.row, { type: 'vendor', map: 1458, x: 69.2, y: 39.1, z: false });
	assert.deepEqual(out.goals.map((g) => g.t), ['goto', 'buy']);
	for (const g of out.goals) assert.equal(g.z, false, g.t);
});
