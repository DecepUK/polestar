'use strict';
// Nearby Services (#4872): navigating to a service NPC (Repair, Trainer, Vendor, etc.)
// shows the clickable target box even when no guide is open or the guide window is hidden,
// without leaking hidden guide mobs, and hides again when the trip ends, Polestar is hidden,
// or Lite mode is active.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const ADDON = { name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'QoL/QoL.lua', 'QoL/Buttons.lua'] };

test('Nearby Services NPC shows in the clickable target box with no active guide and when the guide window is hidden', () => {
	const [out] = runAddon({
		stubs: ['stub_qol.lua'],
		addons: [ADDON],
		login: true,
		script: `
		local B, q = Polestar.QoL.Buttons, stub.qol
		local trip, guideShown, hidden, lite, stepView = nil, true, false, false, nil
		q.Nav = q.Nav or {}
		q.Nav.Trip = function() return trip end
		Polestar.Nav = q.Nav
		Polestar.GuideShown = function() return guideShown end
		Polestar.Hidden = function() return hidden end
		Polestar.LiteMode = function() return lite end
		Polestar.PauseHides = function() return false end
		Polestar.QoL.CurrentStep = function() return stepView, nil end

		local function go(t)
			trip = t
			Polestar.Fire("NAV_TRIP", t)
			stub.advance(0.1)
		end
		local function rowNames()
			local res = {}
			for i = 1, #B.rows do
				if B.rows[i]:IsShown() then res[#res + 1] = B.rows[i].applied or "" end
			end
			return table.concat(res, ",")
		end

		-- Start with no guide and no trip: target box is hidden.
		B.Refresh()
		stub.advance(0.1)
		local before = rowNames()

		-- Start a Nearby Services trip with no active guide: target box shows the service NPC.
		go({ name = "Harick Boulderdrum", label = "Repair", npc = { name = "Harick Boulderdrum", id = 900 } })
		local withNoGuide = rowNames()
		local macro = B.rows[1] and B.rows[1]:GetAttribute("macrotext") or ""

		-- Hide the guide window (with hideButtonsWithGuide on) while an active guide step also exists:
		-- shows ONLY the Nearby Services NPC, not the hidden guide's mobs.
		Polestar.Set("qol.hideButtonsWithGuide", true)
		stepView = { index = 1, goals = { { t = "kill", status = "active", npc = 6, npcName = "Kobold Vermin" } } }
		guideShown = false
		B.Refresh()
		stub.advance(0.1)
		local withWindowHidden = rowNames()

		-- Hide Polestar itself: target box hides.
		hidden = true
		B.Refresh()
		stub.advance(0.1)
		local whilePolestarHidden = rowNames()

		-- Unhide Polestar, then switch to Lite mode: target box hides in Lite mode.
		hidden = false
		lite = true
		B.Refresh()
		stub.advance(0.1)
		local whileLite = rowNames()

		-- Back to Full mode with no guide and clear the trip: target box hides again.
		lite = false
		stepView = nil
		guideShown = true
		go(nil)
		local afterClear = rowNames()

		emit({
			before = before,
			withNoGuide = withNoGuide,
			macro = macro,
			withWindowHidden = withWindowHidden,
			whilePolestarHidden = whilePolestarHidden,
			whileLite = whileLite,
			afterClear = afterClear,
		})
	`,
	}).emitted;
	assert.equal(out.before, '');
	assert.equal(out.withNoGuide, 'Harick Boulderdrum');
	assert.match(out.macro, /\/targetexact Harick Boulderdrum/);
	assert.equal(out.withWindowHidden, 'Harick Boulderdrum');
	assert.equal(out.whilePolestarHidden, '');
	assert.equal(out.whileLite, '');
	assert.equal(out.afterClear, '');
});
