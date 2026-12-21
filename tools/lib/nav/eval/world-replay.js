'use strict';

// Exercise the real addon on synthetic world coordinates. The optional
// segment file can be checked independently on the full-resolution grid.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const { buildProgram, parseEmitted, tocFiles, ROOT, ADDONS } = require('../../../../tests/helpers/lua');
const { luaLiteral } = require('../../travel/route');
const { navParts } = require('../parts');
const { findInterpreter } = require('./run');
const worldGrid = require('./world-grid');

function bootstrap() {
	const zones = require('../../../../data/forever/zones.json');
	const frames = require('../../../../data/forever/map-frames.json').forever;
	const { grid } = require('../../../../addon/Polestar_Nav/PACK.json');
	const before = ['stub.walkMaps={}', 'stub.clientBuild=' + luaLiteral(grid.build.split('.').pop())];
	for (const [k, frame] of Object.entries(frames)) {
		const z = zones[k];
		if (!z) continue;
		const map = { ...frame, name: z.name, mapType: z.type, parent: z.parent || 0 };
		before.push(`stub.world.addMap(${Number(k)},${luaLiteral(map)}); stub.walkMaps[${Number(k)}] = true`);
	}
	for (const name of ['Polestar_Nav', ...navParts(path.join(ADDONS, 'Polestar_Nav'))]) {
		const files = tocFiles(name);
		if (name === 'Polestar_Nav') files.push(path.join(__dirname, 'world-grid.lua'), path.join(__dirname, 'world-replay.lua'));
		before.push(`stub.packs.${name} = ${luaLiteral(files)}`);
	}
	return buildProgram({
		stubs: ['stub_world.lua', 'stub_encoding.lua', 'stub_packs.lua'],
		addons: ['Polestar', { name: 'Polestar_Guides', files: ['MapFrames.lua'] }],
		before: before.join('\n'),
		login: true,
		script: 'assert(C_AddOns.LoadAddOn("Polestar_Nav")); assert(stub.worldWalk)',
	});
}

function queries(
	cases,
	{ faction = 'both', blind = false, motion = false, trace = false, hz = 5, speed = 7, seconds = 240, level = 60 } = {},
) {
	assert(['Alliance', 'Horde', 'both'].includes(faction), 'invalid faction');
	assert([1, 2, 4, 5, 10, 20].includes(hz) && speed > 0 && speed <= 20, 'bad movement rates');
	assert(Number.isInteger(seconds) && seconds > 0 && seconds <= 600, 'bad walk duration');
	assert(Number.isInteger(level) && level > 0 && level <= 60, 'bad character level');
	const jobs = [],
		ids = new Set();
	function point(p) {
		assert(p && [p.x, p.y, p.z].every(Number.isFinite), 'world coordinates and height required');
		return { x: p.x, y: p.y, z: p.z };
	}
	for (const a of cases) {
		assert(typeof a.id === 'string' && /^[a-z0-9._:|+-]+$/i.test(a.id) && !ids.has(a.id), 'invalid or duplicate case id');
		assert([0, 1, 2991].includes(a.c), 'unknown continent');
		ids.add(a.id);
		const from = point(a.from),
			to = point(a.to);
		for (const team of faction === 'both' ? ['Alliance', 'Horde'] : [faction]) {
			for (const reverse of a.oneWay ? [false] : [false, true]) {
				const id = [a.id, team[0], reverse ? 'back' : 'out', blind ? 'blind' : 'height'].join(':');
				jobs.push({
					id,
					c: a.c,
					from: reverse ? to : from,
					to: reverse ? from : to,
					faction: team,
					blind,
					motion,
					trace,
					hz,
					speed,
					seconds,
					level,
				});
			}
		}
	}
	return jobs;
}

// A seed or a movement setting can change without changing the route name.
// Recording extra geometry leaves the walk and its settings unchanged.
function signature({ trace, ...query }) {
	return createHash('sha256').update(JSON.stringify(query)).digest('hex');
}

