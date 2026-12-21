-- Camera world-trail geometry, adapted from accepted ForeverSparkleTrail 0.4.8.
-- Loaded on demand with the rest of Polestar_GroundTrail (Nav/WorldTrail.lua in Polestar is its door).
local ns = Polestar
local NS = ns.WorldTrail
local Trail = {}
NS.Trail = Trail

local floor, sqrt, sin, abs, pi = math.floor, math.sqrt, math.sin, math.abs, math.pi

-- Legs that jump instead of travel: nothing to sparkle along.
Trail.JUMP = { hearth = true, teleport = true, portal = true, lift = true }

local function newPath(c, kind, current)
	return { c = c, kind = kind, current = current, xs = {}, ys = {}, cum = {}, n = 0, total = 0 }
end

local function add(path, x, y, z, drop, oc)
	local n = path.n
	if n > 0 then
		local dx, dy = x - path.xs[n], y - path.ys[n]
		local d = sqrt(dx * dx + dy * dy)
		if d < 0.01 and not drop then return end
		path.total = path.total + d
	end
	n = n + 1
	path.n = n
	path.xs[n], path.ys[n], path.cum[n] = x, y, path.total
	if oc ~= nil then
		if not path.origCum then path.origCum = {} end
		path.origCum[n] = oc
	end
	if z ~= nil then
		if not path.zs then path.zs = {} end
		path.zs[n] = z
	end
	if drop and n >= 2 then
		if not path.dropAt then path.dropAt = {} end
		path.dropAt[n] = true
		if not path.drops then path.drops = {} end
		local zs = path.zs
		path.drops[#path.drops + 1] = {
			lipAt = path.cum[n - 1],
			landAt = path.cum[n],
			lipZ = zs and type(zs[n - 1]) == "number" and zs[n - 1] or nil,
			landZ = zs and type(zs[n]) == "number" and zs[n] or nil,
		}
	end
end

