'use strict';

// Generate walks across changes in the game's map label. Every approach
// stays in its own zone until a single step across the requested edge.
// Terrain tile seams and named crossings need not coincide with a border.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { CELL, COLUMNS, TILE_CELLS: N, DIRS, GENTLE_MAX, cellCentre, tileKey } = require('../grid/format');
const { zones } = require('../passage-field');
const { dry, step, single, openGrid, length } = require('./ground-links');
const pack = require('../../../../addon/Polestar_Nav/PACK.json');

const CHUNK = 16,
	SIDE = 1024,
	SIZE = SIDE * CHUNK;
const TILES = SIZE / N,
	PER_TILE = N / CHUNK;
const key = (i, j) => Math.floor(j / CHUNK) * SIDE + Math.floor(i / CHUNK);
const column = (i, j) => (j % N) * N + (i % N);
const order = [0, 2, 4, 6, 1, 3, 5, 7];

// Each chunk side is 16 columns wide. Include diagonals that
// meet this side but exclude those that cut across a second side.
function crossings(grid, face, d) {
	const east = d === 0;
	const left = (face % SIDE) * CHUNK,
		top = Math.floor(face / SIDE) * CHUNK;
	const a = grid(left, top),
		b = grid(left + (east ? CHUNK : 0), top + (east ? 0 : CHUNK));
	if (!a || !b) return { gap: 'missing tile' };
	if (!a.links || !b.links) return { gap: 'no links' };
	const links = [];
	let dryA = false,
		dryB = false;
	for (let n = 0; n < CHUNK; n++) {
		const i = left + (east ? CHUNK - 1 : n),
			j = top + (east ? n : CHUNK - 1);
		const k = column(i, j),
			h = column(i + DIRS[d][0], j + DIRS[d][1]);
		for (let v = b.first[h]; !dryB && v < b.first[h + 1]; v++) dryB = dry(b, h, v);
		for (let u = a.first[k]; u < a.first[k + 1]; u++) {
			if (!dry(a, k, u)) continue;
			dryA = true;
			for (const dir of [d, (d + 7) % 8, d + 1]) {
				const x = i + DIRS[dir][0],
					y = j + DIRS[dir][1];
				if (key(x, y) !== face + (east ? 1 : SIDE)) continue;
				const q = column(x, y),
					v = step(a, k, u, dir, b, q);
				if (v < 0) continue;
				links.push({ from: { i, j, u }, to: { i: x, j: y, u: v }, dir });
			}
		}
	}
	return links.length ? { links } : { gap: dryA && dryB ? 'no reciprocal crossing' : 'no dry side' };
}

// The destination may be reached inside an eight-yard radius. Prefer a
// point where even the corners of that square are in the intended zone.
// The square spans less than one chunk along either axis.
function nearEdge(labels, zone, i, j) {
	const r = 8 / CELL;
	const x = i + 0.5,
		y = j + 0.5;
	if (x < r || x + r >= SIZE || y < r || y + r >= SIZE) return true;
	return (
		labels[key(x - r, y - r)] !== zone ||
		labels[key(x + r, y - r)] !== zone ||
		labels[key(x - r, y + r)] !== zone ||
		labels[key(x + r, y + r)] !== zone
	);
}

