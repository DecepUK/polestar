'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');
const { loadPublicCorrections } = require('../tools/lib/data/corrections');

const corrections = loadPublicCorrections();
const alliance = 4294967373;
const horde = 8589934770;

test('the Warsong, Theramore, Alterac, library and Hyjal hand-ins match their faction', () => {
	for (const id of [1288, 7402, 8266, 8296, 79091, 91882, 92842]) {
		assert.equal(corrections.quests[id]?.set.races, alliance, String(id));
	}
	for (const id of [6606, 8268, 97183]) {
		assert.equal(corrections.quests[id]?.set.races, horde, String(id));
	}
	assert.deepEqual(corrections.quests[79094].set.end.npc, [211022, 211033]);
	for (const id of [10307, 16788]) assert.equal(corrections.npcs[id]?.set.faction, 'AH');
});

test('a quest with a single possible faction at either end requires that side', (t) => {
	const dir = path.join(__dirname, '..', 'data', 'forever');
	if (!fs.existsSync(path.join(dir, 'quests.json'))) return t.skip('no data/forever');
	const load = (name) => JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8'));
	const npcs = load('npcs');
	function onlySide(end) {
		if (!end?.npc?.length || end.object?.length) return;
		const sides = new Set(end.npc.map((id) => ({ ...npcs[id], ...corrections.npcs[id]?.set }).faction));
		if (sides.size === 1) return ['A', 'H'].find((s) => sides.has(s));
	}
	const wrong = [];
	for (const rec of Object.values(load('quests'))) {
		const q = { ...rec, ...corrections.quests[rec.id]?.set };
		// QuestDB infers a missing mask from the givers. Keep both high Skyborne bits.
		const mask = BigInt(q.races || 0);
		const faction = !mask ? onlySide(q.start) : !(mask & ~BigInt(alliance)) ? 'A' : !(mask & ~BigInt(horde)) ? 'H' : undefined;
		for (const key of ['start', 'end']) {
			const side = onlySide(q[key]);
			if (side && side !== faction) wrong.push([q.id, key, side]);
		}
	}
	assert.deepEqual(wrong, []);
});

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local D, L, C = Polestar.Dungeons, Polestar.Lookup, Polestar.Codex
local here = { map = 1429, x = 50, y = 50 }
local ends = { npc = { 10 } }
local other = { npc = { 11 } }
local q = { id = 100, title = "Delivery", start = ends, ["end"] = other, objectives = {}, pre = { 99 } }
C.Npc = function(id) return { id = id, name = "Giver", faction = id == 10 and "A" or "H", spawns = { here } } end
C.Quest = function(id) if id == q.id then return q end end
C.IsLoaded = function() return true end
L.Travel = function() return 0 end
assert(L.QuestEnd(other, here).hostile)
${script}`,
	}).emitted;
}

test('Lookup does not place an enemy giver or turn-in, including a dungeon fallback', () => {
	const rows = run(`
local function check()
	local step = L.QuestStep(q, here, { inside = function() return here end })
	emit(step.goals[1].t)
end
check()
q.start, q["end"] = other, ends
check()
q.start = { npc = { 11, 10 } }
check()`);
	assert.deepEqual(rows, ['note', 'note', 'accept']);
});

test('dungeon pickups reject both the page and the fallback for a hostile ender', () => {
	const rows = run(`
local page = { id = q.id, finish = { kind = "npc", id = 11, map = 1429, x = 50, y = 50 } }
emit(D.Ender(page, here, q) == nil)
page.finish = nil
emit(D.Ender(page, here, q) == nil)
q["end"] = ends
emit(D.Ender(page, here, q).id)`);
	assert.deepEqual(rows, [true, true, 10]);
});

test('a dungeon hand-in does not pick up a follow-up at an enemy NPC', () => {
	const rows = run(`
q.start, q["end"] = other, ends
C.FollowUps = function(id) return id == 99 and { q } or {} end
local plan = { dungeon = { key = "test" }, hand = { { quest = { id = 99 }, ender = { kind = "npc", id = 10, map = 1429, x = 50, y = 50 } } } }
emit(#D.HandinFollowUps(plan))
q.start = ends
emit(#D.HandinFollowUps(plan))`);
	assert.deepEqual(rows, [0, 1]);
});

test('attunement stop ordering never uses a hostile point or substitutes its dungeon entrance', () => {
	const rows = run(`
q.start, q["end"] = other, ends
q.pre = {}
D.Attunements = function() return { { id = "test", name = "Test", steps = { { kind = "quest", id = q.id } } } } end
D.InsideEntrance = function() return here end
D.OrderStops = function(stops)
	emit({ stops[1].inP == nil, stops[1].outP.id })
	return {}
end
D.AttuneGuide("test", "test")`);
	assert.deepEqual(rows, [[true, 10]]);
});

test('a pickup waits when its prerequisite has only an enemy giver or turn-in', () => {
	const rows = run(`
local nextQuest = { id = 101, title = "Inside", start = ends, ["end"] = ends, pre = { q.id }, objectives = {} }
q.pre = {}
C.Quest = function(id) if id == q.id then return q elseif id == 101 then return nextQuest end end
D.Get = function() return { key = "test", name = "Test", entrance = here } end
D.Quests = function() return { nextQuest } end
D.Quest = function(_, id) if id == 101 then return nextQuest end end
local function check() emit(#D.PickupPlan("test").take) end
check()
q.start, q["end"] = other, ends
check()
q.start = ends
check()`);
	assert.deepEqual(rows, [0, 0, 1]);
});

test('Lookup does not offer a hostile hand-in or cache it after a side change', () => {
	const rows = run(`
q.start = { npc = { 10, 11 } }
q.pre = {}
local function check()
	local list = L.Sources("quest", q.id)
	emit({ list[1].available, list[1].guideable, list[2].available, list[2].guideable })
end
check()
stub.world.faction = "Horde"
stub.fire("NEUTRAL_FACTION_SELECT_RESULT")
check()`);
	assert.deepEqual(rows, [[false, false, false, false], [true, true, true, true]]);
});
