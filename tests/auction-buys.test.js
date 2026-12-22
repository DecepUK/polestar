'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('quest buying keeps the farming gate and prices only what is still needed', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'],
		addons: ['Polestar'],
		before: `
			local w = stub.world
			w.itemInfo[3712] = { name = "Turtle Meat", classID = 7, subclassID = 8 }
			w.itemInfo[769] = { name = "Chunk of Boar Meat", classID = 7, subclassID = 8 }
			w.itemInfo[3713] = { name = "Soothing Spices", classID = 7, subclassID = 8 }
			w.itemInfo[9998] = { name = "Bound Token", classID = 12, bind = 4 }
			quotes = { [769] = 35, [3713] = 165, [9998] = 100 }
			Auctionator = { API = { v1 = {
				GetAuctionPriceByItemID = function(caller, id)
					assert(caller == "Polestar")
					return quotes[id]
				end,
				RegisterForDBUpdate = function(caller, callback)
					assert(caller == "Polestar")
					updatePrices = callback
				end,
			} } }
		`,
		login: true,
		script: `
			local ns, w = Polestar, stub.world
			local AB, AU, E, Q = ns.AuctionBuys, ns.UI.AuctionBuys, ns.Engine, ns.QuestDB
			local goals = {
				{ t = "collect", quest = 555, item = 3712, count = 10, status = "active" },
				{ t = "collect", quest = 556, item = 769, count = 4, status = "active" },
				{ t = "collect", quest = 555, item = 3713, count = 1, status = "active" },
				{ t = "collect", quest = 555, item = 9998, count = 1, status = "active" },
				{ t = "buy", item = 3712, count = 10, only = { factions = { "Horde" } } },
			}
			local records = {
				[3712] = { "Turtle Meat", 1, 2408, 40, 0 },
				[769] = { "Chunk of Boar Meat", 1, 113, 80, 0 },
				[3713] = { "Soothing Spices", 0, 0, 2381 },
				[9998] = { "Bound Token", 1, 2408, 10, 0 },
			}
			Q.IsLoaded = function() return true end
			Q.ItemRecord = function(id) return records[id] end
			Q.HandsOver = function() return false end
			Q.GetQuestTitle = function(id) return id == 555 and "Soothing Turtle Bisque" or "Boar Meat" end
			E.GetGuide = function() return { id = "test/market", steps = { { goals = goals } } } end
			E.GetLiveStep = function() return 1 end
			E.Applies = function(_, i)
				return ns.Guides.Matches(goals[i].only, { faction = "Alliance" })
			end
			local function capture()
				AU.Show()
				local f = PolestarAuctionBuys
				local rows = {}
				for i, e in ipairs(AB.List("guide")) do
					rows[i] = { e.item, e.need, e.why, f.rows[i].Price:GetText() }
				end
				emit({ rows = rows, total = f.Total:GetText(), turtle = AU.CanBuyGoal(goals[1]), boar = AU.CanBuyGoal(goals[2]) })
			end

			w.addItem(3712, 3)
			AB.Changed()
			capture()

			quotes[3712] = 210
			updatePrices()
			stub.advance(0.5)
			capture()

			ns.Materials.NoteSearch(3712, { { price = 200, quantity = 2 } })
			stub.advance(0.5)
			capture()
		`,
	});

	assert.deepEqual(emitted, [
		{ rows: [[3712, 7, 'farm', 'No cached price']], total: 'No cached prices for the remaining quest items.', turtle: true, boar: false },
		{ rows: [[3712, 7, 'farm', 'Auctionator estimate: 14s 70c']], total: 'Estimated total for remaining quest items: 14s 70c', turtle: true, boar: false },
		{ rows: [[3712, 7, 'farm', '≈ 4s (5 still unpriced)']], total: 'Partial estimate for remaining quest items: 4s', turtle: true, boar: false },
	]);
});

