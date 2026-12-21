'use strict';
// A page of fine walking links for each 16 x 16 chunk near an approach.
// Crossings and named passes only select where to look. They never add a
// link, choose a direction of travel or make a closed step into a wall.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { deflateSync } = require('node:zlib');
const { ROOT } = require('../paths');
const { Frames } = require('../travel/geo');
const { validateCrossings, crossingsLua } = require('../travel/crossings');
const { SLOPE } = require('./costs');
const {
	VERSION, CELL, TILE_CELLS, COLUMNS, MAX_LAYERS, GENTLE_MAX, AGENT_HEIGHT, STEP, FALL_SLIDE,
	FLAG, CLS, NO_LINK, DIRS, tileKey, decodeTile, decodeWalls, wallBlocks,
} = require('./grid/format');

const SIDE = 1024, CHUNK = 16 * CELL, HALF_DIAGONAL = CHUNK / Math.SQRT2;
const SETTINGS = { version: 3, crossingYards: 128, passYards: 32, openYards: 16, wallSteps: 32, jumpWallSteps: 2 };
const UNSAFE = FLAG.BLOCKED | FLAG.SWIM | FLAG.STEEP;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const point = key => ({ wx: (511.5 - (key >> 10)) * CHUNK, wy: (511.5 - (key & 1023)) * CHUNK, r: HALF_DIAGONAL });
const keyOf = (i, j) => j * SIDE + i;
const tileOf = key => (key >> 14) * 64 + ((key & 1023) >> 4);

