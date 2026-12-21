'use strict';
// #4272, #6988: a quest item no quest needs any more (handed in, grey, or not
// for this character) gets the red leftover border, its tooltip says why quest
// by quest, and the bag-space button may delete it once no quest in the log
// asks for it. Unaccepted non-grey eligible quests, repeatable quests,
// uncommon+ items, and useable items (enchants/consumables) are never marked.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const SETUP = `state = { done = {}, log = {}, level = {}, avail = {}, starts = {}, ahead = {}, objectives = {}, plevel = 30 }
	C_QuestLog = {
		IsOnQuest = function(id) return state.log[id] == true end,
		IsQuestFlaggedCompleted = function(id) return state.done[id] == true end,
		IsRepeatableQuest = function() return false end,
	}`;

const STUBS = `
	local Q, s = Polestar.QuestDB, state
	Q.IsRunning = function() return true end
	Q.ItemQuests = function(id) return ({ [1] = { 10 }, [2] = { 20 }, [3] = { 30 }, [4] = { 40 }, [5] = { 50 }, [6] = { 60, 61 } })[id] end
	Q.GetQuestLevel = function(q) return s.level[q] end
	Q.CheckAvailable = function(q) local r = s.avail[q]; if r == true then return true end; return false, r end
	Q.StartedBy = function(id) return s.starts[id] end
	Q.PlayerContext = function(_, ctx) ctx.level = s.plevel; return ctx end
	Q.ObjectivesForItem = function(id) return s.objectives[id] end
	Q.IsItemNeededAhead = function(id) return s.ahead[id] == true end
	Polestar.Compat = Polestar.Compat or {}
	Polestar.Compat.GetPlayerInfo = function() return { level = s.plevel } end
	Polestar.QoL = Polestar.QoL or {}
	Polestar.QoL.Client = Polestar.QoL.Client or {}
	Polestar.QoL.Client.CLASS_QUEST = 12
	Polestar.QoL.Client.QUALITY_POOR, Polestar.QoL.Client.QUALITY_COMMON, Polestar.QoL.Client.QUALITY_UNCOMMON = 0, 1, 2
	Polestar.QoL.Client.ItemClass = function() return 12 end
	Polestar.QoL.Client.ItemQuality = function() return 1 end
	Polestar.QoL.Client.ItemSpell = function() return nil end
	Polestar.QoL.Client.ItemSpellSupported = function() return true end
	Polestar.QoL.Client.ItemInfoLoaded = function() return true end
	Polestar.QoL.Kept = function() return nil end
	local function why(id)
		local list = Q.LeftoverQuests(id)
		if not list then return false end
		local out = {}
		for i = 1, #list do out[i] = list[i].why end
		return table.concat(out, ",")
	end`;

test('a quest item is a leftover when its quests are done, grey in the log, or permanently ineligible (never merely unaccepted)', () => {
	const out = runAddon({
		before: SETUP,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/BagMarks.lua'] }],
		script: STUBS + `
		-- Grey at 30 is 22 or lower (Q.GreyLevel). Never-accepted grey quest (20) is NOT a leftover.
		s.done[10] = true
		s.level[20], s.avail[20] = 12, "grey"
		s.level[30], s.avail[30] = 28, true
		s.level[40], s.avail[40] = 28, "eligibility"
		s.level[50], s.avail[50] = 28, "level"
		s.starts[5] = { 50 }
		emit({ why(1), why(2), why(3), why(4), why(5) })
		-- A grey quest in the log lets its item go for the warning border, but not for delete; a green one keeps it.
		s.log[20], s.objectives[2] = true, {}
		s.log[30], s.objectives[3] = true, {}
		emit({ why(2), Q.IsDeletableLeftover(2), why(3), Q.IsDeletableLeftover(1) })
		-- A guide ahead that takes the quest again keeps the item.
		s.ahead[1] = true
		emit(why(1))
		s.ahead[1] = nil
		-- Every quest must let it go: one handed in, one still open in the log.
		s.done[60], s.log[61], s.level[61] = true, true, 28
		emit(why(6))
		s.level[61] = 15
		emit(why(6))
	` }).emitted;
	assert.deepEqual(out, [
		['done', false, false, 'other', false],
		['grey', false, false, true],
		false,
		false,
		'done,grey',
	]);
});

test('the leftover tooltip says why, quest by quest', () => {
	const out = runAddon({
		before: SETUP,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/BagMarks.lua'] }],
		script: STUBS + `
		s.done[10] = true
		s.level[20], s.avail[20] = 12, "grey"
		s.level[40], s.avail[40] = 28, "eligibility"
		Q.TooltipQuestName = function(q) return "Q" .. q, { r = 1, g = 1, b = 1 } end
		Q.Color = function() return { r = 0.5, g = 0.5, b = 0.5 } end
		local hook, lines = nil, {}
		Polestar.Hooks = {
			ItemLines = function(_, fn) hook = fn end,
			AddLine = function(_, a, b) lines[#lines + 1] = b and (a .. " " .. b) or a end,
		}
		Q.RedrawBagMarks()
		hook({}, nil, 1); hook({}, nil, 4)
		s.log[20], s.objectives[2] = true, {}
		hook({}, nil, 2)
		emit(lines)
	` }).emitted;
	assert.deepEqual(out, [[
		'Related quests completed (likely safe to delete)', 'Q10:', '  Done',
		'No quest needs this any more (likely safe to delete)', 'Q40:', '  Not for you',
		'Its quest is grey: abandon it, then this is likely safe to delete', 'Q20:', '  Grey',
	]]);
});

test('the bag-space button offers grey junk first, then a leftover no quest in the log asks for, never a quest starter', () => {
	const out = runAddon({
		before: SETUP,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/BagMarks.lua', 'QoL/QoL.lua', 'QoL/Space.lua'] }],
		script: STUBS + `
		s.done[10] = true
		s.level[20], s.avail[20] = 12, "grey"
		-- Bag 0: slot 1 item 2 (unaccepted grey quest -> never deletable), slot 2 item 1 (handed in, common quality), slot 3 a grey-quality junk item worth 5.
		local bag = { { itemID = 2, stackCount = 1, hasNoValue = true, quality = 1 }, { itemID = 1, stackCount = 1, hasNoValue = true, quality = 1 }, { itemID = 77, stackCount = 1, quality = 0 } }
		local starter = {}
		local C = Polestar.QoL.Client
		C.QUALITY_POOR, C.QUALITY_COMMON, C.QUALITY_UNCOMMON = 0, 1, 2
		C.NumBags = function() return 0 end
		C.NumSlots = function() return #bag end
		C.SlotInfo = function(_, slot) return bag[slot] end
		C.SellPrice = function() return 5 end
		C.SlotSellPrice = function() return 5 end
		C.SlotQuest = function(_, slot) return bag[slot].itemID ~= 77 end
		C.SlotStartsQuest = function(_, slot) return starter[slot] end
		Polestar.QoL.Marks = { Protected = function() return false end, Junk = function() return false end }
		local Space = Polestar.QoL.Space
		-- A leftover has no sell price, so it would always be the cheapest: the grey item goes first.
		local j = Space.Cheapest()
		emit({ j.slot, j.id })
		-- The grey item gone: the handed-in leftover (slot 2) is offered, never the unaccepted grey quest item (slot 1).
		bag[3] = {}
		j = Space.Cheapest()
		emit({ j.slot, j.id })
		-- Quest starter or grey quest in the log keeps its item out of the delete.
		s.log[20], s.objectives[2] = true, {}
		bag[2] = { itemID = 1, stackCount = 1, hasNoValue = true, quality = 1 }
		starter[2] = 99
		j = Space.Cheapest()
		emit(j and { j.slot, j.id } or false)
		-- An item handed over by a quest in the log (Q.LogHandsOver) is never a leftover or offered for deletion (#5902).
		starter[2] = nil
		Q.LogHandsOver = function(id) return id == 1 end
		emit({ leftover = Q.LeftoverQuests(1) ~= nil, deletable = Q.IsDeletableLeftover(1), space = Space.Cheapest() ~= nil })
	` }).emitted;
	assert.deepEqual(out, [[3, 77], [2, 1], false, { leftover: false, deletable: false, space: false }]);
});

test('the bag-space button never deletes items needed by quests, delivery items, or guide items (#6014)', () => {
	const out = runAddon({
		before: SETUP,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/BagMarks.lua', 'QoL/QoL.lua', 'QoL/Space.lua'] }],
		script: STUBS + `
		local Q = Polestar.QuestDB
		local hand = false
		Q.LogHandsOver = function(id) return id == 88 and hand end
		Polestar.Engine = { ItemGuides = function(id) return id == 99 and { "g" } or nil end }
		local bag = {
			-- Grey item still needed ahead by a quest (unflagged by SlotQuest).
			{ itemID = 81, stackCount = 1, quality = 0 },
			-- Handover/delivery item for a quest in the log, flagged as SlotQuest.
			{ itemID = 88, stackCount = 1, hasNoValue = true },
			-- Grey item used by a guide ahead.
			{ itemID = 99, stackCount = 1, quality = 0 },
		}
		local C = Polestar.QoL.Client
		C.QUALITY_POOR, C.QUALITY_COMMON = 0, 1
		C.NumBags = function() return 0 end
		C.NumSlots = function() return #bag end
		C.SlotInfo = function(_, slot) return bag[slot] end
		C.SellPrice = function() return 5 end
		C.SlotSellPrice = function() return 5 end
		C.SlotQuest = function(_, slot) return bag[slot].itemID == 88 end
		C.SlotStartsQuest = function() return nil end
		Polestar.QoL.Marks = { Protected = function() return false end, Junk = function() return false end }
		local Space = Polestar.QoL.Space
		s.ahead[81] = true
		hand = true
		emit(Space.Cheapest() or false)
		-- Once no longer needed, the grey item becomes deletable again.
		s.ahead[81] = nil
		hand = false
		bag[2], bag[3] = {}, {}
		local j = Space.Cheapest()
		emit(j and { j.slot, j.id } or false)
	` }).emitted;
	assert.deepEqual(out, [false, [1, 81]]);
});

test('repeatable, unaccepted, uncommon+, and useable quest items are never marked leftover or deletable (#6988)', () => {
	const out = runAddon({
		before: SETUP,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/BagMarks.lua', 'QoL/QoL.lua', 'QoL/Space.lua'] }],
		script: STUBS + `
		local Q, s = Polestar.QuestDB, state
		local codexQuests = {}
		local rep = {}
		C_QuestLog.IsRepeatableQuest = function(id) return rep[id] == true end
		Polestar.Codex = {
			IsLoaded = function() return true end,
			Quest = function(id) return codexQuests[id] end,
		}
		Q.ItemQuests = function(id)
			return ({
				[11] = { 101 }, -- grey repeatable via client flag (never flagged done)
				[12] = { 102 }, -- non-grey repeatable via Codex (e.g. Scourgestones / Librams)
				[13] = { 103 }, -- prerequisite-locked turn-in
				[14] = { 104 }, -- level-locked turn-in (non-starter)
				[15] = { 105 }, -- unaccepted common item without Codex repeatable flag (e.g. Blood of Heroes / Scourgestone)
				[16] = { 106 }, -- uncommon+ item even if its quest is done (e.g. Arcanum / raid token / dungeon relic)
				[17] = { 107 }, -- common useable item with a Use: spell even if its quest is done (e.g. enchant/consumable)
			})[id]
		end
		s.plevel = 60
		s.level[101], s.avail[101], rep[101] = 45, "grey", true
		s.level[102], s.avail[102], codexQuests[102] = 55, true, { id = 102, repeatable = true }
		s.level[103], s.avail[103] = 55, "prerequisite"
		s.level[104], s.avail[104] = 60, "level"
		s.level[105], s.avail[105] = 60, true
		s.done[106] = true
		s.done[107] = true

		local bag = {
			{ itemID = 11, stackCount = 1, hasNoValue = true },
			{ itemID = 12, stackCount = 1, hasNoValue = true },
			{ itemID = 13, stackCount = 1, hasNoValue = true },
			{ itemID = 14, stackCount = 1, hasNoValue = true },
			{ itemID = 15, stackCount = 1, hasNoValue = true },
			{ itemID = 16, stackCount = 1, hasNoValue = true, quality = 2 },
			{ itemID = 17, stackCount = 1, hasNoValue = true, quality = 1 },
		}
		local C = Polestar.QoL.Client
		C.QUALITY_POOR, C.QUALITY_COMMON, C.QUALITY_UNCOMMON = 0, 1, 2
		C.ItemQuality = function(id) return id == 16 and 2 or 1 end
		C.ItemSpell = function(id) return id == 17 and "Enchant Head/Legs" or nil end
		C.NumBags = function() return 0 end
		C.NumSlots = function() return #bag end
		C.SlotInfo = function(_, slot) return bag[slot] end
		C.SellPrice = function() return 0 end
		C.SlotSellPrice = function() return 0 end
		C.SlotQuest = function() return true end
		C.SlotStartsQuest = function() return nil end
		Polestar.QoL.Marks = { Protected = function() return false end, Junk = function() return false end }

		emit({
			left11 = Q.LeftoverQuests(11) ~= nil,
			left12 = Q.LeftoverQuests(12) ~= nil,
			left13 = Q.LeftoverQuests(13) ~= nil,
			left14 = Q.LeftoverQuests(14) ~= nil,
			left15 = Q.LeftoverQuests(15) ~= nil,
			left16 = Q.LeftoverQuests(16) ~= nil,
			left17 = Q.LeftoverQuests(17) ~= nil,
			del12 = Q.IsDeletableLeftover(12),
			del15 = Q.IsDeletableLeftover(15),
			del16 = Q.IsDeletableLeftover(16),
			del17 = Q.IsDeletableLeftover(17),
			space = Polestar.QoL.Space.Cheapest() ~= nil,
		})
	` }).emitted;
	assert.deepEqual(out, [{
		left11: false,
		left12: false,
		left13: false,
		left14: false,
		left15: false,
		left16: false,
		left17: false,
		del12: false,
		del15: false,
		del16: false,
		del17: false,
		space: false,
	}]);
});

test('uncached item quality, missing spell lookup, or uncommon/unknown slot quality fail closed against deletion', () => {
	const out = runAddon({
		before: SETUP,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/BagMarks.lua', 'QoL/QoL.lua', 'QoL/Space.lua'] }],
		script: STUBS + `
		local Q, s = Polestar.QuestDB, state
		local C = Polestar.QoL.Client
		Q.ItemQuests = function(id) return ({ [21] = { 201 }, [22] = { 202 }, [23] = { 203 }, [24] = { 204 } })[id] end
		s.done[201], s.done[202], s.done[203], s.done[204] = true, true, true, true
		C.QUALITY_POOR, C.QUALITY_COMMON, C.QUALITY_UNCOMMON = 0, 1, 2

		-- 1) Uncached item quality (nil) with uncommon slot quality (2): must fail closed.
		C.ItemQuality = function(id) if id == 21 then return nil end return 1 end
		C.ItemInfoLoaded = function(id) return id ~= 22 end
		C.ItemSpellSupported = function() return true end
		C.ItemSpell = function() return nil end
		local bag = {
			{ itemID = 21, stackCount = 1, hasNoValue = true, quality = 2 }, -- lookup quality nil, slot quality 2
			{ itemID = 22, stackCount = 1, hasNoValue = true, quality = 1 }, -- ItemInfoLoaded false
			{ itemID = 23, stackCount = 1, hasNoValue = true, quality = 2 }, -- lookup quality 1, conflicting slot quality 2
			{ itemID = 24, stackCount = 1, hasNoValue = true },              -- unknown slot quality (nil)
		}
		C.NumBags = function() return 0 end
		C.NumSlots = function() return #bag end
		C.SlotInfo = function(_, slot) return bag[slot] end
		C.SellPrice = function() return 0 end
		C.SlotSellPrice = function() return 0 end
		C.SlotQuest = function() return true end
		C.SlotStartsQuest = function() return nil end
		Polestar.QoL.Marks = { Protected = function() return false end, Junk = function() return false end }

		local nilQual = Q.IsDeletableLeftover(21)
		local uncached = Q.IsDeletableLeftover(22)
		local spaceWithBadSlots = Polestar.QoL.Space.Cheapest() ~= nil

		-- 2) Unavailable spell lookup API: must fail closed even for common loaded item.
		C.ItemQuality = function() return 1 end
		C.ItemInfoLoaded = function() return true end
		C.ItemSpellSupported = function() return false end
		local noSpellApi = Q.IsDeletableLeftover(24)

		-- 3) Once loaded, common quality, spell API supported, and slot confirms common quality: allowed.
		C.ItemSpellSupported = function() return true end
		bag[2] = {}
		bag[4].quality = 1
		local okSpace = Polestar.QoL.Space.Cheapest()
		emit({
			nilQual = nilQual,
			uncached = uncached,
			spaceWithBadSlots = spaceWithBadSlots,
			noSpellApi = noSpellApi,
			okId = okSpace and okSpace.id or false,
		})
	` }).emitted;
	assert.deepEqual(out, [{
		nilQual: false,
		uncached: false,
		spaceWithBadSlots: false,
		noSpellApi: false,
		okId: 24,
	}]);
});
