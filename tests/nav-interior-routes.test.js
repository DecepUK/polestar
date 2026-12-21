'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plannerLua } = require('../tools/lib/travel/route');
const { runAddon } = require('./helpers/lua');

test('Darkcloud Pinnacle uses the climb between the ledge and the valley in either direction', () => {
	const [out] = runAddon({ script: plannerLua() + `
		local high = { c=1, map=1441, wx=-4876.88, wy=-1971.573, z=91.8 }
		local low = { c=1, map=1441, wx=-5043.8, wy=-1806.1, z=-46 }
		local egg = { c=1, map=1441, wx=-5612.267, wy=-2087.733, z=-64 }
		local messenger = { c=1, map=1441, wx=-4937.6, wy=-2168.253, z=-56.2 }
		local brazier = { c=1, map=1441, wx=-4890.667, wy=-2281.333, z=-70.5 }
		local function steps(a,b)
			local r = {}
			local legs, why = Polestar.Nav.PlanRoute({ c=1, map=1441, wx=a.wx, wy=a.wy, z=a.z, target=b, faction=2, known={} })
			assert(legs, a.wx .. " to " .. b.wx .. ": " .. tostring(why))
			for _,l in ipairs(legs) do
				if l.to.chain then r[#r+1] = l.to.chain .. "/" .. l.to.idx end
			end
			return r
		end
		emit({steps(high, low), steps(low, high), steps(high, egg), steps(egg, high),
			steps(high, messenger), steps(messenger, high), steps(high, brazier), steps(brazier, high)})
	` }).emitted;
	for (const steps of out) {
		assert.ok(steps.includes('darkcloud-pinnacle-climb/3'), steps.join(' '));
		assert.ok(steps.includes('darkcloud-pinnacle-climb/6'), steps.join(' '));
		assert.ok(steps.every(s => s.startsWith('darkcloud-pinnacle-climb/')));
	}
});

test('a short walk off a mesa can compete with the lift without opening a route between floors', () => {
	const [answers] = runAddon({ script: plannerLua() + `
		local function plan(z, goal, map, inside, refused, price)
			local places = {}
			local legs = Polestar.Nav.PlanRoute({
				c=1, map=1441, wx=-4836.458333333333, wy=-2161.4583333333335, z=z,
				target={c=1, map=map, wx=inside and -4781.3 or -4823.958333333333,
					wy=inside and -2143.6 or -2240.625, z=goal},
				faction=2, known={}, places=places, noDirect=refused,
				walkCost=price and function(_,_,_,start)
					if start=="inside" then return price,price,true end
				end or nil,
			})
			for _,p in ipairs(places) do
				if p.start then
					return {not not p.measureExit, not not (legs and #legs==1 and not legs[1].handmade)}
				end
			end
			return {}
		end
		emit({
			plan(81.5554,91.403,1413),
			plan(81.5554,91.403,1413,false,false,89),
			plan(81.5554,-44,1413),
			plan(81.5554,nil,1413),
			plan(81.5554,91.403,1441),
			plan(81.5554,82,1413,true),
			plan(81.5554,91.403,1413,false,true),
		})
	` }).emitted;
	assert.deepEqual(answers, [
		[true, false], [true, true], [false, false], [false, false],
		[false, false], [false, false], [false, false],
	]);
});

test('Stormrage switches branches at the last shared turn on fresh and repeated plans (#6501)', () => {
	const [walks] = runAddon({ script: plannerLua() + `
		local a = {c=1, map=1450, wx=7459.4, wy=-3117.8, z=439}
		local b = {c=1, map=1450, wx=7476, wy=-3053.2, z=429}
		local function walk(s,t)
			local legs = assert(Polestar.Nav.PlanRoute({ c=s.c, map=s.map, wx=s.wx, wy=s.wy, z=s.z,
				faction=1, target=t, known={} }))
			local fork, west, main = 0, false, false
			for _,l in ipairs(legs) do
				local p = l.to
				if p.chain then
					assert(p.idx >= 8 and l.label ~= "Follow the path out")
					if p.idx == 8 then fork = fork + 1 end
					if p.idx == 10 and p.chain == "stormrage-barrow-dens-west" then west = true end
					if p.idx == 10 and p.chain == "stormrage-barrow-dens" then main = true end
				end
			end
			return {fork, west, main}
		end
		emit({walk(a,b), walk(b,a), walk(a,b)})
	` }).emitted;
	for (const steps of walks) assert.deepEqual(steps, [1, true, true]);
});

