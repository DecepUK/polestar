-- Polestar_Nav/Nav3D/Funnel.lua
-- Off-mesh corridor segmentation, right-handed WoW CCW portal extraction, adaptive wall-edge
-- clearance inset, zero-alloc 3D SSFA + 1D Golden-Section Snell refraction, crest Z preservation,
-- outdoor 40 yd subdivision, and wet/covered/detail/terrainTurn/hubs metadata emission.
-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later (LICENSE).

local _, ns = ...

local floor, abs, sqrt, min, max, huge, atan2 = math.floor, math.abs, math.sqrt, math.min, math.max, math.huge, math.atan2
local byte = string.byte
local sort, remove = table.sort, table.remove

local TileStore = ns.Nav3DTileStore
local Scratch = ns.Nav3DScratch
local Spatial = ns.Nav3DSpatial
local Raycast = ns.Nav3DRaycast

local VOXEL = TileStore.VOXEL
local SIDE_DTX = TileStore.SIDE_DTX
local SIDE_DTY = TileStore.SIDE_DTY

local CORNER_INSET = 2.75 -- yd wall/cliff/canal-rim clearance (capped at 0.42 * W)
local INSET_FRAC = 0.42
local HEIGHT_DEV_MAX = 2.0 -- yd max chord Z deviation over hills/bridges/ramps
local MAX_SEG_LEN = 40.0 -- yd max segment span for Follow.lua & RouteLines.lua
local INV_PHI = 0.6180339887498949
local TURN_COS = 0.8660254 -- cos(30 deg) for terrainTurn flagging

local Funnel = {}
ns.Nav3DFunnel = Funnel

-- Cooperative yield every 64 portals.
local function checkpoint()
	local P = ns.Path
	if P and P.Checkpoint then
		P.Checkpoint()
	end
end

-- Signed 2x area in right-handed WoW (wx, wy) plane (> 0 iff C is LEFT of A -> B).
local function triArea2(ax, ay, bx, by, cx, cy)
	return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
end

-- Check whether vertex `vid` on `tile` touches any solid wall/cliff edge or dry-to-water rim (0 allocs).
local function isWallVertex(st, tile, pid, vid, waterWalking)
	local pv = tile.p[pid]
	local nv = (pv % 8) + 3
	local coff = floor(pv / 32)
	local c, v, pa = tile.c, tile.v, tile.pa
	local dryPoly = not waterWalking and (pa[pid] % 8) ~= 6
	for e = 0, nv - 1 do
		local ck = c[coff + e + 1]
		local vA = ck % 65536
		local vB = c[coff + ((e + 1) % nv) + 1] % 65536
		if vA == vid or vB == vid then
			if ck < 65536 then
				-- Unlinked edge: check if it is a linked cross-tile border edge.
				local pkA, pkB = v[vA], v[vB]
				local gxA, gxB = pkA % 256, pkB % 256
				local gzA = floor(pkA / 256) % 256
				local gzB = floor(pkB / 256) % 256
				local side = nil
				if gxA == 200 and gxB == 200 then side = 0
				elseif gxA == 0 and gxB == 0 then side = 4
				elseif gzA == 200 and gzB == 200 then side = 2
				elseif gzA == 0 and gzB == 0 then side = 6
				end
				if side == nil then
					return true
				end
				local nbrT = TileStore.GetLoaded(st, tile.tx + SIDE_DTX[side], tile.ty + SIDE_DTY[side])
				local xl = nbrT and tile.xNbr[side] == nbrT and tile.xLinks[side] or nil
				local pl = xl and xl[pid]
				local linked = false
				if pl then
					for j = 1, #pl, 4 do
						if pl[j] == e then
							linked = true
							if dryPoly and nbrT.pa and (nbrT.pa[pl[j + 1]] % 8) == 6 then
								return true
							end
						end
					end
				end
				if not linked then
					return true
				end
			elseif dryPoly then
				local nbrPoly = floor(ck / 65536)
				if nbrPoly > 0 and (pa[nbrPoly] % 8) == 6 then
					return true
				end
			end
		end
	end
	return false
end

-- Extract portal segment (R = vA clipped at bmin, L = vB clipped at bmax) for corridor step k -> k+1.
local function extractPortal(st, t1, p1, t2, p2, linkCode, waterWalking)
	local pv = t1.p[p1]
	local nv = (pv % 8) + 3
	local coff = floor(pv / 32)
	local e, bmin, bmax = 0, 0, 255
	if linkCode < 8 then
		e = linkCode
	else
		local side = floor((linkCode - 8) / 8) * 2
		e = (linkCode - 8) % 8
		local xl = t1.xNbr[side] == t2 and t1.xLinks[side] or TileStore.LinkSide(t1, side, t2)
		local pl = xl and xl[p1]
		if pl then
			for j = 1, #pl, 4 do
				if pl[j] == e and pl[j + 1] == p2 then
					bmin, bmax = pl[j + 2], pl[j + 3]
					break
				end
			end
		end
	end
	local c = t1.c
	local vA = c[coff + e + 1] % 65536
	local vB = c[coff + ((e + 1) % nv) + 1] % 65536
	local ax, ay, az = Spatial.VertXYZ(t1, vA)
	local bx, by, bz = Spatial.VertXYZ(t1, vB)
	local t0 = bmin * (1 / 255)
	local t1f = bmax * (1 / 255)
	local rx, ry, rz = ax + (bx - ax) * t0, ay + (by - ay) * t0, az + (bz - az) * t0
	local lx, ly, lz = ax + (bx - ax) * t1f, ay + (by - ay) * t1f, az + (bz - az) * t1f
	-- Preserve intentional dry <-> water transitions (planned swim entry/exit) without pushing away from shore.
	local allowWater = waterWalking or (t1.pa[p1] % 8) == 6 or (t2.pa[p2] % 8) == 6
	local wallR = isWallVertex(st, t1, p1, vA, allowWater)
	local wallL = isWallVertex(st, t1, p1, vB, allowWater)
	-- Also check if endpoints touch wall edges on destination polygon (same tile only).
	if t1 == t2 then
		if not wallR then wallR = isWallVertex(st, t2, p2, vA, allowWater) end
		if not wallL then wallL = isWallVertex(st, t2, p2, vB, allowWater) end
	end
	return rx, ry, rz, lx, ly, lz, wallR, wallL
end