-- Paths in travel order, one per leg and continent (a leg is split where it
-- changes continent). wholeRoute = false keeps only the leg being travelled.
-- A path keeps its leg's `unrouted`: a straight line where the walking router
-- found no way to the goal (Nav/Walk.lua), not a route to draw as one.
function Trail.BuildPaths(geometry, wholeRoute)
	local out = {}
	local legs = type(geometry) == "table" and type(geometry.legs) == "table" and geometry.legs or nil
	if not legs then return out end
	local anyCurrent = false
	for i = 1, #legs do
		if type(legs[i]) == "table" and legs[i].current then anyCurrent = true break end
	end
	for i = 1, #legs do
		local leg = legs[i]
		local isCurrent = type(leg) == "table" and (leg.current or (not anyCurrent and i == 1)) or false
		if type(leg) == "table" and type(leg.pts) == "table" and not Trail.JUMP[leg.kind]
			and not leg.preview and (wholeRoute or isCurrent) then
			local path
			for _, p in ipairs(leg.pts) do
				local c, x, y, z, drop
				if type(p) == "table" then c, x, y, z, drop = p[1], p[2], p[3], p[4], p[5] end
				if c ~= nil and type(x) == "number" and type(y) == "number"
					and x == x and y == y and math.abs(x) < math.huge and math.abs(y) < math.huge then
					if not path or path.c ~= c then
						if path and path.n >= 2 then out[#out + 1] = path end
						path = newPath(c, leg.kind, isCurrent)
						path.unrouted = leg.unrouted == true or nil
						if leg.walkLive then
							path.walkLive, path.walkGen, path.walkAlongOffset = true, leg.walkGen, leg.walkAlongOffset or 0
						end
					end
					local vz = (type(z) == "number" and z == z and abs(z) < math.huge) and z or nil
					add(path, x, y, vz, drop == true or nil)
				end
			end
			if path and path.n >= 2 then out[#out + 1] = path end
		end
	end
	return out
end

-- Read-only adapter for Walk.WorldTrail's accepted, untrimmed snapshot.
-- Strip spacing is in original 2D yards, not smoothed or 3D path distance.
-- The producer sampled before XY quantization: this is approximate alignment.
local function finite(v)
	return type(v) == "number" and v == v and abs(v) < math.huge
end
function Trail.BakedPath(s)
	if type(s) ~= "table" or type(s.xs) ~= "table" or type(s.ys) ~= "table"
		or type(s.distances) ~= "table" or type(s.strip) ~= "table"
		or not finite(s.n) or s.n < 2 or s.n % 1 ~= 0
		or not finite(s.m) or s.m < 2 or s.m % 1 ~= 0
		or not finite(s.stripYd) or s.stripYd <= 0 then return nil end
	-- Validate once per snapshot, not once per sprite or paint. Missing values
	-- cannot become a fabricated continuous profile in HeightsAhead().
	if s.distances[1] ~= 0 then return nil end
	for i = 1, s.n do
		if not finite(s.xs[i]) or not finite(s.ys[i]) or not finite(s.distances[i])
			or (i > 1 and s.distances[i] < s.distances[i - 1]) then return nil end
	end
	for i = 1, s.m do if not finite(s.strip[i]) then return nil end end
	local total = s.distances[s.n]
	if total <= 0 then return nil end
	return { c = s.c, kind = "walk", current = true, xs = s.xs, ys = s.ys,
		cum = s.distances, n = s.n, total = total, strip = s.strip, m = s.m,
		stripYd = s.stripYd, coverage = math.min(total, (s.m - 1) * s.stripYd) }
end

function Trail.BakedHeight(path, along)
	if not path or not path.strip or type(along) ~= "number" or along ~= along
		or along < 0 or along > path.coverage then return nil end
	local u = along / path.stripYd
	local m = path.m
	local i = math.min(floor(u) + 1, m - 1)
	local s = path.strip
	local a, b = s[i], s[i + 1]
	if type(a) ~= "number" or type(b) ~= "number" or a ~= a or b ~= b
		or abs(a) == math.huge or abs(b) == math.huge then return nil end
	local t = u - (i - 1)
	-- Gentle Catmull-Rom smoothing across continuous slopes so hill crests and valleys bend
	-- smoothly instead of kinking every 2 yd, falling back to linear on steep stairs or drops.
	if t > 0 and t < 1 and i > 1 and i + 2 <= m then
		local p0, p3 = s[i - 1], s[i + 2]
		if type(p0) == "number" and type(p3) == "number"
			and p0 == p0 and p3 == p3 and abs(p0) < math.huge and abs(p3) < math.huge then
			local d0, d1, d2 = a - p0, b - a, p3 - b
			if abs(d0) <= 1.6 and abs(d1) <= 1.6 and abs(d2) <= 1.6 then
				local t2 = t * t
				local t3 = t2 * t
				-- Monotone Catmull-Rom (Fritsch-Carlson): exact on linear ramps, C1-smooth on hills/valleys, zero overshoot.
				local m0 = (d0 * d1 > 0) and ((d0 + d1) * 0.5) or 0
				local m1 = (d1 * d2 > 0) and ((d1 + d2) * 0.5) or 0
				local lim0 = 2 * math.min(abs(d0), abs(d1))
				if abs(m0) > lim0 then m0 = m0 > 0 and lim0 or -lim0 end
				local lim1 = 2 * math.min(abs(d1), abs(d2))
				if abs(m1) > lim1 then m1 = m1 > 0 and lim1 or -lim1 end
				local h00 = 2 * t3 - 3 * t2 + 1
				local h10 = t3 - 2 * t2 + t
				local h01 = -2 * t3 + 3 * t2
				local h11 = t3 - t2
				return h00 * a + h10 * m0 + h01 * b + h11 * m1
			end
		end
	end
	return a + (b - a) * t
end

-- How far along the path (yards) the point nearest (x, y) is, and how far
-- from the path that point is; nil when the path is on another continent.
-- hint: yards along the path the point was last near; only the stretch around
-- it is searched (a long route is thousands of points), the whole path when
-- the point is not found near it.
local WINDOW = 60
local function segmentAt(cum, n, along)
	local lo, hi = 1, n
	while hi - lo > 1 do
		local mid = floor((lo + hi) / 2)
		if cum[mid] <= along then lo = mid else hi = mid end
	end
	return lo
end

function Trail.Nearest(path, c, x, y, hint)
	if not path or path.c ~= c or path.n < 2 then return nil end
	if hint then
		local i1 = segmentAt(path.cum, path.n, hint - WINDOW)
		local i2 = segmentAt(path.cum, path.n, hint + WINDOW)
		local along, d = Trail.NearestIn(path, x, y, i1, math.min(i2, path.n - 1))
		if along and d <= 30 then return along, d end
	end
	return Trail.NearestIn(path, x, y, 1, path.n - 1)
end

function Trail.NearestIn(path, x, y, from, to)
	local xs, ys, cum = path.xs, path.ys, path.cum
	local best, bestAlong = math.huge, 0
	for i = from, to do
		local ax, ay = xs[i], ys[i]
		local dx, dy = xs[i + 1] - ax, ys[i + 1] - ay
		local len2 = dx * dx + dy * dy
		local t = len2 > 0 and ((x - ax) * dx + (y - ay) * dy) / len2 or 0
		if t < 0 then t = 0 elseif t > 1 then t = 1 end
		local qx, qy = ax + dx * t, ay + dy * t
		local d2 = (x - qx) * (x - qx) + (y - qy) * (y - qy)
		if d2 < best then
			best, bestAlong = d2, cum[i] + (cum[i + 1] - cum[i]) * t
		end
	end
	return bestAlong, sqrt(best)
end

-- Local projection of (x, y) onto `path` strictly within `reach` yards along the curve of `hint`.
-- Never falls back to a full-path scan, so a U-turn cannot jump to its return branch.
function Trail.NearestLocal(path, x, y, hint, reach)
	if not path or path.n < 2 or type(hint) ~= "number" then return nil end
	local cum, xs, ys, n = path.cum, path.xs, path.ys, path.n
	local loA = hint - reach
	if loA < 0 then loA = 0 elseif loA > path.total then loA = path.total end
	local hiA = hint + reach
	if hiA < 0 then hiA = 0 elseif hiA > path.total then hiA = path.total end
	local i1 = segmentAt(cum, n, loA)
	local i2 = segmentAt(cum, n, hiA)
	if i2 >= n then i2 = n - 1 end
	local best, bestAlong = math.huge, hint
	for i = i1, i2 do
		local c0, c1 = cum[i], cum[i + 1]
		local seg = c1 - c0
		local ax, ay = xs[i], ys[i]
		local dx, dy = xs[i + 1] - ax, ys[i + 1] - ay
		local len2 = dx * dx + dy * dy
		local t = len2 > 0 and ((x - ax) * dx + (y - ay) * dy) / len2 or 0
		local tMin = seg > 0 and (loA - c0) / seg or 0
		local tMax = seg > 0 and (hiA - c0) / seg or 1
		if tMin < 0 then tMin = 0 end
		if tMax > 1 then tMax = 1 end
		if t < tMin then t = tMin elseif t > tMax then t = tMax end
		local qx, qy = ax + dx * t, ay + dy * t
		local d2 = (x - qx) * (x - qx) + (y - qy) * (y - qy)
		if d2 < best then
			best, bestAlong = d2, c0 + seg * t
		end
	end
	return bestAlong, sqrt(best)
end

-- Shared map/world sparkle arithmetic; raw geometry and nearest differ above.
local Sparkle = ns.RouteSparkle
Trail.PointAt, Trail.Emit = Sparkle.PointAt, Sparkle.Emit
Trail.Hash, Trail.Sparkle = Sparkle.Hash, Sparkle.Twinkle
local STYLE_KEYS = {
	sparkleIntensity = "intensity", sparkleDensity = "density", sparkleSubtlety = "subtlety",
	sparkleSize = "size", sparkleFlow = "speed", sparkleMax = "maxSparkles", sparkleColor = "color",
}
function Trail.Style(db)
	return Sparkle.Style(function(key)
		local field = STYLE_KEYS[key]
		if field then return db[field] end
		if key == "sparkleLater" then return false end
	end)
end

function Trail.DistanceFade(yards, length, amount)
	if not length or length <= 0 then return 1 end
	local u = yards / length
	if u < 0 then u = 0 elseif u > 1 then u = 1 end
	return 1 - (amount or 0) * u ^ 0.8
end

Trail.PIVOT = 1.8 -- yards above the feet the camera turns about (default human/standing)
Trail.CAMERA_FLOOR = 0.3 -- yards above the feet the camera stays when the view is turned up
Trail.pivotInPlace = false -- the game's Smart Pivot setting, as the painter last read it
Trail.shoulderOffset = 0 -- ActionCam test_cameraOverShoulder horizontal offset (0 when off)
Trail.boomFloor = nil -- optional ground height behind the player relative to feet (nil: level)

-- Playable race camera pivot heights (yards above feet), verified against Forever's model tables.
local RACE_PIVOT = {
	Gnome = 1.25, Goblin = 1.25, Vulpera = 1.25, Mechagnome = 1.25,
	Dwarf = 1.55, DarkIronDwarf = 1.55, EarthenDwarf = 1.55,
	Scourge = 1.65, BloodElf = 1.7, VoidElf = 1.7, Skyborne = 1.72,
	Orc = 1.85, MagharOrc = 1.85,
	NightElf = 2.0, Troll = 2.0, ZandalariTroll = 2.05, Worgen = 2.0,
	KulTiran = 2.05, Pandaren = 2.02, Nightborne = 2.05,
	Draenei = 2.1, LightforgedDraenei = 2.1,
	Tauren = 2.35, HighmountainTauren = 2.35,
}

-- Female model height adjustments for races with notable male/female camera pivot differences.
local RACE_PIVOT_FEMALE = {
	Human = 1.72, Orc = 1.75, MagharOrc = 1.75, Dwarf = 1.48, DarkIronDwarf = 1.48,
	NightElf = 1.92, Tauren = 2.05, HighmountainTauren = 2.05, Draenei = 1.95,
	LightforgedDraenei = 1.95, Skyborne = 1.66, BloodElf = 1.66, VoidElf = 1.66,
	Pandaren = 1.90, KulTiran = 1.92,
}

-- Shapeshift form camera pivot heights from SpellShapeshiftForm / CreatureModelData.
local FORM_PIVOT = {
	[1] = 1.20,  -- Cat Form
	[2] = 2.15,  -- Tree Form
	[3] = 1.15,  -- Travel Form
	[4] = 1.10,  -- Aquatic Form
	[5] = 1.55,  -- Bear Form
	[8] = 1.55,  -- Dire Bear Form
	[16] = 1.35, -- Ghost Wolf
	[22] = 2.30, -- Metamorphosis
	[31] = 2.25, -- Moonkin Form
}

-- Camera pivot height above the character's feet, adjusted for race, sex, shapeshift
-- forms, swimming and mounts. Returns Trail.PIVOT when the client does not expose state.
function Trail.PivotHeight()
	local h = Trail.PIVOT
	if UnitRace then
		local ok, _, file = pcall(UnitRace, "player")
		if ok and type(file) == "string" then
			if RACE_PIVOT[file] then h = RACE_PIVOT[file] end
			if UnitSex and RACE_PIVOT_FEMALE[file] then
				local sok, sex = pcall(UnitSex, "player")
				if sok and sex == 3 then h = RACE_PIVOT_FEMALE[file] end
			end
		end
	end
	if IsSwimming then
		local ok, swimming = pcall(IsSwimming)
		if ok and swimming then return 1.1 end
	end
	local mounted = false
	if IsMounted then
		local ok, m = pcall(IsMounted)
		if ok and m then mounted = true end
	end
	if not mounted and GetShapeshiftFormID then
		local ok, form = pcall(GetShapeshiftFormID)
		if ok and type(form) == "number" and FORM_PIVOT[form] then
			return FORM_PIVOT[form]
		end
	end
	if mounted then h = h + 0.85 end
	return h
end

-- Pixels per unit of tan(angle) for a screen width x height: cameraFov is
-- read as the angle from corner to corner of a 16:9 screen, the view widening
-- with the screen. Measured on wowf 1.60.1 at 2560x1440 from a recording of
-- the game's marker in a turn of the view under mouselook (the character
-- turns with the camera, so the facing gives the turn): the marker crossed
-- the screen at 1,410 to 1,480 px for each unit of tan, by its places at rest
-- and by the whole turn, where 90 degrees from corner to corner give 1,469.
-- Read as the angle from side to side (1,280) the marker went a tenth
-- further than the view could have turned it.
function Trail.Focal(fov, height)
	local v = math.atan(math.tan(math.rad(fov) / 2) * 9 / math.sqrt(16 * 16 + 9 * 9))
	return height / 2 / math.tan(v)
end

-- out: a table to fill and return (the painter keeps a few and fills them each paint); a new one without it.
function Trail.Camera(yaw, pitch, zoom, focal, width, height, pivot, out)
	local cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
	zoom = zoom and zoom > 0 and zoom or 0
	local fx, fy, fz = cp * cy, cp * sy, -sp
	local rx, ry = sy, -cy
	pivot = pivot or Trail.PIVOT
	local x, y, z = -zoom * fx, -zoom * fy, pivot - zoom * fz
	-- Turned up, the boom behind the character would end under the ground, and
	-- the game keeps the camera above it (level ground, or rising ground behind
	-- the character when known; the ground is never looked at from underneath).
	-- With Smart Pivot the camera rests where its boom met the ground and turns
	-- up there; without, it is drawn in along the boom, still looking over the character.
	local floorZ = Trail.CAMERA_FLOOR
	if Trail.boomFloor and Trail.boomFloor > 0 then
		local bf = Trail.boomFloor + Trail.CAMERA_FLOOR
		if bf < pivot - 0.15 then floorZ = bf end
	end
	local drop = pivot - floorZ
	if drop > 0 and fz > 0 and zoom * fz > drop then
		local back = Trail.pivotInPlace and sqrt(zoom * zoom - drop * drop) or drop / fz * cp
		x, y, z = -back * cy, -back * sy, floorZ
	end
	-- ActionCam over-the-shoulder horizontal camera shift (test_cameraOverShoulder).
	local shoulder = Trail.shoulderOffset
	if shoulder and shoulder ~= 0 and zoom > 0 then
		local sc = zoom < 4 and (zoom / 4) or 1
		x, y = x + rx * shoulder * sc, y + ry * shoulder * sc
	end
	out = out or {}
	out.x, out.y, out.z = x, y, z
	out.fx, out.fy, out.fz = fx, fy, fz
	out.rx, out.ry, out.rz = rx, ry, 0
	out.ux, out.uy, out.uz = sp * cy, sp * sy, cp
	out.focal, out.w, out.h = focal, width, height
	return out
end

-- Screen x, y (pixels from the bottom left) and depth (yards along the view) of
-- a point, or nil when it is behind or at the camera.
function Trail.Project(cam, x, y, z)
	local vx, vy, vz = x - cam.x, y - cam.y, (z or 0) - cam.z
	local depth = vx * cam.fx + vy * cam.fy + vz * cam.fz
	if depth < 0.5 then return nil end
	local right = vx * cam.rx + vy * cam.ry
	local up = vx * cam.ux + vy * cam.uy + vz * cam.uz
	return cam.w / 2 + right / depth * cam.focal, cam.h / 2 + up / depth * cam.focal, depth
end

-- Smooth position and centered-difference unit normal at `along` yards into `path`
-- (zero allocations): avoids sudden normal snaps at polyline vertices on curved ribbons.
function Trail.SmoothPointAt(path, along, span)
	local wx, wy, nx, ny = Trail.PointAt(path, along)
	local step = span or 1.5
	local lo = along - step
	if lo < 0 then lo = 0 end
	local hi = along + step
	if hi > path.total then hi = path.total end
	if hi - lo > 0.05 then
		local ax, ay = Trail.PointAt(path, lo)
		local bx, by = Trail.PointAt(path, hi)
		local dx, dy = bx - ax, by - ay
		local len = sqrt(dx * dx + dy * dy)
		if len > 1e-4 then
			nx, ny = -dy / len, dx / len
		end
	end
	return wx, wy, nx, ny
end

-- Projects a 3D ground ribbon quad (near-left, near-right, far-left, far-right relative to the player)
-- into screen pixels, clipping cleanly against the near plane so segments glide smoothly past the
-- bottom of the viewport without popping. Returns ULx, ULy, LLx, LLy, URx, URy, LRx, LRy, midDepth, vNear
-- (vNear in 0..1: 0 when unclipped, >0 when near edge was clipped) or nil when culled/degenerate.
local RIBBON_NEAR = 0.65
function Trail.ProjectQuad(cam, nlx, nly, nlz, nrx, nry, nrz, flx, fly, flz, frx, fry, frz)
	local cx, cy, cz = cam.x, cam.y, cam.z
	local fx, fy, fz = cam.fx, cam.fy, cam.fz
	local rx, ry = cam.rx, cam.ry
	local ux, uy, uz = cam.ux, cam.uy, cam.uz
	local focal, hw, hh = cam.focal, cam.w * 0.5, cam.h * 0.5

	local vnlx, vnly, vnlz = nlx - cx, nly - cy, nlz - cz
	local vnrx, vnry, vnrz = nrx - cx, nry - cy, nrz - cz
	local vflx, vfly, vflz = flx - cx, fly - cy, flz - cz
	local vfrx, vfry, vfrz = frx - cx, fry - cy, frz - cz

	local dNL = vnlx * fx + vnly * fy + vnlz * fz
	local dNR = vnrx * fx + vnry * fy + vnrz * fz
	local dFL = vflx * fx + vfly * fy + vflz * fz
	local dFR = vfrx * fx + vfry * fy + vfrz * fz

	if dFL < RIBBON_NEAR or dFR < RIBBON_NEAR then return nil end

	local vNear = 0
	if dNL < RIBBON_NEAR or dNR < RIBBON_NEAR then
		local tL = dNL < RIBBON_NEAR and (RIBBON_NEAR - dNL) / (dFL - dNL) or 0
		local tR = dNR < RIBBON_NEAR and (RIBBON_NEAR - dNR) / (dFR - dNR) or 0
		local t = tL > tR and tL or tR
		if t >= 0.96 then return nil end
		vnlx = vnlx + (vflx - vnlx) * t
		vnly = vnly + (vfly - vnly) * t
		vnlz = vnlz + (vflz - vnlz) * t
		vnrx = vnrx + (vfrx - vnrx) * t
		vnry = vnry + (vfry - vnry) * t
		vnrz = vnrz + (vfrz - vnrz) * t
		dNL = dNL + (dFL - dNL) * t
		dNR = dNR + (dFR - dNR) * t
		vNear = t
	end

	local invNL, invNR, invFL, invFR = focal / dNL, focal / dNR, focal / dFL, focal / dFR
	local llx = hw + (vnlx * rx + vnly * ry) * invNL
	local lly = hh + (vnlx * ux + vnly * uy + vnlz * uz) * invNL
	local lrx = hw + (vnrx * rx + vnry * ry) * invNR
	local lry = hh + (vnrx * ux + vnry * uy + vnrz * uz) * invNR
	local ulx = hw + (vflx * rx + vfly * ry) * invFL
	local uly = hh + (vflx * ux + vfly * uy + vflz * uz) * invFL
	local urx = hw + (vfrx * rx + vfry * ry) * invFR
	local ury = hh + (vfrx * ux + vfry * uy + vfrz * uz) * invFR

	-- Reject quads completely outside the viewport with a small margin for clean edge clipping.
	local w, h = cam.w, cam.h
	if (ulx < -64 and urx < -64 and llx < -64 and lrx < -64)
		or (ulx > w + 64 and urx > w + 64 and llx > w + 64 and lrx > w + 64)
		or (uly < -64 and ury < -64 and lly < -64 and lry < -64)
		or (uly > h + 64 and ury > h + 64 and lly > h + 64 and lry > h + 64) then
		return nil
	end

	-- Reject bow-tie / degenerate quads: both triangles (UL,UR,LL) and (UR,LR,LL) must share winding.
	local c1 = (urx - ulx) * (lly - uly) - (ury - uly) * (llx - ulx)
	local c2 = (lrx - urx) * (lly - ury) - (lry - ury) * (llx - urx)
	if abs(c1) < 0.25 or abs(c2) < 0.25 or (c1 > 0) ~= (c2 > 0) then return nil end

	-- Ensure clockwise winding (c < 0 in y-up) so GPU back-face culling can never drop a quad.
	if c1 > 0 then
		ulx, urx = urx, ulx
		uly, ury = ury, uly
		llx, lrx = lrx, llx
		lly, lry = lry, lly
	end

	return ulx, uly, llx, lly, urx, ury, lrx, lry, (dNL + dNR + dFL + dFR) * 0.25, vNear
end

-- Projects a single 3D ribbon centerline station (x, y, z relative to player) and its unit lateral
-- direction (nx, ny, nz) at half-width `hw` into screen pixels. Using a tiny 0.20 yd lateral probe
-- avoids inside-corner self-intersection on sharp bends while preserving exact 3D perspective width
-- and pitch foreshortening. Returns sx, sy, depth, wx, wy (or nil, depth if behind near plane).
function Trail.ProjectStation(cam, x, y, z, nx, ny, nz, hw)
	local vx, vy, vz = x - cam.x, y - cam.y, z - cam.z
	local fx, fy, fz = cam.fx, cam.fy, cam.fz
	local depth = vx * fx + vy * fy + vz * fz
	if depth < RIBBON_NEAR then return nil, depth end
	local rx, ry = cam.rx, cam.ry
	local ux, uy, uz = cam.ux, cam.uy, cam.uz
	local focal, cx, cy = cam.focal, cam.w * 0.5, cam.h * 0.5
	local invD = focal / depth
	local sx = cx + (vx * rx + vy * ry) * invD
	local sy = cy + (vx * ux + vy * uy + vz * uz) * invD
	local probe = 0.20
	local px, py, pz = vx + nx * probe, vy + ny * probe, vz + nz * probe
	local dP = px * fx + py * fy + pz * fz
	if dP < RIBBON_NEAR then dP = depth end
	local invP = focal / dP
	local psx = cx + (px * rx + py * ry) * invP
	local psy = cy + (px * ux + py * uy + pz * uz) * invP
	local scale = hw / probe
	return sx, sy, depth, (psx - sx) * scale, (psy - sy) * scale
end

-- The height at which the point above (x, y) shows on screen row sy, or nil
-- when no height in front of the camera does (the row's ray runs level with
-- the point, or meets its upright behind the camera).
function Trail.HeightAt(cam, x, y, sy)
	local vx, vy = x - cam.x, y - cam.y
	local t = (sy - cam.h / 2) / cam.focal
	local along = vx * cam.fx + vy * cam.fy
	local den = cam.uz - t * cam.fz
	if abs(den) < 1e-6 then return nil end
	local vz = (t * along - (vx * cam.ux + vy * cam.uy)) / den
	if along + vz * cam.fz < 0.5 then return nil end
	return vz + cam.z
end

-- Where the client puts the marker of a place it cannot show, and what that
-- says of the view's tilt. Measured on wowf 1.60.1 from a recording of the
-- marker's frame (a full turn at a tilt the client had saved, then tilting
-- down from it): the marker is pinned to a rectangle PIN_INSET inside the
-- screen, and its place round that rectangle goes evenly with the place's
-- bearing. With the view tilted down by `pitch` and the place `bearing` round
-- from straight ahead, to either side:
--   up to `pitch`: along the top edge, from its middle to its corner;
--   for the next quarter turn: down the side edge, corner to corner;
--   from there to straight behind: along the bottom edge, corner to middle.
-- So a marker on a side edge or the bottom edge gives the tilt, once the
-- bearing is known: over the recorded turn the rule gave 20.5 degrees where
-- the client had saved 19.7, and it followed the view down to 83. The top
-- edge's share was not in the recording and is not read. A view turned up
-- pins the marker another way (to the bottom, mostly its corners), which
-- gives no tilt but does say the view is turned up.
Trail.PIN_INSET = 15

