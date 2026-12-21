'use strict';
// Every zone crossing in data/crossings.json must be walkable on the shipped walking maps (addon/Polestar_Nav),
// both end-to-end (a <-> b) and from its own zone's interior without climbing an impassable ridge or crossing
// through the opposite zone to get around a walled-off tunnel:
//   - #5674: western-plaguelands--eastern-plaguelands-north had both ends on the west side of the walled-off
//     Terrorweb Tunnel (#4239), so Eastern Plaguelands players were routed into the west mouth and turned around.
//   - #6326: swamp-of-sorrows--blasted-lands-misty-reed-strand sat on top of the 140-yard coastal mountain ridge,
//     sending Blasted Lands players east into the mountains and Stonard players 2,300+ yd through Blasted Lands.
//   - #5774/#5399/#5733: carbonite-loch-modan--wetlands spanned 599 yd across both winding Dun Algaz tunnels,
//     drawing straight through mountain walls and looping players on the switchback.
//
// Needs data/forever and luajit or lua5.1; skips without them.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { findLua } = require('../tools/lib/lua');
const { needs, DATA } = require('./helpers/data');

const ROOT = path.join(__dirname, '..');
const lua = ['luajit', 'lua5.1'].find((b) => spawnSync(b, ['-e', 'io.write(_VERSION)'], { encoding: 'utf8' }).status === 0) || findLua();
const skip = needs('map-frames.json', 'travel.json') || (lua ? false : 'no luajit or lua5.1');

function toWorld(frames, end) {
	const hasEra = frames.era && frames.era[String(end.map)];
	const b = frames[hasEra ? 'era' : 'forever'][String(end.map)];
	assert.ok(b, `map frame missing for ${end.map}`);
	return {
		c: b.c,
		wx: b.top + ((b.bottom - b.top) * end.y) / 100,
		wy: b.left + ((b.right - b.left) * end.x) / 100,
		z: typeof end.z === 'number' ? end.z : null,
	};
}

// Known geographic detours where a zone's single flight master sits behind a real canyon or ridge loop
// (not a walled-off or cliff-top crossing). Keep this set tiny and explained.
const KNOWN_HUB_DETOUR = new Set([
	'winterspring--mount-hyjal|ancB->b',         // Summit of Eternity spirals down Hyjal's mountain road to the east pass
	'mulgore--desolace-north|ancB->b',           // Nijel's Point loops around the north-east Desolace hills to the pass
	'carbonite-elwynn-forest--stormwind-city|ancB->b', // Trade District flight master walks around the canals and Valley of Heroes bridge to the gate (2.22x)
	'alterac-mountains--silverpine-forest-lake|ancA->a', // Alterac road stays inside Alterac around the mountain ridge down to Lordamere Lake (2.30x, 0 yd in Silverpine)
	'shendralas--mulgore-drop|ancB->b',          // One-way cliff drop from Shen'dralas into Mulgore; walking uphill from Bloodhoof Village back to the cliff ledge detours via Desolace
]);

