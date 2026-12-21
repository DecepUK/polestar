'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deflateSync } = require('node:zlib');
const { runAddon } = require('./helpers/lua');
const { CellGrid, buildHpa, encodeMaps, packFiles } = require('../tools/lib/nav/pack');
const { CLASS, HUB_HORDE } = require('../tools/lib/nav/costs');

// A path on a shelf has no way out of the tile. The lane three cells over
// crosses the tile boundary. Both ends can find that lane when seeking an exit.
function shelf(change) {
	const C = 128;
	const cg = new CellGrid({ C, NX: 1, NY: 2, CX0: 0, CY0: 0 });
	for (let k = 0; k < 2; k++) cg.cluster(k).zone = new Uint16Array(256).fill(change === 'zone' ? 0 : 1);
	function lane(x, lo, hi) {
		for (let y = lo; y <= hi; y++) {
			const cl = cg.cluster(Math.floor(y / C));
			const local = x * C + y % C;
			const node = x * cg.GH + y;
			const middle = x === 10 && y === 15;
			cl.val[local] = middle && change === 'water' ? 2 : 1;
			cl.zq[local] = 10;
			if (x === 13 && change === 'costly') cl.cls[local] = CLASS.STEEP;
			if (middle && change === 'hill') cl.cls[local] = CLASS.STEEP;
			if (middle && change === 'ridge') cl.zq[local] += 3;
			if (middle && change === 'town') cl.cls[local] = HUB_HORDE;
			if (middle && change === 'room') cl.cls[local] = CLASS.INDOOR;
			if (y !== lo && !(middle && change === 'gap')) cg.join(node - 1, node);
		}
	}
	if (change === 'one-way') {
		let previous;
		for (let y = 10; y <= 20; y++) {
			const n = cg.addFloor(10 * cg.GH + y, 1, 20);
			if (y === 15) cg.pairs.push(previous, n);
			else if (previous !== undefined) cg.join(previous, n);
			previous = n;
		}
		cg.cluster(0).floorEnd = 11;
		cg.cluster(1).floorStart = cg.cluster(1).floorEnd = 11;
	} else if (change === 'stair') {
		// Wind around the column at (10,12), then cross twelve yards
		// above the outgoing steps. Each leg is at least two cells long.
		const cl = cg.cluster(0);
		let x = 10, y = 12, step = 0, prev;
		function add() {
			const index = x*C+y;
			const node = x*cg.GH+y;
			const z = 20 + 2*Math.floor(step++ / 2);
			const point = cl.val[index] ? cg.addFloor(node, 1, z, CLASS.INDOOR) : node;
			if (point === node) {
				cl.val[index] = 1;
				cl.zq[index] = z/2;
				cl.cls[index] = CLASS.INDOOR;
			}
			if (prev !== undefined) cg.join(prev, point);
			prev = point;
		}
		add();
		for (const [dx, dy, len] of [[1,0,2], [0,1,2], [-1,0,4], [0,-1,2], [1,0,2], [1,-1,2]]) {
			for (let i = 0; i < len; i++) { x += dx; y += dy; add(); }
		}
		cl.floorEnd = 1;
		cg.cluster(1).floorStart = cg.cluster(1).floorEnd = 1;
	} else if (change === 'turn' || change === 'wet turn' || change === 'shore goal' || change === 'near shore' || change === 'city turn') {
		lane(10, 10, 15);
		for (let x = 0; x < 10; x++) {
			lane(x, 15, 15);
			cg.join(x * cg.GH + 15, (x + 1) * cg.GH + 15);
		}
		if (change === 'wet turn') cg.cluster(0).val[8*C+15] = 2;
		if (change === 'shore goal') cg.cluster(0).val[15] = 2;
		if (change === 'near shore') cg.cluster(0).val[7*C+15] = 2;
		if (change === 'city turn') cg.cluster(0).cls.fill(CLASS.CITY);
	} else if (change === 'bend' || change === 'slot') {
		lane(10, 10, 15);
		lane(11, 15, change === 'slot' ? 130 : 20);
		cg.join(10 * cg.GH + 15, 11 * cg.GH + 15);
	} else lane(10, 10, 20);
	if (!['turn', 'wet turn', 'shore goal', 'near shore', 'city turn', 'slot'].includes(change)) lane(change === 'stair' ? 24 : 13, 6, 130);
	if (change === 'nearby') {
		for (let y = 6; y < 12; y++) {
			cg.cluster(0).val[13*C+y] = 0;
			cg.cluster(0).mask[13*C+y] = 0;
		}
		lane(12, 10, 12);
		cg.join(12*cg.GH+12, 13*cg.GH+12);
	}
	if (change === 'road' || change === 'nearby') {
		lane(9, 10, 20);
		for (let y = 10; y <= 20; y++) cg.cluster(0).cls[9*C+y] = CLASS.ROAD;
		for (const y of [10, 20]) {
			cg.join(9*cg.GH+y, 10*cg.GH+y);
			cg.cluster(0).cls[10*C+y] = CLASS.ROAD;
		}
	}
	if (change === 'decks') {
		for (let y = 16; y <= 20; y++) cg.cluster(0).zq[10*C+y] = 11;
	}
	if (change === 'lip') {
		for (let y = 11; y <= 20; y++) cg.cluster(0).zq[10*C+y] = 12;
	}
	if (change === 'hump') {
		for (let y = 14; y <= 16; y++) cg.cluster(0).zq[10*C+y] = 11;
	}
	if (change === 'gentle') cg.cluster(0).cls[10*C+15] = CLASS.GENTLE;
	if (change === 'floors') {
		cg.addFloor(10 * cg.GH + 10, 1, 22);
		cg.cluster(0).floorEnd = 1;
		cg.cluster(1).floorStart = cg.cluster(1).floorEnd = 1;
	}
	cg.finish();
	const { files } = packFiles({ map: 0, cg, maps: encodeMaps(cg, buildHpa(cg)), global: 'PolestarPathData', gen: '-- Test shelf' });
	return files.map(([, text]) => text).join('\n');
}

