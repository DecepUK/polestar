'use strict';
// Auctionator's database callback comes after every search and scan (thousands of times in an auction house session)
// and fires MATERIALS_PRICES with no item. Every one used to refresh the Engine, redraw the guide window (shown or
// not), throw away the judged quest buys (AUCTION_BUYS_CHANGED, 0.2 s later a card refill) and queue a bag-space
// refresh, whatever guide was open. Now (Core/Materials.lua AnyOpen, UI/GuideFrameKindCraft.lua, Quests/AuctionBuys.lua,
// QoL/Space.lua):
//   - the Engine and the window follow a price only while a guide in a tab has materials (an `auction` or gather goal)
//     and the window is shown (a hidden one renders when it is shown);
//   - the judged buys read no price, so a price message leaves them alone; a card still waiting looks again on it;
//   - the bag space reads prices only while the bags are low.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// Auctionator's price per item (quotes[item] = copper; ages in whole days) and its callback (updatePrices).
const ATR = `
quotes = { [2592] = 10 }
function installAuctionator()
	Auctionator = { API = { v1 = {
		GetAuctionPriceByItemID = function(_, id) return quotes[id] end,
		GetAuctionAgeByItemID = function(_, id) return quotes[id] and 0 or nil end,
		RegisterForDBUpdate = function(_, callback) updatePrices = callback end,
	} } }
end
`;

const PROFESSION = `{ id = "test/craft", pack = "test", title = "Tailoring 1-300", minLevel = 5, maxLevel = 60, category = "Professions",
	sections = { { skill = "Tailoring", skillLine = 197, from = 75, to = 150 } },
	steps = {
		{ title = "Get Wool Cloth", section = 1, goals = {
			{ t = "collect", item = 2592, itemName = "Wool Cloth", count = 288, gather = { min = 15, max = 30 } },
			{ t = "auction", item = 2592, itemName = "Wool Cloth", count = 288 } } },
		{ title = "Coarse Thread", section = 1, goals = { { t = "buy", item = 2320, itemName = "Coarse Thread", count = 72, npc = 1250, npcName = "Rachel" } } },
	} }`;

const LEVELLING = `{ id = "test/level", pack = "test", title = "Elwynn", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Far", goals = { { t = "goto", map = 1429, x = 10, y = 50, text = "Far" } } },
	{ title = "Farther", goals = { { t = "goto", map = 1429, x = 90, y = 50, text = "Farther" } } },
} }`;

// A scene with the guides registered, the first of `open` set, the window shown and the counters on.
const run = (open, body, { late = false } = {}) => runAddon({
	stubs: ['stub_world.lua'],
	addons: ['Polestar'],
	before: late ? ATR : `${ATR}\ninstallAuctionator()`,
	script: `
w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 48, 42)
w.setLevel(24)
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide(${PROFESSION})
Polestar.RegisterGuide(${LEVELLING})
stub.login()
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)
Polestar.Set("ui.shown", true)
local C = Polestar.Compat
C.GetSkillRank = function(line) if line == 197 or line == "Tailoring" then return 87, 150 end return nil end
C.GetSkillLineName = function(line) return line == 197 and "Tailoring" or nil end
E = Polestar.Engine
GF = Polestar.UI.GuideFrame
E.KindAccess.farm = function(goal) if goal.item == 2592 then return { minutes = 200, kills = 1652 } end end
${open ? `E.SetGuide(${JSON.stringify(open)})` : ''}
stub.advance(1)
GF.Layout(); stub.advance(0.5)
counts = { render = 0, refill = 0, request = 0, buys = 0 }
local render, refill, request = GF.Render, GF.Refill, E.RequestUpdate
GF.Render = function(...) counts.render = counts.render + 1; return render(...) end
GF.Refill = function(...) counts.refill = counts.refill + 1; return refill(...) end
E.RequestUpdate = function(...) counts.request = counts.request + 1; return request(...) end
Polestar.On("AUCTION_BUYS_CHANGED", function() counts.buys = counts.buys + 1 end)
-- Auctionator's callback n times, a quarter second apart, as a scan answers; the counts after.
function scan(n, price)
	counts.render, counts.refill, counts.request, counts.buys = 0, 0, 0, 0
	for _ = 1, n do
		if price then quotes[2592] = price; price = price + 1 end
		updatePrices()
		stub.advance(0.25)
	end
	return { render = counts.render, refill = counts.refill, request = counts.request, buys = counts.buys }
end
local function plain(s) return s and (s:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("\\194\\160", " ")) or s end
-- What the get step's Auction House row says (its second line).
function wayLine()
	local f = GF.RegionFrame("get")
	local rows = {}
	for _, r in ipairs(f and f.List or {}) do
		if r:IsShown() and r.psWay and r.psWay.way == "buy" then return plain(r.Sub:GetText()) end
	end
	return false
end
${body}`,
}).emitted[0];

