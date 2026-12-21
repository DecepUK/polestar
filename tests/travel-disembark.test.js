'use strict';
// Early disembark from a boat or transport (#4595): swimming away from the
// pier or jumping off mid-crossing, walking away inland after approaching the
// dock, or running on land under own speed after departure must clear the
// boarded state and replan instead of waiting for boardDeadline. Standing or
// shifting briefly on a moving deck must stay underway.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const NAV_FILES = ['Core/Init.lua', 'Nav/Nav.xml'];

const PRELUDE = `
local N = Polestar.Nav
local nav = stub.nav
nav.faction = "Alliance"
Polestar.CharState().flags.taxiSeen = { [0] = true, [1] = true }
nav.useTravelWorld(nil, 30)
local function route()
	local legs, ci = N.GetRoute()
	local out = {}
	for i = ci or 1, legs and #legs or 0 do
		out[#out + 1] = legs[i].kind .. "|" .. legs[i].label
	end
	return out
end
local function curLeg()
	local legs, ci = N.GetRoute()
	return legs and legs[ci] or nil
end
local function state()
	local s = N.Sample()
	local leg = curLeg()
	return {
		sample = s,
		route = route(),
		kind = leg and leg.kind or nil,
		underway = leg and leg.underway == true or false,
		caption = N.travel and N.travel.CurrentLabel() or nil,
	}
end
`;

function runNav(script) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: NAV_FILES }],
		login: true,
		script: PRELUDE + '\n' + script,
	}).emitted[0];
}

test('Compat.GetPlayerSpeed reads active speed and hides secret or errored values', () => {
	const [out] = runAddon({
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua'] }],
		login: true,
		script: `
			local C = Polestar.Compat
			assert(type(C.GetPlayerSpeed) == "function", "missing Compat.GetPlayerSpeed")
			local speed = 0
			function GetUnitSpeed(u) return speed, 7, 0, 0 end
			local a = C.GetPlayerSpeed()
			speed = 7
			local b = C.GetPlayerSpeed()
			function GetUnitSpeed() error("blocked") end
			local c = C.GetPlayerSpeed()
			local secret = setmetatable({}, {})
			function issecretvalue(v) return v == secret end
			function GetUnitSpeed() return secret, 7, 0, 0 end
			local d = C.GetPlayerSpeed()
			emit({ a = a, b = b, errNil = c == nil, secretNil = d == nil })
		`,
	}).emitted;
	assert.deepEqual(out, { a: 0, b: 7, errNil: true, secretNil: true });
});

test('jumping off a sailing boat into water replans promptly instead of waiting for boardDeadline (#4595)', () => {
	const out = runNav(`
		nav.place(-895, 0, 0)
		N.SetTarget(9001, 50, 50, "Farland quest")
		local atDock = state()
		-- Boat pulls away past LEAVE while standing on deck: underway.
		nav.place(-1050, 0, 0)
		local underway = state()
		-- Player jumps off the boat into the water: arrow Sample notices first, then ticker Refreshes.
		nav.swimming = true
		nav.place(-1060, 0, 0)
		local jumpedSample = state()
		stub.advance(1)
		local afterTick = state()
		emit({ atDock = atDock, underway = underway, jumpedSample = jumpedSample, afterTick = afterTick })
	`);
	assert.equal(out.atDock.route[0], 'boat|Take the boat to Farland Pier');
	assert.equal(out.underway.underway, true);
	assert.equal(out.underway.caption, 'Riding the boat to Farland Pier');
	assert.equal(out.jumpedSample.underway, false);
	assert.equal(out.afterTick.underway, false);
	assert.equal(out.afterTick.route[0], 'walk|Walk to the boat');
});

test('jumping off into water also replans on the Refresh ticker when Nav.Sample is not polled (#4595)', () => {
	const out = runNav(`
		nav.place(-895, 0, 0)
		N.SetTarget(9001, 50, 50, "Farland quest")
		N.Sample()
		nav.place(-1050, 0, 0)
		N.Sample()
		assert(curLeg() and curLeg().underway == true, "expected underway")
		-- Only Refresh runs while arrow updates are paused/hidden: must still replan on water.
		nav.swimming = true
		nav.place(-1060, 0, 0)
		stub.advance(1)
		local leg = curLeg()
		emit({ route = route(), underway = leg and leg.underway == true or false })
	`);
	assert.equal(out.underway, false);
	assert.equal(out.route[0], 'walk|Walk to the boat');
});

