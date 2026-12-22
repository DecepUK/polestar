'use strict';
// polestar playtest: a pack's guides played to the end for every class they
// branch on plus one they never name, with our guides loaded beside them.
//
// Needs data/forever and Lua 5.1; skips without them.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { quiet, polestar } = require('./helpers/cli');
const { tmpdir } = require('./helpers/tmp');
const { DATA_DIR, escortData, guideText } = require('./helpers/dsl');
const { loadData } = require('../tools/lib/dsl/data');
const cmd = require('../tools/commands/playtest');
const { playtest, playGuide, buildSimPack, SIMULATE, luaValue, chainDone, dungeonPicker } = require('../tools/lib/playtest');
const { playChain } = require('../tools/lib/playtest-honest');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');
const { PACKS, hasLua } = require('./helpers/playtest');

test('release data picks up optional lines only at the corrected position and target (#7097)', () => {
	const root = tmpdir();
	const dir = path.join(root, 'data', 'forever');
	const fixes = path.join(root, 'forever-db', 'corrections');
	fs.mkdirSync(dir, { recursive: true });
	fs.mkdirSync(fixes, { recursive: true });
	const { 92679: blood, 96101: camp } = require('../forever-db/corrections/quests.json');
	fs.writeFileSync(path.join(fixes, 'quests.json'), JSON.stringify({ 92679: blood, 96101: camp }));
	const quests = {
		92679: { objectives: [{ type: 'talk', id: 252800 }, { type: 'talk', id: 252448 }] },
		96101: { objectives: [{ type: 'event', id: null, text: 'Sit near the campfire (Optional)' }, { type: 'event', id: null, text: 'Gain the Boosted Rest buff' }] },
	};
	const flags = () => {
		fs.writeFileSync(path.join(dir, 'quests.json'), JSON.stringify(quests));
		const { quests: loaded } = loadData(dir);
		return [92679, 96101].map((id) => loaded[id].objectives.map((o) => o.optional));
	};
	assert.deepEqual(flags(), [[undefined, true], [true, undefined]]);
	quests[92679].objectives.reverse();
	quests[96101].objectives.reverse();
	assert.deepEqual(flags(), [[undefined, undefined], [undefined, undefined]]);
});

test('a hand-in skips an optional data objective and still checks the next line (#7097)', { skip: !hasLua }, (t) => {
	const data = escortData();
	const quest = data.quests[9700];
	quest.escort = false;
	quest.objectives[0] = { type: 'talk', id: 196, count: 1, optional: true };
	const who = { race: 'Human', faction: 'Alliance', cls: 'WARRIOR' };
	for (const worked of [false, true]) {
		const text = guideText(['guide forever/test/optional', 'title Optional', 'levels 1-10', 'zone Elwynn Forest',
			'step Take', '  accept 9700',
			...(worked ? ['step Hunt', '  kill 6 x3 quest 9700.2'] : []), 'step Return', '  turnin 9700']);
		const pack = buildSimPack([{ file: 'optional.guide', text }], data);
		t.after(pack.dispose);
		assert.ok(!pack.diag.hasErrors(), JSON.stringify(pack.diag.list));
		const [play] = playGuide(pack, pack.guides[0], who);
		const missing = playChain(pack.guides, data, who).filter((f) => f.rule === 'R5');
		if (worked) {
			assert.ok(play.done, JSON.stringify(play.stuck));
			assert.deepEqual(missing, []);
		} else {
			assert.match(play.stuck.why, /line 2 \(kill 6\),/);
			assert.equal(missing.length, 1);
			assert.match(missing[0].reason, /objective 2/);
		}
	}
});

