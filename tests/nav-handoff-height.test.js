'use strict';
// Capture the stops the real Nav modules hand to Shortest Path Forever.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script, api = 'version = 2, NavigateRoute = route') {
	return runAddon({
		stubs: ['stub_nav.lua'],
		before: `
local nav, stops, cancels = stub.nav, {}, {}
local function route(owner, list)
	assert(owner == "Polestar" and #list == 1)
	stops[#stops + 1] = list[1]
	return true
end
local function single(...)
	stops[#stops + 1] = { n = select("#", ...), args = { ... } }
	return true
end
local A = { ${api}, Cancel = function(owner) cancels[#cancels + 1] = owner end }
ShortestPathForever = { API = A }`,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		saved: { Polestar: 'PolestarDB = { schema = 1, settings = { nav = { spfHandoff = true } } }' },
		login: true,
		script: `
local N = Polestar.Nav
nav.useTravelWorld()
local function point(z)
	nav.setWaypoint({ map = 9000, x = 50, y = 40, kind = "accept", label = "Test", z = z })
end
${script}`,
	}).emitted[0];
}

test("the Ban'ethil pickup sends Lynessa's floor with the live map point", () => {
	const stops = run(`
		nav.maps[1438] = nav.maps[9000]
		nav.setWaypoint({ map = 1438, x = 44.63, y = 58.87, z = 1257.4, kind = "accept",
			label = "Sentinel Lynessa Duskblossom", quest = 99053 })
		N.Reapply()
		emit(stops)`);
	assert.deepEqual(stops, [{ map: 1438, x: 0.4463, y: 0.5887, z: 1257.4, title: 'Sentinel Lynessa Duskblossom', kind: 'pickup' }]);
});

test('a change of floor alone sends a new stop once, including gaining or losing a known floor', () => {
	const stops = run(`
		point(nil)
		point(0)
		point(0)
		point(-16.1)
		point(-16.1)
		point(nil)
		point("12")
		point(0/0)
		point(math.huge)
		point(-math.huge)
		issecretvalue = function(v) return v == 13 end
		point(13)
		emit(stops)`);
	assert.deepEqual(stops.map((s) => s.z), [undefined, 0, -16.1, undefined]);
});

test('only the selected spawn supplies a floor, leaving area circles and quest ownership intact', () => {
	const stops = run(`
		local spots = { { x = 50, y = 40, r = 30, z = 12 }, { x = 55, y = 40, r = 20, z = -4 } }
		local goal = { t = "kill", quest = 101, map = 9000, x = 50, y = 40, z = 12, spots = spots }
		nav.Engine.GetGuide = function() return { steps = { { goals = { goal } } } } end
		local wp = { map = goal.map, x = spots[2].x, y = spots[2].y, z = spots[2].z, spots = spots, spot = 2,
			stepIndex = 1, goalIndex = 1, kind = goal.t, label = "Wolves", area = spots[2].r, r = 8 }
		nav.setWaypoint(wp)
		wp.z = goal.z
		nav.setWaypoint(wp)
		wp.z = nil
		nav.setWaypoint(wp)
		spots[2].z = nil
		nav.setWaypoint(wp)
		-- An area pointed somewhere else no longer describes the selected spawn.
		wp.spot, wp.z = 1, spots[1].z
		nav.setWaypoint(wp)
		emit(stops)`);
	const area = {
		map: 9000, x: 0.55, y: 0.4, title: 'Wolves', kind: 'objective', hold: true, radius: 28, questID: 101,
		shapes: [{ map: 9000, x: 0.5, y: 0.4, radius: 38 }, { map: 9000, x: 0.55, y: 0.4, radius: 28 }],
	};
	assert.deepEqual(stops, [{ ...area, z: -4 }, area]);
});

