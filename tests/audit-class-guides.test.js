'use strict';
// Regression tests for the Class guides audit (P0 blockers, Dungeon Set 2 and
// P1 UX fixes, Alliance Darkreaver expansion, and the Rogue level-50
// Zul'Farrak chain #6233).
//
// Structural tests parse the .guide files directly and run everywhere.
// Release-data compile checks gate on data/forever/professions.json.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseGuide } = require('../tools/lib/dsl/parse');
const { Diagnostics } = require('../tools/lib/dsl/diag');
const { compileSources, findGuideFiles, loadProjectData, OFFICIAL_DIR } = require('../tools/lib/dsl/project');
const { DATA } = require('./helpers/data');

const HAS_RELEASE_DATA = fs.existsSync(path.join(DATA, 'professions.json'));

function loadGuide(rel) {
	const file = path.join(OFFICIAL_DIR, rel);
	const diag = new Diagnostics();
	const ast = parseGuide(fs.readFileSync(file, 'utf8'), file, diag);
	const errors = diag.sorted().filter((d) => d.severity === 'error');
	assert.deepEqual(errors, [], `${rel} parses without errors`);
	return ast;
}

function hasWhen(step, pred) {
	return (step.when || []).some(pred);
}

function stepLevels(step) {
	return step.goals.filter((g) => g.verb === 'level').map((g) => g.level);
}

function maxStepLevel(step) {
	const lvls = stepLevels(step);
	return lvls.length ? Math.max(...lvls) : 0;
}

test('P0-1 & P1-9: Horde Call of Air hands in the Air Totem at 30, opens RFK at 32, binds Heed My Call, and guards Xanis', () => {
	const g = loadGuide('forever/class/shaman/call-of-air-horde.guide');

	const xanis = g.steps.find((s) => s.title === 'Xanis Flameweaver');
	assert.ok(xanis, 'Xanis Flameweaver step exists');
	assert.ok(hasWhen(xanis, (w) => w.k === 'turnedin' && w.neg && w.q === 96136), 'Xanis checks !turnedin 96136');
	assert.ok(hasWhen(xanis, (w) => w.k === 'turnedin' && w.neg && w.q === 1531), 'Xanis checks !turnedin 1531');

	const prateApproach = g.steps.find((s) => s.title === 'Prate Cloudseer' && s.goals.some((x) => x.verb === 'goto'));
	assert.ok(prateApproach, 'Prate Cloudseer approach step exists');
	assert.ok(maxStepLevel(prateApproach) <= 30, `Prate approach level <= 30 (got ${maxStepLevel(prateApproach)})`);

	const rfkAccept = g.steps.find((s) => s.goals.some((x) => x.verb === 'accept' && x.quest === 79360));
	assert.ok(rfkAccept, 'Elemental Aid accept step exists');
	assert.ok(maxStepLevel(rfkAccept) <= 32, `Elemental Aid accept level <= 32 (got ${maxStepLevel(rfkAccept)})`);

	const rfkTurnin = g.steps.find((s) => s.goals.some((x) => x.verb === 'turnin' && x.quest === 79360));
	assert.ok(rfkTurnin, 'Elemental Aid turnin step exists');
	assert.ok(maxStepLevel(rfkTurnin) <= 33, `Elemental Aid turnin level <= 33 (got ${maxStepLevel(rfkTurnin)})`);

	const steamPools = g.steps.find((s) => s.title === 'The steam pools');
	assert.ok(steamPools, 'The steam pools step exists');
	assert.ok(maxStepLevel(steamPools) <= 40, `steam pools level <= 40 (got ${maxStepLevel(steamPools)})`);
	const useTotems = steamPools.goals.find((x) => x.verb === 'use' && x.item === 268582);
	const collectEye = steamPools.goals.find((x) => x.verb === 'collect' && x.item === 212792);
	assert.ok(useTotems && useTotems.quest === 79366 && useTotems.oi === 1, 'use 268582 binds quest 79366.1');
	assert.ok(useTotems.optional, 'use 268582 is optional for group members');
	assert.ok(useTotems.explicitCoords, 'use 268582 carries coordinates');
	assert.ok(collectEye && collectEye.quest === 79366 && collectEye.oi === 1, 'collect 212792 binds quest 79366.1');
});