test('swimming past BOARD from the dock clears boarded instead of marking the boat underway (#4595)', () => {
	const out = runNav(`
		nav.place(-895, 0, 0)
		N.SetTarget(9001, 50, 50, "Farland quest")
		N.Sample()
		nav.swimming = true
		nav.place(-965, 0, 0) -- 65 yd from dock: > BOARD (60), < LEAVE (90)
		local at65 = state()
		stub.advance(1)
		local replanned = state()
		emit({ at65 = at65, replanned = replanned })
	`);
	assert.equal(out.at65.underway, false);
	assert.equal(out.replanned.route[0], 'walk|Walk to the boat');
});

test('walking away from the dock on foot past LEAVE clears boarded and replans (#4595)', () => {
	const out = runNav(`
		nav.place(-895, 0, 0)
		N.SetTarget(9001, 50, 50, "Farland quest")
		N.Sample()
		-- Walk inland on dry ground past LEAVE (90 yd) under own power.
		nav.speed = 7
		nav.swimming = false
		nav.place(-750, 0, 0) -- 150 yd from Testshire Docks
		local walked = state()
		stub.advance(1)
		local replanned = state()
		emit({ walked = walked, replanned = replanned })
	`);
	assert.equal(out.walked.underway, false);
	assert.equal(out.replanned.underway, false);
	assert.equal(out.replanned.route[0], 'walk|Walk to the boat');
});

test('running continuously on dry land after departure clears underway after brief deck movement window (#4595)', () => {
	const out = runNav(`
		nav.place(-895, 0, 0)
		N.SetTarget(9001, 50, 50, "Farland quest")
		N.Sample()
		nav.place(-1050, 0, 0)
		local underway = state()
		-- Brief 2 s step on deck: stays underway.
		nav.speed = 7
		stub.advance(2)
		N.Sample()
		local brief = state()
		nav.speed = 0
		stub.advance(1)
		N.Sample()
		-- Disembark onto dry shore/bridge without hitting water and run away for 6 s.
		nav.speed = 7
		N.Sample()
		stub.advance(6)
		N.Sample()
		stub.advance(1)
		local ran = state()
		emit({ underway = underway, brief = brief, ran = ran })
	`);
	assert.equal(out.underway.underway, true);
	assert.equal(out.brief.underway, true);
	assert.equal(out.ran.underway, false);
	assert.equal(out.ran.route[0], 'walk|Walk to the boat');
});

test('controls: standing on the departing ship stays underway and harbor swimming within BOARD waits cleanly', () => {
	const out = runNav(`
		-- Standing still while the boat sails away (own speed 0) keeps the ride underway (#3538).
		nav.place(-895, 0, 0)
		N.SetTarget(9001, 50, 50, "Farland quest")
		N.Sample()
		nav.place(-1050, 0, 0)
		local s1 = state()
		stub.advance(5)
		nav.place(-1200, 0, 0)
		local s2 = state()
		-- Swimming right by the dock (d = 25 <= BOARD) must neither mark underway nor churn to walk.
		nav.place(-895, 0, 0)
		N.SetTarget(9001, 50, 50, "Farland quest")
		nav.swimming = true
		nav.place(-875, 0, 0)
		local s3 = state()
		stub.advance(1)
		local s4 = state()
		emit({ s1 = s1, s2 = s2, s3 = s3, s4 = s4 })
	`);
	assert.equal(out.s1.underway, true);
	assert.equal(out.s2.underway, true);
	assert.equal(out.s2.caption, 'Riding the boat to Farland Pier');
	assert.equal(out.s3.underway, false);
	assert.equal(out.s4.route[0], 'boat|Take the boat to Farland Pier');
});

