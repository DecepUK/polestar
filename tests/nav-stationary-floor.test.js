'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function track(script) {
	return runAddon({
		stubs: ['stub_world.lua'], addons: ['Polestar'], login: true,
		script: `
			local N,C = Polestar.Nav,Polestar.Compat
			local W = N.walk
			local levels, probes, reads = {10,28}, 0, 0
			local units, spawns, range = {target=1}, {}, {[1]=false}
			local secret = {}
			issecretvalue = function(v) return v == secret end
			C.GetPlayerUnitPosition = function() end
			C.IsIndoors = function() return true end
			C.MapToWorld = function(_,x,y) return 0,x,y end
			N.Path = {SurfacesAt=function(_,_,_,s)
				reads = reads+1
				for i,z in ipairs(levels) do s[i],s[-i] = z,2 end
				return #levels
			end}
			local function spawn(z,dx) return {map=1,x=50+(dx or 1),y=50,z=z} end
			spawns[1],spawns[2] = {spawn(10)},{spawn(28)}
			Polestar.Codex = {IsLoaded=function() return true end,
				Npc=function(id) return {spawns=spawns[id]} end}
			UnitGUID = function(u)
				if units[u] then return "Creature-0-0-0-0-"..units[u].."-1" end
			end
			UnitIsVisible = function(u) return units[u] ~= nil end
			UnitIsFriend = function() return true end
			IsFalling = function() return false end
			GetUnitSpeed = function() return 0 end
			CheckInteractDistance = function(u,index)
				probes = probes+1
				if index==3 then return range[units[u]] end
			end
			local function tick()
				stub.advance(.55)
				W.Track(0,50,50)
				emit({W.TrackedFloor(0,50,50) or false, W.Floors(0,50,50) or false,probes,reads})
			end
			${script}`,
	}).emitted;
}

test('out of range below and in range upstairs each resolve a stationary start', () => {
	assert.deepEqual(track('tick()'), [[28,false,1,1]]);
	assert.deepEqual(track('units.target=nil; units.mouseover=2; range[2]=true; tick()'), [[28,false,1,1]]);
	assert.deepEqual(track('range[1]=true; tick()'), [[10,false,1,1]]);
});

test('nearby storeys survive idle ticks until a new nameplate rules one out', () => {
	const rows = track(`
		levels={10,17}
		units.target=nil
		tick(); tick()
		units.nameplate1=1
		stub.fire("NAME_PLATE_UNIT_ADDED","nameplate1")
		tick()`);
	assert.deepEqual(rows, [[false,[10,17],0,1],[false,[10,17],0,1],[17,false,1,1]]);
});

test('a shared subzone and a busy lower floor cannot settle a close indoor stack', () => {
	assert.deepEqual(track(`
		levels={10,17}
		local surfaces=N.Path.SurfacesAt
		N.Path.SurfacesAt=function(c,x,y,s,a) a[1],a[2]=1,1; return surfaces(c,x,y,s) end
		N.Path.AreaFormat=function() return true end
		C.GetZoneText=function() return "Town","Inn" end
		Polestar.Names.Get=function() return "Inn" end
		N.Path.TrailFloor=function(_,_,_,_,near) if not near then return 10 end end
		units.target=nil
		tick()
		units.npc=2
		spawns[2]={spawn(17)}
		stub.fire("GOSSIP_SHOW")
		tick()`).map(r=>r.slice(0,2)), [[false,[10,17]],[17,false]]);
});

test('duplicate tokens count once and conflicting spheres keep both floors', () => {
	const rows = track(`
		units.mouseover=1
		units.nameplate1=2
		range[2]=false
		stub.fire("NAME_PLATE_UNIT_ADDED","nameplate1")
		tick(); tick()
		units.nameplate1=nil
		tick()`);
	assert.deepEqual(rows, [[false,[10,28],2,1],[false,[10,28],4,1],[28,false,5,1]]);
});

test('switching a tracked floor needs consecutive readings and observes a cooldown', () => {
	const rows = track(`
		range[1]=true; tick()
		range[1]=false; tick()
		range[1]=nil; tick()
		range[1]=false; tick(); tick()
		range[1]=true; tick(); tick()`);
	assert.deepEqual(rows.map(r=>r[0]), [10,10,10,10,28,28,28]);
	assert.equal(rows.at(-1)[3],1);
});

test('horizontal distance, moving or ambiguous spawns, and unavailable readings cannot force a floor', () => {
	for (const setup of [
		'spawns[1]={spawn(10,8)}',
		'spawns[1]={spawn(10),spawn(12)}',
		'spawns[1]={spawn(10),spawn(nil)}',
		'GetUnitSpeed=function() return 2 end',
		'UnitIsFriend=function() return false end',
		'UnitIsVisible=function() return false end',
		'UnitAffectingCombat=function(u) return u=="target" end',
		'UnitGUID=function() return secret end',
		'IsFalling=function() return true end',
		'IsFalling=function() return secret end',
		'stub.inCombat=true',
		'CheckInteractDistance=nil',
		'CheckInteractDistance=function() error("restricted") end',
		'range[1]=secret',
		'range[1]=nil',
	]) {
		const [row] = track(setup+'; tick()');
		assert.deepEqual(row.slice(0,2), [false,[10,28]], setup);
		if (!setup.startsWith('range') && !setup.includes(',8)')) assert.equal(row[2],0,setup);
	}
});

