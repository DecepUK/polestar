'use strict';
// Where a Lookup or Free mode collect step goes for a dropped quest item (Lookup/Guide.lua itemSpot): the source
// whose spawns give the most of what is still wanted, not the best single chance (#5229, king_iix: Improved
// Quality's ten Rage Scar Yeti Hides pointed at the one Lurking Feral Scar, 37%, in another part of Feralas,
// while 23 people in players' recordings looted them from the Rage Scar yetis in their cave, 26% each). One item
// still goes to the best chance: a named mob that always drops it beats a camp that rarely does.
// Synthetic Codex (tests/fixtures/codex/lookup.json).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');
const { writeCodexPack } = require('./helpers/codex');
const { luaValue } = require('../tools/lib/playtest');

const QUEST = 9980;
const HIDE = 8080;
const LONE = 5080; // one spawn, 37%
const CAMP = 5081; // eight spawns, 26%

function fixture(count) {
	const codex = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/codex/lookup.json'), 'utf8'));
	const npc = (id, name, spawns) => ({ id, name, level: 20, levelMax: null, faction: null, rare: false, elite: false, boss: false,
		instance: null, roles: [], spawns });
	codex.npcs[LONE] = npc(LONE, 'Lurking Yeti', [{ map: 9001, x: 70, y: 70, f: 'e' }]);
	codex.npcs[CAMP] = npc(CAMP, 'Cave Yeti', [30, 31, 32, 33, 34, 35, 36, 37].map((x) => ({ map: 9001, x, y: 30, f: 'e' })));
	codex.items[HIDE] = { id: HIDE, name: 'Yeti Hide', quality: 1, kind: 'item', spell: null, reqLevel: null,
		sources: [{ type: 'drop', npc: LONE, chance: 37, from: ['client'] }, { type: 'drop', npc: CAMP, chance: 26, from: ['client'] }] };
	codex.quests[QUEST] = { id: QUEST, title: 'Improved Hides', level: 20, minLevel: 10, faction: 'A', races: null, classes: null,
		start: { npc: [5008], object: [], item: [] }, end: { npc: [5008], object: [] }, pre: [], preAny: [], zone: 9001, rewards: [], choices: [],
		objectives: [{ type: 'item', id: HIDE, count, text: 'Yeti Hide' }] };
	return codex;
}

// The quest's Lookup guide: where its collect goal points.
function spot(count, opts = {}) {
	const { compact = false, split = false, noTravel = false, setup = '' } =
		typeof opts === 'string' ? { setup: opts } : opts;
	const codex = fixture(count);
	if (split) {
		codex.npcs[CAMP].spawns = [codex.npcs[CAMP].spawns[0], { map: 9001, x: 98, y: 98, f: 'e' }];
		codex.items[HIDE].sources[0].chance = 70;
	} else if (compact) codex.npcs[CAMP].spawns = codex.npcs[CAMP].spawns.slice(0, 1);
	const pack = writeCodexPack(codex);
	const maps = Object.entries(codex.frames).map(([id, frame]) => `w.addMap(${id}, ${luaValue({ name: codex.zones[id].name, ...frame })})`).join('\n');
	try {
		return runAddon({
			stubs: ['stub_world.lua'],
			before: `${pack.stubLua}\nlocal w = stub.world\n${maps}\nw.level = 20\nw.race, w.raceName, w.faction = "Human", "Human", "Alliance"\nw.class, w.className = "WARRIOR", "Warrior"\nw.moveTo(9001, 50, 50)`,
			addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Lookup/Lookup.xml', 'Dungeons/Dungeons.xml', 'Quests/AuctionBuys.lua'] }],
			login: true,
			script: `assert(Polestar.Codex.Load())
-- The JS fixture packer omits the full spawn count carried by the released Codex.
if ${compact || split} then Polestar.Codex.Npc(${CAMP}).spawnCount = 8 end
if ${noTravel} then
	local nearest = Polestar.Lookup.Nearest
	Polestar.Lookup.Nearest = function(...) return (nearest(...)) end
end
${setup}
local E = Polestar.Engine
local id, reason = Polestar.Lookup.Guide("quest", ${QUEST})
assert(id, "not opened: " .. tostring(reason))
local out
for _, step in ipairs(E.GetGuide().steps) do
	for _, goal in ipairs(step.goals) do
		if goal.t == "collect" and goal.item == ${HIDE} then out = { x = goal.x, y = goal.y } end
	end
end
emit(out or {})`,
		}).emitted[0];
	} finally {
		pack.cleanup();
	}
}

