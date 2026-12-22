-- Polestar_Nav/Nav3D/Spatial.lua
-- O(1) 8x8 sub-grid surface queries, barycentric Z interpolation, multi-floor SnapPoly,
-- Layer E floorPriors / TrailFloor, and zero-allocation 8-state Log-Viterbi FloorHMM.
-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later (LICENSE).

local _, ns = ...

local floor, abs, sqrt, max, huge = math.floor, math.abs, math.sqrt, math.max, math.huge
local byte = string.byte

local TileStore = ns.Nav3DTileStore
local Scratch = ns.Nav3DScratch

local VOXEL = TileStore.VOXEL
local TILE_SIDE = TileStore.TILE_SIDE
local INV_CELL = 8 / TILE_SIDE
local SIDE_DTX = TileStore.SIDE_DTX
local SIDE_DTY = TileStore.SIDE_DTY

local SURFACE_WATER = 1
local SURFACE_INDOOR = 2
local ZTOL = 10.0
local SEAM_DEDUP_Z = 0.25

-- HMM calibrated constants.
local HMM_INV_2SIG2 = 1 / (2 * 1.5 * 1.5)
local HMM_LAMBDA_IN = 2.5
local HMM_LAMBDA_SWIM = 6.0
local HMM_LAMBDA_SUB = 5.0
local HMM_BETA = 3.0
local HMM_LAMBDA_V = 4.0
local HMM_FALL_BASE = 4.5
local HMM_FALL_PER_YD = 0.15
local HMM_WALL_PENALTY = 30.0
local HMM_BREAK_TRANS = 25.0
local HMM_MAX = 8

local Spatial = {
	SURFACE_WATER = SURFACE_WATER,
	SURFACE_INDOOR = SURFACE_INDOOR,
	ZTOL = ZTOL,
}
ns.Nav3DSpatial = Spatial

-- Reused 8-vertex scratch arrays for zero-alloc point-in-polygon tests.
local sVx = { 0, 0, 0, 0, 0, 0, 0, 0 }
local sVy = { 0, 0, 0, 0, 0, 0, 0, 0 }
local sVz = { 0, 0, 0, 0, 0, 0, 0, 0 }

-- Reused candidate scratch for SnapPoly / SurfaceHeight (0 alloc).
local candZ = {}
local candPoly = {}
local candMarks = {}
local candArea = {}

local function vertXYZ(tile, vid)
	local pk = tile.v[vid]
	local gx = pk % 256
	local rem = (pk - gx) * (1 / 256)
	local gz = rem % 256
	local gy = (rem - gz) * (1 / 256)
	return tile.wx0 + gz * VOXEL, tile.wy0 + gx * VOXEL, tile.zBase + gy * VOXEL
end

local function polyMarks(attr)
	local baseClass = attr % 8
	local m = (baseClass == 6) and SURFACE_WATER or 0
	if floor(attr / 32) % 2 == 1 then
		m = m + SURFACE_INDOOR
	end
	return m
end

local function interior(attr)
	return attr % 8 == 4 or floor(attr / 32) % 2 == 1
end

local function desireTier(attr)
	return floor(attr / 64)
end

local function polyCentroid(tile, pid)
	local pv = tile.p[pid]
	local nv = (pv % 8) + 3
	local coff = floor(pv / 32)
	local c, v = tile.c, tile.v
	local sx, sy, sz = 0, 0, 0
	for i = 1, nv do
		local pk = v[c[coff + i] % 65536]
		local gx = pk % 256
		local rem = (pk - gx) * (1 / 256)
		local gz = rem % 256
		local gy = (rem - gz) * (1 / 256)
		sx = sx + gz
		sy = sy + gx
		sz = sz + gy
	end
	local inv = VOXEL / nv
	return tile.wx0 + sx * inv, tile.wy0 + sy * inv, tile.zBase + sz * inv
end

-- Exact CCW point-in-convex-polygon test + fan-triangle barycentric Z interpolation (0 allocs).
local function polyContainsAndZ(tile, pid, wx, wy)
	local pv = tile.p[pid]
	local nv = (pv % 8) + 3
	local coff = floor(pv / 32)
	local c, v = tile.c, tile.v
	local wx0, wy0, zBase = tile.wx0, tile.wy0, tile.zBase

	for i = 1, nv do
		local pk = v[c[coff + i] % 65536]
		local gx = pk % 256
		local rem = (pk - gx) * (1 / 256)
		local gz = rem % 256
		local gy = (rem - gz) * (1 / 256)
		sVx[i] = wx0 + gz * VOXEL
		sVy[i] = wy0 + gx * VOXEL
		sVz[i] = zBase + gy * VOXEL
	end

	-- CCW half-plane test: interior is strictly to the LEFT of edge i -> j.
	local ax, ay = sVx[nv], sVy[nv]
	for i = 1, nv do
		local bx, by = sVx[i], sVy[i]
		if (bx - ax) * (wy - ay) - (by - ay) * (wx - ax) < -1e-4 then
			return nil
		end
		ax, ay = bx, by
	end

	-- Exact fan-triangle barycentric Z from vertex 1.
	local x0, y0, z0 = sVx[1], sVy[1], sVz[1]
	for k = 2, nv - 1 do
		local x1, y1 = sVx[k], sVy[k]
		local x2, y2 = sVx[k + 1], sVy[k + 1]
		local denom = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
		if denom > 1e-9 then
			local invD = 1 / denom
			local w1 = ((wx - x0) * (y2 - y0) - (wy - y0) * (x2 - x0)) * invD
			local w2 = ((x1 - x0) * (wy - y0) - (y1 - y0) * (wx - x0)) * invD
			local w0 = 1 - w1 - w2
			if w0 >= -1e-3 and w1 >= -1e-3 and w2 >= -1e-3 then
				return w0 * z0 + w1 * sVz[k] + w2 * sVz[k + 1]
			end
		end
	end

	local sumZ = 0
	for i = 1, nv do
		sumZ = sumZ + sVz[i]
	end
	return sumZ / nv
end

-- Closest point on convex polygon (interior or boundary edges) with exact Z interpolation (0 allocs).
local function closestPointOnPoly(tile, pid, wx, wy)
	local zIn = polyContainsAndZ(tile, pid, wx, wy)
	if zIn ~= nil then
		return wx, wy, zIn, 0
	end
	local pv = tile.p[pid]
	local nv = (pv % 8) + 3
	-- Note: sVx, sVy, sVz were already filled by polyContainsAndZ above!
	local bestD2 = huge
	local bestX, bestY, bestZ = sVx[1], sVy[1], sVz[1]
	local ax, ay, az = sVx[nv], sVy[nv], sVz[nv]
	for i = 1, nv do
		local bx, by, bz = sVx[i], sVy[i], sVz[i]
		local ex, ey = bx - ax, by - ay
		local len2 = ex * ex + ey * ey
		local t = 0
		if len2 > 1e-12 then
			t = ((wx - ax) * ex + (wy - ay) * ey) / len2
			if t < 0 then t = 0 elseif t > 1 then t = 1 end
		end
		local px = ax + ex * t
		local py = ay + ey * t
		local dx, dy = wx - px, wy - py
		local d2 = dx * dx + dy * dy
		if d2 < bestD2 then
			bestD2 = d2
			bestX, bestY, bestZ = px, py, az + (bz - az) * t
		end
		ax, ay, az = bx, by, bz
	end
	return bestX, bestY, bestZ, bestD2
