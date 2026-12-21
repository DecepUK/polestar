-- Polestar_Nav/Nav3D/TileStore.lua
-- VXL2+ chunk/tile binary decoder (Layout C+), dynamic cross-tile linking, refcount-pinned LRU pager,
-- and continent off-mesh / hazard / floor-prior / zone / hub readers.
-- Copyright (c) 2026 The Polestar authors. GPL-3.0-or-later (LICENSE).

local _, ns = ...

local byte, sub, char, rep = string.byte, string.sub, string.char, string.rep
local floor, abs, ldexp, huge = math.floor, math.abs, math.ldexp, math.huge
local concat = table.concat

local VOXEL = 4 / 15
local TILE_SIDE = 160 / 3
local CHUNK_SPAN = 5
local CHUNK_CACHE_KB = 1024
local ADT_TILE = 1600 / 3
local SLAB_Z = 2.1334 + 0.05 -- matches codec.rs border_edges_match_slab (2 * walkableClimb + 0.05)

-- Cardinal side table: side -> dtx, dty, oppSide
local SIDE_DTX = { [0] = 1, [2] = 0, [4] = -1, [6] = 0 }
local SIDE_DTY = { [0] = 0, [2] = 1, [4] = 0, [6] = -1 }

local TileStore = {
	VOXEL = VOXEL,
	TILE_SIDE = TILE_SIDE,
	CHUNK_SPAN = CHUNK_SPAN,
	SLAB_Z = SLAB_Z,
	SIDE_DTX = SIDE_DTX,
	SIDE_DTY = SIDE_DTY,
}
ns.Nav3DTileStore = TileStore

-- Base64 table for legacy RLE zone strings (D.zone compatibility).
local B64 = {}
do
	local alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
	for i = 1, 64 do
		B64[byte(alpha, i)] = i - 1
	end
end

-- Little-endian & big-endian pure Lua 5.1 binary readers.
local function readU16(s, pos)
	local b0, b1 = byte(s, pos, pos + 1)
	return b0 + b1 * 256
end

local function readI16(s, pos)
	local b0, b1 = byte(s, pos, pos + 1)
	local v = b0 + b1 * 256
	return v >= 32768 and v - 65536 or v
end

local function readU16BE(s, pos)
	local b0, b1 = byte(s, pos, pos + 1)
	return b0 * 256 + b1
end

local function readU24(s, pos)
	local b0, b1, b2 = byte(s, pos, pos + 2)
	return b0 + b1 * 256 + b2 * 65536
end

local function readU32(s, pos)
	local b0, b1, b2, b3 = byte(s, pos, pos + 3)
	return b0 + b1 * 256 + b2 * 65536 + b3 * 16777216
end

local function readF32(s, pos)
	local b0, b1, b2, b3 = byte(s, pos, pos + 3)
	local sign = b3 >= 128 and -1 or 1
	local exp = (b3 % 128) * 2 + floor(b2 / 128)
	local mant = (b2 % 128) * 65536 + b1 * 256 + b0
	if exp == 0 then
		if mant == 0 then
			return 0.0
		end
		return sign * ldexp(mant, -149)
	elseif exp == 255 then
		return mant == 0 and sign * huge or 0 / 0
	end
	return sign * ldexp(mant + 8388608, exp - 150)
end

local function readUVarint(s, pos)
	local v, shift = 0, 1
	while true do
		local b = byte(s, pos)
		pos = pos + 1
		if b < 128 then
			return v + b * shift, pos
		end
		v = v + (b - 128) * shift
		shift = shift * 128
	end
end

local function readSVarint(s, pos)
	local u
	u, pos = readUVarint(s, pos)
	if u % 2 == 0 then
		return u * 0.5, pos
	end
	return -(u + 1) * 0.5, pos
end

TileStore.ReadU16 = readU16
TileStore.ReadI16 = readI16
TileStore.ReadU16BE = readU16BE
TileStore.ReadU24 = readU24
TileStore.ReadU32 = readU32
TileStore.ReadF32 = readF32
TileStore.ReadUVarint = readUVarint
TileStore.ReadSVarint = readSVarint

-- Coordinate & key helpers.
local function tileKey(tx, ty)
	return (tx + 32768) * 65536 + (ty + 32768)
end

local function chunkKeyOf(tx, ty)
	local cx = floor(tx / CHUNK_SPAN)
	local cy = floor(ty / CHUNK_SPAN)
	local lx = tx - cx * CHUNK_SPAN
	local ly = ty - cy * CHUNK_SPAN
	return (cx + 32768) * 65536 + (cy + 32768), lx * CHUNK_SPAN + ly
end

local function macroCellKeyOf(span, tx, ty)
	local cx = floor(tx / span)
	local cy = floor(ty / span)
	return (cx + 32768) * 65536 + (cy + 32768)
end

TileStore.TileKey = tileKey
TileStore.ChunkKeyOf = chunkKeyOf
TileStore.MacroCellKeyOf = macroCellKeyOf

function TileStore.WorldToTile(st, wx, wy)
	return floor((wy - st.origWy) / TILE_SIDE), floor((wx - st.origWx) / TILE_SIDE)
end

-- Cooperative yield helper matching PathJobs.lua semantics.
local function checkpoint()
	local P = ns.Path
	if P and P.Checkpoint then
		P.Checkpoint()
	end
end

local function decompressZlib(raw)
	if not raw then
		return nil
	end
	local enc = C_EncodingUtil
	if not (enc and enc.DecompressString) then
		return nil
	end
	local method = Enum and Enum.CompressionMethod and Enum.CompressionMethod.Zlib or 0
	checkpoint()
	local out = enc.DecompressString(raw, method)
	checkpoint()
	return out
end

TileStore.DecompressZlib = decompressZlib

-- Global pager state across all loaded format-6 continents.
local states = {}
local lruClock = 0
local totalTileKB = 0
local totalChunkKB = 0
local readerState = nil
local readerTile = nil

