'use strict';
// Collectibles (mounts and companion pets) guide audit fixes and Forever-new guides:
// pins every P0/P1/P2 defect fixed in the collectibles audit plus the Forsaken
// Paladin Charger chain and the three Forever drop pet guides.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { compileSources, OFFICIAL_DIR } = require('../tools/lib/dsl/project');
const { loadData } = require('../tools/lib/dsl/data');
const { parseGuide } = require('../tools/lib/dsl/parse');
const { Diagnostics } = require('../tools/lib/dsl/diag');
const { DATA } = require('../tools/lib/paths');

const hasReleaseData = fs.existsSync(path.join(DATA, 'professions.json'))
	&& fs.existsSync(path.join(DATA, 'quests.json'))
	&& fs.existsSync(path.join(DATA, 'npcs.json'))
	&& fs.existsSync(path.join(DATA, 'items.json'))
	&& fs.existsSync(path.join(DATA, 'map-frames.json'));
const skip = hasReleaseData ? false : 'needs built release data in data/forever/';

let data;
const memo = new Map();
function refData() {
	if (!data) data = loadData(DATA);
	return data;
}
function compiled(rel) {
	if (!memo.has(rel)) {
		const file = path.join(OFFICIAL_DIR, rel);
		const res = compileSources([{ file, text: fs.readFileSync(file, 'utf8') }], refData());
		const errs = res.diag ? res.diag.sorted().filter((d) => d.severity === 'error') : [];
		assert.deepEqual(errs, [], `${rel} compiles without errors`);
		assert.equal(res.guides.length, 1, `${rel} compiles to one guide`);
		memo.set(rel, res.guides[0]);
	}
	return memo.get(rel);
}
function goalsOf(rel) {
	return compiled(rel).steps.flatMap((step, i) => step.goals.map((goal) => ({ step, goal, s: i + 1 })));
}
function parseRel(rel) {
	const file = path.join(OFFICIAL_DIR, rel);
	const diag = new Diagnostics();
	const ast = parseGuide(fs.readFileSync(file, 'utf8'), file, diag);
	assert.deepEqual(diag.sorted().filter((d) => d.severity === 'error'), [], `${rel} parses cleanly`);
	return ast;
}
function walkGuides(dir) {
	return fs.readdirSync(dir, { withFileTypes: true })
		.flatMap((e) => (e.isDirectory() ? walkGuides(path.join(dir, e.name)) : e.name.endsWith('.guide') ? [path.join(dir, e.name)] : []));
}

// ------------------------------------------------------------------ P0 fixes

test('P0-1 deathcharger: Stratholme Service Entrance uses live frame at 41.6,16.0 (not double-shifted)', { skip }, () => {
	const rel = 'forever/collectibles/mounts/neutral/deathcharger.guide';
	const src = fs.readFileSync(path.join(OFFICIAL_DIR, rel), 'utf8');
	assert.match(src, /goto 41\.6,16\.0 live\b/, 'goto carries live frame');
	assert.match(src, /collect 13335 @41\.6,16\.0 live\b/, 'collect carries live frame');
	const list = goalsOf(rel);
	for (const verb of ['goto', 'collect']) {
		const entry = list.find(({ goal }) => goal.t === verb);
		assert.ok(entry, `${verb} goal exists`);
		assert.equal(entry.goal.map, 1423, `${verb} on Eastern Plaguelands (1423)`);
		assert.notEqual(entry.goal.f, 'e', `${verb} is NOT flagged Era-frame (would double-shift on map 1423)`);
		assert.equal(entry.goal.x, 41.6, `${verb} x matches recorded Stratholme Service Entrance`);
		assert.equal(entry.goal.y, 16.0, `${verb} y matches recorded Stratholme Service Entrance`);
	}
});

