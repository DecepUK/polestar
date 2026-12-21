-- Polestar_Nav/Nav3D/Raycast.lua
-- Strictly read-only, zero-allocation 3D convex-polygon raycast (Sight/Walls)
-- and native 3D implementations of all 5 terminal arrival safety predicates.
-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later (LICENSE).

local _, ns = ...

local floor, abs, sqrt, min = math.floor, math.abs, math.sqrt, math.min

local TileStore = ns.Nav3DTileStore
local Scratch = ns.Nav3DScratch
local Spatial = ns.Nav3DSpatial

local VOXEL = TileStore.VOXEL
local SIDE_DTX = TileStore.SIDE_DTX
local SIDE_DTY = TileStore.SIDE_DTY
local ZTOL = Spatial.ZTOL
local WALKABLE_CLIMB = 1.07
local MAX_RAY_POLYS = 256
local FOOTPRINT_RADIUS = 0.75
local FOOTPRINT_R2 = FOOTPRINT_RADIUS * FOOTPRINT_RADIUS
local FLOOR_SEP_Z = 3.5

local Raycast = {}
ns.Nav3DRaycast = Raycast

-- Reused 8-vertex scratch for zero-alloc ray traversal.
local rVx = { 0, 0, 0, 0, 0, 0, 0, 0 }
local rVy = { 0, 0, 0, 0, 0, 0, 0, 0 }
local rVz = { 0, 0, 0, 0, 0, 0, 0, 0 }
local rGx = { 0, 0, 0, 0, 0, 0, 0, 0 }
local rGz = { 0, 0, 0, 0, 0, 0, 0, 0 }
local surfBuf = {}

local function polyAllowed(tile, pid, profile, walls, strictDry)
	local attr = tile.pa[pid]
	local baseClass = attr % 8
	-- Water is never walkable dry sight.
	if baseClass == 6 then
		return false
	end
	-- Indoor/City rejected unless `walls` is true (Follow.lua open-ground vs wall check).
	if not walls and (baseClass == 4 or baseClass == 5) then
		return false
	end
	if not strictDry and profile then
		local Costs = ns.Costs
		local prof = Costs and Costs.Profile(profile) or profile
		if prof == "Horde" and (floor(attr / 8) % 2 == 1) then
			return false
		elseif prof == "Alliance" and (floor(attr / 16) % 2 == 1) then
			return false
		end
	end
	return true
end

-- Minimum squared 2D distance between two segments [p1, p2] and [q1, q2] (0 allocs).
local function ptSegDistSq(px, py, ax, ay, bx, by)
	local ex, ey = bx - ax, by - ay
	local l2 = ex * ex + ey * ey
	local t = 0
	if l2 > 1e-12 then
		t = ((px - ax) * ex + (py - ay) * ey) / l2
		if t < 0 then t = 0 elseif t > 1 then t = 1 end
	end
	local dx = px - (ax + ex * t)
	local dy = py - (ay + ey * t)
	return dx * dx + dy * dy
end

function Raycast.FaceHit(map, x, y, z, X, Y, Z)
	local faces = ns.meshFaces and ns.meshFaces[map]
	if not faces or not z or not Z then return end
	for i = 1,#faces do
		local q = faces[i]
		if abs(q[3]-z)<2 and abs(q[3]-Z)<2 and ptSegDistSq(q[1], q[2], x, y, X, Y)<.454^2 then return q end
	end
end

local function segSegDistSq(ax, ay, bx, by, cx, cy, dx, dy)
	-- Check intersection first.
	local r1x, r1y = bx - ax, by - ay
	local r2x, r2y = dx - cx, dy - cy
	local denom = r1x * r2y - r1y * r2x
	if abs(denom) > 1e-10 then
		local qpx, qpy = cx - ax, cy - ay
		local t = (qpx * r2y - qpy * r2x) / denom
		local u = (qpx * r1y - qpy * r1x) / denom
		if t >= 0 and t <= 1 and u >= 0 and u <= 1 then
			return 0
		end
	end
	local d1 = ptSegDistSq(ax, ay, cx, cy, dx, dy)
	local d2 = ptSegDistSq(bx, by, cx, cy, dx, dy)
	local d3 = ptSegDistSq(cx, cy, ax, ay, bx, by)
	local d4 = ptSegDistSq(dx, dy, ax, ay, bx, by)
	return min(min(d1, d2), min(d3, d4))
