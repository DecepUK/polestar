-- Polestar_Nav/Nav3D/Scratch.lua
-- Reusable zero-allocation scratchpad arenas for 3D navmesh routing, funneling, and floor tracking.
-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later (LICENSE).

local _, ns = ...

local floor = math.floor

local INITIAL_SLOTS = 4096
local GROW_CHUNK = 4096
local MAX_SLOTS = 262144
local INITIAL_HEAP = 1024
local INITIAL_PORTALS = 256
local HMM_MAX = 8
local MINI_BFS_CAP = 256

local Scratch = {}
ns.Nav3DScratch = Scratch

local activeArena = nil
local spareArena = nil
local NO_ACTIVE = {}

local function prefill(t, fromIdx, toIdx, val)
	local P = ns.Path
	local cp = (toIdx - fromIdx >= 2048) and P and P.Checkpoint and coroutine and coroutine.running and coroutine.running() and P.Checkpoint or nil
	if cp then
		local n = 0
		for i = fromIdx, toIdx do
			t[i] = val
			n = n + 1
			if n >= 2048 then
				n = 0
				cp()
			end
		end
	else
		for i = fromIdx, toIdx do
			t[i] = val
		end
	end
end

local function newArena()
	local a = {
		_nav3d = true,
		-- Dense tile-slot polygon arena
		cap = INITIAL_SLOTS,
		used = 0,
		gen = 2,
		stamp = {},
		gScore = {},
		yScore = {},
		parent = {},
		ex = {},
		ey = {},
		ez = {},
		-- Tile -> sequential index mapping (generation-stamped)
		tileSeq = {},
		tileSeqGen = {},
		seqTile = {},
		seqBase = {},
		seqCount = 0,
		-- Primary binary min-heap (parallel arrays)
		hk = {},
		hv = {},
		hn = 0,
		-- Secondary binary min-heap (for bidirectional Macro ALT)
		hk2 = {},
		hv2 = {},
		hn2 = 0,
		-- Macro graph search arena (lazily allocated on first macro query)
		mCap = 0,
		mBidir = false,
		mGen = 2,
		mStampF = {},
		mGF = {},
		mYF = {},
		mParF = {},
		mStampR = {},
		mGR = {},
		mYR = {},
		mParR = {},
		-- Reusable 8-class weight vector for Pareto macro pricing
		mW = { [0] = 1, 1, 1, 1, 1, 1, 1, 1 },
		-- Preallocated funnel corridor arrays
		pCap = INITIAL_PORTALS,
		pLx = {},
		pLy = {},
		pLz = {},
		pRx = {},
		pRy = {},
		pRz = {},
		pPoly = {},
		pTile = {},
		pAttr = {},
		pW = {},
		pLink = {},
		pWallL = {},
		pWallR = {},
		pRunStart = {},
		pRunEnd = {},
		pRunW = {},
		-- Corridor traceback scratch (polygon sequence before reversal)
		tbTile = {},
		tbPoly = {},
		tbLink = {},
		-- 8-state double-buffered Log-Viterbi HMM scratch
		hmm = {
			pCur = {},
			tCur = {},
			zCur = {},
			vCur = {},
			pPrv = {},
			tPrv = {},
			zPrv = {},
			vPrv = {},
			nPrv = 0,
			-- Candidate buffer populated by Spatial before hmmStep
			cPoly = {},
			cTile = {},
			cZ = {},
			cDxy = {},
			cAttr = {},
			cArea = {},
			cCount = 0,
		},
		-- Small zero-alloc BFS buffer (used by HMM transitions & safety predicates)
		bfsGen = 1,
		bfsVis = {},
		bfsTile = {},
		bfsPoly = {},
		bfsDist = {},
		bfsHops = {},
		-- Scratch vertex cache for point-in-poly / raycast (up to 8 verts)
		vx = { 0, 0, 0, 0, 0, 0, 0, 0 },
		vy = { 0, 0, 0, 0, 0, 0, 0, 0 },
		vz = { 0, 0, 0, 0, 0, 0, 0, 0 },
		-- Reusable query output buffers for internal callers
		tmpZ = {},
		tmpAreas = {},
		-- Per-arena coroutine-isolated search contexts (0 allocs per search, safe across yields)
		ctx = {},
		mCtx = {},
		altAct = {
			n = 0,
			sF = {}, sT = {},
			dtF = {}, dtT = {},
			dsF = {}, dsT = {},
			score = {}, idx = {},
		},
		snellIdx = {},
		snellX = {},
		snellY = {},
		snellZ = {},
		snellW1 = {},
		snellW2 = {},
	}
	prefill(a.stamp, 1, INITIAL_SLOTS, 0)
	prefill(a.gScore, 1, INITIAL_SLOTS, 0)
	prefill(a.yScore, 1, INITIAL_SLOTS, 0)
	prefill(a.parent, 1, INITIAL_SLOTS, 0)
	prefill(a.ex, 1, INITIAL_SLOTS, 0)
	prefill(a.ey, 1, INITIAL_SLOTS, 0)
	prefill(a.ez, 1, INITIAL_SLOTS, 0)
	prefill(a.hk, 1, INITIAL_HEAP, 0)
	prefill(a.hv, 1, INITIAL_HEAP, 0)
	prefill(a.hk2, 1, 512, 0)
	prefill(a.hv2, 1, 512, 0)
	prefill(a.pLx, 1, INITIAL_PORTALS, 0)
	prefill(a.pLy, 1, INITIAL_PORTALS, 0)
	prefill(a.pLz, 1, INITIAL_PORTALS, 0)
	prefill(a.pRx, 1, INITIAL_PORTALS, 0)
	prefill(a.pRy, 1, INITIAL_PORTALS, 0)
	prefill(a.pRz, 1, INITIAL_PORTALS, 0)
	prefill(a.pPoly, 1, INITIAL_PORTALS, 0)
	prefill(a.pAttr, 1, INITIAL_PORTALS, 0)
	prefill(a.pW, 1, INITIAL_PORTALS, 0)
	prefill(a.pLink, 1, INITIAL_PORTALS, 0)
	prefill(a.pWallL, 1, INITIAL_PORTALS, false)
	prefill(a.pWallR, 1, INITIAL_PORTALS, false)
	prefill(a.tbPoly, 1, INITIAL_PORTALS, 0)
	prefill(a.tbLink, 1, INITIAL_PORTALS, 0)
	prefill(a.tbTile, 1, INITIAL_PORTALS, false)
	prefill(a.pTile, 1, INITIAL_PORTALS, false)
	prefill(a.seqTile, 1, 128, false)
	prefill(a.seqBase, 1, 128, 0)
	prefill(a.bfsTile, 1, MINI_BFS_CAP, false)
	local h = a.hmm
	prefill(h.pCur, 1, HMM_MAX, 0)
	prefill(h.zCur, 1, HMM_MAX, 0)
	prefill(h.vCur, 1, HMM_MAX, 0)
	prefill(h.pPrv, 1, HMM_MAX, 0)
	prefill(h.zPrv, 1, HMM_MAX, 0)
	prefill(h.vPrv, 1, HMM_MAX, 0)
	prefill(h.cPoly, 1, HMM_MAX, 0)
	prefill(h.cZ, 1, HMM_MAX, 0)
	prefill(h.cDxy, 1, HMM_MAX, 0)
	prefill(h.cAttr, 1, HMM_MAX, 0)
	prefill(h.cArea, 1, HMM_MAX, 0)
	prefill(a.bfsPoly, 1, MINI_BFS_CAP, 0)
	prefill(a.bfsDist, 1, MINI_BFS_CAP, 0)
	prefill(a.bfsHops, 1, MINI_BFS_CAP, 0)
	return a