test('P0-2 mechanical-chicken: beacon collects use live mob spots, turn-ins are gated, escorts have waypoints', { skip }, () => {
	const rel = 'forever/collectibles/pets/mechanical-chicken.guide';
	const list = goalsOf(rel);
	const g = compiled(rel);

	// 1. None of the three beacons use `nearest` or resolve to zero-spawn ambush/quest mobs (14640, 7803, 7809).
	for (const [item, map] of [[8705, 1444], [8623, 1446], [8704, 1425]]) {
		const entry = list.find(({ goal }) => goal.t === 'collect' && goal.item === item);
		assert.ok(entry, `collect ${item} present`);
		assert.equal(entry.goal.map, map, `collect ${item} on map ${map}`);
		assert.ok(entry.goal.x != null && entry.goal.y != null, `collect ${item} has explicit coords`);
		assert.ok(!entry.goal.candidates || entry.goal.candidates.length === 0, `collect ${item} does not rely on nearest`);
	}

	// 2. Each Find OOX turn-in sits in a step gated by `when onquest <qid>`, separate from the escort step.
	for (const [findQ, escortQ] of [[2766, 2767], [351, 648], [485, 836]]) {
		const turninStep = g.steps.find((s) => s.goals.some((gl) => gl.t === 'turnin' && gl.quest === findQ));
		assert.ok(turninStep, `turnin ${findQ} step exists`);
		assert.ok((turninStep.when || []).some((p) => p.k === 'onquest' && !p.neg && [].concat(p.q).includes(findQ)),
			`turnin ${findQ} is gated on when onquest ${findQ}`);
		assert.ok(!turninStep.goals.some((gl) => gl.quest === escortQ),
			`escort ${escortQ} is not hidden behind when onquest ${findQ}`);

		const comp = list.find(({ goal }) => goal.t === 'complete' && goal.quest === escortQ);
		assert.ok(comp && comp.goal.map != null && comp.goal.x != null, `complete ${escortQ} has a waypoint`);
	}
});

test('P0-3 horse: Unger Statforth step (97171) is guarded with both !onquest 97045 and !turnedin 97045', () => {
	const ast = parseRel('forever/collectibles/mounts/alliance/horse.guide');
	const step = ast.steps.find((s) => s.goals.some((g) => g.verb === 'accept' && g.quest === 97171));
	assert.ok(step, '97171 step exists');
	assert.ok((step.when || []).some((p) => p.k === 'onquest' && p.neg && [].concat(p.q).includes(97045)), 'guards !onquest 97045');
	assert.ok((step.when || []).some((p) => p.k === 'turnedin' && p.neg && [].concat(p.q).includes(97045)), 'guards !turnedin 97045');
});

// ------------------------------------------------------------------ P1 & P2 fixes

test('P1-3 skeletal-warhorse: collects 274799 and does not contradict itself about Ochre Skeletal Warhorse', () => {
	const rel = 'forever/collectibles/mounts/horde/skeletal-warhorse.guide';
	const ast = parseRel(rel);
	assert.ok((ast.header.collects || []).includes(274799), 'collects includes 274799');
	const src = fs.readFileSync(path.join(OFFICIAL_DIR, rel), 'utf8');
	assert.doesNotMatch(src, /Ochre Skeletal Warhorse \(level 60\) have no known source yet/i);
});

test('P1-4 kodo: collects 277960 and adds mutually guarded Tylana Clawhoof 97446 step', { skip }, () => {
	const rel = 'forever/collectibles/mounts/horde/kodo.guide';
	const g = compiled(rel);
	assert.ok((g.collects || []).includes(277960), 'collects includes 277960 (Lavender Kodo)');
	const harb = g.steps.find((s) => s.goals.some((gl) => gl.t === 'accept' && gl.quest === 96982));
	const tylana = g.steps.find((s) => s.goals.some((gl) => gl.t === 'accept' && gl.quest === 97446));
	assert.ok(harb && tylana, 'both 96982 and 97446 steps exist');
	assert.ok((harb.when || []).some((p) => p.k === 'onquest' && p.neg && [].concat(p.q).includes(97446)), '96982 guards !onquest 97446');
	assert.ok((harb.when || []).some((p) => p.k === 'turnedin' && p.neg && [].concat(p.q).includes(97446)), '96982 guards !turnedin 97446');
	assert.ok((tylana.when || []).some((p) => p.k === 'onquest' && p.neg && [].concat(p.q).includes(96982)), '97446 guards !onquest 96982');
	assert.ok((tylana.when || []).some((p) => p.k === 'turnedin' && p.neg && [].concat(p.q).includes(96982)), '97446 guards !turnedin 96982');
	assert.ok(tylana.goals.some((gl) => gl.t === 'talk' && gl.npc === 269141), '97446 inspects Lavender Riding Kodo (269141)');
});

