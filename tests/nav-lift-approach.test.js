'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deflateSync } = require('node:zlib');
const { runAddon } = require('./helpers/lua');
const { CellGrid, buildHpa, encodeMaps, packFiles } = require('../tools/lib/nav/pack');
const { DIRS } = require('../tools/lib/nav/grid/format');
const { CLASS, HUB_HORDE } = require('../tools/lib/nav/costs');

// The upper street turns twice before a lift. Its ordinary walking
// grid sees flat ground all the way to the ramp. The lower street is
// disconnected except for the ride.
function streets(side, bend) {
	const C = 128;
	const cg = new CellGrid({ C, NX: 1, NY: 1, CX0: -1, CY0: -1 });
	const cl = cg.cluster(0);
	function walk(first, last, fixed, vertical, z, kind = CLASS.ROAD) {
		let prev;
		for (let k = first; k <= last; k += 2) {
			const i = vertical ? fixed : k,
				j = vertical ? k : fixed;
			const node = (127 - (j >> 1)) * C + 127 - (i >> 1);
			cl.val[node] = 1;
			cl.zq[node] = z / 2;
			if (z === 40) cl.cls[node] = HUB_HORDE + (side == null ? CLASS.NORMAL : kind);
			if (prev !== undefined) cg.join(prev, node);
			prev = node;
		}
	}
	// A side street provides sight from the start to the second
	// turn. The road remains cheaper in the initial search.
	if (bend) {
		const at = (i, j) => (127 - (j >> 1)) * C + 127 - (i >> 1);
		walk(5, 9, 7, false, 40, side);
		walk(7, 9, 7, true, 40, side);
		walk(7, 9, 9, true, 40, side);
		cg.join(at(7, 7), at(9, 9));
		walk(7, 9, 5, true, 40);
	} else if (side != null) {
		walk(9, 11, 9, true, 40, side);
		walk(9, 13, 11, false, 40, side);
	}
	walk(3, 13, 9, false, 40);
	walk(9, 19, 13, true, 40);
	walk(13, 37, 19, false, 40);
	walk(41, 55, 19, false, 12);
	cg.finish();
	const { files } = packFiles({ map: 0, cg, maps: encodeMaps(cg, buildHpa(cg)), global: 'PolestarPathData', gen: '-- hall' });
	return files.map(([, text]) => text).join('\n');
}

// The upper walk clips the end of a ledge. The next column to the
// side is level. Diagonal steps across either edge are closed too.
function passage(mode) {
	const pages = [];
	function level(i, j) {
		if (mode.startsWith('bend') && i === 6 && j === 8) return null;
		if (mode.startsWith('seam') && i === 10 && j === 9) return null;
		if (mode === 'corner' || mode === 'corner-gap') return i >= 12 && j === 9 ? 44 : 40;
		const raised = j === 13 || (mode === 'two' && j === 14);
		return mode !== 'open' && i >= (mode === 'wide' ? 12 : 13) && raised ? 44 : 40;
	}
	for (let row = 0; row < 2; row++) {
		const block = Buffer.alloc(1026);
		for (let k = 0; k < 256; k++) {
			const i = k % 16,
				j = (k >> 4) + row * 16;
			const z = level(i, j);
			if (z === null) continue;
			const h = 32768 + 16 * (mode === 'unknown' || mode === 'corner-gap' ? 40 : z);
			block[k] = h & 255;
			block[k + 256] = h >> 8;
			for (const [d, [u, v]] of DIRS.entries()) {
				if (mode === 'bend-torn' && i === 8 && u === -1) continue;
				if (mode === 'seam-torn' && i === 8 && u === -1) continue;
				if (mode === 'torn' && i === 12 && j === 14 && v === -1) continue;
				if (level(i + u, j) === z && level(i, j + v) === z && level(i + u, j + v) === z) block[k + 512] |= 1 << d;
			}
		}
		pages.push(`[${(512 + row) * 1024 + 512}]="${deflateSync(block).toString('base64')}"`);
	}
	return '{' + pages.join(',') + '}';
}

