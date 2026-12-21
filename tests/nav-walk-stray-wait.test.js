'use strict';
// A stray off the drawn walk waits as long as the last stray's search cost (Nav/Walk.lua Walk.Aim: Walk.costWait times
// the router milliseconds that walk took, job.cpu, as seconds, at most Walk.costMax = 5 s, and not indoors or in a capital): each ask searches the whole
// walk again, and one every few seconds kept the router at several percent of every frame for as long as a player rode
// beside the line. A cheap search keeps the usual ASK_EVERY (2 s); a goal's first search does not count, and a new goal
// asks at once; turning back toward the goal after walking away forgets the cost (#4873).
// A fake engine stands in for Polestar_NavEngine (rust/crates/forge-addontest/tests/addontest/nav-spf.rs has the
// same one); its answers carry the router's job.cpu. Runs the real Core/Init.lua + Nav/Nav.xml against
// tests/lua/stub_nav.lua.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const ENGINE = `
fake = { calls = {} }
Polestar_NavEngine = {
	Find = function(map, from, to, callback, o)
		if fake.throw then error("boom") end
		local job = { map = map, from = from, to = to, callback = callback, opts = o }
		fake.calls[#fake.calls + 1] = job
		return job
	end,
	Cancel = function(job) job.cancelled = true end,
	Busy = function() return false end,
	Available = function() return not fake.off end,
	SurfacesAt = function(map, x, y, out)
		if fake.undecoded then return nil end
		local list = fake.surfaces and fake.surfaces(map, x, y) or {}
		for i, z in ipairs(list) do out[i], out[-i] = z, 0 end
		return #list
	end,
	Sight = function() return nil end,
	FinalDrySight = function() return true end,
}
function fake.last() return fake.calls[#fake.calls] end
-- Answer the last search with the path x1, y1, x2, y2, ... after cpu router milliseconds (nil: none reported).
function fake.resolve(cpu, ...)
	local job, xy, points = fake.last(), { ... }, {}
	for i = 1, #xy - 1, 2 do points[#points + 1] = { map = job.map, x = xy[i], y = xy[i + 1] } end
	points.absoluteDry = fake.dry or nil
	job.cpu, job.yards, job.hubs, job.avoided = cpu, 600, {}, {}
	job.callback(points, 100, job)
end

-- Answer the last search with no walk: reason, after cpu router milliseconds.
function fake.fail(cpu, reason)
	local job = fake.last()
	job.cpu = cpu
	job.callback(nil, reason, job)
end
`;

const PRELUDE = `
Polestar.Set("nav.travel", false)
local N, nav = Polestar.Nav, stub.nav
local function target(wx, wy)
	local m, x, y = nav.mapPoint(wx, wy)
	N.SetTarget(m, x, y, "Target")
end
local function calls() return #fake.calls end
-- The goal's first walk: asked from (0, 0) to (0, -600), answered after cpu router milliseconds.
local function start(cpu)
	nav.place(0, 0)
	target(0, -600)
	N.Sample()
	fake.resolve(cpu, 0, 0, 0, -300, 0, -600)
end
-- The player at (x, y), then N.Sample after each of the waits (seconds, one after the other): calls() each time.
local function sample(x, y, waits)
	local out = {}
	nav.place(x, y)
	for i, w in ipairs(waits) do
		stub.advance(w)
		N.Sample()
		out[i] = calls()
	end
	return out
end
-- The first stray, asked 2 s after the first walk (the arrow samples every frame; sampled at 2.2 s) and answered after cpu
-- router milliseconds: a walk from (60, -200).
local function stray(cpu)
	local got = sample(60, -200, { 2.2 })[1]
	fake.resolve(cpu, 60, -200, 60, -400, 0, -600)
	return got
end
`;

function run(script) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		before: ENGINE,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `${PRELUDE}\n${script}`,
	}).emitted[0];
}

// The second stray, from (120, -300) (60 yd off the walk from (60, -200)), sampled after each of the waits, from 0.2 s after the last ask.
const SECOND = (cpu, waits) => `
	start(5)
	assert(stray(${cpu}) == 2)
	emit(sample(120, -300, { ${waits} }))`;

test('a capital fallback keeps the named floor for a new walk after leaving the line (#2244)', () => {
	const requests = run(`
		N.travel.ZoneOf = function() return 1458 end
		nav.place(0, 0)
		local m, x, y = nav.mapPoint(0, -600)
		N.SetTarget(m, x, y, "Bat handler", nil, "npc", -43)
		N.Sample()
		local a = fake.last().to.z
		fake.fail(1, "no safe walking route")
		local b = fake.last().to.z
		fake.resolve(5, 0, 0, 0, -300, 0, -600)
		local held = sample(0, 0, { 3, 3 })[2]
		local moved = sample(60, -200, { 2.2 })[1]
		emit({a, b or false, held, moved, fake.last().to.z or false})
	`);
	assert.deepEqual(requests, [-43, false, 2, 3, -43]);
});

test('after a stray\'s search of 400 ms a further stray asks again after 5 s, Walk.costMax, not 2 or 32', () => {
	assert.deepEqual(run(SECOND(400, '4.5, 0.6')), [2, 3], 'not 4.7 s on, asked at 5.3 s');
});

test('the wait is the stray search\'s router time times Walk.costWait: 50 ms wait 4 s, not 2', () => {
	assert.deepEqual(run(SECOND(50, '3.5, 0.6')), [2, 3], 'still waiting at 3.7 s, asked at 4.3 s');
});

test('indoors a stray asks at the usual 2 s rate, whatever the last one cost', () => {
	assert.deepEqual(run(`
		start(5)
		assert(stray(400) == 2)
		nav.indoors = true
		emit(sample(120, -300, { 1, 1.2 }))`), [2, 3], 'not at 1.2 s, asked at 2.4 s');
});

test('in a capital a stray asks at the usual 2 s rate, its open streets too', () => {
	assert.deepEqual(run(`
		start(5)
		assert(stray(400) == 2)
		N.travel.ZoneOf = function() return 1453 end -- Stormwind
		emit(sample(120, -300, { 1, 1.2 }))`), [2, 3], 'not at 1.2 s, asked at 2.4 s');
});

test('after a cheap stray search (10 ms) the usual 2 s rate holds', () => {
	assert.deepEqual(run(SECOND(10, '1, 2')), [2, 3], 'not at 1 s, asked at 3 s');
});

test('an answer that reports no router time leaves the usual 2 s rate', () => {
	assert.deepEqual(run(SECOND('nil', '1, 2')), [2, 3]);
});

test('the first search of a goal, however long, does not hold its first stray back', () => {
	assert.deepEqual(run(`
		start(400)
		emit(sample(60, -200, { 1, 2 }))`), [1, 2], 'not at 1 s, asked at 3 s: the usual rate');
});

test('only the router time matters, not the frames it took: 1 frame and 100 frames of 50 ms wait the same', () => {
	const waits = (frames) => run(`
		start(5)
		sample(60, -200, { 2.2 })
		fake.last().frames = ${frames}
		fake.resolve(50, 60, -200, 60, -400, 0, -600)
		emit(sample(120, -300, { 3.5, 0.6 }))`);
	assert.deepEqual(waits(1), [2, 3]);
	assert.deepEqual(waits(100), [2, 3]);
});

test('a new goal asks at once after an expensive stray, and does not wait the old goal\'s cost', () => {
	const out = run(`
		local r = {}
		start(5)
		stray(400)
		r.stray = calls()
		-- another goal: asked at once, whatever the last wait
		target(300, -600)
		N.Sample()
		r.newGoal = calls()
		fake.resolve(5, 60, -200, 300, -300, 300, -600)
		-- its first stray, the usual rate
		r.first = sample(0, -100, { 1, 2 })
		emit(r)`);
	assert.equal(out.stray, 2);
	assert.equal(out.newGoal, 3, 'a new goal asks at once');
	assert.deepEqual(out.first, [3, 4], 'its first stray asks at the usual rate, not the old goal\'s wait');
});

// Regression guard: a new goal asks at once (askedAt is reset), so the cost it clears is never seen; the first stray of
// a baked goal still asks at once and its own answer sets the next wait.
test('a new goal that takes a baked leg without a search: its first stray asks at once, the next at its own cost', () => {
	const out = run(`
		local r = {}
		start(5)
		stray(400)
		-- the next goal's leg is baked: the arrow follows it without a search
		Polestar.Engine.GetStepIndex = function() return 1 end
		N.BakedLeg = function()
			local c = N.GetTargetWorld()
			return { c = c, n = 3, xs = { 300, 300, 300 }, ys = { 0, -300, -600 }, zs = { 0, 0, 0 }, left = { 600, 300, 0 } }
		end
		nav.place(300, 0)
		target(300, -600)
		N.Sample()
		r.baked = calls()
		-- off that leg: the first stray asks at once, a cheap walk; the next at the usual rate
		r.first = sample(400, -200, { 0.1 })
		fake.resolve(10, 400, -200, 300, -400, 300, -600)
		r.next = sample(500, -100, { 1, 2 })
		emit(r)`);
	assert.equal(out.baked, 2, 'the baked leg asked nothing');
	assert.deepEqual(out.first, [3], 'the first stray of the new goal asks at once');
	assert.deepEqual(out.next, [3, 4], 'the usual rate, not the stray before it');
});

// A refinement from beside the goal (RefineTerminal, a dry-sighted answer) installs the walk it found and is no stray's:
// the previous stray's cost stays, and its own 1 ms does not replace it.
test('an accepted terminal refinement installs its walk and keeps the previous stray cost', () => {
	const out = run(`
		local r = {}
		start(5)
		stray(50)
		local c, x, y, z = N.GetTargetWorld()
		nav.place(0, -590)
		N.Sample()
		N.walk.RefineTerminal(c, 0, -590, x, y, z)
		r.refined = calls()
		fake.dry = true
		fake.resolve(1, 0, -590, 0, -600)
		fake.dry = nil
		local _, dist = N.Sample()
		r.dist = math.floor(dist + 0.5)
		r.cost = N.walk.away.cost
		r.later = sample(120, -300, { 3.5, 0.6 })
		emit(r)`);
	assert.equal(out.refined, 3, 'the refinement asked');
	assert.equal(out.dist, 10, 'its walk, 10 yd to the goal, is the live one');
	assert.equal(out.cost, 50, 'the stray cost stands');
	assert.deepEqual(out.later, [3, 4], 'the stray still waits 4 s for its 50 ms');
});

// Regression guard: a refinement refused before it installs (no dry sight) changes nothing either.
test('a refused terminal refinement leaves the cost alone', () => {
	const out = run(`
		local r = {}
		start(5)
		stray(50)
		local c, x, y, z = N.GetTargetWorld()
		nav.place(0, -590)
		N.walk.RefineTerminal(c, 0, -590, x, y, z)
		fake.resolve(1, 0, -590, 0, -600)
		r.later = sample(120, -300, { 3.5, 0.6 })
		emit(r)`);
	assert.deepEqual(out.later, [3, 4], 'the stray still waits 4 s for its 50 ms');
});

test('turning back toward the goal after walking away forgets the cost: the usual 2 s again', () => {
	const out = run(`
		local r = {}
		nav.place(0, -100)
		target(0, -700)
		N.Sample()
		fake.resolve(5, 0, -100, 0, -400, 0, -700)
		-- away from the goal and off the walk: asked, a walk of 400 ms
		nav.place(60, 0)
		stub.advance(3)
		N.Sample()
		fake.resolve(400, 60, 0, 60, -300, 0, -700)
		r.away = calls()
		-- on away again: waits for the cost
		r.stillAway = sample(120, 100, { 3 })
		-- turned back, nearer the goal than the farthest on that walk, off it: asked within 2.5 s
		r.back = sample(200, -200, { 2.5 })
		emit(r)`);
	assert.equal(out.away, 2);
	assert.deepEqual(out.stillAway, [2], 'walking away again 3 s on: the wait');
	assert.deepEqual(out.back, [3], 'turned back: asked again within 2.5 s of the last ask');
});

test('riding on toward the goal, nearer along the walk, keeps the cost: only turning back after walking away clears it', () => {
	assert.deepEqual(run(`
		start(5)
		stray(400)
		N.Sample()
		-- 40 yd on along the new walk (n = 0: not walking away), then off it again
		nav.place(60, -240)
		N.Sample()
		emit(sample(120, -240, { 2, 9 }))`), [2, 3], 'still waiting at 4.7 s, asked at 11.7 s');
});

// A stray whose search finds no walk sets no cost and ends the one before it (a 400 ms stray, 5 s hold, seeds each test):
// the retry that follows is no stray's, and its (long, 300 ms) search must not set one. After the failure the next search asked is answered at once (the walk's retry
// within 2 s after "no safe walking route", else the one asked 61 s on when the player has moved 40 yd); the next stray,
// 3 s on, then asks at the usual rate.
const FAILED = (before, fail) => `
	start(5)
	stray(400)
	${before}
	sample(120, -300, { 10.5 })
	${fail}
	fake.throw, fake.off = false, false
	local r, seen, n0 = {}, fake.last(), calls()
	for _ = 1, 62 do
		stub.advance(1)
		if fake.last() ~= seen then seen = fake.last(); fake.resolve(300, 120, -300, 60, -400, 0, -600); break end
	end
	if calls() == n0 then
		nav.place(160, -330)
		N.Sample()
		seen = fake.last()
		fake.resolve(300, 160, -330, 100, -400, 0, -600)
	end
	r.retried = calls() > n0
	local n1 = calls()
	r.next = sample(220, -250, { 3 })[1] - n1
	emit(r)`;

for (const [name, fail] of [
	['budget', 'fake.fail(300, "budget")'],
	['no safe walking route', 'fake.fail(300, "no safe walking route")'],
	['unreachable', 'fake.fail(300, "unreachable")'],
]) {
	test(`a stray answered "${name}" leaves no cost for the retry that follows`, () => {
		const out = run(FAILED('', fail));
		assert.equal(out.retried, true, 'the walk was asked again');
		assert.equal(out.next, 1, 'the next stray asks at the usual rate');
	});
}

test('a stray whose search throws leaves no cost for the retry that follows', () => {
	const out = run(FAILED('fake.throw = true', ''));
	assert.equal(out.retried, true, 'the walk was asked again');
	assert.equal(out.next, 1, 'the next stray asks at the usual rate');
});

test('a stray on a continent with no walking map leaves no cost for the retry that follows', () => {
	const out = run(FAILED('fake.off = true', ''));
	assert.equal(out.retried, true, 'the walk was asked again');
	assert.equal(out.next, 1, 'the next stray asks at the usual rate');
});

// A goal at a height, its stray's walk found by a retry (the search without the height after the one with it found no
// walk): the cost is both searches' router time, 20 + 30 ms = 50 ms = 4 s, not the first's (2 s) or the retry's (2.4 s).
test('a stray whose search was retried costs both searches', () => {
	assert.deepEqual(run(`
		nav.place(0, 0)
		do local m, x, y = nav.mapPoint(0, -600); N.SetTarget(m, x, y, "Target", nil, nil, 50) end
		N.Sample()
		fake.resolve(5, 0, 0, 0, -300, 0, -600)
		sample(60, -200, { 2.2 })
		fake.fail(20, "unreachable")
		fake.resolve(30, 60, -200, 60, -400, 0, -600)
		emit({ calls(), sample(120, -300, { 3.5, 0.6 }) })`), [3, [3, 4]], 'waiting at 3.7 s after the ask (not 2 s or 2.4 s), asked at 4.3 s');
});

// Turning back while the stray's search is still running (#4873: asked again within 2 s): the answer that lands after
// the turn is no cost for the walk the player has turned back on.
test('turning back while the stray search runs: its answer, 400 ms, sets no cost', () => {
	const out = run(`
		local r = {}
		nav.place(0, -100)
		target(0, -700)
		N.Sample()
		fake.resolve(5, 0, -100, 0, -400, 0, -700)
		nav.place(60, 0)
		stub.advance(3)
		N.Sample()
		r.away = calls()
		-- turned back, nearer the goal than the farthest on that walk, while the search runs; then it answers
		nav.place(120, -250)
		N.Sample()
		fake.resolve(400, 60, 0, 60, -300, 0, -700)
		r.cost = N.walk.away.cost or false
		r.back = sample(200, -200, { 2.5 })
		emit(r)`);
	assert.equal(out.away, 2);
	assert.equal(out.cost, false, 'no cost from the answer');
	assert.deepEqual(out.back, [3], 'asked again within 2.5 s');
});

// A floor found within 5 s of a search sent without a height asks again with it (Ruling 36b), replacing the search in
// flight: a stray's, its 400 ms is no stray's cost.
test('a floor-correction search that replaces a stray in flight sets no cost', () => {
	const out = run(`
		local r = {}
		fake.surfaces = function() return { 40 } end
		fake.undecoded = true
		start(5)
		stub.advance(6)
		N.Sample()
		nav.place(60, -200)
		stub.advance(2.2)
		N.Sample()
		r.stray = calls()
		-- the floor found: asked again from it, the stray's search cancelled
		fake.undecoded = false
		for _ = 1, 10 do
			stub.advance(0.3)
			N.Sample()
		end
		r.floor = { calls(), fake.last().from.z }
		fake.resolve(400, 60, -200, 60, -400, 0, -600)
		r.cost = N.walk.away.cost or false
		r.next = sample(120, -300, { 3 })
		emit(r)`);
	assert.equal(out.stray, 2);
	assert.deepEqual(out.floor, [3, 40]);
	assert.equal(out.cost, false, 'the replacement\'s answer is no stray\'s');
	// At least the stray's own ask (a build that tracks the floor less closely adds the floor re-ask of that one, so no exact count).
	assert.ok(out.next[0] > out.floor[0], 'the next stray asks at the usual rate, not after 5 s');
});

test('only a current complete walk under the same or stricter danger rules can keep its price', () => {
	const checks = run(`
		local danger = {[1428]=20}
		N.danger.Level = function() return 37 end
		N.danger.Table = function() return danger end
		nav.place(0,0)
		target(0,-600)
		N.Sample()
		local job = fake.last()
		job.walkChecked = true
		fake.resolve(5, 0,0, 0,-300, 0,-600)
		N.Sample()
		local function usable(dx)
			return N.walk.CheckedLeft(job.map,job.to.x,job.to.y,job.to.z,dx or 0,0) ~= nil
		end
		local same, moved = usable(), usable(60)
		danger = {}
		local safer = usable()
		danger = {[1428]=20,[1436]=3}
		local newlyDangerous = usable()
		danger = {[1428]=20}
		N.danger.Level = function() return 38 end
		local changed = usable()
		N.danger.Level = function() return 37 end
		stub.now = stub.now + 3
		emit({same, moved, safer, newlyDangerous, changed, usable()})
	`);
	assert.deepEqual(checks, [true, false, true, false, false, false]);
});

test('a partial approach or an unchecked line cannot outbid another crossing', () => {
	for (const job of ['job.reached = {x=0,y=-500}', 'job.walkChecked = false']) {
		const [available, accepted] = run(`
			nav.place(0,0)
			target(0,-600)
			N.Sample()
			local job = fake.last()
			job.walkChecked = true
			${job}
			fake.resolve(5, 0,0, 0,-300, 0,-500)
			N.Sample()
			emit({N.walk.LiveLeft(job.map,job.to.x,job.to.y,job.to.z) ~= nil,
				N.walk.CheckedLeft(job.map,job.to.x,job.to.y,job.to.z,0,0) ~= nil})
		`);
		assert.equal(available, true);
		assert.equal(accepted, false);
	}
});
