'use strict';
// Ground trail overhaul regression suite:
// - True 3D perspective ground ribbon & Breadcrumbs ground chevrons (SetVertexOffset + UV flow)
// - Width-vs-Length budget independence (#5820)
// - Zero-lag, zero-quantization uphill/downhill baked-strip feet anchor + monotone hill spline
// - Camera stability: d3 rounding cliff, walk-to-stand lock, zoom pitch invariance, calibrated
//   left-drag yaw orbit, full-Hz keyboard turning, race/sex/shapeshift pivots & ActionCam shoulder
// - Calm flicker-free breathing shimmer
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const files = [
	'Core/Init.lua',
	'Nav/WorldTrail.lua',
	'../Polestar_GroundTrail/Looks.lua',
	'Maps/RouteSparkle.lua',
	'../Polestar_GroundTrail/Math.lua',
	'../Polestar_GroundTrail/Terrain.lua',
	'../Polestar_GroundTrail/Render.lua',
];

function run(script, prelude = '') {
	const [r] = runAddon({
		stubs: ['stub_world_trail.lua'],
		addons: [{ name: 'Polestar', files }],
		script: `
local W = stub.worldTrail
W.install()
${prelude}
stub.login()
local NS = Polestar.WorldTrail
local T, R, Tr = NS.Trail, NS.Render, NS.Terrain
local function ok(cond, msg) if not cond then error(msg or "assertion failed", 2) end end
local function near(a, b, msg, eps)
	if type(a) ~= "number" or math.abs(a - b) > (eps or 1e-3) then
		error((msg or "mismatch") .. ": got " .. tostring(a) .. ", expected " .. tostring(b), 2)
	end
end
local function frame(dt) stub.advance(dt or 0.05) end
${script}
ok(#Polestar.Errors() == 0, "no runtime errors: " .. tostring(Polestar.Errors()[1]))
emit(true)
`,
	}).emitted;
	assert.equal(r, true);
}

