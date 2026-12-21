'use strict';
// Boosted Rest (QoL/Rest.lua) reads the Cozy Sleeping Bag's count on bag events only. BAG_UPDATE_COOLDOWN comes
// thousands of times a session; with no bag at the last look it reads nothing, and with a bag it reads the cooldown
// alone. A bag picked up or lost shows on the bag events, as before.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'QoL/QoL.xml'] }],
		script: `local w = stub.world
local BAG = 211527
local n = { count = 0, cd = 0 }
local C = Polestar.Compat
local count, cd = C.GetItemCount, C.GetItemCooldown
C.GetItemCount = function(id, ...) if id == BAG then n.count = n.count + 1 end return count(id, ...) end
local cooldown = { 0, 0 }
C.GetItemCooldown = function(id) if id == BAG then n.cd = n.cd + 1 end return cooldown[1], cooldown[2] end
local changed = {}
Polestar.On("QOL_REST_UPDATED", function(c) changed[#changed + 1] = c end)
stub.login()
local function bag() local b = Polestar.QoL.Rest.BagLeft() if b == nil then return "none" end return b end
local function zero() n.count, n.cd = 0, 0 end
${script}`,
	}).emitted;
}

test('a cooldown event with no bag at the last look reads nothing', () => {
	const [out] = run(`
zero()
for _ = 1, 10 do stub.fire("BAG_UPDATE_COOLDOWN") end
emit({ n = n, bag = bag() })`);
	assert.deepEqual(out.n, { count: 0, cd: 0 });
	assert.equal(out.bag, 'none');
});

test('a cooldown event with a bag reads the cooldown only, and a started cooldown shows', () => {
	const [out] = run(`
w.addItem(BAG)
stub.fire("BAG_UPDATE_DELAYED")
local seen = bag()
zero()
cooldown = { GetTime(), 1800 }
stub.fire("BAG_UPDATE_COOLDOWN")
local left = bag()
local reads = { count = n.count, cd = n.cd }
cooldown = { 0, 0 }
stub.fire("BAG_UPDATE_COOLDOWN")
emit({ seen = seen, reads = reads, left = left, after = bag() })`);
	assert.equal(out.seen, 0);
	assert.deepEqual(out.reads, { count: 0, cd: 1 });
	assert.ok(out.left > 1790 && out.left <= 1800);
	assert.equal(out.after, 0);
});

test('a bag with an unreadable cooldown is still a bag (ready), not no bag', () => {
	const [out] = run(`
w.addItem(BAG)
stub.fire("BAG_UPDATE_DELAYED")
C.GetItemCooldown = function() return 0, 0 end
stub.fire("BAG_UPDATE_COOLDOWN")
stub.fire("BAG_UPDATE_COOLDOWN")
emit(bag())`);
	assert.equal(out, 0);
});

test('a bag picked up or lost shows on the bag events', () => {
	const [out] = run(`
stub.fire("BAG_UPDATE_COOLDOWN")
local none = bag()
w.items[BAG] = 1
stub.fire("BAG_UPDATE_COOLDOWN")
local stale = bag()
stub.fire("BAG_UPDATE_DELAYED")
local got = bag()
w.items[BAG] = nil
stub.fire("BAG_UPDATE_DELAYED")
emit({ none = none, stale = stale, got = got, lost = bag() })`);
	assert.deepEqual(out, { none: 'none', stale: 'none', got: 0, lost: 'none' });
});

test('a bag in the bags at login is found at login', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		before: 'stub.world.addItem(211527)',
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'QoL/QoL.xml'] }],
		script: 'stub.login() emit(Polestar.QoL.Rest.BagLeft())',
	}).emitted;
	assert.equal(out, 0);
});
