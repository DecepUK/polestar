'use strict';
// File scheduling only. Eligibility comes from the base's lane and the
// candidate's inventory. Timings never exclude a file.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { read } = require('./ci-failures');

// Seconds on hosted runners, rounded up from the December queue runs.
// Split suites start with their share of the old file's time.
const timings = new Map([
	['nav-goal-floors', 385], ['nav-crossings-walkable', 312], ['text-fit', 150],
	['sky-jewels', 115], ['nav-media', 60], ['skill', 50], ['new', 50],
]);
function seconds(file) {
	const name = path.basename(file, '.test.js');
	if (/^skin-audit-(default|atlas|tabs)-/.test(name)) return 120;
	if (name.startsWith('playtest-cli-')) return 135;
	return timings.get(name) || 10;
}

function partition(files, lane) {
	assert.ok(files.length && new Set(files).size === files.length, 'empty or duplicate test inventory');
	for (const f of files) {
		assert.ok(/^tests\/(?:[\w .-]+\/)*[\w .-]+\.test\.js$/.test(f) && path.posix.normalize(f) === f, `Invalid test path: ${f}`);
	}
	const ordered = [...files].sort().sort((a, b) => seconds(b) - seconds(a));
	const total = ordered.reduce((sum, f) => sum + seconds(f), 0);
	const count = lane === 'full' ? 8 : lane === 'part' ? Math.min(6, Math.ceil(total / 360)) : 1;
	const bins = Array.from({ length: Math.min(count, files.length) }, () => ({ files: [], load: 0 }));
	for (const file of ordered) {
		// Playtests build large packs and start Lua pools. Spread those
		// processes before assigning a second one to the same runner.
		const free = file.startsWith('tests/playtest-cli-') ? bins.filter((b) => !b.files.some((f) => f.startsWith('tests/playtest-cli-'))) : [];
		const bin = (free.length ? free : bins).reduce((a, b) => a.load <= b.load ? a : b);
		bin.files.push(file);
		bin.load += seconds(file);
	}
	return bins.map((b) => b.files);
}

function inventory(lane, selected, base) {
	assert.ok(['docs', 'bot', 'part', 'full'].includes(lane));
	const files = fs.globSync('tests/**/*.test.js').map((f) => f.split(path.sep).join('/'));
	if (lane === 'full') return files;
	const wanted = new Set(selected);
	assert.equal(wanted.size, selected.length, 'duplicate selection');
	if (lane === 'part' || lane === 'bot') {
		for (const f of files) if (!fs.existsSync(path.join(base, f))) wanted.add(f);
	}
	for (const f of wanted) assert.ok(files.includes(f), `Missing selected file: ${f}`);
	return [...wanted];
}

function run(cmd, args) {
	const r = spawnSync(cmd, args, { stdio: 'inherit' });
	if (r.error) throw r.error;
	assert.equal(r.signal, null, `Runner killed by ${r.signal}`);
	return r.status;
}

// A Node assertion failure (1) with a complete report is data for the
// baseline verdict. A failed shard, missing report or crash always blocks.
function verify(expected, rows) {
	const summary = rows.at(-1);
	assert.equal(summary?.kind, 'summary', 'missing final Node summary');
	const files = rows.filter((r) => r.kind === 'file');
	assert.deepEqual(files.map((r) => r.file).sort(), [...expected].sort(), 'file inventory mismatch');
	const tests = rows.filter((r) => !r.kind);
	assert.equal(tests.length + files.length + 1, rows.length);
	assert.equal(tests.length, summary.tests + summary.suites, 'test count mismatch');
	for (const [i, t] of tests.entries()) {
		assert.equal(t.seq, i, 'duplicate or missing test record');
		assert.ok(expected.includes(t.entry) && typeof t.name === 'string' && typeof t.file === 'string');
	}
	assert.equal(summary.status, 0, 'shard failed');
	assert.equal(summary.digest, process.env.CI_INPUT_DIGEST, 'shard used different inputs');
	assert.ok(tests.every((t) => typeof t.ok === 'boolean'));
	assert.ok(files.every((f) => tests.some((t) => t.entry === f.file)), 'file without results');
	return { tests, summary };
}

function reconcile(plan, dir, summaryPath) {
	const lines = ['## Node tests', '', '| Shard | Files | Tests | Skipped | Seconds |', '|---|---:|---:|---:|---:|'];
	const all = [];
	assert.deepEqual(fs.readdirSync(dir).sort(), plan.map((_, i) => `${i}.jsonl`).sort());
	for (const [i, files] of plan.entries()) {
		const { tests, summary } = verify(files, read(path.join(dir, `${i}.jsonl`)));
		lines.push(`| ${i + 1} | ${files.length} | ${summary.tests} | ${summary.skipped} | ${Math.ceil(summary.ms / 1000)} |`);
		all.push(...tests);
	}
	assert.equal(new Set(plan.flat()).size, plan.flat().length, 'overlapping shards');
	fs.appendFileSync(summaryPath, lines.join('\n') + '\n');
	return all;
}

function main([command, dir]) {
	const { LANE, CI_BASE, BASELINE = '', GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
	if (command === 'plan') {
		// The base can predate the JSON output during rollout. Its legacy
		// list contains only space-free paths. Missing selections fail closed.
		const selected = process.env.SELECTED ? JSON.parse(process.env.SELECTED) : (process.env.LEGACY || '').split(' ').filter(Boolean);
		assert.ok(LANE === 'full' || selected.length);
		const files = inventory(LANE, selected, CI_BASE);
		const plan = partition(files, LANE);
		assert.deepEqual(plan.flat().sort(), [...files].sort());
		const matrix = plan.map((_, i) => i);
		fs.appendFileSync(GITHUB_OUTPUT, `plan=${JSON.stringify(plan)}\nmatrix=${JSON.stringify(matrix)}\nparallel=${plan.length > 1}\n`);
		console.log(`${files.length} files in ${plan.length} shard(s)`);
		return 0;
	}
	const plan = JSON.parse(process.env.PLAN);
	assert.ok(plan.length);
	if (command === 'single') {
		assert.equal(plan.length, 1);
		return run('tools/ci-tests.sh', [BASELINE, ...plan[0]]);
	}
	if (command === 'aggregate') {
		const tests = reconcile(plan, dir, GITHUB_STEP_SUMMARY);
		if (!BASELINE) return tests.some((t) => !t.ok && !t.todo) ? 1 : 0;
		const out = path.join(process.env.RUNNER_TEMP, 'combined.jsonl');
		fs.writeFileSync(out, tests.map((t) => JSON.stringify(t)).join('\n') + '\n');
		return run('tools/ci-tests.sh', [BASELINE, '--compare', out]);
	}
	assert.equal(command, 'shard');
	const i = Number(process.env.SHARD);
	const files = plan[i];
	assert.ok(files.length);
	const out = path.join(dir, `${i}.jsonl`);
	const rc = run(process.execPath, ['--test', '--test-timeout=900000', '--test-reporter=spec', '--test-reporter-destination=stdout',
		'--test-reporter=./tools/ci-shard-reporter.js', `--test-reporter-destination=${out}`, ...files]);
	const { tests, summary } = verify(files, read(out));
	assert.equal(rc, summary.success ? 0 : 1, 'Node status disagrees with final summary');
	if (rc === 1 && BASELINE && summary.failed && tests.some((t) => !t.ok)) return 0;
	return rc;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { partition, inventory, reconcile, verify };