function walk(change, script) {
	return runAddon({
		stubs: ['stub_encoding.lua'],
		before: shelf(change),
		addons: [{ name: 'Polestar_Nav', files: ['Routing/Costs.lua', 'Routing/Doorways.lua',
			'Routing/PathGrid.lua', 'Routing/LiftWalk.lua', 'Routing/Path.lua', 'Routing/PathJobs.lua', 'API.lua'] }],
		script: `
			local P, data = Polestar_NavEngine, PolestarPathData[0]
			local cell = 1600 / 3 / data.cells
			local function at(x, y, z) return { x=(x+.5)*cell, y=(y+.5)*cell, z=z } end
			local a, b, mid = at(10,10,20), at(10,20,20), at(10,15,20)
			local opts = { profile="Alliance", walkLevel=60 }
			local policy
			Polestar = {Nav={danger={Blocked=function(...) if policy then return policy(...) end end}}}
			data.obstructionBounds = {}
			local function answer(p, q)
				local points, cost, _, job = P.FindSync(0, p, q, opts)
				if not points or job.reached or not job.walkChecked then return false end
				assert(points[1].x==p.x and points[1].y==p.y and points[1].z==p.z)
				assert(points[#points].x==q.x and points[#points].y==q.y and points[#points].z==q.z)
				assert(points.wet==0 and #points==2 and math.abs(job.yards-10*cell)<.001)
				return cost
			end
		` + script,
	}).emitted[0];
}

test('only a finished dry approach holds the bend at the edge of the map', () => {
	// A target one cell beyond this map can reach the same corner and
	// stop at exactly the same point. It is still a partial approach.
	const check = `
		local function follow(x)
			local goal = at(x,15,20)
			goal.reach = 10
			local path, _, _, job = P.FindSync(0,a,goal,opts)
			assert(path and #path > 2 and math.abs(path[#path].x - cell/2) < .001)
			local turn = false
			for i = 2,#path - 1 do turn = turn or path[i].terrainTurn or false end
			return { job.walkChecked or false, job.reached and true or false, turn }
		end
		emit({follow(0),follow(-1),follow(0)})
	`;
	const exact = [true, false, true], partial = [false, true, false];
	assert.deepEqual(walk('turn', check), [exact, partial, exact]);
	const wet = [true, false, false];
	// With no retained dry point near the shore, the last long
	// segment gives no evidence of where the water begins.
	assert.deepEqual(walk('shore goal', check), [wet, partial, wet]);
	assert.deepEqual(walk('wet turn', check), [wet, partial, wet]);
});

