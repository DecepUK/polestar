'use strict';
// The Codex quest record's upper-case fields, written by the JS packer (tests' Codex builds) as the Rust one
// writes them: K<kind code> (none for solo), Z<log area>,<log uiMap>, S (seen on Forever), M<copper> and
// R<faction>,<value>,... (each of M and R absent when unknown; M0 and a bare R when known to be none).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { emitPack } = require('../tools/lib/codex/pack');

const quest = (extra) => ({
	id: 4866, title: "Mother's Milk", level: 60, minLevel: 55, faction: null, races: null, classes: null, zone: 1428,
	start: { npc: [], object: [], item: [] }, end: { npc: [], object: [] },
	pre: [], preAny: [], rewards: [], choices: [], objectives: [], ...extra,
});
const packed = (q) => Object.values(emitPack({ meta: { schema: 1 }, items: {}, npcs: {}, objects: {}, quests: { 4866: q }, instances: {}, zones: {}, factions: {}, spells: {}, frames: {} }, { version: '0', build: 'test' })).join('\n');

test('pack: a quest record ends with its kind, log zone, seen mark, money and reputation', () => {
	const p = packed(quest({ kind: 'dungeon', logArea: 1583, logZone: null, seen: true, money: 18000, rep: [] }));
	assert.ok(p.includes(';Kd;Z1583,;S;M18000;R'), p);
	assert.ok(packed(quest({ kind: 'pvp', logArea: 1537, logZone: 1455, money: 0, rep: [[730, 150], [509, -100]] })).includes(';Kv;Z1537,1455;M0;R730,150,509,-100'));
	const solo = packed(quest({ kind: 'solo' }));
	assert.ok(!/;[KZSMR]/.test(solo), 'solo, no log area, unknown money and reputation: no fields');
});

test('journal and packed rewards use corrected reputation by faction (#7047)', () => {
	const { buildJournal } = require('../tools/lib/codex/journal');
	const quests = {
		93459: { web: { rep: [[2758, 1000], [72, -10]] }, rewards: { rep: [{ faction: 2758, count: 200 }] } },
		93165: { web: { rep: [[2758, 1000]] } },
		7882: { rewards: { rep: [{ faction: 909, count: 100 }] } },
	};
	const journalQuests = Object.keys(quests).map((id) => ({ instance: 'test', quest: Number(id) }));
	const codex = { instances: { test: { name: 'Test' } }, quests: Object.fromEntries(journalQuests.map(({ quest: id }) => [id, quest({ id })])) };
	const page = buildJournal({ forever: { quests }, journalQuests }, codex).dungeons.test;
	const rep = (id) => page.quests.find((q) => q.id === id).rewards.rep.map(({ faction, value }) => [faction, value]);
	assert.deepEqual(rep(93459), [[2758, 200], [72, -10]]);
	assert.deepEqual(rep(93165), [[2758, 1000]]);
	assert.deepEqual(rep(7882), [[909, 100]]);
	const amount = packed(quest({ id: 93459, rep: rep(93459) })).match(/;R2758,(\d+),72,-10/);
	assert.equal(Math.ceil(2900 / Number(amount[1])), 15);
});
