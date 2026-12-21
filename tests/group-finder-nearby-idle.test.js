'use strict';
// Group Finder's "open near" look (GroupFinder/Nearby.lua) used to run every 2 s for good, with the option off by
// default. It now runs only while the finder and openNear are on, and starts or stops with every way those can
// change: the option, the finder's switch, the interface mode, a profile switched, a reset, a section put back.

const test = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script, saved) {
	return runAddon({
		stubs: ['stub_world.lua', 'stub_party.lua', 'stub_groupfinder.lua'],
		addons: ['Polestar'],
		login: true,
		saved: saved ? { Polestar: saved } : undefined,
		script: `
local GF = Polestar.GroupFinder
local N = GF.Private.Nearby
local looks = 0
local check = N.Check
N.Check = function(...) looks = looks + 1 return check(...) end
stub.advance(8)
-- looks in the next 20 s
local function watch() looks = 0 stub.advance(20) return looks end
${script}`,
	}).emitted;
}

test('with the option off (the default) nothing looks; turned on it looks every 2 s, off again it stops', () => {
	const [out] = run(`
local off = watch()
Polestar.Set("groupFinder.openNear", true)
local on = watch()
Polestar.Set("groupFinder.openNear", false)
local pending = looks
local off2 = watch()
emit({ off = off, on = on, off2 = off2 })`);
	assert.deepEqual(out, { off: 0, on: 10, off2: 0 });
});

test('the finder off stops it, on again restarts it', () => {
	const [out] = run(`
Polestar.Set("groupFinder.openNear", true)
Polestar.Set("groupFinder.enabled", false)
local off = watch()
Polestar.Set("groupFinder.enabled", true)
emit({ off = off, on = watch() })`);
	assert.deepEqual(out, { off: 0, on: 10 });
});

test('turning it on and off and on in one frame leaves one chain, not two', () => {
	const [out] = run(`
for _ = 1, 3 do
	Polestar.Set("groupFinder.openNear", true)
	Polestar.Set("groupFinder.openNear", false)
end
Polestar.Set("groupFinder.openNear", true)
emit(watch())`);
	assert.equal(out, 10);
});

test('Lite mode stops it, full mode restarts it', () => {
	const [out] = run(`
Polestar.Set("groupFinder.openNear", true)
Polestar.SetLiteMode(true)
local lite = watch()
Polestar.SetLiteMode(false)
emit({ lite = lite, full = watch() })`);
	assert.deepEqual(out, { lite: 0, full: 10 });
});

test('a reset of the section or of everything, and a profile switch, follow the setting', () => {
	const [out] = run(`
Polestar.Set("groupFinder.openNear", true)
local on = watch()
Polestar.ResetSettings("groupFinder")
local afterSection = watch()
Polestar.Set("groupFinder.openNear", true)
local again = watch()
Polestar.ResetSettings()
local afterAll = watch()
emit({ on = on, afterSection = afterSection, again = again, afterAll = afterAll })`);
	assert.deepEqual(out, { on: 10, afterSection: 0, again: 10, afterAll: 0 });
});

test('a section replaced as a whole turns it on and off', () => {
	const [out] = run(`
Polestar.Set("groupFinder", { enabled = true, openNear = true })
local on = watch()
Polestar.Set("groupFinder", { enabled = true, openNear = false })
emit({ on = on, off = watch() })`);
	assert.deepEqual(out, { on: 10, off: 0 });
});

test('a saved option on at login looks from the start', () => {
	const [out] = run(`emit({ get = Polestar.Get("groupFinder.openNear"), looks = watch() })`, 'PolestarDB = { schema = 1, migrations = { groupFinderOn = true }, settings = { groupFinder = { enabled = true, openNear = true } } }');
	assert.deepEqual(out, { get: true, looks: 10 });
});

test('the panel still opens near the objective once the option is on', () => {
	const [out] = run(`
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 48.5, 42.5)
w.accept(7, { { text = "Kobold Vermin slain: 0/10", required = 10 } }, "Kobold Camp Cleanup")
GF.Private.PolestarStepQuests = function() return { 7 } end
Polestar.Nav.GetDistance = function() return 50 end
local shownBefore = GF.Private.UI.IsShown()
Polestar.Set("groupFinder.openNear", true)
stub.advance(3)
emit({ before = shownBefore, after = GF.Private.UI.IsShown() })`);
	assert.deepEqual(out, { before: false, after: true });
});
