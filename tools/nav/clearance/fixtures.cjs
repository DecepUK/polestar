'use strict';

// Build small, invented tiles with the project's grid encoder. Each test
// names the fields it expects in addition to checking every row and key.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {gzipSync, gunzipSync} = require('node:zlib');
const F = require('../../lib/nav/grid/format');
const {FLAG, CLS, LINK_SLOPE, NO_LINK, DIRS} = F;
const [action, root] = process.argv.slice(2);
assert(['write', 'self-test', 'self-test-gpu'].includes(action));
assert.match(root, /^dist\/check\.[a-zA-Z0-9]+$/);
const writing = action === 'write';
const gpu = action === 'self-test-gpu';
const write = (name, data) => fs.writeFileSync(root + '/' + name, data, {flag: 'wx'});
const read = name => fs.readFileSync(root + '/' + name, 'utf8');
const format = rows => rows.map(row => row.join('\t')).join('\n') + '\n';
let checked = 0, rejected = 0;

function group(name, rows, expected, input = format(rows)) {
	assert.equal(rows.length, expected.length);
	if (writing) return write(name + '.in', input);
	const lines = read(name + '.out').split('\n');
	assert.equal(lines.pop(), '');
	const columns = lines.shift().split('\t');
	assert.equal(columns.length, name === 'turns' ? 41 : 33);
	assert.equal(new Set(columns).size, columns.length);
	assert.equal(lines.length, rows.length, name);
	let center = 0, envelope = 0;
	for (const [i, line] of lines.entries()) {
		const fields = line.split('\t');
		assert.equal(fields.length, columns.length);
		const row = Object.fromEntries(columns.map((key, k) => [key, fields[k]]));
		const want = expected[i];
		const ok = Number(want.reason === 'walk');
		for (const [field, value] of Object.entries({key: rows[i][0], center_ok: ok, envelope_ok: ok, ...want})) {
			assert.equal(row[field], String(value), [name, i, rows[i][0], field].join(' '));
		}
		center += +row.center_ok;
		envelope += +row.envelope_ok;
	}
	const stats = JSON.parse(read(name + '.cpu'));
	assert.equal(stats.mode, 'cpu');
	assert.equal(stats.rows, rows.length);
	assert.equal(stats.center_ok, center);
	assert.equal(stats.envelope_ok, envelope);
	assert.equal(stats.kernels, 0);
	if (gpu) {
		const device = JSON.parse(read(name + '.gpu'));
		assert.equal(device.mode, 'gpu');
		assert(device.kernels > 0 && device.d2h_bytes > 0);
		for (const field of ['rows', 'rays', 'steps', 'center_ok', 'envelope_ok']) {
			assert.equal(device[field], stats[field], name + ' ' + field);
		}
	}
	checked += rows.length;
}

function reject(name, input, pattern) {
	if (writing)
		write(name + '.in', input);
	else
		assert.match(read(name + '.in.err'), pattern, name);
	++rejected;
}

const cells = new Map(), ranges = [], rows = [], want = new Map();
const span = (z = 10, props = {}) =>
	({z, ceil: Infinity, flags: FLAG.TERRAIN, slope: 0, tslope: 0, links: Array(8).fill(NO_LINK), falls: [], ...props});
const at = (x, y) => {
	const pos = 16384 * y + x;
	if (!cells.has(pos)) cells.set(pos, [span()]);
	return cells.get(pos);
};
const put = (x, y, ...levels) => cells.set(16384 * y + x, levels);
function join(x, y, d, opts = {}) {
	const {cls = 0, rev = cls, a = 0, b = 0, back = a} = opts;
	const [dx, dy] = DIRS[d];
	at(x, y)[a].links[d] = (cls << 5) | b;
	if (rev !== null) at(x + dx, y + dy)[b].links[d ^ 4] = (rev << 5) | back;
}
function wall(x, y, h, lo = 10.4, hi = 13) { ranges.push([x, y, h, lo, hi]); }
const pt = (i, j, z = 10) => [-(j + .5) * F.CELL, -(i + .5) * F.CELL, z];
function test(id, a, b, reason, fields = {}) {
	rows.push([id, 0, ...a, ...b]);
	want.set(id, {reason, ...fields});
}

