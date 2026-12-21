'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ADDONS, runAddon } = require('./helpers/lua');
const { plannerLua, luaLiteral } = require('../tools/lib/travel/route');
const { runRoutes } = require('../tools/lib/nav/eval/run');

// Measure the first walk that the planner actually chose. A crossing can be short
// between its pins and still take a long trip around the ridge to get to its first pin.
function plan(from, target, measured) {
	const walkLegs = measured && [{ start: true, c: from.c, tx: measured.to[0], ty: measured.to[1], yards: measured.yards }];
	const params = { ...from, target, faction: 1, level: 50, speed: 7, known: {}, walkLegs };
	const [legs] = runAddon({ script: plannerLua() + `
		local route = ns.Nav.PlanRoute(${luaLiteral(params)})
		local legs = {}
		for _, leg in ipairs(route or {}) do
			legs[#legs + 1] = { via = leg.crossing or leg.kind, to = { leg.to.wx, leg.to.wy, leg.to.z } }
		end
		emit(legs)` }).emitted;
	return legs;
}

function checkApproaches(trips, crossing) {
	const routes = trips.map(([from, to]) => {
		const id = `${from.label} to ${to.label}`;
		const legs = plan(from, to);
		assert.deepEqual(legs.map(l => l.via), ['walk', crossing, 'walk'], id);
		const [x, y, z = null] = legs[0].to;
		return { id, map: from.c, from: [from.wx, from.wy, from.z ?? null], to: [x, y, z] };
	});
	const walks = runRoutes({ navDir: path.join(ADDONS, 'Polestar_Nav'), profile: 'Alliance', routes });
	assert.equal(walks.length, routes.length);
	for (const [i, route] of routes.entries()) {
		const walk = walks[i];
		assert.equal(walk.id, route.id);
		assert.ok(walk.ok && !walk.reached, `${route.id} failed to reach the crossing`);
		assert.deepEqual(walk.pts.at(-1).slice(0, 2), route.to.slice(0, 2), route.id);
		const direct = Math.hypot(route.from[0] - route.to[0], route.from[1] - route.to[1]);
		assert.ok(walk.yards > 0 && walk.yards < 2 * direct, `${route.id} approached the pass in ${walk.yards} yd for ${direct.toFixed(1)} yd straight`);
		const [from, to] = trips[i];
		const again = plan(from, to, { to: route.to, yards: walk.yards });
		assert.deepEqual(again.map(l => l.via), ['walk', crossing, 'walk'], `${route.id} after measuring`);
	}
}

test('Nethergarde and the Swamp of Sorrows use reachable approaches to the road pass both ways (#6326)', () => {
	// Taxi node 45 and the Alliance guide spots for Watcher Biggs and Jarquia.
	// The eastern trip used to send the player 1,542 yd to a pin only 299 yd away.
	const keep = { c: 0, map: 1419, wx: -11112.2, wy: -3435.7, label: 'Nethergarde' };
	// The road west of the keep is already close to the pass. Routing east
	// from here used to send the player south around the entire ridge first.
	const road = { c: 0, map: 1419, wx: -10920.8, wy: -3091.1, label: 'Road west of Nethergarde' };
	const west = { c: 0, map: 1435, wx: -10536.19, wy: -2831.68, z: 21.9, label: 'Watcher Biggs' };
	const east = { c: 0, map: 1435, wx: -10416, wy: -4381.336, z: 4.1, label: 'Jarquia' };
	checkApproaches([[keep, west], [west, keep], [keep, east], [east, keep], [road, east], [east, road]], 'carbonite-blasted-lands--swamp-of-sorrows');
});
