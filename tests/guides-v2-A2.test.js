'use strict';
// Regression tests for Alliance 32-45 (Band A2) route reorder, solo XP additions,
// travel guards, and danger pins.

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { OFFICIAL_DIR } = require('../tools/lib/dsl/project');
const { parseGuide } = require('../tools/lib/dsl/parse');

const ROOT = path.join(__dirname, '..');

function readGuide(rel) {
	const file = path.join(OFFICIAL_DIR, rel);
	const text = fs.readFileSync(file, 'utf8');
	return { text, ast: parseGuide(text, file) };
}

function allGoals(ast) {
	const out = [];
	for (const step of ast.steps) {
		for (const goal of step.goals) out.push({ step, goal });
	}
	return out;
}

describe('Alliance 32-45 (Band A2) route v2', () => {
	test('zone order chains cleanly from Hillsbrad to Shen\'dralas without backtracking', () => {
		const expectedChain = [
			['forever/alliance/30-40/01-hillsbrad-foothills.guide', 'forever/alliance/30-40/04-stranglethorn-vale'],
			['forever/alliance/30-40/04-stranglethorn-vale.guide', 'forever/alliance/30-40/03-ashenvale'],
			['forever/alliance/30-40/03-ashenvale.guide', 'forever/alliance/30-40/02-desolace'],
			['forever/alliance/30-40/02-desolace.guide', 'forever/alliance/30-40/04b-stranglethorn-vale'],
			['forever/alliance/30-40/04b-stranglethorn-vale.guide', 'forever/alliance/30-40/05-arathi-highlands'],
			['forever/alliance/30-40/05-arathi-highlands.guide', 'forever/alliance/30-40/06b-desolace'],
			['forever/alliance/30-40/06b-desolace.guide', 'forever/alliance/40-50/01-stranglethorn-vale'],
			['forever/alliance/40-50/01-stranglethorn-vale.guide', 'forever/alliance/30-40/06-badlands'],
			['forever/alliance/30-40/06-badlands.guide', 'forever/alliance/40-50/01b-riverglades'],
			['forever/alliance/40-50/01b-riverglades.guide', 'forever/alliance/40-50/02-badlands'],
			['forever/alliance/40-50/02-badlands.guide', 'forever/40-50/shendralas'],
		];
		for (const [rel, nextId] of expectedChain) {
			const { ast } = readGuide(rel);
			assert.equal(ast.header.next && ast.header.next[0], nextId, `${rel} should chain to ${nextId}`);
		}
	});

	test('removes level 33.2 and 38.6 grind holds in Stranglethorn Vale and Desolace', () => {
		const stv = readGuide('forever/alliance/30-40/04-stranglethorn-vale.guide');
		assert.ok(!allGoals(stv.ast).some(({ goal }) => goal.verb === 'level'), '04-stranglethorn-vale has no grind hold');

		const des = readGuide('forever/alliance/30-40/06b-desolace.guide');
		assert.ok(!allGoals(des.ast).some(({ goal }) => goal.verb === 'level'), '06b-desolace has no grind hold');
	});

	test('adds verified solo quests across 32-45 and keeps Faldir\'s Cove mounted at 41+', () => {
		const checks = [
			['forever/alliance/30-40/04-stranglethorn-vale.guide', [74, 75, 78, 79, 80, 97, 98]],
			['forever/alliance/30-40/03-ashenvale.guide', [98155, 98156, 1175, 1106]],
			['forever/alliance/30-40/02-desolace.guide', [1012, 98418, 1031, 5821]],
			['forever/alliance/30-40/05-arathi-highlands.guide', [651, 525, 95315, 689, 505, 564, 659, 92432]],
			['forever/alliance/30-40/06b-desolace.guide', [94841, 1456, 1382]],
			['forever/alliance/40-50/01-stranglethorn-vale.guide', [663, 662, 664, 665, 666, 668, 669, 94929]],
			['forever/alliance/40-50/02-badlands.guide', [537, 551, 554, 1052, 95786]],
		];
		for (const [rel, qids] of checks) {
			const { ast } = readGuide(rel);
			const list = allGoals(ast);
			for (const qid of qids) {
				assert.ok(list.some(({ goal }) => goal.quest === qid), `${rel} should include quest ${qid}`);
			}
		}
		// Faldir's Cove moved off 30-40/05-arathi-highlands to 40-50/01-stranglethorn-vale; 670/667 Refuge Pointe bounce and 1112-1116 Raceway bounce are cut.
		const arathi = readGuide('forever/alliance/30-40/05-arathi-highlands.guide');
		for (const qid of [663, 662, 664, 665, 666, 668, 669]) {
			assert.ok(!allGoals(arathi.ast).some(({ goal }) => goal.quest === qid), `05-arathi no longer runs Faldir's Cove quest ${qid}`);
		}
		const ash = readGuide('forever/alliance/30-40/03-ashenvale.guide');
		assert.ok(!allGoals(ash.ast).some(({ goal }) => goal.quest === 1112), '03-ashenvale drops 1112 Mirage Raceway bounce');
		const stv40 = readGuide('forever/alliance/40-50/01-stranglethorn-vale.guide');
		for (const qid of [1112, 1114, 1115, 1116, 670]) {
			assert.ok(!allGoals(stv40.ast).some(({ goal }) => goal.quest === qid), `40-50/01-stv drops ${qid}`);
		}
		const bad2 = readGuide('forever/alliance/40-50/02-badlands.guide');
		for (const qid of [670, 667]) {
			assert.ok(!allGoals(bad2.ast).some(({ goal }) => goal.quest === qid), `40-50/02-badlands drops Refuge Pointe detour ${qid}`);
		}
	});

	test('pins Manor Mistmantle, Kurzen, Witherbark Village and Valley of Bones safely', () => {
		const stv = readGuide('forever/alliance/30-40/04-stranglethorn-vale.guide');
		assert.match(stv.text, /collect 3629 quest 98 @77\.0,38\.0 map 1431/, 'Stalvan pinned away from Mistmantle Prowler');
		assert.match(stv.text, /collect 2633 quest 204\.1 @44\.1,9\.4 map 1434 era/, 'Bad Medicine pinned to western Kurzen edge');

		const arathi = readGuide('forever/alliance/30-40/05-arathi-highlands.guide');
		assert.match(arathi.text, /collect 4503 quest 691\.1 @66\.0,68\.0 map 1417 era/, 'Witherbark Village pinned to northern edge');

		const des = readGuide('forever/alliance/30-40/06b-desolace.guide');
		assert.match(des.text, /kill 11561 quest 261 @58\.3,90\.2 map 1443/, 'Valley of Bones Undead Ravagers pinned to western edge');
		// 6134 stays group-gated because Magrami Spectres summon beside eastern 45 elites.
		const g6134 = allGoals(des.ast).filter(({ goal }) => goal.quest === 6134);
		assert.ok(g6134.length > 0, '6134 remains in 06b-desolace');
		for (const { step } of g6134) {
			assert.ok((step.when || []).some((p) => p.k === 'group' && !p.neg && p.q === 6134), '6134 stays behind when group 6134');
		}
	});

	test('keeps moved-boundary travel guards and optional/carried seam quests intact', () => {
		const stv = readGuide('forever/alliance/30-40/04-stranglethorn-vale.guide');
		const lakeFly = stv.ast.steps.find((s) => s.title === 'Fly to Darkshire from Lakeshire');
		assert.ok(lakeFly, 'Lakeshire flight step present');
		assert.ok(!(lakeFly.when || []).some((p) => p.k === 'zone' && !p.neg && p.zone === 'Elwynn Forest'),
			'Lakeshire flight does not drop when crossing into Redridge Mountains');

		const bad = readGuide('forever/alliance/30-40/06-badlands.guide');
		const flyThel = bad.ast.steps.find((s) => s.title === 'Fly to Thelsamar');
		assert.ok(flyThel, '06-badlands opening flight present');
		assert.ok(!flyThel.goals.some((g) => g.verb === 'goto'), '06-badlands opening flight has no fixed flight master goto');

		const stv40 = readGuide('forever/alliance/40-50/01-stranglethorn-vale.guide');
		assert.ok(allGoals(stv40.ast).some(({ goal }) => goal.verb === 'accept' && goal.quest === 95384 && goal.optional), '95384 stays optional');
		for (const qid of [1449, 2864, 2872]) {
			assert.ok(allGoals(stv40.ast).some(({ goal }) => goal.verb === 'accept' && goal.quest === qid), `A-S2 seam quest ${qid} accepted`);
		}
		assert.ok(stv40.text.includes('1-hour'), '1395 timer warning preserved');

		const riv = readGuide('forever/alliance/40-50/01b-riverglades.guide');
		for (const qid of [95219, 95295, 95296]) {
			assert.ok(allGoals(riv.ast).some(({ goal }) => goal.verb === 'accept' && goal.quest === qid), `A-S2 seam quest ${qid} accepted`);
		}

		const bad1 = readGuide('forever/alliance/30-40/06-badlands.guide');
		assert.ok(allGoals(bad1.ast).some(({ goal }) => goal.verb === 'accept' && goal.quest === 1137), 'A-S2 seam quest 1137 accepted in 30-40/06-badlands');
		assert.ok(allGoals(bad1.ast).some(({ goal }) => goal.verb === 'turnin' && goal.quest === 739), 'Agmond\'s End (739) un-deferred to 30-40/06-badlands');
		assert.ok(allGoals(bad1.ast).some(({ goal }) => goal.verb === 'turnin' && goal.quest === 97617), 'Unstudied Artifacts (97617) un-deferred to 30-40/06-badlands');

		// Route-flow audit: Band A2 quest-log hoarding cuts, optional lifecycle guards, and Gelkis/Riverglades order.
		const hb = readGuide('forever/alliance/30-40/01-hillsbrad-foothills.guide');
		const hbGoals = allGoals(hb.ast);
		for (const qid of [1132, 505, 564, 659, 92432, 690, 689]) {
			assert.ok(!hbGoals.some(({ goal }) => goal.verb === 'accept' && goal.quest === qid), `01-hillsbrad defers premature accept ${qid}`);
		}
		assert.ok(hbGoals.some(({ goal }) => goal.verb === 'accept' && goal.quest === 1078 && goal.optional), '1078 accept is optional so it never leaks');
		assert.equal(hbGoals.filter(({ goal }) => goal.verb === 'buy' && goal.item === 3713).length, 1, '01-hillsbrad keeps a single buy 3713');

		const stv30 = readGuide('forever/alliance/30-40/04-stranglethorn-vale.guide');
		for (const qid of [188, 192]) {
			assert.ok(!allGoals(stv30.ast).some(({ goal }) => goal.verb === 'accept' && goal.quest === qid), `04-stv defers ${qid} to 04b-stv`);
		}
		const stv4b = readGuide('forever/alliance/30-40/04b-stranglethorn-vale.guide');
		for (const qid of [690, 188, 192]) {
			assert.ok(allGoals(stv4b.ast).some(({ goal }) => goal.verb === 'accept' && goal.quest === qid), `04b-stv accepts ${qid}`);
		}

		const des1 = readGuide('forever/alliance/30-40/02-desolace.guide');
		const des1Goals = allGoals(des1.ast);
		assert.ok(!des1Goals.some(({ goal }) => goal.quest === 1057), '02-desolace drops grey 1057');
		assert.ok(!des1Goals.some(({ goal }) => goal.quest === 1456), '02-desolace defers 1456 to 06b-desolace');
		assert.ok(!des1Goals.some(({ goal }) => goal.quest === 1384), '02-desolace cuts 1382->1384 Gelkis reversal');
		const g5821 = des1Goals.filter(({ goal }) => goal.quest === 5821);
		assert.ok(g5821.length === 3 && g5821.every(({ goal }) => goal.optional), '5821 Bodyguard for Hire is fully optional');
		const idx5821 = des1.ast.steps.findIndex((s) => s.goals.some((g) => g.quest === 5821));
		const idxSmeed = des1.ast.steps.findIndex((s) => s.title === 'Smeed Scrabblescrew');
		assert.ok(idx5821 > 0 && idx5821 < idxSmeed, '5821 sits north of Smeed Scrabblescrew');

		const des2 = readGuide('forever/alliance/30-40/06b-desolace.guide');
		assert.ok(allGoals(des2.ast).some(({ goal }) => goal.verb === 'accept' && goal.quest === 1456 && goal.optional), '06b-desolace accepts 1456 optional at Nijel\'s Point');

		const idxGelinda = riv.ast.steps.findIndex((s) => s.goals.some((g) => g.verb === 'accept' && g.quest === 95792));
		const idxCedric = riv.ast.steps.findIndex((s) => s.title === 'Cedric Dalton');
		assert.ok(idxGelinda > 0 && idxGelinda < idxCedric, '01b-riverglades visits Gelinda Coppergleam right after Snargl before returning to Southern Watch / Cedric Dalton');
	});

	test('keeps seed guides synced with Band A2 changes', () => {
		const seedRoot = path.join(ROOT, 'forge', 'seed', 'guides');
		const rels = [
			'forever/alliance/30-40/01-hillsbrad-foothills.guide',
			'forever/alliance/30-40/04-stranglethorn-vale.guide',
			'forever/alliance/30-40/03-ashenvale.guide',
			'forever/alliance/30-40/02-desolace.guide',
			'forever/alliance/30-40/04b-stranglethorn-vale.guide',
			'forever/alliance/30-40/05-arathi-highlands.guide',
			'forever/alliance/30-40/06b-desolace.guide',
			'forever/alliance/40-50/01-stranglethorn-vale.guide',
			'forever/alliance/30-40/06-badlands.guide',
			'forever/alliance/40-50/01b-riverglades.guide',
			'forever/alliance/40-50/02-badlands.guide',
		];
		for (const rel of rels) {
			const g = parseGuide(fs.readFileSync(path.join(OFFICIAL_DIR, rel), 'utf8'), rel);
			const s = parseGuide(fs.readFileSync(path.join(seedRoot, rel), 'utf8'), rel);
			assert.deepEqual(s.header.next, g.header.next, `seed next matches guide next for ${rel}`);
		}
	});
});
