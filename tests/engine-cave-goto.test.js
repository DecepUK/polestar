'use strict';
// Cave and mine mouth waypoints:
// 1. A `goto` naming its step title before targets deeper inside is a separate
//    waypoint, not a redundant step header (`The Grizzled Den`, #6256).
// 2. Finishing one later goal from elsewhere (e.g. Hillsbrad skulls outside)
//    does not mark the entrance `goto` done while an open target inside still
//    needs the entrance (`Azurelode Mine`, #6088).
// Real core manifest against the stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { playGuide } = require('./helpers/play-guide');

const MAP_SETUP = `
	w.addMap(1429, { name = "Dun Morogh", c = 0, left = 2400, right = -2400, top = 1600, bottom = -1600 })
	w.moveTo(1429, 30, 30)
	w.accept(7, { 10 })
	w.accept(33, { 8 })
`;

test('a cave-mouth goto sharing its step title leads first before targets deeper inside (#6256)', () => {
	const [before, afterMouth] = playGuide([
		'step Northshire Abbey',
		'  accept 7',
		'  accept 33',
		'step The Grizzled Den',
		'  goto 42.42,54.45 live "The Grizzled Den"',
		'  kill 6 "Kobold Vermin" quest 7.1 @40.76,49.18 live',
	], `
		local w, E = stub.world, Polestar.Engine
		local function view()
			local v = E.GetStepView(2)
			local g1 = v.goals[1]
			return { live = E.GetLiveStep(), cur = v.current, g1Header = g1.header == true, statuses = { v.goals[1].status, v.goals[2].status } }
		end
		emit(view())
		w.moveTo(1429, 42.42, 54.45)
		stub.advance(0.6)
		emit(view())
	`, MAP_SETUP);
	assert.equal(before.live, 2);
	assert.equal(before.cur, 1, 'leads to the cave mouth goto instead of skipping into the cave');
	assert.equal(before.g1Header, false, 'the cave mouth row is not hidden as a step header');
	assert.deepEqual(before.statuses, ['active', 'active']);
	assert.equal(afterMouth.cur, 2, 'reaching the mouth switches the arrow to the target inside');
	assert.deepEqual(afterMouth.statuses, ['done', 'active']);
});

test('a cave-mouth goto stays active when one sibling goal was done earlier while another inside stays open (#6088, #6310)', () => {
	const [before, afterMouth] = playGuide([
		'step Northshire Abbey',
		'  accept 7',
		'  accept 33',
		'step Azurelode Mine',
		'  goto 27.6,59.6 live "Azurelode Mine"',
		'  kill 6 "Kobold Vermin" quest 7.1 @31.8,52.7 live',
		'  collect 2257 "Tough Wolf Meat" quest 33.1 @31.5,53.4 live',
	], `
		local w, E = stub.world, Polestar.Engine
		w.progress(33, 1, 8)
		stub.advance(0.5)
		local function view()
			local v = E.GetStepView(2)
			local g1 = v.goals[1]
			return { cur = v.current, g1Header = g1.header == true, statuses = { v.goals[1].status, v.goals[2].status, v.goals[3].status } }
		end
		emit(view())
		w.moveTo(1429, 27.6, 59.6)
		stub.advance(0.6)
		emit(view())
	`, MAP_SETUP);
	assert.equal(before.g1Header, false, 'the mine mouth is not folded into the header');
	assert.equal(before.cur, 1, 'already having all skulls does not skip the mine mouth while Hackett is alive');
	assert.deepEqual(before.statuses, ['active', 'active', 'done']);
	assert.equal(afterMouth.cur, 2, 'stepping into the mouth switches to Kill');
	assert.deepEqual(afterMouth.statuses, ['done', 'active', 'done']);

	// Reverse order: first inside objective already finished, second still open.
	const [revBefore, revAfter] = playGuide([
		'step Northshire Abbey',
		'  accept 7',
		'  accept 33',
		'step Azurelode Mine',
		'  goto 27.6,59.6 live "Azurelode Mine"',
		'  kill 6 "Kobold Vermin" quest 7.1 @31.8,52.7 live',
		'  collect 2257 "Tough Wolf Meat" quest 33.1 @31.5,53.4 live',
	], `
		local w, E = stub.world, Polestar.Engine
		w.progress(7, 1, 10)
		stub.advance(0.5)
		local function view()
			local v = E.GetStepView(2)
			return { cur = v.current, statuses = { v.goals[1].status, v.goals[2].status, v.goals[3].status } }
		end
		emit(view())
		w.moveTo(1429, 27.6, 59.6)
		stub.advance(0.6)
		emit(view())
	`, MAP_SETUP);
	assert.equal(revBefore.cur, 1, 'finishing the first inside goal does not skip the mouth while the second stays open');
	assert.deepEqual(revBefore.statuses, ['active', 'done', 'active']);
	assert.equal(revAfter.cur, 3, 'reaching the mouth switches to the remaining inside goal');
	assert.deepEqual(revAfter.statuses, ['done', 'done', 'active']);
});

test('a same-spot goto naming its step title still folds into the step header', () => {
	const [out] = playGuide([
		'step Northshire Abbey',
		'  accept 7',
		'  accept 33',
		'step The Ruins of Stardust',
		'  goto 33.3,67.7 live "The Ruins of Stardust"',
		'  kill 6 "Kobold Vermin" quest 7.1 @33.3,67.7 live',
	], `
		local v = Polestar.Engine.GetStepView(2)
		emit({ cur = v.current, g1Header = v.goals[1].header == true, statuses = { v.goals[1].status, v.goals[2].status } })
	`, MAP_SETUP);
	assert.equal(out.g1Header, true, 'same-spot header still folds cleanly');
	assert.equal(out.cur, 2, 'same-spot work aims straight at the target');
});