test('looting a quest item puts it in bags and credits every held quest asking for it', { skip: !hasLua }, () => {
	const collect = (quest, count) => ({ t: 'collect', item: 8392, itemName: 'Blasted Boar Lung', quest, oi: 1, count, map: 1429, x: 50, y: 50 });
	const guide = { id: 'test/loot', pack: 'test', title: 'Supplies', minLevel: 1, maxLevel: 10, steps: [
		{ goals: [collect(2581, 2)] },
		{ when: [{ k: 'level', op: '>=', n: 10 }], goals: [collect(2583, 3)] },
	] };
	const pack = { maps: 'w.addMap(1429, { c=0, left=100, right=0, top=100, bottom=0 })', loads: `${TEST_PACK}\n${TEST_SOURCE}\nassert(Polestar.RegisterGuide(${luaValue(guide)}))` };
	const [play, state] = playGuide(pack, guide, {
		race: 'Human', faction: 'Alliance', cls: 'WARRIOR',
		before: 'w.onQuest(2581, {{type="item",required=2}}); w.onQuest(2583, {{type="item",required=3}})',
		script: `${SIMULATE}\nemit({bag=w.items[8392] or 0, sibling=w.log[2583].objectives[1].numFulfilled})`,
	});
	assert.ok(play.done);
	assert.ok(state.bag >= 2, 'the looted organs remain in bags');
	assert.equal(state.sibling, Math.min(state.bag, 3), 'the other quest reads the very same stack');
});

// A goto with a height (a cellar's stairs, a raised floor, an NPC's deck) is reached only by a visit the client's
// UnitPosition confirms on that floor (Nav.AllowGuideArrival, #3210). The simulated player stands at the goal's
// point on its floor, as a player who walked there does; one on another floor is not there.
test('the simulated player reaches a goto with a height on its floor: the Gallows\' End cellar stairs', { skip: !hasLua }, async (t) => {
	const guide = { id: 'test/floor', pack: 'test', title: 'Floors', minLevel: 1, maxLevel: 10, steps: [
		{ title: 'Brill', goals: [{ t: 'goto', map: 1420, x: 10, y: 10, text: 'Brill' }] },
		{ title: 'The cellar stairs', goals: [{ t: 'goto', map: 1420, x: 61.66, y: 51.5, z: 34.3, text: 'The cellar stairs' }] },
		{ title: 'Outside', goals: [{ t: 'goto', map: 1420, x: 40, y: 40, text: 'Outside' }] },
	] };
	const pack = { maps: 'w.addMap(1420, { c=0, left=100, right=0, top=100, bottom=0 })', loads: `${TEST_PACK}\n${TEST_SOURCE}\nassert(Polestar.RegisterGuide(${luaValue(guide)}))` };
	const below = 'local moveTo = stub.world.moveTo\nstub.world.moveTo = function(map, x, y, z) moveTo(map, x, y, z and z - 6) end';
	for (const [runner, script] of [['playtest', SIMULATE], ['addon tests', fs.readFileSync(path.join(__dirname, 'lua', 'simulate.lua'), 'utf8')]]) {
		await t.test(runner, () => {
			const [play] = playGuide(pack, guide, { race: 'Scourge', faction: 'Horde', cls: 'WARRIOR', script });
			assert.ok(play.done, JSON.stringify(play.stuck));
			const [held] = playGuide(pack, guide, { race: 'Scourge', faction: 'Horde', cls: 'WARRIOR', script: `${below}\n${script}` });
			assert.equal(held.done, false, 'a player on the floor below is not at the stairs');
			assert.equal(held.stuck && held.stuck.step, 2, JSON.stringify(held.stuck));
		});
	}
});

test('invalid explicit worker counts fail before loading reference data', async () => {
	for (const workers of [-1, 0, 1.5, Infinity, NaN]) {
		await assert.rejects(playtest({ workers }), /worker count must be a positive integer/, String(workers));
	}
});

test('invalid POLESTAR_PLAY_WORKERS fails the command instead of silently skipping plays', { skip: !hasLua && 'no Lua 5.1' }, () => {
	for (const value of ['-1', '0', '1.5', 'Infinity', 'NaN', 'nope', '', ' ']) {
		const r = polestar(['playtest', '--pack', path.join(PACKS, 'plays')], { env: { POLESTAR_PLAY_WORKERS: value } });
		assert.equal(r.status, 1, `${JSON.stringify(value)}: ${r.stdout}\n${r.stderr}`);
		assert.match(r.stderr, /worker count must be a positive integer/, value);
	}
});

test('valid worker settings reach the data checks; an explicit count wins and honest play needs no workers', async () => {
	const saved = process.env.POLESTAR_PLAY_WORKERS;
	const dataDir = tmpdir();
	const check = async (options = {}) => assert.equal((await playtest({ dataDir, ...options })).dataMissing, true);
	try {
		delete process.env.POLESTAR_PLAY_WORKERS;
		await check();
		for (const value of ['1', '2']) {
			process.env.POLESTAR_PLAY_WORKERS = value;
			await check();
		}
		process.env.POLESTAR_PLAY_WORKERS = '-1';
		await check({ workers: 1 });
		await check({ honest: true });
	} finally {
		if (saved === undefined) delete process.env.POLESTAR_PLAY_WORKERS;
		else process.env.POLESTAR_PLAY_WORKERS = saved;
	}
});