end

Spatial.VertXYZ = vertXYZ
Spatial.PolyMarks = polyMarks
Spatial.DesireTier = desireTier
Spatial.PolyCentroid = polyCentroid
Spatial.PolyContainsAndZ = polyContainsAndZ
Spatial.ClosestPointOnPoly = closestPointOnPoly

local function subCellIndex(tile, wx, wy)
	local sx = floor((wx - tile.wx0) * INV_CELL)
	local sy = floor((wy - tile.wy0) * INV_CELL)
	if sx < 0 then sx = 0 elseif sx > 7 then sx = 7 end
	if sy < 0 then sy = 0 elseif sy > 7 then sy = 7 end
	return sx, sy, sx * 8 + sy + 1
end

Spatial.SubCellIndex = subCellIndex

-- Binary-search D.floorPriors (12 B records sorted ascending by (tileKey, cell8)). Zero allocs.
local function queryFloorPrior(st, tkey, cell8, subzoneId, indoors)
	local blob = st.floorPriorsBlob
	if blob == nil then
		blob = TileStore.EnsureFloorPriors(st)
	end
	local n = st.nFloorPriors
	if not blob or not n or n == 0 then
		return nil, nil, nil
	end
	local readU32, readU16, readI16 = TileStore.ReadU32, TileStore.ReadU16, TileStore.ReadI16
	-- Binary search for first record >= (tkey, cell8).
	local lo, hi = 1, n
	while lo < hi do
		local mid = floor((lo + hi) * 0.5)
		local o = (mid - 1) * 12 + 1
		local mk = readU32(blob, o)
		local mc = byte(blob, o + 4)
		if mk < tkey or (mk == tkey and mc < cell8) then
			lo = mid + 1
		else
			hi = mid
		end
	end

	local bestZ, bestProb, bestZ2 = nil, -1, nil
	local bestExact = false
	for idx = lo, n do
		local o = (idx - 1) * 12 + 1
		if readU32(blob, o) ~= tkey or byte(blob, o + 4) ~= cell8 then
			break
		end
		local ip = byte(blob, o + 5)
		local indoorsReq = ip >= 128
		local prob = ip % 128
		-- Undercity rule: when indoors == false, never apply indoorsReq priors.
		if not (indoors == false and indoorsReq) then
			local wmoId = readU16(blob, o + 6)
			local exact = (subzoneId and subzoneId > 0 and wmoId == subzoneId)
			local ok = exact or (wmoId == 0)
			if ok then
				local better = false
				if exact and not bestExact then
					better = true
				elseif exact == bestExact and prob > bestProb then
					better = true
				end
				if better then
					bestExact = exact
					bestProb = prob
					bestZ = readI16(blob, o + 8) * 0.25
					bestZ2 = readI16(blob, o + 10) * 0.25
				end
			end
		end
	end
	return bestZ, bestProb >= 0 and bestProb or nil, bestZ2
end

Spatial.QueryFloorPrior = queryFloorPrior

