'use strict';
// Walk.Measure (Nav/Walk.lua) for a target it has measured already: a place new to the plan, or one the last batch
// left unpriced against a dearer start, asks the router only for the places without a walk into the target (the
// router's `known`, Routing/PathJobs.lua), and not before Walk.measureAgain seconds have passed since the last
// batch for that target, unless the plan rides to the new place (`chosen`). A place's walk into the target does not
// change when the player moves. Runs the real Core/Init.lua + Nav/Nav.xml against tests/lua/stub_nav.lua, and the
// router itself for the `known` price.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { runAddon, tocFiles, ADDONS } = require('./helpers/lua');
const { navParts } = require('../tools/lib/nav/parts');

function run(script) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `local N, nav = Polestar.Nav, stub.nav
-- The target is the measure's own, not the arrow's: the planner asks nothing of this router.
local function target(wx, wy)
	return 0, wx, wy
end
-- A router that answers at once: a place's price is its yards to the goal, a known one its known price.
local asks, checked, hub = {}, true, nil
N.Path = { HubAt = function() return hub end, FindMany = function(_, goal, points, done)
	local costs, job, ask = {}, { yards = {}, walkChecked = checked }, {}
	for i, p in ipairs(points) do
		costs[i] = type(p.known) == "number" and p.known or math.abs(p.x - goal.x)
		job.yards[i] = costs[i]
		ask[#ask + 1] = p.known and (p.x .. ":known") or tostring(p.x)
	end
	asks[#asks + 1] = table.concat(ask, " ")
	done(costs, nil, job)
	return job
end, Cancel = function() end }
local function place(wx, extra)
	local p = { wx = wx, wy = 0 }
	for k, v in pairs(extra or {}) do p[k] = v end
	return p
end
${script}`,
	}).emitted[0];
}

test('a place new to the plan is priced alone: the walks the last batch found are kept, not searched again', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		local W = N.walk
		local start = place(0, { start = true })
		W.Measure(c, gx, gy, false, { start, place(50), place(60) })
		stub.advance(31)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) })
		local at = W.Measured(c, gx, gy, false)
		emit({ asks = asks, new = at(c, 70, 0, false), kept = at(c, 50, 0, false), start = at(c, 0, 0, "inside") })`);
	assert.equal(out.asks.length, 2);
	assert.ok(!out.asks[0].includes('known'));
	assert.equal(out.asks[1].split(' ').filter(s => s.endsWith(':known')).length, 2, out.asks[1]);
	assert.equal(out.new, 530, 'the new place is priced');
	assert.equal(out.kept, 550, 'the kept walk stands');
});

test('a place new to the plan waits for the target\'s next batch unless the plan rides to it', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		local W = N.walk
		local start = place(0, { start = true })
		W.Measure(c, gx, gy, false, { start, place(50), place(60) })
		stub.advance(10)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) })
		local soon = #asks
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70, { chosen = true }) })
		local chosen = #asks
		stub.advance(31)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70), place(80) })
		emit({ soon, chosen, #asks })`);
	assert.deepEqual(out, [1, 2, 3], 'one batch, none for a place that can wait, one for the place the plan rides to, one once the wait is over');
});