test('fast boat/zeppelin track-corridor detection tracks deck-walking within 2 s and resyncs within 1-2 s on step-off', () => {
	const out = runNav(`
		local X = Polestar.Transit
		Polestar.Compat.GetPlayerUnitPosition = function()
			local p = nav.player
			return p.wx, p.wy, p.wz or 0, p.c
		end
		X.Now = function() return GetTime() end
		X.Register({
			routes = {
				["r-boat"] = {
					kind = "boat",
					period = 120000,
					stops = {
						{ 0, 10000, 0, -900, 0, 0 },
						{ 50000, 60000, 1, 400, 0, 0 },
					},
					frames = {
						{ 0, 10000, 0, -900, 0, 0, 0 },
						{ 40000, 40000, 0, -1500, 0, 1, 0 },
						{ 40000, 40000, 1, 600, 0, 0, 0 },
						{ 50000, 60000, 1, 400, 0, 0, 0 },
						{ 119000, 119000, 1, 400, 0, 1, 0 },
					},
				},
			},
			services = {
				["boat-test"] = {
					kind = "boat",
					ends = { "Testshire Docks", "Farland Pier" },
					routes = { { route = "r-boat", a = { 1 }, b = { 2 } } },
				},
			},
		})

		-- Board while standing at the dock, then pace on deck (ownSpeed = 7) as the boat departs at 20 yd/s.
		nav.place(-895, 0, 0)
		nav.speed = 0
		N.SetTarget(9001, 50, 50, "Farland quest")
		N.Sample()
		stub.advance(1)

		nav.speed = 7
		nav.place(-920, 0, 0)
		stub.advance(1)
		nav.place(-940, 0, 0)
		stub.advance(1)
		local deckRide = X.TrackRide()
		local deckRiding = X.Riding()
		local deckCarried = X.Carried()
		local deckState = state()

		-- Keep pacing on deck while sailing past LEAVE: stays tracked & underway.
		nav.place(-960, 0, 0)
		stub.advance(1)
		nav.place(-980, 0, 0)
		stub.advance(1)
		local stillSailing = state()

		-- Step off the transport corridor (> 50 yd lateral) onto dry land: resyncs in 1 s.
		nav.place(-980, 75, 0)
		stub.advance(1)
		local offTrackRide = X.TrackRide()
		local offTrackState = state()

		-- Second ride: step off directly under the track and walk at own speed (7 yd/s) for 2 s -> clears in 2 s.
		nav.place(-895, 0, 0)
		nav.speed = 0
		stub.advance(1)
		N.Sample()
		nav.speed = 7
		nav.place(-920, 0, 0)
		stub.advance(1)
		nav.place(-940, 0, 0)
		stub.advance(1)
		nav.place(-1000, 0, 0)
		stub.advance(1)
		local secondUnderway = state()
		-- Now on dry ground along the corridor at own walking speed (7 yd/s <= 7 + 1.5): 2 samples clear.
		nav.place(-1007, 0, 0)
		stub.advance(1)
		nav.place(-1014, 0, 0)
		stub.advance(1)
		local ownSpeedDropRide = X.TrackRide()
		local ownSpeedDropState = state()

		-- Docked-aboard detection: seed a fresh timetable anchor while ship is docked at Testshire Docks (phase 5000 ms).
		local tNow = X.Now()
		local db = Polestar.DB()
		local realm = (Polestar.Compat.RealmName and Polestar.Compat.RealmName()) or "?"
		db.transit = db.transit or {}
		db.transit[realm] = {
			["r-boat"] = { epoch = tNow * 1000 - 5000, seen = tNow, source = "you" },
		}
		nav.place(-896, 4, 0)
		nav.speed = 0
		stub.advance(1)
		stub.advance(1)
		local dockedRide = X.TrackRide()

		emit({
			deckRide = deckRide,
			deckRiding = deckRiding ~= nil,
			deckCarried = deckCarried,
			deckState = deckState,
			stillSailing = stillSailing,
			offTrackRide = offTrackRide,
			offTrackState = offTrackState,
			secondUnderway = secondUnderway,
			ownSpeedDropRide = ownSpeedDropRide,
			ownSpeedDropState = ownSpeedDropState,
			dockedRide = dockedRide,
		})
	`);
	assert.equal(out.deckCarried, false);
	assert.equal(out.deckRide.kind, 'boat');
	assert.equal(out.deckRide.route, 'r-boat');
	assert.equal(out.deckRide.docked, false);
	assert.equal(out.deckRiding, true);
	assert.equal(out.deckState.underway, true);
	assert.equal(out.deckState.caption, 'Riding the boat to Farland Pier');
	assert.equal(out.stillSailing.underway, true);
	assert.equal(out.offTrackRide, undefined);
	assert.equal(out.offTrackState.underway, false);
	assert.equal(out.offTrackState.route[0], 'walk|Walk to the boat');
	assert.equal(out.secondUnderway.underway, true);
	assert.equal(out.ownSpeedDropRide, undefined);
	assert.equal(out.ownSpeedDropState.underway, false);
	assert.equal(out.ownSpeedDropState.route[0], 'walk|Walk to the boat');
	assert.equal(out.dockedRide.kind, 'boat');
	assert.equal(out.dockedRide.route, 'r-boat');
	assert.equal(out.dockedRide.docked, true);
});

