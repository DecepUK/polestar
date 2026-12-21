'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { queries, signature } = require('../tools/lib/nav/eval/world-replay');
const { report } = require('../tools/lib/nav/eval/world-report');

const cases = [
	{
		id: 'seam',
		kind: 'outdoor',
		c: 1,
		tile: '2_4',
		from: { x: 25, y: 1, z: 8 },
		to: { x: -26, y: 1, z: 14 },
		pathYards: 55,
	},
];
const jobs = queries(cases, { motion: true });
function trial(i, result, overrides = {}) {
	return {
		id: jobs[i].id,
		signature: signature(jobs[i]),
		state: 'checked',
		yards: 60,
		left: 0,
		dz: 0,
		grid: true,
		motion: { result, left: 4, dz: 1, reversals: 0, nearBorder: 0 },
		...overrides,
	};
}

test('world report separates the checked line from the actual movement outcome', () => {
	const rows = [
		trial(0, 'reached'),
		trial(1, 'radius'),
		trial(2, 'lost', { motion: { result: 'lost', left: 7.6, dz: 0.1, reversals: 2, nearBorder: 1 }, yards: 120 }),
		trial(3, 'no link', { state: 'partial' }),
	];
	const r = report(cases, rows);
	assert.equal(r.total.routes.checked, 3);
	assert.equal(r.total.routes.partial, 1);
	assert.equal(r.total.motion.reached, 1);
	assert.equal(r.total.motion.radius, 1);
	assert.equal(r.total.motion['no link'], 1);
	assert.equal(r.total.lastEight, 1);
	assert.equal(r.total.reversals, 2);
	assert.equal(r.total.nearBorder, 1);
	assert.equal(r.total.detours, 1);
	assert.equal(r.byMap[1].queries, 4);
	assert.equal(r.byKind.outdoor.queries, 4);
	assert.deepEqual(
		r.flagged.map((x) => x.id),
		[rows[2].id],
	);
});

test('a later detour and a repeated border crossing are visible even when the first walk was short', () => {
	const edges = [{ ...cases[0], kind: 'zone-edge' }];
	const before = jobs.map((_, i) => trial(i, 'reached'));
	const rows = [
		trial(0, 'no link', { motion: { result: 'no link', changes: 1, walked: 80, left: 44 } }),
		trial(1, 'radius', { motion: { result: 'radius', changes: 3, walked: 52, left: 5 } }),
		trial(2, 'transit', { motion: { result: 'transit', changes: 1, walked: 136, left: 53 } }),
		trial(3, 'lost', { motion: { result: 'lost', changes: 1, walked: 49, left: 7 } }),
	];
	const r = report(edges, rows, { before });
	assert.equal(r.total.detours, 0);
	assert.equal(r.total.motionDetours, 1);
	assert.equal(r.total.extraCrossings, 1);
	assert.deepEqual(
		r.flagged.map((x) => x.id),
		[jobs[0].id, jobs[1].id],
	);
	assert.equal(r.flagged[0].walked, 80);
	assert.equal(r.flagged[0].left, 44);
	assert.equal(r.flagged[1].zoneChanges, 3);
	assert.deepEqual(r.changes.newMotionDetours, [jobs[0].id]);
	assert.deepEqual(r.changes.newExtraCrossings, [jobs[1].id]);
	assert.equal(report(cases, rows).total.extraCrossings, 0);
});

