'use strict';
// In-route dungeon run fixes:
// - `enter "City of Dalaran"` resolves to dungeon area 16544 (RuinsofDalaran)
// - All 15 in-route dungeon runs carry level-floor gates matching codex/journal.json
// - Shared solo goals stay ungated for under-floor runners (Deadmines turnin 155 + Lakeshire flight)
// - Off-route dungeon branch travel steps carry the run's level-floor gate
// - Four stacked-floor dungeon entrances carry recorded coordinates and z heights

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DATA } = require('./helpers/data');
const { goalArea } = require('../tools/lib/dsl/places');
const { loadData } = require('../tools/lib/dsl/data');
const { compileSources, OFFICIAL_DIR } = require('../tools/lib/dsl/project');
const { lowestLevel } = require('./helpers/guides-reported');

const hasReleaseData = fs.existsSync(path.join(DATA, 'professions.json'));
const skipRelease = hasReleaseData ? false : 'requires release data (data/forever/professions.json)';

test('goalArea disambiguates enter "City of Dalaran" to the parent dungeon area (16544)', () => {
	const a1 = { id: 16544, name: 'City of Dalaran', c: 2959, parent: 0 };
	const a2 = { id: 16560, name: 'City of Dalaran', c: 2959, parent: 0 };
	const sub = { id: 16558, name: 'Dalaran', c: 2959, parent: 16544 };
	const areas = {
		byId: new Map([[16544, a1], [16560, a2], [16558, sub]]),
		byName: new Map([
			['city of dalaran', [a1, a2]],
			['dalaran', [sub]],
		]),
	};
	const fakeData = { areas, zone: () => ({ areaId: 36 }) };
	assert.equal(goalArea(fakeData, { t: 'enter', location: 'City of Dalaran', map: 1416 }), 16544);
	// Non-enter verbs keep strict disambiguation so goto/fly are unaffected.
	assert.equal(goalArea(fakeData, { t: 'goto', text: 'City of Dalaran', map: 1416 }), undefined);
});

test('data/goal-heights.json records floor heights for the four stacked-floor in-route entrances', () => {
	const heights = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'goal-heights.json'), 'utf8')).points;
	const find = (map, x, y) => heights.find((p) => p.map === map && p.x === x && p.y === y);
	assert.equal(find(1455, 28.2, 47.7)?.z, 399, 'The Hall of Thanes');
	assert.equal(find(1437, 50.7, 61.1)?.z, 140, 'Excavation Site: Wetlands');
	assert.equal(find(1427, 26.8, 72.6)?.z, 167, 'Blackrock Depths');
	assert.equal(find(1413, 46.6, 35.7)?.z, 87, 'Wailing Caverns');
});

