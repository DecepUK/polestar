'use strict';
// Profession guides place the player by live skill rank and known recipes, never
// by update-passed steps (`gone`/`added`): an updated profession guide must not
// hide remaining steps as `na` and mark itself complete, and a save already stuck
// with stale `gone` entries auto-heals on load.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const FILES = ['Core/Core.xml'];

test('stale update-passed gone entries on a profession guide auto-heal on load instead of marking the guide complete', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		before: `
			stub.world.level = 52
			stub.world.faction = "Horde"
			stub.world.learnSkill(165, "Leatherworking", 263, 300)
		`,
		addons: [
			{ name: 'Polestar', files: FILES },
			{ name: 'Polestar_Guides', files: ['Pack.lua', 'Guides.lua'] },
		],
		saved: {
			Polestar: `
				PolestarCharDB = {
					schema = 1,
					tabs = { "forever/professions/leatherworking" },
					activeTab = 1,
					guideDone = { ["forever/professions/leatherworking"] = true },
					gone = { ["forever/professions/leatherworking"] = { ["__stale__"] = true } },
				}
			`,
		},
		login: false,
		script: `
			-- Stamp the real final step keys into gone before login, reproducing a save
			-- whose trailing leatherworking steps were marked gone by an earlier update.
			local E = Polestar.Engine
			local g = assert(Polestar.Guides.Get("forever/professions/leatherworking"))
			local gone = {}
			-- Wait for login to install CharState, then inject real step keys for section 15-16.
			stub.login()
			stub.advance(0.25)
			local s = Polestar.CharState()
			local keys = s.stepKeys and s.stepKeys[g.id] or {}
			for i = #g.steps - 12, #g.steps do
				if keys[i] then gone[keys[i]] = true end
			end
			s.gone = { [g.id] = gone }
			s.guideDone = { [g.id] = true }
			-- Re-open the guide as on reload/upgrade.
			E.CloseTab(1)
			E.SetGuide(g.id)
			stub.advance(0.25)
			local live = E.GetStepIndex()
			local last = E.GetStepCount()
			local lastView = E.GetStepView(last)
			emit({
				live = live or false,
				lastStatus = lastView and lastView.status or false,
				goneCleared = not (s.gone and s.gone[g.id] ~= nil),
				doneCleared = not (s.guideDone and s.guideDone[g.id]),
				errors = #Polestar.Errors(),
			})
		`,
	}).emitted;

	assert.equal(out.errors, 0);
	assert.equal(out.goneCleared, true, 'stale gone entries are cleared on profession guide load');
	assert.equal(out.doneCleared, true, 'stale guideDone flag is cleared on profession guide load');
	assert.ok(typeof out.live === 'number' && out.live > 0, `expected an open step at 263/300 LW, got ${out.live}`);
	assert.notEqual(out.lastStatus, 'na', 'final craft-until-300 step is not hidden as na');
});

test('upgrading a changed profession guide never marks its new or modified steps as gone', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		before: `
			stub.world.level = 52
			stub.world.faction = "Horde"
			stub.world.learnSkill(165, "Leatherworking", 263, 300)
		`,
		addons: [{ name: 'Polestar', files: FILES }],
		saved: {
			Polestar: `
				PolestarCharDB = {
					schema = 1,
					tabs = { "test/lw" },
					activeTab = 1,
					shapes = { ["test/lw"] = "3-old" },
					shapeVersions = { ["test/lw"] = "0.5.0.2" },
					stepKeys = { ["test/lw"] = { 101, 102, 103 } },
				}
			`,
		},
		login: false,
		script: `
			assert(Polestar.RegisterPack({ id = "test", addon = "Test", title = "Test", author = "Test", license = "MIT", format = 12, version = "0.5.1", official = true }))
			assert(Polestar.RegisterGuide({
				id = "test/lw",
				pack = "test",
				title = "Leatherworking 1-300",
				category = "Professions",
				minLevel = 5,
				maxLevel = 60,
				sections = {
					{ skill = "Leatherworking", skillLine = 165, from = 1, to = 235 },
					{ skill = "Leatherworking", skillLine = 165, from = 235, to = 265 },
					{ skill = "Leatherworking", skillLine = 165, from = 265, to = 300 },
				},
				steps = {
					{ title = "Train Apprentice", section = 1, goals = { { t = "train", skill = "Leatherworking", skillLine = 165, rank = 1, rankMax = 75 } } },
					{ title = "Craft Gauntlets until 265", section = 2, goals = { { t = "craft", spell = 19049, spellName = "Wicked Leather Gauntlets", skillLine = 165, untilSkill = 265 } } },
					{ title = "Craft Headbands until 300", section = 3, goals = { { t = "craft", spell = 19082, spellName = "Runic Leather Headband", skillLine = 165, untilSkill = 300 } } },
				},
			}))
			Polestar.LegacyStepsLoad = function() return {} end
			stub.login()
			stub.advance(0.25)
			stub.fire("QUEST_LOG_UPDATE")
			stub.advance(11)
			local E = Polestar.Engine
			local s = Polestar.CharState()
			emit({
				live = E.GetStepIndex() or false,
				step2 = E.GetStepView(2).status,
				step3 = E.GetStepView(3).status,
				hasGone = s.gone ~= nil and s.gone["test/lw"] ~= nil,
				hasAdded = s.added ~= nil and s.added["test/lw"] ~= nil,
				errors = #Polestar.Errors(),
			})
		`,
	}).emitted;

	assert.equal(out.errors, 0);
	assert.equal(out.live, 2, 'lands on step 2 (235-265) at 263/300 LW');
	assert.equal(out.step2, 'current');
	assert.equal(out.step3, 'upcoming');
	assert.equal(out.hasGone, false, 'no gone entries written for profession guide');
	assert.equal(out.hasAdded, false, 'no added entries written for profession guide');
});
