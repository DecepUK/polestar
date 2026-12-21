'use strict';
// Regression tests for the Dungeons, Attunements, Codex pipeline, and Dec 9 Raid audit fixes.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');
const { instanceFacts, buildInstances, chooseEntrance } = require('../tools/lib/codex/instances');
const { attunementsOf, loadAttunementTable } = require('../tools/lib/codex/attunements');
const { emitPack } = require('../tools/lib/codex/pack');
const { loadJournalQuests } = require('../tools/lib/codex/journal');

const DATA = path.join(__dirname, '..', 'data', 'forever');
const HAS_RELEASE_DATA = fs.existsSync(path.join(DATA, 'professions.json'));

function runLua(script, { addons = ['Polestar'] } = {}) {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons,
		login: true,
		script,
	}).emitted;
	return out;
}

// ---------------------------------------------------------------------------
// 1. Equipped Drakefire Amulet (16309) marks Onyxia done across Attune & Pickup
// ---------------------------------------------------------------------------
test('equipped attunement key (Drakefire Amulet 16309) counts as owned in Attune and Pickup', () => {
	const out = runLua(`
local D = Polestar.Dungeons
local a = { id = "drakefire-a", name = "Drakefire Amulet", kind = "key", need = "each", faction = "A",
	item = { id = 16309, name = "Drakefire Amulet", quality = 2 }, goal = { 6502 },
	steps = { { kind = "quest", id = 6502, title = "Drakefire Amulet", goal = true, after = {}, afterAny = {} } } }
Polestar.Compat.GetItemCount = function() return 0 end
Polestar.Compat.IsItemEquipped = function() return false end
local st0 = D.AttunementState(a)
Polestar.Compat.IsItemEquipped = function(id) return id == 16309 end
local st1 = D.AttunementState(a)
D.Attunements = function() return { a } end
local missingWhenWorn = D.KeyMissing("onyxias-lair")
emit({ bagDone = st0.done, bagOwned = st0.owned or false, wornDone = st1.done, wornOwned = st1.owned or false, missingWhenWorn = missingWhenWorn })
`);
	assert.deepEqual(out, { bagDone: false, bagOwned: false, wornDone: true, wornOwned: true, missingWhenWorn: false });
});

// ---------------------------------------------------------------------------
// 2. Alliance Onyxia (drakefire-a) alternate The Great Masquerade (99435)
// ---------------------------------------------------------------------------
test('drakefire-a: 6501 accepts preAny [6403, 99435]; completing 99435 skips 6403 and unlocks 6501; guide picks one alt', () => {
	const codex = {
		instances: { 'onyxias-lair': {} },
		quests: {
			6402: { id: 6402, title: 'Stormwind Rendezvous', pre: [], preAny: [], start: { npc: [], object: [], item: [] }, end: { npc: [], object: [] } },
			6403: { id: 6403, title: 'The Great Masquerade', pre: [], preAny: [6402], start: { npc: [], object: [], item: [] }, end: { npc: [], object: [] } },
			99435: { id: 99435, title: 'The Great Masquerade', pre: [], preAny: [6402], start: { npc: [], object: [], item: [] }, end: { npc: [], object: [] } },
			6501: { id: 6501, title: "The Dragon's Eye", pre: [6403], preAny: [6403], start: { npc: [], object: [], item: [] }, end: { npc: [], object: [] } },
			6502: { id: 6502, title: 'Drakefire Amulet', pre: [], preAny: [6501], start: { npc: [], object: [], item: [] }, end: { npc: [], object: [] } },
		},
		items: { 16309: { name: 'Drakefire Amulet', quality: 2, sources: [] } },
		npcs: {},
	};
	const drakefire = loadAttunementTable().attunements.find((a) => a.id === 'drakefire-a');
	const { byKey, warnings } = attunementsOf(codex, { table: { attunements: [drakefire], inside: [] } });
	assert.deepEqual(warnings, []);
	const built = byKey['onyxias-lair'][0];
	const q6501 = built.steps.find((s) => s.id === 6501);
	assert.deepEqual(q6501.after, []);
	assert.deepEqual(q6501.afterAny, [6403, 99435]);

	const out = runLua(`
local w, D = stub.world, Polestar.Dungeons
w.level, w.faction = 60, "Alliance"
local a = { id = "drakefire-a", name = "Drakefire Amulet", kind = "key", need = "each", faction = "A",
	item = { id = 16309, name = "Drakefire Amulet" }, goal = { 6502 },
	steps = {
		{ kind = "quest", id = 6402, title = "Stormwind Rendezvous", after = {}, afterAny = {} },
		{ kind = "quest", id = 6403, title = "The Great Masquerade", after = {}, afterAny = { 6402 } },
		{ kind = "quest", id = 99435, title = "The Great Masquerade", after = {}, afterAny = { 6402 } },
		{ kind = "quest", id = 6501, title = "The Dragon's Eye", after = {}, afterAny = { 6403, 99435 } },
		{ kind = "quest", id = 6502, title = "Drakefire Amulet", goal = true, after = {}, afterAny = { 6501 } },
	} }
w.complete({ 6402, 99435 })
local st = D.AttunementState(a)
local states = {}
for i, e in ipairs(st.steps) do states[i] = e.state end
emit({ states = states, nextId = st.steps[st.next].step.id })
`);
	assert.deepEqual(out, { states: ['done', 'skip', 'done', 'open', 'locked'], nextId: 6501 });
});

