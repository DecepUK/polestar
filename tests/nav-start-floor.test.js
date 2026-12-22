'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { runAddon, tocFiles, ADDONS } = require('./helpers/lua');
const { navParts } = require('../tools/lib/nav/parts');

test('Riverglades outdoor starts stay above the underground route (#6227)', () => {
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		before: parts.map(n => `stub.packs[${JSON.stringify(n)}]={${tocFiles(n).map(p => JSON.stringify(p)).join(',')}}`).join('\n'),
		addons: ['Polestar', 'Polestar_Nav'], login: true,
		script: `
			local p, C = Polestar_NavEngine, Polestar.Compat
			IsIndoors = function() return false end
			C.GetPlayerUnitPosition = function() end
			C.GetPlayerWorldPosition = function() return 0 end
			Polestar.Nav.Path = p
			-- Riverglades (2548), using the live zone bounds in TravelData.
			local function at(x,y)
				return {x=-6466.666 - 3233.334*y/100, y=-1891.666 - 4850*x/100}
			end
			local goal = at(46,54)
			local function walk(from)
				local line, why, _, job = p.FindSync(0,from,goal,{profile="Horde"})
				assert(line,why)
				emit({line[1].z,job.yards})
			end
			local a,b = at(46.66,50.91),at(47,52)
			local function probe(point)
				local start
				p.Find = function(_,from) start=from end
				Polestar.Nav.walk.Probe(0,point.x,point.y,goal.x,goal.y,nil,function() end)
				walk(assert(start))
			end
			probe(a)
			probe(b)
			a.indoors,a.z = false,-48.787
			walk(a)
			a.z,a.indoors = nil,true
			walk(a)
			a.indoors,a.floors = false,{-48.787}
			walk(a)`,
	});
	const [[z, yards], [roundedZ, roundedYards], ...underground] = emitted;
	assert.ok(Math.abs(z - 28.686) < 0.1 && Math.abs(yards - 124) < 2, JSON.stringify(emitted));
	assert.ok(roundedZ > 0 && roundedYards < 100);
	for (const [height] of underground) assert.ok(Math.abs(height + 48.787) < 0.1);
});

