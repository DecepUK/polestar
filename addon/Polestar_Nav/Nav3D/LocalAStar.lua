-- Polestar_Nav/Nav3D/LocalAStar.lua
-- Tier-1 Line-Projected Entry-Point A* and local Dijkstra on Layout C+ 3D convex polygons.
-- Full Costs.lua parity, swim/Water Walking/shore transition, BEREICH_HANG directional slope,
-- Layer A desireTier, Layer D level-banded hazards, typed off-mesh links, SetTrail, and Safe policy.
-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later (LICENSE).

local _, ns = ...

local floor, abs, sqrt, min, max, huge = math.floor, math.abs, math.sqrt, math.min, math.max, math.huge
local byte = string.byte

local TileStore = ns.Nav3DTileStore
local Scratch = ns.Nav3DScratch
local Spatial = ns.Nav3DSpatial
local Funnel = ns.Nav3DFunnel

local SIDE_DTX = TileStore.SIDE_DTX
local SIDE_DTY = TileStore.SIDE_DTY
local CHECK_CADENCE = 4
local LOCAL_ESCALATE_EXP = 12000
local SAFE_FALL = 14.57
local FALL_COMFORT_FREE = 5.0
local FALL_COMFORT = 0.6
local FALL_COMFORT_CAP = 18.0
local FALL_DMG_YARDS = 50.0
local HAZARD_EXEMPT_R2 = 40.0 * 40.0
local HAZARD_Z_TOL = 15.0
local HANG_TAN30 = 0.57735027
local SLIDE_MULT = { fastest = 1.15, balanced = 1.4, roads = 3.5, safest = 3.5 }

-- Use the surface normal, since a diagonal crossing can hide a steep face.
local function steepSlide(tile, pid)
	local pv = tile.p[pid]
	local off, n = floor(pv / 32), pv % 8 + 3
	local x, y, z = Spatial.VertXYZ(tile, tile.c[off + n] % 65536)
	local nx, ny, nz = 0, 0, 0
	for i = 1, n do
		local X, Y, Z = Spatial.VertXYZ(tile, tile.c[off + i] % 65536)
		nx = nx + (y - Y) * (z + Z)
		ny = ny + (z - Z) * (x + X)
		nz = nz + (x - X) * (y + Y)
		x, y, z = X, Y, Z
	end
	return nx * nx + ny * ny > 3 * nz * nz -- tan(60 degrees) squared
end

local function slideStep(dz, contour)
	return dz <= (contour and 1.1 or 4 * (4 / 15) + 1e-6)
end

local DESIRE_MULT = { [0] = 1.00, [1] = 0.96, [2] = 0.90, [3] = 0.84 }
local DESIRE_OK = { [0] = true, [1] = false, [2] = true, [3] = false, [4] = true, [5] = true, [6] = false, [7] = false }
local SAFEST_MULT = { [0] = 1.2, [1] = 0.6, [2] = 1.6, [3] = 4.0, [4] = 2.0, [5] = 1.0 }

local Local = {
	LOCAL_ESCALATE_EXP = LOCAL_ESCALATE_EXP,
}
ns.Nav3DLocal = Local

-- Style resolver supporting fastest, balanced, roads, and safest cleanly.
local function resolveStyle(style)
	if style == "safest" then
		return "safest", SAFEST_MULT, 0.6, 4
	end
	local Costs = ns.Costs
	if Costs then
		local s = Costs.Style(style)
		local entry = Costs.STYLES[s]
		local id = s == "fastest" and 1 or s == "roads" and 3 or 2
		return s, entry.MULT, entry.MIN, id
	end
	if style == "fastest" then
		return "fastest", { [0] = 1.0, 1.0, 1.0, 1.2, 2.0, 1.0 }, 1.0, 1
	elseif style == "roads" then
		return "roads", { [0] = 1.0, 0.5, 1.6, 4.0, 2.0, 1.0 }, 0.5, 3
	end
	return "balanced", { [0] = 1.0, 0.8, 1.3, 2.5, 2.0, 1.0 }, 0.8, 2
end

Local.ResolveStyle = resolveStyle

local function isHardcoreActive(opts)
	if opts and opts.hardcore then
		return true
	end
	if C_GameRules and C_GameRules.IsHardcoreActive then
		local ok, v = pcall(C_GameRules.IsHardcoreActive)
		return ok and v and true or false
	end
	return false
end

-- Populate per-arena `a.ctx` from (st, opts, sx, sy, gx, gy, hasGoal). Zero allocations, coroutine-safe!
local function prepareCtx(a, st, opts, sx, sy, gx, gy, hasGoal, policyCheck)
	local ctx = a.ctx
	local tOpts = type(opts) == "table" and opts or nil
	local ww = tOpts and (tOpts.waterWalking and true or false) or (opts == true)
	local styleName, sMult, sMin = resolveStyle(tOpts and tOpts.style)
	local Costs = ns.Costs
	local rawProf = tOpts and tOpts.profile or nil
	local prof = Costs and Costs.Profile(rawProf) or rawProf
	local homeHub = tOpts and (tOpts.homeHub and true or false) or false
	local priceProf = (not homeHub) and prof or nil
	local swim = (tOpts and type(tOpts.swimFactor) == "number" and tOpts.swimFactor) or st.swim or 1.482
	if swim < 1.0 then swim = 1.0 end

	local shore = 0.0
	if not ww then
		if tOpts and type(tOpts.shorePenalty) == "number" then
			shore = tOpts.shorePenalty
		elseif swim >= 2.0 then
			shore = 15.0
		elseif swim > 1.05 then
			shore = 2.0
		end
	end

	local walkOnly = tOpts and (tOpts.walkOnly and true or false) or false
	ctx.hardcore = isHardcoreActive(tOpts)
	local noCrowd = walkOnly or styleName == "roads" or styleName == "safest"
		or (tOpts and (tOpts.escort or tOpts.noCrowdDrop) and true or false) or ctx.hardcore

	local mMin = sMin
	local effWater = ww and 1.0 or swim
	if effWater < mMin then mMin = effWater end

	ctx.st = st
	ctx.style = styleName
	ctx.styleMult = sMult
	ctx.styleMin = sMin
	ctx.multMin = mMin
	ctx.profile = priceProf
	ctx.report = (tOpts and tOpts.report) or prof
	ctx.homeHub = homeHub
	ctx.waterWalking = ww
	ctx.swimFactor = swim
	ctx.shorePenalty = shore
	ctx.danger = tOpts and tOpts.danger or nil
	ctx.walkLevel = tOpts and tOpts.walkLevel or nil
	ctx.walkOnly = walkOnly
	ctx.noLifts = tOpts and (tOpts.noLifts and true or false) or false
	ctx.noCrowdDrop = noCrowd
	ctx.sx = sx or 0
	ctx.sy = sy or 0
	ctx.gx = gx or 0
	ctx.gy = gy or 0
	ctx.gz = 0
	ctx.goalId = 0
	ctx.bestGoalCost = huge
	ctx.bestGoalYards = 0
	ctx.hasGoal = hasGoal and true or false
	ctx.policyCheck = policyCheck
	ctx.corridorBox = tOpts and tOpts.corridorBox or nil
	ctx.readOnly = tOpts and (tOpts.readOnly and true or false) or false
	return ctx