test('the player moving away is measured at once, whatever the wait', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		local W = N.walk
		W.Measure(c, gx, gy, false, { place(0, { start = true }), place(50), place(60) })
		stub.advance(5)
		W.Measure(c, gx, gy, false, { place(-100, { start = true }), place(50), place(60), place(70) })
		emit({ #asks, asks[2] })`);
	assert.equal(out[0], 2);
	assert.equal(out[1].split(' ').filter(s => s.endsWith(':known')).length, 0, 'only the player was asked: the walk of one');
});

test('FindMany does not search a target that comes with its price', () => {
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const before = parts.map(n => `stub.packs[${JSON.stringify(n)}] = {${tocFiles(n).map(p => JSON.stringify(p)).join(',')}}`);
	const { emitted: [answer] } = runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		before: ["stub.clientBuild = '70532'", ...before].join('\n'),
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Nav/Nav.xml'] }, 'Polestar_Nav'],
		script: `
			local p, frames = Polestar_NavEngine, {}
			p.after = function(f) frames[#frames + 1] = f end
			local function drain() while #frames > 0 do table.remove(frames, 1)() end end
			local vendor = {x=-4842.3, y=-861, z=502}
			local corner = {x=-4843.75, y=-881.25, z=502}
			local master = {x=-4821.1, y=-1152.4, z=502.3}
			local result = {}
			local opts = {profile='Alliance', walkLevel=23}
			-- The control: the flight master alone, searched.
			p.FindMany(0, corner, {master}, function(costs, why, job)
				result.control, result.controlYards = costs[1] or false, job.yards[1] or false
			end, opts, true)
			drain()
			-- The same flight master in a batch beside a target that comes with its price.
			local seeded = {x=vendor.x, y=vendor.y, z=vendor.z, known=12345.5, knownYards=12000}
			p.FindMany(0, corner, {seeded, {x=master.x, y=master.y, z=master.z}}, function(costs, why, job)
				result.seeded, result.seededYards, result.master, result.yards = costs[1] or false, job.yards[1] or false, costs[2] or false, job.yards[2] or false
				result.checked = job.walkChecked or false
			end, opts, true)
			drain(); emit(result)`,
	});
	assert.equal(typeof answer.control, 'number', 'the flight master has a walk to the corner');
	assert.equal(answer.seeded, 12345.5, 'the price it came with, not a new search');
	assert.equal(answer.seededYards, 12000);
	assert.equal(answer.master, answer.control, 'the target without a price is searched as alone');
	assert.equal(answer.yards, answer.controlYards);
	assert.equal(answer.checked, true);
});

test('FindMany publishes a price a target came with as the batch starts, before the next target is searched', () => {
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const before = parts.map(n => `stub.packs[${JSON.stringify(n)}] = {${tocFiles(n).map(p => JSON.stringify(p)).join(',')}}`);
	const first = (seed) => runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		before: ["stub.clientBuild = '70532'", ...before].join('\n'),
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Nav/Nav.xml'] }, 'Polestar_Nav'],
		script: `
			local p, frames = Polestar_NavEngine, {}
			p.after = function(f) frames[#frames + 1] = f end
			-- Every slice is spent at once: the search of the second target takes many.
			local now = 0
			p.clock = function() now = now + 5 return now end
			local corner = {x=-4843.75, y=-881.25, z=502}
			local landing = {x=-4842.3, y=-861, z=502, first=true, ${seed}}
			local master = {x=-4821.1, y=-1152.4, z=502.3}
			local result, slices = { progress = 0 }, 0
			p.FindMany(0, corner, {landing, master}, function(costs)
				result.slices, result.done = slices, type(costs[2]) == "number"
			end, {profile='Alliance', walkLevel=23}, true, function(costs)
				result.progress = result.progress + 1
				if not result.at and type(costs[1]) == "number" then
					result.at, result.price, result.other = slices, costs[1], costs[2] ~= nil
				end
			end)
			while #frames > 0 do slices = slices + 1 table.remove(frames, 1)() end
			emit(result)`,
	}).emitted[0];
	const kept = first('known=12345.5, knownYards=12000');
	assert.equal(kept.done, true, 'the batch finished');
	assert.ok(kept.slices > 100, `the second target's search took many slices (${kept.slices})`);
	assert.ok(kept.at <= 2, `the kept price is published as the batch starts (slice ${kept.at} of ${kept.slices})`);
	assert.equal(kept.price, 12345.5);
	assert.equal(kept.other, false, 'the other target is still unpriced then');
});

