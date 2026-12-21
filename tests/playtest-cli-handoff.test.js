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

test('a guide that plays through, handing over to one of ours, prints ok with race and class for each class it branches on that the race can be, plus one it never names; exit 0', { skip }, async () => {
	const { result, out } = await quiet(() => cmd.run(['--filter', 'northshire', '--pack', path.join(PACKS, 'plays')]));
	assert.equal(result, 0, out);
	// Its Shaman and Druid step is not played: no Human is either.
	assert.deepEqual(lines(out).filter((l) => l.startsWith('ok ')), ['ok  plays/northshire (Human Warrior)', 'ok  plays/northshire (Human Paladin)']);
	assert.match(out, /playtest ok: 1 guide, 2 plays: 0 stuck, 0 failed/);
});

test('a hand-over to one of ours that does not land is stuck at the hand-over; exit 1', { skip }, async () => {
	const { result, out } = await quiet(() => cmd.run(['--pack', path.join(PACKS, 'plays')]));
	assert.equal(result, 1, out);
	assert.deepEqual(lines(out).filter((l) => l.startsWith('stuck ')), [
		'stuck plays/done-on-arrival (Human Warrior) at hand-over to forever/alliance/human/01-elwynn-forest: Polestar did not open it (plays/done-on-arrival stayed open)',
	]);
	assert.match(out, /playtest failed: 2 guides, 3 plays: 1 stuck, 0 failed/);
});

test('a hand-over in the middle of the last act stops the simulator on the pack guide and lands on ours', { skip }, async () => {
	const { result, out } = await quiet(() => cmd.run(['--filter', 'northshire', path.join(PACKS, 'handover')]));
	assert.equal(result, 0, out);
	assert.deepEqual(lines(out), ['ok  handover/northshire (Human Warrior)', 'playtest ok: 1 guide, 1 play: 0 stuck, 0 failed']);
});
