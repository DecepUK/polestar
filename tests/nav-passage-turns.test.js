'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');
const { tmpdir } = require('./helpers/tmp');
const { deflateSync } = require('node:zlib');
const { CellGrid, buildHpa, encodeMaps, packFiles } = require('../tools/lib/nav/pack');

const file = path.join(__dirname, '../addon/Polestar_Nav/Routing/Passages.lua');

// A level street. One face of the straight line is closed. Going around
// it is possible on both sides, unless the missing cells bar the way.
function turn(script) {
	const code = fs.readFileSync(file, 'utf8');
	return runAddon({
		addons: [],
		script: `
			local Grid = {tick=function() end}
			function Grid.blob(t,k,parse)
				if t[k] then return parse(t[k]) end
			end
			local function loadModule(...)
				${code}
			end
			local checkpoints=0
			loadModule("Polestar_Nav", {PathGrid=Grid,Path={Checkpoint=function() checkpoints=checkpoints+1 end}})
			local key = 512*1024+512
			local left,right=8*16+6,8*16+7
			local function page(mode,x,y)
				local left=x and y*16+x or left
				local right=left+1
				local lo,hi,walk,wall={},{},{},{}
				for k=0,255 do
					local w,r,h = 255,0,32768+16*12
					if k==left or k==right then
						local dir=k==left and 1 or 16
						if mode~="open" then w=255-dir end
						if mode=="wall" then r=dir end
					end
					if mode=="blocked" and k%16==6 then w=0; r=255 end
					lo[k+1],hi[k+1]=string.char(h%256),string.char(math.floor(h/256))
					walk[k+1],wall[k+1]=string.char(w),string.char(r)
				end
				local tail=string.char(0,0)
				if mode=="jump" then tail=string.char(left,0,1,right,0,16,2,0) end
				if mode=="one" then tail=string.char(left,0,1,1,0) end
				if mode=="truncated" then tail=string.char(100,0) end
				return {[key]=table.concat(lo)..table.concat(hi)..table.concat(walk)..table.concat(wall)..tail}
			end
			local function point(x,y) return {map=0,x=-y*25/12,y=-x*25/12,z=12} end
			local a,b,d=point(1.5,8.5),point(7.5,8.5),point(14.5,8.5)
			local function yes() return true end
			local function candidate(t,line,ok)
				return Grid.passage(t,line or {a,b,d},2,ok or yes)
			end
			${script}
		`,
	}).emitted;
}

test('a passage wall moves only the inner turn and checks both directions on both legs', () => {
	assert.deepEqual(turn(`
		local seen={}
		local function allow(p,q)
			seen[p==a and "fromA" or q==d and "toD" or p==d and "fromD" or q==a and "toA" or "bad"]=true
			return true
		end
		local x,y=candidate(page("wall"),nil,allow)
		local X,Y=candidate(page("wall"),{d,b,a})
		emit({x~=nil,x==X,y==Y,b.x==point(7.5,8.5).x,seen})
	`), [[true,true,true,true,{fromA:true,toD:true,fromD:true,toA:true}]]);
});

test('a known two-way jump can prompt a walking alternative near a wall', () => {
	assert.deepEqual(turn(`
		local x,y=candidate(page("jump"))
		emit(x~=nil and x~=b.x)
	`), [true]);
});

test('a wall or jump at the exact join between two clear lines also moves the turn', () => {
	assert.deepEqual(turn(`
		local l,m,r=point(1,7),point(7,9),point(13,7)
		for _,k in ipairs({"wall","jump","open","unknown","one"}) do
			local x,y=candidate(page(k),{l,m,r})
			local X,Y=candidate(page(k),{r,m,l})
			emit({x~=nil,x==X and y==Y})
		end
	`), [[true,true],[true,true],[false,true],[false,true],[false,true]]);
});

