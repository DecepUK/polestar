'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('a group decides when to start Jail Break! even when the guide has no escort marker (#5767)', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local w, E = stub.world, Polestar.Engine
			w.level = 57
			local grouped = true
			function IsInGroup() return grouped end
			assert(Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" }))
			assert(Polestar.RegisterGuide({ id = "test/jail", pack = "test", title = "Jail Break!", minLevel = 50, maxLevel = 60,
				steps = { { goals = { { t = "accept", quest = 4322, title = "Jail Break!", npc = 9023 } } } } }))
			Polestar.Set("behavior.groupQuests", "do")
			assert(E.SetGuide("test/jail"))
			stub.fire("QUEST_LOG_UPDATE")
			stub.advance(1)
			local function offer()
				w.questDetail(9023, 4322, { title = "Jail Break!" })
				stub.advance(0.5)
				emit(Polestar.Compat.IsOnQuest(4322) and true or false)
				w.close()
			end
			offer()
			grouped = false
			offer()
		`,
	});
	assert.deepEqual(emitted, [false, true]);
});

test('escort detection covers scripted walks without the word escort and excludes ordinary shared events', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
			local escort = Polestar.Engine.EscortQuest
			emit({ escort(995), escort(4322), escort(6403), escort(2278) })
		`,
	});
	assert.deepEqual(emitted, [[true, true, true, false]]);
});
