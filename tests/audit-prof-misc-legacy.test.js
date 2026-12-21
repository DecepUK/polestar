'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, DATA } = require('../tools/lib/paths');
const { TIP_MAX, INSTRUCTION } = require('../tools/lib/professions/tips');

const hasData = fs.existsSync(path.join(DATA, 'professions.json'));

function readGuide(rel) {
	return fs.readFileSync(path.join(ROOT, 'guides', 'forever', rel), 'utf8');
}

function parseSteps(text) {
	const out = [];
	for (const chunk of text.split(/\n(?=step )/)) {
		if (!chunk.startsWith('step ')) continue;
		const lines = chunk.split('\n');
		const title = lines[0].slice(5).trim();
		const body = lines.slice(1).map((l) => l.trim()).filter(Boolean);
		out.push({ title, body, raw: chunk });
	}
	return out;
}

test('camping.guide: Faction Banner is split between Alliance (1263425/279973) and Horde (1229504/279972)', () => {
	const steps = parseSteps(readGuide('professions/camping.guide'));
	const learns = steps.filter((s) => s.title === 'Learn Faction Banner');
	assert.equal(learns.length, 2, 'two faction-split Learn Faction Banner steps');
	assert.ok(learns.some((s) => s.body.includes('only Alliance') && s.body.includes('when !knows 1263425') && s.body.includes('learn 1263425')));
	assert.ok(learns.some((s) => s.body.includes('only Horde') && s.body.includes('when !knows 1229504') && s.body.includes('learn 1229504')));

	const crafts = steps.filter((s) => s.title === 'Craft 1 Faction Banner');
	assert.equal(crafts.length, 2, 'two faction-split Craft 1 Faction Banner steps');
	assert.ok(crafts.some((s) => s.body.includes('only Alliance') && s.body.includes('craft 1263425 x1')));
	assert.ok(crafts.some((s) => s.body.includes('only Horde') && s.body.includes('craft 1229504 x1')));

	const places = steps.filter((s) => s.title === 'Place your Faction Banner by the campfire');
	assert.equal(places.length, 2, 'two faction-split Place your Faction Banner steps');
	assert.ok(places.some((s) => s.body.includes('only Alliance') && s.body.includes('use 279973 anywhere')));
	assert.ok(places.some((s) => s.body.includes('only Horde') && s.body.includes('use 279972 anywhere')));
});

test('camping.guide: buys Flint and Tinder (4471) before crafting Basic Campfire Kits and adds AH fallbacks for limited-stock items', () => {
	const steps = parseSteps(readGuide('professions/camping.guide'));
	const flintIdx = steps.findIndex((s) => s.body.includes('buy 4471 x1 nearest'));
	const craftIdx = steps.findIndex((s) => s.body.includes('craft 1229737 x5'));
	assert.ok(flintIdx >= 0, 'Flint and Tinder buy step exists');
	assert.ok(craftIdx > flintIdx, 'Flint and Tinder comes before crafting Basic Campfire Kits');
	assert.ok(steps[flintIdx].body.includes('when !has 4471 x1'), 'skips Flint and Tinder if already carried');

	const dust = steps.find((s) => s.body.includes('buy 10940 x1 nearest'));
	assert.ok(dust && dust.body.includes('auction 10940 x1'), 'Strange Dust includes an Auction House fallback');
	const tube = steps.find((s) => s.body.includes('buy 4361 x1 nearest'));
	assert.ok(tube && tube.body.includes('auction 4361 x1'), 'Copper Tube includes an Auction House fallback');

	for (const s of steps) {
		for (const line of s.body.filter((l) => l.startsWith('tip '))) {
			const tip = line.slice(4);
			assert.ok(tip.length <= TIP_MAX, `camping.guide tip too long (${tip.length}): ${tip}`);
			assert.doesNotMatch(tip, INSTRUCTION, `camping.guide tip opens with instruction: ${tip}`);
		}
	}
});

test('leatherworking and skinning-leatherworking: Tribal LW has no crossed-faction duplicate Pattern: Turtle Scale Gloves steps', () => {
	for (const file of ['professions/leatherworking.guide', 'professions/skinning-leatherworking.guide']) {
		const steps = parseSteps(readGuide(file));
		const buySteps = steps.filter((s) => s.body.includes('when spec 10660') && s.body.some((l) => l.startsWith('buy 8385 x1 ')));
		assert.equal(buySteps.length, 2, `${file}: exactly one Buy Pattern: Turtle Scale Gloves step per faction`);
		assert.equal(buySteps.filter((s) => s.body.includes('only Alliance') && s.body.includes('buy 8385 x1 npc 7852')).length, 1, `${file}: one Alliance Pratt McGrubben buy`);
		assert.equal(buySteps.filter((s) => s.body.includes('only Horde') && s.body.includes('buy 8385 x1 npc 7854')).length, 1, `${file}: one Horde Jangdor Swiftstrider buy`);

		// Ensure each Buy step is immediately followed by its own faction's Use Pattern step.
		for (const side of ['Alliance', 'Horde']) {
			const buyIdx = steps.findIndex((s) => s.body.includes('when spec 10660') && s.body.includes(`only ${side}`) && s.body.some((l) => l.startsWith('buy 8385 x1 ')));
			assert.ok(buyIdx >= 0, `${file}: ${side} buy step found`);
			assert.ok(steps[buyIdx + 1].body.includes(`only ${side}`) && steps[buyIdx + 1].body.includes('use 8385'), `${file}: ${side} buy step is immediately followed by ${side} use 8385`);
		}
	}
});