// ---------------------------------------------------------------------------
// 3. Horde city-of-dalaran:sewer-key post-turn-in consumed key & Alliance note
// ---------------------------------------------------------------------------
test('onAccept key (sewer-key 96984): done once turned in without zombie Not in your bags; still missing if held in log without key', () => {
	const out = runLua(`
local w, D = stub.world, Polestar.Dungeons
w.level, w.faction = 35, "Horde"
local a = { id = "sewer-key", name = "Dalaran Sewer Key", kind = "key", need = "one", faction = "H",
	item = { id = 277507, name = "Dalaran Sewer Key" }, goal = { 96984 },
	steps = {
		{ kind = "quest", id = 92434, title = "Blood in the Streets", after = {}, afterAny = {} },
		{ kind = "quest", id = 96984, title = "Heart of Disruption", goal = true, accept = true, after = {}, afterAny = { 92434 } },
	} }
Polestar.Compat.GetItemCount = function() return 0 end
D.Attunements = function() return { a } end
w.complete({ 92434 })
w.accept(96984)
local inLogNoKey = D.AttunementState(a)
local missingInLog = D.KeyMissing("city-of-dalaran")
w.complete({ 96984 })
local turnedIn = D.AttunementState(a)
local missingAfterTurnIn = D.KeyMissing("city-of-dalaran")
emit({
	inLogDone = inLogNoKey.done, inLogGoalDone = inLogNoKey.goalDone, missingInLog = missingInLog,
	turnedInDone = turnedIn.done, missingAfterTurnIn = missingAfterTurnIn,
})
`);
	assert.deepEqual(out, {
		inLogDone: false, inLogGoalDone: true, missingInLog: true,
		turnedInDone: true, missingAfterTurnIn: false,
	});
});

// ---------------------------------------------------------------------------
// 4. zulfarrak:mallet (9240, #6208): Jintha'Alor Altar use step & mid-progress state
// ---------------------------------------------------------------------------
test("zulfarrak:mallet (#6208): includes Jintha'Alor Altar useAt step and guides to altar after looting Sacred Mallet", () => {
	const mallet = loadAttunementTable().attunements.find((a) => a.id === 'mallet');
	const codex = {
		instances: { zulfarrak: {} },
		quests: {},
		items: {
			9240: { name: "Mallet of Zul'Farrak", quality: 2, sources: [] },
			9241: { name: 'Sacred Mallet', quality: 1, sources: [{ type: 'drop', npc: 7996, chance: 100 }] },
		},
		npcs: { 7996: { name: 'Qiaga the Keeper', spawns: [{ map: 1425, x: 48.6, y: 68.2, f: 'e' }] } },
		objects: {},
	};
	const { byKey, warnings } = attunementsOf(codex, { table: { attunements: [mallet], inside: [] } });
	assert.deepEqual(warnings, []);
	const built = byKey.zulfarrak[0];
	assert.equal(built.steps.length, 2);
	assert.equal(built.steps[1].kind, 'use');
	assert.equal(built.steps[1].at.id, 142180);
	assert.equal(built.steps[1].at.map, 1425);

	const out = runLua(`
local D = Polestar.Dungeons
local a = { id = "mallet", name = "Mallet of Zul'Farrak", kind = "item", need = "one",
	item = { id = 9240, name = "Mallet of Zul'Farrak" },
	steps = {
		{ kind = "drop", item = { id = 9241, name = "Sacred Mallet" }, npc = { kind = "npc", id = 7996, name = "Qiaga the Keeper", map = 1425, x = 48.6, y = 68.2 } },
		{ kind = "use", from = { id = 9241, name = "Sacred Mallet" }, item = { id = 9240, name = "Mallet of Zul'Farrak" }, at = { kind = "object", id = 142180, name = "Jintha'Alor Altar", map = 1425, x = 59.7, y = 77.8 } },
	} }
local bags = {}
Polestar.Compat.GetItemCount = function(id) return bags[id] or 0 end
local fresh = D.AttunementState(a)
bags[9241] = 1
local haveSacred = D.AttunementState(a)
bags[9240] = 1
local haveMallet = D.AttunementState(a)
emit({
	fresh = { done = fresh.done, left = fresh.left, next = fresh.next, s1 = fresh.steps[1].state, s2 = fresh.steps[2].state },
	haveSacred = { done = haveSacred.done, left = haveSacred.left, next = haveSacred.next, s1 = haveSacred.steps[1].state, s2 = haveSacred.steps[2].state },
	haveMallet = { done = haveMallet.done, left = haveMallet.left, s2 = haveMallet.steps[2].state },
})
`);
	assert.deepEqual(out, {
		fresh: { done: false, left: 2, next: 1, s1: 'open', s2: 'locked' },
		haveSacred: { done: false, left: 1, next: 2, s1: 'done', s2: 'open' },
		haveMallet: { done: true, left: 0, s2: 'done' },
	});
});

