-- Polestar_Nav/Nav3D/MacroGraph.lua
-- Tier-2 Sparse De-Cliqued Region-Portal Macro Graph (PMAC binary format), Pareto 8-class
-- dot-product edge pricing, Style-Tight Directed Bidirectional Top-4 Active ALT, FindCoarse,
-- LowerBound, streaming 500 yd corridor refinement, and forward/reverse FindMany + ReuseMany.
-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later (LICENSE).

local _, ns = ...

local byte, sub = string.byte, string.sub
local floor, abs, sqrt, min, max, huge = math.floor, math.abs, math.sqrt, math.min, math.max, math.huge

local TileStore = ns.Nav3DTileStore
local Scratch = ns.Nav3DScratch
local Spatial = ns.Nav3DSpatial
local Funnel = ns.Nav3DFunnel
local Local = ns.Nav3DLocal

local readU16 = TileStore.ReadU16
local readI16 = TileStore.ReadI16
local readU16BE = TileStore.ReadU16BE
local readU32 = TileStore.ReadU32

local BIT = { [0] = 1, 2, 4, 8, 16, 32, 64, 128 }
local CHECK_CADENCE = 4
local REFINE_WINDOW = 500.0
local LOCAL_DIRECT_MAX = 1300.0
local MANY_LOCAL_MAX = 400.0
local ALT_INF = 65535

local Macro = {
	REFINE_WINDOW = REFINE_WINDOW,
	LOCAL_DIRECT_MAX = LOCAL_DIRECT_MAX,
}
ns.Nav3DMacro = Macro

local function addExpansions(delta)
	if delta > 0 then
		local G = ns.PathGrid
		if G and G.Expansions then
			G.Expansions(G.Expansions() + delta)
		end
	end
end

local function checkpoint(delta)
	addExpansions(delta or 0)
	local P = ns.Path
	if P and P.Checkpoint then
		P.Checkpoint()
	end
end

