'use strict';
// #6466 (Meta): While you're here must not suggest collecting the filled item
// (e.g. Filled Etched Phial at Ashenvale Moonwell) when the same step's earlier
// non-optional `use` goal (e.g. Etched Phial) is not done / missing its item.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function candidates(quest, item, goals) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 47.6, 45.1)
w.setLevel(29)
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.Set("behavior.suggestFrom", "test")
Polestar.RegisterGuide({ id = "test/phial", pack = "test", title = "Phial", category = "Leveling", minLevel = 1, maxLevel = 60,
	steps = {
		{ title = "Live", goals = { { t = "kill", target = "Young Wolf", npc = 299, count = 8, quest = 33, oi = 1, map = 1429, x = 80, y = 80 } } },
		{ title = "Nearby", goals = {
			${goals}
		} },
	} })
stub.login()
w.accept(33, { 8 }, "Wolves Across the Border")
w.accept(${quest}, { 1 }, "Nearby")
Polestar.Set("behavior.whileHereRadius", 60)
Polestar.Set("ui.shown", true)
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)
local E = Polestar.Engine
E.OpenTab("test/phial", true)
stub.advance(0.6); stub.advance(0.6)
local function cands()
	local list = {}
	for _, c in ipairs(E.GetWhileHereCandidates()) do list[#list + 1] = c.step .. ":" .. c.index .. ":" .. c.kind end
	return table.concat(list, " ")
end
local before = cands()
w.addItem(${item}, 1)
stub.fire("BAG_UPDATE_DELAYED"); stub.advance(0.6)
local withItem = cands()
emit({ before = before, withItem = withItem })`,
	}).emitted[0];
}

test('#6466: While you are here holds collect goals behind an unfinished use goal on the same step', () => {
	const out = candidates(1195, 5867, `
			{ t = "use", item = 5867, itemName = "Etched Phial", quest = 1195, oi = 1, map = 1429, x = 47.6, y = 45.1 },
			{ t = "collect", item = 5868, itemName = "Filled Etched Phial", quest = 1195, count = 1, map = 1429, x = 47.6, y = 45.1 },
	`);
	assert.equal(out.before, '');
	assert.equal(out.withItem, '2:1:work');
});

test("#6458: the paired click appears as soon as the use item is in the bags", () => {
	const out = candidates(6395, 16333, `
			{ t = "use", item = 16333, itemName = "Samuel's Remains", quest = 6395, oi = 1, map = 1429, x = 47.6, y = 45.1 },
			{ t = "interact", object = 178090, objName = "Marla's Grave", quest = 6395, oi = 1, map = 1429, x = 47.6, y = 45.1 },
	`);
	assert.equal(out.before, '');
	assert.equal(out.withItem, '2:2:work');
});