test('a walk kept from an earlier batch is carried only into a batch that may keep it', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		local W = N.walk
		local start = place(0, { start = true })
		W.Measure(c, gx, gy, false, { start, place(50), place(60) })
		stub.advance(31)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) })
		stub.advance(31)
		-- The walk's options change (a town of the other faction around the player): nothing is kept.
		hub = true
		W.Measure(c, gx, gy, false, { start, place(60), place(70), place(80) })
		stub.advance(31)
		-- The same options as that batch's: its walks are kept.
		W.Measure(c, gx, gy, false, { start, place(60), place(70), place(80), place(90) })
		emit({ asks = asks })`);
	assert.equal(out.asks.length, 4);
	assert.ok(!out.asks[2].includes('known'), `the third batch asks for every place: ${out.asks[2]}`);
	assert.ok(out.asks[3].includes('known'), out.asks[3]);
});

test('a batch the router did not check keeps nothing for the next', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		local W = N.walk
		local start = place(0, { start = true })
		checked = false
		W.Measure(c, gx, gy, false, { start, place(50), place(60) })
		stub.advance(31)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) })
		emit({ asks = asks })`);
	assert.equal(out.asks.length, 2);
	assert.ok(!out.asks[1].includes('known'), out.asks[1]);
});

test('a place the plan could not ride before is measured at once, one that comes and goes after the wait, and is not forgotten', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		N.GetTargetWorld = function() return c, gx, gy, nil end
		local remeasured = 0
		N.travel = { Remeasured = function() remeasured = remeasured + 1 end }
		local W = N.walk
		local start = place(0, { start = true })
		W.Measure(c, gx, gy, false, { start, place(50), place(60) }, nil, "a")
		local base = remeasured -- (the first batch's own landing)
		stub.advance(5)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) }, nil, "a")
		local waiting = #asks
		-- The player moving on inside the wait measures their own walk each time; the target still has one timer.
		for i = 1, 4 do
			stub.advance(2)
			W.Measure(c, gx, gy, false, { place(i * 100, { start = true }), place(50), place(60), place(70) }, nil, "a")
		end
		local settled, was = remeasured, #asks
		stub.advance(16)
		local early = remeasured - settled -- (t = 29, before the wait is over)
		stub.advance(2)
		local late = remeasured - settled
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) }, nil, "a")
		local after = #asks - was
		stub.advance(1)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70), place(80) }, nil, "b")
		emit({ waiting, early, late, after, #asks - was })`);
	assert.deepEqual(out, [1, 0, 1, 1, 2], 'held, one replan when the wait is over (once), the batch then, a learned place at once');
});

test('a measure the dearer walk of the player left stale is measured again at once, the walks it priced kept', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		local W = N.walk
		-- The batch leaves the farthest place unpriced against the walk of the player (100); the next is dearer.
		local pass = 0
		N.Path.FindMany = function(_, goal, points, done)
			pass = pass + 1
			local costs, job, ask = {}, { yards = {}, walkChecked = true }, {}
			for i, p in ipairs(points) do
				if p.bound then costs[i] = pass == 1 and 100 or 400
				elseif type(p.known) == "number" then costs[i] = p.known
				elseif p.x == 60 and pass == 1 then job.pruned, job.floors = true, { [i] = 101 }
				else costs[i] = math.abs(p.x - goal.x) end
				job.yards[i] = costs[i]
				ask[#ask + 1] = p.known and (p.x .. ":known") or tostring(p.x)
			end
			asks[#asks + 1] = table.concat(ask, " ")
			done(costs, nil, job)
			return job
		end
		local places = { place(0, { start = true }), place(50), place(60) }
		W.Measure(c, gx, gy, false, places)
		stub.advance(2)
		places[1] = place(100, { start = true })
		W.Measure(c, gx, gy, false, places)
		stub.advance(2)
		W.Measure(c, gx, gy, false, places)
		emit({ asks = asks })`);
	assert.equal(out.asks.length, 3, `the player's walk, then the whole batch again: ${out.asks}`);
	assert.ok(out.asks[2].includes('50:known') && !out.asks[2].includes('60:known'), out.asks[2]);
});

test('the wait does not keep prices found under other options or at another height', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		local W = N.walk
		W.Measure(c, gx, gy, false, { place(0, { start = true }), place(50), place(60) }, nil, "a")
		stub.advance(5)
		-- The player moved 20 yd across a hostile town's edge: the options differ, a place new to the plan is asked now.
		hub = true
		W.Measure(c, gx, gy, false, { place(20, { start = true }), place(50), place(60), place(70) }, nil, "a")
		emit({ asks = asks })`);
	assert.equal(out.asks.length, 2, 'a batch, not the wait');
	assert.ok(!out.asks[1].includes('known'), out.asks[1]);
});

test('a measure owed through a fight or the targets settling keeps its news: nothing asked early for an ordinary place', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		N.GetTargetWorld = function() return c, gx, gy, nil end
		local W = N.walk
		local start = place(0, { start = true })
		W.Measure(c, gx, gy, false, { start, place(50), place(60) }, nil, "a")
		stub.advance(2)
		stub.inCombat = true
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) }, nil, "a")
		stub.inCombat = false
		W:Refresh()
		local held = #asks
		stub.advance(31)
		W:Refresh()
		emit({ held, #asks })`);
	assert.deepEqual(out, [1, 1], 'still held after the fight, as it was before it');
});

