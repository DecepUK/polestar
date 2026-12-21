'use strict';
// Screen nearby pairs of located guide goals in both directions. Each flag is a lead to replay.
// This exercises the walking maps directly. Guide conditions, flights, player movement and collision
// are outside the test. The opposite direction is a control, even on a one-way descent.
//
//   node tools/lib/nav/eval/detours.js --out walks.json
//   node tools/lib/nav/eval/detours.js --map 2652 --per-map 8 --candidate <Polestar_Nav> --out walks.json
//   node tools/lib/nav/eval/detours.js --full --nav <Polestar_Nav> --out walks.json

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { DATA, ROOT } = require('../../paths');
const { Geo } = require('../../planner/geo');
const { loadGuides } = require('./reach');
const { lineLength } = require('./metrics');
const { runRoutes, PROFILES } = require('./run');

const flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const round = (n) => Math.round(n * 100) / 100;
const steep = Math.tan(50 * Math.PI / 180);
const dropWarning = 14.57; // yards of consecutive steep descent
const order = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function allows(factions, profile) {
	if (!factions || factions === 'AH') return true;
	return Array.isArray(factions) ? factions.includes(profile) : factions === profile || factions === profile[0];
}

// Keep source order within a guide. Deduplicate identical endpoint pairs per faction. Sample each
// starting map separately, reserving room for both known relief and borders where available.
function sample(guides, geo, { perMap = 2, map, continents } = {}) {
	const groups = new Map();
	const seen = new Set();
	for (const guide of [...guides].sort(order)) {
		for (const profile of PROFILES) {
			if (!allows(guide.faction, profile) || !Array.isArray(guide.steps)) continue;
			let last;
			for (const [si, step] of guide.steps.entries()) {
				if (!allows(step.only?.factions, profile) || !Array.isArray(step.goals)) continue;
				for (const [gi, goal] of step.goals.entries()) {
					if (!allows(goal.only?.factions, profile)) continue;
					if (['fly', 'hearth', 'boat', 'zeppelin', 'portal', 'teleport'].includes(goal.t)) {
						last = null;
						continue;
					}
					if (![goal.map, goal.x, goal.y].every(Number.isFinite)) continue;
					const w = geo.toWorld(goal.map, goal.x, goal.y, goal.f);
					if (!w || (continents && !continents.has(w.c))) {
						last = null;
						continue;
					}
					const prev = last;
					last = { ref: `${si + 1}.${gi + 1}`, c: w.c, zone: goal.map, at: [round(w.wx), round(w.wy), goal.z ?? null] };
					if (!prev || prev.c !== w.c) continue;
					const from = prev.at, to = last.at;
					const distance = flat(from, to);
					if (distance < 40 || distance > 900) continue;
					const key = [w.c, profile, ...[from.join(','), to.join(',')].sort()].join('|');
					if (seen.has(key)) continue;
					seen.add(key);
					const id = `${guide.id}#${prev.ref}-${last.ref}-${profile}`;
					const relief = [from[2], to[2]].every(Number.isFinite) ? Math.abs(from[2] - to[2]) : null;
					const pair = { id, profile, map: w.c, zone: prev.zone, toZone: last.zone, border: prev.zone !== last.zone, from, to, relief, direct: round(distance) };
					if (!groups.has(prev.zone)) groups.set(prev.zone, []);
					groups.get(prev.zone).push(pair);
				}
			}
		}
	}
	const selected = [];
	for (const zone of [...groups.keys()].sort((a, b) => a - b)) {
		if (map !== undefined && zone !== map) continue;
		const rows = groups.get(zone).sort((a, b) => (b.relief ?? -1) - (a.relief ?? -1) || order(a, b));
		const border = rows.find((p) => p.border);
		const local = rows.find((p) => !p.border);
		const first = [local, border].filter(Boolean);
		selected.push(...[...first, ...rows.filter((p) => !first.includes(p))].slice(0, perMap));
	}
	return selected;
}

// The drawing can repeat the requested Z. The harness also supplies the nearest goal node.
// Neither is a collision check. Keep unknown elevations distinct from supported endpoints.
function wrongFloor(point, requested) {
	return Number.isFinite(requested[2]) && (!point || !Number.isFinite(point[2]) ||
		flat(point, requested) > 10 || Math.abs(point[2] - requested[2]) > 6);
}

function measure({ from, to }, r, startNode) {
	const pts = r.pts || [];
	const end = pts.at(-1);
	const flags = [];
	const heightKnown = [from[2], to[2]].every(Number.isFinite);
	let status = 'line';
	if (!r.ok) status = 'refused';
	else if (r.reached || pts.length < 2 || flat(pts[0], from) > 1 || flat(end, to) > 1) status = 'partial';
	else if (wrongFloor(r.goal, to) || wrongFloor(end, to) || wrongFloor(pts[0], from) ||
		(startNode && wrongFloor(startNode, from))) status = 'floor';
	if (status !== 'line') flags.push(status);
	const yards = r.ok ? round(lineLength(pts)) : null;
	const ratio = status === 'line' ? round(yards / flat(from, to)) : null;
	if (ratio >= 1.5 && yards - flat(from, to) >= 50) flags.push('detour');
	let sharp = 0, returns = 0, down = 0, drop = 0, climb = 0;
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1], b = pts[i], c = pts[i + 1];
		const d = flat(a, b);
		if (c && d >= 1 && flat(b, c) >= 1) {
			const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
			if (dot < Math.cos(150 * Math.PI / 180) * d * flat(b, c)) sharp++;
			if (flat(a, c) < 1) returns++;
		}
		const dz = [a[2], b[2]].every(Number.isFinite) ? a[2] - b[2] : 0;
		// Adjacent small drops can add up. A lift or an intervening ledge can also explain this.
		down = dz > Math.max(2, steep * d + 1) ? down + dz : 0;
		drop = Math.max(drop, down);
		if (d >= 4 && -dz > steep * d) climb++;
	}
	if (sharp) flags.push('sharp');
	if (returns) flags.push('returnXY');
	if (drop > dropWarning) flags.push('drop');
	if (climb) flags.push('climb');
	if (r.hubs?.length) flags.push('hostileHub');
	return { status, heightKnown, yards, ratio, cost: r.cost ?? null, sharp, returns, drop: round(drop), climb, flags,
		reason: r.reason, reached: r.reached, goal: r.goal, endZones: r.endZones, hubs: r.hubs, wet: r.wet, pts };
}

