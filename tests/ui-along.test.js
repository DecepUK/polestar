'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function alongRows(along, after = '') {
	const { emitted } = runAddon({
		stubs: ['stub_ui.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Theme/Theme.xml', 'UI/UI.xml'] }],
		script: `
			uistub.install()
			stub.login()
			uistub.setGuide(uistub.elwynn, 3)
			local E, GF = Polestar.Engine, Polestar.UI.GuideFrame
			E.GetAlong = function() return ${along} end
			GF.Update()
			local rows = {}
			for _, row in ipairs(GF.alongRows) do
				if row:IsShown() then
					rows[#rows + 1] = { step = row.psStep, goal = row.psGoal, pin = row.psPin, place = row.psPlace }
				end
			end
			emit(rows)
			${after}
		`,
	});
	return emitted;
}

test('the guide window shows each along-the-way objective once', () => {
	const [rows] = alongRows(`{
		{ index = 1, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, text = "Gray Bear Tongue" },
		} },
		{ index = 2, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, text = "Gray Bear Tongue" },
			{ t = "collect", quest = 496, oi = 2, item = 3477, index = 2, text = "Creeper Ichor" },
		} },
	}`);
	assert.deepEqual(rows, [{ step: 1, goal: 1 }, { step: 2, goal: 2 }]);
});

test('an along row that hides a pinned quest\'s row keeps its pin: a right-click unpins', () => {
	const [rows, unpinned] = alongRows(`{
		{ index = 1, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, text = "Gray Bear Tongue" },
		} },
		{ pin = 496, title = "Elixir of Suffering", goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, step = 7, text = "Gray Bear Tongue" },
		} },
	}`, `
		local calls = {}
		E.PinQuest = function(quest, on) calls[#calls + 1] = { quest, on } end
		local row = GF.alongRows[1]
		row:GetScript("OnClick")(row, "RightButton")
		emit(calls)
	`);
	assert.deepEqual(rows, [{ step: 1, goal: 1, pin: 496 }]);
	assert.deepEqual(unpinned, [[496, false]]);
});

test('the same objective with another count is a row of its own', () => {
	const [rows] = alongRows(`{
		{ index = 1, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, text = "Gray Bear Tongue", progress = { cur = 3, max = 10 } },
		} },
		{ index = 2, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, text = "Gray Bear Tongue", progress = { cur = 3, max = 10 } },
		} },
		{ index = 3, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, text = "Gray Bear Tongue", progress = { cur = 3, max = 20 } },
		} },
	}`);
	assert.deepEqual(rows, [{ step: 1, goal: 1 }, { step: 3, goal: 1 }]);
});

test('a row with no place takes the step, goal and place of the duplicate it hides', () => {
	const [rows] = alongRows(`{
		{ index = 1, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 1, text = "Gray Bear Tongue" },
		} },
		{ index = 2, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 4, text = "Gray Bear Tongue", map = 1424, x = 55.1, y = 34.2 },
		} },
		{ index = 3, goals = {
			{ t = "collect", quest = 496, oi = 1, item = 3476, index = 2, text = "Gray Bear Tongue", map = 1424, x = 60, y = 40 },
		} },
	}`);
	assert.deepEqual(rows, [{ step: 2, goal: 4, place: true }]);
});

test('held along-until step past its stop label drops untilStep and shows "Along the way"', () => {
	const [beforeUntil, beforeLabel, afterCount, afterUntil, afterLabel] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local w = stub.world
			w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
			w.moveTo(1429, 48.5, 42.5)
			w.accept(33, { { text = "Tough Wolf Meat: 1/8", type = "item", required = 8, have = 1 } }, "Wolves Across the Border")
			w.accept(7, { { text = "Kobold Vermin slain: 0/10", required = 10 } }, "Kobold Camp Cleanup")
			w.accept(15, { { text = "Kobold Workers slain: 0/10", required = 10 } }, "Investigate Echo Ridge")
			w.accept(21, { { text = "Kobold Laborers slain: 0/12", required = 12 } }, "Skirmish at Echo Ridge")
			Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
			assert(Polestar.RegisterGuide({ id = "test/along-held", pack = "test", title = "Along Held", minLevel = 1, maxLevel = 10, steps = {
				{ title = "Wolves", along = "camp", goals = {
					{ t = "collect", quest = 33, oi = 1, item = 750, itemName = "Tough Wolf Meat", count = 8, map = 1429, x = 46, y = 38 },
				} },
				{ title = "Vermin", goals = {
					{ t = "kill", quest = 7, oi = 1, target = "Kobold Vermin", count = 10, map = 1429, x = 47, y = 35 },
				} },
				{ title = "Echo Ridge", label = "camp", goals = {
					{ t = "kill", quest = 15, oi = 1, target = "Kobold Worker", count = 10, map = 1429, x = 47, y = 32 },
				} },
				{ title = "Deep Mine", goals = {
					{ t = "kill", quest = 21, oi = 1, target = "Kobold Laborer", count = 12, map = 1429, x = 49, y = 28 },
				} },
			} }))
			local E, GF = Polestar.Engine, Polestar.UI.GuideFrame
			assert(E.SetGuide("test/along-held"))
			stub.advance(1)
			GF.Update()
			local before = E.GetAlong()
			emit(before[1] and before[1].untilStep or false)
			emit(GF.parts.along.Label:GetText())
			-- Advance past the "camp" stop label (step 3) to step 4 while quest 33 is still unfinished in the log.
			w.progress(7, 1, 10)
			w.progress(15, 1, 10)
			stub.advance(1)
			GF.Update()
			local after = E.GetAlong()
			emit(#after)
			emit(after[1] and after[1].untilStep or false)
			emit(GF.parts.along.Label:GetText())
		`,
	}).emitted;
	assert.equal(beforeUntil, 3);
	assert.equal(beforeLabel, 'Along the way, until step 2');
	assert.equal(afterCount, 1);
	assert.equal(afterUntil, false, 'held along step past stop label must not report stale untilStep');
	assert.equal(afterLabel, 'Along the way');
});
