'use strict';
// Quest work handed in only by a later guide of the chain carries that
// guide's id (`carriedTo`), when every route of every character the goal
// applies to hands it in there: the Engine says to keep it and lists it at
// the guide's end. The JS compiler side of forge-guide's dsl_validate.rs
// (quest_work_handed_in_only_by_a_later_guide_carries_that_guides_id);
// tests/parity.sh keeps the two compilers' output equal.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compile, plain } = require('./helpers/dsl');
const { emitGuides } = require('../tools/lib/dsl/emit');

function text(id, body, extra = []) {
	return `${[`guide ${id}`, `title ${id}`, 'faction Alliance', 'levels 1-10', 'zone Elwynn Forest', ...extra, '', ...body].join('\n')}\n`;
}

const carried = (r, id) =>
	plain(r.guides.find((g) => g.id === id).steps)
		.flatMap((s) => s.goals)
		.map((g) => g.carriedTo || null);

test('quest work and accepts handed in only by a later guide carry that guide id', () => {
	const one = text('t/one', ['step S', '  accept 7', '  accept 33', '  kill 6 quest 7.1', '  collect 750 x8 quest 33.1', '  turnin 33'], ['next t/two']);
	const deep = compile({ '1.guide': one, '2.guide': text('t/two', ['step S', '  level 2'], ['next t/three']), '3.guide': text('t/three', ['step S', '  turnin 7']) });
	assert.deepEqual(carried(deep, 't/one'), ['t/three', null, 't/three', null, null]);
	assert.match(emitGuides(deep.guides.map((guide) => ({ guide, source: null }))), /carriedTo = "t\/three"/);

	// Accept-only cross-guide quest (delivery or worked in a later guide) also gets carriedTo.
	const acceptOnly = compile({
		'1.guide': text('t/one', ['step S', '  accept 7'], ['next t/two']),
		'2.guide': text('t/two', ['step S', '  kill 6 quest 7.1', '  turnin 7']),
	});
	assert.deepEqual(carried(acceptOnly, 't/one'), ['t/two']);
});

test('route choices: only one guide that every route hands it in at', () => {
	const choice = (two, three, extra = {}) => {
		const start = text('t/one', ['step S', '  accept 7', '  kill 6 quest 7.1'], ['next t/two, t/three']);
		const r = compile({ '1.guide': start, '2.guide': text('t/two', two, ['pitch Two', ...(extra.two || [])]), '3.guide': text('t/three', three, ['pitch Three', ...(extra.three || [])]), ...extra.files });
		return carried(r, 't/one')[1];
	};
	assert.equal(choice(['step S', '  level 2'], ['step S', '  turnin 7']), null, 'the route through t/two never hands it in');
	assert.equal(choice(['step S', '  turnin 7'], ['step S', '  turnin 7']), null, 'two guides hand it in');
	const four = { two: ['next t/four'], three: ['next t/four'], files: { '4.guide': text('t/four', ['step S', '  turnin 7']) } };
	assert.equal(choice(['step S', '  level 2'], ['step S', '  level 3'], four), 't/four', 'both routes meet where it is handed in');
});

test('a race branch counts for its own characters; an abandon or a hand-in later in the guide carries nothing', () => {
	const raced = compile({
		'1.guide': text('t/one', ['step S', '  accept 7', '  kill 6 quest 7.1', '  kill 6 quest 7.1 only Dwarf'], ['race Human, Dwarf', 'next t/two']),
		'2.guide': text('t/two', ['step S', '  turnin 7'], ['race Dwarf']),
	});
	assert.deepEqual(carried(raced, 't/one').slice(1), [null, 't/two'], 'a Human cannot follow t/two');
	const dropped = compile({
		'1.guide': text('t/one', ['step S', '  accept 7', '  kill 6 quest 7.1'], ['next t/two']),
		'2.guide': text('t/two', ['step S', '  abandon 7'], ['next t/three']),
		'3.guide': text('t/three', ['step S', '  accept 7', '  turnin 7']),
	});
	assert.equal(carried(dropped, 't/one')[1], null);
	const here = compile({
		'1.guide': text('t/one', ['step S', '  accept 7', '  kill 6 quest 7.1', 'step T', '  turnin 7'], ['next t/two']),
		'2.guide': text('t/two', ['step S', '  turnin 7']),
	});
	assert.equal(carried(here, 't/one')[0], null);
	assert.equal(carried(here, 't/one')[1], null);
});