end

local function addExpansions(delta)
	if delta > 0 then
		local G = ns.PathGrid
		if G and G.Expansions then
			G.Expansions(G.Expansions() + delta)
		end
	end
end

local function checkpoint(delta)
	addExpansions(delta)
	local P = ns.Path
	if P and P.Checkpoint then
		P.Checkpoint()
	end
end

-- Compute hazard disk multiplier at (cx, cy, cz) for tile.hazards (strictly 0 allocs).
local function hazardMultiplier(ctx, tile, cx, cy, cz)
	local hList = tile.hazards
	if not hList or ctx.style == "fastest" then
		return 1.0
	end
	local st = ctx.st
	local blob = st.hazBlob
	if not blob then
		return 1.0
	end
	local readU16, readI16 = TileStore.ReadU16, TileStore.ReadI16
	local origWx, origWy = st.origWx, st.origWy
	local wl = ctx.walkLevel
	local sx, sy, gx, gy, hasGoal = ctx.sx, ctx.sy, ctx.gx, ctx.gy, ctx.hasGoal
	local style = ctx.style
	local best = 1.0

	for i = 1, #hList do
		local o = (hList[i] - 1) * 10 + 1
		local maxLvl = byte(blob, o + 7)
		if not (wl and wl > 0 and wl > maxLvl) then
			local hx = origWx + readU16(blob, o) * 0.5
			local hy = origWy + readU16(blob, o + 2) * 0.5
			local dsx, dsy = hx - sx, hy - sy
			local exempt = (dsx * dsx + dsy * dsy <= HAZARD_EXEMPT_R2)
			if not exempt and hasGoal then
				local dgx, dgy = hx - gx, hy - gy
				exempt = (dgx * dgx + dgy * dgy <= HAZARD_EXEMPT_R2)
			end
			if not exempt then
				local r = byte(blob, o + 6)
				local dx, dy = cx - hx, cy - hy
				if dx * dx + dy * dy <= r * r then
					local hz = readI16(blob, o + 4) * 0.25
					if abs(cz - hz) <= HAZARD_Z_TOL then
						local sf = byte(blob, o + 8)
						local s = (sf % 16) * (1 / 15)
						local elite = floor(sf / 16) % 2 == 1
						local m = 1.0
						if style == "balanced" then
							m = 1.0 + (elite and 1.5 or 0.8) * s
						elseif style == "roads" then
							m = 1.0 + (elite and 2.2 or 1.2) * s
						elseif style == "safest" then
							m = 1.0 + (elite and 4.5 or 2.5) * s
						end
						if m > best then
							best = m
						end
					end
				end
			end
		end
	end
	return best
end

-- Zero-alloc check: true iff `pid` touches a solid unlinked non-border wall edge AND
-- has at least 1 internal linked neighbor (prefers street/corridor centers over wall-hugging).
local function isWallHuggingPoly(tile, pid)
	local pv = tile.p[pid]
	local nv = (pv % 8) + 3
	local coff = floor(pv / 32)
	local c, v = tile.c, tile.v
	local hasWall, hasInternal = false, false
	for e = 0, nv - 1 do
		local ck = c[coff + e + 1]
		if ck >= 65536 then
			hasInternal = true
		else
			local vA = ck % 65536
			local vB = c[coff + ((e + 1) % nv) + 1] % 65536
			local pkA, pkB = v[vA], v[vB]
			local gxA, gxB = pkA % 256, pkB % 256
			local gzA = floor(pkA / 256) % 256
			local gzB = floor(pkB / 256) % 256
			if not ((gxA == 200 and gxB == 200) or (gxA == 0 and gxB == 0)
				or (gzA == 200 and gzB == 200) or (gzA == 0 and gzB == 0)) then
				hasWall = true
			end
		end
		if hasWall and hasInternal then
			return true
		end
	end
	return false
end

-- Exact per-polygon terrain, hub, desire, zone danger, and hazard multiplier (0 allocs).
local function polyWeight(ctx, tile, pid, px, py, pz)
	local attr = tile.pa[pid]
	local base = attr % 8
	local isWater = (base == 6)
	local w
	local areaCode = floor(tile.p[pid] / 8) % 4

	if areaCode == 3 then
		w = SLIDE_MULT[ctx.style]
	elseif isWater then
		w = ctx.waterWalking and 1.0 or ctx.swimFactor
	else
		w = ctx.styleMult[base] or 1.0
	end

	-- Hostile hub 20x penalty (skipped when homeHub == true via ctx.profile == nil).
	-- The polygon's HUB bit is a fast coarse pre-filter; verify with a 5 yd disk buffer at
	-- entry point or centroid so wide outer polygons don't bloat narrow lift crossings while
	-- funnel strings never graze a hostile town rim (e.g. Southshore).
	local isHostile = false
	local prof = ctx.profile
	if prof then
		if (prof == "Horde" and floor(attr / 8) % 2 == 1)
			or (prof == "Alliance" and floor(attr / 16) % 2 == 1) then
			local hit = TileStore.HubAt(ctx.st, px, py, prof, 10)
			if not hit then
				local cx, cy = Spatial.PolyCentroid(tile, pid)
				hit = TileStore.HubAt(ctx.st, cx, cy, prof, 10)
			end
			if hit then
				w = w * 20.0
				isHostile = true
			end
		end
	end

	-- Layer A desireTier bonus (off in fastest, clamped >= styleMin, dry non-road non-hostile).
	if ctx.style ~= "fastest" and not isHostile and not isWater and areaCode == 0 and DESIRE_OK[base] then
		local tier = floor(attr / 64)
		if tier > 0 then
			local dw = w * DESIRE_MULT[tier]
			w = dw < ctx.styleMin and ctx.styleMin or dw
		end
	end

	-- Gentle wall-hugging penalty (1.10x) on dry open/city polys touching a solid non-border wall edge
	-- (mirrored identically in Rust `forge-navmesh/src/router.rs::poly_weight`).
	if ctx.style ~= "fastest" and not isHostile and areaCode == 0 and (base == 0 or base == 5) and isWallHuggingPoly(tile, pid) then
		w = w * 1.10
	end

	-- Zone danger multiplier (road danger capped at 3x up to +20 level band).
	local danger = ctx.danger
	if danger and ctx.st.zoned then
		local zId = TileStore.ZoneAt(ctx.st, px, py)
		local dm = zId and danger[zId] or 1.0
		if dm > 1.0 then
			if base == 1 and dm > 3.0 and dm <= 20.0 then
				dm = 3.0
			end
			w = w * dm
		end
	end

	-- Layer D empirical hazard disks (sample both entry point and polygon centroid so wide polygons never miss interior disks).
	if ctx.style ~= "fastest" then
		local hList = tile.hazards
		if hList == nil then
			hList = TileStore.TileHazards(ctx.st, tile.key)
			tile.hazards = hList
		end
		if hList then
			local hm = hazardMultiplier(ctx, tile, px, py, pz)
			local cx, cy, cz = Spatial.PolyCentroid(tile, pid)
			local hmC = hazardMultiplier(ctx, tile, cx, cy, cz)
			if hmC > hm then hm = hmC end
			w = w * hm
		end
	end

	return w, isWater, areaCode
