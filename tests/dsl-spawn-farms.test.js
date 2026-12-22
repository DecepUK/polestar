'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { needs } = require('./helpers/data');
const { goals, refData } = require('./helpers/guides-reported');
const { worldPoint } = require('../tools/lib/dsl/heights');
const farms = require('./fixtures/dsl/spawn-farms.json');

const skip = needs('professions.json', 'mechanics.json', 'npcs.json');
for (const [file, key, id, sources] of farms) {
	test(`${file} covers every local spawn for ${key} ${id}`, { skip }, () => {
		const data = refData();
		const matches = goals(`forever/${file}.guide`).filter(({ goal }) => goal[key] === id && goal.t === ({ npc: 'kill', item: 'collect', grind: 'level' })[key]);
		assert.ok(matches.length);
		for (const { goal } of matches) {
			const discs = goal.spots.map((s) => ({ ...worldPoint(data, { ...goal, ...s }), r: s.r }));
			if (goal.fromNpcsAt) assert.equal(goal.fromNpcsAt.split(';').length, discs.length);
			for (const npc of sources) {
				const row = data.spawns('npc', npc).find((s) => s.map === goal.map);
				for (const [x, y] of [...row.pts, ...row.more]) {
					const p = worldPoint(data, { map: goal.map, f: row.f, x, y });
					assert.ok(discs.some((d) => Math.hypot(p.wx - d.wx, p.wy - d.wy) <= d.r + 0.01), `${npc} at ${x},${y}`);
				}
				if (id === 1524) assert.ok(goal.fromNpcs.some((n) => n.npc === npc), `#7089 target ${npc}`);
			}
		}
	});
}

test('Cyrus takes the molt from the hoard without a drake hunt', { skip }, () => {
	const { goal } = goals('forever/horde/50-60/04-azshara.guide').find(({ goal }) => goal.item === 10575);
	assert.equal(goal.spots.length, 2);
	assert.ok(!goal.fromNpcs?.some((n) => n.npc === 9461));
});
