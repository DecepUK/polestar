'use strict';
// An escort quest step that carries a wake-up/helper `use` goal before
// `complete` (A Little Help From My Friends's Spraggle's Canteen #5786,
// Kerlonian Evershade's Horn of Awakening): the escort arrow and active goal
// follow `complete` / the escort's destination rather than pointing back to the
// `use` spot. Real Engine against the stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runAddon } = require('./helpers/lua');
const { guideText, compile, writeTestPack, escortData } = require('./helpers/dsl');

function runEscort(lines, script) {
	const r = compile(guideText(['guide forever/test/escort', 'title Test', 'faction Alliance', 'levels 1-10', 'zone Elwynn Forest', '', ...lines]), escortData());
	assert.deepEqual(r.errors, []);
	const [guide] = r.guides;
	const { dir, scripts } = writeTestPack([guide], escortData());
	try {
		const loads = scripts.map((f) => `assert(loadfile(${JSON.stringify(f)}))("Polestar_Guides", ns)`).join('\n');
		return runAddon({
			stubs: ['stub_world.lua'],
			before: `local w = stub.world
				w.race, w.raceName, w.faction, w.class, w.className = "Human", "Human", "Alliance", "WARRIOR", "Warrior"
				w.level = 5
				w.addMap(1429, { name = "Elwynn Forest", c = 1415, left = 1535.4166, right = -1941.6666, top = 1300.0, bottom = -1060.4166 })
				w.moveTo(1429, 51.8, 49.9)`,
			addons: ['Polestar'],
			saved: { Polestar: 'PolestarDB = { schema = 1, settings = { behavior = { autoSelectGuide = false, groupQuests = "do" } } }' },
			script: `do local ns = {}
				${loads}
				end
				stub.login(); stub.advance(0.5)
				local w, E, N = stub.world, Polestar.Engine, Polestar.Nav
				E.SetGuide(${JSON.stringify(guide.id)})
				stub.advance(0.5)
				${script}`,
		}).emitted;
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

test('an escort with a helper use before complete leads to the destination goto instead of the use point (#5786)', () => {
	const [started, arrived] = runEscort([
		'step Ringo',
		'  accept 9700',
		'step Escort Ringo',
		'  goto 43.7,8.3',
		'  use 159 quest 9700.1 @51.8,49.9 map 1429',
		'  complete 9700',
	], `
		w.accept(9700, { { text = "Escort Brother Danil", required = 1 }, { text = "Kobold Vermin slain", required = 3 } })
		stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)
		local t1 = N.GetTarget()
		local v1 = E.GetStepView(2)
		emit({ step = E.GetStepIndex(), x = t1 and t1.x, y = t1 and t1.y, cur = v1.current })
		w.moveTo(1429, 43.7, 8.3)
		stub.advance(0.6)
		local t2 = N.GetTarget()
		local v2 = E.GetStepView(2)
		emit({ x = t2 and t2.x, y = t2 and t2.y, cur = v2.current })
	`);
	assert.equal(started.step, 2);
	assert.deepEqual([started.x, started.y], [43.7, 8.3], 'arrow leads to the escort destination instead of back to the use item');
	assert.deepEqual([arrived.x, arrived.y], [43.7, 8.3], 'arrival never flips the arrow back to the use spot');
	assert.equal(arrived.cur, 3, 'step focus advances onto complete rather than getting stuck on the wake-up item');
});

test('an escort with a helper use before a placed complete leads to the complete coordinates', () => {
	const [out] = runEscort([
		'step Kerlonian',
		'  accept 9700',
		'  goto 44.4,76.4 "Kerlonian Evershade"',
		'  use 159 quest 9700.1 @44.4,76.4 map 1429',
		'  complete 9700 @41.6,89.9',
	], `
		w.accept(9700, { { text = "Escort Brother Danil", required = 1 }, { text = "Kobold Vermin slain", required = 3 } })
		stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.6)
		local t = N.GetTarget()
		local v = E.GetStepView(1)
		emit({ x = t and t.x, y = t and t.y, cur = v.current })
	`);
	assert.deepEqual([out.x, out.y], [41.6, 89.9], 'arrow leads to complete endpoint instead of starting use point');
});
