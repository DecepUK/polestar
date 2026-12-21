'use strict';
// Walking up to a lift's static landing, or away from it. One page per
// chokepoint, indexed like the map's lift pairs. Never add a link to a car.
// Only the short, checked walks and their joins go into the walking maps.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { CELL, TILE_CELLS, COLUMNS, VERSION, MAX_LAYERS, AGENT_HEIGHT, GENTLE_MAX, WALK_MAX, FLAG, CLS, DIRS, cellCentre, decodeTile } = require('./grid/format');
const { MinHeap } = require('./grid/search');
const { SLOPE } = require('./costs');

const HALF = 27, SIDE = 2 * HALF + 1, ROOT = HALF * SIDE + HALF;
const MAX_WALK = 120000; // thousandths of a yard, including turns and clearance
const UNSAFE = FLAG.BLOCKED | FLAG.STEEP | FLAG.SWIM;
const key = (n, w) => (n + HALF) * SIDE + w + HALF;

// UnitPosition axes grow north and west. Tile columns grow east and south.
// Keep all layers here. The link byte, including on a tile seam, chooses
// the exact next layer. A fresh nearest-height lookup could change floors.
function neighbourhood(end, tile, bottom) {
	const cells = [], nodes = [];
	for (let x = -HALF; x <= HALF; x++) for (let y = -HALF; y <= HALF; y++) {
		const radius = Math.hypot(x, y) * CELL;
		if (radius > 58) continue; // excludes key zero, reserved for an absent join
		const i = (end.k & 255) - y, j = (end.k >> 8) - x, k = (j & 255) * 256 + (i & 255);
		const t = tile(end.col + (i >> 8), end.row + (j >> 8));
		const id = key(x, y), column = [];
		cells[id] = column;
		for (let e = t.first[k]; e < t.first[k + 1]; e++) {
			const z = t.z[e], flags = t.flags[e], slope = t.slope[e];
			if (!Number.isFinite(z) || Math.abs(z - end.z) > 26 || (flags & UNSAFE) || !(t.ceil[e] - z >= AGENT_HEIGHT) ||
				slope > GENTLE_MAX) continue;
			const single = flags === FLAG.TERRAIN && t.first[k + 1] === t.first[k] + 1;
			// Only an existing walk can cross a rougher terrain triangle.
			// Never put such a cell in the turn search.
			const prefix = t.tslope[e] >= SLOPE.STEEP;
			if (prefix && (!bottom || !single || t.tslope[e] > WALK_MAX)) continue;
			// A join's height must rule out every other walkable floor in
			// this column, including floors outside the search height band.
			let gap = Infinity;
			for (let f = t.first[k]; f < t.first[k + 1]; f++) {
				if (e !== f && !(t.flags[f] & FLAG.BLOCKED)) gap = Math.min(gap, Math.abs(t.z[f] - z));
			}
			// Leave 1.6 yd for the other floor, .01 for the smallest
			// guard and .01 for rounding to 1/64 yd.
			if (!(gap >= 1.62)) continue;
			const guard = gap >= 3.2 ? 0 : Math.min(15, 1 + Math.floor((gap - 1.62) * 10));
			const layer = e - t.first[k];
			if (layer >= MAX_LAYERS) continue;
			const n = { x, y, z, id, layer, radius, slope, guard, ground: !!(flags & FLAG.TERRAIN), t, e, edges: [],
				single, prefix, steps: [], index: nodes.length };
			column[layer] = n;
			nodes.push(n);
		}
	}
	const root = cells[ROOT].find(n => n && n.e === end.entry);
	assert(root && !root.prefix && Math.abs(root.z - end.z) < 1e-5, 'lift landing has no matching walkable entry');
	for (const n of nodes) {
		for (const [d, [di, dj]] of DIRS.entries()) {
			const link = n.t.links[8 * n.e + d];
			if ((link >> 5) !== CLS.WALK || Math.abs(n.y - di) > HALF || Math.abs(n.x - dj) > HALF) continue;
			const m = cells[key(n.x - dj, n.y - di)]?.[link & 31];
			if (!m || Math.abs(n.z - m.z) > 1.6 || m.t.links[8 * m.e + (d ^ 4)] !== n.layer) continue;
			if (!n.prefix && !m.prefix) n.edges[d] = m;
			else if (!(d & 1) && n.single && m.single) n.steps[d] = m;
		}
	}
	// A diagonal must have both two-step walks around the corner as well.
	for (const n of nodes) {
		for (let d = 1; d < 8; d += 2) {
			const a = (d + 1) & 7, b = d - 1, m = n.edges[d];
			if (n.edges[a]?.edges[b] !== m || n.edges[b]?.edges[a] !== m) delete n.edges[d];
		}
		n.missing = Math.max(0, 6 - n.edges.filter(Boolean).length);
	}
	return { root, nodes };
}

