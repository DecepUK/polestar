'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('skipGrey catch-up passes grey unanswered when-group steps and empty GuideFrame shows level-appropriate suggestion (#6926)', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		before: `
local w = stub.world
w.level = 45
w.race, w.raceName, w.faction = "Human", "Human", "Alliance"
w.class, w.className = "PALADIN", "Paladin"
w.complete({ 1001 })
PolestarDB = { schema = 1, settings = { behavior = { skipGrey = true, groupQuests = "ask", autoSelectGuide = false, suggestFrom = { "test" } } } }
PolestarCharDB = nil
`,
		script: `
local P = Polestar
local G, E, GF = P.Guides, P.Engine, P.UI.GuideFrame
P.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })

assert(P.RegisterGuide({
	id = "test/start-1-10",
	pack = "test",
	title = "Elwynn Forest (1-10)",
	faction = "Alliance",
	races = { "Human" },
	category = "Leveling",
	minLevel = 1, maxLevel = 10,
	next = "test/mid-32-33",
	steps = {
		{ title = "Starter", goals = { { t = "accept", quest = 1001, qlvl = 2, title = "Starter Quest" }, { t = "turnin", quest = 1001, title = "Starter Quest" } } },
		{ title = "Starter 2", goals = { { t = "accept", quest = 1002, qlvl = 3, title = "Grey Starter" } } },
	},
}))
assert(P.RegisterGuide({
	id = "test/mid-32-33",
	pack = "test",
	title = "Wetlands & Hillsbrad (32-33)",
	faction = "Alliance",
	category = "Leveling",
	minLevel = 32, maxLevel = 33,
	next = "test/hi-44-46",
	steps = {
		{ title = "Ashlan Stonesmirk", when = { { k = "group", q = 88756 } }, goals = { { t = "accept", quest = 88756, qlvl = 33, title = "Bring Back a Bang" } } },
		{ title = "Direforge Hill", when = { { k = "group", q = 88756 } }, goals = { { t = "collect", item = 280806, itemName = "Stolen Explosives", quest = 88756, oi = 1, count = 1, title = "Bring Back a Bang" } } },
	},
}))
assert(P.RegisterGuide({
	id = "test/hi-44-46",
	pack = "test",
	title = "Tanaris & Feralas (44-46)",
	faction = "Alliance",
	category = "Leveling",
	minLevel = 44, maxLevel = 46,
	steps = {
		{ title = "At level work", goals = { { t = "accept", quest = 9945, qlvl = 45, title = "Level 45 Quest" } } },
	},
}))

stub.login()
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)

-- Starting catch-up via StartGuide passes both grey when-group steps and lands on the level 45 guide.
assert(E.StartGuide())
for _ = 1, 6 do stub.advance(0.25) end
emit({
	suggest = G.Suggest(),
	guide = E.GetGuide() and E.GetGuide().id or false,
	step = E.GetStepIndex(),
})
`,
	}).emitted;

	assert.equal(out.suggest, 'test/hi-44-46');
	assert.equal(out.guide, 'test/hi-44-46', `catch-up passes grey when-group steps into level 45 guide, landed on ${out.guide} step ${out.step}`);
});