const QUIET = { render: 0, refill: 0, request: 0, buys: 0 };

test('no guide open: a price message redraws, refreshes and announces nothing', () => {
	const out = run(null, `
updatePrices() -- registered at login
local tabs = 0
for _ in pairs(E.TabIds()) do tabs = tabs + 1 end
emit({ tabs = tabs, open = Polestar.Materials.AnyOpen(), scan = scan(12) })`);
	assert.equal(out.open, false);
	assert.deepEqual(out.scan, QUIET);
});

test('a levelling guide without materials: no render, no refill, no evaluation, no judging per price message', () => {
	const out = run('test/level', `
emit({ shown = GF.frame:IsShown(), open = Polestar.Materials.AnyOpen(), scan = scan(12, 20) })`);
	assert.equal(out.shown, true, 'the window is shown, so only the guide spares the redraw');
	assert.equal(out.open, false);
	assert.deepEqual(out.scan, QUIET);
});

test('a profession guide: a new price shows at once, the Engine and the window follow it', () => {
	const out = run('test/craft', `
local before = wayLine()
local scanned = scan(1, 25)
stub.advance(1)
emit({ before = before, after = wayLine(), open = Polestar.Materials.AnyOpen(), scan = scanned,
	money10 = Polestar.MoneyText(288 * 10), money25 = Polestar.MoneyText(288 * 25) })`);
	assert.equal(out.open, true);
	assert.equal(out.before, `288 more, about ${out.money10} from Auctionator`);
	assert.equal(out.after, `288 more, about ${out.money25} from Auctionator`);
	assert.ok(out.scan.render >= 1, 'the window is drawn again');
	assert.ok(out.scan.request >= 1, 'the Engine looks at the price again');
	assert.equal(out.scan.buys, 0, 'the judged quest buys are left alone');
});

test('a hidden window is not redrawn by a price message and shows the new price when it is shown', () => {
	const out = run('test/craft', `
GF.frame:Hide(); stub.advance(0.5)
local scanned = scan(6, 30)
stub.advance(1)
GF.frame:Show(); stub.advance(1)
emit({ scan = scanned, shown = GF.frame:IsShown(), line = wayLine(), money30 = Polestar.MoneyText(288 * 35) })`);
	assert.equal(out.scan.render, 0, 'nothing is drawn while the window is hidden');
	assert.ok(out.scan.request >= 1, 'the Engine still follows the guide that has materials');
	assert.equal(out.shown, true);
	assert.equal(out.line, `288 more, about ${out.money30} from Auctionator`);
});

test('the shopping list window follows a price, with a levelling guide and with a profession guide', () => {
	for (const guide of ['test/level', 'test/craft']) {
		const out = run(guide, `
local P = Polestar
local quest = { { title = "Anthion's Strange Request" } }
P.AuctionBuys.List = function()
	return { { item = 2592, name = "Wool Cloth", need = 10, have = 0, why = "made", quests = quest } }
end
P.UI.AuctionBuys.Show()
stub.advance(0.5)
local f = PolestarAuctionBuys
local function price() return f.rows[1] and f.rows[1].Price:GetText() end
local before = price()
local scanned = scan(1, 50)
stub.advance(0.5)
emit({ before = before, after = price(), scan = scanned })`);
		assert.notEqual(out.before, out.after, `${guide}: the list's price moved`);
		assert.match(out.after, /Wool Cloth|5/, `${guide}: the list prices the item`);
	}
});

