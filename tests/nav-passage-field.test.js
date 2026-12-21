'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const { inflateSync } = require('node:zlib');
const { CELL, COLUMNS, DIRS, NO_LINK, FLAG, CLS, FALL_SLIDE, HALF, firstOf, wallIndex } = require('../tools/lib/nav/grid/format');
const { passageField, buildPages, reader, shippedCrossings } = require('../tools/lib/nav/passage-field');

const key = (i, j) => (512 + (j >> 4)) * 1024 + 512 + (i >> 4);
const cell = (i, j) => (j & 255) * 256 + (i & 255);

// A corridor spanning a tile seam, with a wall on its south side. Negative
// indices are west and north of the seam. The seed belongs to one end only.
function scene({ floors = [0], z, lo = 1, end = 3, wall = true, fall, omit, reverse, edit } = {}) {
	const tiles = new Map(), chunks = new Set();
	function get(x, y) {
		const id = 64 * y + x;
		if (!tiles.has(id)) tiles.set(id, { count: new Uint8Array(COLUMNS), walls: [], cells: [] });
		return tiles.get(id);
	}
	for (let j = lo; j <= 1; j++) for (let i = -3; i <= end; i++) {
		const t = get(32 + (i >> 8), 32 + (j >> 8)), k = cell(i, j);
		t.count[k] = floors.length;
		t.cells.push({ i, j, k });
		if (wall && i === -2 && j === 1) t.walls.push(4 * k + HALF.S);
		if (key(i, j) !== omit) chunks.add(key(i, j));
	}
	function read(x, y) {
		const tile = get(x, y);
		if (tile.data) return tile.data;
		const t = { first: firstOf(tile.count), z: [], flags: [], slope: [], tslope: [], ceil: [], links: [], fallFrom: [], fallTo: [] };
		for (const { i, j } of tile.cells.sort((a, b) => a.k - b.k)) for (const [layer, h] of floors.entries()) {
			const e = t.z.length;
			t.z.push(h); t.ceil.push(floors[layer + 1] ?? Infinity); t.flags.push(FLAG.WMO); t.slope.push(0); t.tslope.push(0);
			for (const [di, dj] of DIRS) t.links.push(i + di >= -3 && i + di <= end && j + dj >= lo && j + dj <= 1 ? layer : NO_LINK);
			if (fall && i === -2 && j === 1) {
				t.fallFrom.push(e);
				t.fallTo.push((FALL_SLIDE * (2 * FALL_SLIDE + 1) + FALL_SLIDE + 1) << 5);
			}
			edit?.(t, e, i, j, layer);
		}
		const walls = wallIndex(tile.walls, tile.walls.map(() => .5), tile.walls.map(() => 20));
		return tile.data = { tile: t, walls };
	}
	const seed = { wx: -1.5 * CELL, wy: 2.5 * CELL, r: .1, z };
	const list = [...chunks].map(k => ({ key: k, starts: k === key(-3, 1) ? [seed] : [] }));
	return buildPages(reverse ? list.reverse() : list, read);
}

function at(result, i, j = 1) {
	const page = result.pages.get(key(i, j));
	if (!page) return [];
	const raw = inflateSync(page), k = (j & 15) * 16 + (i & 15);
	const h = raw[k] + 256 * raw[256 + k], walk = raw[512 + k], wall = raw[768 + k];
	if (!h) return [];
	if (h !== 65535) return [[(h - 32768) / 16, walk, wall]];
	const start = 1024 + walk + 256 * wall;
	return Array.from({ length: raw[start] }, (_, n) => {
		const p = start + 1 + 4 * n;
		return [(raw.readUInt16LE(p) - 32768) / 16, raw[p + 2], raw[p + 3]];
	});
}

test('the same reciprocal pages survive reversed input, including a tile seam and the depth cut', () => {
	const a = scene({ end: 35 });
	assert.deepEqual(a, scene({ end: 35, reverse: true }));
	// The south wall of (-2,1) is also on the south-west diagonal of (-1,1).
	assert.deepEqual(at(a, -1), [[0, 17, 8]]);
	assert.deepEqual(at(a, 0), [[0, 17, 0]]);
	assert.deepEqual(at(a, 31), [[0, 16, 0]]);
	assert.deepEqual(at(a, 32), []);
	assert.equal(a.stats.steps, 68);
	assert.equal(a.stats.surfaces, 35);
	assert(at(a, -2)[0][2] & 4);
	assert(!(at(scene({ fall: true }), -2)[0][2] & 4));
	assert.equal(scene({ wall: false }).pages.size, 0);
});

test('both corner orders must stay in the field and on the same floor', () => {
	assert(at(scene({ lo: -1 }), -1, 0)[0][1] & 128);
	const cropped = scene({ lo: -1, omit: key(-1, -1) });
	assert(!(at(cropped, -1, 0)[0][1] & 128));
	assert(!(at(cropped, 0, -1)[0][1] & 8));
	const jump = scene({ lo: -1, edit(t, e, i, j) {
		if (i === -1 && j === 0) t.links[8 * e] = CLS.JUMP << 5;
	} });
	assert(!(at(jump, -1, 0)[0][1] & 128));
	assert(!(at(jump, -1, 0)[0][2] & 1));
});