function tile(col, row) {
	const count = new Uint8Array(F.COLUMNS);
	const spans = [], fallFrom = [], fallTo = [];
	for (let k = 0; k < F.COLUMNS; k++) {
		const x = (col - 32) * 256 + (k & 255), y = (row - 32) * 256 + (k >> 8);
		const v = cells.get(16384 * y + x) || [];
		count[k] = v.length;
		for (const entry of v) {
			for (const [di, dj, layer] of entry.falls) {
				fallFrom.push(spans.length);
				fallTo.push((((di + F.FALL_SLIDE) * (2 * F.FALL_SLIDE + 1) + dj + F.FALL_SLIDE) << 5) | layer);
			}
			spans.push(entry);
		}
	}
	const n = spans.length;
	const buf = F.encodeTile({
		c: 0,
		col,
		row,
		n,
		count,
		areas: new Uint16Array(256),
		nComp: n ? 1 : 0,
		comp: Uint32Array.from(spans, e => e.flags & FLAG.BLOCKED ? F.NO_COMP : 0),
		z: Float32Array.from(spans, e => e.z),
		ceil: Float32Array.from(spans, e => e.ceil),
		flags: Uint8Array.from(spans, e => e.flags),
		slope: Uint8Array.from(spans, e => e.slope),
		tslope: Uint8Array.from(spans, e => e.tslope),
		links: Uint8Array.from(spans.flatMap(e => e.links)),
		fallFrom: Uint32Array.from(fallFrom),
		fallTo: Uint16Array.from(fallTo)
	});

	write('tiles/0/' + col + '_' + row + '.nav.gz', buf);
	return buf;
}

