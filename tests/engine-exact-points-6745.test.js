'use strict';
// #6745: looting an exact clickable object (like Marsh Gas Vial, quest 96063) records quest progress
// via Spots.noteWork, setting Spots.lastWork for Spots.SETTLE (5 s). Because exact points are consumed
// once picked up, back-to-back pickups within 5 s must still mark each point checked and advance the
// arrow immediately, while active combat still holds the arrow steady until combat ends.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');

const WORLD = `
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 30, 50)
w.onQuest(96063, { 8 })
`;

test('exact points advance immediately after pickup within Spots.SETTLE and after combat (#6745)', () => {
	const out = runAddon({
		stubs: ['stub_world.lua'],
		before: WORLD,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		login: false,
		script: `
			${TEST_PACK}
			${TEST_SOURCE}
			Polestar.RegisterGuide({ id = "test/vials", pack = "test", title = "Vials", zone = 1429, steps = {
				{ title = "Gaseous Gold", goals = {
					{ t = "collect", item = 272004, itemName = "Marsh Gas Vial", count = 8, quest = 96063, oi = 1,
						map = 1429, x = 40, y = 50,
						spotsPacked = "40,50,,0;46,50,,0;52,50,,0;70,50,,0",
						from = "Marsh Gas Vial", fromKind = "object", fromId = 649232 },
				} },
				{ goals = { { t = "level", level = 60 } } },
			} })
			stub.login()
			local E, w = Polestar.Engine, stub.world
			local function at(x) w.moveTo(1429, x, 50); stub.advance(1); return E.GetWaypoint().x end
			E.SetGuide("test/vials"); stub.advance(0.25)
			local r = { start = at(30) }
			-- Trigger progress right before arriving at vial 1 (as when looting an adjacent vial or finishing a kill).
			w.moveTo(1429, 39.5, 50); stub.advance(0.5)
			w.progress(96063, 1, 1); stub.advance(0.5)
			-- Immediately reach vial 1 within 1 s (inside Spots.SETTLE): must still check vial 1 and move on to vial 2.
			r.vial1 = at(40)
			-- Trigger progress again and reach vial 2 within 1 s: must move on to vial 3.
			w.progress(96063, 1, 2); stub.advance(0.5)
			r.vial2 = at(46)
			-- Reach vial 3 while fighting: arrow holds during combat, vial 3 is marked checked, advances once combat ends.
			stub.inCombat = true
			r.inCombat = at(52)
			stub.inCombat = false
			stub.advance(1)
			r.afterCombat = E.GetWaypoint().x
			emit(r)
		`,
	}).emitted[0];
	assert.deepEqual(out, {
		start: 40,
		vial1: 46,
		vial2: 52,
		inCombat: 52,
		afterCombat: 70,
	});
});