test('a guide starts with the prerequisites its accepts need that the guides chaining into it turn in for the character done, those they leave for it only to hand in in the log, and those it works in the log with their objectives open', () => {
	const step = (goals, only) => ({ only, goals });
	const a = { id: 'a', next: 'b', steps: [step([{ t: 'turnin', quest: 7003 }, { t: 'turnin', quest: 7638, only: { races: ['Human'] } }, { t: 'turnin', quest: 1 }, { t: 'accept', quest: 739 }, { t: 'accept', quest: 2 }, { t: 'accept', quest: 6127 }])] };
	const b = { id: 'b', nextChoices: ['c', 'x'], steps: [step([{ t: 'turnin', quest: 7721 }], { classes: ['Druid'] })] };
	const c = {
		id: 'c',
		steps: [step([
			{ t: 'turnin', quest: 739 },
			{ t: 'accept', quest: 704, pre: [739] },
			{ t: 'accept', quest: 3, pre: [2] }, // 2 is carried but never turned in here
			{ t: 'collect', quest: 6127, oi: 1 }, // 6127's objective is done here: in the log, not ready
			{ t: 'turnin', quest: 6127 },
			{ t: 'accept', quest: 6128, pre: [6127] },
			{ t: 'accept', quest: 7725, pre: [7003] },
			{ t: 'accept', quest: 7726, pre: [7721] },
			{ t: 'accept', quest: 7637, preAll: [7638] },
			{ t: 'accept', quest: 3261, pre: [905] },
		])],
	};
	const guides = [a, b, c];
	assert.deepEqual(chainDone(guides, c, { race: 'Dwarf', faction: 'Alliance', cls: 'WARRIOR' }), { done: [7003], carried: [739], open: [6127] });
	assert.deepEqual(chainDone(guides, c, { race: 'Human', faction: 'Alliance', cls: 'DRUID' }), { done: [7003, 7638, 7721], carried: [739], open: [6127] });
	assert.deepEqual(chainDone(guides, a, { race: 'Human', faction: 'Alliance', cls: 'DRUID' }), { done: [], carried: [], open: [] });
});

test('the chain credits a turn-in behind `when group` only when the play answers do; `when !group` only when it skips', () => {
	const a = { id: 'a', next: 'b', steps: [{ goals: [{ t: 'turnin', quest: 10 }] }, { when: [{ k: 'group', q: 11 }], goals: [{ t: 'turnin', quest: 11 }] }, { when: [{ k: 'group', q: 11, neg: true }], goals: [{ t: 'turnin', quest: 12 }] }] };
	const b = { id: 'b', steps: [{ goals: [{ t: 'accept', quest: 20, pre: [10] }, { t: 'accept', quest: 21, pre: [11] }, { t: 'accept', quest: 22, pre: [12] }] }] };
	const who = { race: 'Human', faction: 'Alliance', cls: 'WARRIOR' };
	assert.deepEqual(chainDone([a, b], b, who), { done: [10, 12], carried: [], open: [] }, 'skip by default');
	assert.deepEqual(chainDone([a, b], b, who, 'do'), { done: [10, 11], carried: [], open: [] });
});

test('the chain credits a turn-in behind `when dungeon` only for a chosen dungeon (by name or map id); `when !dungeon` only for one not chosen', () => {
	const a = { id: 'a', next: 'b', steps: [{ when: [{ k: 'dungeon', name: 'The Deadmines', map: 36 }], goals: [{ t: 'turnin', quest: 11 }] }, { when: [{ k: 'dungeon', name: 'The Deadmines', map: 36, neg: true }], goals: [{ t: 'turnin', quest: 12 }] }] };
	const b = { id: 'b', steps: [{ goals: [{ t: 'accept', quest: 21, pre: [11] }, { t: 'accept', quest: 22, pre: [12] }] }] };
	const who = { race: 'Human', faction: 'Alliance', cls: 'WARRIOR' };
	assert.deepEqual(chainDone([a, b], b, who), { done: [12], carried: [], open: [] }, 'none chosen by default: the solo route');
	for (const chosen of [['Deadmines'], ['The Deadmines'], ['36'], 'all']) assert.deepEqual(chainDone([a, b], b, who, 'skip', dungeonPicker(chosen)), { done: [11], carried: [], open: [] }, String(chosen));
	assert.deepEqual(chainDone([a, b], b, who, 'skip', dungeonPicker(['Wailing Caverns'])), { done: [12], carried: [], open: [] });
});

