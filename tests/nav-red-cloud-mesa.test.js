'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { runAddon, tocFiles, ADDONS } = require('./helpers/lua');
const { navParts } = require('../tools/lib/nav/parts');

test('north from Camp Narache follows the west road out of Red Cloud Mesa', () => {
	const parts = navParts(path.join(ADDONS, 'Polestar_Nav'));
	const { emitted: [line] } = runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		before: ["stub.clientBuild = '70532'", ...parts.map(n => `stub.packs[${JSON.stringify(n)}] = {${tocFiles(n).map(p => JSON.stringify(p)).join(',')}}`)].join('\n'),
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Nav/Nav.xml'] }, 'Polestar_Nav'],
		script: `
			-- Mulgore (1412), guide map frame. Keep both heights unknown as on the original walk.
			local function point(x,y) return {x=-272.917-34.25*y,y=2047.917-51.375*x} end
			local goal = point(51,33)
			local route,_,_,job = Polestar_NavEngine.FindSync(1,point(43.7,88),goal,{profile='Horde',style='balanced',walkLevel=3})
			assert(route and not job.reached and math.abs(route[#route].x-goal.x)<0.1 and math.abs(route[#route].y-goal.y)<0.1)
			local pts = {}
			for i,p in ipairs(route) do pts[i] = {p.x,p.y,p.cls or 0} end
			emit(pts)`,
	});
	assert.ok(!line.some(([x,y,cls]) => cls === 4 && Math.hypot(x+2775.5,y+212) < 30), 'drop through the palisade');
	assert.ok(line.some(([x,y]) => Math.hypot(x+2793,y-80) < 20), 'missed the western road');
});
