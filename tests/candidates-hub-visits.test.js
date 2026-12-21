'use strict';
// #2992 (nes): Nearest sent a Night Elf Hunter in Darnassus' Cenarion Enclave to Jeen'ra Nightrunner at the top of
// its tower, though Jocaste stood beside her on the same floor. The three hunter trainers stand within 60 yards, so
// the class trainers' smart target keeps one of them per city hub, and it kept the lowest id. Of one hub's NPCs it
// now keeps the one most players train with (trainers.json `visits`, `forge data trainers`); without visits, as before.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Data } = require('../tools/lib/dsl/data');
const { buildCandidates } = require('../tools/lib/dsl/candidates');

const FRAME = { c: 1, left: 2938.363, right: 1880.03, top: 10238.316, bottom: 9532.587 };
const npc = (id, name, x, y) => ({ id, name, faction: 'A', spawns: { 1457: { f: 'l', pts: [[x, y]] } } });
const raw = (trainers) => ({
	'map-frames': { forever: { 1457: FRAME } },
	zones: { 1457: { id: 1457, name: 'Darnassus', type: 3 } },
	npcs: { 4138: npc(4138, "Jeen'ra Nightrunner", 39.62, 5.89), 4146: npc(4146, 'Jocaste', 40.09, 8.73), 4205: npc(4205, 'Dorion', 41.78, 7.68) },
	trainers,
});
const entries = [4138, 4146, 4205].map((id) => ({ npc: id, classes: ['HUNTER'] }));
const kept = (trainers) => buildCandidates(new Data(raw(trainers)), entries, { sides: ['Alliance'], ref: null }).candidates.map((c) => c.npc);

test('#2992: of one city hub\'s trainers, the one most players train with', () => {
	const t = (v) => Object.fromEntries([[4138, 3], [4146, 14], [4205, 5]].map(([id, n]) => [id, { id, classes: ['HUNTER'], ...(v ? { visits: n } : {}) }]));
	assert.deepEqual(kept(t(true)), [4146], 'Jocaste, 14 players');
	assert.deepEqual(kept(t(false)), [4138], 'without visits: the lowest id, as before');
});

// #5213 (Synn, #5662): Vendor-Tron 1000 (12245) and Super-Seller 680 (12246) travel with Desolace's Gizelton
// Caravan and despawn while it is on the road, so smart targets leave them out whenever permanent vendors exist.
test('#5213: Gizelton Caravan vendors (12245, 12246) are left out of smart targets when permanent vendors exist', () => {
	const desolace = { c: 1, left: 2233.333, right: -2262.5, top: 433.333, bottom: -2564.583 };
	const feralas = { c: 1, left: 4541.667, right: -2408.333, top: -2141.667, bottom: -6775.0 };
	const data = new Data({
		'map-frames': { forever: { 1443: desolace, 1444: feralas } },
		zones: { 1443: { id: 1443, name: 'Desolace', type: 3 }, 1444: { id: 1444, name: 'Feralas', type: 3 } },
		npcs: {
			12245: { id: 12245, name: 'Vendor-Tron 1000', faction: 'AH', roles: ['vendor'], spawns: { 1443: { f: 'l', pts: [[60.22, 38.16]] } } },
			12246: { id: 12246, name: 'Super-Seller 680', faction: 'AH', roles: ['vendor'], spawns: { 1443: { f: 'l', pts: [[40.47, 79.29]] } } },
			7945: { id: 7945, name: 'Savanne', faction: 'A', roles: ['vendor'], spawns: { 1444: { f: 'l', pts: [[31.02, 46.14]] } } },
			8145: { id: 8145, name: 'Sheendra Tallgrass', faction: 'H', roles: ['vendor'], spawns: { 1444: { f: 'l', pts: [[74.49, 42.75]] } } },
		},
	});
	const both = buildCandidates(data, [{ npc: 12245 }, { npc: 12246 }, { npc: 7945 }, { npc: 8145 }], { sides: ['Alliance', 'Horde'], ref: { map: 1443, x: 50, y: 50 } });
	assert.deepEqual(both.candidates.map((c) => c.npc).sort((a, b) => a - b), [7945, 8145]);
	// If a caravan vendor were the only seller for a side, it is kept as fallback rather than leaving no candidate.
	const onlyCaravan = buildCandidates(data, [{ npc: 12245 }], { sides: ['Alliance'], ref: null });
	assert.deepEqual(onlyCaravan.candidates.map((c) => c.npc), [12245]);
});

test('#5213: Engine smart picker prefers permanent town vendors over Gizelton Caravan vendors even if listed in candidates', () => {
	const { runAddon } = require('./helpers/lua');
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		before: `local w = stub.world
			w.level, w.race, w.raceName, w.faction = 35, "NightElf", "Night Elf", "Alliance"
			w.addMap(1443, { name = "Desolace", c = 1, left = 2233.333, right = -2262.5, top = 433.333, bottom = -2564.583 })
			w.addMap(1444, { name = "Feralas", c = 1, left = 4541.667, right = -2408.333, top = -2141.667, bottom = -6775.0 })
			w.moveTo(1443, 60.0, 38.0)`,
		addons: ['Polestar'],
		login: true,
		script: `
Polestar.RegisterGuide({
	id = "lookup/caravan", pack = "lookup", title = "Fishing", category = "Professions", minLevel = 1, maxLevel = 60, steps = {
		{ title = "Buy 2 Bright Baubles", goals = {
			{ t = "buy", item = 6532, itemName = "Bright Baubles", count = 2, candidates = {
				{ npc = 12245, npcName = "Vendor-Tron 1000", map = 1443, x = 60.22, y = 38.16, faction = "AH" },
				{ npc = 7945, npcName = "Savanne", map = 1444, x = 31.02, y = 46.14, faction = "A" },
			} },
		} },
	},
})
Polestar.Engine.OpenTab("lookup/caravan", true)
stub.advance(0.6)
local v = Polestar.Engine.GetStepView(1)
emit({ npc = v and v.goals and v.goals[1] and v.goals[1].npc, name = v and v.goals and v.goals[1] and v.goals[1].npcName })`,
	}).emitted;
	assert.deepEqual(out, { npc: 7945, name: 'Savanne' });
});
