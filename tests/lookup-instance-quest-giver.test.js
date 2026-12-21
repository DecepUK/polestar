'use strict';
// Dungeon-interior quest givers and NPCs with no outdoor spawns (like Falrin Treeshaper
// 16032 inside Dire Maul West for Falrin's Vendetta 8949 / Beads of Ogre Mojo 22149) must
// still surface as ranked, guideable Lookup rows pointing to their dungeon/wing entrance,
// while Lookup.QuestEnd stays outdoor-only for Dungeons/Pickup and Dungeons/Handin (#6402).
// Real Polestar addon, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		before: `
local w = stub.world
w.addMap(1444, { name = "Feralas", c = 1, left = 2000, right = -2000, top = 2000, bottom = -2000 })
w.addMap(1423, { name = "Eastern Plaguelands", c = 0, left = 1000, right = -3000, top = 3000, bottom = -1000 })
w.faction, w.race, w.raceName, w.class, w.className = "Alliance", "Dwarf", "Dwarf", "SHAMAN", "Shaman"
w.level = 60
w.moveTo(1444, 50, 50, 0)`,
		login: true,
		script: `
local C = Polestar.Codex
local Lk = Polestar.Lookup
local D = Polestar.Dungeons

local inst = {
	key = "dire-maul", name = "Dire Maul", kind = "dungeon",
	levels = { 31, 54, 60 },
	entrance = {
		map = 1444, x = 62.3, y = 25.5,
		doors = {
			{ map = 1444, x = 64.8, y = 30.0, wing = "east" },
			{ map = 1444, x = 60.3, y = 30.1, wing = "west" },
			{ map = 1444, x = 62.7, y = 24.9, wing = "north" },
		},
	},
}
local falrin = {
	id = 16032, name = "Falrin Treeshaper", level = 60, faction = nil,
	instance = "dire-maul", wing = "west", spawns = {}, roles = {}, loot = {},
}
local anthion = {
	id = 16016, name = "Anthion Harmon", level = 60, faction = nil,
	spawns = { { map = 1423, x = 31.4, y = 15.7 } }, roles = {}, loot = {},
}
local q8948 = {
	id = 8948, title = "Anthion's Old Friend", level = 60, minLevel = 58,
	start = { npc = { 16016 }, object = {}, item = {} },
	["end"] = { npc = { 16032 }, object = {} },
	objectives = {}, pre = {}, preAny = {}, zone = 1423,
}
local q8949 = {
	id = 8949, title = "Falrin's Vendetta", level = 60, minLevel = 58,
	start = { npc = { 16032 }, object = {}, item = {} },
	["end"] = { npc = { 16032 }, object = {} },
	objectives = { { type = "item", id = 21982, count = 25, text = "Ogre Warbeads" } },
	pre = {}, preAny = { 8948 }, zone = 234,
}
local item22149 = {
	id = 22149, name = "Beads of Ogre Mojo", kind = "item", quality = 3,
	sources = { { type = "quest", quest = 8949, choice = true } },
}
local item21982 = {
	id = 21982, name = "Ogre Warbeads", kind = "item", quality = 1,
	sources = { { type = "drop", npc = 14326, instance = "dire-maul", chance = 50 } },
}
local moldar = {
	id = 14326, name = "Guard Mol'dar", level = 59, elite = true,
	instance = "dire-maul", wing = "north", spawns = {}, roles = {}, loot = { 21982 },
}

C.IsLoaded = function() return true end
C.Instance = function(k) return k == "dire-maul" and inst or nil end
C.Npc = function(id)
	if id == 16032 then return falrin end
	if id == 16016 then return anthion end
	if id == 14326 then return moldar end
end
C.Object = function() return nil end
C.Quest = function(id)
	if id == 8948 then return q8948 end
	if id == 8949 then return q8949 end
end
C.Item = function(id)
	if id == 22149 then return item22149 end
	if id == 21982 then return item21982 end
end
C.Name = function(kind, id)
	if kind == "npc" then local n = C.Npc(id); return n and n.name end
	if kind == "item" then local it = C.Item(id); return it and it.name end
	if kind == "quest" then local q = C.Quest(id); return q and q.title end
end
D.Get = function(k) return k == "dire-maul" and inst or nil end
D.EntranceFor = function(k, wing)
	if k ~= "dire-maul" then return nil end
	for _, d in ipairs(inst.entrance.doors) do
		if d.wing == wing then return d end
	end
	return inst.entrance
end
${script}`,
	}).emitted[0];
}

test('Falrin\'s Vendetta (8949), Beads of Ogre Mojo (22149), and Falrin Treeshaper (16032) resolve via Dire Maul West entrance (#6402)', () => {
	const out = run(`
local outdoorEnd = Lk.QuestEnd(q8949.start, nil, nil, true)
local qRows = Lk.Sources("quest", 8949, true)
local iRows = Lk.Sources("item", 22149, true)
local nRows = Lk.Sources("npc", 16032, true)
local subQuest = Lk.Subtitle("quest", 8949)
local subItem = Lk.Subtitle("item", 22149)
local guideQuest, errQ = Lk.BuildGuide("quest", 8949)
local guideItem, errI = Lk.BuildGuide("item", 22149)
local guideNpc, errN = Lk.BuildGuide("npc", 16032)

