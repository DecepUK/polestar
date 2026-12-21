'use strict';
// Sample walking pairs from the detailed grid independently of the packed maps and quest locations.
// Keep the output local. Only one decoded tile is needed at a time.
//   node tools/lib/nav/eval/terrain-cases.js --grid DIR [--seed 1] [--per-tile 3]
//     [--continents 0,1,2991] [--tiles C:COL_ROW,...] > cases.json
//
// One pair for both directions. Each digit of dirs is a grid direction from the previous entry,
// starting on fromLayer. The selected feature is at step via. yards is the flat endpoint distance,
// pathYards the flat length along those links. This witnesses one possible path on this grid.
// openEnds counts gentle endpoints with at least four reciprocal exits. Other routes can be
// shorter. Neither an unselected tile nor a missing link rules a walk out.

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const {
	CELL, COLUMNS, TILE_CELLS, FLAG, CLS, LINK_SLOPE, NO_LINK, DIRS, WALK_MAX, GENTLE_MAX,
	cellCentre, decodeTile, tileKey,
} = require('../grid/format');

const TRIES = 12, FALLBACK_TRIES = 64; // reservoirs of candidate midpoints per tile
const MIN_YARDS = 30, MIN_STEPS = 9, MAX_STEPS = 24, MAX_STRETCH = 1.6;
const DELTA = DIRS.map(([i, j]) => j * TILE_CELLS + i);
const DEGREE = new Uint8Array(256);
for (let n = 1; n < DEGREE.length; n++) DEGREE[n] = DEGREE[n >> 1] + (n & 1);
const ORDER = [0, 2, 4, 6, 1, 3, 5, 7]; // prefer straight steps to zigzagging diagonals
const ordinary = b => b !== NO_LINK && ((b >> 5) === CLS.WALK || (b >> 5) === LINK_SLOPE);
const area = (t, k) => t.areas[(k >> 12) * 16 + ((k >> 4) & 15)];

// Like broad.js, with an independent stream per tile so a subset replays exactly.
function randomFor(t, seed) {
	let a = (seed ^ Math.imul(t.c, 0x9e3779b1) ^ (t.col << 16) ^ t.row) >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let x = Math.imul(a ^ (a >>> 15), a | 1);
		x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
		return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
	};
}

// Count every stored direction, including those leaving the tile. The smaller search graph
// keeps only local joins where the reverse link names the exact starting layer.
function inspect(t, stats) {
	const { n, flags, first, links } = t;
	const column = new Uint16Array(n), floors = new Uint8Array(COLUMNS), dry = new Uint8Array(n);
	const mask = new Uint8Array(n), slope = new Uint8Array(n), edge = new Uint8Array(n);
	stats.entries = n;
	for (let k = 0; k < COLUMNS; k++) {
		let water = -Infinity;
		for (let u = first[k + 1] - 1; u >= first[k]; u--) {
			column[u] = k;
			if (flags[u] & FLAG.SWIM) water = Math.max(water, t.z[u]);
			if (flags[u] & FLAG.BLOCKED) continue;
			stats.walkable++;
			floors[k]++;
			if (flags[u] & (FLAG.SWIM | FLAG.OCEAN) || !Number.isFinite(t.z[u]) || t.z[u] < water) continue;
			stats.dry++;
			if (!(flags[u] & FLAG.STEEP) && t.slope[u] <= WALK_MAX && (!t.tslope || t.tslope[u] <= WALK_MAX)) dry[u] = 1;
		}
	}
	const counts = new Uint32Array(8);
	if (links) {
		for (let i = 0; i < links.length; i++) if (links[i] !== NO_LINK) counts[links[i] >> 5]++;
		stats.directedLinks = {
			walk: counts[CLS.WALK], slope: counts[LINK_SLOPE], steep: counts[CLS.STEEP], swim: counts[CLS.SWIM],
			jump: counts[CLS.JUMP], climb: counts[CLS.CLIMB], other: counts[4] + counts[5], fall: t.fallFrom.length,
		};
	}
	for (let u = 0; links && u < n; u++) {
		if (!dry[u]) continue;
		const k = column[u];
		for (let d = 0; d < 4; d++) { // E, SE, S, SW. Add both directions together.
			const b = links[u * 8 + d], i = (k & 255) + DIRS[d][0], next = k + DELTA[d];
			if (!ordinary(b) || i < 0 || i >= TILE_CELLS || next >= COLUMNS) continue;
			const v = first[next] + (b & 31);
			if (v >= first[next + 1] || !dry[v]) continue;
			const back = links[v * 8 + d + 4];
			if (!ordinary(back) || first[k] + (back & 31) !== u) continue;
			mask[u] |= 1 << d;
			mask[v] |= 1 << (d + 4);
			stats.reciprocalDry += 2;
			if ((b >> 5) === LINK_SLOPE || (back >> 5) === LINK_SLOPE) {
				slope[u] |= 1 << d;
				slope[v] |= 1 << (d + 4);
			}
			if (area(t, k) && area(t, next) && area(t, k) !== area(t, next)) {
				edge[u] |= 1 << d;
				edge[v] |= 1 << (d + 4);
			}
		}
	}
	const outdoor = u => mask[u] === 255 && floors[column[u]] === 1 && flags[u] === FLAG.TERRAIN && t.slope[u] <= 20;
	return { t, column, floors, dry, mask, slope, edge, outdoor };
}