function define() {
	let y = 4;
	function straight(id, reason, prepare, fields = {}) {
		const row = y++;
		const a = at(10, row)[0], b = at(11, row)[0];
		prepare(a, b, row);
		test(id, pt(10, row), pt(11, row), reason, fields);
		return row;
	}
	const r = straight('walk', 'walk', (a, b, y) => join(10, y, 0), {steps: '1', d: '-1'});
	test('walk-reverse', pt(11, r), pt(10, r), 'walk');
	test('surface-height-mismatch', pt(10, r, 12), pt(11, r), 'height', {d: '-1'});
	test('height-at-exit', pt(10, r), pt(11, r, 20), 'height', {d: '-1', steps: '1'});
	test('no-height-unique', pt(10, r, '?'), pt(11, r, '?'), 'walk');
	test('one-cell', pt(10, r), pt(10.4, r), 'walk', {steps: '0'});
	test('stationary', pt(10, r), pt(10, r), 'walk', {steps: '0'});
	test('only-touch', pt(10, r), pt(11.5, r), 'walk', {steps: '1'});
	test('empty-column', pt(15, r), pt(16, r), 'empty');
	test('missing-tile', pt(512, r), pt(513, r), 'missing_tile');
	test('off-grid', pt(9000, r), pt(9001, r), 'outside');
	straight('slope', 'walk', (a, b, y) => join(10, y, 0, {cls: LINK_SLOPE, rev: 0}), {slopes: '1'});
	const special = [
		['steep', CLS.STEEP], ['jump', CLS.JUMP], ['swim', CLS.SWIM], ['climb', CLS.CLIMB], ['unsafe_class', 5],
	];
	for (const [name, cls] of special) {
		straight('link-' + name, name, (a, b, y) => join(10, y, 0, {cls}));
	}
	straight('steep-surface', 'steep_face', a => a.flags |= FLAG.STEEP);
	straight('steep-triangle', 'steep_face', (a, b, y) => {
		b.tslope = 51;
		join(10, y, 0);
	});
	straight('boundary-grade', 'walk', (a, b, y) => {
		a.tslope = 50;
		b.slope = 50;
		join(10, y, 0);
	});
	straight('swimming', 'swim', a => a.flags |= FLAG.SWIM);
	straight('blocked-start', 'blocked', a => a.flags |= FLAG.BLOCKED);
	straight('blocked-next', 'blocked_step', (a, b) => b.flags |= FLAG.BLOCKED);
	straight('blocked-linked', 'blocked', (a, b, y) => {
		b.flags |= FLAG.BLOCKED;
		join(10, y, 0);
	});
	straight('missing-reverse', 'reverse_missing', (a, b, y) => join(10, y, 0, {rev: null}));
	straight('reverse-jump', 'jump', (a, b, y) => join(10, y, 0, {rev: CLS.JUMP}));
	straight('out-of-range-link', 'invalid_link', a => a.links[0] = 23);
	straight('closed', 'no_link', () => {}, {evidence: 'none'});
	straight('directed-slide', 'drop', (a, b, y) => {
		a.falls = [[7, 0, 0]];
		wall(10, y, 0);
	});
	straight('other-direction-fall', 'no_link', a => a.falls = [[0, -2, 0]]);
	straight('height-gap', 'height_gap', (a, b) => b.z = 16);
	straight('low-beam', 'clearance', (a, b) => {
		a.ceil = 11.8;
		b.z = 10.5;
	});
	straight('wall', 'wall', (a, b, y) => wall(11, y, 2), {evidence: 'both'});
	straight('source-evidence', 'wall_hint', (a, b, y) => {
		b.z = 10.9;
		wall(10, y, 0, 11.02, 11.25);
	}, {evidence: 'source'});
	straight('false-wall-low', 'no_link', (a, b, y) => wall(10, y, 0, 8, 11));
	straight('false-wall-high', 'no_link', (a, b, y) => wall(10, y, 0, 12, 16));
	straight('wall-by-link', 'walk', (a, b, y) => {
		join(10, y, 0);
		wall(10, y, 0);
	});
	straight('unmatched-reverse-layer', 'wrong_floor', (a, b, y) => {
		put(10, y, a, span(20));
		join(10, y, 0, {back: 1});
	});
	const stack = y++;
	for (const x of [10, 11, 12]) put(x, stack, span(10, {ceil: 19}), span(20));
	join(10, stack, 0);
	join(11, stack, 0);
	join(10, stack, 0, {a: 1, b: 1});
	join(11, stack, 0, {a: 1, b: 1});
	test('stacked-exit', pt(10, stack, 10), pt(12, stack, 20), 'wrong_floor');
	test('stacked-same-cell', pt(10, stack, 10), pt(10.1, stack, 20), 'wrong_floor');
	test('stacked-walk', pt(10, stack, 20), pt(12, stack, 20), 'walk', {start_layer: '1', end_layer: '1'});
	test('stacked-unknown-start', pt(10, stack, '?'), pt(12, stack, 20), 'ambiguous');
	test('stacked-unknown-end', pt(10, stack, 10), pt(12, stack, '?'), 'ambiguous', {steps: '2'});
	put(10, y, span(9.1), span(10.8));
	test('stacked-near', pt(10, y), pt(11, y), 'ambiguous');
	++y;
	// Entries change local array index without changing physical floor.
	put(10, y, span(2, {ceil: 8}), span(10));
	put(11, y, span(10));
	put(12, y, span(2), span(10));
	join(10, y, 0, {a: 1});
	join(11, y, 0, {b: 1});
	test('layer-reindex', pt(10, y), pt(12, y), 'walk', {start_layer: '1', end_layer: '1'});
	++y;
	join(255, y, 0);
	test('tile-edge', pt(255, y), pt(256, y), 'walk');
	++y;
	at(256, y);
	at(257, y);
	test('no-wall-file', pt(256, y), pt(257, y), 'no_link', {evidence: 'unavailable'});
	++y;
	for (const [name, mask] of [['all', 7], ['i-j-only', 2], ['j-i-only', 4], ['no-diagonal', 6], ['diag-only', 1]]) {
		y += 3;
		at(10, y);
		at(11, y);
		at(10, y + 1);
		at(11, y + 1);
		if (mask & 1) join(10, y, 1);
		if (mask & 2) {
			join(10, y, 0);
			join(11, y, 2);
		}
		if (mask & 4) {
			join(10, y, 2);
			join(10, y + 1, 0);
		}
		test('corner-' + name, pt(10, y), pt(11, y + 1), mask === 7 ? 'walk' : 'corner', {
			ties: '1',
			corner_mask: String(mask === 7 ? 0 : mask)
		});
		if (mask === 2) {
			test('just-i-first', pt(10, y), pt(11.0000002, y + 1), 'walk', {steps: '2', ties: '0'});
			test('just-j-first', pt(10, y), pt(10.9999998, y + 1), 'no_link', {d: '2', ties: '0'});
		}
	}
	// An open diagonal and two open detours can still land on different layers.
	y += 3;
	put(11, y + 1, span(10), span(20));
	join(10, y, 1);
	join(10, y, 0);
	join(11, y, 2, {b: 1});
	join(10, y, 2);
	join(10, y + 1, 0);
	test('corner-floor', pt(10, y), pt(11, y + 1), 'wrong_floor', {corner_mask: '7'});
	y += 5;
	for (let v = y - 1; v <= y + 1; ++v) join(10, v, 0);
	test('separate-lanes', pt(10, y), pt(11, y), 'walk');
	y += 3;
	// Two usable floors can have too little headroom between them,
	// even when both links are present.
	straight('linked-low-beam', 'clearance', (a, b, y) => {
		a.ceil = 11.75;
		b.z = 10.5;
		join(10, y, 0);
	});
	straight('one-sided-slope', 'walk', (a, b, y) => join(10, y, 0, {rev: LINK_SLOPE}), {slopes: 1});
	test('height-limit', pt(10, r, 11), pt(11, r, 9), 'walk');
	test('height-beyond-limit', pt(10, r, 11.00001), pt(11, r), 'height');
	join(-2, -3, 0);
	test('north-west', pt(-2, -3), pt(-1, -3), 'walk', {start_i: 8190, start_j: 8189, end_i: 8191, end_j: 8189});
	at(256, -3);
	test('missing-middle', pt(-1, -3), pt(256, -3), 'missing_tile', {bad_i: 8192, bad_j: 8189, d: 0});
	test('empty-tile', pt(513, 256), pt(514, 256), 'empty');
	// The diagonal is linked but one of the two side tiles is missing.
	join(255, 255, 1);
	join(255, 255, 0);
	join(256, 255, 2);
	test('side-tile', pt(255, 255), pt(256, 256), 'missing_tile', {bad_i: 8447, bad_j: 8448, d: 2, corner_mask: 3});
	test(
		'side-tile-back', pt(256, 256), pt(255, 255), 'missing_tile', {bad_i: 8447, bad_j: 8448, d: 4, corner_mask: 5});
	test('missing-crossing', pt(255, 255), pt(255, 256), 'missing_tile', {d: 2});
	join(42, 255, 0);
	join(42, 254, 0);
	join(42, 255, 6);
	join(43, 255, 6);
	for (let j = 189; j <= 191; j++) join(16, j, 0);
	join(16, 190, 2);
	join(16, 190, 6);
	join(17, 190, 6);
	for (let j = 199; j <= 201; j++) join(60, j, 0);
	for (const i of [60, 61]) {
		join(i, 200, 2);
		join(i, 200, 6);
	}
	// Leave some links closed to test the order of boundary crossings.
	for (let j = 112; j < 148; j++)
		for (let i = 112; i < 148; i++) {
			at(i, j);
			for (const d of [0, 1, 2, 3])
				if ((7 * i + 13 * j + 3 * d) % 17 !== 0) join(i, j, d);
		}
}

