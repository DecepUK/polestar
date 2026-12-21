'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ADDONS } = require('./helpers/lua');
const { runRoutes } = require('../tools/lib/nav/eval/run');

// Two points on the approach from Evenshade's Overlook to the northern way out.
// The old first leg went south past the camp, east around the entire ridge, then north.
const gate = [-1979.9, 1348.9, null];
const rim = [-2382, 1282, null];
const overlook = [-2479, 1281, null];
const routes = [
	{ id: 'rim-down', map: 1, from: rim, to: gate },
	{ id: 'overlook-down', map: 1, from: overlook, to: gate },
	{ id: 'gate-up', map: 1, from: gate, to: rim },
];

test('the Valley of Bones has a short descent and a separate walk back up', () => {
	const walks = runRoutes({ navDir: path.join(ADDONS, 'Polestar_Nav'), routes, profile: 'Alliance' });
	for (const [i, route] of routes.entries()) {
		const { ok, pts, reached } = walks[i];
		assert.ok(ok && !reached, route.id);
		assert.deepEqual(pts.at(-1).slice(0, 2), route.to.slice(0, 2));
		const south = Math.min(...pts.map(p => p[0]));
		if (route.id === 'gate-up') {
			assert.ok(south < -2500, 'the climb follows the path around the hillside');
			continue;
		}
		const flat = Math.hypot(route.to[0] - route.from[0], route.to[1] - route.from[1]);
		const yards = pts.slice(1).reduce((d, p, j) => d + Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]), 0);
		assert.ok(south > route.from[0] - 10, 'the first leg heads down instead of back to camp');
		assert.ok(yards < flat * 1.5, `${route.id} took ${yards} yd for a ${flat} yd approach`);
		for (let j = 2; j < pts.length; j++) {
			const [x, y] = pts[j - 2];
			assert.ok(Math.hypot(pts[j][0] - x, pts[j][1] - y) > 0.1, 'no turn back to the same spot on a different floor');
		}
	}
});

test('a Badlands descent does not send the player in a circle to reach the same ledge twice', () => {
	// West towards Searing Gorge. Two layers of the lip share the same height
	// and position. A shortcut from only one of them produced a 4-step loop.
	const is6 = require('../addon/Polestar_Nav/PACK.json').format === 6;
	const trip = is6
		? { id: 'valley-descent', map: 1, level: 47, profile: 'Alliance', from: overlook, to: gate }
		: { id: 'badlands-west', map: 0, level: 47, profile: 'Horde',
			from: [-6606.0475, -2120.735125, 292], to: [-6606.0475, -1870.735125, 244.5] };
	const [walk] = runRoutes({ navDir: path.join(ADDONS, 'Polestar_Nav'), routes: [trip] });
	assert.ok(walk.ok && !walk.reached);
	const visited = new Set();
	for (const point of walk.pts) {
		const key = point.slice(0, 3).join(',');
		assert.ok(!visited.has(key), `repeated ledge at ${key}`);
		visited.add(key);
	}
});

// Check what the client reads, after snapping, pruning and float rounding.
test('every shipped mesh drop has a safe direction, height and landing range', () => {
	const fs = require('node:fs');
	const { inflateSync } = require('node:zlib');
	const nav = path.join(ADDONS, 'Polestar_Nav');
	const pack = JSON.parse(fs.readFileSync(path.join(nav, 'PACK.json')));
	if (pack.format !== 6) return;
	const { overrides } = require('../data/navmesh-overrides.json');
	for (const [map, dir] of [[0, nav + '_EK'], [1, nav + '_Kalimdor'], [2991, path.join(nav, 'Nav')]]) {
		const stats = pack.maps[map].offMesh;
		assert.equal(stats.dryDrops, 0, 'no inferred landings on dry ground');
		assert.equal(stats.waterDrops, 0, 'no inferred landings in water');
		const reviewed = overrides.filter(e => e.map === map && e.kind === 'drop_crowd');
		let drops = 0;
		for (const file of fs.readdirSync(dir).filter(name => name.startsWith(`Nav${map}_`) && name.endsWith('.lua'))) {
			const match = /data\.packed\.offMesh = "([^"]*)"/.exec(fs.readFileSync(path.join(dir, file), 'latin1'));
			if (!match) continue;
			const links = inflateSync(Buffer.from(match[1].replace(/\\(\d{3})/g, (_, n) => String.fromCharCode(Number(n))), 'latin1'));
			assert.equal(links.length % 42, 0);
			for (let i = 0; i < links.length; i += 42) {
				const type = links[i + 36], flags = links[i + 37];
				if (type < 2 || type > 4) continue;
				const dx = links.readFloatLE(i+12) - links.readFloatLE(i+24);
				const dy = links.readFloatLE(i+16) - links.readFloatLE(i+28);
				const fall = links.readFloatLE(i+20) - links.readFloatLE(i+32);
				const cap = type === 2 ? 14.57 : type === 3 ? 50 : (flags & 2) ? 58 : 52;
				const at = `map ${map}, link ${i / 42}`;
				// Hand-set high drops lack the recorded-player allowance.
				// Both ends must match the same reviewed move within the packer's projection limits.
				if (!(flags & 2)) {
					const matches = (offset, [x, y, z]) => Math.hypot(links.readFloatLE(i+offset)-x, links.readFloatLE(i+offset+4)-y) <= 5.01
						&& Math.abs(links.readFloatLE(i+offset+8)-z) <= 3.01;
					assert.ok(type === 4 && reviewed.some(e => matches(12, e.from) && matches(24, e.to)), `${at} lacks a reviewed or recorded drop`);
				}
				assert.equal(flags & 1, 0, at);
				assert.equal(Boolean(flags & 4), fall <= 5, at);
				assert.ok(fall >= 2 && fall <= cap, `${at} falls ${fall} yd`);
				assert.ok(Math.hypot(dx, dy) <= 38, at);
				drops++;
			}
		}
		assert.ok(drops > 0, `map ${map} has no drops`);
	}
});