test('Auctionator registering late: the first message reaches a profession guide, not a levelling one', () => {
	for (const [guide, shows] of [['test/craft', true], ['test/level', false]]) {
		const out = run(guide, `
local before = wayLine()
installAuctionator()
quotes[2592] = 40
counts.render, counts.request = 0, 0
stub.fire("ADDON_LOADED", "Auctionator"); stub.advance(0.5)
local first = { render = counts.render, buys = counts.buys }
local later = scan(4, 41)
stub.advance(1)
emit({ registered = updatePrices ~= nil, before = before, after = wayLine(), first = first, later = later,
	money = Polestar.MoneyText(288 * 44) })`, { late: true });
		assert.equal(out.registered, true);
		if (shows) {
			assert.ok(out.first.render >= 1, 'the registration redraws the window');
			assert.equal(out.after, `288 more, about ${out.money} from Auctionator`);
			assert.ok(out.later.render >= 1);
		} else {
			assert.equal(out.first.render, 0);
			assert.deepEqual(out.later, QUIET);
		}
		assert.equal(out.first.buys, 0);
	}
});

test('a guide whose steps are not loaded yet takes the whole path', () => {
	const out = run('test/level', `
local M = Polestar.Materials
local G = Polestar.Guides
local Get = G.Get
local open = {}
G.Get = function(id) local g = Get(id); if id == "test/level" then return setmetatable({}, { __index = g }) end return g end
emit({ plain = M.AnyOpen() })`);
	assert.equal(out.plain, true, 'steps that cannot be read count as materials');
});

test('a card still waiting on its list is shown by the next price message', () => {
	const out = run('test/level', `
local P = Polestar
local AU, AB = P.UI.AuctionBuys, P.AuctionBuys
local CT = P.UI.ClassToast
-- The level-up toast on the card is out of the way.
if CT.current then CT.Hide() end
stub.advance(0.5)
local pending, list = true, {}
AB.On = function() return true end
AB.List = function() return list, pending end
local g = E.GetGuide()
local id = g.id
local first = AU.CheckGuide(id)
local due = AU.startDue
-- The item loads (its own trigger is not in this scene): the list now has something to buy.
pending = false
list = { { item = 2592, name = "Wool Cloth", need = 10, have = 0, why = "made", count = 10, quests = { { id = 1, title = "A quest" } } } }
local before = CT.current and CT.current.kind or false
scan(1)
stub.advance(1)
emit({ first = first, due = due, before = before, kind = CT.current and CT.current.kind or false, left = AU.startDue or false })`);
	assert.equal(out.first, false);
	assert.equal(out.due, 'test/level');
	assert.equal(out.before, false);
	assert.equal(out.kind, 'auctionGuide');
	assert.equal(out.left, false);
});

test('bag space: a price message queues a refresh only while the bags are low', () => {
	const out = run('test/level', `
local Space, Client = Polestar.QoL.Space, Polestar.QoL.Client
local reads = 0
-- One bag with 20 slots, all free.
Client.FreeSlots = function() reads = reads + 1; return 20, 0 end
Client.NumSlots = function() return 20 end
Client.IsReagentBag = function() return false end
local function priceReads(threshold)
	Polestar.Set("qol.bagsLow", threshold)
	stub.advance(1)
	reads = 0
	scan(3, 60)
	stub.advance(1)
	return reads
end
local roomy = priceReads(0)
local roomyLow = Space.Low()
local low = priceReads(999)
emit({ roomyLow = roomyLow, lowLow = Space.Low(), roomy = roomy, low = low })`);
	assert.deepEqual([out.roomyLow, out.lowLow], [false, true]);
	assert.ok(out.low > 0, 'a price can change the cheapest junk while the bags are low');
	assert.equal(out.roomy, 0, 'the bags are not low: nothing reads them');
});