end

-- Line-Projected Entry-Point A* crossing coordinate on portal [A, B] (18 flops, zero trig, 0 allocs).
local function projectPortalEntry(ctx, ux, uy, ax, ay, az, bx, by, bz)
	local dx, dy = bx - ax, by - ay
	local l2 = dx * dx + dy * dy
	local t = 0.5
	if l2 > 1e-10 then
		if ctx.hasGoal then
			local gx, gy = ctx.gx, ctx.gy
			local sideU = dx * (uy - ay) - dy * (ux - ax)
			local sideG = dx * (gy - ay) - dy * (gx - ax)
			local mgx, mgy = gx, gy
			if sideU * sideG > 0 then
				local k = 2 * sideG / l2
				mgx = gx + dy * k
				mgy = gy - dx * k
			end
			local rx, ry = mgx - ux, mgy - uy
			local denom = dx * ry - dy * rx
			if abs(denom) > 1e-6 then
				t = ((ux - ax) * ry - (uy - ay) * rx) / denom
			else
				t = ((ux - ax) * dx + (uy - ay) * dy) / l2
			end
		else
			t = ((ux - ax) * dx + (uy - ay) * dy) / l2
		end
		if t < 0 then t = 0 elseif t > 1 then t = 1 end
	end
	return ax + dx * t, ay + dy * t, az + (bz - az) * t
end

-- Calibrated drop cost formula (matches cost.rs::drop_extra_cost_yards & router.rs::calc_drop_cost).
local function calcDropCost(dx, dy, h, style)
	local base = sqrt(dx * dx + dy * dy) + 7.0
	local comfort = 0.0
	if h > FALL_COMFORT_FREE and style ~= "fastest" then
		comfort = (h - FALL_COMFORT_FREE) * FALL_COMFORT
		if comfort > FALL_COMFORT_CAP then
			comfort = FALL_COMFORT_CAP
		end
	end
	local dmgCost = 0.0
	if h > SAFE_FALL then
		local dmgFrac = 0.018 * h - 0.2426
		if dmgFrac > 0 then
			dmgCost = dmgFrac * FALL_DMG_YARDS
		end
	end
	return base + comfort + dmgCost
end

-- Check policy gate on a step (two-generation bounded cache per tile, <= 4096 entries).
local function stepPolicyBlocked(ctx, tile, uPoly, vKey, x1, y1, x2, y2)
	local check = ctx.policyCheck
	if not check then
		return false
	end
	local cache = tile.safeGate
	if not cache or cache.fn ~= check then
		cache = { fn = check, n = 0, cur = {}, prev = {} }
		tile.safeGate = cache
	end
	local key = uPoly * 65536 + (vKey % 65536)
	local val = cache.cur[key]
	if val == nil then
		val = cache.prev[key]
		if val ~= nil then
			if cache.n >= 4096 then
				cache.prev, cache.cur, cache.n = cache.cur, {}, 0
			end
			cache.cur[key], cache.n = val, cache.n + 1
			return val
		end
		val = check(x1, y1, x2, y2) and true or false
		if cache.n >= 4096 then
			cache.prev, cache.cur, cache.n = cache.cur, {}, 0
		end
		cache.cur[key], cache.n = val, cache.n + 1
	end
	return val
end

-- Check tile bounds against optional MacroGraph streaming corridor box.
local function tileInBox(ctx, tx, ty)
	local box = ctx.corridorBox
	if not box then
		return true
	end
	return tx >= box.minTx and tx <= box.maxTx and ty >= box.minTy and ty <= box.maxTy
end

