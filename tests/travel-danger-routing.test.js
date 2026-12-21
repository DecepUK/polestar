'use strict';
// Travel danger routing, scheduled transport transfer friction / future-wait
// blending, zonelevels rank:0 + Riverglades danger floor, and FlightHint level
// filtering.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { zoneLevels, emitLua, DANGER_FLOORS } = require('../tools/lib/maps/zonelevels');

const NAV_ADDONS = [
	{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] },
	'Polestar_Nav',
	'Polestar_Nav_EK',
	'Polestar_Nav_Kalimdor',
];

const REAL_PLANNER_PRELUDE = `
Polestar.Maps = {}
assert(loadfile("addon/Polestar/Maps/WorldMap.lua"))("Polestar", Polestar)
assert(loadfile("addon/Polestar/Maps/ZoneLevels.lua"))("Polestar", Polestar)
local N = Polestar.Nav
N.Path = assert(_G.Polestar_NavEngine, "Polestar_Nav must load before planning")
local T = N.travel
local M = Polestar.Maps
local D = N.danger
assert(D.ZoneAt(0, -7923, -4783) == 2548, "Polestar_Nav_EK zone map must resolve Riverglades (2548)")
local TD = N.GetTravelData()

local taxiById = {}
for _, n in ipairs(TD.taxi) do taxiById[n.id] = n end

local innByName = {}
for _, inn in ipairs(TD.inns) do
	for _, nm in ipairs(inn.names or {}) do innByName[nm] = inn end
end

local function set(ids)
	local t = {}
	for _, id in ipairs(ids) do t[id] = true end
	return t
end

local H36 = set({ 10, 11, 13, 17, 18, 20, 56, 22, 23, 25, 29, 30, 38, 55, 58, 61, 77, 80 })
local H36_NO_HF = set({ 10, 11, 13, 18, 20, 56, 22, 23, 25, 29, 30, 38, 55, 58, 61, 77, 80 })
local H48 = set({ 10, 11, 13, 17, 18, 20, 21, 56, 76, 22, 23, 25, 29, 30, 38, 40, 42, 44, 55, 58, 61, 77, 80 })
local A20 = set({ 2, 4, 5, 6, 8, 26, 27 })
local A36 = set({ 2, 4, 5, 6, 7, 8, 12, 14, 16, 19, 26, 27, 28, 32, 33, 37 })

local function shortDeparture(tr, side)
	return 15, side == "a" and tr.ab or tr.ba
end

local function plan(opts)
	local danger = opts.level and D.Table(opts.level, opts.map, opts.target.map) or nil
	local p = {
		c = opts.c, wx = opts.wx, wy = opts.wy, map = opts.map,
		target = opts.target,
		faction = opts.faction,
		level = opts.level,
		speed = opts.speed,
		known = opts.known,
		seen = opts.seen or { [0] = true, [1] = true },
		hearth = opts.hearth,
		hearthName = opts.hearthName,
		departure = opts.shortDep and shortDeparture or nil,
		walkDanger = danger and function(c, x1, y1, x2, y2, road)
			return D.Along(danger, c, x1, y1, x2, y2, road)
		end or nil,
	}
	local legs = N.PlanRoute(p)
	local out = {}
	for _, l in ipairs(legs or {}) do
		local stops = {}
		if l.stops then
			for _, s in ipairs(l.stops) do stops[#stops + 1] = s.id end
		end
		out[#out + 1] = {
			kind = l.kind,
			label = l.label,
			seconds = l.seconds,
			crossing = l.crossing,
			side = l.side,
			transport = l.transport and l.transport.id or nil,
			stops = #stops > 0 and stops or nil,
			fromMap = l.from and l.from.map or nil,
			toMap = l.to and l.to.map or nil,
		}
	end
	return out, legs, p
end
`;

function runReal(script) {
	return runAddon({
		addons: NAV_ADDONS,
		stubs: ['stub_nav.lua', 'stub_encoding.lua'],
		login: true,
		script: REAL_PLANNER_PRELUDE + '\n' + script,
	}).emitted[0];
}