end

-- Determine cardinal border side for an unlinked edge e of curPoly (using loaded rGx/rGz).
local function borderSideOf(nv, e)
	local i1 = e + 1
	local i2 = (e + 1) % nv + 1
	local gx1, gx2 = rGx[i1], rGx[i2]
	if gx1 == 200 and gx2 == 200 then return 0 end
	if gx1 == 0 and gx2 == 0 then return 4 end
	local gz1, gz2 = rGz[i1], rGz[i2]
	if gz1 == 200 and gz2 == 200 then return 2 end
	if gz1 == 0 and gz2 == 0 then return 6 end
	return nil
end

-- Resolve neighbor across edge `e` at crossing fraction `u` (strictly read-only, 0 allocs).
-- Returns: nextTile, nextPoly, uncached (true if neighbor tile exists on disk but is not loaded)
local function stepAcrossEdge(st, tile, pid, nv, coff, e, u)
	local ck = tile.c[coff + e + 1]
	local nbrPoly = floor(ck / 65536)
	if nbrPoly > 0 then
		return tile, nbrPoly, false
	end
	local side = borderSideOf(nv, e)
	if side == nil then
		return nil, nil, false -- solid wall / cliff edge
	end
	local ntx = tile.tx + SIDE_DTX[side]
	local nty = tile.ty + SIDE_DTY[side]
	local nkey = TileStore.TileKey(ntx, nty)
	local nbrTile = st.tiles[nkey]
	if nbrTile == nil then
		-- Tile not decoded yet: check if chunk exists to distinguish uncached vs void.
		local ckey = TileStore.ChunkKeyOf(ntx, nty)
		local chunks = st.D.packed and st.D.packed.chunks
		if chunks and chunks[ckey] then
			return nil, nil, true
		end
		return nil, nil, false
	end
	if not nbrTile then
		return nil, nil, false
	end
	local xl = tile.xNbr[side] == nbrTile and tile.xLinks[side] or TileStore.LinkSide(tile, side, nbrTile)
	local pl = xl and xl[pid]
	if not pl then
		return nil, nil, false
	end
	local u255 = u * 255
	for j = 1, #pl, 4 do
		if pl[j] == e and u255 >= pl[j + 2] - 2 and u255 <= pl[j + 3] + 2 then
			return nbrTile, pl[j + 1], false
		end
	end
	return nil, nil, false
end

-- Check if an edge of curPoly is a solid unlinked wall (not internal, not linked cross-tile).
local function isSolidWallEdge(st, tile, pid, nv, coff, e)
	if tile.c[coff + e + 1] >= 65536 then
		return false
	end
	local side = borderSideOf(nv, e)
	if side == nil then
		return true
	end
	local ntx = tile.tx + SIDE_DTX[side]
	local nty = tile.ty + SIDE_DTY[side]
	local nbrTile = TileStore.GetLoaded(st, ntx, nty)
	if not nbrTile then
		return true
	end
	local xl = tile.xNbr[side] == nbrTile and tile.xLinks[side] or nil
	local pl = xl and xl[pid]
	if pl then
		for j = 1, #pl, 4 do
			if pl[j] == e then
				return false
			end
		end
	end
	return true
end

