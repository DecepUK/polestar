'use strict';
// polestar playtest: a pack's guides played to the end for every class they
// branch on plus one they never name, with our guides loaded beside them.
//
// Needs data/forever and Lua 5.1; skips without them.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { quiet } = require('./helpers/cli');
const cmd = require('../tools/commands/playtest');
const { PACKS, skip, lines } = require('./helpers/playtest');

test('--class plays only that class; a filter matching nothing exits 1; a class no race can be plays nothing, exit 1', { skip }, async () => {
	const one = await quiet(() => cmd.run(['--filter', 'northshire', '--pack', path.join(PACKS, 'plays'), '--class', 'mage']));
	assert.equal(one.result, 0, one.out);
	assert.deepEqual(lines(one.out).filter((l) => l.startsWith('ok ')), ['ok  plays/northshire (Human Mage)']);
	const none = await quiet(() => cmd.run(['--pack', path.join(PACKS, 'plays'), '--filter', 'nothing-here']));
	assert.equal(none.result, 1);
	assert.match(none.out, /no guide matches "nothing-here"/);
	const shaman = await quiet(() => cmd.run(['--filter', 'northshire', '--pack', path.join(PACKS, 'plays'), '--class', 'shaman']));
	assert.equal(shaman.result, 1, shaman.out);
	assert.match(shaman.out, /playtest failed: nothing played: 1 guide, but no race can play a Shaman/);
	const bad = await quiet(() => cmd.run(['--class', 'Monk']));
	assert.equal(bad.result, 2);
});

test('a class no persona\'s race can be is played as the first race of the guide\'s side that can be it: an `only Druid` step in a Horde guide and a `class Druid` guide play as Tauren; `class Shaman, Druid` plays each', { skip }, async () => {
	const { result, out } = await quiet(() => cmd.run([path.join(PACKS, 'classes')]));
	assert.equal(result, 0, out);
	const ok = lines(out).filter((l) => l.startsWith('ok '));
	assert.ok(ok.includes('ok  classes/mulgore (Tauren Druid)'), out);
	assert.ok(ok.includes('ok  classes/mulgore (Orc Warrior)'), out);
	assert.ok(ok.includes('ok  classes/druid (Tauren Druid)'), out);
	assert.deepEqual(ok.filter((l) => l.includes('classes/totems')), ['ok  classes/totems (Orc Shaman)', 'ok  classes/totems (Tauren Shaman)', 'ok  classes/totems (Tauren Druid)']);
});
