'use strict';
// Regression tests for the Reputation guides audit fixes and Skyborne faction guides (#6204).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DATA } = require('../tools/lib/paths');
const { loadData } = require('../tools/lib/dsl/data');
const { parseGuide } = require('../tools/lib/dsl/parse');
const { resolveGuide } = require('../tools/lib/dsl/resolve');
const { validateGuides } = require('../tools/lib/dsl/validate');
const { Diagnostics } = require('../tools/lib/dsl/diag');

const REP_DIR = path.join(__dirname, '..', 'guides', 'forever', 'reputation');
const skip = !fs.existsSync(path.join(DATA, 'professions.json'));

let cachedData = null;
function refData() {
	if (!cachedData) cachedData = loadData(DATA);
	return cachedData;
}

function readGuide(name) {
	return fs.readFileSync(path.join(REP_DIR, name), 'utf8');
}

function compileOne(name) {
	const data = refData();
	const diag = new Diagnostics();
	const file = path.join('guides', 'forever', 'reputation', name);
	const ast = parseGuide(readGuide(name), file, diag);
	assert.ok(ast, `${name} should parse`);
	const guide = resolveGuide(ast, data, diag, { pack: { id: 'forever' }, author: 'Polestar' });
	validateGuides([guide], data, diag);
	return { guide, diag };
}

function allGoals(guide) {
	return guide.steps.flatMap((step) => step.goals.map((goal) => ({ step, goal })));
}

test('stormwind.guide: Stockade goals resolve to Stormwind City (map 1453) and Fargodeep Mine has coords', { skip }, () => {
	const { guide, diag } = compileOne('stormwind.guide');
	assert.equal(diag.errors.length, 0);
	assert.equal(diag.warnings.length, 0);
	const stockade = guide.steps.find((s) => s.title === 'Inside the Stockade');
	assert.ok(stockade, 'Inside the Stockade step exists');
	for (const g of stockade.goals) {
		if (g.t === 'kill' || g.t === 'collect') {
			assert.equal(g.map, 1453, `Stockade goal ${g.t} ${g.npc || g.item} resolves to Stormwind City (1453), not Elwynn (1429)`);
		}
	}
	const list = allGoals(guide);
	const fargodeep = list.find(({ goal }) => goal.t === 'complete' && goal.quest === 62);
	assert.ok(fargodeep && fargodeep.goal.map === 1429, 'complete 62 has Elwynn coordinates');
	const book = list.find(({ goal }) => goal.t === 'collect' && goal.item === 247834);
	assert.ok(book && book.goal.optional, 'Nibbled-On Book collect is optional');
});

test('darkspear-islands.guide: 0 lint warnings, accurate once-per-character tips, live repeatables and Brelinda spawn', { skip }, () => {
	const { guide, diag } = compileOne('darkspear-islands.guide');
	assert.equal(diag.errors.length, 0);
	assert.equal(diag.warnings.length, 0, `unexpected warnings: ${diag.warnings.map((w) => w.message).join('; ')}`);

	const src = readGuide('darkspear-islands.guide');
	assert.doesNotMatch(src, /first time in each bracket/i);
	assert.doesNotMatch(src, /Each new bracket .* brings a new first win/i);

	const list = allGoals(guide);
	for (const qid of [98888, 98890, 98892, 98894, 98896, 98898, 98900, 98902]) {
		const hit = list.find(({ goal }) => goal.t === 'turnin' && goal.quest === qid && goal.direct);
		assert.ok(hit, `repeatable mark quest ${qid} is present as turnin direct`);
	}
	const brelinda = list.find(({ goal }) => goal.t === 'accept' && goal.quest === 98905);
	assert.ok(brelinda && brelinda.goal.map === 1413 && Math.abs(brelinda.goal.x - 63.33) < 0.2, 'Brelinda McFarry uses live spawn');
});