test('P1-5 tiny-crimson-whelpling: warns about level 29-30 elite Dragonmaw patrols and shifts clear of them', { skip }, () => {
	const rel = 'forever/collectibles/pets/tiny-crimson-whelpling.guide';
	const g = compiled(rel);
	const step = g.steps[0];
	assert.match(step.note || '', /29-30 elite Dragonmaw/i, 'tip warns about level 29-30 elite Dragonmaw mobs');
	const collect = step.goals.find((gl) => gl.t === 'collect' && gl.item === 8499);
	assert.ok(collect, 'collect 8499 exists');
	assert.equal(collect.map, 1437);
	// Check distance from all Forever Dragonmaw elites (271346, 271348, 271351) is > 2.5 map units
	const npcs = refData().npcs;
	for (const eid of [271346, 271348, 271351]) {
		const pts = (npcs[eid]?.spawns?.['1437']?.pts) || [];
		const minDist = Math.min(...pts.map(([x, y]) => Math.hypot(x - collect.x, y - collect.y)));
		assert.ok(minDist > 2.5, `waypoint (${collect.x},${collect.y}) stays > 2.5 units from elite ${eid} (got ${minDist.toFixed(2)})`);
	}
});

test('P1-6 alliance/paladin-charger: diamonds point to Stormwind AH and buy 13724 is not duplicated', { skip }, () => {
	const rel = 'forever/collectibles/mounts/alliance/paladin-charger.guide';
	const list = goalsOf(rel);
	const buys = list.filter(({ goal }) => goal.t === 'buy' && goal.item === 13724);
	assert.equal(buys.length, 1, 'buy 13724 appears once, not duplicated in Hillsbrad');
	for (const item of [12800, 18335]) {
		const entry = list.find(({ goal }) => goal.t === 'collect' && goal.quest === 7646 && goal.item === item);
		assert.ok(entry, `collect ${item} for 7646 exists`);
		assert.equal(entry.goal.map, 1453, `collect ${item} stays in Stormwind (1453), not Feralas/Hillsbrad`);
	}
});

test('P1-7 swift-mechanostrider: includes all three An Epic Ride (99212) mechanostrider talk goals', { skip }, () => {
	const rel = 'forever/collectibles/mounts/alliance/swift-mechanostrider.guide';
	const talks = goalsOf(rel).filter(({ goal }) => goal.t === 'talk' && goal.quest === 99212).map(({ goal }) => goal.npc);
	assert.deepEqual(talks, [276734, 276735, 276736]);
});

test('P1-8 musical-gustjumper & weevil-k-neevil: use goals have coordinates', { skip }, () => {
	for (const [rel, item] of [
		['forever/collectibles/pets/musical-gustjumper.guide', 268109],
		['forever/collectibles/pets/weevil-k-neevil.guide', 213565],
	]) {
		const entry = goalsOf(rel).find(({ goal }) => goal.t === 'use' && goal.item === item);
		assert.ok(entry && entry.goal.map != null && entry.goal.x != null, `${rel}: use ${item} has coordinates`);
	}
});

test('P1-10 smolderweb-carrier & worg-carrier: point to Burning Steppes LBRS doorway 29.4,38.3', { skip }, () => {
	for (const rel of ['forever/collectibles/pets/smolderweb-carrier.guide', 'forever/collectibles/pets/worg-carrier.guide']) {
		const lbrs = goalsOf(rel).filter(({ goal }) => goal.t === 'collect' && (goal.quest === 4862 || goal.quest === 4729));
		assert.ok(lbrs.length >= 1, `${rel} has LBRS collect goal`);
		for (const { goal } of lbrs) {
			assert.equal(goal.map, 1428);
			assert.equal(goal.x, 29.4);
			assert.equal(goal.y, 38.3);
		}
	}
});

