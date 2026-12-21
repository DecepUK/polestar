'use strict';
// The arrival poll (Core/Engine.lua, checkArrival: twice a second while an area goal, a field goal
// with spots or the While-here lines need it) while the player stands still on a step with several
// open field goals: what it works out from the step (its groups, the goal the arrow is on) is not
// worked out again until something it reads changes. A step, a kill, a move, a fight, a dwell or
// a camp left still does. Real Core manifest, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');

// Elwynn here: 30 yd per map percent across (x), 20 down (y).
const WORLD = `
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.race, w.faction, w.class, w.className, w.level = "Human", "Alliance", "WARRIOR", "Warrior", 10
w.titles[783] = "A Threat Within"
`;

// Two kills of one quest, each at a camp (30 and 75 for the first, 50 for the second), then a level step.
const GUIDES = `
Polestar.RegisterGuide({ id = "test/two", pack = "test", title = "two", faction = "Alliance", minLevel = 1, maxLevel = 20, zone = 1429, steps = {
	{ title = "Wolves and bears", goals = {
		{ t = "kill", npc = 100, target = "Wolf", quest = 783, oi = 1, map = 1429, x = 30, y = 50, spread = true, spots = { { x = 30, y = 50, r = 30 }, { x = 75, y = 50, r = 30 } } },
		{ t = "kill", npc = 101, target = "Bear", quest = 783, oi = 2, map = 1429, x = 50, y = 50, spread = true, spots = { { x = 50, y = 50, r = 30 } } },
	} },
	{ goals = { { t = "level", level = 60 } } },
} })
-- Two kills with no camps, at 60 and 42, each of its own quest.
Polestar.RegisterGuide({ id = "test/points", pack = "test", title = "points", faction = "Alliance", minLevel = 1, maxLevel = 20, zone = 1429, steps = {
	{ title = "Points", goals = {
		{ t = "kill", npc = 100, target = "Wolf", quest = 783, oi = 1, map = 1429, x = 60, y = 50 },
		{ t = "kill", npc = 101, target = "Bear", quest = 784, oi = 1, map = 1429, x = 42, y = 50 },
	} },
	{ goals = { { t = "level", level = 60 } } },
} })
-- Three kills with no camps, the first of them done (as after a reload on a step part done): its place is never measured.
Polestar.RegisterGuide({ id = "test/three", pack = "test", title = "three", faction = "Alliance", minLevel = 1, maxLevel = 20, zone = 1429, steps = {
	{ title = "Three", goals = {
		{ t = "kill", npc = 100, target = "Wolf", quest = 783, oi = 1, map = 1429, x = 30, y = 50 },
		{ t = "kill", npc = 101, target = "Bear", quest = 784, oi = 1, map = 1429, x = 50, y = 50 },
		{ t = "kill", npc = 102, target = "Boar", quest = 783, oi = 2, map = 1429, x = 70, y = 50 },
	} },
	{ goals = { { t = "level", level = 60 } } },
} })
-- Two kills at 70 and 80, a use of an item whose casts the bears' count takes (Own.useFeed), the bears at 45.
Polestar.RegisterGuide({ id = "test/hold", pack = "test", title = "hold", faction = "Alliance", minLevel = 1, maxLevel = 20, zone = 1429, steps = {
	{ title = "Hold", goals = {
		{ t = "kill", npc = 100, target = "Wolf", quest = 783, oi = 1, map = 1429, x = 70, y = 50 },
		{ t = "kill", npc = 102, target = "Boar", quest = 783, oi = 2, map = 1429, x = 80, y = 50 },
		{ t = "use", item = 5555, itemName = "Horn", map = 1429, x = 60, y = 50 },
		{ t = "kill", npc = 101, target = "Bear", quest = 784, oi = 1, map = 1429, x = 45, y = 50 },
	} },
	{ goals = { { t = "level", level = 60 } } },
} })
`;

function run(script, setup = '', guide = 'test/two') {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		before: WORLD,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		script: `${TEST_PACK}
${TEST_SOURCE}
${GUIDES}
E = Polestar.Engine
local w = stub.world
w.onQuest(783, { { required = 5, fulfilled = 0 }, { required = 5, fulfilled = 0 } })
w.onQuest(784, { { required = 5, fulfilled = 0 } }, "Bears")
function at(x) w.moveTo(1429, x, 50) end
function wait(s) for _ = 1, s * 2 do stub.advance(0.5) end end
function arrow() local wp = E.GetWaypoint(); return wp and wp.x end
-- The step's groups are worked out once per call here (the poll's look at the step, and nothing else
-- while the player stands: no While-here lines, no other tab).
local looks = 0
local failed = Polestar.Compat.IsQuestFailed
Polestar.Compat.IsQuestFailed = function(...) looks = looks + 1 return failed(...) end
${setup}
stub.login()
Polestar.Set("behavior.autoAccept", false)
at(40)
E.SetGuide("${guide}")
stub.advance(0.6)
${script}`,
	});
	return emitted[0];
}

test('standing still on a step with several field goals, the poll works the step out once, not at every tick', () => {
	const out = run(`
		wait(2)
		local first = arrow()
		local l0 = looks
		wait(20) -- forty polls
		emit({ first = first, still = looks - l0, after = arrow() })`);
	assert.ok(out.first, 'the arrow leads somewhere');
	assert.equal(out.after, out.first, 'and stays');
	assert.ok(out.still <= 2, `the step's groups were worked out ${out.still} times in forty polls`);
});

