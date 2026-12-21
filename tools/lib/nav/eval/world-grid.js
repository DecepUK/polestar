'use strict';

// Temporary, seekable columns for the offline movement test. These come
// from the detailed grid, independently of the addon's smaller map.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cellOf, decodeTile, TILE_CELLS } = require('../grid/format');

const COLUMNS = TILE_CELLS ** 2;

function encode(t) {
	assert(t.links && t.links.length === t.n * 8 && t.first[COLUMNS] === t.n, 'incomplete links');
	const start = 4 * (COLUMNS + 1);
	const data = Buffer.alloc(start + 13 * t.n);
	for (let k = 0; k <= COLUMNS; k++) data.writeUInt32LE(start + 13 * t.first[k], k * 4);
	for (let i = 0; i < t.n; i++) {
		const p = start + i * 13;
		assert(Number.isFinite(t.z[i]), 'non-finite grid height');
		data.writeInt32LE(Math.round(t.z[i] * 10000), p);
		data[p + 4] = t.flags[i];
		data.set(t.links.subarray(i * 8, i * 8 + 8), p + 5);
	}
	return data;
}

// Short local tests only. A detour beyond the loaded tiles is reported
// separately. Never silently substitute the coarse map outside the sample.
function needed(rows) {
	const tiles = new Map();
	for (const { c, from, to } of rows) {
		const a = cellOf(Math.max(from.x, to.x) + 64, Math.max(from.y, to.y) + 64);
		const b = cellOf(Math.min(from.x, to.x) - 64, Math.min(from.y, to.y) - 64);
		assert(b.col - a.col <= 3 && b.row - a.row <= 3, 'detailed motion needs a local walk');
		for (let col = a.col; col <= b.col; col++) {
			for (let row = a.row; row <= b.row; row++) {
				tiles.set([c, col, row].join('_'), { c, col, row });
			}
		}
	}
	return tiles;
}

function source(grid) {
	const pack = require('../../../../addon/Polestar_Nav/PACK.json');
	const bytes = fs.readFileSync(path.join(grid, 'index.json'));
	assert.equal(createHash('sha256').update(bytes).digest('hex'), pack.repack.inputs['grid/index.json'], 'grid differs from walking map');
	const index = JSON.parse(bytes);
	const listed = Object.fromEntries(Object.entries(index.continents).map(([id, m]) => [id, new Set(m.tiles)]));
	return (rows, run) => {
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-movement-'));
		try {
			for (const [file, { c, col, row }] of needed(rows)) {
				const key = col + '_' + row;
				if (!listed[c]?.has(key)) continue;
				const t = decodeTile(fs.readFileSync(path.join(grid, 'tiles', String(c), key + '.nav.gz')));
				assert(t.c === c && t.col === col && t.row === row, 'mismatched grid tile');
				fs.writeFileSync(path.join(folder, file), encode(t));
			}
			return run(folder);
		} finally {
			fs.rmSync(folder, { recursive: true, force: true });
		}
	};
}

module.exports = { encode, needed, source };