test('--group takes do or skip; anything else is refused', async () => {
	const bad = await quiet(() => cmd.run(['--group', 'maybe']));
	assert.equal(bad.result, 2);
	assert.match(bad.out, /--group must be do or skip/);
});

test('--learn takes profession names separated by commas, and not with --honest', async () => {
	for (const bad of ['Herbalism,', ',Skinning']) {
		const r = await quiet(() => cmd.run(['--learn', bad]));
		assert.equal(r.result, 2, bad);
		assert.match(r.out, /--learn takes profession names separated by commas/);
	}
	const honest = await quiet(() => cmd.run(['--honest', '--learn', 'Herbalism']));
	assert.equal(honest.result, 2);
	assert.match(honest.out, /--learn plays in the addon: it does not go with --honest/);
});

test('a skipped quest collect does not block the active collect beside it', { skip: !hasLua }, async (t) => {
	const guide = { id: 'test/collects', pack: 'test', title: 'Two errands', minLevel: 1, maxLevel: 5, steps: [
		{ goals: [{ t: 'accept', quest: 1, title: 'The Sceptre' }] },
		{ goals: [{ t: 'accept', quest: 2, title: 'The Gem', closedBy: [1] }] },
		{ goals: [{ t: 'collect', quest: 2, oi: 1, item: 102, itemName: 'Gem', count: 1 }, { t: 'collect', quest: 1, oi: 1, item: 101, itemName: 'Sceptre', count: 1 }] },
		{ goals: [{ t: 'turnin', quest: 1, title: 'The Sceptre' }] },
	] };
	const pack = { maps: '', loads: `${TEST_PACK}\n${TEST_SOURCE}\nassert(Polestar.RegisterGuide(${luaValue(guide)}))` };
	for (const [runner, script] of [['playtest', SIMULATE], ['addon tests', fs.readFileSync(path.join(__dirname, 'lua', 'simulate.lua'), 'utf8')]]) {
		await t.test(runner, () => {
			const [play, paid] = playGuide(pack, guide, { race: 'Human', faction: 'Alliance', cls: 'WARRIOR', script: `${script}\nemit(w.completed[1] == true)` });
			assert.ok(play.done, JSON.stringify(play.stuck));
			assert.equal(paid, true);
		});
	}
});

// Honest mode needs no Lua or private reference data. Leave out the kill to
// prove that a matching character really plays the guide and finds its error.
function honestMageArgs(broken = false, otherClassGuide = false) {
	const dir = tmpdir('polestar-honest-class-');
	fs.writeFileSync(path.join(dir, 'mage.guide'), [
		'guide test/mage', 'title Mage fixture', 'faction Alliance', 'class Mage',
		'race Human', 'levels 1-10', 'zone Elwynn Forest', 'step Kobolds',
		'  accept 7', ...(broken ? [] : ['  kill 6 x10 quest 7.1']), '  turnin 7', '',
	].join('\n'));
	if (otherClassGuide) fs.writeFileSync(path.join(dir, 'warrior.guide'), [
		'guide test/warrior', 'title Warrior fixture', 'faction Alliance', 'class Warrior',
		'race Human', 'levels 1-10', 'zone Elwynn Forest', 'step Here', '  goto 48,42', '',
	].join('\n'));
	return ['--honest', '--guides', dir, '--data', DATA_DIR];
}

for (const format of ['text', 'json']) {
	test(`--honest --class refuses a guide no character can play (${format})`, async () => {
		const r = await quiet(() => cmd.run([...honestMageArgs(true), '--class', 'Warrior', '--format', format]));
		assert.equal(r.result, 1, r.out);
		assert.match(r.out, /playtest(?: --honest)? failed: nothing played/);
		assert.doesNotMatch(r.out, /playtest --honest ok|"ok":\s*true/);
	});
}