test('a point beyond the fixed flank only supplies a direction', () => {
	assert.deepEqual(turn(`
		local outer=point(15.5,8.5)
		outer.z=nil
		local t=page("wall")
		local x,y=Grid.passage(t,{a,b,d,outer},2,yes)
		local X,Y=Grid.passage(t,{outer,d,b,a},3,yes)
		emit(x~=nil and x==X and y==Y)
		outer.y=nil
		emit(not Grid.passage(t,{a,b,d,outer},2,yes))
		d.z=nil
		emit(not Grid.passage(t,{a,b,d},2,yes))
	`), [true,true,true]);
});

test('a passage stays clear when the player leaves the previous turn just short of its centre', () => {
	assert.deepEqual(turn(`
		local t=page("wall",5,10)
		for row=0,2 do for col=0,1 do
			local k=key+1024*row+col
			if k~=key then t[k]=page("open")[key] end
		end end
		local p,a,b,d=point(6.1,7.9),point(5,9),point(23,43),point(19,47)
		local function bothWays(path,i)
			local x,y=Grid.passage(t,path,i,yes)
			if not x then return false end
			-- At column 6 the wall spans rows 10 through 11.
			for _,yards in ipairs({0,.02,.03,.04,.05}) do
				local gap=yards*12/25/math.sqrt(2)
				local row=9-gap+(1-gap)*(-x*12/25-9+gap)/(-y*12/25-5-gap)
				if row>=10 and row<=11 then return false end
			end
			return true
		end
		emit({bothWays({p,a,b,d},3),bothWays({d,b,a,p},2)})
	`), [[true,true]]);
});

test('no change for an open step, unknown closure, one-sided jump or missing evidence', () => {
	assert.deepEqual(turn(`
		for _,k in ipairs({"open","unknown","one","truncated","blocked"}) do emit(not candidate(page(k))) end
		emit(not candidate({}))
		b.z=33
		emit(not candidate(page("wall")))
	`), [true,true,true,true,true,true,true]);
});

test('a veto on any of the four walks rules out the shortcut', () => {
	assert.deepEqual(turn(`
		for _,p in ipairs({a,d}) do
			emit(not candidate(page("wall"),nil,function(u,v) return v~=p end))
			emit(not candidate(page("wall"),nil,function(u,v) return u~=p end))
		end
	`), [true,true,true,true]);
});

test('checking several turns reuses a decoded page only within one search and shares the frame budget', () => {
	assert.deepEqual(turn(`
		local blob,reads,budget=Grid.blob,0,0
		Grid.blob=function(...) reads=reads+1; return blob(...) end
		local t=page("wall")
		local function reject() budget=budget+1; return false end
		emit(not candidate(t,nil,reject) and budget>1 and checkpoints>1)
		emit(reads)
		t[key]=page("open")[key]
		emit(not candidate(t))
		emit(reads)
	`), [true,1,true,2]);
});

// A level path meets a wall on the corner of four chunks. The lower
// two chunks can also live in the next tile, with their own cache entry.
function corner(cg, row0, height, script) {
	cg.finish();
	const { files } = packFiles({ map: 0, cg, maps: encodeMaps(cg,buildHpa(cg)), global:'PolestarPathData', gen:'-- street' });
	const dir = tmpdir('polestar-pass-');
	const maps = files.map(([name, text]) => {
		const file = path.join(dir,name);
		fs.writeFileSync(file,text);
		return file;
	});
	const pages = [];
	for (const row of [0,1]) for (const col of [0,1]) {
		const raw = Buffer.alloc(1026);
		raw.fill(192,0,256);
		raw.fill(128,256,512);
		raw.fill(255,512,768);
		if (!row) for (let y = 16-height; y < 16; y++) {
			const index = y*16+(col ? 0 : 15), mask = col ? 16 : 1;
			raw[512+index] -= mask;
			raw[768+index] = mask;
		}
		pages.push(`[${(512+row0+row)*1024+512+col}]="${deflateSync(raw).toString('base64')}"`);
	}
	return runAddon({
		stubs:['stub_encoding.lua'],
		addons:[{name:'Polestar_Nav', files:[...maps,'Routing/Costs.lua','Routing/Doorways.lua',
			'Routing/PathGrid.lua','Routing/Passages.lua','Routing/Path.lua','Routing/PathJobs.lua','API.lua']}],
		script:`
			local P=Polestar_NavEngine
			PolestarPathData[0].passages={${pages.join(',')}}
			Polestar={Nav={danger={Blocked=function() end}}}
			local function pt(i,j) return {map=0,x=-(j+${row0*16})*25/12,y=-i*25/12,z=12} end
			${script}`,
	}).emitted;
}