function ramp(z) {
	const cells = Buffer.alloc(55 * 55 * 5);
	for (let k = 1; k < 55 * 55; k++) {
		cells.writeUInt16LE(32768 + 64 * z, 5 * k);
		cells.writeUInt16LE(1512, 5 * k + 2);
		cells[5 * k + 4] = 255;
	}
	return deflateSync(cells).toString('base64');
}

function check(script, side, bend) {
	return runAddon({
		stubs: ['stub_encoding.lua'],
		before: streets(side, bend),
		addons: [
			{
				name: 'Polestar_Nav',
				files: [
					'Routing/Costs.lua',
					'Routing/Doorways.lua',
					'Routing/PathGrid.lua',
					'Routing/LiftWalk.lua',
					'Routing/Passages.lua',
					'Routing/Path.lua',
					'Routing/PathJobs.lua',
					'API.lua',
				],
			},
		],
		script: `
			local P,D=Polestar_NavEngine,PolestarPathData[0]
			local function at(i,j,z) return {map=0,x=-j*25/12,y=-i*25/12,z=z} end
			local a,b=at(3.5,9.3,40),at(55,19,12)
			local turn,join=at(13,11,40),at(13,17,40)
			local function same(x,y,p) return (x-(p.x or p.wx))^2+(y-(p.y or p.wy))^2<1e-12 end
			local function landing(i,z,side,pair)
				local p=at(i,19.5,z)
				return {kind="lift",pair=pair,liftEnd=side,wx=p.x,wy=p.y,z=z,ride=4}
			end
			local pair={landing(41.5,12,"bottom",2),landing(37.5,40,"top",1)}
			PolestarNavChokepoints={[0]=pair}
			D.packed.liftWalk={"${ramp(12)}","${ramp(40)}"}
			D.passages=${passage('ledge')}
			D.hubs={{id="hall",side="Horde",disks={{-16,-17,50}}}}
			Polestar={Nav={danger={Blocked=function() end}}}
			local function walk(faction,rev)
				local opts={profile=faction,homeHub=faction=="Alliance",walkLevel=60}
				return P.FindSync(0,rev and b or a,rev and a or b,opts)
			end
			${script}
		`,
	}).emitted;
}

test('both directions avoid a raised cell just outside the ramp without moving either landing', () => {
	assert.deepEqual(
		check(`
		for _,f in ipairs({"Horde","Alliance"}) do for _,rev in ipairs({false,true}) do
			local path,cost,_,job=walk(f,rev)
			assert(path and job.walkChecked and not job.reached, tostring(cost))
			local count,yards=0,0
			for i=2,#path do
				local p,q=path[i-1],path[i]
				yards=yards+math.sqrt((p.x-q.x)^2+(p.y-q.y)^2)
				if q.rideFrom then
					local e=pair[rev and 1 or 2]
					local other=pair[e.pair]
					assert(q.rideFrom==p and q.boarding==e and p.detail and q.detail)
					assert(same(p.x,p.y,e) and p.z==e.z,"departure")
					assert(same(q.x,q.y,other) and q.z==other.z,"arrival")
					count=count+1
				end
			end
			assert(count==1 and math.abs(yards-job.yards)<1e-6, tostring(yards).." / "..tostring(job.yards))
			assert(#job.hubs==(f=="Alliance" and 1 or 0))
			local i,step=rev and #path-2 or 3,rev and -1 or 1
			local p,q,r=path[i-step],path[i],path[i+step]
			assert(r.detail and same(r.x,r.y,join) and r.z==join.z,"ramp join")
			for _,j in ipairs({13,14}) do
				local t=(-j*25/12-q.x)/(r.x-q.x)
				local column=-(q.y+t*(r.y-q.y))*12/25
				assert(column>=12 and column<13-1e-8,"crosses the raised cell")
			end
			assert(not q.detail and p.covered and q.covered and r.covered,"unprotected turn")
			emit(true)
		end end
	`),
		[true, true, true, true],
	);
});

