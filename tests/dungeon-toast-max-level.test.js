'use strict';
// Automatic dungeon-unlock heads-ups (UI/DungeonToast.lua) stop firing at max level (60)
// by default (#6410): at level 60 players already know dungeons are open. Leveling
// characters below 60 still receive them, and `/polestar dungeontoast` (mode "any")
// still works on demand.
// Real Polestar addon, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		before: `
local w = stub.world
w.addMap(1444, { name = "Feralas", c = 1, left = 2000, right = -2000, top = 2000, bottom = -2000 })
w.addMap(1455, { name = "Ironforge", c = 0, left = -600, right = -1400, top = -4500, bottom = -5200 })
w.faction, w.race, w.raceName, w.class, w.className = "Alliance", "Dwarf", "Dwarf", "SHAMAN", "Shaman"
w.level = 60
w.moveTo(1455, 50, 50, 500)`,
		login: true,
		script: `
local DT = Polestar.UI.DungeonToast
local D = Polestar.Dungeons
-- Fake a level 54-60 dungeon (Dire Maul) with open Alliance quests so candidates would
-- otherwise match at both 58 and 60.
local dm = {
	key = "dire-maul", name = "Dire Maul", kind = "dungeon",
	zoneName = "Feralas", minLevel = 54, maxLevel = 60, floor = 54,
	quests = { A = 3, H = 3 },
}
local qList = {
	{ id = 7461, level = 60, minLevel = 54, rewards = { xp = 9000 } },
	{ id = 7462, level = 60, minLevel = 54, rewards = { xp = 9000 } },
	-- Like real Dire Maul, one quest with unknown XP bypasses tooLittle() at level 60.
	{ id = 7488, level = 60, minLevel = 54, rewards = {} },
}
D.IsEnabled = function() return true end
D.List = function() return { dm } end
D.Get = function(key) return key == "dire-maul" and dm or nil end
D.Quests = function(key) return key == "dire-maul" and qList or {} end
D.BestAt = function() return 58 end
D.OfferLevel = function() return 58 end
D.EnemyCapital = function() return false end
D.PickupPlan = function()
	return {
		take = {
			{ quest = qList[1] },
			{ quest = qList[2] },
			{ quest = qList[3] },
		},
		waiting = {},
		later = 0,
	}
end
Polestar.Codex.IsLoaded = function() return true end
Polestar.CharState().welcomeSeen = 1
${script}`,
	}).emitted[0];
}

test('automatic dungeon heads-ups do not fire at level 60, still fire at 58, and /polestar dungeontoast still works (#6410)', () => {
	const out = run(`
local at58Login = #DT.Candidates(58, "login")
local at58LevelUp = #DT.Candidates(58, "levelup")
local at60Login = #DT.Candidates(60, "login")
local at60LevelUp = #DT.Candidates(60, "levelup")
local at60Turnin = #DT.Candidates(60, "turnin", 7461)
local at60Any = #DT.Candidates(60, "any")
local CT = Polestar.UI.ClassToast
local check60 = DT.Check(60, "login")
local card60 = CT.current and CT.current.dungeon or false
local check58 = DT.Check(58, "login")
local card58 = CT.current and CT.current.dungeon or false
emit({
	at58Login = at58Login,
	at58LevelUp = at58LevelUp,
	at60Login = at60Login,
	at60LevelUp = at60LevelUp,
	at60Turnin = at60Turnin,
	at60Any = at60Any,
	check60 = check60,
	card60 = card60,
	check58 = check58,
	card58 = card58,
})`);

	assert.equal(out.at58Login, 1, 'level 58 still receives login dungeon heads-up');
	assert.equal(out.at58LevelUp, 1, 'level 58 still receives levelup dungeon heads-up');
	assert.equal(out.at60Login, 0, 'level 60 suppresses login dungeon heads-up');
	assert.equal(out.at60LevelUp, 0, 'level 60 suppresses levelup dungeon heads-up');
	assert.equal(out.at60Turnin, 0, 'level 60 suppresses turnin dungeon heads-up');
	assert.equal(out.at60Any, 1, 'manual /polestar dungeontoast (mode "any") still finds candidates at 60');
	assert.equal(out.check60, false, 'DT.Check(60, "login") does not show card');
	assert.equal(out.card60, false, 'DT.Check(60, "login") queues no card');
	assert.equal(out.card58, 'dire-maul', 'DT.Check(58, "login") still creates the Dire Maul card');
});
