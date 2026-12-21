'use strict';
// polestar playtest: a pack's guides played to the end for every class they
// branch on plus one they never name, with our guides loaded beside them.
//
// Needs data/forever and Lua 5.1; skips without them.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { playtest, playGuide, buildSimPack } = require('../tools/lib/playtest');
const { commandPack } = require('../tools/lib/pack/locate');
const { PACKS, skip } = require('./helpers/playtest');

// The recommendation ranks the options by the travel time to each guide's start. The fixture ends in Brill: The
// Barrens across the sea, Silverpine Forest a ride south, whose start for an Undead is its first goal for them, not
// the Orgrimmar flight master of its Orc, Troll and Tauren steps (#3344).
test('a route choice lands on whichever option the engine recommends, not only the first', { skip }, async () => {
	const pack = commandPack({ pack: path.join(PACKS, 'handover') });
	const { results } = await playtest({ dir: pack.dir, manifest: pack.manifest, filter: 'route-choice', contextDir: pack.contextDir, contextDataDir: pack.contextDataDir });
	assert.equal(results.length, 1);
	assert.equal(results[0].ok, true, JSON.stringify(results[0]));
	assert.equal(results[0].landed, 'forever/horde/03-silverpine-forest', 'the recommended option here is the second one, a ride away');
});

// #3344: a guide starts at its first goal for the character (`only`): Silverpine's is the Orgrimmar flight master for
// an Orc, not for an Undead, in the engine (Guides.Start, the route choice's travel times) and where a play sets the
// character down. And a play prices a journey over the sea (Brill to the Barrens' start) with the travel planner,
// not as the flat hour it fell back to while the planner refused walks on the stub's client build.
test('a guide starts at its first goal for the character, and a play prices a journey over the sea', { skip }, () => {
	const pack = buildSimPack(['forever/horde/03-silverpine-forest.guide', 'forever/horde/02-the-barrens.guide']);
	try {
		const g = pack.guides.find((x) => x.id === 'forever/horde/03-silverpine-forest');
		const script = `
			local P = Polestar
			local G = P.Guides
			local here = P.PlayerPoint()
			local sp, bar = G.Get("forever/horde/03-silverpine-forest"), G.Get("forever/horde/02-the-barrens")
			local undead, orc = G.Start(sp), G.Start(sp, { race = "Orc", class = "WARRIOR", faction = "Horde" })
			w.moveTo(1420, 61, 52)
			emit({ undead = undead.map, orc = orc.map, set = here and here.map or false, cost = P.TravelCost(P.PlayerPoint(), G.Start(bar)) or false })`;
		const [out] = playGuide(pack, g, { race: 'Scourge', faction: 'Horde', cls: 'WARRIOR', script: `local w = stub.world\n${script}` });
		assert.equal(out.orc, 1454, 'an Orc starts at the Orgrimmar flight master');
		assert.notEqual(out.undead, 1454, 'an Undead does not');
		assert.equal(out.set, out.undead, 'the play sets the Undead down at their own start');
		assert.equal(typeof out.cost, 'number');
		assert.ok(out.cost > 0 && out.cost < 3600, `a priced journey: ${out.cost}`);
	} finally {
		pack.dispose();
	}
});

test('a `next` option whose `when` does not hold is no hand-over: the engine goes on to one offered, or the guide ends there', { skip }, async () => {
	const pack = commandPack({ pack: path.join(PACKS, 'handover') });
	const play = async (filter) => (await playtest({ dir: pack.dir, manifest: pack.manifest, filter, contextDir: pack.contextDir, contextDataDir: pack.contextDataDir })).results;
	const [one] = await play('conditional');
	assert.equal(one.ok, true, JSON.stringify(one));
	assert.equal(one.landed, 'forever/horde/02-the-barrens', 'Silverpine, recommended otherwise, is not offered below level 40');
	const [ends] = await play('ends');
	assert.equal(ends.ok, true, JSON.stringify(ends));
	assert.equal(ends.landed, 'handover/ends');
});
