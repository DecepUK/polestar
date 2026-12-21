'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sample, measure, scan } = require('../tools/lib/nav/eval/detours');

const geo = { toWorld: (map, x, y) => ({ c: map === 4 ? 1 : 0, wx: x * 10, wy: y * 10 }) };
const goal = (map, x, z) => ({ t: 'goto', map, x, y: 1, z });
const guide = (id, goals) => ({ id, faction: 'Alliance', steps: goals.map((g) => ({ goals: [g] })) });
const guides = [
	guide('ridge', [goal(1, 10, 52), goal(1, 18, 8), goal(2, 22), goal(2, 60), goal(4, 20)]),
	guide('trail', [goal(1, 30, 0), goal(1, 40, 0), { t: 'fly' }, goal(1, 50, 0)]),
];

test('detour sampling covers each map, including a nearby border, without linking flights or separate guides', () => {
	const pairs = sample(guides, geo, { perMap: Infinity });
	assert.equal(pairs.length, 4);
	assert.equal(pairs.filter((p) => p.border).length, 1);
	assert.deepEqual(sample([...guides].reverse(), geo, { perMap: 1 }), sample(guides, geo, { perMap: 1 }));
	assert.deepEqual(sample(guides, geo, { perMap: 1 }).map((p) => p.zone), [1, 2]);
	assert.deepEqual(sample(guides, geo, { map: 1, perMap: 2 }).map((p) => p.border).sort(), [false, true]);
	assert.ok(pairs.some((p) => p.from[2] === 0 && p.to[2] === 0));
});

const pair = { id: 'walk', map: 0, zone: 1, profile: 'Alliance', from: [0, 0, 30], to: [80, 0, 0] };
const answer = (pts) => ({ ok: true, cost: 110, goal: pts.at(-1), pts });
const direct = answer([pair.from, pair.to]);

test('the drawn line can return to the same horizontal spot and combine several short drops', () => {
	const line = [pair.from, [10, 0, 30], [14, 0, 20], [10, 0, 10], pair.to];
	const r = measure(pair, answer(line));
	assert.equal(r.sharp, 2);
	assert.equal(r.returns, 1);
	assert.equal(r.drop, 20);
	assert.ok(r.flags.includes('drop'));
	assert.equal(measure(pair, direct).drop, 0);
});

test('missing heights, moved goal floors, partial paths and absent answers stay visible', () => {
	assert.equal(measure(pair, { ...direct, goal: [80, 0, -22] }).status, 'floor');
	assert.equal(measure(pair, { ...direct, goal: [80, 0, null] }).status, 'floor');
	assert.equal(measure(pair, direct, [0, 0, 12]).status, 'floor');
	assert.equal(measure(pair, { ...direct, pts: [pair.from, [80, 0, 20]] }).status, 'floor');
	assert.equal(measure(pair, { ...direct, reached: pair.to }).status, 'partial');
	assert.equal(measure(pair, { ...direct, pts: [pair.from, [22, 0, 0]] }).status, 'partial');
	assert.equal(measure(pair, { ok: false, reason: 'unreachable' }).status, 'refused');
	assert.equal(measure({ ...pair, to: [80, 0, null] }, direct).heightKnown, false);
});

test('each pack sees both directions, and a partial shortcut cannot count as a saving', () => {
	const run = (navDir, routes) => routes.map(({ id, from, to }, i) => ({
		...answer(i ? [from, to] : [from, [0, 120, 10], to]), id,
		...(navDir === 'trial' && !i ? { reached: [30, 0, 10], cost: 20 } : {}),
	}));
	const result = scan([pair], 'base', 'trial', run);
	const [row] = result.pairs;
	assert.ok(row.base.asymmetric);
	assert.ok(row.base.forward.flags.includes('detour'));
	assert.equal(row.trial.forward.status, 'partial');
	assert.equal(row.changes.forward.yards, null);
	assert.equal(row.changes.forward.cost, null);
	assert.equal(row.changes.reverse.yards, 0);
	assert.equal(result.summary.lost, 1);
});

test('a longer return walk, a price increase and a new asymmetry are review candidates', () => {
	const run = (navDir, routes) => routes.map(({ id, from, to }, i) => {
		const changed = navDir === 'trial' && i === 1;
		return { ...answer(changed ? [from, [0, 100, 10], to] : [from, to]), id, cost: changed ? 200 : 0 };
	});
	const { summary, pairs: [row] } = scan([pair], 'base', 'trial', run);
	assert.equal(summary.knownHeights, 2);
	assert.equal(summary.newAsymmetric, 1);
	assert.equal(summary.longer, 1);
	assert.equal(summary.review, 1);
	assert.equal(row.changes.reverse.cost, 200);
	assert.equal(row.changes.forward.cost, 0);
});
