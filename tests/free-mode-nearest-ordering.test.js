'use strict';
// Free mode ordering fixes (Polestar_FreeMode/Free.lua, Order.lua):
// 1. Nearest first always orders strictly by nearest travel time (no level, group, or continent tier demotions
//    and no nearby-cluster or ready score bonus overriding a closer quest).
// 2. Neither open quests nor finished hand-ins 3+ levels above the player are withheld as "hard" in any order
//    (Balanced, Most XP, or Nearest), and group/dungeon quests default to Order normally.
// 3. Free mode queries Nav.EstimateTravel unbudgeted so a full quest log never mixes real flight/zeppelin/mount
//    times with unmounted straight-line fallback mid-plan.
// 4. Balanced and Most XP detect cross-continent quests by continent rather than travel >= 3600, so a fast
//    boat/zeppelin estimate does not leak cross-continent quests ahead of same-continent quests.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');
const { writeCodexPack } = require('./helpers/codex');

const codex = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'codex', 'free-mode.json'), 'utf8'));
const npc = (id, name, map, x, y, extra = {}) => ({
	id, name, level: 20, levelMax: 20, faction: 'A', rare: false, elite: false, boss: false, instance: null, roles: [],
	spawns: [{ map, x, y, f: 'e' }], ...extra,
});
const quest = (id, title, zone, level, end, objectives, xp = 1200, extra = {}) => ({
	id, title, level, minLevel: Math.max(1, level - 5), faction: 'A', races: null, classes: null,
	start: { npc: [end], object: [], item: [] }, end: { npc: [end], object: [] }, objectives,
	pre: [], preAny: [], zone, rewards: [], choices: [], xp, ...extra,
});

// Extra NPCs/quests on map 9001 (continent 0) and map 9003 (Far Isle, continent 1):
// - 5501: local NPC right beside Marshal Hale (50, 52) at (51, 52)
// - 5502: overseas NPC on Far Isle (map 9003, 50, 50)
// - 5503: second overseas NPC on Far Isle (map 9003, 60, 50)
// - 7501: high-level (26) hand-in at Marshal Hale (50, 52)
// - 7502: overseas quest on Far Isle (level 20, hand-in at 5502)
// - 7503: farther overseas quest on Far Isle (level 20, hand-in at 5503)
// - 7504: unplaced quest (no end or objective coords)
Object.assign(codex.npcs, {
	5501: npc(5501, 'Quartermaster Brine', 9001, 51, 52),
	5502: npc(5502, 'Captain Veyra', 9003, 50, 50),
	5503: npc(5503, 'First Mate Rogg', 9003, 60, 50),
});
Object.assign(codex.quests, {
	7501: quest(7501, 'High Report', 9001, 26, 5501, [], 1500),
	7502: quest(7502, 'Overseas Dispatch', 9003, 20, 5502, [], 1500),
	7503: quest(7503, 'Farther Harbor', 9003, 20, 5503, [], 1500),
	7504: {
		id: 7504, title: 'Mysterious Rumor', level: 20, minLevel: 15, faction: 'A', races: null, classes: null,
		start: { npc: [], object: [], item: [] }, end: { npc: [], object: [] }, objectives: [],
		pre: [], preAny: [], zone: 9001, rewards: [], choices: [], xp: 1000,
	},
});

const pack = writeCodexPack(codex);
after(() => pack.cleanup());

const maps = Object.entries(codex.frames)
	.map(([id, f]) => `w.addMap(${id}, { name = ${JSON.stringify(codex.zones[id].name)}, c = ${f.c}, left = ${f.left}, right = ${f.right}, top = ${f.top}, bottom = ${f.bottom} })`)
	.join('\n');

function run(script, { at = '50, 50', level = 20 } = {}) {
	return runAddon({
		stubs: ['stub_world.lua'],
		before: `${pack.stubLua}
local w = stub.world
${maps}
w.level, w.race, w.raceName, w.faction = ${level}, "Human", "Human", "Alliance"
w.class, w.className = "WARRIOR", "Warrior"
w.moveTo(9001, ${at})`,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Theme/Theme.xml', 'Lookup/Lookup.xml'] }],
		login: true,
		script: `local E, F, w = Polestar.Engine, Polestar.Free, stub.world
local function titles()
	local out = {}
	for i = 1, E.GetStepCount() do out[i] = E.GetStepView(i).title end
	return out
end
${script}`,
	}).emitted;
}