-- Relax a single neighbor transition into `vTile, vPoly`. Zero allocations, shallow stack!
local function relaxNode(a, ctx, vTile, vPoly, vx, vy, vz, linkCode, stepLen, stepCost)
	-- Area 3 occupies values 24..31 in the low five bits of a decoded poly.
	-- Test both ends, including entry through a level portal from below.
	local fromSlide, toSlide = ctx.uArea == 3, vTile.p[vPoly] % 32 >= 24
	if fromSlide or toSlide then
		-- Guard entry in the direction of travel. On the slide itself use
		-- the portals, since an adjacent face can extend far uphill.
		if (ctx.reverse and fromSlide and not toSlide) or (not ctx.reverse and not fromSlide) then
			local _, _, aZ = Spatial.PolyCentroid(ctx.uTile, ctx.uPoly)
			local _, _, bZ = Spatial.PolyCentroid(vTile, vPoly)
			if not slideStep(ctx.reverse and aZ - bZ or bZ - aZ) then return end
		end
		if fromSlide and not slideStep(ctx.reverse and ctx.uz - vz or vz - ctx.uz, toSlide) then return end
		if ctx.hardcore and ((ctx.uArea == 3 and steepSlide(ctx.uTile, ctx.uPoly))
			or (vTile.p[vPoly] % 32 >= 24 and steepSlide(vTile, vPoly))) then return end
	end
	local cuts = ctx.st.cuts[ctx.uTile.key]
	if cuts then
		local x, y, z = Spatial.PolyCentroid(ctx.uTile, ctx.uPoly)
		local X, Y, Z = Spatial.PolyCentroid(vTile, vPoly)
		if ctx.reverse then x, y, z, X, Y, Z = X, Y, Z, x, y, z end
		if TileStore.CutBlocked(cuts, x, y, z, X, Y, Z) then return end
	end
	if ctx.policyCheck and stepPolicyBlocked(ctx, ctx.uTile, ctx.uPoly, vPoly, ctx.ux, ctx.uy, vx, vy) then
		return
	end
	local vSeq = Scratch.BindTile(a, vTile)
	if not vSeq then
		return
	end
	local vSlot = a.seqBase[vSeq] + vPoly
	local openTag = a.gen
	local closedTag = openTag + 1
	local stamp = a.stamp
	local stVal = stamp[vSlot]

	local vId = vSeq * 8192 + vPoly
	if ctx.st.guards and ctx.profile and TileStore.GuardCrossing(ctx.st.guards,ctx.profile, ctx.ux, ctx.uy, vx, vy, 5) then
		stepCost = stepCost + 100 * stepLen
	end
	local newG = ctx.uG + stepCost
	local newY = ctx.uY + stepLen

	-- Goal polygon: compare exact total cost (g + closing segment) so a lower-g entry
	-- on the far side of a wide goal polygon can never clobber a cheaper-to-goal entry!
	if ctx.hasGoal and vId == ctx.goalId then
		local dx, dy, dz = ctx.gx - vx, ctx.gy - vy, ctx.gz - vz
		local closeLen = sqrt(dx * dx + dy * dy + dz * dz)
		if vTile.p[vPoly] % 32 >= 24 and not slideStep(dz) then return end
		local gW = polyWeight(ctx, vTile, vPoly, vx, vy, vz)
		local totC = newG + closeLen * gW
		if totC >= ctx.bestGoalCost - 1e-4 then
			return
		end
		ctx.bestGoalCost = totC
		ctx.bestGoalYards = newY + closeLen
		stamp[vSlot] = openTag
		a.gScore[vSlot] = newG
		a.yScore[vSlot] = newY
		a.parent[vSlot] = ctx.uId * 256 + linkCode
		a.ex[vSlot] = vx
		a.ey[vSlot] = vy
		a.ez[vSlot] = vz
		Scratch.HeapPush(a, totC, vId)
		return
	end

	local h = 0
	if ctx.hasGoal then
		local dx, dy = ctx.gx - vx, ctx.gy - vy
		h = sqrt(dx * dx + dy * dy) * ctx.multMin
	end
	local newF = newG + h

	if stVal == openTag or stVal == closedTag then
		if ctx.hasGoal then
			local odx, ody = ctx.gx - a.ex[vSlot], ctx.gy - a.ey[vSlot]
			local oldF = a.gScore[vSlot] + sqrt(odx * odx + ody * ody) * ctx.multMin
			if newF >= oldF - 1e-3 then
				return
			end
		elseif newG >= a.gScore[vSlot] - 1e-3 then
			return
		end
	end

	stamp[vSlot] = openTag
	a.gScore[vSlot] = newG
	a.yScore[vSlot] = newY
	a.parent[vSlot] = ctx.uId * 256 + linkCode
	a.ex[vSlot] = vx
	a.ey[vSlot] = vy
	a.ez[vSlot] = vz

	Scratch.HeapPush(a, newF, vId)
end

-- Evaluate edge transition cost from current ctx polygon across portal [ax..bz] to `v`.
local function relaxPortal(a, ctx, vTile, vPoly, ax, ay, az, bx, by, bz, linkCode)
	local ux, uy, uz = ctx.ux, ctx.uy, ctx.uz
	local px, py, pz = projectPortalEntry(ctx, ux, uy, ax, ay, az, bx, by, bz)
	local dx, dy, dz = px - ux, py - uy, pz - uz
	local flat = sqrt(dx * dx + dy * dy)
	local len3 = sqrt(dx * dx + dy * dy + dz * dz)

	-- Directional BEREICH_HANG uphill slope check (> 30 deg uphill = 50x, downhill = 1x).
	local slopeMult = 1.0
	if ctx.uArea == 2 and flat > 1e-3 then
		local fwdDz = ctx.reverse and -dz or dz
		if fwdDz > HANG_TAN30 * flat then
			slopeMult = 50.0
		end
	end

	local vWater = (vTile.pa[vPoly] % 8) == 6
	local shoreExtra = 0.0
	if ctx.shorePenalty > 0 then
		if not ctx.reverse then
			if (not ctx.uWater) and vWater then
				shoreExtra = ctx.shorePenalty
			end
		else
			-- In reverse, moving from WATER into DRY corresponds to forward DRY -> WATER!
			if ctx.uWater and (not vWater) then
				shoreExtra = ctx.shorePenalty
			end
		end
	end

	local stepCost = len3 * ctx.uW * slopeMult + shoreExtra
	relaxNode(a, ctx, vTile, vPoly, px, py, pz, linkCode, len3, stepCost)
end

