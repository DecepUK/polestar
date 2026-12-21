'use strict';
// The transport alert banner (Nav/Alerts.lua, #6696) uses each transport's
// 64 px travel glyph (travel-boat, travel-zeppelin, travel-airship,
// travel-tram) and hides the house look's night band and rim in other skins so
// the active theme's toast panel shows through with matching accent colours.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('transport alert wears each transport glyph and follows the active skin (#6696)', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar', 'Polestar_Skins'],
		script: `stub.login()
local A, T = Polestar.Nav.alerts, Polestar.Theme
T._testShowHidden = true
Polestar.Set("ui.skin", "polestar")
A.ShowBanner("Zeppelin to Orgrimmar", "Arrives in %s", 30, "zeppelin")
local b = PolestarAlert
local house = {
	tex = b.Glyph:GetTexture():match("travel%-([%w]+)$") or "",
	size = b.Glyph:GetWidth(),
	bandShown = b.House:IsShown(),
	ring = { b.Ring:GetVertexColor() },
	place = { T.Color("place") },
}
A.ShowBanner("Tram to Ironforge", "Arrives in %s", 30, "tram")
local tram = b.Glyph:GetTexture():match("travel%-([%w]+)$") or ""
A.ShowBanner("Airship to Grom'gol", "Arrives in %s", 30, "airship")
local airship = b.Glyph:GetTexture():match("travel%-([%w]+)$") or ""
Polestar.Set("ui.skin", "celestial")
stub.advance(0.1)
-- A frame keeps the look it was painted with: a registered skin's is "<skin>/<look>" (celestial/polestar).
-- The skin is the part before the slash.
local cel = {
	skin = (b.psSkin and b.psSkin.skin or ""):match("^[^/]+"),
	bandShown = b.House:IsShown(),
	ring = { b.Ring:GetVertexColor() },
	glyph = { b.Glyph:GetVertexColor() },
	accent = { T.Color("accent") },
}
Polestar.Set("ui.skin", "hearth")
stub.advance(0.1)
local hearth = {
	skin = (b.psSkin and b.psSkin.skin or ""):match("^[^/]+"),
	bandShown = b.House:IsShown(),
}
emit({ house = house, tram = tram, airship = airship, cel = cel, hearth = hearth })`,
	}).emitted;
	const sameRgb = (a, b) => a && b && [0, 1, 2].every((i) => Math.abs(a[i] - b[i]) < 0.01);
	assert.equal(out.house.tex, 'zeppelin', 'zeppelin alert shows travel-zeppelin');
	assert.equal(out.house.size, 18, 'sharp 64px glyph rendered at 18px inside the ring');
	assert.equal(out.house.bandShown, true, 'house look keeps the night band and rim');
	assert.equal(sameRgb(out.house.ring, out.house.place), true, 'house look rings transport alerts in place');
	assert.equal(out.tram, 'tram', 'tram alert shows travel-tram');
	assert.equal(out.airship, 'airship', 'airship alert shows travel-airship');
	assert.equal(out.cel.skin, 'celestial', 'transport banner paints Celestial skin');
	assert.equal(out.cel.bandShown, false, 'registered skin hides the house night band so its toast ground shows');
	assert.equal(sameRgb(out.cel.ring, out.cel.accent), true, 'registered skin colors the ring in its accent');
	assert.equal(sameRgb(out.cel.glyph, out.cel.accent), true, 'registered skin colors the glyph in its accent');
	assert.equal(out.hearth.skin, 'hearth', 'Hearth skin applies to transport banner');
	assert.equal(out.hearth.bandShown, false, 'Hearth hides the house night band');
});
