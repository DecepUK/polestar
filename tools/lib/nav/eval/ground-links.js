'use strict';

// A terrain witness for the offline walking checks. The two directions
// must agree on the same pair of dry layers, including at a tile edge.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const {
	AGENT_HEIGHT,
	CELL,
	TILE_CELLS: N,
	FLAG,
	CLS,
	LINK_SLOPE,
	NO_LINK,
	WALK_MAX,
	STEP,
	JUMP,
	decodeTile,
} = require('../grid/format');
const pack = require('../../../../addon/Polestar_Nav/PACK.json');

const ordinary = (b) => b !== NO_LINK && (b >> 5 === CLS.WALK || b >> 5 === LINK_SLOPE);
const length = (d) => CELL * (d & 1 ? Math.SQRT2 : 1);
// The largest ordinary rise is bounded by the walk gradient or a model stair.
const RISE = [0, 1].map((d) => Math.max(STEP + JUMP, length(d) * Math.tan((WALK_MAX * Math.PI) / 180)));

function dry(t, k, u) {
	if (t.flags[u] & (FLAG.BLOCKED | FLAG.SWIM | FLAG.OCEAN | FLAG.STEEP)) return false;
	if (!Number.isFinite(t.z[u]) || t.slope[u] > WALK_MAX || (t.tslope && t.tslope[u] > WALK_MAX)) return false;
	for (let v = u + 1; v < t.first[k + 1]; v++) if (t.flags[v] & FLAG.SWIM && t.z[v] > t.z[u]) return false;
	return true;
}

// The source is already dry. Check the target layer before looking up its
// opposite direction. A link to a different floor in the same column fails.
function step(a, k, u, d, b, q) {
	const code = a.links[8 * u + d];
	if (!ordinary(code)) return -1;
	const v = b.first[q] + (code & 31);
	if (v >= b.first[q + 1] || !dry(b, q, v)) return -1;
	const back = b.links[8 * v + (d ^ 4)];
	if (!ordinary(back) || a.first[k] + (back & 31) !== u) return -1;
	if (Math.abs(a.z[u] - b.z[v]) > RISE[d & 1]) return -1;
	return Math.min(a.ceil[u], b.ceil[v]) - Math.max(a.z[u], b.z[v]) >= AGENT_HEIGHT ? v : -1;
}

function single(t, k) {
	let count = 0;
	for (let u = t.first[k]; u < t.first[k + 1]; u++) if (!(t.flags[u] & FLAG.BLOCKED)) count++;
	return count === 1;
}

function openGrid(grid) {
	if (!grid) throw new Error('Pass --grid DIR with a detailed grid');
	const bytes = fs.readFileSync(path.join(grid, 'index.json'));
	const hash = createHash('sha256').update(bytes).digest('hex');
	if (hash !== pack.repack.inputs['grid/index.json']) throw new Error('Grid differs from walking map');
	const index = JSON.parse(bytes);
	if (index.build !== pack.grid.build || index.constants.CELL !== CELL || index.constants.TILE_CELLS !== N) {
		throw new Error('Unexpected grid build or scale');
	}
	function load(c, key) {
		try {
			return decodeTile(fs.readFileSync(path.join(grid, 'tiles', String(c), key + '.nav.gz')));
		} catch (e) {
			if (e.code === 'ENOENT') return null;
			throw e;
		}
	}
	return { index, load };
}

module.exports = { dry, step, single, ordinary, length, openGrid };