-- Core zero-allocation 3D convex-polygon raycast.
-- clearanceR2 > 0 checks FootprintDrySight capsule clearance against all solid wall edges.
local function castRay(map, x1, y1, z1, x2, y2, z2, profile, walls, visit, strictDry, clearanceR2)
	local st = TileStore.StateIfResident(map)
	if not st then
		return nil, nil
	end
	if Raycast.FaceHit(map, x1, y1, z1, x2, y2, z2) then return false, 0 end
	-- A short jump can have both ends over the same simplified polygon.
	-- Reject the chord when it changes height by more than a walkable step
	-- and the two sampled ground heights do not follow that change.
	if z1 and z2 and abs(z1-z2)>WALKABLE_CLIMB and (x1-x2)^2+(y1-y2)^2<=2.2^2 then
		local _, _, a = Spatial.FindPolyLoaded(st, x1, y1, z1, ZTOL)
		local _, _, b = Spatial.FindPolyLoaded(st, x2, y2, z2, ZTOL)
		if not a or not b or abs((b-a)-(z2-z1))>.35 then return false, 0 end
	end
	if strictDry and ns.doorways and ns.doorways[map] then
		for _, door in ipairs(ns.doorways[map]) do
			for _, q in ipairs(door.counter or {}) do
				if z1 and z2 and abs(z1-q[3])<1 and abs(z2-q[3])<1
					and ptSegDistSq(q[1], q[2], x1, y1, x2, y2) <= door.width^2 then
					return false, 0
				end
			end
		end
	end
	if TileStore.CutBlocked(st.D.cuts, x1, y1, z1, x2, y2, z2) then return false, 0 end
	local endTol = strictDry and 2.0 or ZTOL
	local curTile, curPoly, curZ, loaded = Spatial.FindPolyLoaded(st, x1, y1, z1, endTol)
	if not loaded then
		return nil, nil
	end
	if not curPoly then
		return false, 0
	end
	-- Match PathGrid.Sight: start polygon rejects water/hostile hubs (and indoor/city only on strictDry);
	-- stepping onto a new polygon enforces the full `walls` check.
	if not polyAllowed(curTile, curPoly, profile, strictDry and walls or true, strictDry) then
		return false, 0
	end
	if visit then
		visit(curTile.key, curPoly, curTile.pa[curPoly])
	end

	local rdx, rdy = x2 - x1, y2 - y1
	local rLen2 = rdx * rdx + rdy * rdy
	if rLen2 < 1e-10 then
		if z2 ~= nil and abs(curZ - z2) > endTol then
			return false, 0
		end
		return true, 1.0
	end
	local cx1, cy1, cx2, cy2 = x1, y1, x2, y2
	if clearanceR2 and clearanceR2 > 0 then
		local rLen = sqrt(rLen2)
		local inset = sqrt(clearanceR2)
		if inset > rLen * 0.25 then inset = rLen * 0.25 end
		local frac = inset / rLen
		cx1, cy1 = x1 + rdx * frac, y1 + rdy * frac
		cx2, cy2 = x2 - rdx * frac, y2 - rdy * frac
	end

	local prevTile, prevPoly = nil, nil
	local lastCrossZ = curZ
	local bestT = 0

	for _ = 1, MAX_RAY_POLYS do
		local pv = curTile.p[curPoly]
		local nv = (pv % 8) + 3
		local coff = floor(pv / 32)
		local c, v = curTile.c, curTile.v
		local wx0, wy0, zBase = curTile.wx0, curTile.wy0, curTile.zBase

		for i = 1, nv do
			local pk = v[c[coff + i] % 65536]
			local gx = pk % 256
			local rem = (pk - gx) * (1 / 256)
			local gz = rem % 256
			local gy = (rem - gz) * (1 / 256)
			rGx[i] = gx
			rGz[i] = gz
			rVx[i] = wx0 + gz * VOXEL
			rVy[i] = wy0 + gx * VOXEL
			rVz[i] = zBase + gy * VOXEL
		end

		-- Optional FootprintDrySight clearance check against every solid wall edge along the interior of the ray.
		if clearanceR2 and clearanceR2 > 0 then
			for e = 0, nv - 1 do
				if isSolidWallEdge(st, curTile, curPoly, nv, coff, e) then
					local i1 = e + 1
					local i2 = (e + 1) % nv + 1
					if segSegDistSq(cx1, cy1, cx2, cy2, rVx[i1], rVy[i1], rVx[i2], rVy[i2]) < clearanceR2 then
						return false, bestT
					end
				end
			end
		end

		-- Find exiting edge with minimum tHit in [0, 1).
		local exitT = 1.0 + 1e-6
		local bestEdge = -1
		local bestAx, bestAy, bestAz, bestEx, bestEy, bestEz = 0, 0, 0, 0, 0, 0

		for e = 0, nv - 1 do
			local i1 = e + 1
			local i2 = (e + 1) % nv + 1
			local ax, ay = rVx[i1], rVy[i1]
			local ex, ey = rVx[i2] - ax, rVy[i2] - ay
			local denom = rdx * ey - rdy * ex
			if denom > 1e-9 then
				local t = ((ax - x1) * ey - (ay - y1) * ex) / denom
				if t < exitT then
					exitT = t
					bestEdge = e
					bestAx, bestAy, bestAz = ax, ay, rVz[i1]
					bestEx, bestEy, bestEz = ex, ey, rVz[i2] - rVz[i1]
				end
			end
		end

		-- Target reached inside current polygon.
		if bestEdge < 0 or exitT >= 1.0 - 1e-6 then
			local zEnd = Spatial.PolyContainsAndZ(curTile, curPoly, x2, y2)
			if zEnd == nil then
				if bestEdge < 0 then
					return false, bestT
				end
			else
				if strictDry and abs(zEnd - lastCrossZ) > ZTOL then
					return false, 1.0
				end
				if z2 ~= nil then
					if abs(zEnd - z2) > endTol then
						return false, 1.0
					end
					-- Reject if a distinct stacked floor at (x2, y2) is genuinely closer to z2.
					local t2, p2, zBest = Spatial.FindPolyLoaded(st, x2, y2, z2, endTol)
					if t2 and p2 and (t2 ~= curTile or p2 ~= curPoly) and abs(zBest - z2) + 0.35 < abs(zEnd - z2) then
						return false, 1.0
					end
				end
				return true, 1.0
			end
		end

		bestT = exitT < 0 and 0 or exitT
		local hx = x1 + rdx * bestT
		local hy = y1 + rdy * bestT
		local edgeLen2 = bestEx * bestEx + bestEy * bestEy
		local u = edgeLen2 > 1e-12 and (((hx - bestAx) * bestEx + (hy - bestAy) * bestEy) / edgeLen2) or 0.5
		if u < 0 then u = 0 elseif u > 1 then u = 1 end
		local crossZ = bestAz + bestEz * u

		local nextTile, nextPoly, uncached = stepAcrossEdge(st, curTile, curPoly, nv, coff, bestEdge, u)

		-- Corner-vertex grazing guard: if ray grazes a vertex (u near 0 or 1), try incident edge.
		if not nextPoly and not uncached and (u <= 1e-3 or u >= 1.0 - 1e-3) then
			local adjEdge = u <= 1e-3 and ((bestEdge + nv - 1) % nv) or ((bestEdge + 1) % nv)
			local adjU = u <= 1e-3 and 1.0 or 0.0
			local t2, p2, unc2 = stepAcrossEdge(st, curTile, curPoly, nv, coff, adjEdge, adjU)
			if unc2 then
				return nil, nil
			end
			if p2 and not (t2 == prevTile and p2 == prevPoly) then
				nextTile, nextPoly = t2, p2
			end
		end

		if uncached then
			return nil, nil
		end
		if not nextPoly then
			return false, bestT
		end
		if nextTile == prevTile and nextPoly == prevPoly then
			return false, bestT
		end
		if not polyAllowed(nextTile, nextPoly, profile, walls, strictDry) then
			return false, bestT
		end

		-- Vertical step & steep uphill slope validation.
		local nextAreaCode = floor(nextTile.p[nextPoly] / 8) % 4
		if strictDry or nextAreaCode == 2 then
			local zNext = Spatial.PolyContainsAndZ(nextTile, nextPoly, hx, hy)
			if not zNext then
				local _, _, czNext = Spatial.ClosestPointOnPoly(nextTile, nextPoly, hx, hy)
				zNext = czNext
			end
			if strictDry and abs(zNext - crossZ) > WALKABLE_CLIMB then
				return false, bestT
			end
			if nextAreaCode == 2 then
				local cx, cy, czCur = Spatial.PolyCentroid(curTile, curPoly)
				local nx, ny, nz = Spatial.PolyCentroid(nextTile, nextPoly)
				local flat = sqrt((nx - cx) * (nx - cx) + (ny - cy) * (ny - cy))
				-- Walkable 30-50 deg ramps/stairs are passable sight; only near-vertical cliff faces (> 50 deg) block.
				if (nz - czCur) > 1.19 * flat and (nz - czCur) > 1.5 then
					return false, bestT
				end
			end
		end

		if visit then
			visit(nextTile.key, nextPoly, nextTile.pa[nextPoly])
		end

		lastCrossZ = crossZ
		prevTile, prevPoly = curTile, curPoly
		curTile, curPoly = nextTile, nextPoly
	end

	return false, bestT