test('OG Sparkles default (30 yd) uses crisp sparkle.tga, Ribbon paints unbroken stitched 3D quads, and Breadcrumbs draws ground chevrons', () => run(`
	Polestar.Set("nav.worldTrail", true)
	NS.ApplyPreset("stardust")
	near(NS.db.groundLength, 30, "default Stardust length is 30 yd")
	ok(NS.db.groundStyle == "sparkles", "default Stardust uses OG Sparkles style")
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom = 10, 0, 0, 0, 0.35, 14
	frame(2.1); frame(0.3)
	local gr = R.GroundFrame()
	ok((gr.ribbonUsed or 0) == 0 and (gr.chevUsed or 0) == 0, "OG Sparkles draws no ribbon or chevrons")
	ok(gr.used > 10 and gr.stars[1]:GetTexture():find("sparkle$"), "OG Sparkles uses crisp sparkle.tga: " .. tostring(gr.stars[1]:GetTexture()))

	-- Switch to Ribbon look: draws continuous stitched 3D ribbon quads with scrolling UV flow
	NS.ApplyPreset("ribbon")
	near(NS.db.groundLength, 45, "Ribbon length is 45 yd")
	frame(0.1)
	ok((gr.ribbonUsed or 0) >= 8, "Ribbon draws 3D ribbon segments: " .. tostring(gr.ribbonUsed))
	ok((gr.chevUsed or 0) == 0, "Ribbon hides Breadcrumbs chevrons")
	ok(gr.stars[1]:GetTexture():find("trail%-mote$"), "Ribbon uses soft trail-mote wisps")
	local bed1, flow1 = gr.ribbonBed[1], gr.ribbonFlow[1]
	ok(bed1:IsShown() and flow1:IsShown(), "ribbon bed and flow layers are visible")
	ok(bed1.vertexOffset and #bed1.vertexOffset == 8, "ribbon bed sets 4 vertex offsets")
	ok(flow1.texCoord and flow1.texCoord[4] > flow1.texCoord[3], "flow UV maps forward along path")
	local vTop0 = flow1.texCoord[3]
	frame(0.25)
	local vTop1 = gr.ribbonFlow[1].texCoord[3]
	ok(math.abs(vTop1 - vTop0) > 0.01, "flow UV scrolls forward over time")

	-- Sharp 90-deg curve + off-route merge: consecutive ribbon quads stay stitched with ZERO gaps/breaks.
	W.route = { legs = { { kind = "walk", current = true, pts = {
		{0, 0, 0}, {0, 18, 0}, {0, 22, 4}, {0, 22, 35}, {0, 45, 55}
	} } } }
	Polestar.Fire("NAV_ROUTE_GEOMETRY")
	W.px, W.py = 6, 3.5 -- 3.5 yd off-route so off-route merge is active
	frame(0.1); frame(0.3)
	ok((gr.ribbonUsed or 0) >= 8, "sharp off-route curve draws continuous ribbon: " .. tostring(gr.ribbonUsed))
	local function cornerOf(t, idx)
		local p = t.points[1]
		local minX, minY, bw, bh = p.x, p.y, t:GetWidth(), t:GetHeight()
		local vo = t.vertexOffset
		if idx == 1 then return minX + vo[1], minY + bh + vo[2]
		elseif idx == 2 then return minX + vo[3], minY + vo[4]
		elseif idx == 3 then return minX + bw + vo[5], minY + bh + vo[6]
		else return minX + bw + vo[7], minY + vo[8] end
	end
	for i = 1, gr.ribbonUsed - 1 do
		local ulx, uly = cornerOf(gr.ribbonBed[i], 1)
		local urx, ury = cornerOf(gr.ribbonBed[i], 3)
		local llx, lly = cornerOf(gr.ribbonBed[i + 1], 2)
		local lrx, lry = cornerOf(gr.ribbonBed[i + 1], 4)
		local function dist2(ax, ay, bx, by) return math.sqrt((ax - bx) ^ 2 + (ay - by) ^ 2) end
		local sameOrder = dist2(ulx, uly, llx, lly) < 0.05 and dist2(urx, ury, lrx, lry) < 0.05
		local swapped = dist2(ulx, uly, lrx, lry) < 0.05 and dist2(urx, ury, llx, lly) < 0.05
		ok(sameOrder or swapped, "ribbon quads " .. i .. " and " .. (i + 1) .. " stitch seamlessly with zero gap")
	end

	-- Near-plane clipping: a segment crossing behind the near plane clips smoothly instead of dropping.
	local cam = T.Camera(0, 0.25, 4, T.Focal(90, 1080), 1920, 1080, 1.8)
	local ulx, uly, llx, lly, urx, ury, lrx, lry, midD, vNear = T.ProjectQuad(
		cam, -4, 0.6, 0, -4, -0.6, 0, 12, 0.6, 0, 12, -0.6, 0
	)
	ok(ulx ~= nil and vNear > 0 and vNear < 0.96, "near-plane clip returns valid quad with vNear=" .. tostring(vNear))
	ok(midD > 0.5, "clipped quad midDepth stays in front of camera")

	-- Switch to Breadcrumbs: hides continuous ribbon, shows perspective ground chevrons.
	NS.ApplyPreset("breadcrumbs")
	frame(0.1)
	ok((gr.ribbonUsed or 0) == 0, "Breadcrumbs hides continuous ribbon")
	ok((gr.chevUsed or 0) >= 4, "Breadcrumbs renders 3D ground chevrons: " .. tostring(gr.chevUsed))
	ok(not gr.ribbonBed[1]:IsShown(), "hidden ribbon beds are actually hidden")
	ok(gr.ribbonChev[1]:IsShown() and gr.ribbonChev[1].vertexOffset ~= nil, "chevron uses SetVertexOffset")
`));

