'use strict';
// Forever quest data corrections pinned by the non-leveling audit:
// - Mage Polymorph: Pig (9364 / 90789, #6036)
// - Gelkis Centaur Economic Warfare (92812, both factions)
// - Windshapers Runecloth donations (99199, 99200, Horde race mask)
// - Rogue Zul'Farrak chain prerequisite (80526 -> 78699, #6233; minLevel stays 45 per recordings & #5228)
// - Chief Engineer Scooty minimum level (2842, #6157)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPublicCorrections } = require('../tools/lib/data/corrections');
const { blockingPrereqs } = require('../tools/lib/data/prereqs');

const corrections = loadPublicCorrections();
const q = corrections.quests;

test('Polymorph: Pig (9364) follows Scalebeard (90789), and Scalebeard carries its level, class and next link (#6036)', () => {
	assert.deepEqual(q[9364].set.pre, [90789]);
	assert.deepEqual(q[9364].set.preAny, [90789]);
	assert.deepEqual(blockingPrereqs({ id: 9364, start: { npc: [8379] }, ...q[9364].set }), { all: [], any: [90789] });

	assert.ok(q[90789], 'correction entry for Scalebeard (90789)');
	assert.equal(q[90789].set.minLevel, 60);
	assert.equal(q[90789].set.classes, 128);
	assert.equal(q[90789].set.next, 9364);
});

test('Economic Warfare (92812, Gelkis) is open to both factions and asks for 5 Carved Centaur Totems', () => {
	assert.ok(q[92812], 'correction entry for 92812');
	assert.equal(q[92812].set.races, null);
	assert.deepEqual(q[92812].set.objectives, [{ type: 'item', id: 254432, count: 5, text: 'Carved Centaur Totem' }]);
});

test('Windshapers Runecloth donations (99199, 99200) carry the Horde race mask, counts and direct flag', () => {
	const HORDE_RACES = 8589934770;
	assert.equal(q[99199].set.races, HORDE_RACES);
	assert.equal(q[99199].set.next, 99200);
	assert.equal(q[99199].set.direct, true);
	assert.deepEqual(q[99199].set.objectives, [{ type: 'item', id: 14047, count: 60, text: 'Runecloth' }]);

	assert.equal(q[99200].set.races, HORDE_RACES);
	assert.equal(q[99200].set.direct, true);
	assert.deepEqual(q[99200].set.objectives, [{ type: 'item', id: 14047, count: 20, text: 'Runecloth' }]);
});

test('Fool Me Twice (80526) requires The Eye of Bhossca (78699) and keeps minLevel 45 (#6233, #5228)', () => {
	assert.equal(q[80526].set.byLetter, true);
	assert.deepEqual(q[80526].set.pre, [78699]);
	assert.deepEqual(q[80526].set.preAny, [78699]);
	assert.deepEqual(blockingPrereqs({ id: 80526, start: { npc: [6707] }, ...q[80526].set }), { all: [], any: [78699] });
	assert.equal(q[80526].set.minLevel, undefined, 'minLevel stays 45 as confirmed by player recordings');
});

test('Chief Engineer Scooty (2842) inherits Rig Wars minimum level 25 (#6157)', () => {
	assert.equal(q[2842].set.minLevel, 25);
});
