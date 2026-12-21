-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later
-- Per-map navigation backend dispatch seam (Routing/Backend.lua):
--   * maps with D.format == 6 dispatch to ns.Nav3DBackend when loaded and not
--     overridden by Polestar_NavBackend == "grid"
--   * maps with D.format <= 5 dispatch to ns.GridBackend (legacy PathGrid/Path)
-- Lifecycle calls (Rest, Idle, Reset, TrimRegions, ClearCaches, Spare, Release,
-- DropRead) fan out across all registered backends so scheduler and test hooks
-- transparently manage whichever backend is active.
local ns = select(2, ...)

local Path, Grid, Search = ns.Path, ns.PathGrid, ns.PathSearch
local type, pairs, abs, huge = type, pairs, math.abs, math.huge
local create, resume = coroutine.create, coroutine.resume

local G_State, G_Rest, G_Idle, G_Reset = Grid.State, Grid.Rest, Grid.Idle, Grid.Reset
local G_TrimRegions, G_DropRead = Grid.TrimRegions, Grid.dropRead
local G_Locate, G_Snap, G_Standing, G_Grid, G_ZOf, G_CellOf = Grid.locate, Grid.snap, Grid.standing, Grid.grid, Grid.zOf, Grid.cellOf
local G_Deadline, G_Expansions = Grid.Deadline, Grid.Expansions
local S_Start, S_Options, S_Scratch = Search.start, Search.options, Search.scratch
local S_Spare, S_Release, S_ClearDeadEnds = Search.Spare, Search.Release, Search.ClearDeadEnds

local shBuf, nav3dProxy = {}, {}

local function validateCounts(D)
	if type(D) ~= "table" then return false end
	if D.part then return true end
	if D.format == 6 and (type(D.packed) ~= "table" or type(D.packed.chunks) ~= "table") then
		return false
	end
	if type(D.packed) == "table" and type(D.counts) == "table" then
		for field, want in pairs(D.counts) do
			local t, n = D.packed[field], 0
			if type(t) == "table" then
				for _ in pairs(t) do n = n + 1 end
			end
			if n ~= want then return false end
		end
	end
	return true
end

local function gridGroundAt(map, x, y, nearZ)
	local st = G_State(map)
	if not st then return nil end
	local k, lc = G_Locate(st, x, y)
	if not k then return nil end
	local n = G_Snap(st, k, lc, x, y, nearZ)
	if not n then return nil end
	local c = G_Grid(st, k)
	return c and G_ZOf(c, n) or nil
end

local function surfaceHeightFromLoaded(fn, map, x, y, nearZ)
	local n = fn(map, x, y, shBuf)
	if n == nil then return nil, nil, false end
	if n == 0 then return nil, nil, true end
	local best, gap, flags
	for i = 1, n do
		local z = shBuf[i]
		if type(z) == "number" then
			local g = nearZ and abs(z - nearZ) or z
			if not gap or g < gap then
				best, gap, flags = z, g, shBuf[-i] or 0
			end
		end
	end
	return best, flags, true
end

local G_SurfacesAt, G_SurfacesLoaded = Path.SurfacesAt, Path.SurfacesLoaded
local G_SetTrail, G_ReuseMany, G_FindManySync = Path.SetTrail, Path.ReuseMany, Path.FindManySync

local function gridSurfaceHeight(map, x, y, nearZ)
	return surfaceHeightFromLoaded(G_SurfacesLoaded, map, x, y, nearZ)
end

local function makeGridJob(map, from, to, targets, opts, coarse, costOnly, reverse, progress)
	local ww, profile, style, danger, report, walkLevel, priceTerrain, swimFactor = S_Options(opts)
	local job = {
		map = map, from = from, to = to, targets = targets,
		waterWalking = ww, swimFactor = swimFactor, profile = profile, style = style,
		danger = danger, report = report, walkLevel = walkLevel, priceTerrain = priceTerrain,
		coarseOnly = coarse and true or nil, costOnly = costOnly and true or nil,
		reverse = reverse, progress = progress,
	}
	if targets then
		job.costs, job.yards, job.radius, job.revision = {}, {}, 0, 0
	end
	return job
