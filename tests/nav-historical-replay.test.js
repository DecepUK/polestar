'use strict';
// Regression pins for historical navigation fixes:
// - #2163: unheighted outdoor goals perched on unmeshed rocks keep the walkable
//   floor stand within 10 yd instead of refusing the entire walk.
// - #2889: border-straddling near walks compare against the saved crossing detour
//   even when keepLive held the active walk, and clear stale refusals on floor change.
// - #6769: parallel lane shifts never collapse aim into a zero vector near corners,
//   and the Ruins of Lordaeron exit reaches the east Grom'gol zeppelin platform.
// - #6868: Walk.Measure refreshes when a moved start acquires a floor and reuses
//   a checked start across small same-floor moves with dry sight, keeping Blackmaw
//   Hold corpse routing intact after prior trips.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon, tocFiles, ROOT } = require('./helpers/lua');

const frames = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/forever/map-frames.json'), 'utf8'));
const zones = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/forever/zones.json'), 'utf8'));

function toLua(v) {
	if (v == null) return 'nil';
	if (Array.isArray(v)) return '{' + v.map(toLua).join(',') + '}';
	if (typeof v === 'object') {
		return '{' + Object.entries(v).map(([k, val]) => `${k}=${toLua(val)}`).join(',') + '}';
	}
	return JSON.stringify(v);
}

const ALL_MAPS = Object.entries({ ...frames.era, ...frames.forever })
	.map(([id, f]) => {
		const z = zones[id] || {};
		return `w.addMap(${id},${toLua({ ...f, name: z.name || '', parent: z.parent || 0, mapType: z.type || 3 })})`;
	})
	.join('\n');

const ZONE_NAMES = Object.entries(zones)
	.map(([id, z]) => `names[${id}]=${JSON.stringify(z.name)}`)
	.join('\n');

