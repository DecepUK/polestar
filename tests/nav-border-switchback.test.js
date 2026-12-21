'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// Keep the planner and shipped crossings. Replay the two walking searches
// separately so a delayed answer can arrive on either side of a zone update.
function replay(script) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
		local N, nav = Polestar.Nav, stub.nav
		local T, calls, realWalk = N.travel, {}, N.walk
		Polestar.CharState().flags.taxiSeen = {[0]=true, [1]=true}
		function nav.Compat.GetPlayerMapPosition() return nav.player.map end
		local target
		N.GetTarget = function() return target end
		N.GetTargetWorld = function() return target.c, target.wx, target.wy, target.z end
		N.walk = {
			Searches = function() return true end,
			Floor = function() return nav.player.z end,
			Probe = function(c, x, y, tx, ty, tz, answer)
				calls[#calls + 1] = answer
				return {}
			end,
		}
		local function start(c, map, x, y, z, goal, height)
			nav.faction, nav.level = c == 0 and "Alliance" or "Horde", c == 0 and 36 or 33
			nav.player = {c=c, map=map, wx=x, wy=y, z=z}
			target = {c=c, map=goal, wx=x-250, wy=y, z=height, label="Goal"}
			T.Replan()
			local legs = assert(N.GetRoute())
			assert(#legs == 3 and legs[2].crossing and #calls == 1)
			return legs[1].to
		end
		local function count()
			local legs = N.GetRoute()
			return legs and #legs or 0
		end
		` + script,
	}).emitted;
}

test('a winding checked walk stays local from Westfall into Stranglethorn and beats the crossing', () => {
	const [result] = replay(`
		local x, y = -11305.879106, 721.23925
		start(0, 1436, x, y, 136, 1434, 59.9)
		-- The 1,154 yd walk never gets farther than 333 yd from the goal.
		-- Length alone only guarantees a distance below 702 yd.
		calls[1](1153.54, x, y, {{x=x,y=y,z=136}, {x=x-250,y=y-333}, {x=x-250,y=y,z=59.9}})
		if calls[2] then calls[2](1260) end
		local first = count()
		nav.player.map = 1434
		stub.fire("ZONE_CHANGED_NEW_AREA")
		local across = count()
		nav.player.map = 1436
		stub.fire("ZONE_CHANGED_NEW_AREA")
		emit({first, across, count()})
	`);
	assert.deepEqual(result, [1, 1, 1]);
});

test('a long walk needs a checked local line on the requested floor and a slower crossing', () => {
	for (const [radius, z, rest] of [[null, 59.9, 1260], [600, 59.9, 1260], [333, 110, 1260], [333, 59.9, 50]]) {
		const [legs] = replay(`
			local x, y = -11305.879106, 721.23925
			start(0, 1436, x, y, 136, 1434, 59.9)
			local r = ${radius ?? 'nil'}
			calls[1](1153.54, x, y, r and {{x=x,y=y,z=136}, {x=x-250,y=y-r}, {x=x-250,y=y,z=${z}}})
			if calls[2] then calls[2](${rest}) end
			emit(count())
		`);
		assert.equal(legs, 3);
	}
});

for (const probeFirst of [true, false]) {
	test(`Stonetalon drops a refused Desolace approach locally when both walks fail (probe first ${probeFirst})`, () => {
		const [result] = replay(`
			local pin = start(1, 1442, 336.337248, 919.904079, 194, 1443, 150)
			local function miss() T.WalkUnreachable(pin.c, pin.wx, pin.wy) end
			if ${probeFirst} then calls[1](false) else miss() end
			local one = count()
			if ${probeFirst} then miss() else calls[1](false) end
			local both = count()
			nav.player.map = 1443
			stub.fire("ZONE_CHANGED_NEW_AREA")
			nav.player.map = 1442
			stub.fire("ZONE_CHANGED_NEW_AREA")
			-- The target side's single walk may stay. A refusal must not
			-- bring the same pass back as a way out.
			local back = count()
			T.WalkUnreachable(target.c, target.wx, target.wy)
			local refused = count()
			nav.player.wy = nav.player.wy + 60
			T.Replan()
			emit({one, both, back, refused, count()})
		`);
		assert.deepEqual(result, [3, 0, 1, 1, 3]);
	});
}

test('a different floor or target can still use the same pass', () => {
	const [result] = replay(`
		local pin = start(1, 1442, 336.337248, 919.904079, 194, 1443, 150)
		calls[1](false)
		T.WalkUnreachable(pin.c, pin.wx, pin.wy)
		local both = count()
		nav.player.z = 150
		T.Replan()
		local otherFloor = count()
		nav.player.z = 194
		target = {c=1, map=1443, wx=target.wx, wy=target.wy, z=target.z, label="New goal"}
		T.Replan()
		emit({both, otherFloor, count(), #calls})
	`);
	assert.deepEqual(result, [0, 3, 3, 2]);
});

test('a change in walking danger gives the refused crossing a new search', () => {
	const [result] = replay(`
		local pin = start(1, 1442, 336.337248, 919.904079, 194, 1443, 150)
		calls[1](false)
		T.WalkUnreachable(pin.c, pin.wx, pin.wy)
		local both = count()
		nav.level = nav.level + 1
		T.Replan()
		emit({both, count(), #calls})
	`);
	assert.deepEqual(result, [0, 3, 2]);
});

test('a local Badlands pass remains a useful landmark when neither search finds a path', () => {
	const [result] = replay(`
		local pin = start(0, 1418, -7371.2895714, -3209.411, 340, 2548, 181)
		calls[1](false)
		T.WalkUnreachable(pin.c, pin.wx, pin.wy)
		T.Replan()
		emit(count())
	`);
	assert.equal(result, 3);
});

test('a crossing needs a complete local path to both ends without rides', () => {
	const [result] = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		script: `
			local line = {{x=0,y=0}, {x=35,y=24}, {x=100,y=0}}
			local job = {walkChecked=true, yards=112}
			local check, results = Polestar.Nav.walk.CrossingLine, {}
			local function sample() results[#results+1] = check(line,job,0,0,100,0) end
			sample()
			job.walkChecked=false; sample()
			job.walkChecked=true; job.reached=line[2]; sample()
			job.reached=nil; line.coarse=true; sample()
			line.coarse=nil; line[2].rideFrom=true; sample()
			line[2].rideFrom=nil; line[1].x=4; sample()
			line[1].x=0; line[3].x=94; sample()
			line[3].x=100; job.yards=201; sample()
			emit(results)
		`,
	}).emitted;
	assert.deepEqual(result, [true, false, false, false, false, false, false, false]);
});

test('a checked walk through North Gate Pass keeps its bends in both directions', () => {
	for (const reverse of [false, true]) {
		const [result] = replay(`
			nav.faction, nav.level = "Alliance", 60
			local a = {c=0, map=1426, wx=-5140, wy=-2303, z=400}
			local b = {c=0, map=1432, wx=-4812, wy=-2588, z=352}
			if ${reverse} then a,b=b,a end
			target, nav.player = b,a
			T.Replan()
			local legs = assert(N.GetRoute())
			local pass = assert(legs[2])
			assert(pass.handmade and pass.crossing == "carbonite-loch-modan--dun-morogh-2")
			local entry = pass.from
			a.wx, a.wy = entry.wx, entry.wy
			local mode, length, verified, results = nil, 220, true, {}
			N.walk.LegPath = function(from, to)
				if from == entry and to == pass.to then return length, nil, verified end
			end
			N.walk.Aim = function(c,x,y,tc,tx,ty,hand,z,stop,check)
				if tx == pass.to.wx and ty == pass.to.wy then mode = hand and "manual" or check or "unchecked" end
			end
			local function sample()
				mode = nil
				T.Aim(0, a.wx, a.wy)
				results[#results+1] = mode or "absent"
			end
			sample()
			verified=false
			sample()
			verified=true
			length=560
			sample()
			length=220
			pass.step="chain"
			sample()
			emit(results)
		`);
		assert.deepEqual(result, ['crossing', 'manual', 'manual', 'manual']);
	}
});

// The two 30-yard approach circles overlap. From the bend on the
// Stranglethorn bank, a straight line to the far end misses the bridge.
function bridgeApproach(setup, refresh = '') {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 60
		local p = {c=0, map=1434, wx=-11535.4, wy=-306.2, z=38}
		nav.player = p
		target = {c=0, map=1431, wx=-11102.1, wy=-477.1, z=34, label="Goal"}
		T.Replan()
		local legs = assert(N.GetRoute())
		local first, bridge = legs[1], legs[2]
		assert(first.waypoint and bridge.crossing == "carbonite-stranglethorn-vale--duskwood")
		local bank = first.to
		local W, left, off, checked = N.walk, 31, 2, true
		W.LiveLeft = function(c,x,y)
			if x == bank.wx and y == bank.wy then return left end
		end
		W.Progress = function() return 209,off end
		W.LegPath = function(a,b)
			if a == bridge.from and b == bridge.to then return 58.55,nil,checked end
		end
		W.Aim = function() end
		p.wx,p.wy,p.z = -11363.3,-359.8,66
		${setup}
		T.Aim(0,p.wx,p.wy)
		${refresh}
		T.Aim(0,p.wx,p.wy)
		local kept = T.CurrentLeg() == first
		p.wx,p.wy = bank.wx,bank.wy
		T.Aim(0,p.wx,p.wy)
		emit({kept,T.CurrentLeg() == bridge})
	`);
	return result;
}

test('keep the measured turn onto a short bridge until the near bank', () => {
	assert.deepEqual(bridgeApproach(''), [true, true]);
});

test('a map change, a new price and a periodic refresh all keep the turn onto the same bridge', () => {
	for (const refresh of ['stub.fire("ZONE_CHANGED_NEW_AREA")', 'T.Remeasured()', 'stub.now=stub.now+60; T:Refresh()']) {
		assert.deepEqual(bridgeApproach('', refresh), [true, true]);
	}
});

test('a stale approach or a refused onward walk releases the near bank on refresh', () => {
	for (const change of ['off=22', 'left=nil', 'checked=false', 'T.RefusedTail=function() return true end']) {
		assert.deepEqual(bridgeApproach('', change + '; T.Remeasured()'), [false, false], change);
	}
});

test('a straight approach, a missed path and an unchecked crossing still use the broad radius', () => {
	for (const change of [
		'p.wx,p.wy = bank.wx-24,bank.wy-6',
		'p.wx,p.wy = bank.wx+13,bank.wy+3',
		'left = nil',
		'off = 22',
		'checked = false',
		'bridge.step = "chain"',
	]) assert.deepEqual(bridgeApproach(change), [false, true], change);
});

test('a measured approach on the ridge above the Dun Morogh pass keeps its near entrance', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 1
		local p = {c=0, map=1426, wx=-5451.441492, wy=-2591.109898, z=508}
		nav.player = p
		target = {c=0, map=1432, wx=p.wx, wy=p.wy-250, z=346.2, label="Goal"}
		T.Replan()
		local first = assert(T.CurrentLeg())
		assert(count() == 3)
		N.walk.Progress = function() return 249.7, 2.1 end
		N.walk.Left = function() return 1065.3 end
		N.walk.Aim = function() end
		p.wx, p.wy, p.z = -5586.4, -2492.1, 468
		stub.fire("ZONE_CHANGED_NEW_AREA")
		local kept = T.CurrentLeg() == first
		p.wx, p.wy = first.to.wx, first.to.wy
		T.Aim(p.c, p.wx, p.wy)
		emit({kept, T.CurrentLeg().passes or false})
	`);
	assert.deepEqual(result, [true, 'carbonite-loch-modan--dun-morogh']);
});

test('refreshing a route at the Thunder Bluff north lift keeps the current ride until the player steps off', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Horde", 1
		local p = {c=1, map=1456, wx=-1099.714475, wy=-291.902298, z=160}
		nav.player = p
		function nav.Compat.GetPlayerUnitPosition() return p.wx, p.wy, p.z, p.c end
		target = {c=1, map=1412, wx=-922.93778, wy=-468.678993, z=-39.7, label="Goal"}
		T.Replan()
		calls[1](873, p.wx, p.wy)
		calls[2](369)
		assert(count() == 1)
		local lift = {kind="lift", side="top", wx=-1040.6, wy=-49, z=140.5, endZ=69.1, along=391, r=5}
		assert(T.SplitWalk(1, target.wx, target.wy, {lift}, 870))
		N.walk.Passed = function() return true end
		p.wx, p.wy, p.z = lift.wx, lift.wy, lift.z
		T.Aim(p.c, p.wx, p.wy)
		local ride = T.CurrentLeg()
		assert(ride.kind == "lift")
		stub.now = stub.now + 31
		T:Refresh()
		local tick = T.CurrentLeg() == ride
		p.z = lift.endZ
		T.Remeasured()
		stub.fire("ZONE_CHANGED_NEW_AREA")
		local landing = T.CurrentLeg() == ride
		if landing then
			T.Aim(p.c, p.wx, p.wy)
			p.wy = p.wy - 35
			T.Aim(p.c, p.wx, p.wy)
		end
		emit({tick, landing, T.CurrentLeg().kind})
	`);
	assert.deepEqual(result, [true, true, 'walk']);
});

for (const accepted of [true, false]) {
	test(`combat ending retries an unavailable border walk once (accepted ${accepted})`, () => {
		const [result] = replay(`
			local ask = N.walk.Probe
			nav.Compat.InCombat = function() return stub.inCombat end
			N.walk.Probe = function(...)
				if stub.inCombat then return nil end
				return ask(...)
			end
			local x, y = -11305.879106, 721.23925
			nav.faction, nav.level = "Alliance", 36
			nav.player = {c=0, map=1436, wx=x, wy=y, z=136}
			target = {c=0, map=1434, wx=x-250, wy=y, z=59.9, label="Goal"}
			stub.inCombat = true
			T.Replan()
			stub.advance(.15)
			local before, blocked = count(), #calls
			stub.inCombat = false
			stub.fire("PLAYER_REGEN_ENABLED")
			T:Refresh()
			if calls[1] then calls[1](${accepted ? '310' : 'false'}, x, y) end
			for i = 1, 10 do stub.advance(.1); T:Refresh() end
			emit({before, blocked, #calls, count()})
		`);
		assert.deepEqual(result, [3, 0, 1, accepted ? 1 : 3]);
	});
}

test('a remote walking pass stays in reserve while the local crossing is measured', () => {
	const [result] = replay(`
		local x, y = -11305.879106, 721.23925
		start(0, 1436, x, y, 136, 1434, 59.9)
		local held = not T.Active() and not T.Stop()
		-- A zone event must neither publish the fallback nor restart its clock.
		stub.advance(1.5)
		stub.fire("ZONE_CHANGED_NEW_AREA")
		local pending = not T.Active()
		stub.advance(.6)
		local released = T.Active() and T.Stop() ~= nil
		calls[1](310, x, y)
		emit({held, pending, released, count(), #calls})
	`);
	assert.deepEqual(result, [true, true, true, 1, 1]);
});

test('a rejected local walk makes the long crossing available immediately', () => {
	const [result] = replay(`
		start(0, 1436, -11305.879106, 721.23925, 136, 1434, 59.9)
		local pending = not T.Active()
		local version, route = T.version, N.GetRoute()
		calls[1](false)
		emit({pending, T.Active(), T.Stop() ~= nil, T.version == version and N.GetRoute() == route})
	`);
	assert.deepEqual(result, [true, true, true, true]);
});

test('a local walk unavailable outside combat leaves the pass active', () => {
	const [result] = replay(`
		local ask = N.walk.Probe
		N.walk.Probe = function(...) ask(...); return nil end
		start(0, 1436, -11305.879106, 721.23925, 136, 1434, 59.9)
		emit({T.Active(), T.Stop() ~= nil})
	`);
	assert.deepEqual(result, [true, true]);
});

test('repeated plans in combat cannot keep a remote walking pass on hold', () => {
	const [result] = replay(`
		nav.Compat.InCombat = function() return stub.inCombat end
		N.walk.Probe = function() return nil end
		nav.faction, nav.level = "Alliance", 36
		local x, y = -11305.879106, 721.23925
		nav.player = {c=0, map=1436, wx=x, wy=y, z=136}
		target = {c=0, map=1434, wx=x-250, wy=y, z=59.9, label="Goal"}
		stub.inCombat = true
		T.Replan(true)
		local pending = not T.Active()
		for i = 1, 5 do stub.advance(.45); T.Replan(true) end
		emit({pending, T.Active(), T.Stop() ~= nil})
	`);
	assert.deepEqual(result, [true, true, true]);
});

test('a winding local walk keeps its turn while the last leg of the detour is priced', () => {
	const [result] = replay(`
		local x, y = -11305.879106, 721.23925
		start(0, 1436, x, y, 136, 1434, 59.9)
		calls[1](1153.54, x, y, {{x=x,y=y,z=136}, {x=x-250,y=y-333}, {x=x-250,y=y,z=59.9}})
		local pending = not T.Active()
		calls[2](50)
		emit({pending, T.Active(), count()})
	`);
	assert.deepEqual(result, [true, true, 3]);
});

test('a previous goal cannot start the fallback pass for the next goal', () => {
	const [result] = replay(`
		local x, y = -11305.879106, 721.23925
		start(0, 1436, x, y, 136, 1434, 59.9)
		stub.advance(1.5)
		target = {c=0, map=1434, wx=x-250, wy=y+2, z=59.9, label="New goal"}
		T.Replan()
		calls[1](false)
		stub.advance(.6)
		local pending = not T.Active()
		calls[2](310, x, y)
		emit({pending, count(), #calls})
	`);
	assert.deepEqual(result, [true, 1, 2]);
});

for (const update of ['zone', 'price']) {
	test(`a ${update} update keeps a checked tunnel walk to the same exit while the player follows it`, () => {
		const [result] = replay(`
			local function crossing(mode)
				nav.faction, nav.level = "Alliance", 60
				local p = {c=0, map=1426, wx=-5140, wy=-2303, z=400}
				nav.player = p
				target = {c=0, map=1432, wx=-4812, wy=-2588, z=352, label="Goal"}
				T.Replan()
				local legs = assert(N.GetRoute())
				local pass = assert(legs[2])
				assert(pass.handmade and pass.crossing)
				p.wx, p.wy = pass.from.wx, pass.from.wy
				N.walk.LegPath = function() return 220, nil, true end
				N.walk.Aim = function(c, x, y, tc, tx, ty, hand, z, stop, check)
					N.walk.checkedOnly = check
				end
				T.Aim(0, p.wx, p.wy)
				assert(T.CurrentLeg() == pass and N.walk.checkedOnly == "crossing")
				-- Let the entrance update settle before the mid-tunnel event.
				T:Refresh()
				pass = assert(T.CurrentLeg())
				assert(pass.crossing)
				T.Aim(0, p.wx, p.wy)
				p.wx = (pass.from.wx + pass.to.wx) / 2
				p.wy = (pass.from.wy + pass.to.wy) / 2
				N.walk.Progress = function() return 100, mode == "away" and 60 or 2 end
				N.walk.CheckedAt = function(c,x,y,z)
					return mode ~= "stale" and c == pass.to.c and x == pass.to.wx and y == pass.to.wy and z == pass.to.z
				end
				if mode == "floor" then target.z = target.z + 50 end
				if "${update}" == "zone" then stub.fire("ZONE_CHANGED_NEW_AREA") else T.Remeasured() end
				local current = assert(T.CurrentLeg())
				assert(current.passes == pass.crossing)
				return current == pass
			end
			emit({crossing("live"), crossing("away"), crossing("stale"), crossing("floor")})
		`);
		assert.deepEqual(result, [true, false, false, false]);
	});
}

test('a fresh straight estimate cannot undo a measured turn under a mountain', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 60
		local p = {c=0, map=1426, wx=-5140, wy=-2303, z=400}
		nav.player = p
		target = {c=0, map=1432, wx=-4812, wy=-2588, z=352}
		T.Replan()
		local legs = assert(N.GetRoute())
		local pass, W = assert(legs[2]), N.walk
		assert(pass.crossing)
		p.wx, p.wy = pass.from.wx, pass.from.wy
		W.checkedOnly = "crossing"
		local goal = legs[#legs].to
		local function hold(mode)
			local direct = {kind="walk", from=p, to=goal}
			if mode == "measured" then direct.engine = "cost" end
			if mode == "otherfloor" then
				direct.from = {c=pass.to.c, wx=pass.to.wx, wy=pass.to.wy, z=550}
				direct.engine = "cost"
			end
			if mode == "rerouted" then direct.waypoint = true end
			if mode == "interior" then direct.interiorMouth = 100 end
			if mode == "newfloor" then direct.to = {c=goal.c, wx=goal.wx, wy=goal.wy, z=goal.z+50} end
			W.CheckedAt = function() return mode ~= "stale" end
			W.LiveLeft = function() return mode == "exit" and 20 or 360 end
			W.Progress = function() return 140, mode == "away" and 60 or 1, mode ~= "open" end
			W.Measured = function()
				if mode == "refused" then return function() return false end end
			end
			return not not T.KeepPass(legs,2,{direct},target,0,p.wx,p.wy)
		end
		emit({hold("covered"),hold("open"),hold("measured"),hold("exit"),hold("stale"),
			hold("away"),hold("interior"),hold("newfloor"),hold("refused"),hold("otherfloor"),hold("rerouted")})
	`);
	assert.deepEqual(result, [true, false, false, false, false, false, false, false, false, false, false]);
});

test('a map update midway over a bridge keeps a measured walk close to the straight distance', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 60
		local p = {c=0, map=1417, wx=-2043.75, wy=-2464.583333, z=76}
		nav.player = p
		target = {c=0, map=1437, wx=-2714.583333, wy=-2493.75, z=70}
		T.Replan()
		local legs, W = assert(N.GetRoute()), N.walk
		local pass, onward = legs[2], legs[3]
		assert(pass and pass.crossing and onward and onward.kind=="walk")
		p.map, p.wx, p.wy, p.z = 1437, -2366.747, -2497.093, 88
		W.checkedOnly = "crossing"
		local function hold(mode)
			local direct = {kind="walk", from=p, to=onward.to}
			onward.engine = mode=="estimate" and "cost" or "path"
			onward.yards = mode=="long" and 520 or 249
			if mode=="new" then direct.engine = "path" end
			W.CheckedAt = function() return mode~="stale" end
			W.Progress = function() return mode=="early" and 8 or 122, mode=="away" and 15 or 2.3, false end
			W.LiveLeft = function() return mode=="backtrack" and 165 or 110.64 end
			W.LegPath = function(a,b)
				assert(a == onward.from and b == onward.to)
				return onward.yards, nil, mode~="sketch"
			end
			W.Measured = function()
				if mode=="refused" then return function() return false end end
			end
			return not not T.KeepPass(legs,2,{direct},target,0,p.wx,p.wy,true)
		end
		emit({hold("bridge"),hold("estimate"),hold("new"),hold("long"),hold("early"),hold("away"),
			hold("stale"),hold("backtrack"),hold("refused"),hold("sketch")})
	`);
	assert.deepEqual(result, [true,false,false,false,false,false,false,false,false,false]);
});

test('a short walk measured before the last turn does not cancel a crossing from a later position', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 60
		local p = {c=1, map=1443, wx=-1997.916667, wy=2389.583333, z=52}
		nav.player = p
		target = {c=1, map=1444, wx=-2714.583333, wy=2318.75, z=68}
		T.Replan()
		local old, W = assert(N.GetRoute()), N.walk
		local pass, onward = old[2], old[3]
		assert(pass and pass.crossing and onward)
		p.wx,p.wy,p.z=-2446.095079,2329.114706,116
		T.Replan()
		assert(#calls==1)
		calls[1](302,p.wx,p.wy)
		W.checkedOnly = "crossing"
		W.CheckedAt = function() return true end
		W.Progress = function() return 251,3.7,false end
		W.LegPath = function() return onward.yards,nil,true end
		local function hold(mode)
			local direct = {kind="walk",from=p,to=onward.to}
			onward.engine, onward.yards = "path", mode=="long" and 490 or 246
			if mode=="price" then direct.engine="cost" end
			W.LiveLeft = function() return mode=="here" and 69 or mode=="exit" and 18 or 41.05 end
			return not not T.KeepPass(old,2,{direct},target,1,p.wx,p.wy)
		end
		local here = hold("here")
		p.wx,p.wy,p.z=-2466.98907,2310.576596,122
		emit({here,hold("moving"),hold("price"),hold("exit"),hold("long")})
	`);
	assert.deepEqual(result, [false,true,false,false,false]);
});

test('a checked pass keeps the last bend inside the broad exit radius', () => {
	for (const reverse of [false, true]) {
		const [result] = replay(`
			local function approach(mode)
				nav.faction, nav.level = "Alliance", 60
				local p = {c=0, map=1426, wx=-5140, wy=-2303, z=400}
				target = {c=0, map=1432, wx=-4812, wy=-2588, z=352}
				if ${reverse} then p, target = target, p end
				nav.player = p
				T.Replan()
				local pass = assert(N.GetRoute()[2])
				assert(pass.crossing and pass.radius == 30)
				p.wx, p.wy = pass.from.wx, pass.from.wy
				local W = N.walk
				W.LegPath = function() return 220, nil, mode ~= "unverified" end
				W.Aim = function(c,x,y,tc,tx,ty,hand,z,stop,check) W.checkedOnly = check end
				T.Aim(0, p.wx, p.wy)
				assert(T.CurrentLeg() == pass)
				W.Progress = function() return 180, mode == "away" and 40 or 1 end
				W.CheckedAt = function(c,x,y,z)
					return mode ~= "stale" and c == pass.to.c and x == pass.to.wx and y == pass.to.wy and z == pass.to.z
				end
				local remaining = 35
				W.LiveLeft = function() if mode ~= "lost" then return remaining end end
				-- The path turns once more under the ridge before the exit.
				p.wx, p.wy = pass.to.wx - 26, pass.to.wy
				T.Aim(0, p.wx, p.wy)
				local held = T.CurrentLeg() == pass
				p.wx, remaining = pass.to.wx - 9, 10
				T.Aim(0, p.wx, p.wy)
				assert(T.CurrentLeg() ~= pass)
				return held
			end
			emit({approach("following"), approach("away"), approach("stale"), approach("unverified"), approach("lost")})
		`);
		assert.deepEqual(result, [true, false, false, false, false]);
	}
});

for (const update of ['subzone', 'zone', 'tram']) {
	test(`a ${update} update keeps the checked turn before the next walk`, () => {
		const [result] = replay(`
			nav.faction, nav.level = "Alliance", 60
			local tram = ${update === 'tram'}
			local p = tram and {c=0, map=1426, wx=-5150, wy=-720, z=438}
				or {c=0, map=1426, wx=-5140, wy=-2303, z=400}
			nav.player = p
			target = tram and {c=0, map=1453, wx=-8830, wy=620, z=95}
				or {c=0, map=1432, wx=-4812, wy=-2588, z=352}
			local W = N.walk
			W.LegPath = function() return tram and 110 or 220, nil, true end
			W.Aim = function(c,x,y,tc,tx,ty,hand,z,stop,check) W.checkedOnly = check end
			T.Replan()
			local pass = assert(N.GetRoute()[2])
			assert(pass.crossing)
			p.wx, p.wy = pass.from.wx, pass.from.wy
			T.Aim(0, p.wx, p.wy)
			assert(T.CurrentLeg() == pass and W.checkedOnly == "crossing")
			if tram then
				assert(N.GetRoute()[4].kind == "tram")
				p.map = 1455
				p.wx, p.wy = (pass.from.wx + pass.to.wx) / 2, (pass.from.wy + pass.to.wy) / 2
			else
				T:Refresh()
				pass = assert(T.CurrentLeg())
				T.Aim(0, p.wx, p.wy)
				p.wx, p.wy = pass.to.wx - 26, pass.to.wy
				if ${update === 'zone'} then p.map = 1432 end
			end
			W.CheckedAt = function(c,x,y,z)
				return c == pass.to.c and x == pass.to.wx and y == pass.to.wy and z == pass.to.z
			end
			W.LiveLeft = function(c,x,y,z) if W.CheckedAt(c,x,y,z) then return tram and 80 or 35 end end
			W.Progress = function() return 40, 1, true end
			T.Aim(0, p.wx, p.wy)
			assert(T.CurrentLeg() == pass)
			stub.fire(tram and "ZONE_CHANGED_NEW_AREA" or "ZONE_CHANGED")
			local kept = T.CurrentLeg() == pass
			p.wx, p.wy = pass.to.wx, pass.to.wy
			T.Aim(0, p.wx, p.wy)
			emit({kept, T.CurrentLeg() ~= pass})
		`);
		assert.deepEqual(result, [true, true]);
	});
}

test('a late tunnel search replaces the distance without skipping a bend the player walked back to', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 60
		local p = {c=0, map=1426, wx=-5140, wy=-2303, z=400}
		nav.player, N.walk = p, realWalk
		target = {c=0, map=1432, wx=-4812, wy=-2588, z=352}
		local pending
		local path = {
			HasData = function() return true end,
			Find = function(c, from, to, cb)
				pending = function()
					pending = nil
					cb({
						{map=c, x=from.x, y=from.y, z=from.z or 400},
						{map=c, x=to.x-26, y=to.y+15, z=370, covered=true},
						{map=c, x=to.x-26, y=to.y, z=360, covered=true},
						{map=c, x=to.x, y=to.y, z=352, covered=true},
					}, nil, {walkChecked=true, yards=41+math.sqrt((to.x-26-from.x)^2+(to.y+15-from.y)^2)})
				end
				return {}
			end,
			Cancel = function() end,
		}
		Polestar_NavEngine, N.Path = path, path
		Polestar.Set("nav.navRouting", true)
		realWalk.LegPath = function() return 220, nil, true end
		T.Replan()
		local pass = assert(N.GetRoute()[2])
		local to = pass.to
		p.wx, p.wy = pass.from.wx, pass.from.wy
		T.Aim(0, p.wx, p.wy)
		assert(pass.crossing and realWalk.checkedOnly == "crossing")
		pending()
		T.Aim(0, p.wx, p.wy)
		p.wx, p.wy, p.z = to.wx - 26, to.wy + 12, 368
		T.Aim(0, p.wx, p.wy)
		assert(T.CurrentLeg() == pass and realWalk.LiveLeft(0, to.wx, to.wy, to.z))
		stub.advance(20)
		p.wx, p.wy = to.wx + 60, to.wy + 50
		T.Aim(0, p.wx, p.wy)
		p.wx, p.wy = to.wx - 26, to.wy + 12
		pending()
		assert(realWalk.CheckedAt(0, to.wx, to.wy, to.z))
		local stale = realWalk.LiveLeft(0, to.wx, to.wy, to.z)
		assert(not realWalk.LastAim())
		local along, off, covered, left = realWalk.Progress(0, to.wx, to.wy, p.wx, p.wy)
		assert(along > 0 and off < 1 and covered and math.abs(left-38) < .1)
		assert(not realWalk.Progress(0, to.wx, to.wy, to.wx-200, to.wy-200))
		T.Aim(0, p.wx, p.wy)
		local kept = T.CurrentLeg() == pass
		p.wx, p.wy = to.wx, to.wy
		T.Aim(0, p.wx, p.wy)
		emit({stale == nil, kept, T.CurrentLeg() ~= pass})
	`);
	assert.deepEqual(result, [true, true, true]);
});

test('entering the local search radius does not pause a crossing already in progress', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 36
		local x, y = -11305.879106, 721.23925
		nav.player = {c=0, map=1436, wx=x+200, wy=y, z=136}
		target = {c=0, map=1434, wx=x-250, wy=y, z=59.9, label="Goal"}
		T.Replan()
		assert(T.Active() and #calls == 0)
		nav.player.wx = x
		T.Replan()
		emit({#calls, T.Active(), T.Stop() ~= nil})
	`);
	assert.deepEqual(result, [1, true, true]);
});

test('the map and following addons wait for the same border choice as the walker', () => {
	const [result] = replay(`
		local pins, trail = false, false
		local P = Polestar.Pins
		P.SetLayer = function(name, list) if name == "nav.route" then pins = #list > 0 end end
		P.ClearLayer = function(name) if name == "nav.route" then pins = false end end
		P.SetTrail = function() trail = true end
		P.ClearTrail = function() trail = false end
		Polestar.Set("nav.worldPins", true)
		Polestar.Set("nav.trailDots", true)
		N.LiveCoords = function(t) return t.map, 50, 50 end
		nav.Compat.WorldToMap = function() return 50, 50 end
		N.CanDrawGroundApproach = function() return true end
		start(0, 1436, -11305.879106, 721.23925, 136, 1434, 59.9)
		N.layers.Update()
		local held = {pins, trail, N.API.Target().next ~= nil, N.GetRouteGeometry() ~= nil}
		calls[1](false)
		emit({held, {pins, trail, N.API.Target().next ~= nil, N.GetRouteGeometry() ~= nil}})
	`);
	assert.deepEqual(result, [[false, false, false, false], [true, true, true, true]]);
});

test('the nearby Timbermaw entrance stays available on the way from Winterspring to Felwood', () => {
	const [result] = replay(`
		nav.faction, nav.level = "Alliance", 50
		local x, y = 6792.166363, -2236.583
		nav.player = {c=1, map=1452, wx=x, wy=y, z=662}
		target = {c=1, map=1448, wx=x, wy=y+250, z=563.4, label="Goal"}
		T.Replan()
		local legs = assert(N.GetRoute())
		emit({#calls, legs[2].crossing, T.Active(), T.Stop() ~= nil})
	`);
	assert.deepEqual(result, [1, 'carbonite-felwood--winterspring', true, true]);
});

function finishClimb(refresh) {
	const [result] = replay(`
		local function walk(mode)
			nav.faction, nav.level = "Alliance", 37
			local p = {c=0, map=1418, wx=-7364.6, wy=-2726, z=378}
			nav.player = p
			target = {c=0, map=1418, wx=-7116.8, wy=-2730.9, z=241.8, label="Goal"}
			N.walk.CheckedLeft, N.walk.Measured = nil, nil
			T.Replan()
			assert(count() == 1, "start on the goal side")
			local first = T.CurrentLeg()
			p.map, p.wx, p.wy, p.z = 1428, -7501.8, -2996.7, 210
			N.walk.CheckedLeft = function(c, x, y, z)
				assert(c==0 and x==target.wx and y==target.wy and z==target.z)
				if mode ~= "unverified" then return mode == "faster" and 8000 or 1500 end
			end
			N.walk.Progress = function() return 565, mode=="away" and 55 or 2 end
			-- The ordinary rule for keeping a walk needs at least 50 yd left.
			N.walk.Left = function() return 42 end
			if mode == "floor" then target.z = target.z + 60 end
			if mode == "hostile" then first.hubs = {"Town"} end
			if mode == "refused" then
				N.walk.Measured = function()
					return function(_,_,_,here) if here then return false end end
				end
			end
			if mode == "split" or mode == "lift" or mode == "newWalk" then
				local parent = {leg=first}
				local pieces = {{kind="walk",parent=parent,to={c=0}}, {kind="walk",parent=parent,to=first.to}}
				if mode == "lift" then table.insert(pieces,2,{kind="lift",parent=parent}) end
				if mode == "newWalk" then pieces[2].parent = nil end
				local other = {{kind="walk",seconds=400}, {kind="walk",crossing="pass",to=first.to,seconds=10}}
				return T.KeepFinish(other,target,p.c,p.wx,p.wy,pieces,1)
			end
			if mode == "close" then
				local other = {{kind="walk",seconds=1500/T.walkSpeed}, {kind="walk",crossing="pass",to=first.to,seconds=10}}
				return T.KeepFinish(other,target,p.c,p.wx,p.wy)
			end
			${refresh}
			return count() == 1 and T.CurrentLeg() == first
		end
		emit({walk("live"), walk("unverified"), walk("faster"), walk("away"), walk("floor"), walk("hostile"), walk("refused"), walk("close"), walk("split"), walk("lift"), walk("newWalk")})
	`);
	assert.deepEqual(result, [true, false, false, false, false, false, false, false, true, false, false]);
}

test('a late walking price cannot replace the last checked climb with a longer tour through other passes', () => {
	finishClimb('T.Remeasured()');
});

test('a zone event near the end of a checked climb keeps the same protection as a new price', () => {
	finishClimb('stub.fire("ZONE_CHANGED_NEW_AREA")');
});