end

-- Acquire the active arena (creates once, reuses spare cleanly with zero allocations).
function Scratch.Acquire()
	if activeArena then
		return activeArena
	end
	if spareArena then
		activeArena = spareArena
		spareArena = nil
		return activeArena
	end
	activeArena = newArena()
	return activeArena
end

-- Swap active arena for PathJobs coroutine slicing (returns previous active or sentinel).
function Scratch.Swap(saved)
	local prev = activeArena or NO_ACTIVE
	if saved == NO_ACTIVE then
		activeArena = nil
	elseif saved ~= nil then
		activeArena = saved
	elseif spareArena then
		activeArena = spareArena
		spareArena = nil
	else
		activeArena = newArena()
	end
	return prev
end

-- Create a standalone arena for retained concurrent searches.
function Scratch.New()
	if spareArena then
		local a = spareArena
		spareArena = nil
		return a
	end
	return newArena()
end

-- Lightweight macro-only Dijkstra arena for FindMany (avoids cloning full local/funnel/HMM tables).
function Scratch.NewMacro(nNodes)
	local cap = nNodes or 0
	local a = {
		_nav3d = true,
		isMacroOnly = true,
		mCap = cap,
		mBidir = false,
		mGen = 2,
		mStampF = {},
		mGF = {},
		mYF = {},
		mW = { [0] = 1, 1, 1, 1, 1, 1, 1, 1 },
		mCtx = {},
		hk = {},
		hv = {},
		hn = 0,
	}
	if cap > 0 then
		prefill(a.mStampF, 1, cap, 0)
		prefill(a.mGF, 1, cap, 0)
		prefill(a.mYF, 1, cap, 0)
	end
	prefill(a.hk, 1, 512, 0)
	prefill(a.hv, 1, 512, 0)
	return a