test('waiting for a position sends the latest chosen point in its live map frame', () => {
	const out = run(`
		nav.player = nil
		point(12)
		nav.era[9000] = { c = 0, top = 500, bottom = -500, left = 500, right = -500 }
		N.SetTarget(9000, 40, 20, "Trainer", "e", "trainer", 32)
		local waiting = #stops
		nav.place(0, 0)
		stub.fire("ZONE_CHANGED_NEW_AREA")
		N.Reapply()
		emit({ waiting = waiting, stops = stops })`);
	assert.equal(out.waiting, 0);
	assert.deepEqual(out.stops, [{ map: 9000, x: 0.45, y: 0.35, z: 32, title: 'Trainer', kind: 'trainer' }]);
});

test('a manual pin and an adjusted dock never borrow a nearby floor', () => {
	const out = run(`
		N.GetTravelData().transports[1].a.board = { wx = -910, wy = 0, z = 8 }
		N.SetTarget(9000, 50, 95, "Docks")
		local _, wx, _, z, dock = N.GetTargetWorld()
		N.SetTarget(9000, 50, 40, "Pin")
		emit({ stops = stops, adjusted = { wx, z, dock } })`);
	assert.deepEqual(out.adjusted, [-910, 8, true]);
	assert.deepEqual(out.stops, [
		{ map: 9000, x: 0.5, y: 0.95, title: 'Docks', kind: 'boat' },
		{ map: 9000, x: 0.5, y: 0.4, title: 'Pin' },
	]);
});

test('a deferred handoff uses only the latest floor and cancels a cleared target after combat', () => {
	const out = run(`
		point(12)
		stub.inCombat = true
		point(20)
		point(32)
		local during = #stops
		stub.inCombat = false
		stub.fire("PLAYER_REGEN_ENABLED")
		stub.inCombat = true
		point(20)
		nav.setWaypoint(nil)
		local early = #cancels
		stub.inCombat = false
		stub.fire("PLAYER_REGEN_ENABLED")
		N.Reapply()
		emit({ during = during, early = early, stops = stops, cancels = cancels })`);
	assert.equal(out.during, 1);
	assert.equal(out.early, 0);
	assert.deepEqual(out.stops.map((s) => s.z), [12, 32]);
	assert.deepEqual(out.cancels, ['Polestar']);
});

test('a journey cleared by the player stays cleared and its status waits for combat to end', () => {
	const out = run(`
		point(12)
		local checks = 0
		A.Ended = function() checks = checks + 1; return "cleared" end
		stub.inCombat = true
		N.handoff:Refresh()
		local during = checks
		stub.inCombat = false
		stub.fire("PLAYER_REGEN_ENABLED")
		point(12)
		nav.setWaypoint(nil)
		emit({ during = during, checks = checks, sent = #stops, cancelled = #cancels })`);
	assert.deepEqual(out, { during: 0, checks: 1, sent: 1, cancelled: 0 });
});

test('a journey the player clears during combat needs no second cancellation', () => {
	const api = 'version = 2, NavigateRoute = route, Subscribe = function(fn) ShortestPathForever.API.changed = fn end';
	const out = run(`
		point(12)
		local checks = 0
		A.Ended = function() checks = checks + 1; return "cleared" end
		stub.inCombat = true
		A.changed()
		nav.setWaypoint(nil)
		local during = checks
		stub.inCombat = false
		stub.fire("PLAYER_REGEN_ENABLED")
		emit({ during = during, checks = checks, cancelled = #cancels })`, api);
	assert.deepEqual(out, { during: 0, checks: 1, cancelled: 0 });
});

test('version 1 and the six-argument Navigate fallback ignore floor changes', () => {
	const script = 'point(12); point(32); emit(stops)';
	assert.deepEqual(run(script, 'version = 1, NavigateRoute = route'), [
		{ map: 9000, x: 0.5, y: 0.4, title: 'Test', kind: 'pickup' },
	]);
	for (const version of [1, 2]) {
		assert.deepEqual(run(script, `version = ${version}, Navigate = single`), [
			{ n: 6, args: ['Polestar', 9000, 0.5, 0.4, 'Test', 'pickup'] },
		]);
	}
});
