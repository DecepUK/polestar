'use strict';
// When a route is planned before Walk.Floor settles on a single floor (candidate floors spanning the lower hall and
// Ruins above) or while Walk.Floor still holds the lower floor (-41) from before stepping off the lift, Travel:Refresh()
// must replan once Walk.Floor resolves or shifts across floors (> FLOOR_DZ) instead of keeping a route down and back up
// the south lift (#6703).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function scenario(kind) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
			local N, T, nav = Polestar.Nav, Polestar.Nav.travel, stub.nav
			nav.faction = "Horde"
			nav.maps[1420] = { c = 0, top = 1000, bottom = -1000, left = 1000, right = -1000, name = "Tirisfal Glades" }
			nav.maps[1458] = { c = 0, top = 1000, bottom = -1000, left = 1000, right = -1000, name = "Undercity" }
			function Polestar.Compat.GetPlayerMapPosition()
				local p = nav.player
				if not p or p.c ~= 0 then return nil end
				local _, x, y = nav.mapPoint(p.wx, p.wy)
				return 1458, x, y
			end
			Polestar.Nav.RegisterTravelData({
				build = "test",
				taxi = {
					{ 1, 0, 2000, 238, 1420, 80, 50, 2, "Brill" },
					{ 2, 0, 400, 0, 9001, 50, 50, 2, "Orgrimmar" },
				},
				flights = {},
				transports = {
					{ id = "zepp-test", kind = "zeppelin", faction = 2, ab = 60, ba = 60, waitA = 30, waitB = 30,
						a = { "Tirisfal Glades", 0, 2050, 238, 1420, 82, 50 }, b = { "Durotar", 1, 400, 0, 9001, 50, 10 } },
				},
			}, true)
			Polestar.Nav.RegisterCrossings({
				complete = true,
				zones = {
					[1420] = { c = 0, name = "Tirisfal Glades", top = 2500, bottom = -1000, left = 1000, right = -1000 },
					[1458] = { c = 0, name = "Undercity", top = 2500, bottom = -1000, left = 1000, right = -1000 },
				},
				open = {},
				chains = {
					{ id = "undercity-south-lift", name = "Undercity", open = "both", nodes = {
						{ map = 1420, c = 0, wx = 1880.9, wy = 238, z = 60, r = 30 },
						{ map = 1420, c = 0, wx = 1620.4, wy = 221.4, z = 63, r = 10 },
						{ map = 1420, c = 0, wx = 1586, wy = 241.2, z = 60, r = 10 },
						{ map = 1420, c = 0, wx = 1553.1, wy = 240.6, z = 55.2, r = 6 },
						{ map = 1458, c = 0, wx = 1544.8, wy = 240.6, z = -41.4, r = 6 },
					} },
				},
			})
			local floorNow, floorsNow
			if "${kind}" == "candidates" then
				floorNow, floorsNow = nil, { -41, 60, 73 }
			else
				floorNow, floorsNow = -41, nil
			end
			N.walk = {
				Aim = function() end,
				Floor = function() return floorNow end,
				Floors = function() return floorsNow end,
			}
			-- Place the player near Ruins node 3 (1596.8, 237.5 -> 11.4 yd from 1586, 241.2) targeting Durotar.
			nav.place(1596.8, 237.5, 0)
			N.SetTarget(9001, 50, 10, "Nat Pagle")
			stub.runTimers()
			local function routeKinds()
				local r = N.GetRoute()
				local out = {}
				for _, leg in ipairs(r or {}) do out[#out + 1] = leg.kind .. "|" .. tostring(leg.label) end
				return out
			end
			local before = routeKinds()
			floorNow, floorsNow = 73, nil
			T:Refresh()
			stub.runTimers()
			local after = routeKinds()
			emit({ before = before, after = after })`,
	}).emitted[0];
}

for (const kind of ['candidates', 'stale-lower']) {
	test(`Undercity Ruins (${kind}): Travel:Refresh replans onto Follow the path out once Walk.Floor resolves to 73 (#6703)`, () => {
		const out = scenario(kind);
		assert.ok(out.before.some((l) => l.startsWith('lift|')), `expected initial route from lower floor/candidates to ride lift: ${JSON.stringify(out.before)}`);
		assert.ok(!out.after.some((l) => l.startsWith('lift|')), `expected replanned route on z=73 to walk out via Ruins, not lift: ${JSON.stringify(out.after)}`);
		assert.ok(out.after[0].startsWith('walk|Follow the path'), `expected Follow the path leg first: ${JSON.stringify(out.after)}`);
	});
}