function runFull(script) {
	const before = [
		'local w = stub.world',
		'stub.clientBuild = "70532"',
		ALL_MAPS,
		...['Polestar_Nav', 'Polestar_Nav_EK', 'Polestar_Nav_Kalimdor'].map(
			n => `stub.packs[${JSON.stringify(n)}] = ${toLua(tocFiles(n))}`
		),
		`function UnitPosition(unit)
			if unit ~= "player" then return nil end
			if not (w.map and w.x) then return nil end
			local c, wx, wy = Polestar.Compat.MapToWorld(w.map, w.x, w.y)
			return wx, wy, w.z or 0, c
		end`,
	].join('\n');

	const prelude = `
		local w, N, C = stub.world, Polestar.Nav, Polestar.Compat
		local E = Polestar_NavEngine
		assert(E and E.FindSync, "Nav3D engine loaded")
		for _, n in ipairs({ "Polestar_Nav_EK", "Polestar_Nav_Kalimdor" }) do
			assert(C_AddOns.LoadAddOn(n))
		end
		local names = {}
		${ZONE_NAMES}
		local floor, sqrt = math.floor, math.sqrt
		local function dist(x1, y1, x2, y2) return sqrt((x2 - x1) ^ 2 + (y2 - y1) ^ 2) end
		local function place(map, wx, wy, z)
			local c = C_Map.GetWorldPosFromMapPos(map, CreateVector2D(0.5, 0.5))
			local x, y = C.WorldToMap(c, wx, wy, map)
			w.moveTo(map, x, y)
			w.z = z or 0
		end
		local function ground(c, x, y, h)
			local s = {}
			local k = E.SurfacesAt(c, x, y, s) or 0
			local best
			for i = 1, k do
				if not best or not h or math.abs(s[i] - h) < math.abs(best - h) then best = s[i] end
			end
			return best, s
		end
		local function runSim(d)
			N.Unhold()
			N.ClearTarget()
			stub.advance(1)
			w.faction = d.side == "H" and "Horde" or "Alliance"
			w.race = d.race or (d.side == "H" and "Orc" or "Human")
			w.raceName = w.race
			w.level = d.level
			w.class = d.playerClass or "WARRIOR"
			w.spells, w.items, w.bindLocation, w.indoors = {}, {}, nil, false
			UnitIsGhost = function() return d.ghost or false end
			UnitIsDeadOrGhost = UnitIsGhost
			local flags = Polestar.CharState().flags
			flags.taxiSeen, flags.taxi = {}, {}
			local m = d.s[1]
			local c, x, y = C.MapToWorld(m, d.s[2], d.s[3])
			if d.seen then flags.taxiSeen[c] = true end
			for _, id in ipairs(d.fp or {}) do flags.taxi[id] = true end
			Polestar.Set("nav.routeStyle", d.style or "balanced")
			place(m, x, y, d.zero and 0 or d.sz)
			w.setZone(names[m] or "", d.sub or "")
			stub.fire("ZONE_CHANGED_NEW_AREA")
			stub.advance(1)
			N.Sample()
			local t = d.t
			if d.ghost then
				N.Hold(t[1], t[2], t[3], "Corpse", d.era and "e" or nil, d.tz)
			else
				N.SetTarget(t[1], t[2], t[3], "Target", d.era and "e" or nil, nil, d.tz)
			end
			local tc, tx, ty = N.GetTargetWorld()
			for _ = 1, 160 do N.Sample(); stub.advance(0.05) end
			local h = d.sz or ground(c, x, y, d.sz)
			local flips, turns, nw, walk, still, loop, history, last, prev = 0, 0, 0, 0, 0, {}, {}, nil, nil
			for stepT = 0, (d.limit or 500) do
				if stepT > 0 then
					local ticks = d.fine and 20 or 5
					for _ = 1, ticks do N.Sample(); stub.advance(1 / ticks) end
				end
				local state, _, _, dn, dw = N.Sample()
				local ls, j = N.GetRoute()
				local l = ls and ls[j or 1]
				local p = l and l.to
				local key = l and string.format("%d:%s:%s:%d,%d", #ls - (j or 1), l.kind, l.crossing or "",
					floor((p and p.wx or 0) / 15 + 0.5), floor((p and p.wy or 0) / 15 + 0.5)) or "-"
				if key ~= last then
					if last and history[key .. ">" .. last] and stepT - history[key .. ">" .. last] <= 30 then
						flips = flips + 1
					end
					if last then history[last .. ">" .. key] = stepT end
					last = key
				end
				if N.noWalk then nw = nw + 1 end
				if l and l.kind ~= "walk" then
					return { why = l.kind, walk = walk, flips = flips, turns = turns, nw = nw, z = h, t = stepT }
				end
				if state == "arrived" or (c == tc and dist(x, y, tx, ty) <= 5 and not N.FloorHint() and (not l or #ls == j)) then
					return { why = state == "arrived" and "arrived" or "near", walk = walk, flips = flips, turns = turns, nw = nw, z = h, gap = dist(x, y, tx, ty), t = stepT }
				end
				local a = dn and sqrt(dn * dn + dw * dw) or 0
				if a < 0.45 then still = still + 1 else still = 0 end
				if still >= 9 then
					return { why = "still", walk = walk, flips = flips, turns = turns, nw = nw, z = h, gap = dist(x, y, tx, ty), t = stepT }
				end
				if a > 0.00001 then
					if prev and (prev[1] * dn + prev[2] * dw) / a < -0.82 then turns = turns + 1 end
					prev = { dn / a, dw / a }
					local step = math.min(d.step or 7, a)
					walk = walk + step
					local parts = math.ceil(step)
					for _ = 1, parts do
						x = x + step / parts * dn / a
						y = y + step / parts * dw / a
						h = ground(c, x, y, h) or h
					end
					local cell = floor(x / 5) .. "," .. floor(y / 5)
					loop[cell] = (loop[cell] or 0) + 1
					if loop[cell] >= 12 then
						return { why = "loop", walk = walk, flips = flips, turns = turns, nw = nw, z = h, gap = dist(x, y, tx, ty), t = stepT }
					end
					local new = N.danger.ZoneAt(c, x, y) or m
					place(new, x, y, d.zero and 0 or h)
					if new ~= m then m = new; w.setZone(names[m] or "", "") end
				end
			end
			return { why = "cap", walk = walk, flips = flips, turns = turns, nw = nw, z = h }
		end
	`;

	return runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		before,
		addons: ['Polestar', 'Polestar_Guides'],
		login: true,
		script: prelude + '\n' + script,
	}).emitted[0];
}