test('cross-slope banking tilts 3D ribbon edges onto cached side-hills without touching engine or smearing cliffs', () => run(`
	-- Tilted side-hill (0.25 grade in Y) with a 10 yd cliff past y = 8
	local reads = 0
	W.engine(function(c, x, y, out)
		reads = reads + 1
		local z = y > 8 and 112 or (100 + y * 0.25)
		out[1], out[-1] = z, 0
		return 1
	end)
	Tr.Begin(0, 10, 0, GetTime() + 1, true)
	local cs = 1600 / 3 / 128
	for gx = 0, 40, cs do
		for gy = -12, 16, cs do Tr.Cell(gx + cs * 0.5, gy + cs * 0.5) end
	end
	local readsBefore = reads
	local zLeft = Tr.CrossHeight(20, 2.5, 100, 1.5)
	local zRight = Tr.CrossHeight(20, -2.5, 100, 1.5)
	local zCliff = Tr.CrossHeight(20, 10.5, 100, 1.5)
	near(reads, readsBefore, "CrossHeight is strictly cached-only (zero engine reads)")
	ok(zLeft > 100.1 and zRight < 99.9, "CrossHeight banks left/right on side-hill: L=" .. tostring(zLeft) .. " R=" .. tostring(zRight))
	near(zCliff, 100, "CrossHeight rejects 12 yd cliff jump and stays at reference height")
`));

test('widening Width never amputates requested Length (#5820)', () => run(`
	Polestar.Set("nav.worldTrail", true)
	NS.ApplyPreset("lantern")
	Polestar.Set("nav.worldTrailStyle", "ribbon")
	Polestar.Set("nav.worldTrailLength", 80)
	Polestar.Set("nav.worldTrailGap", 0.6)
	Polestar.Set("nav.worldTrailMax", 200)
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom = 10, 0, 0, 0, 0.34, 16
	frame(2.1)

	local function farthestAlong(widthVal)
		Polestar.Set("nav.worldTrailWidth", widthVal)
		local farX = 0
		local orig = T.Project
		T.Project = function(cam, ox, oy, oz)
			if ox > farX then farX = ox end
			return orig(cam, ox, oy, oz)
		end
		frame(0.05)
		T.Project = orig
		return farX, R.GroundFrame().ribbonUsed
	end

	local farNarrow, ribNarrow = farthestAlong(0.5)
	local farWide, ribWide = farthestAlong(3.0)
	ok(farNarrow > 72, "narrow trail reaches full 80 yd length: " .. farNarrow)
	ok(farWide > 72, "wide trail (#5820) still reaches full 80 yd length: " .. farWide)
	ok(ribNarrow >= 10 and ribWide >= 10, "3D ground ribbon spans full path at both widths")
`));

test('riding an epic mount up an 18-deg baked hill has zero quantization lag while preserving smooth Catmull-Rom hills', () => run(`
	-- Monotone Catmull-Rom check: smooth on hill crests, exact on linear ramps, crisp on stairs.
	local hill = { stripYd = 2, m = 7, coverage = 12, strip = { 0, 1, 2, 2.5, 2, 1, 0 } }
	local midCrest = T.BakedHeight(hill, 5)
	ok(midCrest > 2.25 and midCrest <= 2.5, "monotone spline rounds crest smoothly without overshoot: " .. tostring(midCrest))
	local ramp = { stripYd = 2, m = 5, coverage = 8, strip = { 10, 12, 14, 16, 18 } }
	near(T.BakedHeight(ramp, 3.5), 13.5, "exact on linear slopes", 1e-9)
	local stair = { stripYd = 2, m = 5, coverage = 8, strip = { 10, 10, 14, 14, 14 } }
	near(T.BakedHeight(stair, 3), 12, "falls back to linear on steep > 1.6 yd steps", 1e-9)

	-- Epic mount 14 yd/s riding up an 18-deg slope with 2-yd quantized walk.Floor
	Polestar.Set("nav.worldTrail", true)
	Polestar.Set("nav.worldTrailWidth", 0)
	Polestar.Set("nav.worldTrailSight", false)
	local grade = math.tan(math.rad(18))
	local function zFn(x) return 100 + x * grade end
	local xs, ys, zs, dists, strip = {}, {}, {}, {}, {}
	for i = 0, 80 do
		xs[i + 1], ys[i + 1], zs[i + 1], dists[i + 1] = i * 2, 0, zFn(i * 2), i * 2
	end
	for i = 0, 160 do strip[i + 1] = zFn(i) end
	local snap = { c = 0, n = 81, m = 161, stripYd = 1, xs = xs, ys = ys, zs = zs, distances = dists, strip = strip, generation = 7 }
	local along = 4
	local progress = { sourceAlong = along, off = 0, generation = 7, px = along, py = 0 }
	Polestar.Nav.walk = {
		WorldTrail = function() return snap, progress end,
		Floor = function(c, x, y) return math.floor(zFn(x) / 2 + 0.5) * 2 end,
	}
	W.route = { legs = { { kind = "walk", current = true, pts = { {0, 0, 0}, {0, 160, 0} } } } }
	Polestar.Fire("NAV_ROUTE_GEOMETRY")
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom, W.speed = along, 0, 0, 0, 0.35, 15, 14
	frame(2.1)

	local maxErr = 0
	local orig = T.Project
	T.Project = function(cam, ox, oy, oz)
		if ox > 2 then
			local err = math.abs(oz - (zFn(W.px + ox) - zFn(W.px)))
			if err > maxErr then maxErr = err end
		end
		return orig(cam, ox, oy, oz)
	end
	for _ = 1, 90 do
		local dt = 1 / 60
		along = along + 14 * dt
		W.px = along
		progress.sourceAlong, progress.px = along, along
		stub.advance(dt, dt)
	end
	T.Project = orig
	ok(maxErr < 0.05, "epic mount uphill ground error eliminated (was 1.56 yd): " .. tostring(maxErr))
`));