test('leave the last dry turn free near the water and when walking on water', () => {
	const check = (goal, water) => `
		opts.waterWalking = ${water}
		local path, _, _, job = P.FindSync(0,a,at(${goal},15,20),opts)
		assert(path and job.walkChecked and not job.reached and path.wet > 0 and #path > 2)
		for _,p in ipairs(path) do assert(not p.terrainTurn) end
		emit(true)
	`;
	assert.equal(walk('near shore', check(7, false)), true);
	assert.equal(walk('shore goal', check(0, true)), true);
});

test('a level city aisle stays open under the outdoor turn rule', () => {
	assert.deepEqual(walk('city turn', `
		local path, _, _, job = P.FindSync(0,a,at(0,15,20),opts)
		assert(path and job.walkChecked and #path > 2)
		emit({path[2].terrainTurn or false})
	`), [false]);
});

test('an off-centre walk must cross the opening even if the cell centres line up', () => {
	// The lanes connect only at y=15. Shifting the start toward the
	// other lane makes a direct line cross the wall several cells early.
	assert.deepEqual(walk('slot', `
		local function bends(x,rev)
			local p,q = at(x,10,20),at(11,20,20)
			if rev then p,q=q,p end
			local path, _, _, job = P.FindSync(0,p,q,opts)
			assert(path and job.walkChecked and not job.reached)
			for i=2,#path do
				local u,v = path[i-1],path[i]
				local t = (11*cell-u.x)/(v.x-u.x)
				if t>=0 and t<=1 then
					local y = u.y + t*(v.y-u.y)
					assert(math.abs(y-mid.y)<=cell/2+.001)
					return #path > 2
				end
			end
			error("walk never reached the other lane")
		end
		emit({bends(10),bends(10.35),bends(10.35,true),bends(10,true)})
	`), [false, true, true, false]);
});

test('a winding stair crosses above itself without holding outdoor turns on either floor', () => {
	assert.deepEqual(walk('stair', `
		local path, _, _, job = P.FindSync(0,at(10,12,20),at(12,10,34),opts)
		assert(path and job.walkChecked and not job.reached and path.wet == 0)
		local first, last, turns = nil, nil, 0
		for i, p in ipairs(path) do
			if math.abs(p.x/cell-10.5)<.001 and math.abs(p.y/cell-12.5)<.001 then
				first = first or i
				last = i
			end
			if p.terrainTurn then turns = turns + 1 end
		end
		assert(first and last-first >= 5 and path[last].z-path[first].z == 12)
		emit({turns})
	`), [0]);
});

test('a checked walk inside a shelf can stay there when both ends find an exit elsewhere', () => {
	const result = walk('', `
		local forward, back = answer(a,b), answer(b,a)
		local cost, _, _, yards = P.FindManySync(0,a,{b},opts)
		local reverse = P.FindManySync(0,a,{b},opts,true)
		emit({forward, back, cost[1] or false, reverse[1] or false, yards[1] or false})
	`);
	for (const value of result) assert.ok(typeof value === 'number' && Math.abs(value - 10 * 1600 / 3 / 128) < .001, JSON.stringify(result));
});

test('a connected lane keeps its ordinary checked walk', () => {
	const cost = walk('', 'emit(answer(at(13,10,20), at(13,20,20)))');
	assert.ok(Math.abs(cost - 10 * 1600 / 3 / 128) < .001);
});

for (const name of ['gap', 'zone', 'water', 'town', 'room', 'hill', 'ridge']) {
	test('the shelf retry declines the altered path with ' + name, () => {
		assert.deepEqual(walk(name, 'emit({answer(a,b),answer(b,a)})'), [false, false]);
	});
}

test('the retry needs an unambiguous floor in the requested cell', () => {
	assert.deepEqual(walk('floors', `
		emit({answer(at(10,10,21),b), answer(at(10,10,24),b), answer(at(11,10,20),b)})
	`), [false, false, false]);
});