end

local GridBackend = {
	name = "grid",
	InitMap = function() return true end,
	ValidateMap = function(_, D) return validateCounts(D) end,
	ClearCaches = function()
		G_Reset()
		S_Spare(nil)
		if S_ClearDeadEnds then S_ClearDeadEnds() end
	end,
	Rest = G_Rest, Idle = G_Idle, Reset = G_Reset, TrimRegions = G_TrimRegions,
	Spare = S_Spare, Release = S_Release, DropRead = G_DropRead, ClearDeadEnds = S_ClearDeadEnds,
	Start = S_Start, Scratch = S_Scratch,
	NewFind = function(map, from, to, opts, coarse, costOnly)
		return { job = makeGridJob(map, from, to, nil, opts, coarse, costOnly), co = create(S_Start) }
	end,
	NewFindMany = function(map, from, targets, opts, reverse, progress)
		return { job = makeGridJob(map, from, nil, targets, opts, nil, nil, reverse, progress), co = create(S_Start) }
	end,
	Step = function(state)
		local saved = S_Scratch(state.scratch)
		local ok, res, cost = resume(state.co, state.job)
		state.scratch = S_Scratch(saved)
		if not ok then return true, nil, "error" end
		if coroutine.status(state.co) == "dead" then
			if state.scratch then
				S_Spare(state.scratch)
				state.scratch = nil
			end
			return true, res, cost
		end
		return false
	end,
	FindSync = Path.FindSync, FindManySync = G_FindManySync, ReuseMany = G_ReuseMany,
	ReleaseMany = function() end,
	HasData = Path.HasData, Resident = Path.Resident, IsLoaded = Path.IsLoaded,
	LowerBound = Path.LowerBound, Sight = Path.Sight, SightClear = Path.Sight,
	ZoneAt = Path.ZoneAt, ZoneTile = Path.ZoneTile, HubAt = Path.HubAt,
	SurfacesAt = function(map, x, y, out, areas, allowPrefetch)
		if allowPrefetch == false then return G_SurfacesLoaded(map, x, y, out) end
		return G_SurfacesAt(map, x, y, out, areas)
	end,
	SurfacesLoaded = G_SurfacesLoaded, AreaFormat = Path.AreaFormat, AreaName = Path.AreaName,
	SetTrail = G_SetTrail, HasTrails = Path.HasTrails, TrailFloor = Path.TrailFloor,
	GroundAt = gridGroundAt, SurfaceHeight = gridSurfaceHeight,
	FinalDrySight = Path.FinalDrySight, FootprintDrySight = Path.FootprintDrySight,
	FinalBodyBlocked = Path.FinalBodyBlocked,
	ContradictsPointFloor = Path.ContradictsPointFloor,
	OnSeparateLocalFloors = Path.OnSeparateLocalFloors,
}
ns.GridBackend = GridBackend

local Backend = {}
ns.Backend = Backend

local function nav3d()
	if _G.Polestar_NavBackend == "grid" then return nil end
	local B = ns.Nav3DBackend
	return type(B) == "table" and B or nil
end

local function isNav3D(map)
	if not nav3d() then return false end
	local D = PolestarPathData and PolestarPathData[map]
	return type(D) == "table" and D.format == 6
end

Backend.IsNav3D = isNav3D
Path.IsNav3D = isNav3D

function Backend.ForMap(map)
	return isNav3D(map) and ns.Nav3DBackend or GridBackend
end

function Backend.Active(map)
	if map ~= nil then return Backend.ForMap(map) end
	local B = nav3d()
	if B then
		if _G.Polestar_NavBackend == "navmesh" then return B end
		local all = PolestarPathData
		if type(all) == "table" then
			for _, D in pairs(all) do
				if type(D) == "table" and D.format == 6 then return B end
			end
		end
	end
	return GridBackend