-- The tilt (radians, down positive) that pins the marker dx, dy from the
-- screen's centre for a place `bearing` radians round to the right of straight
-- ahead (left negative), on a pin rectangle reaching hx and hy from the
-- centre. Or nil and why: "corner", "top", "ahead under the view" (a place in
-- front pinned at the bottom: the view is turned up), "other side", "behind"
-- (too near straight behind to tell), "free" (not on the rectangle).
function Trail.PinnedPitch(dx, dy, bearing, hx, hy)
	local a = math.deg(abs(bearing))
	local slack = 1.5
	local side, bottom, top = abs(dx) >= hx - slack, dy <= -hy + slack, dy >= hy - slack
	if side and (bottom or top) then return nil, "corner" end
	local right = bearing > 0
	local pitch
	if side then
		if a > 4 and a < 176 and (dx > 0) ~= right then return nil, "other side" end
		pitch = a - 45 + 45 * dy / hy
	elseif bottom then
		if a < 90 then return nil, "ahead under the view" end
		if 180 - a < 6 or abs(dx) < hx * 0.08 then return nil, "behind" end
		if (dx > 0) ~= right then return nil, "other side" end
		pitch = 90 - (180 - a) * hx / abs(dx)
	else
		return nil, top and "top" or "free"
	end
	-- A little outside what a view can be is the rule's own error; further out it does not apply.
	if pitch < -6 or pitch > 92 then return nil, side and "side" or "bottom" end
	if pitch < 0 then pitch = 0 elseif pitch > 88 then pitch = 88 end
	return math.rad(pitch), side and "side" or "bottom"
