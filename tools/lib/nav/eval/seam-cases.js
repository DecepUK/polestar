'use strict';

// Generate local inputs for world-replay.js from the detailed walking grid.
//   node tools/lib/nav/eval/seam-cases.js --grid DIR [--seed 1] [--per-edge 2]
//     [--continents 0,1,2991] [--edges C:COL_ROW:E,C:COL_ROW:S] > cases.json
// Each shared side is visited once, east or south. In terrain-cases notation
// dirs[via] crosses it. Both arms stay in their own tile. Keep the output local.
// Prefer 50–150 yards. A side with only shorter sampled spans can supply
// one walk of at least 30 yards. A gap does not prove the side impassable.

const { createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const { CELL, COLUMNS, TILE_CELLS: N, DIRS, GENTLE_MAX, cellCentre, tileKey } = require('../grid/format');
const { dry, step, single, ordinary, length, openGrid } = require('./ground-links');
const pack = require('../../../../addon/Polestar_Nav/PACK.json');

const MIN_YARDS = 30, PREFERRED = 50, MAX_YARDS = 150, MAX_STRETCH = 1.6;
const MAX_DEPTH = 32, MIN_INSET = 3, TRIES = 12, FALLBACK_TRIES = 64;
const ORDER = [0, 2, 4, 6, 1, 3, 5, 7]; // prefer straight steps on open ground

// Prefer moving straight inward to an open, gentle end. Keep alternatives
// along the edge for narrow strips. Even the nearest endpoint is over seven
// yards inside the tile, beyond the five-yard arrival radius.
function arm(t, root, entry, inward, depth) {
	const queue = [{ k: root, u: entry, dirs: '', yards: 0 }];
	const seen = new Set([entry]), tips = [];
	const [di, dj] = DIRS[inward];
	let hasSingle = false;
	for (const p of queue) {
		const i = p.k % N, j = Math.floor(p.k / N);
		let exits = 0;
		for (const d of ORDER) {
			const x = i + DIRS[d][0], y = j + DIRS[d][1];
			if (x < 0 || x >= N || y < 0 || y >= N) continue;
			const k = y * N + x, u = step(t, p.k, p.u, d, t, k);
			if (u < 0) continue;
			exits++;
			if (p.dirs.length === depth || seen.has(u)) continue;
			seen.add(u);
			queue.push({ k, u, dirs: p.dirs + d, yards: p.yards + length(d) });
		}
		const inset = (i - root % N) * di + (j - Math.floor(root / N)) * dj;
		if (!single(t, p.k)) continue;
		hasSingle = true;
		if (inset < MIN_INSET) continue;
		const open = Number(exits >= 4 && t.slope[p.u] <= GENTLE_MAX);
		const score = 2 * inset * CELL - p.yards;
		tips.push({ ...p, score, open });
	}
	tips.sort((a, b) => b.open - a.open || b.score - a.score);
	return { tips, hasSingle };
}

function point(t, { k, u }) {
	const { wx, wy } = cellCentre(t.col, t.row, k % N, Math.floor(k / N));
	return { x: wx, y: wy, z: t.z[u] };
}

function through(a, b, side, { k, u, d, q, v }, depth, minimum, found) {
	const normal = side === 'E' ? 0 : 2;
	const left = arm(a, k, u, normal ^ 4, depth);
	if (!left.hasSingle) return;
	const right = arm(b, q, v, normal, depth);
	if (!right.hasSingle) return;
	found.single = true;
	if (!left.tips.length || !right.tips.length) return;
	found.inset = true;
	for (const x of left.tips) {
		for (const y of right.tips) {
			const from = point(a, x), to = point(b, y);
			const yards = Math.hypot(from.x - to.x, from.y - to.y);
			const pathYards = Math.max(yards, x.yards + length(d) + y.yards);
			if (yards < minimum || pathYards > MAX_YARDS || pathYards > MAX_STRETCH * yards) continue;
			const tile = tileKey(a.col, a.row), id = [a.c, tile, side, x.k + '-' + y.k].join(':');
			const dirs = [...x.dirs].reverse().map(n => Number(n) ^ 4).join('') + d + y.dirs;
			return {
				id, kind: 'tile-seam', c: a.c, tile, from, to, yards, pathYards,
				openEnds: x.open + y.open, fromLayer: x.u - a.first[x.k], dirs, via: x.dirs.length,
			};
		}
	}
}

// Include diagonal steps across the side, excluding jumps across two sides
// at a tile corner. Count every join before sampling paths through them.
function crossings(a, b, side) {
	const east = side === 'E', joins = [];
	let dryA = false, dryB = false, forward = false;
	for (let offset = 0; offset < N; offset++) {
		const k = east ? offset * N + N - 1 : (N - 1) * N + offset;
		const target = east ? offset * N : offset;
		for (let v = b.first[target]; !dryB && v < b.first[target + 1]; v++) dryB = dry(b, target, v);
		for (let u = a.first[k]; u < a.first[k + 1]; u++) {
			if (!dry(a, k, u)) continue;
			dryA = true;
			for (const d of east ? [0, 1, 7] : [2, 1, 3]) {
				const next = offset + DIRS[d][east ? 1 : 0];
				if (next < 0 || next >= N || !ordinary(a.links[8 * u + d])) continue;
				forward = true;
				const q = east ? next * N : next;
				const v = step(a, k, u, d, b, q);
				if (v >= 0) joins.push({ k, u, d, q, v, offset });
			}
		}
	}
	return { joins, why: !dryA || !dryB ? 'no-dry-side' : !forward ? 'no-walk-link' : 'no-reciprocal-dry-link' };
}

// A separate stream per boundary makes a selected subset repeat exactly.
// Sample the two halves in turn. Alternate between diagonal and cardinal
// links when available, spreading tries over the full candidate list.
function sample(a, b, { side, name }, seed, perEdge) {
	if (!a || !b) return { why: 'missing' };
	if (!a.n || !b.n) return { why: 'empty' };
	if (!a.links || !b.links) return { why: 'unlinked' };
	const { joins, why } = crossings(a, b, side);
	if (!joins.length) return { why };
	const bytes = createHash('sha256').update(seed + ':' + name).digest();
	const rows = [], found = {};
	function pick(list, round, depth, minimum) {
		const tries = Math.min(minimum === MIN_YARDS ? FALLBACK_TRIES : TRIES, list.length);
		const start = bytes.readUInt16LE(4 + 2 * round);
		let best;
		for (let n = 0; n < tries; n++) {
			const j = list[(start + Math.floor(n * list.length / tries)) % list.length];
			const row = through(a, b, side, j, depth, minimum, found);
			if (!row || rows.some(r => r.id === row.id)) continue;
			if (!best || row.openEnds > best.row.openEnds) best = { row, offset: j.offset };
			if (best.row.openEnds === 2) break;
		}
		return best;
	}
	let first;
	for (let round = 0; round < 2 && rows.length < perEdge; round++) {
		const half = (bytes[0] + round) & 1, diagonal = (bytes[1] + round) & 1;
		const eligible = joins.filter(j => !first || Math.abs(j.offset - first.offset) >= 24);
		const pool = eligible.filter(j => Number(j.offset >= N / 2) === half);
		const choices = pool.length ? pool : eligible;
		const preferred = choices.filter(j => (j.d & 1) === diagonal);
		const depth = 14 + bytes[2 + round] % 11;
		const chosen = pick(preferred, round, depth, PREFERRED) || pick(choices, round, MAX_DEPTH, PREFERRED);
		if (chosen) {
			first = chosen;
			rows.push(chosen.row);
		}
	}
	if (!rows.length) {
		const short = pick(joins, 0, MAX_DEPTH, MIN_YARDS);
		if (short) rows.push(short.row);
	}
	if (rows.length) return { rows, count: joins.length };
	const gap = !found.single ? 'no-sampled-single-floors' : !found.inset ? 'no-sampled-inset' : 'no-sampled-span';
	return { count: joins.length, why: gap };
}

function totals() {
	return {
		indexedTiles: 0, selectedTiles: 0, decodedTiles: 0, linkedTiles: 0,
		indexedEdges: 0, selectedEdges: 0, edgesWithDryLinks: 0, reciprocalDry: 0,
		edgesWithCases: 0, noCases: 0, cases: 0, short: 0, byKind: {}, reasons: {},
	};
}

function survey(index, load, { seed = 1, perEdge = 2, continents, edges } = {}) {
	if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('seed must be an unsigned 32-bit integer');
	if (![1, 2].includes(perEdge)) throw new Error('perEdge must be 1 or 2');
	const maps = continents ?? Object.keys(pack.maps).map(Number);
	if (!maps.length || maps.some(c => !Number.isInteger(c) || !index.continents[c] || !pack.maps[c])) throw new Error('Unknown continent');
	const wanted = edges && new Set(edges);
	const cases = [], summary = {
		seed, perEdge, build: index.build, sampled: true,
		search: {
			withinTile: false, minYards: MIN_YARDS, preferredYards: PREFERRED, maxYards: MAX_YARDS,
			minInset: MIN_INSET, maxStepsPerArm: MAX_DEPTH, maxStretch: MAX_STRETCH, triesPerPool: TRIES, fallbackTries: FALLBACK_TRIES,
		},
		...totals(), continents: {}, gaps: [],
	};
	const work = [];
	for (const c of [...new Set(maps)].sort((a, b) => a - b)) {
		const tiles = index.continents[c].tiles, keys = new Set(tiles);
		if (tiles.length !== keys.size) throw new Error('Duplicate tile');
		const stats = summary.continents[c] = { ...totals(), indexedTiles: tiles.length };
		for (const tile of keys) {
			if (!/^(0|[1-9]\d*)_(0|[1-9]\d*)$/.test(tile)) throw new Error('Invalid tile key');
			const [col, row] = tile.split('_').map(Number);
			for (const side of ['E', 'S']) {
				const next = side === 'E' ? tileKey(col + 1, row) : tileKey(col, row + 1);
				if (!keys.has(next)) continue;
				stats.indexedEdges++;
				const name = [c, tile, side].join(':');
				if (!wanted || wanted.delete(name)) work.push({ c, col, row, tile, next, name, side });
			}
		}
	}
	if (wanted && (!work.length || wanted.size)) throw new Error('Unknown or empty edge selection');
	// Sweep by row. Discard tiles once all four sides have been visited.
	work.sort((a, b) => a.c - b.c || a.row - b.row || a.col - b.col);
	const cache = new Map();
	function get(c, key) {
		const name = c + ':' + key;
		if (cache.has(name)) return cache.get(name);
		const t = load(c, key), stats = summary.continents[c];
		stats.selectedTiles++;
		if (t) {
			if (t.c !== c || tileKey(t.col, t.row) !== key || t.first[COLUMNS] !== t.n ||
				(t.links && t.links.length !== 8 * t.n)) throw new Error('Invalid tile ' + name);
			stats.decodedTiles++;
			if (t.links) stats.linkedTiles++;
		}
		cache.set(name, t);
		return t;
	}
	let previous;
	for (const edge of work) {
		const { c, row, tile, next, side } = edge;
		if (!previous || previous.c !== c || previous.row !== row) {
			for (const [key, t] of cache) if (t && (t.c !== c || t.row < row)) cache.delete(key);
			previous = { c, row };
		}
		const a = get(c, tile), b = get(c, next), stats = summary.continents[c];
		const { rows = [], count = 0, why } = sample(a, b, edge, seed, perEdge);
		stats.selectedEdges++;
		stats.reciprocalDry += count; // each pair of opposite steps counts once
		if (count) stats.edgesWithDryLinks++;
		if (rows.length) {
			stats.edgesWithCases++;
			stats.cases += rows.length;
			if (rows[0].yards < PREFERRED) stats.short++;
			stats.byKind['tile-seam'] = stats.cases;
			cases.push(...rows);
		} else {
			stats.noCases++;
			stats.reasons[why] = (stats.reasons[why] || 0) + 1;
			summary.gaps.push({ c, tile, side, why });
		}
	}
	for (const stats of Object.values(summary.continents)) {
		for (const [key, value] of Object.entries(stats)) {
			if (typeof value === 'number') summary[key] += value;
			else for (const [k, n] of Object.entries(value)) summary[key][k] = (summary[key][k] || 0) + n;
		}
	}
	return { summary, cases };
}

function generate({ grid, ...options }) {
	const { index, load } = openGrid(grid);
	return survey(index, load, options);
}

if (require.main === module) {
	const string = { type: 'string' };
	const { values: o } = parseArgs({ options: { grid: string, seed: string, 'per-edge': string, continents: string, edges: string } });
	const number = value => /^\d+$/.test(value) ? Number(value) : NaN;
	const result = generate({
		grid: o.grid, seed: number(o.seed ?? 1), perEdge: number(o['per-edge'] ?? 2),
		continents: o.continents?.split(',').map(number), edges: o.edges?.split(','),
	});
	process.stdout.write(JSON.stringify(result) + '\n');
}

module.exports = { survey, generate };