end

function Backend.Register(name, impl)
	if name == "navmesh" or name == "nav3d" then
		ns.Nav3DBackend = impl
	elseif name == "grid" then
		GridBackend = impl
		ns.GridBackend = impl
	end
end

function Backend.ValidateMap(map, D)
	if not validateCounts(D) then return false end
	if type(D) == "table" and D.format == 6 then
		local B = nav3d()
		if B and B.ValidateMap and B.ValidateMap(map, D) == false then return false end
	end
	return true
end

function Backend.InitMap(map, D)
	local B = Backend.ForMap(map)
	return not (B and B.InitMap) or B.InitMap(map, D)
end

-- Lifecycle hooks invoked by PathGrid.lua / Path.lua original closures so debug.getupvalue probes
-- for graphKB / spare / pool stay intact while fanning out to Nav3DBackend.
function Backend.OnRest(release, limit)
	local B = ns.Nav3DBackend
	return type(B) == "table" and B.Rest and (B.Rest(release, limit) and true or false) or false
end

function Backend.OnIdle(limit)
	local B = ns.Nav3DBackend
	return type(B) == "table" and B.Idle and (B.Idle(limit) and true or false) or false
end

function Backend.OnReset()
	nav3dProxy = {}
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.Reset then B.Reset() end
end

function Backend.OnSpare(saved)
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.Spare then B.Spare(saved) end
end

function Backend.OnRelease(tree)
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.Release then B.Release(tree) end
end

Backend.Rest, Backend.Idle, Backend.Reset = G_Rest, G_Idle, G_Reset
Backend.Spare, Backend.Release = S_Spare, S_Release

function Backend.TrimRegions(keep, limit)
	local more = G_TrimRegions(keep, limit) and true or false
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.TrimRegions and B.TrimRegions(keep, limit) then more = true end
	return more
end

function Backend.DropRead()
	G_DropRead()
	local B = ns.Nav3DBackend
	if type(B) == "table" then
		if B.DropRead then B.DropRead() elseif B.ReleaseSurfaces then B.ReleaseSurfaces() end
	end
end

function Backend.ClearDeadEnds()
	if S_ClearDeadEnds then S_ClearDeadEnds() end
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.ClearDeadEnds then B.ClearDeadEnds() end
end

function Backend.ClearCaches()
	G_Reset()
	S_Spare(nil)
	Backend.ClearDeadEnds()
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.ClearCaches then B.ClearCaches() end
end

function Backend.Scratch(job, saved)
	if job and (job._nav3d or isNav3D(job.map)) then
		local B = ns.Nav3DBackend
		return type(B) == "table" and B.Scratch and B.Scratch(saved) or nil
	end
	return S_Scratch(saved)
end

function Backend.SpareFor(job, saved)
	if job and (job._nav3d or isNav3D(job.map)) then
		local B = ns.Nav3DBackend
		if type(B) == "table" and B.Spare then B.Spare(saved) end
		return
	end
	S_Spare(saved)
end

function Backend.ReleaseMany(job)
	if job and (job._nav3d or isNav3D(job.map)) then
		local B = ns.Nav3DBackend
		if type(B) == "table" and B.ReleaseMany then B.ReleaseMany(job) end
	end
end

function Backend.AbortJob(job)
	if not job or not (job._nav3d or isNav3D(job.map)) then
		return
	end
	local Scratch = ns.Nav3DScratch
	if Scratch and Scratch.UnpinTiles and type(job.scratch) == "table" and job.scratch._nav3d then
		Scratch.UnpinTiles(job.scratch)
	end
	local TileStore = ns.Nav3DTileStore
	if TileStore and TileStore.ReleaseDecodeOwner and job.co then
		TileStore.ReleaseDecodeOwner(job.co)
	end
end

