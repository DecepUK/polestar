'use strict';
const { test } = require('node:test');
const { runAddon } = require('./helpers/lua');

test('#7100: missing quest IDs never reach the chain or objective caches', () => {
	runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local E, Q = Polestar.Engine, Polestar.QuestDB
local name, own = debug.getupvalue(E.GroupAnswer, 1)
assert(name == "Own")
local ids = {}
Q.IsLoaded = function() return true end
Q.QuestIds = function() return ids end
Q.GetQuest = function() error("invalid quest lookup") end
local function check(q)
	assert(own.chainPast(q) == nil)
	assert(own.laterOf(q) == own.NO_LATER)
	assert(own.questDoneFor(39, q) == false)
	assert(own.escortEnd(q) == nil)
	assert(own.skipMark({ quest = q }) == nil and own.closedMark(q) == nil)
	own.listed(q)
	assert(E.SkipBehind(q) == false)
	assert(own.pinBuild(q, 1, {}) == nil)
	assert(own.strandGoal(q, 1434) == nil)
	assert(next(own.pastGen) == nil)
end
check(nil)
check("192")`,
	});
});

test('#7100: invalid quest IDs never reach the quest log', () => {
	runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local C = Polestar.Compat
local function unexpected() error("invalid quest log call") end
C_QuestLog = setmetatable({}, { __index = function() return unexpected end })
StaticPopup_Show, QuestLogPushQuest = unexpected, unexpected
local function check(q)
	assert(not C.IsQuestCompleted(q) and not C.IsOnQuest(q))
	assert(not C.IsQuestReadyForTurnIn(q) and not C.IsQuestFailed(q))
	assert(C.GetQuestObjectives(q) == nil and C.GetQuestTitle(q) == nil)
	assert(C.GetQuestLevel(q) == nil)
	assert(not C.AskAbandonQuest(q) and not C.AbandonQuest(q) and not C.ShareQuest(q))
end
check(nil)
check("192")`,
	});
});