test('Undercity starts stay on the right deck across the ruins, lifts and quarters', () => {
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		before: parts.map(n => `stub.packs[${JSON.stringify(n)}]={${tocFiles(n).map(p => JSON.stringify(p)).join(',')}}`).join('\n'),
		addons: ['Polestar', 'Polestar_Nav'], login: true,
		script: `
			local p,C,N = Polestar_NavEngine,Polestar.Compat,Polestar.Nav
			local W = N.walk
			stub.world.addMap(1458,{name="Undercity",c=0,top=1877.945,bottom=1237.841,left=873.193,right=-86.182})
			N.Path = p
			C.GetPlayerUnitPosition = function() end
			IsIndoors = function() return false end
			IsFalling = function() return false end
			GetUnitSpeed = function() return 0 end
			UnitIsVisible = function() return true end
			UnitIsFriend = function() return true end
			local units,px,py,pz,sub
			GetSubZoneText = function() return sub end
			C.GetPlayerWorldPosition = function() return 0,px,py end
			-- World positions from the game's spawn data. Only the range API sees the player's height.
			local spawns = {
				[4613]={1591.3,204.5,-55.3}, [5052]={1594.5,203.4,-55.3},
				[10781]={1601.7,203.6,-55.3}, [4551]={1567.1,266.3,-43},
				[15703]={1572.6,272.7,-43}, [15768]={1587.9,279.3,-43},
				[11044]={1403.7,426.1,-80.3}, [4564]={1780.3,44,-61.4},
			}
			local world = C.MapToWorld
			C.MapToWorld = function(m,x,y,...)
				if m == 0 then return 0,x,y end
				return world(m,x,y,...)
			end
			Polestar.Codex = {IsLoaded=function() return true end, Npc=function(id)
				local a = spawns[id]
				if not a then return end
				return {spawns={{map=0,x=a[1],y=a[2],z=a[3]}}}
			end}
			UnitGUID = function(u)
				if units[u] then return "Creature-0-0-0-0-"..units[u].."-1" end
			end
			CheckInteractDistance = function(u,i)
				local a = spawns[units[u]]
				if not a then return end
				return (px-a[1])^2+(py-a[2])^2+(pz-a[3])^2 <= (i==3 and 9.9 or 28)^2
			end
			local ruins,trade = "Ruins of Lordaeron","Trade Quarter"
			local spots = {
				{"courtyard_center",1635,240,62.6,ruins},
				{"lift_w_top",1553.1,240.6,55.4,ruins},
				{"lift_w_bot",1541.6,240.8,-41.3,ruins},
				{"lift_s_top",1594.8,196.9,55.3,ruins},
				{"lift_s_bot",1594.8,196.9,-41.3,ruins,5052},
				{"lift_n_top",1596,284,55.3,ruins,15768},
				{"lift_n_bot",1596,284,-41.3,ruins,15768},
				{"flight_master",1568.6,268,-42.9,trade,4551,15703},
				{"bank_center",1595,240,-52,trade},
				{"tq_upper_1049",1591.3,204.5,-42.9,trade,4613,5052},
				{"tq_lower_1049",1591.3,204.5,-54.9,trade,4613,5052},
				{"tq_bridge_1056",1601.7,203.6,-55.1,trade,10781,5052},
				{"canals_east",1648.2,224.2,-56.8,"Canals"},
				{"apoth_upper",1564.8,348.2,-62,"The Apothecarium"},
				{"apoth_faranell",1424.7,402.7,-84.2,"The Apothecarium"},
				{"apoth_mid",1403.7,426.1,-79.5,"The Apothecarium",11044},
				{"royal_sylvanas",1290.4,316.2,-59,"Royal Quarter"},
				{"magic_quarter",1780.3,44,-61.2,"Magic Quarter",4564},
				{"war_quarter",1685,422.6,-61.9,"War Quarter"},
				{"rogues_quarter",1389.8,122.8,-62.2,"Rogues' Quarter"},
				{"outer_ring_e",1813.7,56.4,-46.9,"Magic Quarter"},
				{"sewer_inside",1664.3,475.2,-11.3,"Sewers"},
				{"sewer_mouth",1714.9,415,0.4,"Sewers"},
				{"tirisfal_gate",1835,240,61.8,ruins},
			}
			local opts = {profile="Horde",style="fastest",walkLevel=25}
			local starts = {}
			local function route(from,to)
				local line,why = p.FindSync(0,from,to,opts)
				assert(line,why)
				local d = 0
				for i=2,#line do
					d = d+math.sqrt((line[i].x-line[i-1].x)^2+(line[i].y-line[i-1].y)^2)
				end
				return d,line[1].z
			end
			local from
			p.Find = function(_,a) from=a end
			-- Ask before any surface read. The live subzone must reach the
			-- search even when the map has to load the city first.
			units,px,py,sub = {},1635,240,ruins
			W.Probe(0,px,py,1568.6,268,-43.1,function() end)
			assert(from and not from.z and from.subzone==ruins and from.indoors==nil)
			local _,coldZ = route(from,{x=1568.6,y=268,z=-43.1})
			assert(math.abs(coldZ-62.6)<.1)
			-- No exact or projected edge may resurrect an excluded floor.
			local impossible = {x=px,y=py,floors={-500}}
			assert(not p.FindSync(0,impossible,{x=1568.6,y=268,z=-43.1},opts))
			for _,r in ipairs(spots) do
				local id = r[1]
				units,from = {target=r[6],mouseover=r[7]},nil
				px,py,pz,sub = r[2],r[3],r[4],r[5]
				-- Load the tile, then discard the preceding spot's tracker state.
				p.FindSync(0,{x=px,y=py},{x=px+2,y=py+2},opts)
				stub.advance(.55)
				W.Track(0,1635,400)
				stub.advance(.55)
				W.Track(0,px,py)
				W.Probe(0,px,py,1424.7,402.7,-85.2,function() end)
				assert(from,id)
				starts[id] = from
				local z = from.z
				if not z then
					local _,height = route(from,{x=px+2,y=py+2})
					z = height
				end
				emit({id,pz,z or false,from.indoors ~= nil})
			end
			assert(starts.tq_lower_1049.subzoneId==141120)
			assert(#starts.flight_master.floors==2)
			local function check(id,z,to)
				local a = starts[id]
				local function start(h) return {x=a.x,y=a.y,z=h} end
				emit({id,route(start(nil),to),route(start(z),to),(route(a,to))})
			end
			check("tq_lower_1049",-55.3,{x=1424.7,y=402.7,z=-85.2})
			check("flight_master",-43.1,{x=1635,y=240,z=61})
			check("flight_master",-43.1,{x=1553.1,y=240.6,z=55.2})
			check("sewer_inside",-11.8,{x=1780.3,y=44,z=-61.4})`,
	});
	for (const [spot, expected, actual, indoorHint] of emitted.slice(0, 24)) {
		assert.equal(indoorHint, false, spot);
		assert.ok(typeof actual === 'number' && Math.abs(actual - expected) < 1.1, JSON.stringify([spot, expected, actual]));
	}
	const distances = emitted.slice(24);
	assert.equal(distances.length, 4);
	for (const [i, [spot, blind, known, cold]] of distances.entries()) {
		assert.ok(Math.abs(known - [460.1, 180.9, 122.6, 602.7][i]) < 0.1, spot);
		if (i < 2) assert.ok(Math.abs(blind - known - [105.1, 78.9][i]) < 0.1, spot);
		assert.ok(Math.abs(cold - known) < 0.01, JSON.stringify({ spot, blind, known, cold }));
	}
});