local function runNav3DJob(B, job)
	job._nav3d = true
	if job.prefetch then
		if B.RunPrefetch then B.RunPrefetch(job)
		elseif B.PrefetchStep then while not B.PrefetchStep(job) do Path.Checkpoint() end
		elseif B.PrefetchTile then B.PrefetchTile(job.map, job.x, job.y)
		elseif B.Prefetch then B.Prefetch(job.map, job.x, job.y)
		end
		return
	end
	G_Expansions(0)
	if B.Start then return B.Start(job) end
	if B.Step then
		local st = job.targets and B.NewFindMany and B.NewFindMany(job.map, job.from, job.targets, job, job.reverse, job.progress)
			or B.NewFind and B.NewFind(job.map, job.from, job.to, job, job.coarseOnly, job.costOnly, job.whole)
		if not st then return nil, "nodata" end
		st.job = job
		while true do
			local done, res, cost = B.Step(st)
			if done then return res, cost end
			Path.Checkpoint()
		end
	end
	return nil, "nodata"
end

function Backend.Start(job)
	if job.notify then
		local owner = job.owner
		if not owner.cancelled then job.notify(job.points, job.cost, owner) end
		return
	end
	if isNav3D(job.map) then return runNav3DJob(ns.Nav3DBackend, job) end
	return S_Start(job)
end

function Backend.Prefetch(map, x, y, enqueueFn)
	local B = ns.Nav3DBackend
	if not (isNav3D(map) and B and enqueueFn) then return nil end
	local TS = ns.Nav3DTileStore
	if type(TS) == "table" and TS.State and TS.WorldToTile and TS.GetLoaded then
		local st = TS.State(map)
		if not st then return nil end
		local tx, ty = TS.WorldToTile(st, x, y)
		if TS.GetLoaded(st, tx, ty) ~= nil then return nil end
		return enqueueFn({ map = map, prefetch = true, _nav3d = true, x = x, y = y, key = (tx + 32768) * 65536 + (ty + 32768) })
	end
	if B.PrefetchKey then
		local key = B.PrefetchKey(map, x, y)
		return key and enqueueFn({ map = map, prefetch = true, _nav3d = true, x = x, y = y, key = key }) or nil
	end
	return B.Prefetch and enqueueFn({ map = map, prefetch = true, _nav3d = true, x = x, y = y }) or nil
end

-- Background route-ahead warmup for format-6 navmesh tiles: skips already-loaded,
-- known-missing, or out-of-bounds tiles in O(1) without touching foreground demand Prefetch.
function Backend.WarmTile(map, x, y, enqueueFn)
	local B = ns.Nav3DBackend
	if not (isNav3D(map) and B and enqueueFn) then return nil end
	local TS = ns.Nav3DTileStore
	if not (type(TS) == "table" and TS.State and TS.WorldToTile and TS.NeedsWarmup) then return nil end
	local st = TS.State(map)
	if not st then return nil end
	local tx, ty = TS.WorldToTile(st, x, y)
	if not TS.NeedsWarmup(st, tx, ty) then return nil end
	return enqueueFn({
		map = map, prefetch = true, warmup = true, background = true, _nav3d = true,
		x = x, y = y, key = (tx + 32768) * 65536 + (ty + 32768),
	})
end

-- Public Path.* map-dispatched wrappers (single shared closure factory keeps memory well under 50 KiB).
-- Path.IsLoaded and Path.FindSync remain on their original closures in PathGrid.lua / Path.lua so
-- debug.getupvalue probes ("states", "start" -> "Safe") stay intact.
local function wrapMap(name)
	local fallback = GridBackend[name]
	Path[name] = function(map, ...)
		if isNav3D(map) then
			local fn = ns.Nav3DBackend[name]
			if fn then return fn(map, ...) end
		end
		return fallback(map, ...)
	end
end