// ---------------------------------------------------------------------------
// 5. Inside-dropped optional shortcut keys (#5932) & closed raid open:false guard
// ---------------------------------------------------------------------------
test('optional shortcut keys (#5932) and closed raids do not block PickupGuide before entry; real entry gates still do', () => {
	const table = loadAttunementTable();
	for (const id of ['compound-key-a', 'compound-key-h', 'workshop-key', 'scarlet-key', 'crescent-key', 'scepter-of-celebras', 'key-to-the-city', 'prison-cell-key']) {
		const row = table.attunements.find((a) => a.id === id);
		assert.equal(row && row.optional, true, `${id} marked optional in attunements.json`);
	}
	for (const id of ['skeleton-key-a', 'skeleton-key-h', 'drakefire-a', 'drakefire-h', 'sewer-key']) {
		const row = table.attunements.find((a) => a.id === id);
		assert.notEqual(row && row.optional, true, `${id} remains a real entry gate`);
	}

	const out = runLua(`
local w, D, C = stub.world, Polestar.Dungeons, Polestar.Codex
w.level, w.faction = 44, "Horde"
w.moveTo(1434, 30.0, 50.0)
Polestar.Compat.MapToWorld = function(m, px, py) return 1, (px or 0) * 10, (py or 0) * 10 end
Polestar.TravelCost = function(a, b) return math.abs((a.x or 0) - (b.x or 0)) + math.abs((a.y or 0) - (b.y or 0)) end
local optKey = { id = "compound-key-h", name = "Krol'dok Compound Key", kind = "key", need = "one", optional = true,
	item = { id = 267089, name = "Krol'dok Compound Key" }, note = "Opens the way into the upper area.",
	steps = { { kind = "drop", item = { id = 267137, name = "Krol'dok Moulding" }, instance = "kroldok-stronghold" } } }
local closedAtt = { id = "blackhand", name = "Blackhand's Command", kind = "attunement", need = "each", open = false,
	steps = { { kind = "quest", id = 7761, title = "Blackhand's Command", goal = true, after = {}, afterAny = {} } } }
local realGate = { id = "skeleton-key-h", name = "Skeleton Key", kind = "key", need = "one",
	item = { id = 13704, name = "Skeleton Key" },
	steps = { { kind = "quest", id = 5511, title = "The Key to Scholomance", goal = true, after = {}, afterAny = {} } } }
local PAGE = { key = "kroldok-stronghold", name = "Krol'dok Stronghold", map = 3039, kind = "dungeon", minLevel = 42, maxLevel = 48,
	entrance = { map = 1434, x = 40.0, y = 40.0 },
	quests = { { id = 99001, title = "Inside Krol'dok", level = 44, minLevel = 40, faction = "H",
		start = { kind = "npc", id = 99001, name = "Scout", map = 1434, x = 35.0, y = 45.0 },
		finish = { kind = "npc", id = 99001, name = "Scout", map = 1434, x = 35.0, y = 45.0 } } } }
Polestar.Compat.GetItemCount = function() return 0 end
C.Ready = function() return true end
C.Quest = function(id) return id == 99001 and { id = 99001, title = "Inside Krol'dok", level = 44, minLevel = 40, faction = "H",
	start = { npc = { 99001 }, object = {}, item = {} }, ["end"] = { npc = { 99001 }, object = {} },
	objectives = {}, pre = {}, preAny = {} } or nil end
C.Npc = function(id) return id == 99001 and { id = 99001, name = "Scout", spawns = { { map = 1434, x = 35.0, y = 45.0 } } } or nil end
D.Get = function(k) return k == PAGE.key and PAGE or nil end
D.Quests = function(k) return k == PAGE.key and PAGE.quests or {} end
D.Quest = function(k, id) return k == PAGE.key and id == 99001 and PAGE.quests[1] or nil end
D.Attunements = function(k)
	if k == "kroldok-stronghold" then return { optKey } end
	if k == "blackwing-lair" then return { closedAtt } end
	if k == "scholomance" then return { realGate } end
	return {}
end
local def = D.PickupGuide("kroldok-stronghold")
local lastGoals = def and def.steps[#def.steps].goals or {}
local hasOptNote = false
for _, g in ipairs(lastGoals) do
	if g.t == "note" and tostring(g.text or ""):find("Krol'dok Compound Key", 1, true) then hasOptNote = true end
end
emit({
	optMissing = D.KeyMissing("kroldok-stronghold"),
	optSteps = #D.KeySteps("kroldok-stronghold"),
	optGuideSteps = def and #def.steps or 0,
	hasOptNote = hasOptNote,
	closedMissing = D.KeyMissing("blackwing-lair"),
	closedSteps = #D.KeySteps("blackwing-lair"),
	realMissing = D.KeyMissing("scholomance"),
})
`);
	assert.deepEqual(out, {
		optMissing: false, optSteps: 0, optGuideSteps: 2, hasOptNote: true,
		closedMissing: false, closedSteps: 0,
		realMissing: true,
	});
});

