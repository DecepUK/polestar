'use strict';
// Guide window menu (`...`, UI/GuideFrameMenu.lua) and quest log cleanup
// (Core/RoutePlan.lua, Plan.Unneeded): clicking `...` with off-route quests in
// the log and visited deferred guides in closedTabs / recent / manual / skipped
// must not repeatedly unpack deferred guide sources (`Guides.ReadSteps`).
//
// Before the fix, `GuideFrameMenu.lua` called `Plan.Unneeded()` just for the
// count, and `guideUsesQuest` called `Guides.ReadSteps(g)` with no marks filter
// and no cache for every off-route quest × every visited guide (108+ full
// guide source unpacks, ~89 MB of throwaway Lua memory and ~355 ms per click).
//
// After the fix:
//   1. `GuideFrameMenu.lua` and `Plan.LogOverflow()` pass `{ noFromGuide = true }`
//      so they perform 0 `Guides.ReadSteps` calls.
//   2. `Plan.Unneeded()` (for UI/QuestRoom.lua) caches per-guide quest sets per
//      character profile with `QUEST_MARKS`, unpacking each quest-bearing
//      visited deferred guide at most once (0 times on repeat calls, 0 times
//      for questless guides), while returning the exact same `fromGuide` titles.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { assertTiming } = require('./helpers/timing');

