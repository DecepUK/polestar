'use strict';
// #6404: Toggling between themes that share the same SKIN_ARROW bucket (e.g.
// WoW Forever and Blizzard, both "hearth") while standing still left the old
// dart texture (dart-forever) drawn underneath the new theme's dartEdge outline
// because applyStyle returned early on new == style and onTheme never re-tinted
// or cleared stillness.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('toggling between WoW Forever and Blizzard updates dart texture and dartEdge cleanly while standing still (#6404)', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N = stub.world, Polestar.Nav
local A = N.arrow
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 48, 42, 12)
Polestar.Set("nav.navRouting", false)
Polestar.Set("nav.arrowStyle", "skin")
Polestar.Set("ui.skin", "forever")
N.SetTarget(1429, 60, 60, "Goal A")
stub.advance(2) -- settled and standing still

local parts = A.skinParts
local function snap()
	return {
		mode = A.GetMode(),
		dartShown = parts.dart:IsShown(),
		dartTex = parts.dart:GetTexture(),
		dartAtlas = parts.dart.GetAtlas and parts.dart:GetAtlas() or nil,
		dartW = parts.dart:GetWidth(),
		edgeShown = parts.dartEdge:IsShown(),
	}
end

local forever1 = snap()
Polestar.Set("ui.skin", "blizzard")
stub.advance(0.1)
local blizzard1 = snap()
Polestar.Set("ui.skin", "forever")
stub.advance(0.1)
local forever2 = snap()
Polestar.Set("ui.skin", "classic")
stub.advance(0.1)
local classic1 = snap()
Polestar.Set("ui.skin", "hearth")
stub.advance(0.1)
local hearth1 = snap()
emit({
	forever1 = forever1,
	blizzard1 = blizzard1,
	forever2 = forever2,
	classic1 = classic1,
	hearth1 = hearth1,
})`,
	}).emitted;

	assert.equal(out.forever1.mode, 'travel');
	assert.equal(out.forever1.dartShown, true);
	assert.match(String(out.forever1.dartTex), /dart-forever/i, `WoW Forever should use dart-forever: ${JSON.stringify(out.forever1)}`);
	assert.equal(out.forever1.edgeShown, false, 'WoW Forever baked dart art hides dartEdge');

	assert.equal(out.blizzard1.dartShown, true);
	assert.equal(out.blizzard1.edgeShown, true, 'Blizzard skin shows dartEdge');
	assert.doesNotMatch(String(out.blizzard1.dartTex), /dart-forever/i, `Blizzard must not keep WoW Forever dart-forever under dartEdge: ${JSON.stringify(out.blizzard1)}`);

	assert.equal(out.forever2.edgeShown, false, 'Switching back to WoW Forever hides dartEdge');
	assert.match(String(out.forever2.dartTex), /dart-forever/i, `Switching back to WoW Forever restores dart-forever: ${JSON.stringify(out.forever2)}`);

	assert.equal(out.classic1.edgeShown, false, 'Classic baked dart art (UI-WorldMapArrow) hides dartEdge');
	assert.equal(out.classic1.dartAtlas, 'UI-WorldMapArrow', `Classic should switch to UI-WorldMapArrow atlas: ${JSON.stringify(out.classic1)}`);
	assert.ok(Math.abs(out.classic1.dartW - 59.4) < 0.1, `Classic dartScale 1.1 should size dart to 59.4: ${JSON.stringify(out.classic1)}`);

	assert.equal(out.hearth1.edgeShown, true, 'Hearth skin shows dartEdge');
	assert.doesNotMatch(String(out.hearth1.dartTex), /dart-forever/i, `Hearth must not keep dart-forever: ${JSON.stringify(out.hearth1)}`);
});