function segments(id, map, kind, points) {
	const lines = [];
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1],
			b = points[i];
		if (b[3] || !Number.isFinite(a[2]) || !Number.isFinite(b[2])) continue;
		if (a[0] === b[0] && a[1] === b[1]) continue;
		lines.push([id + ':' + kind + ':' + i, map, ...a.slice(0, 3), ...b.slice(0, 3)].join('\t'));
	}
	return lines;
}

function replay(jobs, receive, { lua = findInterpreter(), batch = 64, grid } = {}) {
	const setup = bootstrap();
	const prepare = grid ? worldGrid.source(grid) : (_, run) => run();
	const flags = /luajit/i.test(path.basename(lua)) ? ['-Omaxtrace=6000,maxrecord=10000,maxmcode=8192'] : [];
	assert(Number.isInteger(batch) && batch > 0 && batch <= 256);
	for (let start = 0; start < jobs.length; start += batch) {
		const rows = jobs.slice(start, start + batch);
		const r = prepare(rows, (folder) => {
			const input =
				setup + '\nfor _,q in ipairs(' + luaLiteral(rows) + ') do stub.worldWalk(q,' + luaLiteral(folder || null) + ') end\n';
			return spawnSync(lua, [...flags, '-'], { cwd: ROOT, input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
		});
		if (r.error) throw r.error;
		if (r.status !== 0) throw new Error('world replay failed at ' + rows[0].id + '\n' + r.stderr);
		const results = parseEmitted(r.stdout);
		assert.equal(results.length, rows.length, 'missing walk result');
		for (const [i, row] of results.entries()) {
			assert.equal(row.id, rows[i].id, 'unexpected walk result');
			row.signature = signature(rows[i]);
			receive(row, rows[i]);
		}
	}
}

function main(args) {
	const { values: v, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			faction: { type: 'string' },
			motion: { type: 'boolean' },
			blind: { type: 'boolean' },
			hz: { type: 'string' },
			speed: { type: 'string' },
			seconds: { type: 'string' },
			level: { type: 'string' },
			segments: { type: 'string' },
			index: { type: 'string' },
			parts: { type: 'string' },
			limit: { type: 'string' },
			grid: { type: 'string' },
		},
	});
	assert.equal(positionals.length, 1, 'expected a terrain case file');
	assert(!v.grid || v.motion, '--grid requires --motion');
	const { cases, summary } = JSON.parse(fs.readFileSync(positionals[0], 'utf8'));
	if (summary?.build) assert.equal(summary.build, require('../../../../addon/Polestar_Nav/PACK.json').grid.build, 'terrain case build');
	const parts = Number(v.parts ?? 1),
		index = Number(v.index ?? 0),
		limit = Number(v.limit ?? cases.length);
	assert(Number.isInteger(parts) && Number.isInteger(index) && index >= 0 && index < parts, 'invalid part number');
	assert(Number.isInteger(limit) && limit > 0, 'limit must be positive');
	const selected = cases.slice(0, limit).filter((_, i) => i % parts === index);
	const opts = { faction: v.faction, motion: v.motion, blind: v.blind, trace: !!v.segments };
	for (const k of ['hz', 'speed', 'seconds', 'level']) if (v[k] !== undefined) opts[k] = Number(v[k]);
	const jobs = queries(selected, opts);
	const file = v.segments && fs.openSync(v.segments, 'wx');
	const counts = {};
	try {
		replay(
			jobs,
			(r, q) => {
				if (file !== undefined) {
					const lines = [...segments(q.id, q.c, 'route', r.line || []), ...segments(q.id, q.c, 'step', r.motion?.trace || [])];
					if (lines.length) fs.writeFileSync(file, lines.join('\n') + '\n');
					delete r.line;
					if (r.motion) delete r.motion.trace;
				}
				const key = r.motion?.result || r.state;
				counts[key] = (counts[key] || 0) + 1;
				process.stdout.write(JSON.stringify(r) + '\n');
			},
			{ grid: v.grid },
		);
	} finally {
		if (file !== undefined) fs.closeSync(file);
	}
	console.error(JSON.stringify({ cases: selected.length, queries: jobs.length, counts }));
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { queries, signature, segments, replay };
