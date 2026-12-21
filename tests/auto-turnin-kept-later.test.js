'use strict';
// Auto turn-in for "While you're here" stranded hand-ins kept for a later guide on the route:
// a finished quest shown in While you're here (Own.hereStranded, Own.STRAND_STEP) is handed in by
// Automation when an open tab's guide OR a later guide on an open tab's route hands it in (including
// object enders and `carriedTo` quests), while finished quests off the route, skipped in a later
// guide, or covered only by a dungeon pick-up guide stay left to the player (#2918).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// Map 1434 (Stranglethorn Vale): 3000 yd across (30 yd/%) x 2000 yd high (20 yd/%).
// Player stands 5 yd from the Bubbling Cauldron (object 2076) and Marshal-like NPC (240).
const SETUP = `
w = stub.world
w.addMap(1434, { name = "Stranglethorn Vale", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.race, w.raceName, w.faction, w.class, w.className = "Orc", "Orc", "Horde", "WARRIOR", "Warrior"
w.level = 40
w.zone, w.subzone = "Stranglethorn Vale", "Grom'gol Base Camp"
w.moveTo(1434, 32.2, 27.7)

w.onQuest(33, { 8 }, "Jungle Stalkers")
w.onQuest(34, { 4 }, "Side Work")
w.onQuest(584, {}, "Bloodscalp Clan Heads")
w.onQuest(40, {}, "Off Route Quest")
w.onQuest(45, {}, "Carried On Quest")
w.onQuest(46, {}, "Other Tab Quest")
w.onQuest(48, {}, "Skipped Later Quest")

Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.Set("behavior.suggestFrom", "test")

-- test/a -> test/b -> test/c.
-- 584 is handed in by test/b (later on route, at object 2076).
-- 45 is carried to test/z via carriedTo (later guide beyond the plan).
-- 48 is handed in by test/b step 2 (skipped by the player in one test).
-- 40 is on no guide at all (unplanned).
-- 46 is handed in by test/d (opened in another tab in one test).
Polestar.RegisterGuide({ id = "test/a", pack = "test", title = "Stranglethorn Vale (38-40)", faction = "Horde", minLevel = 38, maxLevel = 40, next = "test/b", steps = {
	{ title = "Stalkers", goals = { { t = "kill", target = "Jungle Stalker", npc = 687, count = 8, quest = 33, oi = 1, map = 1434, x = 80, y = 80 } } },
	{ title = "Carry", goals = { { t = "kill", target = "Troll", npc = 600, count = 1, quest = 45, oi = 1, carriedTo = "test/z", map = 1434, x = 80, y = 80 } } },
} })
Polestar.RegisterGuide({ id = "test/b", pack = "test", title = "Stranglethorn Vale, Swamp of Sorrows & Feralas", faction = "Horde", minLevel = 40, maxLevel = 44, next = "test/c", steps = {
	{ title = "Cauldron", goals = { { t = "turnin", quest = 584, title = "Bloodscalp Clan Heads", object = 2076, objName = "Bubbling Cauldron", map = 1434, x = 32.2, y = 27.8 } } },
	{ title = "Later NPC", goals = { { t = "turnin", quest = 48, title = "Skipped Later Quest", npc = 240, npcName = "Nimboya", map = 1434, x = 32.2, y = 27.8 } } },
} })
Polestar.RegisterGuide({ id = "test/c", pack = "test", title = "Later Zone", faction = "Horde", minLevel = 44, maxLevel = 48, steps = {
	{ title = "Far", goals = { { t = "goto", map = 1434, x = 10, y = 10 } } },
} })
Polestar.RegisterGuide({ id = "test/d", pack = "test", title = "Other Tab Guide", category = "Professions", faction = "Horde", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Side", goals = { { t = "kill", target = "Raptor", npc = 685, count = 4, quest = 34, oi = 1, map = 1434, x = 10, y = 10 } } },
	{ title = "Hand in", goals = { { t = "turnin", quest = 46, title = "Other Tab Quest", npc = 240, npcName = "Nimboya", map = 1434, x = 32.2, y = 27.8 } } },
} })

local X = Polestar.Codex
X.Load = function() return true end
X.IsLoaded = function() return true end
X.Quest = function(id)
	if id == 584 then
		return { id = 584, title = "Bloodscalp Clan Heads", faction = "H", level = 41, xp = 3300, ["end"] = { object = { 2076 } } }
	end
	if id == 40 or id == 45 or id == 46 or id == 48 then
		return { id = id, title = "Quest " .. id, faction = "H", level = 40, xp = 1000, ["end"] = { npc = { 240 } } }
	end
	return nil
end
Polestar.Lookup.QuestEnd = function(ends)
	if ends and ends.object and ends.object[1] == 2076 then
		return { object = 2076, name = "Bubbling Cauldron", spawn = { map = 1434, x = 32.2, y = 27.8 } }
	end
	if ends and ends.npc and ends.npc[1] == 240 then
		return { npc = 240, name = "Nimboya", spawn = { map = 1434, x = 32.2, y = 27.8 } }
	end
	return nil
end

local E = Polestar.Engine
local function flush() stub.advance(0.6) end
stub.login()
Polestar.Set("behavior.autoAccept", false)
Polestar.Set("behavior.autoTurnin", true)
Polestar.Set("behavior.whileHereTurnins", true)
Polestar.Set("ui.shown", true)
`;

