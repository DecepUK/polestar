'use strict';
// Regression tests for RoutePlan.lua P0/P1 fixes and QuestRoom whenPassed wording:
// - P0-1: Plan.OpensAhead protects `preAll` prerequisites (not dead `preAny`)
// - P0-2: build() filters `dungeonSkipped` steps (matching chainQuests/OffRoute)
//         and does not promise unmet `when rep` turn-ins as ahead
// - P1-3: Engine auto-passed `whenPassed` steps return status "passed" instead
//         of falsely accusing the player of skipping ("skipped")

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function runPlan(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		script: `
stub.login()
local P = Polestar
local R = P.RoutePlan
local w = stub.world
P.Compat.GetPlayerInfo = function() return { cls = "WARRIOR", class = "WARRIOR", race = "Human", faction = "Alliance", level = 45 } end
${script}`,
	}).emitted[0];
}

test('clean-up protects the suggested leveling route with only a hand-in tab open (#3909)', () => {
	const out = runPlan(`
local side = { id = "t/side", category = "Dungeon", lookup = { kind = "handin", id = "test" }, steps = {} }
local current = { id = "t/current", next = "t/later", steps = {} }
local later = { id = "t/later", steps = {
	{ goals = { { t = "turnin", quest = 196 }, { t = "kill", quest = 192 } } },
} }
local guides = { [side.id] = side, [current.id] = current, [later.id] = later }
P.Guides.Get = function(id) return guides[id] end
P.Guides.List = function() return { side, current, later } end
P.Guides.Suggest = function() return current.id end
P.Engine.GetGuide = function() return side end
P.Engine.GetLiveStep = function() return 1 end
P.Engine.TabLiveSteps = function() return { { guide = side, live = 1 } } end
w.onQuest(196, {}, "Raptor Mastery")
w.onQuest(192, {}, "Panther Mastery")
w.onQuest(999, {}, "Stray Quest")
local function ids(list)
	local result = {}
	for _, row in ipairs(list) do result[#result + 1] = row.quest end
	table.sort(result)
	return result
end
R.Invalidate()
local result = { off = ids(R.OffRoute()), room = ids(R.Unneeded()), menu = ids(R.Unneeded(true)) }
P.Guides.Suggest = function() return nil end
R.Invalidate()
result.noRoute = ids(R.Unneeded())
-- An explicit leveling tab takes precedence over any suggested route.
local chosen = { id = "t/chosen", steps = { { goals = { { t = "turnin", quest = 999 } } } } }
P.Engine.TabLiveSteps = function() return { { guide = side, live = 1 }, { guide = chosen, live = 1 } } end
P.Guides.Suggest = function() error("a leveling tab is already open") end
R.Invalidate()
result.chosen = ids(R.Unneeded())
P.Engine.TabLiveSteps = function() return { { guide = side, live = 1 } } end
P.Guides.Suggest = function() return current.id end
guides[later.id] = nil
R.Invalidate()
result.pending = R.Unneeded() == nil
emit(result)`);
	assert.deepEqual(out.off, [999]);
	assert.deepEqual(out.room, [999]);
	assert.deepEqual(out.menu, [999]);
	assert.deepEqual(out.noRoute, [192, 196, 999]);
	assert.deepEqual(out.chosen, [192, 196]);
	assert.equal(out.pending, true);
});