// Grow a breadth-first tree through a sampled feature. Different first branches give two
// disjoint arms, at most 24 steps each (under 142 yd together even on diagonals).
function through(g, root, kind, depth) {
	const { t, column, mask, floors, slope, edge, outdoor } = g;
	const cue = kind === 'slope' ? slope[root] : kind === 'area-edge' ? edge[root] : mask[root];
	const queue = [{ u: root, dirs: '', length: 0 }], seen = new Set([root]), tips = [];
	const center = column[root];
	for (const a of queue) {
		if (a.dirs.length >= depth) continue;
		for (const d of ORDER) {
			if (!(mask[a.u] & (1 << d))) continue;
			const k = column[a.u] + DELTA[d], v = t.first[k] + (t.links[a.u * 8 + d] & 31);
			if (seen.has(v)) continue;
			const branch = a.branch ?? d;
			if (kind === 'outdoor' && (d !== branch || !outdoor(v) || (slope[a.u] & (1 << d)) || area(t, k) !== area(t, center))) continue;
			seen.add(v);
			const b = { u: v, branch, dirs: a.dirs + d, length: a.length + CELL * (d & 1 ? Math.SQRT2 : 1) };
			queue.push(b);
			if (floors[k] !== 1 || b.dirs.length < 4) continue;
			// Prefer a gentle landing with several ways out. Reward progress and subtract
			// distance spent turning back. For the plain fallback, seek the widest span.
			const distance = CELL * Math.hypot((k & 255) - (center & 255), (k >> 8) - (center >> 8));
			const open = t.slope[v] <= GENTLE_MAX && DEGREE[mask[v]] >= 4;
			const score = kind === 'dry' ? distance : 2 * distance - b.length;
			const old = tips[branch];
			if (!old || (kind !== 'dry' && open !== old.open ? open : score > old.score)) tips[branch] = { ...b, open, score };
		}
	}
	const point = u => {
		const k = column[u], { wx, wy } = cellCentre(t.col, t.row, k & 255, k >> 8);
		return { x: wx, y: wy, z: t.z[u] };
	};
	let best, quality = -1, merit = -Infinity;
	for (let i = 0; i < tips.length; i++) {
		for (let j = i + 1; j < tips.length; j++) {
			const a = tips[i], b = tips[j];
			if (!a || !b || !(cue & ((1 << i) | (1 << j)))) continue;
			if (kind === 'outdoor' && j !== i + 4) continue;
			if (kind !== 'dry' && (j - i < 2 || j - i > 6)) continue;
			const ka = column[a.u], kb = column[b.u];
			if (kind === 'area-edge' && (!area(t, ka) || !area(t, kb) || area(t, ka) === area(t, kb))) continue;
			const from = point(a.u), to = point(b.u);
			const yards = Math.hypot(from.x - to.x, from.y - to.y), pathYards = Math.max(yards, a.length + b.length);
			if (yards < MIN_YARDS || pathYards > MAX_STRETCH * yards) continue;
			const open = Number(a.open) + Number(b.open), score = 2 * yards - pathYards;
			if (open < quality || (open === quality && score <= merit)) continue;
			quality = open;
			merit = score;
			const tile = tileKey(t.col, t.row), id = `${t.c}:${tile}:${Math.min(ka, kb)}-${Math.max(ka, kb)}`;
			const dirs = [...a.dirs].reverse().map(d => Number(d) ^ 4).join('') + b.dirs;
			best = { id, kind, c: t.c, tile, from, to, yards, pathYards, openEnds: open, fromLayer: a.u - t.first[ka], dirs, via: a.dirs.length };
		}
	}
	return best;
}