end

-- The bearing (radians to the right of straight ahead) of the place whose
-- marker is pinned dx, dy from the centre with the view tilted down by
-- `pitch`: the same rule the other way round, for a marker on a side or the
-- bottom edge. nil elsewhere.
function Trail.PinnedBearing(dx, dy, pitch, hx, hy)
	local p = math.deg(pitch)
	if p < 0 or p > 88 then return nil end
	local slack = 1.5
	local side, bottom, top = abs(dx) >= hx - slack, dy <= -hy + slack, dy >= hy - slack
	if side and (bottom or top) or top then return nil end
	local a
	if side then
		a = p + 45 - 45 * dy / hy
	elseif bottom then
		if abs(dx) < hx * 0.08 then return nil end
		a = 180 - (90 - p) * abs(dx) / hx
	else
		return nil
	end
	if a < 0 or a > 180 then return nil end
	return math.rad(dx > 0 and a or -a)
end

-- Yaw and pitch putting the point (gx, gy, gz) at screen (ax, ay), from a
-- starting guess; with pitchFixed only the yaw moves. gz defaults to 0. Returns yaw, pitch and
-- the miss in pixels, or nil when it cannot be solved. Every trial camera is
-- the one table `trial`: a solve runs on each paint the marker is in view.
local trial = {}
local function miss(a, b, zoom, focal, width, height, pivot, gx, gy, gz, ax, ay)
	local sx, sy = Trail.Project(Trail.Camera(a, b, zoom, focal, width, height, pivot, trial), gx, gy, gz)
	if not sx then return nil end
	return sx - ax, sy - ay
