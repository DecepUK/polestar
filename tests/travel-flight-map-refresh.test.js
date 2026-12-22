'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// #5578: Shadowprey to the Booty Bay wharfmaster. Ratchet is known and
// reachable, but its slot can arrive after the initial flight-map event.
function openMap({ auto = false, late = true, close = false, closeOnRefresh = false, missing = false } = {}) {
	const { emitted: [result] } = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local N, C, F = Polestar.Nav, Polestar.Compat, Polestar.QoL.Flight
			local start = N.GetTaxiNode(38)
			stub.world.faction, stub.world.level = "Horde", 33
			C.GetPlayerFaction = function() return "Horde" end
			C.GetPlayerWorldPosition = function() return 1, start.wx, start.wy end
			C.GetPlayerUnitPosition = function() return start.wx, start.wy, start.z, 1 end
			local target = { map = 1434, label = "Wharfmaster" }
			N.GetTarget = function() return target end
			N.GetTargetWorld = function() return 0, -14295.14, 542.56 end

			local flags = Polestar.CharState().flags
			flags.taxi, flags.taxiSeen = {}, { [0] = true, [1] = true }
			local nodes = {}
			for i, id in ipairs({38, 77, 25, 30, 40, 23, 61, 29, 22, 58, 80}) do
				flags.taxi[id] = true
				nodes[i] = { nodeID = id, state = i == 1 and 0 or 1, slotIndex = i }
			end
			GetTaxiMapID = function() return 1 end
			C_TaxiMap = { GetAllTaxiNodes = function() return nodes end }
			NumTaxiNodes = function() return #nodes end
			TaxiNodeName = function(i) return N.GetTaxiNode(nodes[i].nodeID).name end
			TaxiNodeGetType = function(i) return i == 1 and "CURRENT" or "REACHABLE" end
			local taken = {}
			TakeTaxiNode = function(i) taken[#taken + 1] = nodes[i].nodeID end
			TaxiFrame = TaxiFrame or CreateFrame("Frame", "TaxiFrame", UIParent)
			TaxiFrame:Show()
			Polestar.Set("qol.flightAutoTake", ${auto})
			N.travel.Replan(true)
			local function destination() return N.GetRoute()[1].to.id end
			local before = destination()
			nodes[#nodes].slotIndex = 0
			local ratchet = nodes[#nodes]
			if ${missing} then table.remove(nodes) end
			stub.fire("TAXIMAP_OPENED", 1)
			local offer = N.travel.taxiOffer
			if ${closeOnRefresh} then
				Polestar.On("ROUTE_CHANGED", function()
					if F.open then stub.fire("TAXIMAP_CLOSED") end
				end)
			end
			if ${close} then stub.fire("TAXIMAP_CLOSED") end
			if ${missing} then table.insert(nodes, ratchet) end
			if ${late} then nodes[#nodes].slotIndex = #nodes end
			stub.runTimers()
			if not ${late} then assert(offer == N.travel.taxiOffer, "unchanged offer replaced") end
			emit({ before = before, route = destination(), marked = F.node and nodes[F.node].nodeID or 0,
				taken = taken[1] or 0, count = #taken })
		`,
	});
	return result;
}

for (const auto of [false, true]) {
	test(`a late Ratchet slot updates the route and mark before takeoff (auto=${auto}, #5578)`, () => {
		assert.deepEqual(openMap({ auto }), { before: 80, route: 80, marked: 80, taken: auto ? 80 : 0, count: auto ? 1 : 0 });
	});
}

test('a destination absent from the first scan can appear with its slot', () => {
	assert.deepEqual(openMap({ missing: true }), { before: 80, route: 80, marked: 80, taken: 0, count: 0 });
});

test('a known destination without a selectable slot stays out of the flight offer', () => {
	assert.deepEqual(openMap({ auto: true, late: false }), { before: 80, route: 25, marked: 25, taken: 25, count: 1 });
});

test('closing the map before the next frame cancels the deferred flight', () => {
	assert.deepEqual(openMap({ auto: true, close: true }), { before: 80, route: 80, marked: 0, taken: 0, count: 0 });
});

test('closing the map during a route refresh leaves no mark or flight', () => {
	assert.deepEqual(openMap({ auto: true, closeOnRefresh: true }), { before: 80, route: 80, marked: 0, taken: 0, count: 0 });
});
