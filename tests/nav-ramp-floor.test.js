'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// Two ground readings on a climb, with no player height between them.
// The return journey starts at the second reading.
function climb(samples, options = {}) {
	const floor = samples.map(([z, kind = 0]) => `{ ${z}, ${kind} }`).join(', ');
	const [result] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
		local W, world = Polestar.Nav.walk, stub.world
		local x, y = -4944.6, -2309
		local a, b = -4943.75, ${options.endY ?? -2297.91667}
		local rows = { ${floor} }
		local calls = 0
		Polestar.Nav.Path = {
			SurfacesAt = function(c, u, v, out)
				if u == x then out[1], out[-1] = 410, 0 return 1 end
				for i,p in ipairs(rows) do out[i], out[-i] = p[1], p[2] end
				return #rows
			end,
			Sight = function(c, u, v, z, tx, ty, tz)
				calls = calls + 1
				if c ~= 0 or u ~= x or v ~= y or z ~= 410 or tx ~= a or ty ~= b or tz ~= 416 then return false end
				return ${options.clear ?? 'true'}
			end,
		}
		Polestar.Compat.GetPlayerUnitPosition = function() end
		Polestar.Compat.IsIndoors = function() return ${!!options.inside} end
		W.Track(0, x, y)
		assert(W.Floor(0, x, y) == 410)
		stub.advance(.4)
		W.Track(0, a, b)
		emit({ W.Floor(0, a, b) or false, calls })`,
	}).emitted;
	return result;
}

test('a checked outdoor climb between readings can rise more than one step', () => {
	assert.deepEqual(climb([[417], [416]]), [416, 1]);
});

test('a blocked or unreadable slope keeps the previous floor', () => {
	assert.deepEqual(climb([[416]], { clear: 'false' }), [410, 1]);
	assert.deepEqual(climb([[416]], { clear: 'nil' }), [410, 1]);
});

test('a ridge, a second storey, water and a short step give no evidence of an outdoor climb', () => {
	for (const rows of [[[437]], [[416], [433]], [[416, 2]], [[416, 1]]]) {
		assert.deepEqual(climb(rows), [410, 0]);
	}
	assert.deepEqual(climb([[416]], { inside: true }), [410, 0]);
	assert.deepEqual(climb([[416]], { endY: -2308 }), [410, 0]);
	assert.deepEqual(climb([[413], [416]]), [413, 0]);
});