test('every in-route dungeon run carries its Codex level-floor gate and updated entrance coords/heights', { skip: skipRelease }, () => {
	const data = loadData(DATA);
	const runs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'dungeon-runs.json'), 'utf8')).runs;
	const journal = JSON.parse(fs.readFileSync(path.join(DATA, 'codex', 'journal.json'), 'utf8')).dungeons;
	const dk = (s) => String(s).trim().toLowerCase().replace(/^the\s+/, '');
	const byName = {};
	for (const [k, d] of Object.entries(journal)) {
		byName[dk(d.name)] = d;
		if (k === 'stormwind-stockade') byName.stockade = d;
	}
	const compiledCache = new Map();
	const compile = (guide) => {
		if (!compiledCache.has(guide)) {
			const file = path.join(OFFICIAL_DIR, `${guide}.guide`);
			const { guides } = compileSources([{ file, text: fs.readFileSync(file, 'utf8') }], data);
			assert.equal(guides.length, 1, `${guide} compiles`);
			compiledCache.set(guide, guides[0]);
		}
		return compiledCache.get(guide);
	};

	for (const r of runs) {
		const ji = byName[dk(r.dungeon)];
		assert.ok(ji && typeof ji.floor === 'number', `${r.dungeon} has a Codex floor`);
		assert.equal(r.run.gate, ji.floor, `${r.dungeon} (${r.faction}): run.gate matches Codex floor ${ji.floor}`);
		const step = compile(r.run.guide).steps.find((s) => (s.when || []).some((p) => p.k === 'dungeon' && !p.neg && dk(p.name) === dk(r.dungeon)) && s.goals.some((g) => g.t === 'enter'));
		assert.ok(step, `${r.run.guide}: run step for ${r.dungeon}`);
		assert.ok(lowestLevel(step) + 1e-9 >= ji.floor, `${r.run.guide}: "${step.title}" gate ${lowestLevel(step)} >= floor ${ji.floor}`);
	}

	// Both City of Dalaran enter goals resolve area = 16544.
	for (const guide of ['forever/alliance/30-40/05-arathi-highlands', 'forever/horde/30-40/01-hillsbrad-foothills']) {
		const enter = compile(guide).steps.flatMap((s) => s.goals).find((g) => g.t === 'enter' && g.location === 'City of Dalaran');
		assert.ok(enter, `${guide}: enter "City of Dalaran"`);
		assert.equal(enter.area, 16544, `${guide}: City of Dalaran resolves to area 16544`);
	}

	// Four stacked-floor entrances compile with the recorded coordinates and floor z.
	const expectEntrances = [
		['forever/alliance/02-westfall', 'The Hall of Thanes', 1455, 28.2, 47.7, 399],
		['forever/alliance/06-wetlands', 'Excavation Site: Wetlands', 1437, 50.7, 61.1, 140],
		['forever/horde/50-60/04-azshara', 'Blackrock Depths', 1427, 26.8, 72.6, 167],
		['forever/horde/02-the-barrens', 'Wailing Caverns', 1413, 46.6, 35.7, 87],
	];
	for (const [guide, loc, map, x, y, z] of expectEntrances) {
		const enter = compile(guide).steps.flatMap((s) => s.goals).find((g) => g.t === 'enter' && g.location === loc);
		assert.ok(enter, `${guide}: enter "${loc}"`);
		assert.deepEqual([enter.map, enter.x, enter.y, enter.z], [map, x, y, z], `${guide}: ${loc} coords and z`);
	}

	// Deadmines shared solo goals remain ungated for players under 20.3.
	const lochSteps = compile('forever/alliance/03-loch-modan').steps;
	const dmTurnin155 = lochSteps.find((s) => (s.when || []).some((p) => p.k === 'dungeon' && !p.neg && dk(p.name) === 'deadmines') && s.goals.some((g) => g.t === 'turnin' && g.quest === 155));
	const dmFlyLakeshire = lochSteps.find((s) => (s.when || []).some((p) => p.k === 'dungeon' && !p.neg && dk(p.name) === 'deadmines') && s.goals.some((g) => g.t === 'fly' && g.location === 'Lakeshire'));
	assert.ok(dmTurnin155 && lowestLevel(dmTurnin155) === 1, 'Deadmines branch keeps turnin 155 ungated');
	assert.ok(dmFlyLakeshire && lowestLevel(dmFlyLakeshire) === 1, 'Deadmines branch keeps fly Lakeshire ungated');

	// Off-route dungeon branch travel steps carry the dungeon floor gate.
	const westfallSteps = compile('forever/alliance/02-westfall').steps;
	for (const title of ['Tram to Ironforge', 'Back to Stormwind City']) {
		const s = westfallSteps.find((x) => x.title === title && (x.when || []).some((p) => p.k === 'dungeon' && dk(p.name) === 'hall of thanes'));
		assert.ok(s && lowestLevel(s) === 14.7, `02-westfall "${title}" gated at 14.7`);
	}
	const sepulcher = compile('forever/horde/05-stonetalon-mountains').steps.find((x) => x.title === 'The Sepulcher' && (x.when || []).some((p) => p.k === 'dungeon' && dk(p.name) === 'ruins of lordaeron'));
	assert.ok(sepulcher && lowestLevel(sepulcher) === 18.2, '05-stonetalon-mountains Ruins of Lordaeron travel step gated at 18.2');
});
