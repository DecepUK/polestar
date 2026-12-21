'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

for (const side of ['Horde', 'Alliance']) {
	test(`Anvil search and Nearby use friendly Blacksmithing stations for ${side} (#6205)`, () => {
		const [result] = runAddon({
			stubs: ['stub_world.lua'],
			before: `
stub.world.faction = "${side}"
stub.world.addMap(1411, { name = "Durotar", c = 1, left = 2000, right = -4000, top = 0, bottom = -4000 })
stub.world.moveTo(1411, 51.8, 40.8)
`,
			addons: ['Polestar', 'Polestar_Guides'],
			login: true,
			script: `
local N = Polestar.Nav
N.journey.Estimate = function(_, p) return p.map == 1411 and math.abs(p.x - 51.8) or 1000 end
local rows = N.goTo.Search("anvil Durotar", { estimate = function(p) return math.abs(p.x - 51.8) end })
local all = N.goTo.Search("anvil", { estimate = function(p) return N.journey.Estimate(nil, p) end })
N.nearby.Command("anvil")
local p = N.GetTarget()
local menu = false
for _, entry in ipairs(N.nearby.MenuItems()) do if entry.key == "anvil" then menu = true end end
emit({ found = #all > 0, target = p and p.x, count = #rows, map = p and p.map, menu = menu, first = rows[1] and rows[1].x })
`,
		}).emitted;
		assert.equal(result.menu, true);
		assert.equal(result.found, true);
		assert.equal(result.count, side === 'Horde' ? 2 : 0);
		if (side === 'Horde') {
			assert.equal(result.first, 51.8);
			assert.equal(result.map, 1411);
			assert.equal(result.target, result.first);
		}
	});
}