-- Exact 6-iteration Golden-Section 1D Snell Refraction on inset portal [ax,ay,az] -> [bx,by,bz].
local function snellPortalPoint(px, py, nx, ny, ax, ay, az, bx, by, bz, w1, w2)
	local dx, dy, dz = bx - ax, by - ay, bz - az
	local lo, hi = 0.0, 1.0
	local c = hi - INV_PHI * (hi - lo)
	local d = lo + INV_PHI * (hi - lo)
	local cx, cy = ax + c * dx, ay + c * dy
	local fc = w1 * sqrt((cx - px) * (cx - px) + (cy - py) * (cy - py))
		+ w2 * sqrt((nx - cx) * (nx - cx) + (ny - cy) * (ny - cy))
	local ex, ey = ax + d * dx, ay + d * dy
	local fd = w1 * sqrt((ex - px) * (ex - px) + (ey - py) * (ey - py))
		+ w2 * sqrt((nx - ex) * (nx - ex) + (ny - ey) * (ny - ey))
	for _ = 1, 6 do
		if fc < fd then
			hi, d, fd = d, c, fc
			c = hi - INV_PHI * (hi - lo)
			cx, cy = ax + c * dx, ay + c * dy
			fc = w1 * sqrt((cx - px) * (cx - px) + (cy - py) * (cy - py))
				+ w2 * sqrt((nx - cx) * (nx - cx) + (ny - cy) * (ny - cy))
		else
			lo, c, fc = c, d, fd
			d = lo + INV_PHI * (hi - lo)
			ex, ey = ax + d * dx, ay + d * dy
			fd = w1 * sqrt((ex - px) * (ex - px) + (ey - py) * (ey - py))
				+ w2 * sqrt((nx - ex) * (nx - ex) + (ny - ey) * (ny - ey))
		end
	end
	local t = (lo + hi) * 0.5
	return ax + t * dx, ay + t * dy, az + t * dz
end

-- Determine segment cls from polygon attr byte (0=walk, 1=steep, 2=swim, 5=indoor).
local function clsOfAttr(attr, waterWalking)
	local base = attr % 8
	if base == 6 then
		return waterWalking and 0 or 2
	elseif base == 3 then
		return 1
	elseif base == 4 then
		return 5
	end
	return 0
end

local function appendPoint(points, map, x, y, z, covered, detail, cls, rideFrom, boarding)
	local n = #points
	if n > 0 and not boarding and not rideFrom then
		local prev = points[n]
		local dx, dy = x - prev.x, y - prev.y
		local dz = (z and prev.z) and abs(z - prev.z) or 0
		if dx * dx + dy * dy < 1e-4 and dz < 0.25 and (cls == nil or cls == prev.cls) then
			if covered then prev.covered = true end
			if detail then prev.detail = true end
			return prev
		end
	end
	local pt = { map = map, x = x, y = y, z = z }
	if covered then pt.covered = true end
	if detail then pt.detail = true end
	if cls and cls ~= 0 then pt.cls = cls end
	if rideFrom then pt.rideFrom = rideFrom end
	if boarding then pt.boarding = boarding end
	points[n + 1] = pt
	return pt
end

local function sheltered(attr)
	return attr % 8 == 4 or floor(attr / 32) % 2 == 1
end

-- Emit straight segment (ax,ay,az) -> (bx,by,bz) spanning portals [iA..iB], preserving hill/bridge
-- crests (|dz| <= HEIGHT_DEV_MAX) and subdividing outdoor spans > MAX_SEG_LEN (40 yd).
local function emitSpan(points, map, a, ax, ay, az, bx, by, bz, iA, iB, covered, detail, cls, waterWalking, depth)
	local pRx, pRy, pRz = a.pRx, a.pRy, a.pRz
	local pLx, pLy, pLz = a.pLx, a.pLy, a.pLz
	local pAttr = a.pAttr

	-- Check crest/ramp Z deviation across intermediate portals.
	if depth < 6 and iB - iA > 1 then
		local segDx, segDy = bx - ax, by - ay
		local bestDev, bestJ, bestX, bestY, bestZ = HEIGHT_DEV_MAX, nil, nil, nil, nil
		for j = iA + 1, iB - 1 do
			local rx, ry, rz = pRx[j], pRy[j], pRz[j]
			local px, py = pLx[j] - rx, pLy[j] - ry
			local denom = segDx * py - segDy * px
			if abs(denom) > 1e-8 then
				local qx, qy = rx - ax, ry - ay
				local s = (qx * py - qy * px) / denom
				local t = (qx * segDy - qy * segDx) / denom
				if s > 0.02 and s < 0.98 then
					-- A straight, level tunnel has no corner or crest to
					-- preserve its mouth. Split at the actual crossing,
					-- keeping the same chord and the depth bound above.
					local doorway = t >= 0 and t <= 1 and sheltered(pAttr[j]) ~= sheltered(pAttr[j + 1])
					if t < 0 then t = 0 elseif t > 1 then t = 1 end
					local zMesh = rz + (pLz[j] - rz) * t
					local zChord = az + (bz - az) * s
					local dev = abs(zMesh - zChord)
					if dev > bestDev or (doorway and not bestJ) then
						bestDev = max(bestDev, dev)
						bestJ = j
						bestX = rx + px * t
						bestY = ry + py * t
						bestZ = zMesh
					end
				end
			end
		end
		-- A straight span can cut across a forbidden climb even though
		-- the corridor bends round it. Keep a portal only if both halves
		-- are clear. The final boundary check still rejects unsafe walks.
		local cuts = a.spanCuts
		if not bestJ and cuts and TileStore.CutBlocked(cuts, ax, ay, az, bx, by, bz) then
			for j = iA + 1, iB - 1 do
				local x, y, z = (pRx[j]+pLx[j])*.5, (pRy[j]+pLy[j])*.5, (pRz[j]+pLz[j])*.5
				if not TileStore.CutBlocked(cuts, ax, ay, az, x, y, z)
					and not TileStore.CutBlocked(cuts, x, y, z, bx, by, bz)
					and Raycast.SightClear(map, ax, ay, az, x, y, z, nil, true, .25)
					and Raycast.SightClear(map, x, y, z, bx, by, bz, nil, true, .25) then
					bestJ, bestX, bestY, bestZ = j, x, y, z
					break
				end
			end
		end
		if bestJ then
			local midAttr = pAttr[bestJ] or 0
			local midCov = floor(midAttr / 32) % 2 == 1
			local midCls = clsOfAttr(midAttr, waterWalking)
			emitSpan(points, map, a, ax, ay, az, bestX, bestY, bestZ, iA, bestJ, midCov, detail, midCls, waterWalking, depth + 1)
			emitSpan(points, map, a, bestX, bestY, bestZ, bx, by, bz, bestJ, iB, covered, detail, cls, waterWalking, depth + 1)
			return
		end
	end

	-- Accumulate exact water yards along chord [ax,ay -> bx,by] across traversed portals [iA+1 .. iB-1].
	local dx, dy = bx - ax, by - ay
	local flat = sqrt(dx * dx + dy * dy)
	if not waterWalking and flat > 1e-4 then
		if iB - iA > 1 and iA >= 0 then
			local prevS = 0.0
			local wetFrac = 0.0
			for j = iA + 1, iB - 1 do
				local rx, ry = pRx[j], pRy[j]
				local px, py = pLx[j] - rx, pLy[j] - ry
				local denom = dx * py - dy * px
				local s = prevS
				if abs(denom) > 1e-8 then
					s = ((rx - ax) * py - (ry - ay) * px) / denom
					if s < prevS then s = prevS elseif s > 1.0 then s = 1.0 end
				end
				local ja = pAttr[j]
				if ja and (ja % 8) == 6 then
					wetFrac = wetFrac + (s - prevS)
				end
				prevS = s
			end
			if cls == 2 or (pAttr[iB] and (pAttr[iB] % 8) == 6) then
				wetFrac = wetFrac + (1.0 - prevS)
			end
			if wetFrac > 0 then
				points.wet = (points.wet or 0) + flat * wetFrac
			end
		elseif cls == 2 then
			points.wet = (points.wet or 0) + flat
		end
	end

	-- Outdoor max segment length subdivision (<= 40 yd for Follow.lua & RouteLines.lua).
	if flat > MAX_SEG_LEN then
		local steps = floor(flat / MAX_SEG_LEN) + 1
		local inv = 1 / steps
		for s = 1, steps - 1 do
			local f = s * inv
			local mx = ax + dx * f
			local my = ay + dy * f
			local mz = az + (bz - az) * f
			-- Sample continuous mesh height if polygon is resident.
			local hz = Spatial.SurfaceHeight(map, mx, my, mz)
			if hz and abs(hz - mz) <= 6.0 then
				mz = hz
			end
			appendPoint(points, map, mx, my, mz, covered, false, cls, nil, nil)
		end
	end

	appendPoint(points, map, bx, by, bz, covered, detail, cls, nil, nil)
