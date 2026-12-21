'use strict';
// polestar playtest: a pack's guides played to the end for every class they
// branch on plus one they never name, with our guides loaded beside them.
//
// Needs data/forever and Lua 5.1; skips without them.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { playtest } = require('../tools/lib/playtest');
const { commandPack } = require('../tools/lib/pack/locate');
const { PACKS, skip } = require('./helpers/playtest');

test('a `buff` goal, a `buff … off` goal and a `rep` goal with points play through: the player gains and loses the aura and earns the points', { skip }, async () => {
	const pack = commandPack({ pack: path.join(PACKS, 'blessed') });
	const { results } = await playtest({ dir: pack.dir, manifest: pack.manifest, classes: ['WARRIOR'], contextDir: pack.contextDir, contextDataDir: pack.contextDataDir });
	assert.ok(results.length > 0);
	for (const r of results) assert.equal(r.ok, true, JSON.stringify(r));
});

test('a `deposit` goal, with and without a count, and an `equip` goal on and off play through: the player banks the item and wears the other', { skip }, async () => {
	const pack = commandPack({ pack: path.join(PACKS, 'banked') });
	const { results } = await playtest({ dir: pack.dir, manifest: pack.manifest, classes: ['WARRIOR'], contextDir: pack.contextDir, contextDataDir: pack.contextDataDir });
	assert.ok(results.length > 0);
	for (const r of results) assert.equal(r.ok, true, JSON.stringify(r));
});

test('level goals inside a level play through: the player gets that share of the level\'s XP', { skip }, async () => {
	const pack = commandPack({ pack: path.join(PACKS, 'halflevel') });
	const { results } = await playtest({ dir: pack.dir, manifest: pack.manifest, classes: ['WARRIOR'], contextDir: pack.contextDir, contextDataDir: pack.contextDataDir });
	assert.ok(results.length > 0);
	for (const r of results) assert.equal(r.ok, true, JSON.stringify(r));
});

test('explore goals play through: the player discovers the area each names (a subzone, a zone, a name the data does not know), as an explore goal now needs (#6824, #6781)', { skip }, async () => {
	const pack = commandPack({ pack: path.join(PACKS, 'explored') });
	const { results } = await playtest({ dir: pack.dir, manifest: pack.manifest, classes: ['WARRIOR'], contextDir: pack.contextDir, contextDataDir: pack.contextDataDir });
	assert.ok(results.length > 0);
	for (const r of results) assert.equal(r.ok, true, JSON.stringify(r));
});
