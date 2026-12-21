-- Loaded last in the offline navigation pack. Use the same zone frames,
-- player state, walk jobs and movement samples as an addon run.
local _, ns = ...
local G = ns.PathGrid
local w, N, C = stub.world, Polestar.Nav, Polestar.Compat
local Path = Polestar_NavEngine
local abs, sqrt = math.abs, math.sqrt

local function distance(a, b)
	return sqrt((a.x-b.x)^2 + (a.y-b.y)^2)
end

local function locate(st, x, y, z)
	local k, cell = G.locate(st, x, y)
	if not k then return end
	local node = G.standing(st, k, cell, z)
	if not node then return end
	local g = G.grid(st, k)
	return G.zOf(g, node), G.CLS[g.kind:byte(node+1)] % 8 == 4
end

-- Inspect only resident metadata. A missing label neither picks a nearby
-- map nor counts as a border crossing.
local function missingZone(st, p)
	local k, cell = G.locate(st, p.x, p.y)
	if not k then return "outside grid" end
	local d = st.D
	if not ((d.grid and d.grid[k+1]) or (d.packed and d.packed.grid and d.packed.grid[k+1])) then
		return "no grid tile"
	end
	if not (d.zone and d.zone[k+1]) then return "no zone tile" end
	local ok, id = pcall(G.zoneAt, st, k, cell)
	if ok and not id then return "no zone id" end
	return "zone unavailable"
end

local function failedZone(p, reason, map)
	return nil,nil,nil,{at={p.x,p.y,p.z}, reason=reason, map=map}
end

local function zone(st, c, p)
	local m = N.danger.ZoneAt(c, p.x, p.y)
	if not m then return failedZone(p, missingZone(st,p)) end
	if not stub.walkMaps[m] then return failedZone(p, "missing frame", m) end
	local u,v = C.WorldToMap(c, p.x, p.y, m)
	if not u or not v then return failedZone(p, "projection failed", m) end
	local cc,x,y = C.MapToWorld(m, u, v)
	if cc == c and x and y and abs(x-p.x)<.05 and abs(y-p.y)<.05 then return m,u,v end
	return failedZone(p, "round trip failed", m)
end