end

-- Zero-allocation 3D SSFA over portals [pStart .. pEnd] inside Scratch arrays `a`.
-- Appends smoothed waypoints from (sx,sy,sz) to (gx,gy,gz) onto `points`.
local function runSSFA(points, map, a, pStart, pEnd, sx, sy, sz, gx, gy, gz, waterWalking, endAttr)
	local pRx, pRy, pRz = a.pRx, a.pRy, a.pRz
	local pLx, pLy, pLz = a.pLx, a.pLy, a.pLz
	local pAttr, pW = a.pAttr, a.pW

	-- Temporarily place goal degenerate portal at pEnd + 1.
	local endIdx = pEnd + 1
	local savedRx, savedRy, savedRz = pRx[endIdx], pRy[endIdx], pRz[endIdx]
	local savedLx, savedLy, savedLz = pLx[endIdx], pLy[endIdx], pLz[endIdx]
	local savedAttr, savedW = pAttr[endIdx], pW[endIdx]
	pRx[endIdx], pRy[endIdx], pRz[endIdx] = gx, gy, gz
	pLx[endIdx], pLy[endIdx], pLz[endIdx] = gx, gy, gz
	pAttr[endIdx] = endAttr or pAttr[pEnd] or pAttr[pStart] or 0
	pW[endIdx] = 0

	local ax, ay, az = sx, sy, sz
	local lx, ly, lz = sx, sy, sz
	local rx, ry, rz = sx, sy, sz
	local apexIdx, leftIdx, rightIdx = pStart - 1, pStart - 1, pStart - 1
	local lastEmitIdx = pStart - 1
	local lastEmitX, lastEmitY, lastEmitZ = sx, sy, sz

	local i = pStart
	local ops = 0
	while i <= endIdx do
		ops = ops + 1
		if ops >= 16 then
			ops = 0
			checkpoint()
		end
		local nrx, nry, nrz = pRx[i], pRy[i], pRz[i]
		local nlx, nly, nlz = pLx[i], pLy[i], pLz[i]
		local restarted = false

		-- Update right vertex.
		if triArea2(ax, ay, rx, ry, nrx, nry) >= 0 then
			if (ax == rx and ay == ry) or triArea2(ax, ay, lx, ly, nrx, nry) <= 0 then
				rx, ry, rz = nrx, nry, nrz
				rightIdx = i
			else
				-- Right crossed left -> emit left corner and restart funnel from leftIdx.
				local cAttr = pAttr[leftIdx] or 0
				local cov = floor(cAttr / 32) % 2 == 1
				local cls = clsOfAttr(cAttr, waterWalking)
				emitSpan(points, map, a, lastEmitX, lastEmitY, lastEmitZ, lx, ly, lz, lastEmitIdx, leftIdx, cov, false, cls, waterWalking, 0)
				lastEmitX, lastEmitY, lastEmitZ, lastEmitIdx = lx, ly, lz, leftIdx
				ax, ay, az = lx, ly, lz
				apexIdx = leftIdx
				rx, ry, rz = ax, ay, az
				rightIdx = apexIdx
				i = apexIdx + 1
				restarted = true
			end
		end

		-- Update left vertex (if funnel did not just restart).
		if not restarted then
			if triArea2(ax, ay, lx, ly, nlx, nly) <= 0 then
				if (ax == lx and ay == ly) or triArea2(ax, ay, rx, ry, nlx, nly) >= 0 then
					lx, ly, lz = nlx, nly, nlz
					leftIdx = i
				else
					-- Left crossed right -> emit right corner and restart funnel from rightIdx.
					local cAttr = pAttr[rightIdx] or 0
					local cov = floor(cAttr / 32) % 2 == 1
					local cls = clsOfAttr(cAttr, waterWalking)
					emitSpan(points, map, a, lastEmitX, lastEmitY, lastEmitZ, rx, ry, rz, lastEmitIdx, rightIdx, cov, false, cls, waterWalking, 0)
					lastEmitX, lastEmitY, lastEmitZ, lastEmitIdx = rx, ry, rz, rightIdx
					ax, ay, az = rx, ry, rz
					apexIdx = rightIdx
					lx, ly, lz = ax, ay, az
					leftIdx = apexIdx
					i = apexIdx + 1
					restarted = true
				end
			end
		end

		if not restarted then
			i = i + 1
		end
	end

	-- Emit final segment to goal endpoint of this run (spanning portals lastEmitIdx+1 .. endIdx-1 = pEnd).
	local gAttr = pAttr[endIdx] or 0
	local gCov = floor(gAttr / 32) % 2 == 1
	local gCls = clsOfAttr(gAttr, waterWalking)
	emitSpan(points, map, a, lastEmitX, lastEmitY, lastEmitZ, gx, gy, gz, lastEmitIdx, endIdx, gCov, false, gCls, waterWalking, 0)

	-- Restore saved portal slot (needed when runSSFA operates on an interior sub-run before a Snell boundary).
	pRx[endIdx], pRy[endIdx], pRz[endIdx] = savedRx, savedRy, savedRz
	pLx[endIdx], pLy[endIdx], pLz[endIdx] = savedLx, savedLy, savedLz
	pAttr[endIdx], pW[endIdx] = savedAttr, savedW
