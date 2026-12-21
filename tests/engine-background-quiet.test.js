'use strict';
// A tab behind the active one (Core/Engine.lua evaluate, Own.backgroundNext) is weighed again only when something
// its guide reads moved. A perf report showed 120 evaluations of the tabs behind the active one in fifteen minutes
// (about 5 ms each in the game, two of them frames of 77 and 99 ms) with a free-mode tab shown and a leveling guide
// behind it: every quest-log update, XP tick and coin looted weighed that guide again, though a kill for another
// quest changes nothing in it. Now the ask for such an update (a quest-log, XP or money tick: Own.requestTickUpdate's kinds) leaves the tab behind as it is unless a
// quest of its own guide moved (or the log changed shape: a quest taken, handed in, abandoned, ready), the XP or
// money it reads moved, or anything else asked for the evaluation (a full pass, as ever).
// The scene: the active guide has one far goto; the guide behind it asks for quest 9001 (`complete`, then its
// hand-in, then a step after it); the log also holds quest 7777, which no guide here asks about. The count of
// weighings of the tab behind is the calls of C_QuestLog.IsQuestFlaggedCompleted(9001) that its evaluation makes (not the guard's own flag reads).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');

function run(script, stubs = ['stub_world.lua']) {
	return runAddon({
		stubs,
		before: `
local w = stub.world
w.addMap(1413, { name = "The Barrens", c = 1, left = -5000, right = -10000, top = 0, bottom = -5000 })
w.race, w.raceName, w.faction = "Tauren", "Tauren", "Horde"
w.level = 20
w.moveTo(1413, 50, 50)
`,
		addons: ['Polestar'],
		script: `${TEST_PACK}
${TEST_SOURCE}
Polestar.Set("nav.travel", false)
Polestar.RegisterGuide({ id = "test/active", pack = "test", title = "Active", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Far", goals = { { t = "goto", map = 1413, x = 10, y = 50, text = "Far" } } },
} })
Polestar.RegisterGuide({ id = "test/behind", pack = "test", title = "Behind", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Work", goals = { { t = "complete", quest = 9001, title = "The Work" } } },
	{ title = "Hand in", goals = { { t = "turnin", quest = 9001, title = "The Work" } } },
	{ title = "Then", goals = { { t = "goto", map = 1413, x = 90, y = 50, text = "Then" } } },
} })
E = Polestar.Engine
w = stub.world
w.onQuest(9001, { 5 }, "The Work")
w.onQuest(7777, { 8 }, "Another")
stub.login()
E.SetGuide("test/active")
E.OpenTab("test/behind", false)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
weighed = 0
-- The flag reads of the tab's guard (Own.bgRefs) are no weighing.
function guardRead() return debug.traceback():find("bgRefs", 1, true) ~= nil end
local isOn = C_QuestLog.IsQuestFlaggedCompleted
C_QuestLog.IsQuestFlaggedCompleted = function(q)
	if q == 9001 and not guardRead() then weighed = weighed + 1 end
	return isOn(q)
end
-- Fires an event the client sends and lets the evaluation it asks for run; -> how many times the tab behind was weighed.
function weigh(event, ...)
	weighed = 0
	stub.fire(event, ...)
	stub.advance(0.6)
	return weighed
end
function behindStep() return E.GetTabs()[2].stepIndex end
${script}`,
	}).emitted[0];
}

test('events that move nothing the tab behind reads leave it unweighed', () => {
	const out = run(`
local r = {}
r.log = weigh("QUEST_LOG_UPDATE")
r.watch = weigh("QUEST_WATCH_UPDATE", 7777)
-- A kill for a quest no guide here asks about: one count of its line.
w.progress(7777, 1, 3)
stub.advance(0.6)
weighed = 0
w.progress(7777, 1, 4)
stub.advance(0.6)
r.kill = weighed
r.xp = weigh("PLAYER_XP_UPDATE", "player")
r.money = weigh("PLAYER_MONEY")
r.step = behindStep()
emit(r)`);
	assert.equal(out.step, 1, 'the guide behind is on its first step');
	assert.deepEqual([out.log, out.watch, out.kill, out.xp, out.money], [0, 0, 0, 0, 0]);
});