-- Keep independent measurements of where the simulated player stands and
-- which height (if any) the addon can observe. Do not repair a missing
-- surface by moving the player to the nearest neighbouring cell.
local function move(q, st, record, folder)
	local p = { x=q.from.x, y=q.from.y, z=q.from.z }
	local m,u,v,issue = zone(st,q.c,p)
	local goal,tx,ty,goalIssue = zone(st,q.c,q.to)
	if not (m and goal) then
		record.zoneFailure = {start=issue, goal=goalIssue}
		return "no zone"
	end
	local stepOn, why, inside
	if folder then
		stepOn, why, inside = stub.worldGround(folder, q.c, p)
		if not stepOn then return why end
	end
	local function place()
		w.moveTo(m,u,v)
		w.z = q.blind and 0 or p.z
		if not stepOn then inside = select(2,locate(st,p.x,p.y,p.z)) end
		w.indoors = inside or false
	end
	place()
	stub.advance(1)
	N.Sample()
	N.SetTarget(goal,tx,ty,"Goal",nil,nil,q.to.z)
	stub.fire("ZONE_CHANGED_NEW_AREA")
	local c,x,y = N.GetTargetWorld()
	if c~=q.c or not x or abs(x-q.to.x)>.05 or abs(y-q.to.y)>.05 then return "target mismatch" end
	for _=1,100 do N.Sample(); stub.advance(.05) end

	local dx,dy,still,changed = nil,nil,0,-math.huge
	record.startZone,record.goalZone = m,goal
	record.reversals,record.nearBorder,record.changes,record.walked = 0,0,0,0
	local function remaining()
		record.left,record.dz = distance(p,q.to),abs(p.z-q.to.z)
	end
	local function measure(t)
		record.seconds = t
		remaining()
		if record.left^2 + record.dz^2 <= 25 then
			record.state = N.Sample()
			return "reached"
		end
	end
	local arrived = measure(0)
	if arrived then return arrived end
	local step = q.speed / q.hz
	for tick=1,q.hz*q.seconds do
		local t = tick/q.hz
		for _=1,20/q.hz do N.Sample(); stub.advance(.05) end
		local leg = N.travel.CurrentLeg()
		if leg and leg.kind ~= "walk" then record.vehicle=leg.kind; return "transit" end
		local state,_,_,nx,ny = N.Sample()
		if not nx then
			-- A terminal refinement or a route change may need several
			-- frames at the same position before it can return a walk.
			record.pauses = (record.pauses or 0)+1
			for _=1,60 do
				stub.advance(.05)
				local nextState,_,_,x,y = N.Sample()
				state,nx,ny = nextState,x,y
				record.waitFrames = (record.waitFrames or 0)+1
				if nx then break end
			end
			if not nx then
				record.state,record.at,record.height = state,{p.x,p.y,p.z},C.PlayerHeight()
				return "lost"
			end
		end
		if state == "arrived" then
			record.state,record.at = state,{p.x,p.y,p.z}
			return record.dz > 5 and "height mismatch" or "radius"
		end
		if N.noWalk then record.unmapped = true end
		local d = sqrt(nx*nx+ny*ny)
		still = d < .5/q.hz and still+1 or 0
		if still >= 5*q.hz then return "stalled" end
		if d >= 1 then
			if dx and nx*dx+ny*dy < -0.86602540378444*d then
				record.reversals = record.reversals+1
				if t-changed <= 10 then record.nearBorder = record.nearBorder+1 end
			end
			dx,dy = nx/d,ny/d
		end
		-- Sample the floor along the entire move, even at slow update rates.
		-- Only the tick boundaries have a map sample, even with a trace.
		local lastX,lastY,lastZ = p.x,p.y,p.z
		local run = math.min(d,step)
		local slices = math.ceil(run/1.4)
		for _=1,slices do
			local px,py = p.x+nx/d*run/slices,p.y+ny/d*run/slices
			local z
			if stepOn then z,why,inside = stepOn(px,py) else z = locate(st,px,py,p.z) end
			if not z or abs(z-p.z)>10 then
				-- The earlier slices of this tick already count as walked.
				remaining()
				record.at = {px,py,p.z,z}
				return why or (z and "height jump" or "missing ground")
			end
			p.x,p.y,p.z = px,py,z
			record.walked = record.walked+run/slices
			if q.trace then record.trace[#record.trace+1]={px,py,z} end
		end
		local old = m
		m,u,v,issue = zone(st,c,p)
		if not m then
			remaining()
			record.zoneFailure = {last={at={lastX,lastY,lastZ},map=old}, step=issue, seconds=t}
			return "no zone"
		end
		place()
		if m ~= old then
			changed,record.changes=t,record.changes+1
			stub.fire("ZONE_CHANGED_NEW_AREA")
		end
		if measure(t) then return "reached" end
	end
	return "timeout"
end

function stub.worldWalk(q, folder)
	N.ClearTarget()
	w.faction = q.faction
	w.race = q.faction == "Alliance" and "Human" or "Orc"
	w.raceName = w.race
	w.setLevel(q.level)
	Polestar.CharState().flags.taxiSeen = {[0]=true,[1]=true}
	local st = assert(G.State(q.c), "missing walking map")
	local from = { x=q.from.x, y=q.from.y, map=q.c }
	if not q.blind then from.z=q.from.z end
	local to = { x=q.to.x, y=q.to.y, z=q.to.z, map=q.c }
	local D = N.danger
	local danger = D.Table(q.level,D.ZoneAt(q.c,from.x,from.y),D.ZoneAt(q.c,to.x,to.y))
	-- Use Walk's prices on the way into or out of a hostile town.
	-- Its streets cost the usual amount. Faction restrictions still apply.
	local home = Path.HubAt and (Path.HubAt(q.c,from.x,from.y,q.faction) or Path.HubAt(q.c,to.x,to.y,q.faction))
	local line,price,_,job = Path.FindSync(q.c,from,to,{
		profile=q.faction, style="balanced", walkLevel=q.level, danger=danger, homeHub=home and true or nil,
	})
	local r = { id=q.id, state="refused", grid=folder and true or nil }
	if line then
		local last = line[#line]
		r.yards,r.cost,r.wet = job.yards,price,line.wet
		r.left = distance(last,to)
		r.dz = last.z and abs(last.z-to.z)
		r.state = job.reached and "partial" or not job.walkChecked and "unchecked" or "checked"
		r.rides = 0
		if q.trace then r.line={} end
		for i,p in ipairs(line) do
			local ride = i>1 and p.rideFrom==line[i-1]
			if ride then r.rides = r.rides+1 end
			if q.trace then r.line[i] = {p.x,p.y,p.z,ride or nil} end
		end
	else
		r.reason=price
	end
	if q.motion then
		local movement = {}
		if q.trace then movement.trace={{q.from.x,q.from.y,q.from.z}} end
		movement.result=move(q,st,movement,folder)
		r.motion=movement
	end
	emit(r)
end