test('P0-2: Horde Warlock Succubus and Incubus does not block level 20-25 Warlocks on step Magar', () => {
	const g = loadGuide('forever/class/warlock/incubus-horde.guide');
	const magar = g.steps.find((s) => s.title === 'Magar');
	assert.ok(magar, 'Magar step exists');
	assert.ok(maxStepLevel(magar) <= 20, `Magar has no level > 20 gate (got ${maxStepLevel(magar)})`);
});

test('P0-3: Skyborne Horde Call of Fire has no level 13 wall on level 10 steps', () => {
	const g = loadGuide('forever/class/shaman/call-of-fire-horde.guide');
	const skyborneSteps = g.steps.filter((s) => s.only && s.only.races && s.only.races.includes('Skyborne'));
	assert.ok(skyborneSteps.length >= 5, 'Skyborne steps present');
	for (const s of skyborneSteps) {
		assert.ok(maxStepLevel(s) <= 10, `${s.title}: level <= 10 (got ${maxStepLevel(s)})`);
	}
});

test('P0-4 & P1-11: Forsaken Paladin Tyr\'s Watch accepts 91209 after turnin 91208, drops Bandarion level wall, and marks Symbol of Life optional', () => {
	const g = loadGuide('forever/class/paladin/tyrs-watch.guide');

	const coming = g.steps.find((s) => s.title === 'Coming to Terms');
	assert.ok(coming, 'Coming to Terms step exists');
	const turninIdx = coming.goals.findIndex((x) => x.verb === 'turnin' && x.quest === 91208);
	const acceptIdx = coming.goals.findIndex((x) => x.verb === 'accept' && x.quest === 91209);
	assert.ok(turninIdx >= 0 && acceptIdx > turninIdx, `accept 91209 (${acceptIdx}) comes after turnin 91208 (${turninIdx})`);

	const bandarion = g.steps.find((s) => s.title === 'Bandarion Keep');
	assert.ok(bandarion, 'Bandarion Keep step exists');
	assert.ok(maxStepLevel(bandarion) <= 8, 'Bandarion Keep turnin 91282 does not block level 8-10 players');

	const falgan = g.steps.find((s) => s.title === 'Deathguard Falgan');
	assert.ok(falgan, 'Deathguard Falgan step exists');
	const useSymbol = falgan.goals.find((x) => x.verb === 'use' && x.item === 6866);
	assert.ok(useSymbol && useSymbol.optional, 'use 6866 is optional');

	// Verify monotonic level holds across the entire guide.
	let maxLevel = 0;
	for (const s of g.steps) {
		for (const lvl of stepLevels(s)) {
			assert.ok(lvl >= maxLevel, `${s.title}: level ${lvl} does not drop below ${maxLevel}`);
			maxLevel = lvl;
		}
	}
});

test('P0-6: Horde Rogue Blade of Cunning excludes Skyborne in its race header', () => {
	const g = loadGuide('forever/class/rogue/blade-of-cunning-horde.guide');
	assert.deepEqual([...(g.header.races || [])].sort(), ['Orc', 'Scourge', 'Troll']);
});

test('P0-7 & P1-8: Druid Bear Form removes redundant complete 6001/6002 and fixes Skyborne Zephras Isle navigation', () => {
	const g = loadGuide('forever/class/druid/bear-form.guide');
	for (const s of g.steps) {
		for (const goal of s.goals) {
			assert.ok(!(goal.verb === 'complete' && (goal.quest === 6001 || goal.quest === 6002)), 'no redundant complete 6001/6002');
			if (goal.verb === 'use' && (goal.item === 15208 || goal.item === 15710)) {
				assert.ok(goal.optional, `use ${goal.item} is optional`);
			}
		}
	}

	for (const title of ['Skyboat from Dalaran', 'Skyboat from Thunder Bluff']) {
		const step = g.steps.find((s) => s.title === title);
		assert.ok(step, `${title} exists`);
		assert.ok(hasWhen(step, (w) => w.k === 'zone' && w.neg && w.name === 'Zephras Isle'), `${title} checks !zone "Zephras Isle"`);
	}

	const allianceDeparture = g.steps.findIndex((s) => s.title === 'Skycutter to Dalaran');
	const allianceChild = g.steps.findIndex((s) => s.title === 'Child of Nature' && s.only && s.only.factions && s.only.factions.includes('Alliance'));
	assert.ok(allianceDeparture >= 0 && allianceDeparture < allianceChild, 'Skycutter to Dalaran precedes Alliance Child of Nature');
	assert.ok(hasWhen(g.steps[allianceDeparture], (w) => w.k === 'zone' && !w.neg && w.name === 'Zephras Isle'), 'Skycutter to Dalaran requires zone "Zephras Isle"');
});

