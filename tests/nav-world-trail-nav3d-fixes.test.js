'use strict';
// Regression pins for GroundTrail + 3D NavMesh (format-6) bugs:
// 1. Long winding walks map unsmoothed Walk.LiveProgress along-distance onto the Chaikin-smoothed path.
// 2. Terrain.Strip anchors height sampling at the player's feet (forward + backward) and refreshes on floor conflict.
// 3. GroundTrail follows Walk.LiveProgress parallel steering (parLeadX/Y) instead of snapping 67 deg sideways.
// 4. Confirmed mesh drops (cls == 4) stop cleanly at the cliff lip and resume on the landing below (no mid-air beads).
// 5. Active lift legs (kind == "lift") are excluded from GroundTrail geometry so no flat line paints across elevator shafts.
// 6. Format-6 Booty Bay docks / swimming fall back to SurfacesLoaded when SurfaceHeight returns the wrong surface kind.
// 7. Render.Probe() guards nil player position before scale arithmetic.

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

const GT_FILES = [
	'Core/Init.lua',
	'Nav/WorldTrail.lua',
	'../Polestar_GroundTrail/Looks.lua',
	'Maps/RouteSparkle.lua',
	'../Polestar_GroundTrail/Math.lua',
	'../Polestar_GroundTrail/Terrain.lua',
	'../Polestar_GroundTrail/Render.lua',
];

function runFullTrail(packs, script) {
	const before = [
		'local w = stub.world',
		'stub.clientBuild = "70532"',
		ALL_MAPS,
		...['Polestar_Nav', ...packs, 'Polestar_GroundTrail'].map(
			n => `stub.packs[${JSON.stringify(n)}] = ${toLua(tocFiles(n))}`
		),
		`function UnitPosition(unit)
			if unit ~= "player" then return nil end
			if not (w.map and w.x) then return nil end
			local c, wx, wy = Polestar.Compat.MapToWorld(w.map, w.x, w.y)
			return wx, wy, w.z or 0, c
		end`,
		`GetCameraZoom = function() return 15 end`,
		`GetPlayerFacing = function() return w.facing or 0 end`,
		`IsSwimming = function() return w.swimming or false end`,
		`IsIndoors = function() return w.indoors or false end`,
		`IsFalling = function() return false end`,
		`UnitOnTaxi = function() return false end`,
		`WorldFrame = WorldFrame or CreateFrame("Frame", "WorldFrame")`,
		`WorldFrame:SetSize(1920, 1080)`,
		`UIParent:SetSize(1920, 1080)`,
		`UIParent.GetEffectiveScale = function() return 1 end`,
		`do
			local create = CreateFrame
			function CreateFrame(...)
				local f = create(...)
				local all = f.SetAllPoints
				function f:SetAllPoints(other)
					all(self, other)
					local parent = other or self:GetParent()
					if parent and parent.GetWidth then self:SetSize(parent:GetWidth(), parent:GetHeight()) end
				end
				return f
			end
		end`,
	].join('\n');

	const prelude = `
		local w, N, C = stub.world, Polestar.Nav, Polestar.Compat
		local E = Polestar_NavEngine
		assert(E and E.FindSync, "Nav3D engine loaded")
		for _, n in ipairs(${toLua([...packs, 'Polestar_GroundTrail'])}) do
			assert(C_AddOns.LoadAddOn(n), "failed to load " .. n)
		end
		local NS = Polestar.WorldTrail
		local Trail, Tr, R = NS.Trail, NS.Terrain, NS.Render
		local names = {}
		${ZONE_NAMES}
		local floor, sqrt, abs, atan2, pi = math.floor, math.sqrt, math.abs, math.atan2, math.pi
		local function dist(x1, y1, x2, y2) return sqrt((x2 - x1) ^ 2 + (y2 - y1) ^ 2) end
		local function angDiff(a, b)
			local d = (a - b + pi) % (2 * pi) - pi
			return abs(d) * 180 / pi
		end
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
				if not best or not h or abs(s[i] - h) < abs(best - h) then best = s[i] end
			end
			return best
		end
		local function enableTrail(indoor)
			Polestar.Set("nav.travelPlan", false)
			Polestar.Set("nav.navRouting", true)
			Polestar.Set("nav.arrow", true)
			Polestar.Set("nav.routeStyle", "balanced")
			Polestar.Set("nav.worldTrail", true)
			Polestar.Set("nav.worldTrailWaypoint", false)
			Polestar.Set("nav.worldTrailIndoors", indoor and true or false)
			Polestar.Set("nav.worldTrailStyle", "sparkles")
			Polestar.Set("nav.worldTrailAhead", 4.5)
			Polestar.Set("nav.worldTrailLength", 60)
			Polestar.Set("nav.worldTrailGap", 1.8)
			Polestar.Set("nav.worldTrailWidth", 0.5)
			local gr = R.GroundFrame()
			if gr then
				gr.GetWidth = function() return 1920 end
				gr.GetHeight = function() return 1080 end
			end
			stub.advance(1.5)
		end
		local function beads()
			local _, shown = R.Fades()
			local out = {}
			if shown then
				for i = 1, shown.n or 0 do
					local q = shown[i]
					if q and q.x and q.y then out[#out + 1] = q end
				end
			end
			return out
		end
	`;

	return runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		addons: ['Polestar', 'Polestar_Guides'],
		login: true,
		before,
		script: prelude + '\n' + script,
	}).emitted;
}

