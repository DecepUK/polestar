'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// #6416: OpenMap Flightmap keeps Blizzard's buttons shown at zero alpha.
// Its own buttons carry taxi slots, can move out of view, and are reused.
function run(script, flights = 0) {
	return runAddon({
		stubs: ['stub_qol.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Theme/Theme.xml', 'QoL/QoL.xml'] }],
		login: true,
		script: `
			local q, F = stub.qol, Polestar.QoL.Flight
			local nodes = { "Stormwind", "Lakeshire", "Sentinel Hill, Westfall" }
			q.nav.route = { { kind = "fly", to = { name = nodes[3] } } }
			local view = CreateFrame("Frame", "STBU_OpenMapFlightContainer", TaxiFrame)
			local root = CreateFrame("Frame", nil, view)
			local other = CreateFrame("Button", nil, root)
			other.node = { slot = 3 } -- not a flight point
			local a, b = CreateFrame("Button", nil, root), CreateFrame("Button", nil, root)
			local map = {}
			function map.RebuildPins(slot, second)
				a.node = { slot = slot, isTaxiSlot = true, state = "REACHABLE" }
				b.node = { slot = second or 2, isTaxiSlot = true, state = "REACHABLE" }
			end
			function map.UpdateModeUI(enabled)
				view:SetShown(enabled)
				TaxiButton3:SetAlpha(enabled and 0 or 1)
				if enabled then map.RebuildPins(3) end
			end
			STBU_OpenMapFlightmap = { TaxiMap = map, MapEngine = { PinRoot = function() return root end } }
			local function mark(pin)
				for _, c in ipairs(pin.children) do
					if c.Label and c.Bob and c:IsVisible() then return c end
				end
			end
			${script}
			local taken = 0
			for _, c in ipairs(q.calls) do
				if c[1] == "TakeTaxiNode" then
					assert(c[2] == 3, "unexpected flight destination")
					taken = taken + 1
				end
			end
			assert(taken == ${flights}, "unexpected number of flights")
			emit(true)`,
	}).emitted[0];
}

test('switching maps moves the same mark, even after Flightmap reuses pins', () => {
	assert.equal(run(`
		view:Hide()
		q.openTaxi(nodes)
		local m = assert(mark(TaxiButton3))
		map.UpdateModeUI(true)
		assert(mark(a) == m and m.Label:GetText() == "Sentinel Hill", "expected the OpenMap pin")
		assert(not m:IsMouseEnabled(), "the marker must leave the pin clickable")
		a:Hide()
		assert(not m:IsVisible(), "off screen")
		a:Show()
		assert(mark(a) == m)
		map.RebuildPins(2, 3)
		assert(mark(b) == m and m:GetParent() == b, "the same slot moved to a different button")
		map.RebuildPins(1)
		assert(not m:IsVisible(), "slot no longer present")
		map.RebuildPins(3)
		assert(mark(a) == m)
		map.UpdateModeUI(false)
		assert(mark(TaxiButton3) == m and TaxiButton3:GetAlpha() == 1)
		Polestar.Set("qol.flightAutoTake", true)
		map.UpdateModeUI(true)
		assert(mark(a) == m)
		stub.fire("TAXIMAP_CLOSED")
		Polestar.Fire("ROUTE_CHANGED")
		map.RebuildPins(3)
		assert(not m:IsShown() and not F.node)
	`), true);
});

test('Shift keeps a flight manual even after switching views with auto-take enabled', () => {
	assert.equal(run(`
		Polestar.Set("qol.flightAutoTake", true)
		stub.keys.shift = true
		map.RebuildPins(3)
		q.openTaxi(nodes)
		stub.keys.shift = false
		local m = assert(mark(a))
		map.UpdateModeUI(false)
		map.UpdateModeUI(true)
		assert(mark(a) == m and F.TakeSlot() == 3)
	`), true);
});

test('OpenMap alone leaves both Blizzard flight map layouts in control', () => {
	assert.equal(run(`
		STBU_OpenMapFlightmap, STBU_OpenMapFlightContainer = nil, nil
		OpenMap = {}
		q.openTaxi(nodes)
		local m = assert(mark(TaxiButton3))
		TaxiFrame:Hide()
		FlightMapFrame = CreateFrame("Frame")
		local pin = CreateFrame("Button", nil, FlightMapFrame)
		pin.taxiNodeData = { slotIndex = 3 }
		function FlightMapFrame:EnumeratePinsByTemplate(template)
			assert(template == "FlightMap_FlightPointPinTemplate")
			return function(_, previous) if not previous then return pin end end
		end
		Polestar.Fire("ROUTE_CHANGED")
		assert(mark(pin) == m)
	`), true);
});