// Where a structure meets the ground, leave the structure once, at a
// contact whose ground continues out of the landing area. Lower ramps
// should meet the ground at their sloping foot. Halls can be all indoors.
function transitions(root, nodes, bottom) {
	if (root.ground) return () => true;
	const outside = new Set(nodes.filter(n => n.ground && n.radius >= 46));
	for (const n of outside) for (const m of n.edges) if (m?.ground) outside.add(m);
	const heap = new MinHeap(), exits = new Set();
	root.walk = 0;
	heap.push(0, root.index);
	while (heap.size) {
		const n = nodes[heap.pop()];
		if (heap.top !== n.walk) continue;
		n.edges.forEach((m, d) => {
			if (m.ground) {
				if ((!bottom || n.slope > 0) && outside.has(m)) exits.add(n);
				return;
			}
			const walk = n.walk + (d & 1 ? Math.SQRT2 : 1) * CELL;
			if (walk <= (bottom ? 40 : 60) && walk < (m.walk ?? Infinity)) {
				m.walk = walk;
				heap.push(walk, m.index);
			}
		});
	}
	return (a, b) => a.ground === b.ground || (exits.has(a) && outside.has(b));
}

// Search outwards once. A heading change adds a yard. Between equal walks
// prefer the one away from ledges. Integer costs and a stable tie break
// (north, west, layer, heading) keep the result independent of heap order.
function walks(root, nodes, allowed) {
	const size = 9 * nodes.length, start = 9 * root.index + 8;
	const cost = new Int32Array(size).fill(0x7fffffff), parent = new Int32Array(size).fill(-1);
	const heap = new MinHeap(), order = [];
	cost[start] = 0;
	heap.push(start, start);
	while (heap.size) {
		const s = heap.pop(), n = nodes[Math.floor(s / 9)], dir = s % 9;
		if (heap.top !== cost[s] * size + s) continue;
		if (n.state === undefined) { n.state = s; order.push(n); }
		n.edges.forEach((m, d) => {
			if (!allowed(n, m)) return;
			const next = 9 * m.index + d;
			const step = (d & 1 ? 2946 : 2083) + 125 * (n.missing + m.missing) + (dir === 8 || dir === d ? 0 : 1000);
			const total = cost[s] + step; // thousandths of a yard
			if (total > MAX_WALK || total >= cost[next]) return;
			cost[next] = total;
			parent[next] = s;
			heap.push(total * size + next, next);
		});
	}
	return { order, parent };
}

