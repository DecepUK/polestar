'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const readGuide = (rel) => fs.readFileSync(path.join(ROOT, 'guides', rel), 'utf8').replace(/\r\n/g, '\n');

test('0.5.0.2 guide carrier applies all 9 recorded guide-fix edits directly to the shipped guides', () => {
	// #6121 / #6105: second Krolg visit uses Dartol's Rod of Transformation (5462) before turnin 1045
	const wetlands = readGuide('forever/alliance/06-wetlands.guide');
	assert.match(wetlands, /step Krolg\n  use 5462 @50\.8,75\.0 map 1440\n  turnin 1045\n/);

	// #6381 / #6375: Chol'aruk leads to the Thorn Hill cave mouth before collect 276070
	const barrens = readGuide('forever/horde/02-the-barrens.guide');
	assert.match(barrens, /goto 58\.16,25\.03 map 1413 "Thorn Hill cave"\n  collect 276070 quest 97003\.1/);

	// #6382 / #6328: Shadow Hold cave mouth before 5242 and 5204 across all 3 guides
	const hordeEpl = readGuide('forever/horde/50-60/05-eastern-plaguelands.guide');
	assert.match(hordeEpl, /goto 35\.12,60\.09 map 1448 "Shadow Hold"\n  kill 9861 quest 5242\.1/);
	assert.match(hordeEpl, /goto 35\.12,60\.09 map 1448 "Shadow Hold"\n  kill 9518 quest 5204\.1/);
	const hordeFelwood = readGuide('forever/horde/50-60/07-felwood.guide');
	assert.match(hordeFelwood, /goto 35\.12,60\.09 map 1448 "Shadow Hold"\n  kill 9518 quest 5204\.1/);
	const allianceWpl = readGuide('forever/alliance/50-60/04-western-plaguelands.guide');
	assert.match(allianceWpl, /goto 35\.12,60\.09 map 1448 "Shadow Hold"\n  kill 9518 quest 5204\.1/);

	// #6307 / #5824: Gahz'ridian tips explain that digging one mound reveals the next nearby
	const hordeTanaris = readGuide('forever/horde/40-50/04-tanaris.guide');
	assert.match(hordeTanaris, /when one mound is dug, the next appears nearby/);
	const allianceTanaris = readGuide('forever/alliance/40-50/04-tanaris.guide');
	assert.match(allianceTanaris, /when one mound is dug, the next appears nearby/);

	// #6305 / #6021: Looking Further (248) warns about level 24-27 Blackrock elites
	const redridge = readGuide('forever/alliance/04-redridge-mountains.guide');
	assert.match(redridge, /level 24-27 Blackrock elites guard the keep and the tower stairs/);

	// #6304 / #6217: Hardened Tortoise Shell notes Snappers and Borers drop them too
	const ashenvale = readGuide('forever/alliance/30-40/03-ashenvale.guide');
	assert.match(ashenvale, /collect 5795 quest 1105 [^\n]*Snappers and Borers drop them too/);

	// #6302 / #6298: Ombassa uses Tallstrider Call (271779) with explanatory tip on both sides
	for (const [rel, q] of [
		['forever/alliance/40-50/01b-riverglades.guide', 95986],
		['forever/horde/40-50/01b-riverglades.guide', 96105],
	]) {
		const txt = readGuide(rel);
		assert.match(txt, /tip Ombassa only appears when called with the Tallstrider Call at the clearing\./);
		assert.match(txt, new RegExp(`use 271779 quest ${q}\\.1 @59\\.6,53\\.6\\n  collect 281052 quest ${q}\\.1`));
	}

	// #6126: Northshire Abbey takes McBride's follow-ups (54, 96627) before optional Paxton turnin (91741)
	const elwynn = readGuide('forever/alliance/human/01-elwynn-forest.guide');
	assert.match(elwynn, /turnin 21[^\n]*\n  accept 54\n  accept 96627\n  turnin 91741 optional/);

	// #6003 / #5890: Mistvale gorillas loop includes the two northern Elder Mistvale Gorilla points
	const stv = readGuide('forever/horde/40-50/01-stranglethorn-vale.guide');
	assert.match(stv, /goto 32\.01,59\.82 map 1434 era r 22\n  goto 33\.60,62\.23 map 1434 era r 22\n  collect 3862 quest 571/);
});