function checks() {
	const find = id => rows.find(row => row[0] === id);
	const mixed = Array.from({length: 24}, (_, i) => ['repeat', i % 11, ...rows[0].slice(2)]);
	group(
		'cases',
		[...rows, ...mixed],
		[...rows.map(row => want.get(row[0])), ...mixed.map(row => ({reason: row[1] ? 'missing_tile' : 'walk'}))]);
	// Match the eight columns emitted by world-replay --segments.
	const replay = [
		['sample:A:out:height:route:1', 0, ...find('walk').slice(2)],
		['sample:A:out:height:step:2', 0, ...find('only-touch').slice(2)]
	];
	group('replay', replay, [{reason: 'walk', steps: 1}, {reason: 'empty', steps: 1}]);
	const width = [
		find('separate-lanes'),
		find('stationary'),
		['later', 0, ...pt(16, 190), ...pt(17, 190)],
		['edge', 0, ...pt(42, 255), ...pt(43, 255)],
		['back', 0, ...pt(43, 255), ...pt(42, 255)],
		['clear', 0, ...pt(60, 200), ...pt(61, 200)]
	];
	const side = {reason: 'walk', envelope_ok: 0};
	group('width', width, [
		{...side, offset_stage: 'start', offset: -1.5, offset_mask: 3},
		{...side, offset_reason: 'no_direction', offset_mask: 0},
		{...side, offset_stage: 'end', offset: -1.5, offset_mask: 11},
		{...side, offset_stage: 'parallel', offset_reason: 'missing_tile', offset: -1.5, offset_mask: 11},
		{...side, offset_stage: 'parallel', offset_reason: 'missing_tile', offset: 1.5, offset_mask: 7},
		{reason: 'walk', offset_reason: 'walk', offset_mask: 15}
	]);
	group('free', [width[0]], [{reason: 'walk', offset_mask: 3}]);

	const turns = [], joins = [];
	function pair(a, b, join, fields = {}) {
		turns.push(a, b);
		const ok = Number(join === 'walk');
		const expected = {
			reason: 'walk',
			turn_center_ok: ok,
			turn_envelope_ok: ok,
			join_reason: join,
			turn_steps: ok ? 1 : -1,
			...fields
		};
		joins.push(expected, expected);
	}
	const pivots = [
		['walk', 'walk'],
		['closed', 'no_link'],
		['wall', 'wall', {join_d: 0}],
		['corner-i-j-only', 'corner', {join_corner_mask: 2}],
	];
	for (const [name, reason, fields] of pivots) {
		const [key, c, x, y, z, X, Y, Z] = find(name);
		const pivot = [(x + X) / 2, (y + Y) / 2, z];
		pair([key + '-a', c, x, y, z, ...pivot], [key + '-b', c, ...pivot, X, Y, Z], reason, fields);
	}
	const [, c, x, y, , X, Y] = find('stacked-walk');
	const mid = (y + Y) / 2;
	pair(['lower', c, x, y, 10, x, mid, 10], ['upper', c, x, mid, 20, X, Y, 20], 'wrong_floor');
	const closed = find('closed');
	pair(closed, ['return', 0, ...closed.slice(5), ...closed.slice(2, 5)], 'unreached', {reason: 'no_link'});
	group('turns', turns, joins);

	const walk = format([find('walk')]);
	reject('odd', walk, /two consecutive rows/);
	reject('broken', walk + walk, /share a continent and XY/);
	if (!writing) assert.match(read('cases.in.err'), /without CUDA/);
	reject('bad-field-count', 'bad\n', /eight tab-separated/);
	reject('bad-nul', 'a\0b' + walk, /NUL/);
	reject('bad-long', 'x'.repeat(8192) + '\n', /Unreadable input/);
	reject('bad-first', walk.repeat(1067) + 'broken\n' + walk.repeat(9500) + 'bad\n', /Row 1068 /);
	for (const [i, value] of ['NaN', 'inf', '+inf', '', '*', '+', '+-1', '1.2junk'].entries()) {
		const row = [...find('walk')];
		row[3] = value;
		reject('bad-number-' + i, format([row]), /finite number|numeric sign/);
	}
}