test('mandatory solo accepts whose only downstream close is optional or optional-work when-complete fail in our pack and warn in others', () => {
	const optTurnin = {
		'1.guide': text('t/one', ['step S', '  accept 7'], ['next t/two']),
		'2.guide': text('t/two', ['step S', '  kill 6 quest 7.1 optional', '  turnin 7 optional']),
	};
	const oursOpt = compile(optTurnin);
	assert.ok(oursOpt.errors.some((e) => /7/.test(e) && /optional|mandatory|turned in/i.test(e)), oursOpt.text);
	const otherOpt = compile(optTurnin, undefined, { pack: 't' });
	assert.deepEqual(otherOpt.errors, [], otherOpt.text);
	assert.ok(otherOpt.warnings.some((w) => /mandatory accept for quest 7/.test(w)), otherOpt.text);

	// Mandatory accept + optional-only objective + `when complete` turn-in.
	const optWork = {
		'1.guide': text('t/one', ['step S', '  accept 7'], ['next t/two']),
		'2.guide': text('t/two', ['step Work', '  kill 6 quest 7.1 optional', 'step Handin', '  when complete 7', '  turnin 7']),
	};
	const oursWork = compile(optWork);
	assert.ok(oursWork.errors.some((e) => /7/.test(e) && /when complete/.test(e)), oursWork.text);
	const otherWork = compile(optWork, undefined, { pack: 't' });
	assert.deepEqual(otherWork.errors, [], otherWork.text);
	assert.ok(otherWork.warnings.some((w) => /mandatory accept for quest 7/.test(w)), otherWork.text);

	// Mandatory accept + `when rep`-gated turn-in (accept did not share `when rep`).
	const repGate = {
		'1.guide': text('t/one', ['step S', '  accept 7'], ['next t/two']),
		'2.guide': text('t/two', ['step Work', '  kill 6 quest 7.1', 'step Handin', '  when rep 576 Neutral', '  turnin 7']),
	};
	const oursRep = compile(repGate);
	assert.ok(oursRep.errors.some((e) => /mandatory accept for quest 7/.test(e)), oursRep.text);

	// Mandatory work + `when complete` turn-in is valid (0 errors).
	const goodWork = compile({
		'1.guide': text('t/one', ['step S', '  accept 7'], ['next t/two']),
		'2.guide': text('t/two', ['step Work', '  kill 6 quest 7.1', 'step Handin', '  when complete 7', '  turnin 7']),
	});
	assert.deepEqual(goodWork.errors, [], goodWork.text);

	// Optional accept with optional turn-in is valid (0 errors).
	const goodOpt = compile({
		'1.guide': text('t/one', ['step S', '  accept 7 optional'], ['next t/two']),
		'2.guide': text('t/two', ['step S', '  kill 6 quest 7.1 optional', '  turnin 7 optional']),
	});
	assert.deepEqual(goodOpt.errors, [], goodOpt.text);

	// Accept with NO downstream turn-in at all stays a warning (preserving synthetic fixtures).
	const bareAccept = compile(text('t/one', ['step S', '  accept 7']));
	assert.deepEqual(bareAccept.errors, [], bareAccept.text);
	assert.ok(bareAccept.warnings.some((w) => /never turned in/.test(w)), bareAccept.text);
});

test('same-step thin round-trip flights warn when >= 2 fly goals share a step with <= 1 quest interaction', () => {
	const thin = compile(text('t/fly', ['step Hop', '  accept 7', 'step Turnin', '  fly "Stormwind"', '  turnin 7', '  fly "Goldshire"']));
	assert.deepEqual(thin.errors, [], thin.text);
	assert.ok(thin.warnings.some((w) => /thin flight round-trip/i.test(w)), thin.text);

	const busy = compile(text('t/fly', ['step Prep', '  accept 7', '  accept 33', 'step Hub', '  fly "Stormwind"', '  turnin 7', '  turnin 33', '  fly "Goldshire"']));
	assert.equal(busy.warnings.some((w) => /thin flight round-trip/i.test(w)), false, busy.text);

	const dualFaction = compile(
		`${['guide t/shared', 'title Shared', 'levels 1-10', 'zone Elwynn Forest', '', 'step Depart', '  fly "Stormwind" only Alliance', '  fly "Orgrimmar" only Horde'].join('\n')}\n`,
	);
	assert.equal(dualFaction.warnings.some((w) => /thin flight round-trip/i.test(w)), false, dualFaction.text);
});

test('validator parity: race-split successor coverage, per-character optional objectives, and disjoint carriedTo', () => {
	// 1) Human/Dwarf split: Human branch has mandatory hand-in, Dwarf branch has optional hand-in.
	//    Must NOT warn "never turned in", and MUST error on semi-orphan for Dwarf.
	const split = compile({
		'1.guide': text('t/start', ['step S', '  accept 7'], ['race Human, Dwarf', 'next t/human, t/dwarf']),
		'2.guide': text('t/human', ['step S', '  kill 6 quest 7.1', '  turnin 7'], ['race Human', 'pitch Human']),
		'3.guide': text('t/dwarf', ['step S', '  kill 6 quest 7.1 optional', '  turnin 7 optional'], ['race Dwarf', 'pitch Dwarf']),
	});
	assert.equal(split.warnings.some((w) => /never turned in/.test(w)), false, split.text);
	assert.ok(split.errors.some((e) => /mandatory accept for quest 7.*for some of the characters/.test(e)), split.text);

	// 2) Per-character optional objective: Human has required kill, Dwarf has optional kill before shared when complete turn-in.
	const charOpt = compile({
		'1.guide': text(
			't/charopt',
			['step A', '  accept 7', 'step W', '  kill 6 quest 7.1 only Human', '  kill 6 quest 7.1 optional only Dwarf', 'step T', '  when complete 7', '  turnin 7'],
			['race Human, Dwarf'],
		),
	});
	assert.ok(charOpt.errors.some((e) => /mandatory accept for quest 7.*for some of the characters.*when complete/.test(e)), charOpt.text);

	// 3) Disjoint local close: Human-only turn-in in guide 1 must NOT suppress Dwarf-only accept's carriedTo -> t/two.
	const disjoint = compile({
		'1.guide': text('t/one', ['step A', '  accept 7 only Human', '  accept 7 only Dwarf', 'step T', '  turnin 7 only Human'], ['race Human, Dwarf', 'next t/two']),
		'2.guide': text('t/two', ['step T', '  turnin 7 only Dwarf'], ['race Dwarf']),
	});
	assert.deepEqual(carried(disjoint, 't/one').slice(0, 2), [null, 't/two'], 'Human accept closes locally; Dwarf accept keeps carriedTo despite disjoint Human local turn-in');
});
