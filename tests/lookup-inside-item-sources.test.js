'use strict';
// #5764: quest item objectives whose droppers stand only inside an instance
// (A Shred of Hope 4282 in Blackrock Depths: General Angerforge and Golem
// Lord Argelmach) carry the dropper on `from`/`fromId`/`fromKind`/`fromRank`
// while keeping the step's inside-instance note on the item name.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { entrances } = require('../data/codex/entrances.json');

const door = entrances.find((e) => e.key === 'blackrock-depths');

test('Lookup.QuestStep names inside-instance item droppers on collect goals (#5764)', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w = stub.world
w.level, w.race, w.raceName, w.faction = 59, "Human", "Human", "Alliance"
w.class, w.className = "WARLOCK", "WARLOCK"
w.moveTo(1427, 35.0, 84.0)

local D = Polestar.Dungeons
D.IsEnabled = function() return true end
D.Load = function() return true end
local BRD = { key = "blackrock-depths", name = "Blackrock Depths", kind = "dungeon", map = 230,
	entrance = { map = ${door.map}, x = ${door.x}, y = ${door.y}, z = ${door.z} } }
D.Register("dungeon", { ["blackrock-depths"] = BRD })
D.Get = function(key) if key == "blackrock-depths" then return BRD end end

local NPCS = {
	[9023] = { id = 9023, name = "Marshal Windsor", instance = "blackrock-depths", elite = true },
	[9033] = { id = 9033, name = "General Angerforge", instance = "blackrock-depths", boss = true },
	[8983] = { id = 8983, name = "Golem Lord Argelmach", instance = "blackrock-depths", boss = true },
}
local ITEMS = {
	[11464] = { id = 11464, name = "Marshal Windsor's Lost Information", sources = { { type = "drop", npc = 9033, chance = 100 } } },
	[11465] = { id = 11465, name = "Marshal Windsor's Lost Information", sources = { { type = "drop", npc = 8983, chance = 100 } } },
}
local QUESTS = {
	[4282] = {
		id = 4282,
		title = "A Shred of Hope",
		faction = "A",
		start = { npc = { 9023 } },
		["end"] = { npc = { 9023 } },
		objectives = {
			{ type = "item", id = 11464, count = 1 },
			{ type = "item", id = 11465, count = 1 },
		},
	},
}
Polestar.Codex = Polestar.Codex or {}
local C = Polestar.Codex
C.Load = function() return true end
C.Npc = function(id) return NPCS[id] end
C.Item = function(id) return ITEMS[id] end
C.Quest = function(id) return QUESTS[id] end
C.Name = function(kind, id)
	if kind == "npc" and NPCS[id] then return NPCS[id].name end
	if kind == "item" and ITEMS[id] then return ITEMS[id].name end
	return nil
end

local step = assert(Polestar.Lookup.QuestStep(QUESTS[4282], { map = 1427, x = 35.0, y = 84.0 }, { inside = D.InsideEntrance, entrances = true }))
local collects = {}
for _, g in ipairs(step.goals) do
	if g.t == "collect" then
		collects[#collects + 1] = {
			item = g.item,
			from = g.from,
			fromId = g.fromId,
			fromKind = g.fromKind,
			fromRank = g.fromRank,
			inside = g.inside,
			group = g.group and { kind = g.group.kind, name = g.group.name, map = g.group.map } or false,
			x = g.x,
			y = g.y,
			z = g.z,
		}
	end
end
emit({ note = step.note, collects = collects })
`,
	}).emitted;

	assert.equal(out.collects.length, 2);
	assert.deepEqual(out.collects[0], {
		item: 11464,
		from: 'General Angerforge',
		fromId: 9033,
		fromKind: 'npc',
		fromRank: 3,
		inside: true,
		group: { kind: 'dungeon', name: 'Blackrock Depths', map: 230 },
		x: door.x,
		y: door.y,
		z: door.z,
	});
	assert.deepEqual(out.collects[1], {
		item: 11465,
		from: 'Golem Lord Argelmach',
		fromId: 8983,
		fromKind: 'npc',
		fromRank: 3,
		inside: true,
		group: { kind: 'dungeon', name: 'Blackrock Depths', map: 230 },
		x: door.x,
		y: door.y,
		z: door.z,
	});
	assert.equal(out.note, "Marshal Windsor, Marshal Windsor's Lost Information: inside Blackrock Depths.");
});
