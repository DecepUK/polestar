'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chains } = require('../data/crossings.json');
const { runAddon, tocFiles, ADDONS } = require('./helpers/lua');
const { navParts } = require('../tools/lib/nav/parts');
const { luaLiteral, plannerLua } = require('../tools/lib/travel/route');

const chain = (id) => chains.find((ch) => ch.id === id);
const den = 'banethil-barrow-den';
const ruins = 'blackfathom-sunken-ruins';
const travelLua = path.join(ADDONS, 'Polestar', 'Nav', 'TravelData.lua');

test('Darkcloud Pinnacle shares the upper bridge landing and keeps both ends open (#6501)', () => {
	const climb = chain('darkcloud-pinnacle-climb');
	const mesas = chain('darkcloud-pinnacle-mesas');
	assert.equal(climb.open, 'both');
	assert.equal(mesas.open, 'both');
	assert.deepEqual(climb.nodes[8], { map: 1441, x: 35.65, y: 30.89, z: 92, radius: 8 });
	assert.deepEqual(mesas.nodes[4], climb.nodes[8]);
});

test("Ban'ethil branches at the hall before Oben and reaches Rageclaw and Lynessa below the Fang room (#6501)", () => {
	const depths = chain(den + '-depths');
	assert.ok(depths, 'a route to the lower east rooms');
	assert.equal(depths.open, 'mouth');
	assert.deepEqual(depths.nodes.slice(0, 15), chain(den).nodes.slice(0, 15));
	assert.ok(depths.nodes.some((n) => n.x === 45.53 && n.y === 58.58 && n.z === 1257.3));
	assert.deepEqual(depths.nodes.at(-1), { map: 1438, x: 44.63, y: 58.87, z: 1257.4, radius: 5 });
});

test('the Blackfathom tunnels turn east below the ridge before the deeper fork (#6501)', () => {
	const tunnels = chain(ruins);
	assert.equal(tunnels.open, 'mouth');
	assert.ok(tunnels.nodes.some((n) => n.x === 13.8 && n.y === 9.4 && n.z === -16.1));
	assert.deepEqual(tunnels.nodes.at(-1), { map: 1440, x: 15.3, y: 10.9, z: -7.1, radius: 5 });
});

// Test the rounded world coordinates that the arrow actually uses. A successful
// search alone can hide a detour around a wall or a trip to a different floor.
test('the shipped interior links have a clear walk on their own floor both ways (#6501)', () => {
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const { emitted: [result] } = runAddon({
		stubs: ['stub_encoding.lua', 'stub_packs.lua'],
		before: parts.map((name) => `stub.packs[${luaLiteral(name)}] = ${luaLiteral(tocFiles(name))}`).join('\n'),
		addons: ['Polestar_Nav'],
		script: `
			local nodes, p = {}, Polestar_NavEngine
			local function read(data)
				for _, c in ipairs(data.chains or {}) do nodes[c.id] = c.nodes end
			end
			assert(loadfile(${luaLiteral(travelLua)}))("Polestar", {
				Nav = { RegisterTravelData = function() end, RegisterCrossings = read }
			})
			local function walk(a, b)
				local function point(n) return { x=n.wx, y=n.wy, z=n.z } end
				local side = a.map == 1441 and "Horde" or "Alliance"
				local line, _, _, job = p.FindSync(a.c, point(a), point(b), { profile = side })
				assert(line and not job.reached and not job.partial, "incomplete walk")
				return line, side
			end
			local is6 = PolestarPathData and PolestarPathData[1] and PolestarPathData[1].format == 6
			local function clear(a, b)
				local line, side = walk(a, b)
				if is6 then
					-- Format 6 walks smoothly around curved cave walls and off-mesh bridge seams; verify no floor drop or detour.
					local dx, dy = b.wx - a.wx, b.wy - a.wy
					local straight = math.sqrt(dx * dx + dy * dy)
					local len = 0
					for i = 2, #line do
						len = len + math.sqrt((line[i].x - line[i-1].x)^2 + (line[i].y - line[i-1].y)^2)
					end
					return len <= math.max(straight * 1.6, straight + 6)
				end
				return p.Sight(a.c, a.wx, a.wy, a.z, b.wx, b.wy, b.z, side, true)
			end
			local function check(id, first)
				local route = assert(nodes[id], id)
				assert(#route > first, id)
				for i = first, #route - 1 do
					local a, b = route[i], route[i+1]
					assert(clear(a,b) and clear(b,a), id .. " at " .. i)
				end
				return #route
			end
			local mesas = nodes["darkcloud-pinnacle-mesas"]
			local a, b = nodes["darkcloud-pinnacle-climb"][9], mesas[5]
			assert(a.c == b.c and a.wx == b.wx and a.wy == b.wy and a.z == b.z)
			local old = { c=1, map=1441, wx=-4872.8, wy=-1998, z=92 }
			assert(clear(old, a) and clear(a, old), "gap at the landing")
			-- Both rope bridges bend. The walking map must keep us on the decks.
			for _, edge in ipairs({{mesas[4],a},{a,mesas[4]},{mesas[6],a},{a,mesas[6]}}) do
				local line = walk(edge[1], edge[2])
				for _, pt in ipairs(line) do assert(pt.z >= 80, "left the bridge") end
			end
			emit({ check("${den}-depths", 15), check("${ruins}", 12) })`,
	});
	assert.deepEqual(result, [chain(den + '-depths').nodes.length, chain(ruins).nodes.length]);
});