test('P1-4 & P1-6 & #6345: All 9 Dungeon Set 2 guides start at level 58 for solo pre-Bokk steps, stay monotonic (58->59->60), and mark group summon uses + consumed 22046 optional', () => {
	const classes = ['druid', 'hunter', 'mage', 'paladin', 'priest', 'rogue', 'shaman', 'warlock', 'warrior'];
	const optionalUses = new Set([22115, 21986, 22049, 22050, 22051, 22052, 22056, 22048]);
	for (const cls of classes) {
		const rel = `forever/class/${cls}/dungeon-set-2.guide`;
		const g = loadGuide(rel);
		assert.deepEqual(g.header.levels, { min: 58, max: 60 }, `${rel}: header levels are 58-60`);
		const allLevels = g.steps.flatMap((s) => stepLevels(s).map((lvl) => ({ title: s.title, lvl })));
		assert.ok(allLevels.length >= 30, `${rel}: has level holds`);
		assert.equal(allLevels[0].lvl, 58, `${rel}: first level hold is 58`);
		const ectoplasm = g.steps.filter((s) => /Ectoplasm/.test(s.title));
		assert.equal(ectoplasm.length, 3, `${rel}: has 3 ectoplasm steps`);
		for (const s of ectoplasm) {
			assert.deepEqual(stepLevels(s), [58], `${rel} step "${s.title}": holds at 58, not 59 (#6345)`);
		}
		const bokk = g.steps.find((s) => s.title === 'Magma Lord Bokk');
		assert.ok(bokk, `${rel}: has Magma Lord Bokk step`);
		assert.deepEqual(stepLevels(bokk), [59], `${rel}: Magma Lord Bokk (level 60 mob) holds at 59`);

		let maxLevel = 0;
		for (const { title, lvl } of allLevels) {
			assert.ok(lvl >= maxLevel, `${rel} step "${title}": level ${lvl} drops below ${maxLevel}`);
			maxLevel = lvl;
		}
		assert.equal(maxLevel, 60, `${rel}: reaches level 60`);

		let optionalUseCount = 0;
		let rightPieceCount = 0;
		for (const s of g.steps) {
			for (const goal of s.goals) {
				if (goal.verb === 'use' && optionalUses.has(goal.item)) {
					assert.ok(goal.optional, `${rel} step "${s.title}": use ${goal.item} must be optional`);
					optionalUseCount++;
				}
				if (goal.verb === 'collect' && goal.item === 22046) {
					assert.ok(goal.optional, `${rel} step "${s.title}": collect 22046 must be optional`);
					rightPieceCount++;
				}
			}
		}
		assert.equal(optionalUseCount, 16, `${rel}: all 16 group/revealer use goals marked optional`);
		assert.equal(rightPieceCount, 1, `${rel}: consumed Right Piece 22046 marked optional`);
	}
});

