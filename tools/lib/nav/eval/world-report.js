'use strict';

// Compare all queries from the same world inventory. One missing shard or
// a changed target invalidates the run even when totals agree.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { queries, signature } = require('./world-replay');

function totals() {
	return {
		queries: 0, routes: {}, motion: {}, lastEight: 0, withinEight: 0, reversals: 0, nearBorder: 0,
		detours: 0, motionDetours: 0, extraCrossings: 0,
	};
}

// A replan can abandon a short route. Count the ground already covered
// plus the least distance still to walk even when a failed step ends the run.
function movement(row, terrain) {
	const m = row.motion;
	return {
		// Record a close approach separately from an arrival. A failed
		// movement step can still have an obstacle between the two floors.
		approach: m?.result === 'reached' ||
			((m?.result === 'lost' || m?.result === 'radius') &&
				Number.isFinite(m.left) && Number.isFinite(m.dz) && m.left ** 2 + m.dz ** 2 <= 64),
		detour: Number.isFinite(m?.walked) && Number.isFinite(m.left) && m.result !== 'transit' &&
			m.walked + m.left > terrain.pathYards * 1.5 + 20,
		extra: terrain.kind === 'zone-edge' && m?.changes > 1,
	};
}

function add(b, row, detour, moves) {
	const m = row.motion;
	b.queries++;
	b.routes[row.state] = (b.routes[row.state] || 0) + 1;
	if (detour) b.detours++;
	if (!m) return;
	if (moves.detour) b.motionDetours++;
	if (moves.approach) b.withinEight++;
	if (moves.extra) b.extraCrossings++;
	b.motion[m.result] = (b.motion[m.result] || 0) + 1;
	if (m.result === 'lost' && m.left <= 8) b.lastEight++;
	b.reversals += m.reversals || 0;
	b.nearBorder += m.nearBorder || 0;
}

function index(jobs, rows, mode) {
	const found = new Map();
	const expected = new Map(jobs.map((q) => [q.id, q]));
	for (const r of rows) {
		assert(expected.has(r.id), 'unexpected walk ' + r.id);
		assert(!found.has(r.id), 'duplicate walk ' + r.id);
		assert(!!r.motion === mode.motion && !!r.grid === mode.grid, 'mixed replay mode ' + r.id);
		assert(r.signature === signature(expected.get(r.id)), 'different route or movement settings for ' + r.id);
		assert(['checked', 'refused', 'partial', 'unchecked'].includes(r.state), 'invalid route ' + r.id);
		if (mode.motion) assert(typeof r.motion.result === 'string' && r.motion.result.length, 'missing movement result ' + r.id);
		found.set(r.id, r);
	}
	for (const q of jobs) assert(found.has(q.id), 'missing walk ' + q.id);
	return found;
}

function report(cases, rows, { before, ...options } = {}) {
	assert(cases.length && rows.length, 'missing world results');
	const mode = { motion: !!rows[0].motion, grid: !!rows[0].grid };
	assert(!mode.grid || mode.motion, 'detailed replay mode requires movement');
	const jobs = queries(cases, { ...options, motion: mode.motion });
	const now = index(jobs, rows, mode);
	const old = before && index(jobs, before, mode);
	const summary = { ...mode, total: totals(), byMap: {}, byKind: {}, flagged: [] };
	if (old) summary.changes = {
		gainedRoute: [], lostRoute: [], gainedWalk: [], lostWalk: [], gainedApproach: [], lostApproach: [],
		newReversals: [], fewerReversals: [], newMotionDetours: [], newExtraCrossings: [],
	};
	const targets = new Map(cases.map((c) => [c.id, c]));
	for (const { id } of jobs) {
		const r = now.get(id);
		const a = targets.get(id.split(':').slice(0, -3).join(':'));
		// The witness is a possible dry walk. A large excess is an inspection
		// lead since danger and the cost of a climb can justify a detour.
		const detour = r.state === 'checked' && !r.rides && !r.wet && r.yards > a.pathYards * 1.5 + 20;
		const kind = a.kind || 'other';
		assert(!Object.hasOwn(Object.prototype, kind), 'bad terrain kind');
		const moves = movement(r, a);
		add(summary.total, r, detour, moves);
		add((summary.byMap[a.c] ??= totals()), r, detour, moves);
		add((summary.byKind[kind] ??= totals()), r, detour, moves);
		if (detour || moves.detour || moves.extra || r.motion?.reversals || ['stalled', 'timeout', 'height mismatch'].includes(r.motion?.result)) {
			summary.flagged.push({
				id,
				yards: r.yards,
				reference: a.pathYards,
				detour,
				walked: r.motion?.walked,
				left: r.motion?.left,
				motionDetour: moves.detour,
				zoneChanges: r.motion?.changes,
				extraCrossing: moves.extra,
				motion: r.motion?.result,
				reversals: r.motion?.reversals,
			});
		}
		if (old) {
			const p = old.get(id);
			const c = summary.changes;
			if ((p.state === 'checked') !== (r.state === 'checked')) {
				c[r.state === 'checked' ? 'gainedRoute' : 'lostRoute'].push(id);
			}
			if ((p.motion?.result === 'reached') !== (r.motion?.result === 'reached')) {
				c[r.motion?.result === 'reached' ? 'gainedWalk' : 'lostWalk'].push(id);
			}
			const turns = (r.motion?.reversals || 0) - (p.motion?.reversals || 0);
			if (turns) c[turns > 0 ? 'newReversals' : 'fewerReversals'].push(id);
			const prior = movement(p, a);
			if (moves.approach !== prior.approach) c[moves.approach ? 'gainedApproach' : 'lostApproach'].push(id);
			if (moves.detour && !prior.detour) c.newMotionDetours.push(id);
			if (moves.extra && !prior.extra) c.newExtraCrossings.push(id);
		}
	}
	return summary;
}

function load(files) {
	return files.flatMap((file) =>
		fs
			.readFileSync(file, 'utf8')
			.split(/\r?\n/)
			.filter(Boolean)
			.map((s) => JSON.parse(s)),
	);
}

if (require.main === module) {
	const {
		values: v,
		positionals: [inventory, ...files],
	} = parseArgs({
		allowPositionals: true,
		options: {
			faction: { type: 'string' },
			blind: { type: 'boolean' },
			before: { type: 'string', multiple: true },
			hz: { type: 'string' },
			speed: { type: 'string' },
			level: { type: 'string' },
			seconds: { type: 'string' },
		},
	});
	assert(inventory && files.length, 'expected terrain cases followed by replay files');
	const options = { faction: v.faction, blind: v.blind, before: v.before && load(v.before) };
	for (const k of ['hz', 'speed', 'level', 'seconds']) if (v[k] !== undefined) options[k] = Number(v[k]);
	const { cases } = JSON.parse(fs.readFileSync(inventory, 'utf8'));
	console.log(JSON.stringify(report(cases, load(files), options), null, 2));
}

module.exports = { report };