-- Evaluate typed off-mesh transitions from current ctx polygon in forward or reverse direction.
local function expandOffMesh(a, ctx)
	local uTile, uPoly, reverse = ctx.uTile, ctx.uPoly, ctx.reverse
	local st = ctx.st
	local omList
	if reverse then
		omList = uTile.offRev
		if omList == nil then
			omList = TileStore.TileOffRev(st, uTile.key)
			uTile.offRev = omList
		end
	else
		omList = uTile.offFwd
		if omList == nil then
			omList = TileStore.TileOffFwd(st, uTile.key)
			uTile.offFwd = omList
		end
	end
	if not omList then
		return
	end
	local blob = st.offMeshBlob
	if not blob then
		return
	end
	local readI16, readU16, readF32 = TileStore.ReadI16, TileStore.ReadU16, TileStore.ReadF32
	local ux, uy, uz, uW = ctx.ux, ctx.uy, ctx.uz, ctx.uW

	local nElems = #omList
	local k = 0
	for i = 1, nElems, 3 do
		if omList[i] == uPoly then
			k = k + 1
			if k <= 126 then
				local recIdx = omList[i + 1]
				local dir = omList[i + 2]
				local o = (recIdx - 1) * 42 + 1
				local moveType = byte(blob, o + 36)
				local flags = byte(blob, o + 37)

				-- Gating rules for drops & walkOnly.
				local allowed = true
				if ctx.walkOnly and (moveType == 2 or moveType == 3 or moveType == 4) then
					allowed = false
				elseif ctx.noLifts and moveType == 1 then
					allowed = false
				elseif moveType == 4 and ctx.noCrowdDrop then
					allowed = false
				end

				if allowed then
					local fTx, fTy, fPoly = readI16(blob, o), readI16(blob, o + 2), readU16(blob, o + 4)
					local tTx, tTy, tPoly = readI16(blob, o + 6), readI16(blob, o + 8), readU16(blob, o + 10)
					local x1, y1, z1 = readF32(blob, o + 12), readF32(blob, o + 16), readF32(blob, o + 20)
					local x2, y2, z2 = readF32(blob, o + 24), readF32(blob, o + 28), readF32(blob, o + 32)
					local extraHalf = readU16(blob, o + 38)
					local extraYd = extraHalf * 0.5

					-- Resolve forward link endpoints (fwdS -> fwdE) accounting for BIDIR dir == -1.
					local fsx, fsy, fsz, fex, fey, fez
					local dstTx, dstTy, dstPoly
					if dir == 1 then
						fsx, fsy, fsz, fex, fey, fez = x1, y1, z1, x2, y2, z2
						if not reverse then
							dstTx, dstTy, dstPoly = tTx, tTy, tPoly
						else
							dstTx, dstTy, dstPoly = fTx, fTy, fPoly
						end
					else
						fsx, fsy, fsz, fex, fey, fez = x2, y2, z2, x1, y1, z1
						if not reverse then
							dstTx, dstTy, dstPoly = fTx, fTy, fPoly
						else
							dstTx, dstTy, dstPoly = tTx, tTy, tPoly
						end
					end

					-- Keep the same fall limit when a protected walk changes terrain weights.
					local dropH = fsz - fez
					if moveType == 2 and ctx.noCrowdDrop
						and (floor(flags / 4) % 2 == 0) and dropH > SAFE_FALL then
						allowed = false
					end
					-- Stonesplinter Valley (#5790): the pool is under continuous terrain
					-- (Forever 1.60.1.69893, Azeroth_37_43, MCNK 7,7 and 7,8).
					-- Reject surface-to-pool DROP_WATER links, not descents inside the cave.
					if moveType == 3 and st.map == 0 and fsz >= 425 and fez >= 398 and fez <= 400
						and fex >= -6147 and fex <= -6134 and fey >= -2924 and fey <= -2911 then
						allowed = false
					end
					-- DROP_CROWD forbidden when landing in a dangerous zone.
					if allowed and moveType == 4 and ctx.danger and st.zoned then
						local lz = TileStore.ZoneAt(st, fex, fey)
						if lz and (ctx.danger[lz] or 1) > 1 then
							allowed = false
						end
					end

					if allowed and tileInBox(ctx, dstTx, dstTy) then
						local dstTile
						if ctx.readOnly then
							dstTile = TileStore.GetLoaded(st, dstTx, dstTy)
						else
							dstTile = TileStore.GetTile(st, dstTx, dstTy)
						end
						if dstTile and dstPoly >= 1 and dstPoly <= dstTile.np then
							local leaveX, leaveY, leaveZ, arriveX, arriveY, arriveZ
							if not reverse then
								leaveX, leaveY, leaveZ = fsx, fsy, fsz
								arriveX, arriveY, arriveZ = fex, fey, fez
							else
								leaveX, leaveY, leaveZ = fex, fey, fez
								arriveX, arriveY, arriveZ = fsx, fsy, fsz
							end

							local adx, ady, adz = leaveX - ux, leaveY - uy, leaveZ - uz
							local appLen = sqrt(adx * adx + ady * ady + adz * adz)
							local ldx, ldy, ldz = fex - fsx, fey - fsy, fez - fsz
							local linkLen = sqrt(ldx * ldx + ldy * ldy + ldz * ldz)

							local linkCost
							if moveType == 1 then -- LIFT
								linkCost = extraYd > 0 and extraYd or (105.0 + abs(ldz) * 1.4)
							elseif moveType == 6 then -- DIVE
								linkCost = linkLen * (ctx.waterWalking and 1.0 or ctx.swimFactor) + extraYd
							elseif extraYd > 0 then
								linkCost = linkLen + extraYd
							elseif moveType == 2 or moveType == 4 then -- DROP / DROP_CROWD fallback
								linkCost = calcDropCost(ldx, ldy, dropH, ctx.style)
							elseif moveType == 3 then -- DROP_WATER fallback
								linkCost = sqrt(ldx * ldx + ldy * ldy) + 7.0
							elseif moveType == 5 then -- CLIMB fallback
								linkCost = linkLen * 3.0
							else -- STITCH (7)
								linkCost = linkLen
							end

							local totalCost = appLen * uW + linkCost
							local linkYards = moveType == 1 and sqrt(ldx * ldx + ldy * ldy) or linkLen
							relaxNode(a, ctx, dstTile, dstPoly, arriveX, arriveY, arriveZ, 128 + k, appLen + linkYards, totalCost)
						end
					end
				end
			end
		end
	end
end

-- Expand dynamic SetTrail links (skipped when walkOnly == true).
local function expandTrailLinks(a, ctx)
	if ctx.walkOnly then
		return
	end
	local trail = ctx.st.trail
	local byTile = trail and trail.links
	local byPoly = byTile and byTile[ctx.uTile.key]
	local list = byPoly and byPoly[ctx.uPoly]
	if not list then
		return
	end
	for i = 1, #list, 10 do
		local dstTx, dstTy, dstPoly, dist = list[i], list[i + 1], list[i + 2], list[i + 3]
		if tileInBox(ctx, dstTx, dstTy) then
			local dstTile
			if ctx.readOnly then
				dstTile = TileStore.GetLoaded(ctx.st, dstTx, dstTy)
			else
				dstTile = TileStore.GetTile(ctx.st, dstTx, dstTy)
			end
			if dstTile and dstPoly >= 1 and dstPoly <= dstTile.np then
				local ax, ay, az = list[i + 4], list[i + 5], list[i + 6]
				local bx, by, bz = list[i + 7], list[i + 8], list[i + 9]
				local adx, ady, adz = ax - ctx.ux, ay - ctx.uy, az - ctx.uz
				local appLen = sqrt(adx * adx + ady * ady + adz * adz)
				local totLen = appLen + dist
				relaxNode(a, ctx, dstTile, dstPoly, bx, by, bz, 255, totLen, totLen * ctx.uW)
			end
		end
	end
end

-- Expand all internal, cross-tile, off-mesh, and SetTrail neighbors of (uTile, uPoly).
local function expandPoly(a, ctx, uId, uSlot, uTile, uPoly, reverse)
	local ux, uy, uz = a.ex[uSlot], a.ey[uSlot], a.ez[uSlot]
	local uW, uWater, uArea = polyWeight(ctx, uTile, uPoly, ux, uy, uz)
	ctx.uId, ctx.uG, ctx.uY = uId, a.gScore[uSlot], a.yScore[uSlot]
	ctx.uW, ctx.uWater, ctx.uArea = uW, uWater, uArea
	ctx.uTile, ctx.uPoly = uTile, uPoly
	ctx.ux, ctx.uy, ctx.uz = ux, uy, uz
	ctx.reverse = reverse

	local pv = uTile.p[uPoly]
	local nv = (pv % 8) + 3
	local coff = floor(pv / 32)
	local c = uTile.c

	-- 1. Internal polygon edges.
	for e = 0, nv - 1 do
		local ck = c[coff + e + 1]
		local nbrPoly = floor(ck / 65536)
		if nbrPoly > 0 then
			local vA = ck % 65536
			local vB = c[coff + ((e + 1) % nv) + 1] % 65536
			local ax, ay, az = Spatial.VertXYZ(uTile, vA)
			local bx, by, bz = Spatial.VertXYZ(uTile, vB)
			relaxPortal(a, ctx, uTile, nbrPoly, ax, ay, az, bx, by, bz, e)
		end
	end

	-- 2. Dynamic cross-tile border portals across sides 0, 2, 4, 6.
	local bSide = uTile.bSide
	local borderEx = uTile.borderEx
	for side = 0, 6, 2 do
		if bSide[side] or (borderEx and borderEx[side]) then
			local ntx = uTile.tx + SIDE_DTX[side]
			local nty = uTile.ty + SIDE_DTY[side]
			if tileInBox(ctx, ntx, nty) then
				local nbrTile
				if ctx.readOnly then
					nbrTile = TileStore.GetLoaded(ctx.st, ntx, nty)
				else
					nbrTile = TileStore.GetTile(ctx.st, ntx, nty)
				end
				if nbrTile then
					local xl = TileStore.LinkSide(uTile, side, nbrTile)
					local pl = xl and xl[uPoly]
					if pl then
						local sideBase = 8 + (side * 4) -- 8, 16, 24, 32
						for j = 1, #pl, 4 do
							local srcEdge, dstPoly, bmin, bmax = pl[j], pl[j + 1], pl[j + 2], pl[j + 3]
							local vA = c[coff + srcEdge + 1] % 65536
							local vB = c[coff + ((srcEdge + 1) % nv) + 1] % 65536
							local ax, ay, az = Spatial.VertXYZ(uTile, vA)
							local bx, by, bz = Spatial.VertXYZ(uTile, vB)
							local t0, t1f = bmin * (1 / 255), bmax * (1 / 255)
							local px0, py0, pz0 = ax + (bx - ax) * t0, ay + (by - ay) * t0, az + (bz - az) * t0
							local px1, py1, pz1 = ax + (bx - ax) * t1f, ay + (by - ay) * t1f, az + (bz - az) * t1f
							relaxPortal(a, ctx, nbrTile, dstPoly, px0, py0, pz0, px1, py1, pz1, sideBase + srcEdge)
						end
					end
				end
			end
		end
	end

	-- 3. Typed off-mesh links (forward or reverse).
	expandOffMesh(a, ctx)

	-- 4. Dynamic SetTrail links.
	expandTrailLinks(a, ctx)
end

-- Trace corridor from goalId back to startId into a.tbTile / a.tbPoly / a.tbLink (0 allocs).
local function tracebackCorridor(a, startId, goalId)
	local seqTile, seqBase, parent = a.seqTile, a.seqBase, a.parent
	local tbTile, tbPoly, tbLink = a.tbTile, a.tbPoly, a.tbLink
	local len = 0
	local cur = goalId
	while true do
		len = len + 1
		local seq = floor(cur / 8192)
		local pid = cur % 8192
		tbTile[len] = seqTile[seq]
		tbPoly[len] = pid
		if cur == startId or len > 16384 then
			break
		end
		local pk = parent[seqBase[seq] + pid]
		local linkCode = pk % 256
		local parId = (pk - linkCode) * (1 / 256)
		tbLink[len] = linkCode
		cur = parId
	end
	-- Reverse in place so index 1 is start and index len is goal.
	local lo, hi = 1, len
	while lo < hi do
		tbTile[lo], tbTile[hi] = tbTile[hi], tbTile[lo]
		tbPoly[lo], tbPoly[hi] = tbPoly[hi], tbPoly[lo]
		lo, hi = lo + 1, hi - 1
	end
	-- Reverse links: tbLink[1..len-1] where original tbLink[k] was link entering reversed[k].
	lo, hi = 1, len - 1
	while lo < hi do
		tbLink[lo], tbLink[hi] = tbLink[hi], tbLink[lo]
		lo, hi = lo + 1, hi - 1
	end
	return len
end

-- Core Tier-1 Line-Projected Entry-Point A* between snapped polygons.
-- Returns: status ("ok" | "unreachable" | "escalate" | "budget"), cost, yards, corridorLen, goalId, expansions, reachedPt
function Local.Search(st, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, opts, policyCheck)
	local a = Scratch.Acquire()
	local openTag = Scratch.ResetSearch(a)
	local closedTag = openTag + 1
	local ctx = prepareCtx(a, st, opts, sx, sy, gx, gy, true, policyCheck)

	local sSeq = Scratch.BindTile(a, sTile)
	local gSeq = Scratch.BindTile(a, gTile)
	if not sSeq or not gSeq then
		Scratch.UnpinTiles(a)
		return "unreachable", nil, 0, 0, nil, 0, nil
	end

	local startId = sSeq * 8192 + sPoly
	local goalId = gSeq * 8192 + gPoly
	local sSlot = a.seqBase[sSeq] + sPoly

	ctx.gz = gz
	ctx.goalId = goalId

	-- Fast path: start and goal on the exact same polygon.
	if startId == goalId then
		local dx, dy, dz = gx - sx, gy - sy, gz - sz
		local closeLen = sqrt(dx * dx + dy * dy + dz * dz)
		if sTile.p[sPoly] % 32 >= 24 and (not slideStep(dz) or (ctx.hardcore and steepSlide(sTile, sPoly))) then
			Scratch.UnpinTiles(a)
			return "unreachable", nil, 0, 0, nil, 1, nil
		end
		local gW = polyWeight(ctx, sTile, sPoly, sx, sy, sz)
		a.tbTile[1], a.tbPoly[1] = sTile, sPoly
		addExpansions(1)
		return "ok", closeLen * gW, closeLen, 1, goalId, 1, nil
	end

	a.stamp[sSlot] = openTag
	a.gScore[sSlot] = 0
	a.yScore[sSlot] = 0
	a.parent[sSlot] = 0
	a.ex[sSlot] = sx
	a.ey[sSlot] = sy
	a.ez[sSlot] = sz

	local h0 = sqrt((gx - sx) * (gx - sx) + (gy - sy) * (gy - sy)) * ctx.multMin
	Scratch.HeapPush(a, h0, startId)

	local maxExp = (opts and opts.maxExp) or (ns.Path and ns.Path.jobBudget) or 1000000
	local escalateExp = (opts and opts.escalateExp) or nil
	local reach = opts and opts.reach or nil
	local reach2 = reach and reach * reach or nil
	local bestNearId, bestNearD2, bestNearX, bestNearY, bestNearZ = nil, huge, nil, nil, nil

	local exp = 0
	local ops = 0
	local stamp = a.stamp
	local seqTile, seqBase = a.seqTile, a.seqBase

	while a.hn > 0 do
		local uId, uF = Scratch.HeapPop(a)
		if uF >= ctx.bestGoalCost - 1e-6 then
			break
		end
		local uSeq = floor(uId / 8192)
		local uPoly = uId % 8192
		local uSlot = seqBase[uSeq] + uPoly

		if stamp[uSlot] == openTag then
			stamp[uSlot] = closedTag
			exp = exp + 1
			ops = ops + 1
			if ops >= CHECK_CADENCE then
				checkpoint(ops)
				ops = 0
			end
			if escalateExp and exp >= escalateExp then
				addExpansions(ops)
				Scratch.UnpinTiles(a)
				return "escalate", nil, 0, 0, nil, exp, nil
			end
			if exp > maxExp then
				addExpansions(ops)
				Scratch.UnpinTiles(a)
				return "budget", nil, 0, 0, nil, exp, nil
			end

			local uTile = seqTile[uSeq]
			if uId == goalId then
				break
			else
				-- Track closest reachable surface within `to.reach` if exact goal is unreachable.
				if reach2 then
					local px, py, pz, d2 = Spatial.ClosestPointOnPoly(uTile, uPoly, gx, gy)
					if d2 <= reach2 and abs(pz - gz) <= Spatial.ZTOL and d2 < bestNearD2
						and (uTile.p[uPoly] % 32 < 24 or (slideStep(pz - a.ez[uSlot])
							and not (ctx.hardcore and steepSlide(uTile, uPoly)))) then
						bestNearD2 = d2
						bestNearId = uId
						bestNearX, bestNearY, bestNearZ = px, py, pz
					end
				end
				expandPoly(a, ctx, uId, uSlot, uTile, uPoly, false)
			end
		end
	end

	addExpansions(ops)
	if ctx.bestGoalCost < huge then
		local len = tracebackCorridor(a, startId, goalId)
		return "ok", ctx.bestGoalCost, ctx.bestGoalYards, len, goalId, exp, nil
	end

	if bestNearId then
		local nSeq = floor(bestNearId / 8192)
		local nPoly = bestNearId % 8192
		local nSlot = seqBase[nSeq] + nPoly
		local nTile = seqTile[nSeq]
		local ux, uy, uz = a.ex[nSlot], a.ey[nSlot], a.ez[nSlot]
		local dx, dy, dz = bestNearX - ux, bestNearY - uy, bestNearZ - uz
		local closeLen = sqrt(dx * dx + dy * dy + dz * dz)
		local nW = polyWeight(ctx, nTile, nPoly, ux, uy, uz)
		local cost = a.gScore[nSlot] + closeLen * nW
		local yards = a.yScore[nSlot] + closeLen
		local len = tracebackCorridor(a, startId, bestNearId)
		return "ok", cost, yards, len, bestNearId, exp, { x = bestNearX, y = bestNearY, z = bestNearZ }
	end

	Scratch.UnpinTiles(a)
	return "unreachable", nil, 0, 0, nil, exp, nil
end

-- Strict Safe-policy validation & retry wrapper around Local.Search + Funnel.Build.
local function checkSafeLine(points, from, to, check, startIdx)
	local start = startIdx or 1
	if not points or not points[start] then
		return false, "no safe walking route"
	end
	local a = from
	for i = start, #points do
		local b = points[i]
		if b.rideFrom == a then
			local w1 = check(a.x, a.y, a.x, a.y)
			if w1 then return false, w1 end
			local w2 = check(b.x, b.y, b.x, b.y)
			if w2 then return false, w2 end
		else
			local w = check(a.x, a.y, b.x, b.y)
			if w then return false, w end
		end
		a = b
	end
	local wEnd = check(a.x, a.y, to.x, to.y)
	if wEnd then
		return false, wEnd
	end
	return true, nil
end

Local.CheckSafeLine = checkSafeLine

-- High-level local find: runs A*, optional Funnel materialization, and Safe policy verification.
function Local.Find(st, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, opts, costOnly, outPoints, job)
	local a = Scratch.Acquire()
	local status, cost, yards, clen, _, exp, reached =
		Local.Search(st, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, opts, nil)

	if status ~= "ok" then
		return status, nil, nil, exp, nil
	end

	local gxEnd = reached and reached.x or gx
	local gyEnd = reached and reached.y or gy
	local gzEnd = reached and reached.z or gz

	-- Strict player-walk safety policy check (opts.walkLevel ~= nil and Polestar.Nav.danger.Blocked present).
	local wl = opts and opts.walkLevel
	local dangerApi = Polestar and Polestar.Nav and Polestar.Nav.danger
	local blockedFn = (wl ~= nil and dangerApi and type(dangerApi.Blocked) == "function") and dangerApi.Blocked or nil
	local reportProf = (opts and (opts.report or opts.profile)) or (job and (job.report or job.profile))
	local Costs = ns.Costs
	reportProf = Costs and Costs.Profile(reportProf) or reportProf

	local baseLen = outPoints and #outPoints or 0
	local baseWet = outPoints and outPoints.wet or 0
	local points = nil
	if not costOnly or blockedFn then
		points = Funnel.Build(st, a, clen, sx, sy, sz, gxEnd, gyEnd, gzEnd, opts, outPoints, job)
	end
	Scratch.UnpinTiles(a)

	if blockedFn and reportProf then
		local map = st.map
		local function checkSeg(x1, y1, x2, y2)
			return blockedFn(map, x1, y1, x2, y2, reportProf)
		end
		local ok, why = checkSafeLine(points, { x = sx, y = sy }, { x = gxEnd, y = gyEnd }, checkSeg, baseLen + 1)
		if not ok then
			if outPoints then
				for ti = #outPoints, baseLen + 1, -1 do
					outPoints[ti] = nil
				end
				outPoints.wet = baseWet
			end
			-- Re-search with per-polygon edge policy gate active!
			local s2, c2, y2, cl2, _, exp2, r2 =
				Local.Search(st, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, opts, checkSeg)
			exp = exp + exp2
			if s2 ~= "ok" then
				if job then
					job.blockedReason = why
					job.walkChecked = true
				end
				return "unsafe", nil, nil, exp, nil
			end
			cost, yards, reached, clen = c2, y2, r2, cl2
			gxEnd = reached and reached.x or gx
			gyEnd = reached and reached.y or gy
			gzEnd = reached and reached.z or gz
			points = Funnel.Build(st, a, cl2, sx, sy, sz, gxEnd, gyEnd, gzEnd, opts, outPoints, job)
			Scratch.UnpinTiles(a)
			local ok2, why2 = checkSafeLine(points, { x = sx, y = sy }, { x = gxEnd, y = gyEnd }, checkSeg, baseLen + 1)
			if not ok2 then
				if outPoints then
					for ti = #outPoints, baseLen + 1, -1 do
						outPoints[ti] = nil
					end
					outPoints.wet = baseWet
				end
				if job then
					job.blockedReason = why2
					job.walkChecked = true
				end
				return "unsafe", nil, nil, exp, nil
			end
		end
		if job then
			job.walkChecked = true
		end
	elseif wl ~= nil and job then
		job.walkChecked = true
	end

	-- A long climb or winding cave with no road cannot be a road detour.
	-- Macro refinement appends each corridor to the same point list.
	if points and not points.hasRoad and type(opts) == "table" and opts.style == "roads" then
		for i = 1, clen do
			if a.tbTile[i].pa[a.tbPoly[i]] % 8 == 1 then
				points.hasRoad = true
				break
			end
		end
	end
	if job then
		if reached then job.reached = reached end
		job.yards = yards
	end
	return "ok", costOnly and cost or points, cost, exp, yards
end

-- Exact local single-source Dijkstra (forward or reverse) for MacroGraph portal attachment & short FindMany.
-- `targets`: list of { id = key, tileKey = tk, poly = pid, x = wx, y = wy, z = wz }
-- Returns: outCosts[id] = cost, outYards[id] = yards, expansions
function Local.DijkstraTargets(st, sTile, sPoly, sx, sy, sz, targets, opts, reverse, maxCost, maxExp, outCosts, outYards, settleSlack, settleCostSlack)
	local a = Scratch.Acquire()
	local openTag = Scratch.ResetSearch(a)
	local closedTag = openTag + 1
	local ctx = prepareCtx(a, st, opts, sx, sy, 0, 0, false, nil)

	local sSeq = Scratch.BindTile(a, sTile)
	if not sSeq then
		Scratch.UnpinTiles(a)
		return outCosts or {}, outYards or {}, 0
	end

	-- Index targets by (tileKey * 4096 + poly) for O(1) settlement detection.
	local tByKey = {}
	local remaining = 0
	for i = 1, #targets do
		local t = targets[i]
		if t and t.tileKey and t.poly then
			local tk = t.tileKey * 4096 + t.poly
			local bucket = tByKey[tk]
			if not bucket then
				bucket = {}
				tByKey[tk] = bucket
			end
			bucket[#bucket + 1] = t
			remaining = remaining + 1
		end
	end

	outCosts = outCosts or {}
	outYards = outYards or {}
	if remaining == 0 then
		Scratch.UnpinTiles(a)
		return outCosts, outYards, 0
	end

	local startId = sSeq * 8192 + sPoly
	local sSlot = a.seqBase[sSeq] + sPoly
	a.stamp[sSlot] = openTag
	a.gScore[sSlot] = 0
	a.yScore[sSlot] = 0
	a.parent[sSlot] = 0
	a.ex[sSlot] = sx
	a.ey[sSlot] = sy
	a.ez[sSlot] = sz
	Scratch.HeapPush(a, 0, startId)

	local capCost = maxCost or huge
	local capExp = maxExp or 8000
	local exp, ops = 0, 0
	local firstHitExp, firstHitG = nil, nil
	local stamp, seqTile, seqBase = a.stamp, a.seqTile, a.seqBase

	while a.hn > 0 and remaining > 0 do
		local uId, uG = Scratch.HeapPop(a)
		if uG > capCost then
			break
		end
		if settleCostSlack and firstHitG and (uG - firstHitG) > settleCostSlack then
			break
		end
		local uSeq = floor(uId / 8192)
		local uPoly = uId % 8192
		local uSlot = seqBase[uSeq] + uPoly

		if stamp[uSlot] == openTag then
			stamp[uSlot] = closedTag
			exp = exp + 1
			ops = ops + 1
			if ops >= CHECK_CADENCE then
				checkpoint(ops)
				ops = 0
			end
			if exp > capExp then
				break
			end
			if settleSlack and firstHitExp and (exp - firstHitExp) >= settleSlack then
				break
			end

			local uTile = seqTile[uSeq]
			local ux, uy, uz = a.ex[uSlot], a.ey[uSlot], a.ez[uSlot]

			-- Check if any target resides on (uTile, uPoly).
			local bucket = tByKey[uTile.key * 4096 + uPoly]
			if bucket then
				local uW = polyWeight(ctx, uTile, uPoly, ux, uy, uz)
				for b = 1, #bucket do
					local t = bucket[b]
					if outCosts[t.id] == nil and (uTile.p[uPoly] % 32 < 24 or
						(slideStep(reverse and uz - (t.z or uz) or (t.z or uz) - uz) and not (ctx.hardcore and steepSlide(uTile, uPoly)))) then
						local dx, dy, dz = t.x - ux, t.y - uy, (t.z or uz) - uz
						local cLen = sqrt(dx * dx + dy * dy + dz * dz)
						outCosts[t.id] = uG + cLen * uW
						outYards[t.id] = a.yScore[uSlot] + cLen
						remaining = remaining - 1
						if not firstHitExp then
							firstHitExp = exp
							firstHitG = uG
						end
					end
				end
			end

			if remaining > 0 then
				expandPoly(a, ctx, uId, uSlot, uTile, uPoly, reverse)
			end
		end
	end

	addExpansions(ops)
	Scratch.UnpinTiles(a)
	return outCosts, outYards, exp
end
