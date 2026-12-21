'use strict';
// #6240 (imp): spectral Dungeon Set 2 givers Anthion Harmon (16016) and Bodley
// (16033) only appear when using Extra-Dimensional Ghost Revealer (22115), so
// Lookup quest steps, Dungeons pick-up/hand-in stops insert an optional `use
// 22115` goal before their accept/turnin, Buttons offers 22115 as the quest
// item, and casting it marks the goal done.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('#6240: Anthion Harmon and Bodley steps insert Extra-Dimensional Ghost Revealer (22115) and offer it on the item button', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w = stub.world
w.level, w.race, w.raceName, w.faction = 60, "Gnome", "Gnome", "Alliance"
w.class, w.className = "WARRIOR", "WARRIOR"
w.addMap(1423, { name = "Eastern Plaguelands", c = 0, left = 3600, right = -1400, top = 4000, bottom = 0 })
w.addMap(1428, { name = "Burning Steppes", c = 0, left = -5000, right = -9000, top = -1000, bottom = -5000 })
w.addMap(1446, { name = "Tanaris", c = 1, left = -4000, right = -9000, top = -6000, bottom = -10000 })
w.moveTo(1423, 26.1, 11.3)
w.itemInfo[22115] = { name = "Extra-Dimensional Ghost Revealer" }
Polestar.Compat.GetItemSpellID = function(id) return id == 22115 and 27585 or nil end
w.addItem(22115, 1)

local NPCS = {
	[16015] = { id = 16015, name = "Mux Manascrambler", faction = "AH", spawns = { { map = 1446, x = 52.4, y = 27.2 } } },
	[16016] = { id = 16016, name = "Anthion Harmon", faction = "AH", spawns = { { map = 1423, x = 26.1, y = 11.3 } } },
	[16033] = { id = 16033, name = "Bodley", faction = "AH", spawns = { { map = 1428, x = 32.2, y = 25.8 } } },
}
local QUESTS = {
	[8929] = { id = 8929, title = "In Search of Anthion", level = 60, minLevel = 58,
		start = { npc = { 16015 }, object = {}, item = {} }, ["end"] = { npc = { 16016 }, object = {} },
		objectives = {}, pre = {}, preAny = {} },
	[8945] = { id = 8945, title = "Dead Man's Plea", level = 60, minLevel = 58,
		start = { npc = { 16016 }, object = {}, item = {} }, ["end"] = { npc = { 16016 }, object = {} },
		objectives = { { type = "kill", id = 10440, count = 1, text = "Baron Rivendare" } }, pre = { 8929 }, preAny = {} },
	[8960] = { id = 8960, title = "Bodley's Unfortunate Fate", level = 60, minLevel = 58,
		start = { npc = { 16015 }, object = {}, item = {} }, ["end"] = { npc = { 16033 }, object = {} },
		objectives = {}, pre = {}, preAny = {} },
}
local PAGES = {
	stratholme = {
		key = "stratholme", name = "Stratholme", map = 329, minLevel = 55, maxLevel = 60,
		entrance = { map = 1423, x = 26.6, y = 10.6 },
		quests = { { id = 8945, title = "Dead Man's Plea", level = 60, minLevel = 58, chain = { 8929 } } },
	},
}

local C = Polestar.Codex
C.Ready = function() return true end
C.Quest = function(id) return QUESTS[id] end
C.Npc = function(id) return NPCS[id] end
C.Object = function() return nil end
C.Item = function(id) return id == 22115 and { id = 22115, name = "Extra-Dimensional Ghost Revealer" } or nil end
local origName = C.Name
C.Name = function(kind, id)
	if kind == "item" and id == 22115 then return "Extra-Dimensional Ghost Revealer" end
	if kind == "npc" and NPCS[id] then return NPCS[id].name end
	return origName and origName(kind, id) or nil
end

local D = Polestar.Dungeons
D.Get = function(key) return PAGES[key] end
D.Quests = function(key) return PAGES[key] and PAGES[key].quests or {} end
D.Quest = function(key, id)
	for _, q in ipairs(PAGES[key] and PAGES[key].quests or {}) do if q.id == id then return q end end
end
D.Attunements = function() return {} end
D.AttunementState = function() return { done = true } end
D.Entrance = function(key) local e = PAGES[key] and PAGES[key].entrance; if e then return e.map, e.x, e.y end end
D.Bosses = function() return {} end
D.ForMap = function() return nil end
D.IsEnabled = function() return true end
D.Load = function() return true end

w.onQuest(8929, {}, "In Search of Anthion")
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)

local qStep = Polestar.Lookup.QuestStep(QUESTS[8929], { map = 1423, x = 26.1, y = 11.3 })
local bStep = Polestar.Lookup.QuestStep(QUESTS[8960], { map = 1428, x = 32.2, y = 25.8 })
local def = Polestar.Lookup.BuildGuide("pickup", "stratholme")
local anthionStep
for _, s in ipairs(def and def.steps or {}) do
	for _, g in ipairs(s.goals) do
		if g.npc == 16016 then anthionStep = s; break end
	end
	if anthionStep then break end
end

local function shape(goals)
	local out = {}
	for i, g in ipairs(goals or {}) do
		out[i] = { t = g.t, item = g.item or 0, quest = g.quest or 0, npc = g.npc or 0, optional = g.optional or false }
	end
	return out
end

local E = Polestar.Engine
Polestar.RegisterGuide(def)
E.SetGuide(def.id)
stub.advance(0.6)
local chosenBefore = Polestar.QoL.Buttons.ChooseQuestItem()
local viewBefore = E.GetStepView(E.GetStepIndex(), true)
local useIdx
for i, g in ipairs(viewBefore and viewBefore.goals or {}) do
	if g.t == "use" and g.item == 22115 then useIdx = i; break end
end
stub.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "cast1", 27585)
stub.advance(0.6)
local viewAfter = E.GetStepView(E.GetStepIndex(), true)

emit({
	qStep = shape(qStep and qStep.goals),
	bStep = shape(bStep and bStep.goals),
	anthionStep = shape(anthionStep and anthionStep.goals),
	chosenBefore = chosenBefore or 0,
	statusBefore = useIdx and viewBefore.goals[useIdx] and viewBefore.goals[useIdx].status or "none",
	statusAfter = useIdx and viewAfter and viewAfter.goals[useIdx] and viewAfter.goals[useIdx].status or "none",
})`,
	}).emitted;

	const qGoals = Object.values(out.qStep);
	const bGoals = Object.values(out.bStep);
	const aGoals = Object.values(out.anthionStep);
	assert.equal(qGoals.findIndex((g) => g.t === 'use' && g.item === 22115 && g.optional), 1);
	assert.equal(qGoals[2].t, 'turnin');
	assert.equal(bGoals.findIndex((g) => g.t === 'use' && g.item === 22115 && g.optional), 1);
	assert.equal(aGoals.filter((g) => g.t === 'use' && g.item === 22115).length, 1, 'only one use 22115 goal when turnin and accept share Anthion Harmon');
	const uIdx = aGoals.findIndex((g) => g.t === 'use' && g.item === 22115 && g.optional);
	assert.ok(uIdx >= 0, 'use 22115 present on Anthion step');
	assert.equal(aGoals[uIdx + 1].t, 'turnin');
	assert.equal(aGoals[uIdx + 2].t, 'accept');
	assert.equal(out.chosenBefore, 22115, 'Buttons offers Extra-Dimensional Ghost Revealer on the step');
	assert.equal(out.statusBefore, 'active');
	assert.equal(out.statusAfter, 'done', 'casting Extra-Dimensional Ghost Revealer marks the use goal done');
});