test('open ground, unknown closures and two different raised cells leave the original turn alone', () => {
	assert.deepEqual(
		check(`
		for _,pages in ipairs({${passage('open')},${passage('unknown')},${passage('two')},{}}) do
			D.passages=pages
			local path=assert(walk("Horde"))
			emit(same(path[3].x,path[3].y,turn) and not path[3].covered)
		end
	`),
		[true, true, true, true],
	);
});

test('a known obstruction needs a reciprocal detour in the same walking cell', () => {
	assert.deepEqual(
		check(`
		for _,pages in ipairs({${passage('torn')},${passage('wide')}}) do
			D.passages=pages
			local path,reason=walk("Horde")
			emit(not path and reason=="no safe walking route")
		end
	`),
		[true, true],
	);
});

test('the endpoint town keeps the player policy and cannot grant entry into another town', () => {
	assert.deepEqual(
		check(`
		local seen=false
		Polestar.Nav.danger.Blocked=function(map,x,y,X,Y,faction)
			assert(faction=="Alliance")
			local d=(X-turn.x)^2+(Y-turn.y)^2
			if same(x,y,join) and d>.25 and d<=10.01 then
				seen=true
				return "denied"
			end
		end
		local path,reason=walk("Alliance")
		emit(seen and not path and reason=="no safe walking route")
		Polestar.Nav.danger.Blocked=function() end
		D.hubs[2]={id="other",side="Horde",disks={{turn.x,turn.y+3.1,3}}}
		path,reason=walk("Alliance")
		emit(not path and reason=="no safe walking route")
	`),
		[true, true],
	);
});

test('a diagonal at the same raised corner also needs a verified way around', () => {
	assert.deepEqual(
		check(`
		for _,pages in ipairs({${passage('corner')},${passage('corner-gap')}}) do
			D.passages=pages
			for _,rev in ipairs({false,true}) do
				local path=assert(walk("Horde",rev))
				local i=rev and #path-2 or 3
				local p,q=path[rev and i+1 or i-1],path[i]
				local t=(-12*25/12-p.y)/(q.y-p.y)
				local row=-(p.x+t*(q.x-p.x))*12/25
				emit(row>10+1e-8 and q.covered or false)
			end
		end
	`),
		[true, true, false, false],
	);
});

test('an unusable first pin needs a checked walk from the start to the ramp', () => {
	const street = `
		a=at(5.5,9.3,40)
		local function find(pages)
			D.passages=pages
			P.ClearCaches()
			return P.FindSync(0,a,b,{profile="Horde",walkLevel=60,style="roads"})
		end
	`;
	assert.deepEqual(
		check(
			street +
				`
		local old=assert(find(D.passages))
		assert(same(old[2].x,old[2].y,at(11,9,40)) and old[4].detail)
		local path,cost,_,job=find(${passage('seam')})
		assert(path and job.walkChecked and not job.reached,tostring(cost))
		assert(same(path[1].x,path[1].y,a) and path[1].covered)
		assert(path[2].covered and not path[2].detail and path[2].y>turn.y)
		assert(path[3].detail and path[3].covered and same(path[3].x,path[3].y,join))
		local length,rides=0,0
		for i=2,#path do
			local p,q=path[i-1],path[i]
			length=length+math.sqrt((p.x-q.x)^2+(p.y-q.y)^2)
			if q.rideFrom then
				assert(q.rideFrom==p and q.boarding==pair[2])
				rides=rides+1
			end
		end
		emit(rides==1 and math.abs(job.yards-length)<1e-6)
		local missing,reason=find(${passage('seam-torn')})
		emit(not missing and reason=="no safe walking route")
		local seen=false
		Polestar.Nav.danger.Blocked=function(map,x,y,X,Y)
			local d=(x-turn.x)^2+(y-turn.y)^2
			if same(X,Y,a) and d>.25 and d<=10.01 then
				seen=true
				return "denied"
			end
		end
		local denied,why=find(${passage('seam')})
		emit(seen and not denied and why=="no safe walking route")
	`,
			CLASS.NORMAL,
		),
		[true, true, true],
	);
	assert.deepEqual(
		check(
			street +
				`
		local path,reason=find(${passage('seam')})
		emit(not path and reason=="no safe walking route")
	`,
			CLASS.GENTLE,
		),
		[true],
	);
});