test('a timer armed for a batch is ignored once a newer batch of the target supersedes it', () => {
	const out = run(`
		local c, gx, gy = target(600, 0)
		N.GetTargetWorld = function() return c, gx, gy, nil end
		local remeasured = 0
		N.travel = { Remeasured = function() remeasured = remeasured + 1 end }
		local W = N.walk
		local start = place(0, { start = true })
		W.Measure(c, gx, gy, false, { start, place(50), place(60) }, nil, "a")
		stub.advance(5)
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70) }, nil, "a") -- held: a timer
		stub.advance(1)
		-- The plan now rides to that place: measured at once, a newer batch.
		W.Measure(c, gx, gy, false, { start, place(50), place(60), place(70, { chosen = true }) }, nil, "a")
		local settled = remeasured
		stub.advance(40)
		emit({ #asks, remeasured - settled })`);
	assert.deepEqual(out, [2, 0], 'no replan at the old deadline');
});

test('what the plan can ride is told to the measure by identity: one flight path swapped for another is news', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `local N, nav = Polestar.Nav, stub.nav
nav.faction = "Alliance"
Polestar.CharState().flags.taxiSeen = { [0] = true, [1] = true }
nav.useTravelWorld()
local seen = {}
N.walk.Measure = function(_, _, _, _, _, _, news) seen[#seen + 1] = news return false end
local m, x, y = nav.mapPoint(0, -780)
nav.place(0, 790)
N.SetTarget(m, x, y, "T")
local function news(ids)
	local taxi = {}
	for _, id in ipairs(ids) do taxi[id] = true end
	Polestar.CharState().flags.taxi = taxi
	seen = {}
	N.travel.Replan()
	return seen[#seen]
end
local one, other, same = news({ 1 }), news({ 2 }), news({ 2 })
emit({ one ~= nil, one ~= other, other == same })`,
	}).emitted[0];
	assert.deepEqual(out, [true, true, true]);
});

test('a chosen landing a capped batch left unpriced is asked for at once, also while another place is new', () => {
	const out = run(`
		local capAt
		N.Path.FindMany = function(_, goal, points, done)
			local costs, job, ask = {}, { yards = {}, walkChecked = true }, {}
			for i, p in ipairs(points) do
				if capAt and p.x == capAt and not p.known then
					job.capped = true -- left unpriced: the batch spent its expansions
				else
					costs[i] = type(p.known) == "number" and p.known or math.abs(p.x - goal.x)
					job.yards[i] = costs[i]
				end
				ask[#ask + 1] = p.known and (p.x .. ":known") or tostring(p.x)
			end
			asks[#asks + 1] = table.concat(ask, " ")
			done(costs, nil, job)
			return job
		end
		local c, gx, gy = target(600, 0)
		local W = N.walk
		local start = place(0, { start = true })
		capAt = 60
		W.Measure(c, gx, gy, false, { start, place(50), place(60) })
		capAt = nil
		stub.advance(5)
		-- The plan now rides to 60, which the cap left on its estimate, and 70 is new to the plan.
		W.Measure(c, gx, gy, false, { start, place(50), place(60, { chosen = true }), place(70) })
		emit({ asks = asks })`);
	assert.equal(out.asks.length, 2, 'the chosen landing is not held for the wait: ' + out.asks.join(' | '));
	assert.ok(out.asks[1].split(' ').includes('60'), out.asks[1]);
});