// Prove a straight stretch for independent endpoint errors up to one yard
// per axis. In 1/24 yd units, cells are 50 wide and the nominal line can
// move 24 either way. Intersect it with each expanded face and corner by
// cross-products. All possible walks through them must agree on the layer.
function chord(a, b, allowed) {
	const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
	const north = b.x > a.x, west = b.y > a.y;
	const moves = [[1, 0, north ? 6 : 2], [0, 1, west ? 4 : 0], [1, 1, north ? (west ? 5 : 7) : (west ? 3 : 1)]];
	const seen = [a], stride = dy + 1;
	for (let x = 0; x <= dx; x++) for (let y = 0; y <= dy; y++) {
		const n = seen[x * stride + y];
		if (!n) continue;
		const t = (x * dx + y * dy) / (dx * dx + dy * dy);
		if (Math.abs(n.z - a.z - t * (b.z - a.z)) > 1.59) return false;
		for (const [i, j, d] of moves) {
			if (x + i > dx || y + j > dy) continue;
			const distance = Math.abs((50 * x + 25 * i) * dy - (50 * y + 25 * j) * dx);
			const half = 25 * ((1 - i) * dy + (1 - j) * dx);
			if (distance > half + 24 * (dx + dy)) continue;
			const m = n.edges[d], k = (x + i) * stride + y + j;
			if (!m || (seen[k] && seen[k] !== m)) return false;
			// The centre line must also use the selected ground contact.
			const crossed = half ? distance < half : distance === 0;
			if (crossed && !allowed(n, m)) return false;
			seen[k] = m;
		}
	}
	return seen[dx * stride + dy] === b;
}

// Row-major north/west offsets from the static landing, each -27..27.
// Each record is 5 bytes: u16le height * 64 + 32768, u16le next turn
// (low 12 bits) and join guard (high 4), then reciprocal steps by DIRS bit.
// Zero means absent, SIDE * SIDE marks an existing approach only. The root
// points to itself. Allowed join error is 1.59 yd, or (guard - 1) / 10 + .01
// for a nonzero guard near another floor.
function page(end, tile, bottom) {
	const { root, nodes } = neighbourhood(end, tile, bottom);
	const allowed = transitions(root, nodes, bottom);
	const { order, parent } = walks(root, nodes, allowed);
	const kept = [];
	// One height per column. Prefer the shortest walk, except where ground
	// at the outside of an approach passes underneath another structure.
	for (const n of order) {
		const other = kept[n.id];
		if (!other || (n.ground && !other.ground && other.walk === undefined)) kept[n.id] = n;
	}
	root.next = root;
	root.hops = root.length = 0;
	for (const n of order) {
		if (kept[n.id] !== n || n === root) continue;
		// Choose a checked turn on this walk that already has a verified
		// suffix. With equal turn counts prefer the original straight run.
		let best = Infinity, straight = true;
		for (let s = n.state; parent[s] >= 0; s = parent[s]) {
			const p = parent[s], m = nodes[Math.floor(p / 9)];
			const turn = p % 9 !== s % 9;
			const penalty = (straight ? 0 : 2) + (turn ? 0 : 1);
			if (turn) straight = false;
			if (!m.next) continue;
			const rank = 4 * m.hops + penalty;
			const length = Math.round(Math.hypot(n.x - m.x, n.y - m.y) * CELL * 1000) + m.length;
			if (rank > best || (rank === best && length >= n.length) || length > MAX_WALK) continue;
			if (!chord(m, n, allowed)) continue;
			best = rank;
			n.next = m;
			n.hops = m.hops + 1;
			n.length = length;
		}
	}
	const data = Buffer.alloc(SIDE * SIDE * 5);
	// Require several starts within 2.6 times their distance to the landing.
	// A narrow hall can offer several on just one bearing.
	const starts = kept.filter(n => n.next && n.radius >= 20 && n.radius <= 54 && n.length <= 2600 * n.radius);
	assert(starts.length >= 3, 'too few checked approaches to the lift landing');
	// On an existing approach, two ordinary steps on open terrain can
	// precede the first join. Keep their masks separate from the search.
	// These cells can prove a prefix but can never start or turn a walk.
	if (bottom && !root.ground) for (let depth = 1; depth <= 2; depth++) {
		for (const n of nodes) {
			if (!n.prefix || n.depth || !n.steps.some(m => depth === 1 ? m.next : m.depth === 1)) continue;
			n.depth = depth;
			kept[n.id] = n;
		}
	}
	for (const n of kept) {
		if (!n?.next && !n?.depth) continue;
		let mask = 0;
		n.edges.forEach((m, d) => { if (m.next) mask |= 1 << d; });
		n.steps.forEach((m, d) => { if (m.next || m.depth) mask |= 1 << d; });
		data.writeUInt16LE(Math.round(n.z * 64) + 32768, 5 * n.id);
		data.writeUInt16LE(n.next ? n.next.id | (n.guard << 12) : SIDE * SIDE, 5 * n.id + 2);
		data[5 * n.id + 4] = mask;
	}
	return zlib.deflateSync(data, { level: 9 });
}

