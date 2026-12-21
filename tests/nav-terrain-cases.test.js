'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
	CELL, COLUMNS, CLS, DIRS, FLAG, LINK_SLOPE, NO_LINK, cellOf, firstOf, tileKey, encodeTile,
} = require('../tools/lib/nav/grid/format');
const { linkTile } = require('../tools/lib/nav/grid/links');
const { generate, survey } = require('../tools/lib/nav/eval/terrain-cases');

// Build synthetic columns and let the normal grid builder decide the joins.
function tile(points, col = 8) {
	const count = new Uint8Array(COLUMNS);
	points.sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]);
	for (const [i, j] of points) count[j * 256 + i]++;
	const t = {
		c: 0, col, row: 13, count, first: firstOf(count), n: points.length,
		z: Float32Array.from(points, p => p[2]), flags: Uint8Array.from(points, p => p[3] ?? FLAG.TERRAIN),
		ceil: new Float32Array(points.length).fill(Infinity), slope: new Uint8Array(points.length),
		areas: new Uint16Array(256).fill(1),
	};
	return Object.assign(t, linkTile([null, null, null, null, t, null, null, null, null]));
}

function run(tiles, options) {
	const data = new Map(tiles.map(t => [tileKey(t.col, t.row), t]));
	const index = { continents: { 0: { tiles: [...data.keys()] } } };
	return survey(index, (c, key) => data.get(key), { continents: [0], ...options });
}

function replay(t, row) {
	const { i, j, col, row: r } = cellOf(row.from.x, row.from.y);
	assert.deepEqual([col, r], [t.col, t.row]);
	let k = j * 256 + i, u = t.first[k] + row.fromLayer, length = 0;
	assert.equal(t.z[u], row.from.z);
	assert.ok(row.yards >= 30 && row.yards <= row.pathYards + 1e-8 && row.pathYards <= 150);
	assert.ok(row.via > 0 && row.via < row.dirs.length);
	for (const d of Array.from(row.dirs, Number)) {
		const b = t.links[u * 8 + d], next = k + DIRS[d][1] * 256 + DIRS[d][0];
		const v = t.first[next] + (b & 31), back = t.links[v * 8 + (d ^ 4)];
		for (const code of [b, back]) {
			assert.notEqual(code, NO_LINK);
			assert.ok([CLS.WALK, LINK_SLOPE].includes(code >> 5));
		}
		assert.equal(t.first[k] + (back & 31), u);
		assert.ok(!(t.flags[v] & (FLAG.BLOCKED | FLAG.SWIM | FLAG.STEEP)));
		length += CELL * (d & 1 ? Math.SQRT2 : 1);
		k = next;
		u = v;
	}
	assert.deepEqual(cellOf(row.to.x, row.to.y), { col, row: r, i: k % 256, j: k >> 8 });
	assert.equal(t.z[u], row.to.z);
	assert.ok(Math.abs(length - row.pathYards) < 1e-8);
}

test('terrain cases repeat across tile subsets and caps, with straight outdoor controls', () => {
	const field = () => Array.from({ length: 64 * 64 }, (_, n) => [n % 64, n >> 6, 12]);
	const a = tile(field()), b = tile(field(), 9);
	const all = run([b, a]);
	assert.deepEqual(all, run([a, b]));
	const subset = run([a, b], { tiles: ['0:9_13'], perTile: 1 });
	assert.equal(subset.summary.decodedTiles, 1);
	assert.equal(subset.cases.length, 1);
	assert.deepEqual(subset.cases[0], all.cases.find(x => x.tile === '9_13'));
	assert.notDeepEqual(run([a, b], { seed: 2 }).cases, all.cases);
	assert.equal(new Set(all.cases.map(p => p.id)).size, all.cases.length);
	for (const row of all.cases) {
		assert.equal(row.kind, 'outdoor');
		assert.equal(new Set(row.dirs).size, 1);
		assert.equal(row.openEnds, 2);
		replay(row.tile === '8_13' ? a : b, row);
	}
});

const line = (n = 49) => Array.from({ length: n }, (_, j) => [j + 8, 24, 0]);

test('a short patch reports a sampling gap and a narrow 31 yard path is usable', () => {
	const short = tile(line(15)), enough = tile(line(16), 9);
	const { summary, cases } = run([short, enough], { seed: 0 });
	assert.deepEqual(summary.gaps, [{ c: 0, tile: '8_13', why: 'no-sampled-path' }]);
	assert.equal(cases.length, 1);
	assert.equal(cases[0].kind, 'dry');
	assert.equal(cases[0].openEnds, 0);
	replay(enough, cases[0]);
});

test('terrain cases span a slope, a narrow turn, a different area or a lower passage', () => {
	const slope = tile(line().map(([i, j]) => [i, j, i >= 32 ? 2 : 0]));
	const edge = tile(line());
	edge.areas.fill(2, 18, 20);
	const layered = tile([...line(), [32, 24, -4, FLAG.BLOCKED], [32, 24, 8, FLAG.WMO]]);
	const turn = tile([...line(25), ...Array.from({ length: 24 }, (_, i) => [32, 25 + i, 0]),
		[33, 24, 0, FLAG.BLOCKED], [32, 23, 0, FLAG.BLOCKED]]);
	for (const [kind, t] of [['slope', slope], ['area-edge', edge], ['layered', layered], ['choke', turn]]) {
		const { cases } = run([t]);
		const row = cases.find(x => x.kind === kind);
		assert.ok(row, kind);
		if (kind === 'layered') assert.deepEqual([row.from.z, row.to.z], [0, 0]);
		if (kind === 'slope') assert.equal(Math.abs(row.from.z - row.to.z), 2);
		if (kind === 'choke') assert.equal(new Set(row.dirs).size, 2);
		replay(t, row);
	}
});