-- Coroutine-safe pooled decode scratch (0 allocs in single-coroutine path; safe across yields).
local decScratchPool = {}
local function acquireDecScratch()
	local co = coroutine and coroutine.running and coroutine.running() or nil
	for i = 1, #decScratchPool do
		local ds = decScratchPool[i]
		local dead = ds.busy and ds.owner and coroutine.status(ds.owner) == "dead"
		if (not ds.busy) or dead then
			if dead then
				ds.edgeHash = {}
			end
			ds.busy = true
			ds.owner = co
			return ds
		end
	end
	local ds = {
		busy = true,
		owner = co,
		qParPoly = {}, qParEdge = {}, qVA = {}, qVB = {},
		edgeHash = {}, edgeKeys = {},
		sgCount = {}, sgCur = {},
		polyCz = {}, polySx0 = {}, polySx1 = {}, polySy0 = {}, polySy1 = {},
		areaPalBuf = {},
	}
	decScratchPool[#decScratchPool + 1] = ds
	return ds
end

local function releaseDecScratch(ds)
	ds.busy = false
	ds.owner = nil
end

function TileStore.ReleaseDecodeOwner(co)
	if not co then
		return
	end
	for i = 1, #decScratchPool do
		local ds = decScratchPool[i]
		if ds.owner == co then
			ds.busy = false
			ds.owner = nil
			ds.edgeHash = {}
		end
	end
end

local function unpackVertCoords(pk)
	local gx = pk % 256
	local rem = (pk - gx) * (1 / 256)
	local gz = rem % 256
	local gy = (rem - gz) * (1 / 256)
	return gx, gz, gy
end

-- Decode a single VXL2+ tile record at 1-based offset `base` inside `blob` into Layout C+.
local function decodeTileRecord(st, blob, base)
	local tx = readI16(blob, base)
	local ty = readI16(blob, base + 2)
	local zBase = readF32(blob, base + 4)
	local np = readU16(blob, base + 8)
	local nv = readU16(blob, base + 10)
	local lenVRef = readU16(blob, base + 12)
	local lenDgx = readU16(blob, base + 14)
	local lenDgz = readU16(blob, base + 16)
	local lenDgy = readU16(blob, base + 18)
	local nAreas = byte(blob, base + 20)
	local nBorderEx = byte(blob, base + 21)
	local tileFlags = readU16(blob, base + 22)

	local posOp = base + 24
	local posChild = posOp + np
	local posVRef = posChild + np
	local posDgx = posVRef + lenVRef
	local posDgz = posDgx + lenDgx
	local posDgy = posDgz + lenDgz
	local posAttr = posDgy + lenDgy

	local v, p, c, pa = {}, {}, {}, {}
	local nextV = 0
	local lastGx, lastGz, lastGy = 0, 0, 0
	local qHead, qTail = 1, 0
	local cornerOff = 0

	local ds = acquireDecScratch()
	local qParPoly, qParEdge, qVA, qVB = ds.qParPoly, ds.qParEdge, ds.qVA, ds.qVB
	local edgeHash, edgeKeys = ds.edgeHash, ds.edgeKeys
	local sgCount, sgCur = ds.sgCount, ds.sgCur
	local polyCz, polySx0, polySx1, polySy0, polySy1 = ds.polyCz, ds.polySx0, ds.polySx1, ds.polySy0, ds.polySy1
	local areaPalBuf = ds.areaPalBuf

	-- Exact BFS shared-edge reconstruction.
	for pid = 1, np do
		if (pid % 64) == 0 then checkpoint() end
		local op = byte(blob, posOp + pid - 1)
		local isRoot = op >= 128
		local areaCode = floor(op / 32) % 4
		local nvPoly = (op % 8) + 3
		p[pid] = cornerOff * 32 + areaCode * 8 + (nvPoly - 3)
		pa[pid] = byte(blob, posAttr + pid - 1)

		local startK = 1
		if not isRoot then
			local parPoly = qParPoly[qHead]
			local parEdge = qParEdge[qHead]
			local vA = qVA[qHead]
			local vB = qVB[qHead]
			qHead = qHead + 1
			-- Vertex 0 is vB, vertex 1 is vA; edge 0 (vB -> vA) links to parPoly.
			c[cornerOff + 1] = vB + parPoly * 65536
			c[cornerOff + 2] = vA
			local parSlot = floor(p[parPoly] / 32) + parEdge + 1
			c[parSlot] = (c[parSlot] % 65536) + pid * 65536
			lastGx, lastGz, lastGy = unpackVertCoords(v[vA])
			startK = 3
		end

		for k = startK, nvPoly do
			local r
			r, posVRef = readUVarint(blob, posVRef)
			local vid
			if r == 0 then
				nextV = nextV + 1
				vid = nextV
				local dgx, dgz, dgy
				dgx, posDgx = readSVarint(blob, posDgx)
				dgz, posDgz = readSVarint(blob, posDgz)
				dgy, posDgy = readSVarint(blob, posDgy)
				lastGx = lastGx + dgx
				lastGz = lastGz + dgz
				lastGy = lastGy + dgy
				v[vid] = lastGx + lastGz * 256 + lastGy * 65536
			else
				vid = nextV - r + 1
				lastGx, lastGz, lastGy = unpackVertCoords(v[vid])
			end
			c[cornerOff + k] = vid
		end

		local cm = byte(blob, posChild + pid - 1)
		if cm > 0 then
			local bitVal = 1
			for e = 0, nvPoly - 1 do
				if floor(cm / bitVal) % 2 == 1 then
					local eA = c[cornerOff + e + 1] % 65536
					local eB = c[cornerOff + ((e + 1) % nvPoly) + 1] % 65536
					qTail = qTail + 1
					qParPoly[qTail] = pid
					qParEdge[qTail] = e
					qVA[qTail] = eA
					qVB[qTail] = eB
				end
				bitVal = bitVal + bitVal
			end
		end

		cornerOff = cornerOff + nvPoly
	end

	-- One-pass half-edge cycle linking for all remaining internal shared edges.
	local nEdgeKeys = 0
	for pid = 1, np do
		if (pid % 64) == 0 then checkpoint() end
		local pv = p[pid]
		local nvPoly = (pv % 8) + 3
		local coff = floor(pv / 32)
		for e = 0, nvPoly - 1 do
			local slot = coff + e + 1
			local ck = c[slot]
			if ck < 65536 then -- nbrPoly == 0
				local vA = ck
				local vB = c[coff + ((e + 1) % nvPoly) + 1] % 65536
				local oppKey = vB * 65536 + vA
				local hit = edgeHash[oppKey]
				if hit then
					edgeHash[oppKey] = nil
					local p2 = floor(hit / 16)
					local e2 = hit % 16
					c[slot] = vA + p2 * 65536
					local slot2 = floor(p[p2] / 32) + e2 + 1
					c[slot2] = (c[slot2] % 65536) + pid * 65536
				else
					local fwdKey = vA * 65536 + vB
					edgeHash[fwdKey] = pid * 16 + e
					nEdgeKeys = nEdgeKeys + 1
					edgeKeys[nEdgeKeys] = fwdKey
				end
			end
		end
	end
	for i = 1, nEdgeKeys do
		edgeHash[edgeKeys[i]] = nil
	end

	-- Optional WMO Area palette (uvarint entries, only allocated if nAreas > 0).
	local posExtra = posAttr + np
	local pArea = nil
	if nAreas > 0 then
		for i = 1, nAreas do
			areaPalBuf[i], posExtra = readUVarint(blob, posExtra)
		end
		pArea = {}
		for pid = 1, np do
			local idx = byte(blob, posExtra + pid - 1)
			pArea[pid] = idx > 0 and areaPalBuf[idx] or 0
		end
		posExtra = posExtra + np
	end

	-- Optional cross-tile border exceptions (nBorderEx * 8 B).
	local borderEx = nil
	if nBorderEx > 0 then
		borderEx = {}
		for i = 0, nBorderEx - 1 do
			local o = posExtra + i * 8
			local srcPoly = readU16(blob, o)
			local srcEdge = byte(blob, o + 2)
			local side = byte(blob, o + 3)
			local dstPoly = readU16(blob, o + 4)
			local bmin = byte(blob, o + 6)
			local bmax = byte(blob, o + 7)
			local list = borderEx[side]
			if not list then
				list = {}
				borderEx[side] = list
			end
			local n = #list
			list[n + 1] = srcPoly
			list[n + 2] = srcEdge
			list[n + 3] = dstPoly
			list[n + 4] = bmin
			list[n + 5] = bmax
		end
	end

	-- Build 8x8 Flat CSR spatial sub-grid and collect cardinal border edges.
	for cell = 1, 64 do
		sgCount[cell] = 0
	end
	local bSide = {}
	for pid = 1, np do
		if (pid % 64) == 0 then checkpoint() end
		local pv = p[pid]
		local nvPoly = (pv % 8) + 3
		local coff = floor(pv / 32)
		local minGx, maxGx, minGz, maxGz = 200, 0, 200, 0
		local sumGy = 0
		for e = 0, nvPoly - 1 do
			local ck = c[coff + e + 1]
			local vA = ck % 65536
			local gxA, gzA, gyA = unpackVertCoords(v[vA])
			if gxA < minGx then minGx = gxA end
			if gxA > maxGx then maxGx = gxA end
			if gzA < minGz then minGz = gzA end
			if gzA > maxGz then maxGz = gzA end
			sumGy = sumGy + gyA

			if ck < 65536 then -- unlinked edge: check if on tile border
				local vB = c[coff + ((e + 1) % nvPoly) + 1] % 65536
				local gxB, gzB, gyB = unpackVertCoords(v[vB])
				local side, cA, cB
				if gxA == 200 and gxB == 200 then
					side, cA, cB = 0, gzA, gzB
				elseif gxA == 0 and gxB == 0 then
					side, cA, cB = 4, gzA, gzB
				elseif gzA == 200 and gzB == 200 then
					side, cA, cB = 2, gxA, gxB
				elseif gzA == 0 and gzB == 0 then
					side, cA, cB = 6, gxA, gxB
				end
				if side ~= nil and cA ~= cB then
					local bl = bSide[side]
					if not bl then
						bl = {}
						bSide[side] = bl
					end
					local bn = #bl
					bl[bn + 1] = pid
					bl[bn + 2] = e
					bl[bn + 3] = cA
					bl[bn + 4] = cB
					bl[bn + 5] = zBase + gyA * VOXEL
					bl[bn + 6] = zBase + gyB * VOXEL
				end
			end
		end
		polyCz[pid] = sumGy / nvPoly
		local sx0 = floor(minGz / 25)
		local sx1 = floor(maxGz / 25)
		local sy0 = floor(minGx / 25)
		local sy1 = floor(maxGx / 25)
		if sx0 < 0 then sx0 = 0 elseif sx0 > 7 then sx0 = 7 end
		if sx1 < 0 then sx1 = 0 elseif sx1 > 7 then sx1 = 7 end
		if sy0 < 0 then sy0 = 0 elseif sy0 > 7 then sy0 = 7 end
		if sy1 < 0 then sy1 = 0 elseif sy1 > 7 then sy1 = 7 end
		polySx0[pid], polySx1[pid] = sx0, sx1
		polySy0[pid], polySy1[pid] = sy0, sy1
		for sx = sx0, sx1 do
			local row = sx * 8
			for sy = sy0, sy1 do
				local cell = row + sy + 1
				sgCount[cell] = sgCount[cell] + 1
			end
		end
	end

	local sgOff = {}
	local off = 1
	for cell = 1, 64 do
		sgOff[cell] = off
		sgCur[cell] = off
		off = off + sgCount[cell]
	end
	sgOff[65] = off

	local sgPolys = {}
	for pid = 1, np do
		for sx = polySx0[pid], polySx1[pid] do
			local row = sx * 8
			for sy = polySy0[pid], polySy1[pid] do
				local cell = row + sy + 1
				local idx = sgCur[cell]
				sgPolys[idx] = pid
				sgCur[cell] = idx + 1
			end
		end
	end

	-- Insertion-sort each sub-grid cell ascending by polygon centroid Z.
	for cell = 1, 64 do
		local a, b = sgOff[cell], sgOff[cell + 1] - 1
		for i = a + 1, b do
			local pid = sgPolys[i]
			local cz = polyCz[pid]
			local j = i - 1
			while j >= a and polyCz[sgPolys[j]] > cz do
				sgPolys[j + 1] = sgPolys[j]
				j = j - 1
			end
			sgPolys[j + 1] = pid
		end
	end

	local tkey = tileKey(tx, ty)
	local nRefs = off - 1
	local sizeKB = (nv + np * 2 + cornerOff + nRefs + 65 + (pArea and np or 0)) * (16 / 1024) + 2.0
	releaseDecScratch(ds)

	return {
		tx = tx,
		ty = ty,
		key = tkey,
		wx0 = st.origWx + ty * TILE_SIDE,
		wy0 = st.origWy + tx * TILE_SIDE,
		zBase = zBase,
		np = np,
		nv = nv,
		nCorners = cornerOff,
		nAreas = nAreas,
		flags = tileFlags,
		v = v,
		p = p,
		c = c,
		pa = pa,
		pArea = pArea,
		bSide = bSide,
		borderEx = borderEx,
		sgOff = sgOff,
		sgPolys = sgPolys,
		xNbr = {},
		xLinks = {},
		hazards = nil,
		offFwd = nil,
		offRev = nil,
		sizeKB = sizeKB,
		pin = 0,
		used = 0,
	}
end

-- Dynamic cross-tile border portal linker (2 * walkableClimb slab rule + borderEx fallback).
-- Memoized on `tile.xNbr[side] == nbrTile` while both tiles remain resident.
function TileStore.LinkSide(tile, side, nbrTile)
	if not nbrTile then
		return nil
	end
	if tile.xNbr[side] == nbrTile then
		return tile.xLinks[side]
	end
	local oppSide = (side + 4) % 8
	local bA = tile.bSide[side]
	local bB = nbrTile.bSide[oppSide]
	local links = nil

	if bA and bB then
		local nA, nB = #bA, #bB
		for ia = 1, nA, 6 do
			local pA, eA, cA1, cA2, zA1, zA2 = bA[ia], bA[ia + 1], bA[ia + 2], bA[ia + 3], bA[ia + 4], bA[ia + 5]
			local lo1, hi1 = cA1 < cA2 and cA1 or cA2, cA1 > cA2 and cA1 or cA2
			local invA = 1 / (cA2 - cA1)
			for ib = 1, nB, 6 do
				local pB, cB1, cB2, zB1, zB2 = bB[ib], bB[ib + 2], bB[ib + 3], bB[ib + 4], bB[ib + 5]
				local lo2, hi2 = cB1 < cB2 and cB1 or cB2, cB1 > cB2 and cB1 or cB2
				local ovLo = lo1 > lo2 and lo1 or lo2
				local ovHi = hi1 < hi2 and hi1 or hi2
				if ovHi > ovLo then
					-- Interpolate exact Z of both edges along the shared overlap [ovLo, ovHi] and
					-- clip to the sub-interval where |zA(c) - zB(c)| <= SLAB_Z so a sloping cliff wall
					-- can never bridge across a vertical drop onto a street below.
					local invB = 1 / (cB2 - cB1)
					local zALo = zA1 + (zA2 - zA1) * ((ovLo - cA1) * invA)
					local zAHi = zA1 + (zA2 - zA1) * ((ovHi - cA1) * invA)
					local zBLo = zB1 + (zB2 - zB1) * ((ovLo - cB1) * invB)
					local zBHi = zB1 + (zB2 - zB1) * ((ovHi - cB1) * invB)
					local dLo = zALo - zBLo
					local dHi = zAHi - zBHi
					if not ((dLo > SLAB_Z and dHi > SLAB_Z) or (dLo < -SLAB_Z and dHi < -SLAB_Z)) then
						local u0, u1 = 0.0, 1.0
						local dd = dHi - dLo
						if abs(dd) > 1e-6 then
							local invD = 1 / dd
							local ua = (-SLAB_Z - dLo) * invD
							local ub = (SLAB_Z - dLo) * invD
							if ua > ub then ua, ub = ub, ua end
							if ua > u0 then u0 = ua end
							if ub < u1 then u1 = ub end
						end
						if u1 > u0 + 1e-4 then
							local spanOv = ovHi - ovLo
							local cLo = ovLo + spanOv * u0
							local cHi = ovLo + spanOv * u1
							local tLo = (cLo - cA1) * invA
							local tHi = (cHi - cA1) * invA
							local tmin = tLo < tHi and tLo or tHi
							local tmax = tLo > tHi and tLo or tHi
							if tmin < 0 then tmin = 0 elseif tmin > 1 then tmin = 1 end
							if tmax < 0 then tmax = 0 elseif tmax > 1 then tmax = 1 end
							local bmin = floor(tmin * 255 + 0.5)
							local bmax = floor(tmax * 255 + 0.5)
							if not links then
								links = {}
							end
							local pl = links[pA]
							if not pl then
								pl = {}
								links[pA] = pl
							end
							local pn = #pl
							pl[pn + 1] = eA
							pl[pn + 2] = pB
							pl[pn + 3] = bmin
							pl[pn + 4] = bmax
						end
					end
				end
			end
		end
	end

	-- Merge rare non-slab borderEx records for this side.
	local ex = tile.borderEx and tile.borderEx[side]
	if ex then
		for i = 1, #ex, 5 do
			local srcPoly, srcEdge, dstPoly, bmin, bmax = ex[i], ex[i + 1], ex[i + 2], ex[i + 3], ex[i + 4]
			if dstPoly >= 1 and dstPoly <= nbrTile.np then
				if not links then
					links = {}
				end
				local pl = links[srcPoly]
				if not pl then
					pl = {}
					links[srcPoly] = pl
				end
				local dup = false
				for j = 1, #pl, 4 do
					if pl[j] == srcEdge and pl[j + 1] == dstPoly then
						dup = true
						break
					end
				end
				if not dup then
					local pn = #pl
					pl[pn + 1] = srcEdge
					pl[pn + 2] = dstPoly
					pl[pn + 3] = bmin
					pl[pn + 4] = bmax
				end
			end
		end
	end

	tile.xNbr[side] = nbrTile
	tile.xLinks[side] = links or false
	return tile.xLinks[side]
end

-- Unlink neighbor memos pointing at an evicted tile so GC can reclaim it immediately.
local function unlinkNeighborMemos(st, tile)
	local tiles = st.tiles
	local tx, ty = tile.tx, tile.ty
	for side = 0, 6, 2 do
		local nk = tileKey(tx + SIDE_DTX[side], ty + SIDE_DTY[side])
		local nbr = tiles[nk]
		if nbr then
			local opp = (side + 4) % 8
			if nbr.xNbr[opp] == tile then
				nbr.xNbr[opp] = nil
				nbr.xLinks[opp] = nil
			end
		end
	end
end

local function evictOne(targetKB, keepReader, limit, activeSt, activeChunkKey)
	local evicted = 0
	local chunkCapKB = targetKB > 0 and (activeSt and CHUNK_CACHE_KB or 0) or 0
	-- Enforce chunk and decoded-tile LRU caps independently during active search so hot
	-- decompressed chunks never steal budget from tiles; at Rest (activeSt == nil), drop
	-- decompressed chunk buffers too so resting memory trims cleanly to targetKB.
	while totalChunkKB > chunkCapKB or totalTileKB > targetKB do
		if limit and evicted >= limit then
			return true
		end
		local didEvict = false
		if totalChunkKB > chunkCapKB then
			local bestSt, bestKey, bestUsed = nil, nil, huge
			for _, st in pairs(states) do
				for ck, c in pairs(st.chunks) do
					if c and not (st == activeSt and ck == activeChunkKey) and c.used < bestUsed then
						bestSt, bestKey, bestUsed = st, ck, c.used
					end
				end
			end
			if bestSt then
				local c = bestSt.chunks[bestKey]
				totalChunkKB = totalChunkKB - c.sizeKB
				if totalChunkKB < 0 then totalChunkKB = 0 end
				bestSt.chunks[bestKey] = nil
				evicted = evicted + 1
				didEvict = true
			end
		end
		if not didEvict and totalTileKB > targetKB then
			-- Evict oldest unpinned tile across all maps (skip hot tiles during active search bursts).
			local minAge = (targetKB > 0 and activeSt) and 32 or 0
			local bestSt, bestKey, bestUsed = nil, nil, huge
			for _, st in pairs(states) do
				for tk, t in pairs(st.tiles) do
					if t and t.pin == 0 and (not keepReader or t ~= readerTile) and (lruClock - t.used) >= minAge and t.used < bestUsed then
						bestSt, bestKey, bestUsed = st, tk, t.used
					end
				end
			end
			if bestSt then
				local t = bestSt.tiles[bestKey]
				unlinkNeighborMemos(bestSt, t)
				totalTileKB = totalTileKB - t.sizeKB
				if totalTileKB < 0 then totalTileKB = 0 end
				bestSt.tiles[bestKey] = nil
				evicted = evicted + 1
				didEvict = true
			end
		end
		if not didEvict then
			return false
		end
	end
	return false
end

-- Read-only lookup: never decompresses, never decodes, never mutates LRU.
function TileStore.GetLoaded(st, tx, ty)
	local t = st.tiles[tileKey(tx, ty)]
	return t or nil
end

-- Read-only O(1) check: true only when tile (tx, ty) has not yet been decoded
-- or marked absent, and its containing chunk exists in packed data.
function TileStore.NeedsWarmup(st, tx, ty)
	if not st then return false end
	local tkey = tileKey(tx, ty)
	if st.tiles[tkey] ~= nil then return false end
	local chunks = st.D and st.D.packed and st.D.packed.chunks
	return chunks ~= nil and chunks[chunkKeyOf(tx, ty)] ~= nil
end

-- Fetch or decode tile (tx, ty) on demand; enforces LRU budget and increments Path.decodes.
function TileStore.GetTile(st, tx, ty)
	local tkey = tileKey(tx, ty)
	local existing = st.tiles[tkey]
	if existing ~= nil then
		if existing then
			lruClock = lruClock + 1
			existing.used = lruClock
			return existing
		end
		return nil
	end

	local ckey, localIdx = chunkKeyOf(tx, ty)
	local chunks = st.D.packed and st.D.packed.chunks
	local raw = chunks and chunks[ckey]
	if not raw then
		st.tiles[tkey] = false
		return nil
	end

	local chunk = st.chunks[ckey]
	if not chunk then
		local blob = decompressZlib(raw)
		if not blob or #blob < 9 then
			st.tiles[tkey] = false
			return nil
		end
		if byte(blob, 1) ~= 86 or byte(blob, 2) ~= 1 then -- 'V', version 1
			st.tiles[tkey] = false
			return nil
		end
		chunk = st.chunks[ckey]
		if chunk then
			lruClock = lruClock + 1
			chunk.used = lruClock
		else
			local nTiles = byte(blob, 3)
			local dir = {}
			for i = 0, nTiles - 1 do
				local o = 7 + i * 4
				dir[byte(blob, o)] = readU24(blob, o + 1)
			end
			local cSizeKB = #blob / 1024 + 0.5
			lruClock = lruClock + 1
			chunk = { blob = blob, dir = dir, sizeKB = cSizeKB, used = lruClock }
			st.chunks[ckey] = chunk
			totalChunkKB = totalChunkKB + cSizeKB
		end
	else
		lruClock = lruClock + 1
		chunk.used = lruClock
	end

	local P = ns.Path
	local capKB = (P and P.tileCacheKB) or 6144
	local tileOff = chunk.dir[localIdx]
	if not tileOff then
		st.tiles[tkey] = false
		if totalChunkKB > CHUNK_CACHE_KB then
			evictOne(capKB, true, nil, st, ckey)
		end
		return nil
	end

	checkpoint()
	local tile = decodeTileRecord(st, chunk.blob, tileOff)
	checkpoint()
	local existing = st.tiles[tkey]
	if existing then
		lruClock = lruClock + 1
		existing.used = lruClock
		return existing
	end
	lruClock = lruClock + 1
	tile.used = lruClock
	st.tiles[tkey] = tile
	totalTileKB = totalTileKB + tile.sizeKB

	-- Pre-link against any already-resident cardinal neighbors so read-only Sight never allocates.
	for side = 0, 6, 2 do
		local nbr = st.tiles[tileKey(tx + SIDE_DTX[side], ty + SIDE_DTY[side])]
		if nbr then
			TileStore.LinkSide(tile, side, nbr)
			TileStore.LinkSide(nbr, (side + 4) % 8, tile)
		end
	end

	if P then
		P.decodes = (P.decodes or 0) + 1
	end

	if totalTileKB > capKB or totalChunkKB > CHUNK_CACHE_KB then
		evictOne(capKB, true, nil, st, ckey)
	end
	return tile
end

-- Reader tile pinning (for Path.SurfacesAt).
function TileStore.KeepReader(st, tile)
	if readerTile == tile then
		return
	end
	readerState = st
	readerTile = tile
end

function TileStore.DropReader()
	readerState = nil
	readerTile = nil
end

function TileStore.GetReader()
	return readerState, readerTile
end

-- Lazy continent-level blob readers (0 allocation at InitMap, fully dropped at Idle!).
function TileStore.EnsureOffMesh(st)
	if st.offMeshBlob ~= nil then
		return st.offMeshBlob or nil
	end
	local D = st.D
	local blob = D.offMesh
	if not blob and D.packed and D.packed.offMesh then
		blob = decompressZlib(D.packed.offMesh)
	end
	if type(blob) ~= "string" or #blob < 42 then
		st.offMeshBlob = false
		st.nOffMesh = 0
		return nil
	end
	local n = floor(#blob / 42)
	-- Single O(N) pass: verify fromTileKey ascending order & index the tiny set of BIDIR links.
	local sorted, prevKey = true, -1
	local bidirFwd, bidirRev = nil, nil
	for i = 1, n do
		if (i % 512) == 0 then
			checkpoint()
			if st.offMeshBlob ~= nil then
				return st.offMeshBlob or nil
			end
		end
		local o = (i - 1) * 42 + 1
		local fKey = tileKey(readI16(blob, o), readI16(blob, o + 2))
		if fKey < prevKey then
			sorted = false
		end
		prevKey = fKey
		if (byte(blob, o + 37) % 2) == 1 then
			local fPoly = readU16(blob, o + 4)
			local tKey = tileKey(readI16(blob, o + 6), readI16(blob, o + 8))
			local tPoly = readU16(blob, o + 10)
			if not bidirFwd then
				bidirFwd, bidirRev = {}, {}
			end
			local fl = bidirFwd[tKey]
			if not fl then fl = {}; bidirFwd[tKey] = fl end
			local fn = #fl
			fl[fn + 1], fl[fn + 2], fl[fn + 3] = tPoly, i, -1
			local rl = bidirRev[fKey]
			if not rl then rl = {}; bidirRev[fKey] = rl end
			local rn = #rl
			rl[rn + 1], rl[rn + 2], rl[rn + 3] = fPoly, i, -1
		end
	end
	local head, nextIdx = nil, nil
	if not sorted then
		head, nextIdx = {}, {}
		for i = n, 1, -1 do
			if (i % 512) == 0 then
				checkpoint()
				if st.offMeshBlob ~= nil then
					return st.offMeshBlob or nil
				end
			end
			local o = (i - 1) * 42 + 1
			local fKey = tileKey(readI16(blob, o), readI16(blob, o + 2))
			nextIdx[i] = head[fKey] or 0
			head[fKey] = i
		end
	end
	st.offMeshBlob = blob
	st.nOffMesh = n
	st.offSorted = sorted
	st.bidirFwd = bidirFwd
	st.bidirRev = bidirRev
	st.offFwdHead = head
	st.offFwdNext = nextIdx
	return blob
end

function TileStore.TileOffFwd(st, tkey)
	local blob = TileStore.EnsureOffMesh(st)
	if not blob then
		return false
	end
	local list = nil
	if st.offSorted then
		local lo, hi = 1, st.nOffMesh
		while lo < hi do
			local mid = floor((lo + hi) * 0.5)
			local o = (mid - 1) * 42 + 1
			local k = tileKey(readI16(blob, o), readI16(blob, o + 2))
			if k < tkey then
				lo = mid + 1
			else
				hi = mid
			end
		end
		for i = lo, st.nOffMesh do
			local o = (i - 1) * 42 + 1
			if tileKey(readI16(blob, o), readI16(blob, o + 2)) ~= tkey then
				break
			end
			if not list then list = {} end
			local ln = #list
			list[ln + 1] = readU16(blob, o + 4)
			list[ln + 2] = i
			list[ln + 3] = 1
		end
	else
		local idx = st.offFwdHead and st.offFwdHead[tkey] or 0
		local nextIdx = st.offFwdNext
		while idx ~= 0 do
			local o = (idx - 1) * 42 + 1
			if not list then list = {} end
			local ln = #list
			list[ln + 1] = readU16(blob, o + 4)
			list[ln + 2] = idx
			list[ln + 3] = 1
			idx = nextIdx[idx]
		end
	end
	local bf = st.bidirFwd and st.bidirFwd[tkey]
	if bf then
		if not list then list = {} end
		local ln = #list
		for j = 1, #bf do
			list[ln + j] = bf[j]
		end
	end
	return list or false
end

function TileStore.TileOffRev(st, tkey)
	local blob = TileStore.EnsureOffMesh(st)
	if not blob then
		return false
	end
	if not st.offRevHead then
		local head, nextIdx = {}, {}
		for i = st.nOffMesh, 1, -1 do
			if (i % 512) == 0 then
				checkpoint()
				if st.offRevHead then
					break
				end
			end
			local o = (i - 1) * 42 + 1
			local toKey = tileKey(readI16(blob, o + 6), readI16(blob, o + 8))
			nextIdx[i] = head[toKey] or 0
			head[toKey] = i
		end
		if not st.offRevHead then
			st.offRevHead = head
			st.offRevNext = nextIdx
		end
	end
	local list = nil
	local idx = st.offRevHead[tkey] or 0
	local nextIdx = st.offRevNext
	while idx ~= 0 do
		local o = (idx - 1) * 42 + 1
		if not list then list = {} end
		local ln = #list
		list[ln + 1] = readU16(blob, o + 10)
		list[ln + 2] = idx
		list[ln + 3] = 1
		idx = nextIdx[idx]
	end
	local br = st.bidirRev and st.bidirRev[tkey]
	if br then
		if not list then list = {} end
		local ln = #list
		for j = 1, #br do
			list[ln + j] = br[j]
		end
	end
	return list or false
end

function TileStore.EnsureHazards(st)
	if st.hazBlob ~= nil then
		return st.hazBlob or nil
	end
	local D = st.D
	local blob = D.hazards
	if not blob and D.packed and D.packed.hazards then
		blob = decompressZlib(D.packed.hazards)
	end
	if type(blob) ~= "string" or #blob < 10 then
		st.hazBlob = false
		st.nHazards = 0
		return nil
	end
	local n = floor(#blob / 10)
	local head, rec, nextIdx = {}, {}, {}
	local origWx, origWy = st.origWx, st.origWy
	local cur = 0
	for i = 1, n do
		if (i % 256) == 0 then
			checkpoint()
			if st.hazBlob ~= nil then
				return st.hazBlob or nil
			end
		end
		local o = (i - 1) * 10 + 1
		local hx = origWx + readU16(blob, o) * 0.5
		local hy = origWy + readU16(blob, o + 2) * 0.5
		local r = byte(blob, o + 6)
		local tx0 = floor((hy - r - origWy) / TILE_SIDE)
		local tx1 = floor((hy + r - origWy) / TILE_SIDE)
		local ty0 = floor((hx - r - origWx) / TILE_SIDE)
		local ty1 = floor((hx + r - origWx) / TILE_SIDE)
		for tx = tx0, tx1 do
			for ty = ty0, ty1 do
				local tk = tileKey(tx, ty)
				cur = cur + 1
				rec[cur] = i
				nextIdx[cur] = head[tk] or 0
				head[tk] = cur
			end
		end
	end
	st.hazBlob = blob
	st.nHazards = n
	st.hazHead = head
	st.hazRec = rec
	st.hazNext = nextIdx
	return blob
end

function TileStore.TileHazards(st, tkey)
	local blob = TileStore.EnsureHazards(st)
	if not blob then
		return false
	end
	local idx = st.hazHead and st.hazHead[tkey] or 0
	if idx == 0 then
		return false
	end
	local list, rec, nextIdx = {}, st.hazRec, st.hazNext
	local n = 0
	while idx ~= 0 do
		n = n + 1
		list[n] = rec[idx]
		idx = nextIdx[idx]
	end
	return list
end

function TileStore.EnsureMacroHazards(st)
	if st.macroHazBlob ~= nil then
		return st.macroHazBlob or nil
	end
	local D = st.D
	local blob = D.macroHazards
	if not blob and D.packed and D.packed.macroHazards then
		blob = decompressZlib(D.packed.macroHazards)
	end
	if type(blob) == "string" and #blob >= 6 then
		st.macroHazBlob = blob
		st.nMacroHazards = floor(#blob / 6)
		return blob
	end
	st.macroHazBlob = false
	st.nMacroHazards = 0
	return nil
end

function TileStore.EnsureFloorPriors(st)
	if st.floorPriorsBlob ~= nil then
		return st.floorPriorsBlob or nil
	end
	local D = st.D
	local blob = D.floorPriors
	if not blob and D.packed and D.packed.floorPriors then
		blob = decompressZlib(D.packed.floorPriors)
	end
	if type(blob) == "string" and #blob >= 12 then
		st.floorPriorsBlob = blob
		st.nFloorPriors = floor(#blob / 12)
		return blob
	end
	st.floorPriorsBlob = false
	st.nFloorPriors = 0
	return nil
end

local function dropContinentCaches(st)
	st.macro = nil
	st.offMeshBlob = nil
	st.nOffMesh = nil
	st.offSorted = nil
	st.bidirFwd = nil
	st.bidirRev = nil
	st.offFwdHead = nil
	st.offFwdNext = nil
	st.offRevHead = nil
	st.offRevNext = nil
	st.hazBlob = nil
	st.nHazards = nil
	st.hazHead = nil
	st.hazRec = nil
	st.hazNext = nil
	st.macroHazBlob = nil
	st.nMacroHazards = nil
	st.floorPriorsBlob = nil
	st.nFloorPriors = nil
	local tiles = st.tiles
	if tiles then
		for tk, t in pairs(tiles) do
			if t == false then
				tiles[tk] = nil
			elseif t then
				t.offFwd = nil
				t.offRev = nil
				t.hazards = nil
			end
		end
	end
end

-- Check whether all promised packed counts are present (nav-load.rs C17 integrity rule).
function TileStore.ValidateMap(map, D)
	if type(D) ~= "table" or D.format ~= 6 then
		return false
	end
	if type(D.origWx) ~= "number" or type(D.origWy) ~= "number" then
		return false
	end
	local enc = C_EncodingUtil
	if D.packed and not (type(enc) == "table" and type(enc.DecompressString) == "function") then
		return false
	end
	if not D.part and type(D.packed) == "table" and type(D.counts) == "table" then
		for field, want in pairs(D.counts) do
			local tbl = D.packed[field]
			if type(tbl) ~= "table" then
				return false
			end
			local n = 0
			for _ in pairs(tbl) do
				n = n + 1
			end
			if n ~= want then
				return false
			end
		end
	end
	return true
end

local function wholeCounts(D)
	if type(D.packed) ~= "table" or type(D.counts) ~= "table" then
		return true
	end
	for field, want in pairs(D.counts) do
		local tbl = D.packed[field]
		if type(tbl) ~= "table" then
			return false
		end
		local n = 0
		for _ in pairs(tbl) do
			n = n + 1
		end
		if n ~= want then
			return false
		end
	end
	return true
end

TileStore.WholeCounts = wholeCounts

-- Load continent LoD addon on demand (never in combat).
function TileStore.EnsurePart(map, D)
	if not D.part or D.partReady then
		return true
	end
	if not wholeCounts(D) then
		if (InCombatLockdown and InCombatLockdown()) or D.partTried then
			return false
		end
		D.partTried = true
		local load = C_AddOns and C_AddOns.LoadAddOn
		if load then
			local P = Polestar
			if type(P) == "table" and type(P.LoadNoted) == "function" then
				P.LoadNoted(load, D.part)
			else
				pcall(load, D.part)
			end
		end
		if not wholeCounts(D) then
			if PolestarPathData then
				PolestarPathData[map] = nil
			end
			return false
		end
	end
	D.partReady = true
	return true
end

-- Keep through traffic away from exposed sentries. Paths into or out of
-- a guarded destination can still use the penalized approach.
function TileStore.GuardCrossing(guards, prof, x, y, X, Y, pad, from, to)
	if not guards or not prof then return false end
	for i = 1, #guards do
		local d = guards[i]
		local r = d[3] + pad
		local through = not from or ((from.x-d[1])^2 + (from.y-d[2])^2 >= r*r
			and (to.x-d[1])^2 + (to.y-d[2])^2 >= r*r)
		if through and prof ~= d[4] and math.min(x, X)-r < d[1] and math.max(x, X)+r > d[1]
			and math.min(y, Y)-r < d[2] and math.max(y, Y)+r > d[2] then
			local dx, dy = X-x, Y-y
			local t = math.max(0, math.min(1,((d[1]-x)*dx+(d[2]-y)*dy)/math.max(1e-8, dx*dx+dy*dy)))
			if (x+t*dx-d[1])^2 + (y+t*dy-d[2])^2 < r*r then return true end
		end
	end
	return false
end

-- Segment intersection in world yards. A face blocks the climb only.
function TileStore.CutBlocked(cuts, x, y, z, X, Y, Z)
	if not cuts then return false end
	for i = 1, #cuts do
		local c = cuts[i]
		if (not z or not Z or (z >= c[5] and z <= c[6] and Z >= c[5] and Z <= c[6] and (c[7] or Z - z > .5))) then
			local ax, ay, bx, by = c[1], c[2], c[3], c[4]
			local s = (bx-ax)*(y-ay) - (by-ay)*(x-ax)
			local t = (bx-ax)*(Y-ay) - (by-ay)*(X-ax)
			if s*t <= 0 and (s ~= 0 or t ~= 0)
				and ((X-x)*(ay-y) - (Y-y)*(ax-x))*((X-x)*(by-y) - (Y-y)*(bx-x)) <= 0 then
				return true
			end
		end
	end
	return false
end

function TileStore.InitMap(map, D)
	if not D or D.format ~= 6 then
		return nil
	end
	if not TileStore.EnsurePart(map, D) then
		return nil
	end
	local C = D.cells or 128
	local st = {
		map = map,
		D = D,
		origWx = D.origWx,
		origWy = D.origWy,
		tileSize = D.tileSize or TILE_SIDE,
		voxel = D.voxel or VOXEL,
		chunkSpan = D.chunkSpan or CHUNK_SPAN,
		macroSpan = D.macroSpan or D.chunkSpan or CHUNK_SPAN,
		swim = D.swim or 1.482,
		-- ADT zone grid metadata
		cx0 = D.cx0 or 0,
		cy0 = D.cy0 or 0,
		nx = D.nx or 0,
		ny = D.ny or 0,
		C = C,
		adtX0 = (D.cx0 or 0) * ADT_TILE,
		adtY0 = (D.cy0 or 0) * ADT_TILE,
		adtCs = ADT_TILE / C,
		zoned = D.zone ~= nil,
		-- Pager tables
		tiles = {},
		chunks = {},
		-- Dynamic player trail overlay (populated by SetTrail)
		trail = nil,
		trailMemo = nil,
	}
	-- Only the reviewed wide sentry disks need a segment test in addition
	-- to ordinary town pricing. A passage must stay usable in either direction.
	for _, hub in ipairs(D.hubs or {}) do
		if not hub.passage then
			for _, disk in ipairs(hub.disks) do
				if disk[4] then
					st.guards = st.guards or {}
					st.guards[#st.guards+1] = {disk[1], disk[2], disk[4], hub.side}
				end
			end
		end
	end
	st.cuts = {}
	for _, c in ipairs(D.cuts or {}) do
		local x, y = TileStore.WorldToTile(st, c[1], c[2])
		local X, Y = TileStore.WorldToTile(st, c[3], c[4])
		for tx = math.min(x, X)-1, math.max(x, X)+1 do
			for ty = math.min(y, Y)-1, math.max(y, Y)+1 do
				local k = tileKey(tx, ty)
				local list = st.cuts[k] or {}
				list[#list+1], st.cuts[k] = c, list
			end
		end
	end
	states[map] = st
	return st
end

function TileStore.State(map)
	local st = states[map]
	if st then
		return st
	end
	local D = PolestarPathData and PolestarPathData[map]
	if not D or D.format ~= 6 then
		return nil
	end
	return TileStore.InitMap(map, D)
end

-- Non-loading State lookup: returns state ONLY if already resident (never calls C_AddOns.LoadAddOn!).
function TileStore.StateIfResident(map)
	local st = states[map]
	if st then
		return st
	end
	local D = PolestarPathData and PolestarPathData[map]
	if not D or D.format ~= 6 then
		return nil
	end
	if D.part and not D.partReady then
		if not wholeCounts(D) then
			return nil
		end
		D.partReady = true
	end
	return TileStore.InitMap(map, D)
end

-- Metadata-only zone/hub lookup helper (reads Nav<map>.lua tables without loading continent part addons).
local metaProxy = { D = nil, C = 128, cx0 = 0, cy0 = 0, nx = 0, ny = 0, adtX0 = 0, adtY0 = 0, adtCs = ADT_TILE / 128, zoned = false }
local function metaStateFor(map)
	local st = states[map]
	if st then
		return st
	end
	local D = PolestarPathData and PolestarPathData[map]
	if not D or D.format ~= 6 then
		return nil
	end
	local C = D.cells or 128
	metaProxy.D = D
	metaProxy.C = C
	metaProxy.cx0 = D.cx0 or 0
	metaProxy.cy0 = D.cy0 or 0
	metaProxy.nx = D.nx or 0
	metaProxy.ny = D.ny or 0
	metaProxy.adtX0 = (D.cx0 or 0) * ADT_TILE
	metaProxy.adtY0 = (D.cy0 or 0) * ADT_TILE
	metaProxy.adtCs = ADT_TILE / C
	metaProxy.zoned = D.zone ~= nil
	return metaProxy
end

function TileStore.ZoneAtMap(map, wx, wy)
	local st = metaStateFor(map)
	return st and TileStore.ZoneAt(st, wx, wy) or nil
end

function TileStore.ZoneTileMap(map, wx, wy)
	local st = metaStateFor(map)
	if not st then return nil end
	return TileStore.ZoneTile(st, wx, wy)
end

function TileStore.HubAtMap(map, wx, wy, profile)
	local st = metaStateFor(map)
	if not st then return nil end
	return TileStore.HubAt(st, wx, wy, profile)
end

-- ZoneAt / ZoneTile supporting both legacy RLE-B64 and raw 512-byte u16 LE MCNK zone strings.
local function locateZoneCell(st, wx, wy)
	if not st.zoned or st.nx == 0 or st.ny == 0 then
		return nil, nil
	end
	local C = st.C
	local gx = floor((wx - st.adtX0) / st.adtCs)
	local gy = floor((wy - st.adtY0) / st.adtCs)
	if gx < 0 or gy < 0 or gx >= st.nx * C or gy >= st.ny * C then
		return nil, nil
	end
	local k = floor(gx / C) * st.ny + floor(gy / C)
	local q = floor((gx % C) * 16 / C) * 16 + floor((gy % C) * 16 / C)
	return k, q
end

local function isRawZone512(D, s)
	if #s ~= 512 then
		return false
	end
	if D.zoneFormat == "u16le" then
		return true
	end
	if D.zoneFormat == "rle" then
		return false
	end
	return byte(s, 2) < 43
end

function TileStore.ZoneAt(st, wx, wy)
	local k, q = locateZoneCell(st, wx, wy)
	if not k then
		return nil
	end
	local s = st.D.zone and st.D.zone[k + 1]
	if not s then
		return nil
	end
	if isRawZone512(st.D, s) then
		local v = readU16(s, q * 2 + 1)
		return v ~= 0 and v or nil
	end
	local i, n, value = 1, -1, 0
	local len = #s
	while i <= len do
		local a = B64[byte(s, i)]
		if not a then
			return nil
		end
		if a < 48 then
			value = a * 64 + (B64[byte(s, i + 1)] or 0)
			n, i = n + 1, i + 2
		else
			n, i = n + a - 47, i + 1
		end
		if n >= q then
			return value ~= 0 and value or nil
		end
	end
	return nil
end

function TileStore.ZoneTile(st, wx, wy)
	local k = locateZoneCell(st, wx, wy)
	if not k then
		return nil
	end
	local s = st.D.zone and st.D.zone[k + 1]
	if not s then
		return nil
	end
	local out = {}
	if isRawZone512(st.D, s) then
		-- Convert 512-byte u16 LE to Danger.lua's expected 512-byte u16 BE layout.
		for q = 0, 255 do
			local b0, b1 = byte(s, q * 2 + 1, q * 2 + 2)
			out[q + 1] = char(b1, b0)
		end
	else
		local n, q, i, pair = 0, 0, 1, "\0\0"
		local len = #s
		while i <= len and q < 256 do
			local a, reps = B64[byte(s, i)], 1
			if not a then
				break
			end
			if a < 48 then
				local val = a * 64 + (B64[byte(s, i + 1)] or 0)
				pair, i = char(floor(val / 256), val % 256), i + 2
			else
				reps, i = a - 47, i + 1
			end
			if q + reps > 256 then
				reps = 256 - q
			end
			n, q = n + 1, q + reps
			out[n] = rep(pair, reps)
		end
		if q < 256 then
			out[n + 1] = rep("\0\0", 256 - q)
		end
	end
	local ny = st.ny
	return concat(out), 16 * (st.cx0 + floor(k / ny)), 16 * (st.cy0 + (k % ny))
end

function TileStore.HubAt(st, wx, wy, profile, pad)
	local hubs = st.D.hubs
	local Costs = ns.Costs
	profile = Costs and Costs.Profile(profile) or profile
	if not (hubs and profile and wx and wy) then
		return nil
	end
	local p = pad or 0
	for i = 1, #hubs do
		local hub = hubs[i]
		local hSide = Costs and Costs.Profile(hub.side) or hub.side
		if hSide and hSide ~= profile then
			local disks = hub.disks
			if disks then
				for j = 1, #disks do
					local d = disks[j]
					local dx, dy = wx - d[1], wy - d[2]
					local r = d[3] + p
					if dx * dx + dy * dy <= r * r then
						return hub.id, hub.name
					end
				end
			end
		end
	end
	return nil
end

-- Lifecycle & LRU eviction hooks (Rest / Idle / TrimRegions / Reset / ClearCaches).
function TileStore.Rest(_, limit)
	local P = ns.Path
	-- Keep decoded tiles/chunks up to cacheKB across active walks (matching Path.restSeconds = 300s);
	-- never invoke Search.Release(nil) here or the spare scratch arena is dropped before Path.spareSeconds.
	local restKB = (P and (P.restTileKB or P.tileCacheKB)) or 4096
	local stepLimit = (limit or (P and P.evictPerFrame) or 8) * 16
	return evictOne(restKB, true, stepLimit)
end

function TileStore.Idle(limit)
	local P = ns.Path
	local stepLimit = (limit or (P and P.evictPerFrame) or 8) * 16
	for _, st in pairs(states) do
		dropContinentCaches(st)
		local tiles = st.tiles
		if tiles then
			for _, t in pairs(tiles) do
				if t and t.pin and t.pin > 0 then
					t.pin = 0
				end
			end
		end
	end
	for i = #decScratchPool, 2, -1 do
		if not decScratchPool[i].busy then
			table.remove(decScratchPool, i)
		end
	end
	return evictOne(0, true, stepLimit)
end

function TileStore.TrimRegions(keep, limit)
	local P = ns.Path
	local targetKB = (keep and keep > 0) and ((P and (P.restTileKB or P.tileCacheKB)) or 4096) or 0
	local stepLimit = (limit or (P and P.evictPerFrame) or 8) * 16
	local more = evictOne(targetKB, keep and keep > 0, stepLimit)
	if (not keep or keep <= 0) and not more then
		for _, st in pairs(states) do
			local tiles = st.tiles
			if tiles then
				for tk, t in pairs(tiles) do
					if t == false then
						tiles[tk] = nil
					end
				end
			end
		end
	end
	return more
end

function TileStore.ClearCaches()
	for _, st in pairs(states) do
		st.tiles = {}
		st.chunks = {}
		dropContinentCaches(st)
		st.trail = nil
		st.trailMemo = nil
	end
	totalTileKB = 0
	totalChunkKB = 0
	readerState = nil
	readerTile = nil
end

function TileStore.Reset()
	TileStore.ClearCaches()
	states = {}
end

function TileStore.CacheStats()
	return totalTileKB, totalChunkKB
end

function TileStore.Prefetch(map, wx, wy)
	local st = TileStore.State(map)
	if not st then
		return nil
	end
	local tx, ty = TileStore.WorldToTile(st, wx, wy)
	local existing = TileStore.GetLoaded(st, tx, ty)
	if existing then
		return existing
	end
	return TileStore.GetTile(st, tx, ty)
end