test('orgrimmar.guide and darkspear-trolls.guide: Blood and Thunder (98325) precedes Warlord\'s Command (4903)', { skip }, () => {
	for (const name of ['orgrimmar.guide', 'darkspear-trolls.guide']) {
		const { guide, diag } = compileOne(name);
		assert.equal(diag.errors.length, 0, `${name}: 0 errors`);
		assert.equal(diag.warnings.length, 0, `${name}: 0 warnings`);
		const list = allGoals(guide);
		const acc98325 = list.findIndex(({ goal }) => goal.t === 'accept' && goal.quest === 98325);
		const ti98325 = list.findIndex(({ goal }) => goal.t === 'turnin' && goal.quest === 98325);
		const acc4903 = list.findIndex(({ goal }) => goal.t === 'accept' && goal.quest === 4903);
		assert.ok(acc98325 >= 0 && ti98325 > acc98325 && acc4903 > ti98325, `${name}: 98325 accepted and turned in before 4903`);
	}
	const { guide: org } = compileOne('orgrimmar.guide');
	const rfc = allGoals(org).find(({ goal }) => goal.t === 'complete' && goal.quest === 5728);
	assert.ok(rfc && rfc.goal.map === 1454, 'orgrimmar.guide: complete 5728 has Ragefire Chasm coords');
	assert.doesNotMatch(readGuide('darkspear-trolls.guide'), /Turroc/);
});

test('centaur-clans.guide: Valley of Bones steps have coordinates and Conqueror\'s Helm objective', { skip }, () => {
	const { guide, diag } = compileOne('centaur-clans.guide');
	assert.equal(diag.errors.length, 0);
	const list = allGoals(guide);
	for (const qid of [93045, 93125, 93196]) {
		assert.ok(!list.some(({ goal }) => goal.t === 'complete' && goal.quest === qid), `no 0-objective complete for ${qid}`);
	}
	const staff = list.find(({ goal }) => goal.t === 'use' && goal.item === 254870);
	assert.ok(staff && staff.goal.map === 1443, 'use 254870 (Proof of Concept) has coordinates');
	const check = list.find(({ goal }) => goal.t === 'complete' && goal.quest === 93122);
	assert.ok(check && check.goal.map === 2652, 'complete 93122 has Shen\'dralas coordinates');
	const helm = list.findIndex(({ goal }) => goal.t === 'collect' && goal.item === 254392 && goal.quest === 92743);
	const ti92743 = list.findIndex(({ goal }) => goal.t === 'turnin' && goal.quest === 92743);
	assert.ok(helm >= 0 && helm < ti92743, 'collect 254392 precedes turnin 92743');
});

test('reputation guides: no accept goals on direct:true quests', { skip }, () => {
	const data = refData();
	const files = fs.readdirSync(REP_DIR).filter((f) => f.endsWith('.guide')).sort();
	const bad = [];
	for (const name of files) {
		const { guide } = compileOne(name);
		for (const { goal } of allGoals(guide)) {
			if (goal.t === 'accept' && data.quests[goal.quest]?.direct) {
				bad.push(`${name}:${goal._line} accept ${goal.quest}`);
			}
		}
	}
	assert.deepEqual(bad, [], `direct:true quests must use turnin <id> direct: ${bad.join(', ')}`);
});

