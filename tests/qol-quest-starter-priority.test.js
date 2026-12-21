'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('#6580: the current step item that starts a quest takes priority over an item for nearby work', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'QoL/QoL.xml'] }],
		login: true,
		script: `
local P = Polestar
local note, phial = 12564, 5868
stub.world.items[note], stub.world.items[phial] = 1, 1
P.Engine.GetWhileHere = function() return { quest = 1197, t = "use", item = phial } end
local B = P.QoL.Buttons
local accept = { t = "accept", quest = 4881, status = "pending", optional = true }
local use = { t = "use", quest = 1197, status = "active", item = phial }
local raw = { { t = "accept", item = note } }
local function choose(goals) return B.ChooseQuestItem({ goals = goals }, raw) end
local withNote = choose({ accept })
local currentUse = choose({ accept, use })
accept.status = "done"
local finished = choose({ accept })
accept.status = "pending"
stub.world.items[note] = 0
emit({ withNote, currentUse, finished, choose({ accept }) })`,
	}).emitted;
	assert.deepEqual(out, [12564, 5868, 5868, 5868]);
});
