'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tmpdir } = require('./helpers/tmp');
const { partition, inventory, verify } = require('../tools/ci-shards');
const { compare, read, rerunArgs } = require('../tools/ci-failures');

test('the full glob partitions once, deterministically, with the two longest files apart', () => {
	const files = fs.globSync('tests/**/*.test.js').map((f) => f.split(path.sep).join('/'));
	const plan = partition(inventory('full'), 'full');
	assert.equal(plan.length, 8);
	assert.ok(plan.every((bin) => bin.filter((f) => f.startsWith('tests/playtest-cli-')).length <= 1));
	assert.deepEqual(plan, partition([...files].reverse(), 'full'));
	assert.deepEqual(plan.flat().sort(), files.sort());
	assert.equal(plan[0][0], 'tests/nav-goal-floors.test.js');
	assert.equal(plan[1][0], 'tests/nav-crossings-walkable.test.js');
	for (const bad of [[], [files[0], files[0]], ['tests/../bad.test.js'], ['tests/*.test.js']]) assert.throws(() => partition(bad, 'full'));
	for (const lane of ['docs', 'bot', 'part']) assert.equal(partition(['tests/new file.test.js'], lane).length, 1);
	assert.equal(partition(files, 'part').length, 6);
	assert.deepEqual(inventory('part', [files[0]], tmpdir()).sort(), files, 'include tests absent on the base');
});

test('split playtest cases keep their original names for both the baseline and the base rerun', () => {
	const file = 'tests/playtest.test.js';
	const original = { file, name: 'one case' };
	const moved = { ...original, file: 'tests/playtest-cli-level.test.js' };
	assert.deepEqual(compare([original], [moved]).known, [moved]);
	assert.deepEqual(compare([original, { ...moved, ok: true }], [moved]).added, [moved]);
	const base = tmpdir();
	fs.mkdirSync(path.join(base, 'tests'));
	fs.writeFileSync(path.join(base, file), '');
	assert.equal(rerunArgs([moved], base).at(-1), file);
});

test('real shard reports reconcile nested and skipped tests, reject lost records and enforce the base verdict', () => {
	const cwd = tmpdir();
	for (const d of ['tools', 'tests', 'results', 'base/tests']) fs.mkdirSync(path.join(cwd, d), { recursive: true });
	for (const tool of ['ci-shards.js', 'ci-shard-reporter.js', 'ci-failures.js', 'ci-tests.sh']) {
		fs.copyFileSync(path.join(__dirname, '..', 'tools', tool), path.join(cwd, 'tools', tool));
	}
	const files = ['tests/one case.test.js', 'tests/two.test.js'];
	const baseline = path.join(cwd, 'base.jsonl');
	fs.writeFileSync(baseline, JSON.stringify({ file: files[1], name: 'old', ok: true }));
	const fail = "require('node:test')('new', () => { throw Error('failed'); });";
	fs.writeFileSync(path.join(cwd, files[0]), fail);
	fs.writeFileSync(path.join(cwd, files[1]), "const {test} = require('node:test'); test('outer', async t => { await t.test('inner', () => {}); }); test.skip('later', () => {});");
	const env = { ...process.env, RUNNER_TEMP: cwd, CI_BASE: path.join(cwd, 'base'), BASELINE: baseline,
		PLAN: JSON.stringify(files.map((f) => [f])), GITHUB_STEP_SUMMARY: path.join(cwd, 'summary') };
	delete env.NODE_TEST_CONTEXT;
	const run = (command, extra = {}) => spawnSync(process.execPath, ['tools/ci-shards.js', command, 'results'], { cwd, env: { ...env, ...extra }, encoding: 'utf8' });
	for (const SHARD of ['0', '1']) {
		const r = run('shard', { SHARD });
		assert.equal(r.status, 0, r.stdout + r.stderr);
	}
	const aggregate = () => run('aggregate');
	const unseen = aggregate();
	assert.equal(unseen.status, 1, unseen.stdout + unseen.stderr);
	assert.match(unseen.stdout, /UNSEEN/);
	fs.writeFileSync(path.join(cwd, 'base', files[0]), fail);
	const known = aggregate();
	assert.equal(known.status, 0, known.stdout + known.stderr);
	assert.match(known.stdout, /known:/);
	assert.match(fs.readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'), /\| 2 \| 1 \| 3 \| 1 \|/);
	const rows = read(path.join(cwd, 'results/1.jsonl'));
	const check = (r) => verify([files[1]], r);
	check(rows);
	assert.throws(() => check(rows.slice(1)));
	assert.throws(() => check(rows.slice(0, -1)));
	assert.throws(() => check([rows[0], ...rows]));
	assert.throws(() => check([rows[1], ...rows.slice(1)]));
	assert.throws(() => check([...rows.slice(0, -1), { ...rows.at(-1), status: 1 }]));
	assert.throws(() => check([...rows.slice(0, -1), { ...rows.at(-1), digest: 'different' }]));
	fs.unlinkSync(path.join(cwd, 'results/1.jsonl'));
	assert.notEqual(aggregate().status, 0);
	assert.notEqual(run('shard', { SHARD: '0', BASELINE: '' }).status, 0);
	fs.writeFileSync(path.join(cwd, files[0]), 'process.exit(2);');
	assert.notEqual(run('shard', { SHARD: '0' }).status, 0);
});