// Explore from the border into a single zone. Prefer an open endpoint
// away from the border. The same column can contain several floors.
function approach(grid, labels, root, d, steps) {
	const zone = labels[key(root.i, root.j)],
		[di, dj] = DIRS[d];
	const code = (i, j, u) => (j * SIZE + i) * 32 + u;
	const start = grid(root.i, root.j);
	const seen = new Set([code(root.i, root.j, root.u - start.first[column(root.i, root.j)])]);
	const queue = [{ ...root, dirs: '', yards: 0 }];
	let best;
	for (const p of queue) {
		const a = grid(p.i, p.j),
			k = column(p.i, p.j);
		let exits = 0;
		for (const dir of order) {
			const i = p.i + DIRS[dir][0],
				j = p.j + DIRS[dir][1];
			if (i < 0 || i >= SIZE || j < 0 || j >= SIZE || labels[key(i, j)] !== zone) continue;
			// A diagonal between two chunks can skim a third map.
			if (dir & 1 && (labels[key(p.i, j)] !== zone || labels[key(i, p.j)] !== zone)) continue;
			const b = grid(i, j),
				q = column(i, j);
			if (!b?.links) continue;
			const u = step(a, k, p.u, dir, b, q);
			if (u < 0) continue;
			exits++;
			if (p.dirs.length === steps) continue;
			const id = code(i, j, u - b.first[q]);
			if (seen.has(id)) continue;
			seen.add(id);
			queue.push({ i, j, u, dirs: p.dirs + dir, yards: p.yards + length(dir) });
		}
		const inset = (p.i - root.i) * di + (p.j - root.j) * dj;
		if (inset < 3 || !single(a, k)) continue;
		const open = Number(exits >= 4 && a.slope[p.u] <= GENTLE_MAX);
		const edge = Number(nearEdge(labels, zone, p.i, p.j));
		const score = (2 * inset + 3 * open - 5 * edge) * CELL - p.yards;
		if (!best || score > best.score) {
			const { wx, wy } = cellCentre(a.col, a.row, p.i % N, p.j % N);
			best = { ...p, score, open, edge, point: { x: wx, y: wy, z: a.z[p.u] }, layer: p.u - a.first[k] };
		}
	}
	return best;
}

// A bend in the border can give two different crossings the same
// endpoints. Prefer a different walking question for the second one.
// If there is only one possible pair, retain both crossing witnesses.
function sample(grid, labels, face, d, links, options, seen) {
	let repeated;
	const rnd = (options.seed ^ Math.imul(face, 2654435761) ^ d) >>> 0;
	// Rotate each group of ordinary and diagonal crossings separately.
	// Keep the same link order across runtimes and grid loads.
	for (const diagonal of [0, 1]) {
		const pool = links.filter((e) => (e.dir & 1) === diagonal);
		for (let j = 0; j < pool.length; j++) {
			const { from, to, dir } = pool[(j + rnd) % pool.length];
			const a = approach(grid, labels, from, d ^ 4, options.steps);
			if (!a) continue;
			const b = approach(grid, labels, to, d, options.steps);
			if (!b) continue;
			const yards = Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y);
			const pathYards = Math.max(yards, a.yards + b.yards + length(dir));
			if (yards < 30 || pathYards > 1.6 * yards) continue;
			const tile = tileKey(Math.floor(a.i / N), Math.floor(a.j / N));
			const dirs =
				[...a.dirs]
					.reverse()
					.map((v) => Number(v) ^ 4)
					.join('') +
				dir +
				b.dirs;
			const row = {
				tile,
				from: a.point,
				to: b.point,
				yards,
				pathYards,
				openEnds: a.open + b.open,
				edgeEnds: a.edge + b.edge,
				fromLayer: a.layer,
				dirs,
				via: a.dirs.length,
			};
			const pair = [a.i + a.j * SIZE, b.i + b.j * SIZE].sort((x, y) => x - y).join(':');
			if (!seen.has(pair)) {
				seen.add(pair);
				return row;
			}
			repeated ??= row;
		}
	}
	return repeated;
}