test('quests 3+ levels above the player (open or finished) are not withheld in Balanced, XP, or Nearest', () => {
	const [balReady, nearReady, balOpen, xpOpen] = run(`
w.accept(7501, { { text = "Report signed: 1/1", required = 1, fulfilled = 1 } }, "High Report")
w.progress(7501, 1, 1)
w.accept(7002, { { text = "Boar Tusk: 0/4", required = 4, type = "item" } }, "Boar Hunt")
stub.advance(1)
Polestar.Set("free.pick", "balanced")
assert(F.Start())
stub.advance(1)
local balRows = F.Route()
emit({ titles = titles(), tier = balRows[1].tier })
Polestar.Set("free.pick", "near")
stub.advance(1)
emit({ titles = titles() })
-- Open quest 6 levels above (7004 Ogre Menace, 40 yd away, 3,000 XP) is not withheld behind Boar Hunt (400 yd).
w.abandon(7501)
w.accept(7004, { { text = "Highland Ogre slain: 0/3", required = 3 } }, "Ogre Menace")
Polestar.Set("free.pick", "balanced")
stub.advance(1)
emit({ titles = titles(), tier = F.Route()[1].tier })
Polestar.Set("free.pick", "xp")
stub.advance(1)
emit({ titles = titles(), tier = F.Route()[1].tier })`);
	assert.equal(balReady.titles[0], 'High Report', balReady.titles.join(' | '));
	assert.equal(balReady.tier, 0, 'ready hand-in stays in tier 0');
	assert.equal(nearReady.titles[0], 'High Report', nearReady.titles.join(' | '));
	assert.equal(balOpen.titles[0], 'Ogre Menace', balOpen.titles.join(' | '));
	assert.equal(balOpen.tier, 0, 'open higher-level quest stays in tier 0 in Balanced');
	assert.equal(xpOpen.titles[0], 'Ogre Menace', xpOpen.titles.join(' | '));
	assert.equal(xpOpen.tier, 0, 'open higher-level quest stays in tier 0 in Most XP');
});

test('Nearest first always puts the nearest quest first regardless of level, group tag, or nearby bonus', () => {
	const [highLevel, groupQuest, noBonus] = run(`
-- 1. Open level-26 quest (7004 Ogre Menace, right beside camp at 52,50 = 40 yd) beats level-20 Boar Hunt (400 yd).
w.accept(7004, { { text = "Highland Ogre slain: 0/3", required = 3 } }, "Ogre Menace")
w.accept(7002, { { text = "Boar Tusk: 0/4", required = 4, type = "item" } }, "Boar Hunt")
w.accept(7504, { { text = "Hear the rumor: 0/1", required = 1 } }, "Mysterious Rumor")
Polestar.Set("free.pick", "near")
stub.advance(1)
assert(F.Start())
stub.advance(1)
emit({ titles = titles() })

-- 2. Group/dungeon quest right beside the player beats a farther solo quest even when free.group == "party".
Polestar.Dungeons = {
	QuestMark = function(q) if q == 7004 then return { key = "blackrock-spire" } end end,
	Get = function(key) if key == "blackrock-spire" then return { key = key, name = "Blackrock Spire", kind = "dungeon" } end end,
}
Polestar.Set("free.group", "party")
F.Plan(true)
stub.advance(1)
emit({ titles = titles(), why = F.Why() or false })

-- 3. Pure distance: a lone quest 80 yd west (7006 Field Rats, ~11.4 s) beats a cluster of 3 quests 100 yd east
--    (7001, 7005, 7007 Ridge Gnolls, ~14.3 s) even though the cluster would previously get a -20 s bonus.
w.abandon(7004)
w.abandon(7002)
w.abandon(7504)
w.accept(7006, { { text = "Field Rat slain: 0/5", required = 5 } }, "Rat Problem")
w.accept(7001, { { text = "Ridge Gnoll slain: 0/5", required = 5 } }, "Gnoll Trouble")
w.accept(7005, { { text = "Gnoll Ear: 0/6", required = 6, type = "item" } }, "Gnoll Ears")
w.accept(7007, { { text = "Ridge Gnoll slain: 0/3", required = 3 } }, "Gnoll Bounty")
stub.advance(1)
F.Plan(true)
stub.advance(1)
emit({ titles = titles() })`);
	assert.deepEqual(highLevel.titles, ['Ogre Menace', 'Boar Hunt', 'Mysterious Rumor'], 'nearest open quest first, unplaced last');
	assert.equal(groupQuest.titles[0], 'Ogre Menace', 'group/dungeon quest still first when nearest');
	assert.doesNotMatch(String(groupQuest.why), /waits for a group/, 'Nearest does not report waiting for a group');
	assert.equal(noBonus.titles[0], 'Rat Problem', 'closer lone quest beats farther cluster in Nearest');
});