const run = (script) =>
	runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: `${SETUP}\n${script}` }).emitted[0];

test('kept-for-later-guide turn-in (including object ender) is wanted and auto turned in, while unplanned quest is not (#2918)', () => {
	const out = run(`
w.log[45] = nil
w.log[46] = nil
w.log[48] = nil
stub.fire("QUEST_LOG_UPDATE"); flush()
E.SetGuide("test/a"); flush(); flush()

local here = {}
for _, v in ipairs(E.GetWhileHereList()) do
	here[tostring(v.index)] = { step = v.step, sub = v.hereSub }
end
local wants584 = E.WantsQuest("turnin", 584)
local wants40 = E.WantsQuest("turnin", 40)

-- Simulate opening the Bubbling Cauldron (GameObject 2076) via QUEST_PROGRESS -> CompleteQuest -> QUEST_COMPLETE -> GetQuestReward,
-- and also opening an NPC greeting with the unplanned quest 40.
local origGUID = UnitGUID
UnitGUID = function(u)
	if u == "npc" then return "GameObject-0-1-0-0-2076-0000000001" end
	return origGUID(u)
end
w.questProgress(2076, 584)
flush()
UnitGUID = origGUID

w.greeting(240, { active = { { questID = 40, title = "Off Route Quest", isComplete = true } } })
flush()

emit({
	here = here,
	wants584 = wants584,
	wants40 = wants40,
	stillOn584 = w.log[584] ~= nil,
	stillOn40 = w.log[40] ~= nil,
	calls = w.calls,
})
`);
	assert.equal(out.here['584'].step, -2, '584 is shown as a stranded hand-in');
	assert.equal(out.here['584'].sub, 'Kept for Stranglethorn Vale, Swamp of Sorrows & Feralas');
	assert.equal(out.here['40'].step, -2, '40 is shown as a stranded hand-in');
	assert.equal(out.here['40'].sub, 'Not handed in on the route ahead');
	assert.equal(out.wants584, true, 'kept-for-later-guide quest must be wanted by auto turn-in');
	assert.equal(out.wants40, false, 'unplanned off-route quest must stay unwanted (#2918)');
	assert.equal(out.stillOn584, false, 'Automation auto turned in 584 at Bubbling Cauldron');
	assert.equal(out.stillOn40, true, 'Automation left unplanned quest 40 untouched');
	const rewards = (out.calls || []).filter((c) => c[0] === 'GetQuestReward').map((c) => c[1]);
	assert.deepEqual(rewards, [584]);
});

