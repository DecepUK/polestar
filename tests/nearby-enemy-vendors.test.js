'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { loadPublicCorrections } = require('../tools/lib/data/corrections');

test('Alfred Copperworth is an Alliance vendor', () => {
	assert.equal(loadPublicCorrections().npcs[32631]?.set.faction, 'A');
});

test('sell reminders and item sellers skip neutral vendors in enemy towns per spawn (#6073)', () => {
	const rows = runAddon({
		stubs: ['stub_world.lua'],
		before: `
local w = stub.world
w.faction = "Horde"
w.addMap(1417, { name = "Arathi Highlands", c = 0, left = -866.667, right = -4466.667, top = -133.333, bottom = -2533.333 })
w.moveTo(1417, 46, 39)`,
		addons: ['Polestar'],
		login: true,
		script: `
local C, N = Polestar.Codex, Polestar.Nav.nearby
local refuge = { map = 1417, x = 46.38, y = 45.4 }
local road = { map = 1417, x = 46, y = 39 }
local c, x, y = Polestar.Compat.MapToWorld(refuge.map, refuge.x, refuge.y)
assert(Polestar.Nav.danger.NearEnemyGround(c, x, y, "Horde"))
local vendors = {
	[15124] = { name = "Targot Jinglepocket", faction = "AH", spawns = { refuge } },
	[10] = { name = "Travelling vendor", faction = "AH", spawns = { refuge, road } },
}
C.IsLoaded = function() return true end
C.WithRole = function(role) return role == "vendor" and { 15124, 10 } or {} end
C.Npc = function(id) return vendors[id] end
C.Item = function() return { sources = { { type = "vendor", npc = 15124 } } } end
local function check()
	local places = N.PlacesOn("vendor", 0)
	emit({ #places, places[1].id, places[1].y, #N.Sellers(1, 0) })
end
check()
stub.world.faction = "Alliance"
stub.fire("PLAYER_ENTERING_WORLD")
check()`,
	}).emitted;
	assert.deepEqual(rows, [[1, 10, 39, 0], [3, 15124, 45.4, 1]]);
});