// ---------------------------------------------------------------------------
// 6. UI/Attunements Guide me closes Picker hub even if Dungeons never opened;
//    UI/Dungeons ready quest step routes to finish (turn-in NPC)
// ---------------------------------------------------------------------------
test('UI: Guide me from Attunements closes PolestarPicker without Dungeons built, and ready quest step targets finish NPC', () => {
	const out = runLua(`
local w, UI, D = stub.world, Polestar.UI, Polestar.Dungeons
local DS = UI.DungeonsSection
w.level, w.faction = 60, "Alliance"
local a = { id = "drakefire-a", name = "Drakefire Amulet", kind = "key", need = "each", faction = "A",
	item = { id = 16309, name = "Drakefire Amulet" }, goal = { 6502 },
	steps = { { kind = "quest", id = 6502, title = "Drakefire Amulet", goal = true, after = {}, afterAny = {},
		start = { kind = "npc", id = 10929, name = "Haleh", map = 1452, x = 54.4, y = 51.1 },
		finish = { kind = "npc", id = 10930, name = "TurnInNPC", map = 1453, x = 78.2, y = 18.1 } } } }
w.accept(6502)
Polestar.Compat.IsQuestReadyForTurnIn = function(id) return id == 6502 end
Polestar.Compat.GetItemCount = function() return 0 end
D.Load = function() return true end
D.Ready = function() return true end
D.Get = function(k) return k == "onyxias-lair" and { key = k, name = "Onyxia's Lair", kind = "raid", minLevel = 60, maxLevel = 60 } or nil end
D.List = function() return { D.Get("onyxias-lair") } end
D.Quests = function() return {} end
D.JournalQuests = function() return {} end
D.Bosses = function() return {} end
D.Attunements = function() return { a } end
D.Attune = function(key, id) return "lookup/attune/" .. key .. ":" .. id end

-- 1. Open Picker directly to Attunements (Dungeons was never opened, so DS's hub upvalue is nil).
UI.ShowPicker()
UI.Picker.ShowSection("Attunements")
local shownBefore = PolestarPicker and PolestarPicker:IsShown() or false
local gid = DS.Attune("drakefire-a", "onyxias-lair")
local hubAfterGuide = PolestarPicker and PolestarPicker:IsShown() or false

-- 2. Open Dungeons -> Onyxia's Lair -> Attunement tab; verify ready quest step targets s.finish, not s.start.
DS.Show("onyxias-lair", "attune")
local found = DS.attSteps[1] and DS.attSteps[1].psPoint or nil
emit({ shownBefore = shownBefore, gid = gid, hubAfterGuide = hubAfterGuide, targetId = found and found.id or nil, targetMap = found and found.map or nil })
`);
	assert.deepEqual(out, { shownBefore: true, gid: 'lookup/attune/onyxias-lair:drakefire-a', hubAfterGuide: false, targetId: 10930, targetMap: 1453 });
});

