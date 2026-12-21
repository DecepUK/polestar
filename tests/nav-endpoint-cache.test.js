'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { CellGrid, buildHpa, encodeMaps, packFiles } = require('../tools/lib/nav/pack');

// A ledge between two ends of the same road. One end is a long walk around.
// On the second road eight isolated cells exhaust the start's ring search.
// The floors just above and below the ledge lead to opposite ends of that road.
function roads() {
	const C = 128;
	const cg = new CellGrid({ C, NX: 2, NY: 1, CX0: 0, CY0: 0 });
	function cell(x, y, z) {
		const cl = cg.cluster(Math.floor(x / C)), i = (x % C) * C + y;
		cl.val[i] = 1;
		cl.zq[i] = z / 2;
		return x * C + y;
	}
	for (const y of [12, 40]) {
		let last;
		function road(x, j, z) {
			const n = cell(x, j, z);
			if (last !== undefined) cg.join(last, n);
			last = n;
		}
		for (let x = y === 12 ? 122 : 121; x >= 120; x--) road(x, y, 98);
		for (let j = y - 1; j >= y - 8; j--) road(120, j, 98);
		for (let x = 121; x <= 126; x++) road(x, y - 8, x < 123 ? 98 : x === 123 ? 100 : 102);
		for (let j = y - 7; j <= y; j++) road(126, j, 102);
		const fork = last;
		road(125, y, 102);
		if (y === 12) road(124, y, 102);
		last = fork;
		for (let x = 127; x <= 132; x++) road(x, y, 102);
		cell(123, y, 100);
	}
	for (let x = 122; x <= 124; x++) for (let y = 39; y <= 41; y++) cell(x, y, 100);
	const left = cg.addFloor(122 * C + 40, 1, 98);
	cg.addFloor(123 * C + 12, 1, 160); // roof over the spawn
	const lower = cg.addFloor(123 * C + 40, 1, 98);
	const upper = cg.addFloor(123 * C + 40, 1, 102);
	// A third ledge has no eligible neighbour. Only the floor in its own cell connects.
	cell(123, 70, 100);
	let step = cg.addFloor(123 * C + 70, 1, 110);
	for (let x = 124; x <= 132; x++) {
		const next = cell(x, 70, 112);
		cg.join(step, next);
		step = next;
	}
	const right = cg.addFloor(124 * C + 40, 1, 102);
	cg.join(121 * C + 40, left);
	cg.join(left, lower);
	cg.join(upper, right);
	cg.join(right, 125 * C + 40);
	cg.cluster(0).floorEnd = cg.floorCell.length;
	cg.cluster(1).floorStart = cg.cluster(1).floorEnd = cg.floorCell.length;
	cg.finish();
	const { files } = packFiles({ map: 0, cg, maps: encodeMaps(cg, buildHpa(cg)), global: 'PolestarPathData', gen: '-- Test roads' });
	return files.map(([, text]) => 'do\n' + text + '\nend').join('\n');
}

const map = roads();
function walk(script) {
	return runAddon({
		stubs: ['stub_encoding.lua'],
		before: map,
		addons: [{ name: 'Polestar_Nav', files: ['Routing/Costs.lua', 'Routing/Doorways.lua',
			'Routing/PathGrid.lua', 'Routing/Path.lua', 'Routing/PathJobs.lua', 'API.lua'] }],
		script: `
			local P, cell = Polestar_NavEngine, 1600 / 3 / PolestarPathData[0].cells
			local function at(x, y, z) return {map=0, x=(x+.5)*cell, y=(y+.5)*cell, z=z} end
			Polestar = {Nav={danger={Blocked=function() end}}}
			local plain, strict = {profile="Alliance"}, {profile="Alliance", walkLevel=60}
		` + script,
	}).emitted;
}

