'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('#6592: walking up to the Valanaar shaman trainer overrides a route pick cached on Zephras Isle', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		before: `
local w = stub.world
w.addMap(2521, { name = "Zephras Isle", c = 2, left = 5000, right = 1000, top = 4000, bottom = 1000 })
w.race, w.raceName, w.faction, w.class, w.level = "Skyborne", "Skyborne", "Horde", "SHAMAN", 10
w.moveTo(2521, 44.2, 45.5)`,
		login: true,
		script: `
local E = Polestar.Engine
Polestar.RegisterGuide({ id = "test/zephras", title = "Zephras Isle", minLevel = 1, maxLevel = 12, steps = {
	{ goals = { { t = "goto", map = 2521, x = 44, y = 46 } } },
	{ goals = { { t = "goto", map = 2521, x = 43, y = 45 } } },
} })
E.SetGuide("test/zephras")
stub.advance(0.5)
local first = E.NearestClassTrainer(true)
stub.world.moveTo(2521, 58.31, 78.50)
local atValanaar = E.NearestClassTrainer(true)
emit({ first = first and first.npc, atValanaar = atValanaar and atValanaar.npc })`,
	}).emitted;
	assert.deepEqual(out, { first: 254082, atValanaar: 252382 });
});