end

-- Public Path.Sight(map, x1, y1, z1, x2, y2, z2, profile, walls, visit) -> boolean|nil, number?
function Raycast.Sight(map, x1, y1, z1, x2, y2, z2, profile, walls, visit)
	return castRay(map, x1, y1, z1, x2, y2, z2, profile, walls, visit, false, 0)
end

-- Clearance-buffered 3D raycast (zero-alloc wrapper over castRay passing clearanceR^2).
function Raycast.SightClear(map, x1, y1, z1, x2, y2, z2, profile, walls, clearanceR)
	local r2 = (clearanceR and clearanceR > 0) and (clearanceR * clearanceR) or 0
	return castRay(map, x1, y1, z1, x2, y2, z2, profile, walls, nil, false, r2)
end

-- 1. FinalDrySight(map, x, y, z, gx, gy, gz) -> boolean
function Raycast.FinalDrySight(map, x, y, z, gx, gy, gz)
	local ok = castRay(map, x, y, z, gx, gy, gz, nil, true, nil, true, FOOTPRINT_R2)
	return ok == true
end

-- 2. FootprintDrySight(map, x, y, z, gx, gy, gz) -> boolean
function Raycast.FootprintDrySight(map, x, y, z, gx, gy, gz)
	local ok = castRay(map, x, y, z, gx, gy, gz, nil, true, nil, true, FOOTPRINT_R2)
	return ok == true