-- Shared zero-alloc surface scan inside an already-resident tile.
local scanPid = {}
local ERODE_R = 1.5
local ERODE_R2 = ERODE_R * ERODE_R
local function scanTileSurfaces(tile, wx, wy, out, areas)
	local _, _, cell = subCellIndex(tile, wx, wy)
	local sgOff, sgPolys, pa, pArea = tile.sgOff, tile.sgPolys, tile.pa, tile.pArea
	local n = 0
	local hasCityWmo, topCityZ = false, -huge
	for idx = sgOff[cell], sgOff[cell + 1] - 1 do
		local pid = sgPolys[idx]
		local z = polyContainsAndZ(tile, pid, wx, wy)
		if z ~= nil then
			local attr = pa[pid]
			local bc = attr % 8
			local area = pArea and pArea[pid] or 0
			if bc == 5 and area > 0 then
				hasCityWmo = true
				if z > topCityZ then topCityZ = z end
			end
			local marks = polyMarks(attr)
			local dup = false
			if n > 0 and abs(z - out[n]) < SEAM_DEDUP_Z and out[-n] == marks then
				dup = true
			end
			if not dup then
				n = n + 1
				out[n] = z
				out[-n] = marks
				scanPid[n] = pid
				if areas then
					areas[n] = area
				end
			end
		end
	end
	-- Recast erodes walkable indoor/city decks and narrow ramps inward by agent_radius (~0.6-1.0 yd)
	-- from walls and ledges. Include eroded indoor/city/covered ledges except when a single exact
	-- city WMO floor covers (wx, wy) and the eroded polygon lies beneath it — preventing elevator
	-- chambers (e.g. Undercity bottom/top lifts) from picking up phantom shaft floors 20-96 yd below
	-- while preserving eroded upper balconies and multi-level ramps (e.g. Ironforge, Booty Bay, Ban'ethil).
	local exactN = n
	local hasExactCityWmo = hasCityWmo
	local maxExactCityZ = topCityZ
	local sx0 = floor((wx - ERODE_R - tile.wx0) * INV_CELL)
	local sx1 = floor((wx + ERODE_R - tile.wx0) * INV_CELL)
	local sy0 = floor((wy - ERODE_R - tile.wy0) * INV_CELL)
	local sy1 = floor((wy + ERODE_R - tile.wy0) * INV_CELL)
	if sx0 < 0 then sx0 = 0 elseif sx0 > 7 then sx0 = 7 end
	if sx1 < 0 then sx1 = 0 elseif sx1 > 7 then sx1 = 7 end
	if sy0 < 0 then sy0 = 0 elseif sy0 > 7 then sy0 = 7 end
	if sy1 < 0 then sy1 = 0 elseif sy1 > 7 then sy1 = 7 end
	for sx = sx0, sx1 do
		local baseC = sx * 8 + 1
		for sy = sy0, sy1 do
			local c = baseC + sy
			for idx = sgOff[c], sgOff[c + 1] - 1 do
				local pid = sgPolys[idx]
				local attr = pa[pid]
				local bc = attr % 8
				if bc == 4 or bc == 5 or floor(attr / 32) % 2 == 1 then
					local _, _, cz, d2 = closestPointOnPoly(tile, pid, wx, wy)
					if d2 > 0 and d2 <= ERODE_R2 and (not (exactN == 1 and hasExactCityWmo) or cz > maxExactCityZ + 2.0) then
						local dup = false
						for k = 1, n do
							if abs(cz - out[k]) < 2.0 then
								dup = true
								break
							end
						end
						if not dup then
							local area = pArea and pArea[pid] or 0
							if bc == 5 and area > 0 then
								hasCityWmo = true
								if cz > topCityZ then topCityZ = cz end
							end
							n = n + 1
							out[n] = cz
							out[-n] = polyMarks(attr)
							scanPid[n] = pid
							if areas then
								areas[n] = area
							end
						end
					end
				end
			end
		end
	end
	-- Suppress buried underground terrain (cls==0, area==0) lying > 3 yd beneath an open city WMO floor
	-- (e.g. Durotar terrain beneath Orgrimmar's Valley of Strength), and clear SURFACE_INDOOR on the
	-- exposed top street of a stacked city WMO (e.g. Ruins of Lordaeron courtyard above Undercity)
	-- when no higher floor sits above it, while preserving single-floor roofed interiors (e.g. tunnels).
	if hasCityWmo and n > 0 then
		local maxZ = -huge
		for i = 1, n do
			if out[i] > maxZ then maxZ = out[i] end
		end
		local write = 0
		for i = 1, n do
			local pid = scanPid[i]
			local attr = pa[pid]
			local bc = attr % 8
			local area = pArea and pArea[pid] or 0
			local z = out[i]
			local buriedUnderCity = (bc == 0 and area == 0 and (topCityZ - z) > 3.0)
			if not buriedUnderCity then
				write = write + 1
				out[write] = z
				local m = out[-i]
				if n >= 2 and bc == 5 and area > 0 and m == SURFACE_INDOOR and z >= maxZ - 0.5 then
					m = 0
				end
				out[-write] = m
				if areas then
					areas[write] = areas[i]
				end
			end
		end
		for i = write + 1, n do
			out[i] = nil
			out[-i] = nil
			if areas then areas[i] = nil end
		end
		n = write
	end
	return n
end

-- O(1) multi-floor surface lookup (strictly 0 bytes allocated).
-- allowPrefetch defaults to true; pass false for strictly read-only SurfacesLoaded behavior.
function Spatial.SurfacesAt(map, wx, wy, out, areas, allowPrefetch)
	local st
	if allowPrefetch == false then
		st = TileStore.StateIfResident(map)
		if not st then
			return nil
		end
	else
		st = TileStore.State(map)
		if not st then
			TileStore.DropReader()
			return 0
		end
	end
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local tkey = TileStore.TileKey(tx, ty)
	local tile = st.tiles[tkey]
	if tile == nil then
		if allowPrefetch ~= false then
			local P = ns.Path
			if P and P.Prefetch then
				P.Prefetch(map, wx, wy)
			end
		end
		return nil
	end
	if not tile then
		if allowPrefetch ~= false then
			TileStore.DropReader()
			return 0
		end
		return nil
	end
	if allowPrefetch ~= false then
		TileStore.KeepReader(st, tile)
	end
	return scanTileSurfaces(tile, wx, wy, out, areas)
end

-- Strictly read-only variant: never prefetches, never decodes, never mutates readerTile.
function Spatial.SurfacesLoaded(map, wx, wy, out)
	return Spatial.SurfacesAt(map, wx, wy, out, nil, false)
end

-- Continuous read-only surface height for GroundTrail/Terrain.lua (0 bytes allocated).
function Spatial.SurfaceHeight(map, wx, wy, nearZ)
	local st = TileStore.StateIfResident(map)
	if not st then
		return nil, 0, false
	end
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local tile = TileStore.GetLoaded(st, tx, ty)
	if not tile then
		return nil, 0, false
	end
	local n = scanTileSurfaces(tile, wx, wy, candZ, nil)
	if n == 0 then
		return nil, 0, true
	end
	if nearZ == nil or n == 1 then
		return candZ[1], candZ[-1], true
	end
	local bestIdx, bestDz = 1, abs(candZ[1] - nearZ)
	for i = 2, n do
		local dz = abs(candZ[i] - nearZ)
		if dz < bestDz then
			bestDz = dz
			bestIdx = i
		end
	end
	return candZ[bestIdx], candZ[-bestIdx], true
end

-- GroundAt helper: loads tile if needed and snaps to surface nearest nearZ (or lowest).
function Spatial.GroundAt(map, wx, wy, nearZ)
	local st = TileStore.State(map)
	if not st then
		return nil
	end
	local tile, _, _, _, sz = Spatial.SnapPoly(st, wx, wy, nearZ, nil)
	if not tile then
		return nil
	end
	return sz
end

-- Strictly read-only, zero-alloc exact polygon lookup at (wx, wy, z) for Raycast/Sight.
function Spatial.FindPolyLoaded(st, wx, wy, wz, zTol)
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local tile = TileStore.GetLoaded(st, tx, ty)
	if not tile then
		return nil, nil, nil, false
	end
	local _, _, cell = subCellIndex(tile, wx, wy)
	local sgOff, sgPolys = tile.sgOff, tile.sgPolys
	local tol = zTol or ZTOL
	local bestPoly, bestZ, bestDz = nil, nil, huge
	for idx = sgOff[cell], sgOff[cell + 1] - 1 do
		local pid = sgPolys[idx]
		local z = polyContainsAndZ(tile, pid, wx, wy)
		if z ~= nil then
			if wz == nil then
				return tile, pid, z, true
			end
			local dz = abs(z - wz)
			if dz <= tol and dz < bestDz then
				bestDz = dz
				bestPoly = pid
				bestZ = z
			end
		end
	end
	return tile, bestPoly, bestZ, true
end

-- Read-only O(1) check matching Path.lua underCover: returns hasUpperFloor (> z + 2*ZTOL), baseClass.
function Spatial.UpperCoverInfo(st, wx, wy, wz)
	if not (st and wz) then
		return false, 0
	end
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local tile = TileStore.GetLoaded(st, tx, ty)
	if not tile then
		return false, 0
	end
	local _, _, cell = subCellIndex(tile, wx, wy)
	local sgOff, sgPolys, pa = tile.sgOff, tile.sgPolys, tile.pa
	local above = wz + 4.0 -- matches Format-5 2 * ZTOL (4 yd) so caves/2F rooms are marked covered
	local hasUpper, bestDz, baseClass = false, huge, 0
	for idx = sgOff[cell], sgOff[cell + 1] - 1 do
		local pid = sgPolys[idx]
		local z = polyContainsAndZ(tile, pid, wx, wy)
		if z ~= nil then
			local bc = pa[pid] % 8
			if bc ~= 6 and z > above then
				hasUpper = true
			end
			local dz = abs(z - wz)
			if dz < bestDz then
				bestDz = dz
				baseClass = bc
			end
		end
	end
	return hasUpper, baseClass
end

-- Reviewed doorway heights disambiguate a roof directly over the shop floor.
-- A measured height or an explicit floor always takes precedence.
local function stepFloor(st, x, y)
	local floors = st.D.stepFloors
	if floors then
		for i = 1, #floors do
			local p = floors[i]
			if (x - p[1])^2 + (y - p[2])^2 <= 9 then return p[3] end
		end
	end
end

-- TrailFloor backed by Layer E D.floorPriors + loaded desireTier (zero allocs).
function Spatial.TrailFloor(map, wx, wy, reach, near, subzoneId, indoors)
	local st = TileStore.StateIfResident(map)
	if not st then
		return nil, nil
	end
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local tkey = TileStore.TileKey(tx, ty)
	local sx = floor((wx - (st.origWx + ty * TILE_SIDE)) * INV_CELL)
	local sy = floor((wy - (st.origWy + tx * TILE_SIDE)) * INV_CELL)
	if sx < 0 then sx = 0 elseif sx > 7 then sx = 7 end
	if sy < 0 then sy = 0 elseif sy > 7 then sy = 7 end

	local height = not subzoneId and stepFloor(st, wx, wy)
	if height and (not near or abs(height - near) <= 3) then return height, 3 end
	-- Sub-grid index: cell8 = gx8 * 8 + gy8 where gx is wy-axis (sy) and gy is wx-axis (sx).
	local zp, prob, zs = queryFloorPrior(st, tkey, sy * 8 + sx, subzoneId, indoors)
	if zp ~= nil then
		if near == nil or abs(zp - near) <= ZTOL then
			local w = prob >= 90 and 3 or (prob >= 75 and 2 or 1)
			return zp, w
		elseif zs ~= nil and abs(zs - near) <= ZTOL then
			return zs, 1
		end
	end

	-- Expand search within reach in floorPriors if caller requested a wider radius.
	if reach and reach > 6.67 and st.nFloorPriors and st.nFloorPriors > 0 then
		local rCells = floor(reach * INV_CELL)
		if rCells > 2 then rCells = 2 end
		local bestZ, bestW, bestD = nil, 0, huge
		for dx = -rCells, rCells do
			local nsx = sx + dx
			local nty = ty
			if nsx < 0 then nsx, nty = nsx + 8, ty - 1 elseif nsx > 7 then nsx, nty = nsx - 8, ty + 1 end
			for dy = -rCells, rCells do
				if dx ~= 0 or dy ~= 0 then
					local nsy = sy + dy
					local ntx = tx
					if nsy < 0 then nsy, ntx = nsy + 8, tx - 1 elseif nsy > 7 then nsy, ntx = nsy - 8, tx + 1 end
					local p2, pr2 = queryFloorPrior(st, TileStore.TileKey(ntx, nty), nsy * 8 + nsx, subzoneId, indoors)
					if p2 ~= nil and (near == nil or abs(p2 - near) <= ZTOL) then
						local w = pr2 >= 90 and 3 or (pr2 >= 75 and 2 or 1)
						local d = dx * dx + dy * dy
						if w > bestW or (w == bestW and d < bestD) then
							bestZ, bestW, bestD = p2, w, d
						end
					end
				end
			end
		end
		if bestZ ~= nil then
			return bestZ, bestW
		end
	end

	-- Fallback 1: shipped Trails/Trails.lua player trail layer (independent of format-5 grid).
	if ns.PathTrails and ns.PathTrails[map] and ns.GridBackend and ns.GridBackend.TrailFloor then
		local tz, tw = ns.GridBackend.TrailFloor(map, wx, wy, reach, near)
		if tz ~= nil then
			return tz, tw
		end
	end

	-- Fallback 2: Layer A desireTier on already-loaded tile (read-only, never triggers decode).
	local tile = TileStore.GetLoaded(st, tx, ty)
	if not tile then
		return nil, nil
	end
	local _, _, cell = subCellIndex(tile, wx, wy)
	local sgOff, sgPolys, pa = tile.sgOff, tile.sgPolys, tile.pa
	local bestZ, bestTier, bestDz = nil, 0, huge
	for idx = sgOff[cell], sgOff[cell + 1] - 1 do
		local pid = sgPolys[idx]
		local z = polyContainsAndZ(tile, pid, wx, wy)
		if z ~= nil then
			local dt = desireTier(pa[pid])
			local dz = near and abs(z - near) or 0
			-- Traffic alone must not turn a basement into a known player height.
			if indoors == false and interior(pa[pid]) then dt = 0 end
			if dt > 0 and dz <= ZTOL and (dt > bestTier or (dt == bestTier and dz < bestDz)) then
				bestZ, bestTier, bestDz = z, dt, dz
			end
		end
	end
	if bestTier > 0 then
		return bestZ, bestTier
	end
	return nil, nil
end

-- Count internal linked edges of polygon `pid` (0..nv) for heightless street-floor preference.
local function polyInternalDegree(tile, pid)
	local pv = tile.p[pid]
	local nv = (pv % 8) + 3
	local coff = floor(pv / 32)
	local c = tile.c
	local deg = 0
	for e = 1, nv do
		if c[coff + e] >= 65536 then
			deg = deg + 1
		end
	end
	return deg
end

-- Heightless (2D) floor preference bonus matching router.rs::heightless_bonus (lower is better).
local function heightlessBonus(a, deg, pz, priorZ, area, hasCityAbove)
	local tier = desireTier(a)
	local bonus = -tier * 3.0
	if priorZ ~= nil and abs(pz - priorZ) <= 3.0 then
		bonus = bonus - 10.0
	end
	local bc = a % 8
	local covered = floor(a / 32) % 2 == 1
	if bc == 0 and (area or 0) == 0 and hasCityAbove then
		-- Buried underground terrain beneath a city WMO floor (e.g. Durotar ground under Orgrimmar).
		bonus = bonus + 40.0
	elseif bc == 5 and (area or 0) > 0 then
		bonus = bonus - 6.0
	elseif bc == 1 or bc == 5 then -- ROAD or CITY
		bonus = bonus - 1.5
	elseif bc == 0 then -- NORMAL
		bonus = bonus - (covered and 1.0 or 1.5)
	elseif bc == 3 then -- STEEP
		bonus = bonus + 2.0
	end
	if deg > 2 then
		deg = 2
	end
	return bonus - deg * 0.8
end

-- Lookup nearest D.floorPriors record within 10 yd XY (exact sub-cell first; matches router.rs).
local function queryFloorPriorNear(st, tx, ty, sx, sy, wx, wy, subzoneId, indoors)
	local zp = queryFloorPrior(st, TileStore.TileKey(tx, ty), sy * 8 + sx, subzoneId, indoors)
	if zp ~= nil then
		return zp
	end
	local nPriors = st.nFloorPriors
	if not nPriors or nPriors == 0 then
		return nil
	end
	local cellSide = TILE_SIDE * 0.125
	local origWx, origWy = st.origWx, st.origWy
	local bestZ, bestProb, bestD2 = nil, -1, huge
	for dx = -1, 1 do
		local nsx, nty = sx + dx, ty
		if nsx < 0 then nsx, nty = nsx + 8, ty - 1 elseif nsx > 7 then nsx, nty = nsx - 8, ty + 1 end
		local cx = origWx + nty * TILE_SIDE + (nsx + 0.5) * cellSide
		local ddx = cx - wx
		for dy = -1, 1 do
			if dx ~= 0 or dy ~= 0 then
				local nsy, ntx = sy + dy, tx
				if nsy < 0 then nsy, ntx = nsy + 8, tx - 1 elseif nsy > 7 then nsy, ntx = nsy - 8, tx + 1 end
				local cy = origWy + ntx * TILE_SIDE + (nsy + 0.5) * cellSide
				local ddy = cy - wy
				local d2 = ddx * ddx + ddy * ddy
				if d2 <= 100.0 then
					local p2, pr2 = queryFloorPrior(st, TileStore.TileKey(ntx, nty), nsy * 8 + nsx, subzoneId, indoors)
					if p2 ~= nil then
						local pr = pr2 or 0
						if pr > bestProb or (pr == bestProb and d2 < bestD2) then
							bestZ, bestProb, bestD2 = p2, pr, d2
						end
					end
				end
			end
		end
	end
	return bestZ
end

-- Filter before scoring, including the single-polygon and projected edge paths.
local function allowedFloor(floors, z)
	if not floors or #floors == 0 then return true end
	for i = 1, #floors do
		if abs(z - floors[i]) <= 2.5 then return true end
	end
	return false
end

local function pickHeightlessCandidate(st, tile, sx, sy, wx, wy, n, opts)
	if n == 1 and not (opts and opts.indoors == false) then return 1 end
	local floors = opts and opts.floors
	local subzoneId = opts and opts.subzoneId
	local indoors = opts and opts.indoors

	-- Resolve the captured name on a cold tile. Several WMO groups can
	-- share it, so only use the row id when the match is unambiguous.
	if not subzoneId and opts and opts.subzone and opts.areaName then
		for i = 1, n do
			local id = candArea[i]
			if id > 0 and opts.areaName(st.map, id) == opts.subzone then
				if subzoneId and id ~= subzoneId then subzoneId = nil; break end
				subzoneId = id
			end
		end
	end
	if subzoneId and subzoneId > 0 then
		local hit, count = nil, 0
		for i = 1, n do
			if candArea[i] == subzoneId then
				hit = i
				count = count + 1
			end
		end
		if count == 1 then return hit end
	end

	-- Score the surviving decks by traffic, connectivity and live evidence.
	local zp = queryFloorPriorNear(st, tile.tx, tile.ty, sx, sy, wx, wy, subzoneId, indoors)
	if zp == nil and ns.PathTrails and ns.PathTrails[st.map] and ns.GridBackend and ns.GridBackend.TrailFloor then
		zp = ns.GridBackend.TrailFloor(st.map, wx, wy, 0, nil)
	end
	if zp and not allowedFloor(floors, zp) then zp = nil end
	local bestIdx, bestScore = 1, huge
	local pa = tile.pa
	local topCityZ, openZ = -huge, -huge
	for i = 1, n do
		local pid = candPoly[i]
		if indoors == false and not interior(pa[pid]) and candMarks[i] == 0 then
			openZ = max(openZ, candZ[i])
		end
		if (pa[pid] % 8) == 5 and (candArea[i] or 0) > 0 and candZ[i] > topCityZ then
			topCityZ = candZ[i]
		end
	end
	for i = 1, n do
		local pid = candPoly[i]
		local area = candArea[i] or 0
		local hasCityAbove = topCityZ > -1e30 and (topCityZ - candZ[i]) > 3.0
		local score = heightlessBonus(pa[pid], polyInternalDegree(tile, pid), candZ[i], zp, area, hasCityAbove)
		if opts and opts.npcZ and abs(candZ[i] - opts.npcZ) <= 1 then score = score - 30 end
		if indoors == true and candMarks[i] >= SURFACE_INDOOR then
			score = score - 15.0
		elseif indoors == false and interior(pa[pid]) and openZ > candZ[i] + 3
			and not (zp and abs(zp - candZ[i]) <= 3) then
			score = score + 20
		end
		if subzoneId and subzoneId > 0 and area == subzoneId then
			score = score - 20.0
		end
		if score < bestScore then
			bestScore = score
			bestIdx = i
		end
	end
	-- A small gap at a terrain edge can leave only the basement directly below.
	local edge = indoors == false and openZ == -huge and interior(pa[candPoly[bestIdx]])
		and not (zp and abs(zp - candZ[bestIdx]) <= 3) and not floors and not subzoneId
	return bestIdx, edge
end

-- Multi-floor Z-aware polygon snapping with 3x3 sub-grid edge fallback & rescue tracking.
-- Returns: tile, poly, snapX, snapY, snapZ, rescued
function Spatial.SnapPoly(st, wx, wy, wz, opts)
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local readOnly = opts and opts.readOnly
	local tile
	if readOnly then
		tile = TileStore.GetLoaded(st, tx, ty)
	else
		-- Ensure floorPriors is decoded BEFORE populating module-level cand* scratch so
		-- coroutine checkpoints inside EnsureFloorPriors can never interleave with cand*.
		if wz == nil and st.floorPriorsBlob == nil then
			TileStore.EnsureFloorPriors(st)
		end
		tile = TileStore.GetTile(st, tx, ty)
	end
	local zTol = (opts and opts.zTol) or ZTOL
	local floors = not wz and opts and opts.floors

	if not wz and not (opts and (opts.subzoneId or opts.subzone or opts.floors)) then
		wz = stepFloor(st, wx, wy)
		if wz then zTol = 3 end
	end
	-- Pass 1: exact containing polygons in the target tile's sub-grid cell.
	local outdoorEdge
	local p1Tile, p1Poly, p1Z, p1Dz = nil, nil, nil, huge
	if tile then
		local sx, sy, cell = subCellIndex(tile, wx, wy)
		local sgOff, sgPolys, pa, pArea = tile.sgOff, tile.sgPolys, tile.pa, tile.pArea
		local n = 0
		for idx = sgOff[cell], sgOff[cell + 1] - 1 do
			local pid = sgPolys[idx]
			local z = polyContainsAndZ(tile, pid, wx, wy)
			if z ~= nil and allowedFloor(floors, z) then
				n = n + 1
				candPoly[n] = pid
				candZ[n] = z
				candMarks[n] = polyMarks(pa[pid])
				candArea[n] = pArea and pArea[pid] or 0
			end
		end
		if n > 0 then
			if wz ~= nil then
				local bestIdx, bestDz, bestTier = nil, huge, -1
				for i = 1, n do
					local dz = abs(candZ[i] - wz)
					local tier = desireTier(pa[candPoly[i]])
					if dz <= zTol and (dz < bestDz - 0.1 or (abs(dz - bestDz) <= 0.1 and tier > bestTier)) then
						bestDz, bestIdx, bestTier = dz, i, tier
					end
				end
				if bestIdx then
					-- Fast path: exact surface closely matches requested Z (same floor).
					-- If vertical gap > 2.5 yd (e.g. lift shaft roof above landing), also check Pass 2 by d + 2*dz!
					if bestDz <= 2.5 then
						return tile, candPoly[bestIdx], wx, wy, candZ[bestIdx], false
					end
					p1Tile, p1Poly, p1Z, p1Dz = tile, candPoly[bestIdx], candZ[bestIdx], bestDz
				end
			else
				local pick, edge = pickHeightlessCandidate(st, tile, sx, sy, wx, wy, n, opts)
				if not edge then return tile, candPoly[pick], wx, wy, candZ[pick], false end
				outdoorEdge = true
				p1Tile, p1Poly, p1Z = tile, candPoly[pick], candZ[pick]
			end
		end
	end

	-- Pass 2: sub-grid edge projection fallback (expands to reach/rescue radius, or SNAP 35 yd if empty).
	local rescue = opts and opts.rescue
	local reach = opts and opts.reach
	local maxR = 12.0
	if reach and reach > maxR then maxR = reach end
	if rescue and maxR < 30.0 then maxR = 30.0 end
	local baseSx = floor((wx - (st.origWx + ty * TILE_SIDE)) * INV_CELL)
	local baseSy = floor((wy - (st.origWy + tx * TILE_SIDE)) * INV_CELL)
	local priorZ = nil
	if wz == nil then
		local psx = baseSx < 0 and 0 or (baseSx > 7 and 7 or baseSx)
		local psy = baseSy < 0 and 0 or (baseSy > 7 and 7 or baseSy)
		priorZ = queryFloorPriorNear(st, tx, ty, psx, psy, wx, wy, opts and opts.subzoneId, opts and opts.indoors)
		if priorZ == nil and ns.PathTrails and ns.PathTrails[st.map] and ns.GridBackend and ns.GridBackend.TrailFloor then
			priorZ = ns.GridBackend.TrailFloor(st.map, wx, wy, 0, nil)
		end
	end
	if priorZ and not allowedFloor(floors, priorZ) then priorZ = nil end
	local bestTile, bestPoly, bestX, bestY, bestZ = p1Tile, p1Poly, p1Tile and wx or nil, p1Tile and wy or nil, p1Z
	local bestScore = p1Tile and (p1Dz * 2.0) or huge
	local fromPass1 = p1Tile ~= nil
	local maxDz = rescue and 30.0 or zTol

	for pass = 1, 2 do
		local rad = outdoorEdge and 1.5 or (pass == 1 and maxR or 35.0)
		local r2 = rad * rad
		local cSpan = floor(rad * INV_CELL) + 1
		if cSpan > 6 then cSpan = 6 end
		for dx = -cSpan, cSpan do
			local gx = baseSx + dx
			local nty = ty + floor(gx / 8)
			local csx = gx % 8
			for dy = -cSpan, cSpan do
				local gy = baseSy + dy
				local ntx = tx + floor(gy / 8)
				local csy = gy % 8
				local nt
				if ntx == tx and nty == ty then
					nt = tile
				elseif readOnly then
					nt = TileStore.GetLoaded(st, ntx, nty)
				else
					nt = TileStore.GetTile(st, ntx, nty)
				end
				if nt then
					local cell = csx * 8 + csy + 1
					local sgOff, sgPolys, pa = nt.sgOff, nt.sgPolys, nt.pa
					for idx = sgOff[cell], sgOff[cell + 1] - 1 do
						local pid = sgPolys[idx]
						local px, py, pz, d2 = closestPointOnPoly(nt, pid, wx, wy)
						if d2 <= r2 and allowedFloor(floors, pz) and (not outdoorEdge or (pz > p1Z + 3 and not interior(pa[pid]) and pa[pid] % 8 ~= 6)) then
							local dz = wz and abs(pz - wz) or 0
							local allowZ = (wz == nil) or (dz <= maxDz) or (rescue and pz < wz and (wz - pz) <= 30.0)
							if allowZ then
								local score
								if outdoorEdge then
									score = d2
								elseif wz ~= nil then
									score = sqrt(d2) + dz * 2.0 - desireTier(pa[pid]) * 0.15
								else
									score = sqrt(d2) + heightlessBonus(pa[pid], polyInternalDegree(nt, pid), pz, priorZ)
									-- At an eroded lift edge the closest matching landing
									-- takes precedence over traffic in the street below.
									local area = nt.pArea and nt.pArea[pid]
									if area and area > 0 and d2 <= ERODE_R2 and opts and (area == opts.subzoneId
										or (opts.areaName and opts.areaName(st.map, area) == opts.subzone)) then
										score = sqrt(d2) - 30
									end
								end
								if score < bestScore then
									bestScore = score
									bestTile, bestPoly = nt, pid
									bestX, bestY, bestZ = px, py, pz
									fromPass1 = false
								end
							end
						end
					end
				end
			end
		end
		if bestTile or readOnly or maxR >= 35.0 then
			break
		end
	end

	if bestTile then
		local P = ns.Path
		if P and not readOnly and not fromPass1 then
			P.rescues = (P.rescues or 0) + 1
		end
		return bestTile, bestPoly, bestX, bestY, bestZ, not fromPass1
	end
	return nil, nil, nil, nil, nil, false
end

-- Alternative distinct-Z containing surfaces at (wx, wy) for retry when primary surface is an isolated roof/pocket.
-- Skips buried underground terrain beneath city WMOs and sorts by proximity to `nearZ` when provided.
function Spatial.OtherSurfaces(st, wx, wy, skipTile, skipPoly, opts, nearZ)
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local tile = TileStore.GetTile(st, tx, ty)
	if not tile then
		return nil
	end
	local _, _, cell = subCellIndex(tile, wx, wy)
	local sgOff, sgPolys, pa, pArea = tile.sgOff, tile.sgPolys, tile.pa, tile.pArea
	local floors = (nearZ == nil) and opts and opts.floors or nil

	-- Find highest city WMO floor at (wx, wy) so buried underground terrain below it is skipped.
	local topCityZ = -huge
	for idx = sgOff[cell], sgOff[cell + 1] - 1 do
		local pid = sgPolys[idx]
		local bc = pa[pid] % 8
		local area = pArea and pArea[pid] or 0
		if bc == 5 and area > 0 then
			local z = polyContainsAndZ(tile, pid, wx, wy)
			if z ~= nil and z > topCityZ then
				topCityZ = z
			end
		end
	end

	local out = nil
	for idx = sgOff[cell], sgOff[cell + 1] - 1 do
		local pid = sgPolys[idx]
		if not (tile == skipTile and pid == skipPoly) then
			local z = polyContainsAndZ(tile, pid, wx, wy)
			if z ~= nil then
				local bc = pa[pid] % 8
				local area = pArea and pArea[pid] or 0
				local buried = (topCityZ > -1e30 and bc == 0 and area == 0 and (topCityZ - z) > 3.0)
				local ok = not buried and allowedFloor(floors, z)
				if ok and out then
					for k = 1, #out do
						if abs(z - out[k].z) < 2.0 then ok = false; break end
					end
				end
				if ok then
					out = out or {}
					out[#out + 1] = { tile = tile, poly = pid, x = wx, y = wy, z = z, rescued = false }
				end
			end
		end
	end
	if out and nearZ ~= nil and #out > 1 then
		for i = 2, #out do
			local cur = out[i]
			local curD = abs(cur.z - nearZ)
			local j = i - 1
			while j >= 1 and abs(out[j].z - nearZ) > curD do
				out[j + 1] = out[j]
				j = j - 1
			end
			out[j + 1] = cur
		end
	end
	return out
end

-- ============================================================================
-- 8-State Log-Viterbi Multi-Floor HMM (strictly 0 bytes allocated)
-- ============================================================================

local function emissionCost(cDxy, cAttr, cArea, cMaxDesire, j, indoors, swimming, subzoneId)
	local d = cDxy[j]
	local e = d * d * HMM_INV_2SIG2
	local attr = cAttr[j]
	local baseClass = attr % 8
	local isWater = (baseClass == 6)
	local isCovered = (floor(attr / 32) % 2 == 1)

	-- Undercity-safe IsIndoors(): false is strictly neutral; true penalizes uncovered roofs/terrain.
	if indoors == true and not isCovered then
		e = e + HMM_LAMBDA_IN
	end
	if swimming ~= nil and isWater ~= (swimming == true) then
		e = e + HMM_LAMBDA_SWIM
	end
	local pArea = cArea[j]
	if subzoneId and subzoneId > 0 and pArea and pArea > 0 and pArea ~= subzoneId then
		e = e + HMM_LAMBDA_SUB
	end
	-- Gentle roof/desire prior.
	local dt = desireTier(attr)
	if dt == 0 and cMaxDesire >= 2 then
		e = e + 0.5
	else
		e = e - dt * 0.2
	end
	return e
end

-- Bounded read-only 3D mesh distance for HMM transition cost (strictly 0 bytes allocated).
local function meshDistBounded(st, t1, p1, t2, p2, rCap)
	if t1 == t2 and p1 == p2 then
		return 0.0
	end
	local cx1, cy1, cz1 = polyCentroid(t1, p1)
	local cx2, cy2, cz2 = polyCentroid(t2, p2)

	-- O(1) direct internal neighbor fast path (covers ~95% of ticks!).
	if t1 == t2 then
		local pv = t1.p[p1]
		local nv = (pv % 8) + 3
		local coff = floor(pv / 32)
		local c = t1.c
		for i = 1, nv do
			if floor(c[coff + i] / 65536) == p2 then
				local dx, dy, dz = cx2 - cx1, cy2 - cy1, cz2 - cz1
				return sqrt(dx * dx + dy * dy + dz * dz)
			end
		end
	end

	-- Bounded zero-alloc BFS up to rCap yards and 48 pops on loaded tiles only.
	local a = Scratch.Acquire()
	local gen = Scratch.NextBfsGen(a)
	local vis = a.bfsVis
	local qT, qP, qD = a.bfsTile, a.bfsPoly, a.bfsDist
	local head, tail = 1, 1
	local startKey = t1.key * 4096 + p1
	vis[startKey] = gen
	qT[1], qP[1], qD[1] = t1, p1, 0

	local pops = 0
	while head <= tail and pops < 48 do
		local curT = qT[head]
		local curP = qP[head]
		local curD = qD[head]
		head = head + 1
		pops = pops + 1

		local ux, uy, uz = polyCentroid(curT, curP)
		local pv = curT.p[curP]
		local nv = (pv % 8) + 3
		local coff = floor(pv / 32)
		local c = curT.c

		for i = 1, nv do
			local np = floor(c[coff + i] / 65536)
			if np > 0 then
				local nk = curT.key * 4096 + np
				if vis[nk] ~= gen then
					local nx, ny, nz = polyCentroid(curT, np)
					local dx, dy, dz = nx - ux, ny - uy, nz - uz
					local nd = curD + sqrt(dx * dx + dy * dy + dz * dz)
					if nd <= rCap then
						if curT == t2 and np == p2 then
							return nd
						end
						if tail < Scratch.MINI_BFS_CAP then
							vis[nk] = gen
							tail = tail + 1
							qT[tail], qP[tail], qD[tail] = curT, np, nd
						end
					end
				end
			end
		end

		-- Cross-tile already-linked cardinal portals (read-only).
		for side = 0, 6, 2 do
			local nbrT = curT.xNbr[side]
			local xl = curT.xLinks[side]
			local pl = nbrT and xl and xl[curP]
			if pl then
				for j = 1, #pl, 4 do
					local np = pl[j + 1]
					local nk = nbrT.key * 4096 + np
					if vis[nk] ~= gen then
						local nx, ny, nz = polyCentroid(nbrT, np)
						local dx, dy, dz = nx - ux, ny - uy, nz - uz
						local nd = curD + sqrt(dx * dx + dy * dy + dz * dz)
						if nd <= rCap then
							if nbrT == t2 and np == p2 then
								return nd
							end
							if tail < Scratch.MINI_BFS_CAP then
								vis[nk] = gen
								tail = tail + 1
								qT[tail], qP[tail], qD[tail] = nbrT, np, nd
							end
						end
					end
				end
			end
		end
	end
	return huge
end

local function transitionCost(st, t1, p1, z1, t2, p2, z2, dObs, vMax, dt, falling)
	local rCap = max(dObs + 10.0, 16.0)
	local dMesh = meshDistBounded(st, t1, p1, t2, p2, rCap)
	if dMesh <= rCap then
		local disc = abs(dMesh - dObs) / HMM_BETA
		local speedRatio = dMesh / (vMax * dt + 2.0) - 1.0
		if speedRatio > 0 then
			disc = disc + HMM_LAMBDA_V * speedRatio * speedRatio
		end
		return disc
	end
	local dz = z2 - z1
	local adz = abs(dz)
	-- When the bounded read-only BFS hits its 48-pop cap or crosses an unlinked tile seam
	-- on the same continuous elevation (flat ground, gentle ramp, stairs), preserve floor
	-- continuity instead of charging HMM_WALL_PENALTY and wiping floor history.
	if adz <= max(4.5, dObs * 0.75) then
		return 0.5 + adz * 0.25
	end
	if dz < -2.5 then
		if falling then
			return 0.5
		end
		return HMM_FALL_BASE + HMM_FALL_PER_YD * adz
	end
	return HMM_WALL_PENALTY
end

-- Gather up to HMM_MAX (8) candidate polygons at (wx, wy) on resident tiles (0 allocs).
local function gatherHMMCands(st, wx, wy, h)
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local tile = TileStore.GetLoaded(st, tx, ty)
	if not tile then
		h.cCount = 0
		return 0, 0
	end
	local sx, sy, cell = subCellIndex(tile, wx, wy)
	local sgOff, sgPolys, pa, pArea = tile.sgOff, tile.sgPolys, tile.pa, tile.pArea
	local cPoly, cTile, cZ, cDxy, cAttr, cArea = h.cPoly, h.cTile, h.cZ, h.cDxy, h.cAttr, h.cArea
	local n = 0
	local maxDesire = 0

	-- Pass 1: exact containing polygons (suppress buried ADT terrain beneath open city WMO floors).
	local hasCityWmo, topCityZ, maxExactZ = false, -huge, -huge
	for idx = sgOff[cell], sgOff[cell + 1] - 1 do
		local pid = sgPolys[idx]
		local z = polyContainsAndZ(tile, pid, wx, wy)
		if z ~= nil then
			local attr = pa[pid]
			local bc = attr % 8
			local area = pArea and pArea[pid] or 0
			if bc == 5 and area > 0 then
				hasCityWmo = true
				if z > topCityZ then topCityZ = z end
			end
			local dup = false
			for k = 1, n do
				if abs(z - cZ[k]) < SEAM_DEDUP_Z and cAttr[k] == attr then
					dup = true
					break
				end
			end
			if not dup and n < HMM_MAX then
				n = n + 1
				cPoly[n], cTile[n], cZ[n], cDxy[n], cAttr[n] = pid, tile, z, 0, attr
				cArea[n] = area
				if z > maxExactZ then maxExactZ = z end
				local dt = desireTier(attr)
				if dt > maxDesire then maxDesire = dt end
			end
		end
	end
	if hasCityWmo and n > 0 then
		local write = 0
		maxDesire, maxExactZ = 0, -huge
		for k = 1, n do
			local attr = cAttr[k]
			local bc = attr % 8
			local area = cArea[k] or 0
			local z = cZ[k]
			if not (bc == 0 and area == 0 and (topCityZ - z) > 3.0) then
				write = write + 1
				cPoly[write], cTile[write], cZ[write], cDxy[write], cAttr[write], cArea[write] =
					cPoly[k], cTile[k], z, cDxy[k], attr, area
				if z > maxExactZ then maxExactZ = z end
				local dt = desireTier(attr)
				if dt > maxDesire then maxDesire = dt end
			end
		end
		n = write
	end

	-- Pass 2: 3.0 yd railing/balcony halo so leaning on a bridge railing retains the upper floor,
	-- without pulling an outdoor walker UP onto an adjacent building roof overhang.
	local nPrv, zPrv = h.nPrv, h.zPrv
	local haloR2 = 9.0
	for dx = -1, 1 do
		local gx = sx + dx
		if gx >= 0 and gx <= 7 then
			for dy = -1, 1 do
				local gy = sy + dy
				if gy >= 0 and gy <= 7 then
					local c2 = gx * 8 + gy + 1
					for idx = sgOff[c2], sgOff[c2 + 1] - 1 do
						local pid = sgPolys[idx]
						local _, _, pz, d2 = closestPointOnPoly(tile, pid, wx, wy)
						if d2 > 0 and d2 <= haloR2 then
							local attr = pa[pid]
							local bc = attr % 8
							local area = pArea and pArea[pid] or 0
							local buried = hasCityWmo and bc == 0 and area == 0 and (topCityZ - pz) > 3.0
							local allowHalo = not buried
							if allowHalo and n > 0 and pz > maxExactZ + 4.0 then
								allowHalo = false
								for pi = 1, nPrv do
									if abs(zPrv[pi] - pz) <= 5.0 then
										allowHalo = true
										break
									end
								end
							end
							if allowHalo then
								local dup = false
								for k = 1, n do
									if abs(pz - cZ[k]) < 1.5 then
										if sqrt(d2) < cDxy[k] then
											cPoly[k], cTile[k], cZ[k], cDxy[k], cAttr[k] = pid, tile, pz, sqrt(d2), attr
											cArea[k] = area
										end
										dup = true
										break
									end
								end
								if not dup and n < HMM_MAX then
									n = n + 1
									cPoly[n], cTile[n], cZ[n], cDxy[n], cAttr[n] = pid, tile, pz, sqrt(d2), attr
									cArea[n] = area
									local dt = desireTier(attr)
									if dt > maxDesire then maxDesire = dt end
								end
							end
						end
					end
				end
			end
		end
	end

	h.cCount = n
	return n, maxDesire
end

local hmmState = {
	pCur = { 0, 0, 0, 0, 0, 0, 0, 0 },
	tCur = {},
	zCur = { 0, 0, 0, 0, 0, 0, 0, 0 },
	vCur = { 0, 0, 0, 0, 0, 0, 0, 0 },
	pPrv = { 0, 0, 0, 0, 0, 0, 0, 0 },
	tPrv = {},
	zPrv = { 0, 0, 0, 0, 0, 0, 0, 0 },
	vPrv = { 0, 0, 0, 0, 0, 0, 0, 0 },
	nPrv = 0,
	cPoly = { 0, 0, 0, 0, 0, 0, 0, 0 },
	cTile = {},
	cZ = { 0, 0, 0, 0, 0, 0, 0, 0 },
	cDxy = { 0, 0, 0, 0, 0, 0, 0, 0 },
	cAttr = { 0, 0, 0, 0, 0, 0, 0, 0 },
	cArea = { 0, 0, 0, 0, 0, 0, 0, 0 },
	cCount = 0,
}

local FloorHMM = {}
Spatial.FloorHMM = FloorHMM

function FloorHMM.Reset()
	local h = hmmState
	h.nPrv = 0
	for i = 1, HMM_MAX do
		h.tCur[i] = nil
		h.tPrv[i] = nil
		h.cTile[i] = nil
	end
end

-- Bias active HMM floor beliefs toward a hard anchor height `z` (NPC interaction, approach node, or unique subzone).
function FloorHMM.Anchor(z)
	if type(z) ~= "number" then
		return
	end
	local h = hmmState
	local nPrv = h.nPrv
	if nPrv <= 0 then
		return
	end
	local zPrv, vPrv = h.zPrv, h.vPrv
	local vMin = huge
	for i = 1, nPrv do
		local c = abs(zPrv[i] - z) * 2.0
		vPrv[i] = c
		if c < vMin then
			vMin = c
		end
	end
	for i = 1, nPrv do
		vPrv[i] = vPrv[i] - vMin
	end
end

-- Execute one 8-state Log-Viterbi step (strictly 0 bytes allocated!).
-- Returns: bestZ, margin (>= 2.5 => locked), bestPoly, bestTile
function FloorHMM.Step(map, wx, wy, dObs, vMax, dt, indoors, swimming, subzoneId, reset, falling)
	local st = TileStore.StateIfResident(map)
	if not st then
		return nil, 0, nil, nil
	end
	local h = hmmState
	local nCur, maxDesire = gatherHMMCands(st, wx, wy, h)
	if nCur == 0 then
		h.nPrv = 0
		return nil, 0, nil, nil
	end

	dObs = dObs or 0
	vMax = max(vMax or 14.0, 14.0)
	dt = dt or 0.25
	if dObs > 30.0 then
		reset = true
	end

	local cPoly, cTile, cZ, cDxy, cAttr, cArea = h.cPoly, h.cTile, h.cZ, h.cDxy, h.cAttr, h.cArea
	local pCur, tCur, zCur, vCur = h.pCur, h.tCur, h.zCur, h.vCur
	local pPrv, tPrv, zPrv, vPrv = h.pPrv, h.tPrv, h.zPrv, h.vPrv
	local nPrv = h.nPrv

	if reset or nPrv == 0 then
		local vMin, best = huge, 1
		for j = 1, nCur do
			local e = emissionCost(cDxy, cAttr, cArea, maxDesire, j, indoors, swimming, subzoneId)
			pCur[j], tCur[j], zCur[j], vCur[j] = cPoly[j], cTile[j], cZ[j], e
			if e < vMin then
				vMin, best = e, j
			end
		end
		local second = huge
		for j = 1, nCur do
			vCur[j] = vCur[j] - vMin
			if j ~= best and vCur[j] < second then
				second = vCur[j]
			end
		end
		h.pPrv, h.pCur = pCur, pPrv
		h.tPrv, h.tCur = tCur, tPrv
		h.zPrv, h.zCur = zCur, zPrv
		h.vPrv, h.vCur = vCur, vPrv
		h.nPrv = nCur
		return zCur[best], (nCur == 1 and 99 or second), pCur[best], tCur[best]
	end

	local vMin, best, minTrans = huge, 1, huge
	for j = 1, nCur do
		local pj, tj, zj = cPoly[j], cTile[j], cZ[j]
		local e = emissionCost(cDxy, cAttr, cArea, maxDesire, j, indoors, swimming, subzoneId)
		local bestPrev = huge
		for i = 1, nPrv do
			local tr = transitionCost(st, tPrv[i], pPrv[i], zPrv[i], tj, pj, zj, dObs, vMax, dt, falling)
			if tr < minTrans then
				minTrans = tr
			end
			local cost = vPrv[i] + tr
			if cost < bestPrev then
				bestPrev = cost
			end
		end
		local total = e + bestPrev
		pCur[j], tCur[j], zCur[j], vCur[j] = pj, tj, zj, total
		if total < vMin then
			vMin, best = total, j
		end
	end

	-- Teleport / blink / summon breakage guard (minTrans >= 25.0 -> clean re-seed from E_t).
	if minTrans >= HMM_BREAK_TRANS then
		h.nPrv = 0
		return FloorHMM.Step(map, wx, wy, dObs, vMax, dt, indoors, swimming, subzoneId, true)
	end

	local second = huge
	for j = 1, nCur do
		vCur[j] = vCur[j] - vMin
		if j ~= best and vCur[j] < second then
			second = vCur[j]
		end
	end
	h.pPrv, h.pCur = pCur, pPrv
	h.tPrv, h.tCur = tCur, tPrv
	h.zPrv, h.zCur = zCur, zPrv
	h.vPrv, h.vCur = vCur, vPrv
	h.nPrv = nCur
	return zCur[best], (nCur == 1 and 99 or second), pCur[best], tCur[best]
end