function crossesZone(legs, zoneName) {
	return legs.some((l) => (l.label && l.label.includes(zoneName)) || (l.crossing && l.crossing.includes(zoneName.toLowerCase())));
}

test('Riverglades danger floor (41) and Shen\'dralas (2652) protect low-level routes while preserving #1972 Deadwind Pass', () => {
	const out = runReal(`
		local TM, KARGATH, STONARD = taxiById[13], taxiById[21], taxiById[56]
		local LAKESHIRE, DARKSHIRE = taxiById[5], taxiById[12]

		local rgMin, rgMax, rgDanger = M.GetZoneLevels(2548)
		local shMin, shMax, shDanger = M.GetZoneLevels(2652)

		local badlandsSE = { c = 0, wx = -7100, wy = -3600, map = 1418, label = "Badlands SE" }
		local badlandsStonardStart = { c = 0, wx = -7300, wy = -3400, map = 1418 }
		local watcherBiggs = { c = 0, wx = -10535.3, wy = -2835.3, map = 1435, label = "Watcher Biggs" }

		-- 1. L36 Horde Tarren Mill -> Badlands SE (no Hammerfall FP, shortDep): overland north, not UC/Grom'gol/Riverglades
		local tmBadlands = plan({
			c = TM.c, wx = TM.wx, wy = TM.wy, map = TM.map,
			target = badlandsSE, faction = 2, level = 36, known = H36_NO_HF, shortDep = true,
		})

		-- 2. L36 Horde Tarren Mill -> Kargath (HS = Grom'gol Base Camp): fly Hammerfall, never hearth Grom'gol + walk Riverglades
		local tmKargathHS = plan({
			c = TM.c, wx = TM.wx, wy = TM.wy, map = TM.map,
			target = { c = KARGATH.c, wx = KARGATH.wx, wy = KARGATH.wy, map = KARGATH.map, label = "Kargath" },
			faction = 2, level = 36, known = H36,
			hearth = innByName["Grom'gol Base Camp"], hearthName = "Grom'gol Base Camp",
		})

		-- 3. L36 Horde Badlands SE -> Stonard (neither Kargath nor Rog'mar known): learn Kargath inside Badlands, not Rog'mar in Riverglades
		local badlandsStonard = plan({
			c = badlandsStonardStart.c, wx = badlandsStonardStart.wx, wy = badlandsStonardStart.wy, map = badlandsStonardStart.map,
			target = { c = STONARD.c, wx = STONARD.wx, wy = STONARD.wy, map = STONARD.map, label = "Stonard" },
			faction = 2, level = 36, known = H36,
		})

		-- 4. L36 Alliance Lakeshire -> Badlands SE: fly Thelsamar -> Loch Modan -> Badlands, not Redridge -> Riverglades
		local lakeshireBadlands = plan({
			c = LAKESHIRE.c, wx = LAKESHIRE.wx, wy = LAKESHIRE.wy, map = LAKESHIRE.map,
			target = badlandsSE, faction = 1, level = 36, known = A36,
		})

		-- 5. #1972 regression guard: L37 Alliance Darkshire -> Watcher Biggs still walks through Deadwind Pass
		local darkshireBiggs = plan({
			c = DARKSHIRE.c, wx = DARKSHIRE.wx, wy = DARKSHIRE.wy, map = DARKSHIRE.map,
			target = watcherBiggs, faction = 1, level = 37,
			known = set({ 2, 4, 5, 6, 12 }),
		})

		emit({
			rg = { rgMin, rgMax, rgDanger },
			rgMult = { l36 = D.Mult(36, 2548), l37 = D.Mult(37, 2548), l38 = D.Mult(38, 2548) },
			sh = { shMin, shMax, shDanger },
			shMult = { l25 = D.Mult(25, 2652), l35 = D.Mult(35, 2652), l36 = D.Mult(36, 2652) },
			tmBadlands = tmBadlands,
			tmKargathHS = tmKargathHS,
			badlandsStonard = badlandsStonard,
			lakeshireBadlands = lakeshireBadlands,
			darkshireBiggs = darkshireBiggs,
		})
	`);

	// Riverglades range & danger floor 41
	assert.equal(out.rg[2], 41, `Riverglades danger floor should be 41: ${JSON.stringify(out.rg)}`);
	assert.deepEqual(out.rgMult, { l36: 3, l37: 3, l38: 1 });

	// Shen'dralas (2652) registered in ZoneLevels.lua
	assert.equal(out.sh[0], 39, `Shen'dralas min level should be 39: ${JSON.stringify(out.sh)}`);
	assert.equal(out.sh[1], 60, `Shen'dralas max level should be 60: ${JSON.stringify(out.sh)}`);
	assert.deepEqual(out.shMult, { l25: 20, l35: 3, l36: 1 });

	// 1. L36 Horde TM -> Badlands SE walks overland north (Arathi -> Wetlands -> Loch Modan -> Badlands)
	assert.ok(!out.tmBadlands.some((l) => l.kind === 'zeppelin' || l.kind === 'fly'), `expected clean overland walk, got ${JSON.stringify(out.tmBadlands)}`);
	assert.ok(!crossesZone(out.tmBadlands, 'Riverglades'), `must not cross Riverglades: ${JSON.stringify(out.tmBadlands)}`);
	assert.ok(crossesZone(out.tmBadlands, 'Arathi'), `expected overland route through Arathi: ${JSON.stringify(out.tmBadlands)}`);

	// 2. L36 Horde TM -> Kargath with HS=Grom'gol flies Hammerfall instead of hearthing into Riverglades
	assert.ok(!out.tmKargathHS.some((l) => l.kind === 'hearth'), `must not burn Grom'gol hearth into Riverglades: ${JSON.stringify(out.tmKargathHS)}`);
	assert.ok(!crossesZone(out.tmKargathHS, 'Riverglades'), `must not cross Riverglades: ${JSON.stringify(out.tmKargathHS)}`);
	assert.ok(out.tmKargathHS.some((l) => l.kind === 'fly' && l.stops && l.stops.includes(17)), `expected flight to Hammerfall (17): ${JSON.stringify(out.tmKargathHS)}`);

	// 3. L36 Horde Badlands SE -> Stonard learns Kargath (21), not Rog'mar (3203)
	const flyLeg = out.badlandsStonard.find((l) => l.kind === 'fly');
	assert.ok(flyLeg, `expected a flight leg to Stonard: ${JSON.stringify(out.badlandsStonard)}`);
	assert.equal(flyLeg.stops[0], 21, `expected learn+fly from Kargath (21), not Rog'mar (3203): ${JSON.stringify(flyLeg)}`);
	assert.ok(!crossesZone(out.badlandsStonard, 'Riverglades'), `must not enter Riverglades: ${JSON.stringify(out.badlandsStonard)}`);

	// 4. L36 Alliance Lakeshire -> Badlands SE flies to Thelsamar (8) instead of walking Riverglades
	assert.ok(!crossesZone(out.lakeshireBadlands, 'Riverglades'), `must not cross Riverglades: ${JSON.stringify(out.lakeshireBadlands)}`);
	assert.ok(out.lakeshireBadlands.some((l) => l.kind === 'fly' && l.stops && l.stops.includes(8)), `expected flight to Thelsamar (8): ${JSON.stringify(out.lakeshireBadlands)}`);

	// 5. #1972 regression guard: Darkshire -> Watcher Biggs continues walking through Deadwind Pass
	assert.ok(!out.darkshireBiggs.some((l) => l.kind === 'fly'), `#1972 must walk Deadwind Pass, not fly: ${JSON.stringify(out.darkshireBiggs)}`);
	assert.ok(crossesZone(out.darkshireBiggs, 'Deadwind'), `#1972 must cross Deadwind Pass: ${JSON.stringify(out.darkshireBiggs)}`);
});

