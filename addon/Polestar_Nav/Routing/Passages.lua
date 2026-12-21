-- Short turns in a mountain pass can lie right on the edge of a wall.
-- Keep the surrounding route and look for a nearby point that connects
-- both walks on the same detailed floor. Missing pages leave the turn alone.
local _, ns = ...
local Grid = ns.PathGrid
local tick = Grid.tick
local checkpoint = ns.Path and ns.Path.Checkpoint or tick
local floor, abs, sqrt, min, huge = math.floor, math.abs, math.sqrt, math.min, math.huge
local byte = string.byte
local EPS = 1e-9
local END, STEP, BAND = 14, 26, 43 -- sixteenths of a yard, after rounding
local function finite(n) return type(n) == "number" and n > -huge and n < huge end
local function position(p)
	return type(p) == "table" and finite(p.x) and finite(p.y)
		and abs(p.x) < 17066.66 and abs(p.y) < 17066.66
end
local function valid(p)
	return position(p) and finite(p.z) and abs(p.z) < 2047
end
local function snap(r)
	local n = floor(r + .5)
	if abs(r - n) <= EPS then return n end
	return r
end
local function at(p) return snap(8192 - p.y * 12/25), snap(8192 - p.x * 12/25) end
-- The first positive-length interval of the outgoing segment. At a pin exactly
-- on a seam, an incoming segment can own a different cell. Check that join.
local function side(x, X)
	local n = floor(x)
	if x == n and X < x then return n - 1 end
	return n
end
local function id(i,j) return floor(j/16)*1024 + floor(i/16) end
local function opposite(d) return d < 4 and d+4 or d-4 end
local pow = {[0]=1,2,4,8,16,32,64,128}
local function bit(mask,d) return mask % (2*pow[d]) >= pow[d] end
local function dir(di,dj)
	if di == 1 then return dj == 0 and 0 or dj == 1 and 1 or 7 end
	if di == -1 then return dj == 0 and 4 or dj == 1 and 3 or 5 end
	return dj == 1 and 2 or 6
end
local function length(a,b) return sqrt((a.x-b.x)^2 + (a.y-b.y)^2) end

-- Each page holds the height, walking links and wall faces of 256 columns.
-- Stacked columns have a short list of floors. A sparse list at the end
-- identifies jumps near walls where there may be room to walk around.
local function word(raw,k) return byte(raw,k)+256*byte(raw,k+1) end
local function floorAt(raw,k,slot)
	local z=byte(raw,k)+256*byte(raw,k+256)
	if z==65535 then
		local p=1025+byte(raw,k+512)+256*byte(raw,k+768)
		if slot>=byte(raw,p) then return end
		p=p+1+slot*4
		return word(raw,p)-32768,byte(raw,p+2),byte(raw,p+3)
	end
	if z~=0 and slot==0 then return z-32768,byte(raw,k+512),byte(raw,k+768) end
end
local function validate(raw)
	if #raw<1026 then return false end
	local start=#raw-1-3*word(raw,#raw-1)
	if start<1025 then return false end
	local cursor=1025
	for k=1,256 do
		if byte(raw,k)==255 and byte(raw,k+256)==255 then
			local p=1025+byte(raw,k+512)+256*byte(raw,k+768)
			if p~=cursor or p>=start then return false end
			local n=byte(raw,p)
			if n<2 or n>31 or p+4*n>=start then return false end
			cursor=p+1+4*n
			local previous=0
			for off=p+1,cursor-1,4 do
				local h=word(raw,off)
				if h<=previous or h==65535 or byte(raw,off+2)==0 then return false end
				previous=h
			end
		end
	end
	if cursor~=start then return false end
	local previous=-1
	for p=start,#raw-2,3 do
		local col,slot,mask=byte(raw,p,p+2)
		local key=col*256+slot
		if key<=previous or mask==0 then return false end
		previous=key
		local h,w,r=floorAt(raw,col+1,slot)
		if not h or w==0 then return false end
		for d=0,7 do
			if bit(mask,d) and (d%2==1 or bit(w,d) or bit(r,d)) then return false end
		end
	end
	return raw