// The counted lists read what other characters hold (Materials.Have) only with professions.altMaterials on; a price
// message used to count them again by the way.
test('the quest buys are counted again when professions.altMaterials changes, or the settings are reset', () => {
	for (const fire of ['"professions.altMaterials"', '"professions"', '""']) {
		const { emitted } = runAddon({
			stubs: ['stub_world.lua', 'stub_quests.lua'], addons: ['Polestar'], login: true,
			script: `
				local ns, w = Polestar, stub.world
				local AB, E, Q = ns.AuctionBuys, ns.Engine, ns.QuestDB
				w.itemInfo[3712] = { name = "Turtle Meat", classID = 7, subclassID = 8 }
				local goal = { t = "collect", quest = 555, item = 3712, count = 10, status = "active" }
				Q.IsLoaded = function() return true end
				Q.ItemRecord = function(id) return id == 3712 and { "Turtle Meat", 1, 2408, 40, 0 } or nil end
				Q.HandsOver = function() return false end
				Q.GetQuestTitle = function() return "Soothing Turtle Bisque" end
				E.GetGuide = function() return { id = "test/alts", steps = { { goals = { goal } } } } end
				E.GetLiveStep = function() return 1 end
				E.Applies = function() return true end
				local altsOn = false
				ns.Materials.Have = function() return altsOn and 10 or 0 end
				AB.Changed()
				stub.advance(0.5)
				local before = #AB.List("all")
				altsOn = true
				ns.Fire("SETTING_CHANGED", ${fire})
				stub.advance(0.5)
				emit({ before = before, after = #AB.List("all") })`,
		});
		assert.deepEqual(emitted[0], { before: 1, after: 0 }, `after ${fire}`);
	}
});

test('a skin hooking the window gets no redraw on a guide without materials, and can hear the price message itself', () => {
	for (const [hook, redraws] of [['guideRender', false], ['guideLayout', false], ['guideRow', false], ['guidePerson', false], ['guideTab', false]]) {
		const out = run('test/level', `
Polestar.Theme.RegisterSkin("rowskin", { name = "Row skin", addon = "Test_Row", api = 2, base = "polestar",
	hooks = { ${hook} = function() end } })
Polestar.Set("ui.skin", "rowskin")
stub.advance(1)
heard = 0
Polestar.On("MATERIALS_PRICES", function() heard = heard + 1 end)
emit({ hooked = Polestar.Theme.SkinHooks("${hook}"), scan = scan(4, 80), heard = heard })`);
		assert.equal(out.hooked, true, `${hook} is registered`);
		if (redraws) assert.ok(out.scan.render >= 1, `${hook}: the window is redrawn`);
		else assert.deepEqual(out.scan, QUIET, `${hook}: nothing to redraw`);
		assert.ok(out.heard >= 4, `${hook}: the message still reaches a listener`);
	}
});

// The judgement is kept between messages, so every input it reads needs a message of its own. A scene with one quest
// buy (Turtle Meat for quest 555, a farm of 25 kills at 40%); `extra` runs before the first judgement.
const BUY_SCENE = (extra, body) => runAddon({
	stubs: ['stub_world.lua', 'stub_quests.lua'], addons: ['Polestar'], login: true,
	script: `
		local ns, w = Polestar, stub.world
		local AB, E, Q = ns.AuctionBuys, ns.Engine, ns.QuestDB
		w.itemInfo[3712] = { name = "Turtle Meat", classID = 7, subclassID = 8 }
		goal = { t = "collect", quest = 555, item = 3712, count = 10, status = "active" }
		step = { goals = { goal } }
		Q.IsLoaded = function() return true end
		Q.ItemRecord = function(id) return id == 3712 and { "Turtle Meat", 1, 2408, 40, 0 } or nil end
		Q.HandsOver = function() return false end
		Q.GetQuestTitle = function() return "Soothing Turtle Bisque" end
		guide = { id = "test/inputs", steps = { step } }
		E.GetGuide = function() return guide end
		E.GetLiveStep = function() return 1 end
		E.Applies = function() return true end
		${extra}
		AB.Changed()
		stub.advance(0.5)
		local function listed() return #AB.List("guide") end
		${body}`,
}).emitted[0];