// ---------------------------------------------------------------------------
// 7, 8, 11. Codex instances: Ruins of Lordaeron map 1420, SoD/placeholder/cross-instance
//           boss filters, BFD 2914, Krol'dok Ashka/Mugg, and Forever Dec 9 raids
// ---------------------------------------------------------------------------
test('instances: Ruins of Lordaeron projects from Undercity (1458) to Tirisfal Glades (1420)', () => {
	const frames = {
		1420: { c: 0, left: 3033.333, right: -1485.417, top: 3837.5, bottom: 825.0 },
		1458: { c: 0, left: 873.193, right: -86.182, top: 1877.945, bottom: 1237.841 },
	};
	const table = { key: 'ruins-of-lordaeron', map: 1420, x: 63.2, y: 67.5 };
	const e = chooseEntrance({ name: 'Ruins of Lordaeron', frames, table, recorded: [{ map: 1458, x: 72.75, y: 11.49, n: 129 }] });
	assert.equal(e.map, 1420);
	assert.ok(Math.abs(e.x - 63.2) <= 0.2 && Math.abs(e.y - 67.5) <= 0.2);
});

test('instances: filters SoD level=9999 NPCs, MC 3018, cross-map Mana Elemental, ZF Gahzranka; aliases BFD & Kroldok; includes Forever raids', () => {
	const facts = instanceFacts({
		Map: [
			{ ID: '48', MapName_lang: 'Blackfathom Deeps', InstanceType: '1', MaxPlayers: '5' },
			{ ID: '209', MapName_lang: "Zul'Farrak", InstanceType: '1', MaxPlayers: '5' },
			{ ID: '309', MapName_lang: "Zul'Gurub", InstanceType: '2', MaxPlayers: '20' },
			{ ID: '409', MapName_lang: 'Molten Core', InstanceType: '2', MaxPlayers: '40' },
			{ ID: '2959', MapName_lang: 'City of Dalaran', InstanceType: '1', MaxPlayers: '5' },
			{ ID: '2999', MapName_lang: 'Ruins of Lordaeron', InstanceType: '1', MaxPlayers: '5' },
			{ ID: '3039', MapName_lang: "Krol'dok Stronghold", InstanceType: '1', MaxPlayers: '5' },
			{ ID: '3500', MapName_lang: 'The Barrow Deeps', InstanceType: '2', MaxPlayers: '40' },
			{ ID: '3501', MapName_lang: 'Hyjal Summit', InstanceType: '2', MaxPlayers: '40' },
		],
		AreaTable: [],
		DungeonEncounter: [
			{ ID: '2914', Name_lang: 'Geilhast', MapID: '48', DifficultyID: '0', OrderIndex: '0' },
			{ ID: '790', Name_lang: "Gahz'ranka", MapID: '309', DifficultyID: '0', OrderIndex: '0' },
			{ ID: '672', Name_lang: 'Ragnaros', MapID: '409', DifficultyID: '0', OrderIndex: '9000' },
			{ ID: '3018', Name_lang: 'The Molten Core', MapID: '409', DifficultyID: '0', OrderIndex: '10000' },
			{ ID: '3301', Name_lang: 'Mana Elemental', MapID: '2959', DifficultyID: '0', OrderIndex: '3000' },
			{ ID: '3355', Name_lang: 'The Butcher', MapID: '2999', DifficultyID: '0', OrderIndex: '500' },
			{ ID: '3453', Name_lang: 'Handler Ashka', MapID: '3039', DifficultyID: '0', OrderIndex: '4000' },
			{ ID: '3451', Name_lang: 'Overseer Mugg', MapID: '3039', DifficultyID: '0', OrderIndex: '5000' },
		],
		LFGDungeons: [
			{ ID: '1', Name_lang: 'Blackfathom Deeps', TypeID: '0' },
			{ ID: '2', Name_lang: "Zul'Farrak", TypeID: '0' },
			{ ID: '3', Name_lang: 'City of Dalaran', TypeID: '0' },
			{ ID: '4', Name_lang: 'Ruins of Lordaeron', TypeID: '0' },
			{ ID: '5', Name_lang: "Krol'dok Stronghold", TypeID: '0' },
		],
	}, [{ ID: '48' }, { ID: '209' }, { ID: '309' }, { ID: '409' }]);

	const npcs = {
		6243: { id: 6243, name: 'Gelihast', level: 26, rank: 1, spawns: {}, instances: [48], source: ['pfquest'] },
		204921: { id: 204921, name: 'Gelihast', level: 9999, rank: 1, spawns: {}, instances: [48], source: ['questie-forever'] },
		15114: { id: 15114, name: "Gahz'ranka", level: 63, rank: 3, spawns: {}, instances: [209], source: ['pfquest'] },
		11502: { id: 11502, name: 'Ragnaros', level: 63, rank: 3, spawns: {}, instances: [409], source: ['pfquest'] },
		227939: { id: 227939, name: 'The Molten Core', level: 9999, rank: 3, spawns: {}, instances: [409], source: ['questie-forever'] },
		228438: { id: 228438, name: 'Ragnaros', level: 9999, rank: 3, spawns: {}, instances: [409], source: ['questie-forever'] },
		14689: { id: 14689, name: 'Mana Elemental', level: 59, rank: 1, spawns: {}, source: ['pfquest'] },
		240352: { id: 240352, name: 'Mana Elemental', level: 63, rank: 1, spawns: { 1430: { pts: [[10, 10]] } }, source: ['questie-forever'] },
		231810: { id: 231810, name: 'Uther', level: 9999, rank: 3, spawns: {}, instances: [2807], source: ['questie-forever'] },
		259281: { id: 259281, name: 'War Handler Ashka', level: null, rank: 1, spawns: {}, instances: [3039], source: ['questie-forever'] },
		258968: { id: 258968, name: 'Overlord Mugg', level: null, rank: 1, spawns: {}, instances: [3039], source: ['questie-forever'] },
	};
	const { instances, bossInstance } = buildInstances(facts, { npcs, items: {}, objects: {}, zones: {}, frames: {} });

	assert.deepEqual(instances['molten-core'].bosses.map((b) => [b.name, b.npc]), [['Ragnaros', 11502]], 'MC 3018 and SoD 9999 duplicates removed');
	assert.deepEqual(instances['blackfathom-deeps'].bosses.map((b) => [b.name, b.npc]), [['Geilhast', 6243]], 'BFD Geilhast aliased to 6243 without duplicate');
	assert.deepEqual(instances.zulfarrak.bosses, [], "Gahz'ranka (15114) excluded from Zul'Farrak");
	assert.equal(bossInstance[15114], 'zulgurub', "Gahz'ranka belongs strictly to Zul'Gurub");
	assert.equal(instances['city-of-dalaran'].bosses[0].npc, null, 'Mana Elemental does not match outdoor Deadwind Pass 240352 or Era 14689');
	assert.equal(instances['ruins-of-lordaeron'].bosses[0].npc, null, 'The Butcher does not match level-9999 Uther (231810)');
	assert.deepEqual(
		instances['kroldok-stronghold'].bosses.map((b) => [b.name, b.npc]),
		[['Handler Ashka', 259281], ['Overseer Mugg', 258968]],
		'Krol\'dok bosses linked to War Handler Ashka and Overlord Mugg',
	);
	assert.equal(instances['the-barrow-deeps'].kind, 'raid');
	assert.deepEqual(instances['the-barrow-deeps'].levels, [null, 60, 60]);
	assert.equal(instances['hyjal-summit'].kind, 'raid');
	assert.deepEqual(instances['hyjal-summit'].levels, [null, 60, 60]);
});