// Read only generated fields, counting every entry so the Lua index is
// exact. Object ids can repeat in different areas on the same continent.
function buildPages(text, lifts, readTile) {
	const entries = [], pages = new Map();
	let map, index;
	for (const line of text.split('\n')) {
		const decl = /^PolestarNavChokepoints\[(\d+)\] = \{$/.exec(line);
		if (decl) { map = +decl[1]; index = 0; }
		if (!line.startsWith('\t{ wx = ')) continue;
		index++;
		if (!line.includes('kind = "lift"')) continue;
		const row = { map, index };
		for (const [, field, str, num] of line.matchAll(/(\w+) = (?:"([^"]*)"|(-?[\d.]+))/g)) row[field] = str ?? Number(num);
		entries.push(row);
	}
	for (const [c, cars] of Object.entries(lifts)) {
		const parts = new Map(), tile = (col, row) => readTile(+c, col, row);
		for (const { id, a, b } of cars) {
			const matches = [a, b].map(end => {
				assert(Number.isInteger(end.k) && end.k >= 0 && end.k < COLUMNS && Number.isFinite(end.z), 'invalid lift landing');
				const { wx, wy } = cellCentre(end.col, end.row, end.k & 255, end.k >> 8);
				const side = end.z < (end === a ? b : a).z ? 'bottom' : 'top';
				const found = entries.filter(r => r.map === +c && r.liftObject === id && r.liftEnd === side &&
					Math.max(Math.abs(r.wx - wx), Math.abs(r.wy - wy), Math.abs(r.z - end.z)) <= .051);
				assert(found.length === 1 && !parts.has(found[0].index), 'unmatched or duplicate lift landing');
				return found[0];
			});
			const [u, v] = matches;
			assert(u.area && u.area === v.area && u.pair === v.index && v.pair === u.index, 'inconsistent lift pair');
			for (const [i, r] of matches.entries()) parts.set(r.index, page(i ? b : a, tile, r.liftEnd === 'bottom'));
		}
		if (parts.size) pages.set(+c, parts);
	}
	assert(entries.length && entries.every(r => pages.get(r.map)?.has(r.index)), 'missing lift landing input');
	return pages;
}

function liftWalks(dir, grid, chokes) {
	assert(dir, 'missing lift grid');
	const json = file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
	const index = json('index.json'), tiles = new Map();
	assert(index.version === VERSION && index.constants.CELL === CELL && index.constants.TILE_CELLS === TILE_CELLS &&
		['product', 'build', 'builtAt', 'version'].every(k => index[k] === grid[k]), 'lift grid differs from the packed grid');
	return buildPages(chokes, json('lifts.json'), (c, col, row) => {
		const file = path.join('tiles', String(c), col + '_' + row + '.nav.gz');
		if (!tiles.has(file)) {
			const t = decodeTile(fs.readFileSync(path.join(dir, file)));
			assert(t.c === c && t.col === col && t.row === row && t.first[COLUMNS] === t.n && t.links && t.tslope, 'invalid lift tile ' + file);
			tiles.set(file, t);
		}
		return tiles.get(file);
	});
}

module.exports = { liftWalks, buildPages };