test('the shelf cannot bypass policy, solid faces or missing collision data', () => {
	const result = walk('', `
		policy = function(map,x,y,X,Y,profile)
			if profile=="Alliance" and (y-mid.y)*(Y-mid.y)<=0 and (x+X)/2 < 12*cell then return "closed" end
		end
		local denied = answer(a,b)
		policy = nil
		data.solidSamples = {[0]={mid.x,mid.y,21}}
		local solid = answer(a,b)
		data.solidSamples, data.obstructionBounds = nil, nil
		emit({denied, solid, answer(a,b)})
	`);
	assert.deepEqual(result, [false, false, false]);
});

test('a friendly lane can be walked even when the other faction cannot use the retry', () => {
	const [blocked, permitted] = walk('town', `
		local blocked = answer(a,b)
		opts.profile = "Horde"
		emit({blocked, answer(a,b)})
	`);
	assert.equal(blocked, false);
	assert.ok(permitted > 0);
});

test('a wall halfway along a shelf blocks both walks and both prices', () => {
	const page = Buffer.alloc(32);
	page.writeInt32LE(20 * 64);
	for (const [i, y] of [62.5, 63].entries()) {
		const origin = 200 / 3;
		[41-origin, y-origin, 46-origin, y-origin, 0, 4, 1].forEach((value,j) =>
			page.writeInt16LE(Math.round(64*value), 4+14*i+2*j));
	}
	assert.deepEqual(walk('', `
		data.solidColumns = {[510*1024+510]="${deflateSync(page).toString('base64')}"}
		assert(not P.FinalBodyBlocked(0,a.x,a.y,20,b.x,b.y,8,20))
		assert(not P.FinalBodyBlocked(0,b.x,b.y,20,a.x,a.y,8,20))
		assert(P.FinalBodyBlocked(0,a.x,60,20,b.x,66,8,20))
		local f = P.FindManySync(0,a,{b},opts)
		local r = P.FindManySync(0,a,{b},opts,true)
		emit({answer(a,b),answer(b,a),f[1] or false,r[1] or false})
	`), [false, false, false, false]);
});

function deckPages() {
	// Parallel narrow decks two yards apart. Each continues on its own level.
	const columns = new Map(), index = i => 16384 - 4*(i+.5);
	const row = index(10);
	for (let col = index(20); col <= index(10); col++) {
		const key = (row >> 5)*1024 + (col >> 5);
		if (!columns.has(key)) columns.set(key, []);
		for (let level = 0; level < 2; level++) {
			const span = Buffer.alloc(11);
			span.writeUInt16LE(((row%32)*32+col%32)*32+level);
			span.writeIntLE(64*(20+2*level), 2, 3);
			if (col < index(10)) span[7] = level+1;
			if (col > index(20)) span[9] = level+1;
			columns.get(key).push(span);
		}
	}
	return [...columns].map(([key, spans]) =>
		`[${key}]="${deflateSync(Buffer.concat(spans)).toString('base64')}"`).join(',');
}

test('a longer shelf cannot transfer between disconnected decks', () => {
	assert.deepEqual(walk('decks', `
		stub.clientBuild = "70532"
		data.localWalk, data.astraSurfaces = {}, {${deckPages()}}
		b.z = 22
		assert(P.OnSeparateLocalFloors(0,mid.x,mid.y,20,b.x,at(10,18).y,22))
		local f = P.FindManySync(0,a,{b},opts)
		local r = P.FindManySync(0,a,{b},opts,true)
		emit({answer(a,b),answer(b,a),f[1] or false,r[1] or false})
	`), [false, false, false, false]);
});

test('a second floor check gets a complete answer while the first one reads the decks', () => {
	assert.deepEqual(walk('decks', `
		stub.clientBuild = "70532"
		local pages, nested, seen = {${deckPages()}}
		local function check()
			return P.OnSeparateLocalFloors(0,mid.x,mid.y,20,b.x,at(10,16).y,22)
		end
		data.localWalk = {}
		data.astraSurfaces = setmetatable({}, {__index = function(t,k)
			if type(k) == "number" and not seen then seen = true; nested = check() end
			return pages[k]
		end})
		emit({check(),nested,check()})
	`), [true, true, true]);
});