test('events that are not the quiet ones weigh the tab behind, as ever', () => {
	const out = run(`
local r = {}
r.bags = weigh("SPELLS_CHANGED")
r.trade = weigh("TRADE_SKILL_SHOW")
emit(r)`);
	assert.ok(out.bags > 0, 'a spell change weighs it');
	assert.ok(out.trade > 0, 'a trade skill change weighs it');
});

test('a quest of the guide behind moving: it advances, and a tab switch shows the current step', () => {
	const out = run(`
local r = {}
w.progress(9001, 1, 3)
r.partial = weigh("QUEST_LOG_UPDATE")
r.partialStep = behindStep()
w.finish(9001)
stub.advance(0.6)
r.readyStep = behindStep()
w.turnIn(9001)
stub.advance(0.6)
r.doneStep = behindStep()
E.SelectTab(2)
stub.advance(0.6)
r.shown = E.GetStepIndex()
emit(r)`);
	assert.equal(out.partialStep, 1);
	assert.ok(out.partial > 0, 'a count of its own quest weighs it');
	assert.equal(out.readyStep, 2, 'ready to hand in: the hand-in step');
	assert.equal(out.doneStep, 3, 'handed in: the step after it');
	assert.equal(out.shown, 3, 'the tab shown reads the step it was left on');
});

test('the log changing shape (a quest taken or abandoned) weighs the tab behind', () => {
	const out = run(`
local r = {}
w.accept(7778, { 3 }, "Third")
stub.advance(0.6)
weighed = 0
w.abandon(7778)
stub.advance(0.6)
r.abandoned = weighed
emit(r)`);
	assert.ok(out.abandoned > 0, 'an abandoned quest weighs it (a chain\'s later quest in the log passes an earlier one)');
});

test('XP and money weigh a tab behind whose guide reads them, and not one that does not', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/xp", pack = "test", title = "Xp", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Work", goals = { { t = "complete", quest = 9002, title = "Work" }, { t = "level", level = 25, frac = 0.5 } } },
} })
Polestar.RegisterGuide({ id = "test/gold", pack = "test", title = "Gold", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Save", when = { { k = "money", op = ">=", n = 100000 } }, goals = { { t = "complete", quest = 9003, title = "Gold" } } },
	{ title = "Later", goals = { { t = "complete", quest = 9004, title = "Later" } } },
} })
E.OpenTab("test/xp", false)
E.OpenTab("test/gold", false)
stub.advance(10)
local r = {}
local seen = {}
local isOn2 = C_QuestLog.IsQuestFlaggedCompleted
C_QuestLog.IsQuestFlaggedCompleted = function(q)
	if not guardRead() then seen[q] = (seen[q] or 0) + 1 end
	return isOn2(q)
end
seen = {}
stub.fire("PLAYER_XP_UPDATE", "player")
stub.advance(0.6)
r.xpLevelGuide = seen[9002] or 0
r.xpGoldGuide = seen[9004] or 0
seen = {}
stub.fire("PLAYER_MONEY")
stub.advance(0.6)
r.moneyLevelGuide = seen[9002] or 0
r.moneyGoldGuide = (seen[9003] or 0) + (seen[9004] or 0)
emit(r)`);
	assert.equal(out.xpGoldGuide, 0, 'XP does not weigh a guide with no XP goal');
	assert.ok(out.xpLevelGuide > 0, 'XP weighs the guide with a level goal');
	assert.equal(out.moneyLevelGuide, 0, 'money does not weigh a guide with no money predicate');
	assert.ok(out.moneyGoldGuide > 0, 'money weighs the guide whose step asks for it');
});

test('several tabs behind weighed by one full pass: one a frame', () => {
	const out = run(`
for _, q in ipairs({ 9101, 9102, 9103 }) do
	Polestar.RegisterGuide({ id = "test/more" .. q, pack = "test", title = "More " .. q, minLevel = 1, maxLevel = 60, steps = {
		{ title = "Work", goals = { { t = "complete", quest = q, title = "Work " .. q } } },
	} })
	E.OpenTab("test/more" .. q, false)
