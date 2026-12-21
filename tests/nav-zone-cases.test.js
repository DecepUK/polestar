'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { CELL, COLUMNS, CLS, DIRS, FLAG, NO_LINK, cellOf, firstOf, tileKey } = require('../tools/lib/nav/grid/format');
const { linkTile } = require('../tools/lib/nav/grid/links');
const { generate, survey } = require('../tools/lib/nav/eval/zone-cases');

const chunk = (i, j) => Math.floor(j / 16) * 1024 + Math.floor(i / 16);

// A stripe of terrain crossing either an interior border or one that
// happens to fall on a terrain tile edge. Supply no other map labels.
function scene({ east = true, seam = false, lines = [4], stacked = false, width = 15 } = {}) {
	const i = 8 * 256 + (east ? (seam ? 256 : 160) : 64);
	const j = 13 * 256 + (east ? 64 : seam ? 256 : 160);
	const tiles = new Map(),
		labels = new Uint16Array(1024 * 1024);
	for (let n = -width; n < width; n++)
		for (const line of lines) {
			const x = i + (east ? n : line),
				y = j + (east ? line : n);
			const col = x >> 8,
				row = y >> 8,
				id = tileKey(col, row);
			if (!tiles.has(id)) tiles.set(id, { c: 0, col, row, count: new Uint8Array(COLUMNS) });
			const t = tiles.get(id);
			t.count[(y & 255) * 256 + (x & 255)] = stacked && n === 0 ? 2 : 1;
			labels[chunk(x, y)] = n < 0 ? 21 : 12;
		}
	for (const t of tiles.values()) {
		const first = firstOf(t.count),
			n = first[COLUMNS];
		const z = new Float32Array(n).fill(10);
		for (let k = 0; k < COLUMNS; k++) if (t.count[k] === 2) z[first[k] + 1] = 18;
		Object.assign(t, {
			first,
			n,
			z,
			ceil: new Float32Array(n).fill(Infinity),
			flags: new Uint8Array(n).fill(FLAG.TERRAIN),
			slope: new Uint8Array(n),
			tslope: new Uint8Array(n),
		});
	}
	for (const t of tiles.values()) {
		const around = Array.from(
			{ length: 9 },
			(_, k) => tiles.get(tileKey(t.col + (k % 3) - 1, t.row + Math.floor(k / 3) - 1)) || null,
		);
		Object.assign(t, linkTile(around));
	}
	const index = { build: 'test', continents: { 0: { tiles: [...tiles.keys()] } } };
	const run = (opts) =>
		survey(
			index,
			() => labels,
			(_, name) => tiles.get(name),
			{ continents: [0], ...opts },
		);
	const at = (x, y) => {
		const t = tiles.get(tileKey(x >> 8, y >> 8));
		return [t, t.first[(y & 255) * 256 + (x & 255)]];
	};
	return { run, index, labels, at, i, j, tiles };
}

test('exercise both axes within a tile and over a seam in either direction', () => {
	for (const east of [true, false])
		for (const seam of [true, false]) {
			const { run, labels, at } = scene({ east, seam });
			const { summary, cases } = run();
			assert.equal(summary.faces, 1);
			assert.deepEqual(summary.pairs['0:12:21'], { faces: 1, withLinks: 1, cases: 1 });
			assert.equal(summary.reciprocalDry, 1);
			assert.equal(summary.distinctPairs, 1);
			const [q] = cases;
			assert.deepEqual(q.zones, [21, 12]);
			assert.equal(q.side, east ? 'E' : 'S');
			assert.ok(q.yards >= 30 && Math.abs(q.yards - q.pathYards) < 0.001);
			assert.ok(Math.abs(q.dirs.length * CELL - q.yards) < 0.001);
			for (const reverse of [false, true]) {
				const a = cellOf(...(reverse ? [q.to.x, q.to.y] : [q.from.x, q.from.y]));
				let i = a.col * 256 + a.i,
					j = a.row * 256 + a.j;
				const dirs = [...q.dirs].map(Number);
				if (reverse) dirs.reverse();
				const via = reverse ? dirs.length - 1 - q.via : q.via;
				for (const [k, digit] of dirs.entries()) {
					const d = reverse ? digit ^ 4 : digit;
					const [t, u] = at(i, j),
						face = chunk(i, j);
					assert.equal(t.links[8 * u + d], 0);
					assert.equal(labels[face], q.zones[Number(k > via !== reverse)]);
					if (k === via && !reverse) assert.equal(face, q.face);
					i += DIRS[d][0];
					j += DIRS[d][1];
					assert.equal(labels[face] !== labels[chunk(i, j)], k === via);
				}
				const end = reverse ? q.from : q.to;
				const b = cellOf(end.x, end.y);
				assert.deepEqual([i, j], [b.col * 256 + b.i, b.row * 256 + b.j]);
			}
		}
});