test('d3 rounding jitter never triggers the square-root pitch cliff and walk-to-stand holds pitch steady', () => run(`
	Polestar.Set("nav.worldTrail", true)
	W.marker = true
	W.pin = { uiMapID = 1, position = { x = 0.5, y = 1 } } -- (200, 0)
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom, W.speed = 50, 0, 0, 0, 0.35, 15, 0
	W.markerZ = 0
	frame(2.1); frame(0.1)
	near(R.CameraState().pitch, 0.35, "initial pitch locked", 1e-3)

	-- Inject 1.2 yd distance rounding jitter at d2 = 150 (previously jumped h from 0 to 19 yd!)
	W.distance = 151.2
	frame(0.05)
	near(R.CameraState().pitch, 0.35, "d3 rounding jitter does not snap pitch", 0.005)
	W.distance = nil

	-- Walk up a hill to learn lift = 6 yd, then stop standing still with slight d3 rounding offset
	W.speed = 7
	for i = 1, 20 do
		W.px = W.px + 0.35
		W.markerZ = i * 0.3
		frame(0.05)
	end
	near(R.CameraState().pitch, 0.35, "walking holds pitch", 1e-3)
	W.speed = 0
	local d2 = 200 - W.px
	W.distance = math.sqrt(d2 * d2 + 6 * 6) + 1.1 -- slight client rounding
	frame(0.05)
	near(R.CameraState().pitch, 0.35, "walk-to-stand transition holds pitch without snapping", 0.008)
`));

test('far 2.3 km uphill waypoint measures its elevation instead of forcing h=0 and tilting trail into sky', () => run(`
	Polestar.Set("nav.worldTrail", true)
	W.marker = true
	W.pin = { uiMapID = 1, position = { x = 0.5, y = 1 } } -- (200, 0)
	-- First lock near shallow pitch 0.14 on a level pin, then target a 2.3 km uphill (+150 yd) waypoint.
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom, W.speed = 50, 0, 0, 0, 0.14, 15, 0
	W.markerZ = 0
	frame(2.1); frame(0.1)
	near(R.CameraState().pitch, 0.14, "initial shallow pitch locked", 0.005)
	W.px = -2100 -- d2 = 2300 yd from (200, 0)
	W.markerZ = 150 -- +150 yd uphill -> d3 - d2 ~ 4.89 yd (ignored by old d2*0.012 = 27.6 yd!)
	W.distance = math.sqrt(2300 * 2300 + 150 * 150)
	frame(0.1); frame(0.1)
	near(R.CameraState().pitch, 0.14, "far 2.3 km uphill waypoint keeps true shallow pitch", 0.01)
	ok(R.CameraState().dz > 100, "measures real uphill height instead of h=0: dz=" .. tostring(R.CameraState().dz))
`));