test('multi-platform zeppelin towers guide up to the exact destination side and held hearth drops below 60 s savings', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: NAV_FILES }],
		login: true,
		script: `
		local N = Polestar.Nav
		local gg = { c = 0, wx = -12414.2, wy = 146.3, map = 1434, x = 32.51, y = 29.28, f = "e", name = "Grom'gol Base Camp" }
		local orgTarget = { c = 1, wx = 1950, wy = -4350, map = 1454, x = 43, y = 36, label = "Orgrimmar 43, 36" }
		local ggTarget = { c = 0, wx = -12400, wy = 200, map = 1434, x = 32, y = 29, label = "Grom'gol" }
		local thTarget = { c = 1, wx = -3825, wy = -4516, map = 1445, x = 67, y = 51, label = "Theramore" }

		local heldAtTower = N.PlanRoute({
			c = 0, wx = 2040, wy = 290, map = 1420, z = 45,
			target = orgTarget, faction = 2, known = { [11] = true, [23] = true, [20] = true },
			speed = 7, hearth = gg, hearthName = "Grom'gol Base Camp", hearthHeld = true,
		})
		local towerBase = N.PlanRoute({
			c = 0, wx = 2064, wy = 277, map = 1420, z = 45,
			target = orgTarget, faction = 2, known = { [11] = true, [23] = true, [20] = true },
			speed = 7,
		})
		local brillToGG = N.PlanRoute({
			c = 0, wx = 2010, wy = 260, map = 1420, z = 45,
			target = ggTarget, faction = 2, known = { [11] = true, [20] = true },
			speed = 7,
		})
		local menethilToTh = N.PlanRoute({
			c = 0, wx = -3800, wy = -650, map = 1437, z = 5,
			target = thTarget, faction = 1, known = { [7] = true, [32] = true },
			speed = 7,
		})
		local ucTarget = { c = 0, wx = 1600, wy = 240, map = 1458, x = 60, y = 45, label = "Undercity" }
		-- Top of Grom'gol spiral stairs (-12429.5, 211.7, z=30.9): still walks out onto the North plank!
		local ggStairTop = N.PlanRoute({
			c = 0, wx = -12429.5, wy = 211.7, map = 1434, z = 30.9,
			target = ucTarget, faction = 2, known = { [20] = true },
			speed = 7,
		})
		-- Standing on the North Undercity boarding plank (-12412.5, 206.6, z=31.8): switches to waiting ride with side & NPC!
		local ggOnPlank = N.PlanRoute({
			c = 0, wx = -12412.5, wy = 206.6, map = 1434, z = 31.8,
			target = ucTarget, faction = 2, known = { [20] = true },
			speed = 7,
		})
		local wrongSideAtNez = N.travel.OnWrongSide(ggOnPlank[1], 0, -12446.9, 216.9)
		local rightSideOnShip = N.travel.OnWrongSide(ggOnPlank[1], 0, -12400.0, 203.0)
		emit({
			heldKind = heldAtTower[1].kind,
			heldLabel = heldAtTower[1].label,
			heldRadius = heldAtTower[1].radius,
			baseKind = towerBase[1].kind,
			ggLabel = brillToGG[1].label,
			ggZ = brillToGG[1].to.z,
			ggRadius = brillToGG[1].radius,
			thLabel = menethilToTh[1].label,
			thRadius = menethilToTh[1].radius,
			ggStairKind = ggStairTop[1].kind,
			ggStairLabel = ggStairTop[1].label,
			ggPlankKind = ggOnPlank[1].kind,
			ggPlankLabel = ggOnPlank[1].label,
			wrongSideAtNez = wrongSideAtNez,
			rightSideOnShip = rightSideOnShip,
		})
	`,
	}).emitted[0];
	assert.equal(out.heldKind, 'walk', 'held hearth drops when standing by Brill zeppelin instead of holding for 0 min');
	assert.equal(out.heldLabel, 'Walk to the Orgrimmar zeppelin platform (West - Zapetta)');
	assert.equal(out.heldRadius, 8);
	assert.equal(out.baseKind, 'walk', 'standing at tower base below platform keeps walk up stairs');
	assert.equal(out.ggLabel, "Walk to the Grom'gol zeppelin platform (East - Hin Denburg)");
	assert.equal(out.ggZ, 99.8);
	assert.equal(out.ggRadius, 8);
	assert.equal(out.thLabel, 'Walk to the Theramore boat pier');
	assert.equal(out.thRadius, 8);
	assert.equal(out.ggStairKind, 'walk', 'top of Gromgol stairwell still walks out onto the Undercity boarding plank');
	assert.equal(out.ggStairLabel, 'Walk to the Undercity zeppelin platform (North - Squibby Overspeck)');
	assert.equal(out.ggPlankKind, 'zeppelin', 'standing on the North plank switches to the Undercity zeppelin ride');
	assert.equal(out.ggPlankLabel, 'Take the zeppelin to Undercity (North platform - Squibby Overspeck)');
	assert.equal(out.wrongSideAtNez, true, 'wandering onto the Orgrimmar side of Gromgol tower triggers wrong-side replan');
	assert.equal(out.rightSideOnShip, false, 'boarding outward onto the Undercity zeppelin never triggers wrong-side replan');
});
