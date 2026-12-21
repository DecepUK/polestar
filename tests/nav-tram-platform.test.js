'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plannerLua } = require('../tools/lib/travel/route');
const { runAddon } = require('./helpers/lua');

test('a player already at the Stormwind tram gets the next train without a walk back through the door', () => {
	const [result] = runAddon({ script: plannerLua() + `
		local N = Polestar.Nav
		local tram
		for _, t in ipairs(N.GetTravelData().transports) do
			if t.kind == "tram" then tram = t end
		end
		local a = tram.a
		local function first(z, offset)
			local legs = assert(N.PlanRoute({ c=a.c, wx=a.wx+offset, wy=a.wy, z=z, map=a.map,
				faction=1, known={}, speed=7, target=tram.b, departure=function(t, side, elapsed)
					if t == tram and side == "a" then return elapsed <= 1 and 5 or 145, 74 end
				end }))
			return {legs[1].kind, legs[1].seconds}
		end
		emit({first(a.z,0), first(a.z-30,0), first(a.z,4), first(a.z,55), first(nil,0)})
	` }).emitted;
	assert.deepEqual(result[0], ['tram', 79]);
	assert.equal(result[1][0], 'walk');
	assert.deepEqual(result[2], ['tram', 79]);
	assert.equal(result[3][0], 'walk');
	assert.equal(result[4][0], 'walk', 'an unknown floor alone cannot prove boarding');
});