end
stub.advance(10)
local perFrame = {}
local isOn3 = C_QuestLog.IsQuestFlaggedCompleted
C_QuestLog.IsQuestFlaggedCompleted = function(q)
	if q >= 9101 and q <= 9103 and not guardRead() then perFrame[q] = true end
	return isOn3(q)
end
stub.fire("SPELLS_CHANGED")
local worst, total = 0, 0
for _ = 1, 40 do
	perFrame = {}
	stub.advance(1 / 30)
	local n = 0
	for _ in pairs(perFrame) do n = n + 1 end
	total = total + n
	if n > worst then worst = n end
end
emit({ worst = worst, total = total })`);
	assert.equal(out.worst, 1, 'no frame weighs two of the tabs behind');
	assert.ok(out.total >= 3, 'all three are weighed');
});

const EXTRA = `
Polestar.RegisterGuide({ id = "test/flag", pack = "test", title = "Flag", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Gate", when = { { k = "turnedin", q = 5555, neg = true } }, goals = { { t = "goto", map = 1413, x = 90, y = 50, text = "Gate" } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
Polestar.RegisterGuide({ id = "test/lvl", pack = "test", title = "Lvl", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Low", when = { { k = "level", op = "<", n = 21 } }, goals = { { t = "goto", map = 1413, x = 90, y = 50, text = "Low" } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
Polestar.RegisterGuide({ id = "test/ready", pack = "test", title = "Ready", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Wait", when = { { k = "complete", q = 7777, neg = true } }, goals = { { t = "goto", map = 1413, x = 90, y = 50, text = "Wait" } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
E.OpenTab("test/flag", false)
E.OpenTab("test/lvl", false)
E.OpenTab("test/ready", false)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
`;

test('a count moved before an XP tick still weighs the tab behind at the log update after it', () => {
	const out = run(`${EXTRA}
-- A guide that reads XP is open, so the XP tick asks for a pass (a quiet one) that reads the log first.
Polestar.RegisterGuide({ id = "test/xp", pack = "test", title = "Xp", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Work", goals = { { t = "complete", quest = 9002, title = "Work" }, { t = "level", level = 25, frac = 0.5 } } },
} })
E.OpenTab("test/xp", false)
stub.advance(10)
local o = w.log[9001].objectives[1]
o.numFulfilled, o.finished = 5, true
stub.fire("PLAYER_XP_UPDATE", "player")
stub.advance(0.6)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
emit({ step = E.GetTabs()[2].stepIndex })`);
	assert.equal(out.step, 2, 'ready to hand in: the hand-in step');
});

test('a quest the guide behind reads only in a predicate (`when complete`) moving weighs it on quiet events alone', () => {
	const out = run(`${EXTRA}
local before = E.GetTabs()[5].stepIndex
w.finish(7777)
stub.advance(0.6)
emit({ before = before, step = E.GetTabs()[5].stepIndex })`);
	assert.equal(out.before, 1);
	assert.equal(out.step, 2);
});

test('a switch to a tab left unweighed shows a fresh step, announced once', () => {
	const out = run(`${EXTRA}
w.completed[5555] = true
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
local ev = {}
for _, e in ipairs({ "STEP_CHANGED", "GUIDE_CHANGED" }) do Polestar.On(e, function(...) ev[#ev + 1] = e .. ":" .. tostring((...)) end) end
E.SelectTab(3)
emit({ shown = E.GetStepIndex(), ev = table.concat(ev, ",") })`);
	assert.equal(out.shown, 2);
	assert.equal(out.ev, 'GUIDE_CHANGED:test/flag,STEP_CHANGED:2');
});

test('a level seen through an XP tick alone weighs the tab behind', () => {
	const out = run(`${EXTRA}
w.level = 21
stub.fire("PLAYER_XP_UPDATE", "player")
stub.advance(0.6)
emit({ step = E.GetTabs()[4].stepIndex })`);
	assert.equal(out.step, 2, 'the step for characters under 21 is passed');
});

test('the objective lines renamed or re-counted (the flags the same) weigh the tab behind', () => {
	const out = run(`
local r = {}
w.log[9001].objectives[1].text = "Something else entirely"
r.label = weigh("QUEST_LOG_UPDATE")
w.log[9001].objectives[1].numRequired = 6
r.required = weigh("QUEST_LOG_UPDATE")
emit(r)`);
	assert.ok(out.label > 0, 'another label');
	assert.ok(out.required > 0, 'another required count');
});

test('a flag read in a predicate flipping with only a log update advances the tab behind, and its card is current', () => {
	const out = run(`${EXTRA}
w.completed[5555] = true
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
local card
for _, c in ipairs(E.OtherTabPlaces()) do if c.guideId == "test/flag" then card = c.step end end
emit({ step = E.GetTabs()[3].stepIndex, card = card })`);
	assert.equal(out.step, 2);
	assert.equal(out.card, 2);
});

test('closing the shown tab announces its neighbour once, at its current step', () => {
	const out = run(`${EXTRA}
E.MoveTab(3, 2)
stub.advance(1)
w.completed[5555] = true
stub.fire("SPELLS_CHANGED")
stub.advance(0.05)
local ev = {}
for _, e in ipairs({ "STEP_CHANGED", "GUIDE_CHANGED", "WAYPOINT_CHANGED" }) do
	Polestar.On(e, function(...) ev[#ev + 1] = e .. ":" .. tostring((...) and type((...)) == "table" and ((...).y) or (...)) end)
end
E.CloseTab(1)
emit({ ev = table.concat(ev, ","), step = E.GetStepIndex(), id = E.GetGuide().id })`);
	assert.equal(out.id, 'test/flag');
	assert.equal(out.step, 2);
	assert.doesNotMatch(out.ev, /STEP_CHANGED:1/, out.ev);
	assert.equal((out.ev.match(/STEP_CHANGED/g) || []).length, 1, out.ev);
});

test('a wait goal on a tab behind ends on time, with nothing but log updates around it', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/wait", pack = "test", title = "Wait", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Wait", goals = { { t = "wait", seconds = 25 } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
E.OpenTab("test/wait", false)
stub.advance(3)
local r = { start = E.GetTabs()[3].stepIndex }
for _ = 1, 35 do
	stub.fire("QUEST_LOG_UPDATE")
	stub.advance(1)
end
r.after = E.GetTabs()[3].stepIndex
emit(r)`);
	assert.equal(out.start, 1);
	assert.equal(out.after, 2);
});

test('a full pass leaves the log unread on its own frame', () => {
	const out = run(`
local reads = 0
local get = C_QuestLog.GetQuestObjectives
C_QuestLog.GetQuestObjectives = function(...)
	if debug.traceback():find("'evaluate'", 1, true) then reads = reads + 1 end
	return get(...)
end
for q = 8001, 8030 do w.onQuest(q, { 3 }, "Filler " .. q) end
stub.fire("QUEST_LOG_UPDATE")
stub.advance(5)
-- Only the reads made by the evaluation the event asks for (evaluate) count: the tabs behind follow in frames of their own.
reads = 0
stub.fire("SPELLS_CHANGED")
stub.advance(0.05)
emit({ frame = reads })`);
	assert.ok(out.frame < 10, 'the foreground frame of a full pass reads ' + out.frame + ' quests');
});

test('a quest silently leaving the log (no removed event) weighs the tab behind at the log update', () => {
	const out = run(`
w.log[7777] = nil
r = weigh("QUEST_LOG_UPDATE")
emit({ weighed = r })`);
	assert.ok(out.weighed > 0);
});

test('a partial count crossing a goal\'s upto while the line stays unfinished advances the tab behind', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/upto", pack = "test", title = "Upto", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Some", goals = { { t = "kill", quest = 9005, oi = 1, upto = 2, target = "Boar", count = 2 } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
w.onQuest(9005, { 5 }, "Some")
E.OpenTab("test/upto", false)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
local r = { start = E.GetTabs()[3].stepIndex }
w.log[9005].objectives[1].numFulfilled = 2
stub.fire("QUEST_WATCH_UPDATE", 9005)
stub.advance(0.6)
r.after = E.GetTabs()[3].stepIndex
emit(r)`);
	assert.equal(out.start, 1);
	assert.equal(out.after, 2);
});

test('a quest flagged done silently that closes one the guide behind waits for (`when available`, closedBy) advances the tab behind', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/avail", pack = "test", title = "Avail", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Offered", when = { { k = "available", q = 5556, closedBy = { 5555 } } }, goals = { { t = "goto", map = 1413, x = 90, y = 50, text = "Offered" } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
E.OpenTab("test/avail", false)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
local r = { start = E.GetTabs()[3].stepIndex }
w.completed[5555] = true
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
r.after = E.GetTabs()[3].stepIndex
emit(r)`);
	assert.equal(out.start, 1);
	assert.equal(out.after, 2, 'the closing quest is done: the step is not offered any more');
});

test('two lines whose counts change from (0, 131) to (1, 0) still cross a goal\'s upto on the first line', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/upto2", pack = "test", title = "Upto2", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Some", goals = { { t = "kill", quest = 9006, oi = 1, upto = 1, target = "Boar", count = 5 } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
w.onQuest(9006, { 5, 200 }, "Some")
w.log[9006].objectives[2].numFulfilled = 131
E.OpenTab("test/upto2", false)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
local r = { start = E.GetTabs()[3].stepIndex }
w.log[9006].objectives[1].numFulfilled = 1
w.log[9006].objectives[2].numFulfilled = 0
stub.fire("QUEST_WATCH_UPDATE", 9006)
stub.advance(0.6)
r.after = E.GetTabs()[3].stepIndex
emit(r)`);
	assert.equal(out.start, 1);
	assert.equal(out.after, 2);
});

test('a quiet pass reads the quest log entries once, for the active guide and the tabs behind together', () => {
	const out = run(`
local reads, info = 0, C_QuestLog.GetInfo
C_QuestLog.GetInfo = function(...) reads = reads + 1 return info(...) end
local entries = C_QuestLog.GetNumQuestLogEntries()
w.progress(7777, 1, 4)
stub.fire("QUEST_WATCH_UPDATE", 7777)
stub.advance(0.6)
emit({ reads = reads, entries = entries })`);
	assert.ok(out.entries >= 2);
	assert.ok(out.reads <= out.entries, `${out.reads} reads for ${out.entries} entries`);
});

test('a quest the guide behind works on, held under a collapsed log header, turning ready advances the tab behind', () => {
	const out = run(`
stub.quests.collapsed[9001] = true
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
local r = { start = E.GetTabs()[2].stepIndex }
w.log[9001].objectives[1].numFulfilled, w.log[9001].objectives[1].finished = 5, true
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
r.after = E.GetTabs()[2].stepIndex
emit(r)`, ['stub_world.lua', 'stub_quests.lua']);
	assert.equal(out.start, 1);
	assert.equal(out.after, 2, 'ready to hand in: the hand-in step, without selecting the tab');
});

test('objective labels arriving late on a quest held under a collapsed header advance the tab behind', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/labels", pack = "test", title = "Labels", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Boar", goals = { { t = "kill", quest = 9007, oi = 1, target = "Boar", count = 5 } } },
	{ title = "After", goals = { { t = "goto", map = 1413, x = 91, y = 50, text = "After" } } },
} })
w.onQuest(9007, { 5, 5 }, "Beasts")
local objs = w.log[9007].objectives
objs[1].text, objs[1].numFulfilled = "", 0
objs[2].text, objs[2].numFulfilled, objs[2].finished = "", 5, true
stub.quests.collapsed[9007] = true
E.OpenTab("test/labels", false)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
local r = { start = E.GetTabs()[3].stepIndex }
objs[1].text, objs[2].text = "Wolf slain", "Boar slain"
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
r.after = E.GetTabs()[3].stepIndex
emit(r)`, ['stub_world.lua', 'stub_quests.lua']);
	assert.equal(out.start, 1);
	assert.equal(out.after, 2, 'the Boar goal reads the finished line now');
});

test('a quest of the guide behind that fails under a collapsed header weighs the tab behind', () => {
	const out = run(`
stub.quests.collapsed[9001] = true
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
local isFailed = C_QuestLog.IsFailed
local reads = 0
C_QuestLog.IsFailed = function(q)
	if q == 9001 and not guardRead() then reads = reads + 1 end
	return q == 9001 or (isFailed and isFailed(q)) or false
end
weigh("QUEST_LOG_UPDATE")
emit({ weighed = weighed, reads = reads })`, ['stub_world.lua', 'stub_quests.lua']);
	assert.ok(out.weighed > 0, 'the tab behind is weighed');
	assert.ok(out.reads > 0, 'and notes the failure, so abandoning the quest is not read as skipping it');
});

test('a quest of a later step of the guide behind, held under a collapsed header, weighs the tab behind', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/later", pack = "test", title = "Later", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Far", goals = { { t = "goto", map = 1413, x = 92, y = 50, text = "Far" } } },
	{ title = "Work", goals = { { t = "complete", quest = 9009, title = "Later Work" } } },
} })
w.onQuest(9009, { 5 }, "Later Work")
stub.quests.collapsed[9009] = true
E.OpenTab("test/later", false)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
local reads, objectives = 0, C_QuestLog.GetQuestObjectives
C_QuestLog.GetQuestObjectives = function(q)
	if q == 9009 and not guardRead() then reads = reads + 1 end
	return objectives(q)
end
w.log[9009].objectives[1].numFulfilled, w.log[9009].objectives[1].finished = 5, true
weigh("QUEST_LOG_UPDATE")
emit(reads)`, ['stub_world.lua', 'stub_quests.lua']);
	assert.ok(out > 0, 'its lines are read by an evaluation of the tab');
});

test('one header collapsed while another with as many quests is expanded: the hidden quest still weighs the tab behind', () => {
	const out = run(`
w.onQuest(9010, { 5 }, "Elsewhere")
stub.quests.collapsed[9010] = true
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
stub.quests.collapsed[9001], stub.quests.collapsed[9010] = true, nil
stub.fire("QUEST_LOG_UPDATE")
stub.advance(10)
w.log[9001].objectives[1].numFulfilled, w.log[9001].objectives[1].finished = 5, true
weigh("QUEST_LOG_UPDATE")
emit({ weighed = weighed, step = behindStep() })`, ['stub_world.lua', 'stub_quests.lua']);
	assert.ok(out.weighed > 0);
	assert.equal(out.step, 2, 'ready to hand in: the hand-in step');
});

test('skill-ups keep the active guide current while only re-evaluating background tabs whose own skills changed (#6729)', () => {
	const out = run(`
w.learnSkill(186, "Mining", 200, 225)
w.learnSkill(356, "Fishing", 75, 75)
Polestar.RegisterGuide({ id = "test/active-skill", pack = "test", title = "Active Skill", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Mine", goals = { { t = "skill", skill = "Mining", skillLine = 186, level = 230 } } },
} })
Polestar.RegisterGuide({ id = "test/bg-mining", pack = "test", title = "Bg Mining", minLevel = 1, maxLevel = 60, steps = {
	{ title = "M", goals = { { t = "skill", skill = "Mining", skillLine = 186, level = 230 }, { t = "complete", quest = 9011, title = "M" } } },
} })
Polestar.RegisterGuide({ id = "test/bg-fishing", pack = "test", title = "Bg Fishing", minLevel = 1, maxLevel = 60, steps = {
	{ title = "F", goals = { { t = "train", skill = "Fishing", skillLine = 356, rank = 2 }, { t = "complete", quest = 9012, title = "F" } } },
} })
E.SetGuide("test/active-skill")
E.OpenTab("test/bg-mining", false)
E.OpenTab("test/bg-fishing", false)
stub.advance(10)
local seen = {}
local isOn4 = C_QuestLog.IsQuestFlaggedCompleted
C_QuestLog.IsQuestFlaggedCompleted = function(q)
	if not guardRead() then seen[q] = (seen[q] or 0) + 1 end
	return isOn4(q)