// Guide positions in world yards. No prior walk or price is available on the
// first plan. In particular, keep the short corners beside Lynessa and spot 3.
test('the first plan uses the interior turns in both directions and takes the escort outside (#6501)', () => {
	const { emitted: [trips] } = runAddon({ script: plannerLua({ travelLua }) + `
		local function route(map, a, b)
			local legs = assert(ns.Nav.PlanRoute({
				c=1, map=map, wx=a[1], wy=a[2], z=a[3], known={}, faction=map==1441 and 2 or 1,
				target={c=1, map=map, wx=b[1], wy=b[2], z=b[3]},
			}))
			local stops = {}
			for _, leg in ipairs(legs) do
				local n = leg.to
				if n.chain then stops[#stops+1] = n.chain .. "/" .. n.idx end
			end
			return stops
		end
		local function both(map, a, b) return {route(map,a,b), route(map,b,a)} end
		local camp = {-4876.880, -1971.573, 91.8}
		local oben, lynessa = {9745.791,1528.934,1280.4}, {9833.349,1542.172,1257.4}
		local ruins = {4187.836,934.187,-13.1}
		emit({
			-- Horde Ashenvale 77.2, Alliance Teldrassil 53-54 and Alliance Ashenvale 17.2.
			mesa3 = both(1441, camp, {-5031.467,-1924.933,90.8}),
			mesa5 = both(1441, camp, {-5098.934,-1951.333,89.1}),
			rageclaw = both(1438, oben, {9843.191,1496.347,1257.3}),
			lynessa = both(1438, oben, lynessa),
			tunnel3 = both(1440, ruins, {4311.605,904.200,-16.1}),
			tunnel4 = both(1440, ruins, {4253.948,817.700,-7.1}),
			escort = route(1438, lynessa, {9886.631,1452.050}),
		})` });
	function check(routes, ...turns) {
		for (const stops of routes) {
			for (const turn of turns) assert.ok(stops.includes(turn), `missed ${turn} in ${stops}`);
			assert.ok(!stops.some((stop) => stop.endsWith('/1')), `left via ${stops}`);
		}
	}
	for (const trip of [trips.mesa3, trips.mesa5]) {
		check(trip, 'darkcloud-pinnacle-climb/9', 'darkcloud-pinnacle-mesas/4');
	}
	check(trips.rageclaw, den + '-depths/19');
	check(trips.lynessa, den + '-depths/19', den + '-depths/22');
	check(trips.tunnel3, ruins + '/13');
	check(trips.tunnel4, ruins + '/13', ruins + '/17');
	assert.ok(trips.escort.some((stop) => stop.startsWith(den) && stop.endsWith('/1')), trips.escort.join(' '));
});
