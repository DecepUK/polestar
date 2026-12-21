'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');
const { luaLiteral } = require('../tools/lib/travel/route');
const { queries, segments } = require('../tools/lib/nav/eval/world-replay');
const { encode, needed } = require('../tools/lib/nav/eval/world-grid');
const { FLAG, firstOf } = require('../tools/lib/nav/grid/format');

const from = { x: 25, y: 1, z: 8 };
const to = { x: -26, y: 1, z: 14 };
const sample = { id: 'plain', from, to, c: 1 };

test('world cases yield independent directed queries for each faction and starting height mode', () => {
	const jobs = queries([sample]);
	assert.deepEqual(
		jobs.map((q) => q.id),
		['plain:A:out:height', 'plain:A:back:height', 'plain:H:out:height', 'plain:H:back:height'],
	);
	assert.deepEqual(jobs[1].from, to);
	assert.deepEqual(jobs[1].to, from);
	const blind = queries([{ ...sample, oneWay: true }], { faction: 'Horde', blind: true });
	assert.equal(blind.length, 1);
	assert.equal(blind[0].id, 'plain:H:out:blind');
	assert.equal(blind[0].to.z, to.z);
	assert.equal(blind[0].from.z, from.z, 'retain the physical start while withholding it from the addon');
	assert.deepEqual([...needed(jobs).keys()].sort(), ['1_31_31', '1_31_32', '1_32_31', '1_32_32']);
});

test('reject ambiguous cases and invalid rates before starting a replay', () => {
	assert.throws(() => queries([sample, sample]), /duplicate/);
	assert.throws(() => queries([{ ...sample, id: 'bad\tkey' }]), /invalid/);
	assert.throws(() => queries([{ ...sample, from: { x: 0, y: 1 } }]), /coordinates/);
	assert.throws(() => queries([sample], { hz: 3 }), /rate/);
	assert.throws(() => queries([sample], { seconds: -1 }), /duration/);
	assert.throws(() => needed([{ ...sample, to: { x: 6040, y: 1, z: 12 } }]), /local/);
});

test('independent terrain checks skip rides, points without heights and stationary samples', () => {
	assert.deepEqual(
		segments('q', 1, 'route', [
			[0, 0, 0],
			[1, 0, 1],
			[1, 0, 1],
			[2, 0, 46, true],
			[2, 1, 46],
			[4, 1],
			[6, 1, 46],
		]),
		['q:route:1\t1\t0\t0\t0\t1\t0\t1', 'q:route:4\t1\t2\t0\t46\t2\t1\t46'],
	);
});

const reader = fs.readFileSync(path.join(__dirname, '../tools/lib/nav/eval/world-grid.lua'), 'utf8');
function step(script) {
	return runAddon({ addons: [], script: reader + '\n' + script }).emitted;
}

