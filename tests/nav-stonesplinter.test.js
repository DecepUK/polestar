'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { runQueries } = require('../tools/lib/nav/eval/run');

test('Stonesplinter Valley: enter the cave instead of dropping through its roof (#5790)', () => {
	// Loch Modan, map 1432. The report's starting point and quest 263's
	// Bonesnapper and Shaman spawns from the shipped Codex.
	const world = (x, y, z) => [-4487.5 - 18.39583 * y, -1993.75 - 27.58333 * x, z];
	const outside = world(31.60, 85.81, 414);
	const mouth = world(35.22, 84.10, 404);
	const targets = [world(34.56, 91.52, 407.4), world(35.87, 93.93, 397.5), world(34.76, 94.35, 402.9)];
	const queries = targets.flatMap((target, i) => [false, true].map(back => ({
		type: 'route', id: i + (back ? '-out' : '-in'), map: 0, profile: null, style: 'balanced',
		level: 25, danger: null, keep: true, from: back ? target : outside, to: back ? outside : target,
	})));
	const { results } = runQueries({ navDir: path.resolve(__dirname, '../addon/Polestar_Nav'), queries });
	assert.equal(results.length, queries.length);
	for (const [i, r] of results.entries()) {
		assert.ok(r.ok, r.id + ': ' + r.reason);
		assert.ok(r.pts.some(([x, y, z]) => Math.hypot(x - mouth[0], y - mouth[1], z - mouth[2]) < 20),
			r.id + ': missed cave entrance');
		assert.ok(Math.abs(r.pts.at(-1)[2] - queries[i].to[2]) < 5, r.id + ': wrong floor');
	}
});