end

-- Simple polygon weight for cost-boundary partitioning (ROAD <-> NORMAL <-> WATER <-> HUB).
local function funnelPolyWeight(tile, pid, opts)
	local attr = tile.pa[pid]
	local base = attr % 8
	local style = opts and opts.style or "balanced"
	if base == 6 then
		return (opts and opts.waterWalking) and 1.0 or (opts and opts.swimFactor or 1.482)
	end
	local Costs = ns.Costs
	local w = 1.0
	if style == "safest" then
		local m = base == 0 and 1.2 or base == 1 and 0.6 or base == 2 and 1.6 or base == 3 and 4.0 or base == 4 and 2.0 or 1.0
		w = m
	elseif Costs then
		w = Costs.STYLES[Costs.Style(style)].MULT[base] or 1.0
	end
	if opts and opts.profile and not opts.homeHub then
		local prof = Costs and Costs.Profile(opts.profile) or opts.profile
		if (prof == "Horde" and floor(attr / 8) % 2 == 1) or (prof == "Alliance" and floor(attr / 16) % 2 == 1) then
			w = w * 20.0
		end
	end
	return w
end

-- Smooth one continuous walkable sub-corridor [segStart .. segEnd] from (sx,sy,sz) to (gx,gy,gz).
local function smoothWalkSubCorridor(points, st, a, segStart, segEnd, sx, sy, sz, gx, gy, gz, opts)
	local tbTile, tbPoly, tbLink = a.tbTile, a.tbPoly, a.tbLink
	local pRx, pRy, pRz = a.pRx, a.pRy, a.pRz
	local pLx, pLy, pLz = a.pLx, a.pLy, a.pLz
	local pAttr, pW = a.pAttr, a.pW
	local snellIdx = a.snellIdx
	local snellX, snellY, snellZ = a.snellX, a.snellY, a.snellZ
	local snellW1, snellW2 = a.snellW1, a.snellW2
	local waterWalking = opts and opts.waterWalking and true or false
	local map = st.map

	a.spanCuts = st.D and st.D.cuts
	local firstAttr = tbTile[segStart].pa[tbPoly[segStart]]
	local firstCov = floor(firstAttr / 32) % 2 == 1
	local firstCls = clsOfAttr(firstAttr, waterWalking)
	local endAttr = tbTile[segEnd].pa[tbPoly[segEnd]]
	appendPoint(points, map, sx, sy, sz, firstCov, false, firstCls, nil, nil)

	if segStart == segEnd then
		emitSpan(points, map, a, sx, sy, sz, gx, gy, gz, 0, 0, firstCov, false, firstCls, waterWalking, 0)
		return
	end

	-- Extract portals with adaptive wall-edge clearance inset & detect cost transitions.
	local nP = 0
	local nTrans = 0
	local prevW = funnelPolyWeight(tbTile[segStart], tbPoly[segStart], opts)

	for k = segStart, segEnd - 1 do
		if ((k - segStart) % 16) == 15 then
			checkpoint()
		end
		local t1, p1 = tbTile[k], tbPoly[k]
		local t2, p2 = tbTile[k + 1], tbPoly[k + 1]
		local rx, ry, rz, lx, ly, lz, wallR, wallL = extractPortal(st, t1, p1, t2, p2, tbLink[k], waterWalking)
		local dx, dy, dz = lx - rx, ly - ry, lz - rz
		local b1, b2 = t1.pa[p1] % 8, t2.pa[p2] % 8
		local W = sqrt(dx * dx + dy * dy)
		if W > 1e-4 then
			local pad = W * INSET_FRAC
			if pad > CORNER_INSET then pad = CORNER_INSET end
			local f = pad / W
			if wallR then
				rx, ry, rz = rx + dx * f, ry + dy * f, rz + dz * f
			end
			if wallL then
				lx, ly, lz = lx - dx * f, ly - dy * f, lz - dz * f
			end
		end
		nP = nP + 1
		pRx[nP], pRy[nP], pRz[nP] = rx, ry, rz
		pLx[nP], pLy[nP], pLz[nP] = lx, ly, lz
		-- pAttr[nP] holds the polygon BEFORE portal nP (the uniform-weight run leading INTO portal nP).
		pAttr[nP] = t1.pa[p1]
		pW[nP] = W

		local curW = funnelPolyWeight(t2, p2, opts)
		local majorShift = abs(curW - prevW) >= 0.24 or (b1 == 1) ~= (b2 == 1) or (b1 == 6) ~= (b2 == 6)
		-- Pin slide portals even when the terrain weights match on both sides.
		if t1.p[p1] % 32 >= 24 or t2.p[p2] % 32 >= 24 or (majorShift and abs(curW - prevW) > 0.05) then
			nTrans = nTrans + 1
			snellIdx[nTrans] = nP
			snellX[nTrans] = (rx + lx) * 0.5
			snellY[nTrans] = (ry + ly) * 0.5
			snellZ[nTrans] = (rz + lz) * 0.5
			snellW1[nTrans] = prevW
			snellW2[nTrans] = curW
		end
		prevW = curW
	end

	if nTrans == 0 then
		runSSFA(points, map, a, 1, nP, sx, sy, sz, gx, gy, gz, waterWalking, endAttr)
		return
	end

	-- 4 Gauss-Seidel passes of 6-iteration Golden-Section 1D Snell Refraction across major cost transitions.
	for _ = 1, 4 do
		for r = 1, nTrans do
			if (r % 16) == 0 then checkpoint() end
			local prevX = r == 1 and sx or snellX[r - 1]
			local prevY = r == 1 and sy or snellY[r - 1]
			local nextX = r == nTrans and gx or snellX[r + 1]
			local nextY = r == nTrans and gy or snellY[r + 1]
			local idx = snellIdx[r]
			snellX[r], snellY[r], snellZ[r] = snellPortalPoint(
				prevX, prevY, nextX, nextY,
				pRx[idx], pRy[idx], pRz[idx],
				pLx[idx], pLy[idx], pLz[idx],
				snellW1[r], snellW2[r]
			)
		end
	end

	-- Run Clearance-Inset SSFA independently on each uniform-weight sub-run.
	local runStart = 1
	local curSx, curSy, curSz = sx, sy, sz
	for r = 1, nTrans do
		local tIdx = snellIdx[r]
		local tx, ty, tz = snellX[r], snellY[r], snellZ[r]
		if tIdx > runStart then
			runSSFA(points, map, a, runStart, tIdx - 1, curSx, curSy, curSz, tx, ty, tz, waterWalking, pAttr[tIdx])
		else
			local tAttr = pAttr[tIdx] or 0
			local cov = floor(tAttr / 32) % 2 == 1
			emitSpan(points, map, a, curSx, curSy, curSz, tx, ty, tz, tIdx, tIdx, cov, false, clsOfAttr(tAttr, waterWalking), waterWalking, 0)
		end
		if #points > 0 then
			points[#points]._snell = true
		end
		curSx, curSy, curSz = tx, ty, tz
		runStart = tIdx + 1
	end
	if runStart <= nP then
		runSSFA(points, map, a, runStart, nP, curSx, curSy, curSz, gx, gy, gz, waterWalking, endAttr)
	else
		local cov = floor(endAttr / 32) % 2 == 1
		emitSpan(points, map, a, curSx, curSy, curSz, gx, gy, gz, nP, nP, cov, false, clsOfAttr(endAttr, waterWalking), waterWalking, 0)
	end
end

-- Hostile hub intersection & avoidance geometry (matches Path.lua hubsOn / hubsAvoided contract).
local AVOID_NEAR = 100

local function hubBoxOf(hub)
	local b = hub._nav3dBox
	if b then return b end
	local x0, y0, x1, y1 = huge, huge, -huge, -huge
	local disks = hub.disks
	if disks then
		for i = 1, #disks do
			local d = disks[i]
			local dx, dy, r = d[1], d[2], d[4] or d[3]
			if dx - r < x0 then x0 = dx - r end
			if dy - r < y0 then y0 = dy - r end
			if dx + r > x1 then x1 = dx + r end
			if dy + r > y1 then y1 = dy + r end
		end
	end
	b = { x0, y0, x1, y1 }
	hub._nav3dBox = b
	return b
end

local function segEntersDisks(a, b, disks)
	local dx, dy = b.x - a.x, b.y - a.y
	local A = dx * dx + dy * dy
	local first = nil
	for i = 1, #disks do
		local d = disks[i]
		local fx, fy = a.x - d[1], a.y - d[2]
		local c = fx * fx + fy * fy - d[3] * d[3]
		local t = nil
		if c <= 0 then
			t = 0
		elseif A > 0 then
			local B = 2 * (fx * dx + fy * dy)
			local disc = B * B - 4 * A * c
			if disc >= 0 then
				t = (-B - sqrt(disc)) / (2 * A)
				if t < 0 or t > 1 then t = nil end
			end
		end
		if t and (not first or t < first) then
			first = t
		end
	end
	return first
end

local function segSpanInDisks(a, b, disks)
	local dx, dy = b.x - a.x, b.y - a.y
	local A = dx * dx + dy * dy
	if A <= 0 then return nil, nil end
	local first, last = nil, nil
	for i = 1, #disks do
		local d = disks[i]
		local fx, fy = a.x - d[1], a.y - d[2]
		local B = 2 * (fx * dx + fy * dy)
		local disc = B * B - 4 * A * (fx * fx + fy * fy - d[3] * d[3])
		if disc >= 0 then
			local root = sqrt(disc)
			local t0 = (-B - root) / (2 * A)
			local t1 = (-B + root) / (2 * A)
			if t0 < 0 then t0 = 0 elseif t0 > 1 then t0 = 1 end
			if t1 < 0 then t1 = 0 elseif t1 > 1 then t1 = 1 end
			if t0 < t1 then
				if not first or t0 < first then first = t0 end
				if not last or t1 > last then last = t1 end
			end
		end
	end
	return first, last
end

local function distToSeg(a, b, cx, cy)
	local dx, dy = b.x - a.x, b.y - a.y
	local A = dx * dx + dy * dy
	local t = A > 0 and ((cx - a.x) * dx + (cy - a.y) * dy) / A or 0
	if t < 0 then t = 0 elseif t > 1 then t = 1 end
	local px, py = a.x + dx * t - cx, a.y + dy * t - cy
	return sqrt(px * px + py * py)
end

local function passesNearHub(points, disks, box)
	local bx0, by0, bx1, by1 = box[1] - AVOID_NEAR, box[2] - AVOID_NEAR, box[3] + AVOID_NEAR, box[4] + AVOID_NEAR
	local ops = 0
	for i = 2, #points do
		local a, b = points[i - 1], points[i]
		if b.rideFrom ~= a then
			local sx0 = a.x < b.x and a.x or b.x
			local sx1 = a.x < b.x and b.x or a.x
			local sy0 = a.y < b.y and a.y or b.y
			local sy1 = a.y < b.y and b.y or a.y
			if bx0 <= sx1 and bx1 >= sx0 and by0 <= sy1 and by1 >= sy0 then
				for j = 1, #disks do
					local d = disks[j]
					if distToSeg(a, b, d[1], d[2]) <= (d[4] or d[3]) + AVOID_NEAR then
						return true
					end
				end
			end
		end
		ops = ops + 1
		if ops >= 32 then ops = 0; checkpoint() end
	end
	return false
end

local function compareHits(u, v)
	return u.t < v.t or (u.t == v.t and u.order < v.order)
end

local function collectHubsReport(hubs, points, reportProf)
	local entered, avoided = {}, {}
	local n = #points
	if not hubs or not reportProf or n < 2 then
		return entered, avoided
	end
	local Costs = ns.Costs
	local x0, y0, x1, y1 = huge, huge, -huge, -huge
	for i = 1, n do
		local p = points[i]
		if p.x < x0 then x0 = p.x end
		if p.y < y0 then y0 = p.y end
		if p.x > x1 then x1 = p.x end
		if p.y > y1 then y1 = p.y end
	end

	-- 1. Entered hostile hubs in exact path order (AABB-culled & checkpointed).
	local near = {}
	for order = 1, #hubs do
		local hub = hubs[order]
		if hub.disks and hub.side ~= reportProf and (not Costs or Costs.Profile(hub.side)) then
			local b = hubBoxOf(hub)
			if b[1] <= x1 and b[3] >= x0 and b[2] <= y1 and b[4] >= y0 then
				near[#near + 1] = { order = order, hub = hub, box = b }
			end
		end
		if (order % 16) == 0 then checkpoint() end
	end

	local listed = {}
	if #near > 0 then
		local ops = 0
		for i = 2, n do
			local a, p = points[i - 1], points[i]
			if p.rideFrom ~= a then
				local sx0 = a.x < p.x and a.x or p.x
				local sx1 = a.x < p.x and p.x or a.x
				local sy0 = a.y < p.y and a.y or p.y
				local sy1 = a.y < p.y and p.y or a.y
				local hits = nil
				for j = 1, #near do
					local h = near[j]
					local b = h.box
					if not listed[h.hub.id] and b[1] <= sx1 and b[3] >= sx0 and b[2] <= sy1 and b[4] >= sy0 then
						local t = segEntersDisks(a, p, h.hub.disks)
						if t then
							hits = hits or {}
							hits[#hits + 1] = { t = t, order = h.order, hub = h.hub }
						end
					end
				end
				if hits then
					if #hits > 1 then sort(hits, compareHits) end
					for j = 1, #hits do
						local hub = hits[j].hub
						listed[hub.id] = true
						entered[#entered + 1] = { id = hub.id, name = hub.name, areaId = hub.areaId }
					end
				end
			end
			ops = ops + 1
			if ops >= 8 then ops = 0; checkpoint() end
		end
	end

	-- 2. Avoided hostile hubs: straight start->goal enters them, drawn walk does not, and walk passes within 100 yd.
	local pFirst, pLast = points[1], points[n]
	local ax0 = pFirst.x < pLast.x and pFirst.x or pLast.x
	local ax1 = pFirst.x < pLast.x and pLast.x or pFirst.x
	local ay0 = pFirst.y < pLast.y and pFirst.y or pLast.y
	local ay1 = pFirst.y < pLast.y and pLast.y or pFirst.y
	local avHits = {}
	for order = 1, #hubs do
		local hub = hubs[order]
		if hub.disks and not listed[hub.id] and hub.side ~= reportProf and (not Costs or Costs.Profile(hub.side)) then
			local b = hubBoxOf(hub)
			if b[1] <= ax1 and b[3] >= ax0 and b[2] <= ay1 and b[4] >= ay0 then
				local t = segEntersDisks(pFirst, pLast, hub.disks)
				if t and passesNearHub(points, hub.disks, b) then
					avHits[#avHits + 1] = { t = t, order = order, hub = hub }
				end
			end
		end
		if (order % 16) == 0 then checkpoint() end
	end
	if #avHits > 1 then sort(avHits, compareHits) end
	for i = 1, #avHits do
		local hub = avHits[i].hub
		local disks = hub.disks
		local sx, sy, cnt = 0, 0, #disks
		for j = 1, cnt do
			sx = sx + disks[j][1]
			sy = sy + disks[j][2]
		end
		local t0, t1 = segSpanInDisks(pFirst, pLast, disks)
		local seg = t0 and {
			pFirst.x + (pLast.x - pFirst.x) * t0,
			pFirst.y + (pLast.y - pFirst.y) * t0,
			pFirst.x + (pLast.x - pFirst.x) * t1,
			pFirst.y + (pLast.y - pFirst.y) * t1,
		} or nil
		avoided[#avoided + 1] = {
			id = hub.id,
			name = hub.name,
			areaId = hub.areaId,
			x = cnt > 0 and sx / cnt or nil,
			y = cnt > 0 and sy / cnt or nil,
			seg = seg,
		}
	end

	return entered, avoided
end

-- Detect tight-winding spiral staircases (3+ consecutive dry waypoints with |dz| >= 5 yd
-- inside a <= 12 yd horizontal radius and >= 120 deg cumulative horizontal turn) and mark
-- all waypoints on the spiral `covered = true` so Follow.lua never cuts across the top loop.
local SPIRAL_TURN_RAD = 2.0943951 -- 120 deg
local SPIRAL_RAD_SQ = 144.0       -- 12^2 yd^2
local function markSpiralStairs(points)
	local n = #points
	if n < 3 then return end
	for i = 1, n - 2 do
		if (i % 16) == 0 then checkpoint() end
		local p0 = points[i]
		if p0.z and not p0.rideFrom and not p0.boarding and p0.cls ~= 2 and p0.cls ~= 7 then
			local minX, maxX = p0.x, p0.x
			local minY, maxY = p0.y, p0.y
			local minZ, maxZ = p0.z, p0.z
			local sumTurn = 0.0
			local maxJ = min(n, i + 20)
			for j = i + 1, maxJ do
				local pj = points[j]
				if not pj.z or pj.rideFrom or pj.boarding or pj.cls == 2 or pj.cls == 7 then
					break
				end
				if pj.x < minX then minX = pj.x elseif pj.x > maxX then maxX = pj.x end
				if pj.y < minY then minY = pj.y elseif pj.y > maxY then maxY = pj.y end
				if (maxX - minX) > 24.0 or (maxY - minY) > 24.0 then
					break
				end
				if pj.z < minZ then minZ = pj.z elseif pj.z > maxZ then maxZ = pj.z end
				if j >= i + 2 then
					local pm = points[j - 1]
					local pp = points[j - 2]
					local v1x, v1y = pm.x - pp.x, pm.y - pp.y
					local v2x, v2y = pj.x - pm.x, pj.y - pm.y
					if (v1x * v1x + v1y * v1y) > 0.04 and (v2x * v2x + v2y * v2y) > 0.04 then
						sumTurn = sumTurn + atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y)
					end
					if (maxZ - minZ) >= 5.0 and abs(sumTurn) >= SPIRAL_TURN_RAD then
						local cx = (minX + maxX) * 0.5
						local cy = (minY + maxY) * 0.5
						local inRad = true
						for k = i, j do
							local dx, dy = points[k].x - cx, points[k].y - cy
							if dx * dx + dy * dy > SPIRAL_RAD_SQ then
								inRad = false
								break
							end
						end
						if inRad then
							for k = i, j do
								points[k].covered = true
							end
						end
					end
				end
			end
		end
	end
end

-- Post-pass: clean degenerate micro-reversals, compute job.yards, flag terrainTurn, and collect hostile job.hubs/avoided.
function Funnel.Finalize(st, points, opts, job)
	checkpoint()
	-- Eliminate degenerate same-floor micro-reversals and dead-end hairpin spikes.
	local revProf = opts and (opts.report or opts.profile) or nil
	local revMap = st.map
	local pass = 0
	while pass < 3 do
		pass = pass + 1
		local removed = false
		local i = 2
		while i < #points do
			local p0, p1, p2 = points[i - 1], points[i], points[i + 1]
			if not p1.detail and not p2.detail and not p1.rideFrom and not p1.boarding and p2.rideFrom ~= p1 then
				local level = p0.z and p1.z and p2.z and abs(p0.z - p1.z) < 5 and abs(p2.z - p1.z) < 5
				local ux, uy = p1.x - p0.x, p1.y - p0.y
				local vx, vy = p2.x - p1.x, p2.y - p1.y
				local lu = sqrt(ux * ux + uy * uy)
				local lv = sqrt(vx * vx + vy * vy)
				if lu < 1e-3 then
					remove(points, i)
					removed = true
				elseif level and lu > 0 and lv > 0 and (ux * vx + uy * vy) / (lu * lv) < -0.95
					and ((lu <= 3.0 or lv <= 3.0)
						or ((lu <= 12.0 or lv <= 12.0) and Raycast and Raycast.Sight(revMap, p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, revProf, true)))
				then
					remove(points, i)
					removed = true
				else
					i = i + 1
				end
			else
				i = i + 1
			end
		end
		if not removed then break end
	end

	local n = #points
	local hasRide = false
	for i = 1, n do
		local b = points[i]
		b.roof, b.covered = b.covered, nil
		if b.rideFrom then hasRide = true end
	end

	-- Mark covered passages matching Path.lua markPassages: skip rides and level all-city walks
	-- (e.g. Ironforge open aisles under the mountain), and only mark points with another dry floor > 20 yd above.
	if not hasRide and n >= 2 then
		local allCity, lowZ, highZ = true, huge, -huge
		for i = 1, n do
			if (i % 16) == 0 then checkpoint() end
			local p = points[i]
			local _, bc = Spatial.UpperCoverInfo(st, p.x, p.y, p.z)
			if bc ~= 5 then
				allCity = false
				break
			end
			if p.z then
				if p.z < lowZ then lowZ = p.z end
				if p.z > highZ then highZ = p.z end
			end
		end
		if not (allCity and (highZ - lowZ) <= 1.0) then
			local prevPt = nil
			for i = 1, n do
				if (i % 16) == 0 then checkpoint() end
				local p = points[i]
				local under, bc = Spatial.UpperCoverInfo(st, p.x, p.y, p.z)
				if under then
					if prevPt then prevPt.covered = true end
					if prevPt or i == n or bc == 4 or bc == 5 then
						p.covered = true
					end
					prevPt = p
				else
					prevPt = nil
				end
			end
		end
	end

	markSpiralStairs(points)

	-- Collapse open-ground and open-city-street U-turns and seam doglegs via clearance-buffered 3D Sight
	-- (1.6 yd clearance keeps inset corners away from walls while straightening open streets).
	if Raycast and #points >= 3 then
		local map = st.map
		local prof = opts and (opts.report or opts.profile) or nil
		local i = 1
		local ops = 0
		while i <= #points - 2 do
			ops = ops + 1
			if ops >= 4 then ops = 0; checkpoint() end
			local a = points[i]
			if not a.rideFrom and not a.boarding and not a.covered and a.cls ~= 2 then
				local maxJ = min(#points, i + 8)
				local pathDist = 0
				local bestJ = nil
				local prev = a
				for j = i + 1, maxJ do
					local cur = points[j]
					if cur.detail or cur.rideFrom or cur.boarding or cur.cls == 2 or cur.covered
						or (cur.roof or cur.cls == 5) ~= (a.roof or a.cls == 5) then
						break
					end
					local sdx, sdy = cur.x - prev.x, cur.y - prev.y
					pathDist = pathDist + sqrt(sdx * sdx + sdy * sdy)
					prev = cur
					if j >= i + 2 then
						local cdx, cdy = cur.x - a.x, cur.y - a.y
						local chord = sqrt(cdx * cdx + cdy * cdy)
						if chord <= 65.0 and chord < pathDist * 0.95
							and a.z and cur.z and abs(cur.z - a.z) <= 6.0
						then
							ops = ops + 2
							if ops >= 4 then ops = 0; checkpoint() end
							if Raycast.SightClear(map, a.x, a.y, a.z, cur.x, cur.y, cur.z, prof, true, 1.6) then
								bestJ = j
							end
						end
					end
					if cur._snell then
						break
					end
				end
				if bestJ then
					for r = bestJ - 1, i + 1, -1 do
						remove(points, r)
					end
				else
					i = i + 1
				end
			else
				i = i + 1
			end
		end
	end

	n = #points
	local yards = 0
	for i = 1, n do
		points[i]._snell = nil
		if i > 1 then
			local a, b = points[i - 1], points[i]
			local dx, dy = b.x - a.x, b.y - a.y
			yards = yards + sqrt(dx * dx + dy * dy)
		end
	end

	-- Mark sharp obstacle-backed outdoor/city terrain turns (> 60 deg where direct Sight is blocked),
	-- leaving open-ground bends free so Follow.Smooth & smooth 70-yd arrow lookahead stay calm.
	local shore = (points.wet and points.wet > 0) and points[n] or nil
	local map = st.map
	local turnOps = 0
	for i = 2, n - 1 do
		local p0, p1, p2 = points[i - 1], points[i], points[i + 1]
		if not p1.covered and not p1.detail and not p1.rideFrom and not p1.boarding
			and p0.cls ~= 2 and p1.cls ~= 2 and p2.cls ~= 2
			and (not shore or ((p1.x - shore.x) * (p1.x - shore.x) + (p1.y - shore.y) * (p1.y - shore.y) > 400.0))
		then
			local v1x, v1y = p1.x - p0.x, p1.y - p0.y
			local v2x, v2y = p2.x - p1.x, p2.y - p1.y
			local l1 = sqrt(v1x * v1x + v1y * v1y)
			local l2 = sqrt(v2x * v2x + v2y * v2y)
			if l1 > 0.5 and l2 > 0.5 then
				local cosA = (v1x * v2x + v1y * v2y) / (l1 * l2)
				if cosA < 0.5 then
					turnOps = turnOps + 1
					if turnOps >= 4 then turnOps = 0; checkpoint() end
					local clear = Raycast and p0.z and p2.z and Raycast.Sight(map, p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, nil, true)
					if not clear then
						p1.terrainTurn = true
					end
				elseif cosA < 0.966 and (not p1.cls or p1.cls == 0) and p0.z and p2.z and abs(p2.z - p0.z) >= 0.15 * (l1 + l2) then
					turnOps = turnOps + 1
					if turnOps >= 4 then turnOps = 0; checkpoint() end
					if Raycast and not Raycast.SightClear(map, p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, nil, true, 1.0) then
						p1.terrainTurn = true
					end
				end
			end
		end
		if (i % 32) == 0 then checkpoint() end
	end

	if job then
		job.yards = yards
		if not job.skipReport then
			checkpoint()
			local reportProf = (opts and (opts.report or opts.profile)) or (job.report or job.profile)
			local Costs = ns.Costs
			reportProf = Costs and Costs.Profile(reportProf) or reportProf
			job.hubs, job.avoided = collectHubsReport(st.D.hubs, points, reportProf)
		end
	end
	points.ssfa = true
	return points
end

-- Build 3D smoothed waypoints from corridor a.tbTile[1..corridorLen], a.tbPoly[1..corridorLen], a.tbLink[1..corridorLen-1].
function Funnel.Build(st, a, corridorLen, sx, sy, sz, gx, gy, gz, opts, outPoints, job)
	local points = outPoints or { wet = 0 }
	if points.wet == nil then points.wet = 0 end
	local tbTile, tbPoly, tbLink = a.tbTile, a.tbPoly, a.tbLink
	local map = st.map
	local offBlob = st.offMeshBlob
	local readF32, readU16 = TileStore.ReadF32, TileStore.ReadU16
	local waterWalking = opts and opts.waterWalking and true or false

	local segStart = 1
	local curSx, curSy, curSz = sx, sy, sz

	for k = 1, corridorLen - 1 do
		local lk = tbLink[k]
		if lk >= 128 then
			local t1, p1 = tbTile[k], tbPoly[k]
			local t2, p2 = tbTile[k + 1], tbPoly[k + 1]
			local omSx, omSy, omSz, omEx, omEy, omEz
			local moveType, cpIdx, omDir = 7, 0, 1

			if lk == 255 then
				-- SetTrail dynamic overlay link: match exact walked gap endpoints.
				local tl = st.trail and st.trail.links and st.trail.links[t1.key]
				local list = tl and tl[p1]
				if list then
					for ti = 1, #list, 10 do
						if list[ti] == t2.tx and list[ti + 1] == t2.ty and list[ti + 2] == p2 then
							omSx, omSy, omSz = list[ti + 4], list[ti + 5], list[ti + 6]
							omEx, omEy, omEz = list[ti + 7], list[ti + 8], list[ti + 9]
							break
						end
					end
				end
				if not omSx then
					omSx, omSy, omSz = Spatial.PolyCentroid(t1, p1)
					omEx, omEy, omEz = Spatial.PolyCentroid(t2, p2)
				end
			else
				local off = offBlob or TileStore.EnsureOffMesh(st)
				if off then
					offBlob = off
					local idx = lk - 128
					local omList = t1.offFwd
					if omList == nil then
						omList = TileStore.TileOffFwd(st, t1.key)
						t1.offFwd = omList
					end
					if omList then
						local seen, recIdx, dir = 0, nil, nil
						for oi = 1, #omList, 3 do
							if omList[oi] == p1 then
								seen = seen + 1
								if seen == idx then
									recIdx = omList[oi + 1]
									dir = omList[oi + 2]
									break
								end
							end
						end
						if recIdx then
							local o = (recIdx - 1) * 42 + 1
							local x1, y1, z1 = readF32(offBlob, o + 12), readF32(offBlob, o + 16), readF32(offBlob, o + 20)
							local x2, y2, z2 = readF32(offBlob, o + 24), readF32(offBlob, o + 28), readF32(offBlob, o + 32)
							moveType = byte(offBlob, o + 36)
							cpIdx = readU16(offBlob, o + 40)
							omDir = dir or 1
							if omDir == 1 then
								omSx, omSy, omSz, omEx, omEy, omEz = x1, y1, z1, x2, y2, z2
							else
								omSx, omSy, omSz, omEx, omEy, omEz = x2, y2, z2, x1, y1, z1
							end
						end
					end
				end
			end

			if omSx then
				smoothWalkSubCorridor(points, st, a, segStart, k, curSx, curSy, curSz, omSx, omSy, omSz, opts)
				if moveType == 1 then
					-- LIFT: boardPt is departure (omSx,omSy,omSz); landPt carries rideFrom = boardPt, boarding, cls = 7.
					local boardPt = points[#points]
					if not (boardPt and abs(boardPt.x - omSx) < 0.25 and abs(boardPt.y - omSy) < 0.25) then
						boardPt = appendPoint(points, map, omSx, omSy, omSz, false, true, 0, nil, nil)
					else
						boardPt.detail = true
					end
					local cpList = PolestarNavChokepoints and PolestarNavChokepoints[map]
					local effCpIdx = cpIdx
					local boardInfo = true
					if cpList and cpIdx and cpIdx > 0 then
						local cp = cpList[cpIdx]
						if cp then
							local pairIdx = cp.pair
							local other = pairIdx and cpList[pairIdx] or nil
							if other and (omDir == -1 or (cp.z and other.z and abs(other.z - omSz) < abs(cp.z - omSz))) then
								effCpIdx = pairIdx
								boardInfo = other
							else
								boardInfo = cp
							end
						end
					end
					if effCpIdx and effCpIdx > 0 then
						boardPt.chokepoint = effCpIdx
					end
					appendPoint(points, map, omEx, omEy, omEz, false, true, 7, boardPt, boardInfo)
				elseif moveType == 2 or moveType == 3 or moveType == 4 then
					local landing = appendPoint(points, map, omEx, omEy, omEz, false, true, 4, nil, nil)
					if moveType == 3 then landing.waterDrop = true end
				elseif moveType == 5 then
					appendPoint(points, map, omEx, omEy, omEz, false, true, 6, nil, nil)
				elseif moveType == 6 then
					if not waterWalking then
						local ddx, ddy, ddz = omEx - omSx, omEy - omSy, omEz - omSz
						points.wet = (points.wet or 0) + sqrt(ddx * ddx + ddy * ddy + ddz * ddz)
					end
					appendPoint(points, map, omEx, omEy, omEz, false, true, waterWalking and 0 or 2, nil, nil)
				else
					appendPoint(points, map, omEx, omEy, omEz, false, false, 0, nil, nil)
				end
				segStart = k + 1
				curSx, curSy, curSz = omEx, omEy, omEz
			end
		end
	end

	smoothWalkSubCorridor(points, st, a, segStart, corridorLen, curSx, curSy, curSz, gx, gy, gz, opts)

	if not outPoints then
		Funnel.Finalize(st, points, opts, job)
	end
	return points
end
