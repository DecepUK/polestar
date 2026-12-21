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

test('--learn plays a player who chose the profession: the optional train is taken and the step behind `when skill` is played; without it neither is', { skip }, async () => {
	const pack = path.join(PACKS, 'skill');
	const without = await quiet(() => cmd.run(['--pack', pack, '--class', 'Warrior']));
	assert.equal(without.result, 0, without.out);
	assert.deepEqual(lines(without.out).filter((l) => /^(ok|stuck) /.test(l)), ['ok  skill/northshire (Human Warrior)']);
	const chose = await quiet(() => cmd.run(['--pack', pack, '--class', 'Warrior', '--learn', 'Herbalism']));
	assert.equal(chose.result, 1, chose.out);
	assert.deepEqual(lines(chose.out).filter((l) => /^(ok|stuck) /.test(l)), ['stuck skill/northshire (Human Warrior) at step 3 "Herbs": goal 1 (goto "Go to Nowhere") stays active']);
	// Another profession's choice leaves Herbalism's train alone.
	const other = await quiet(() => cmd.run(['--pack', pack, '--class', 'Warrior', '--learn', 'Mining']));
	assert.equal(other.result, 0, other.out);
	const unknown = await quiet(() => cmd.run(['--pack', pack, '--class', 'Warrior', '--learn', 'Basketweaving']));
	assert.equal(unknown.result, 1);
	assert.match(unknown.out, /profession "Basketweaving" is not in the reference data/);
});

test('the CLI opens and reports a class start prerequisite unless strict start gates are requested', { skip }, async () => {
	const args = ['--filter', 'forever/class/shaman/call-of-earth-alliance', '--class', 'Shaman'];
	const plain = await quiet(() => cmd.run(args));
	assert.equal(plain.result, 0, plain.out);
	assert.match(plain.out, /start gate opened: quest 179 \(Dwarven Outfitters\) completed outside the guide/);
	const strict = await quiet(() => cmd.run([...args, '--strict-start-gates']));
	assert.equal(strict.result, 1, strict.out);
	assert.match(strict.out, /stuck .* at step 1 "Archaic Rune"/);
	assert.doesNotMatch(strict.out, /start gate opened/);
});
