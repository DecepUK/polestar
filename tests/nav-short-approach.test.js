'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon, tocFiles } = require('./helpers/lua');

// The graph's last node is on the requested level, but the segment to it
// was removed. Run the real approach selection and policy checks with a
// single nearby surface and a fixed answer in place of each graph search.
function walk(mode) {
	const files = tocFiles('Polestar_Nav').filter((file) => /Routing\/|API\.lua$/.test(file));
	return runAddon({
		addons: [{ name: 'Polestar_Nav', files }],
		script: `
			local mode = "${mode}"
			local prefix = mode:match("^prefix")
			local function up(fn, name, replace)
				for i = 1, 60 do
					local k, v = debug.getupvalue(fn, i)
					if not k then break end
					if k == name then
						if replace then debug.setupvalue(fn, i, replace) end
						return v
					end
				end
				error(name)
			end
			local safe = up(up(Polestar_NavEngine.FindSync, "start"), "Safe")
			local nearby = up(up(up(safe.find, "runAny"), "coarseAny"), "nearby")
			up(nearby, "State", function() return { cs = 4, D = {} } end)
			up(nearby, "heightsAt", function(_, x, y)
				if prefix and mode ~= "prefix nearby" then return {} end
				if x == 96 and y == 0 then return { mode == "other floor" and 18 or 25 } end
				return {}
			end)
			if mode == "budget" then Polestar_NavEngine.jobBudget = 10 end
			Polestar_NavEngine.Sight = function(_, x, _, z, X, _, Z, faction, walls)
				assert(x == 30 and z == 20 and X == 80 and Z == 25 and faction == "Horde" and walls)
				return mode ~= "prefix wall"
			end
			local count = 0
			local from, to = { x = 0, y = 0, z = 5 }, { x = 100, y = 0, z = 25, reach = 10 }
			local policy = function(_, _, x) if mode == "blocked" and x == 96 then return "blocked" end end
			up(safe.find, "runAny", function(solve)
				count = count + 1
				assert(solve.from == from and solve.check == policy and solve.profile == "Horde")
				if solve.to == to and mode ~= "exact" then
					local stop = { x = mode == "near" and 91 or 30, y = 0, z = 20 }
					solve.reached, solve.endFloor, solve.yards = stop, stop.z, stop.x
					solve.triedReach = mode == "tried"
					if prefix then solve.approachNode = { x = 80, y = 0, z = 25 } end
					return { from, stop }, stop.x + 1
				end
				assert(solve.to == to or not solve.to.reach)
				local p = solve.to
				solve.yards, solve.endFloor = p.x, mode == "wrong node" and 18 or p.z
				if p.x == 80 then
					local turn = { x = 30, y = 0, z = mode == "prefix floor" and 26 or 20 }
					if mode == "prefix ride" then p.rideFrom = turn end
					return { from, turn, p }, p.x + 1
				end
				if mode == "another partial" then solve.reached = p end
				return { from, p }, p.x + 1
			end)
			local job = { map = 1, from = from, to = to, check = policy, profile = "Horde", costOnly = mode == "price" }
			local line, cost = safe.find(job)
			emit({ line and line[#line].x or false, cost, job.yards or false, job.reached and job.reached.x or false,
				job.walkChecked or false, count })
		`,
	}).emitted[0];
}

test('a short walk to the right level replaces a distant stop and stays a partial approach', () => {
	assert.deepEqual(walk('closer'), [96, 97, 96, 96, false, 2]);
});

test('a different floor, a blocked route or another partial preserves the original approach', () => {
	for (const mode of ['blocked', 'other floor', 'another partial', 'wrong node']) {
		assert.deepEqual(walk(mode).slice(0, 5), [30, 31, 30, 30, false], mode);
	}
});

test('a verified arrival, an existing close stop and a spent retry need no further search', () => {
	assert.deepEqual(walk('exact'), [100, 101, 100, false, true, 1]);
	assert.deepEqual(walk('near'), [91, 92, 91, 91, false, 1]);
	assert.deepEqual(walk('tried'), [30, 31, 30, 30, false, 1]);
	assert.deepEqual(walk('budget'), [30, 31, 30, 30, false, 1]);
	assert.deepEqual(walk('price'), [false, 'no safe walking route', false, false, false, 1]);
});

test('retain a checked extension of the original walk when no closer surface reaches the goal', () => {
	assert.deepEqual(walk('prefix'), [80, 81, 80, 80, false, 2]);
	assert.deepEqual(walk('prefix nearby'), [96, 97, 96, 96, false, 2]);
	for (const mode of ['prefix wall', 'prefix floor', 'prefix ride']) {
		assert.deepEqual(walk(mode), [30, 31, 30, 30, false, 2], mode);
	}
});
