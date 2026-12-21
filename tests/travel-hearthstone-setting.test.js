'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('the live route and cached estimates follow the Hearthstone and class teleport settings independently', () => {
	const [out] = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `
			local N, nav = Polestar.Nav, stub.nav
			nav.faction = "Alliance"
			nav.useTravelWorld(nil, 400)
			nav.items[6948], nav.bind = 1, "Testshire Inn"
			Polestar.Compat.IsSpellKnown = function(id) return id == 556 end
			nav.place(0, 0, 1)
			local m, x, y = nav.mapPoint(-520, -690)
			local dest = { map = m, x = x, y = y }
			local function read()
				stub.runTimers()
				local route = N.GetRoute()
				local kinds = {}
				for _, leg in ipairs(route) do kinds[#kinds + 1] = leg.kind end
				return { kinds = kinds, spell = route[1].spell, estimate = N.EstimateTravel(nil, dest),
					coarse = N.EstimateTravelCoarse(dest) }
			end
			local r = { default = Polestar.Get("nav.hearth") }
			Polestar.Set("nav.teleports", false)
			N.SetTarget(m, x, y, "Innkeeper quest")
			r.hearth = read()
			Polestar.Set("nav.hearth", false)
			r.boat = read()
			Polestar.Set("nav.teleports", true)
			r.recall = read()
			Polestar.Set("nav.teleports", false)
			Polestar.Set("nav.hearth", true)
			r.restored = read()
			emit(r)`,
	}).emitted;

	assert.deepEqual(out.hearth.kinds, ['hearth', 'walk']);
	assert.deepEqual(out.boat.kinds, ['walk', 'boat', 'walk']);
	assert.deepEqual(out.recall.kinds, ['teleport', 'walk']);
	assert.equal(out.recall.spell, 556);
	assert.equal(out.default, true);
	assert.deepEqual(out.restored, out.hearth);
	for (const route of [out.hearth, out.boat, out.recall]) assert.equal(route.coarse, route.estimate);
	assert.ok(out.hearth.estimate < out.boat.estimate);
	assert.ok(out.recall.estimate < out.boat.estimate);
});