test('ten hides: the step goes to the camp of eight that drop it at 26%, not the lone mob at 37% (#5229)', () => {
	const at = spot(10);
	assert.equal(at.y, 30, JSON.stringify(at));
	assert.ok(at.x >= 30 && at.x <= 37, JSON.stringify(at));
});

test('one hide: the best chance still wins', () => {
	assert.deepEqual(spot(1), { x: 70, y: 70 });
});

for (const noTravel of [false, true]) {
	test(`a distant second camp does not supply the first camp's full count (#5604, noTravel=${noTravel})`, () => {
		assert.deepEqual(spot(10, { split: true, noTravel }), { x: 70, y: 70 });
	});
	test(`a camp represented by one point still supplies multiple drops (#5604, noTravel=${noTravel})`, () => {
		assert.deepEqual(spot(10, { compact: true, noTravel }), { x: 30, y: 30 });
		assert.deepEqual(spot(1, { compact: true, noTravel }), { x: 70, y: 70 });
	});
}

test('travel cost keeps local spiders ahead of distant higher-chance droppers (#6446)', () => {
	const fs = require('node:fs');
	const path = require('node:path');
	const codex = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/codex/lookup.json'), 'utf8'));
	const LEG = 8899;
	const QUEST_CAKES = 9998;
	const localSpawns = Array.from({ length: 8 }, (_, i) => ({ map: 9001, x: 46 + i * 0.5, y: 52, f: 'e' }));
	const farSpawns = Array.from({ length: 8 }, (_, i) => ({ map: 9002, x: 80 + i * 0.5, y: 50, f: 'e' }));
	codex.npcs[5901] = { id: 5901, name: 'Local Spider', level: 20, levelMax: null, faction: null, rare: false, elite: false, boss: false, instance: null, roles: [], spawns: localSpawns };
	codex.npcs[5902] = { id: 5902, name: 'Far Spider', level: 20, levelMax: null, faction: null, rare: false, elite: false, boss: false, instance: null, roles: [], spawns: farSpawns };
	codex.items[LEG] = { id: LEG, name: 'Spider Leg', quality: 1, kind: 'item', spell: null, reqLevel: null, sources: [
		{ type: 'drop', npc: 5902, chance: 40, from: ['questie'] },
		{ type: 'drop', npc: 5901, chance: 36, from: ['questie'] },
	] };
	codex.items[8898] = { id: 8898, name: 'Spider Starter', quality: 1, kind: 'item', spell: null, reqLevel: null, sources: [] };
	codex.quests[QUEST_CAKES] = { id: QUEST_CAKES, title: 'Spider Cakes', level: 20, minLevel: 15, faction: 'A', races: null, classes: null,
		start: { npc: [], object: [], item: [8898] }, end: { npc: [5008], object: [] }, pre: [], preAny: [], zone: 9001, rewards: [], choices: [],
		objectives: [{ type: 'item', id: LEG, count: 6, text: 'Spider Leg' }] };
	const pack = writeCodexPack(codex);
	const maps = Object.entries(codex.frames).map(([id, frame]) => `w.addMap(${id}, ${luaValue({ name: codex.zones[id].name, ...frame })})`).join('\n');
	try {
		const out = runAddon({
			stubs: ['stub_world.lua'],
			before: `${pack.stubLua}\nlocal w = stub.world\n${maps}\nw.level = 20\nw.race, w.raceName, w.faction = "Human", "Human", "Alliance"\nw.class, w.className = "PRIEST", "Priest"\nw.moveTo(9001, 50, 50)`,
			addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Lookup/Lookup.xml', 'Dungeons/Dungeons.xml'] }],
			login: true,
			script: `assert(Polestar.Codex.Load())
w.accept(${QUEST_CAKES}, { 6 }, "Spider Cakes")
local nearStep = Polestar.Lookup.QuestStep(Polestar.Codex.Quest(${QUEST_CAKES}), { map = 9001, x = 50, y = 50 }, { direct = true })
local farStep = Polestar.Lookup.QuestStep(Polestar.Codex.Quest(${QUEST_CAKES}), { map = 9002, x = 80, y = 50 }, { direct = true })
local res = {}
for _, g in ipairs(nearStep.goals) do if g.t == "collect" and g.item == ${LEG} then res.near = { map = g.map, from = g.from, fromId = g.fromId } end end
for _, g in ipairs(farStep.goals) do if g.t == "collect" and g.item == ${LEG} then res.far = { map = g.map, from = g.from, fromId = g.fromId } end end
emit(res)`,
		}).emitted[0];
		assert.deepEqual(out.near, { map: 9001, from: 'Local Spider', fromId: 5901 });
		assert.deepEqual(out.far, { map: 9002, from: 'Far Spider', fromId: 5902 });
	} finally {
		pack.cleanup();
	}
});

