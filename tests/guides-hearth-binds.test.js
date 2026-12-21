'use strict';
// Leveling hearthstone audit: remove binds that trigger no useful hearth in their
// own guide while overwriting a bind the route needs right after for a long crossing.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseGuide } = require('../tools/lib/dsl/parse');
const { Diagnostics } = require('../tools/lib/dsl/diag');

const ROOT = path.join(__dirname, '..');
const GUIDES = path.join(ROOT, 'guides');
const SEED = path.join(ROOT, 'forge', 'seed', 'guides');

function parse(base, rel) {
	const text = fs.readFileSync(path.join(base, rel), 'utf8');
	const diag = new Diagnostics();
	const ast = parseGuide(text, rel, diag);
	assert.deepEqual(diag.errors, [], `${rel} parses without errors`);
	return { ast, text };
}

function sethomes(ast) {
	return ast.steps.flatMap((s) => s.goals.filter((g) => g.verb === 'sethome').map((g) => g.location));
}

function tips(ast) {
	return ast.steps.flatMap((s) => (s.tips || []).map((t) => (typeof t === 'string' ? t : t.text || '')));
}

const REMOVED = [
	['forever/50-60/mount-hyjal.guide', 'Summit of Eternity', false],
	['forever/alliance/50-60/06-silithus.guide', 'Cenarion Hold', true],
	['forever/horde/50-60/06-silithus.guide', 'Cenarion Hold', true],
	['forever/alliance/07-thousand-needles.guide', 'Darkshire', true],
	['forever/alliance/40-50/01b-riverglades.guide', 'Farholde Keep', true],
	['forever/horde/06-hillsbrad-foothills.guide', 'Tarren Mill', true],
	['forever/horde/40-50/01b-riverglades.guide', "Rog'mar", true],
];

const KEPT_UPSTREAM = [
	['forever/50-60/mount-hyjal.guide', 'Everlook'],
	['forever/alliance/06-wetlands.guide', 'Deepwater Tavern'],
	['forever/alliance/30-40/06-badlands.guide', 'Stoutlager Inn'],
	['forever/horde/02-the-barrens.guide', 'The Crossroads'],
	['forever/horde/30-40/01-hillsbrad-foothills.guide', 'Tarren Mill'],
	['forever/horde/40-50/01-stranglethorn-vale.guide', "Grom'gol Base Camp"],
];

test('leveling guides do not overwrite carried hearthstone binds at unused local stops', () => {
	for (const [rel, loc, hasSeed] of REMOVED) {
		const { ast } = parse(GUIDES, rel);
		assert.ok(!sethomes(ast).includes(loc), `${rel}: no longer binds "${loc}"`);
		if (hasSeed) {
			const seed = parse(SEED, rel);
			assert.ok(!sethomes(seed.ast).includes(loc), `seed ${rel}: no longer binds "${loc}"`);
			assert.equal(
				fs.readFileSync(path.join(GUIDES, rel), 'utf8'),
				fs.readFileSync(path.join(SEED, rel), 'utf8'),
				`${rel} matches its forge/seed copy`,
			);
		}
	}
});

test('upstream hearthstone binds relied on by later zone crossings stay in place', () => {
	for (const [rel, loc] of KEPT_UPSTREAM) {
		const { ast } = parse(GUIDES, rel);
		assert.ok(sethomes(ast).includes(loc), `${rel}: keeps sethome "${loc}"`);
	}
});

test('tips in edited guides no longer claim the Hearthstone is bound at a removed inn', () => {
	const stale = [
		['forever/alliance/07-thousand-needles.guide', /hearth back to darkshire/i],
		['forever/alliance/40-50/01b-riverglades.guide', /hearthstone is set at farholde keep/i],
		['forever/horde/40-50/01b-riverglades.guide', /where your hearthstone is set/i],
		['forever/horde/50-60/06-silithus.guide', /innkeeper you just bound with/i],
	];
	for (const [rel, re] of stale) {
		const { ast } = parse(GUIDES, rel);
		for (const t of tips(ast)) {
			assert.ok(!re.test(t), `${rel}: stale tip "${t}"`);
		}
	}
});