test('two positions on either side of a cell edge must have enough room for the climb', () => {
	assert.deepEqual(walk('lip', `
		local p,q = at(10,10,20),at(10,11,24)
		p.y,q.y = 11*cell-.05,11*cell+.05
		local result = {}
		for _,height in ipairs({20,19}) do
			p.z,q.z = height,44-height
			for _,pair in ipairs({{p,q},{q,p}}) do
				local x,y = pair[1],pair[2]
				local line,_,_,job = P.FindSync(0,x,y,opts)
				local costs = P.FindManySync(0,x,{y},opts)
				result[#result+1] = line and job.walkChecked and not job.reached or false
				result[#result+1] = costs[1] or false
			end
		end
		emit(result)
	`), Array(8).fill(false));
});

test('identical coordinates on another map or a rescue request need their own price', () => {
	assert.deepEqual(walk('', `
		local wrong, rescued = at(10,20,20), at(10,20,20)
		wrong.map,rescued.rescue = 1,true
		local result = {}
		for _,rev in ipairs({false,true}) do
			for _,targets in ipairs({{b,wrong,rescued},{wrong,rescued,b}}) do
				P.ClearCaches()
				local costs = P.FindManySync(0,a,targets,opts,rev)
				for k=1,3 do result[#result+1] = not not costs[k] end
			end
		end
		emit(result)
	`), [true,false,false,false,false,true, true,false,false,false,false,true]);
});

for (const [scenario, before, after] of [
	['road', 'opts.style="roads"', 'opts.style="fastest"'],
	['danger', 'opts.danger={[1]=20}', 'opts.danger=nil'],
]) {
	test(`a shelf refusal under one ${scenario} setting leaves the next batch free to walk`, () => {
		assert.deepEqual(walk(scenario, `
			${before}
			local first = P.FindManySync(0,a,{at(10,11,20),b},opts)
			assert(first[1] and not first[2])
			${after}
			local expected = answer(a,b)
			local nextBatch = P.FindManySync(0,a,{b},opts)
			emit({expected ~= false, nextBatch[1] == expected})
		`), [true,true]);
	});
}

test('the last step of a local walk counts toward its cost limit', () => {
	assert.deepEqual(walk('', `
		opts.danger = {[1]=20}
		local function fits(y)
			local p, _, _, job = P.FindSync(0,a,at(10,y,20),opts)
			return p and job.walkChecked or false
		end
		emit({fits(11),fits(12),fits(13)})
	`), [true,false,false]);
});

test('a late local retry must leave room to return a useful approach', () => {
	assert.deepEqual(walk('nearby', `
		opts.style,b.reach = "roads",10
		local t,queue,result = 0,{}
		P.clock = function() t=t+3; return t end
		P.after = function(cb) queue[#queue+1]=cb end
		P.jobBudget = 360
		P.Find(0,a,b,function(line,cost,job)
			result = {line and #line or 0,not not job.reached,not not job.walkChecked}
		end,opts)
		while #queue>0 do table.remove(queue,1)() end
		emit(result)
	`), [2,true,false]);
});

test('a hostile town on the line still prevents pricing when the cell mask misses it', () => {
	assert.deepEqual(walk('', `
		data.hubs = {{id="test", name="Test", side="Horde", disks={{mid.x,mid.y,1}}}}
		opts.homeHub = true
		local blocked = answer(a,b)
		opts.homeHub = nil
		local cost = P.FindManySync(0,a,{b},opts)
		emit({blocked, cost[1] or false})
	`), [false, false]);
});

test('the direction of travel cannot hide a reverse policy veto', () => {
	assert.equal(walk('', `
		policy = function(map,x,y,X,Y) if y>mid.y and Y<mid.y and x<12*cell then return "closed" end end
		emit(answer(a,b))
	`), false);
});

test('the exact line can miss the shelf even when its cell centres can see each other', () => {
	assert.deepEqual(walk('bend', `
		local p, q = at(10.45,10,20), at(11.45,20,20)
		local cost = answer(p,q)
		local center = at(11,20,20)
		emit({P.Sight(0,a.x,a.y,a.z,center.x,center.y,center.z,"Alliance"),cost})
	`), [true, false]);
});

