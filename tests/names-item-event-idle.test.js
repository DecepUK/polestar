'use strict';
// A translated client (Core/Names.lua) used to listen to ITEM_DATA_LOAD_RESULT for good: the client sends it for
// every item it loads (over a million a session), each one a dispatch and a new moment, and the handler cares only
// about an item Names asked for. Now the event is registered while such an item is waiting.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script, locale = 'deDE') {
	return runAddon({
		stubs: ['stub_world.lua'],
		before: `function GetLocale() return ${JSON.stringify(locale)} end
C_Item = C_Item or {}
requested = {}
loaded = {}
function C_Item.IsItemDataCachedByID(id) return loaded[id] == true end
function C_Item.RequestLoadItemDataByID(id) requested[#requested + 1] = id end
function C_Item.GetItemNameByID(id) return loaded[id] and ("Name " .. id) or nil end`,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		script: `local N = Polestar.Names
local function heard() for _, f in ipairs(stub.frames) do if f.events.ITEM_DATA_LOAD_RESULT then return true end end return false end
local function quest() for _, f in ipairs(stub.frames) do if f.events.QUEST_DATA_LOAD_RESULT then return true end end return false end
stub.login()
local function arrive(id) loaded[id] = true stub.fire("ITEM_DATA_LOAD_RESULT", id, true) stub.advance(2) end
${script}`,
	}).emitted;
}

test('the item event is not heard until an item is asked for, and not again once every answer is in', () => {
	const [out] = run(`
local idle = heard()
N.Item(100); N.Item(100); N.Item(101)
local waiting = heard()
arrive(100)
local one = heard()
arrive(101)
emit({ idle = idle, waiting = waiting, one = one, done = heard(), asked = requested })`);
	assert.deepEqual(out, { idle: false, waiting: true, one: true, done: false, asked: [100, 101] });
});

test('an answer is still taken: the name shows and the guide window redraws once', () => {
	const [out] = run(`
N.Item(100)
local before = N.revision
arrive(100)
emit({ name = N.Item(100), redraws = N.revision - before })`);
	assert.equal(out.name, 'Name 100');
	assert.equal(out.redraws, 1);
});

test('an item asked for from inside the answer of another registers again', () => {
	const [out] = run(`
N.Item(100)
local after, nested = Polestar.After, false
Polestar.After = function(...) if not nested then nested = true N.Item(200) end return after(...) end
arrive(100)
local midway = heard()
arrive(200)
emit({ midway = midway, done = heard(), asked = requested })`);
	assert.deepEqual(out, { midway: true, done: false, asked: [100, 200] });
});

test('another listener of the event is untouched while Names starts and stops listening', () => {
	const [out] = run(`
local seen = {}
Polestar.RegisterEvent("ITEM_DATA_LOAD_RESULT", function(_, id) seen[#seen + 1] = id end)
N.Item(100)
arrive(100)
stub.fire("ITEM_DATA_LOAD_RESULT", 5, true)
N.Item(101)
arrive(101)
emit({ seen = seen, heard = heard(), name = N.Item(101) })`);
	assert.deepEqual(out, { seen: [100, 5, 101], heard: true, name: 'Name 101' });
});

test('an item that arrives unasked, or twice, changes nothing', () => {
	const [out] = run(`
N.Item(100)
stub.fire("ITEM_DATA_LOAD_RESULT", 999, true)
local waiting = heard()
arrive(100)
stub.fire("ITEM_DATA_LOAD_RESULT", 100, true)
emit({ waiting = waiting, done = heard() })`);
	assert.deepEqual(out, { waiting: true, done: false });
});

test('a failed answer ends the wait as well, and the quest event stays registered', () => {
	const [out] = run(`
N.Item(100)
stub.fire("ITEM_DATA_LOAD_RESULT", 100, false)
emit({ done = heard(), quest = quest() })`);
	assert.deepEqual(out, { done: false, quest: true });
});

test('an English client never listens to it', () => {
	const [out] = run(`
N.Item(100)
emit({ heard = heard(), asked = #requested })`, 'enUS');
	assert.deepEqual(out, { heard: false, asked: 0 });
});

test('cached unreadable item or missing request API does not leave ITEM_DATA_LOAD_RESULT registered', () => {
	const [out] = run(`
-- Item 301 is cached according to IsItemDataCachedByID, yet GetItemNameByID returns nil (e.g. unreadable/secret).
loaded[301] = true
local origGet = C_Item.GetItemNameByID
C_Item.GetItemNameByID = function(id) if id == 301 then return nil end return origGet(id) end
N.Item(301)
local afterCached = heard()

-- RequestLoadItemDataByID unavailable for item 302: no event will ever fire.
local origReq = C_Item.RequestLoadItemDataByID
C_Item.RequestLoadItemDataByID = nil
N.Item(302)
local afterUnsupported = heard()
C_Item.RequestLoadItemDataByID = origReq

emit({ afterCached = afterCached, afterUnsupported = afterUnsupported, asked = #requested })`);
	assert.deepEqual(out, { afterCached: false, afterUnsupported: false, asked: 0 });
});
