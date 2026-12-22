'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('Lookup keeps each spawn’s own floor when ordering search spots (#5790)', () => {
	const [spots] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
Polestar.MapFrames.era[1432] = { c = 0, left = -1993.75, right = -4752.083, top = -4487.5, bottom = -6327.083 }
-- Stonesplinter Bonesnappers, quest 263. Start at the second cave spawn so
-- the search order differs from the Codex order. Leave one height unknown.
local spawns = {
	{ map = 1432, f = "e", x = 34.56, y = 91.52, z = 407.4 },
	{ map = 1432, f = "e", x = 52.5, y = 24.2 },
	{ map = 1432, f = "e", x = 35.87, y = 93.93, z = 397.5 },
}
local goal = { t = "kill", quest = 263, npc = 1164, map = 1432, f = "e", x = 35.87, y = 93.93, z = 397.5 }
Polestar.Lookup.SpawnSpots(goal, spawns)
local result = {}
for i, s in ipairs(assert(goal.spots)) do result[i] = { s.x, s.z or false } end
emit(result)
`,
	}).emitted;
	assert.deepEqual(spots, [[35.87, 397.5], [34.56, 407.4], [52.5, false]]);
});