test('a move, a fight and a kill each bring the poll back to the step', () => {
	const out = run(`
		wait(2)
		local r = {}
		local l0 = looks
		wait(5)
		r.quiet = looks - l0
		at(41) -- one yard on
		l0 = looks
		wait(1)
		r.moved = looks - l0
		l0 = looks
		wait(5)
		r.quiet2 = looks - l0
		local fighting = false
		function UnitAffectingCombat() return fighting end
		fighting = true
		l0 = looks
		wait(5)
		r.fight = looks - l0 -- in a fight: no look is kept
		fighting = false
		wait(8) -- settled (Spots.SETTLE)
		l0 = looks
		wait(5)
		r.quiet3 = looks - l0
		l0 = looks
		w.onQuest(783, { { required = 5, fulfilled = 5 }, { required = 5, fulfilled = 0 } })
		stub.fire("QUEST_LOG_UPDATE")
		wait(1)
		r.kill, r.afterKill = looks - l0, arrow()
		emit(r)`);
	assert.ok(out.quiet <= 1, `quiet: ${out.quiet}`);
	assert.ok(out.moved >= 1, 'a step of the player is looked at');
	assert.ok(out.quiet2 <= 1, `quiet after the move: ${out.quiet2}`);
	assert.ok(out.fight >= 5, `in a fight every poll looks: ${out.fight}`);
	assert.ok(out.quiet3 <= 1, `quiet after the fight: ${out.quiet3}`);
	assert.ok(out.kill >= 1, 'the kill is looked at');
	assert.equal(out.afterKill, 50, 'and the arrow goes on to the bears');
});

test('a dwell elapsing while the player stands still still moves the arrow on, and so does the place it moves to', () => {
	const out = run(`
		at(30)
		wait(2)
		local first = arrow()
		wait(12) -- Spots.DWELL passes with no progress
		emit({ first = first, later = arrow() })`);
	assert.equal(out.first, 30);
	assert.notEqual(out.later, 30, 'the arrow left the camp the player dwelt at');
});

// The notes the pick weighs by age run out with no event and no move: standing at the bears' camp, the
// dwell leaves it (arrow to the wolves at 30), and FORGET seconds later the camp is fresh again.
test('a camp left after a dwell is back once FORGET has passed, the player standing still all the while', () => {
	const out = run(`
		at(50)
		wait(2)
		local first = arrow()
		wait(12)
		local left = arrow()
		wait(300)
		emit({ first = first, left = left, back = arrow() })`);
	assert.equal(out.first, 50);
	assert.equal(out.left, 30, 'the dwell moved the arrow on');
	assert.equal(out.back, 50, 'and the camp counts again after FORGET');
});

// Inputs with a time or an arrival of their own, which the kept look at the step must not hold past.
test('a field goal whose place could not be converted yet is looked at again, the player standing still', () => {
	const out = run(
		`wait(2)
		local first = arrow()
		broken = false
		wait(10)
		emit({ first = first, later = arrow() })`,
		`broken = true
		local mapToWorld = Polestar.Compat.MapToWorld
		Polestar.Compat.MapToWorld = function(map, x, y, f)
			if broken and x == 42 then return nil end
			return mapToWorld(map, x, y, f)
		end`,
		'test/points',
	);
	assert.equal(out.first, 60, 'with the bears place unresolved the wolves lead');
	assert.equal(out.later, 42, 'the nearer place leads once it resolves');
});

test('quest difficulty that arrives late changes the pick, the player standing still', () => {
	const out = run(
		`wait(2)
		local first = arrow()
		level[784] = 25
		stub.fire("QUEST_DATA_LOAD_RESULT", 784, true)
		wait(4)
		emit({ first = first, later = arrow() })`,
		`level = {}
		C_QuestLog = C_QuestLog or {}
		function C_QuestLog.GetQuestDifficultyLevel(q) return level[q] end`,
		'test/points',
	);
	assert.equal(out.first, 42);
	assert.equal(out.later, 60, 'the quest far above the player gives way');
});

test('an item use hold that runs out puts the arrow back, the player standing still', () => {
	const out = run(
		`wait(2)
		local before = arrow()
		stub.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "cast", 9999)
		wait(4)
		local held = arrow()
		wait(310)
		emit({ before = before, held = held, after = arrow() })`,
		`Polestar.Compat.GetItemSpellID = function() return 9999 end`,
		'test/hold',
	);
	assert.equal(out.before, 70);
	assert.equal(out.held, 45, 'held: the bears are in the tour');
	assert.equal(out.after, 70, 'the hold ran out');
});

test('a field goal never measured (done before a reload) does not keep the look from being kept', () => {
	const out = run(
		`wait(2)
		local l0 = looks
		wait(20)
		emit({ still = looks - l0, arrow = arrow() })`,
		`w.onQuest(783, { { required = 5, fulfilled = 5 }, { required = 5, fulfilled = 0 } })`,
		'test/three',
	);
	assert.ok(out.arrow, 'the arrow leads somewhere');
	assert.ok(out.still <= 4, 'the step was worked out ' + out.still + ' times in forty polls');
});
