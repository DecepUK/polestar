'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
	CELL, COLUMNS, CLS, DIRS, FLAG, LINK_SLOPE, NO_LINK, cellOf, firstOf, tileKey,
} = require('../tools/lib/nav/grid/format');
const { linkTile } = require('../tools/lib/nav/grid/links');
const { generate, survey } = require('../tools/lib/nav/eval/seam-cases');

// A strip across a shared side, built in grid coordinates. Unequal tile
// indices and a noncentral strip make swapped axes visible.
function strip(east = true, offsets = [37], width = 25, extra = () => false) {
	const tiles = [0, 1].map(side => {
		const count = new Uint8Array(COLUMNS);
		for (const offset of offsets) {
			for (let n = 0; n < width; n++) {
				const k = side ? n : 255 - n;
				count[east ? offset * 256 + k : k * 256 + offset] = extra(side, n, offset) ? 2 : 1;
			}
		}
		const first = firstOf(count), n = first[COLUMNS];
		const z = new Float32Array(n).fill(10);
		for (let k = 0; k < COLUMNS; k++) if (count[k] === 2) z[first[k] + 1] = 18;
		return {
			c: 0, col: 8 + (east ? side : 0), row: 13 + (east ? 0 : side), n, count, first,
			z, ceil: new Float32Array(n).fill(Infinity),
			flags: new Uint8Array(n).fill(FLAG.TERRAIN), slope: new Uint8Array(n), tslope: new Uint8Array(n),
		};
	});
	for (const [i, t] of tiles.entries()) {
		const around = Array(9).fill(null);
		around[4] = t;
		around[4 + (i ? -1 : 1) * (east ? 1 : 3)] = tiles[1 - i];
		Object.assign(t, linkTile(around));
	}
	return tiles;
}

function run(tiles, options = {}) {
	const byKey = new Map(tiles.map(t => [tileKey(t.col, t.row), t]));
	const index = { build: 'fixture', continents: { 0: { tiles: [...byKey.keys()] } } };
	return survey(index, (_, key) => byKey.get(key), { continents: [0], ...options });
}

test('the crossing changes the correct world axis and both directions name a real join', () => {
	for (const east of [true, false]) {
		const tiles = strip(east);
		const { cases, summary } = run(tiles);
		assert.equal(summary.build, 'fixture');
		assert.equal(cases.length, 1);
		const [row] = cases;
		assert.equal(row.tile, '8_13');
		assert.equal(row.kind, 'tile-seam');
		assert.ok(row.yards >= 50);
		assert.equal(row.dirs[row.via], east ? '0' : '2');
		assert.equal(row.from[east ? 'x' : 'y'], row.to[east ? 'x' : 'y']);
		assert.ok(row.from[east ? 'y' : 'x'] > row.to[east ? 'y' : 'x']);
		prove(tiles, row);
	}
});

// Follow the stored links from the emitted coordinates in both directions.
// Use global column numbers here so an accidental row wrap cannot pass.
function prove(tiles, row) {
	assert.ok(row.yards >= 30 && row.yards <= row.pathYards && row.pathYards <= 150);
	assert.ok(row.via > 0 && row.via < row.dirs.length - 1);
	const lookup = (i, j) => {
		const t = tiles.find(a => a.col === Math.floor(i / 256) && a.row === Math.floor(j / 256));
		assert.ok(t, 'outside the two tiles');
		return { t, k: j % 256 * 256 + i % 256 };
	};
	for (const reverse of [false, true]) {
		const [from, to] = reverse ? [row.to, row.from] : [row.from, row.to];
		const start = cellOf(from.x, from.y);
		let i = start.col * 256 + start.i, j = start.row * 256 + start.j;
		let { t, k } = lookup(i, j);
		const floors = () => {
			const entries = [];
			for (let n = t.first[k]; n < t.first[k + 1]; n++) if (!(t.flags[n] & FLAG.BLOCKED)) entries.push(n);
			assert.equal(entries.length, 1);
			return entries[0];
		};
		let u = floors(), yards = 0;
		assert.equal(t.z[u], from.z);
		if (!reverse) assert.equal(u - t.first[k], row.fromLayer);
		const dirs = Array.from(row.dirs, Number), crosses = [];
		if (reverse) dirs.reverse();
		for (const [at, digit] of dirs.entries()) {
			const d = reverse ? digit ^ 4 : digit, code = t.links[u * 8 + d];
			assert.notEqual(code, NO_LINK);
			assert.ok([CLS.WALK, LINK_SLOPE].includes(code >> 5));
			const [di, dj] = DIRS[d];
			i += di;
			j += dj;
			const next = lookup(i, j);
			if (next.t !== t) crosses.push(at);
			const v = next.t.first[next.k] + (code & 31);
			assert.ok(v < next.t.first[next.k + 1]);
			assert.equal(next.t.links[8 * v + (d ^ 4)] & 31, u - t.first[k]);
			assert.equal(next.t.flags[v] & (FLAG.BLOCKED | FLAG.STEEP | FLAG.SWIM | FLAG.OCEAN), 0);
			yards += CELL * Math.hypot(di, dj);
			t = next.t;
			k = next.k;
			u = v;
		}
		assert.deepEqual(crosses, [reverse ? row.dirs.length - 1 - row.via : row.via]);
		assert.deepEqual(cellOf(to.x, to.y), { col: t.col, row: t.row, i: i % 256, j: j % 256 });
		assert.equal(u, floors());
		assert.equal(t.z[u], to.z);
		assert.ok(Math.abs(yards - row.pathYards) < 1e-8);
	}
}