test('P0-1: Plan.OpensAhead protects preAll prerequisites in Plan.Unneeded', () => {
	const out = runPlan(`
local guideA = { id = "t/a", title = "Hillsbrad", next = "t/b", steps = {
	{ goals = { { t = "turnin", quest = 544 } } },
	{ goals = { { t = "turnin", quest = 2 } } },
	{ goals = { { t = "accept", quest = 545, preAll = { 544, 93680 } } } },
} }
local guideB = { id = "t/b", title = "Arathi", steps = {
	{ goals = { { t = "accept", quest = 598, preAll = { 596, 629 } } } },
} }
local guides = { [guideA.id] = guideA, [guideB.id] = guideB }
P.Guides.Get = function(id) return guides[id] end
P.Guides.List = function() return { guideA, guideB } end
P.Engine.GetGuide = function() return guideA end
local live = 2
P.Engine.GetLiveStep = function() return live end
P.Engine.GetStepIndex = function() return live end
w.onQuest(544, {}, "Prison Break In")
w.onQuest(629, {}, "The Vile Reef")
w.onQuest(999, {}, "Stray Quest")
R.Invalidate()
local function ids(list)
	local o = {}
	for i, u in ipairs(list or {}) do o[i] = u.quest end
	return o
end
local opensBefore = { q544 = R.OpensAhead(544), q629 = R.OpensAhead(629), q999 = R.OpensAhead(999) }
local unneededBefore = ids(R.Unneeded())
live = 4
R.Invalidate()
local opensAfter = { q544 = R.OpensAhead(544), q629 = R.OpensAhead(629) }
local unneededAfter = ids(R.Unneeded())
emit({ opensBefore = opensBefore, unneededBefore = unneededBefore, opensAfter = opensAfter, unneededAfter = unneededAfter })`);

	assert.deepEqual(out.opensBefore, { q544: true, q629: true, q999: false });
	assert.deepEqual(out.unneededBefore, [999], 'both preAll prerequisites are protected from Unneeded');
	assert.deepEqual(out.opensAfter, { q544: false, q629: true }, 'past step 3: 544 no longer opens ahead, 629 still opens in guideB');
	assert.deepEqual(out.unneededAfter, [544, 999]);
});

test('P0-2a: build() filters dungeonSkipped steps consistently with OffRoute', () => {
	const out = runPlan(`
local guideA = { id = "t/a", title = "Barrens", next = "t/b", steps = {
	{ goals = { { t = "goto", map = 1413, x = 50, y = 50 } } },
	{ when = { { k = "dungeon", map = 43, name = "Wailing Caverns" } }, goals = {
		{ t = "accept", quest = 959, carriedTo = "t/b" },
	} },
} }
local guideB = { id = "t/b", title = "Later", steps = {
	{ when = { { k = "dungeon", map = 43, name = "Wailing Caverns" } }, goals = {
		{ t = "turnin", quest = 959 },
	} },
} }
local guides = { [guideA.id] = guideA, [guideB.id] = guideB }
P.Guides.Get = function(id) return guides[id] end
P.Guides.List = function() return { guideA, guideB } end
P.Engine.GetGuide = function() return guideA end
P.Engine.GetLiveStep = function() return 1 end
P.Engine.GetStepIndex = function() return 1 end
local answer = false
P.Engine.DungeonAnswer = function(map) if map == 43 then return answer end return nil end
w.onQuest(959, {}, "Trouble at the Docks")
R.Invalidate()
local skippedTurnIn = R.GetTurnIn(959).status
local skippedOff = #R.OffRoute()
local skippedUnneeded = #(R.Unneeded() or {})
answer = true
P.Fire("DUNGEON_ANSWERED")
local runTurnIn = R.GetTurnIn(959).status
local runOff = #R.OffRoute()
local runUnneeded = #(R.Unneeded() or {})
emit({ skippedTurnIn = skippedTurnIn, skippedOff = skippedOff, skippedUnneeded = skippedUnneeded,
	runTurnIn = runTurnIn, runOff = runOff, runUnneeded = runUnneeded })`);

	assert.equal(out.skippedTurnIn, 'unplanned', 'skipped dungeon step must not promise later turn-in');
	assert.equal(out.skippedOff, 1, 'OffRoute agrees quest is off-route when dungeon is skipped');
	assert.equal(out.skippedUnneeded, 1, 'Unneeded agrees quest has no planned turn-in when dungeon is skipped');
	assert.equal(out.runTurnIn, 'later', 'when dungeon is run, GetTurnIn promises later turn-in');
	assert.equal(out.runOff, 0);
	assert.equal(out.runUnneeded, 0);
});