function runSmall(script, before = '') {
	return runAddon({
		stubs: ['stub_world_trail.lua'],
		addons: [{ name: 'Polestar', files: GT_FILES }],
		before,
		script: `
local NS = Polestar.WorldTrail
local Trail, Tr, R = NS.Trail, NS.Terrain, NS.Render
local W = stub.worldTrail
W.install(); stub.login()
${script}`,
	}).emitted;
}

test('1 & 3 & 6 (EK format-6): long walk Chaikin progress mapping, Wetlands parallel steering, and Booty Bay docks', () => {
	const [res1, res3, res6] = runFullTrail(['Polestar_Nav_EK'], `
		-- === Case 1: Dun Morogh long winding walk (Chaikin shortening > 15 yd) ===
		N.Unhold(); N.ClearTarget(); stub.advance(1)
		w.faction, w.race, w.raceName, w.level, w.class = "Alliance", "Human", "Human", 60, "WARRIOR"
		w.indoors, w.swimming = false, false
		enableTrail(false)
		do
			local m = 1426
			local c, x, y = C.MapToWorld(m, 80.15, 52.59, "e")
			place(m, x, y, 0)
			w.setZone(names[m] or "", "")
			stub.fire("ZONE_CHANGED_NEW_AREA"); stub.advance(1); N.Sample()
			N.SetTarget(m, 23.0, 52.5, "Frostmane", "e")
			for _ = 1, 160 do N.Sample(); stub.advance(0.05) end
			local maxShortening, badCount, samples = 0, 0, 0
			local worstDelta, lastBeadDist = 0, nil
			for stepT = 1, 470 do
				for _ = 1, 5 do N.Sample(); stub.advance(0.2) end
				local state, _, _, dn, dw = N.Sample()
				if state == "arrived" or not dn then break end
				local a = sqrt(dn * dn + dw * dw)
				if a < 0.45 then break end
				w.facing = atan2(dw, dn)
				if stepT >= 430 then
					local prog = N.walk.LiveProgress()
					local g = N.GetRouteGeometry()
					local raw = g and Trail.BuildPaths(g, false)[1]
					if prog and raw then
						local sm = Trail.Smooth(raw, 2)
						maxShortening = math.max(maxShortening, raw.total - sm.total)
						local trueAlong = Trail.Nearest(sm, c, x, y)
						local mapped = Trail.MapAlong and Trail.MapAlong(sm, prog.along - (sm.walkAlongOffset or 0)) or prog.along
						local locAlong = Trail.NearestLocal(sm, x, y, mapped, 15)
						if trueAlong and locAlong then
							samples = samples + 1
							local delta = abs(locAlong - trueAlong)
							if delta > worstDelta then worstDelta = delta end
							if delta > 3 then badCount = badCount + 1 end
						end
						local bs = beads()
						if #bs > 0 then
							local bestD = 999
							for _, b in ipairs(bs) do
								local bd = dist(x, y, b.x, b.y)
								if bd < bestD then bestD = bd end
							end
							lastBeadDist = bestD
						end
					end
				end
				local step = math.min(7, a)
				x, y = x + step * dn / a, y + step * dw / a
				place(m, x, y, 0)
			end
			emit({ maxShortening = maxShortening, samples = samples, badCount = badCount, worstDelta = worstDelta, lastBeadDist = lastBeadDist })
		end

		-- === Case 3: Wetlands #2163 parallel lane steering ===
		N.Unhold(); N.ClearTarget(); Tr.Reset(); stub.advance(1)
		w.faction, w.race, w.raceName, w.level, w.class = "Alliance", "Human", "Human", 30, "WARRIOR"
		w.indoors, w.swimming = false, false
		do
			local m = 1437
			local c, x, y = C.MapToWorld(m, 37.1, 46.2, "e")
			place(m, x, y, 0)
			w.setZone(names[m] or "", "")
			stub.fire("ZONE_CHANGED_NEW_AREA"); stub.advance(1); N.Sample()
			N.SetTarget(m, 43.6, 45.3, "Wetlands", "e")
			for _ = 1, 160 do N.Sample(); stub.advance(0.05) end
			local tested, maxErr, worst = 0, 0, nil
			for stepT = 1, 120 do
				for _ = 1, 5 do N.Sample(); stub.advance(0.2) end
				local state, _, _, dn, dw = N.Sample()
				if state == "arrived" or not dn then break end
				local a = sqrt(dn * dn + dw * dw)
				if a < 0.45 then break end
				-- Check natural parallel lead when walking slightly off-line, or step 12 yd beside open road.
				local nx, ny = -dw / a, dn / a
				local ox, oy = x + nx * 12, y + ny * 12
				place(m, ox, oy, 0)
				N.Sample()
				local prog = N.walk.LiveProgress()
				if prog and prog.parLeadX and prog.parLeadY and prog.off and prog.off > 4 then
					w.facing = atan2(prog.parLeadY - oy, prog.parLeadX - ox)
					for _ = 1, 5 do N.Sample(); stub.advance(0.05) end
					local bs = beads()
					local targetBead, bestDiff = nil, 999
					for _, b in ipairs(bs) do
						local bd = dist(ox, oy, b.x, b.y)
						if bd >= 8 and bd <= 20 and abs(bd - 13) < bestDiff then
							targetBead, bestDiff = b, abs(bd - 13)
						end
					end
					if targetBead then
						local leadAng = atan2(prog.parLeadY - oy, prog.parLeadX - ox)
						local beadAng = atan2(targetBead.y - oy, targetBead.x - ox)
						local err = angDiff(leadAng, beadAng)
						tested = tested + 1
						if err > maxErr then
							maxErr = err
							worst = { step = stepT, off = prog.off, err = err }
						end
					end
				end
				place(m, x, y, 0)
				local step = math.min(7, a)
				x, y = x + step * dn / a, y + step * dw / a
				place(m, x, y, 0)
			end
			emit({ tested = tested, maxErr = maxErr, worst = worst })
		end

		-- === Case 6: Format-6 Booty Bay docks dry nil-seed & swimmer stale-seed ===
		do
			local c = 0
			local sx, sy = -14322.0, 482.0
			local tx, ty = -14296.544, 507.456
			local tmp = {}
			E.SurfacesAt(c, sx, sy, tmp)
			E.SurfacesAt(c, tx, ty, tmp)
			local route = Trail.BuildPaths({ legs = { { kind = "walk", current = true, pts = { { c, sx, sy }, { c, tx, ty } } } } }, false)[1]
			local allow = function() return true end
			w.swimming = false
			Tr.Reset(); stub.advance(1.0)
			local spDry = Tr.Strip(route, c, sx, sy, GetTime(), 4.5, 20, allow, nil)
			local dryNilZ = spDry and Trail.BakedHeight(spDry, 0) or nil
			w.swimming = true
			Tr.Reset(); stub.advance(1.0)
			local spSwim = Tr.Strip(route, c, sx, sy, GetTime(), 4.5, 20, allow, 8.65)
			local swimStaleZ = spSwim and Trail.BakedHeight(spSwim, 0) or nil
			emit({ dryNilZ = dryNilZ, swimStaleZ = swimStaleZ })
		end
	`);

	// Case 1 assertions
	assert.ok(res1.maxShortening > 15, `expected >15 yd Chaikin shortening, got ${res1.maxShortening}`);
	assert.ok(res1.samples > 10, `expected >10 late-walk samples, got ${res1.samples}`);
	assert.equal(res1.badCount, 0, `constrained smoothed progress drifted >3 yd on ${res1.badCount}/${res1.samples} samples (worst=${res1.worstDelta}, lastBeadDist=${res1.lastBeadDist})`);
	assert.ok(res1.lastBeadDist && res1.lastBeadDist < 8.5, `nearest bead should stay near 4.5 yd start, got ${res1.lastBeadDist}`);

	// Case 3 assertions
	assert.ok(res3.tested >= 3, `expected >=3 parallel-lead samples in Wetlands, got ${res3.tested}`);
	assert.ok(res3.maxErr < 20, `GroundTrail diverged ${res3.maxErr.toFixed(1)} deg from arrow parallel lead: ${JSON.stringify(res3.worst)}`);

	// Case 6 assertions
	assert.ok(typeof res6.dryNilZ === 'number' && res6.dryNilZ > 5, `dry dock with nil seed should find deck (~8.65), got ${res6.dryNilZ}`);
	assert.ok(typeof res6.swimStaleZ === 'number' && res6.swimStaleZ < 1, `swimmer with stale dry seed should find water (~ -0.95), got ${res6.swimStaleZ}`);
});