test('faster mouse calibration enables calibrated left-drag yaw orbit without hiding the trail', () => run(`
	GetMouseFoci = function() return {} end
	W.cursor = { 0, 0 }
	Polestar.Set("nav.worldTrail", true)
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom, W.speed = 10, 0, 0, 0, 0.38, 15, 0
	frame(2.1)
	ok(R.Probe().mouseTilt == nil, "starts uncalibrated")

	-- Short 72-px right-drag stroke (old SEGMENT=160 ignored this; new SEGMENT=56 calibrates cleanly)
	local K = -0.004
	W.looking = true
	for _ = 1, 6 do
		W.cursor = { 12, 0 }
		W.facing = W.facing + 12 * K
		W.yaw = W.facing
		frame(0.05)
	end
	W.cursor = { 0, 0 }; frame(0.05); frame(0.05)
	W.looking = false; frame(0.05)
	ok(R.Probe().mouseFrom == "turning", "calibrated quickly from short 72-px turn")

	-- Now hold LeftButton on the world for 0.40s (> LEFT_HOLD 0.20s) while orbiting horizontally
	local startYaw = R.CameraState().yaw
	W.left = true
	for _ = 1, 8 do
		W.cursor = { 10, 0 }
		frame(0.05)
	end
	W.cursor = { 0, 0 }
	ok(not R.CameraState().turned, "calibrated world left-drag does not hide trail")
	ok(R.GroundFrame().used > 0, "trail remains visible during calibrated left-drag orbit")
	near(R.CameraState().yaw - startYaw, 80 * K, "yaw integrates left-drag orbit smoothly", 0.02)
	W.left = false; frame(0.05)
`));

test('mouse-wheel zoom keeps pitch locked unless ActionCam dynamic pitch is enabled, and keyboard turning paints at full Hz', () => run(`
	Polestar.Set("nav.worldTrail", true)
	W.marker = true
	W.pin = { uiMapID = 1, position = { x = 0.5, y = 1 } }
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom, W.speed = 10, 0, 0, 0, 0.36, 15, 7
	frame(2.1); frame(0.1)
	-- Learn a lift offset while walking
	W.markerZ = 5
	for _ = 1, 6 do W.px = W.px + 0.35; frame(0.05) end
	near(R.CameraState().pitch, 0.36, "pitch held while walking", 1e-3)

	-- Scroll zoom smoothly from 15 -> 22 -> 10 while walking with test_cameraDynamicPitch off
	stub.cvars.test_cameraDynamicPitch = "0"
	for _, z in ipairs({ 17, 20, 22, 16, 10 }) do
		W.zoom = z
		W.px = W.px + 0.35
		frame(0.05)
		near(R.CameraState().pitch, 0.36, "zooming to " .. z .. " preserves held pitch", 1e-3)
	end

	-- Holding Right Mouse Button to run straight (dy == 0) keeps pitch locked & stiff over marker jitter
	W.cursor = { 0, 0 }
	W.marker = true
	W.pin = { uiMapID = 1, position = { x = 0.5, y = 1 } }
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom, W.speed = 20, 0, 0, 0, 0.36, 15, 7
	W.looking = true; W.right = true
	frame(0.05)
	for i = 1, 10 do
		W.px = W.px + 0.35
		-- Simulate +/-2 px marker vertical wobble while running straight with RMB held (dy == 0)
		local cam0 = T.Camera(0, 0.36, 15, T.Focal(90, 1080), 1920, 1080, T.PivotHeight())
		local mx, my = T.Project(cam0, 200 - W.px, 0, 0)
		W.center = { mx, my + ((i % 2 == 0) and 2 or -2) }
		frame(0.05)
		near(R.CameraState().pitch, 0.36, "RMB-hold running with dy==0 keeps pitch locked stiff", 0.002)
	end
	W.center = nil; W.looking = false; W.right = false; W.cursor = nil

	-- Keyboard turning in place (speed == 0, facing changing) runs at full 60 Hz display rate
	W.marker = false; W.speed = 0
	local paints = 0
	local origProj = T.Project
	T.Project = function(...) paints = paints + 1; return origProj(...) end
	-- Stationary for 0.5s at 120 Hz ticks -> capped to ~20 paints (40 Hz)
	for _ = 1, 60 do stub.advance(1 / 120, 1 / 120) end
	local idlePaints = paints
	paints = 0
	-- Keyboard turning for 0.5s at 120 Hz ticks -> paints every tick (~3x more frames)
	for _ = 1, 60 do
		W.facing = W.facing + 0.01
		stub.advance(1 / 120, 1 / 120)
	end
	local turnPaints = paints
	T.Project = origProj
	ok(turnPaints > idlePaints * 2, "keyboard turning paints at full display rate: turn=" .. turnPaints .. " vs idle=" .. idlePaints)
`));

