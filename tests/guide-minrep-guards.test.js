'use strict';
// Reputation-gated quests in leveling guides (#6383):
// Every non-optional quest in a leveling guide whose standing requirement is
// above a fresh character's starting reputation must live behind a `when rep`
// (or a step gated on a quest that is itself behind `when rep`), so players
// who have not farmed that faction are never sent to hostile or silent NPCs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseGuide } = require('../tools/lib/dsl/parse');
const { Diagnostics } = require('../tools/lib/dsl/diag');
const { loadPublicCorrections } = require('../tools/lib/data/corrections');
const { DATA } = require('../tools/lib/paths');

const ROOT = path.join(__dirname, '..');
const GUIDES_DIR = path.join(ROOT, 'guides');

// Home-city factions every character of that side starts Friendly/Neutral with,
// plus Gelkis Clan (92, earned immediately before 1384 in Desolace).
const STARTING_OR_ROUTE_EARNED_FACTIONS = new Set([47, 54, 68, 69, 72, 76, 81, 92, 530]);

// All 15 quests of the Ursolan / Blackmaw / Gorn One Eye Timbermaw Neutral chain
// (excluding 86746 The Legashi Threat, which Ekkal offers and takes below Neutral).
const TIMBERMAW_URSOLAN_CHAIN = new Set([
	86752, // Report to Rageroar (Ekkal)
	86799, // Encroaching Corruption (Furze)
	86804, // Legashi Cauldron
	86791, // Korsa at Legashi Stronghold
	86925, // Legashi Firewater Recipe
	86926, // Satyrweed & Fel Mote
	86927, // Running Firewater
	86777, // Master Feardred
	86792, // Thinning Their Forces
	86796, // Later, Satyr (Graal)
	86797, // Return to Rageroar
	86798, // Timbermaw Reinforcements
	86812, // Transmuted Tincture
	86813, // Potential Panacea
	87346, // Chieftain Bloodmaw (Gorn One Eye)
]);

function walkGuides(dir, out = []) {
	if (!fs.existsSync(dir)) return out;
	for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, ent.name);
		if (ent.isDirectory()) walkGuides(full, out);
		else if (ent.name.endsWith('.guide')) out.push(full);
	}
	return out;
}

function levelingGuideFiles() {
	return [
		...walkGuides(path.join(GUIDES_DIR, 'forever', 'alliance')),
		...walkGuides(path.join(GUIDES_DIR, 'forever', 'horde')),
		...walkGuides(path.join(GUIDES_DIR, 'forever', '40-50')),
		...walkGuides(path.join(GUIDES_DIR, 'forever', '50-60')),
	].sort();
}

function parseFile(file) {
	const rel = path.relative(ROOT, file);
	const diag = new Diagnostics();
	const ast = parseGuide(fs.readFileSync(file, 'utf8'), rel, diag);
	assert.deepEqual(diag.errors, [], `${rel} parses cleanly`);
	return { rel, ast };
}

function hasRepWhen(step, factionName, minStanding = 4) {
	return (step.when || []).some(
		(w) => w.k === 'rep' && (!factionName || w.name === factionName) && w.standing >= minStanding,
	);
}

function goalQuestId(g) {
	if (typeof g.quest === 'number') return g.quest;
	if (g.quest && typeof g.quest.id === 'number') return g.quest.id;
	return null;
}

test('forever-db/corrections records Timbermaw Hold Neutral minRep for Ursolan entry quests (#6383)', () => {
	const corrections = loadPublicCorrections();
	for (const qid of [86752, 86796, 86799]) {
		assert.deepEqual(
			corrections.quests[qid]?.set?.minRep,
			{ faction: 576, value: 0 },
			`quest ${qid} should record minRep Timbermaw Hold (576) Neutral (0)`,
		);
	}
});

test('every Ursolan, Blackmaw and Gorn One Eye step in leveling guides is gated on Timbermaw Hold Neutral (#6383)', () => {
	const offenders = [];
	let ekkal86746Count = 0;

	for (const file of levelingGuideFiles()) {
		const { rel, ast } = parseFile(file);
		for (const step of ast.steps) {
			const touchedTimbermaw = [];
			let has86746Turnin = false;
			for (const g of step.goals) {
				const qid = goalQuestId(g);
				if (qid === 86746 && g.verb === 'turnin') has86746Turnin = true;
				if (qid && TIMBERMAW_URSOLAN_CHAIN.has(qid) && !g.optional) {
					touchedTimbermaw.push(`${g.verb} ${qid}`);
				}
			}

			if (has86746Turnin) {
				ekkal86746Count++;
				if (hasRepWhen(step, 'Timbermaw Hold', 4)) {
					offenders.push(`${rel}:${step.line} (${step.title}): turnin 86746 must stay unguarded (offered below Neutral)`);
				}
			}

			if (touchedTimbermaw.length && !hasRepWhen(step, 'Timbermaw Hold', 4)) {
				offenders.push(
					`${rel}:${step.line} (${step.title}): missing \`when rep "Timbermaw Hold" Neutral\` for ${touchedTimbermaw.join(', ')}`,
				);
			}
		}
	}

	assert.equal(ekkal86746Count, 2, 'both Alliance and Horde leveling routes turn in 86746 at Ekkal');
	assert.deepEqual(offenders, []);
});

test('no leveling guide accepts or turns in a non-optional minRep quest without a rep gate (#6383 whole-class sweep)', () => {
	const corrections = loadPublicCorrections();
	const minRepQuests = new Map();

	const dataQuestsPath = path.join(DATA, 'quests.json');
	if (fs.existsSync(dataQuestsPath)) {
		const dataQuests = JSON.parse(fs.readFileSync(dataQuestsPath, 'utf8'));
		for (const [id, q] of Object.entries(dataQuests)) {
			if (q && q.minRep && !STARTING_OR_ROUTE_EARNED_FACTIONS.has(q.minRep.faction)) {
				minRepQuests.set(Number(id), q.minRep);
			}
		}
	}
	for (const [id, entry] of Object.entries(corrections.quests || {})) {
		const mr = entry && entry.set && entry.set.minRep;
		if (mr && !STARTING_OR_ROUTE_EARNED_FACTIONS.has(mr.faction)) {
			minRepQuests.set(Number(id), mr);
		}
	}

	assert.ok(minRepQuests.size > 0, 'minRep quests loaded');

	const offenders = [];
	for (const file of levelingGuideFiles()) {
		const { rel, ast } = parseFile(file);
		for (const step of ast.steps) {
			if (hasRepWhen(step, null, 4)) continue;
			for (const g of step.goals) {
				if (g.optional) continue;
				if (g.verb !== 'accept' && g.verb !== 'turnin') continue;
				const qid = goalQuestId(g);
				if (!qid || !minRepQuests.has(qid)) continue;
				const mr = minRepQuests.get(qid);
				offenders.push(`${rel}:${g.line} (${step.title}): ${g.verb} ${qid} needs faction ${mr.faction} >= ${mr.value} with no \`when rep\``);
			}
		}
	}

	assert.deepEqual(offenders, []);
});