test('#2163: unheighted outdoor rock-perched mining goal walks to the walkable stand within 10 yd without extending off-mesh', () => {
	const out = runFull(`
		local c, sx, sy = C.MapToWorld(1437, 37.1, 46.2)
		local _, tx, ty = C.MapToWorld(1437, 43.6, 45.3, "e")
		local pts, cost = E.FindSync(c, { x = sx, y = sy }, { x = tx, y = ty }, { profile = "Alliance", style = "balanced", walkLevel = 30 })
		local gap = pts and #pts > 0 and dist(tx, ty, pts[#pts].x, pts[#pts].y) or -1
		local strictCap, strictWhy = E.FindSync(c, { x = sx, y = sy }, { x = tx, y = ty, reach = 5 }, { profile = "Alliance", style = "balanced", walkLevel = 30 })
		local sim = runSim({ side = "A", level = 30, s = { 1437, 37.1, 46.2 }, t = { 1437, 43.6, 45.3 }, zero = true, era = true, style = "balanced", fine = true, limit = 220 })
		emit({
			n = pts and #pts or 0,
			cost = cost,
			gap = gap,
			strictRefused = strictCap == nil and strictWhy == "no safe walking route",
			sim = sim,
		})
	`);
	assert.ok(out.n >= 20, `expected full excavation path, got n=${out.n} cost=${out.cost}`);
	assert.ok(out.gap > 5 && out.gap <= 10, `keeps actual floor stand within 10 yd without extending onto rock (gap=${out.gap})`);
	assert.equal(out.strictRefused, true, 'explicit 5 yd reach cap still refuses the 8.3 yd off-mesh gap');
	assert.ok(out.sim.why === 'arrived' || out.sim.why === 'near', `walk finishes cleanly (${JSON.stringify(out.sim)})`);
	assert.equal(out.sim.nw, 0, 'zero unmapped samples along the walk');
});

test('#2889: Riverglades Cubic Draconia border crossing finishes cleanly with zero flips at full and half stride', () => {
	const out = runFull(`
		local full = runSim({ side = "A", level = 41, s = { 2548, 30.25, 69.08 }, t = { 2548, 30.0, 73.3 }, sz = 170.0, tz = 190, style = "balanced", fine = true, race = "Dwarf", playerClass = "SHAMAN", limit = 120 })
		local half = runSim({ side = "A", level = 41, s = { 2548, 30.25, 69.08 }, t = { 2548, 30.0, 73.3 }, sz = 170.0, tz = 190, style = "balanced", fine = true, race = "Dwarf", playerClass = "SHAMAN", step = 3.5, limit = 180 })
		emit({ full = full, half = half })
	`);
	for (const [name, sim] of Object.entries(out)) {
		assert.ok(sim.why === 'arrived' || sim.why === 'near', `${name}: arrived cleanly (${JSON.stringify(sim)})`);
		assert.equal(sim.flips, 0, `${name}: zero route flips (${JSON.stringify(sim)})`);
		assert.equal(sim.turns, 0, `${name}: zero sharp reversals (${JSON.stringify(sim)})`);
		assert.equal(sim.nw, 0, `${name}: zero unmapped samples (${JSON.stringify(sim)})`);
	}
});

test('#6769: Ruins of Lordaeron exit reaches the east Gromgol zeppelin platform without stalling', () => {
	const out = runFull(`
		local sim = runSim({
			side = "H", level = 49, s = { 1458, 67.03, 41.58 }, t = { 1434, 31.23, 28.68 },
			sz = 60.0, zero = true, era = true, style = "balanced",
			fp = { 10, 11, 13, 17, 18, 20, 21, 56, 75, 76, 3203 }, seen = true,
			sub = "Ruins of Lordaeron", fine = true, race = "Orc", playerClass = "HUNTER", limit = 180,
		})
		emit(sim)
	`);
	assert.equal(out.why, 'zeppelin', `reaches zeppelin boarding (${JSON.stringify(out)})`);
	assert.ok(out.z > 95, `climbs onto the tower deck (z=${out.z})`);
	assert.equal(out.flips, 0, 'zero route flips');
	assert.equal(out.nw, 0, 'zero unmapped samples');
});