test('P0-2b: unmet when rep turn-in does not falsely promise ahead and updates when standing rises', () => {
	const out = runPlan(`
local guideA = { id = "t/a", title = "Felwood", next = "t/b", steps = {
	{ goals = { { t = "accept", quest = 8470, optional = true, carriedTo = "t/b" } } },
	{ when = { { k = "rep", faction = 576, standing = 4 } }, goals = { { t = "turnin", quest = 8470 } } },
} }
local guideB = { id = "t/b", title = "Winterspring", steps = {
	{ when = { { k = "rep", faction = 576, standing = 4 } }, goals = { { t = "turnin", quest = 8470 } } },
} }
local guides = { [guideA.id] = guideA, [guideB.id] = guideB }
P.Guides.Get = function(id) return guides[id] end
P.Guides.List = function() return { guideA, guideB } end
P.Engine.GetGuide = function() return guideA end
P.Engine.GetLiveStep = function() return 1 end
P.Engine.GetStepIndex = function() return 1 end
w.onQuest(8470, {}, "Deadwood Ritual Totem")
w.setRep(576, "Timbermaw Hold", 3, -500, -3000, 0) -- Unfriendly (< Neutral 4)
R.Invalidate()
local below = R.GetTurnIn(8470).status
local belowCarried = #(R.Carried() or {})
w.setRep(576, "Timbermaw Hold", 4, 100, 0, 3000) -- Neutral (4)
local neutral = R.GetTurnIn(8470).status
local neutralCarried = #(R.Carried() or {})
emit({ below = below, belowCarried = belowCarried, neutral = neutral, neutralCarried = neutralCarried })`);

	assert.equal(out.below, 'unplanned', 'below Neutral: rep-gated turn-ins are not promised ahead');
	assert.equal(out.belowCarried, 1, 'finished quest with unmet rep turn-in surfaces in Carried');
	assert.equal(out.neutral, 'future', 'at Neutral: rep-gated turn-in becomes future immediately');
	assert.equal(out.neutralCarried, 0);
});

test('P1-3: whenPassed steps return status "passed" instead of "skipped" and QuestRoom explains condition unmet', () => {
	const out = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local P = Polestar
local R = P.RoutePlan
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 42.5, 36.0)
w.setLevel(55)
P.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
P.Set("behavior.suggestFrom", "test")
P.RegisterGuide({ id = "test/a", pack = "test", title = "Steppes", category = "Leveling", minLevel = 50, maxLevel = 60, steps = {
	{ goals = { { t = "goto", map = 1429, x = 40, y = 40 } } },
	{ when = { { k = "complete", q = 4283 } }, goals = { { t = "turnin", quest = 4283, title = "FIFTY! YEP!" } } },
	{ goals = { { t = "turnin", quest = 4284, title = "Manual Skip Quest" } } },
	{ goals = { { t = "goto", map = 1429, x = 50, y = 50 } } },
} })
assert(P.Guides.Get("test/a"), "test/a must register")
w.onQuest(4283, {}, "FIFTY! YEP!")
w.onQuest(4284, {}, "Manual Skip Quest")
stub.login()
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)
local E = P.Engine
E.OpenTab("test/a", true)
stub.advance(0.6)
E.GetLiveStep = function() return 4 end
E.GetStepIndex = function() return 4 end
-- Step 2 was auto-passed by Engine (both skipped and whenPassed marked); step 3 was manually skipped by player.
P.CharState().skipped = { ["test/a"] = { [2] = true, [3] = true } }
P.CharState().whenPassed = { ["test/a"] = { [2] = true } }
R.Invalidate()
local rAuto = R.GetTurnIn(4283)
local rManual = R.GetTurnIn(4284)
local descAuto = R.Describe(rAuto)
local descManual = R.Describe(rManual)
local carried = {}
for _, c in ipairs(R.Carried() or {}) do carried[c.quest] = c.status end
local changed = 0
P.On("CARRIED_CHANGED", function() changed = changed + 1 end)
R.CheckCarried()
local stable = changed
P.UI.ShowQuestRoom()
local whyByQuest = {}
for _, row in ipairs(PolestarQuestRoom.rows) do
	if row:IsShown() then whyByQuest[row.psQuest] = row.Why:GetText() end
