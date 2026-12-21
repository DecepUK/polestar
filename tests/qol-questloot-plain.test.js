'use strict';
// QoL/QuestLoot.lua scans the bags at each bag event. An item the client says in the clear begins no quest, that the
// quest database names no quest for and whose data the client has loaded, is remembered as such and not asked about
// again; a secret answer, an item not loaded, and a quest chunk that arrives later are never held against it. Over
// tests/lua/stub_qol.lua with a fake quest database.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const FILES = { name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Theme/Theme.xml', 'QoL/QoL.xml'] };

function qol(body) {
	return runAddon({ stubs: ['stub_qol.lua'], addons: [FILES], login: true, script: `
local q, QL = stub.qol, Polestar.QoL.QuestLoot
-- 800: starts nothing. 801: the client says it starts 7801. 802: only the database knows (7802). 803: a secret answer.
-- 804: not loaded yet (the client gives no item data).
local SECRET = {}
issecretvalue = function(v) return v == SECRET end
q.items[800] = { name = "Plain Cloth", classID = 7 }
q.items[801] = { name = "A Dusty Letter", classID = 12, questID = 7801 }
q.items[802] = { name = "Torn Page", classID = 12 }
q.items[803] = { name = "Sealed Thing", classID = 12, questID = SECRET }
q.items[804] = { name = "Far Away", classID = 12, uncached = true }
local ids, started = { 1, 2, 3 }, { [802] = { 7802 } }
Polestar.QuestDB = {
	IsLoaded = function() return true end,
	QuestIds = function() return ids end,
	PlayerContext = function(_, ctx) ctx = ctx or {}; ctx.level = q.level; return ctx end,
	StartedBy = function(id) return started[id] end,
	CheckAvailable = function(id) return id == 7801 or id == 7802 end,
}
local calls = { info = 0, quest = 0 }
local getInfo, getQuest = C_Item.GetItemInfo, C_Container.GetContainerItemQuestInfo
C_Item.GetItemInfo = function(...) calls.info = calls.info + 1; return getInfo(...) end
C_Container.GetContainerItemQuestInfo = function(...) calls.quest = calls.quest + 1; return getQuest(...) end
local function bags() stub.fire("BAG_UPDATE_DELAYED"); stub.runTimers() end
local function asked(f) calls.info, calls.quest = 0, 0; f(); return { info = calls.info, quest = calls.quest } end
${body}` }).emitted;
}

test('an item that starts no quest is not asked about again at each bag event', () => {
	const [out] = qol(`
q.addItem(0, 1, 800, 20); q.addItem(0, 2, 800, 5); q.addItem(0, 3, 801, 1)
bags()
local first = QL.Current()
local again = asked(bags)
emit({ first = first, again = again, current = QL.Current() })`);
	assert.equal(out.first, 801);
	// 800 is remembered (no calls at all); 801 starts a quest and is asked every time.
	assert.deepEqual(out.again, { info: 1, quest: 1 });
	assert.equal(out.current, 801);
});

test('a starter, a database-only starter, a secret answer and an item not loaded are always asked again', () => {
	const [out] = qol(`
q.addItem(0, 1, 801, 1); q.addItem(0, 2, 802, 1); q.addItem(0, 3, 803, 1); q.addItem(0, 4, 804, 1)
bags()
local again = asked(bags)
emit({ again = again, current = QL.Current() })`);
	assert.deepEqual(out.again, { info: 4, quest: 4 });
	assert.equal(out.current, 801);
});

test('an item that was loaded later or had a secret answer is judged again and remembered once it is plain', () => {
	const [out] = qol(`
q.addItem(0, 1, 803, 1); q.addItem(0, 2, 804, 1)
bags()
local before = asked(bags)
q.items[803].questID = nil; q.items[804].uncached = nil
bags()
local after = asked(bags)
emit({ before = before, after = after })`);
	assert.deepEqual(out.before, { info: 2, quest: 2 });
	assert.deepEqual(out.after, { info: 0, quest: 0 });
});

test('the quest database gaining a starter or reloading makes the remembered items judged again', () => {
	const [out] = qol(`
q.addItem(0, 1, 800, 1); q.addItem(0, 2, 802, 1)
started[802] = nil -- not known yet
bags()
local quiet = asked(bags)
local cur0 = QL.Current() or false
-- More chunks: new ids, and 802 and 800 now start quests.
ids = { 1, 2, 3, 4 }; started[802] = { 7802 }; started[800] = { 7802 }
bags()
local cur1 = QL.Current()
local now = asked(bags)
-- A reload of the database: the same ids, a starter added behind the same table.
started[802] = nil; started[800] = nil
bags()
started[800] = { 7802 }
Polestar.Fire("QUESTDB_LOADED"); stub.runTimers()
emit({ quiet = quiet, cur0 = cur0, cur1 = cur1, now = now, cur2 = QL.Current() })`);
	assert.deepEqual(out.quiet, { info: 0, quest: 0 });
	assert.equal(out.cur0, false);
	assert.equal(out.cur1, 800);
	assert.deepEqual(out.now, { info: 2, quest: 2 });
	assert.equal(out.cur2, 800);
});

test('an answer that says the quest is active, or does not say whether it is, is never "starts no quest"', () => {
	const [out] = qol(`
q.items[805] = { name = "Marked Scroll", classID = 12 }
q.items[806] = { name = "Odd Scroll", classID = 12 }
local active = { [805] = true, [806] = SECRET }
local ids5 = { [805] = 0, [806] = 0 }
local base = C_Container.GetContainerItemQuestInfo
C_Container.GetContainerItemQuestInfo = function(bag, slot)
	calls.quest = calls.quest + 1
	local s = q.bags[bag].slots[slot]
	local id = s and s.itemID
	if id == 805 or id == 806 then return { isQuestItem = false, questID = ids5[id], isActive = active[id] } end
	return base(bag, slot)
end
q.addItem(0, 1, 805, 1); q.addItem(0, 2, 806, 1)
bags()
local first = asked(bags)
-- The quest is abandoned: the client names it, not active now; both are offered.
active[805], active[806] = false, false
ids5[805], ids5[806] = 7801, 7801
bags()
emit({ first = first, current = QL.Current() or false })`);
	assert.deepEqual(out.first, { info: 2, quest: 2 }, 'asked again at each event');
	assert.ok(out.current === 805 || out.current === 806, 'offered once the quest is not active');
});
