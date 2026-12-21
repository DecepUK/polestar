'use strict';
// Transit.lua: active transport tracking must survive a single slow on-track sample
// (using the OFF_SAMPLES grace period) rather than dropping immediately when `curRoute and distToTrackSq(...)`
// truncates multiple return values in Lua 5.1.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('active transport tracking survives one slow on-track sample and stays timed through the ride', () => {
	const [out] = runAddon({
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Nav/Transit.lua'] }],
		script: `
stub.login()
local T = Polestar.Transit
T.Register({
	routes = {
		boat = {
			kind = "boat",
			period = 100000,
			fit = { samples = 8, span = 12000, speed = 12 },
			stops = { { 0, 20000, 0, 0, 0 }, { 50000, 70000, 0, 3000, 0 } },
			frames = {
				{ 0, 20000, 0, 0, 0, 0, 0 },
				{ 50000, 70000, 0, 3000, 0, 0, 0 },
				{ 100000, 100000, 0, 0, 0, 1, 0 },
			},
		},
	},
	services = {
		["boat-x"] = {
			kind = "boat", name = "A - B", ends = { "A", "B" }, board = 10, pre = 0, post = 0,
			wait = { a = 60, b = 60 }, ride = { a = 30, b = 30 },
			routes = { { route = "boat", a = { 1 }, b = { 2 } } },
		},
	},
})
local x = 500
function UnitPosition() return x, 0, 0, 0 end
function GetUnitSpeed() return 0, 7, 0, 0 end
function IsFalling() return false end
function UnitOnTaxi() return false end

-- Move along track at ~100 yd/s for 4 samples so track.active locks onto the boat.
for _ = 1, 4 do
	x = x + 100
	stub.advance(1)
end
local beforeSlow = T.TrackRide()

-- One slow sample while still right on the track (e.g. client hiccup / frame stall).
-- OFF_SAMPLES is 2, so one slow sample must NOT drop active transport tracking.
x = x + 2
stub.advance(1)
local afterOneSlow = T.TrackRide()

-- Resume normal speed on the track: tracking remains active.
x = x + 100
stub.advance(1)
local afterResume = T.TrackRide()

emit({ beforeSlow = beforeSlow and beforeSlow.route or false, afterOneSlow = afterOneSlow and afterOneSlow.route or false, afterResume = afterResume and afterResume.route or false })
`,
	}).emitted;
	assert.deepEqual(out, { beforeSlow: 'boat', afterOneSlow: 'boat', afterResume: 'boat' });
});