test('merchants-favor.guide: 0 warnings, no duplicate writs, all 133 live writs and both Apprentice crates covered', { skip }, () => {
	const data = refData();
	const { guide, diag } = compileOne('merchants-favor.guide');
	assert.equal(diag.errors.length, 0);
	assert.equal(diag.warnings.length, 0, `unexpected warnings: ${diag.warnings.map((w) => w.message).join('; ')}`);
	const list = allGoals(guide);
	const writs = list.filter(({ goal }) => goal.t === 'turnin' && /^Craftsman's Writ/.test(data.quests[goal.quest]?.title || ''));
	const ids = writs.map(({ goal }) => goal.quest);
	assert.equal(ids.length, new Set(ids).size, 'no duplicate writ turn-in quests (94256)');
	assert.equal(ids.length, 133, 'all 133 live Craftsman\'s Writs with customers are covered');
	assert.ok(ids.includes(94257), 'Expert writ 94257 (Lesser Invisibility Potion) is covered');
	assert.ok(list.some(({ goal }) => goal.t === 'turnin' && goal.quest === 91899 && goal.direct), 'white Sealed Apprentice Crate 91899 covered');
	assert.ok(list.some(({ goal }) => goal.t === 'turnin' && goal.quest === 91904 && goal.direct), 'green Sealed Apprentice Crate 91904 covered');
});

test('hydraxian-waterlords.guide: removes stale Seal of Ascension UBRS key note', () => {
	assert.doesNotMatch(readGuide('hydraxian-waterlords.guide'), /Seal of Ascension/);
});

test('reputation guides: stale Classic 5-level-below / grey-quest rep penalty tips removed', () => {
	assert.doesNotMatch(readGuide('cenarion-circle.guide'), /at 60 they may pay a fraction/i);
	for (const name of ['stormwind.guide', 'ironforge.guide', 'darnassus.guide', 'gnomeregan-exiles.guide', 'orgrimmar.guide', 'thunder-bluff.guide', 'undercity.guide', 'darkspear-trolls.guide']) {
		const src = readGuide(name);
		assert.doesNotMatch(src, /within 5 levels of them|at most 5 levels below you|no more than 5 levels below you/i, `${name}: no stale 5-level-below tip`);
	}
	assert.doesNotMatch(readGuide('timbermaw-hold.guide'), /at level 60 in Classic: 30/);
	assert.doesNotMatch(readGuide('thorium-brotherhood.guide'), /paid you only 140 at 60/);
	assert.doesNotMatch(readGuide('nightclaw-druids.guide'), /up to level 18.*from level 22/);
});

test('reputation guides: actionable no-place goals and lint warnings resolved', { skip }, () => {
	for (const name of ['undercity.guide', 'ironforge.guide', 'gnomeregan-exiles.guide', 'kirin-tor.guide', 'cenarion-circle.guide', 'darnassus.guide', 'ravenholdt.guide']) {
		const { diag } = compileOne(name);
		assert.equal(diag.errors.length, 0, `${name}: 0 errors`);
		assert.equal(diag.warnings.length, 0, `${name}: 0 warnings (${diag.warnings.map((w) => w.message).join('; ')})`);
	}
	const { guide: uc } = compileOne('undercity.guide');
	const zf = allGoals(uc).filter(({ goal }) => (goal.t === 'interact' && goal.object === 142715) || (goal.t === 'complete' && goal.quest === 2936));
	assert.equal(zf.length, 2);
	for (const { goal } of zf) assert.equal(goal.map, 1446, 'Zul\'Farrak goal has Tanaris coords');

	for (const name of ['ironforge.guide', 'gnomeregan-exiles.guide']) {
		const { guide } = compileOne(name);
		const q = allGoals(guide).find(({ goal }) => goal.t === 'complete' && goal.quest === 98319);
		assert.ok(q && q.goal.map === 1426, `${name}: complete 98319 has Dun Morogh coords`);
	}
});

test('Batch D (#6204): high-order.guide and windshapers.guide compile cleanly with 0 errors and 0 warnings', { skip }, () => {
	const { guide: ho, diag: hoDiag } = compileOne('high-order.guide');
	assert.equal(hoDiag.errors.length, 0);
	assert.equal(hoDiag.warnings.length, 0);
	assert.equal(ho.faction, 'Alliance');
	const hoGoals = allGoals(ho);
	for (const qid of [99191, 99192, 99193, 99194, 99195]) {
		assert.ok(hoGoals.some(({ goal }) => goal.t === 'turnin' && goal.quest === qid && goal.direct), `High Order cloth quest ${qid} uses turnin direct`);
	}
	assert.ok(hoGoals.some(({ goal }) => goal.t === 'rep' && goal.faction === 2779 && goal.standing === 8), 'High Order tracks Exalted (2779)');

	const { guide: ws, diag: wsDiag } = compileOne('windshapers.guide');
	assert.equal(wsDiag.errors.length, 0);
	assert.equal(wsDiag.warnings.length, 0);
	assert.equal(ws.faction, 'Horde');
	const wsGoals = allGoals(ws);
	for (const qid of [99196, 99197, 99198]) {
		assert.ok(wsGoals.some(({ goal }) => goal.t === 'turnin' && goal.quest === qid && goal.direct), `Windshapers cloth quest ${qid} uses turnin direct`);
	}
	assert.ok(wsGoals.some(({ goal }) => goal.t === 'talk' && goal.npc === 276171), 'Windshapers references Oura Stormspinner (276171)');
	assert.ok(wsGoals.some(({ goal }) => goal.t === 'rep' && goal.faction === 2778 && goal.standing === 8), 'Windshapers tracks Exalted (2778)');
});

test('battleground reputation guides clearly label inside-BG steps and queue cues for Focus Mode (#6411)', () => {
	const parse = (name) => {
		const diag = new Diagnostics();
		const ast = parseGuide(readGuide(name), path.join('guides', 'forever', 'reputation', name), diag);
		assert.ok(ast, `${name} should parse`);
		assert.equal(diag.errors.length, 0, `${name}: 0 parse errors`);
		return ast;
	};

	const av = parse('alterac-valley.guide');
	const avBgSteps = av.steps.filter((s) => s.zone?.name === 'Alterac Valley');
	assert.equal(avBgSteps.length, 8, 'Alterac Valley has 8 inside-BG steps across Alliance and Horde');
	for (const step of avBgSteps) {
		assert.match(step.title, /Alterac Valley battleground/i, `step "${step.title}" names the battleground`);
		for (const g of step.goals) {
			if (g.verb === 'accept' || g.verb === 'turnin') {
				assert.match(g.note || '', /Inside the Alterac Valley battleground/i, `AV goal ${g.verb} ${g.quest} tells Focus Mode it is inside the battleground`);
			}
		}
	}
	for (const qid of [8375, 8369]) {
		const g = av.steps.flatMap((s) => s.goals).find((x) => x.verb === 'collect' && x.quest === qid);
		assert.match(g?.note || '', /Queue for the Alterac Valley battleground/i, `AV marks collect ${qid} includes queue cue`);
	}

	const ab = parse('arathi-basin.guide');
	const abBgSteps = ab.steps.filter((s) => s.zone?.name === 'Arathi Basin');
	assert.equal(abBgSteps.length, 2, 'Arathi Basin has 2 inside-BG steps (Alliance and Horde)');
	for (const step of abBgSteps) {
		assert.match(step.title, /battleground/i, `step "${step.title}" names battleground`);
		assert.ok(step.goals.some((g) => g.verb === 'note' && /Queue for the Arathi Basin battleground/i.test(g.text || '')), `step "${step.title}" has a visible queue note`);
	}
	for (const qid of [8114, 8115, 8121, 8122]) {
		const g = ab.steps.flatMap((s) => s.goals).find((x) => x.verb === 'complete' && x.quest === qid);
		assert.match(g?.note || '', /Inside the Arathi Basin battleground/i, `AB complete ${qid} names the battleground`);
	}

	const wsg = parse('warsong-gulch.guide');
	for (const qid of [7873, 8402, 7876, 8429]) {
		const g = wsg.steps.flatMap((s) => s.goals).find((x) => x.verb === 'collect' && x.quest === qid);
		assert.match(g?.note || '', /Queue for the Warsong Gulch battleground/i, `WSG collect ${qid} includes queue cue`);
	}

	const dsi = parse('darkspear-islands.guide');
	for (const qid of [98887, 98889, 98891, 98893, 98895, 98897, 98899, 98901]) {
		const g = dsi.steps.flatMap((s) => s.goals).find((x) => x.verb === 'collect' && x.quest === qid);
		assert.match(g?.note || '', /Queue for the Darkspear Islands battleground/i, `Darkspear Islands collect ${qid} includes queue cue`);
	}
});