end
function Trail.SolveCamera(gx, gy, ax, ay, zoom, focal, width, height, yaw, pitch, pitchFixed, gz, pivot)
	local h = 1e-4
	gz = gz or 0
	for _ = 1, 8 do
		local ex, ey = miss(yaw, pitch, zoom, focal, width, height, pivot, gx, gy, gz, ax, ay)
		if not ex then return nil end
		local ax1, ay1 = miss(yaw + h, pitch, zoom, focal, width, height, pivot, gx, gy, gz, ax, ay)
		if not ax1 then return nil end
		local j11, j21 = (ax1 - ex) / h, (ay1 - ey) / h
		local dyaw, dpitch
		if pitchFixed then
			if abs(j11) < 1e-6 then return nil end
			dyaw, dpitch = -ex / j11, 0
		else
			local bx1, by1 = miss(yaw, pitch + h, zoom, focal, width, height, pivot, gx, gy, gz, ax, ay)
			if not bx1 then return nil end
			local j12, j22 = (bx1 - ex) / h, (by1 - ey) / h
			local det = j11 * j22 - j12 * j21
			if abs(det) < 1e-9 then return nil end
			dyaw = (-ex * j22 + ey * j12) / det
			dpitch = (-ey * j11 + ex * j21) / det
		end
		-- Small steps: the far side of the circle also solves it, upside down.
		if dyaw > 0.5 then dyaw = 0.5 elseif dyaw < -0.5 then dyaw = -0.5 end
		if dpitch > 0.3 then dpitch = 0.3 elseif dpitch < -0.3 then dpitch = -0.3 end
		yaw, pitch = yaw + dyaw, pitch + dpitch
		if pitch > 1.45 then pitch = 1.45 elseif pitch < -1.2 then pitch = -1.2 end
		if abs(dyaw) < 1e-6 and abs(dpitch) < 1e-6 then break end
	end
	local ex, ey = miss(yaw, pitch, zoom, focal, width, height, pivot, gx, gy, gz, ax, ay)
	if not ex then return nil end
	return yaw, pitch, sqrt(ex * ex + (pitchFixed and 0 or ey * ey))
