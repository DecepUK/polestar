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

test('a stuck step is reported with guide, step, title and class; exit 1', { skip }, async () => {
	const { result, out } = await quiet(() => cmd.run(['--pack', path.join(PACKS, 'stuck')]));
	assert.equal(result, 1);
	const stuck = lines(out).filter((l) => l.startsWith('stuck '));
	assert.deepEqual(stuck, ['stuck stuck/northshire (Human Warrior) at step 2 "Never finished": goal 1 (goto "Go to Nowhere") stays active']);
	assert.match(out, /playtest failed: 1 guide, 1 play: 1 stuck/);
});

// The simulated player used to finish a quest at its hand-in, so a guide with no goal for an escort (Kerlonian's,
// 5321, 2026-11-16) played clean while players were sent to the hand-in with the escort undone. The game takes no
// hand-in with a line open: a kill, talk, object or event line no goal works holds the play there. An escort is the
// player's choice (#3439) and the default play skips it with the group quests, so this plays one who does it.
test('a hand-in whose quest has a line no goal works is stuck there; with the goal it plays through', { skip }, async () => {
	const { result, out } = await quiet(() => cmd.run(['--pack', path.join(PACKS, 'handin'), '--class', 'Warrior', '--group', 'do']));
	assert.equal(result, 1, out);
	const stuck = lines(out).filter((l) => l.startsWith('stuck '));
	assert.equal(stuck.length, 1, out);
	assert.match(stuck[0], /^stuck handin\/bare \(Night Elf Warrior\) at step 2 "Maestra's Post": the game takes no hand-in of quest 5321: line \d \(event\), which no goal of the guide works, is not done$/);
	assert.ok(lines(out).includes('ok  handin/worked (Night Elf Warrior)'), out);
});

test('a hand-over must land on a guide the character can follow: a Human handed to the Dwarf guide is stuck', { skip }, async () => {
	const { result, out } = await quiet(() => cmd.run(['--pack', path.join(PACKS, 'misfit')]));
	assert.equal(result, 1, out);
	assert.deepEqual(lines(out).filter((l) => /^(ok|stuck) /.test(l)), [
		'stuck misfit/northshire (Human Warrior) at hand-over to forever/alliance/dwarf/01-dun-morogh: no Human can follow it',
		'ok  misfit/northshire (Dwarf Warrior)',
	]);
});