test('every zone crossing in data/crossings.json is walkable end-to-end and reachable from its own zone (#5674, #6326, #5774)', { skip }, () => {
	const { runQueries } = require('../tools/lib/nav/eval/run');
	const frames = JSON.parse(fs.readFileSync(path.join(DATA, 'map-frames.json'), 'utf8'));
	const travel = JSON.parse(fs.readFileSync(path.join(DATA, 'travel.json'), 'utf8'));
	const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'crossings.json'), 'utf8'));

	// One main-ground anchor per zone (avoid Rut'theran Village below the tree for Teldrassil).
	const anchors = new Map();
	for (const n of travel.taxi.nodes || []) {
		if (!n.map || n.map === 1438 || anchors.has(n.map)) continue;
		if (typeof n.wx === 'number' && typeof n.wy === 'number') {
			anchors.set(n.map, { name: n.name || `taxi ${n.id}`, c: n.c, wx: n.wx, wy: n.wy, z: typeof n.z === 'number' ? n.z : null });
		}
	}
	const fallback = {
		1411: { name: 'Razor Hill', map: 1411, x: 52.0, y: 42.0 },
		1412: { name: 'Bloodhoof Village', map: 1412, x: 47.0, y: 60.0 },
		1416: { name: 'Alterac road', map: 1416, x: 53.0, y: 55.0 },
		1420: { name: 'Brill', map: 1420, x: 60.0, y: 52.0 },
		1426: { name: 'Kharanos', map: 1426, x: 47.0, y: 52.0 },
		1429: { name: 'Goldshire', map: 1429, x: 42.0, y: 65.0 },
		1430: { name: 'Deadwind Pass road', map: 1430, x: 46.0, y: 52.0 },
		1438: { name: 'Dolanaar', map: 1438, x: 55.0, y: 58.0 },
		1449: { name: "Marshal's Refuge", map: 1449, x: 45.0, y: 7.0 },
		1457: { name: 'Darnassus', map: 1457, x: 56.0, y: 53.0 },
		2652: { name: "Shen'dralas centre", map: 2652, x: 45.0, y: 45.0 },
		2548: { name: 'Riverglades centre', map: 2548, x: 40.0, y: 55.0 },
		2482: { name: 'Mount Hyjal centre', map: 2482, x: 55.0, y: 55.0 },
	};
	for (const [m, fb] of Object.entries(fallback)) {
		const mid = Number(m);
		if (!anchors.has(mid)) anchors.set(mid, { name: fb.name, ...toWorld(frames, fb) });
	}

	const queries = [];
	const meta = [];
	const add = (id, map, from, to, info) => {
		queries.push({ type: 'route', id, map, from, to, floors: null, reach: null, profile: null, style: 'balanced', level: null, danger: null, keep: true });
		meta.push({ ...info, to });
	};

	let crossCount = 0;
	let dirCount = 0;
	for (const c of doc.crossings) {
		const a = toWorld(frames, c.a);
		const b = toWorld(frames, c.b);
		if (a.c !== 0 && a.c !== 1) continue;
		crossCount++;
		dirCount += c.oneWay ? 1 : 2;
		const straight = Math.hypot(a.wx - b.wx, a.wy - b.wy);
		add(`${c.id}|a->b`, a.c, [a.wx, a.wy, a.z], [b.wx, b.wy, b.z], { kind: 'cross', id: c.id, straight, aMap: c.a.map, bMap: c.b.map });
		if (!c.oneWay) {
			add(`${c.id}|b->a`, a.c, [b.wx, b.wy, b.z], [a.wx, a.wy, a.z], { kind: 'cross', id: c.id, straight, aMap: c.b.map, bMap: c.a.map });
		}
		const ancA = anchors.get(c.a.map);
		assert.ok(ancA && ancA.c === a.c, `missing hub anchor for ${c.id} side a (map ${c.a.map})`);
		if (ancA && ancA.c === a.c) {
			add(`${c.id}|ancA->a`, a.c, [ancA.wx, ancA.wy, ancA.z], [a.wx, a.wy, a.z], {
				kind: 'hub', id: c.id, straight: Math.hypot(a.wx - ancA.wx, a.wy - ancA.wy), zone: c.a.map, otherZone: c.b.map,
			});
		}
		const ancB = anchors.get(c.b.map);
		assert.ok(ancB && ancB.c === b.c, `missing hub anchor for ${c.id} side b (map ${c.b.map})`);
		if (ancB && ancB.c === b.c) {
			add(`${c.id}|ancB->b`, b.c, [ancB.wx, ancB.wy, ancB.z], [b.wx, b.wy, b.z], {
				kind: 'hub', id: c.id, straight: Math.hypot(b.wx - ancB.wx, b.wy - ancB.wy), zone: c.b.map, otherZone: c.a.map,
			});
		}
	}

	// Also verify Terrordale (north EPL) has no crossing trapped behind the Terrorweb Tunnel wall (#5674).
	const terrordale = toWorld(frames, { map: 1423, x: 15.0, y: 30.0 });
	for (const c of doc.crossings) {
		for (const side of ['a', 'b']) {
			const e = c[side];
			if (e.map !== 1423) continue;
			const w = toWorld(frames, e);
			add(`epl-north:${c.id}:${side}`, 0, [terrordale.wx, terrordale.wy, null], [w.wx, w.wy, w.z], {
				kind: 'epl', id: c.id, straight: Math.hypot(w.wx - terrordale.wx, w.wy - terrordale.wy),
			});
		}
	}

	assert.equal(crossCount, 69, `expected 69 continental crossings in data/crossings.json, got ${crossCount}`);
	assert.equal(dirCount, 137, `expected 137 directed crossings in data/crossings.json, got ${dirCount}`);
	for (const direction of ['a->b', 'b->a']) {
		const id = `mulgore--stonetalon-mountains-north-trail|${direction}`;
		assert.ok(queries.some((q) => q.id === id), `missing northern trail walk ${id}`);
	}
	const { results } = runQueries({ navDir: path.join(ROOT, 'addon', 'Polestar_Nav'), queries, lua, warm: false });
	const routes = results.filter((r) => r.type === 'route');
	assert.equal(routes.length, queries.length, `expected ${queries.length} route results, got ${routes.length}`);
	const failures = [];

	for (let i = 0; i < routes.length; i++) {
		const r = routes[i];
		const m = meta[i];
		assert.equal(r.id, queries[i].id, `result id mismatch at ${i}: ${r.id} vs ${queries[i].id}`);
		const last = r.pts && r.pts[r.pts.length - 1];
		const endGap = last ? Math.hypot(last[0] - m.to[0], last[1] - m.to[1]) : Infinity;
		const ratio = m.straight > 50 ? (r.yards || 0) / m.straight : 1;

		if (m.kind === 'cross') {
			if (!r.ok) {
				failures.push(`${r.id}: unreachable (${r.reason})`);
			} else if (endGap > 25) {
				failures.push(`${r.id}: ends ${endGap.toFixed(0)} yd from target`);
			} else if (m.straight > 400 && ratio > 1.55) {
				// A wide gap that winds through tunnels/cliffs (Dun Algaz was 599 yd straight / 978 yd walked, #5774).
				failures.push(`${r.id}: spans ${m.straight.toFixed(0)} yd straight / ${r.yards.toFixed(0)} yd walked (${ratio.toFixed(2)}x) — move ends to the zone border`);
			} else if (ratio > 2.2 && r.yards > m.straight + 80) {
				failures.push(`${r.id}: detours ${r.yards.toFixed(0)} yd for ${m.straight.toFixed(0)} yd straight (${ratio.toFixed(2)}x)`);
			}
		} else if (m.kind === 'hub') {
			const otherYd = (r.zones && r.zones[String(m.otherZone)]) || 0;
			if (!r.ok) {
				failures.push(`${r.id}: hub cannot reach crossing end (${r.reason})`);
			} else if (endGap > 30) {
				failures.push(`${r.id}: hub walk ends ${endGap.toFixed(0)} yd from crossing end`);
			} else if (!KNOWN_HUB_DETOUR.has(r.id) && ratio > 2.2 && r.yards > m.straight + 200) {
				failures.push(`${r.id}: hub detours ${r.yards.toFixed(0)} yd for ${m.straight.toFixed(0)} yd straight (${ratio.toFixed(2)}x, otherZone=${otherYd.toFixed(0)} yd)`);
			}
		} else if (m.kind === 'epl') {
			if (!r.ok) {
				failures.push(`${r.id}: EPL crossing unreachable from Terrordale (${r.reason}) — walled-off tunnel?`);
			}
		}
	}

	assert.deepEqual(failures, [], `Broken zone crossings:\n${failures.join('\n')}`);
});