end

local function page(t,k)
	local raw=t[k]
	if raw==nil then
		raw=Grid.blob(t.pages,k,validate) or false
		t[k]=raw
	end
	return raw
end

-- Dense four-plane chunk, or a sorted short list of surfaces for a column.
-- The generator has already checked that nearest encoded height selects the
-- exact target and reciprocal source for every stored WALK link.
local function lookup(t,i,j,h,limit)
	if i<0 or j<0 or i>=16384 or j>=16384 then return end
	local v=page(t,id(i,j))
	if not v then return end
	local k=(j%16)*16+i%16+1
	local z=byte(v,k)+256*byte(v,k+256)
	if z==0 then return end
	local w,s=byte(v,k+512),byte(v,k+768)
	if z~=65535 then
		z=z-32768
		if abs(z-h)<=limit then return z,w,s end
		return
	end
	local pos=1025+w+256*s
	local n=byte(v,pos)
	if not n or n<2 or n>31 or pos+4*n>#v then return end
	local best,walk,wall
	local gap=huge
	for p=pos+1,pos+4*n,4 do
		local a,b,u,r=byte(v,p,p+3)
		z=a+256*b-32768
		local d=abs(z-h)
		if d==gap then
			best=nil
		elseif d<gap then
			gap,best,walk,wall=d,z,u,r
		end
	end
	if best and gap<=limit then return best,walk,wall end
