'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { inflateSync } = require('node:zlib');
const { cellCentre, COLUMNS, DIRS, FLAG, CLS, LINK_SLOPE, NO_LINK } = require('../tools/lib/nav/grid/format');
const { buildPages } = require('../tools/lib/nav/lift-walks');

const key = (n, w) => (27 + n) * 55 + 27 + w;
const column = (n, w) => (128 - n) * 256 + 128 - w;

// Two one-cell-wide corridors, stacked and separated by a lift. An extra
// floor over part of the lower hall is reachable from neither landing.
function scene(open = false, single = new Set()) {
	const t = { first: new Uint32Array(COLUMNS + 1), flags: [], z: [], slope: [], tslope: [], ceil: [], links: [] };
	const columns = new Set([column(-1, 0), column(-1, -1), ...single]);
	if (open) for (let n = 0; n <= 7; n++) for (let w = 0; w <= 3; w++) columns.add(column(n, w));
	for (let i = 0; i <= 5; i++) columns.add(column(0, i)).add(column(i, 5));
	for (let i = 5; i <= 24; i++) columns.add(column(5, i));
	for (let k = 0; k < COLUMNS; k++) {
		t.first[k] = t.z.length;
		if (!columns.has(k)) continue;
		const floors = single.has(k) ? [0] : k === column(5, 10) ? [0, 2, 40] : [0, 40];
		for (const [layer, z] of floors.entries()) {
			t.z.push(z); t.flags.push(FLAG.INDOOR | FLAG.WMO);
			t.ceil.push(floors[layer + 1] ?? Infinity); t.slope.push(0); t.tslope.push(0);
			for (const [di, dj] of DIRS) {
				const to = k + di + 256 * dj;
				t.links.push(!columns.has(to) || z === 2 ? NO_LINK : z === 0 ? 0 : to === column(5, 10) ? 2 : 1);
			}
		}
	}
	t.first[COLUMNS] = t.z.length;
	const k = column(0, 0), entry = t.first[k], a = { col: 31, row: 31, k, entry, z: 0 };
	const lifts = { 1: [{ id: 8, a, b: { ...a, entry: entry + 1, z: 40 } }] };
	const { wx, wy } = cellCentre(31, 31, 128, 128);
	const chokes = ['PolestarNavChokepoints[1] = {', '\t{ wx = 2, wy = 3, kind = "gate" },',
		...['bottom', 'top'].map((end, i) => '\t{ wx = ' + wx + ', wy = ' + wy + ', z = ' + i * 40 +
			', r = 6, kind = "lift", name = "Hall", area = 1, liftObject = 8, liftEnd = "' + end + '", pair = ' + (3 - i) + ' },'), '}'].join('\n');
	const pages = (text = chokes) => buildPages(text, lifts, () => t).get(1);
	return { t, lifts, chokes, pages };
}

function read(bytes, n, w) {
	const offset = 5 * key(n, w), word = bytes.readUInt16LE(offset + 2);
	return { height: (bytes.readUInt16LE(offset) - 32768) / 64, next: word & 4095, guard: word >> 12, mask: bytes[offset + 4] };
}

test('lift walks keep both turns, the exact floor and reciprocal prefix links', () => {
	const { pages } = scene(), stored = pages();
	assert.deepEqual([...stored.keys()], [2, 3]);
	assert.deepEqual(stored, pages());
	for (const [i, data] of stored) {
		const bytes = inflateSync(data);
		assert.equal(bytes.length, 15125);
		assert.deepEqual(bytes.subarray(0, 5), Buffer.alloc(5));
		assert.equal(read(bytes, 5, 20).next, key(5, 5));
		assert.equal(read(bytes, 5, 5).next, key(0, 5));
		assert.equal(read(bytes, 0, 5).next, key(0, 0));
		assert.equal(read(bytes, 0, 0).next, key(0, 0));
		assert.equal(read(bytes, 5, 10).height, i === 2 ? 0 : 40);
		assert.equal(read(bytes, 5, 10).mask, 1 + 16);
		assert.equal(read(bytes, 5, 10).guard, i === 2 ? 4 : 0);
		assert.equal(read(bytes, -1, -1).next, key(-1, 0), 'a diagonal with only one supported side needs the corner');
		assert.equal(read(bytes, 0, 0).mask & 2, 0);
	}
});

test('a second surface can make a join ambiguous even when it cannot lead to the lift', () => {
	const { t, pages } = scene(), other = t.first[column(5, 10)] + 1;
	for (const bits of [FLAG.SWIM, FLAG.TERRAIN | FLAG.STEEP]) {
		t.flags[other] = bits;
		assert.equal(read(inflateSync(pages().get(2)), 5, 10).guard, 4);
	}
});