// ---------------------------------------------------------------------------
// 9. World Map pins & Lookup dungeon level ranges prefer Dungeons journal range
//    and handle Forever dungeons where levels[1] (entry) is nil
// ---------------------------------------------------------------------------
test('Maps/Dungeons and Lookup/Sources display full level range for Forever dungeons with nil entry level', () => {
	const out = runLua(`
local Maps, L, C, D = Polestar.Maps, Polestar.Lookup, Polestar.Codex, Polestar.Dungeons
local inst = { key = "the-hall-of-thanes", name = "The Hall of Thanes", kind = "dungeon",
	levels = { nil, 13, 18 }, entrance = { map = 1455, x = 28.3, y = 47.6 } }
C.IsLoaded = function() return true end
C.Instance = function(k) return k == inst.key and inst or nil end
D.Get = function(k) return k == inst.key and { key = k, minLevel = 13, maxLevel = 18 } or nil end
local sub = L.Subtitle("instance", inst.key)
local lines = {}
local pin = Maps.BuildDungeonPins({ instances = { inst }, page = true })[1]
pin.tooltip({ SetText = function(_, t) lines[#lines + 1] = t end, AddLine = function(_, t) lines[#lines + 1] = t end })
emit({ sub = sub, tipLine = lines[2] })
`);
	assert.match(out.sub, /13-18/);
	assert.match(out.tipLine, /13.*18/);
});