test('an occupied body volume vetoes a dry straight walk', () => {
	const bounds = Buffer.alloc(24);
	[43, 64, 20, 45, 65, 22].forEach((value, i) => bounds.writeInt32LE(value * 1000, i * 4));
	const compressed = deflateSync(bounds).toString('base64');
	assert.equal(walk('', `
		data.obstructionBounds[256*512+256] = "${compressed}"
		emit(answer(a,b))
	`), false);
});

test('a short rise in the middle must still leave room to pass under a solid face', () => {
	const bounds = Buffer.alloc(24);
	[43, 64, 22.5, 45, 65, 24].forEach((value, i) => bounds.writeInt32LE(value * 1000, i * 4));
	const compressed = deflateSync(bounds).toString('base64');
	assert.deepEqual(walk('hump', `
		local results = {}
		local function both()
			P.ClearCaches()
			results[#results+1] = not not answer(a,b)
			results[#results+1] = not not answer(b,a)
			local costs = P.FindManySync(0,a,{b},opts)
			results[#results+1] = not not costs[1]
		end
		both()
		data.solidSamples = {[0]={mid.x,mid.y,23}}
		both()
		data.solidSamples = nil
		data.obstructionBounds[256*512+256] = "${compressed}"
		both()
		emit(results)
	`), [true,true,true, false,false,false, false,false,false]);
});

test('a parallel one-way drop cannot discount a level walk', () => {
	const prices = walk('gentle', `
		-- One 8.5 yard arc from row 10 column 14 to column 16.
		data.arc = {[1]="BuoBEiB"}
		local p,q = at(10,14,20),at(10,16,20)
		local f = P.FindManySync(0,p,{q},opts)
		local r = P.FindManySync(0,p,{q},opts,true)
		emit({f[1],r[1]})
	`);
	assert.ok(prices[1] > 9);
	assert.equal(prices[0], prices[1]);
});

test('a known zone keeps its cost multiplier for the whole walk', () => {
	const result = walk('', `
		opts.danger = {[1]=2}
		local cost = answer(a,b)
		local prices = P.FindManySync(0,a,{b},opts)
		emit({cost,prices[1] or false})
	`);
	for (const value of result) assert.ok(Math.abs(value - 20 * 1600 / 3 / 128) < .001, JSON.stringify(result));
});

test('neither endpoint may borrow a height from the other lane', () => {
	assert.deepEqual(walk('', `
		emit({answer(at(10,10),b), answer(a,at(10,20)), answer(at(10,10),at(10,20))})
	`), [false, false, false]);
});

test('a one-way step between floors cannot certify the shelf', () => {
	assert.deepEqual(walk('one-way', `
		local cost = answer(a,b)
		local function sight(p,q) return P.Sight(0,p.x,p.y,p.z,q.x,q.y,q.z,"Alliance") end
		emit({sight(a,b), sight(b,a), cost})
	`), [true, false, false]);
});

test('independent evidence of another level vetoes the local walk', () => {
	assert.deepEqual(walk('', `
		P.OnSeparateLocalFloors = function() return true end
		local separate = answer(a,b)
		P.OnSeparateLocalFloors = function() return false end
		P.ContradictsPointFloor = function() return true end
		local floor = answer(a,b)
		P.ContradictsPointFloor = function() return false end
		P.FinalBodyBlocked = function() return true end
		emit({separate, floor, answer(a,b)})
	`), [false, false, false]);
});

test('sliced walk and cost jobs keep their own search trees', () => {
	const [length, checked, price, priced] = walk('', `
		local out, t = {}, 0
		P.clock = function() t=t+.3; return t end
		P.Find(0,a,b,function(line,c,j) out[1]=line and #line or false; out[2]=j.walkChecked or false end,opts)
		P.FindCost(0,b,a,function(p,_,j) out[3]=p or false; out[4]=j.walkChecked or false end,opts)
		for i=1,500 do
			if out[1]~=nil and out[3]~=nil then break end
			stub.advance(.05)
		end
		emit(out)
	`);
	assert.deepEqual([length, checked, priced], [2, true, true]);
	assert.ok(Math.abs(price - 10 * 1600 / 3 / 128) < .001);
});