test('GuideFrameMenu openMenu and Plan.Unneeded avoid repeated Guides.ReadSteps unpacks while preserving fromGuide', (t) => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		before: `local w = stub.world
w.faction, w.race, w.raceName, w.class, w.className = "Horde", "Orc", "Orc", "WARRIOR", "Warrior"
w.level = 30`,
		addons: ['Polestar', 'Polestar_Guides', 'Polestar_Guides_Horde'],
		script: `
local P, G, E, GF = Polestar, Polestar.Guides, Polestar.Engine, Polestar.UI.GuideFrame
local w = stub.world
w.addMap(1413, { name = "The Barrens", c = 1, left = 2000, right = -2000, top = 1000, bottom = -3000 })
w.moveTo(1413, 52, 31)
stub.login()

local active = G.Get("forever/horde/04-the-barrens")
assert(active, "expected Horde Barrens leveling guide")
E.SetGuide(active.id)
stub.advance(1)
GF.Layout(); stub.advance(1)

local player = P.Compat.GetPlayerInfo()
-- Gather matching deferred guides, sorted largest stepsSrc first so big
-- profession/reputation/class guides are included.
local deferred = {}
for _, h in ipairs(G.List()) do
	local g = G.Get(h.id)
	if g and g.id ~= active.id and G.StepsDeferred(g) and G.GuideMatches(g, player) then
		deferred[#deferred + 1] = g
	end
end
table.sort(deferred, function(a, b) return #rawget(a, "stepsSrc") > #rawget(b, "stepsSrc") end)
assert(#deferred >= 20, "expected >= 20 matching deferred guides, got " .. #deferred)

-- Collect 20 visited deferred guides to place across closedTabs, recent, manual, skipped.
local visitedList = {}
local questBearingVisited = 0
for i = 1, 20 do
	local g = deferred[i]
	visitedList[i] = g
	local src = rawget(g, "stepsSrc") or ""
	if src:find("quest =", 1, true) or src:find("quest=", 1, true) then
		questBearingVisited = questBearingVisited + 1
	end
end

-- Find one quest from a closedTab guide and one unique to a later visited guide (not on active route).
local function questsOf(g)
	local set = {}
	for _, step in ipairs(G.ReadSteps(g) or {}) do
		if G.Matches(step.only, player) then
			for _, goal in ipairs(step.goals or {}) do
				if goal.quest and G.Matches(goal.only, player) then set[goal.quest] = true end
			end
		end
	end
	return set
end

local seenEarlier = {}
local hitQ1, hitTitle1, hitQ2, hitTitle2
for i = 1, 20 do
	local qs = questsOf(visitedList[i])
	for q in pairs(qs) do
		if not seenEarlier[q] then
			local r = P.RoutePlan.GetTurnIn(q)
			if r and r.status == "unplanned" then
				if i <= 5 and not hitQ1 then
					hitQ1, hitTitle1 = q, visitedList[i].title or visitedList[i].id
				elseif i > 5 and not hitQ2 then
					hitQ2, hitTitle2 = q, visitedList[i].title or visitedList[i].id
				end
			end
		end
	end
	for q in pairs(qs) do seenEarlier[q] = true end
	if hitQ1 and hitQ2 then break end
end
assert(hitQ1 and hitTitle1, "expected a quest in visited closedTabs guides")
assert(hitQ2 and hitTitle2, "expected a second unique quest in later visited deferred guides")

-- Populate 8 off-route quests in the quest log (2 from visited guides, 6 unknown).
local offQuests = { hitQ1, hitQ2, 999003, 999004, 999005, 999006, 999007, 999008 }
for i, q in ipairs(offQuests) do
	w.titles[q] = "Off Route Quest " .. i
	w.accept(q, { 10 })
end
stub.advance(1)

-- Populate closedTabs, recent, manual, skipped after quest-log save settle.
local cs = P.CharState()
cs.closedTabs, cs.recent, cs.manual, cs.skipped = {}, {}, {}, {}
for i = 1, 20 do
	local id = visitedList[i].id
	if i <= 5 then cs.closedTabs[#cs.closedTabs + 1] = { guideId = id }
	elseif i <= 10 then cs.recent[#cs.recent + 1] = id
	elseif i <= 15 then cs.manual[id] = { [1] = true }
	else cs.skipped[id] = { [1] = true } end
end

-- Warm the active route plan before measuring menu clicks.
P.RoutePlan.GetTurnIn(offQuests[1])

-- Instrument G.ReadSteps.
local readCalls, readFromSrc = 0, 0
local origRead = G.ReadSteps
G.ReadSteps = function(def, marks, pace)
	readCalls = readCalls + 1
	local st, fs = origRead(def, marks, pace)
	if fs then readFromSrc = readFromSrc + 1 end
	return st, fs
end

local W = Polestar.Widgets
local lastMenuItems
W.ShowMenu = function(_, items) lastMenuItems = items end
W.MenuShown = function() return false end
local btn = CreateFrame("Button", nil, UIParent)

local function measure(fn)
	readCalls, readFromSrc = 0, 0
	collectgarbage("collect")
	collectgarbage("stop")
	local k0, c0 = collectgarbage("count"), os.clock()
	local res = fn()
	local ms, kb = (os.clock() - c0) * 1000, collectgarbage("count") - k0
	collectgarbage("restart")
	return { ms = ms, kb = kb, readCalls = readCalls, readFromSrc = readFromSrc, res = res }
end

local menu1 = measure(function() GF.OpenMenu(btn) end)
local cleanupRowText
for _, it in ipairs(lastMenuItems or {}) do
	if it.icon == "cross" and it.text then cleanupRowText = it.text end
end
local menu2 = measure(function() GF.OpenMenu(btn) end)

-- QuestRoom calls Plan.Unneeded() with no args and needs exact fromGuide titles.
local unneeded1 = measure(function() return P.RoutePlan.Unneeded() end)
local unneeded2 = measure(function() return P.RoutePlan.Unneeded() end)

local fromByQuest = {}
for _, u in ipairs(unneeded1.res or {}) do
	if u.fromGuide then fromByQuest[u.quest] = u.fromGuide end
end
local fromByQuest2 = {}
for _, u in ipairs(unneeded2.res or {}) do
	if u.fromGuide then fromByQuest2[u.quest] = u.fromGuide end
end

-- Invalidate must drop cached per-guide quest sets so the next full Unneeded() rescans once.
P.RoutePlan.Invalidate()
-- Warm the active route plan again so we only measure visited-guide reads.
P.RoutePlan.GetTurnIn(offQuests[1])
local afterInv = measure(function() return P.RoutePlan.Unneeded() end)
local afterInv2 = measure(function() return P.RoutePlan.Unneeded() end)

-- LogOverflow must also avoid scanning visited guides for fromGuide.
P.RoutePlan.Invalidate()
P.RoutePlan.GetTurnIn(offQuests[1])
local origCap = P.Compat.GetLogCap
P.Compat.GetLogCap = function() return #offQuests end
local overflow = measure(function() return P.RoutePlan.LogOverflow() end)
P.Compat.GetLogCap = origCap

emit({
	questBearingVisited = questBearingVisited,
	cleanupRowText = cleanupRowText,
	hitQ1 = hitQ1, hitTitle1 = hitTitle1, gotTitle1 = fromByQuest[hitQ1] or false, gotTitle1_2 = fromByQuest2[hitQ1] or false,
	hitQ2 = hitQ2, hitTitle2 = hitTitle2, gotTitle2 = fromByQuest[hitQ2] or false, gotTitle2_2 = fromByQuest2[hitQ2] or false,
	unneededCount = #(unneeded1.res or {}),
	menu1 = { ms = menu1.ms, kb = menu1.kb, readCalls = menu1.readCalls, readFromSrc = menu1.readFromSrc },
	menu2 = { ms = menu2.ms, kb = menu2.kb, readCalls = menu2.readCalls, readFromSrc = menu2.readFromSrc },
	unneeded1 = { ms = unneeded1.ms, kb = unneeded1.kb, readCalls = unneeded1.readCalls, readFromSrc = unneeded1.readFromSrc },
	unneeded2 = { ms = unneeded2.ms, kb = unneeded2.kb, readCalls = unneeded2.readCalls, readFromSrc = unneeded2.readFromSrc },
	afterInv = { ms = afterInv.ms, kb = afterInv.kb, readCalls = afterInv.readCalls, readFromSrc = afterInv.readFromSrc },
	afterInv2 = { ms = afterInv2.ms, kb = afterInv2.kb, readCalls = afterInv2.readCalls, readFromSrc = afterInv2.readFromSrc },
	overflow = { ms = overflow.ms, kb = overflow.kb, readCalls = overflow.readCalls, readFromSrc = overflow.readFromSrc },
})`,
	}).emitted;

	const f = (v) => v.toFixed(1);
	t.diagnostic(
		`openMenu #1: ${f(out.menu1.ms)} ms, ${f(out.menu1.kb)} KB, ${out.menu1.readCalls} ReadSteps (${out.menu1.readFromSrc} fromSrc); ` +
		`openMenu #2: ${f(out.menu2.ms)} ms, ${f(out.menu2.kb)} KB, ${out.menu2.readCalls} ReadSteps; ` +
		`Unneeded #1: ${f(out.unneeded1.ms)} ms, ${f(out.unneeded1.kb)} KB, ${out.unneeded1.readCalls} ReadSteps (${out.unneeded1.readFromSrc} fromSrc); ` +
		`Unneeded #2: ${f(out.unneeded2.ms)} ms, ${f(out.unneeded2.kb)} KB, ${out.unneeded2.readCalls} ReadSteps`
	);

	// Functional parity
	assert.equal(out.cleanupRowText, 'Clean up quest log (8)');
	assert.equal(out.unneededCount, 8);
	assert.equal(out.gotTitle1, out.hitTitle1, 'fromGuide for visited closedTab quest matches');
	assert.equal(out.gotTitle1_2, out.hitTitle1, 'cached fromGuide matches on repeat call');
	assert.equal(out.gotTitle2, out.hitTitle2, 'fromGuide for second visited quest matches');
	assert.equal(out.gotTitle2_2, out.hitTitle2, 'cached fromGuide for second quest matches on repeat call');

	// Menu clicks must never unpack visited guides
	assert.equal(out.menu1.readCalls, 0, `openMenu #1 must not call Guides.ReadSteps (got ${out.menu1.readCalls})`);
	assert.equal(out.menu2.readCalls, 0, `openMenu #2 must not call Guides.ReadSteps (got ${out.menu2.readCalls})`);
	assert.ok(out.menu1.kb < 512, `openMenu #1 allocated ${f(out.menu1.kb)} KB, budget 512 KB`);
	assert.ok(out.menu2.kb < 512, `openMenu #2 allocated ${f(out.menu2.kb)} KB, budget 512 KB`);
	assertTiming(out.menu1.ms < 25, `openMenu #1 took ${f(out.menu1.ms)} ms, budget 25 ms`);
	assertTiming(out.menu2.ms < 25, `openMenu #2 took ${f(out.menu2.ms)} ms, budget 25 ms`);

	// LogOverflow must never unpack visited guides
	assert.equal(out.overflow.readCalls, 0, `LogOverflow must not call Guides.ReadSteps (got ${out.overflow.readCalls})`);

	// QuestRoom's Plan.Unneeded() unpacks each quest-bearing visited guide at most once, then 0 on repeats
	assert.ok(
		out.unneeded1.readFromSrc <= out.questBearingVisited,
		`Unneeded #1 unpacked ${out.unneeded1.readFromSrc} guides, expected <= ${out.questBearingVisited}`
	);
	assert.equal(out.unneeded2.readCalls, 0, `Unneeded #2 must hit cache with 0 ReadSteps (got ${out.unneeded2.readCalls})`);
	assert.ok(out.unneeded2.kb < 128, `Unneeded #2 allocated ${f(out.unneeded2.kb)} KB, budget 128 KB`);
	assertTiming(out.unneeded2.ms < 10, `Unneeded #2 took ${f(out.unneeded2.ms)} ms, budget 10 ms`);

	// After Invalidate(), rescans once then hits cache again
	assert.ok(out.afterInv.readFromSrc <= out.questBearingVisited);
	assert.equal(out.afterInv2.readCalls, 0, 'Unneeded after Invalidate hits cache on repeat');
});