test('opposite halves, diagonal and cardinal joins, seed, selection and cap are repeatable', () => {
	const band = Array.from({ length: 256 }, (_, i) => i);
	const east = strip(true, band), south = strip(false, band);
	for (const t of south) t.col = 35;
	const all = run([...east, ...south]);
	assert.deepEqual(all, run([...south, ...east].reverse()));
	assert.equal(all.summary.indexedEdges, 2);
	assert.equal(all.summary.reciprocalDry, 2 * (256 + 255 + 255));
	assert.equal(all.cases.length, 4);
	assert.equal(new Set(all.cases.map(p => p.id)).size, 4);
	assert.notDeepEqual(run([...east, ...south], { seed: 2 }).cases, all.cases);
	for (const pair of [east, south]) {
		const name = pair === east ? '0:8_13:E' : '0:35_13:S';
		const { cases, summary } = run([...east, ...south], { edges: [name] });
		assert.equal(summary.selectedTiles, 2);
		assert.equal(summary.decodedTiles, 2);
		assert.deepEqual(cases, all.cases.filter(p => p.id.startsWith(name + ':')));
		assert.deepEqual(run(pair, { perEdge: 1 }).cases, cases.slice(0, 1));
		assert.deepEqual(cases.map(p => Number(p.dirs[p.via]) & 1).sort(), [0, 1]);
		assert.deepEqual(cases.map(p => {
			prove(pair, p);
			assert.equal(p.openEnds, 2);
			const start = cellOf(p.from.x, p.from.y);
			return (pair === east ? start.j : start.i) < 128;
		}).sort(), [false, true]);
	}
});

test('wrong reverse layers, missing arms, special codes and unsafe surfaces cannot prove a walk', () => {
	const [a, b] = strip(true, [37], 25, (_, n) => n === 0);
	const u = a.first[37 * 256 + 255], v = b.first[37 * 256];
	const blocked = () => assert.deepEqual(run([a, b]).cases, []);
	const denied = (array, i, value) => {
		const old = array[i];
		array[i] = value;
		blocked();
		array[i] = old;
	};
	assert.equal(run([a, b]).cases.length, 1);
	for (const code of [NO_LINK, 1, 2, CLS.JUMP << 5, CLS.STEEP << 5, CLS.SWIM << 5, CLS.CLIMB << 5]) {
		denied(a.links, u * 8, code);
		denied(b.links, v * 8 + 4, code);
	}
	for (const flag of [FLAG.BLOCKED, FLAG.STEEP, FLAG.SWIM, FLAG.OCEAN]) denied(a.flags, u, flag);
	denied(b.flags, v + 1, FLAG.SWIM | FLAG.BLOCKED);
	denied(b.ceil, v, 11);
	denied(a.tslope, u, 51);
	denied(b.slope, v, 51);
	denied(a.z, u, NaN);
	denied(a.z, u, 22);
	denied(a.links, (u - 3) * 8, NO_LINK);
	denied(b.links, (v + 3) * 8 + 4, NO_LINK);
	a.links[u * 8] = LINK_SLOPE << 5;
	prove([a, b], run([a, b]).cases[0]);
	assert.deepEqual(run(strip(true, [37], 25, () => true)).cases, []);
	assert.deepEqual(run(strip(false, [37], 6)).cases, []);
});