test('fishing-cooking and fishing: Clamlette Surprise materials wait for level 35 with AH fallbacks, and Nat Pagle fish steps set their own zone', () => {
	const fcSteps = parseSteps(readGuide('professions/fishing-cooking.guide'));
	const lvl35Idx = fcSteps.findIndex((s) => s.title === 'Reach level 35' && s.body.includes('level 35'));
	const eggsIdx = fcSteps.findIndex((s) => s.title === 'Get 12 Giant Eggs');
	const swissIdx = fcSteps.findIndex((s) => s.title === 'Buy 20 Alterac Swiss');
	const clamIdx = fcSteps.findIndex((s) => s.title === 'Get 10 Zesty Clam Meat');
	const acceptIdx = fcSteps.findIndex((s) => s.title === 'Accept Clamlette Surprise');

	assert.ok(lvl35Idx >= 0 && eggsIdx > lvl35Idx, 'Giant Eggs come after Reach level 35');
	assert.ok(swissIdx > lvl35Idx && clamIdx > lvl35Idx, 'Alterac Swiss and Zesty Clam Meat come after Reach level 35');
	assert.ok(eggsIdx < acceptIdx && swissIdx < acceptIdx && clamIdx < acceptIdx, 'Clamlette ingredients precede Accept Clamlette Surprise');
	assert.ok(fcSteps[eggsIdx].body.includes('auction 12207 x12'), 'Giant Eggs carry an Auction House fallback');
	assert.ok(fcSteps[clamIdx].body.includes('auction 7974 x10'), 'Zesty Clam Meat carries an Auction House fallback');

	const expectedZones = [
		['16968', 'Desolace'],
		['16967', 'Feralas'],
		['16969', 'Stranglethorn Vale'],
		['16970', 'Swamp of Sorrows'],
	];
	for (const file of ['professions/fishing-cooking.guide', 'professions/fishing.guide']) {
		const steps = parseSteps(readGuide(file));
		for (const [item, zone] of expectedZones) {
			const st = steps.find((s) => s.body.some((l) => l.startsWith(`collect ${item} `)));
			assert.ok(st, `${file}: Nat Pagle fish ${item} step exists`);
			assert.ok(st.body.includes(`zone ${zone}`), `${file}: fish ${item} sets zone ${zone}`);
		}
	}
});

test('lockpicking.guide: gates on bracket entry levels and gives Alliance Lake Everstill for 100-150', () => {
	const steps = parseSteps(readGuide('professions/lockpicking.guide'));
	const levelSteps = steps.filter((s) => s.title.startsWith('Reach level ')).map((s) => s.title);
	assert.deepEqual(levelSteps, ['Reach level 16', 'Reach level 17', 'Reach level 21', 'Reach level 31', 'Reach level 46']);

	const wl = steps.filter((s) => s.title.includes('Waterlogged Footlockers'));
	assert.equal(wl.length, 2, 'Waterlogged Footlockers split by faction');
	assert.ok(wl.some((s) => s.body.includes('only Alliance') && s.body.some((l) => l.includes('map 1433'))), 'Alliance uses Lake Everstill (Redridge)');
	assert.ok(wl.some((s) => s.body.includes('only Horde') && s.body.some((l) => l.includes('map 1440'))), 'Horde uses Zoram Strand (Ashenvale)');
});