test('2 & 4 (Kalimdor format-6): Thunder Bluff spiral ramp floor anchor and Valley of Bones cliff drop', () => {
	const [res2, res4] = runFullTrail(['Polestar_Nav_Kalimdor'], `
		-- === Case 2: Thunder Bluff descending spiral ramp ===
		N.Unhold(); N.ClearTarget(); stub.advance(1)
		w.faction, w.race, w.raceName, w.level, w.class = "Horde", "Tauren", "Tauren", 60, "WARRIOR"
		w.indoors, w.swimming = false, false
		enableTrail(false)
		do
			local m = 1456
			local c, x, y = C.MapToWorld(m, 50.0, 50.0, "e")
			place(m, x, y, 0)
			w.setZone(names[m] or "", "")
			stub.fire("ZONE_CHANGED_NEW_AREA"); stub.advance(1); N.Sample()
			N.SetTarget(1412, 37.5, 33.0, "Mulgore", "e")
			for _ = 1, 160 do N.Sample(); stub.advance(0.05) end
			local wrongUphill, checked, samples = 0, 0, {}
			for stepT = 1, 20 do
				for _ = 1, 5 do N.Sample(); stub.advance(0.2) end
				local state, _, _, dn, dw = N.Sample()
				if state == "arrived" or not dn then break end
				local a = sqrt(dn * dn + dw * dw)
				if a < 0.45 then break end
				w.facing = atan2(dw, dn)
				for _ = 1, 5 do N.Sample(); stub.advance(0.05) end
				local fz = N.walk.Floor(c, x, y)
				local probe = R.Probe()
				local bs = beads()
				if fz and #bs >= 3 and stepT >= 8 and stepT <= 14 then
					checked = checked + 1
					table.sort(bs, function(p, q) return dist(x, y, p.x, p.y) < dist(x, y, q.x, q.y) end)
					local z1, z2, z3 = bs[1].z or (fz + (bs[1].rel or 0)), bs[2].z or (fz + (bs[2].rel or 0)), bs[3].z or (fz + (bs[3].rel or 0))
					local rel1 = z1 - fz
					local floorErr = probe.floor and abs(probe.floor - fz) or 999
					samples[#samples + 1] = { step = stepT, fz = fz, stripFloor = probe.floor, floorErr = floorErr, rel1 = rel1, z1 = z1, z2 = z2, z3 = z3 }
					if floorErr > 3.0 or rel1 > 1.0 then wrongUphill = wrongUphill + 1 end
				end
				local step = math.min(7, a)
				x, y = x + step * dn / a, y + step * dw / a
				local new = N.danger.ZoneAt(c, x, y) or m
				place(new, x, y, 0)
				if new ~= m then m = new; w.setZone(names[m] or "", "") end
			end
			emit({ checked = checked, wrongUphill = wrongUphill, samples = samples })
		end

		-- === Case 4: Valley of Bones 27.7 yd cliff drop ===
		N.Unhold(); N.ClearTarget(); Tr.Reset(); stub.advance(1)
		w.faction, w.race, w.raceName, w.level, w.class = "Alliance", "Human", "Human", 60, "WARRIOR"
		w.indoors, w.swimming = false, false
		do
			local m = 2652
			local c = 1
			local x, y = -2479.0, 1281.0
			local tx, ty = -1979.9, 1348.9
			local gx, gy = C.WorldToMap(c, tx, ty, m)
			place(m, x, y, 0)
			w.setZone(names[m] or "", "")
			stub.fire("ZONE_CHANGED_NEW_AREA"); stub.advance(1); N.Sample()
			N.SetTarget(m, gx, gy, "ValleyDrop")
			for _ = 1, 160 do N.Sample(); stub.advance(0.05) end
			local floatingCount, checkedNearLip, worstFloat = 0, 0, nil
			for stepT = 1, 45 do
				for _ = 1, 5 do N.Sample(); stub.advance(0.2) end
				local state, _, _, dn, dw = N.Sample()
				if state == "arrived" or not dn then break end
				local a = sqrt(dn * dn + dw * dw)
				if a < 0.45 then break end
				w.facing = atan2(dw, dn)
				local fz = N.walk.Floor(c, x, y)
				if fz and fz > 105 and x > -2375 and x < -2320 then
					for _ = 1, 20 do N.Sample(); stub.advance(0.05) end
					checkedNearLip = checkedNearLip + 1
					for _, b in ipairs(beads()) do
						local gnd = E.SurfaceHeight(c, b.x, b.y, fz)
						local beadAbsZ = b.z or (fz + (b.rel or 0))
						if type(gnd) == "number" and (beadAbsZ - gnd) > 12 then
							floatingCount = floatingCount + 1
							if not worstFloat or (beadAbsZ - gnd) > worstFloat.above then
								worstFloat = { step = stepT, x = x, y = y, fz = fz, bx = b.x, by = b.y, absZ = beadAbsZ, grounded = b.z ~= nil, gnd = gnd, above = beadAbsZ - gnd }
							end
						end
					end
				end
				local step = math.min(7, a)
				x, y = x + step * dn / a, y + step * dw / a
				place(m, x, y, 0)
			end
			emit({ checkedNearLip = checkedNearLip, floatingCount = floatingCount, worstFloat = worstFloat })
		end
	`);

	// Case 2 assertions
	assert.ok(res2.checked >= 3, `expected >=3 spiral ramp samples, got ${res2.checked}`);
	assert.equal(res2.wrongUphill, 0, `descending spiral ramp snapped to wrong deck / drew uphill: ${JSON.stringify(res2.samples)}`);

	// Case 4 assertions
	assert.ok(res4.checkedNearLip >= 1, `expected >=1 sample near Valley of Bones drop lip, got ${res4.checkedNearLip}`);
	assert.equal(res4.floatingCount, 0, `found ${res4.floatingCount} beads floating >12 yd above cliff drop ground: ${JSON.stringify(res4.worstFloat)}`);
});