test('the eight-yard approach includes height and keeps the five-yard arrival separate', () => {
	const at = (i, result, left, dz, reversals = 0) => trial(i, result, { motion: { result, left, dz, reversals } });
	const before = [
		at(0, 'swim', 22, 1, 3),
		at(1, 'radius', 7, 0),
		at(2, 'lost', 7, 5),
		at(3, 'lost', 7, 0),
	];
	const rows = [
		at(0, 'lost', 8, 0, 1),
		at(1, 'reached', 4, 2),
		at(2, 'lost', 7, 5),
		at(3, 'no link', 6, 1, 1),
	];
	const r = report(cases, rows, { before });
	assert.equal(r.total.withinEight, 2);
	assert.equal(r.total.lastEight, 2);
	assert.equal(r.byMap[1].withinEight, 2);
	assert.equal(r.byKind.outdoor.withinEight, 2);
	assert.deepEqual(r.changes.gainedApproach, [jobs[0].id]);
	assert.deepEqual(r.changes.lostApproach, [jobs[3].id]);
	assert.deepEqual(r.changes.gainedWalk, [jobs[1].id]);
	assert.deepEqual(r.changes.lostWalk, []);
	assert.deepEqual(r.changes.fewerReversals, [jobs[0].id]);
	assert.deepEqual(r.changes.newReversals, [jobs[3].id]);
});

test('missing measurements, an intervening floor and interrupted movement do not count as approaches', () => {
	const rows = [
		trial(0, 'radius', { motion: { result: 'radius', left: 7 } }),
		trial(1, 'lost', { motion: { result: 'lost', left: 5, dz: null } }),
		trial(2, 'height mismatch'),
		trial(3, 'transit'),
	];
	const r = report(cases, rows);
	assert.equal(r.total.withinEight, 0);
});

test('world report compares like queries by key across shards and keeps gains and losses separate', () => {
	const before = jobs.map((_, i) => trial(i, i < 2 ? 'reached' : 'no link'));
	const now = [trial(3, 'reached'), trial(2, 'no link'), trial(1, 'lost', { state: 'refused' }), trial(0, 'reached')];
	const r = report(cases, now, { before });
	assert.deepEqual(r.changes.lostWalk, [jobs[1].id]);
	assert.deepEqual(r.changes.lostRoute, [jobs[1].id]);
	assert.deepEqual(r.changes.gainedWalk, [jobs[3].id]);
	assert.deepEqual(r.changes.gainedRoute, []);
	assert.throws(() => report(cases, now.slice(1)), /missing/);
	assert.throws(() => report(cases, [...now, now[0]]), /duplicate/);
	assert.throws(() => report(cases, now, { before: before.slice(1) }), /missing/);
	assert.throws(() => report(cases, now, { before: before.map((v) => ({ ...v, grid: false })) }), /mode/);
	assert.throws(() => report(cases, now, { before: before.map((v) => ({ ...v, signature: 'bad' })) }), /settings/);
});

test('world reports refuse changed coordinates, incomparable jobs and duplicate or foreign ids', () => {
	const rows = jobs.map((_, i) => trial(i, 'reached'));
	const moved = [{ ...cases[0], from: { ...cases[0].from, x: 18 } }];
	assert.throws(() => report(moved, rows), /settings/);
	assert.throws(() => report(cases, rows, { blind: true }), /unexpected/);
	assert.throws(() => report(cases, rows, { speed: 11.2 }), /settings/);
	assert.throws(
		() =>
			report(
				cases,
				rows.map((v) => ({ ...v, signature: undefined })),
			),
		/settings/,
	);
	assert.throws(() => report(cases, [...rows, { ...rows[0], id: 'foreign' }]), /unexpected/);
	assert.throws(
		() =>
			report(
				cases,
				rows.map((v, i) => (i ? v : { ...v, motion: undefined })),
			),
		/mode/,
	);
	assert.throws(
		() =>
			report(
				cases,
				rows.map((v, i) => (i ? v : { ...v, grid: false })),
			),
		/mode/,
	);
	assert.equal(signature(jobs[0]), signature({ ...jobs[0], trace: true }));
});

test('a route-only report supports a single faction and one-way cases without pretending to test movement', () => {
	const a = [{ ...cases[0], oneWay: true }];
	const [job] = queries(a, { faction: 'Horde' });
	const out = report(a, [{ id: job.id, signature: signature(job), state: 'refused' }], { faction: 'Horde' });
	assert.equal(out.total.queries, 1);
	assert.equal(out.total.routes.refused, 1);
	assert.deepEqual(out.total.motion, {});
});