test('P2 polish: dreadsteed optional ritual buys, rare loops, galestrider talks, pack-kodo title, oozeling collects', { skip }, () => {
	// warlock-dreadsteed: single buy 18687, optional 250g ritual items and uses
	const dread = goalsOf('forever/collectibles/mounts/neutral/warlock-dreadsteed.guide');
	assert.equal(dread.filter(({ goal }) => goal.t === 'buy' && goal.item === 18687).length, 1);
	for (const item of [18663, 18629, 18670]) {
		const b = dread.find(({ goal }) => goal.t === 'buy' && goal.item === item);
		assert.ok(b && b.goal.optional, `buy ${item} is optional`);
	}

	// rare loops: tallstrider (3 pts), condor (5 pts), black-tabby (3 pts)
	assert.equal(compiled('forever/collectibles/pets/tallstrider-hatchling.guide').steps[0].goals[0].spots.length, 3);
	assert.equal(compiled('forever/collectibles/pets/condor-hatchling.guide').steps[0].goals[0].spots.length, 5);
	assert.equal(compiled('forever/collectibles/pets/black-tabby.guide').steps[0].goals[0].spots.length, 3);

	// galestrider & swift-galestrider explicit talk goals
	assert.deepEqual(
		goalsOf('forever/collectibles/mounts/neutral/galestrider.guide').filter(({ goal }) => goal.t === 'talk' && goal.quest === 96996).map(({ goal }) => goal.npc),
		[267304, 267305, 267306],
	);
	assert.deepEqual(
		goalsOf('forever/collectibles/mounts/neutral/swift-galestrider.guide').filter(({ goal }) => goal.t === 'talk' && goal.quest === 99216).map(({ goal }) => goal.npc),
		[265762, 265761, 265760],
	);

	// pack-kodo step titles do not match unrelated NPC 10636
	for (const side of ['alliance', 'horde']) {
		const g = compiled(`forever/collectibles/mounts/${side}/pack-kodo.guide`);
		assert.ok(g.steps.some((s) => s.title === 'Reins of the Pack Kodo'), `${side}/pack-kodo step titled Reins of the Pack Kodo`);
	}

	// disgusting-oozeling drops container 20768 from collects
	assert.deepEqual(compiled('forever/collectibles/pets/disgusting-oozeling.guide').collects, [20769]);
});

// ------------------------------------------------------------------ Batch D new guides

test('Batch D: Forsaken Paladin Epic Charger routes all 12 quests (97174-97180, 97182-97186) cleanly', { skip }, () => {
	const rel = 'forever/collectibles/mounts/horde/paladin-charger.guide';
	const ast = parseRel(rel);
	assert.equal(ast.header.category, 'Class');
	assert.equal(ast.header.faction, 'Horde');
	assert.deepEqual(ast.header.races, ['Scourge']);
	assert.deepEqual(ast.header.classes, ['PALADIN']);
	assert.deepEqual(ast.header.reward.map((r) => r.spell), [1296534]);

	const g = compiled(rel);
	const expected = [97174, 97175, 97176, 97177, 97178, 97179, 97180, 97182, 97183, 97184, 97185, 97186];
	const accepted = new Set(g.steps.flatMap((s) => s.goals.filter((gl) => gl.t === 'accept').map((gl) => gl.quest)));
	const turnedIn = new Set(g.steps.flatMap((s) => s.goals.filter((gl) => gl.t === 'turnin').map((gl) => gl.quest)));
	for (const q of expected) {
		assert.ok(accepted.has(q), `accepts ${q}`);
		assert.ok(turnedIn.has(q), `turns in ${q}`);
	}
});

test('Batch D: three Forever-new drop pet guides compile cleanly with verified items and maps', { skip }, () => {
	const cases = [
		['forever/collectibles/pets/tiny-azure-whelpling.guide', 268503, 1452],
		['forever/collectibles/pets/minfernal.guide', 284214, 1448],
		['forever/collectibles/pets/spawn-of-grubthor.guide', 286604, 1451],
	];
	for (const [rel, item, map] of cases) {
		const g = compiled(rel);
		assert.deepEqual(g.collects, [item], `${rel} collects ${item}`);
		const collect = g.steps.flatMap((s) => s.goals).find((gl) => gl.t === 'collect' && gl.item === item);
		assert.ok(collect, `${rel} has collect ${item}`);
		assert.equal(collect.map, map, `${rel} on map ${map}`);
		assert.ok(collect.x != null && collect.y != null, `${rel} has coordinates`);
	}
});

test('all collectibles guides compile with zero errors', { skip }, () => {
	const files = walkGuides(path.join(OFFICIAL_DIR, 'forever', 'collectibles')).sort();
	assert.ok(files.length >= 69, `at least 69 collectibles guides (got ${files.length})`);
	const res = compileSources(files.map((f) => ({ file: f, text: fs.readFileSync(f, 'utf8') })), refData());
	const errs = (res.diag ? res.diag.sorted() : []).filter((d) => d.severity === 'error');
	assert.deepEqual(errs, [], 'zero compile errors across all collectibles guides');
});