emit({
	outdoorEnd = outdoorEnd or false,
	qCount = #qRows,
	qStart = qRows[1] and { type = qRows[1].type, label = qRows[1].label, detail = qRows[1].detail, map = qRows[1].map, x = qRows[1].x, y = qRows[1].y, instance = qRows[1].instance, guideable = qRows[1].guideable } or false,
	qEnd = qRows[2] and { type = qRows[2].type, label = qRows[2].label, detail = qRows[2].detail, map = qRows[2].map, x = qRows[2].x, y = qRows[2].y, instance = qRows[2].instance, guideable = qRows[2].guideable } or false,
	iCount = #iRows,
	iRow = iRows[1] and { type = iRows[1].type, label = iRows[1].label, detail = iRows[1].detail, map = iRows[1].map, x = iRows[1].x, y = iRows[1].y, instance = iRows[1].instance, guideable = iRows[1].guideable } or false,
	nCount = #nRows,
	nRow = nRows[1] and { type = nRows[1].type, label = nRows[1].label, detail = nRows[1].detail, map = nRows[1].map, x = nRows[1].x, y = nRows[1].y, instance = nRows[1].instance, guideable = nRows[1].guideable } or false,
	subQuest = subQuest or false,
	subItem = subItem or false,
	guideQuestSteps = guideQuest and #guideQuest.steps or 0,
	guideItemSteps = guideItem and #guideItem.steps or 0,
	guideNpcSteps = guideNpc and #guideNpc.steps or 0,
	errQ = errQ or false,
	errI = errI or false,
	errN = errN or false,
})`);

	// Lookup.QuestEnd stays outdoor-only so Dungeons/Pickup & Dungeons/Handin keep their exact behavior.
	assert.equal(out.outdoorEnd, false, 'Lookup.QuestEnd remains outdoor-only for indoor NPCs');

	// Quest 8949 has start + end rows pointing at Dire Maul West door (1444 @ 60.3, 30.1).
	assert.equal(out.qCount, 2, 'Falrin\'s Vendetta has start and end rows');
	assert.equal(out.qStart.label, 'Falrin Treeshaper');
	assert.match(out.qStart.detail, /Dire Maul/);
	assert.equal(out.qStart.map, 1444);
	assert.equal(out.qStart.x, 60.3);
	assert.equal(out.qStart.y, 30.1);
	assert.equal(out.qStart.instance, 'dire-maul');
	assert.equal(out.qStart.guideable, true);

	assert.equal(out.qEnd.label, 'Falrin Treeshaper');
	assert.match(out.qEnd.detail, /Dire Maul/);
	assert.equal(out.qEnd.guideable, true);

	// Reward item 22149 shows Falrin's Vendetta as a guideable quest reward choice in Dire Maul.
	assert.equal(out.iCount, 1);
	assert.equal(out.iRow.label, "Falrin's Vendetta");
	assert.match(out.iRow.detail, /Dire Maul/);
	assert.equal(out.iRow.x, 60.3);
	assert.equal(out.iRow.guideable, true);

	// Searching Falrin Treeshaper directly returns a guideable row at Dire Maul West entrance.
	assert.equal(out.nCount, 1);
	assert.equal(out.nRow.label, 'Falrin Treeshaper');
	assert.match(out.nRow.detail, /Dire Maul/);
	assert.equal(out.nRow.x, 60.3);
	assert.equal(out.nRow.guideable, true);

	// Subtitles fall back to Dire Maul when zone 234 has no map name in stub world.
	assert.match(out.subQuest, /Dire Maul/);
	assert.match(out.subItem, /Dire Maul/);

	// Guide builders succeed for quest, reward item, and indoor NPC.
	assert.ok(out.guideQuestSteps >= 2, `quest guide built (${out.guideQuestSteps} steps, err=${out.errQ})`);
	assert.ok(out.guideItemSteps >= 2, `item guide built (${out.guideItemSteps} steps, err=${out.errI})`);
	assert.equal(out.guideNpcSteps, 1, `npc guide built (${out.guideNpcSteps} steps, err=${out.errN})`);
});

test('a quest step for an NPC inside one wing of an instance names the wing (#6628)', () => {
	const out = run(`
local function noteOf(guide)
	local lines = {}
	for _, s in ipairs(guide and guide.steps or {}) do
		if s.note then lines[#lines + 1] = s.note end
	end
	return table.concat(lines, " | ")
end
local guide, err = Lk.BuildGuide("quest", 8948)
local turnin
for _, s in ipairs(guide and guide.steps or {}) do
	for _, g in ipairs(s.goals) do
		if g.t == "turnin" and g.quest == 8948 then turnin = g end
	end
end
local west = noteOf(guide)
-- No wing known for the NPC: the instance's name alone, as before.
falrin.wing = nil
local plain = noteOf((Lk.BuildGuide("quest", 8948)))
emit({
	err = err or false,
	west = west,
	plain = plain,
	turnin = turnin and { map = turnin.map, x = turnin.x, y = turnin.y, group = turnin.group and turnin.group.name } or false,
})`);

	assert.equal(out.err, false);
	// The arrow already leads to the West portal; the step's note now says which wing that is.
	assert.deepEqual([out.turnin.map, out.turnin.x, out.turnin.y], [1444, 60.3, 30.1]);
	assert.match(out.west, /Falrin Treeshaper: inside Dire Maul \(West\)\./);
	assert.match(out.plain, /Falrin Treeshaper: inside Dire Maul\./);
	// The group line keeps the instance's own name (the Group Finder's).
	assert.equal(out.turnin.group, 'Dire Maul');
});