test('P1-7, P1-10 & P1-12: Skyborne Hunter, Eye of Bhossca, Warrior stance/WW, and manual use traps fixed', () => {
	// P1-7: Taming the Beast (Alliance)
	const hunter = loadGuide('forever/class/hunter/taming-the-beast-alliance.guide');
	for (const title of ['Josephine Carson in Goldshire', 'Rockhide Boar', 'Gray Forest Wolf', 'Young Forest Bear']) {
		const s = hunter.steps.find((x) => x.title === title);
		assert.ok(s, `${title} exists`);
		assert.ok(hasWhen(s, (w) => w.k === 'turnedin' && w.neg && w.q === 94978), `${title} guards !turnedin 94978`);
		assert.ok(hasWhen(s, (w) => w.k === 'onquest' && w.neg && (Array.isArray(w.q) ? w.q.includes(94978) : w.q === 94978)), `${title} guards !onquest 94978`);
	}

	// P1-10: The Eye of Bhossca has a visible intro step before 78307 is turned in
	const eye = loadGuide('forever/class/rogue/the-eye-of-bhossca.guide');
	const preStep = eye.steps.find((s) => hasWhen(s, (w) => w.k === 'turnedin' && w.neg && w.q === 78307));
	assert.ok(preStep, 'The Eye of Bhossca shows a prerequisite step before 78307 is turned in');

	// P1-12: Warrior stance cross-branch guards
	const haggard = loadGuide('forever/class/warrior/haggards-weapons.guide');
	for (const title of ['Bartleby', 'Marshal Haggard', 'Dead-tooth Jack', 'Back to Marshal Haggard']) {
		const s = haggard.steps.find((x) => x.title === title);
		assert.ok(hasWhen(s, (w) => w.k === 'turnedin' && w.neg && w.q === 1678), `${title} guards !turnedin 1678`);
		assert.ok(hasWhen(s, (w) => w.k === 'turnedin' && w.neg && w.q === 1683), `${title} guards !turnedin 1683`);
	}

	const heirloom = loadGuide('forever/class/warrior/heirloom-weapon.guide');
	for (const title of ['Deathguard Dillinger', 'Ulag the Cleaver', 'Coleman Farthing', 'The Agamand Family Crypt', 'Back to Coleman Farthing']) {
		const s = heirloom.steps.find((x) => x.title === title);
		assert.ok(hasWhen(s, (w) => w.k === 'turnedin' && w.neg && w.q === 1498), `${title} guards !turnedin 1498`);
	}

	// P1-12: Whirlwind Weapon Bath'rah turn-in / Cyclonian accept not held at 39
	const ww = loadGuide('forever/class/warrior/whirlwind-weapon.guide');
	const bathrah = ww.steps.find((s) => s.title === "Bath'rah the Windwatcher");
	assert.ok(maxStepLevel(bathrah) <= 32, 'Bath\'rah turnin 1791 / accept 1712 is not gated at 39');

	// P1-12: Call of Water Horde Water Sapta optional + placed
	const water = loadGuide('forever/class/shaman/call-of-water-horde.guide');
	const minorWater = water.steps.find((s) => s.title === 'The Minor Manifestation of Water');
	const sapta = minorWater.goals.find((x) => x.verb === 'use' && x.item === 6637);
	assert.ok(sapta && sapta.optional && sapta.explicitCoords, 'Water Sapta use 6637 is optional with coords');

	// P1-12: Other bare manual use goals marked optional
	const bareUses = [
		['forever/class/druid/aquatic-form.guide', 15877],
		['forever/class/warlock/shard-of-the-green-flame.guide', 18626],
		['forever/class/warrior/quelserrar.guide', 18489],
		['forever/class/hunter/rhokdelar.guide', 18707],
		['forever/class/mage/atiesh.guide', 22726],
		['forever/class/mage/atiesh.guide', 22737],
		['forever/class/rogue/poisons-horde.guide', 8051],
	];
	for (const [rel, item] of bareUses) {
		const g = loadGuide(rel);
		const matching = g.steps.flatMap((s) => s.goals.filter((x) => x.verb === 'use' && x.item === item));
		assert.ok(matching.length >= 1, `${rel}: use ${item} exists`);
		for (const u of matching) assert.ok(u.optional, `${rel}: use ${item} is optional`);
	}
});