function exactOrder() {
	const Q = 20000000, input = [], queries = [];
	let state = 90210;
	const next = () => state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
	const tick = () =>
		((next() >>> 8) % 30 + 114) * Q + [0, 1, -1, Q / 2, Q / 4, Q * 3 / 4, next() % Q][(next() >>> 16) % 7];
	const yard = xy => [-xy[1] * F.CELL / Q, -xy[0] * F.CELL / Q, 10];
	for (let k = 0; k < 4096; k++) {
		const a = [tick(), tick()], b = [tick(), tick()];
		if (k % 5 === 0) b[k % 2] = a[k % 2];
		if (k % 7 === 0) {
			b[0] = a[0] + Q * (k % 3 + 1);
			b[1] = a[1] + Q * (k % 3 + 1);
		}
		for (const [x, y] of [[a, b], [b, a]]) {
			input.push([input.length, 0, ...yard(x), ...yard(y)]);
			queries.push([x, y]);
		}
	}
	function expect([a, b], literal) {
		const owner = (x, y) => Math.floor(x / Q) - Number(!literal && x % Q === 0 && y < x);
		const ix = owner(a[0], b[0]), iy = owner(a[1], b[1]);
		// Sort exact crossing times using integer fractions. Literal mode
		// also includes cells that touch just an endpoint.
		const hits = [];
		for (const axis of [0, 1]) {
			const step = Math.sign(b[axis] - a[axis]);
			if (!step) continue;
			for (let edge = 113; edge <= 147; edge++) {
				const x = edge * Q, first = x === a[axis] && literal && step < 0,
					  last = x === b[axis] && literal && step > 0;
				if (first || last || (x > Math.min(a[axis], b[axis]) && x < Math.max(a[axis], b[axis])))
					hits.push({axis, step, n: BigInt(Math.abs(x - a[axis])), d: BigInt(Math.abs(b[axis] - a[axis]))});
			}
		}
		const cmp = (u, v) => Number(u.n * v.d - u.d * v.n);
		hits.sort(cmp);
		let i = ix, j = iy, steps = 0, ties = 0;
		for (let n = 0; n < hits.length; n++) {
			const delta = [0, 0], first = hits[n];
			delta[first.axis] = first.step;
			if (n + 1 < hits.length && cmp(first, hits[n + 1]) === 0) {
				const second = hits[++n];
				delta[second.axis] = second.step;
				++ties;
			}
			const [x, y] = delta, d = DIRS.findIndex(([u, v]) => x === u && y === v);
			const open = (i, j, d) => at(i, j)[0].links[d] !== NO_LINK;
			let ok = open(i, j, d);
			if (x && y) {
				const u = x > 0 ? 0 : 4, v = y > 0 ? 2 : 6;
				ok = ok && open(i, j, u) && open(i + x, j, v) && open(i, j, v) && open(i, j + y, u);
			}
			i += x;
			j += y;
			if (!ok) return [x && y ? 'corner' : 'no_link', i + 8192, j + 8192, d, steps, ties];
			++steps;
		}
		return ['walk', -1, -1, -1, steps, ties];
	}
	for (const literal of [false, true]) {
		const expected = queries.map(query => {
			const [reason, bad_i, bad_j, d, steps, ties] = expect(query, literal);
			return {reason, bad_i, bad_j, d, steps, ties};
		});
		for (let i = 1; i < expected.length; i += 2) {
			assert.equal(expected[i].reason === 'walk', expected[i - 1].reason === 'walk');
		}
		const text = literal ?
			format(input) :
			'key\tcontinent\twx\twy\tz\twx2\twy2\tz2\r\n' + format(input).trimEnd().replaceAll('\n', '\r\n');
		group(literal ? 'literal' : 'order', input, expected, text);
	}
}