test('a quest skipped or brought back changes the quest buys', () => {
	const out = BUY_SCENE(`
		skipped = false
		E.IsQuestSkipped = function() return skipped end`, `
		local out = { before = listed() }
		skipped = true
		ns.Fire("PLAYER_SKIPPED_QUEST", 555, "Soothing Turtle Bisque")
		stub.advance(0.5)
		out.skipped = listed()
		skipped = false
		ns.Fire("PLAYER_UNSKIPPED_QUEST", 555)
		stub.advance(0.5)
		out.back = listed()
		emit(out)`);
	assert.deepEqual(out, { before: 1, skipped: 0, back: 1 });
});

// Other characters' materials (Materials.Have) count with professions.altMaterials and alts.enabled on, for the
// characters Alts knows. The three ways to change that each say so.
test('the quest buys are counted again when the alts are turned off or one is forgotten', () => {
	const alts = (turnOff) => BUY_SCENE(`
		local info = ns.Compat.GetPlayerInfo()
		ns.Set("alts.enabled", true)
		ns.Set("professions.altMaterials", true)
		ns.DB().alts = { chars = { ["Mule-Realm"] = { name = "Mule", faction = info.faction, realm = info.realm, level = 20, mats = { [3712] = 10 } } } }`, `
		local out = { before = listed() }
		${turnOff}
		stub.advance(0.5)
		out.after = listed()
		emit(out)`);
	const off = alts('ns.Set("alts.enabled", false)');
	assert.deepEqual(off, { before: 0, after: 1 }, 'alts.enabled off');
	const forgot = alts('assert(ns.Alts.Forget("Mule-Realm"))');
	assert.deepEqual(forgot, { before: 0, after: 1 }, 'forgotten');
});

// Auctionator's update comes thousands of times a session. The judgement is kept, and a burst of price messages makes
// one judgement (0.3 s after the last one, at least every 2 s while the burst lasts), not one each.
test('a thousand price messages in a burst judge the quest buys at most once per two seconds', () => {
	const out = BUY_SCENE(`
		judges = 0
		local judge = AB.Judge
		AB.Judge = function(...) judges = judges + 1; return judge(...) end`, `
		listed(); judges = 0
		-- 1000 messages over 10 s, the list read after each (the card and the list window do).
		for n = 1, 1000 do
			ns.Fire("MATERIALS_PRICES", 60000 + n)
			stub.advance(0.01)
			listed()
		end
		out = { during = judges }
		stub.advance(1); listed()
		out.after = judges
		-- Nothing more comes: nothing more is judged.
		stub.advance(10); listed()
		out.later = judges
		emit(out)`);
	assert.ok(out.during >= 3 && out.during <= Math.ceil(10 / 2) + 1, `during: ${out.during}`);
	assert.ok(out.after <= Math.ceil(10 / 2) + 1 + 1, `after: ${out.after}`);
	assert.equal(out.later, out.after);
});

test('price messages with no judgement kept judge and announce nothing', () => {
	const out = BUY_SCENE(`
		judges, buys = 0, 0
		local judge = AB.Judge
		AB.Judge = function(...) judges = judges + 1; return judge(...) end
		ns.On("AUCTION_BUYS_CHANGED", function() buys = buys + 1 end)
		AB.Changed(); stub.advance(0.5)`, `
		judges, buys = 0, 0
		for n = 1, 1000 do ns.Fire("MATERIALS_PRICES", n); stub.advance(0.01) end
		stub.advance(3)
		emit({ judges = judges, buys = buys })`);
	assert.deepEqual(out, { judges: 0, buys: 0 });
});