end

-- 3. FinalBodyBlocked(map, x, y, z, ax, ay, limit, az) -> boolean
function Raycast.FinalBodyBlocked(map, x, y, z, ax, ay, limit, az)
	if not z then
		return false
	end
	local dx, dy = ax - x, ay - y
	local d2 = dx * dx + dy * dy
	if d2 < 0.12 * 0.12 then
		return false
	end
	local tx, ty, tz = ax, ay, az
	if limit and limit > 0 then
		local d = sqrt(d2)
		if d > limit then
			local f = limit / d
			tx = x + dx * f
			ty = y + dy * f
			if z and az then
				tz = z + (az - z) * f
			end
		end
	end
	local ok = castRay(map, x, y, z, tx, ty, tz, nil, true, nil, true, 0)
	if ok == nil and not (InCombatLockdown and InCombatLockdown()) then
		local st = TileStore.State(map)
		if st then
			local tx1, ty1 = TileStore.WorldToTile(st, x, y)
			local t1 = TileStore.GetTile(st, tx1, ty1)
			local tx2, ty2 = TileStore.WorldToTile(st, tx, ty)
			if tx2 ~= tx1 or ty2 ~= ty1 then
				TileStore.GetTile(st, tx2, ty2)
			end
			if t1 then
				ok = castRay(map, x, y, z, tx, ty, tz, nil, true, nil, true, 0)
			end
		end
	end
	return ok == false
end