end


-- Maps an unsmoothed cumulative distance along the raw walk onto the smoothed
-- path's cumulative distance so long Chaikin-shortened routes stay aligned.
function Trail.MapAlong(path, origAlong)
	if not path or type(origAlong) ~= "number" or origAlong ~= origAlong then return nil end
	local oc = path.origCum
	if not oc or path.n < 2 then
		if origAlong < 0 then return 0 end
		if origAlong > path.total then return path.total end
		return origAlong
	end
	local n, cum = path.n, path.cum
	if origAlong <= oc[1] then return cum[1] end
	if origAlong >= oc[n] then return cum[n] end
	local i = segmentAt(oc, n, origAlong)
	if i >= n then return cum[n] end
	local a, b = oc[i], oc[i + 1]
	local span = b - a
	local t = span > 0 and (origAlong - a) / span or 0
	if t < 0 then t = 0 elseif t > 1 then t = 1 end
	return cum[i] + (cum[i + 1] - cum[i]) * t
end

-- Interpolated world Z carried from live walk points at `along` yards into `path`, or nil.
function Trail.RouteZ(path, along)
	if not path or not path.zs or path.n < 2 or type(along) ~= "number" then return nil end
	local cum, zs, n = path.cum, path.zs, path.n
	if along <= cum[1] then return type(zs[1]) == "number" and zs[1] or nil end
	if along >= cum[n] then return type(zs[n]) == "number" and zs[n] or nil end
	local i = segmentAt(cum, n, along)
	if i >= n then return type(zs[n]) == "number" and zs[n] or nil end
	local za, zb = zs[i], zs[i + 1]
	if type(za) ~= "number" then return type(zb) == "number" and zb or nil end
	if type(zb) ~= "number" then return za end
	local span = cum[i + 1] - cum[i]
	local t = span > 0 and (along - cum[i]) / span or 0
	if t < 0 then t = 0 elseif t > 1 then t = 1 end
	return za + (zb - za) * t