end
seen = {}
w.skillUp(186, 201)
stub.advance(0.6)
local miningUp = { plain = seen[9001] or 0, mining = seen[9011] or 0, fishing = seen[9012] or 0, cur = E.GetStepView(1).goals[1].progress.cur }

seen = {}
w.learnSkill(185, "Cooking", 1, 75)
stub.advance(0.6)
local unrelatedUp = { plain = seen[9001] or 0, mining = seen[9011] or 0, fishing = seen[9012] or 0 }

seen = {}
w.learnSkill(356, "Fishing", 75, 150)
stub.advance(0.6)
local capUp = { plain = seen[9001] or 0, mining = seen[9011] or 0, fishing = seen[9012] or 0 }
emit({ miningUp = miningUp, unrelatedUp = unrelatedUp, capUp = capUp })`);
	assert.equal(out.miningUp.cur, 201, 'active tab reflects the new skill rank');
	assert.ok(out.miningUp.mining > 0, 'background tab reading Mining re-evaluates');
	assert.equal(out.miningUp.fishing, 0, 'background tab reading Fishing is skipped on Mining skill-up');
	assert.equal(out.miningUp.plain, 0, 'background tab with no skills is skipped on Mining skill-up');
	assert.deepEqual(out.unrelatedUp, { plain: 0, mining: 0, fishing: 0 }, 'learning an unrelated skill leaves every tab behind unweighed');
	assert.ok(out.capUp.fishing > 0, 'raising Fishing maxRank weighs the tab training Fishing');
	assert.equal(out.capUp.mining, 0, 'Mining tab is skipped when Fishing cap rises');
	assert.equal(out.capUp.plain, 0, 'plain tab is skipped when Fishing cap rises');
});

test('quiet log, xp and money ticks do not poll GetSkillRank for background tabs (#6729)', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/bg-unlearned-prof", pack = "test", title = "Bg Prof", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Fish", goals = { { t = "accept", quest = 9013, profLine = 356 } } },
} })
E.OpenTab("test/bg-unlearned-prof", false)
stub.advance(10)
local calls = 0
local orig = Polestar.Compat.GetSkillRank
Polestar.Compat.GetSkillRank = function(sk, ...)
	if sk == 356 then calls = calls + 1 end
	return orig(sk, ...)
end
w.progress(7777, 1, 2)
stub.fire("QUEST_WATCH_UPDATE", 7777)
stub.advance(0.6)
stub.fire("PLAYER_XP_UPDATE", "player")
stub.advance(0.6)
stub.fire("PLAYER_MONEY")
stub.advance(0.6)
emit({ calls = calls })`);
	assert.equal(out.calls, 0, 'non-skill quiet ticks must not call GetSkillRank on background tabs');
});

