'use strict';
// Battleground targets (Alterac Valley 1459, Warsong Gulch 1460, Arathi Basin 1461,
// Darkspear Islands 2524) are entered by queueing rather than travelling to another
// continent (#6411). While the player is outside an instance, the arrow must hide
// cleanly instead of showing orphan "On another continent" text with no dial, and
// travel / waypoint bridges / SPF handoff must not route or mirror a BG target.
// Real Polestar addon, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N = stub.world, Polestar.Nav
local A = N.arrow
w.addMap(1455, { name = "Ironforge", c = 0, left = -600, right = -1400, top = -4500, bottom = -5200 })
w.addMap(1414, { name = "Durotar", c = 1, left = -3500, right = -6000, top = 2000, bottom = -500 })
w.addMap(1459, { name = "Alterac Valley", c = 30, left = 600, right = -2000, top = 1200, bottom = -2000 })
w.addMap(1460, { name = "Warsong Gulch", c = 489, left = 2000, right = 1000, top = 1600, bottom = 900 })
w.addMap(1461, { name = "Arathi Basin", c = 529, left = 1600, right = 600, top = 1400, bottom = 600 })
w.addMap(2524, { name = "Darkspear Islands", c = 2700, left = 1000, right = 0, top = 1000, bottom = 0 })
w.moveTo(1455, 50, 50, 500)
Polestar.Set("nav.navRouting", false)
${script}`,
	}).emitted[0];
}

test('battleground targets hide the arrow instead of showing "On another continent" while outdoors (#6411)', () => {
	const out = run(`
-- Open-world target on the same continent shows the arrow first.
N.SetTarget(1455, 60, 60, "Ironforge goal")
stub.advance(0.1)
local openState = N.Sample()
local openMode = A.GetMode()

-- Switching to each battleground map hides the arrow via "instance".
local bg = {}
for _, mapID in ipairs({ 1459, 1460, 1461, 2524 }) do
	N.SetTarget(mapID, 44.1, 16.3, 'Accept "Armor Scraps"')
	stub.advance(0.1)
	bg[tostring(mapID)] = {
		state = N.Sample(),
		mode = A.GetMode() or false,
		hidden = N.IsHiddenState(N.Sample()),
	}
end

-- Real open-world cross-continent targets still report "far" when travel planning is off.
Polestar.Set("nav.travel", false)
N.SetTarget(1414, 45, 50, "Durotar goal")
stub.advance(0.1)
local farState = N.Sample()
local farMode = A.GetMode()
Polestar.Set("nav.travel", true)

-- Switching back to an open-world target on the same continent restores the arrow.
N.SetTarget(1455, 55, 55, "Back in Ironforge")
stub.advance(0.1)
local restoredState = N.Sample()
local restoredMode = A.GetMode()

emit({
	openState = openState,
	openMode = openMode,
	bg = bg,
	farState = farState,
	farMode = farMode,
	restoredState = restoredState,
	restoredMode = restoredMode,
})`);

	assert.equal(out.openState, 'travel');
	assert.equal(out.openMode, 'travel');
	for (const mapID of ['1459', '1460', '1461', '2524']) {
		assert.equal(out.bg[mapID].state, 'instance', `map ${mapID} should sample as hidden instance state`);
		assert.equal(out.bg[mapID].hidden, true, `map ${mapID} should be a hidden state`);
		assert.equal(out.bg[mapID].mode, false, `map ${mapID} should hide the arrow frame`);
	}
	assert.equal(out.farState, 'far');
	assert.equal(out.farMode, 'far');
	assert.equal(out.restoredState, 'travel');
	assert.equal(out.restoredMode, 'travel');
});

test('battleground targets do not mirror TomTom waypoints or hand off to Shortest Path Forever (#6411)', () => {
	const out = run(`
local added = {}
TomTom = {
	AddWaypoint = function(_, m, x, y, opts)
		local uid = { map = m, x = x, y = y, title = opts and opts.title, from = opts and opts.from }
		added[#added + 1] = uid
		return uid
	end,
	RemoveWaypoint = function(_, uid) uid.removed = true end,
}
local origPresent = Polestar.Compat.AddOnPresent
Polestar.Compat.AddOnPresent = function(name)
	if name == "TomTom" then return true end
	return origPresent(name)
end
Polestar.Set("nav.tomtom", true)

N.SetTarget(1455, 60, 60, "Ironforge goal")
stub.advance(0.1)
local beforeCount = #added
local openUidRemovedBefore = added[1] and added[1].removed or false

N.SetTarget(1459, 44.1, 16.3, 'Accept "Armor Scraps"')
stub.advance(0.1)
local afterCount = #added
local openUidRemovedAfter = added[1] and added[1].removed or false

local spfCalls = 0
ShortestPathForever = {
	API = {
		version = 2,
		NavigateRoute = function() spfCalls = spfCalls + 1; return true end,
		Cancel = function() end,
		Active = function() return false end,
		CurrentStop = function() return nil end,
		Ended = function() return nil end,
	},
}
Polestar.Set("nav.spfHandoff", true)
stub.fire("PLAYER_ENTERING_WORLD")
N.SetTarget(1461, 46.2, 45.4, "Arathi Basin goal")
stub.advance(0.1)

emit({
	beforeCount = beforeCount,
	openUidRemovedBefore = openUidRemovedBefore,
	afterCount = afterCount,
	openUidRemovedAfter = openUidRemovedAfter,
	spfCalls = spfCalls,
})`);

	assert.equal(out.beforeCount, 1);
	assert.equal(out.openUidRemovedBefore, false);
	assert.equal(out.afterCount, 1, 'battleground target must not add a TomTom waypoint');
	assert.equal(out.openUidRemovedAfter, true, 'previous open-world TomTom waypoint must be cleared on BG target');
	assert.equal(out.spfCalls, 0, 'battleground target must not be handed off to Shortest Path Forever');
});
