'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { runAddon, tocFiles, ADDONS } = require('./helpers/lua');
const { navParts } = require('../tools/lib/nav/parts');

test('Stonefire Tavern uses the lower door both ways and keeps the counter separate', () => {
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const { emitted: [r] } = runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		before: ["stub.clientBuild = '70532'", ...parts.map(n => `stub.packs[${JSON.stringify(n)}] = {${tocFiles(n).map(p => JSON.stringify(p)).join(',')}}`)].join('\n'),
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Nav/Nav.xml'] }, 'Polestar_Nav'],
		script: `
			local p = Polestar_NavEngine
			local opts = {profile='Alliance', walkLevel=23}
			local master = {x=-4821.1,y=-1152.4,z=502.3}
			local street = {x=-4843.75,y=-881.25,z=502}
			local vendor = {x=-4842.3,y=-861,z=502}
			local guide = {x=-4840.852,y=-859.066,z=502,reach=10}
			local spawn = {x=-4840.7,y=-857.1,z=502,reach=10}
			local function walk(a,b,o)
				local line,price,_,job = p.FindSync(0,a,b,o or opts)
				if not line then return false end
				local out = {checked=job.walkChecked or false,partial=not not job.reached,yards=job.yards,price=price,line={}}
				for i,v in ipairs(line) do out.line[i] = {v.x,v.y,v.z,v.detail or false} end
				return out
			end
			local r = {enter=walk(master,vendor),leave=walk(vendor,master),street=walk(vendor,street),
				plain=walk(master,vendor,{profile='Alliance'}),guide=walk(street,guide),spawn=walk(street,spawn)}
			local prices,_,_,yards=p.FindManySync(0,street,{vendor,guide,spawn},opts,true)
			r.reverse,r.yards=prices[1] or false,yards[1] or false
			prices=p.FindManySync(0,street,{vendor,guide,spawn},opts)
			r.counterPriced=not not (prices[2] or prices[3])
			r.other=0
			for _,z in ipairs({510.25,503,501,false}) do
				local goal={x=vendor.x,y=vendor.y,z=z or nil}
				for _,ab in ipairs({{street,goal},{goal,street},{vendor,goal},{goal,vendor}}) do
					local path=walk(ab[1],ab[2])
					for _,pt in ipairs(path and path.line or {}) do
						if math.abs(pt[1]+4850.15)<.1 and math.abs(pt[2]+875.9)<.1 then r.other=r.other+1 end
					end
				end
			end
			local function dry(x,y,z,X,Y,Z) return p.FinalDrySight(0,x,y,z,X,Y,Z) or false end
			r.sight={dry(-4846.86,-865.66,501.91,-4842.3,-861,502),
				dry(-4846.86,-865.66,510.25,-4842.3,-861,502),
				dry(-4842.3,-861,502,guide.x,guide.y,502),
				dry(-4850.15,-875.9,501.91,-4849.19,-868.05,501.91)}
			Polestar.Nav.danger.Blocked=function(_,x,y,X,Y) if (y+875)*(Y+875)<=0 then return 'closed' end end
			r.closed=walk(street,vendor)
			emit(r)`,
	});
	for (const name of ['enter', 'leave', 'street', 'plain', 'guide', 'spawn']) {
		const route = r[name];
		assert.ok(route, name);
		const i = route.line.findIndex(([x,y,z,detail]) => detail && Math.hypot(x+4850.15,y+875.9)<.1 && Math.abs(z-501.91)<.2);
		assert.ok(i>0 && i<route.line.length-1, `${name} must pass the lower doorway`);
		const dy = route.line[i+1][1]-route.line[i-1][1];
		assert.equal(Math.sign(dy), (name === 'leave' || name === 'street') ? -1 : 1);
		const yards = route.line.slice(1).reduce((sum,[x,y],j) => sum + Math.hypot(x-route.line[j][0],y-route.line[j][1]),0);
		assert.ok(Math.abs(route.yards-yards)<.01, name);
	}
	for (const name of ['enter','leave','street']) assert.ok(r[name].checked && !r[name].partial, name);
	for (const name of ['guide','spawn']) {
		const route = r[name], [x,y,z] = route.line.at(-1);
		assert.ok(route.partial && !route.checked, name);
		assert.ok(y < -860.4 && Math.hypot(x+4840.7,y+857.1)<4 && Math.abs(z-502)<.2, name);
	}
	assert.equal(r.reverse, r.street.price);
	assert.equal(r.yards, r.street.yards);
	assert.equal(r.counterPriced, false);
	assert.equal(r.other, 0);
	assert.deepEqual(r.sight, [true,false,false,false]);
	assert.equal(r.closed, false);
});
