'use strict';
// #6238: Lookup quest steps whose objectives live inside a dungeon/raid
// (e.g., Of Love and Family's Unfinished Painting inside Stratholme) should
// mark the goal with its instance group (`group = { kind = "dungeon", ... }`)
// so UI.GroupLine ("Dungeon: Stratholme") and UI.FinderLine ("Need a group? ...")
// show while preparing outside the instance.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('Lookup quest objective placed inside a dungeon carries dungeon group and shows group/finder lines (#6238)', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w = stub.world
w.level, w.race, w.raceName, w.faction = 59, "Gnome", "Gnome", "Alliance"
w.class, w.className = "WARRIOR", "WARRIOR"
w.moveTo(1423, 26.68, 10.46)

Polestar.Compat.MapToWorld = function(m, px, py)
	if m ~= 1423 then return nil end
	return 0, (px or 0) * 10, (py or 0) * 10
end

local ENTRANCE = {
	map = 1423, x = 26.6, y = 10.6,
	doors = {
		{ map = 1423, x = 26.6, y = 10.6, wing = "live" },
		{ map = 1423, x = 41.6, y = 16.0, wing = "undead" },
	},
}

local D = Polestar.Dungeons
D.IsEnabled = function() return true end
D.Load = function() return true end
local STRAT = { key = "stratholme", name = "Stratholme", kind = "dungeon", map = 329, entrance = ENTRANCE }
D.Register("dungeon", { stratholme = STRAT })
D.Get = function(key) if key == "stratholme" then return STRAT end end

local NPCS = {
	[1855] = { id = 1855, name = "Tirion Fordring", faction = "A", spawns = { { map = 1423, x = 5.0, y = 35.5 } } },
}
local OBJECTS = {
	[177287] = { id = 177287, name = "Unfinished Painting", instance = "stratholme", wing = "live" },
}
local ITEMS = {
	[14679] = { id = 14679, name = "Of Love and Family", sources = { { type = "object", object = 177287, chance = 100 } } },
}
local QUESTS = {
	[5848] = {
		id = 5848, title = "Of Love and Family", faction = "A", minLevel = 52, level = 60,
		start = { npc = { 1855 } }, ["end"] = { npc = { 1855 } },
		objectives = { { type = "item", id = 14679, count = 1 } },
	},
}

Polestar.Codex = Polestar.Codex or {}
local C = Polestar.Codex
C.Load = function() return true end
C.Npc = function(id) return NPCS[id] end
C.Object = function(id) return OBJECTS[id] end
C.Item = function(id) return ITEMS[id] end
C.Quest = function(id) return QUESTS[id] end
C.Name = function(kind, id)
	if kind == "npc" then return NPCS[id] and NPCS[id].name end
	if kind == "object" then return OBJECTS[id] and OBJECTS[id].name end
	if kind == "item" then return ITEMS[id] and ITEMS[id].name end
end

local p = D.InsideEntrance("object", 177287)
local step = assert(Polestar.Lookup.QuestStep(QUESTS[5848], { map = 1423, x = 26.68, y = 10.46 }, { inside = D.InsideEntrance, entrances = true }))
local collectGoal = step.goals[2]

local function plain(s) return s and (s:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) or false end
local view = {
	t = collectGoal.t,
	item = collectGoal.item,
	quest = collectGoal.quest,
	status = "active",
	party = collectGoal.group,
}

emit({
	inside = p,
	goalGroup = collectGoal.group,
	map = collectGoal.map, x = collectGoal.x, y = collectGoal.y,
	groupLine = plain(Polestar.UI.GroupLine(view)),
	finderLine = plain(Polestar.UI.FinderLine(view)),
})
`,
	}).emitted;
	assert.deepEqual(out.inside, { map: 1423, x: 26.6, y: 10.6, name: 'Stratholme', kind: 'dungeon', instanceMap: 329, wing: 'live' });
	assert.deepEqual(out.goalGroup, { kind: 'dungeon', name: 'Stratholme', map: 329, finder: true, wing: 'live' });
	assert.equal(out.map, 1423);
	assert.equal(out.x, 26.6);
	assert.equal(out.y, 10.6);
	assert.equal(out.groupLine, 'Dungeon: Stratholme');
	assert.match(out.finderLine, /group finder/);
});