test('a profile change or section reset updates the open map without triggering auto-take', () => {
	assert.equal(run(`
		map.RebuildPins(3)
		q.openTaxi(nodes)
		local m = assert(mark(a))
		Polestar.Batch(function()
			Polestar.Set("qol.flightHighlight", false)
			Polestar.Set("ui.reduceMotion", true)
		end)
		map.RebuildPins(3)
		assert(not m:IsShown() and not F.node)
		Polestar.ResetSettings("qol")
		assert(mark(a) == m and not m.Ripple:IsShown())
		Polestar.ResetSettings()
		assert(mark(a) == m and m.Ripple:IsShown())
	`), true);
});

test('a name match at the current or a distant stop gives no recommendation', () => {
	assert.equal(run(`
		map.RebuildPins(3)
		local notices = 0
		Polestar.Notice = function() notices = notices + 1 end
		for _, kind in ipairs({ "CURRENT", "DISTANT" }) do
			q.taxiTypes[3], a.node.state = kind, kind
			q.openTaxi(nodes)
			assert(not F.node and not mark(a) and notices == 0)
			stub.fire("TAXIMAP_CLOSED")
		end
	`), true);
});

test('repeated rebuilds reuse the same pin and hook, with auto-take only on the opted-in open', () => {
	assert.equal(run(`
		local scans, children = 0, root.GetChildren
		function root:GetChildren() scans = scans + 1; return children(self) end
		map.RebuildPins(3)
		q.openTaxi(nodes)
		local m, rebuild = assert(mark(a)), map.RebuildPins
		stub.fire("TAXIMAP_CLOSED")
		Polestar.Set("qol.flightAutoTake", true)
		q.openTaxi(nodes)
		assert(map.RebuildPins == rebuild)
		local before = scans
		for i = 1, 100 do map.RebuildPins(3) end
		assert(scans == before and mark(a) == m)
		map.UpdateModeUI(false)
		map.UpdateModeUI(true)
		assert(mark(a) == m)
	`, 1), true);
});

test('a missing pin root or an unreachable pin cannot mark the wrong destination', () => {
	assert.equal(run(`
		map.RebuildPins(3)
		a.node.state = "DISTANT"
		q.openTaxi(nodes)
		assert(not mark(a) and not mark(other) and not mark(TaxiButton3))
		local engine = STBU_OpenMapFlightmap.MapEngine
		engine.PinRoot = function() return nil end
		map.RebuildPins(3)
		assert(not mark(a))
		engine.PinRoot = function() error("map unavailable") end
		map.RebuildPins(3)
		assert(not mark(a))
		map.UpdateModeUI(false)
		assert(mark(TaxiButton3) and F.node == 3)
	`), true);
});

test('closing the map before the deferred highlight leaves no stale slot or marker', () => {
	assert.equal(run(`
		map.RebuildPins(3)
		q.taxiNodes = nodes
		TaxiFrame:Show()
		stub.fire("TAXIMAP_OPENED", 1)
		stub.fire("TAXIMAP_CLOSED")
		stub.runTimers()
		assert(not F.node and not mark(a))
	`), true);
});

test('opening directly in OpenMap respects Lite Mode, replans, visibility and the highlight setting', () => {
	assert.equal(run(`
		Polestar.SetLiteMode(true)
		Polestar.Set("ui.reduceMotion", true)
		map.RebuildPins(3)
		q.openTaxi(nodes)
		local m = assert(mark(a), "expected the OpenMap pin on first open")
		assert(not m.Ripple:IsShown())
		q.nav.route[1].to.name = nodes[2]
		Polestar.Fire("ROUTE_CHANGED")
		assert(mark(b) == m and F.node == 2)
		Polestar.SetHidden(true)
		map.RebuildPins(3)
		assert(not m:IsShown())
		Polestar.SetHidden(false)
		assert(mark(b) == m)
		Polestar.Set("qol.flightHighlight", false)
		assert(not m:IsShown() and not F.node)
		Polestar.Set("qol.flightHighlight", true)
		assert(mark(b) == m)
	`), true);
});