test('#6868: Blackmaw Hold ghost corpse walk stays intact after a prior trip and across idle time', () => {
	const out = runFull(`
		local prime = runSim({
			side = "A", level = 60, s = { 1449, 45.3, 5.97 }, t = { 1451, 51.1, 38.1 },
			sz = -188.0, zero = true, style = "balanced",
			fp = { 26, 27, 28, 33, 37, 39, 41, 49, 52, 79, 80, 559, 3242 }, seen = true, fine = true, limit = 420,
		})
		local after5383 = runSim({
			side = "A", level = 60, s = { 1447, 30.42, 54.57 }, t = { 1452, 66.17, 85.56 },
			sz = 128.0, zero = true, style = "roads",
			fp = { 26, 27, 28, 33, 37, 39, 41, 49, 52, 73, 79, 80, 559 }, seen = true,
			ghost = true, fine = true, race = "NightElf", playerClass = "HUNTER", limit = 300,
		})
		stub.advance(400)
		local afterIdle = runSim({
			side = "A", level = 60, s = { 1447, 30.42, 54.57 }, t = { 1452, 66.17, 85.56 },
			sz = 128.0, zero = true, style = "roads",
			fp = { 26, 27, 28, 33, 37, 39, 41, 49, 52, 73, 79, 80, 559 }, seen = true,
			ghost = true, fine = true, race = "NightElf", playerClass = "HUNTER", limit = 300,
		})
		emit({ prime = prime, after5383 = after5383, afterIdle = afterIdle })
	`);
	for (const [name, sim] of [['after5383', out.after5383], ['afterIdle', out.afterIdle]]) {
		assert.ok(sim.why === 'arrived' || sim.why === 'near', `${name}: arrived cleanly (${JSON.stringify(sim)})`);
		assert.ok(sim.walk < 1700, `${name}: took Blackmaw Hold instead of Ashenvale detour (walk=${sim.walk})`);
		assert.equal(sim.flips, 0, `${name}: zero flips`);
		assert.equal(sim.turns, 0, `${name}: zero sharp reversals`);
		assert.equal(sim.nw, 0, `${name}: zero unmapped samples`);
	}
});

test('Walk.Measure refreshes when a moved start acquires a floor and reuses checked same-floor moves only with dry sight', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
			local N = Polestar.Nav
			local W = N.walk
			local asks, drySight = 0, true
			N.Path = {
				FinalDrySight = function() return drySight end,
				FindMany = function(_, goal, points, done)
					asks = asks + 1
					local costs, job = {}, { yards = {}, walkChecked = true }
					for i, p in ipairs(points) do
						costs[i] = math.abs(p.x - goal.x)
						job.yards[i] = costs[i]
					end
					done(costs, nil, job)
					return job
				end,
				Cancel = function() end,
			}
			-- Measure initially without start Z (heightless)
			W.Measure(0, 600, 0, false, { { wx = 0, wy = 0, start = true }, { wx = 50, wy = 0 } })
			local asksInit = asks
			-- Move 7 yd (< START_NEAR) and acquire known Z = 100: must re-measure on floor 100
			W.Measure(0, 600, 0, false, { { wx = 7, wy = 0, z = 100, start = true }, { wx = 50, wy = 0 } })
			local asksAfterFloor = asks
			local lookup = W.Measured(0, 600, 0, false)
			-- Move 10 yd on the same floor with dry sight: reuses measure with +10 yd upper bound
			local cSame, ySame = lookup(0, 17, 0, true, 100.5)
			-- Different floor (> 6.5 yd Z gap): refused (nil)
			local cDiffFloor = lookup(0, 17, 0, true, 110)
			-- Same floor with blocked dry sight: refused (nil)
			drySight = false
			local cBlocked = lookup(0, 17, 0, true, 100.5)
			emit({
				asksInit = asksInit,
				asksAfterFloor = asksAfterFloor,
				cSame = cSame,
				ySame = ySame,
				cDiffFloor = cDiffFloor,
				cBlocked = cBlocked,
			})
		`,
	}).emitted[0];
	assert.equal(out.asksInit, 1);
	assert.equal(out.asksAfterFloor, 2, 'acquiring a known floor after moving < START_NEAR triggers a re-measure');
	assert.equal(out.cSame, 603, 'same-floor move of 10 yd with dry sight returns cost + 10 yd upper bound (593 + 10)');
	assert.equal(out.ySame, 603, 'same-floor move returns yards + 10 yd upper bound');
	assert.equal(out.cDiffFloor, undefined, 'different floor refuses cached start measure');
	assert.equal(out.cBlocked, undefined, 'blocked dry sight refuses cached start measure');
});