test('two nearby heights on a ledge keep their own routes and prices in either order', () => {
	const rows = walk(`
		for _, opts in ipairs({plain, strict}) do
			for _, x in ipairs({127, 132}) do
				local function ask(z)
					local p, c, _, j = P.FindSync(0, at(x, 12, 102), at(123, 12, z), opts)
					assert(p and (not opts.walkLevel or j.walkChecked))
					return {c, j.endFloor, j.yards, #p}
				end
				P.ClearCaches()
				local low = ask(99.9)
				local highAfter = ask(100.1)
				P.ClearCaches()
				local high = ask(100.1)
				local lowAfter = ask(99.9)
				emit({low, high, lowAfter, highAfter})
			end
		end
	`);
	assert.equal(rows.length, 4);
	for (const [low, high, lowAfter, highAfter] of rows) {
		assert.equal(low[1], 98);
		assert.equal(high[1], 102);
		assert.ok(low[0] > high[0] + 50);
		assert.deepEqual(lowAfter, low);
		assert.deepEqual(highAfter, high);
	}
});

test('a spawn hint and an unmarked pin in the same cell keep their own approaches', () => {
	const [far, near, nearFirst, farAfter] = walk(`
		local pin, other = at(123, 12), at(123, 12)
		other.x = other.x - 1.8
		PolestarPathData[0].spawn = {[1]=math.floor(pin.x+.5).." "..math.floor(pin.y+.5).." 101"}
		local function ask(goal)
			local p, c, _, j = P.FindSync(0, at(132, 12, 102), goal, strict)
			assert(p and j.walkChecked)
			emit({c, p[#p].z or false})
		end
		ask(other)
		ask(pin)
		P.ClearCaches()
		ask(pin)
		ask(other)
	`);
	assert.equal(far[1], false);
	assert.equal(nearFirst[1], 101);
	assert.ok(far[0] > nearFirst[0] + 50);
	assert.deepEqual(near, nearFirst);
	assert.deepEqual(farAfter, far);
});

test('forward and reverse batches agree with separate cost requests for each height', () => {
	const rows = walk(`
		for _, opts in ipairs({plain, strict}) do
			for _, reverse in ipairs({false, true}) do
				local y = reverse and 40 or 12
				local source, low, high = at(132, y, 102), at(123, y, 99.9), at(123, y, 100.1)
				local function price(p)
					P.ClearCaches()
					local value
					P.FindCost(0, reverse and p or source, reverse and source or p, function(c) value = c end, opts)
					for i=1,50 do if value then break end; stub.advance(.03) end
					return assert(value)
				end
				local a, b = price(low), price(high)
				P.ClearCaches()
				local up = P.FindManySync(0, source, {low, high}, opts, reverse)
				P.ClearCaches()
				local down = P.FindManySync(0, source, {high, low}, opts, reverse)
				emit({a, b, up, down})
			end
		end
	`);
	assert.equal(rows.length, 4);
	for (const [a, b, up, down] of rows) {
		assert.ok(a > b + 50);
		assert.deepEqual(up, [a, b]);
		assert.deepEqual(down, [b, a]);
	}
});

test('batch reuse follows the requested height only where the start can move', () => {
	const [ledge, road] = walk(`
		for _, x in ipairs({123, 120}) do
			P.ClearCaches()
			local job
			P.FindMany(0, at(x, 12, 99.9), {at(132, 12, 102)}, function(_, _, j) job = j end, plain, true)
			for i=1,50 do if job then break end; stub.advance(.03) end
			assert(job and job.costs[1])
			local function reuse(z) return P.ReuseMany(job, at(x, 12, z), "Alliance") end
			emit({reuse(99.9), reuse(100.1), reuse(nil)})
		end
	`);
	assert.deepEqual(ledge, [true, false, false]);
	assert.deepEqual(road, [true, true, false]);
});

test('batch reuse at an unmarked start requires the same candidate floors', () => {
	const [row] = walk(`
		local function start(floors)
			local a = at(123, 70)
			a.floors = floors
			return a
		end
		local target = at(132, 70, 112)
		local job
		P.FindMany(0, start({110}), {target}, function(_, _, j) job = j end, plain)
		for i=1,50 do if job then break end; stub.advance(.03) end
		assert(job and job.costs[1])
		local function reuse(floors) return P.ReuseMany(job, start(floors), "Alliance") end
		local other = P.FindManySync(0, start({100}), {target}, plain)
		emit({reuse({110}), reuse({100}), reuse(nil), other[1]})
	`);
	assert.deepEqual(row, [true, false, false, false]);
});