end
emit({
	autoStatus = rAuto.status,
	manualStatus = rManual.status,
	descAuto = descAuto,
	descManual = descManual,
	carriedAuto = carried[4283],
	carriedManual = carried[4284],
	stable = stable,
	whyAuto = whyByQuest[4283],
	whyManual = whyByQuest[4284],
})`,
	}).emitted[0];

	assert.equal(out.autoStatus, 'passed', 'Engine auto-passed conditional step must not return skipped');
	assert.equal(out.manualStatus, 'skipped', 'Player manual skip keeps skipped status');
	assert.doesNotMatch(out.descAuto, /Skipped turn-in/, 'Describe must not accuse player of skipping');
	assert.match(out.descManual, /Skipped turn-in/);
	assert.equal(out.carriedAuto, 'passed');
	assert.equal(out.carriedManual, 'skipped');
	assert.equal(out.stable, 0, 'CheckCarried signature agrees with Carried() for passed quests');
	assert.doesNotMatch(out.whyAuto, /You skipped/, 'QuestRoom must not say "You skipped its hand-in" for whenPassed');
	assert.match(out.whyAuto, /condition did not hold/i);
	assert.equal(out.whyManual, 'You skipped its hand-in');
});

test('negated !dungeon steps are excluded when running the dungeon, and whenPassed on rep steps stays "passed"', () => {
	const out = runPlan(`
local guideA = { id = "t/a", title = "Loch Modan", steps = {
	{ goals = { { t = "goto", map = 1432, x = 50, y = 50 } } },
	{ when = { { k = "dungeon", map = 36, name = "The Deadmines", neg = true } }, goals = {
		{ t = "turnin", quest = 155 },
	} },
	{ when = { { k = "rep", faction = 576, standing = 4 } }, goals = {
		{ t = "turnin", quest = 8470 },
	} },
} }
local guides = { [guideA.id] = guideA }
P.Guides.Get = function(id) return guides[id] end
P.Guides.List = function() return { guideA } end
P.Engine.GetGuide = function() return guideA end
local live = 1
P.Engine.GetLiveStep = function() return live end
P.Engine.GetStepIndex = function() return live end
local answer = true
P.Engine.DungeonAnswer = function(map) if map == 36 then return answer end return nil end
w.onQuest(155, {}, "The Defias Brotherhood")
w.onQuest(8470, {}, "Deadwood Ritual Totem")
R.Invalidate()
local negWhileRun = R.GetTurnIn(155).status
answer = false
P.Fire("DUNGEON_ANSWERED")
local negWhileSkip = R.GetTurnIn(155).status