test('heights, ambiguous columns, unsafe floors and a wrong reverse layer', () => {
	const floors = [0, 8];
	assert.deepEqual(at(scene({ floors }), 0), [[0, 17, 0], [8, 17, 0]]);
	assert.deepEqual(at(scene({ floors, z: 8 }), 0), [[8, 17, 0]]);
	assert.equal(scene({ floors: [0, 1.75] }).pages.size, 0);
	for (const change of [
		(t, e) => { t.links[8 * e + 4] = 1; },
		(t, e) => { t.links[8 * e + 4] = NO_LINK; },
		(t, e) => { t.flags[e] |= FLAG.SWIM; },
		(t, e) => { t.ceil[e] = 1; },
		(t, e) => { t.tslope[e] = 50; },
	]) {
		const result = scene({ floors, z: 0, edit(t, e, i, j, layer) { if (!i && !layer) change(t, e); } });
		assert.deepEqual(at(result, -1), [[0, 16, 8]]);
		assert.deepEqual(at(result, 0), []);
	}
});

test('an absent, incomplete or stale grid cannot silently yield empty evidence', t => {
	const index = { continents: { 0: { tiles: ['1_2'] } } };
	assert.throws(() => passageField(), /missing passage grid/);
	assert.throws(() => reader('grid', {}, 0), /missing passage tiles/);
	t.mock.method(fs, 'statSync', file => file.endsWith('nav.gz') ? { isFile: () => true, size: 12 } : undefined);
	assert.throws(() => reader('grid', index, 0), /missing passage input .*walls/);
	fs.statSync.mock.mockImplementation(() => ({ isFile: () => true, size: 12 }));
	assert.throws(() => reader('grid', index, 0)(2, 2), /unlisted passage tile/);
	t.mock.method(fs, 'readFileSync', () => JSON.stringify(index));
	assert.throws(() => passageField('grid', {}), /differs from the packed grid/);
});

test('the shipped map frames reproduce the complete crossing set', () => {
	const set = shippedCrossings();
	assert(set.crossings.length && set.open.length);
});

// The suffix locates a floor by its position among the retained floors,
// which can differ from its original grid layer after a height cut.
function jumpAt(result, i, j, floor = 0) {
	const page = result.pages.get(key(i, j));
	if (!page) return 0;
	const raw = inflateSync(page), count = raw.readUInt16LE(raw.length - 2);
	const start = raw.length - 2 - 3 * count;
	assert(start >= 1024);
	let prev = -1, mask = 0;
	for (let p = start; p < raw.length - 2; p += 3) {
		const k = raw[p] * 256 + raw[p + 1];
		assert(k > prev && raw[p + 2] && !(raw[p + 2] & 0xaa));
		if (k === ((j & 15) * 16 + (i & 15)) * 256 + floor) mask = raw[p + 2];
		prev = k;
	}
	return mask;
}

function gap({ x = -1, layer = 0, back = CLS.JUMP, fall = false } = {}) {
	return (t, e, i, j, l) => {
		if (l !== layer || j !== 1) return;
		if (i === x) {
			t.links[8 * e] = (CLS.JUMP << 5) | l;
			if (fall) {
				t.fallFrom.push(e);
				t.fallTo.push((((FALL_SLIDE + 1) * (2 * FALL_SLIDE + 1) + FALL_SLIDE) << 5) | l);
			}
		}
		if (i === x + 1) t.links[8 * e + 4] = (back << 5) | l;
	};
}

test('a reciprocal jump by a wall has its own layer-specific bits and never grants WALK', () => {
	const options = { lo: 0, floors: [0, 8], edit: gap({ layer: 1 }) };
	const result = scene(options);
	assert.deepEqual(result, scene({ ...options, reverse: true }));
	assert.equal(result.stats.jumps, 2);
	assert.equal(result.stats.jumpPages, 2);
	assert.equal(jumpAt(result, -1, 1, 0), 0);
	assert.equal(jumpAt(result, -1, 1, 1), 1);
	assert.equal(jumpAt(result, 0, 1, 1), 16);
	const [, walk, wall] = at(result, -1)[1];
	assert.equal((walk | wall) & 1, 0);
	assert.equal(jumpAt(scene({ ...options, z: 8 }), -1, 1), 1);
	assert.equal(scene({ ...options, wall: false }).pages.size, 0);
});

test('one-way, fall, diagonal, isolated and distant jump candidates stay unmarked', () => {
	assert.equal(scene({ lo: 0, edit: gap({ back: CLS.WALK }) }).stats.jumps, 0);
	assert.equal(scene({ lo: 0, edit: gap({ fall: true }) }).stats.jumps, 0);
	assert.equal(scene({ lo: 0, end: 9, edit: gap({ x: 5 }) }).stats.jumps, 0);
	const isolated = scene({ edit: gap() });
	assert.equal(isolated.stats.jumps, 0);
	assert.deepEqual(at(isolated, 0), []);
	assert.equal(jumpAt(isolated, -1, 1), 0);
	const diagonal = scene({ lo: 0, edit(t, e, i, j) {
		if (i === -1 && j === 0) t.links[8 * e + 1] = CLS.JUMP << 5;
		if (i === 0 && j === 1) t.links[8 * e + 5] = CLS.JUMP << 5;
	} });
	assert.equal(diagonal.stats.jumps, 0);
});
