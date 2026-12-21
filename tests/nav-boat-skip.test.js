'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('skipping the Menethil boat also skips boarding it for an intermediate stop', () => {
	const [result] = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
		local N, nav, C = Polestar.Nav, stub.nav, stub.nav.Compat
		local boat
		for _, t in ipairs(N.GetTravelData().transports) do
			if t.id == "boat-menethil-auberdine" then boat = t end
		end
		nav.faction, nav.level = "Alliance", 60
		Polestar.CharState().flags.taxiSeen = {[0]=true, [1]=true}
		nav.maps[1437] = {c=0, top=-2147.917, bottom=-4904.167, left=-389.583, right=-4525}
		nav.maps[1439] = {c=1, top=8333.333, bottom=3966.667, left=2941.667, right=-3608.333}
		nav.player = boat.a.board or boat.a
		function C.GetPlayerMapPosition()
			local p = nav.player
			return p.map, C.WorldToMap(p.c, p.wx, p.wy, p.map)
		end
		function C.GetPlayerUnitPosition()
			local p = nav.player
			return p.wx, p.wy, p.z, p.c
		end
		local function start()
			N.ClearTarget()
			local goal = boat.b.board or boat.b
			local x,y = C.WorldToMap(goal.c, goal.wx, goal.wy, goal.map)
			N.SetTarget(goal.map,x,y,goal.name,nil,nil,goal.z)
		end
		local function boarding()
			stub.runTimers()
			N.Sample()
			local legs, i = N.GetRoute()
			assert(legs and legs[i], "expected a route")
			for j=i,#legs do
				local l = legs[j]
				if l.kind == "boat" then return l.transport.id .. "/" .. l.side end
			end
			return "other"
		end
		start()
		local before = boarding()
		assert(N.prompts.SkipLeg())
		local after = boarding()
		stub.fire("ZONE_CHANGED")
		local refreshed = boarding()
		start()
		emit({before, after, refreshed, boarding()})
		`,
	}).emitted;
	assert.equal(result[0], 'boat-menethil-auberdine/a');
	for (const first of result.slice(1, 3)) {
		assert.notEqual(first, 'boat-menethil-auberdine/a');
		assert.notEqual(first, 'boat-menethil-southshore/a');
	}
	assert.equal(result[3], result[0]);
});