test('library-books.guide: includes Horde Greater Friend milestones, all 8 level 60 quests for both sides, and Ataeric (79096)', () => {
	const steps = parseSteps(readGuide('miscellaneous/library-books.guide'));

	// Ataeric: On Arcane Curiosities (79096 / item 210177)
	const silverpine = steps.find((s) => s.title === 'Silverpine Forest');
	assert.ok(silverpine && silverpine.body.some((l) => /^collect 210177 @43\.3,41\.2 only Horde\b/.test(l)), 'Silverpine collects 210177 for Horde');
	const firstHorde = steps.find((s) => s.title === 'The library: first books (Horde)');
	assert.ok(firstHorde && firstHorde.body.includes('accept 79096 npc 211022') && firstHorde.body.includes('turnin 79096 npc 211022'), 'Horde hands in 79096 at Owen Thadd');

	// Greater Friend of the Library milestones (79536, 82208) for both factions
	for (const [title, qid] of [
		['Greater Friend of the Library', 79536],
		['The second Greater Friend of the Library', 82208],
	]) {
		const st = steps.find((s) => s.title === title);
		assert.ok(st, `${title} exists`);
		assert.ok(!st.body.includes('only Alliance'), `${title} is not locked to Alliance`);
		assert.ok(st.body.includes(`accept ${qid} npc 211033 optional only Alliance`), `${title} Alliance accept`);
		assert.ok(st.body.includes(`turnin ${qid} npc 211033 optional only Alliance`), `${title} Alliance turnin`);
		assert.ok(st.body.includes(`accept ${qid} npc 211022 optional only Horde`), `${title} Horde accept`);
		assert.ok(st.body.includes(`turnin ${qid} npc 211022 optional only Horde`), `${title} Horde turnin`);
	}

	// All 8 level 60 book quests (84395-84402) for both Alliance and Horde
	const l60Quests = [84395, 84396, 84397, 84398, 84399, 84400, 84401, 84402];
	const jennea = steps.find((s) => s.title === 'The level 60 books: Jennea Cannon');
	const oran = steps.find((s) => s.title === 'The level 60 books: Oran Snakewrithe');
	assert.ok(jennea && oran, 'both level 60 hand-in steps exist');
	for (const qid of l60Quests) {
		assert.ok(jennea.body.includes(`accept ${qid} npc 5497`) && jennea.body.includes(`turnin ${qid} npc 5497`), `Jennea handles ${qid}`);
		assert.ok(oran.body.includes(`accept ${qid} npc 7825`) && oran.body.includes(`turnin ${qid} npc 7825`), `Oran handles ${qid}`);
	}
	assert.ok(!oran.body.includes('talk 7825'), 'Oran step replaces bare talk placeholder with tracked quests');
});

test('legacy-challenges.guide: uses Rath\'mael (250657), resets zone Azeroth, tracks 4 Forever dungeon bosses, and removes outdated 9 December wording', () => {
	const text = readGuide('legacy/legacy-challenges.guide');
	const steps = parseSteps(text);

	const d15 = steps.find((s) => s.title === 'Dungeons: level 15-25');
	assert.ok(d15, 'Dungeons: level 15-25 exists');
	assert.ok(d15.body.includes('zone Azeroth'), 'resets zone to Azeroth before dungeons');
	assert.ok(d15.body.some((l) => /^kill 250657\b/.test(l)), 'Ruins of Lordaeron final boss is Rath\'mael (250657)');
	assert.ok(!d15.body.some((l) => /^kill 256035\b/.test(l)), 'Viktor the Vile (256035) is replaced');

	const d26 = steps.find((s) => s.title === 'Dungeons: level 26-45');
	assert.ok(d26 && d26.body.some((l) => /^kill 260243\b/.test(l)), 'The Drowned City tracks Min\'loth the Serpent (260243)');

	const d46 = steps.find((s) => s.title === 'Dungeons: level 46-60');
	assert.ok(d46 && d46.body.some((l) => /^kill 255702\b/.test(l)), 'Alcaz Prison tracks Blazeroar (255702)');
	assert.ok(d46 && d46.body.some((l) => /^kill 247231\b/.test(l)), 'Blackmaw Hold tracks Unbound Spirit (247231)');
	assert.ok(d46 && d46.body.some((l) => /^kill 261809\b/.test(l)), 'The Shaper\'s Terrace tracks Nanaya (261809)');

	assert.doesNotMatch(text, /open from 9 December/i, 'no outdated future-tense raid opening date');
});

test('professions, miscellaneous, and legacy guides compile with zero errors and zero wrong_zone_map warnings', { skip: hasData ? false : 'data/forever not built' }, () => {
	const { loadData } = require('../tools/lib/dsl/data');
	const { compileSources } = require('../tools/lib/dsl/project');
	const { format } = require('../tools/lib/dsl/diag');

	const data = loadData(DATA);
	const sources = [];
	for (const cat of ['professions', 'miscellaneous', 'legacy']) {
		const dir = path.join(ROOT, 'guides', 'forever', cat);
		for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.guide')).sort()) {
			const file = path.join(dir, f);
			sources.push({ file: `guides/forever/${cat}/${f}`, source: `forever/${cat}/${f.replace(/\.guide$/, '')}`, text: fs.readFileSync(file, 'utf8') });
		}
	}
	const { diag } = compileSources(sources, data);
	assert.deepEqual(diag.errors.map(format), [], 'zero compiler errors');
	const wrongZone = diag.warnings.map(format).filter((w) => /this step's zone is/i.test(w));
	assert.deepEqual(wrongZone, [], 'zero wrong_zone_map warnings');
});