test('a local correction keeps the zone costs of the chosen route', () => {
	const C = 128;
	const cg = new CellGrid({ C, NX: 1, NY: 1, CX0: -1, CY0: -1 });
	const cl = cg.cluster(0);
	const cell = (x, y) => (127-(y>>1))*C+127-(x>>1);
	function join(line) {
		let last;
		for (const [x,y] of line) {
			const n = cell(x,y);
			cl.val[n] = 1;
			cl.zq[n] = 6;
			if (last !== undefined) cg.join(last,n);
			last = n;
		}
	}
	join([[7,11],[9,13],[11,15],[13,15],[15,15],[17,17],[19,17],[21,17]]);
	join([[13,15],[13,17],[15,17],[17,17]]);
	for (const y of [13,15]) join([11,13,15,17,19,21].map(x => [x,y]));
	for (const x of [11,13,15,17,19,21]) join([[x,13],[x,15]]);
	for (const x of [17,19,21]) join([[x,15],[x,17]]);
	cl.cls[cell(17,17)] = 1;
	cl.zone = new Uint16Array(256).fill(1);
	cl.zone[14*16+15] = 2;
	assert.deepEqual(corner(cg,0,2,`
		for _,risk in ipairs({1,20}) do
			local path,_,_,job=P.FindSync(0,pt(7,11),pt(21,16.05),{profile="Alliance",walkLevel=8,danger={[2]=risk}})
			assert(path and job.walkChecked)
			local p=path[3]
			emit({#path,p.covered or false,P.ZoneAt(0,p.x,p.y)})
		end`), [[3,false,1],[4,true,1]]);
});

test('a turn across a tile edge needs no previous walk in the adjacent tile', () => {
	const C = 128;
	const cg = new CellGrid({ C, NX: 2, NY: 1, CX0: -2, CY0: -1 });
	function cell(x,y) {
		const n = (255-((y+240)>>1))*C+127-(x>>1);
		const k = Math.floor(n/(C*C)), i = n%(C*C);
		const cl = cg.cluster(k);
		cl.val[i] = 1;
		cl.zq[i] = 6;
		if (x===17 && y===13) cl.cls[i] = 1;
		return n;
	}
	for (let x=5; x<=15; x+=2) {
		cg.join(cell(x,x),cell(x,x+2));
		if (x<15) {
			cg.join(cell(x,x),cell(x+2,x+2));
			cg.join(cell(x,x+2),cell(x+2,x+2));
		}
	}
	cg.join(cell(15,15),cell(17,13));
	for (let x=17; x<=27; x+=2) {
		if (x>17) cg.join(cell(x-2,13),cell(x,13));
		for (const y of [15,17]) {
			cg.join(cell(x-2,y),cell(x,y));
			cg.join(cell(x,y-2),cell(x,y));
		}
	}
	assert.deepEqual(corner(cg,15,4,`
		local opts={profile="Alliance",walkLevel=60}
		local function walk()
			local line,_,_,job=P.FindSync(0,pt(5,5),pt(27,13.95),opts)
			assert(line and job.walkChecked)
			for _,p in ipairs(line) do
				if p.covered and p.x<pt(15,16).x then emit(true) return end
			end
			emit(false)
		end
		walk()
		assert(P.FindSync(0,pt(15,17),pt(19,17),opts))
		walk()
		P.ClearCaches()
		walk()`), [true,true,true]);
});