test('--honest does not count a compatible class from outside the selected guide chain', async () => {
	const r = await quiet(() => cmd.run([...honestMageArgs(true, true), '--filter', 'test/mage', '--class', 'Warrior']));
	assert.equal(r.result, 1, r.out);
	assert.match(r.out, /nothing played/);
});

test('--honest keeps an unmatched guide filter distinct from an unplayable class', async () => {
	const r = await quiet(() => cmd.run([...honestMageArgs(), '--class', 'Mage', '--filter', 'nothing-here', '--format', 'json']));
	assert.equal(r.result, 1, r.out);
	assert.match(r.out, /no guide matches "nothing-here"/);
	assert.doesNotMatch(r.out, /nothing played/);
});

test('--honest succeeds when a matching class plays a guide with no findings', async () => {
	const args = [...honestMageArgs(), '--class', 'Mage'];
	const text = await quiet(() => cmd.run(args));
	assert.equal(text.result, 0, text.out);
	assert.match(text.out, /playtest --honest ok: 1 guide: 0 fails/);
	const json = await quiet(() => cmd.run([...args, '--format', 'json']));
	assert.equal(json.result, 0, json.out);
	const report = JSON.parse(json.out);
	assert.equal(report.ok, true);
	assert.equal(report.played, 1);
	assert.deepEqual(report.findings, []);
});

test('--honest reports the unfinished quest when a matching class plays it', async () => {
	const r = await quiet(() => cmd.run([...honestMageArgs(true), '--class', 'Mage', '--format', 'json']));
	assert.equal(r.result, 1, r.out);
	const report = JSON.parse(r.out);
	assert.equal(report.ok, false);
	assert.equal(report.played, 1);
	assert.ok(report.findings.some((f) => f.rule === 'R5' && f.severity === 'fail' && f.cls === 'MAGE' && /0\/10/.test(f.reason)), r.out);
});

test('context folders go through the same checks as compile: a typo is a usage error', async () => {
	const missing = path.join(tmpdir(), 'missing');
	for (const flag of ['--context', '--context-data']) {
		const r = await quiet(() => cmd.run(['--pack', path.join(PACKS, 'plays'), flag, missing]));
		assert.equal(r.result, 2, r.out);
		assert.match(r.out, new RegExp(`${flag} .*missing is not a folder`));
	}
});

test('missing reference data is an error naming data build, not a stuck or empty run', { skip: hasLua ? false : 'no Lua 5.1' }, async () => {
	const empty = tmpdir();
	const r = await quiet(() => cmd.run(['--pack', path.join(PACKS, 'plays'), '--data', empty, '--context-data', empty]));
	assert.equal(r.result, 1, r.out);
	assert.match(r.out, /error: reference data missing quests\.json.*: run forge data build/);
	assert.match(r.out, /playtest failed: no reference data to play against/);
	assert.doesNotMatch(r.out, /`lint`/);
	assert.doesNotMatch(r.out, /^(ok|stuck) /m);
});

test('without Lua 5.1 playtest says so and points to doctor, without a stack trace; exit 1', () => {
	const bin = tmpdir();
	const r = polestar(['playtest', path.join(PACKS, 'plays')], { env: { PATH: bin, LUA: path.join(bin, 'no-lua') } });
	assert.equal(r.status, 1, r.stderr);
	assert.match(r.stderr, /playtest failed: No Lua 5\.1 interpreter found .* Run `polestar doctor` for the install steps\./);
	assert.doesNotMatch(r.stderr, /\n\s+at /, 'no stack trace');
});

test('the pack folder is the one argument; two folders, or a folder and --pack, are a usage error', async () => {
	const two = await quiet(() => cmd.run([path.join(PACKS, 'plays'), path.join(PACKS, 'stuck')]));
	assert.equal(two.result, 2, two.out);
	assert.match(two.out, /one pack folder only/);
	const both = await quiet(() => cmd.run([path.join(PACKS, 'plays'), '--pack', path.join(PACKS, 'stuck')]));
	assert.equal(both.result, 2, both.out);
	assert.match(both.out, /the pack folder is named twice/);
	const none = await quiet(() => cmd.run([tmpdir()]));
	assert.equal(none.result, 2, none.out);
	assert.match(none.out, /no pack\.json in /);
});