// Read only the generated tables. Do not execute addon files or depend on
// local travel data. The guide frames are Era's. For a map added later the
// travel table has its only frame. Check the result against the shipped ends.
function table(text, name) {
	const rows = text.split('\n\t' + name + ' = {\n');
	assert(rows.length === 2 && rows[1].includes('\n\t},'), 'missing or repeated table ' + name);
	return rows[1].split('\n\t},', 1)[0];
}
function frames(text) {
	const out = {};
	for (const line of text.split('\n')) {
		const id = /^\t\t\[(\d+)\] = \{ /.exec(line)?.[1];
		const f = Object.fromEntries([...line.matchAll(/\b(c|left|right|top|bottom) = (-?[\d.]+)/g)].map(([, k, v]) => [k, +v]));
		assert(id && !out[id] && Object.keys(f).length === 5 && Object.values(f).every(Number.isFinite), 'bad map frame');
		out[id] = f;
	}
	return out;
}
function shippedCrossings() {
	const travel = read('addon/Polestar/Nav/TravelData.lua').split('N.RegisterCrossings({\n')
		.slice(1).map(s => s.split('\n})', 1)[0]).filter(s => /^\tcomplete = true,$/m.test(s));
	assert.equal(travel.length, 1, 'expected one complete set of crossings');
	const era = frames(table(read('addon/Polestar_Guides/MapFrames.lua'), 'era'));
	const maps = new Frames(era).withForever(frames(table(travel[0], 'zones')));
	const set = validateCrossings(JSON.parse(read('data/crossings.json')), maps);
	assert.deepEqual(set.errors, []);
	assert(set.crossings.length && [...set.crossings.map(e => e.a.c), ...set.open.map(e => e.c)].every(c => c === 0 || c === 1),
		'no crossings or unsupported continent');
	const built = crossingsLua(set, maps, { complete: true }).join('\n');
	for (const name of ['crossings', 'open']) assert(table(built, name) === table(travel[0], name), 'rebuild travel data for ' + name);
	return set;
}

// The zone table uses north/west axes, one 16 x 16 run per ADT, a pair
// of symbols per map id and a single symbol for a repeat of the last id.
function zones(text, c) {
	assert(text.includes(`PolestarPathData[${c}] = {`), 'wrong continent metadata');
	const num = key => Number(text.split('\n\t' + key + ' = ')[1]?.split(',', 1)[0]);
	const x = num('cx0'), y = num('cy0'), nx = num('nx'), ny = num('ny');
	assert(num('cells') === 128 && num('format') === 5 && [x, y, nx, ny].every(Number.isInteger) &&
		nx > 0 && ny > 0 && x >= -32 && y >= -32 && x + nx <= 32 && y + ny <= 32, 'unsupported zone layout');
	const out = new Uint16Array(SIDE * SIDE), seen = new Set();
	for (const line of table(text, 'zone').split('\n')) {
		const row = /^\t\t\[(\d+)\] = "([A-Za-z0-9+/]+)",$/.exec(line);
		assert(row, 'bad zone row');
		const k = Number(row[1]) - 1, data = row[2];
		assert(k >= 0 && k < nx * ny && !seen.has(k), 'bad zone index');
		seen.add(k);
		const i = 16 * (31 - y - k % ny) + 15, j = 16 * (31 - x - Math.floor(k / ny)) + 15;
		let n = 0, value = 0;
		for (let p = 0; p < data.length;) {
			const a = alphabet.indexOf(data[p++]), count = a < 48 ? 1 : a - 47;
			if (a < 48) {
				assert(p < data.length, 'short zone id');
				value = a * 64 + alphabet.indexOf(data[p++]);
			}
			assert(n + count <= 256, 'long zone run');
			for (let end = n + count; n < end; n++) out[keyOf(i - (n & 15), j - (n >> 4))] = value;
		}
		assert.equal(n, 256, 'short zone run');
	}
	return out;
}

function approaches(c, set, nav, chokes) {
	const lines = [], passes = new Set(), zone = zones(nav, c);
	const crossings = set.crossings.filter(e => e.a.c === c);
	for (const { a, b } of crossings) lines.push({ a, b, yards: SETTINGS.crossingYards });
	const open = set.open.filter(e => e.c === c);
	const pair = (a, b) => Math.min(a, b) * 65536 + Math.max(a, b);
	const pairs = new Set(open.map(e => pair(e.a, e.b))), found = new Set();
	for (let k = 0; k < zone.length; k++) {
		const a = zone[k];
		if (!a) continue;
		for (const d of [1, SIDE]) {
			if (d === 1 && (k & 1023) === 1023) continue;
			const b = zone[k + d];
			if (!b || b === a || !pairs.has(pair(a, b))) continue;
			found.add(pair(a, b));
			lines.push({ a: point(k), b: point(k + d), yards: SETTINGS.openYards });
		}
	}
	assert.equal(found.size, pairs.size, 'open zone pair has no shared border');
	const openFaces = lines.length - crossings.length;
	const part = chokes.split(`PolestarNavChokepoints[${c}] = {\n`);
	assert(part.length === 2 && part[1].includes('\n}'), 'missing chokepoints');
	for (const line of part[1].split('\n}', 1)[0].split('\n')) {
		if (/^\s*--/.test(line)) continue;
		const row = /^\t\{ wx = (-?[\d.]+), wy = (-?[\d.]+), .*?kind = "([a-z]+)",/.exec(line);
		assert(row, 'bad chokepoint');
		if (!['gate', 'tunnel', 'bridge', 'pass'].includes(row[3])) continue;
		const i = Math.floor(512 - row[2] / CHUNK), j = Math.floor(512 - row[1] / CHUNK);
		assert(i >= 0 && i < SIDE && j >= 0 && j < SIDE, 'pass outside the grid');
		passes.add(keyOf(i, j));
	}
	for (const key of passes) {
		const a = point(key);
		lines.push({ a, b: a, yards: SETTINGS.passYards });
	}
	return { lines, counts: { crossings: crossings.length, openFaces, passes: passes.size } };
}

// Include a chunk if the disk about its centre enclosing all 256 cells
// intersects the segment's envelope. Keep both ends as independent seeds.
// This selection does not authorize a trip in either direction.
function scope(lines) {
	const chunks = new Map();
	for (const { a, b, yards } of lines) {
		const r = yards + HALF_DIAGONAL, dx = b.wx - a.wx, dy = b.wy - a.wy, length2 = dx * dx + dy * dy;
		const lo = (x, y) => Math.floor(512 - (Math.max(x, y) + r) / CHUNK);
		const hi = (x, y) => Math.floor(512 - (Math.min(x, y) - r) / CHUNK);
		const i0 = lo(a.wy, b.wy), i1 = hi(a.wy, b.wy), j0 = lo(a.wx, b.wx), j1 = hi(a.wx, b.wx);
		assert(i0 >= 0 && j0 >= 0 && i1 < SIDE && j1 < SIDE, 'approach outside the grid');
		for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
			const key = keyOf(i, j), { wx, wy } = point(key);
			const u = wx - a.wx, v = wy - a.wy;
			const t = length2 ? Math.max(0, Math.min(1, (u * dx + v * dy) / length2)) : 0;
			if ((u - t * dx) ** 2 + (v - t * dy) ** 2 > r * r) continue;
			if (!chunks.has(key)) chunks.set(key, { key, starts: [] });
			for (const q of a === b ? [a] : [a, b]) {
				if (Math.hypot(wx - q.wx, wy - q.wy) <= q.r + HALF_DIAGONAL) chunks.get(key).starts.push(q);
			}
		}
	}
	assert(chunks.size && chunks.size <= 8192, 'unexpected approach area');
	return [...chunks.values()].sort((a, b) => tileOf(a.key) - tileOf(b.key) || a.key - b.key);
}

// Only the selected neighbourhoods need to be decoded, but an explicitly
// supplied grid must have a complete inventory. The one-cell halo matters
// even when the approach itself ends just inside a tile boundary.
function reader(dir, index, c) {
	const meta = index.continents?.[c], base = path.join(dir, 'tiles', String(c));
	assert(Array.isArray(meta?.tiles) && meta.tiles.length, 'missing passage tiles for map ' + c);
	const names = new Set(meta.tiles), cache = new Map();
	assert.equal(names.size, meta.tiles.length, 'duplicate passage tile');
	if (meta.tileStats) assert.deepEqual(new Set(Object.keys(meta.tileStats)), names, 'incomplete tile inventory');
	for (const name of names) {
		const [x, y] = name.split('_').map(Number);
		assert(name === tileKey(x, y) && [x, y].every(n => Number.isInteger(n) && n >= 0 && n < 64), 'bad tile id');
		for (const suffix of ['nav.gz', 'walls.gz']) {
			const stat = fs.statSync(path.join(base, name + '.' + suffix), { throwIfNoEntry: false });
			assert(stat?.isFile() && stat.size, `missing passage input ${c}/${name}.${suffix}`);
		}
	}
	return (col, row) => {
		const name = tileKey(col, row);
		assert(names.has(name), `unlisted passage tile ${c}/${name}`);
		if (cache.has(name)) return cache.get(name);
		const file = path.join(base, name);
		const tile = decodeTile(fs.readFileSync(file + '.nav.gz'));
		const walls = decodeWalls(fs.readFileSync(file + '.walls.gz'));
		assert(tile.c === c && tile.col === col && tile.row === row && tile.links && tile.tslope &&
			tile.first[COLUMNS] === tile.n && walls.at[4 * COLUMNS] === walls.lo.length, 'bad passage tile ' + name);
		if (meta.tileStats) {
			const [count, , falls] = meta.tileStats[name];
			assert(tile.n === count && tile.fallFrom.length === falls, 'mismatched passage tile ' + name);
		}
		if (cache.size >= 12) cache.delete(cache.keys().next().value);
		const entry = { tile, walls };
		cache.set(name, entry);
		return entry;
	};
}

// A rounded endpoint within 7/8 yd must identify just one floor, including
// when the other floor is water, steep, or otherwise excluded by the search.
function column({ tile: t, walls }, k) {
	const a = { walls, k, floors: [] };
	for (let e = t.first[k], end = t.first[k + 1]; e < end; e++) {
		const z = t.z[e], layer = e - t.first[k];
		if (layer >= MAX_LAYERS || t.flags[e] & UNSAFE || !(Math.abs(z) < 2047) ||
			!(t.ceil[e] - z >= AGENT_HEIGHT) || t.slope[e] > GENTLE_MAX || t.tslope[e] >= SLOPE.STEEP) continue;
		let gap = Infinity;
		for (let i = t.first[k]; i < end; i++) {
			if (e !== i && !(t.flags[i] & FLAG.BLOCKED)) gap = Math.min(gap, Math.abs(t.z[i] - z));
		}
		if (gap > 1.875) a.floors.push({ t, e, layer, z, h: 32768 + Math.round(16 * z) });
	}
	return a;
}

function nearest(a, h) {
	let best, gap = 27; // up to 26 sixteenths after rounding
	for (const n of a.floors) {
		const d = Math.abs(n.h - h);
		if (d < gap) { best = n; gap = d; }
		else if (d === gap) best = undefined;
	}
	return best;
}

// Require the same class and exact layer on return. The rounded height
// lookup must resolve to these two floors in both directions.
function paired(n, a, b, d, link) {
	const m = nearest(b, n.h);
	if (!m || (link & 31) !== m.layer || Math.abs(n.z - m.z) > 1.6 ||
		Math.min(n.t.ceil[n.e], m.t.ceil[m.e]) - Math.max(n.z, m.z) < AGENT_HEIGHT) return;
	if (m.t.links[m.e * 8 + (d ^ 4)] === ((link & 0xe0) | n.layer) && nearest(a, m.h) === n) return m;
}

function falls(n, di, dj) {
	const { fallFrom, fallTo } = n.t, width = 2 * FALL_SLIDE + 1;
	let lo = 0, hi = fallFrom.length;
	while (lo < hi) {
		const m = (lo + hi) >> 1;
		if (fallFrom[m] < n.e) lo = m + 1;
		else hi = m;
	}
	for (let k = lo; fallFrom[k] === n.e; k++) {
		const p = fallTo[k] >> 5;
		if (Math.sign(Math.floor(p / width) - FALL_SLIDE) === di && Math.sign(p % width - FALL_SLIDE) === dj) return true;
	}
	return false;
}

// A missing link alone is inconclusive. Require a wall above the step
// height at this floor. A blocked column beyond it need not have a floor.
function wall(n, a, b, x, y, di, dj) {
	const face = (u, v, h) => wallBlocks(u.walls, u.k, h, n.z + STEP, n.z + AGENT_HEIGHT) ||
		wallBlocks(v.walls, v.k, h ^ 2, n.z + STEP, n.z + AGENT_HEIGHT);
	const ew = di > 0 ? 0 : 2, ns = dj > 0 ? 1 : 3;
	const hit = !di ? face(a, b, ns) : !dj ? face(a, b, ew) :
		face(a, x, ew) || face(a, y, ns) || face(x, b, ns) || face(y, b, ew);
	return hit && !falls(n, di, dj);
}

// One 32-bit record per eligible floor, in column and then height order.
// Build with a ring of neighbours so even a page corner can use four tiles.
function scan(chunks, readTile) {
	const first = new Uint32Array(256 * chunks.length + 1), records = [0], seeds = [], jumps = [];
	for (const [page, { key, starts }] of chunks.entries()) {
		const i0 = 16 * (key & 1023), j0 = 16 * (key >> 10), cols = [];
		let prev, input;
		for (let j = j0 - 1; j <= j0 + 16; j++) for (let i = i0 - 1; i <= i0 + 16; i++) {
			const tile = (j >> 8) * 64 + (i >> 8);
			if (tile !== prev) { input = readTile(i >> 8, j >> 8); prev = tile; }
			cols.push(column(input, (j & 255) * 256 + (i & 255)));
		}
		for (let k = 0; k < 256; k++) {
			const i = k & 15, j = k >> 4, u = (j + 1) * 18 + i + 1, a = cols[u];
			const wx = (8192 - j0 - j - .5) * CELL, wy = (8192 - i0 - i - .5) * CELL;
			first[256 * page + k] = records.length;
			for (const n of a.floors) {
				let steps = 0, walls = 0;
				for (let d = 0; d < 8; d++) {
					const [di, dj] = DIRS[d], b = cols[u + 18 * dj + di], link = n.t.links[8 * n.e + d];
					if ((link >> 5) === CLS.WALK && paired(n, a, b, d, link)) steps |= 1 << d;
					else if ((d === 0 || d === 2) && (link >> 5) === CLS.JUMP) {
						// Record each cardinal pair once, outside the WALK graph.
						const m = paired(n, a, b, d, link);
						if (m && !falls(n, di, dj) && !falls(m, -di, -dj)) {
							jumps.push({ v: records.length, column: 256 * page + k, d, height: m.h });
						}
					} else if (link === NO_LINK && wall(n, a, b, cols[u + di], cols[u + 18 * dj], di, dj)) walls |= 1 << d;
				}
				for (const q of starts) {
					if ((q.wx - wx) ** 2 + (q.wy - wy) ** 2 <= q.r ** 2 && (q.z === undefined || Math.abs(q.z - (n.h - 32768) / 16) <= 3)) {
						seeds.push(records.length);
						break;
					}
				}
				records.push(n.h | (steps << 16) | (walls << 24));
			}
		}
		assert(records.length <= 2500000, 'too many passage surfaces');
	}
	first[first.length - 1] = records.length;
	return { first, records: Uint32Array.from(records), seeds, jumps };
}

// Keep only connections inside this field. In particular, two diagonal
// pages can touch at a corner without either supporting side page.
function connect(chunks, first, records) {
	const page = new Int32Array(SIDE * SIDE).fill(-1), edges = new Uint32Array(8 * records.length);
	for (const [i, chunk] of chunks.entries()) page[chunk.key] = i;
	function target(l, d) {
		const [di, dj] = DIRS[d], i = (l & 15) + di, j = ((l >> 4) & 15) + dj;
		if (i >= 0 && i < 16 && j >= 0 && j < 16) return l + di + 16 * dj;
		const key = chunks[l >> 8].key, x = (key & 1023) + (i >> 4), y = (key >> 10) + (j >> 4);
		if (x < 0 || x >= SIDE || y < 0 || y >= SIDE) return -1;
		const p = page[keyOf(x, y)];
		return p < 0 ? -1 : p * 256 + (j & 15) * 16 + (i & 15);
	}
	for (let l = 0; l + 1 < first.length; l++) for (let v = first[l]; v < first[l + 1]; v++) {
		for (let d = 0; d < 4; d++) {
			if (!(records[v] & (1 << (16 + d)))) continue;
			const k = target(l, d);
			if (k < 0) continue;
			let best = 0, gap = 27;
			for (let u = first[k]; u < first[k + 1]; u++) {
				const dz = Math.abs((records[u] & 65535) - (records[v] & 65535));
				if (dz < gap) { best = u; gap = dz; }
				else if (dz === gap) best = 0;
			}
			assert(best && (records[best] & (1 << (20 + d))), 'invalid reciprocal step');
			edges[8 * v + d] = best;
			edges[8 * best + d + 4] = v;
		}
	}
	// Both cardinal orders must reach the same floor. Do this before
	// computing reachability or distance from a wall, and check again at
	// the depth cut when writing the final masks.
	for (let i = 8; i < edges.length; i += 8) for (let d = 1; d <= 3; d += 2) {
		const m = edges[i + d];
		if (!m) continue;
		if (edges[8 * edges[i + d - 1] + d + 1] !== m || edges[8 * edges[i + d + 1] + d - 1] !== m) {
			edges[i + d] = 0;
			edges[8 * m + d + 4] = 0;
		}
	}
	return { edges, target };
}

function distances(records, seeds, edges) {
	const queue = new Uint32Array(records.length), reached = new Uint8Array(records.length);
	const distance = new Uint8Array(records.length).fill(255);
	let head = 0, tail = 0;
	for (const v of seeds) { reached[v] = 1; queue[tail++] = v; }
	while (head < tail) {
		const i = 8 * queue[head++];
		for (let d = 0; d < 8; d++) {
			const u = edges[i + d];
			if (u && !reached[u]) { reached[u] = 1; queue[tail++] = u; }
		}
	}
	head = tail = 0;
	for (let v = 1; v < records.length; v++) {
		if (!reached[v] || !(records[v] >>> 24)) continue;
		let exits = 0;
		for (let d = 0; d < 8; d++) if (edges[v * 8 + d]) exits++;
		if (exits >= 2) { distance[v] = 0; queue[tail++] = v; }
	}
	while (head < tail) {
		const v = queue[head++];
		if (distance[v] >= SETTINGS.wallSteps) continue;
		for (let d = 0; d < 8; d++) {
			const u = edges[8 * v + d];
			if (u && distance[u] === 255) { distance[u] = distance[v] + 1; queue[tail++] = u; }
		}
	}
	return distance;
}

function bits(n) {
	let count = 0;
	for (; n; n &= n - 1) count++;
	return count;
}

function walkMasks(edges, dist) {
	const masks = new Uint8Array(dist.length);
	for (let v = 1; v < masks.length; v++) {
		if (dist[v] === 255) continue;
		for (let d = 0; d < 8; d++) {
			if (dist[edges[8 * v + d]] === 255) continue;
			if ((d & 1) && (dist[edges[8 * v + d - 1]] === 255 || dist[edges[8 * v + ((d + 1) & 7)]] === 255)) continue;
			masks[v] |= 1 << d;
		}
	}
	return masks;
}

// A confirmed JUMP can trigger a search for a walking alternative. Never
// use it to enter a component, trim a page, grant a step or infer a wall.
// Both floors must remain after cropping. Follow retained WALK only when
// checking that at least one end is near a body-height wall.
function jumpMasks(first, records, jumps, edges, target, walk) {
	const masks = new Uint8Array(records.length);
	function near(v, left) {
		if (records[v] >>> 24) return true;
		if (!left) return false;
		for (let d = 0; d < 8; d++) {
			if ((walk[v] & (1 << d)) && near(edges[8 * v + d], left - 1)) return true;
		}
		return false;
	}
	for (const { v, column, d, height } of jumps) {
		if (!walk[v]) continue;
		const k = target(column, d);
		if (k < 0) continue;
		let m = first[k];
		while (m < first[k + 1] && (records[m] & 65535) !== height) m++;
		assert(m < first[k + 1], 'missing reciprocal jump floor');
		if (!walk[m] || !(near(v, SETTINGS.jumpWallSteps) || near(m, SETTINGS.jumpWallSteps))) continue;
		masks[v] |= 1 << d;
		masks[m] |= 1 << (d ^ 4);
	}
	return masks;
}

// Key = south * 1024 + east in global chunks. Four 256-byte planes
// per page, indexed south * 16 + east within the chunk. Low and high
// height bytes (1/16 yd, biased by 32768), WALK bits, then wall bits,
// all in DIRS order. Height 0 means no evidence. For 65535 the masks
// are a little-endian offset from byte 1024 to a count followed by that
// many four-byte floor records, low to high. Version 3 appends sorted
// triples (column, zero-based retained floor ordinal, cardinal JUMP mask)
// and their count as a little-endian u16, also when the count is zero.
function buildPages(chunks, readTile) {
	const { first, records, seeds, jumps } = scan(chunks, readTile);
	const { edges, target } = connect(chunks, first, records);
	const walk = walkMasks(edges, distances(records, seeds, edges));
	const jump = jumpMasks(first, records, jumps, edges, target, walk);
	const pages = new Map(), hash = crypto.createHash('sha256');
	const stats = { pages: 0, surfaces: 0, steps: 0, walls: 0, jumps: 0, jumpPages: 0, bytes: 0, maxRaw: 0 };
	for (const [p, { key }] of chunks.entries()) {
		const planes = Buffer.alloc(1024), extra = [], tail = [];
		let used = false;
		for (let k = 0; k < 256; k++) {
			const l = p * 256 + k, start = extra.length;
			let count = 0;
			for (let v = first[l]; v < first[l + 1]; v++) {
				const mask = walk[v];
				if (!mask) continue;
				const lo = records[v] & 255, hi = (records[v] >> 8) & 255, walls = records[v] >>> 24;
				if (jump[v]) {
					assert(!(jump[v] & (mask | walls | 0xaa)), 'invalid passage jump');
					tail.push(k, count, jump[v]);
					stats.jumps += bits(jump[v]);
				}
				if (!count) {
					planes[k] = lo; planes[256 + k] = hi; planes[512 + k] = mask; planes[768 + k] = walls;
				} else {
					if (count === 1) {
						extra.push(0, planes[k], planes[256 + k], planes[512 + k], planes[768 + k]);
						planes[k] = planes[256 + k] = 255;
						planes[512 + k] = start & 255;
						planes[768 + k] = start >> 8;
					}
					extra.push(lo, hi, mask, walls);
				}
				count++;
				used = true;
				stats.surfaces++;
				stats.steps += bits(mask);
				stats.walls += bits(walls);
			}
			if (count > 1) extra[start] = count;
		}
		if (!used) continue;
		const n = tail.length / 3;
		if (n) stats.jumpPages++;
		tail.push(n & 255, n >> 8);
		const raw = Buffer.concat([planes, Buffer.from(extra), Buffer.from(tail)]);
		assert(raw.length <= 16384, 'passage page too large');
		const bytes = deflateSync(raw, { level: 6 });
		pages.set(key, bytes);
		stats.pages++;
		stats.bytes += bytes.length;
		stats.maxRaw = Math.max(stats.maxRaw, raw.length);
		assert(stats.pages <= 4096 && stats.bytes <= 1048576, 'passage map exceeds budget');
	}
	// Sort explicitly so tile-cache order and input order cannot affect
	// the package. Frame each key and length before hashing its payload.
	const sorted = new Map([...pages].sort(([a], [b]) => a - b));
	for (const [key, bytes] of sorted) {
		const header = Buffer.alloc(8);
		header.writeUInt32BE(key);
		header.writeUInt32BE(bytes.length, 4);
		hash.update(header).update(bytes);
	}
	stats.sha256 = hash.digest('hex');
	return { pages: sorted, stats };
}

// readNav(key) returns the packed metadata bytes for a manifest key.
// The caller owns pinning the input and packing the returned zlib pages.
function passageField(dir, grid, readNav = key => read('addon/Polestar_Nav/' + key)) {
	assert(dir && grid, 'missing passage grid');
	const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
	assert(index.schema === 1 && index.version === VERSION &&
		['product', 'build', 'builtAt', 'version'].every(k => index[k] !== undefined && index[k] === grid[k]) &&
		Object.entries({ CELL, TILE_CELLS, MAX_LAYERS, GENTLE_MAX, AGENT_HEIGHT, STEP, FALL_SLIDE })
			.every(([k, v]) => index.constants?.[k] === v), 'passage grid differs from the packed grid');
	const nav = key => readNav(key).toString('utf8').replace(/\r\n/g, '\n');
	const set = shippedCrossings(), chokes = nav('Nav/Chokepoints.lua');
	const pages = new Map(), stats = { ...SETTINGS, maps: {} };
	for (const c of [0, 1]) {
		const { lines, counts } = approaches(c, set, nav(`Nav/Nav${c}.lua`), chokes);
		const result = buildPages(scope(lines), reader(dir, index, c));
		assert(result.pages.size && result.stats.walls, 'no passage evidence for map ' + c);
		pages.set(c, result.pages);
		stats.maps[c] = { ...counts, ...result.stats };
	}
	return { pages, stats };
}

module.exports = { passageField, buildPages, reader, shippedCrossings, zones };
