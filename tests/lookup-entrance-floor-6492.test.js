'use strict';
// #6492: where floors stack at a dungeon's door (the Excavation Site: Wetlands,
// over the Thelgen Rock cave), a point for someone inside must keep the door's
// floor, or the arrow's walk ends in the cave below.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { entrances } = require('../data/codex/entrances.json');

const door = entrances.find((e) => e.key === 'excavation-site-wetlands');

test("Lookup quest steps to someone inside a dungeon keep its door's floor (#6492)", () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w = stub.world
w.level, w.race, w.raceName, w.faction = 29, "Dwarf", "Dwarf", "Alliance"
w.class, w.className = "WARRIOR", "WARRIOR"
w.moveTo(1437, 10.6, 56.0)

local D = Polestar.Dungeons
D.IsEnabled = function() return true end
D.Load = function() return true end
local SITE = { key = "excavation", name = "Excavation Site: Wetlands", kind = "dungeon", map = 2998,
	entrance = { map = ${door.map}, x = ${door.x}, y = ${door.y}, z = ${door.z} } }
D.Register("dungeon", { excavation = SITE })
D.Get = function(key) if key == "excavation" then return SITE end end

local NPCS = { [262465] = { id = 262465, name = "Daewyn Songblade", instance = "excavation" } }
-- Songblade Search is handed in to Daewyn, inside (forever-db/corrections/quests.json, 95772).
local QUESTS = {
	[95772] = { id = 95772, title = "Songblade Search", faction = "A", ["end"] = { npc = { 262465 } }, objectives = {} },
}
Polestar.Codex = Polestar.Codex or {}
local C = Polestar.Codex
C.Load = function() return true end
C.Npc = function(id) return NPCS[id] end
C.Quest = function(id) return QUESTS[id] end
C.Name = function(kind, id) return kind == "npc" and NPCS[id] and NPCS[id].name or nil end

local step = assert(Polestar.Lookup.QuestStep(QUESTS[95772], { map = 1437, x = 10.6, y = 56.0 }, { inside = D.InsideEntrance, entrances = true, inLog = true }))
local goals = {}
for _, g in ipairs(step.goals) do
	if g.map then goals[#goals + 1] = { t = g.t, x = g.x, y = g.y, z = g.z or false } end
end
emit({ inside = D.InsideEntrance("npc", 262465), goals = goals })
`,
	}).emitted;
	assert.equal(out.inside.z, door.z);
	assert.ok(out.goals.length > 0, 'the step leads somewhere');
	for (const g of out.goals) assert.deepEqual([g.x, g.y, g.z], [door.x, door.y, door.z], g.t);
});
