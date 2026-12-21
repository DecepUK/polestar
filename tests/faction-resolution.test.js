'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		before: 'stub.world.faction = nil',
		addons: ['Polestar'],
		script: `local S, w = Polestar, stub.world
${script}`,
	}).emitted;
}

test('Lookup waits for a side before recommending faction services', () => {
	const rows = run(`
stub.login()
for _, side in ipairs({ "Neutral", "Horde", "Alliance" }) do
	w.faction = side
	local p = S.Lookup.PlayerInfo()
	local ok = S.Lookup.SideOK
	emit({ ok("A", p), ok("H", p), ok("AH", p), ok(nil, p) })
end`);
	assert.deepEqual(rows, [[false, false, true, true], [false, true, true, true], [true, false, true, true]]);
});

test('quest candidates and availability follow faction selection and late client updates', () => {
	const rows = run(`
local Q = S.QuestDB
Q.SetMeta({})
Q.AddChunk("quests", 1, 3, [[

1	'Alliance;1;1;;;1;10
2	'Horde;1;1;;;2;10
3	'Both;1;1;;;;10
]])
Q.AddChunk("npcs", 10, 10, [[

10	'Giver;1429;0;1;50;50;1
]])
stub.login()
S.Set("qol.questDB", true)
S.Set("qol.availableQuests", true)
Q.Start()
local function check()
	Q.Flush()
	emit(Q.GetAvailableQuests())
end
check()
w.faction = "Horde"
stub.fire("NEUTRAL_FACTION_SELECT_RESULT", 1)
check()
w.faction = "Neutral"
stub.fire("PLAYER_ENTERING_WORLD")
check()
w.faction = "Alliance"
stub.fire("PLAYER_LEVEL_UP", 2)
check()`);
	assert.deepEqual(rows, [[3], [2, 3], [3], [1, 3]]);
});

test('the picker and arrow wait for the player’s side, then refresh an open guide', () => {
	const rows = run(`
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1000, right = -4000, top = 1500, bottom = -4000 })
w.moveTo(1429, 20, 20)
assert(S.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" }))
for _, name in ipairs({ "Alliance", "Horde", "Both" }) do
	assert(S.RegisterGuide({ id = "test/" .. name:lower(), pack = "test", title = name, faction = name ~= "Both" and name or nil,
		minLevel = 1, maxLevel = 10, steps = { { title = name, goals = { { t = "goto", map = 1429, x = 35, y = 55 } } } } }))
end
local E, G = S.Engine, S.Guides
stub.login()
E.OpenTab("test/horde", true)
local function check()
	stub.advance(1)
	local names = {}
	for _, row in ipairs(S.UI.Picker.Entries("", "All")) do
		if row.guide then names[row.guide.title] = true end
	end
	emit({ names, E.GetWaypoint() ~= nil, G.GuideMatches({ faction = "Alliance" }, {}) })
end
check()
w.faction = "Horde"
stub.fire("NEUTRAL_FACTION_SELECT_RESULT")
check()`);
	assert.deepEqual(rows, [[{ Both: true }, false, false], [{ Both: true, Horde: true }, true, false]]);
});

test('login defers faction parts until the client can identify the player', () => {
	const rows = run(`
assert(S.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" }))
local parts = {}
local pack = S.Data.Pack
S.Data.Pack = function(name)
	if name:match("^Polestar_Test_") then parts[name] = true; return true end
	return pack(name)
end
stub.fire("ADDON_LOADED", "Polestar_Test")
w.faction = "Neutral"
stub.login()
emit({ next(parts) == nil, S.IsPlayerFaction("Alliance"), S.IsPlayerFaction("Horde") })
w.faction = "Horde"
stub.fire("PLAYER_ENTERING_WORLD")
emit({ parts.Polestar_Test_Horde or false, parts.Polestar_Test_Alliance or false })`);
	assert.deepEqual(rows, [[true, false, false], [true, false]]);
});