function survey(index, zoneMap, load, { continents, seed = 1, steps = 20 } = {}) {
	if (!Number.isInteger(steps) || steps < 8 || steps > 64) throw new Error('steps must be between 8 and 64');
	if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('invalid seed');
	const maps = continents ?? Object.keys(pack.maps).map(Number);
	if (!maps.length || maps.some((c) => !Number.isInteger(c) || !index.continents[c] || !pack.maps[c]))
		throw new Error('unknown continent');
	const summary = {
		build: index.build,
		steps,
		seed,
		faces: 0,
		withLinks: 0,
		reciprocalDry: 0,
		distinctPairs: 0,
		pairs: {},
		gaps: [],
	};
	const cases = [];
	for (const c of [...new Set(maps)].sort((a, b) => a - b)) {
		const labels = zoneMap(c),
			seen = new Set();
		if (labels.length !== SIDE * SIDE) throw new Error('invalid zone labels');
		const indexed = new Set(index.continents[c].tiles);
		if (indexed.size !== index.continents[c].tiles.length) throw new Error('Duplicate tile');
		const cache = new Map();
		function grid(i, j) {
			const col = Math.floor(i / N),
				row = Math.floor(j / N),
				n = row * TILES + col;
			if (!cache.has(n)) {
				const id = tileKey(col, row);
				const t = indexed.has(id) && load(c, id);
				if (!t && indexed.has(id)) throw new Error('Missing indexed tile ' + id);
				if (
					t &&
					(t.c !== c ||
						t.col !== col ||
						t.row !== row ||
						t.first[COLUMNS] !== t.n ||
						(t.links && t.links.length !== 8 * t.n))
				)
					throw new Error('invalid tile ' + id);
				cache.set(n, t);
			}
			return cache.get(n);
		}
		for (let face = 0; face < labels.length; face++) {
			if (face % (SIDE * PER_TILE) === 0) {
				const row = Math.floor(face / (SIDE * PER_TILE));
				for (const k of cache.keys()) if (Math.floor(k / TILES) < row - 1) cache.delete(k);
			}
			const a = labels[face];
			if (!a) continue;
			for (const d of [0, 2]) {
				if (d === 0 && face % SIDE === SIDE - 1) continue;
				const b = labels[face + (d === 0 ? 1 : SIDE)];
				if (!b || b === a) continue;
				const side = d === 0 ? 'E' : 'S';
				const pair = [c, Math.min(a, b), Math.max(a, b)].join(':');
				const stats = (summary.pairs[pair] ??= { faces: 0, withLinks: 0, cases: 0 });
				stats.faces++;
				summary.faces++;
				const { links, gap } = crossings(grid, face, d);
				let result;
				if (links) {
					stats.withLinks++;
					summary.withLinks++;
					summary.reciprocalDry += links.length;
					result = sample(grid, labels, face, d, links, { seed, steps }, seen);
				}
				const info = { c, face, side, zones: [a, b] };
				if (result) {
					const id = [c, 'zone', face, side].join(':');
					cases.push({ id, kind: 'zone-edge', ...info, ...result });
					stats.cases++;
				} else summary.gaps.push({ ...info, why: gap || 'no sampled approach' });
			}
		}
		summary.distinctPairs += seen.size;
	}
	return { summary, cases };
}

function generate({ grid, ...options }) {
	const { index, load } = openGrid(grid);
	function zoneMap(c) {
		const file = 'Nav/Nav' + c + '.lua';
		const bytes = fs.readFileSync(path.resolve(__dirname, '../../../../addon/Polestar_Nav', file));
		if (createHash('sha256').update(bytes).digest('hex') !== pack.files[file])
			throw new Error('Zone data differs from walking map');
		return zones(bytes.toString('utf8'), c);
	}
	return survey(index, zoneMap, load, options);
}

if (require.main === module) {
	const string = { type: 'string' };
	const { values: o } = parseArgs({ options: { grid: string, seed: string, steps: string, continents: string } });
	const num = (v) => (/^\d+$/.test(v) ? Number(v) : NaN);
	process.stdout.write(
		JSON.stringify(
			generate({
				grid: o.grid,
				seed: num(o.seed ?? 1),
				steps: num(o.steps ?? 20),
				continents: o.continents?.split(',').map(num),
			}),
		) + '\n',
	);
}

module.exports = { survey, generate };