-- Bounded read-only BFS between two polygons on resident tiles (strictly 0 bytes allocated).
local function locallyConnected(t1, p1, t2, p2, maxHops, maxDist)
	if t1 == t2 and p1 == p2 then
		return true
	end
	local a = Scratch.Acquire()
	local gen = Scratch.NextBfsGen(a)
	local vis = a.bfsVis
	local qT, qP, qD, qH = a.bfsTile, a.bfsPoly, a.bfsDist, a.bfsHops
	local head, tail = 1, 1
	vis[t1.key * 4096 + p1] = gen
	qT[1], qP[1], qD[1], qH[1] = t1, p1, 0, 0

	while head <= tail do
		local curT, curP, curD, curH = qT[head], qP[head], qD[head], qH[head]
		head = head + 1
		if curH < maxHops then
			local ux, uy, uz = Spatial.PolyCentroid(curT, curP)
			local pv = curT.p[curP]
			local nv = (pv % 8) + 3
			local coff = floor(pv / 32)
			local c = curT.c
			for i = 1, nv do
				local np = floor(c[coff + i] / 65536)
				if np > 0 then
					local nk = curT.key * 4096 + np
					if vis[nk] ~= gen then
						local nx, ny, nz = Spatial.PolyCentroid(curT, np)
						local dx, dy, dz = nx - ux, ny - uy, nz - uz
						local nd = curD + sqrt(dx * dx + dy * dy + dz * dz)
						if nd <= maxDist then
							if curT == t2 and np == p2 then
								return true
							end
							if tail < Scratch.MINI_BFS_CAP then
								vis[nk] = gen
								tail = tail + 1
								qT[tail], qP[tail], qD[tail], qH[tail] = curT, np, nd, curH + 1
							end
						end
					end
				end
			end
			for side = 0, 6, 2 do
				local nbrT = curT.xNbr[side]
				local xl = curT.xLinks[side]
				local pl = nbrT and xl and xl[curP]
				if pl then
					for j = 1, #pl, 4 do
						local np = pl[j + 1]
						local nk = nbrT.key * 4096 + np
						if vis[nk] ~= gen then
							local nx, ny, nz = Spatial.PolyCentroid(nbrT, np)
							local dx, dy, dz = nx - ux, ny - uy, nz - uz
							local nd = curD + sqrt(dx * dx + dy * dy + dz * dz)
							if nd <= maxDist then
								if nbrT == t2 and np == p2 then
									return true
								end
								if tail < Scratch.MINI_BFS_CAP then
									vis[nk] = gen
									tail = tail + 1
									qT[tail], qP[tail], qD[tail], qH[tail] = nbrT, np, nd, curH + 1
								end
							end
						end
					end
				end
			end
		end
	end
	return false
end

-- 4. ContradictsPointFloor(map, x, y, z, gx, gy, gz) -> boolean
function Raycast.ContradictsPointFloor(map, x, y, z, gx, gy, gz)
	if z == nil or gz == nil or abs(z - gz) <= FLOOR_SEP_Z then
		return false
	end
	local st = TileStore.StateIfResident(map)
	if not st then
		return false
	end
	local n = Spatial.SurfacesLoaded(map, gx, gy, surfBuf)
	if not n or n < 2 then
		return false
	end
	local distGoal = abs(gz - z)
	local closerOther = false
	for i = 1, n do
		local sz = surfBuf[i]
		if abs(sz - gz) > 1.0 and abs(sz - z) < distGoal then
			closerOther = true
			break
		end
	end
	if not closerOther then
		return false
	end
	local t1, p1 = Spatial.FindPolyLoaded(st, x, y, z, ZTOL)
	local t2, p2 = Spatial.FindPolyLoaded(st, gx, gy, gz, ZTOL)
	if t1 and p1 and t2 and p2 then
		if locallyConnected(t1, p1, t2, p2, 12, 6.0) then
			return false
		end
	end
	return true
end

-- 5. OnSeparateLocalFloors(map, x, y, z, gx, gy, gz) -> boolean
function Raycast.OnSeparateLocalFloors(map, x, y, z, gx, gy, gz)
	if z == nil or gz == nil or abs(z - gz) <= FLOOR_SEP_Z then
		return false
	end
	local st = TileStore.StateIfResident(map)
	if not st and not (InCombatLockdown and InCombatLockdown()) then
		st = TileStore.State(map)
	end
	if not st then
		return false
	end
	local t1, p1, _, l1 = Spatial.FindPolyLoaded(st, x, y, z, ZTOL)
	local t2, p2, _, l2 = Spatial.FindPolyLoaded(st, gx, gy, gz, ZTOL)
	if (not l1 or not l2) and not (InCombatLockdown and InCombatLockdown()) then
		local tx1, ty1 = TileStore.WorldToTile(st, x, y)
		if not l1 then TileStore.GetTile(st, tx1, ty1) end
		local tx2, ty2 = TileStore.WorldToTile(st, gx, gy)
		if not l2 and (tx2 ~= tx1 or ty2 ~= ty1 or l1) then TileStore.GetTile(st, tx2, ty2) end
		t1, p1 = Spatial.FindPolyLoaded(st, x, y, z, ZTOL)
		t2, p2 = Spatial.FindPolyLoaded(st, gx, gy, gz, ZTOL)
	end
	if not (t1 and p1 and t2 and p2) then
		return false
	end
	return not locallyConnected(t1, p1, t2, p2, 12, 15.0)
end