test('5. Active lift legs are excluded from GroundTrail geometry so no flat line paints across Undercity shaft', () => {
	const [out] = runSmall(`
		Polestar.Set("nav.worldTrail", true)
		Polestar.Set("nav.worldTrailIndoors", true)
		stub.advance(2.1); stub.advance(0.5)
		local liftGeom = {
			legs = {
				{ kind = "lift", current = true, pts = { { 0, 1544.8, 240.6 }, { 0, 1553.1, 240.6 } } },
			},
		}
		local liftPaths = Trail.BuildPaths(liftGeom, false)
		local mixedGeom = {
			legs = {
				{ kind = "walk", current = false, pts = { { 0, 1530, 240.6 }, { 0, 1544.8, 240.6 } } },
				{ kind = "lift", current = true, pts = { { 0, 1544.8, 240.6 }, { 0, 1553.1, 240.6 } } },
				{ kind = "walk", current = false, pts = { { 0, 1553.1, 240.6 }, { 0, 1580, 240.6 } } },
			},
		}
		local wholePaths = Trail.BuildPaths(mixedGeom, true)
		emit({
			liftCount = #liftPaths,
			wholeCount = #wholePaths,
			jumpLift = Trail.JUMP.lift == true,
		})
	`);
	assert.equal(out.jumpLift, true, 'Trail.JUMP.lift should be true');
	assert.equal(out.liftCount, 0, `active lift leg should emit 0 trail paths, got ${out.liftCount}`);
	assert.equal(out.wholeCount, 2, `wholeRoute should keep approach and departure walks while skipping the lift, got ${out.wholeCount}`);
});