-- Parse PMAC binary macro blob once per continent (zero-copy single blob + integer offsets).
function Macro.Get(st)
	if st.macro ~= nil then
		return st.macro or nil
	end
	local D = st.D
	local blob = D.macro
	if not blob and D.packed and D.packed.macro then
		blob = TileStore.DecompressZlib(D.packed.macro)
	end
	if type(blob) ~= "string" or #blob < 24 or sub(blob, 1, 4) ~= "PMAC" then
		st.macro = false
		return nil
	end
	local version = byte(blob, 5)
	if version ~= 1 then
		st.macro = false
		return nil
	end
	local nLandmarks = byte(blob, 6)
	local nStyles = byte(blob, 7)
	local flags = byte(blob, 8)
	local nNodes = readU32(blob, 9)
	local nEdges = readU32(blob, 13)
	local nCells = readU32(blob, 17)
	local mEdgesByteLen = readU32(blob, 21)

	local offNodes = 24
	local offEdges = offNodes + 20 * nNodes
	local offRevOff = offEdges + mEdgesByteLen
	local offRevEdges = offRevOff + 4 * (nNodes + 1)
	local offCellDir = offRevEdges + 6 * nEdges
	local offAlt = offCellDir + 8 * nCells
	local macroSpan = (flags > 0 and flags) or st.macroSpan or st.chunkSpan or TileStore.CHUNK_SPAN

	TileStore.EnsureMacroHazards(st)

	local m = {
		blob = blob,
		nLandmarks = nLandmarks,
		nStyles = nStyles,
		flags = flags,
		macroSpan = macroSpan,
		nNodes = nNodes,
		nEdges = nEdges,
		nCells = nCells,
		offNodes = offNodes,
		offEdges = offEdges,
		offRevOff = offRevOff,
		offRevEdges = offRevEdges,
		offCellDir = offCellDir,
		offAlt = offAlt,
		hasAlt = (nLandmarks > 0 and nStyles > 0 and offAlt < #blob),
		altStyle = 0,
		altFromOff = {},
		altToOff = {},
		cellHasLift = {},
		cellZSpread = {},
		cellStacked = {},
	}
	st.macro = m
	return m
end

-- Compute active style's 2 * nLandmarks integer byte offsets into m.blob (zero string copies!).
local function ensureAltStyle(m, styleId)
	if not m.hasAlt or m.nLandmarks == 0 or styleId < 1 or styleId > m.nStyles then
		return false
	end
	if m.altStyle == styleId then
		return true
	end
	local K = m.nLandmarks
	local N = m.nNodes
	local arrLen = 2 * N
	local styleStride = K * 4 * N
	local base0 = m.offAlt + (styleId - 1) * styleStride
	if base0 + styleStride > #m.blob then
		return false
	end
	local altF, altT = m.altFromOff, m.altToOff
	for k = 1, K do
		local o = base0 + (k - 1) * 4 * N
		altF[k] = o
		altT[k] = o + arrLen
	end
	m.altStyle = styleId
	return true
end

local function nodeXYZ(st, m, u)
	local o = m.offNodes + (u - 1) * 20 + 1
	local blob = m.blob
	return st.origWx + readU16(blob, o + 14) * 0.5,
		st.origWy + readU16(blob, o + 16) * 0.5,
		readI16(blob, o + 18) * 0.25
end

local function nodeMeta(m, u)
	local o = m.offNodes + (u - 1) * 20 + 1
	local blob = m.blob
	return readU32(blob, o),
		byte(blob, o + 4),
		byte(blob, o + 5),
		readU16(blob, o + 6),
		readI16(blob, o + 8),
		readI16(blob, o + 10),
		readU16(blob, o + 12)
end

-- Binary-search mCellDir (8 B sorted by u32 macroCellKey) -> firstNode, count.
local function cellNodes(m, ckey)
	local n = m.nCells
	if n == 0 then
		return nil, 0
	end
	local blob, base = m.blob, m.offCellDir
	local lo, hi = 1, n
	while lo <= hi do
		local mid = floor((lo + hi) * 0.5)
		local o = base + (mid - 1) * 8 + 1
		local k = readU32(blob, o)
		if k == ckey then
			return readU16(blob, o + 4), readU16(blob, o + 6)
		elseif k < ckey then
			lo = mid + 1
		else
			hi = mid - 1
		end
	end
	return nil, 0
end

-- Lazily summarize each macro cell: whether any portal is a lift (flags%2==1),
-- its total Z spread (maxZ - minZ), and whether portals are vertically stacked over a cliff/overhang.
local function cellSummary(st, m, ckey)
	local spread = m.cellZSpread[ckey]
	if spread ~= nil then
		return m.cellHasLift[ckey], spread, m.cellStacked[ckey]
	end
	local first, count = cellNodes(m, ckey)
	local hasLift, stacked = false, false
	local minZ, maxZ = huge, -huge
	if count > 0 then
		local blob, offNodes = m.blob, m.offNodes
		for i = 0, count - 1 do
			local o = offNodes + (first + i - 1) * 20 + 1
			if (byte(blob, o + 5) % 2) == 1 then
				hasLift = true
			end
			local z = readI16(blob, o + 18) * 0.25
			if z < minZ then minZ = z end
			if z > maxZ then maxZ = z end
		end
		spread = maxZ - minZ
		if not hasLift and spread > 20.0 and count >= 2 then
			local origWx, origWy = st.origWx, st.origWy
			for i = 0, count - 2 do
				local oi = offNodes + (first + i - 1) * 20 + 1
				local xi = origWx + readU16(blob, oi + 14) * 0.5
				local yi = origWy + readU16(blob, oi + 16) * 0.5
				local zi = readI16(blob, oi + 18) * 0.25
				for j = i + 1, count - 1 do
					local oj = offNodes + (first + j - 1) * 20 + 1
					local zj = readI16(blob, oj + 18) * 0.25
					if abs(zi - zj) > 40.0 then
						local dx = xi - (origWx + readU16(blob, oj + 14) * 0.5)
						local dy = yi - (origWy + readU16(blob, oj + 16) * 0.5)
						if dx * dx + dy * dy <= 625.0 then
							stacked = true
							break
						end
					end
				end
				if stacked then break end
			end
		end
	else
		spread = 0.0
	end
	m.cellHasLift[ckey] = hasLift
	m.cellZSpread[ckey] = spread
	m.cellStacked[ckey] = stacked
	return hasLift, spread, stacked
end

-- Binary-search D.macroHazards (6 B sorted by u32 fwdEdgeByteOff) -> mult >= 1.0 (0 allocs).
local function macroHazardMult(st, eOff, style, walkLevel)
	local blob = st.macroHazBlob
	local n = st.nMacroHazards
	if not blob or not n or n == 0 or style == "fastest" then
		return 1.0
	end
	local lo, hi = 1, n
	while lo <= hi do
		local mid = floor((lo + hi) * 0.5)
		local o = (mid - 1) * 6 + 1
		local k = readU32(blob, o)
		if k == eOff then
			local maxLvl = byte(blob, o + 4)
			if walkLevel and walkLevel > 0 and walkLevel > maxLvl then
				return 1.0
			end
			local sf = byte(blob, o + 5)
			local s = (sf % 16) * (1 / 15)
			local elite = floor(sf / 16) % 2 == 1
			if style == "balanced" then
				return 1.0 + (elite and 1.5 or 0.8) * s
			elseif style == "roads" then
				return 1.0 + (elite and 2.2 or 1.2) * s
			elseif style == "safest" then
				return 1.0 + (elite and 4.5 or 2.5) * s
			end
			return 1.0
		elseif k < eOff then
			lo = mid + 1
		else
			hi = mid - 1
		end
	end
	return 1.0
end

-- Populate per-arena macro pricing state `a.mCtx` & `a.mW` (0 allocations, coroutine-safe!).
local function prepareMacroWeights(st, a, opts)
	local mCtx = a.mCtx
	local tOpts = type(opts) == "table" and opts or nil
	local ww = tOpts and (tOpts.waterWalking and true or false) or (opts == true)
	local styleName, sMult, sMin, styleId = Local.ResolveStyle(tOpts and tOpts.style)
	local Costs = ns.Costs
	local rawProf = tOpts and tOpts.profile or nil
	local prof = Costs and Costs.Profile(rawProf) or rawProf
	local homeHub = tOpts and (tOpts.homeHub and true or false) or false
	local priceProf = (not homeHub) and prof or nil
	local swim = (tOpts and type(tOpts.swimFactor) == "number" and tOpts.swimFactor) or st.swim or 1.482
	if swim < 1.0 then swim = 1.0 end

	mCtx.priceProf = priceProf
	local w = a.mW
	w[0] = sMult[0] or 1.0
	w[1] = sMult[1] or 0.8
	w[2] = sMult[2] or 1.3
	w[3] = sMult[3] or 2.5
	w[4] = sMult[4] or 2.0
	w[5] = ww and 1.0 or swim
	w[6] = (priceProf == "Horde") and (w[0] * 20.0) or w[0]
	w[7] = (priceProf == "Alliance") and (w[0] * 20.0) or w[0]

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
	local hc = (tOpts and tOpts.hardcore) or false
	if not hc and C_GameRules and C_GameRules.IsHardcoreActive then
		local ok, v = pcall(C_GameRules.IsHardcoreActive)
		hc = ok and v and true or false
	end

	local mMin = sMin
	local effW = ww and 1.0 or swim
	if effW < mMin then mMin = effW end

	local blockedFn, reportProf = nil, nil
	if tOpts and tOpts.walkLevel ~= nil then
		local dangerApi = Polestar and Polestar.Nav and Polestar.Nav.danger
		if dangerApi and type(dangerApi.Blocked) == "function" then
			reportProf = tOpts.report or tOpts.profile
			reportProf = Costs and Costs.Profile(reportProf) or reportProf
			if reportProf then
				blockedFn = dangerApi.Blocked
			end
		end
	end

	mCtx.hardcore = hc
	mCtx.style = styleName
	mCtx.styleId = styleId
	mCtx.multMin = mMin
	mCtx.danger = tOpts and tOpts.danger or nil
	mCtx.walkLevel = tOpts and tOpts.walkLevel or nil
	mCtx.blockedFn = blockedFn
	mCtx.reportProf = reportProf
	mCtx.walkOnly = walkOnly
	mCtx.noLifts = tOpts and (tOpts.noLifts and true or false) or false
	mCtx.noCrowdDrop = walkOnly or styleName == "roads" or styleName == "safest"
		or (tOpts and (tOpts.escort or tOpts.noCrowdDrop) and true or false) or hc
	mCtx.shorePenalty = shore
	mCtx.waterWalking = ww
	return w, mCtx
end

-- O(1) dot-product pricing of a Pareto macro edge at 1-based mEdges offset `eOff` (0 allocs).
local function priceEdge(st, m, mCtx, eOff, srcZone, srcFlags, mW, srcNode)
	local blob, base = m.blob, m.offEdges
	local p0 = base + eOff
	local dstNode = readU16(blob, p0)
	local yards = readU16(blob, p0 + 2) * 0.5
	local zone2 = readU16(blob, p0 + 4)
	local z1Frac = byte(blob, p0 + 6)
	local eFlags = byte(blob, p0 + 7)
	local cMask = byte(blob, p0 + 8)
	local pos = p0 + 9

	local roadCost, nonRoadCost, waterDist = 0.0, 0.0, 0.0
	for c = 0, 7 do
		if floor(cMask / BIT[c]) % 2 == 1 then
			local d = readU16(blob, pos) * 0.5
			pos = pos + 2
			if c == 1 then
				roadCost = roadCost + d * mW[1]
			else
				nonRoadCost = nonRoadCost + d * mW[c]
			end
			if c == 5 then
				waterDist = waterDist + d
			end
		end
	end

	local extraCost = 0.0
	if (eFlags % 8) ~= 0 then
		extraCost = readU16(blob, pos) * 0.5
		pos = pos + 2
	end

	local nextOff = pos - base
	-- Bit 6 marks an area 3 slide steeper than 60 degrees.
	if mCtx.hardcore and floor(eFlags / 64) % 2 == 1 then
		return dstNode, nil, yards, nextOff
	end
	-- Gating: crowd drops, walkOnly drops, and noLifts.
	if floor(eFlags / 4) % 2 == 1 and mCtx.noCrowdDrop then
		return dstNode, nil, yards, nextOff
	end
	if floor(eFlags / 2) % 2 == 1 and mCtx.walkOnly then
		return dstNode, nil, yards, nextOff
	end
	if (eFlags % 2) == 1 and mCtx.noLifts then
		return dstNode, nil, yards, nextOff
	end

	-- Strict safety gating when walkLevel ~= nil (reject blocked zones & blocked danger segments).
	local danger = mCtx.danger
	local dEff = 1.0
	if danger then
		local d1 = srcZone ~= 0 and danger[srcZone] or 1.0
		if zone2 ~= 0 and z1Frac < 255 then
			local d2 = danger[zone2] or 1.0
			if mCtx.walkLevel ~= nil and ((z1Frac > 0 and d1 >= 1000) or d2 >= 1000) then
				return dstNode, nil, yards, nextOff
			end
			local f1 = z1Frac * (1 / 255)
			dEff = f1 * d1 + (1 - f1) * d2
		else
			if mCtx.walkLevel ~= nil and d1 >= 1000 then
				return dstNode, nil, yards, nextOff
			end
			dEff = d1
		end
	end
	local blockedFn = mCtx.blockedFn
	if blockedFn and srcNode then
		local ux, uy = nodeXYZ(st, m, srcNode)
		local vx, vy = nodeXYZ(st, m, dstNode)
		if blockedFn(st.map, ux, uy, vx, vy, mCtx.reportProf) then
			return dstNode, nil, yards, nextOff
		end
	end
	local dRoad = (dEff > 3.0 and dEff <= 20.0) and 3.0 or dEff
	local cost = roadCost * dRoad + nonRoadCost * dEff + extraCost

	if st.guards and mCtx.priceProf and srcNode then
		local x,y = nodeXYZ(st,m,srcNode)
		local X,Y = nodeXYZ(st,m,dstNode)
		if TileStore.GuardCrossing(st.guards,mCtx.priceProf, x, y, X, Y, 10) then
			cost = cost + 100 * yards
		end
	end
	if waterDist > 0 and mCtx.shorePenalty > 0 and (floor(srcFlags / 4) % 2 == 0) then
		cost = cost + mCtx.shorePenalty
	end

	if st.macroHazBlob and mCtx.style ~= "fastest" then
		cost = cost * macroHazardMult(st, eOff, mCtx.style, mCtx.walkLevel)
	end

	return dstNode, cost, yards, nextOff
end

-- Select top-4 active landmarks maximizing initial lower bound between startSet and goalSet (per-arena altAct).
local function selectActiveALT(m, altAct, styleId, startNodes, startCosts, goalNodes, goalCosts)
	altAct.n = 0
	if not ensureAltStyle(m, styleId) then
		return 0
	end
	local K = m.nLandmarks
	local blob = m.blob
	local altF, altT = m.altFromOff, m.altToOff
	local nS, nG = #startNodes, #goalNodes
	if nS == 0 or nG == 0 then
		return 0
	end

	-- Pick representative start node (cheapest attach) for ranking landmarks.
	local repS, repCost = startNodes[1], startCosts[1]
	for i = 2, nS do
		if startCosts[i] < repCost then
			repS, repCost = startNodes[i], startCosts[i]
		end
	end
	local oRep = repS + repS - 1

	local candN = 0
	local scores, idxs = altAct.score, altAct.idx
	local dtFAll, dtTAll, dsFAll, dsTAll = altAct.dtF, altAct.dtT, altAct.dsF, altAct.dsT

	for k = 1, K do
		local sfOff, stOff = altF[k], altT[k]
		-- Goal-side multi-target admissible bounds:
		-- dtF_eff = min_{t in T} (d(L, t) + attach(t)), dtT_eff = max_{t in T} (d(t, L) - attach(t))
		local minDtF, maxDtT = huge, -huge
		local okF, okT = true, true
		for i = 1, nG do
			local o = goalNodes[i] + goalNodes[i] - 1
			local df = readU16BE(blob, sfOff + o)
			local dt = readU16BE(blob, stOff + o)
			local ac = goalCosts[i]
			if df >= ALT_INF then okF = false elseif df + ac < minDtF then minDtF = df + ac end
			if dt >= ALT_INF then okT = false elseif dt - ac > maxDtT then maxDtT = dt - ac end
		end
		-- Start-side multi-source admissible bounds for backward potential:
		-- dsF_eff = max_{s in S} (d(L, s) - attach(s)), dsT_eff = min_{s in S} (d(s, L) + attach(s))
		local maxDsF, minDsT = -huge, huge
		local okSF, okST = true, true
		for i = 1, nS do
			local o = startNodes[i] + startNodes[i] - 1
			local df = readU16BE(blob, sfOff + o)
			local dt = readU16BE(blob, stOff + o)
			local ac = startCosts[i]
			if df >= ALT_INF then okSF = false elseif df - ac > maxDsF then maxDsF = df - ac end
			if dt >= ALT_INF then okST = false elseif dt + ac < minDsT then minDsT = dt + ac end
		end

		local sc = 0
		if okF then
			local rf = readU16BE(blob, sfOff + oRep)
			if rf < ALT_INF then
				local d = minDtF - rf - 1
				if d > sc then sc = d end
			end
		end
		if okT then
			local rt = readU16BE(blob, stOff + oRep)
			if rt < ALT_INF then
				local d = rt - maxDtT - 1
				if d > sc then sc = d end
			end
		end

		if okF or okT or okSF or okST then
			candN = candN + 1
			scores[candN] = sc
			idxs[candN] = k
			dtFAll[k] = okF and minDtF or nil
			dtTAll[k] = okT and maxDtT or nil
			dsFAll[k] = okSF and maxDsF or nil
			dsTAll[k] = okST and minDsT or nil
		end
	end

	-- Select top 4 landmarks by descending score (in-place partial selection sort).
	local pickN = candN < 4 and candN or 4
	local sF, sT = altAct.sF, altAct.sT
	for p = 1, pickN do
		local bestJ = p
		for j = p + 1, candN do
			if scores[j] > scores[bestJ] then
				bestJ = j
			end
		end
		if bestJ ~= p then
			scores[p], scores[bestJ] = scores[bestJ], scores[p]
			idxs[p], idxs[bestJ] = idxs[bestJ], idxs[p]
		end
		local k = idxs[p]
		sF[p] = altF[k]
		sT[p] = altT[k]
	end
	altAct.n = pickN
	return pickN
end

-- Evaluate forward & backward Top-4 ALT potentials for node `u` (zero allocs!).
local function evalPotentials(st, m, altAct, u, sx, sy, gx, gy, multMin)
	local ux, uy = nodeXYZ(st, m, u)
	local hF = sqrt((gx - ux) * (gx - ux) + (gy - uy) * (gy - uy)) * multMin
	local hR = sqrt((ux - sx) * (ux - sx) + (uy - sy) * (uy - sy)) * multMin
	local nAct = altAct.n
	if nAct > 0 then
		local blob = m.blob
		local o = u + u - 1
		local sF, sT, idxs = altAct.sF, altAct.sT, altAct.idx
		local dtFAll, dtTAll, dsFAll, dsTAll = altAct.dtF, altAct.dtT, altAct.dsF, altAct.dsT
		for p = 1, nAct do
			local k = idxs[p]
			local df = readU16BE(blob, sF[p] + o)
			local dt = readU16BE(blob, sT[p] + o)
			if df < ALT_INF then
				local vF = dtFAll[k]
				if vF then
					local d = vF - df - 1
					if d > hF then hF = d end
				end
				local vSF = dsFAll[k]
				if vSF then
					local d = df - vSF - 1
					if d > hR then hR = d end
				end
			end
			if dt < ALT_INF then
				local vT = dtTAll[k]
				if vT then
					local d = dt - vT - 1
					if d > hF then hF = d end
				end
				local vST = dsTAll[k]
				if vST then
					local d = vST - dt - 1
					if d > hR then hR = d end
				end
			end
		end
	end
	local pf = (hF - hR) * 0.5
	return pf, -pf
end

-- Admissible continent-scale lower bound: max(euclidean * multMin, cross-cell ALT). Zero tile decodes!
function Macro.LowerBound(st, from, to, style)
	local _, _, sMin, styleId = Local.ResolveStyle(style)
	local dx, dy = to.x - from.x, to.y - from.y
	local euclid = sqrt(dx * dx + dy * dy) * sMin
	local m = Macro.Get(st)
	if not m or m.nLandmarks == 0 or not ensureAltStyle(m, styleId) then
		return euclid
	end
	local ftx, fty = TileStore.WorldToTile(st, from.x, from.y)
	local ttx, tty = TileStore.WorldToTile(st, to.x, to.y)
	local span = m.macroSpan
	local fck = TileStore.MacroCellKeyOf(span, ftx, fty)
	local tck = TileStore.MacroCellKeyOf(span, ttx, tty)
	if fck == tck then
		return euclid
	end
	local fFirst, fCount = cellNodes(m, fck)
	local tFirst, tCount = cellNodes(m, tck)
	if fCount == 0 or tCount == 0 then
		return euclid
	end
	local best = euclid
	local blob = m.blob
	local altF, altT = m.altFromOff, m.altToOff
	for k = 1, m.nLandmarks do
		local sfOff, stOff = altF[k], altT[k]
		local maxFs, minTs = -huge, huge
		local minFt, maxTt = huge, -huge
		local ok1, ok2 = true, true
		for i = 0, fCount - 1 do
			local o = (fFirst + i) * 2 - 1
			local df = readU16BE(blob, sfOff + o)
			local dt = readU16BE(blob, stOff + o)
			if df >= ALT_INF then ok1 = false elseif df > maxFs then maxFs = df end
			if dt >= ALT_INF then ok2 = false elseif dt < minTs then minTs = dt end
		end
		for i = 0, tCount - 1 do
			local o = (tFirst + i) * 2 - 1
			local df = readU16BE(blob, sfOff + o)
			local dt = readU16BE(blob, stOff + o)
			if df >= ALT_INF then ok1 = false elseif df < minFt then minFt = df end
			if dt >= ALT_INF then ok2 = false elseif dt > maxTt then maxTt = dt end
		end
		if ok1 then
			local d = minFt - maxFs - 1
			if d > best then best = d end
		end
		if ok2 then
			local d = minTs - maxTt - 1
			if d > best then best = d end
		end
	end
	return best
end

-- Gather portals belonging to macroCellKey (and fallback 3x3 adjacent macro cells if empty or wide == true).
local function collectCellPortals(st, m, tx, ty, wide)
	local span = m.macroSpan
	local cx = floor(tx / span)
	local cy = floor(ty / span)
	local ckey = (cx + 32768) * 65536 + (cy + 32768)
	local first, count = cellNodes(m, ckey)
	local list = {}
	if count > 0 then
		for i = 0, count - 1 do
			local u = first + i
			local _, _, nFlags, _, ntx, nty, npoly = nodeMeta(m, u)
			local nx, ny, nz = nodeXYZ(st, m, u)
			list[#list + 1] = {
				id = u,
				tileKey = TileStore.TileKey(ntx, nty),
				tx = ntx,
				ty = nty,
				poly = npoly,
				x = nx,
				y = ny,
				z = nz,
				isLift = (nFlags % 2) == 1,
			}
		end
		if not wide then
			return list
		end
	end
	-- Fallback / wide: 3x3 surrounding macro chunks.
	for dcx = -1, 1 do
		for dcy = -1, 1 do
			if dcx ~= 0 or dcy ~= 0 then
				local k2 = (cx + dcx + 32768) * 65536 + (cy + dcy + 32768)
				local f2, c2 = cellNodes(m, k2)
				for i = 0, c2 - 1 do
					local u = f2 + i
					local _, _, nFlags, _, ntx, nty, npoly = nodeMeta(m, u)
					local nx, ny, nz = nodeXYZ(st, m, u)
					list[#list + 1] = {
						id = u,
						tileKey = TileStore.TileKey(ntx, nty),
						tx = ntx,
						ty = nty,
						poly = npoly,
						x = nx,
						y = ny,
						z = nz,
						isLift = (nFlags % 2) == 1,
					}
				end
			end
		end
	end
	return list
end

-- Core Bidirectional Style-Tight Top-4 Active ALT search on MacroGraph.
-- Returns: nodeSeq (1..L), totalCost, totalYards, expansions
local function searchBidirectional(st, m, a, startNodes, startCosts, startYards, goalNodes, goalCosts, goalYards, sx, sy, gx, gy, opts)
	local mW, mCtx = prepareMacroWeights(st, a, opts)
	local altAct = a.altAct
	local openTag = Scratch.ResetMacro(a, m.nNodes)
	local closedTag = openTag + 1
	checkpoint(0)
	selectActiveALT(m, altAct, mCtx.styleId, startNodes, startCosts, goalNodes, goalCosts)
	checkpoint(0)

	local mStampF, mGF, mYF, mParF = a.mStampF, a.mGF, a.mYF, a.mParF
	local mStampR, mGR, mYR, mParR = a.mStampR, a.mGR, a.mYR, a.mParR
	local multMin = mCtx.multMin

	local bestMu = huge
	local bestYards = 0
	local meetNode = nil

	-- Seed forward heap.
	for i = 1, #startNodes do
		local s = startNodes[i]
		local c = startCosts[i]
		if mStampF[s] ~= openTag or c < mGF[s] then
			mStampF[s] = openTag
			mGF[s] = c
			mYF[s] = startYards[i]
			mParF[s] = 0
			local pf = evalPotentials(st, m, altAct, s, sx, sy, gx, gy, multMin)
			Scratch.HeapPush(a, c + pf, s)
		end
	end

	-- Seed backward heap (and check immediate overlap where startNode == goalNode).
	for i = 1, #goalNodes do
		local t = goalNodes[i]
		local c = goalCosts[i]
		if mStampR[t] ~= openTag or c < mGR[t] then
			mStampR[t] = openTag
			mGR[t] = c
			mYR[t] = goalYards[i]
			mParR[t] = 0
			local _, pr = evalPotentials(st, m, altAct, t, sx, sy, gx, gy, multMin)
			Scratch.Heap2Push(a, c + pr, t)
			if mStampF[t] == openTag then
				local tot = mGF[t] + c
				if tot < bestMu then
					bestMu = tot
					bestYards = mYF[t] + goalYards[i]
					meetNode = t
				end
			end
		end
	end

	local blob, offRevOff, offRevEdges = m.blob, m.offRevOff, m.offRevEdges
	local maxExp = (opts and opts.maxExp) or (ns.Path and ns.Path.jobBudget) or 1000000
	local exp, ops = 0, 0
	checkpoint(0)

	while a.hn > 0 and a.hn2 > 0 do
		local topF, topR = a.hk[1], a.hk2[1]
		if topF + topR >= bestMu - 1e-6 then
			break
		end
		if exp > maxExp then
			addExpansions(ops)
			return nil, nil, 0, exp
		end

		if topF <= topR then
			local u = Scratch.HeapPop(a)
			if mStampF[u] == openTag then
				mStampF[u] = closedTag
				exp = exp + 1
				ops = ops + 1
				if ops >= CHECK_CADENCE then
					checkpoint(ops)
					ops = 0
				end
				local uG, uY = mGF[u], mYF[u]
				local eOff, outDeg, uFlags, uZone = nodeMeta(m, u)
				local pos = eOff
				for _ = 1, outDeg do
					local v, eCost, eYards, nextPos = priceEdge(st, m, mCtx, pos, uZone, uFlags, mW, u)
					pos = nextPos
					if eCost then
						local ng = uG + eCost
						local vs = mStampF[v]
						if (vs ~= openTag and vs ~= closedTag) or ng < mGF[v] - 1e-6 then
							mStampF[v] = openTag
							mGF[v] = ng
							mYF[v] = uY + eYards
							mParF[v] = u
							local pf = evalPotentials(st, m, altAct, v, sx, sy, gx, gy, multMin)
							Scratch.HeapPush(a, ng + pf, v)
							local rs = mStampR[v]
							if rs == openTag or rs == closedTag then
								local tot = ng + mGR[v]
								if tot < bestMu then
									bestMu = tot
									bestYards = mYF[v] + mYR[v]
									meetNode = v
								end
							end
						end
					end
				end
			end
		else
			local v = Scratch.Heap2Pop(a)
			if mStampR[v] == openTag then
				mStampR[v] = closedTag
				exp = exp + 1
				ops = ops + 1
				if ops >= CHECK_CADENCE then
					checkpoint(ops)
					ops = 0
				end
				local vG, vY = mGR[v], mYR[v]
				local rStart = readU32(blob, offRevOff + (v - 1) * 4 + 1)
				local rEnd = readU32(blob, offRevOff + v * 4 + 1)
				for rk = rStart, rEnd - 1 do
					local ro = offRevEdges + rk * 6 + 1
					local u = readU16(blob, ro)
					local fwdOff = readU32(blob, ro + 2)
					local _, _, uFlags, uZone = nodeMeta(m, u)
					local _, eCost, eYards = priceEdge(st, m, mCtx, fwdOff, uZone, uFlags, mW, u)
					if eCost then
						local ng = vG + eCost
						local us = mStampR[u]
						if (us ~= openTag and us ~= closedTag) or ng < mGR[u] - 1e-6 then
							mStampR[u] = openTag
							mGR[u] = ng
							mYR[u] = vY + eYards
							mParR[u] = v
							local _, pr = evalPotentials(st, m, altAct, u, sx, sy, gx, gy, multMin)
							Scratch.Heap2Push(a, ng + pr, u)
							local fs = mStampF[u]
							if fs == openTag or fs == closedTag then
								local tot = mGF[u] + ng
								if tot < bestMu then
									bestMu = tot
									bestYards = mYF[u] + mYR[u]
									meetNode = u
								end
							end
						end
					end
				end
			end
		end
	end

	addExpansions(ops)
	if not meetNode then
		return nil, nil, 0, exp
	end

	-- Reconstruct start -> meet -> goal node sequence.
	local seq = {}
	local cur = meetNode
	while cur and cur ~= 0 do
		seq[#seq + 1] = cur
		cur = mParF[cur]
	end
	local lo, hi = 1, #seq
	while lo < hi do
		seq[lo], seq[hi] = seq[hi], seq[lo]
		lo, hi = lo + 1, hi - 1
	end
	cur = mParR[meetNode]
	while cur and cur ~= 0 do
		seq[#seq + 1] = cur
		cur = mParR[cur]
	end
	return seq, bestMu, bestYards, exp
end

local function macroCellBox(span, tx, ty, pad)
	local cx = floor(tx / span)
	local cy = floor(ty / span)
	return {
		minTx = cx * span - pad,
		maxTx = (cx + 1) * span - 1 + pad,
		minTy = cy * span - pad,
		maxTy = (cy + 1) * span - 1 + pad,
	}
end

local function makeSubOpts(opts)
	local o = type(opts) == "table" and {} or { waterWalking = opts == true }
	if type(opts) == "table" then
		for k, v in pairs(opts) do o[k] = v end
	end
	return o
end

-- Attach a FindCoarse endpoint to its cell's portals:
-- zero-tile O(1) 2D attach on flat single-level cells; bounded 3D local Dijkstra on elevator or multi-level cells.
local function attachCoarseEndpoint(st, m, pt, tx, ty, ckey, portals, isGoal, opts, mMin)
	local hasLift, zSpread = cellSummary(st, m, ckey)
	if not hasLift and zSpread <= 20.0 and #portals > 0 then
		local mn, mx = huge, -huge
		for i = 1, #portals do
			local p = portals[i]
			if p.isLift then hasLift = true end
			if p.z < mn then mn = p.z end
			if p.z > mx then mx = p.z end
		end
		if mx - mn > zSpread then zSpread = mx - mn end
	end
	if not hasLift and zSpread <= 20.0 then
		local nodes, costs, yards = {}, {}, {}
		for i = 1, #portals do
			local p = portals[i]
			local d = sqrt((p.x - pt.x) * (p.x - pt.x) + (p.y - pt.y) * (p.y - pt.y))
			nodes[i], costs[i], yards[i] = p.id, d * mMin, d
		end
		return nodes, costs, yards, 0, pt.z
	end

	local eTile, ePoly, ex, ey, ez = Spatial.SnapPoly(st, pt.x, pt.y, pt.z, pt)
	if not eTile then
		return nil, nil, nil, 0, pt.z
	end
	local span = m.macroSpan
	local attOpts = makeSubOpts(opts)
	attOpts.corridorBox = macroCellBox(span, eTile.tx, eTile.ty, 2)
	local wantNoLifts = hasLift and not attOpts.noLifts
	if wantNoLifts then
		attOpts.noLifts = true
	end
	local cMap, yMap, exp = Local.DijkstraTargets(st, eTile, ePoly, ex, ey, ez, portals, attOpts, isGoal, nil, 4000, nil, nil, 1200)
	local nodes, costs, yards = {}, {}, {}
	for i = 1, #portals do
		local id = portals[i].id
		if cMap[id] ~= nil then
			local n = #nodes + 1
			nodes[n], costs[n], yards[n] = id, cMap[id], yMap[id]
		end
	end
	if #nodes == 0 and wantNoLifts then
		attOpts.noLifts = false
		local c2, y2, e2 = Local.DijkstraTargets(st, eTile, ePoly, ex, ey, ez, portals, attOpts, isGoal, nil, 4000, nil, nil, 1200)
		exp = exp + e2
		for i = 1, #portals do
			local id = portals[i].id
			if c2[id] ~= nil then
				local n = #nodes + 1
				nodes[n], costs[n], yards[n] = id, c2[id], y2[id]
			end
		end
	end
	if #nodes == 0 then
		local widePortals = collectCellPortals(st, m, eTile.tx, eTile.ty, true)
		attOpts.noLifts = opts and opts.noLifts and true or false
		attOpts.corridorBox = macroCellBox(span, eTile.tx, eTile.ty, span + 2)
		eTile = TileStore.GetTile(st, eTile.tx, eTile.ty) or eTile
		local c3, y3, e3 = Local.DijkstraTargets(st, eTile, ePoly, ex, ey, ez, widePortals, attOpts, isGoal, nil, 4000, nil, nil, 1200)
		exp = exp + e3
		for i = 1, #widePortals do
			local id = widePortals[i].id
			if c3[id] ~= nil then
				local n = #nodes + 1
				nodes[n], costs[n], yards[n] = id, c3[id], y3[id]
			end
		end
	end
	return nodes, costs, yards, exp, ez
end

-- FindCoarse: 0 tiles unpacked on flat cells; bounded 3D local attach on elevator/multi-level cells!
function Macro.FindCoarse(st, from, to, opts, whole, job)
	local m = Macro.Get(st)
	if not m then
		return nil, whole and "cluster" or "nodata", 0
	end
	local ftx, fty = TileStore.WorldToTile(st, from.x, from.y)
	local ttx, tty = TileStore.WorldToTile(st, to.x, to.y)
	local span = m.macroSpan
	local fck = TileStore.MacroCellKeyOf(span, ftx, fty)
	local tck = TileStore.MacroCellKeyOf(span, ttx, tty)
	if fck == tck then
		return nil, "cluster", 0
	end
	local startPortals = collectCellPortals(st, m, ftx, fty)
	local goalPortals = collectCellPortals(st, m, ttx, tty)
	if #startPortals == 0 or #goalPortals == 0 then
		return nil, "unreachable", 0
	end

	local a = Scratch.Acquire()
	local _, mCtx = prepareMacroWeights(st, a, opts)
	local mMin = mCtx.multMin

	local sNodes, sCosts, sYards, expS, startZ = attachCoarseEndpoint(st, m, from, ftx, fty, fck, startPortals, false, opts, mMin)
	if not sNodes or #sNodes == 0 then
		return nil, "unreachable", expS
	end
	local gNodes, gCosts, gYards, expG, goalZ = attachCoarseEndpoint(st, m, to, ttx, tty, tck, goalPortals, true, opts, mMin)
	if not gNodes or #gNodes == 0 then
		return nil, "unreachable", expS + expG
	end

	local seq, cost, yards, exp = searchBidirectional(st, m, a, sNodes, sCosts, sYards, gNodes, gCosts, gYards, from.x, from.y, to.x, to.y, opts)
	local totalExp = expS + expG + exp
	if not seq then
		return nil, "unreachable", totalExp
	end

	local map = st.map
	local points = { coarse = true, wet = 0 }
	points[1] = { map = map, x = from.x, y = from.y, z = from.z or startZ }
	for i = 1, #seq do
		local nx, ny, nz = nodeXYZ(st, m, seq[i])
		points[#points + 1] = { map = map, x = nx, y = ny, z = nz }
	end
	points[#points + 1] = { map = map, x = to.x, y = to.y, z = to.z or goalZ }
	if job then
		job.yards = yards
		job.hubs = {}
		job.avoided = {}
		if opts and opts.walkLevel ~= nil then
			job.walkChecked = true
		end
	end
	return points, cost, totalExp
end

-- Refine macro corridor segments from `from` through `seq[1..L]` to `to` (streaming REFINE_WINDOW or fullRefine).
-- Matches `router.rs::refine_macro_corridor`: collapses trivial 1-tile cross-border portal pairs & uses macro-cell box!
local function refineMacroCorridor(st, m, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, seq, opts, fullRefine, job)
	local points = { wet = 0 }
	local map = st.map
	local span = m.macroSpan
	local refinedYards = 0
	local totalExp = 0
	local refinedCost = 0.0

	local curT, curP, curX, curY, curZ = sTile, sPoly, sx, sy, sz
	local refinedUpTo = 0

	local segOpts = makeSubOpts(opts)
	segOpts.escalateExp = nil
	segOpts.maxExp = 30000
	local box = { minTx = 0, maxTx = 0, minTy = 0, maxTy = 0 }
	segOpts.corridorBox = box

	local function setSegBox(ax, ay, bx, by, sx2, sy2, pad)
		local cax, cay = floor(ax / span), floor(ay / span)
		local cbx, cby = floor(bx / span), floor(by / span)
		local minCx, maxCx = min(cax, cbx), max(cax, cbx)
		local minCy, maxCy = min(cay, cby), max(cay, cby)
		if sx2 then
			local csx, csy = floor(sx2 / span), floor(sy2 / span)
			if csx < minCx then minCx = csx end
			if csx > maxCx then maxCx = csx end
			if csy < minCy then minCy = csy end
			if csy > maxCy then maxCy = csy end
		end
		box.minTx = minCx * span - pad
		box.maxTx = (maxCx + 1) * span - 1 + pad
		box.minTy = minCy * span - pad
		box.maxTy = (maxCy + 1) * span - 1 + pad
	end

	local nSeq = #seq
	local startCk = TileStore.MacroCellKeyOf(span, sTile.tx, sTile.ty)
	local goalCk = TileStore.MacroCellKeyOf(span, gTile.tx, gTile.ty)
	local i = 1
	-- Skip a first plain-walking border portal when both seq[1] and seq[2] sit in start's macro cell
	-- (avoids backwards HPA* portal doglegs right at the player's start point).
	if nSeq >= 2 then
		local _, _, f0, _, tx0, ty0 = nodeMeta(m, seq[1])
		local _, _, _, _, tx2, ty2 = nodeMeta(m, seq[2])
		if (f0 % 2 == 0) and (floor(f0 / 2) % 2 == 1)
			and TileStore.MacroCellKeyOf(span, tx0, ty0) == startCk
			and TileStore.MacroCellKeyOf(span, tx2, ty2) == startCk
		then
			i = 2
		end
	end
	while i <= nSeq do
		checkpoint(0)
		local u1 = seq[i]
		local _, _, f1, _, tx1, ty1, poly1 = nodeMeta(m, u1)
		if i == nSeq and (f1 % 2 == 0) and (floor(f1 / 2) % 2 == 1)
			and TileStore.MacroCellKeyOf(span, tx1, ty1) == goalCk
			and TileStore.MacroCellKeyOf(span, curT.tx, curT.ty) == goalCk
		then
			break
		end
		local x1, y1, z1 = nodeXYZ(st, m, u1)
		local ntx, nty, npoly, nx, ny, nz = tx1, ty1, poly1, x1, y1, z1
		local skipTx, skipTy = nil, nil

		-- Collapse trivial 1-tile same-level cross-border walking portal pairs `(u1, u2)`.
		if i < nSeq then
			local u2 = seq[i + 1]
			local _, _, f2, _, tx2, ty2, poly2 = nodeMeta(m, u2)
			local x2, y2, z2 = nodeXYZ(st, m, u2)
			if (f1 % 2 == 0) and (floor(f1 / 2) % 2 == 1)
				and (f2 % 2 == 0) and (floor(f2 / 2) % 2 == 1)
				and abs(tx1 - tx2) + abs(ty1 - ty2) == 1
				and abs(z1 - z2) <= 2.5
				and TileStore.MacroCellKeyOf(span, tx1, ty1) ~= TileStore.MacroCellKeyOf(span, tx2, ty2)
			then
				skipTx, skipTy = tx1, ty1
				ntx, nty, npoly, nx, ny, nz = tx2, ty2, poly2, x2, y2, z2
				i = i + 2
			else
				i = i + 1
			end
		else
			i = i + 1
		end

		local segDist = sqrt((nx - curX) * (nx - curX) + (ny - curY) * (ny - curY))
		if fullRefine or refinedYards < REFINE_WINDOW then
			local dstT = TileStore.GetTile(st, ntx, nty)
			if dstT and npoly >= 1 and npoly <= dstT.np then
				setSegBox(curT.tx, curT.ty, ntx, nty, skipTx, skipTy, 2)
				local status, _, segCost, exp = Local.Find(st, curT, curP, curX, curY, curZ, dstT, npoly, nx, ny, nz, segOpts, false, points, nil)
				totalExp = totalExp + (exp or 0)
				if status ~= "ok" then
					setSegBox(curT.tx, curT.ty, ntx, nty, skipTx, skipTy, 7)
					status, _, segCost, exp = Local.Find(st, curT, curP, curX, curY, curZ, dstT, npoly, nx, ny, nz, segOpts, false, points, nil)
					totalExp = totalExp + (exp or 0)
				end
				if status == "ok" and type(segCost) == "number" then
					refinedCost = refinedCost + segCost
				else
					return nil, totalExp
				end
				curT, curP, curX, curY, curZ = dstT, npoly, nx, ny, nz
				refinedYards = refinedYards + segDist
				refinedUpTo = #points
			else
				return nil, totalExp
			end
		else
			points[#points + 1] = { map = map, x = nx, y = ny, z = nz }
		end
	end

	-- Final leg from last refined portal (or macro tail) to exact goal.
	if fullRefine or refinedYards < REFINE_WINDOW then
		setSegBox(curT.tx, curT.ty, gTile.tx, gTile.ty, nil, nil, 2)
		local status, _, segCost, exp = Local.Find(st, curT, curP, curX, curY, curZ, gTile, gPoly, gx, gy, gz, segOpts, false, points, nil)
		totalExp = totalExp + (exp or 0)
		if status ~= "ok" then
			setSegBox(curT.tx, curT.ty, gTile.tx, gTile.ty, nil, nil, 7)
			status, _, segCost, exp = Local.Find(st, curT, curP, curX, curY, curZ, gTile, gPoly, gx, gy, gz, segOpts, false, points, nil)
			totalExp = totalExp + (exp or 0)
		end
		if status == "ok" and type(segCost) == "number" then
			refinedCost = refinedCost + segCost
		else
			return nil, totalExp
		end
		refinedUpTo = #points
	else
		points[#points + 1] = { map = map, x = gx, y = gy, z = gz }
		points.refinedTo = refinedUpTo
	end

	Funnel.Finalize(st, points, opts, job)
	return points, totalExp, (fullRefine and refinedCost or nil)
end

-- Full Tier-2 Macro Find (with local portal attachment + streaming or full refinement).
function Macro.Find(st, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, opts, costOnly, fullRefine, job)
	local m = Macro.Get(st)
	if not m then
		return "nomacro", nil, nil, 0
	end
	local span = m.macroSpan
	local startPortals = collectCellPortals(st, m, sTile.tx, sTile.ty, false)
	local goalPortals = collectCellPortals(st, m, gTile.tx, gTile.ty, false)
	if #startPortals == 0 or #goalPortals == 0 then
		return "unreachable", nil, nil, 0
	end

	local attOpts = makeSubOpts(opts)
	attOpts.corridorBox = macroCellBox(span, sTile.tx, sTile.ty, 2)
	local scMap, syMap, exp1 = Local.DijkstraTargets(st, sTile, sPoly, sx, sy, sz, startPortals, attOpts, false, nil, 6000, nil, nil, 1500)
	attOpts.corridorBox = macroCellBox(span, gTile.tx, gTile.ty, 2)
	local gcMap, gyMap, exp2 = Local.DijkstraTargets(st, gTile, gPoly, gx, gy, gz, goalPortals, attOpts, true, nil, 6000, nil, nil, 1500)
	local totalExp = exp1 + exp2

	local sNodes, sCosts, sYards = {}, {}, {}
	for i = 1, #startPortals do
		local id = startPortals[i].id
		if scMap[id] ~= nil then
			local n = #sNodes + 1
			sNodes[n], sCosts[n], sYards[n] = id, scMap[id], syMap[id]
		end
	end
	if #sNodes == 0 then
		startPortals = collectCellPortals(st, m, sTile.tx, sTile.ty, true)
		attOpts.corridorBox = macroCellBox(span, sTile.tx, sTile.ty, span + 2)
		local sc2, sy2, e1b = Local.DijkstraTargets(st, sTile, sPoly, sx, sy, sz, startPortals, attOpts, false, nil, 24000, nil, nil, 4000)
		totalExp = totalExp + e1b
		for i = 1, #startPortals do
			local id = startPortals[i].id
			if sc2[id] ~= nil then
				local n = #sNodes + 1
				sNodes[n], sCosts[n], sYards[n] = id, sc2[id], sy2[id]
			end
		end
	end

	local gNodes, gCosts, gYards = {}, {}, {}
	for i = 1, #goalPortals do
		local id = goalPortals[i].id
		if gcMap[id] ~= nil then
			local n = #gNodes + 1
			gNodes[n], gCosts[n], gYards[n] = id, gcMap[id], gyMap[id]
		end
	end
	if #gNodes == 0 then
		goalPortals = collectCellPortals(st, m, gTile.tx, gTile.ty, true)
		attOpts.corridorBox = macroCellBox(span, gTile.tx, gTile.ty, span + 2)
		local gc2, gy2, e2b = Local.DijkstraTargets(st, gTile, gPoly, gx, gy, gz, goalPortals, attOpts, true, nil, 24000, nil, nil, 4000)
		totalExp = totalExp + e2b
		for i = 1, #goalPortals do
			local id = goalPortals[i].id
			if gc2[id] ~= nil then
				local n = #gNodes + 1
				gNodes[n], gCosts[n], gYards[n] = id, gc2[id], gy2[id]
			end
		end
	end
	if #sNodes == 0 or #gNodes == 0 then
		return "unreachable", nil, nil, totalExp
	end

	local a = Scratch.Acquire()
	local seq, cost, yards, exp3 = searchBidirectional(st, m, a, sNodes, sCosts, sYards, gNodes, gCosts, gYards, sx, sy, gx, gy, opts)
	totalExp = totalExp + exp3
	if not seq then
		return "disconnected", nil, nil, totalExp
	end

	if costOnly then
		if job then
			job.yards = yards
			if opts and opts.walkLevel ~= nil then
				job.walkChecked = true
			end
		end
		local ddx, ddy = gx - sx, gy - sy
		if fullRefine and (ddx * ddx + ddy * ddy) <= 1000000.0 then
			local _, exp4, refinedCost = refineMacroCorridor(st, m, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, seq, opts, true, job)
			totalExp = totalExp + exp4
			if not refinedCost then return "unreachable", nil, nil, totalExp end
			local cOut = refinedCost
			return "ok", cOut, cOut, totalExp
		end
		return "ok", cost, cost, totalExp
	end

	local points, exp4, refinedCost = refineMacroCorridor(st, m, sTile, sPoly, sx, sy, sz, gTile, gPoly, gx, gy, gz, seq, opts, fullRefine, job)
	totalExp = totalExp + exp4
	if not points then return "unreachable", nil, nil, totalExp end

	-- Enforce strict Safe policy when walkLevel ~= nil (matching Local.Find / Path.lua Safe.line).
	local wl = opts and opts.walkLevel
	if wl ~= nil then
		local dangerApi = Polestar and Polestar.Nav and Polestar.Nav.danger
		local blockedFn = (dangerApi and type(dangerApi.Blocked) == "function") and dangerApi.Blocked or nil
		local reportProf = (opts and (opts.report or opts.profile)) or (job and (job.report or job.profile))
		local Costs = ns.Costs
		reportProf = Costs and Costs.Profile(reportProf) or reportProf
		if blockedFn and reportProf then
			local map = st.map
			local function checkSeg(x1, y1, x2, y2)
				return blockedFn(map, x1, y1, x2, y2, reportProf)
			end
			local ok, why = Local.CheckSafeLine(points, { x = sx, y = sy }, { x = gx, y = gy }, checkSeg)
			if not ok then
				if job then
					job.blockedReason = why
					job.walkChecked = true
				end
				return "unsafe", nil, nil, totalExp
			end
		end
		if job then
			job.walkChecked = true
		end
	end
	return "ok", points, (refinedCost or cost), totalExp
end

-- Signature builder for ReuseMany matching.
local function dangerSig(danger)
	if type(danger) ~= "table" then
		return ""
	end
	local keys = {}
	for k, v in pairs(danger) do
		if type(k) == "number" and type(v) == "number" and v > 1 then
			keys[#keys + 1] = k
		end
	end
	if #keys == 0 then
		return ""
	end
	table.sort(keys)
	for i = 1, #keys do
		local k = keys[i]
		keys[i] = k .. "=" .. tostring(danger[k])
	end
	return table.concat(keys, ",")
end

-- Lazily snap & attach unsettled targets in macro cell `ckey` during FindMany.
-- Extracted as a top-level helper so Macro.FindMany stays well below Lua 5.1's 30-upvalue budget.
local function prepareManyChunk(fc, ckey, tx, ty)
	local targetAttached = fc.targetAttached
	if targetAttached[ckey] ~= nil then
		return targetAttached[ckey]
	end
	local idxs = fc.chunkTargets[ckey]
	if not idxs then
		targetAttached[ckey] = false
		return false
	end
	local st, m, span = fc.st, fc.m, fc.span
	local costs, targets, attOpts = fc.costs, fc.targets, fc.attOpts
	local bestCost, bestYards = fc.bestTargetCost, fc.bestTargetYards
	local extraByPortal = fc.extraByPortal
	local mStamp, mG, mY, closedTag = fc.mStamp, fc.mG, fc.mY, fc.closedTag
	local portals = collectCellPortals(st, m, tx, ty, false)
	local byPortal = {}
	local hasLift, zSpread, stacked = cellSummary(st, m, ckey)
	local fast = fc.fastMacroAttach

	local function attachLocalTarget(ti, t, pList, dstMap, checkClosed, maxE, slack)
		checkpoint(0)
		local tt, tp, txW, tyW, tzW = Spatial.SnapPoly(st, t.x, t.y, t.z, t)
		if not tt then
			costs[ti] = false
			fc.unsettled = fc.unsettled - 1
			return false
		end
		attOpts.corridorBox = macroCellBox(span, tx, ty, 2)
		local savedNoLifts = attOpts.noLifts
		local tryNoLifts = fast and hasLift and not savedNoLifts
		if tryNoLifts then attOpts.noLifts = true end
		local tc, ty2, expT = Local.DijkstraTargets(st, tt, tp, txW, tyW, tzW, pList, attOpts, not fc.reverse, nil, maxE, nil, nil, slack)
		fc.totalExp = fc.totalExp + expT
		local gotAny = false
		for p = 1, #pList do
			local pid = pList[p].id
			if tc[pid] ~= nil then
				gotAny = true
				local pl = dstMap[pid]
				if not pl then pl = {}; dstMap[pid] = pl end
				local pn = #pl
				pl[pn + 1] = ti
				pl[pn + 2] = tc[pid]
				pl[pn + 3] = ty2[pid]
				if checkClosed and mStamp[pid] == closedTag then
					local tot = mG[pid] + tc[pid]
					if not bestCost[ti] or tot < bestCost[ti] then
						bestCost[ti] = tot
						bestYards[ti] = mY[pid] + ty2[pid]
						if tot < fc.minPending then fc.minPending = tot end
					end
				end
			end
		end
		attOpts.noLifts = savedNoLifts
		if not gotAny and tryNoLifts then
			local tc1, ty1, expT1 = Local.DijkstraTargets(st, tt, tp, txW, tyW, tzW, pList, attOpts, not fc.reverse, nil, maxE, nil, nil, slack)
			fc.totalExp = fc.totalExp + expT1
			for p = 1, #pList do
				local pid = pList[p].id
				if tc1[pid] ~= nil then
					gotAny = true
					local pl = dstMap[pid]
					if not pl then pl = {}; dstMap[pid] = pl end
					local pn = #pl
					pl[pn + 1] = ti
					pl[pn + 2] = tc1[pid]
					pl[pn + 3] = ty1[pid]
					if checkClosed and mStamp[pid] == closedTag then
						local tot = mG[pid] + tc1[pid]
						if not bestCost[ti] or tot < bestCost[ti] then
							bestCost[ti] = tot
							bestYards[ti] = mY[pid] + ty1[pid]
							if tot < fc.minPending then fc.minPending = tot end
						end
					end
				end
			end
		end
		if not gotAny and not checkClosed then
			local pW = collectCellPortals(st, m, tx, ty, true)
			attOpts.corridorBox = macroCellBox(span, tx, ty, span + 2)
			tt = TileStore.GetTile(st, tt.tx, tt.ty) or tt
			local tc2, ty2b, expT2 = Local.DijkstraTargets(st, tt, tp, txW, tyW, tzW, pW, attOpts, not fc.reverse, nil, fast and 4000 or 18000, nil, nil, fast and 150 or 4000)
			attOpts.corridorBox = macroCellBox(span, tx, ty, 2)
			fc.totalExp = fc.totalExp + expT2
			for p = 1, #pW do
				local pid = pW[p].id
				if tc2[pid] ~= nil then
					local pl = extraByPortal[pid]
					if not pl then pl = {}; extraByPortal[pid] = pl end
					local pn = #pl
					pl[pn + 1] = ti
					pl[pn + 2] = tc2[pid]
					pl[pn + 3] = ty2b[pid]
					if mStamp[pid] == closedTag then
						local tot = mG[pid] + tc2[pid]
						if not bestCost[ti] or tot < bestCost[ti] then
							bestCost[ti] = tot
							bestYards[ti] = mY[pid] + ty2b[pid]
							if tot < fc.minPending then fc.minPending = tot end
						end
					end
				end
			end
		end
		return true
	end

	if fast and not hasLift then
		local wide = false
		if #portals == 0 then
			portals = collectCellPortals(st, m, tx, ty, true)
			wide = true
		end
		local dstMap = wide and extraByPortal or byPortal
		local approxMult = fc.approxMult
		for k = 1, #idxs do
			local ti = idxs[k]
			if costs[ti] == nil then
				local t = targets[ti]
				local tz = t.z
				local matchedTol = nil
				if tz ~= nil then
					local tol = zSpread > 20.0 and 25.0 or 35.0
					for p = 1, #portals do
						if abs(portals[p].z - tz) <= tol then
							matchedTol = tol
							break
						end
					end
				end
				if zSpread > 20.0 and tz ~= nil and matchedTol == nil then
					attachLocalTarget(ti, t, portals, dstMap, wide, 2000, 120)
				else
					for p = 1, #portals do
						local pr = portals[p]
						if (not matchedTol) or abs(pr.z - tz) <= matchedTol then
							local dx, dy = pr.x - t.x, pr.y - t.y
							local d = sqrt(dx * dx + dy * dy)
							local ac = d * approxMult
							local pid = pr.id
							local pl = dstMap[pid]
							if not pl then pl = {}; dstMap[pid] = pl end
							local pn = #pl
							pl[pn + 1] = ti
							pl[pn + 2] = ac
							pl[pn + 3] = d
							if wide and mStamp[pid] == closedTag then
								local tot = mG[pid] + ac
								if not bestCost[ti] or tot < bestCost[ti] then
									bestCost[ti] = tot
									bestYards[ti] = mY[pid] + d
									if tot < fc.minPending then fc.minPending = tot end
								end
							end
						end
					end
				end
			end
		end
		targetAttached[ckey] = byPortal
		return byPortal
	end

	local attMaxExp = fast and 4000 or 6000
	local attSlack = fast and 150 or 3000
	for k = 1, #idxs do
		local ti = idxs[k]
		if costs[ti] == nil then
			attachLocalTarget(ti, targets[ti], portals, byPortal, false, attMaxExp, attSlack)
		end
	end
	targetAttached[ckey] = byPortal
	return byPortal
end

-- Single-source forward & reverse FindMany with lazy target attachment, ceiling pruning,
-- progress streaming, and retained Dijkstra tree for ReuseMany.
function Macro.FindMany(st, from, targets, opts, reverse, progress, job)
	local P = ns.Path
	if P then
		P.treesMade = (P.treesMade or 0) + 1
	end

	local nTargets = #targets
	local costs = (job and job.costs) or {}
	local yards = (job and job.yards) or {}
	local floors = (job and job.floors) or {}
	if job then
		job.costs = costs
		job.yards = yards
		job.floors = floors
		job.radius = 0
		job.revision = job.revision or 0
	end

	-- Strict safety policy pre-check (walkLevel ~= nil): if source is inside a blocked area,
	-- no landing reaches it safely (leave costs unpriced and mark job.dry / job.unjoined).
	local blockedFn, reportProf, policyCheck = nil, nil, nil
	local keepUnjoined = (type(opts) == "table" and opts.walkLevel ~= nil and from.z == nil and nTargets > 1)
	if type(opts) == "table" and opts.walkLevel ~= nil then
		local dangerApi = Polestar and Polestar.Nav and Polestar.Nav.danger
		local Costs = ns.Costs
		reportProf = opts.report or opts.profile or (job and (job.report or job.profile))
		reportProf = Costs and Costs.Profile(reportProf) or reportProf
		if dangerApi and type(dangerApi.Blocked) == "function" and reportProf then
			blockedFn = dangerApi.Blocked
			local map = st.map
			policyCheck = function(x1, y1, x2, y2)
				return blockedFn(map, x1, y1, x2, y2, reportProf)
			end
			local why = blockedFn(map, from.x, from.y, from.x, from.y, reportProf)
			if why then
				if job then
					job.blockedReason = why
					job.walkChecked = true
					job.dry = true
					job.unjoined = true
					job.revision = (job.revision or 0) + 1
				end
				return costs, nil, 0, yards, floors
			end
		end
	end

	local sTile, sPoly, sx, sy, sz = Spatial.SnapPoly(st, from.x, from.y, from.z, from)
	if not sTile then
		if keepUnjoined then
			if job then
				job.walkChecked = true
				job.dry = true
				job.unjoined = true
				job.revision = (job.revision or 0) + 1
			end
			return costs, nil, 0, yards, floors
		end
		for i = 1, nTargets do
			if costs[i] == nil then costs[i] = false end
		end
		return costs, "offmesh", 0, yards, floors
	end

	local totalExp = 0
	local unsettled = 0
	local directTargets = {}
	for i = 1, nTargets do
		local t = targets[i]
		local price, distance, expanded
		if ns.doorways and ns.doorways[st.map] and ns.Nav3DBackend and not t.known then
			price, distance, expanded = ns.Nav3DBackend.DoorPrice(st.map, reverse and t or from, reverse and from or t, opts)
		end
		if price ~= nil then
			costs[i], yards[i] = price, distance
			totalExp = totalExp + (expanded or 0)
		elseif type(t.known) == "number" then
			costs[i] = t.known
			yards[i] = type(t.knownYards) == "number" and t.knownYards or t.known
		elseif blockedFn and blockedFn(st.map, t.x, t.y, t.x, t.y, reportProf) then
			costs[i] = false
		else
			unsettled = unsettled + 1
		end
	end

	if unsettled == 0 then
		return costs, nil, totalExp, yards, floors
	end

	local useMacro = Macro.Get(st) ~= nil and not (P and P.direct == true)
	local fastMacroAttach = useMacro and nTargets > 6 and policyCheck == nil and not (P and P.exactMany == true)
	local localMaxDist = fastMacroAttach and MANY_LOCAL_MAX or LOCAL_DIRECT_MAX
	local ftx, fty = sTile.tx, sTile.ty
	local fck = TileStore.ChunkKeyOf(ftx, fty)

	-- Identify local targets (all targets when no macro graph or Path.direct, else same chunk / <= localMaxDist).
	local localIndices = {}
	for i = 1, nTargets do
		if costs[i] == nil then
			local t = targets[i]
			local dx, dy = t.x - sx, t.y - sy
			local d = sqrt(dx * dx + dy * dy)
			local ttx, tty = TileStore.WorldToTile(st, t.x, t.y)
			local tck = TileStore.ChunkKeyOf(ttx, tty)
			if (not useMacro) or (tck == fck) or (d <= localMaxDist) then
				local tt, tp, tx, ty, tz = Spatial.SnapPoly(st, t.x, t.y, t.z, t)
				if tt then
					directTargets[#directTargets + 1] = {
						id = i,
						tx = tt.tx,
						ty = tt.ty,
						tileKey = tt.key,
						poly = tp,
						x = tx,
						y = ty,
						z = tz,
					}
					localIndices[i] = directTargets[#directTargets]
				elseif not useMacro then
					costs[i] = false
					unsettled = unsettled - 1
				end
			end
		end
	end

	-- Step 1: Run local A* (for small batches) or local Dijkstra (for large batches) on local targets.
	if #directTargets > 0 then
		if useMacro and #directTargets <= 4 then
			local dirOpts = makeSubOpts(opts)
			dirOpts.escalateExp = Local.LOCAL_ESCALATE_EXP
			for i = 1, #directTargets do
				local dt = directTargets[i]
				local idx = dt.id
				local dtTile = TileStore.GetTile(st, dt.tx, dt.ty)
				local srcTile = TileStore.GetTile(st, ftx, fty)
				local stA, cA, yA, expA
				if dtTile and srcTile then
					if reverse then
						stA, cA, yA, _, _, expA = Local.Search(st, dtTile, dt.poly, dt.x, dt.y, dt.z, srcTile, sPoly, sx, sy, sz, dirOpts, policyCheck)
					else
						stA, cA, yA, _, _, expA = Local.Search(st, srcTile, sPoly, sx, sy, sz, dtTile, dt.poly, dt.x, dt.y, dt.z, dirOpts, policyCheck)
					end
					Scratch.UnpinTiles(Scratch.Acquire())
					totalExp = totalExp + (expA or 0)
				end
				if stA == "escalate" then
					local dT = TileStore.GetTile(st, dt.tx, dt.ty)
					local sT = TileStore.GetTile(st, ftx, fty)
					if dT and sT then
						local mJob = {}
						local mSt, _, mC, mExp = Macro.Find(st,
							reverse and dT or sT, reverse and dt.poly or sPoly,
							reverse and dt.x or sx, reverse and dt.y or sy, reverse and dt.z or sz,
							reverse and sT or dT, reverse and sPoly or dt.poly,
							reverse and sx or dt.x, reverse and sy or dt.y, reverse and sz or dt.z,
							opts, true, true, mJob)
						totalExp = totalExp + (mExp or 0)
						if mSt == "ok" and type(mC) == "number" then
							local mY = (type(mJob.yards) == "number" and mJob.yards > 0) and mJob.yards or mC
							stA, cA, yA = "ok", mC, mY
						elseif mSt == "unsafe" then
							stA = "unsafe"
						end
					end
				end
				if stA == "unsafe" then
					costs[idx] = false
					unsettled = unsettled - 1
				elseif stA == "ok" and cA ~= nil then
					costs[idx] = cA
					yards[idx] = yA
					unsettled = unsettled - 1
					if job then
						job.revision = (job.revision or 0) + 1
						if job.job and job.job ~= job then
							job.job.costs[idx] = costs[idx]
							job.job.yards[idx] = yards[idx]
							job.job.revision = job.revision
							job.job.valid = true
						end
					end
					if progress and not (job and job.job and job.job._nav3d) then
						progress(idx, costs[idx], yards[idx], job)
					end
				end
			end
		else
			local maxExpLocal = (not useMacro) and ((P and P.manyCap) or 1000000) or 4000
			local lc, ly, expL = Local.DijkstraTargets(st, sTile, sPoly, sx, sy, sz, directTargets, opts, reverse, nil, maxExpLocal)
			totalExp = totalExp + expL

			local refOpts = makeSubOpts(opts)
			refOpts.escalateExp = nil
			refOpts.maxExp = 8000
			local refBox = { minTx = 0, maxTx = 0, minTy = 0, maxTy = 0 }
			refOpts.corridorBox = refBox

			for i = 1, #directTargets do
				local dt = directTargets[i]
				local idx = dt.id
				if lc[idx] ~= nil then
					local stA, cA, yA, expA
					if not fastMacroAttach and (lc[idx] <= 1200 or policyCheck ~= nil) then
						local dtTile = TileStore.GetTile(st, dt.tx, dt.ty)
						local srcTile = TileStore.GetTile(st, ftx, fty)
						if dtTile and srcTile then
							refBox.minTx = min(ftx, dt.tx) - 4
							refBox.maxTx = max(ftx, dt.tx) + 4
							refBox.minTy = min(fty, dt.ty) - 4
							refBox.maxTy = max(fty, dt.ty) + 4
							if reverse then
								stA, cA, yA, _, _, expA = Local.Search(st, dtTile, dt.poly, dt.x, dt.y, dt.z, srcTile, sPoly, sx, sy, sz, refOpts, policyCheck)
							else
								stA, cA, yA, _, _, expA = Local.Search(st, srcTile, sPoly, sx, sy, sz, dtTile, dt.poly, dt.x, dt.y, dt.z, refOpts, policyCheck)
							end
							Scratch.UnpinTiles(Scratch.Acquire())
							totalExp = totalExp + (expA or 0)
						end
					end
					if stA == "unsafe" then
						costs[idx] = false
					elseif stA == "ok" and cA ~= nil then
						costs[idx] = cA
						yards[idx] = yA
					else
						costs[idx] = lc[idx]
						yards[idx] = ly[idx]
					end
					unsettled = unsettled - 1
					if job then
						job.revision = (job.revision or 0) + 1
						if job.job and job.job ~= job then
							job.job.costs[idx] = costs[idx]
							job.job.yards[idx] = yards[idx]
							job.job.revision = job.revision
							job.job.valid = true
						end
					end
					if progress and not (job and job.job and job.job._nav3d) then
						progress(idx, costs[idx], yards[idx], job)
					end
				elseif not useMacro then
					costs[idx] = false
					unsettled = unsettled - 1
				end
			end
		end
	end

	if unsettled == 0 or not useMacro then
		local gotNumeric = 0
		for i = 1, nTargets do
			if type(costs[i]) == "number" then gotNumeric = gotNumeric + 1 end
		end
		if keepUnjoined and gotNumeric == 0 then
			if job then
				job.walkChecked = true
				job.dry = true
				job.unjoined = true
				job.revision = (job.revision or 0) + 1
			end
			return costs, nil, totalExp, yards, floors
		end
		for i = 1, nTargets do
			if costs[i] == nil then costs[i] = false end
		end
		if job and opts and opts.walkLevel ~= nil then
			job.walkChecked = true
		end
		return costs, nil, totalExp, yards, floors
	end

	-- Step 2: Single-source Tier-2 Macro Dijkstra (forward via mEdges, reverse via mRevEdges).
	local m = Macro.Get(st)
	local span = m.macroSpan
	local a = Scratch.NewMacro(m.nNodes)
	local mW, mCtx = prepareMacroWeights(st, a, opts)
	local openTag = Scratch.ResetMacro(a, m.nNodes, false)
	local closedTag = openTag + 1
	local mStamp, mG, mY = a.mStampF, a.mGF, a.mYF

	local attOpts = makeSubOpts(opts)
	local startPortals = collectCellPortals(st, m, ftx, fty, false)
	local approxMult = mCtx.style == "roads" and 0.95 or (mCtx.style == "fastest" and 1.02 or 1.05)
	local sck = TileStore.MacroCellKeyOf(span, ftx, fty)
	local sHasLift, sZSpread = cellSummary(st, m, sck)
	local seeded = 0
	local startFastDone = false
	if fastMacroAttach and not sHasLift and #startPortals > 0 then
		local tol = sZSpread > 20.0 and 25.0 or 35.0
		local matchedTol = nil
		if sz ~= nil then
			for i = 1, #startPortals do
				if abs(startPortals[i].z - sz) <= tol then matchedTol = tol; break end
			end
		end
		if sZSpread <= 20.0 or matchedTol ~= nil then
			for i = 1, #startPortals do
				local pr = startPortals[i]
				if (not matchedTol) or abs(pr.z - sz) <= matchedTol then
					local dx, dy = pr.x - sx, pr.y - sy
					local d = sqrt(dx * dx + dy * dy)
					local ac = d * approxMult
					local id = pr.id
					mStamp[id] = openTag
					mG[id] = ac
					mY[id] = d
					Scratch.HeapPush(a, ac, id)
					seeded = seeded + 1
				end
			end
			startFastDone = seeded > 0
		end
	end
	if not startFastDone then
		attOpts.corridorBox = macroCellBox(span, ftx, fty, 2)
		sTile = TileStore.GetTile(st, ftx, fty) or sTile
		local savedStartNoLifts = attOpts.noLifts
		local tryStartNoLifts = fastMacroAttach and sHasLift and not savedStartNoLifts
		if tryStartNoLifts then attOpts.noLifts = true end
		local scMap, syMap, expAttach = Local.DijkstraTargets(st, sTile, sPoly, sx, sy, sz, startPortals, attOpts, reverse, nil, fastMacroAttach and 4000 or 6000, nil, nil, fastMacroAttach and 150 or 3000)
		attOpts.noLifts = savedStartNoLifts
		totalExp = totalExp + expAttach
		for i = 1, #startPortals do
			local id = startPortals[i].id
			if scMap[id] ~= nil then
				mStamp[id] = openTag
				mG[id] = scMap[id]
				mY[id] = syMap[id]
				Scratch.HeapPush(a, scMap[id], id)
				seeded = seeded + 1
			end
		end
		if seeded == 0 and tryStartNoLifts then
			local sc1, sy1, exp1 = Local.DijkstraTargets(st, sTile, sPoly, sx, sy, sz, startPortals, attOpts, reverse, nil, 4000, nil, nil, 150)
			totalExp = totalExp + exp1
			for i = 1, #startPortals do
				local id = startPortals[i].id
				if sc1[id] ~= nil then
					mStamp[id] = openTag
					mG[id] = sc1[id]
					mY[id] = sy1[id]
					Scratch.HeapPush(a, sc1[id], id)
					seeded = seeded + 1
				end
			end
		end
	end
	if seeded == 0 then
		startPortals = collectCellPortals(st, m, ftx, fty, true)
		attOpts.corridorBox = macroCellBox(span, ftx, fty, span + 2)
		sTile = TileStore.GetTile(st, ftx, fty) or sTile
		local sc2, sy2, expAttach2 = Local.DijkstraTargets(st, sTile, sPoly, sx, sy, sz, startPortals, attOpts, reverse, nil, 24000, nil, nil, 4000)
		totalExp = totalExp + expAttach2
		for i = 1, #startPortals do
			local id = startPortals[i].id
			if sc2[id] ~= nil then
				mStamp[id] = openTag
				mG[id] = sc2[id]
				mY[id] = sy2[id]
				Scratch.HeapPush(a, sc2[id], id)
			end
		end
	end

	-- Bucket unsettled targets by macroCellKey for lazy local attachment!
	local chunkTargets = {}
	local targetChunk = {}
	local targetAttached = {}
	local extraByPortal = {}
	local boundCap = huge
	for i = 1, nTargets do
		if costs[i] == nil then
			local t = targets[i]
			local ttx, tty = TileStore.WorldToTile(st, t.x, t.y)
			local tck = TileStore.MacroCellKeyOf(span, ttx, tty)
			targetChunk[i] = tck
			local bucket = chunkTargets[tck]
			if not bucket then
				bucket = {}
				chunkTargets[tck] = bucket
			end
			bucket[#bucket + 1] = i
		elseif targets[i].bound and type(costs[i]) == "number" and costs[i] < boundCap then
			boundCap = costs[i]
		end
	end

	-- Map each macro portal node to its macroCellKey lazily when popped.
	local blob, offRevOff, offRevEdges = m.blob, m.offRevOff, m.offRevEdges
	local useCeiling = (P == nil) or (P.manyCeiling ~= false)
	local manyCap = (P and P.manyCap) or 1000000
	local exp, ops = 0, 0
	local bestTargetCost = {}
	local bestTargetYards = {}
	local fc = {
		st = st, m = m, span = span, costs = costs, targets = targets, attOpts = attOpts,
		chunkTargets = chunkTargets, targetAttached = targetAttached, extraByPortal = extraByPortal,
		bestTargetCost = bestTargetCost, bestTargetYards = bestTargetYards,
		mStamp = mStamp, mG = mG, mY = mY, closedTag = closedTag,
		fastMacroAttach = fastMacroAttach, reverse = reverse, approxMult = approxMult,
		unsettled = unsettled, totalExp = totalExp, minPending = huge,
	}

	while a.hn > 0 and fc.unsettled > 0 do
		local u, uG = Scratch.HeapPop(a)
		if useCeiling and uG > boundCap then
			if job then job.radius = uG end
			if job then job.pruned = true end
			break
		end
		if mStamp[u] == openTag then
			mStamp[u] = closedTag
			exp = exp + 1
			ops = ops + 1
			if job then
				job.radius = uG
				if job.job and job.job ~= job then
					job.job.radius = uG
				end
			end
			if ops >= CHECK_CADENCE then
				checkpoint(ops)
				ops = 0
			end
			if fc.totalExp + exp > manyCap then
				if job then job.capped = true end
				break
			end

			-- Settle any target whose best candidate cost <= current Dijkstra radius uG!
			if fc.minPending <= uG then
				local nextMin = huge
				for ti, bc in pairs(bestTargetCost) do
					if bc <= uG then
						bestTargetCost[ti] = nil
						if costs[ti] == nil then
							costs[ti] = bc
							yards[ti] = bestTargetYards[ti]
							fc.unsettled = fc.unsettled - 1
							if targets[ti].bound and bc < boundCap then
								boundCap = bc
							end
							if job then
								job.revision = (job.revision or 0) + 1
								if job.job and job.job ~= job then
									job.job.costs[ti] = bc
									job.job.yards[ti] = yards[ti]
									job.job.revision = job.revision
									job.job.valid = true
								end
							end
							if progress and not (job and job.job and job.job._nav3d) then
								progress(ti, bc, yards[ti], job)
							end
						end
					elseif bc < nextMin then
						nextMin = bc
					end
				end
				fc.minPending = nextMin
			end

			local eOff, outDeg, uFlags, uZone, utx, uty = nodeMeta(m, u)
			local uck = TileStore.MacroCellKeyOf(span, utx, uty)
			if chunkTargets[uck] then
				local byPortal = prepareManyChunk(fc, uck, utx, uty)
				local pl = byPortal and byPortal[u]
				if pl then
					local uY = mY[u]
					for j = 1, #pl, 3 do
						local ti, ac, ay = pl[j], pl[j + 1], pl[j + 2]
						if costs[ti] == nil then
							local tot = uG + ac
							if not bestTargetCost[ti] or tot < bestTargetCost[ti] then
								bestTargetCost[ti] = tot
								bestTargetYards[ti] = uY + ay
								if tot < fc.minPending then fc.minPending = tot end
							end
						end
					end
				end
			end
			local exPl = extraByPortal[u]
			if exPl then
				local uY = mY[u]
				for j = 1, #exPl, 3 do
					local ti, ac, ay = exPl[j], exPl[j + 1], exPl[j + 2]
					if costs[ti] == nil then
						local tot = uG + ac
						if not bestTargetCost[ti] or tot < bestTargetCost[ti] then
							bestTargetCost[ti] = tot
							bestTargetYards[ti] = uY + ay
							if tot < fc.minPending then fc.minPending = tot end
						end
					end
				end
			end

			-- Expand forward (mEdges) or reverse (mRevEdges reading exact forward Pareto edge!).
			local uY = mY[u]
			if not reverse then
				local pos = eOff
				for _ = 1, outDeg do
					local v, eCost, eYards, nextPos = priceEdge(st, m, mCtx, pos, uZone, uFlags, mW, u)
					pos = nextPos
					if eCost then
						local ng = uG + eCost
						local vs = mStamp[v]
						if (vs ~= openTag and vs ~= closedTag) or ng < mG[v] - 1e-6 then
							mStamp[v] = openTag
							mG[v] = ng
							mY[v] = uY + eYards
							Scratch.HeapPush(a, ng, v)
						end
					end
				end
			else
				local rStart = readU32(blob, offRevOff + (u - 1) * 4 + 1)
				local rEnd = readU32(blob, offRevOff + u * 4 + 1)
				for rk = rStart, rEnd - 1 do
					local ro = offRevEdges + rk * 6 + 1
					local src = readU16(blob, ro)
					local fwdOff = readU32(blob, ro + 2)
					local _, _, sFlags, sZone = nodeMeta(m, src)
					local _, eCost, eYards = priceEdge(st, m, mCtx, fwdOff, sZone, sFlags, mW, src)
					if eCost then
						local ng = uG + eCost
						local ss = mStamp[src]
						if (ss ~= openTag and ss ~= closedTag) or ng < mG[src] - 1e-6 then
							mStamp[src] = openTag
							mG[src] = ng
							mY[src] = uY + eYards
							Scratch.HeapPush(a, ng, src)
						end
					end
				end
			end
		end
	end

	addExpansions(ops)

	-- Flush any remaining discovered target costs and record lower bounds in floors[].
	local finalRadius = job and job.radius or 0
	for i = 1, nTargets do
		-- A discovered candidate is only an upper bound until settled.
		-- An early stop cannot publish it as an exact price.
		if costs[i] == nil and bestTargetCost[i] ~= nil
			and (not job or not (job.pruned or job.capped) or bestTargetCost[i] <= finalRadius) then
			costs[i] = bestTargetCost[i]
			yards[i] = bestTargetYards[i]
			if job and job.job and job.job ~= job then
				job.job.costs[i] = costs[i]
				job.job.yards[i] = yards[i]
				job.job.valid = true
			end
			if progress and not (job and job.job and job.job._nav3d) then
				progress(i, costs[i], yards[i], job)
			end
		end
	end
	local gotNumeric = 0
	for i = 1, nTargets do
		if type(costs[i]) == "number" then gotNumeric = gotNumeric + 1 end
	end
	local isDryUnjoined = keepUnjoined and gotNumeric == 0 and not (job and (job.pruned or job.capped))
	for i = 1, nTargets do
		if costs[i] == nil then
			local lb = Macro.LowerBound(st, reverse and targets[i] or from, reverse and from or targets[i], mCtx.style)
			floors[i] = max(finalRadius, lb)
			if not isDryUnjoined and not (job and (job.pruned or job.capped)) then
				costs[i] = false
			end
		end
	end
	if isDryUnjoined and job then
		job.dry = true
		job.unjoined = true
		job.revision = (job.revision or 0) + 1
	end

	totalExp = fc.totalExp + exp
	if job then
		if opts and opts.walkLevel ~= nil then
			job.walkChecked = true
		end
		local tOpts = type(opts) == "table" and opts or nil
		local styleName = Local.ResolveStyle(tOpts and tOpts.style)
		local Costs = ns.Costs
		local prof = tOpts and tOpts.profile or nil
		prof = Costs and Costs.Profile(prof) or prof
		job._manyState = {
			st = st,
			m = m,
			arena = a,
			closedTag = closedTag,
			map = st.map,
			fx = from.x,
			fy = from.y,
			fz = from.z,
			profile = prof,
			style = styleName,
			dangerSig = dangerSig(tOpts and tOpts.danger),
			walkLevel = tOpts and tOpts.walkLevel or nil,
			swimFactor = tOpts and tOpts.swimFactor or nil,
			reverse = reverse and true or false,
			opts = opts,
		}
	else
		Scratch.Spare(a)
	end

	return costs, nil, totalExp, yards, floors
end

-- Check whether a retained FindMany job matches the requested query parameters (#1728 reuse).
function Macro.ReuseMany(job, point, profile, style, danger, walkLevel, swimFactor)
	local ms = job and job._manyState
	if not ms or not point then
		return false
	end
	if point.map ~= nil and ms.map ~= nil and point.map ~= ms.map then
		return false
	end
	local dx, dy = (point.x or 0) - ms.fx, (point.y or 0) - ms.fy
	if dx * dx + dy * dy > 1.0 then
		return false
	end
	if (point.z ~= nil) ~= (ms.fz ~= nil) then
		return false
	end
	if point.z and ms.fz and abs(point.z - ms.fz) > 2.5 then
		return false
	end
	local Costs = ns.Costs
	local prof = Costs and Costs.Profile(profile) or profile
	local styleName = Local.ResolveStyle(style)
	if prof ~= ms.profile or styleName ~= ms.style then
		return false
	end
	if walkLevel ~= ms.walkLevel then
		return false
	end
	if (swimFactor ~= nil) ~= (ms.swimFactor ~= nil) then
		return false
	end
	if swimFactor ~= nil and ms.swimFactor ~= nil and abs(swimFactor - ms.swimFactor) > 1e-3 then
		return false
	end
	if dangerSig(danger) ~= ms.dangerSig then
		return false
	end
	return true
end

-- Release retained Dijkstra arena from a completed FindMany job.
function Macro.ReleaseMany(job)
	local ms = job and job._manyState
	if ms then
		if ms.arena then
			Scratch.Spare(ms.arena)
		end
		job._manyState = nil
	end
end
