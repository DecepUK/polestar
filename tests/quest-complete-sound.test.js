'use strict';
// Quests/QuestDone.lua: with qol.questCompleteSound on, the quest complete
// chime plays once each time a quest in the log gets all its objectives done;
// never for a quest ready when taken or already done when the log is first read.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const run = (script, saved) => runAddon({
	stubs: ['stub_world.lua'],
	addons: ['Polestar'],
	saved,
	before: `w = stub.world
w.onQuest(40, { 1 }, "A Fishy Peril")
w.finish(40)
w.onQuest(35, { 1 }, "Further Concerns")`,
	login: true,
	script: `
local KIT = (SOUNDKIT and SOUNDKIT.IG_QUEST_LIST_COMPLETE) or 878
local function chimes() local n = 0 for _, s in ipairs(stub.sounds) do if s == KIT then n = n + 1 end end return n end
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.1)
${script}`,
}).emitted;

test('off by default: a quest done plays nothing', () => {
	const [out] = run(`
local before = chimes()
w.finish(35); stub.advance(0.1)
emit({ default = Polestar.Get("qol.questCompleteSound"), chimes = chimes() - before })`);
	assert.deepEqual(out, { default: false, chimes: 0 });
});

test('on: one chime as a quest is done, none at login, on a ready-when-taken quest or an update after', () => {
	const [out] = run(`
local login = chimes()
local seen = {}
w.progress(35, 1, 0); stub.advance(0.1)
seen.progress = chimes() - login
w.finish(35); stub.advance(0.1)
seen.done = chimes() - login
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.1)
seen.again = chimes() - login
w.accept(88, {}, "Princess Must Die!"); stub.advance(0.1)
seen.readyTaken = chimes() - login
w.accept(47, { 2 }, "Gold Dust Exchange"); stub.advance(0.1)
w.progress(47, 1, 1); stub.advance(0.1)
w.progress(47, 1, 2); stub.advance(0.1)
seen.second = chimes() - login
w.progress(47, 1, 1); stub.advance(0.1)
w.progress(47, 1, 2); stub.advance(0.1)
seen.redone = chimes() - login
emit({ login = login, seen = seen })`, { Polestar: 'PolestarDB = { settings = { qol = { questCompleteSound = true } } }' });
	assert.equal(out.login, 0, 'a quest already done at login stays quiet');
	assert.deepEqual(out.seen, { progress: 0, done: 1, again: 1, readyTaken: 1, second: 2, redone: 3 });
});

test('turned on with a quest already done: quiet until the next one is done', () => {
	const [out] = run(`
Polestar.Set("qol.questCompleteSound", true); stub.advance(0.1)
local on = chimes()
stub.fire("QUEST_LOG_UPDATE"); stub.advance(0.1)
local after = chimes()
w.finish(35); stub.advance(0.1)
emit({ on = on, after = after, done = chimes() })`);
	assert.deepEqual(out, { on: 0, after: 0, done: 1 });
});

test('Polestar sounds off: the chime stays silent', () => {
	const [out] = run(`
Polestar.Set("ui.sounds", false)
local before = chimes()
w.finish(35); stub.advance(0.1)
emit(chimes() - before)`, { Polestar: 'PolestarDB = { settings = { qol = { questCompleteSound = true } } }' });
	assert.equal(out, 0);
});