test('a diagonal must return at the shifted column and cannot wrap across a tile corner', () => {
	const [a, b] = strip(true, [0, 37, 38, 255]);
	for (const r of [0, 37, 38, 255]) {
		for (const d of [0, 1, 7]) a.links[a.first[r * 256 + 255] * 8 + d] = NO_LINK;
	}
	const u = a.first[37 * 256 + 255], v = b.first[38 * 256];
	a.links[u * 8 + 1] = 0;
	const [row] = run([a, b]).cases;
	assert.equal(row.dirs[row.via], '1');
	prove([a, b], row);
	b.links[v * 8 + 5] = NO_LINK;
	b.links[b.first[37 * 256] * 8 + 5] = 0;
	assert.deepEqual(run([a, b]).cases, []);
	a.links[8 * a.first[COLUMNS - 1] + 1] = 0;
	b.links[5] = 0;
	assert.deepEqual(run([a, b]).cases, []);
});

test('counts and validates edges before sampling and explains excluded boundaries', () => {
	const [a, b] = strip();
	const index = { continents: { 0: { tiles: ['8_13', '9_13'] } } };
	const options = { continents: [0] };
	for (const change of [{ seed: -1 }, { seed: 2 ** 32 }, { perEdge: 0 }, { perEdge: 3 }, { edges: [] },
		{ edges: ['0:8_13:S'] }, { continents: [1] }]) {
		assert.throws(() => survey(index, () => assert.fail('early load'), { ...options, ...change }), /seed|perEdge|selection|continent/);
	}
	assert.throws(() => run([a, b], { continents: [] }), /continent/);
	assert.throws(() => survey({ continents: { 0: { tiles: ['8_13', '8_13'] } } }, () => null, options), /Duplicate/);
	assert.throws(() => survey(index, () => b, options), /Invalid tile/);
	for (const [other, why] of [[null, 'missing'], [{ ...b, links: null }, 'unlinked'], [strip(true, [37], 0)[1], 'empty']]) {
		const { summary, cases } = survey(index, (_, k) => k === '8_13' ? a : other, options);
		assert.deepEqual(cases, []);
		assert.deepEqual(summary.gaps, [{ c: 0, tile: '8_13', side: 'E', why }]);
		assert.deepEqual(summary.reasons, { [why]: 1 });
		assert.equal(summary.noCases, 1);
	}
	assert.equal(run(strip(false, [37], 4)).summary.gaps[0].why, 'no-sampled-span');
	assert.equal(run(strip(false, [37], 3)).summary.gaps[0].why, 'no-sampled-inset');
	assert.equal(run(strip(false, [37], 25, () => true)).summary.gaps[0].why, 'no-sampled-single-floors');
	const isolated = run([a, { ...b, row: 14 }]);
	assert.equal(isolated.summary.indexedEdges, 0, 'a shared corner is not an edge');
	assert.equal(isolated.cases.length, 0);
});

test('a short fallback is used only when there is no preferred span', () => {
	const narrow = strip(true, [37, 220], 9);
	const { cases, summary } = run(narrow);
	assert.equal(cases.length, 1);
	assert.equal(summary.short, 1);
	assert.ok(cases[0].yards >= 30 && cases[0].yards < 50);
	prove(narrow, cases[0]);
	const wide = strip(true, [37, 220], 25);
	assert.equal(run(wide).summary.short, 0);
	assert.ok(run(wide).cases.every(p => p.yards >= 50));
});

test('a blocked lower layer leaves the higher landing unambiguous in both directions', () => {
	const tiles = strip(false, [90], 25, () => true);
	for (const t of tiles) {
		for (let u = 0; u < t.n; u += 2) t.flags[u] |= FLAG.BLOCKED;
	}
	const [row] = run(tiles).cases;
	assert.equal(row.fromLayer, 1);
	assert.equal(row.to.z, 18);
	prove(tiles, row);
});

test('reject a different grid index before reading any tiles', t => {
	const fs = require('node:fs');
	let reads = 0;
	t.mock.method(fs, 'readFileSync', () => {
		reads++;
		return Buffer.from('{}');
	});
	assert.throws(() => generate({ grid: 'fixture' }), /Grid differs/);
	assert.equal(reads, 1);
});

test('narrow ground can still support a long walk along the edge', () => {
	const band = Array.from({ length: 96 }, (_, i) => i);
	const tiles = strip(true, band, 8, (_, n, offset) => offset === 0 || offset === 95);
	const { cases, summary } = run(tiles);
	assert.ok(cases.length, 'use the length of the strip');
	assert.equal(summary.short, 0);
	for (const row of cases) {
		assert.ok(Math.abs(row.from.y - row.to.y) < 50 && row.yards >= 50);
		prove(tiles, row);
	}
});