test('a failed connection that stayed on its own node cannot hide a reachable floor', () => {
	const rows = walk(`
		local unmarked, marked = at(123, 70), at(123, 70, 100)
		unmarked.floors = {100}
		for _, reverse in ipairs({false, true}) do
			local function ask(a, b)
				P.ClearCaches()
				return P.FindManySync(0, at(132, 70, 112), {a, b}, plain, reverse)
			end
			local one = ask(unmarked, marked)
			local two = ask(marked, unmarked)
			emit({one, two})
		end
	`);
	assert.equal(rows.length, 2);
	for (const [one, two] of rows) {
		assert.equal(one[0], false);
		assert.ok(one[1] > 0);
		assert.deepEqual(two, [one[1], false]);
	}
});

test('height changes share connected roads and stay within the endpoint cache limit on ledges', () => {
	const [r] = walk(`
		local function cost(dz)
			local steps
			P.FindCost(0, at(132, 12, 102+dz), at(120, 12, 98+dz), function(c, _, job)
				assert(c)
				steps = job.expansions
			end, plain)
			for i=1,50 do if steps then break end; stub.advance(.03) end
			return assert(steps)
		end
		local cold = cost(0)
		cost(0)
		local warm, shifted = cost(0), cost(.1)
		P.ClearCaches()
		P.endsMax = 4
		local function batch(i)
			local c, _, n = P.FindManySync(0, at(132, 12, 102), {at(123, 12, 100+i/100)}, plain)
			assert(c[1])
			return n
		end
		local first, again = batch(1), batch(1)
		for i=2,12 do batch(i) end
		local misses = 0
		for i=1,12 do if batch(i) > again then misses = misses+1 end end
		emit({cold=cold, warm=warm, shifted=shifted, first=first, again=again, misses=misses})
	`);
	assert.ok(r.cold > r.warm);
	assert.equal(r.shifted, r.warm);
	assert.ok(r.first > r.again);
	assert.ok(r.misses >= 8);
});

test('overlapping searches count the same connected endpoint only once at eviction', () => {
	const [done] = walk(`
		P.endsMax = 4
		local frames, now, answered = {}, 0, 0
		P.after = function(f) frames[#frames+1] = f end
		P.clock = function() now = now + .65; return now end
		-- Decode the road first, then let several searches reach the same exit in slices.
		P.FindSync(0, at(121, 12, 98), at(120, 12, 98), {profile="Horde", style="roads"})
		for i=1,8 do
			P.Find(0, at(127, 12, 102), at(120, 12, 98+i/100), function(p, c)
				assert(p and c > 0)
				answered = answered+1
			end, plain)
		end
		for i=1,500 do
			local f = table.remove(frames, 1)
			if not f then break end
			f()
		end
		emit(answered)
	`);
	assert.equal(done, 8);
});

test('endpoint eviction handles drifted endCount without nil table index (#6650)', () => {
	const [res] = walk(`
		P.endsMax = 4
		P.FindSync(0, at(127, 12, 102), at(120, 12, 98), plain)
		local st
		for i = 1, 10 do
			local name, val = debug.getupvalue(P.IsLoaded, i)
			if not name then break end
			if name == "states" then
				st = val and val[0]
				break
			end
		end
		assert(st and st.ends)
		local before = 0
		for _ in pairs(st.ends) do before = before + 1 end
		assert(before > 0)
		st.endCount = 999
		local ok = pcall(P.FindSync, 0, at(127, 12, 102), at(121, 12, 98), plain)
		local after = 0
		for _ in pairs(st.ends) do after = after + 1 end
		emit({ ok = ok, before = before, after = after, endCount = st.endCount })
	`);
	assert.equal(res.ok, true);
	assert.equal(res.endCount, res.after);
});