test('multi-hop transfer friction and future-wait blending prevent fragile transport chains while preserving ETA and good routes', () => {
	const out = runReal(`
		local IF, MH, SW = taxiById[6], taxiById[7], taxiById[2]
		local KARGATH, TM, GROMGOL = taxiById[21], taxiById[13], taxiById[20]
		local bulwark = { c = 0, wx = 1761, wy = -723, map = 1422, label = "Bulwark" }
		local badlandsSE = { c = 0, wx = -7100, wy = -3600, map = 1418, label = "Badlands SE" }

		-- 1. L20 Alliance Ironforge -> Menethil (shortDep, no Stormwind FP so Tram stays eligible):
		--    fly Thelsamar -> Walk Wetlands, not Tram -> SW -> Boat Auberdine -> Boat Menethil
		local A20_NO_SW = set({ 4, 5, 6, 8, 26, 27 })
		local ifMenethil = plan({
			c = IF.c, wx = IF.wx, wy = IF.wy, map = IF.map,
			target = { c = MH.c, wx = MH.wx, wy = MH.wy, map = MH.map, label = "Menethil" },
			faction = 1, level = 20, known = A20_NO_SW, shortDep = true,
		})

		-- 2. L48 Horde Kargath -> WPL Bulwark (shortDep, mounted 11.2 and unmounted 7): fly north (Tarren Mill or UC), not south to Grom'gol -> Zep UC
		local kargathWplMounted = plan({
			c = KARGATH.c, wx = KARGATH.wx, wy = KARGATH.wy, map = KARGATH.map,
			target = bulwark, faction = 2, level = 48, speed = 11.2, known = H48, shortDep = true,
		})
		local kargathWplFoot = plan({
			c = KARGATH.c, wx = KARGATH.wx, wy = KARGATH.wy, map = KARGATH.map,
			target = bulwark, faction = 2, level = 48, speed = 7, known = H48, shortDep = true,
		})

		-- 3. L38 Horde TM -> Badlands SE (no Hammerfall, shortDep): above Riverglades danger, still avoids fragile 3-hop UC -> Zep Grom'gol -> Stonard bounce
		local tmBadlands38 = plan({
			c = TM.c, wx = TM.wx, wy = TM.wy, map = TM.map,
			target = badlandsSE, faction = 2, level = 38, known = H36_NO_HF, shortDep = true,
		})

		-- 4. Good routes preserved + exact ETA check on tram, zeppelin, and boats
		--    (#6579 skips Deeprun Tram when both Stormwind and Ironforge flight paths are known,
		--    so swIfShort omits Ironforge to exercise direct Tram routing + ETA preservation.)
		local A36_NO_IF = set({ 2, 4, 5, 7, 8, 12, 14, 16, 19, 26, 27, 28, 32, 33, 37 })
		local swIfShort = plan({
			c = SW.c, wx = SW.wx, wy = SW.wy, map = SW.map,
			target = { c = IF.c, wx = IF.wx, wy = IF.wy, map = IF.map, label = "Ironforge" },
			faction = 1, level = 36, known = A36_NO_IF, shortDep = true,
		})
		local swIfAvg = plan({
			c = SW.c, wx = SW.wx, wy = SW.wy, map = SW.map,
			target = { c = IF.c, wx = IF.wx, wy = IF.wy, map = IF.map, label = "Ironforge" },
			faction = 1, level = 36, known = A36, shortDep = false,
		})
		local tmGromgolShort = plan({
			c = TM.c, wx = TM.wx, wy = TM.wy, map = TM.map,
			target = { c = GROMGOL.c, wx = GROMGOL.wx, wy = GROMGOL.wy, map = GROMGOL.map, label = "Grom'gol" },
			faction = 2, level = 26, known = H36, shortDep = true,
		})
		local swMenethilShort = plan({
			c = SW.c, wx = SW.wx, wy = SW.wy, map = SW.map,
			target = { c = MH.c, wx = MH.wx, wy = MH.wy, map = MH.map, label = "Menethil" },
			faction = 1, level = 20, known = A20, shortDep = true,
		})

		-- Expected exact ride durations from TravelData for ETA preservation verification
		local rides = {}
		for _, tr in ipairs(TD.transports) do
			rides[tr.id] = { ab = tr.ab, ba = tr.ba }
		end

		emit({
			ifMenethil = ifMenethil,
			kargathWplMounted = kargathWplMounted,
			kargathWplFoot = kargathWplFoot,
			tmBadlands38 = tmBadlands38,
			swIfShort = swIfShort,
			swIfAvg = swIfAvg,
			tmGromgolShort = tmGromgolShort,
			swMenethilShort = swMenethilShort,
			rides = rides,
		})
	`);

	// 1. IF -> Menethil flies to Thelsamar (8) and walks Wetlands, no Tram/Boat bounce
	assert.ok(!out.ifMenethil.some((l) => l.kind === 'tram' || l.kind === 'boat'), `must not bounce via Tram/Boats: ${JSON.stringify(out.ifMenethil)}`);
	assert.ok(out.ifMenethil.some((l) => l.kind === 'fly' && l.stops && l.stops.includes(8)), `expected flight to Thelsamar (8): ${JSON.stringify(out.ifMenethil)}`);

	// 2. Kargath -> Bulwark flies north (Tarren Mill 13 or Undercity 11), never south to Grom'gol (20) + zeppelin
	for (const [label, legs] of [['mounted', out.kargathWplMounted], ['on foot', out.kargathWplFoot]]) {
		assert.ok(!legs.some((l) => l.kind === 'zeppelin'), `${label}: must not bounce via Grom'gol zeppelin: ${JSON.stringify(legs)}`);
		const fly = legs.find((l) => l.kind === 'fly');
		assert.ok(fly && (fly.stops.includes(13) || fly.stops.includes(11)), `${label}: expected northward flight to Tarren Mill or Undercity: ${JSON.stringify(legs)}`);
	}

	// 3. L38 TM -> Badlands SE walks overland instead of 3-hop bounce
	assert.ok(!out.tmBadlands38.some((l) => l.kind === 'zeppelin'), `must not bounce via zeppelin: ${JSON.stringify(out.tmBadlands38)}`);

	// 4. Good routes preserved
	const tramLeg = out.swIfShort.find((l) => l.kind === 'tram');
	assert.ok(tramLeg, `SW -> IF without IF flight path (shortDep) should take Tram: ${JSON.stringify(out.swIfShort)}`);
	assert.equal(tramLeg.seconds, 15 + out.rides['tram-stormwind-ironforge'].ab, 'tram leg ETA must stay exact wait + ride');
	assert.ok(out.swIfAvg.some((l) => l.kind === 'fly'), `SW -> IF with both city flight paths should fly: ${JSON.stringify(out.swIfAvg)}`);

	// 5. ETA preservation: zeppelin & boat legs carry exact wait (15) + ride, with zero cost-penalty leakage
	const zepLeg = out.tmGromgolShort.find((l) => l.kind === 'zeppelin');
	assert.ok(zepLeg, `TM -> Grom'gol should take zeppelin: ${JSON.stringify(out.tmGromgolShort)}`);
	assert.equal(zepLeg.seconds, 15 + out.rides['zeppelin-undercity-gromgol'].ab, 'zeppelin leg ETA must stay exact wait + ride');

	const boatLegs = out.swMenethilShort.filter((l) => l.kind === 'boat');
	assert.equal(boatLegs.length, 2, `SW -> Menethil should still take both boats: ${JSON.stringify(out.swMenethilShort)}`);
	assert.equal(boatLegs[0].seconds, 15 + out.rides['boat-stormwind-auberdine'].ab, 'first boat ETA must stay exact wait + ride');
	assert.equal(boatLegs[1].seconds, 15 + out.rides['boat-menethil-auberdine'].ba, 'second boat ETA must stay exact wait + ride');
});

