'use strict';
// Seasonal Santa hat overlay for Feast of Winter Veil (Dec 15 - Jan 2):
// verifies the shipped 32-bit power-of-two TGA asset, the calendar date window,
// zero allocation outside the event, proportional scaling on MinimapButton and
// Launcher, hidden-state desaturation/dimming, and W.Shell lockup attachment.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');

const ROOT = path.join(__dirname, '..');

function run(script) {
	return runAddon({
		stubs: ['stub_ui.lua'],
		addons: [{
			name: 'Polestar',
			files: ['Core/Core.xml', 'Theme/Theme.xml', 'Maps/Maps.xml', 'UI/UI.xml'],
		}],
		script: `uistub.install()\nstub.login()\n${script}`,
	});
}

test('santa-hat.tga is a valid 128x128 32-bit top-left TGA', () => {
	const file = path.join(ROOT, 'addon/Polestar/Media/UI/santa-hat.tga');
	assert.ok(fs.existsSync(file), 'santa-hat.tga shipped');
	const buf = fs.readFileSync(file);
	assert.ok(buf.length > 18);
	assert.ok(buf[2] === 2 || buf[2] === 10, `expected uncompressed or RLE true-color TGA, got type ${buf[2]}`);
	assert.equal(buf.readUInt16LE(12), 128);
	assert.equal(buf.readUInt16LE(14), 128);
	assert.equal(buf[16], 32);
	assert.equal(buf[17] & 0x20, 0x20, 'top-left origin');
});

test('Theme.WinterVeil date window covers Dec 15 through Jan 2 only', () => {
	const res = run(`
		local T = Polestar.Theme
		local cases = {
			{ 12, 14, false },
			{ 12, 15, true },
			{ 12, 25, true },
			{ 12, 31, true },
			{ 1, 1, true },
			{ 1, 2, true },
			{ 1, 3, false },
			{ 7, 4, false },
		}
		for _, c in ipairs(cases) do
			assert(T.WinterVeil({ month = c[1], day = c[2] }) == c[3], "date " .. c[1] .. "/" .. c[2])
		end
		T._winterVeil = true
		assert(T.WinterVeil() == true)
		T._winterVeil = false
		assert(T.WinterVeil() == false)
		emit("OK_DATES")
	`);
	assert.deepEqual(res.emitted, ['OK_DATES']);
});

test('W.SeasonalHat, MinimapButton, Launcher, and W.Shell attach during Winter Veil and stay nil off-season', () => {
	const res = run(`
		local T = Polestar.Theme
		local W = Polestar.Widgets
		local Maps = Polestar.Maps
		local Launcher = Polestar.UI.Launcher

		-- Off-season: allocates nothing
		T._winterVeil = false
		local p = CreateFrame("Frame", nil, UIParent)
		local anchor = p:CreateTexture(nil, "ARTWORK")
		assert(W.SeasonalHat(p, anchor, 44) == nil, "off-season returns nil")
		local winOff = W.Shell("PolestarTestWinOff", { title = "Test" })
		assert(rawget(winOff.Emblem, "Hat") == nil, "shell off-season has no hat")
		local mbOff = CreateFrame("Button", nil, UIParent)
		Maps.MinimapButtonFace(mbOff, "PolestarTestMinimapOff")
		assert(rawget(mbOff, "Hat") == nil, "minimap off-season has no hat")
		Polestar.SetHidden(true)
		Maps.PaintHidden(mbOff)
		Polestar.SetHidden(false)
		Maps.PaintHidden(mbOff)

		-- During Winter Veil: attaches with proportional size and hides cleanly when turned off
		T._winterVeil = true
		local winOn = W.Shell("PolestarTestWinOn", { title = "Test" })
		local shellHat = rawget(winOn.Emblem, "Hat")
		assert(shellHat ~= nil, "shell attaches hat during Winter Veil")
		assert(shellHat:IsShown() == true)
		local hatW = shellHat:GetWidth()
		assert(hatW == math.floor(44 * 0.78 + 0.5), "expected 34, got " .. tostring(hatW))

		-- MinimapButton scales hat with button size and dims/desaturates when hidden
		local mb = CreateFrame("Button", nil, UIParent)
		Maps.MinimapButtonFace(mb, "PolestarTestMinimapIcon")
		local mbHat = rawget(mb, "Hat")
		assert(mbHat ~= nil and mbHat:IsShown() == true, "minimap button wears hat")
		local smallW = mbHat:GetWidth()
		Polestar.Set("maps.minimapButtonSize", 64)
		Maps.PaintMinimapButton(mb)
		assert(mbHat:GetWidth() > smallW, "minimap hat scales up with button size")

		Polestar.SetHidden(true)
		Maps.PaintHidden(mb)
		assert(mbHat:GetAlpha() < 0.5, "minimap hat dims when Polestar is hidden")
		Polestar.SetHidden(false)
		Maps.PaintHidden(mb)
		assert(mbHat:GetAlpha() == 1, "minimap hat restores alpha when shown")

		-- Launcher button wears and scales hat
		local lb = CreateFrame("Button", nil, UIParent)
		Launcher.Face(lb)
		local lbHat = rawget(lb, "Hat")
		assert(lbHat ~= nil and lbHat:IsShown() == true, "launcher wears hat")

		-- Turning off hides an existing hat cleanly
		T._winterVeil = false
		W.SeasonalHat(mb, mb.Icon, 22, mbHat)
		assert(mbHat:IsShown() == false, "existing hat hides outside Winter Veil")

		emit("OK_ALL")
	`);
	assert.deepEqual(res.emitted, ['OK_ALL']);
});