test('a missing entry one turn earlier requires both walks from the start', () => {
	const street = `
		a=at(5.5,7.3,40)
		local function find(pages)
			D.passages=pages
			P.ClearCaches()
			return P.FindSync(0,a,b,{profile="Horde",walkLevel=60,style="roads"})
		end
	`;
	assert.deepEqual(
		check(
			street +
				`
		local old=assert(find(D.passages))
		assert(same(old[2].x,old[2].y,at(7,9,40)) and old[5].detail)
		local path,why,_,job=find(${passage('bend')})
		assert(path and job.walkChecked and not job.reached,tostring(why))
		assert(path[1].covered and same(path[1].x,path[1].y,a))
		assert(path[2].covered and same(path[2].x,path[2].y,at(11,9,40)))
		assert(path[3].covered and not path[3].detail and path[3].y>turn.y)
		assert(path[4].detail and same(path[4].x,path[4].y,join))
		local length=0
		for i=2,#path do
			local p,q=path[i-1],path[i]
			length=length+math.sqrt((p.x-q.x)^2+(p.y-q.y)^2)
		end
		emit(math.abs(job.yards-length)<1e-6)
		local missing,reason=find(${passage('bend-torn')})
		emit(not missing and reason=="no safe walking route")
	`,
			CLASS.NORMAL,
			true,
		),
		[true, true],
	);
	assert.deepEqual(
		check(
			street +
				`
		local path,reason=find(${passage('bend')})
		emit(not path and reason=="no safe walking route")
	`,
			CLASS.GENTLE,
			true,
		),
		[true],
	);
});

test('a hostile town at the other end of the ride does not close an approach outside town', () => {
	assert.deepEqual(
		check(`
		D.hubs[1].disks={{b.x,b.y,3}}
		for _,rev in ipairs({false,true}) do
			local path,_,_,job=walk("Alliance",rev)
			local i=path and (rev and #path-2 or 3)
			emit(path and job.walkChecked and path[i].covered and not same(path[i].x,path[i].y,turn) or false)
		end
	`),
		[true, true],
	);
});

test('a town at the endpoint keeps the same faction policy for one walk and a batch', () => {
	assert.deepEqual(
		check(`
		local opts={profile="Alliance",homeHub=true,walkLevel=60}
		for _,rev in ipairs({false,true}) do
			local path,price,_,job=walk("Alliance",rev)
			assert(path and job.walkChecked)
			local costs,_,_,yards=P.FindManySync(0,a,{b,b},opts,rev)
			emit(costs[1]==price and costs[2]==price and yards[1]==job.yards)
		end
		Polestar.Nav.danger.Blocked=function(map,x,y,X,Y,faction)
			if faction=="Alliance" then return "denied" end
		end
		local costs=P.FindManySync(0,a,{b},opts)
		emit(costs[1]==false)
	`),
		[true, true, true],
	);
});

test('walking prices in either direction require the same usable approach as the complete walk', () => {
	assert.deepEqual(
		check(`
		local opts={profile="Horde",walkLevel=60}
		for _,rev in ipairs({false,true}) do
			local path,price,_,job=walk("Horde",rev)
			local costs,_,_,yards=P.FindManySync(0,a,{b,b},opts,rev)
			assert(path and costs[1] and yards[1])
			emit(math.abs(costs[1]-price)<1e-6 and costs[1]==costs[2]
				and math.abs(yards[1]-job.yards)<1e-6 and yards[1]==yards[2])
		end
		D.passages=${passage('torn')}
		P.ClearCaches()
		for _,rev in ipairs({false,true}) do
			local costs=P.FindManySync(0,a,{b,b},opts,rev)
			emit(not costs[1] and not costs[2])
		end
	`),
		[true, true, true, true],
	);
});