test('single-hop direct transports keep existing Hearthstone cooldown and class-teleport fifth-share margins', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
			local N = Polestar.Nav
			local nav = stub.nav
			nav.faction = "Alliance"
			Polestar.CharState().flags.taxiSeen = { [0] = true, [1] = true }
			local function target(wx, wy, label)
				local m, x, y = nav.mapPoint(wx, wy)
				N.SetTarget(m, x, y, label or "Target")
			end
			local function route()
				local legs, ci = N.GetRoute()
				local res = {}
				for i = ci or 1, legs and #legs or 0 do
					res[#res + 1] = legs[i].kind .. "|" .. legs[i].label
				end
				return res
			end

			-- Direct boat at Farland Pier vs Hearthstone with 100 s cooldown (boat wins, no transfer penalty)
			nav.items[6948] = 1
			nav.bind = "Testshire Inn"
			stub.advance(10)
			nav.hearthCooldown = { GetTime(), 100 }
			nav.useTravelWorld(nil, 30)
			nav.place(395, 0, 1)
			target(-520, -690, "Q")
			stub.advance(0.2)
			local hearthCase = route()

			-- Direct boat vs class teleport saving under a fifth (boat wins, no transfer penalty)
			nav.items[6948] = nil
			nav.hearthCooldown = nil
			nav.useTravelWorld(nil, 300)
			nav.place(0, 0, 1)
			local landing = { name = "Testshire", c = 0, wx = -500, wy = -500, map = 9002, x = 50, y = 50 }
			local wait = 429
			Polestar.Transit = { Now = function() return 0 end, Teleports = function()
				return { { spell = 3561, name = "Teleport: Testshire", cast = 10, ready = wait, to = landing } } end }
			target(-500, -480, "Quest")
			local legsShort = N.GetRoute()
			local shortCase = { legsShort[1].kind, legsShort[1].seconds + legsShort[1].rest }
			wait = 409
			target(-500, -479, "Quest")
			local legsFifth = N.GetRoute()
			local fifthCase = { legsFifth[1].kind, legsFifth[1].seconds + legsFifth[1].rest }

			emit({ hearthCase = hearthCase, shortCase = shortCase, fifthCase = fifthCase })
		`,
	}).emitted[0];

	assert.deepEqual(out.hearthCase, ['boat|Take the boat to Testshire Docks', 'walk|Q']);
	assert.deepEqual(out.shortCase, ['walk', 543]);
	assert.deepEqual(out.fifthCase, ['teleport', 423]);
});

test('zonelevels.js includes rank: 0 normal hostile NPCs and emits Riverglades (2548) danger floor 41', () => {
	assert.equal(DANGER_FLOORS[2548], 41);

	const pts = (n, x, y) => Array.from({ length: n }, (_, i) => [x + (i % 5), y + Math.floor(i / 5)]);
	const zones = {
		2548: { id: 2548, name: 'Riverglades', type: 3 },
	};
	const npcs = {
		1: { id: 1, name: 'Marsh Stalker', level: 36, levelMax: 37, faction: null, rank: 0, spawns: { 2548: { f: 'e', pts: pts(60, 50, 50) } } },
		2: { id: 2, name: 'River Crocolisk', level: 38, levelMax: 40, faction: null, rank: 0, spawns: { 2548: { f: 'e', pts: pts(60, 55, 55) } } },
		3: { id: 3, name: 'Twilight Champion', level: 43, levelMax: 44, faction: null, rank: 0, spawns: { 2548: { f: 'e', pts: pts(30, 30, 45) } } },
		4: { id: 4, name: 'Twilight Enforcer', level: 45, faction: null, rank: 1, spawns: { 2548: { f: 'e', pts: pts(40, 29, 44) } } },
	};

	const levels = zoneLevels(npcs, zones);
	assert.ok(levels[2548], 'normal NPCs with rank: 0 must not be dropped');
	assert.equal(levels[2548].min, 36);
	assert.equal(levels[2548].weight, 150, 'only rank: 0 normal NPCs count (elite rank: 1 excluded)');
	assert.equal(levels[2548].danger, 41);
	const lua = emitLua(levels);
	assert.match(lua, /\[2548\] = \{ 36, \d+, [\d.]+, [\d.]+, 41 \}, -- Riverglades/);

	// When P10 is already at or above the floor (41), no fifth value is emitted.
	const highOnly = {
		10: { id: 10, name: 'Twilight Corrupter', level: 42, levelMax: 44, faction: null, rank: 0, spawns: { 2548: { f: 'e', pts: pts(120, 30, 45) } } },
	};
	const highLevels = zoneLevels(highOnly, zones);
	assert.equal(highLevels[2548].min, 42);
	assert.equal(highLevels[2548].danger, undefined);
	assert.ok(!emitLua(highLevels).includes(', 41 }'));
});

test('Travel.FlightHint respects player level and danger floors while keeping target-zone and nil-level hints', () => {
	const out = runReal(`
		local STONARD = taxiById[56]
		local badlandsSE = { c = 0, wx = -7100, wy = -3600, map = 1418, label = "Badlands SE" }

		-- Set known flights in CharState (Travel.FlightHint checks knownNodes())
		Polestar.CharState().flags.taxi = H36
		Polestar.CharState().flags.taxiSeen = { [0] = true }

		-- Level 35 Horde at Stonard heading to Badlands SE: walks overland; FlightHint should suggest Kargath (Badlands), not Rog'mar (Riverglades dangerFloor 41 > 35 + 5)
		local _, route35, p35 = plan({
			c = STONARD.c, wx = STONARD.wx, wy = STONARD.wy, map = STONARD.map,
			target = badlandsSE, faction = 2, level = 35, known = H36, seen = { [0] = true },
		})
		T.FlightHint(p35, route35)
		local hint35 = N.FlightHint()

		-- With nil level, FlightHint still works without level filtering
		local _, routeNil, pNil = plan({
			c = STONARD.c, wx = STONARD.wx, wy = STONARD.wy, map = STONARD.map,
			target = badlandsSE, faction = 2, level = nil, known = H36, seen = { [0] = true },
		})
		T.FlightHint(pNil, routeNil)
		local hintNil = N.FlightHint()

		emit({
			route35HasFly = (function() for _, l in ipairs(route35 or {}) do if l.kind == "fly" then return true end end return false end)(),
			hint35 = hint35 and { id = hint35.id, name = hint35.name, map = hint35.map } or false,
			hintNil = hintNil and { id = hintNil.id, name = hintNil.name, map = hintNil.map } or false,
		})
	`);

	assert.equal(out.route35HasFly, false, 'base route from Stonard to Badlands SE without Kargath/Rog\'mar walks');
	assert.ok(out.hint35, 'level 35 player should still get a flight hint');
	assert.equal(out.hint35.id, 21, `expected Kargath (21), not Rog'mar (3203): ${JSON.stringify(out.hint35)}`);
	assert.equal(out.hint35.map, 1418);
	assert.ok(out.hintNil && out.hintNil.id, 'nil-level caller still gets a flight hint');
});