// ---------------------------------------------------------------------------
// 10. activePre (PrevQuestID < 0) pack/decode + Pickup ordering/blocking &
//     journal-quests.json exclusions (3375, 96602)
// ---------------------------------------------------------------------------
test('activePre: packs as A<id>, decodes in Codex.lua, blocks once completed, respects minLevel, and orders Sovik after Nogg (#6157)', () => {
	const q2842 = {
		id: 2842, level: 35, minLevel: 20, faction: 'H', races: null, classes: null, zone: 1454,
		start: { npc: [3413], object: [], item: [] }, end: { npc: [7853], object: [] },
		pre: [], preAny: [], activePre: [2841], rewards: [], choices: [], objectives: [],
	};
	const files = emitPack({
		meta: { schema: 1 }, items: {}, npcs: {}, objects: {},
		quests: { 2842: q2842 }, instances: {}, zones: {}, factions: {}, spells: {}, frames: {},
	}, { version: '0', build: 'test' });
	const packedText = Object.values(files).join('\n');
	assert.match(packedText, /;A2841/, 'pack.js encodes activePre as A2841');

	const jq = loadJournalQuests();
	assert.ok(jq.some((r) => r.quest === 3375 && r.instance === 'uldaman' && r.exclude === true), '3375 excluded from uldaman');
	assert.ok(jq.some((r) => r.quest === 96602 && r.instance === 'city-of-dalaran' && r.exclude === true), '96602 excluded from city-of-dalaran');
	assert.ok(jq.some((r) => r.quest === 7761 && r.instance === 'blackrock-spire' && r.exclude === true), '7761 excluded from blackrock-spire while BWL is closed (#6148)');

	const qCorr = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'forever-db', 'corrections', 'quests.json'), 'utf8'));
	assert.deepEqual(qCorr['2842']?.set?.activePre, [2841], 'quests.json sets activePre [2841] on 2842 (#6157)');

	const out = runLua(`
local w, C, D, Lk = stub.world, Polestar.Codex, Polestar.Dungeons, Polestar.Lookup
w.level, w.race, w.raceName, w.faction = 25, "Orc", "Orc", "Horde"
w.class, w.className = "WARRIOR", "WARRIOR"
w.moveTo(1454, 75.0, 25.0)
Polestar.Compat.MapToWorld = function(m, px, py) return 1, (px or 0) * 10, (py or 0) * 10 end
Polestar.TravelCost = function(a, b) return math.abs((a.x or 0) - (b.x or 0)) + math.abs((a.y or 0) - (b.y or 0)) end
local NPCS = {
	[3412] = { id = 3412, name = "Nogg", spawns = { { map = 1454, x = 76.0, y = 25.0 } } },
	[3413] = { id = 3413, name = "Sovik", spawns = { { map = 1454, x = 75.1, y = 25.0 } } }, -- closer to player than Nogg!
	[7853] = { id = 7853, name = "Scooty", spawns = { { map = 1434, x = 27.0, y = 77.0 } } },
}
local QUESTS = {
	[2841] = { id = 2841, title = "Rig Wars", level = 35, minLevel = 25, faction = "H",
		start = { npc = { 3412 }, object = {}, item = {} }, ["end"] = { npc = { 3412 }, object = {} },
		objectives = {}, pre = {}, preAny = {} },
	[2842] = { id = 2842, title = "Chief Engineer Scooty", level = 35, minLevel = 20, faction = "H",
		start = { npc = { 3413 }, object = {}, item = {} }, ["end"] = { npc = { 7853 }, object = {} },
		objectives = {}, pre = {}, preAny = {}, activePre = { 2841 } },
}
local function pq(id, title, ml, npcId)
	local n = NPCS[npcId]
	local st = { kind = "npc", id = npcId, name = n.name, map = n.spawns[1].map, x = n.spawns[1].x, y = n.spawns[1].y }
	return { id = id, title = title, level = 35, minLevel = ml, faction = "H", start = st, finish = st }
end
local PAGE = { key = "gnomeregan", name = "Gnomeregan", map = 90, kind = "dungeon", minLevel = 24, maxLevel = 32,
	entrance = { map = 1426, x = 22.0, y = 38.7 },
	quests = { pq(2842, "Chief Engineer Scooty", 20, 3413), pq(2841, "Rig Wars", 25, 3412) } }
C.Ready = function() return true end
C.Quest = function(id) return QUESTS[id] end
C.Npc = function(id) return NPCS[id] end
C.Object = function() return nil end
C.Item = function() return nil end
D.Get = function(k) return k == PAGE.key and PAGE or nil end
D.Quests = function(k) return k == PAGE.key and PAGE.quests or {} end
D.Quest = function(k, id) for _, q in ipairs(PAGE.quests) do if q.id == id then return q end end end
D.Attunements = function() return {} end

-- 1. Level 25: even though Sovik is closer to player than Nogg, 2841 (Nogg) MUST come before 2842 (Sovik)!
local def25 = D.PickupGuide("gnomeregan")
local order = {}
for _, s in ipairs(def25.steps) do
	for _, g in ipairs(s.goals or {}) do
		if g.t == "accept" then order[#order + 1] = g.quest end
	end
end

-- 2. Level 22: 2842 waits for level 25 (inherited from 2841) instead of being taken.
w.level = 22
local plan22 = D.PickupPlan("gnomeregan")
local take22, wait22 = {}, {}
for _, t in ipairs(plan22.take) do take22[#take22 + 1] = t.quest.id end
for _, t in ipairs(plan22.waiting) do wait22[tostring(t.quest.id)] = t.level end

-- 3. Level 25 with 2841 already completed: 2842 is permanently closed and never offered.
w.level = 25
w.complete({ 2841 })
local blockAfterDone = Lk.QuestBlock(QUESTS[2842], Lk.PlayerInfo())
local planDone = D.PickupPlan("gnomeregan")
emit({ order = order, take22Count = #take22, wait22 = wait22, blockAfterDone = blockAfterDone, takeAfterDone = #planDone.take })
`);
	assert.deepEqual(out.order, [2841, 2842], 'Nogg (2841) ordered strictly before closer Sovik (2842)');
	assert.equal(out.take22Count, 0, 'neither 2841 nor 2842 taken at level 22');
	assert.equal(out.wait22['2842'], 25, '2842 inherits minLevel 25 from 2841');
	assert.equal(out.blockAfterDone, 'closed');
	assert.equal(out.takeAfterDone, 0);
});