-- Step 3 (rep-gated) was auto-passed while Unfriendly: status must be "passed" both below and at Neutral.
live = 4
P.CharState().skipped = { ["t/a"] = { [3] = true } }
P.CharState().whenPassed = { ["t/a"] = { [3] = true } }
w.setRep(576, "Timbermaw Hold", 3, -500, -3000, 0)
R.Invalidate()
local passedBelow = R.GetTurnIn(8470).status
w.setRep(576, "Timbermaw Hold", 4, 100, 0, 3000)
local passedNeutral = R.GetTurnIn(8470).status
emit({ negWhileRun = negWhileRun, negWhileSkip = negWhileSkip, passedBelow = passedBelow, passedNeutral = passedNeutral })`);

	assert.equal(out.negWhileRun, 'unplanned', 'when !dungeon alternate turn-in is excluded while running the dungeon');
	assert.equal(out.negWhileSkip, 'future', 'when !dungeon alternate turn-in is planned when skipping the dungeon');
	assert.equal(out.passedBelow, 'passed', 'recorded whenPassed on rep step reports passed even while still below Neutral');
	assert.equal(out.passedNeutral, 'passed', 'recorded whenPassed stays passed at Neutral when no later rep step exists');
});

test('QuestRoom refreshes on UPDATE_FACTION and revalidates selected quests before bulk abandonment', () => {
	const out = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local P = Polestar
local R = P.RoutePlan
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 42.5, 36.0)
w.setLevel(55)
P.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
P.Set("behavior.suggestFrom", "test")
P.RegisterGuide({ id = "test/rep", pack = "test", title = "Felwood", category = "Leveling", minLevel = 50, maxLevel = 60, steps = {
	{ goals = { { t = "goto", map = 1429, x = 40, y = 40 } } },
	{ when = { { k = "rep", faction = 576, standing = 4 } }, goals = { { t = "turnin", quest = 8470, title = "Deadwood Ritual Totem" } } },
} })
w.onQuest(8470, {}, "Deadwood Ritual Totem")
w.setRep(576, "Timbermaw Hold", 3, -500, -3000, 0) -- Unfriendly
stub.login()
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)
local E = P.Engine
E.OpenTab("test/rep", true)
stub.advance(0.6)
E.GetLiveStep = function() return 1 end
E.GetStepIndex = function() return 1 end
R.Invalidate()

local abandoned = {}
P.Compat.AbandonQuest = function(q) abandoned[#abandoned + 1] = q; return true end

P.UI.ShowQuestRoom()
local function visibleIds()
	local ids = {}
	for _, r in ipairs(PolestarQuestRoom.rows) do
		if r:IsShown() then ids[#ids + 1] = r.psQuest end
	end
	return ids
end
local beforeIds = visibleIds()
-- User selects 8470 while Unfriendly.
PolestarQuestRoom.SelectAll:Click()
-- Standing rises to Neutral BEFORE any manual refresh; clicking Abandon selected must revalidate and skip abandoning 8470.
w.setRep(576, "Timbermaw Hold", 4, 100, 0, 3000)
PolestarQuestRoom.AbandonPicked:Click()
local afterAbandonIds = visibleIds()

-- Drop standing back to Unfriendly, fire UPDATE_FACTION, and verify the open room refreshes automatically.
w.setRep(576, "Timbermaw Hold", 3, -500, -3000, 0)
stub.fire("UPDATE_FACTION")
local afterUnfriendlyEvent = visibleIds()
w.setRep(576, "Timbermaw Hold", 4, 100, 0, 3000)
stub.fire("UPDATE_FACTION")
local afterNeutralEvent = visibleIds()

emit({
	beforeCount = #beforeIds,
	beforeFirst = beforeIds[1] or false,
	abandonedCount = #abandoned,
	afterAbandonCount = #afterAbandonIds,
	afterUnfriendlyCount = #afterUnfriendlyEvent,
	afterUnfriendlyFirst = afterUnfriendlyEvent[1] or false,
	afterNeutralCount = #afterNeutralEvent,
})`,
	}).emitted[0];

	assert.equal(out.beforeCount, 1, 'below Neutral: rep-gated quest appears in QuestRoom');
	assert.equal(out.beforeFirst, 8470);
	assert.equal(out.abandonedCount, 0, 'Abandon selected must revalidate and NOT abandon a quest whose rep is now met');
	assert.equal(out.afterAbandonCount, 0, 'revalidation clears obsolete row from QuestRoom');
	assert.equal(out.afterUnfriendlyCount, 1, 'UPDATE_FACTION refreshes open QuestRoom when standing drops');
	assert.equal(out.afterUnfriendlyFirst, 8470);
	assert.equal(out.afterNeutralCount, 0, 'UPDATE_FACTION refreshes open QuestRoom when standing rises');
});
