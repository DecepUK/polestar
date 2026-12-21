'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// The preview tools are not in every checkout (a sparse one has no tools/): the audit cannot run there, and a
// missing module at load reads as a skin failure, not a checkout problem. Skip in that case. In a full checkout
// both files exist and a broken require still fails here, as it should.
const previewTools = ['preview/audit.js', 'commands/preview.js'].map((p) => path.join(__dirname, '..', '..', 'tools', p));
const auditMod = previewTools.every((p) => fs.existsSync(p)) ? require('../../tools/preview/audit') : null;
const { audit, line, LOOKS = [], SURFACES = [], TAB_STYLES = [] } = auditMod || {};
const skip = auditMod ? false : 'tools/preview is not in this checkout (sparse?) - the skin audit needs the preview tools';

// Breakages known on the current looks: { look ('*': every look), surface
// ('*': every surface), check, match (a piece of the finding's where and
// detail), owner (the area), reason }. A release ships with none listed.
const EXPECTED = [];

const matches = (e, f) => (e.look === '*' || e.look === f.look) && (e.surface === '*' || e.surface === f.surface) && e.check === f.check && `${f.where}: ${f.detail}`.includes(e.match);

const EXPECTED_ATLAS = [];
const EXPECTED_TAB_STYLES = { switcher: [], edge: [], strip: [], stripRight: [] };

// Keep all scales and both paint states of a look together. If a layout has
// exceptions, check it in one piece so even wildcard matches and stale entries
// are resolved once, in the original order.
function groups(kind, index) {
	if (kind === 'tabs') {
		return TAB_STYLES.filter((s) => s !== 'underline').filter((_, i) => i % 3 === index).map((tabStyle) => ({
			tabStyle, looks: LOOKS, surfaces: SURFACES.filter((s) => s.family === 'guide'), expected: EXPECTED_TAB_STYLES[tabStyle],
		}));
	}
	const layout = kind === 'atlas' ? 'atlas' : null;
	const expected = layout ? EXPECTED_ATLAS : EXPECTED;
	const looks = LOOKS.filter((_, i) => (expected.length ? 0 : i % 3) === index);
	return looks.length ? [{ layout, looks, surfaces: SURFACES, expected }] : [];
}

async function check(group) {
	const { expected, looks, surfaces } = group;
	const { findings, runs } = await audit(group);
	const variant = group.layout || group.tabStyle || 'default';
	const ids = runs.map(({ look, surface, scale, layout, tabStyle }) => [layout || tabStyle || 'default', look, surface, scale]);
	const wanted = looks.flatMap((l) => surfaces.flatMap((s) => [0.64, 1, 1.5].map((scale) => [variant, l.id, s.key, scale])));
	assert.deepEqual(ids.sort(), wanted.sort());
	const sum = (field) => runs.reduce((n, r) => n + r[field], 0);
	console.log(`${variant}: ${runs.length} renders, ${sum('renderMs')} ms rendering and ${sum('analysisMs')} ms analysis across workers`);
	const used = new Set();
	const unexpected = findings.filter((f) => {
		const i = expected.findIndex((e) => matches(e, f));
		if (i < 0) return true;
		used.add(i);
		return false;
	});
	const stale = expected.filter((_, i) => !used.has(i)).map((e) => `${e.look} · ${e.surface} · ${e.check} · ${e.match} (${e.owner})`);
	assert.deepEqual(
		{ unexpected: unexpected.map(line), stale },
		{ unexpected: [], stale: [] },
		`${unexpected.length} finding(s) on the bundled looks not in expected (fix them, or name each there with its owner); ${stale.length} expected entr(ies) no longer found (take them out)`,
	);
}

module.exports = { groups, check, skip, audit, line, LOOKS, SURFACES, TAB_STYLES };