// ---------------------------------------------------------------------------
// Release-data-gated verification against data/forever/codex
// ---------------------------------------------------------------------------
test('release data: attunementsOf builds drakefire-a with 99435, clean scarlet-key, and mallet altar step with 0 warnings', { skip: !HAS_RELEASE_DATA && 'no release data' }, () => {
	const dir = path.join(DATA, 'codex');
	const read = (n) => JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), 'utf8'));
	const real = {
		quests: read('quests'), items: read('items'), npcs: read('npcs'),
		objects: read('objects'), factions: read('factions'), instances: read('instances'),
	};
	const { byKey, warnings } = attunementsOf(real, { table: loadAttunementTable() });
	assert.deepEqual(warnings, []);
	const drakefireA = byKey['onyxias-lair'].find((a) => a.id === 'drakefire-a');
	assert.deepEqual(drakefireA.steps.find((s) => s.id === 6501).afterAny, [6403, 99435]);
	assert.equal(drakefireA.steps.find((s) => s.kind === 'drop').npc.id, 8891, 'normal BRD mob first, not portrait boss 9437');
	const scarlet = byKey['scarlet-monastery'].find((a) => a.id === 'scarlet-key');
	assert.equal(scarlet.steps.length, 1, 'only Doan\'s Strongbox, no bogus mob drops');
	assert.equal(scarlet.optional, true);
	const mallet = byKey.zulfarrak.find((a) => a.id === 'mallet');
	assert.equal(mallet.steps.length, 2);
	assert.equal(mallet.steps[1].kind, 'use');
	assert.equal(mallet.steps[1].at.id, 142180);
});