test('a failing background tab does not stall the remaining queued background tabs', () => {
	const out = run(`
Polestar.RegisterGuide({ id = "test/bg-crash", pack = "test", title = "Crash", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Step 1", goals = { { t = "accept", quest = 9020, title = "Crash" } } },
} })
Polestar.RegisterGuide({ id = "test/bg-survivor", pack = "test", title = "Survivor", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Step 1", goals = { { t = "accept", quest = 9021, title = "Survivor" } } },
	{ title = "Step 2", goals = { { t = "complete", quest = 9021, title = "Survivor" } } },
} })
E.OpenTab("test/bg-crash", false)
E.OpenTab("test/bg-survivor", false)
stub.advance(10)

local caught = {}
geterrorhandler = function() return function(e) caught[#caught + 1] = tostring(e) end end

-- Inject a fault only while test/bg-crash evaluates quest 9020.
local origOn = C_QuestLog.IsOnQuest
C_QuestLog.IsOnQuest = function(id)
	if id == 9020 then error("boom-bg-queue", 0) end
	return origOn(id)
end

-- Accept quest 9021 (completes Step 1 of test/bg-survivor) and trigger a full evaluation so all background tabs queue.
w.onQuest(9021, { 1 }, "Survivor Quest")
stub.fire("PLAYER_LEVEL_UP", 21)
stub.advance(10)
C_QuestLog.IsOnQuest = origOn

local activeId = E.GetGuide() and E.GetGuide().id
local survivorStep
for _, tab in ipairs(E.GetTabs()) do
	if tab.guideId == "test/bg-survivor" then
		survivorStep = tab.stepIndex
	end
end
emit({ activeId = activeId, survivorStep = survivorStep, errors = #caught })`);
	assert.equal(out.activeId, 'test/active', 'active tab remains untouched');
	assert.equal(out.survivorStep, 2, 'queued background tab after the crashing one still drained and advanced to step 2');
	assert.ok(out.errors >= 1, 'error from crashing tab was still reported');
});