// A fished item (#6426): the quest database and the Codex know no source for it, so a price puts it on the list and
// the loss of the price takes it off.
test('a quest item with no known source appears after a price comes and goes when its price goes', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'],
		addons: ['Polestar'],
		before: `
			stub.world.itemInfo[13755] = { name = "Raw Winter Squid", classID = 7, subclassID = 8 }
			quotes = {}
			Auctionator = { API = { v1 = {
				GetAuctionPriceByItemID = function(_, id) return quotes[id] end,
				RegisterForDBUpdate = function(_, callback) updatePrices = callback end,
			} } }
		`,
		login: true,
		script: `
			local ns = Polestar
			local AB, E, Q = ns.AuctionBuys, ns.Engine, ns.QuestDB
			local goals = { { t = "collect", quest = 555, item = 13755, count = 10, status = "active" } }
			Q.IsLoaded = function() return true end
			Q.ItemRecord = function(id) return id == 13755 and { "Raw Winter Squid", 0, 0 } or nil end
			Q.HandsOver = function() return false end
			E.GetGuide = function() return { id = "test/fish", steps = { { goals = goals } } } end
			E.GetLiveStep = function() return 1 end
			E.Applies = function() return true end
			ns.Codex = ns.Codex or {}
			ns.Codex.IsLoaded = function() return true end
			ns.Codex.Item = function(id) return { id = id, sources = {} } end
			ns.Codex.WithRole = function() return {} end
			ns.Codex.Npc = function() return nil end
			local buys, lastArrived = 0, nil
			ns.On("AUCTION_BUYS_CHANGED", function(arrived) buys = buys + 1; lastArrived = arrived end)
			local function names()
				local out = {}
				for i, e in ipairs((AB.List("guide"))) do out[i] = e.item .. ":" .. e.why end
				return out
			end
			local out = { none = names() }
			quotes[13755] = 234
			updatePrices(); stub.advance(3)
			out.arrived = { buys = buys, arrived = lastArrived, list = names() }
			quotes[13755] = nil
			updatePrices(); stub.advance(3)
			out.gone = names()
			ns.Materials.NoteSearch(13755, { { price = 300, quantity = 5 } }); stub.advance(3)
			out.search = names()
			emit(out)
		`,
	});
	const out = emitted[0];
	assert.deepEqual(Object.values(out.none), []);
	assert.deepEqual(out.arrived, { buys: 1, arrived: true, list: ['13755:listed'] });
	assert.deepEqual(Object.values(out.gone), []);
	assert.deepEqual(out.search, ['13755:listed']);
});

// What the judgement reads and no message of its own tells about is caught by the next price burst, as it was when every
// price message judged again.
test('a quest skipped, a `when` that flips, a quest title that loads: the next price burst shows each', () => {
	const out = BUY_SCENE(`
		skipped, state, title = false, true, nil
		E.IsQuestSkipped = function() return skipped end
		E.Applies = function() return state end
		Q.GetQuestTitle = function() return nil end
		ns.Compat.GetQuestTitle = function() return title end`, `
		local function burst() for _ = 1, 20 do ns.Fire("MATERIALS_PRICES", 1); stub.advance(0.05) end; stub.advance(3) end
		local out = { before = listed(), title = AB.List("guide")[1].quests[1].title }
		title = "Soothing Turtle Bisque"
		burst()
		out.titled = AB.List("guide")[1].quests[1].title
		skipped = true; burst(); out.skipped = listed()
		skipped = false; burst(); out.back = listed()
		state = false; burst(); out.off = listed()
		state = true; burst(); out.on = listed()
		emit(out)`);
	assert.deepEqual(out, { before: 1, title: '555', titled: 'Soothing Turtle Bisque', skipped: 0, back: 1, off: 0, on: 1 });
});

test('a burst of price messages makes a bounded number of quest log reads', () => {
	const out = BUY_SCENE(`
		reads = 0
		for _, name in ipairs({ "IsOnQuest", "IsQuestFlaggedCompleted" }) do
			local f = C_QuestLog[name]
			C_QuestLog[name] = function(...) reads = reads + 1; return f(...) end
		end`, `
		listed(); reads = 0
		for n = 1, 1000 do ns.Fire("MATERIALS_PRICES", n); stub.advance(0.01); listed() end
		stub.advance(1); listed()
		emit({ reads = reads })`);
	console.log('quest log reads over the burst:', out.reads);
	assert.ok(out.reads < 100, `reads: ${out.reads}`);
});