test('carriedTo quest, other-tab later-route quest, and open-tab quest are wanted; skipped later turn-in and pickup-only dungeon are not', () => {
	const out = run(`
local function shownSet()
	local set = {}
	for _, v in ipairs(E.GetWhileHereList()) do set[tostring(v.index)] = v.step end
	return set
end

-- Batch 1 (3 stranded quests <= HERE_SHOW): 45 (carriedTo), 46 (other open tab), 48 (skipped in test/b).
w.log[584] = nil
w.log[40] = nil
-- Skip step 2 of test/b (quest 48) in saved state so RoutePlan reports status == "skipped".
Polestar.CharState().skipped = { ["test/b"] = { [2] = true } }
Polestar.RoutePlan.Invalidate()
stub.fire("QUEST_LOG_UPDATE"); flush()
E.SetGuide("test/a"); flush(); flush()
E.OpenTab("test/d", false); flush(); flush()

local shown1 = shownSet()
local wants45 = E.WantsQuest("turnin", 45)
local wants46 = E.WantsQuest("turnin", 46)
local wants48 = E.WantsQuest("turnin", 48)

-- Batch 2: switch active tab to test/d (professions) while test/a (leveling, whose next guide test/b hands in 584)
-- stays open in background: RoutePlan.GetTurnIn(584) returns status == "other", via == "later".
w.log[45] = nil; w.log[46] = nil; w.log[48] = nil
w.onQuest(584, {}, "Bloodscalp Clan Heads")
w.onQuest(40, {}, "Off Route Quest")
stub.fire("QUEST_LOG_UPDATE"); flush()
E.OpenTab("test/d", true); flush(); flush()
local shown2 = shownSet()
local planOther = Polestar.RoutePlan.GetTurnIn(584)
local wantsOtherLater = E.WantsQuest("turnin", 584)
local wants40 = E.WantsQuest("turnin", 40)

-- Dungeon pickup-only plan (status == "other", pickupOnly == true) must NOT be auto turned in.
local origGetTurnIn = Polestar.RoutePlan.GetTurnIn
Polestar.RoutePlan.GetTurnIn = function(q)
	if q == 584 then return { status = "other", title = "Dungeon: hand in", dungeon = "sm", pickupOnly = true } end
	return origGetTurnIn(q)
end
local wantsPickupOnly = E.WantsQuest("turnin", 584)
Polestar.RoutePlan.GetTurnIn = origGetTurnIn

emit({
	shown1 = shown1,
	shown2 = shown2,
	wants45 = wants45,
	wants46 = wants46,
	wants48 = wants48,
	wants40 = wants40,
	planOther = planOther and { status = planOther.status, via = planOther.via } or nil,
	wantsOtherLater = wantsOtherLater,
	wantsPickupOnly = wantsPickupOnly,
})
`);
	assert.equal(out.shown1['45'], -2, '45 is shown as stranded');
	assert.equal(out.shown1['46'], -2, '46 is shown as stranded');
	assert.equal(out.shown1['48'], -2, '48 is shown as stranded');
	assert.equal(out.shown2['584'], -2, '584 is shown as stranded on professions tab');
	assert.equal(out.shown2['40'], -2, '40 is shown as stranded on professions tab');
	assert.equal(out.wants45, true, 'carriedTo quest is wanted');
	assert.equal(out.wants46, true, 'quest handed in by another open tab is wanted (#2918)');
	assert.equal(out.wants48, false, 'quest whose later-guide turn-in was skipped is not wanted');
	assert.equal(out.wants40, false, 'unplanned quest is not wanted (#2918)');
	assert.deepEqual(out.planOther, { status: 'other', via: 'later' });
	assert.equal(out.wantsOtherLater, true, 'quest handed in by a later guide of another open tab is wanted');
	assert.equal(out.wantsPickupOnly, false, 'dungeon pickup-only quest is not wanted');
});
