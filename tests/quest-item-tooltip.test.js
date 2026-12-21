'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');

// Quest lines on tooltips name the quest with its level and difficulty colour:
// a mob's objective, a quest that handed an item over while it is in the log,
// and a leftover item's done quests.
test('quest tooltips name the quest with its level, difficulty colour and state', () => {
	const fixture = path.join(__dirname, 'fixtures', 'questdb', 'expected', 'Quests.lua');
	const out = runAddon({
		before: `state = { done = {}, log = {}, ready = {} }
			C_QuestLog = {
				IsOnQuest = function(id) return state.log[id] == true end,
				IsQuestFlaggedCompleted = function(id) return state.done[id] == true end,
				IsRepeatableQuest = function() return false end,
			}
			QuestDifficultyColors = {
				impossible = { r = 1, g = 0.1, b = 0.1 }, verydifficult = { r = 1, g = 0.5, b = 0.25 },
				difficult = { r = 1, g = 0.82, b = 0 }, standard = { r = 0.25, g = 0.75, b = 0.25 },
				trivial = { r = 0.5, g = 0.5, b = 0.5 },
			}`,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/Tooltips.lua', 'Quests/BagMarks.lua'] }],
		script: `
		local Q, s = Polestar.QuestDB, state
		dofile(${JSON.stringify(fixture.replace(/\\/g, '/'))})
		local fields = {}
		for i = 1, 20 do fields[i] = "" end
		fields[1], fields[2], fields[19] = "'Mail Run", "12", "902"
		Q.AddChunk("quests", 9001, 9001, string.char(10) .. "9001" .. string.char(9) .. table.concat(fields, ";") .. string.char(10))
		Q.SetMeta({})
		-- The item index is built over the next frames (Q.ITEM_SLICE quests each).
		Q.ItemQuests(0)
		stub.advance(0.5)
		Q.IsRunning = function() return true end
		Q.ObjectivesForItem = function() return nil end
		Q.Color = function(name) return { r = 0, g = 0, b = 0, name = name } end
		Polestar.Compat = {
			GetPlayerLevel = function() return 10 end,
			GetQuestLevel = function() return nil end,
			IsSecret = function() return false end,
			IsQuestTrivial = function(q, p) return q <= p - 6 end,
			IsOnQuest = function(id) return s.log[id] == true end,
			IsQuestCompleted = function(id) return s.done[id] == true end,
			IsQuestReadyForTurnIn = function(id) return s.ready[id] == true end,
		}
		Polestar.QoL = {
			Client = {
				CLASS_QUEST = 12,
				QUALITY_UNCOMMON = 2,
				ItemClass = function() return 12 end,
				ItemQuality = function() return 1 end,
				ItemSpell = function() return nil end,
				ItemSpellSupported = function() return true end,
				ItemInfoLoaded = function() return true end,
			},
			Kept = function() return nil end,
		}
		local lines
		local function round(x) return x and math.floor(x * 100 + 0.5) / 100 end
		Polestar.Hooks = {
			UnitLines = function() end,
			ItemLines = function(owner, fn) if owner == "quest-leftovers" then Polestar._leftover = fn end end,
			AddLine = function(_, l, r, cr, cg, cb) lines[#lines + 1] = { l, r or false, round(cr) or false, round(cg) or false, round(cb) or false } end,
		}
		local function hover(item)
			lines = {}
			Q.AddItemLines({}, item)
			if Polestar._leftover then Polestar._leftover({}, nil, item) end
			return lines
		end
		Polestar.Set("qol.questTooltips", true)
		Q.RedrawBagMarks()
		emit(#hover(902))
		s.log[9001] = true
		emit(hover(902))
		s.ready[9001] = true
		emit(hover(902))
		Polestar.Set("qol.questLevels", false)
		emit(hover(902))
		Polestar.Set("qol.questLevels", true)
		s.done[33] = true
		emit(hover(750))
		Q.ObjectivesForNpc = function(id)
			if id == 55 then return { { q = 9001, kind = 1, id = 55, name = "Kobold Vermin", cur = 3, max = 10, entry = { title = "Mail Run" } } } end
		end
		Q.ObjectivesForTalk = function() return nil end
		Q.ProgressText = function(o) return o.cur .. "/" .. o.max end
		Polestar.Set("qol.questTooltipsNpc", false)
		lines = {}
		Q.AddUnitLines({}, 55)
		emit(lines)
		-- The item index in, the item tooltip on show is drawn again.
		local refreshed = {}
		Polestar.Hooks.HoveredItem = function() return "link", 902 end
		Polestar.Hooks.RefreshItem = function(id) refreshed[#refreshed + 1] = id end
		Polestar.Fire("QUESTDB_ITEM_QUESTS")
		emit(refreshed)
	` }).emitted;
	assert.deepEqual(out, [
		0,
		[['[12] Mail Run:', false, 1, 0.82, 0], ['  In your quest log', false, 0, 0, 0]],
		[['[12] Mail Run:', false, 1, 0.82, 0], ['  Turn in', false, 0, 0, 0]],
		[['Mail Run:', false, 1, 0.82, 0], ['  Turn in', false, 0, 0, 0]],
		[
			['Related quests completed (likely safe to delete)', false, false, false, false],
			['[2] Wolves Across the Border:', false, 0.5, 0.5, 0.5],
			['  Done', false, 0, 0, 0],
		],
		[['[12] Mail Run:', false, 1, 0.82, 0], ['  Kill Kobold Vermin 3/10', false, 0, 0, 0]],
		[902],
	]);
});

