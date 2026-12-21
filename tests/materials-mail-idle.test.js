'use strict';
// The mailbox's items (Core/Materials.lua): MAIL_INBOX_UPDATE comes 2400-2700 times a session, mostly with the inbox
// as it was. An unchanged inbox now announces nothing (MATERIALS_COUNTS re-counts the quest buys and makes the Alts
// snapshot write), and the scan of a mail stops once the header's number of attachments is found.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml'] }],
		script: `local M = Polestar.Materials
-- inbox[i] = { cod = 0, items = { [slot] = { id, count } } }; the header's number is the count of items.
inbox = {}
reads = 0
function GetInboxNumItems() return #inbox end
function GetInboxHeaderInfo(i)
	local m = inbox[i]
	local n = 0
	for _ in pairs(m.items) do n = n + 1 end
	return nil, nil, nil, "", 0, m.cod or 0, 5, n
end
function GetInboxItem(i, a)
	reads = reads + 1
	local it = inbox[i].items[a]
	if it then return "Item " .. it[1], it[1], nil, it[2] end
end
local counts = 0
Polestar.On("MATERIALS_COUNTS", function() counts = counts + 1 end)
stub.login()
local function mail(id) local _, m = M.Stored(id) return m end
local function look() counts, reads = 0, 0 stub.fire("MAIL_INBOX_UPDATE") end
${script}`,
	}).emitted;
}

test('an inbox that is as it was announces nothing, a changed one announces once', () => {
	const [out] = run(`
inbox = { { items = { [1] = { 2589, 5 } } } }
look(); local first = counts
local firstMail = mail(2589)
for _ = 1, 10 do look() end
local same = counts
inbox[2] = { items = { [1] = { 2589, 3 } } }
look(); local more = { counts = counts, mail = mail(2589) }
inbox = {}
look(); local gone = { counts = counts, mail = mail(2589) }
emit({ first = first, firstMail = firstMail, same = same, more = more, gone = gone })`);
	assert.deepEqual(out, { first: 1, firstMail: 5, same: 0, more: { counts: 1, mail: 8 }, gone: { counts: 1, mail: 0 } });
});

test('an empty inbox as it was announces nothing; a count changed in place announces', () => {
	const [out] = run(`
look(); local empty = counts
inbox = { { items = { [1] = { 2589, 5 } } } }
look()
inbox = { { items = { [1] = { 2589, 4 } } } }
look()
emit({ empty = empty, changed = counts, mail = mail(2589) })`);
	assert.deepEqual(out, { empty: 0, changed: 1, mail: 4 });
});

test('a purchase on its way is announced and settled by the next look, even at an unchanged inbox', () => {
	const [out] = run(`
inbox = { { items = { [1] = { 2589, 5 } } } }
look()
counts = 0
stub.fire("COMMODITY_PURCHASED", 2592, 3)
local bought = counts
local _, _, coming = M.Stored(2592)
look()
local settled = counts
local _, _, after = M.Stored(2592)
look()
emit({ bought = bought, coming = coming, settled = settled, after = after, again = counts })`);
	assert.deepEqual(out, { bought: 1, coming: 3, settled: 1, after: 0, again: 0 });
});

test('empty slots between attachments are skipped, every item is counted, the scan stops at the last', () => {
	const [out] = run(`
inbox = { { items = { [2] = { 2589, 2 }, [5] = { 2592, 3 }, [9] = { 4306, 4 } } } }
look()
emit({ a = mail(2589), b = mail(2592), c = mail(4306), reads = reads })`);
	assert.deepEqual(out, { a: 2, b: 3, c: 4, reads: 9 });
});

test('a mail with an attachment in the last slot is read to the end', () => {
	const [out] = run(`
inbox = { { items = { [16] = { 2589, 7 } } } }
look()
emit({ a = mail(2589), reads = reads })`);
	assert.deepEqual(out, { a: 7, reads: 16 });
});

test('cash on delivery mail and mail without items are not read', () => {
	const [out] = run(`
inbox = { { cod = 100, items = { [1] = { 2589, 7 } } }, { items = {} } }
look()
emit({ a = mail(2589), reads = reads })`);
	assert.deepEqual(out, { a: 0, reads: 0 });
});

test('30 single-item mails read about 30 slots, not 480', () => {
	const [out] = run(`
for i = 1, 30 do inbox[i] = { items = { [1] = { 1000 + i, 1 } } } end
look()
emit({ reads = reads, last = mail(1030) })`);
	assert.deepEqual(out, { reads: 30, last: 1 });
});
