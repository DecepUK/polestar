'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// Use the shipped one-way portals and the arrow's own sampling and zone refresh.
function run(script) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
		local N, nav, C = Polestar.Nav, stub.nav, stub.nav.Compat
		local T, portals = N.travel, {}
		for _, t in ipairs(N.GetTravelData().portals) do portals[t.id] = t end
		local climb, enter = portals["portal-azshara-tower"], portals["portal-sanctum-chamber"]
		local leave, sky = portals["portal-sanctum-tower"], portals["portal-skyborne-stormwind"]
		local chamber = "wizards-sanctum-chamber"
		local xylem = {map=1447, c=1, wx=3982.1, wy=-4760.2, z=304.8, name="Archmage Xylem"}
		local jennea = {map=1453, c=0, wx=-8989.7, wy=861.9, z=29.7, name="Jennea Cannon"}
		local flight = N.GetTaxiNode(2)
		nav.maps[1447] = {c=1, top=5341.667, bottom=1960.417, left=-3277.083, right=-8347.916}
		nav.maps[1453] = {c=0, top=-7995.83, bottom=-9154.17, left=1722.92, right=-14.584}
		nav.maps[1416] = {c=0, top=1500, bottom=-366.667, left=783.333, right=-2016.667}
		nav.faction, nav.level = "Alliance", 60
		Polestar.CharState().flags.taxiSeen = {[0]=true, [1]=true}
		function C.GetPlayerMapPosition()
			local p = nav.player
			return p.map, C.WorldToMap(p.c, p.wx, p.wy, p.map)
		end
		function C.GetPlayerUnitPosition()
			local p = nav.player
			return p.wx, p.wy, p.z, p.c
		end
		local function place(p, z, offset)
			nav.player = {map=p.map, c=p.c, wx=p.wx+(offset or 0), wy=p.wy, z=z}
		end
		local function nextPortal()
			local legs, i = N.GetRoute()
			for k = i or 1, legs and #legs or 0 do
				if legs[k].kind == "portal" then return legs[k].transport.id end
			end
			return false
		end
		local function start(t, goal, z)
			N.ClearTarget()
			T.place, T.seen = t == leave and chamber or nil, {}
			nav.race = t.race or "Human"
			place(t.a, z)
			local x, y = C.WorldToMap(goal.c, goal.wx, goal.wy, goal.map)
			N.SetTarget(goal.map, x, y, goal.name, nil, nil, goal.z)
			stub.runTimers()
			N.Sample()
			assert(nextPortal() == t.id, "expected departure via " .. t.id)
		end
		local function zone()
			stub.fire("ZONE_CHANGED_NEW_AREA")
			stub.runTimers()
		end
		local function land(t, delay, z, first, offset)
			stub.now = stub.now + delay
			place(t.b, z, offset)
			if first then zone() end
			N.Sample()
			T:Refresh()
			if not first then zone() end
			N.Sample()
			stub.now = stub.now + 3
			T:Refresh()
			N.Sample()
			return { T.place or false, nextPortal(), T.CurrentLabel() }
		end
		` + script,
	}).emitted;
}

for (const first of [false, true]) {
	const order = first ? 'zone update first' : 'arrival sample first';
	test(`a delayed portal to Xylem stays on the plateau without a height (${order})`, () => {
		const [result] = run(`start(climb, xylem); emit(land(climb, 2, nil, ${first}))`);
		assert.deepEqual(result, ['xylems-tower', false, 'Archmage Xylem']);
	});

	test(`a delayed Sanctum crossing keeps the right floor in both directions (${order})`, () => {
		const [inside, outside, fromDalaran] = run(`
			start(enter, jennea)
			emit(land(enter, 2, nil, ${first}))
			start(leave, flight)
			emit(land(leave, 2, nil, ${first}))
			start(sky, flight)
			emit(land(sky, 2, nil, ${first}))
		`);
		assert.deepEqual(inside, ['wizards-sanctum-chamber', false, 'Jennea Cannon']);
		assert.deepEqual(outside.slice(0, 2), [false, false]);
		assert.deepEqual(fromDalaran.slice(0, 2), ['wizards-sanctum-chamber', 'portal-sanctum-tower']);
	});
}

test('a known floor confirms a delayed Sanctum exit even a few yards past the landing', () => {
	const [outside] = run(`
		start(leave, flight, leave.a.z)
		emit(land(leave, 2, leave.b.z, false, 3))
	`);
	assert.deepEqual(outside.slice(0, 2), [false, false]);
});

for (const delay of [0.05, 2]) {
	test(`the exact landing on the wrong floor leaves the portal ahead (${delay}s)`, () => {
		const [stillInside, stillAbove, stillBelow] = run(`
			start(leave, flight, leave.a.z)
			emit(land(leave, ${delay}, leave.a.z))
			start(enter, jennea, enter.a.z)
			emit(land(enter, ${delay}, enter.a.z))
			start(climb, xylem, climb.a.z)
			emit(land(climb, ${delay}, climb.a.z))
		`);
		assert.deepEqual(stillInside.slice(0, 2), ['wizards-sanctum-chamber', 'portal-sanctum-tower']);
		assert.deepEqual(stillAbove.slice(0, 2), [false, 'portal-sanctum-chamber']);
		assert.deepEqual(stillBelow.slice(0, 2), [false, 'portal-azshara-tower']);
	});
}

test('a landing without a recent matching departure cannot put the player in the chamber', () => {
	const [without, unrelated, walked] = run(`
		place(enter.b)
		T.Placed(enter.b.c, enter.b.wx, enter.b.wy)
		emit(T.place or false)
		start(enter, jennea)
		emit(land(sky, 2))
		start(enter, jennea)
		place(enter.a, nil, 3)
		stub.now = stub.now + 0.5
		N.Sample()
		emit(land(enter, 2))
	`);
	assert.equal(without, false);
	assert.equal(unrelated[0], false);
	assert.equal(walked[0], false);
});

test('the tower and chamber need evidence of a crossing even at the exact landing', () => {
	const [out] = run(`
		start(enter, jennea)
		stub.now = stub.now + 2
		N.Sample()
		local standing = T.place
		place(enter.b)
		stub.now = stub.now + 2
		N.Sample()
		local walked = T.place
		start(enter, jennea)
		place(enter.b)
		stub.now = stub.now + 0.2
		N.Sample()
		local jumped = T.place
		start(climb, xylem)
		local expired = land(climb, 30)
		emit({standing or false, walked or false, jumped or false, expired[1]})
	`);
	assert.deepEqual(out, [false, false, 'wizards-sanctum-chamber', false]);
});