test('one-way steps, a wrong return layer and unsafe ground cannot reach a landing', () => {
	const { t, pages } = scene(), e = t.first[column(5, 15)];
	for (const code of [NO_LINK, 1, CLS.JUMP << 5, CLS.CLIMB << 5, LINK_SLOPE << 5]) {
		t.links[8 * e] = code;
		assert.equal(read(inflateSync(pages().get(2)), 5, 20).next, 0);
	}
	t.links[8 * e] = 0;
	for (const [field, value] of [['flags', FLAG.SWIM], ['flags', FLAG.STEEP], ['flags', FLAG.BLOCKED],
		['slope', 36], ['tslope', 40], ['ceil', 1.5], ['z', -1.7]]) {
		const before = t[field][e];
		t[field][e] = value;
		assert.equal(read(inflateSync(pages().get(2)), 5, 20).next, 0, field);
		t[field][e] = before;
	}
});

test('a straight line that can hit a non-walk corner needs a turn', () => {
	const { t, pages } = scene(true);
	const first = () => read(inflateSync(pages().get(2)), 7, 3).next;
	assert.equal(first(), key(0, 0));
	// The centre line misses this diagonal. Shift both ends one yard
	// south and a sixth of a yard west and it hits the corner exactly.
	t.links[8 * t.first[column(0, 0)] + 5] = LINK_SLOPE << 5;
	const turn = first();
	assert.ok(turn && turn !== key(0, 0));
});

test('a crest on a straight walk still needs its high point', () => {
	const { t, pages } = scene();
	for (let i = 11; i <= 19; i++) t.z[t.first[column(5, i)]] = 1.3 * (4 - Math.abs(15 - i));
	const bytes = inflateSync(pages().get(2));
	let k = key(5, 20), high = 0;
	for (let i = 0; i < 16 && k !== key(0, 0); i++) {
		const point = read(bytes, Math.floor(k / 55) - 27, k % 55 - 27);
		high = Math.max(high, point.height);
		k = point.next;
	}
	assert.equal(k, key(0, 0));
	assert.ok(high >= 5.2 - 1.6, 'the line must follow the raised floor');
});

test('a lower deck meets outside terrain at the ramp foot', () => {
	const { t, pages } = scene();
	for (let i = 12; i <= 24; i++) t.flags[t.first[column(5, i)]] = FLAG.TERRAIN;
	const join = () => read(inflateSync(pages().get(2)), 5, 20).next;
	assert.equal(join(), 0, 'no sloping contact');
	t.slope[t.first[column(5, 11)]] = 12;
	assert.ok(join());
	t.flags[t.first[column(5, 21)]] = FLAG.BLOCKED;
	assert.equal(join(), 0, 'ground ends before it reaches the outer ring');
});

test('a different pair, landing, layer or missing lift input stops generation', () => {
	const { pages, chokes, lifts } = scene();
	assert.throws(() => pages(chokes.replace('pair = 3', 'pair = 2')), /pair/);
	assert.throws(() => pages(chokes.replace('area = 1', 'area = 2')), /pair/);
	assert.throws(() => pages(chokes.replace('z = 40', 'z = 42')), /landing/);
	assert.throws(() => pages(chokes.replace('liftObject = 8', 'liftObject = 9')), /landing/);
	assert.throws(() => pages(''), /landing/);
	lifts[1][0].a.entry++;
	assert.throws(() => pages(), /landing/);
	lifts[1] = [];
	assert.throws(() => pages(), /landing/);
});

test('two single-layer terrain steps can verify a prefix without adding a join or a turn', () => {
	const { t, pages } = scene(false, new Set([22, 23, 24, 25].map(i => column(5, i))));
	const layer = i => t.first[column(5, i)];
	for (let i = 12; i <= 25; i++) t.flags[layer(i)] = FLAG.TERRAIN;
	t.slope[layer(11)] = 12;
	for (let i = 23; i <= 25; i++) {
		t.slope[layer(i)] = 35;
		t.tslope[layer(i)] = 44;
	}
	const data = () => inflateSync(pages().get(2));
	const bytes = data();
	assert.equal(read(bytes, 5, 22).mask, 17);
	assert.equal(read(bytes, 5, 23).next, 55 * 55);
	assert.equal(read(bytes, 5, 23).mask, 17);
	assert.equal(read(bytes, 5, 24).mask, 1);
	assert.equal(read(bytes, 5, 25).next, 0);
	const absent = () => assert.equal(read(data(), 5, 23).next, 0);
	for (const i of [8 * layer(22) + 4, 8 * layer(23)]) {
		for (const code of [NO_LINK, 1, CLS.JUMP << 5, CLS.CLIMB << 5, LINK_SLOPE << 5]) {
			t.links[i] = code;
			absent();
		}
		t.links[i] = 0;
	}
	for (const [field, value] of [['flags', FLAG.WMO], ['flags', FLAG.TERRAIN | FLAG.STEEP],
		['flags', FLAG.SWIM], ['slope', 36], ['tslope', 51], ['ceil', 1.5], ['z', 1.7]]) {
		const e = layer(23), before = t[field][e];
		t[field][e] = value;
		absent();
		t[field][e] = before;
	}
});