for _, name in ipairs({
	"HasData", "Resident", "LowerBound", "Sight", "SightClear", "ZoneAt", "ZoneTile", "HubAt",
	"AreaFormat", "AreaName", "HasTrails", "TrailFloor",
	"FinalDrySight", "FootprintDrySight", "FinalBodyBlocked",
	"ContradictsPointFloor", "OnSeparateLocalFloors",
}) do
	wrapMap(name)
end

function Path.ReuseMany(job, ...)
	if job and (job._nav3d or isNav3D(job.map)) then
		local B = ns.Nav3DBackend
		return type(B) == "table" and B.ReuseMany and B.ReuseMany(job, ...) or false
	end
	return G_ReuseMany(job, ...)
end

function Path.SurfacesAt(map, x, y, out, areas)
	if isNav3D(map) and ns.Nav3DBackend.SurfacesAt then
		return ns.Nav3DBackend.SurfacesAt(map, x, y, out, areas, true)
	end
	return G_SurfacesAt(map, x, y, out, areas)
end

function Path.SurfacesLoaded(map, x, y, out)
	if isNav3D(map) then
		local B = ns.Nav3DBackend
		if B.SurfacesLoaded then return B.SurfacesLoaded(map, x, y, out) end
		if B.SurfacesAt then return B.SurfacesAt(map, x, y, out, nil, false) end
		return nil
	end
	return G_SurfacesLoaded(map, x, y, out)
end

function Path.SetTrail(map, samples)
	if isNav3D(map) then
		local B = ns.Nav3DBackend
		if B.SetTrail then
			return B.SetTrail(map, samples)
		end
		return 0
	end
	return G_SetTrail(map, samples)
end

function Path.FloorStep(map, ...)
	if isNav3D(map) then
		local B = ns.Nav3DBackend
		if B and B.FloorStep then return B.FloorStep(map, ...) end
	end
	return nil, 0
end

function Path.FloorReset()
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.FloorReset then B.FloorReset() end
end

function Path.FloorAnchor(z)
	local B = ns.Nav3DBackend
	if type(B) == "table" and B.FloorAnchor then B.FloorAnchor(z) end
end

-- Additive ground height & continuous read-only surface height queries working on both backends.
function Path.GroundAt(map, x, y, nearZ)
	if isNav3D(map) then
		local B = ns.Nav3DBackend
		if B.GroundAt then return B.GroundAt(map, x, y, nearZ) end
		if B.SurfaceHeight then
			local z, _, loaded = B.SurfaceHeight(map, x, y, nearZ)
			return loaded and z or nil
		end
		return nil
	end
	return gridGroundAt(map, x, y, nearZ)
end

function Path.SurfaceHeight(map, x, y, nearZ)
	if isNav3D(map) then
		local B = ns.Nav3DBackend
		if B.SurfaceHeight then return B.SurfaceHeight(map, x, y, nearZ) end
		return surfaceHeightFromLoaded(Path.SurfacesLoaded, map, x, y, nearZ)
	end
	return gridSurfaceHeight(map, x, y, nearZ)
end

local function runSync3D(job)
	job._nav3d = true
	local co = create(Backend.Start)
	local saved = Backend.Scratch(job, nil)
	local ok, a, b = resume(co, job)
	if saved ~= nil then Backend.Scratch(job, saved) end
	if not ok then error(a) end
	return a, b
end

function Backend.FindSync3D(map, from, to, opts)
	G_Deadline(huge)
	G_Expansions(0)
	local B = ns.Nav3DBackend
	if B and B.FindSync then
		local saved = B.Scratch and B.Scratch(nil) or nil
		local ok, a, b, c, d = pcall(B.FindSync, map, from, to, opts)
		if saved ~= nil then
			local used = B.Scratch(saved)
			if B.Spare and used then B.Spare(used) end
		end
		if not ok then error(a) end
		return a, b, c, d
	end
	local job = makeGridJob(map, from, to, nil, opts)
	local points, cost = runSync3D(job)
	return points, cost, G_Expansions(), job
end

