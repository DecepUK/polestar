'use strict';
// Import strings: unknown or disallowed fields report which field is not read
// without falsely telling the author they need a newer Polestar (#7036).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { encodeImport } = require('../tools/lib/pack/importstring');
const { runAddon } = require('./helpers/lua');

function basePayload() {
	return {
		format: 3,
		license: 'CC-BY-4.0',
		guide: {
			id: 'yendi/northshire',
			title: 'Northshire Valley',
			faction: 'Alliance',
			minLevel: 1,
			maxLevel: 6,
			zone: 1429,
			author: 'Yendi',
			version: 1,
			steps: [
				{
					title: 'Deputy Willem',
					goals: [{ t: 'accept', quest: 783 }],
				},
			],
		},
	};
}

test('unknown import fields fail without claiming a newer Polestar is needed (#7036)', () => {
	const topUnknown = basePayload();
	topUnknown.guide.sections = [{ title: 'Dungeons' }];

	const stepUnknown = basePayload();
	stepUnknown.guide.steps[0].bogus = true;

	const newerFormat = basePayload();
	newerFormat.format = 99;

	const cases = {
		topUnknown: encodeImport(topUnknown),
		stepUnknown: encodeImport(stepUnknown),
		newerFormat: encodeImport(newerFormat),
	};

	const out = runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		before: `
			stub.world.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
			stub.world.moveTo(1429, 48, 42)
		`,
		login: true,
		script: `
			local I = Polestar.Import
			local inputs = {
				topUnknown = ${JSON.stringify(cases.topUnknown)},
				stepUnknown = ${JSON.stringify(cases.stepUnknown)},
				newerFormat = ${JSON.stringify(cases.newerFormat)},
			}
			local results = {}
			for k, text in pairs(inputs) do
				local info, why = I.Preview(text)
				results[k] = { accepted = info ~= nil, why = why }
			end
			emit(results)
		`,
	}).emitted[0];

	assert.equal(out.topUnknown.accepted, false);
	assert.match(out.topUnknown.why, /field Polestar does not read \(guide\.sections\[1\]\.title\)/);
	assert.doesNotMatch(out.topUnknown.why, /newer Polestar/);

	assert.equal(out.stepUnknown.accepted, false);
	assert.match(out.stepUnknown.why, /field Polestar does not read \(guide\.steps\[1\]\.bogus\)/);
	assert.doesNotMatch(out.stepUnknown.why, /newer Polestar/);

	assert.equal(out.newerFormat.accepted, false);
	assert.match(out.newerFormat.why, /needs a newer Polestar/);
});