// A mob's objective the quest has done with an item reads "Use <item> on <mob>", not "Kill <mob>" (#6232: A
// Serving of Strength feeds the Rog'mar Trainees with Hearty Stew). The quest log's own words still win, and a
// mob with no use item in the Codex stays "Kill".
test('a mob the quest has you use an item on reads as a use, not a kill (#6232)', () => {
	const out = runAddon({
		before: 'C_QuestLog = {}',
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/LuaChunks.lua', 'Core/BagSlots.lua', 'Quests/QuestDB.lua', 'Quests/Tooltips.lua'] }],
		script: `
		local Q = Polestar.QuestDB
		Q.IsRunning = function() return true end
		Q.Color = function(name) return { r = 0, g = 0, b = 0, name = name } end
		Q.ProgressText = function(o) return o.cur .. "/" .. o.max end
		Q.ObjectivesForTalk = function() return nil end
		Polestar.Set("qol.questTooltips", true)
		Polestar.Compat = {
			GetPlayerLevel = function() return 43 end, GetQuestLevel = function() return nil end,
			IsSecret = function() return false end, ObjectiveLabel = function(t) return (t:gsub(":%s*%d+/%d+$", "")) end,
		}
		Polestar.Codex = {
			Quest = function(id)
				if id == 94481 then return { objectives = { { id = 256749, useItem = 265066 } } } end
			end,
			Name = function(kind, id) if kind == "item" and id == 265066 then return "Hearty Stew" end end,
		}
		local lines
		Polestar.Hooks = { AddLine = function(_, l) lines[#lines + 1] = l end }
		local function hover(q, npc, name, logText)
			Q.ObjectivesForNpc = function() return { { q = q, kind = 1, id = npc, name = name, cur = 3, max = 8, logText = logText, entry = { title = "A Serving of Strength" } } } end
			lines = {}
			Q.AddUnitLines({}, npc)
			return lines[2]
		end
		emit(hover(94481, 256749, "Rog'mar Trainee", "Rog'mar Trainee fed: 3/8"))
		emit(hover(94481, 256749, "Rog'mar Trainee", "Trainees fed: 3/8"))
		emit(hover(9001, 55, "Kobold Vermin", nil))
	` }).emitted;
	assert.deepEqual(out, [
		"  Use Hearty Stew on Rog'mar Trainee 3/8",
		'  Trainees fed 3/8',
		'  Kill Kobold Vermin 3/8',
	]);
});
