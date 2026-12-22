'use strict';
// #7068: Opening the guide window's three-dot menu must not trigger full route
// scans synchronously:
//  1. Gear.RouteUpgrades keeps its cache across STEP_UPDATED ticks (and only
//     invalidates when gear, active guide, live step, or ItemDB changes).
//  2. UI.Upgrades.MenuItem() and UI.AuctionBuys.MenuItem(true) read cached
//     counts instead of running cold route scans inside the menu click handler.
//  3. RoutePlan.Unneeded({ noFromGuide = true }) caches across repeat menu
//     opens and invalidates on route or quest-log changes.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('three-dot guide menu avoids synchronous cold route scans and keeps RouteUpgrades cached across STEP_UPDATED (#7068)', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua', 'stub_gear.lua'],
		before: `w = stub.world; g = stub.gear
w.class, w.className, w.classID, w.level = "WARRIOR", "Warrior", 1, 22
w.race, w.raceName, w.raceID, w.faction = "Troll", "Troll", 8, "Horde"`,
		addons: ['Polestar'],
		script: `
local P, E, Gear, UP, AU, AB, Plan = Polestar, Polestar.Engine, Polestar.Gear, Polestar.UI.Upgrades, Polestar.UI.AuctionBuys, Polestar.AuctionBuys, Polestar.RoutePlan
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 48, 42)
Polestar.ItemDB.Register({ schema = 1, build = "test" }, {
	[9001] = "1 20 15 2 4 3 str5 sta3 armor150",
	[9101] = "1 25 20 2 4 3 str10 sta6 armor180",
})
Polestar.ItemDB.RegisterLeveling({ source = "test" }, {
	names = { [9101] = "Militia Helm" },
	src = { [9101] = "q5001" },
	quests = { [5001] = "20 15 1 12 0 0 0|9101||Upgrade Quest" },
	npcs = {},
	zones = { [12] = "Elwynn Forest" },
})
local scores = { [9001] = 80, [9101] = 110 }
local function idOf(item)
	if type(item) == "number" then return item end
	return tonumber(tostring(item):match("item:(%d+)"))
end
ForeverLevelingBiS_API = {
	version = 2,
	OnChanged = function() end,
	GetSpec = function() return "arms", "twohand", "WARRIOR" end,
	ScoreItem = function(item) return scores[idOf(item)] end,
	GetGain = function(item)
		local s = scores[idOf(item)]
		if not s then return nil end
		local worn = GetInventoryItemLink("player", 1)
		return s - (worn and scores[idOf(worn)] or 0)
	end,
}
Gear.Invalidate("flbis")
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/menu-perf", pack = "test", title = "Menu Perf", minLevel = 1, maxLevel = 30, steps = {
	{ goals = { { t = "accept", quest = 5002, title = "Another Quest", npc = 197, npcName = "Marshal McBride", map = 1429, x = 48.9, y = 41.6 } } },
	{ goals = { { t = "turnin", quest = 5001, title = "Upgrade Quest", npc = 197, npcName = "Marshal McBride", map = 1429, x = 48.9, y = 41.6 } } },
} })
Polestar.RegisterGuide({ id = "test/left", pack = "test", title = "Left Guide", minLevel = 1, maxLevel = 30, steps = {
	{ goals = { { t = "accept", quest = 99901, title = "Stray Quest" } } },
} })
stub.login()
E.SetGuide("test/menu-perf")
g.equip(1, "item:9001")
Gear.Invalidate("equipment")
stub.advance(0.5)

-- 1. Cold cache: UP.MenuItem() must not invoke Gear.RouteUpgrades.
local routeUpgradesCalls = 0
local origRouteUpgrades = Gear.RouteUpgrades
Gear.RouteUpgrades = function(...)
	routeUpgradesCalls = routeUpgradesCalls + 1
	return origRouteUpgrades(...)
end
local coldUp = UP.MenuItem()
local callsOnColdUp = routeUpgradesCalls

-- Warm the cache, then fire STEP_UPDATED: cache must stay warm.
local list1 = origRouteUpgrades(false)
P.Fire("STEP_UPDATED")
local warmUpAfterStepUpdated = UP.MenuItem()
local callsAfterStepUpdated = routeUpgradesCalls

-- Changing live step or gear invalidates the cache.
P.Fire("GEAR_UPDATED")
local afterGearInvalidated = Gear.CachedRouteUpgrades(false) == nil

-- 2. Cold cache: AU.MenuItem(true) must not invoke AB.List.
local abListCalls = 0
local origAbList = AB.List
AB.List = function(...)
	abListCalls = abListCalls + 1
	return origAbList(...)
end
local coldAh = AU.MenuItem(true)
local callsOnColdAh = abListCalls

-- 3. RoutePlan.Unneeded({ noFromGuide = true }) caches across repeat calls.
w.titles[99901] = "Stray Quest"
w.accept(99901, { 1 })
stub.advance(0.5)
local getTurnInCalls = 0
local origGetTurnIn = Plan.GetTurnIn
Plan.GetTurnIn = function(...)
	getTurnInCalls = getTurnInCalls + 1
	return origGetTurnIn(...)
end
local u1 = Plan.Unneeded({ noFromGuide = true })
local calls1 = getTurnInCalls
local u2 = Plan.Unneeded({ noFromGuide = true })
local calls2 = getTurnInCalls - calls1
Plan.Invalidate()
local u3 = Plan.Unneeded({ noFromGuide = true })
local calls3 = getTurnInCalls - calls1 - calls2

-- Filling the detailed cache first must not put a previous guide in the fast result.
P.CharState().closedTabs = { "test/left" }
Plan.Invalidate()
local full = Plan.Unneeded()
local fast = Plan.Unneeded(true)
local fullAgain = Plan.Unneeded()

-- A reward can be claimed while the guide stays on another quest.
local step = E.GetLiveStep()
coldUp.onClick()
local row = PolestarUpgrades.rows[1]
local shownBefore = row and row:IsShown()
local callsBeforeTick = routeUpgradesCalls
P.Fire("STEP_UPDATED")
local noTickScan = routeUpgradesCalls == callsBeforeTick
w.turnIn(5001)
stub.advance(0.5)
local hiddenAfter = row and not row:IsShown()
UP.Hide()

emit({
	fullTitle = full[1].fromGuide or false,
	fastTitle = fast[1].fromGuide or false,
	fullHit = full == fullAgain,
	sameStep = step ~= nil and step == E.GetLiveStep(),
	shownBefore = shownBefore,
	hiddenAfter = hiddenAfter,
	noTickScan = noTickScan,
	coldUpText = coldUp and coldUp.text or false,
	callsOnColdUp = callsOnColdUp,
	warmListLen = #list1,
	warmUpText = warmUpAfterStepUpdated and warmUpAfterStepUpdated.text or false,
	callsAfterStepUpdated = callsAfterStepUpdated,
	afterGearInvalidated = afterGearInvalidated,
	coldAhText = coldAh and coldAh.text or false,
	callsOnColdAh = callsOnColdAh,
	u1Len = u1 and #u1 or -1,
	u2Len = u2 and #u2 or -1,
	u3Len = u3 and #u3 or -1,
	calls1 = calls1,
	calls2 = calls2,
	calls3 = calls3,
})`,
	}).emitted;

	assert.equal(out.fullTitle, 'Left Guide');
	assert.equal(out.fastTitle, false);
	assert.equal(out.fullHit, true);
	assert.equal(out.sameStep, true);
	assert.equal(out.shownBefore, true);
	assert.equal(out.noTickScan, true);
	assert.equal(out.hiddenAfter, true);
	assert.equal(out.coldUpText, 'Upgrades within reach');
	assert.equal(out.callsOnColdUp, 0, 'cold UP.MenuItem() must not run Gear.RouteUpgrades');
	assert.equal(out.warmListLen, 1);
	assert.equal(out.warmUpText, 'Upgrades within reach (1)', 'warm cache survives STEP_UPDATED');
	assert.equal(out.callsAfterStepUpdated, 0, 'warm UP.MenuItem() after STEP_UPDATED must not rescan');
	assert.equal(out.afterGearInvalidated, true, 'GEAR_UPDATED invalidates cached upgrades');
	assert.equal(out.coldAhText, 'Auction house buys');
	assert.equal(out.callsOnColdAh, 0, 'cold AU.MenuItem(true) must not run AuctionBuys.List');
	assert.equal(out.u1Len, 1);
	assert.equal(out.u2Len, 1);
	assert.equal(out.u3Len, 1);
	assert.ok(out.calls1 >= 1, 'first Unneeded call scans quest log');
	assert.equal(out.calls2, 0, 'repeat Unneeded call hits cache');
	assert.ok(out.calls3 >= 1, 'Plan.Invalidate clears Unneeded cache');
});
