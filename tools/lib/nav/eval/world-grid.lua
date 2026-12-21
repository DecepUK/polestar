-- Offline only. Follow the actual linked surface across each column boundary.
-- A jump, lift or fall needs its own movement model. Stop and name it instead
-- of resetting the player to the nearest height on the far side.
local floor, abs = math.floor, math.abs
local function word(s, i)
	local a,b,c,d = s:byte(i,i+3)
	return a + 256*(b + 256*(c + 256*d))
end

local function tiles(folder, map)
	local pages, slot = {}, 0
	return function(i,j)
		local key = map.."_"..floor(i/256).."_"..floor(j/256)
		local data = pages[key]
		if not data then
			local f = io.open(folder.."/"..key, "rb")
			if not f then return end
			data = f:read("*a")
			f:close()
			if pages[slot] then pages[pages[slot]] = nil end
			pages[key], pages[slot], slot = data, key, (slot+1)%4
		end
		local at = (j%256*256 + i%256)*4 + 1
		local p, last = word(data,at) + 1, word(data,at+4)
		local levels = {}
		while p <= last do
			local z = word(data,p)
			if z >= 2^31 then z = z - 2^32 end
			local flags = data:byte(p+4)
			levels[#levels+1] = {
				z=z/10000, blocked=flags>=128, water=flags%32>=16, inside=flags%16>=8,
				links=data:sub(p+5,p+12),
			}
			p = p+13
		end
		return levels
	end
end

local function grid(x)
	-- Integer boundaries belong to the south or east column.
	local n = 8192 - x*12/25
	local k = floor(n+.5)
	return abs(n-k) < 1e-10 and k or n
end

local function direction(di,dj)
	if dj == 0 then return di > 0 and 0 or 4 end
	if dj > 0 then return 2-di end
	return 6+di
end

local special = { [1]="steep", [2]="swim", [3]="jump", [6]="climb" }
local function transition(lookup, surface, i,j, di,dj)
	local d = direction(di,dj)
	local link = surface.links:byte(1+d)
	if link == 255 then return nil, "no link" end
	local kind = floor(link/32)
	if kind ~= 0 and kind ~= 7 then return nil, special[kind] or "special link" end
	local levels = lookup(i+di,j+dj)
	if not levels then return nil, "outside sample" end
	local nextSurface = levels[link%32+1]
	if not nextSurface or nextSurface.blocked then return nil, "invalid link" end
	if nextSurface.water then return nil, "swim" end
	return nextSurface
end

-- Substeps are at most 1.4 yd, less than one 25/12 yd column. A diagonal
-- substep usually crosses two ordinary faces in a definite order. Only
-- an actual corner tie takes the direct diagonal link.
local function sweep(lookup, s, u,v, U,V)
	local i,j = floor(u),floor(v)
	local di,dj = floor(U)-i,floor(V)-j
	assert(abs(di)<=1 and abs(dj)<=1, "oversized movement step")
	if di==0 and dj==0 then return s end
	if di==0 or dj==0 then return transition(lookup,s,i,j,di,dj) end
	local a = ((di>0 and i+1 or i)-u)/(U-u)
	local b = ((dj>0 and j+1 or j)-v)/(V-v)
	if abs(a-b)<1e-9 then return transition(lookup,s,i,j,di,dj) end
	local x,y = a<b and di or 0, a<b and 0 or dj
	local mid, why = transition(lookup,s,i,j,x,y)
	if not mid then return nil, why end
	return transition(lookup,mid,i+x,j+y,di-x,dj-y)
end

function stub.worldGround(folder, map, p)
	local lookup = tiles(folder,map)
	local u,v = grid(p.y),grid(p.x)
	local levels = lookup(floor(u),floor(v))
	if not levels then return nil, "outside sample" end
	local s
	for _, level in ipairs(levels) do
		if not level.blocked and not level.water and abs(level.z-p.z)<=.1 then
			if s then return nil, "ambiguous start" end
			s = level
		end
	end
	if not s then return nil, "missing start" end
	return function(x,y)
		local U,V = grid(y),grid(x)
		local nextSurface,why = sweep(lookup,s,u,v,U,V)
		if not nextSurface then return nil, why end
		u,v,s = U,V,nextSurface
		return s.z, nil, s.inside
	end, nil, s.inside
end

-- Expose the stepper to synthetic offline tests.
stub.worldSweep = sweep
