'use strict';
// #5836 (imp): Stormwind Rendezvous (6402) has no quest-log objectives, and Reginald Windsor (12580) does not appear
// at Stormwind's gates until the player speaks to Squire Rowe (17804). The Codex's `talkBefore` (from our public
// mechanics, encoded as `T<npc>,...`) gives Lookup's quest step a talk goal for Squire Rowe before the turn-in so the
// arrow and target button go to Rowe first, latch when spoken to while holding the quest, and finish once the quest is
// handed in.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('#5836: a quest with talkBefore gets a talk goal before its turn-in, decodes T<npc>, and latches while on the quest', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w = stub.world
w.level, w.race, w.raceName, w.faction = 57, "Gnome", "Gnome", "Alliance"
w.moveTo(1453, 73.8, 90.9)
local NPCS = {
	[10443] = { id = 10443, name = "Marshal Maxwell", faction = "A", spawns = { { map = 1428, x = 84.7, y = 69.0 } } },
	[12580] = { id = 12580, name = "Reginald Windsor", faction = "A", spawns = { { map = 1453, x = 73.6, y = 91.1 } } },
	[17804] = { id = 17804, name = "Squire Rowe", faction = "A", spawns = { { map = 1453, x = 73.8, y = 90.9 } } },
}
local C = Polestar.Codex
C.Register("meta", { sources = {} })
C.Register("quest", "\\n6402\\t\\tStormwind Rendezvous", "\\n6402\\t60;55;A;0;0;1453;10443;;;12580;;;;;;T17804", 6402, 6402)
local decoded = C.Quest(6402)
local QUEST = {
	id = 6402, title = "Stormwind Rendezvous", level = 60, minLevel = 55,
	start = { npc = { 10443 }, object = {}, item = {} }, ["end"] = { npc = { 12580 }, object = {} },
	objectives = {}, pre = {}, preAny = {},
	talkBefore = decoded and decoded.talkBefore or { 17804 },
}
C.Ready = function() return true end
C.Quest = function(id) return id == 6402 and QUEST or nil end
C.Npc = function(id) return NPCS[id] end
C.Object = function() return nil end
C.Item = function() return nil end
local step = Polestar.Lookup.QuestStep(QUEST, { map = 1453, x = 73.8, y = 90.9 })
local goals = {}
for i, g in ipairs(step.goals) do
	goals[i] = { t = g.t, npc = g.npc or 0, npcName = g.npcName or "", quest = g.quest or 0, talkFor = g.talkFor or 0 }
end

local guide = { id = "lookup/quest/6402", pack = "lookup", title = "Stormwind Rendezvous", steps = { step } }
Polestar.RegisterGuide(guide)
Polestar.Engine.OpenTab(guide.id, true)
stub.advance(0.6)
-- 1. Before accepting 6402: picking a gossip option at Squire Rowe must not latch the talk goal.
w.gossip(17804, { options = { { gossipOptionID = 1, name = "Tell Marshal Windsor I am here." } } })
C_GossipInfo.SelectOption(1)
stub.advance(0.6)
local beforeAccept = Polestar.Engine.GetStepView(1)
-- 2. Accept 6402 from Marshal Maxwell (no objectives, so IsQuestReadyForTurnIn is immediately true):
-- talk goal must be current, not skipped.
w.questDetail(10443, 6402)
w.accept(6402, {}, "Stormwind Rendezvous")
stub.advance(0.6)
local afterAccept = Polestar.Engine.GetStepView(1)
-- 3. Pick Squire Rowe's gossip option while holding 6402: latches the talk goal and advances to Reginald Windsor.
w.gossip(17804, { options = { { gossipOptionID = 1, name = "Tell Marshal Windsor I am here." } } })
C_GossipInfo.SelectOption(1)
stub.advance(0.6)
local afterTalk = Polestar.Engine.GetStepView(1)
-- 4. Turning in 6402 finishes the step (and a fresh guide with 6402 already completed marks talkFor done too).
w.turnIn(6402)
stub.advance(0.6)
local afterTurnin = Polestar.Engine.GetStepView(1)

local guide2 = { id = "lookup/quest/6402-done", pack = "lookup", title = "Stormwind Rendezvous", steps = { step } }
Polestar.RegisterGuide(guide2)
Polestar.Engine.OpenTab(guide2.id, true)
stub.advance(0.6)
local alreadyDone = Polestar.Engine.GetStepView(1)

local function curGoal(v)
	for _, g in ipairs(v and v.goals or {}) do
		if g.status ~= "done" then return { t = g.t, npc = g.npc or 0, text = g.text } end
	end
	return nil
end
emit({
	decodedTalkBefore = decoded and decoded.talkBefore or nil,
	goals = goals,
	beforeAcceptCur = curGoal(beforeAccept),
	afterAcceptCur = curGoal(afterAccept),
	afterTalkCur = curGoal(afterTalk),
	afterTurninDone = curGoal(afterTurnin) == nil,
	alreadyDoneClear = curGoal(alreadyDone) == nil,
})`,
	}).emitted;
	assert.deepEqual(out.decodedTalkBefore, [17804], 'Codex decodes T17804 into talkBefore');
	const goals = Object.values(out.goals);
	const acceptIdx = goals.findIndex((g) => g.t === 'accept' && g.quest === 6402);
	const talkIdx = goals.findIndex((g) => g.t === 'talk' && g.npc === 17804);
	const turninIdx = goals.findIndex((g) => g.t === 'turnin' && g.quest === 6402);
	assert.ok(acceptIdx >= 0 && talkIdx > acceptIdx && turninIdx > talkIdx, JSON.stringify(goals));
	assert.equal(goals[talkIdx].talkFor, 6402);
	assert.deepEqual(out.beforeAcceptCur, { t: 'accept', npc: 10443, text: 'Accept “Stormwind Rendezvous”' });
	assert.deepEqual(out.afterAcceptCur, { t: 'talk', npc: 17804, text: 'Talk to Squire Rowe' });
	assert.deepEqual(out.afterTalkCur, { t: 'turnin', npc: 12580, text: 'Turn in “Stormwind Rendezvous”' });
	assert.equal(out.afterTurninDone, true);
	assert.equal(out.alreadyDoneClear, true);
});
