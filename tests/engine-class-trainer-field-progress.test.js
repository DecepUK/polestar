'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { playGuide, statuses, SAVED_ID } = require('./helpers/play-guide');

const STEPS = [
	'step Village',
	'  accept 7',
	'  train class',
	'  accept 783',
	'  kill 6 quest 7.1',
	'step Next trainer',
	'  train class',
];

const VISITED = 'PolestarCharDB = { classTrainVisit = 5 }';
const TAKE_QUESTS = 'w.accept(7, { 10 }); w.accept(783, {})';

test('a level from the first kill keeps the route in the field and the next trainer available', () => {
	const [before, ding, next] = playGuide(STEPS, `
		${TAKE_QUESTS}
		snap()
		w.setLevel(6)
		stub.advance(0.5)
		w.progress(7, 1, 1)
		snap()
		w.progress(7, 1, 10)
		snap()`, '', VISITED);
	assert.deepEqual(statuses(before, 1), ['done', 'done', 'done', 'active']);
	assert.deepEqual(statuses(ding, 1), ['done', 'done', 'done', 'active']);
	assert.equal(ding.steps[0].goals[3].cur, 1);
	assert.equal(next.live, 2);
	assert.deepEqual(statuses(next, 2), ['active']);
});

test('a level in the village still makes training due before field progress', () => {
	const [, ding] = playGuide(STEPS, `
		${TAKE_QUESTS}
		snap()
		w.setLevel(6)
		snap()`, '', VISITED);
	assert.deepEqual(statuses(ding, 1), ['done', 'active', 'done', 'active']);
});

test('field progress alone never checks off a trainer the character still needs', () => {
	const [progress] = playGuide(STEPS, `
		${TAKE_QUESTS}
		w.progress(7, 1, 1)
		snap()`);
	assert.deepEqual(statuses(progress, 1), ['done', 'active', 'done', 'active']);
});

test('a passed trainer stop survives reloading the same step after a level', () => {
	const [, mark] = playGuide(STEPS, `
		${TAKE_QUESTS}
		w.progress(7, 1, 1)
		snap()
		emit(Polestar.CharState().manual["${SAVED_ID}"]["1:2"])`, '', VISITED);
	assert.equal(mark, true);
	const [reloaded] = playGuide(STEPS, `
		${TAKE_QUESTS}
		w.progress(7, 1, 1)
		snap()`, 'w.level = 6', `
		PolestarCharDB = { classTrainVisit = 5, manual = { ["${SAVED_ID}"] = { ["1:2"] = ${mark} } } }`);
	assert.deepEqual(statuses(reloaded, 1), ['done', 'done', 'done', 'active']);
	assert.deepEqual(statuses(reloaded, 2), ['pending']);
});

test('looking ahead at field progress does not latch that step’s trainer', () => {
	const [after] = playGuide(['step Before', '  task "Finish this first"', ...STEPS], `
		${TAKE_QUESTS}
		E.Goto(2)
		w.progress(7, 1, 1)
		stub.advance(0.5)
		w.setLevel(6)
		snap()`, '', VISITED);
	assert.equal(after.live, 1);
	assert.equal(after.steps[1].goals[1].status, 'active');
});