test('Plan.Unneeded invalidates cached guide quests when player class/race/faction changes or guide is replaced', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		before: `local w = stub.world
w.faction, w.race, w.raceName, w.class, w.className = "Horde", "Orc", "Orc", "WARRIOR", "Warrior"
w.level = 30`,
		addons: ['Polestar'],
		script: `
local P, G, E = Polestar, Polestar.Guides, Polestar.Engine
local w = stub.world
P.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
P.RegisterGuide({ id = "test/active", pack = "test", title = "Active", minLevel = 1, maxLevel = 60,
	steps = { { goals = { { t = "accept", quest = 100, title = "Active Q" } } } } })
P.RegisterGuide({ id = "test/left", pack = "test", title = "Left Guide", minLevel = 1, maxLevel = 60, stepCount = 1,
	stepsSrc = [[return { { only = { classes = { "MAGE" } }, goals = { { t = "accept", quest = 777, title = "Mage Only" } } } }]] })
stub.login()
E.SetGuide("test/active")
stub.advance(0.6)
P.CharState().closedTabs = { { guideId = "test/left" } }
w.titles[777] = "Mage Only"
w.accept(777, { 1 })
stub.advance(0.6)

local function fromOf(q)
	for _, u in ipairs(P.RoutePlan.Unneeded() or {}) do
		if u.quest == q then return u.fromGuide end
	end
end

-- Warrior does not match the Mage-only step
local asWarrior = fromOf(777)

-- Switching player class to MAGE invalidates the per-guide quest cache without needing Invalidate()
w.class, w.className = "MAGE", "Mage"
local asMage = fromOf(777)

-- Replacing the guide's steps removes quest 777 and adds quest 778
w.titles[778] = "New Quest"
w.accept(778, { 1 })
stub.advance(0.6)
assert(G.ReplaceSteps("test/left", { { goals = { { t = "accept", quest = 778, title = "New Quest" } } } }))
local afterReplace777 = fromOf(777)
local afterReplace778 = fromOf(778)

emit({
	asWarrior = asWarrior or false,
	asMage = asMage or false,
	afterReplace777 = afterReplace777 or false,
	afterReplace778 = afterReplace778 or false,
})`,
	}).emitted;

	assert.equal(out.asWarrior, false, 'Warrior should not match Mage-only step');
	assert.equal(out.asMage, 'Left Guide', 'Mage should match after class change');
	assert.equal(out.afterReplace777, false, 'old quest gone after guide steps replaced');
	assert.equal(out.afterReplace778, 'Left Guide', 'new quest matched after guide steps replaced');
});