test('Travel transfer friction preserves cheaper direct walk to a nearby dock over flight + transfer penalty', () => {
	const out = runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		script: `
			stub.login()
			local N = Polestar.Nav
			-- Player stands at (0, 0) beside taxi 1; taxi 2 sits at (120, 0) right next to dock A.
			-- Direct walk to dock A: 120 * 1.25 / 7 = 21.4s (no transfer penalty).
			-- Flight taxi 1 -> taxi 2: 7s + 4s take-off = 11s, then +30s transfer penalty at dock A = 41s.
			-- The planner must keep the direct walk arrival and walk to the boat instead of flying 7s.
			N.RegisterTravelData({
				taxi = {
					{ 1, 0, 0, 0, 1429, 10, 10, 1, "Start Master" },
					{ 2, 0, 120, 0, 1429, 12, 10, 1, "Dock Master" },
				},
				flights = { 1, 2, 120 },
				transports = {
					{
						id = "short_boat", kind = "boat", faction = 3, ab = 30, ba = 30, waitA = 10, waitB = 10,
						a = { "Pier A", 0, 120, 0, 1429, 12, 10 },
						b = { "Island Pier", 1, 0, 0, 1438, 10, 10 },
					},
				},
			}, true)
			local route = N.PlanRoute({
				c = 0, wx = 0, wy = 0, map = 1429,
				target = { c = 1, wx = 10, wy = 0, map = 1438, label = "Island Goal" },
				faction = 1, level = 20, speed = 7, known = { [1] = true, [2] = true }, seen = { [0] = true },
			})
			local kinds = {}
			for i, leg in ipairs(route or {}) do kinds[i] = leg.kind end
			emit({ kinds = kinds })
		`,
	}).emitted[0];

	assert.deepEqual(out.kinds, ['walk', 'boat', 'walk'], 'direct 21s walk to dock must beat 7s flight + 4s takeoff + 30s transfer penalty');
});

