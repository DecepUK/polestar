'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function entrances(mode) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		addons: [
			{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] },
			{ name: 'Polestar_Nav', files: ['Nav/Chokepoints.lua'] },
		],
		login: true,
		script: `
			local N, nav = Polestar.Nav, stub.nav
			nav.useTravelWorld()
			nav.place(0, 0)
			local mode = "${mode}"
			Polestar.CanRide = function() return mode ~= "foot" end
			UnitIsGhost = function() return mode == "ghost" end
			nav.Engine.EscortRunning = function() return mode == "escort" end
			nav.Compat.GetZoneText = function() return "Testshire", "Ruins of Andorhal" end
			local m, x, y = nav.mapPoint(0, -900)
			N.SetTarget(m, x, y, "Target")
			stub.runTimers()
			local stops = {}
			local function add(k, name, entry, zone)
				local at = 50 + #stops * 28
				stops[#stops+1] = { wx = 0, wy = -at, along = at, r = 10, name = name, kind = k, entry = entry, zone = zone }
				if name == "Brill" then stops[#stops].wx, stops[#stops].wy = -500, -700 end -- test world's innkeeper
			end
			for _, name in ipairs({ "Raven Hill Cemetery", "Angor Fortress", "Aerie Peak", "Garrison Armory",
				"Gates of Ironforge", "Azurelode Mine", "Silver Stream Mine", "The Weeping Cave", "Rethban Caverns",
				"Skulk Rock", "Stagalbog", "Ruins of Andorhal", "Brill", "Stormrage Barrow Dens", "Tower of Azora", "The Sepulcher" }) do
				for _, c in ipairs({0, 1}) do
					for _, e in ipairs(PolestarNavChokepoints[c]) do
						if e.name == name and not e.sides then add(e.kind, name, e); break end
					end
				end
			end
			-- Older packs, a translated name, an article and the general fallbacks.
			add("cave", "Azurelode Mine")
			add("cave", "The Weeping Cave")
			add("cave", "Raven Hill Cemetery")
			add("mine", "Mine d'Azurelode", { name = "Azurelode Mine" })
			add("crypt", "Agamand Family Crypt")
			add("barrow", "Ban'ethil Barrow Den")
			add("cave", "The Screeching Canyon")
			add("keep", "Ruins of Andorhal")
			add("mine", "Mine")
			add("tower", "Westfall", nil, "Westfall")
			add("tomb", "", nil, "Testshire")
			add("tower", "Northwatch Hold")
			add("tunnel", "Terrorweb Tunnel")
			assert(N.travel.SplitWalk(0, 0, -900, stops, 900))
			local labels = {}
			for _, leg in ipairs(N.GetRoute()) do
				if leg.choke then labels[#labels+1] = leg.step .. "|" .. leg.label end
			end
			emit(labels)`,
	}).emitted[0];
}

for (const mode of ['foot', 'mounted', 'ghost', 'escort']) {
	test(`indoor travel steps name the structure once (${mode})`, () => {
		const go = mode === 'mounted' ? 'Ride to' : 'Walk to';
		assert.deepEqual(entrances(mode), [
			'crypt|the crypt at Raven Hill Cemetery', 'keep|Angor Fortress', 'keep|the keep at Aerie Peak',
			'keep|Garrison Armory', 'gate|Gates of Ironforge', 'mine|Azurelode Mine', 'mine|Silver Stream Mine',
			'cave|The Weeping Cave', 'cave|Rethban Caverns', 'cave|the Skulk Rock cave mouth',
			'cave|the Stagalbog cave mouth', 'building|the entrance', 'building|the Brill Inn entrance',
			'barrow|Stormrage Barrow Dens', 'tower|Tower of Azora', 'tomb|The Sepulcher',
			'cave|Azurelode Mine', 'cave|The Weeping Cave', 'cave|the crypt at Raven Hill Cemetery',
			"mine|Mine d'Azurelode", 'crypt|Agamand Family Crypt', "barrow|Ban'ethil Barrow Den",
			'cave|the Screeching Canyon cave mouth', 'keep|the entrance', 'mine|the entrance', 'tower|the entrance',
			'tomb|the tomb in Testshire', 'tower|the tower at Northwatch Hold', 'tunnel|Terrorweb Tunnel',
		].map(s => s.replace('|', `|${go} `)));
	});
}