test('prices found before the player walked through what the maps close are searched again', () => {
	const out = run(`
		local W = N.walk
		Polestar.Set("nav.travel", false)
		local gap, trails = 0, 0
		N.Path.Available = function() return true end
		N.Path.Busy = function() return false end
		N.Path.SurfacesAt = function() return 0 end
		N.Path.Sight = function() return nil end
		N.Path.FinalDrySight = function() return true end
		N.Path.Find = function() return {} end
		N.Path.SetTrail = function(_, s) if s then trails = trails + 1 return gap, 1, 1 end return 0 end
		local c, gx, gy = target(600, 0)
		local function at(x) return { place(x, { start = true }), place(50), place(60) } end
		-- The player walks a few steps and the arrow asks for a walk, which hands the router those steps.
		local function walkOn(y)
			for i = 1, 3 do nav.place(0, y + i * 3) N.Sample() stub.advance(0.1) end
			local m, x2, y2 = nav.mapPoint(0, y - 600)
			N.SetTarget(m, x2, y2, "Elsewhere") N.Sample()
		end
		local function known() return select(2, asks[#asks]:gsub(":known", "")) end
		local function again(extra)
			stub.advance(31)
			local list = at(0)
			for _, wx in ipairs(extra) do list[#list + 1] = place(wx) end
			W.Measure(c, gx, gy, false, list)
			return known()
		end
		local r = {}
		W.Measure(c, gx, gy, false, at(0))
		walkOn(-20)
		walkOn(0)
		r.plain = again({ 70 })
		gap = 2
		walkOn(20)
		r.open = again({ 70, 80 })
		r.still = again({ 70, 80, 90 })
		gap = 0
		walkOn(40)
		r.after = again({ 70, 80, 90, 100 })
		r.later = again({ 70, 80, 90, 100, 110 })
		r.trails = trails
		emit(r)`);
	assert.ok(out.trails >= 3, 'the steps reached the router each time');
	assert.equal(out.plain, 2, 'steps the maps have a way for change nothing: the prices are kept');
	assert.equal(out.open, 0, 'a way opened: every place is searched again');
	assert.equal(out.still, 0, 'and while it is open');
	assert.equal(out.after, 0, 'prices found with it are not kept once it is gone');
	assert.equal(out.later, 6, 'then the new ones are');
});

test('a way opened while a batch with kept prices runs: every place is searched again once it lands', () => {
	const out = run(`
		local W = N.walk
		Polestar.Set("nav.travel", false)
		local P, opened = N.Path, false
		P.Available = function() return true end
		P.Busy = function() return false end
		P.SurfacesAt = function() return 0 end
		P.Sight = function() return nil end
		P.FinalDrySight = function() return true end
		P.Find = function() return {} end
		P.SetTrail = function(_, s) if s then opened = true return 2, 1, 1 end return 0 end
		local c, gx, gy = target(600, 0)
		local function list(...)
			local l = { place(0, { start = true }), place(50), place(60) }
			for _, wx in ipairs({ ... }) do l[#l + 1] = place(wx) end
			return l
		end
		W.Measure(c, gx, gy, false, list())
		stub.advance(31)
		-- The next batch is held back, the steps come in, then it answers.
		local many, answer = P.FindMany, nil
		P.FindMany = function(map, goal, points, done)
			return many(map, goal, points, function(...) local a = { ... } answer = function() done(unpack(a, 1, 3)) end end)
		end
		W.Measure(c, gx, gy, false, list(70))
		local during = select(2, asks[#asks]:gsub(":known", ""))
		for i = 1, 3 do nav.place(0, i * 3) N.Sample() stub.advance(0.1) end
		for i = 1, 2 do
			local m, x2, y2 = nav.mapPoint(0, -600 - i * 50)
			N.SetTarget(m, x2, y2, "Elsewhere") N.Sample()
			nav.place(0, 10 + i * 3) N.Sample() stub.advance(0.1)
		end
		P.FindMany = many
		local before = #asks
		if answer then answer() end
		W.Measure(c, gx, gy, false, list(70))
		emit({ during = during, opened = opened, again = #asks - before, known = select(2, asks[#asks]:gsub(":known", "")) })`);
	assert.deepEqual(out, { during: 2, opened: true, again: 1, known: 0 });
});