end

-- Keep or drop the spare arena (matches ns.PathSearch.Spare lifecycle).
function Scratch.Spare(keep)
	if keep == nil then
		if activeArena then Scratch.UnpinTiles(activeArena) end
		if spareArena then Scratch.UnpinTiles(spareArena) end
		spareArena = nil
		activeArena = nil
		return
	end
	if keep == NO_ACTIVE or keep.isMacroOnly then
		return
	end
	Scratch.UnpinTiles(keep)
	if keep == activeArena then
		activeArena = nil
	end
	spareArena = keep
end

-- Release all scratch arenas immediately (Idle / ClearCaches).
function Scratch.Release()
	if activeArena then
		Scratch.UnpinTiles(activeArena)
		activeArena.used = 0
		activeArena.hn = 0
		activeArena.hn2 = 0
	end
	if spareArena then
		Scratch.UnpinTiles(spareArena)
	end
	activeArena = nil
	spareArena = nil
end

-- Grow the dense polygon slot arena cleanly in GROW_CHUNK increments if needed.
function Scratch.EnsureSlots(a, needed)
	local cap = a.cap
	if needed <= cap then
		return true
	end
	local newCap = cap
	while newCap < needed do
		newCap = newCap + GROW_CHUNK
	end
	if newCap > MAX_SLOTS then
		return false
	end
	prefill(a.stamp, cap + 1, newCap, 0)
	prefill(a.gScore, cap + 1, newCap, 0)
	prefill(a.yScore, cap + 1, newCap, 0)
	prefill(a.parent, cap + 1, newCap, 0)
	prefill(a.ex, cap + 1, newCap, 0)
	prefill(a.ey, cap + 1, newCap, 0)
	prefill(a.ez, cap + 1, newCap, 0)
	a.cap = newCap
	return true
end

-- Grow the macro node arena lazily in 1024-node increments.
function Scratch.EnsureMacro(a, nNodes, bidir)
	local cap = a.mCap
	if nNodes > cap then
		local newCap = cap
		while newCap < nNodes do
			newCap = newCap + 1024
		end
		prefill(a.mStampF, cap + 1, newCap, 0)
		prefill(a.mGF, cap + 1, newCap, 0)
		prefill(a.mYF, cap + 1, newCap, 0)
		if a.mParF then
			prefill(a.mParF, cap + 1, newCap, 0)
		end
		if a.mBidir then
			prefill(a.mStampR, cap + 1, newCap, 0)
			prefill(a.mGR, cap + 1, newCap, 0)
			prefill(a.mYR, cap + 1, newCap, 0)
			prefill(a.mParR, cap + 1, newCap, 0)
		end
		a.mCap = newCap
		cap = newCap
	end
	if bidir and not a.mBidir and a.mStampR then
		prefill(a.mStampR, 1, cap, 0)
		prefill(a.mGR, 1, cap, 0)
		prefill(a.mYR, 1, cap, 0)
		prefill(a.mParR, 1, cap, 0)
		a.mBidir = true
	end
end

-- Reset dense polygon search arena in O(1) via generation bump (+2: gen=open, gen+1=closed).
function Scratch.ResetSearch(a)
	local gen = a.gen + 2
	if gen > 4503599627370490 then -- near 2^52
		gen = 2
		prefill(a.stamp, 1, a.cap, 0)
		local tg = a.tileSeqGen
		for k in pairs(tg) do
			tg[k] = 0
		end
	end
	a.gen = gen
	a.used = 0
	a.hn = 0
	-- Unpin and clear any leftover seqTile references so pins never leak (use false to avoid hash rehash).
	local seqTile = a.seqTile
	for i = 1, a.seqCount do
		local t = seqTile[i]
		if t then
			local p = (t.pin or 1) - 1
			t.pin = p > 0 and p or 0
			seqTile[i] = false
		end
	end
	a.seqCount = 0
	return gen
end

-- Unpin all tiles bound to the arena during a search.
function Scratch.UnpinTiles(a)
	local seqTile = a.seqTile
	for i = 1, a.seqCount do
		local t = seqTile[i]
		if t then
			local p = (t.pin or 1) - 1
			t.pin = p > 0 and p or 0
			seqTile[i] = false
		end
	end
	a.seqCount = 0