test('Batch D: Shaman Darkreaver supports both Horde (7667->8258) and Alliance Dwarf (97168->97169)', () => {
	const g = loadGuide('forever/class/shaman/darkreaver.guide');
	assert.equal(g.header.faction, undefined, 'darkreaver.guide is cross-faction (no faction lock)');
	const accepts = g.steps.flatMap((s) => s.goals.filter((x) => x.verb === 'accept').map((x) => x.quest));
	const turnins = g.steps.flatMap((s) => s.goals.filter((x) => x.verb === 'turnin').map((x) => x.quest));
	for (const q of [7667, 8258, 97168, 97169]) {
		assert.ok(accepts.includes(q), `accepts ${q}`);
		assert.ok(turnins.includes(q), `turns in ${q}`);
	}
	const ossuary = g.steps.find((s) => s.title === 'The Great Ossuary');
	assert.ok(ossuary, 'shared Great Ossuary step exists');
	assert.ok(ossuary.goals.some((x) => x.verb === 'collect' && x.item === 18880 && x.quest === 97169), 'Alliance collects 18880 for 97169');
	assert.ok(ossuary.goals.some((x) => x.verb === 'collect' && x.item === 18880 && x.quest === 8258), 'Horde collects 18880 for 8258');
});

test('Batch D (#6233): Rogue level-50 Zul\'Farrak class guide routes 80526->80411->80453->80454->80455', () => {
	const g = loadGuide('forever/class/rogue/the-talisman-of-kazdor.guide');
	assert.equal(g.header.category, 'Class');
	assert.deepEqual(g.header.classes, ['ROGUE']);
	assert.deepEqual(g.header.levels, { min: 49, max: 50 });
	assert.ok(g.header.reward.some((r) => r.item === 219343), 'rewards Filcher\'s Cowl (219343)');

	const order = [];
	for (const s of g.steps) {
		for (const goal of s.goals) {
			if (goal.verb === 'accept' || goal.verb === 'turnin') order.push(`${goal.verb}:${goal.quest}`);
		}
	}
	assert.deepEqual(order, [
		'accept:80526',
		'turnin:80526',
		'accept:80411',
		'turnin:80411',
		'accept:80453',
		'turnin:80453',
		'accept:80454',
		'turnin:80454',
		'accept:80455',
		'turnin:80455',
	]);

	// Verify ClassQuestList.lua includes the new guide and its quests.
	const lua = fs.readFileSync(path.join(__dirname, '..', 'addon', 'Polestar', 'Core', 'ClassQuestList.lua'), 'utf8');
	assert.ok(lua.includes('forever/class/rogue/the-talisman-of-kazdor'), 'ClassQuestList.lua lists the-talisman-of-kazdor');
	for (const q of [80411, 80453, 80454, 80455, 80526, 97168, 97169]) {
		assert.ok(lua.includes(` ${q} `), `ClassQuestList.lua lists optional quest ${q}`);
	}
});

test('all Class guides compile with 0 errors and the new/expanded Batch D guides have 0 warnings', { skip: !HAS_RELEASE_DATA && 'no release data (data/forever/professions.json)' }, () => {
	const diag = new Diagnostics();
	const data = loadProjectData(DATA, diag);
	const all = findGuideFiles(OFFICIAL_DIR).filter((f) => f.startsWith('forever/class/'));
	const sources = all.map((rel) => {
		const abs = path.join(OFFICIAL_DIR, rel);
		return { source: rel, file: path.relative(process.cwd(), abs), text: fs.readFileSync(abs, 'utf8') };
	});
	compileSources(sources, data, diag, { pack: 'forever', packDir: OFFICIAL_DIR });
	const sorted = diag.sorted();
	const errors = sorted.filter((d) => d.severity === 'error');
	assert.deepEqual(errors, [], `0 compiler errors across ${all.length} class guides`);

	for (const cleanFile of [
		'guides/forever/class/shaman/darkreaver.guide',
		'guides/forever/class/rogue/the-talisman-of-kazdor.guide',
		'guides/forever/class/druid/bear-form.guide',
		'guides/forever/class/shaman/call-of-fire-horde.guide',
		'guides/forever/class/shaman/call-of-water-horde.guide',
		'guides/forever/class/rogue/blade-of-cunning-horde.guide',
	]) {
		const warns = sorted.filter((d) => d.file === cleanFile);
		assert.deepEqual(warns, [], `${cleanFile} has 0 compiler warnings`);
	}
});