function sample(g, stats, seed, perTile) {
	const { t, column, floors, dry, mask, slope, edge, outdoor } = g;
	const random = randomFor(t, seed);
	const pools = { layered: [], choke: [], slope: [], 'area-edge': [], outdoor: [], dry: [] };
	const seen = {};
	function offer(kind, u) {
		const pool = pools[kind], limit = kind === 'dry' ? FALLBACK_TRIES : TRIES;
		seen[kind] = (seen[kind] || 0) + 1;
		const pos = Math.floor(random() * seen[kind]);
		if (pos >= limit) return;
		if (pool.length < limit) pool.push(pool[pos]);
		pool[pos] = u;
	}
	for (let u = 0; u < t.n; u++) {
		if (!mask[u]) continue;
		const k = column[u], degree = DEGREE[mask[u]];
		if (floors[k] === 1) stats.singleFloor++;
		if (degree < 2) continue;
		if (slope[u]) offer('slope', u);
		if (edge[u]) offer('area-edge', u);
		if (outdoor(u)) offer('outdoor', u);
		// Few ordinary exits in a populated patch suggest a choke. Another route may go around.
		if (degree <= 3 && (k & 255) > 0 && (k & 255) < 255 &&
			t.count[k - 1] && t.count[k + 1] && t.count[k - 256] && t.count[k + 256]) offer('choke', u);
		for (let v = u + 1; v < t.first[k + 1]; v++) {
			if (dry[v]) {
				offer('layered', u);
				break;
			}
		}
		offer('dry', u);
	}
	if (stats.singleFloor < 2) return [];
	// Vary the first kind by tile. Visit each available kind once before repeating any.
	const kinds = Object.keys(pools).filter(k => k !== 'dry');
	const offset = Math.floor(random() * kinds.length);
	kinds.push(...kinds.splice(0, offset));
	const picks = new Map();
	function pick(kind) {
		let best, tried = 0;
		while (pools[kind].length) {
			const depth = kind === 'dry' ? MAX_STEPS : MIN_STEPS + Math.floor(random() * (MAX_STEPS - MIN_STEPS + 1));
			const row = through(g, pools[kind].pop(), kind, depth);
			if (!row || picks.has(row.id)) continue;
			// Try another midpoint for a poor landing or a long way round a feature.
			if (!best || row.openEnds > best.openEnds || (row.openEnds === best.openEnds &&
				row.pathYards / row.yards < best.pathYards / best.yards)) best = row;
			if (kind === 'dry' || ++tried === 3 || (best.openEnds === 2 && (kind === 'choke' || best.pathYards <= 1.15 * best.yards))) break;
		}
		if (best) picks.set(best.id, best);
	}
	while (picks.size < perTile) {
		const before = picks.size;
		for (const kind of kinds) if (picks.size < perTile) pick(kind);
		if (before === picks.size) break;
	}
	if (!picks.size) pick('dry');
	return [...picks.values()];
}

function totals() {
	return {
		indexedTiles: 0, selectedTiles: 0, decodedTiles: 0, linkedTiles: 0, tilesWithCases: 0, noCases: 0,
		entries: 0, walkable: 0, dry: 0, reciprocalDry: 0, singleFloor: 0, indexedLiftDirections: 0,
		directedLinks: { walk: 0, slope: 0, steep: 0, swim: 0, jump: 0, climb: 0, other: 0, fall: 0 },
		cases: 0, byKind: {}, reasons: {},
	};
}

function add(target, counts) {
	for (const [k, n] of Object.entries(counts)) {
		if (typeof n === 'number') target[k] = (target[k] || 0) + n;
		else add(target[k], n);
	}
}

function reason(t, stats) {
	if (!t) return 'missing';
	if (!t.n) return 'empty';
	if (!t.links) return 'unlinked';
	if (!stats.walkable) return 'no-walkable-surface';
	if (!stats.dry) return 'no-dry-surface';
	if (!stats.reciprocalDry) return 'no-local-pair';
	if (stats.singleFloor < 2) return 'too-few-single-floors';
	return 'no-sampled-path';
}