test('Follow and Duel intersect without losing the original floors on a conflicting scan', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'], addons: ['Polestar'], login: true,
		script: `
			local N,C = Polestar.Nav,Polestar.Compat
			local levels = {0,12,50}
			local units = {target=1}
			C.MapToWorld = function(_,x,y) return 0,x,y end
			C.GetPlayerUnitPosition = function() end
			N.Path = {SurfacesAt=function(_,_,_,s)
				for i,z in ipairs(levels) do s[i],s[-i]=z,2 end
				return #levels
			end}
			Polestar.Codex = {IsLoaded=function() return true end,Npc=function(id)
				return {spawns={{map=1,x=id==1 and 66 or 50,y=50,z=id==3 and 50 or 0}}}
			end}
			UnitGUID = function(u)
				if units[u] then return "Creature-0-0-0-0-"..units[u].."-1" end
			end
			UnitIsVisible = function() return true end
			UnitIsFriend = function() return true end
			IsFalling = function() return false end
			GetUnitSpeed = function() return 0 end
			local follow = true
			CheckInteractDistance = function(u,i)
				if i==4 then return follow end
				return units[u]==3
			end
			N.walk.Track(0,50,50)
			local kept = N.walk.Floors(0,50,50)
			emit(kept)
			kept[1] = 100
			emit(N.walk.Floors(0,50,50))
			units.mouseover=2
			emit(N.npcFloor.NarrowFloors(0,50,50,levels))
			units.mouseover=3
			emit(N.npcFloor.NarrowFloors(0,50,50,levels) or false)
			units.mouseover,follow=nil,false
			emit(N.npcFloor.Range(0,50,50,levels))
			units.target = 3
			emit(N.npcFloor.NarrowFloors(0,50,50,levels) or false)
			emit(levels)`,
	});
	assert.deepEqual(emitted, [[0, 12], [0, 12], [12], false, 50, false, [0, 12, 50]]);
});

test('a confirmed lift landing survives the exit, follows the ramp and clears on the next ride', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'], addons: ['Polestar'], login: true,
		script: `
			local N,C = Polestar.Nav,Polestar.Compat
			local W,T = N.walk,N.travel
			local leg = {kind="lift",to={z=-41.3}}
			local x,y,lower = 1596,284,-41.3
			C.GetPlayerUnitPosition = function() end
			C.GetPlayerWorldPosition = function() return 0,x,y end
			T.ZoneOf = function() return 1458 end
			T.OnLift = function() return leg ~= nil end
			T.CurrentLeg = function() return leg end
			N.Path = {SurfacesAt=function(_,_,_,s)
				s[1],s[2],s[-1],s[-2]=55.3,lower,2,2
				return 2
			end,TrailFloor=function() return 55.3 end}
			local function tick()
				stub.advance(.55)
				W.Track(0,x,y)
				emit(W.TrackedFloor(0,x,y) or false)
			end
			tick()
			leg.landingSeen=true
			tick()
			leg=nil
			tick()
			y=281
			tick()
			y,lower=278,-39
			tick()
			y,leg=284,{kind="lift",to={z=55.3}}
			tick()
			leg.landingSeen=true
			tick()`,
	});
	assert.deepEqual(emitted, [false, -41.3, -41.3, -41.3, -39, false, 55.3]);
});