test('a nearby room needs a complete covered walk and a current target on the right floor (#6501)', () => {
	const [out] = runAddon({ script: plannerLua() + `
		local N, T = Polestar.Nav, Polestar.Nav.travel
		local function p(x,z) return {c=0, map=1436, wx=x, wy=0, z=z, r=5} end
		local door, room, chest = p(0,100), p(100,50), p(180,45)
		N.RegisterCrossings({complete=true,chains={{id="cave",nodes={door,p(50,70),room}}}})
		local plan = {c=0,map=1436,wx=100,wy=0,z=50,target=chest,faction=1,level=10,speed=7,walkHooks={}}
		local route = assert(N.PlanRoute(plan))
		local target, n, cancel, changes, answer = {}, 0, 0, 0
		N.GetTarget = function() return target end
		T.Replan = function() changes = changes+1 end
		N.Path = {SurfacesLoaded=function(_,x,_,h)
			h[1], h[2] = 45, 120
			return 2
		end}
		local W = {
			Searches = function() return true end,
			CancelProbe = function() cancel = cancel+1 end,
			Probe = function(c,x,y,tx,ty,tz,callback,_,_,strict)
				assert(strict and tz==45)
				n, answer = n+1, callback
				return {}
			end,
		}
		local function try() return T.InteriorWalk(plan,target,route,W) end
		local ok = {{x=100,y=0,z=50},{x=150,y=0,z=55},{x=180,y=0,z=45}}
		plan.noDirect = true; assert(try()==route)
		plan.noDirect = nil; chest.z = nil; assert(try()==route)
		chest.z = 105; assert(try()==route)
		chest.z = 45; assert(n==0)
		assert(not try() and not try() and n==1)
		local old = answer
		target = {}
		assert(not try() and n==2 and cancel==1)
		old(85,100,0,ok)
		assert(changes==0)
		answer(85,100,0,nil)
		assert(try()==route and n==2)
		target = {}
		assert(not try())
		ok[2].z = 102
		answer(85,100,0,ok)
		assert(try()==route)
		target = {}
		assert(not try())
		ok[2].z = 55
		answer(85,100,0,ok)
		local fresh = try()
		assert(#fresh==1 and fresh[1].engine=="cost" and not fresh[1].handmade)
		assert(fresh[1].interiorMouth==100)
		W.checkedOnly, W.CheckedAt = 100, function(c,x,y,z) return z==45 end
		plan.liveLeft = 70
		local direct = {{kind="walk",handmade=true}}
		assert(T.InteriorWalk(plan,target,direct,W)[1].interiorMouth==100)
		assert(not direct[1].handmade)
		plan.liveLeft = nil
		plan.z=51
		assert(not try())
		emit({probes=n,changes=changes,yards=fresh[1].yards})
		-- An unavailable check can be retried without moving. A moving player
		-- cannot restart the wait forever, even across successful checks.
		target = {}
		local probe = W.Probe
		W.Probe = function() end
		assert(try()==route)
		W.Probe = probe
		local now = 0
		GetTime = function() return now end
		assert(not try())
		local started=n
		for i=1,6 do
			plan.wx=plan.wx+2
			now=i*.4
			if i==5 then assert(try()==route) end
			if i<5 then assert(not try()) end
		end
		assert(n==started)
		answer(85,100,0,ok)
		assert(try()==route and n==started+1)
		answer(80,100,0,ok)
		assert(try()[1].interiorMouth==100)
	` }).emitted;
	assert.deepEqual(out, { probes: 5, changes: 3, yards: 85 });
});

// Two branches below one entrance. A third passes above the fork on another
// floor. The long bend in branch A cannot be replaced by a line through rock.
test('cave branches share a real fork in both directions and keep separate floors (#6501)', () => {
	const [out] = runAddon({ script: plannerLua() + `
		local N = Polestar.Nav
		local function p(x,y,z) return { c=0, map=1436, wx=x, wy=y, z=z, r=5 } end
		local door, fork = p(0,0,100), p(0,100,40)
		local a,b,c = p(-150,100,20),p(150,100,20),p(150,200,80)
		local elbow = p(-100,200,30)
		N.RegisterCrossings({complete=true,chains={
			{id="a",nodes={door,fork,p(-50,150,35),elbow,p(-150,150,25),a}},
			{id="b",nodes={door,fork,p(75,100,30),b}},
			{id="c",nodes={door,p(0,100,80),p(75,200,80),c}},
		}})
		local function plan(s,t)
			local legs = assert(N.PlanRoute({ c=s.c, map=s.map, wx=s.wx, wy=s.wy, z=s.z, target=t, faction=1, known={} }))
			local r={mouth=0,fork=0,outs=0,elbow=0,duplicate=0}
			for _,l in ipairs(legs) do
				local q=l.to
				if q.idx==1 then r.mouth=r.mouth+1 end
				if q.wx==0 and q.wy==100 and q.z==40 then r.fork=r.fork+1 end
				if q.wx==-100 and q.wy==200 then r.elbow=r.elbow+1 end
				if l.label=="Follow the path out" then r.outs=r.outs+1 end
				if q.wx==l.from.wx and q.wy==l.from.wy and q.idx then r.duplicate=r.duplicate+1 end
			end
			return r
		end
		emit({ab=plan(a,b),ba=plan(b,a),again=plan(a,b),upper=plan(a,c),bend=plan(a,fork),exit=plan(a,p(0,-150,100))})
	` }).emitted;
	for (const r of [out.ab, out.ba, out.again]) {
		assert.deepEqual(r, { mouth: 0, fork: 1, outs: 0, elbow: 1, duplicate: 0 });
	}
	assert.equal(out.bend.elbow, 1);
	assert.equal(out.upper.mouth > 0, true);
	assert.equal(out.exit.mouth, 1);
	assert.ok(out.exit.outs > 0);
});