test('the surface reached by a link survives an overpass and cannot silently move onto its roof', () => {
	const count = new Uint8Array(256 ** 2);
	count.set([1, 2, 1]);
	const t = {
		n: 4,
		first: firstOf(count),
		z: [-3.5192, -3, 10, 11],
		flags: [FLAG.TERRAIN, FLAG.INDOOR, FLAG.TERRAIN, FLAG.TERRAIN],
		links: new Uint8Array(32).fill(255),
	};
	t.links[0] = 0;
	t.links[16] = 0;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-test-'));
	try {
		fs.writeFileSync(path.join(dir, '1_32_32'), encode(t));
		assert.deepEqual(
			step(
				'local path = ' +
					luaLiteral(dir) +
					'\n' +
					`
			local p = {x=-25/24,y=-25/24,z=-3.5192}
			local walk = assert(stub.worldGround(path,1,p))
			local z,_,inside = walk(p.x,-2.25)
			emit({z,inside})
			assert(walk(p.x,-3.50))
			local above,why = walk(p.x,-4.40)
			emit({not above,why})
			local wrong,reason = stub.worldGround(path,1,{x=p.x,y=p.y,z=18})
			emit({not wrong,reason})
			local missing,where = stub.worldGround(path,0,p)
			emit({not missing,where})
		`,
			),
			[
				[-3, true],
				[true, 'no link'],
				[true, 'missing start'],
				[true, 'outside sample'],
			],
		);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('a corner uses the actual crossing order, with an explicit diagonal only on a tie', () => {
	assert.deepEqual(
		step(`
		local function s(e,se,s)
			return {links=string.char(e,se,s,255,255,255,255,255)}
		end
		local east,corner = s(255,255,0),s(255,255,255)
		local function col(i,j)
			if i==1 and j==0 then return {east} end
			if i==1 and j==1 then return {corner} end
		end
		local function probe(origin,u,v)
			local dest,why=stub.worldSweep(col,origin,u,v,1.1,1.1)
			return dest==corner and "walk" or why
		end
		local start = s(0,255,255)
		emit({probe(start,.9,.8), probe(start,.8,.9), probe(start,.9,.9),
			probe(s(255,0,255),.9,.9), probe(s(3*32,255,255),.9,.8)})
	`),
		[['walk', 'no link', 'no link', 'walk', 'jump']],
	);
});

const walker = fs.readFileSync(path.join(__dirname, '../tools/lib/nav/eval/world-replay.lua'), 'utf8');

// Four map samples ten yards apart. Each movement tick crosses eight floor samples.
function zoneWalk(script) {
	return runAddon({
		addons: [],
		script: `
			local function noop() end
			local data = {packed={grid={true}},zone={true}}
			local maps = {[0]=1,[10]=2,[20]=2,[30]=2}
			local G = {State=function() return {D=data} end, locate=function() return 0,0 end, zoneAt=noop}
			local C = {
				WorldToMap=function(_,x,y) return x,y end,
				MapToWorld=function(_,u,v) return 1,u,v end,
			}
			local N = {
				danger={Table=noop,ZoneAt=function(_,x) return maps[x] end},
				travel={CurrentLeg=noop}, ClearTarget=noop, SetTarget=noop,
				GetTargetWorld=function() return 1,30,1 end,
				Sample=function() return "walking",nil,nil,10,0 end,
			}
			Polestar = {Nav=N,Compat=C,CharState=function() return {flags={}} end}
			Polestar_NavEngine = {FindSync=function() return nil,"declined" end}
			local events,places = 0,0
			stub.world = {setLevel=noop,moveTo=function() places=places+1 end}
			stub.walkMaps = {[1]=true,[2]=true}
			stub.advance = noop
			stub.fire = function() events=events+1 end
			stub.worldGround = function() return function(x) return 8+x/5 end end
			local function loadWalker(...)
				${walker}
			end
			loadWalker("Polestar_Nav",{PathGrid=G})
			local function walk(trace)
				events,places=0,0
				stub.worldWalk({id="walk",c=1,from={x=0,y=1,z=8},to={x=30,y=1,z=14},
					faction="Alliance",level=60,motion=true,hz=2,speed=20,seconds=2,trace=trace},"grid")
			end
			${script}
		`,
	}).emitted.map((r) => r.motion);
}

test('a walk into or out of a hostile town uses its streets while keeping the faction policy', () => {
	zoneWalk(`
		local town
		local P = Polestar_NavEngine
		P.HubAt = function(map,x,y,team)
			assert(map==1 and y==1 and team=="Alliance")
			if x==town then return "camp" end
		end
		local calls = 0
		P.FindSync = function(map,a,b,opts)
			calls=calls+1
			assert(opts.profile=="Alliance")
			assert((not not opts.homeHub) == (town==0 or town==30))
			return nil,"declined"
		end
		for _,x in ipairs({10,0,30,20}) do town=x; walk() end
		assert(calls==4)
	`);
});

test('world replay identifies each missing endpoint without choosing another map', () => {
	const rows = zoneWalk(`
		maps[0],maps[30]=nil,3
		data.packed.grid={}
		walk()
		data.grid,data.zone={true},nil
		maps[30]=2
		walk()
		maps[0],maps[30]=1,nil
		data.zone={true}
		walk()
		G.zoneAt=function() return 2 end
		walk()
		G.locate=noop
		walk()
		assert(events==0 and places==0)
	`);
	const start = { at: [0, 1, 8], reason: 'no grid tile' };
	const goal = { at: [30, 1, 14], reason: 'missing frame', map: 3 };
	assert.deepEqual(
		rows.map((r) => r.result),
		Array(5).fill('no zone'),
	);
	assert.deepEqual(
		rows.map((r) => r.zoneFailure),
		[
			{ start, goal },
			{ start: { ...start, reason: 'no zone tile' } },
			{ goal: { at: goal.at, reason: 'no zone id' } },
			{ goal: { at: goal.at, reason: 'zone unavailable' } },
			{ goal: { at: goal.at, reason: 'outside grid' } },
		],
	);
});

test('world replay distinguishes a missing projection from a failed round trip', () => {
	const [r] = zoneWalk(`
		C.WorldToMap=function(_,x,y) if x>0 then return x,y end end
		C.MapToWorld=function(_,u,v) return 0,u,v end
		walk()
		assert(events==0 and places==0)
	`);
	assert.deepEqual(r, {
		result: 'no zone',
		zoneFailure: {
			start: { at: [0, 1, 8], reason: 'projection failed', map: 1 },
			goal: { at: [30, 1, 14], reason: 'round trip failed', map: 2 },
		},
	});
});

test('a missing map during movement preserves the last mapped sample and does not count as a change', () => {
	const [plain, traced] = zoneWalk(`
		maps[20]=nil
		walk()
		assert(events==2 and places==2)
		walk(true)
		assert(events==2 and places==2)
	`);
	assert.equal(plain.result, 'no zone');
	assert.equal(plain.changes, 1);
	assert.equal(plain.seconds, 0.5);
	assert.equal(plain.walked, 20);
	assert.deepEqual(plain.zoneFailure, {
		last: { at: [10, 1, 10], map: 2 },
		step: { at: [20, 1, 12], reason: 'no zone id' },
		seconds: 1,
	});
	const { trace, ...withoutTrace } = traced;
	assert.deepEqual(withoutTrace, plain);
	assert.equal(trace.length, 17);
	assert.deepEqual(trace.at(-1), plain.zoneFailure.step.at);
});

test('normal movement and a blocked floor keep their own outcomes', () => {
	const [walk, blocked] = zoneWalk(`
		walk()
		assert(events==2 and places==4)
		stub.worldGround=function() return function() return nil,"no link" end end
		walk()
	`);
	assert.equal(walk.result, 'reached');
	assert.equal(walk.changes, 1);
	assert.equal(blocked.result, 'no link');
	assert.equal(walk.zoneFailure, undefined);
	assert.equal(blocked.zoneFailure, undefined);
});

test('a failed step measures the detour from the last supported position', () => {
	const [m] = zoneWalk(`
		stub.worldGround=function()
			return function(x)
				if x >= 5 then return nil,"no link" end
				return 8+x/5
			end
		end
		walk(true)
	`);
	assert.equal(m.result, 'no link');
	assert.equal(m.walked, 3.75);
	assert.deepEqual(m.trace.at(-1), [3.75, 1, 8.75]);
	assert.equal(m.left, 26.25);
	assert.equal(m.dz, 5.25);
});