// load(c, tileKey) returns one decoded tile or null for a missing indexed file.
// The inventory includes all selected tiles. Only the search for pairs is sampled.
function survey(index, load, { seed = 1, perTile = 3, continents, tiles } = {}) {
	if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('seed must be an unsigned 32-bit integer');
	if (!Number.isSafeInteger(perTile) || perTile < 1) throw new Error('perTile must be a positive integer');
	const maps = continents ?? Object.keys(require('../../../../addon/Polestar_Nav/PACK.json').maps).map(Number);
	if (!maps.length || maps.some(c => !Number.isInteger(c) || !index.continents[c])) throw new Error('Unknown or empty continent selection');
	const wanted = tiles ? new Set(tiles) : null;
	const work = [];
	for (const c of [...new Set(maps)].sort((a, b) => a - b)) {
		const keys = index.continents[c].tiles;
		if (new Set(keys).size !== keys.length) throw new Error(`Duplicate tile in continent ${c}`);
		for (const key of [...keys].sort()) {
			if (!/^\d+_\d+$/.test(key)) throw new Error('Invalid tile key');
			if (!wanted || wanted.delete(`${c}:${key}`)) work.push({ c, key });
		}
	}
	if (wanted && (!work.length || wanted.size)) throw new Error('Unknown or empty tile selection');
	const cases = [], summary = {
		seed, perTile, build: index.build, sampled: true,
		search: { withinTile: true, minYards: MIN_YARDS, maxStepsPerArm: MAX_STEPS, maxStretch: MAX_STRETCH,
			anchorsPerKind: TRIES, fallbackAnchors: FALLBACK_TRIES },
		...totals(), continents: {}, gaps: [],
	};
	for (const c of maps) summary.continents[c] = { ...totals(), indexedTiles: index.continents[c].tiles.length };
	for (const { c, key } of work) {
		const t = load(c, key), stats = totals();
		stats.selectedTiles = 1;
		let rows = [];
		if (t) {
			if (t.c !== c || tileKey(t.col, t.row) !== key || t.first[COLUMNS] !== t.n) throw new Error(`Invalid tile ${c}:${key}`);
			stats.decodedTiles = 1;
			stats.linkedTiles = Number(!!t.links);
			rows = sample(inspect(t, stats), stats, seed, perTile);
		}
		for (const lift of index.continents[c].lifts || []) {
			for (const p of [lift.a, lift.b]) if (tileKey(p.col, p.row) === key) stats.indexedLiftDirections++;
		}
		if (rows.length) {
			stats.tilesWithCases = 1;
			stats.cases = rows.length;
			for (const row of rows) add(stats.byKind, { [row.kind]: 1 });
			cases.push(...rows);
		} else {
			const why = reason(t, stats);
			stats.noCases = 1;
			stats.reasons[why] = 1;
			summary.gaps.push({ c, tile: key, why });
		}
		add(summary.continents[c], stats);
	}
	for (const counts of Object.values(summary.continents)) add(summary, counts);
	return { summary, cases };
}

function generate({ grid, ...options }) {
	if (!grid) throw new Error('Pass --grid DIR with a detailed grid');
	const index = JSON.parse(fs.readFileSync(path.join(grid, 'index.json'), 'utf8'));
	if (index.constants && (index.constants.CELL !== CELL || index.constants.TILE_CELLS !== TILE_CELLS)) throw new Error('Unexpected grid scale');
	return survey(index, (c, key) => {
		try {
			return decodeTile(fs.readFileSync(path.join(grid, 'tiles', String(c), key + '.nav.gz')));
		} catch (e) {
			if (e.code === 'ENOENT') return null;
			throw e;
		}
	}, options);
}

if (require.main === module) {
	const string = { type: 'string' };
	const { values: o } = parseArgs({ options: { grid: string, seed: string, 'per-tile': string, continents: string, tiles: string } });
	const number = value => /^\d+$/.test(value) ? Number(value) : NaN;
	const result = generate({
		grid: o.grid, seed: number(o.seed ?? 1), perTile: number(o['per-tile'] ?? 3),
		continents: o.continents?.split(',').map(number), tiles: o.tiles?.split(','),
	});
	process.stdout.write(JSON.stringify(result) + '\n');
}

module.exports = { generate, survey };