test('complete and turn-in goals surface item requirements in the guide and legacy auction UI', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local ns, w = Polestar, stub.world
			local E, Q, U = ns.Engine, ns.QuestDB, ns.UI
			local AB, GF, AU = ns.AuctionBuys, U.GuideFrame, U.AuctionBuys
			local function records(kind, first, last, lines)
				Q.AddChunk(kind, first, last, "\\n" .. table.concat(lines, "\\n") .. "\\n")
			end

			records("quests", 9011, 9013, {
				"9011\\t'Materials for supper;30;1;;;;;;;;;{2,3712,10,2,3713,1,1,2408,4",
				"9012\\t'Cloth delivery;30;1;;;;;;;;;{2,4306,3,2,9000,1",
				"9013\\t'Out of the guide;30;1;;;;;;;;;{2,769,4",
			})
			records("items", 769, 9000, {
				"769\\t'Chunk of Boar Meat;1;113;80;0",
				"3712\\t'Turtle Meat;1;2408;40;0",
				"3713\\t'Soothing Spices;0;0;2381",
				"4306\\t'Silk Cloth;1;5839;10;0",
				"9000\\t'Account Token;1;113;5;0",
			})
			Q.SetMeta({})
			w.itemInfo[769] = { name = "Chunk of Boar Meat", classID = 7 }
			w.itemInfo[3712] = { name = "Turtle Meat", classID = 7 }
			w.itemInfo[3713] = { name = "Soothing Spices", classID = 7 }
			w.itemInfo[4306] = { name = "Silk Cloth", classID = 7 }
			w.itemInfo[9000] = { name = "Account Token", classID = 15, bind = 7 }
			w.onQuest(9011, { { type = "item", required = 10, text = "Turtle Meat" } })
			w.onQuest(9012, { { type = "item", required = 3, text = "Silk Cloth" } })
			w.onQuest(9013, { { type = "item", required = 4, text = "Chunk of Boar Meat" } })
			w.addItem(3712, 3)

			local quotes = { [3712] = 210, [3713] = 165, [4306] = 195, [9000] = 500, [769] = 35 }
			Auctionator = { API = { v1 = {
				GetAuctionPriceByItemID = function(_, id) return quotes[id] end,
				MultiSearchAdvanced = function(caller, terms) emit({ caller = caller, search = terms[1] }) end,
			} } }
			ns.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
			ns.RegisterGuide({
				id = "test/auction-objectives", pack = "test", title = "Auction Objectives", minLevel = 1, maxLevel = 60,
				steps = {
					{ title = "Cook supper", goals = { { t = "complete", quest = 9011, title = "Materials for supper" } } },
					{ title = "Deliver the cloth", goals = { { t = "turnin", quest = 9012, title = "Cloth delivery" } } },
				},
			})
			E.SetGuide("test/auction-objectives")
			stub.advance(2)

			local rows = {}
			for _, e in ipairs(AB.List("guide")) do rows[#rows + 1] = { e.item, e.need } end
			emit(rows)
			local guideRow
			for _, row in ipairs(GF.rows) do
				if row:IsShown() and row.psGoal and row.psGoal.quest == 9011 then guideRow = row end
			end
			assert(guideRow and guideRow.Sub:IsShown(), "complete goal's subline is visible")
			emit(guideRow.Sub:GetText())
			emit(AU.CanBuyGoal({ t = "turnin", quest = 9012, status = "active" }))
			emit(AU.CanBuyGoal({ t = "kill", quest = 9011, status = "active" }))

			guideRow:Click("RightButton")
			for _, row in ipairs(PolestarMenu.rows) do
				if row:IsShown() and row.Text:GetText() == "Auction house buys" then row:Click(); break end
			end
			local f = assert(PolestarAuctionBuys)
			local function visibleRows()
				local out = {}
				for i, r in ipairs(f.rows) do if r:IsVisible() then out[#out + 1] = r.Title:GetText() end end
				return out
			end
			emit({ shown = f:IsVisible(), rows = visibleRows(), total = f.Total:GetText() })

			AuctionFrame = CreateFrame("Frame", "AuctionFrame", UIParent)
			stub.fire("AUCTION_HOUSE_SHOW")
			stub.advance(0.5)
			local _, dock = f:GetPoint()
			emit({ docked = dock == AuctionFrame, search = f.rows[1].Search:IsVisible(), go = f.Go:IsShown() })
			f.rows[1].Search:Click()

			Auctionator = nil
			AU.Layout()
			emit({ shown = f:IsVisible(), search = f.rows[1].Search:IsShown() })
			AuctionFrame:Hide()
			stub.fire("AUCTION_HOUSE_CLOSED")
			emit(f:IsShown())

			AuctionHouseFrame = CreateFrame("Frame", "AuctionHouseFrame", UIParent)
			function AuctionHouseFrame:SelectBrowseResult(result) emit({ native = result.itemKey.itemID }) end
			AuctionHouseFrameMixin = { Event = { CommoditiesQuantitySelectionChanged = "quantity" } }
			function AuctionHouseFrame:TriggerEvent(event, count) emit({ event = event, count = count }) end
			C_AuctionHouse = {
				MakeItemKey = function(id) return { itemID = id } end,
				GetItemKeyInfo = function() return {} end,
				GetNumCommoditySearchResults = function() return 1 end,
				GetCommoditySearchResultInfo = function() return { unitPrice = 200, quantity = 10 } end,
			}
			stub.fire("AUCTION_HOUSE_SHOW")
			stub.advance(0.5)
			local _, modernDock = f:GetPoint()
			emit({ docked = modernDock == AuctionHouseFrame, search = f.rows[1].Search:IsVisible() })
			f.rows[1].Search:Click()
			stub.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 3712)
			stub.advance(0.5)

			C_PlayerInfo = C_PlayerInfo or {}
			C_PlayerInfo.IsSelfFoundActive = function() return true end
			AB.Changed()
			AU.Show()
			emit({ rows = visibleRows(), hint = f.Hint:GetText() })
		`,
	});

	assert.deepEqual(emitted, [
		[[3712, 7], [4306, 3]],
		'Optional: buy at the auction house (/polestar ah)',
		true,
		false,
		{ shown: true, rows: ['7 Turtle Meat', '3 Silk Cloth'], total: 'Estimated total for remaining quest items: 20s 55c' },
		{ docked: true, search: true, go: false },
		{ caller: 'Polestar', search: { searchString: 'Turtle Meat', isExact: true, quantity: 7 } },
		{ shown: true, search: false },
		false,
		{ docked: true, search: true },
		{ native: 3712 },
		{ event: 'quantity', count: 7 },
		{ rows: {}, hint: 'The auction house is unavailable to Self-Found characters.' },
	]);
});


test('optional goals and optional-only quests stay out across collect, complete, turn-in and log paths', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'], addons: ['Polestar'], login: true,
		script: `
			local ns, w = Polestar, stub.world
			local AB, AU, E, Q = ns.AuctionBuys, ns.UI.AuctionBuys, ns.Engine, ns.QuestDB
			w.itemInfo[4306] = { name = "Silk Cloth", classID = 7 }
			w.onQuest(9021, { { type = "item", required = 10, text = "Silk Cloth" } })
			Q.IsLoaded = function() return true end
			Q.ItemRecord = function() return { "Silk Cloth", 1, 5839, 10, 0 } end
			Q.QuestRecord = function() return { [Q.F.OBJ] = { 2, 4306, 10 } } end
			Q.HandsOver = function() return false end
			Q.GetQuestTitle = function() return "Optional delivery" end
			E.GetLiveStep = function() return 1 end
			E.Applies = function() return true end
			for _, kind in ipairs({ "collect", "complete", "turnin" }) do
				for _, stepOptional in ipairs({ false, true }) do
					local goal = { t = kind, quest = 9021, item = 4306, count = 10, optional = not stepOptional, status = "active" }
					local step = { optional = stepOptional, goals = { goal } }
					E.GetGuide = function() return { id = "test/optional", steps = { step } } end
					AB.Changed()
					assert(#AB.List("guide") == 0, kind .. ": no optional guide buy")
					assert(#AB.List("all") == 0, kind .. ": log cannot reintroduce optional-only quest")
					assert(not AU.CanBuyGoal(goal), kind .. ": no buy hint")
					assert(not AU.CheckGuide("test/optional"), kind .. ": no guide-open card")
				end
			end
			-- A quest-less required collect must not reintroduce an optional-only quest through lookahead.
			E.GetGuide = function() return { steps = { { goals = {
				{ t = "collect", item = 4306, count = 10 }, { t = "turnin", quest = 9021, optional = true },
			} } } } end
			AB.Changed()
			assert(#AB.List("guide") == 0 and #AB.List("all") == 0)
			-- A required goal for the same quest keeps it eligible; its optional collect stays out.
			E.GetGuide = function() return { steps = { { goals = {
				{ t = "accept", quest = 9021 }, { t = "collect", quest = 9021, item = 4306, count = 10, optional = true },
			} } } } end
			AB.Changed()
			assert(#AB.List("guide") == 0)
			assert(#AB.List("all") == 1, "a required quest in the log is still eligible")
			emit(true)
		`,
	});
	assert.deepEqual(emitted, [true]);
});

// A burst of bag and quest-log updates (the game sends dozens on looting, selling, moving items) refilled the guide
// window through AUCTION_BUYS_CHANGED each time, though nothing a list says had changed (#4066: the quest-log burst
// doubled in 0.4.4). Only a change to what a list says is announced.
test('a bag update that changes nothing the lists say announces nothing; a count that changes still does', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'], addons: ['Polestar'], login: true,
		script: `
			local ns, w = Polestar, stub.world
			local AB, AU, E, Q = ns.AuctionBuys, ns.UI.AuctionBuys, ns.Engine, ns.QuestDB
			w.itemInfo[3712] = { name = "Turtle Meat", classID = 7, subclassID = 8 }
			w.itemInfo[2589] = { name = "Linen Cloth", classID = 7 }
			local goal = { t = "collect", quest = 555, item = 3712, count = 10, status = "active" }
			Q.IsLoaded = function() return true end
			Q.ItemRecord = function(id) return id == 3712 and { "Turtle Meat", 1, 2408, 40, 0 } or nil end
			Q.HandsOver = function() return false end
			Q.GetQuestTitle = function() return "Soothing Turtle Bisque" end
			E.GetGuide = function() return { id = "test/burst", steps = { { goals = { goal } } } } end
			E.GetLiveStep = function() return 1 end
			E.Applies = function() return true end
			local fired = 0
			ns.On("AUCTION_BUYS_CHANGED", function() fired = fired + 1 end)
			AB.Changed()
			stub.advance(0.5)
			local function need() local l = AB.List("guide"); return l[1] and l[1].need or 0 end
			local out = { first = fired, need = need(), canBuy = AU.CanBuyGoal(goal) }
			fired = 0
			for _ = 1, 3 do
				for i = 1, 20 do
					stub.fire("QUEST_LOG_UPDATE")
					stub.fire("BAG_UPDATE", i % 5)
				end
				stub.fire("BAG_UPDATE_DELAYED")
				stub.advance(0.5)
			end
			w.addItem(2589, 4) -- an item no list asks for
			stub.advance(0.5)
			out.idle, out.idleNeed = fired, need()
			fired = 0
			w.addItem(3712, 3) -- one the list asks for
			stub.advance(0.5)
			out.bought, out.boughtNeed = fired, need()
			emit(out)
		`,
	});
	assert.deepEqual(emitted, [{ first: 1, need: 10, canBuy: true, idle: 0, idleNeed: 10, bought: 1, boughtNeed: 7 }]);
});

// Each step change judged the lists again and refilled the guide window 0.2 s later, though a step change mostly
// leaves them as they were (#4082: about 6 ms a step on the Barrens playthrough, for nothing). When every list
// handed out still reads the same, AUCTION_BUYS_CHANGED is not fired and the guide window keeps its card; it still
// fires when a list changed in the burst or when a previously read list was not re-read.
test('a step change that leaves the lists as they were announces nothing, and the guide window keeps its card', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local ns, w = Polestar, stub.world
			local E, Q, U = ns.Engine, ns.QuestDB, ns.UI
			local AB, GF = ns.AuctionBuys, U.GuideFrame
			Q.AddChunk("quests", 9011, 9011, "\\n9011\\t'Materials for supper;30;1;;;;;;;;;{2,3712,10\\n")
			Q.AddChunk("items", 3712, 3712, "\\n3712\\t'Turtle Meat;1;2408;40;0\\n")
			Q.SetMeta({})
			w.itemInfo[3712] = { name = "Turtle Meat", classID = 7 }
			w.onQuest(9011, { { type = "item", required = 10, text = "Turtle Meat" } })
			ns.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
			ns.RegisterGuide({
				id = "test/auction-steps", pack = "test", title = "Auction Steps", minLevel = 1, maxLevel = 60,
				steps = {
					{ title = "Look around", goals = { { t = "goto", map = 1411, x = 50, y = 50, text = "Look around" } } },
					{ title = "Look again", goals = { { t = "goto", map = 1411, x = 51, y = 51, text = "Look again" } } },
					{ title = "Look once more", goals = { { t = "goto", map = 1411, x = 52, y = 52, text = "Look once more" } } },
					{ title = "Look a last time", goals = { { t = "goto", map = 1411, x = 53, y = 53, text = "Look a last time" } } },
					{ title = "Cook supper", goals = { { t = "complete", quest = 9011, title = "Materials for supper" } } },
				},
			})
			E.SetGuide("test/auction-steps")
			stub.advance(4)
			local fired, refills = {}, 0
			ns.On("AUCTION_BUYS_CHANGED", function(arrived, same) fired[#fired + 1] = { arrived = arrived, same = same or false } end)
			local refill = GF.Refill
			GF.Refill = function(...) refills = refills + 1; return refill(...) end
			local function need() local l = AB.List("guide"); return l[1] and l[1].need or 0 end
			local out = { need = need(), step = E.GetStepIndex() }
			-- A reader asks for the list after the step change (as a row that can be bought does).
			E.Skip()
			need()
			stub.advance(0.5)
			out.moved = { step = E.GetStepIndex(), need = need(), fired = fired, refills = refills }
			fired, refills = {}, 0
			E.Skip()
			need()
			w.addItem(3712, 4) -- in the same burst: the list reads otherwise
			stub.fire("BAG_UPDATE_DELAYED")
			stub.advance(0.5)
			out.bought = { step = E.GetStepIndex(), need = need(), fired = fired, refills = refills }
			-- No reader since the change: the lists are not judged again only to compare, the window refills.
			fired, refills = {}, 0
			E.Skip()
			stub.advance(0.5)
			out.unread = { step = E.GetStepIndex(), fired = fired, refills = refills }
			emit(out)
		`,
	});
	assert.deepEqual(emitted, [{
		need: 10, step: 1,
		moved: { step: 2, need: 10, fired: {}, refills: 0 },
		bought: { step: 3, need: 6, fired: [{ arrived: false, same: false }], refills: 1 },
		unread: { step: 4, fired: [{ arrived: false, same: false }], refills: 1 },
	}]);
});

test('the shopping list combines remaining amounts across sections and prices the whole stack (#5601)', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local M, E = Polestar.Materials, Polestar.Engine
			E.GetGuide = function() return { id = "test/bars", title = "Engineering" } end
			local function bars(n, held)
				return { item = 2841, name = "Bronze Bar", way = "buy", need = n, held = held, toGet = n - held }
			end
			local first = bars(20, 0)
			E.MaterialRows = function() return {
				{ title = "First", items = { first } },
				{ title = "Second", items = { bars(30, 0) } },
			} end
			M.Price = function(item, count) return count * 2, { short = count > 40 } end
			local rows = M.BuyRows()
			local r = rows[1]
			emit({ #rows, r.toBuy, r.need, r.have, r.section, r.price, r.info and r.info.short })
			first = bars(20, 5)
			r = M.BuyRows()[1]
			emit({ r.toBuy, r.have })
			first = bars(20, 20)
			emit(M.BuyRows()[1].toBuy)
		`,
	});
	assert.deepEqual(emitted, [[1, 50, 50, 0, 'First, Second', 100, true], [45, 5], 30]);
});

test('a queued search for the same commodity fills its own quantity on its own results (#5601)', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			AuctionHouseFrame = CreateFrame("Frame", "AuctionHouseFrame", UIParent)
			function AuctionHouseFrame:SelectBrowseResult(result) end
			AuctionHouseFrameMixin = { Event = { CommoditiesQuantitySelectionChanged = "quantity" } }
			function AuctionHouseFrame:TriggerEvent(event, count) emit(count) end
			C_AuctionHouse = {
				MakeItemKey = function(id) return { itemID = id } end,
				GetItemKeyInfo = function() return { isCommodity = true } end,
				GetNumCommoditySearchResults = function() return 1 end,
				GetCommoditySearchResultInfo = function() return { unitPrice = 200, quantity = 50 } end,
			}
			local M = Polestar.Materials
			assert(M.Search(2841, 20))
			assert(M.Search(2841, 30))
			stub.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2841)
			stub.advance(0.1)
			emit("second result")
			stub.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2841)
			stub.advance(0.1)
		`,
	});
	assert.deepEqual(emitted, ['second result', 30]);
});

test('a later bag count change after an idle BAG_UPDATE_DELAYED still fires AUCTION_BUYS_CHANGED (#6905)', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local ns, w = Polestar, stub.world
			local AB, E, Q = ns.AuctionBuys, ns.Engine, ns.QuestDB
			w.itemInfo[3712] = { name = "Turtle Meat", classID = 7, subclassID = 8 }
			w.itemInfo[2589] = { name = "Linen Cloth", classID = 7 }
			local goal = { t = "collect", quest = 555, item = 3712, count = 10, status = "active" }
			Q.IsLoaded = function() return true end
			Q.ItemRecord = function(id) return id == 3712 and { "Turtle Meat", 1, 2408, 40, 0 } or nil end
			Q.HandsOver = function() return false end
			Q.GetQuestTitle = function() return "Soothing Turtle Bisque" end
			E.GetGuide = function() return { id = "test/burst-6905", steps = { { goals = { goal } } } } end
			E.GetLiveStep = function() return 1 end
			E.Applies = function() return true end
			local fired = 0
			ns.On("AUCTION_BUYS_CHANGED", function() fired = fired + 1 end)
			AB.Changed()
			stub.advance(0.5)
			-- UI reads the list once, then an unrelated bag update fires (e.g. moving/looting another item)
			assert(AB.List("guide")[1].need == 10)
			fired = 0
			w.addItem(2589, 1)
			stub.advance(0.5)
			local afterIdle = fired
			-- Without the UI re-reading AB.List, the player now gains a needed item (e.g. disenchanting)
			w.addItem(3712, 3)
			stub.advance(0.5)
			emit({ afterIdle = afterIdle, afterGain = fired, need = AB.List("guide")[1].need })
		`,
	});
	assert.deepEqual(emitted, [{ afterIdle: 0, afterGain: 1, need: 7 }]);
});

test('Gorilla Fang is a quest item the guide can suggest once the client confirms it is unbound (#7113)', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'], addons: ['Polestar'], login: true,
		script: `
			local w, E, Q, AB = stub.world, Polestar.Engine, Polestar.QuestDB, Polestar.AuctionBuys
			local collect = { t = "collect", item = 2799, count = 10, status = "active" }
			local step = { goals = { collect, { t = "turnin", quest = 349 } } }
			E.GetGuide = function() return { steps = { step } } end
			E.GetLiveStep = function() return 1 end
			E.Applies = function() return true end
			Q.IsLoaded = function() return true end
			Q.ItemRecord = function() return { "Gorilla Fang", 1, 1511, 46.3, 0 } end
			Q.QuestRecord = function() return { [Q.F.OBJ] = { 2, 2799, 10 } } end
			Q.GetQuestTitle = function() return "Stranglethorn Fever" end
			Q.HandsOver = function() return false end
			w.itemInfo[2799] = { name = "Gorilla Fang", classID = 12, bind = 0, uncached = true }
			w.addItem(2799, 3)
			AB.Changed()
			local list, pending = AB.List("guide")
			emit({ #list, pending })
			w.itemArrives(2799)
			list, pending = AB.List("guide")
			local entry = list[1] or {}
			emit({ #list, pending, entry.need, entry.why, entry.kills, Polestar.UI.AuctionBuys.CanBuyGoal(collect) })
		`,
	});
	assert.deepEqual(emitted, [[0, true], [1, false, 7, 'farm', 22, true]]);
});

test('quest items with a binding or a missing bind type stay off the shopping list (#7113)', () => {
	runAddon({
		stubs: ['stub_world.lua', 'stub_quests.lua'], addons: ['Polestar'], login: true,
		script: `
			local w, Q, AB = stub.world, Polestar.QuestDB, Polestar.AuctionBuys
			Q.IsLoaded = function() return true end
			Q.ItemRecord = function() return { "Quest Token", 1, 113, 1, 0 } end
			w.itemInfo[9998] = { name = "Quest Token", classID = 12 }
			for _, bind in ipairs({ 1, 2, 3, 4 }) do
				w.itemInfo[9998].bind = bind
				assert(AB.Judge(9998, 1) == false)
			end
			-- A cached name with no 14th return value is not evidence of an unbound item.
			C_Item.GetItemInfo = function() return "Quest Token" end
			assert(AB.Judge(9998, 1) == false)
		`,
	});
});