test('7. Render.Probe guards nil player position without throwing arithmetic error', () => {
	const [out] = runSmall(`
		W.pin = { uiMapID = 1, position = { x = 0.5, y = 1.0 } }
		W.marker = true
		W.looking = true
		W.facing = 0
		W.yaw = 0
		W.pitch = math.rad(20)
		Polestar.Set("nav.worldTrail", true)
		stub.advance(2.1); stub.advance(0.5)
		stub.advance(0.05)
		local cs = R.CameraState()
		assert(cs.behind == true and type(cs.gx) == "number", "precondition: owned marker behind=true")
		local origPos = Polestar.Compat.GetPlayerWorldPosition
		Polestar.Compat.GetPlayerWorldPosition = function() return nil end
		local ok, res = pcall(R.Probe)
		Polestar.Compat.GetPlayerWorldPosition = origPos
		emit({ ok = ok, err = not ok and tostring(res) or nil })
	`);
	assert.equal(out.ok, true, `Render.Probe threw on nil player position: ${out.err}`);
});

test('8. Drop boundaries survive Chaikin smoothing and ribbon/chevron styles render without crossing drop gaps', () => {
	const [out] = runSmall(`
		local geom = {
			legs = {
				{
					kind = "walk",
					current = true,
					pts = {
						{ 0, 0, 0, 100 },
						{ 0, 20, 0, 100 },
						{ 0, 24, 0, 70, true },
						{ 0, 60, 0, 70 },
					},
				},
			},
		}
		local raw = Trail.BuildPaths(geom, false)[1]
		local sm = Trail.Smooth(raw, 2)
		assert(sm.drops and #sm.drops == 1, "drop preserved through Chaikin")
		local d = sm.drops[1]
		assert(math.abs(d.lipAt - 20) < 0.05 and math.abs(d.landAt - 24) < 0.05, "drop lip/landing preserved")
		assert(d.lipZ == 100 and d.landZ == 70, "drop Z preserved")

		-- Verify MapAlong maps start, mid, and end monotonically on a winding zigzag path.
		local zigPts = {}
		for i = 0, 40 do
			zigPts[#zigPts + 1] = { 0, i * 10, (i % 2 == 0) and 0 or 8 }
		end
		local zRaw = Trail.BuildPaths({ legs = { { kind = "walk", current = true, pts = zigPts } } }, false)[1]
		local zSm = Trail.Smooth(zRaw, 2)
		local short = zRaw.total - zSm.total
		local m0 = Trail.MapAlong(zSm, 0)
		local mMid = Trail.MapAlong(zSm, zRaw.total * 0.5)
		local mEnd = Trail.MapAlong(zSm, zRaw.total)

		-- Verify ribbon and chevrons render cleanly across a route with a confirmed drop (no errors, no mid-air beads).
		W.route = geom
		W.px, W.py, W.facing, W.yaw, W.pitch = 2, 0, 0, 0, math.rad(22)
		W.engine(function(_, x, y, out)
			if x <= 20.5 then out[1] = 100; out[-1] = 0; return 1
			elseif x >= 23.5 then out[1] = 70; out[-1] = 0; return 1
			else return 0 end
		end)
		Polestar.Set("nav.worldTrail", true)
		Polestar.Set("nav.worldTrailWaypoint", false)
		Polestar.Set("nav.worldTrailAhead", 3)
		Polestar.Set("nav.worldTrailLength", 45)
		local results = {}
		for _, mode in ipairs({ "sparkles", "ribbon", "chevrons" }) do
			Polestar.Set("nav.worldTrailStyle", mode)
			stub.advance(2.1); stub.advance(0.1)
			local _, shown = R.Fades()
			local midAir = 0
			for i = 1, shown and shown.n or 0 do
				local q = shown[i]
				if q and q.x and q.x > 20.2 and q.x < 23.8 then midAir = midAir + 1 end
			end
			results[mode] = { count = shown and shown.n or 0, midAir = midAir }
		end
		emit({
			short = short,
			m0 = m0,
			mMid = mMid,
			mEnd = mEnd,
			smTotal = zSm.total,
			results = results,
		})
	`);
	assert.ok(out.short > 20, `expected >20 yd zigzag shortening, got ${out.short}`);
	assert.equal(out.m0, 0);
	assert.ok(Math.abs(out.mMid - out.smTotal * 0.5) < 1.0, `midpoint mapping should stay centered: ${out.mMid} vs ${out.smTotal * 0.5}`);
	assert.ok(Math.abs(out.mEnd - out.smTotal) < 0.01);
	for (const mode of ['sparkles', 'ribbon', 'chevrons']) {
		assert.ok(out.results[mode].count > 0, `${mode} should render grounded beads around the cliff drop, got ${out.results[mode].count}`);
		assert.equal(out.results[mode].midAir, 0, `${mode} should emit 0 mid-air beads inside cliff drop gap`);
	}
});