test('one-way, wrong-layer, wet, steep and jumping joins cannot prove a dry path', () => {
	const original = tile(line(26));
	assert.ok(run([original]).cases.length);
	for (const code of [NO_LINK, 1, CLS.JUMP << 5, CLS.STEEP << 5, CLS.CLIMB << 5, CLS.SWIM << 5]) {
		const t = tile(line(26));
		t.links[13 * 8 + 4] = code;
		assert.deepEqual(run([t]).cases, [], 'reverse code ' + code);
	}
	for (const flag of [FLAG.BLOCKED, FLAG.SWIM, FLAG.STEEP]) {
		const t = tile(line(26));
		t.flags[13] |= flag;
		assert.deepEqual(run([t]).cases, []);
	}
	const split = tile([...line(26), [20, 24, 8]]);
	split.links[split.first[24 * 256 + 21] * 8 + 4] = 1; // valid layer, wrong return floor
	assert.deepEqual(run([split]).cases, []);
	const submerged = tile([...line(26), [20, 24, 6, FLAG.SWIM | FLAG.BLOCKED]]);
	assert.deepEqual(run([submerged]).cases, []);
	const cliff = tile(line(26));
	cliff.tslope = new Uint8Array(cliff.n);
	cliff.tslope[13] = 65;
	assert.deepEqual(run([cliff]).cases, []);
	const ambiguous = tile([...line(), ...line().map(([i, j]) => [i, j, 9])]);
	assert.deepEqual(run([ambiguous]).cases, []);
});

test('inventory counts raw directed classes, keeps border links out of cases and reports gaps', () => {
	const t = tile([[255, 0, 0], [0, 1, 0]]);
	for (const d of [CLS.WALK, CLS.STEEP, CLS.SWIM, CLS.JUMP, CLS.CLIMB, LINK_SLOPE]) t.links[d] = d << 5;
	t.links[12] = CLS.WALK << 5;
	t.fallFrom = Uint32Array.of(0);
	const empty = tile([], 9), unlinked = tile(line(), 10);
	delete unlinked.links;
	const { summary, cases } = run([t, empty, unlinked]);
	assert.deepEqual(cases, []);
	assert.equal(summary.decodedTiles, 3);
	assert.equal(summary.noCases, 3);
	assert.equal(summary.reciprocalDry, 0);
	assert.deepEqual(summary.directedLinks, { walk: 2, slope: 1, steep: 1, swim: 1, jump: 1, climb: 1, other: 0, fall: 1 });
	assert.deepEqual(summary.reasons, { 'no-local-pair': 1, empty: 1, unlinked: 1 });
});

test('water and multiple floors leave different gaps even on linked tiles', () => {
	const water = tile(line().map(p => [...p, FLAG.SWIM]));
	const fatigue = tile(line().map(p => [...p, FLAG.SWIM | FLAG.BLOCKED]), 9);
	const stacked = tile([...line(), ...line().map(([i, j]) => [i, j, 9])], 10);
	const { summary, cases } = run([water, fatigue, stacked]);
	assert.deepEqual(cases, []);
	assert.equal(summary.linkedTiles, 3);
	assert.ok(summary.directedLinks.swim > 0);
	assert.ok(summary.reciprocalDry > 0);
	assert.deepEqual(summary.reasons, { 'no-dry-surface': 1, 'no-walkable-surface': 1, 'too-few-single-floors': 1 });
});

test('the file reader decodes a real tile format, records missing input and stops on corruption', t => {
	const corridor = tile(line());
	const index = { continents: { 0: { tiles: ['8_13', '9_13'], lifts: [{ a: { col: 8, row: 13 }, b: { col: 9, row: 13 } }] } } };
	const options = { grid: 'fixture', continents: [0] };
	let compressed = encodeTile({ ...corridor, comp: new Uint32Array(corridor.n), nComp: 1, tslope: new Uint8Array(corridor.n) });
	t.mock.method(fs, 'readFileSync', file => {
		if (file === path.join('fixture', 'index.json')) return JSON.stringify(index);
		if (file === path.join('fixture', 'tiles', '0', '8_13.nav.gz')) return compressed;
		assert.equal(file, path.join('fixture', 'tiles', '0', '9_13.nav.gz'));
		throw Object.assign(new Error('missing'), { code: 'ENOENT' });
	});
	const { summary, cases } = generate(options);
	assert.equal(summary.decodedTiles, 1);
	assert.equal(summary.selectedTiles, 2);
	assert.equal(summary.indexedLiftDirections, 2);
	assert.deepEqual(summary.gaps, [{ c: 0, tile: '9_13', why: 'missing' }]);
	assert.ok(cases.length);
	replay(corridor, cases[0]);
	compressed = Buffer.from('broken');
	assert.throws(() => generate(options));
});

test('reject invalid limits and unknown tiles before scanning', () => {
	const t = tile(line());
	for (const options of [{ seed: -1 }, { seed: 2 ** 32 }, { perTile: 0 }, { perTile: 1.5 }, { tiles: ['0:8_14'] }, { continents: [1] }]) {
		assert.throws(() => run([t], options));
	}
	assert.throws(() => survey({ continents: { 0: { tiles: ['1_1', '1_1'] } } }, () => null, { continents: [0] }), /Duplicate tile/);
	assert.throws(() => survey({ continents: { 0: { tiles: ['9_13'] } } }, () => t, { continents: [0] }), /Invalid tile/);
});