// Change one field at a time and recompress so the decoder has to check
// the contents as well as the gzip checksum.
function corrupt(nav, walls) {
	const header = 32 + 512 + F.COLUMNS;
	let c = 100;
	function invalid(name, pattern, modify, wall = false) {
		const row = [...rows.find(r => r[0] === (wall ? 'wall' : 'walk'))];
		row[1] = ++c;
		if (writing) {
			const tile = gunzipSync(nav);
			tile.writeUInt32LE(c, 8);
			const file = 'tiles/' + c + '/32_32';
			fs.mkdirSync(root + '/tiles/' + c);
			if (wall) write(file + '.walls.gz', modify(gunzipSync(walls)));
			write(file + '.nav.gz', wall ? gzipSync(tile) : modify(tile));
		}
		reject('bad-' + name, format([row]), pattern);
	}
	invalid('gzip', /Corrupt gzip/, raw => {
		const bytes = gzipSync(raw);
		bytes[bytes.length - 8] ^= 1;
		return bytes;
	});
	invalid('short', /Invalid gzip/, raw => gzipSync(raw).subarray(0, 8));
	const fields = [
		[0, /linked PNAV/], [4, /linked PNAV/], [8, /linked PNAV/], [12, /linked PNAV/],
		[16, /Bad nav layout/], [20, /Bad nav layout/], [28, /linked PNAV/], [544, /column totals/],
	];
	for (const [offset, expected] of fields) {
		invalid('field-' + offset, expected, raw => {
			raw[offset] ^= 1;
			return gzipSync(raw);
		});
	}
	for (const [name, value] of [['sky', -Infinity], ['roof', 11], ['nan', NaN]]) {
		invalid(name, /Invalid surface height/, raw => {
			raw.writeFloatLE(value, header + 4 * raw.readUInt32LE(16));
			return gzipSync(raw);
		});
	}
	invalid('components', /Bad nav layout/, raw => {
		raw.writeUInt32LE(0xffffffff, 24);
		return gzipSync(raw);
	});
	invalid('floors', /Unsorted floors/, raw => {
		const counts = raw.subarray(544, header);
		const first = F.firstOf(counts)[counts.findIndex(n => n > 1)];
		raw.writeFloatLE(-1, header + 4 * (first + 1));
		return gzipSync(raw);
	});
	invalid('slope', /Invalid slope/, raw => {
		raw[raw.length - 1] = 91;
		return gzipSync(raw);
	});
	invalid('falls', /Conflicting fall record/, raw => {
		const first = header + 12 * raw.readUInt32LE(16);
		raw.writeUInt32LE(0, first);
		return gzipSync(raw);
	});
	invalid('wall-count', /wall counts/, raw => {
		raw[12] ^= 1;
		return gzipSync(raw);
	}, true);
	invalid('wall-range', /Bad wall range/, raw => {
		raw.writeFloatLE(-Infinity, 12 + 4 * F.COLUMNS);
		return gzipSync(raw);
	}, true);
}

define();
let nav, walls;
if (writing) {
	fs.mkdirSync(root + '/tiles/0', {recursive: true});
	nav = tile(32, 32);
	tile(31, 31);
	tile(33, 31);
	tile(34, 33);
	tile(33, 32);
	tile(33, 33);
	walls = F.encodeWalls(
		F.wallIndex(ranges.map(([x, y, h]) => (y * 256 + x) * 4 + h), ranges.map(w => w[3]), ranges.map(w => w[4])));
	write('tiles/0/32_32.walls.gz', walls);
}
checks();
exactOrder();
corrupt(nav, walls);
if (!writing) {
	console.log(checked + ' synthetic rows and ' + rejected + ' rejected inputs passed on the CPU.');
	if (gpu) console.log('The GPU ran each batch and produced identical rows.');
}