test('a late fix and a confirmed switch each replan the live walk once', () => {
	const [starts] = track(`
		local starts = {}
		N.Path.Find=function(_,from)
			starts[#starts+1]=from.z or false
		end
		local function aim()
			stub.advance(.55)
			W.Aim(0,50,50,0,50,120,false,10)
		end
		range[1]=nil; aim()
		range[1]=true; aim(); aim()
		range[1]=false; aim(); aim(); aim()
		emit(starts)`);
	assert.deepEqual(starts,[false,10,28]);
});

test('a close stack can resolve by movement without any range API', () => {
	const rows = track(`
		levels={10,17}
		CheckInteractDistance=nil
		tick()
		levels={17}
		stub.advance(.55)
		W.Track(0,52,50)
		emit(W.TrackedFloor(0,52,50))`);
	assert.deepEqual(rows[0][1],[10,17]);
	assert.equal(rows[1],17);
});

test('a positive reading near the edge of the range sphere uses horizontal distance', () => {
	assert.equal(track('levels={10,20}; spawns[1]={spawn(10,12)}; range[1]=true; tick()')[0][0],10);
	assert.equal(track('levels={10,20}; spawns[1]={spawn(10,2)}; range[1]=true; tick()')[0][0],false);
});

test('the shipped Goldshire, Brill and Booty Bay inns keep separate storeys on login', () => {
	const path = require('node:path');
	const { tocFiles, ADDONS } = require('./helpers/lua');
	const { navParts } = require('../tools/lib/nav/parts');
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const { emitted } = runAddon({
		stubs: ['stub_world.lua','stub_encoding.lua','stub_packs.lua'],
		before: parts.map(n => `stub.packs[${JSON.stringify(n)}]={${tocFiles(n).map(p=>JSON.stringify(p)).join(',')}}`).join('\n'),
		addons: ['Polestar','Polestar_Nav'], login: true,
		script: `
			local p,C,W = Polestar_NavEngine,Polestar.Compat,Polestar.Nav.walk
			Polestar.Nav.Path = p
			C.IsIndoors = function() return true end
			C.GetPlayerUnitPosition = function() end
			-- The three innkeepers' world points in TravelData. Warm the tile first.
			for _,a in ipairs({{-9462.6,16.2},{2269.5,244.4},{-14457.6,495.3}}) do
				local x,y = a[1],a[2]
				p.FindSync(0,{x=x,y=y},{x=x+2,y=y+2},{})
				stub.advance(.55)
				W.Track(0,x,y)
				emit({W.Floor(0,x,y) or false,W.Floors(0,x,y) or false})
			end`,
	});
	for (const [floor, levels] of emitted) {
		assert.equal(floor,false);
		assert.ok(levels.length >= 2 && Math.abs(levels[1]-levels[0]) > 5);
	}
});

test('the first eligible friendly unit can load the Codex once, outside combat', () => {
	const [loads, floor] = track(`
		local loaded, requests = false,0
		Polestar.Codex.IsLoaded = function() return loaded end
		Polestar.Codex.Load = function() requests=requests+1; loaded=true; return true end
		stub.inCombat=true
		W.Track(0,50,50)
		emit(requests)
		stub.inCombat=false
		stub.advance(.55)
		W.Track(0,50,50)
		emit({requests,W.TrackedFloor(0,50,50)})`);
	assert.equal(loads,0);
	assert.deepEqual(floor,[1,28]);
});

test('a removed plate cannot supply range, and a recent conversation outranks range', () => {
	const rows = track(`
		units.target=nil
		units.nameplate1=1
		stub.fire("NAME_PLATE_UNIT_ADDED","nameplate1")
		stub.fire("NAME_PLATE_UNIT_REMOVED","nameplate1")
		tick()
		units.target=1
		units.npc=1
		stub.fire("GOSSIP_SHOW")
		tick(); tick(); tick(); tick()`);
	assert.equal(rows[0][2],0);
	assert.deepEqual(rows.map(r=>r[0]),[false,10,10,10,10]);
});

test('a patrol that has just stopped still gives no reliable spawn position', () => {
	const rows = track(`
		GetUnitSpeed=function() return 3 end
		tick()
		GetUnitSpeed=function() return 0 end
		tick(); tick()`);
	assert.deepEqual(rows.map(r=>r[0]),[false,false,false]);
});

test('the idle arrow wakes on a new unit, then rests again when no tokens remain', () => {
	const rows = track(`
		units.target=nil
		tick()
		stub.advance(.55)
		emit(W.FloorDue() ~= nil)
		units.nameplate1=1
		stub.fire("NAME_PLATE_UNIT_ADDED","nameplate1")
		emit(W.FloorDue() ~= nil)
		tick()
		units.nameplate1=nil
		stub.fire("NAME_PLATE_UNIT_REMOVED","nameplate1")
		tick()
		stub.advance(.55)
		emit(W.FloorDue() ~= nil)`);
	assert.deepEqual([rows[1],rows[2],rows[3][0],rows[5]],[false,true,28,false]);
});

test('nameplate events still work when Compat.Readable is absent and still ignore secret tokens', () => {
	const rows = track(`
		C.Readable=nil
		units.target=nil
		stub.fire("NAME_PLATE_UNIT_ADDED",secret)
		stub.fire("NAME_PLATE_UNIT_REMOVED",secret)
		units.nameplate1=1
		stub.fire("NAME_PLATE_UNIT_ADDED","nameplate1")
		tick()
		units.nameplate1=nil
		stub.fire("NAME_PLATE_UNIT_REMOVED","nameplate1")
		emit(W.TrackedFloor(0,50,50))`);
	assert.deepEqual([rows[0][0], rows[1]], [28, 28]);
});