end

-- The path with its corners cut (Chaikin's, `rounds` times: each segment's
-- quarter points replace its ends), first and last points kept. Walking
-- routes step across grid cells; this takes the zigzag out. Carries original
-- cumulative distances (`origCum`) for Trail.MapAlong and preserves confirmed
-- cliff drop boundaries (`dropAt`/`drops`) and world heights (`zs`).
function Trail.Smooth(path, rounds)
	if not path or path.n < 3 then return path end
	local xs, ys, oc = {}, {}, {}
	local srcOc = path.origCum or path.cum
	local zs = path.zs and {} or nil
	local da = path.dropAt and {} or nil
	for i = 1, path.n do
		xs[i], ys[i], oc[i] = path.xs[i], path.ys[i], srcOc[i]
		if zs then zs[i] = type(path.zs[i]) == "number" and path.zs[i] or false end
		if da and path.dropAt[i] then da[i] = true end
	end
	for _ = 1, rounds or 2 do
		local nx, ny, noc = { xs[1] }, { ys[1] }, { oc[1] }
		local nz = zs and { zs[1] } or nil
		local nda = da and {} or nil
		local m = 1
		for i = 1, #xs - 1 do
			local ax, ay, bx, by = xs[i], ys[i], xs[i + 1], ys[i + 1]
			local oca, ocb = oc[i], oc[i + 1]
			local za, zb = zs and zs[i] or false, zs and zs[i + 1] or false
			if da and da[i + 1] then
				-- Keep exact drop lip and landing vertices unsmoothed across confirmed drops.
				if nx[m] ~= ax or ny[m] ~= ay or noc[m] ~= oca then
					m = m + 1
					nx[m], ny[m], noc[m] = ax, ay, oca
					if nz then nz[m] = za end
				end
				m = m + 1
				nx[m], ny[m], noc[m] = bx, by, ocb
				if nz then nz[m] = zb end
				nda[m] = true
			else
				m = m + 1
				nx[m], ny[m], noc[m] = ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, oca * 0.75 + ocb * 0.25
				if nz then nz[m] = (za and zb) and (za * 0.75 + zb * 0.25) or false end
				m = m + 1
				nx[m], ny[m], noc[m] = ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75, oca * 0.25 + ocb * 0.75
				if nz then nz[m] = (za and zb) and (za * 0.25 + zb * 0.75) or false end
			end
		end
		local last = #xs
		if nx[m] ~= xs[last] or ny[m] ~= ys[last] or noc[m] ~= oc[last] then
			m = m + 1
			nx[m], ny[m], noc[m] = xs[last], ys[last], oc[last]
			if nz then nz[m] = zs[last] end
			if nda and da[last] then nda[m] = true end
		end
		xs, ys, oc, zs, da = nx, ny, noc, nz, nda
	end
	local out = newPath(path.c, path.kind, path.current)
	out.unrouted = path.unrouted
	out.walkLive, out.walkGen, out.walkAlongOffset = path.walkLive, path.walkGen, path.walkAlongOffset
	out.origTotal = path.origTotal or path.total
	for i = 1, #xs do
		add(out, xs[i], ys[i], zs and type(zs[i]) == "number" and zs[i] or nil, da and da[i] or nil, oc[i])
	end
	return out
end
