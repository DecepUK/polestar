'use strict';
// Flight-path pickups from the 1-60 Forever route audit (Alliance: Talrendis Point,
// Thalanaar, Westfall Ironforge; Horde: Moonglade).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseGuide } = require('../tools/lib/dsl/parse');
const { Diagnostics } = require('../tools/lib/dsl/diag');

const GUIDES = path.join(__dirname, '..', 'guides');

function loadAst(rel) {
	const file = path.join(GUIDES, rel);
	const diag = new Diagnostics();
	const ast = parseGuide(fs.readFileSync(file, 'utf8'), file, diag);
	assert.deepEqual(diag.errors, [], `${rel}: parse errors: ${JSON.stringify(diag.errors)}`);
	return ast;
}

test('Alliance: Talrendis Point is learned at Forest Song (06-wetlands, catch-up 02-desolace) and flown to on 03-ashenvale and 04-tanaris', () => {
	const wetlands = loadAst('forever/alliance/06-wetlands.guide');
	const fsIdx = wetlands.steps.findIndex((s) => s.title === 'Forest Song');
	const tpIdx = wetlands.steps.findIndex((s) => s.goals.some((g) => g.verb === 'getfp' && g.location === 'Talrendis Point'));
	assert.ok(fsIdx >= 0 && tpIdx === fsIdx + 1, `06-wetlands: Talrendis Point getfp right after Forest Song (${fsIdx} -> ${tpIdx})`);

	const ashen = loadAst('forever/alliance/30-40/03-ashenvale.guide');
	const flyStep = ashen.steps.find((s) => s.goals.some((g) => g.verb === 'fly' && g.location === 'Talrendis Point'));
	const walkStep = ashen.steps.find((s) => s.title === 'To Ashenvale');
	assert.ok(flyStep, '03-ashenvale: Fly to Talrendis Point shortcut step');
	assert.ok((flyStep.when || []).some((w) => w.k === 'taxi' && !w.neg && w.name === 'Talrendis Point'));
	assert.ok((walkStep.when || []).some((w) => w.k === 'taxi' && w.neg && w.name === 'Talrendis Point'));

	const desolace = loadAst('forever/alliance/30-40/02-desolace.guide');
	const catchup = desolace.steps.find((s) => s.goals.some((g) => g.verb === 'getfp' && g.location === 'Talrendis Point'));
	assert.ok(catchup, '02-desolace: catch-up Talrendis Point getfp');
	assert.ok((catchup.when || []).some((w) => w.k === 'taxi' && w.neg && w.name === 'Talrendis Point'));

	const tanaris = loadAst('forever/alliance/40-50/04-tanaris.guide');
	const tanFly = tanaris.steps.find((s) => s.goals.some((g) => g.verb === 'fly' && g.location === 'Talrendis Point'));
	const astFly = tanaris.steps.find((s) => s.title === 'Fly to Astranaar');
	const intoAz = tanaris.steps.find((s) => s.title === 'Into Azshara');
	assert.ok(tanFly, '04-tanaris: Fly to Talrendis Point shortcut');
	assert.ok((tanFly.when || []).some((w) => w.k === 'taxi' && !w.neg && w.name === 'Talrendis Point'));
	assert.ok((astFly.when || []).some((w) => w.k === 'taxi' && w.neg && w.name === 'Talrendis Point'));
	assert.ok((intoAz.when || []).some((w) => w.k === 'taxi' && w.neg && w.name === 'Talrendis Point'));
});

test('Alliance: Thalanaar is learned at Falfindel Waywarder in 30-40/03-ashenvale', () => {
	const ashen = loadAst('forever/alliance/30-40/03-ashenvale.guide');
	const falf = ashen.steps.find((s) => s.title === 'Falfindel Waywarder');
	assert.ok(falf && falf.goals.some((g) => g.verb === 'getfp' && g.location === 'Thalanaar'), '03-ashenvale Falfindel Waywarder includes getfp Thalanaar');
});

test('Alliance: Ironforge is learned on Westfall Shaman training and Hall of Thanes Ironforge visits', () => {
	const westfall = loadAst('forever/alliance/02-westfall.guide');
	const sham = westfall.steps.find((s) => s.title === 'Shaman training');
	const hall = westfall.steps.find((s) => s.title === 'Thom Filch and Afadra Dunwall');
	assert.ok(sham && sham.goals.some((g) => g.verb === 'getfp' && g.location === 'Ironforge'), '02-westfall Shaman training includes getfp Ironforge');
	assert.ok(hall && hall.goals.some((g) => g.verb === 'getfp' && g.location === 'Ironforge'), '02-westfall Hall of Thanes Ironforge visit includes getfp Ironforge');
});

test('Horde: Moonglade is learned after Salfa in 50-60/03-winterspring and flown to in 50-60/04-azshara', () => {
	const ws = loadAst('forever/horde/50-60/03-winterspring.guide');
	const salfaIdx = ws.steps.findIndex((s) => s.title === 'Salfa');
	const mgIdx = ws.steps.findIndex((s) => s.goals.some((g) => g.verb === 'getfp' && g.location === 'Moonglade'));
	assert.ok(salfaIdx >= 0 && mgIdx === salfaIdx + 1, `03-winterspring: Moonglade getfp right after Salfa (${salfaIdx} -> ${mgIdx})`);
	assert.ok((ws.steps[mgIdx].when || []).some((w) => w.k === 'rep'), 'Moonglade detour requires Timbermaw Hold Neutral');

	const az = loadAst('forever/horde/50-60/04-azshara.guide');
	const flyMg = az.steps.find((s) => s.goals.some((g) => g.verb === 'fly' && g.location === 'Moonglade'));
	assert.ok(flyMg, '04-azshara: Fly to Moonglade shortcut step');
	assert.ok((flyMg.when || []).some((w) => w.k === 'taxi' && !w.neg && w.name === 'Moonglade'));
});