test('Free mode calls Nav.EstimateTravel unbudgeted so a full log never falls back mid-plan', () => {
	const [out] = run(`
local sawBudgeted = false
Polestar.Nav = Polestar.Nav or {}
Polestar.Nav.EstimateTravel = function(from, to, budgeted)
	if budgeted then
		sawBudgeted = true
		-- Simulate the 25 ms third-party frame budget cutting off later quests (like 7006)
		if to.map == 9001 and to.x < 50 then return nil, "busy" end
		return 100
	end
	-- Unbudgeted: real mounted travel times — Field Rats (west, 80 yd) = 6 s, Far Isle (zepp) = 180 s
	if to.map == 9003 then return 180 end
	if to.x < 50 then return 6 end
	return 200
end
w.accept(7502, { { text = "Dispatch ready: 1/1", required = 1, fulfilled = 1 } }, "Overseas Dispatch")
w.progress(7502, 1, 1)
w.accept(7006, { { text = "Field Rat slain: 0/5", required = 5 } }, "Rat Problem")
Polestar.Set("free.pick", "near")
stub.advance(1)
assert(F.Start())
stub.advance(1)
local rows = F.Route()
emit({ sawBudgeted = sawBudgeted, first = titles()[1], ratTravel = rows[1].travel })`);
	assert.equal(out.sawBudgeted, false, 'Free mode must not pass budgeted = true to Nav.EstimateTravel');
	assert.equal(out.first, 'Rat Problem');
	assert.equal(out.ratTravel, 6);
});

test('Balanced and XP keep cross-continent quests in tier 2 even with a fast boat/zeppelin EstimateTravel', () => {
	const [bal, xp, near] = run(`
Polestar.Nav = Polestar.Nav or {}
Polestar.Nav.EstimateTravel = function(from, to, budgeted)
	if to.map == 9003 then
		return to.x <= 50 and 180 or 260
	end
	-- Same continent: Boar Hunt 240 s away (longer than the 180 s zeppelin, but on this continent)
	return 240
end
w.accept(7502, { { text = "Dispatch ready: 1/1", required = 1, fulfilled = 1 } }, "Overseas Dispatch")
w.progress(7502, 1, 1)
w.accept(7503, { { text = "Harbor ready: 1/1", required = 1, fulfilled = 1 } }, "Farther Harbor")
w.progress(7503, 1, 1)
w.accept(7002, { { text = "Boar Tusk: 0/4", required = 4, type = "item" } }, "Boar Hunt")
stub.advance(1)
Polestar.Set("free.pick", "balanced")
assert(F.Start())
stub.advance(1)
local balRows = F.Route()
emit({ titles = titles(), tiers = { balRows[1].tier, balRows[2].tier, balRows[3].tier } })
Polestar.Set("free.pick", "xp")
stub.advance(1)
emit({ titles = titles() })
Polestar.Set("free.pick", "near")
stub.advance(1)
emit({ titles = titles() })`);
	assert.equal(bal.titles[0], 'Boar Hunt', `Balanced keeps same-continent ahead of overseas: ${bal.titles.join(' | ')}`);
	assert.deepEqual(bal.tiers, [0, 1, 1], 'overseas quests land in tier 1 despite 180 s zeppelin estimate');
	assert.equal(xp.titles[0], 'Boar Hunt', `XP keeps same-continent ahead of overseas: ${xp.titles.join(' | ')}`);
	assert.deepEqual(near.titles, ['Overseas Dispatch', 'Farther Harbor', 'Boar Hunt'],
		'Nearest takes the genuinely faster 180 s zeppelin first, then chains into its overseas neighbour');
});