test('maybeTaxi and Travel.FlightHint both reject a flight master whose danger floor exceeds level + 5', () => {
	const out = runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		script: `
			stub.login()
			Polestar.Maps = {}
			assert(loadfile("addon/Polestar/Maps/WorldMap.lua"))("Polestar", Polestar)
			local N, M = Polestar.Nav, Polestar.Maps
			local T = N.travel
			-- Safe start zone 9001 (min 30), danger-floor transit zone 9002 (min 36, danger floor 41), target zone 9003 (min 36).
			M.RegisterZoneLevels({
				[9001] = { 30, 35, 50, 50 },
				[9002] = { 36, 43, 50, 50, 41 },
				[9003] = { 36, 43, 50, 50 },
			})
			-- Start at (0, 0) beside taxi 10; taxi 20 sits in danger-floor zone 9002 near target (3000, 0) in zone 9003.
			N.RegisterTravelData({
				taxi = {
					{ 10, 0, 0, 0, 9001, 10, 10, 2, "Safe Start" },
					{ 20, 0, 2900, 0, 9002, 50, 50, 2, "Danger Pass" },
				},
				flights = { 10, 20, 2900 },
			}, true)
			T.TaxiExplored = function() return true end

			-- 1) Live maybeTaxi via Nav.TaxiMaybe (unseen continent, taxi 20 explored):
			-- level 35 must NOT admit danger floor 41 (> 35 + 5); level 36 MAY.
			Polestar.Compat = Polestar.Compat or {}
			Polestar.Compat.GetPlayerInfo = function() return { faction = "Horde" } end
			Polestar.CharState().flags.taxi = { [10] = true }
			Polestar.CharState().flags.taxiSeen = {}
			local curLvl = 35
			N.danger = N.danger or {}
			N.danger.Level = function() return curLvl end
			local may35 = N.TaxiMaybe(20)
			curLvl = 36
			local may36 = N.TaxiMaybe(20)

			-- 2) FlightHint (seen continent, taxi 20 unknown so base route walks > 120s):
			-- At level 35, danger floor 41 > 35 + 5 suppresses taxi 20 -> nil.
			-- At level 36, danger floor 41 <= 36 + 5 permits taxi 20 -> hints taxi 20.
			Polestar.CharState().flags.taxiSeen = { [0] = true }
			local function hintAt(lvl)
				local p = {
					c = 0, wx = 0, wy = 0, map = 9001,
					target = { c = 0, wx = 3000, wy = 0, map = 9003, label = "Target" },
					faction = 2, level = lvl, speed = 7, known = { [10] = true }, seen = { [0] = true },
				}
				local base = N.PlanRoute(p)
				T.FlightHint(p, base)
				local h = N.FlightHint()
				return h and h.id or false
			end
			emit({ may35 = may35, may36 = may36, hint35 = hintAt(35), hint36 = hintAt(36) })
		`,
	}).emitted[0];

	assert.equal(out.may35, false, 'level 35 maybeTaxi must ignore explored node whose danger floor is 41 (> 35 + 5)');
	assert.equal(out.may36, true, 'level 36 maybeTaxi may use explored node once danger floor 41 <= 36 + 5');
	assert.equal(out.hint35, false, 'level 35 FlightHint must suppress node whose danger floor is 41 (> 35 + 5)');
	assert.equal(out.hint36, 20, 'level 36 FlightHint suggests node once danger floor 41 <= 36 + 5');
});