function Path.FindManySync(map, from, targets, opts, reverse)
	if not isNav3D(map) then return G_FindManySync(map, from, targets, opts, reverse) end
	G_Deadline(huge)
	G_Expansions(0)
	local B = ns.Nav3DBackend
	if B.FindManySync then
		local saved = B.Scratch and B.Scratch(nil) or nil
		local ok, a, b, c, d, e = pcall(B.FindManySync, map, from, targets, opts, reverse)
		if saved ~= nil then
			local used = B.Scratch(saved)
			if B.Spare and used then B.Spare(used) end
		end
		if not ok then error(a) end
		return a, b, c, d, e
	end
	local job = makeGridJob(map, from, nil, targets, opts, nil, nil, reverse)
	local costs, reason = runSync3D(job)
	return costs or job.costs, reason, G_Expansions(), job.yards, job.floors
end

-- Internal namespace facades & thin PathGrid format-6 compatibility proxy.
Grid.TrimRegions, Grid.dropRead = Backend.TrimRegions, Backend.DropRead
Search.start, Search.ClearDeadEnds = Backend.Start, Backend.ClearDeadEnds

Grid.State = function(map)
	if not isNav3D(map) then return G_State(map) end
	local D = PolestarPathData and PolestarPathData[map]
	if not D then return nil end
	local B = ns.Nav3DBackend
	if B and B.State then
		if not B.State(map) then return nil end
	elseif D.part and not D.partReady and Grid.EnsurePart and not Grid.EnsurePart(map, D) then
		return nil
	end
	local st = nav3dProxy[map]
	if not st or st.D ~= D then
		local cells, tile = D.cells or 128, Grid.TILE or (1600 / 3)
		st = { _nav3d = true, map = map, D = D, C = cells, cs = tile / cells,
			x0 = (D.cx0 or 0) * tile, y0 = (D.cy0 or 0) * tile, nx = D.nx or 64, ny = D.ny or 1 }
		nav3dProxy[map] = st
	end
	return st
end

Grid.locate = function(st, x, y)
	if type(st) == "table" and st._nav3d then
		local cs, C = st.cs, st.C
		local gx = math.floor((x - st.x0) / cs)
		local gy = math.floor((y - st.y0) / cs)
		local kx, ky = math.floor(gx / C), math.floor(gy / C)
		if kx < 0 or ky < 0 or kx >= st.nx or ky >= st.ny then return nil end
		local TS = ns.Nav3DTileStore
		if TS then
			local st3 = TS.StateIfResident(st.map) or TS.State(st.map)
			local packed = st3 and st3.D and st3.D.packed
			if packed and packed.chunks then
				local tx, ty = TS.WorldToTile(st3, x, y)
				if not packed.chunks[TS.ChunkKeyOf(tx, ty)] then return nil end
			end
		end
		local lx, ly = gx - kx * C, gy - ky * C
		local lc = lx * C + ly
		st._lx, st._ly, st._lc = x, y, lc
		return kx * st.ny + ky, lc
	end
	return G_Locate(st, x, y)
end

Grid.snap = function(st, k, lc, x, y, h)
	if type(st) == "table" and st._nav3d then
		st._z = Path.GroundAt(st.map, x, y, h)
		return st._z ~= nil and 1 or nil
	end
	return G_Snap(st, k, lc, x, y, h)
end

Grid.standing = function(st, k, lc, h)
	if type(st) == "table" and st._nav3d then
		local z = Path.GroundAt(st.map, st._lx, st._ly, h)
		if z == nil then return nil end
		st._z = z
		return 1, h and abs(z - h) or 0
	end
	return G_Standing(st, k, lc, h)
end

Grid.grid = function(st, k) return type(st) == "table" and st._nav3d and st or G_Grid(st, k) end
Grid.zOf = function(c, n) return type(c) == "table" and c._nav3d and c._z or G_ZOf(c, n) end
Grid.cellOf = function(st, k, n) return type(st) == "table" and st._nav3d and (st._lc or 0) or G_CellOf(st, k, n) end