end
local function marked(t,i,j,h,d)
	local raw=page(t,id(i,j))
	if not raw then return end
	local n=word(raw,#raw-1)
	if n==0 then return end
	local start=#raw-1-3*n
	local col=(j%16)*16+i%16
	local lo,hi=0,n-1
	-- Search by column. Compare the actual signed height only for
	-- that column's marked floor entries, never by raw grid layer.
	while lo<=hi do
		local mid=floor((lo+hi)/2)
		local p=start+3*mid
		local c,slot,mask=byte(raw,p,p+2)
		if c<col then lo=mid+1
		elseif c>col then hi=mid-1
		else
			local z=floorAt(raw,col+1,slot)
			if z==h then return bit(mask,d) end
			if z<h then lo=mid+1 else hi=mid-1 end
		end
	end
end
local function isJump(t,i,j,z,d,I,J)
	if d%2==1 or not marked(t,i,j,z,d) then return end
	local h=lookup(t,I,J,z,STEP)
	return h and marked(t,I,J,h,opposite(d)) and lookup(t,i,j,h,STEP)==z
end
-- A crossing can meet a raised surface at a face or just touch
-- its corner. A diagonal must have exactly one such side.
local function rise(t,i,j,z,w,r,I,J)
	local d=dir(I-i,J-j)
	if bit(w,d) or bit(r,d) then return end
	local h,u,s=lookup(t,I,J,z,2*BAND)
	if h and h-z>BAND and u~=0 and not bit(u,opposite(d)) and not bit(s,opposite(d))
		and lookup(t,i,j,h,2*BAND)==z then return {i=I,j=J,z=h} end
end
local function step(t,i,j,z,w,r,I,J,diagnose)
	local di,dj=I-i,J-j
	if di==0 and dj==0 then return z,w,r end
	if abs(di)>1 or abs(dj)>1 then return nil,"gap" end
	local d=dir(di,dj)
	if not bit(w,d) then
		if not bit(r,d) then
			if diagnose and isJump(t,i,j,z,d,I,J) then return nil,"verified-jump" end
			if diagnose and t.lift and w~=0 then
				local high
				if d%2==0 then
					high=rise(t,i,j,z,w,r,I,J)
				else
					local x=rise(t,i,j,z,w,r,I,j)
					local y=rise(t,i,j,z,w,r,i,J)
					if not (x and y) then high=x or y end
				end
				if high then return nil,"ledge",high end
			end
			return nil,"closed"
		end
		-- A wall face is on the source side. Its other side may
		-- have no walkable surface.
		return nil,"wall"
	end
	local h,u,s=lookup(t,I,J,z,STEP)
	if not h or not bit(u,opposite(d)) then return nil,"unknown" end
	return h,u,s
end
-- Carry the selected floor across all intervals, corners and joins. The
-- height band rejects a wrong storey. It never grants access to a new one.
local function trace(t,pts,first,last,joins)
	local i,j,z,w,r
	if joins and pts[first-1] then
		local p,q=pts[first],pts[first-1]
		-- The unchanged segment only determines which side the
		-- player comes from. The fixed point supplies the floor.
		if not position(q) then return nil,"anchor" end
		local x,y=at(p)
		local X,Y=at(q)
		i,j=side(x,X),side(y,Y)
		z,w,r=lookup(t,i,j,p.z*16,END)
		if not z then return nil,"entry" end
	end
	for k=first,last-1 do
		local a,b=pts[k],pts[k+1]
		local x,y=at(a)
		local X,Y=at(b)
		local dx,dy=X-x,Y-y
		if dx==0 and dy==0 or abs(dx)+abs(dy)>88 then return nil,"length" end
		local I,J=side(x,X),side(y,Y)
		local u,v=side(X,x),side(Y,y)
		local sx,sy=dx>0 and 1 or -1,dy>0 and 1 or -1
		if not z then
			z,w,r=lookup(t,I,J,a.z*16,END)
			if not z then return nil,"entry" end
		elseif i~=I or j~=J then
			z,w,r=step(t,i,j,z,w,r,I,J,not joins)
			if not z then return nil,w end
		end
		i,j=I,J
		if abs(z-16*a.z)>END then return nil,"anchor" end
		local from=0
		local h,dh=16*a.z,16*(b.z-a.z)
		for iter=1,92 do
			if iter%48==0 then tick() end
			local tx=i==u and huge or ((sx==1 and i+1 or i)-x)/dx
			local ty=j==v and huge or ((sy==1 and j+1 or j)-y)/dy
			local to=min(tx,ty,1)
			if to<from-EPS or abs(z-h-from*dh)>BAND or abs(z-h-to*dh)>BAND then return nil,"height" end
			if i==u and j==v then break end
			I=i+(tx<=to+EPS and sx or 0)
			J=j+(ty<=to+EPS and sy or 0)
			if i==I and j==J then return nil,"gap" end
			z,w,r=step(t,i,j,z,w,r,I,J,not joins)
			if not z then return nil,w,r end
			i,j,from=I,J,to
		end
		if i~=u or j~=v or abs(z-16*b.z)>END then return nil,"exit" end
	end
	if joins and pts[last+1] then
		local p,q=pts[last],pts[last+1]
		if not position(q) then return nil,"anchor" end
		local x,y=at(p)
		local X,Y=at(q)
		local I,J=side(x,X),side(y,Y)
		if i~=I or j~=J then
			z,w,r=step(t,i,j,z,w,r,I,J)
			if not z then return nil,w end
			if abs(z-16*p.z)>END then return nil,"anchor" end
		end
	end
	return true
end

-- Both walks must stop at the very same raised floor, each coming
-- from its own end of the segment. Missing links alone prove nothing.
local function ledge(t,a,b)
	local _,reason,p=trace(t,{a,b},1,2,false)
	if reason~="ledge" then return false end
	local _,back,q=trace(t,{b,a},1,2,false)
	return back=="ledge" and p.i==q.i and p.j==q.j and p.z==q.z
end

local function hit(t,a,b)
	local _,reason=trace(t,{a,b},1,2,false)
	return reason=="wall" or reason=="verified-jump"
end

-- A turn on a cell edge can cross a face that neither open segment
-- touches. Inspect that step from each side of the turn as well.
local function hitJoin(t,a,b,d,x,y)
	local u,v=at(a)
	local U,V=at(d)
	local i,j=side(x,u),side(y,v)
	local I,J=side(x,U),side(y,V)
	if i==I and j==J then return false end
	local z,w,r=lookup(t,i,j,b.z*16,END)
	if not z then return false end
	local _,reason=step(t,i,j,z,w,r,I,J,true)
	return reason=="wall" or reason=="verified-jump"
end

-- Continuous fine-grid clearance for a moving middle pin. The fixed flank
-- is the apex of a cone. At fraction u, the covered interval along one axis
-- is apex + u * [delta-r, delta+r]. For each cell, solve this pair of linear
-- inequalities. Intersections of the X and Y time intervals are exactly the
-- times when some ray can enter that cell. Require all possible crossings to
-- agree on the layer, including the two orders around each grid corner.
local ceil, max = math.ceil, math.max
local CONE_EPS = 1e-10
local function axis(a,b,r,shift)
	local lo,hi=b-r,b+r
	if shift then lo,hi=min(lo,b+shift),max(hi,b+shift) end
	local low,high=lo-a,hi-a
	local left,right=floor(min(a,lo)),ceil(max(a,hi))-1
	if right<left then right=left end
	local sign=a>=right and -1 or 1
	if a==right and left<right and b>a then sign=1 end
	local list={}
	for i=sign==1 and left or right,sign==1 and right or left,sign do
		-- a + u*low <= i+1,  a + u*high >= i.
		local x,y=0,1
		if low>0 then y=min(y,(i+1-a)/low)
		elseif low<0 then x=max(x,(i+1-a)/low)
		elseif a>i+1 then y=-1 end
		if high>0 then x=max(x,(i-a)/high)
		elseif high<0 then y=min(y,(i-a)/high)
		elseif a<i then y=-1 end
		if y>CONE_EPS and x<=y+CONE_EPS then list[#list+1]={i,x,y} end
	end
	return list
end
local function clearance()
	local function join(t,n,p)
		if not p or n.lo>p.hi+CONE_EPS or p.lo>n.hi+CONE_EPS then return true end
		local h,w,r=step(t,p.i,p.j,p.h,p.w,p.r,n.i,n.j)
		if not h or n.h and h~=n.h then return false end
		n.h,n.w,n.r=h,w,r
		return true
	end
	local function cone(t,a,b,other,radius,dx,dy)
		local x,y=at(a)
		local X,Y=at(b)
		local horiz=axis(x,X,radius,dx)
		local vert=axis(y,Y,radius,dy)
		if #horiz==0 or #vert==0 then return end
		local before
		if other then
			local U,V=at(other)
			local i,j=side(x,U),side(y,V)
			local h,w,r=lookup(t,i,j,16*a.z,END)
			if not h then return end
			before={i=i,j=j,h=h,w=w,r=r,lo=0,hi=0}
		end
		local ends,prior={},{}
		local base,rate=16*a.z,16*(b.z-a.z)
		local start,steps=1,0
		for _,ry in ipairs(vert) do
			local row={}
			-- Rows overlap only a short, consecutive run of columns.
			while horiz[start] and horiz[start][3]<ry[2]-CONE_EPS do start=start+1 end
			for index=start,#horiz do
				local rx=horiz[index]
				if rx[2]>ry[3]+CONE_EPS then break end
				local lo,hi=max(rx[2],ry[2]),min(rx[3],ry[3])
				if lo<=hi+CONE_EPS and hi>CONE_EPS then
					local n={i=rx[1],j=ry[1],lo=lo,hi=hi}
					if lo<=CONE_EPS then
						n.h,n.w,n.r=lookup(t,n.i,n.j,base,END)
						if not n.h or not join(t,n,before) then return end
					end
					if not join(t,n,row[index-1]) or not join(t,n,prior[index])
						or not join(t,n,prior[index-1]) or not n.h then return end
					if abs(n.h-base-lo*rate)>BAND or abs(n.h-base-hi*rate)>BAND then return end
					if hi>=1-CONE_EPS then
						if abs(n.h-16*b.z)>END then return end
						ends[#ends+1]=n
					end
					row[index]=n
					steps=steps+1
					if steps%48==0 then tick() end
				end
			end
			prior=row
		end
		return #ends>0 and ends or nil
	end
	-- A player can leave a retained turn up to .05 yd early on its
	-- incoming leg. Check every such line to the new turn, tracing
	-- backwards from it. Taking just the two exact ends can miss a wall.
	local function approach(t,previous,a,b,d)
		if not previous then return true end
		local x,y=at(a)
		local X,Y=at(previous)
		local dx,dy=X-x,Y-y
		local span=sqrt(dx*dx+dy*dy)
		if span==0 then return true end
		local f=min(1,(.05*12/25+2e-9)/span)
		return cone(t,b,a,d,0,dx*f,dy*f)
	end
	return function(t,path,yards)
		-- A parallel ray on an exact grid line owns its higher-index
		-- column. Cover both sides at that limit, including endpoint snap.
		local r=yards*12/25+2e-9
		local x=cone(t,path[1],path[2],path[0],r)
		if not x then return end
		local y=cone(t,path[3],path[2],path[4],r)
		if not y then return end
		for _,u in ipairs(x) do for _,v in ipairs(y) do
			if not join(t,u,v) then return end
		end end
		if not approach(t,path[0],path[1],path[2],path[3]) then return end
		if not approach(t,path[4],path[3],path[2],path[1]) then return end
		return true
	end
end

local proof = clearance()
local offsets = {}
for x=-3,3 do
	for y=-3,3 do
		local d=x*x+y*y
		if d>0 and d<=10 then offsets[#offsets+1]={x=x,y=y,d=d} end
	end
end
table.sort(offsets,function(a,b)
	if a.d~=b.d then return a.d<b.d end
	if a.x~=b.x then return a.x<b.x end
	return a.y<b.y
end)

-- Inspect the original ground only once a candidate passes the detailed
-- map. Avoid entering a more dangerous zone. Prefer ground no costlier
-- than the existing legs, but allow a gentle slope around a wall if
-- there is no clear turn on the road.
function Grid.passagePolicy(st, line, job, profile, style, danger, guard)
	-- A guarded turn stays in the same cell and uses the search's
	-- town rules. The player's danger policy still checks each leg.
	local faction = profile
	if not guard and job.report then faction = job.report end
	local chunks = danger and {}
	local current, limit, peak, allowed, risk
	local function visit(k, node, class)
		local cost = ns.Costs.Mult(class, profile, style)
		if danger then
			local zone = chunks[k]
			if zone == nil then
				zone = Grid.chunkDanger(st, k, danger) or false
				chunks[k] = zone
			end
			if zone then
				local scale = zone[Grid.chunkOf(st.C, Grid.cellOf(st, k, node)) + 1]
				risk = max(risk, scale)
				cost = cost * scale
			end
		end
		if cost > peak then peak = cost end
	end
	local function prepare(x, y)
		local k = Grid.locate(st, x, y)
		if k and st.cl[k] == nil then Grid.grid(st, k) end
	end
	local function sight(a, b)
		-- Sight never loads a tile. The sliced search can load both
		-- ends and either corner of a diagonal across a tile boundary.
		prepare(a.x, a.y)
		prepare(b.x, b.y)
		prepare(a.x, b.y)
		prepare(b.x, a.y)
		return ns.Path.Sight(st.map, a.x, a.y, a.z, b.x, b.y, b.z, faction, true, visit)
	end
	return function(a, b, i, direct)
		if current ~= i then
			local p, q, r = line[i-1], line[i], line[i+1]
			peak, risk = 0, 1
			sight(p, q)
			sight(q, p)
			sight(q, r)
			sight(r, q)
			current, limit, allowed = i, peak, risk
		end
		peak, risk = 0, 1
		if not sight(a, b) or risk > allowed or (job.check and job.check(a.x, a.y, b.x, b.y)) then return false end
		-- Omitting a pin can change the ground classes crossed. A
		-- road may give way to ordinary ground, never a new penalty.
		if direct and peak > max(limit, ns.Costs.Mult(ns.Costs.CLASS.NORMAL, profile, style)) then return false end
		return true, peak - limit
	end
end

-- Keep the turns either side fixed, including each join to the rest
-- of the route. An unrecognised step alone never triggers a change.
function Grid.passage(pages,pts,i,approve,guard)
	local a,b,d=pts[i-1],pts[i],pts[i+1]
	if not (valid(a) and valid(b) and valid(d)) then return end
	local x,y=at(b)
	local left,right=length(a,b),length(b,d)
	if left<4 or right<4 or left>120 or right>120 then return end
	local key=id(floor(x),floor(y))
	local center=Grid.blob(pages,key,validate)
	if not center then return end
	-- A long approach can touch more pages than the shared cache
	-- holds. Decode each at most once while checking this turn.
	local t={pages=pages,[key]=center,lift=guard~=nil}
	if guard then
		if not (ledge(t,a,b) or ledge(t,b,d)) then return end
	elseif not (hit(t,a,b) or hit(t,b,d) or hit(t,d,b) or hit(t,b,a)
		or ((x==floor(x) or y==floor(y)) and (hitJoin(t,a,b,d,x,y) or hitJoin(t,d,b,a,x,y)))) then return end
	local m={x=b.x,y=b.y,z=b.z,map=b.map}
	local path={[0]=pts[i-2],a,m,d,pts[i+2]}
	-- A first pin on a seam may have no floor on its incoming
	-- side. Only replace that first pin if its incoming leg is
	-- closed and the entire new approach checks from the start.
	local omit,prefix
	if guard and d.detail and (i==3 or i==4) then
		local p,q=pts[1],pts[2]
		if valid(p) and valid(q) and not p.detail and not p.rideFrom and not q.detail
			and not q.covered and not q.terrainTurn and not q.rideFrom and not q.boarding then
			local _,reason=trace(t,pts,2,3,true)
			if reason=="entry" and (i==4 or ledge(t,b,d)) then
				local _,first=trace(t,{p,q},1,2,true)
				if first~="closed" then return nil,nil,true end
				omit=true
				if i==3 then
					a,left=p,length(p,b)
					if left<4 or left>120 then return nil,nil,true end
					path[0],path[1]=nil,p
				else
					-- The fixed flank is now the next pin after the start.
					-- Verify its incoming leg and the clearance at both turns.
					local span=length(p,a)
					if span<4 or span>120 or not guard(p,a,b,a) or not approve(p,a,3,true) or not approve(a,p,3,true) then
						return nil,nil,true
					end
					path[0],prefix=p,{p,a,m,d}
				end
			end
		end
	end
	local limit=left+right+min(4,.15*(left+right))
	local best, bx, by, extra
	local function allowed(u,v)
		local ok,cost=approve(u,v,i,omit and not prefix)
		extra=max(extra,cost or 0)
		return ok
	end
	for j,o in ipairs(offsets) do
		if j%4==0 then tick(); checkpoint() end
		extra=0
		m.x,m.y=b.x+o.x,b.y+o.y
		local l,r=length(a,m),length(m,d)
		if l>=3 and r>=3 and l+r<=limit and trace(t,path,1,3,true)
			and proof(t,path,.25) and (not guard or guard(a,b,d,m))
			and (not prefix or trace(t,prefix,1,3,true) and proof(t,prefix,.25))
			and allowed(a,m) and allowed(m,d) and allowed(d,m) and allowed(m,a) then
			if extra==0 then return m.x,m.y,nil,omit end
			if not best or extra<best then best,bx,by=extra,m.x,m.y end
		end
	end
	-- Never offer a checked lift walk across a confirmed rise.
	if guard and not bx then return nil,nil,true end
	return bx,by,nil,omit
end