end

-- Map a resident tile into the current search's virtual dense slot space (O(1), 0 alloc).
-- Pins tile for the lifetime of the search until UnpinTiles(a).
function Scratch.BindTile(a, tile)
	local key = tile.key
	local gen = a.gen
	if a.tileSeqGen[key] == gen then
		return a.tileSeq[key]
	end
	local base = a.used
	local needed = base + tile.np
	if needed > a.cap then
		if not Scratch.EnsureSlots(a, needed) then
			return nil
		end
	end
	local seq = a.seqCount + 1
	if seq >= 4096 then
		return nil
	end
	a.seqCount = seq
	a.tileSeqGen[key] = gen
	a.tileSeq[key] = seq
	a.seqTile[seq] = tile
	a.seqBase[seq] = base
	a.used = needed
	tile.pin = (tile.pin or 0) + 1
	return seq
end

-- Reset macro graph search arena in O(1) via generation bump.
function Scratch.ResetMacro(a, nNodes, bidir)
	local needBidir = (bidir ~= false) and not a.isMacroOnly
	if nNodes and (nNodes > a.mCap or (needBidir and not a.mBidir)) then
		Scratch.EnsureMacro(a, nNodes, needBidir)
	end
	local gen = a.mGen + 2
	if gen > 4503599627370490 then
		gen = 2
		prefill(a.mStampF, 1, a.mCap, 0)
		if a.mBidir then
			prefill(a.mStampR, 1, a.mCap, 0)
		end
	end
	a.mGen = gen
	a.hn = 0
	if a.hn2 ~= nil then
		a.hn2 = 0
	end
	return gen
end

-- Binary min-heap push on primary heap (hk, hv, hn). Zero allocations.
function Scratch.HeapPush(a, key, val)
	local hk, hv = a.hk, a.hv
	local n = a.hn + 1
	a.hn = n
	local i = n
	while i > 1 do
		local p = floor(i * 0.5)
		if hk[p] <= key then
			break
		end
		hk[i], hv[i] = hk[p], hv[p]
		i = p
	end
	hk[i], hv[i] = key, val
end

-- Binary min-heap pop on primary heap -> val, key. Zero allocations.
function Scratch.HeapPop(a)
	local n = a.hn
	if n == 0 then
		return nil, nil
	end
	local hk, hv = a.hk, a.hv
	local topVal, topKey = hv[1], hk[1]
	local k, v = hk[n], hv[n]
	n = n - 1
	a.hn = n
	if n > 0 then
		local i = 1
		while true do
			local c = i + i
			if c > n then
				break
			end
			if c < n and hk[c + 1] < hk[c] then
				c = c + 1
			end
			if hk[c] >= k then
				break
			end
			hk[i], hv[i] = hk[c], hv[c]
			i = c
		end
		hk[i], hv[i] = k, v
	end
	return topVal, topKey
end

-- Secondary binary min-heap push (used by bidirectional Macro ALT). Zero allocations.
function Scratch.Heap2Push(a, key, val)
	local hk, hv = a.hk2, a.hv2
	local n = a.hn2 + 1
	a.hn2 = n
	local i = n
	while i > 1 do
		local p = floor(i * 0.5)
		if hk[p] <= key then
			break
		end
		hk[i], hv[i] = hk[p], hv[p]
		i = p
	end
	hk[i], hv[i] = key, val
end

-- Secondary binary min-heap pop -> val, key. Zero allocations.
function Scratch.Heap2Pop(a)
	local n = a.hn2
	if n == 0 then
		return nil, nil
	end
	local hk, hv = a.hk2, a.hv2
	local topVal, topKey = hv[1], hk[1]
	local k, v = hk[n], hv[n]
	n = n - 1
	a.hn2 = n
	if n > 0 then
		local i = 1
		while true do
			local c = i + i
			if c > n then
				break
			end
			if c < n and hk[c + 1] < hk[c] then
				c = c + 1
			end
			if hk[c] >= k then
				break
			end
			hk[i], hv[i] = hk[c], hv[c]
			i = c
		end
		hk[i], hv[i] = k, v
	end
	return topVal, topKey
end

-- Next generation id for the small bounded BFS scratch (HMM transitions & safety predicates).
function Scratch.NextBfsGen(a)
	local g = a.bfsGen + 1
	if g > 4503599627370490 then
		g = 1
		local vis = a.bfsVis
		for k in pairs(vis) do
			vis[k] = 0
		end
	end
	a.bfsGen = g
	return g
end

Scratch.HMM_MAX = HMM_MAX
Scratch.MINI_BFS_CAP = MINI_BFS_CAP