test('record unlabeled sides, missing links and unsupported approaches separately', () => {
	const { run, labels, i, j } = scene();
	const other = chunk(i, j);
	for (const label of [21, 0]) {
		labels[other] = label;
		assert.equal(run().summary.faces, 0);
	}
	const small = scene({ width: 5 }).run();
	assert.equal(small.summary.withLinks, 1);
	assert.equal(small.summary.gaps[0].why, 'no sampled approach');
	const missing = scene({ seam: true });
	missing.index.continents[0].tiles.pop();
	assert.equal(missing.run().summary.gaps[0].why, 'missing tile');
	const edge = scene();
	delete edge.tiles.values().next().value.links;
	assert.equal(edge.run().summary.gaps[0].why, 'no links');
});

test('a water, cliff or jump crossing cannot count as a two-way walk', () => {
	for (const bad of [FLAG.SWIM, FLAG.BLOCKED, FLAG.STEEP, FLAG.OCEAN, 'jump', 'one way', 'low roof', 'slope']) {
		const { run, at, i, j } = scene();
		const [t, u] = at(i, j + 4);
		if (bad === 'jump') t.links[u * 8 + 4] = CLS.JUMP << 5;
		else if (bad === 'one way') t.links[u * 8 + 4] = NO_LINK;
		else if (bad === 'low roof') t.ceil[u] = 11;
		else if (bad === 'slope') t.tslope[u] = 65;
		else t.flags[u] |= bad;
		const { summary, cases } = run();
		assert.equal(summary.withLinks, 0, String(bad));
		assert.equal(cases.length, 0);
		assert.equal(summary.gaps.length, 1);
	}
});

test('returning to another floor at the same border does not prove a reciprocal link', () => {
	const { run, at, i, j } = scene({ stacked: true });
	assert.equal(run().cases.length, 1);
	const [t, u] = at(i, j + 4);
	t.links[8 * u + 4] = NO_LINK;
	t.links[8 * (u + 1) + 4] = 0;
	assert.equal(run().summary.gaps[0].why, 'no reciprocal crossing');
});

test('stable selection across input order and repeated runs with the same seed', () => {
	const { run, index } = scene({ seam: true, lines: [2, 8, 13] });
	const a = run({ seed: 1 });
	index.continents[0].tiles.reverse();
	assert.deepEqual(a, run({ seed: 1, continents: [0, 0] }));
	const b = run({ seed: 2 });
	assert.equal(a.cases[0].id, b.cases[0].id);
	assert.notDeepEqual(a.cases[0].from, b.cases[0].from);
});

test('prefer endpoints clear of neighbouring labels and mark a narrow approach', () => {
	const clear = scene({ lines: [6] }).run().cases[0];
	assert.equal(clear.edgeEnds, 0);
	const narrow = scene({ lines: [0] }).run().cases[0];
	assert.equal(narrow.edgeEnds, 2);
});

test('a diagonal approach cannot clip another zone at a corner', () => {
	const { run, at, i, j, labels } = scene({ lines: [-1, 0], width: 31 });
	// Both diagonal cells are in the first zone. One step to either
	// side of the exact corner puts the walker in a third zone.
	const [t, u] = at(i - 16, j);
	assert.equal(t.links[8 * u + 5], 0);
	labels[chunk(i - 17, j)] = 99;
	labels[chunk(i - 16, j - 1)] = 99;
	const face = chunk(i - 1, j);
	const q = run().cases.find((c) => c.face === face && c.side === 'E');
	assert.ok(q);
	const p = cellOf(q.from.x, q.from.y);
	assert.ok(p.col * 256 + p.i >= i - 16);
});

test('a change at the far end of a label row never joins it to the next row', () => {
	const { run, labels } = scene();
	labels.fill(0);
	labels[1023] = 12;
	labels[1024] = 21;
	assert.equal(run().summary.faces, 0);
});

test('refuse stale tile data, incomplete indexed files and invalid selections', () => {
	const { run, index, tiles } = scene();
	assert.throws(() => generate({}), /grid/);
	assert.throws(() => run({ steps: 65 }), /steps/);
	assert.throws(() => run({ seed: -1 }), /seed/);
	assert.throws(() => run({ continents: [999] }), /continent/);
	const t = tiles.values().next().value;
	t.c = 1;
	assert.throws(() => run(), /invalid tile/);
	tiles.clear();
	assert.throws(() => run(), /Missing indexed tile/);
	index.continents[0].tiles.push(...index.continents[0].tiles);
	assert.throws(() => run(), /Duplicate tile/);
});