test('Blasted Lands Nethergarde Keep -> Tanaris uses the road pass to Swamp of Sorrows, never the eastern coastal mountains (#6326)', () => {
	const { plannerLua } = require('../tools/lib/travel/route');
	const { runAddon } = require('./helpers/lua');
	const [out] = runAddon({
		script: plannerLua() + `
			local legs = ns.Nav.PlanRoute({
				c = 0, wx = -11158.5, wy = -3154.5, map = 1419,
				target = { c = 1, wx = -7150, wy = -3780, map = 1446, label = "Yeh'kinya" },
				faction = 1, known = {},
			})
			local crossings = {}
			for _, l in ipairs(legs or {}) do
				if l.crossing then crossings[#crossings + 1] = l.crossing end
			end
			emit(crossings)`,
	}).emitted;
	assert.ok(out.includes('carbonite-blasted-lands--swamp-of-sorrows'), `expected road pass, got ${JSON.stringify(out)}`);
	assert.ok(!out.includes('swamp-of-sorrows--blasted-lands-misty-reed-strand'), `must not route via coastal mountain ridge: ${JSON.stringify(out)}`);
});

test('Eastern Plaguelands Terrordale -> Western Plaguelands Hearthglen uses the main road, never Terrorweb Tunnel (#5674)', () => {
	const { plannerLua } = require('../tools/lib/travel/route');
	const { runAddon } = require('./helpers/lua');
	const [out] = runAddon({
		script: plannerLua() + `
			local legs = ns.Nav.PlanRoute({
				c = 0, wx = 2831.7, wy = -2901.6, map = 1423,
				target = { c = 0, wx = 2793.3, wy = -1518.3, map = 1422, label = "Hearthglen" },
				faction = 1, known = {},
			})
			local crossings = {}
			for _, l in ipairs(legs or {}) do
				if l.crossing then crossings[#crossings + 1] = l.crossing end
			end
			emit(crossings)`,
	}).emitted;
	assert.ok(out.includes('carbonite-eastern-plaguelands--western-plaguelands'), `expected Thondroril road crossing, got ${JSON.stringify(out)}`);
	assert.ok(!out.includes('western-plaguelands--eastern-plaguelands-north'), `must not route via walled Terrorweb Tunnel: ${JSON.stringify(out)}`);
});