test('the live walk, both probes and the reverse price keep the requested floor with reach', () => {
	function ask(change) {
		return runAddon({
			stubs: ['stub_world.lua', 'stub_encoding.lua'],
			before: shelf(change) + `
				stub.clientBuild="70532"
				stub.world.faction="Alliance"
				stub.world.addMap(42,{name="Shelf", c=0, left=100, right=0, top=100, bottom=0})
				stub.world.moveTo(42,56.25,56.25,20)
			`,
			addons: ['Polestar', { name: 'Polestar_Nav', files: ['Routing/Costs.lua', 'Routing/Doorways.lua',
				'Routing/PathGrid.lua', 'Routing/LiftWalk.lua', 'Routing/Path.lua', 'Routing/PathJobs.lua', 'API.lua'] }],
			login: true,
			script: `
				local N, P = Polestar.Nav, Polestar_NavEngine
				PolestarPathData[0].obstructionBounds = {}
				N.Path = P
				stub.world.setLevel(60)
				local W, cell = N.walk, 1600 / 3 / PolestarPathData[0].cells
				local x,y,g = 10.5*cell,10.5*cell,20.5*cell
				local function wait()
					for i=1,200 do stub.advance(.05); if not P.Busy() then return end end
					error("pending walk")
				end
				local find, count = P.Find, 0
				P.Find = function(map, a, b, cb, opts)
					if a.z==20 and b.z==20 and b.reach==10 then count=count+1 end
					return find(map,a,b,cb,opts)
				end
				-- A transfer can end near the goal when the player starts farther away.
				W.Measure(0,x,g,false,{{wx=x,wy=y,z=20,chosen=true}},20)
				wait()
				local lookup = W.Measured(0,x,g,false,20)
				local out = {lookup and lookup(0,x,y,false,20) or false}
				for i=1,2 do
					W.Probe(0,x,y,x,g,20,function(d,sx,sy,pts)
						out[i+1] = pts and #pts==2 and sx==x and sy==y and pts[2].y==g and pts[2].z==20 and d or false
					end,nil,nil,i==2)
					wait()
				end
				for i=1,2 do
					W.Clear()
					local function aim() return W.Aim(0,x,y,0,x,g,false,20,nil,i==2 or nil) end
					aim()
					wait()
					local c,ax,ay,left = aim()
					out[i+3] = c==0 and ax==x and ay==g and (i==1 or W.CheckedAt(0,x,g,20)) and left or false
				end
				assert(count==4)
				emit(out)
			`,
		}).emitted[0];
	}
	assert.deepEqual(ask('gap'), [false, false, false, false, false]);
	const result = ask('');
	assert.equal(result.length, 5);
	for (const value of result) assert.ok(Math.abs(value - 10 * 1600 / 3 / 128) < .001, JSON.stringify(result));
});

test('a local walk above a batch ceiling keeps its lower bound without pricing the target', () => {
	const [cost, omitted, floor, full] = walk('costly', `
		mid.bound = true
		a.reach = 10
		local prices, _, _, _, floors = P.FindManySync(0,a,{mid,b},opts,true)
		P.manyCeiling = false
		local all = P.FindManySync(0,a,{mid,b},opts,true)
		emit({prices[1] or false,prices[2]==nil,floors and floors[2] or false,all[2] or false})
	`);
	assert.equal(omitted, true);
	assert.ok(cost > 0 && floor > cost && floor <= full);
});

test('a batch paused inside a local search can resume without changing the price', () => {
	const result = walk('', `
		local first=at(10,13,20)
		first.first=true
		P.manyCap, P.manyShare, P.manyShareMin = 1600, 0, 190
		local resumed=P.FindManySync(0,a,{first,mid,b},opts)
		P.manyShareMin=1600
		local full=P.FindManySync(0,a,{first,mid,b},opts)
		P.manyCap=1
		local capped=P.FindManySync(0,a,{first,mid,b},opts)
		emit({resumed,full,capped[1] or false,capped[2]==nil,capped[3]==nil})
	`);
	const [resumed, full, first, wait, last] = result;
	assert.deepEqual(resumed, full);
	assert.equal(full.length, 3);
	assert.ok(full[0] > 0 && full[1] > full[0] && full[2] > full[1]);
	assert.deepEqual([first, wait, last], [full[0], true, true]);
});
