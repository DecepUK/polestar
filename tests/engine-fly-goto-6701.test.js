'use strict';
// A goto leading to a flight or hearth finishes once that flight/hearth is done
// (for example, when the player already walked to the destination city), even
// while quest work after the flight in the same step remains open (#6701).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { playGuide } = require('./helpers/play-guide');

const SETUP = `
	w.addMap(1443, { name = "Desolace", c = 0, left = 2400, right = -2400, top = 1600, bottom = -1600 })
	w.setZone("Desolace", "Ghost Walker Post")
	w.moveTo(1443, 56.0, 54.0)
	w.accept(7, { 10 })
	w.progress(7, 1, 10)
`;

// The guide takes the quest in a step of its own first: the compiler refuses a turn-in whose accept is nowhere
// in the chain. The character has the quest in the log from the start (SETUP), so that step is done at once and
// the step under test is the second.
test('a flight-master goto finishes once already in the destination city while turnins after it stay open (#6701)', () => {
	const [inDesolace, inThunderBluff] = playGuide([
		'step Take the quest',
		'  accept 7',
		'step Thunder Bluff',
		'  goto 21.6,74.0 map 1443 "Shadowprey Village flight master"',
		'  fly "Thunder Bluff"',
		'  turnin 7',
		'  accept 33',
	], `
		local w, E = stub.world, Polestar.Engine
		local function view()
			local v = E.GetStepView(2)
			return { live = E.GetLiveStep(), cur = v.current, statuses = { v.goals[1].status, v.goals[2].status, v.goals[3].status, v.goals[4].status } }
		end
		emit(view())
		w.setZone("Thunder Bluff", "Thunder Bluff")
		stub.advance(0.6)
		emit(view())
	`, SETUP);
	assert.equal(inDesolace.live, 2);
	assert.equal(inDesolace.cur, 1, 'outside Thunder Bluff, the flight-master goto stays open');
	assert.equal(inDesolace.statuses[0], 'active');
	assert.equal(inDesolace.statuses[1], 'active');
	assert.equal(inThunderBluff.live, 2);
	assert.equal(inThunderBluff.cur, 3, 'in Thunder Bluff, goto finishes with fly instead of sending the player back to Desolace');
	assert.deepEqual(inThunderBluff.statuses, ['done', 'done', 'active', 'active']);
});

test('a goto before a done hearth also finishes while destination work remains open (#6701)', () => {
	const [away, atInn] = playGuide([
		'step Take the quest',
		'  accept 7',
		'step Return to Thunder Bluff',
		'  goto 21.6,74.0 map 1443 "Shadowprey Village"',
		'  hearth "Thunder Bluff"',
		'  turnin 7',
	], `
		local w, E = stub.world, Polestar.Engine
		local function view()
			local v = E.GetStepView(2)
			return { cur = v.current, statuses = { v.goals[1].status, v.goals[2].status, v.goals[3].status } }
		end
		emit(view())
		w.setZone("Thunder Bluff", "Thunder Bluff")
		stub.advance(0.6)
		emit(view())
	`, SETUP);
	assert.equal(away.cur, 1);
	assert.deepEqual(away.statuses, ['active', 'active', 'active']);
	assert.equal(atInn.cur, 3);
	assert.deepEqual(atInn.statuses, ['done', 'done', 'active']);
});