test('Forever DB2 race/sex/shapeshift PivotHeight, ActionCam over-shoulder offset, boomFloor, and reduced flicker', () => run(`
	-- Race / sex / shapeshift pivots
	local race, sex, form, mounted = "Skyborne", 2, 0, false
	UnitRace = function() return race, race end
	UnitSex = function() return sex end
	GetShapeshiftFormID = function() return form end
	IsMounted = function() return mounted end
	near(T.PivotHeight(), 1.72, "Skyborne male pivot")
	sex = 3
	near(T.PivotHeight(), 1.66, "Skyborne female pivot")
	race, sex = "Tauren", 2
	near(T.PivotHeight(), 2.35, "Tauren male pivot")
	sex = 3
	near(T.PivotHeight(), 2.05, "Tauren female pivot")
	form = 1 -- Cat Form
	near(T.PivotHeight(), 1.20, "Druid Cat Form pivot")
	form = 5 -- Bear Form
	near(T.PivotHeight(), 1.55, "Druid Bear Form pivot")
	form = 16 -- Ghost Wolf
	near(T.PivotHeight(), 1.35, "Shaman Ghost Wolf pivot")
	form = 31 -- Moonkin Form
	near(T.PivotHeight(), 2.25, "Druid Moonkin Form pivot")
	mounted = true -- mounted overrides shapeshift
	near(T.PivotHeight(), 2.05 + 0.85, "Mounted overrides form pivot")
	UnitRace, UnitSex, GetShapeshiftFormID, IsMounted = nil, nil, nil, nil

	-- ActionCam over-the-shoulder offset & boomFloor behind-camera slope lift
	local focal = T.Focal(90, 1080)
	T.shoulderOffset, T.boomFloor = 0, nil
	local baseCam = T.Camera(0, 0.3, 15, focal, 1920, 1080, 1.8)
	T.shoulderOffset = 1.5
	local shCam = T.Camera(0, 0.3, 15, focal, 1920, 1080, 1.8)
	near(shCam.y - baseCam.y, -1.5, "shoulder offset shifts camera right along ry=-1", 1e-6)
	T.shoulderOffset = 0
	T.boomFloor = 1.0
	local upCam = T.Camera(0, -0.5, 15, focal, 1920, 1080, 1.8)
	near(upCam.z, 1.0 + T.CAMERA_FLOOR, "boomFloor lifts tilted-up camera onto rising slope behind player", 1e-6)
	T.boomFloor = nil

	-- Reduced temporal brightness flicker on default stardust look
	Polestar.Set("nav.worldTrail", true)
	NS.ApplyPreset("stardust")
	Polestar.Set("nav.worldTrailFlow", 0)
	Polestar.Set("nav.worldTrailWidth", 0)
	W.px, W.py, W.yaw, W.facing, W.pitch, W.zoom, W.speed = 10, 0, 0, 0, 0.38, 15, 0
	frame(2.1); frame(0.3)
	local gr = R.GroundFrame()
	local lo, hi = math.huge, 0
	for _ = 1, 120 do
		stub.advance(1 / 30, 1 / 30)
		local a = gr.stars[5]:GetAlpha()
		if a < lo then lo = a end
		if a > hi then hi = a end
	end
	local swing = (hi - lo) / math.max(hi, 1e-6)
	ok(swing < 0.35, "temporal brightness swing drastically calmer than 64% strobe: " .. tostring(swing))
`));