test('lookup item guide from a multi-spawn world object attaches all zone spawn spots (#6906)', () => {
	const fs = require('node:fs');
	const path = require('node:path');
	const codex = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/codex/lookup.json'), 'utf8'));
	const ITEM_ID = 12938;
	const OBJ_ID = 176213;
	codex.objects[OBJ_ID] = {
		id: OBJ_ID, name: 'Blood of Heroes', instance: null,
		spawns: [
			{ map: 9001, x: 20, y: 20, f: 'e' },
			{ map: 9001, x: 40, y: 30, f: 'e' },
			{ map: 9001, x: 60, y: 50, f: 'e' },
			{ map: 9001, x: 75, y: 70, f: 'e' },
		],
	};
	codex.items[ITEM_ID] = {
		id: ITEM_ID, name: 'Blood of Heroes', quality: 1, kind: 'item', spell: null, reqLevel: null,
		sources: [{ type: 'object', object: OBJ_ID, chance: 100, from: ['questie'] }],
	};
	const pack = writeCodexPack(codex);
	const maps = Object.entries(codex.frames).map(([id, frame]) => `w.addMap(${id}, ${luaValue({ name: codex.zones[id].name, ...frame })})`).join('\n');
	try {
		const out = runAddon({
			stubs: ['stub_world.lua'],
			before: `${pack.stubLua}\nlocal w = stub.world\n${maps}\nw.level = 60\nw.race, w.raceName, w.faction = "Human", "Human", "Alliance"\nw.class, w.className = "WARRIOR", "Warrior"\nw.moveTo(9001, 22, 22)`,
			addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Lookup/Lookup.xml', 'Dungeons/Dungeons.xml'] }],
			login: true,
			script: `assert(Polestar.Codex.Load())
local g = Polestar.Lookup.BuildGuide("item", ${ITEM_ID}, 1)
assert(g and g.steps and g.steps[1], "built item guide")
local s = g.steps[#g.steps]
local goals = {}
for _, gl in ipairs(s.goals) do
	goals[#goals + 1] = { t = gl.t, spots = gl.spots and #gl.spots or 0 }
end
emit(goals)`,
		}).emitted[0];
		assert.ok(!out.some((g) => g.t === 'goto'), `multi-spawn object drops single-point goto: ${JSON.stringify(out)}`);
		const interact = out.find((g) => g.t === 'interact');
		const collect = out.find((g) => g.t === 'collect');
		assert.ok(interact && interact.spots >= 3, `interact carries zone spawn spots: ${JSON.stringify(out)}`);
		assert.ok(collect && collect.spots >= 3, `collect carries zone spawn spots: ${JSON.stringify(out)}`);
	} finally {
		pack.cleanup();
	}
});

test('#5427: a recorded material pickup near a friendly auctioneer wins over incidental drops', () => {
	const setup = `
local C = Polestar.Codex
local o = C.Quest(${QUEST}).objectives[1]
o.map, o.x, o.y = 9001, 50, 50
Polestar.Compat.ItemKind = function() return 7 end
local old = C.Npc
C.WithRole = function() return { 123 } end
local auctioneer = { faction = "A", spawns = { { map = 9001, x = 50, y = 50 } } }
C.Npc = function(id) if id == 123 then return auctioneer end return old(id) end`;
	assert.deepEqual(spot(10, setup), { x: 50, y: 50 });
	assert.equal(spot(10, setup + '\nauctioneer.faction = "H"').y, 30);
	assert.equal(spot(10, setup + '\nPolestar.Compat.ItemKind = function() return 12 end').y, 30);
});