const directions = ['forward', 'reverse'];

function evaluate(pairs, navDir, run) {
	const routes = pairs.flatMap((p) => [p, { ...p, id: p.id + '/reverse', from: p.to, to: p.from }]);
	const results = run(navDir, routes);
	if (results.length !== routes.length || results.some((r, i) => r.id !== routes[i].id)) throw new Error('Unmatched route results');
	// A successful return walk exposes the starting surface of the outward walk as its goal node.
	const lines = results.map((r, i) => measure(routes[i], r, results[i % 2 ? i - 1 : i + 1].goal));
	return pairs.map((_, i) => {
		const forward = lines[2 * i], reverse = lines[2 * i + 1];
		const both = forward.status === 'line' && reverse.status === 'line';
		const asymmetric = both && Math.max(forward.yards, reverse.yards) > 1.5 * Math.min(forward.yards, reverse.yards);
		return { forward, reverse, asymmetric };
	});
}

function change(a, b) {
	const lost = a.status === 'line' && b.status !== 'line';
	const matched = a.status === 'line' && b.status === 'line';
	const delta = (k) => matched && Number.isFinite(a[k]) && Number.isFinite(b[k]) ? round(b[k] - a[k]) : null;
	const added = b.flags.filter((flag) => !a.flags.includes(flag));
	const yards = delta('yards'), cost = delta('cost');
	const review = lost || added.length > 0 || yards > 5 || cost > 5 || b.returns > a.returns || b.sharp > a.sharp || b.drop > Math.max(dropWarning, a.drop);
	return { matched, lost, yards, cost, added, review };
}

function scan(pairs, nav, candidate, run = (navDir, routes) => runRoutes({ navDir, routes })) {
	const summary = { pairs: pairs.length, maps: new Set(pairs.map((p) => p.zone)).size, borders: pairs.filter((p) => p.border).length,
		flagged: 0, newAsymmetric: 0, matched: 0, knownHeights: 0, lost: 0, shorter: 0, longer: 0, review: 0 };
	const rows = [];
	// Reuse a single worker and bound harness output even for the full sweep.
	for (let i = 0; i < pairs.length; i += 128) {
		const batch = pairs.slice(i, i + 128);
		const base = evaluate(batch, nav, run);
		const trial = candidate && evaluate(batch, candidate, run);
		batch.forEach((p, j) => {
			const row = { ...p, base: base[j] };
			if (row.base.asymmetric || directions.some((d) => row.base[d].flags.length)) summary.flagged++;
			if (trial) {
				row.trial = trial[j];
				row.changes = { newAsymmetric: row.trial.asymmetric && !row.base.asymmetric };
				if (row.changes.newAsymmetric) summary.newAsymmetric++;
				for (const d of directions) {
					const diff = change(row.base[d], row.trial[d]);
					row.changes[d] = diff;
					if (diff.matched) summary.matched++;
					if (diff.matched && row.base[d].heightKnown) summary.knownHeights++;
					if (diff.lost) summary.lost++;
					if (diff.yards < -5) summary.shorter++;
					if (diff.yards > 5) summary.longer++;
					if (diff.review) summary.review++;
				}
			}
			rows.push(row);
		});
	}
	return {
		scope: 'Review candidates only. Drawn walking lines, no physical collision checks.',
		units: 'flagged and newAsymmetric count pairs. matched, knownHeights, lost, shorter, longer and review count directions.',
		summary, pairs: rows,
	};
}

function main() {
	const { values: o } = parseArgs({ options: {
		nav: { type: 'string', default: path.join(ROOT, 'addon', 'Polestar_Nav') },
		candidate: { type: 'string' }, out: { type: 'string' }, map: { type: 'string' },
		'per-map': { type: 'string' }, full: { type: 'boolean' },
	} });
	const map = o.map === undefined ? undefined : Number(o.map);
	const perMap = Number(o['per-map'] ?? 2);
	if (!o.out || (o.full && o['per-map'] !== undefined) || !Number.isSafeInteger(perMap) || perMap <= 0 ||
		(map !== undefined && (!Number.isSafeInteger(map) || map < 1))) {
		throw new Error('Use --out file.json [--map ID] [--per-map N | --full] [--nav folder] [--candidate folder]');
	}
	const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
	const geo = new Geo(read(path.join(DATA, 'map-frames.json')), read(path.join(DATA, 'zones.json')));
	const continents = new Set(Object.keys(read(path.join(o.nav, 'PACK.json')).maps).map(Number));
	const pairs = sample(loadGuides(path.join(ROOT, 'addon')), geo, { map, continents, perMap: o.full ? Infinity : perMap });
	if (!pairs.length) throw new Error('No eligible guide pairs for the selected maps');
	const report = scan(pairs, o.nav, o.candidate);
	fs.writeFileSync(o.out, JSON.stringify(report) + '\n');
	console.log(JSON.stringify(report.summary));
}

if (require.main === module) main();
module.exports = { sample, measure, scan };
