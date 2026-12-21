'use strict';
// Core/Compat.lua itemCount for an item on the keyring: the bags' slots are read only when the client's answer, the
// keyring's count or the bags-only answer differs from the last time (the slots' count follows from those three).
// Checked against the earlier function (a copy below) over bags, the keyring and the bank, for a client that counts
// the keyring in GetItemCount and one that does not.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const WORLD = `
local Compat = Polestar.Compat
local KEYRING = -2
-- slots[bag] = { { id, n }, ... }; bank: id -> n; countsKeyring: whether GetItemCount adds the keyring
-- hidden["bag:slot"]: a filled slot the client gives no item for yet.
local w = { slots = { [0] = {}, {}, {}, {}, {} , [KEYRING] = {} }, bank = {}, countsKeyring = true, infoCalls = 0, hidden = {}, noFree = false }
NUM_BAG_SLOTS = 4
local function sum(list, id) local n = 0 for _, s in ipairs(list) do if s[1] == id then n = n + s[2] end end return n end
C_Container = {
	GetContainerNumSlots = function(bag) return w.slots[bag] and 20 or 0 end,
	GetContainerItemInfo = function(bag, slot)
		w.infoCalls = w.infoCalls + 1
		local s = w.slots[bag] and w.slots[bag][slot]
		if w.hidden[bag .. ":" .. slot] then return nil end
		return s and { itemID = s[1], stackCount = s[2] } or nil
	end,
	GetContainerNumFreeSlots = function(bag)
		if w.noFree then return nil end
		local used = 0
		for _ in ipairs(w.slots[bag] or {}) do used = used + 1 end
		return 20 - used, 0
	end,
}
local function count(id, bank)
	local n = 0
	for bag = 0, 4 do n = n + sum(w.slots[bag], id) end
	if w.countsKeyring then n = n + sum(w.slots[KEYRING], id) end
	if bank then n = n + (w.bank[id] or 0) end
	return n
end
C_Item = { GetItemCount = function(id, bank) return count(id, bank) end }
-- The function as it was: the bags' slots read at every ask for an item on the keyring.
local function old(id, bank)
	local n = count(id, bank)
	local keys = sum(w.slots[KEYRING], id)
	if keys == 0 then return n end
	local bags = {}
	for bag = 0, 4 do for i, s in ipairs(w.slots[bag]) do if not w.hidden[bag .. ":" .. i] then bags[s[1]] = (bags[s[1]] or 0) + s[2] end end end
	local inBags = bank and count(id) or n
	if inBags >= (bags[id] or 0) + keys then return n end
	return n + keys
end
local function same(id)
	Polestar.NewMoment()
	local a, b = Compat.GetItemCount(id), Compat.GetItemCount(id, true)
	local oa, ob = old(id), old(id, true)
	return a == oa and b == ob, { a, oa, b, ob }
end
`;

function run(script) {
	return runAddon({ addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua'] }], script: `${WORLD}\n${script}` }).emitted;
}

test('an unchanged key costs no slot reads after the first, in both modes, with and without the bank', () => {
	const [out] = run(`
local res = {}
for _, mode in ipairs({ true, false }) do
	w.countsKeyring = mode
	w.slots[KEYRING] = { { 7, 1 } }; w.slots[0] = { { 7, 2 }, { 9, 4 } }; w.bank[7] = 3
	Polestar.NewMoment(); Compat.GetItemCount(7); Compat.GetItemCount(7, true)
	w.infoCalls = 0
	local ok = true
	for _ = 1, 10 do ok = same(7) and ok end
	res[#res + 1] = { mode = mode, ok = ok, calls = w.infoCalls }
	w.slots = { [0] = {}, {}, {}, {}, {}, [KEYRING] = {} }
end
emit(res)`);
	// the keyring itself is read once an ask (one container: 20 slots), the five bags' slots not at all
	assert.deepEqual(out.map((r) => [r.mode, r.ok]), [[true, true], [false, true]]);
	for (const r of out) assert.equal(r.calls, 10 * 20, 'only the keyring is read, once a round (2200 before)');
});

test('answers equal the earlier function through every move of a key, in both modes', () => {
	const [out] = run(`
local results = {}
local seed = 12345
local function rnd(n) seed = (seed * 1103515245 + 12345) % 2147483648 return seed % n + 1 end
for _, mode in ipairs({ true, false }) do
	w.countsKeyring = mode
	w.slots = { [0] = {}, {}, {}, {}, {}, [KEYRING] = {} }
	w.bank = {}
	local bad, steps = 0, 0
	for step = 1, 400 do
		local op = rnd(7)
		local bag = rnd(5) - 1
		if op == 1 then table.insert(w.slots[bag], { 7, rnd(3) })
		elseif op == 2 then table.insert(w.slots[KEYRING], { 7, rnd(2) })
		elseif op == 3 and #w.slots[bag] > 0 then table.remove(w.slots[bag], rnd(#w.slots[bag]))
		elseif op == 4 and #w.slots[KEYRING] > 0 then table.remove(w.slots[KEYRING], rnd(#w.slots[KEYRING]))
		elseif op == 5 then w.bank[7] = rnd(3) - 1
		elseif op == 6 then
			-- a key moves between a bag and the keyring in one event, the counts kept the same
			local list = w.slots[bag]
			for i, s in ipairs(list) do
				if s[1] == 7 then table.remove(list, i); table.insert(w.slots[KEYRING], s); break end
			end
		else
			local list = w.slots[KEYRING]
			if #list > 0 then local s = table.remove(list, 1); table.insert(w.slots[bag], s) end
		end
		local ok = same(7)
		steps = steps + 1
		if not ok then bad = bad + 1 end
	end
	results[#results + 1] = { mode = mode, bad = bad, steps = steps }
end
emit(results)`);
	assert.deepEqual(out, [{ mode: true, bad: 0, steps: 400 }, { mode: false, bad: 0, steps: 400 }]);
});

test('a key swapped between a bag and the keyring in one event reads the same as before', () => {
	const [out] = run(`
local res = {}
for _, mode in ipairs({ true, false }) do
	w.countsKeyring = mode
	-- one on the keyring, one in a bag; then they trade places (a stack of two on the keyring, none in the bag, with the
	-- same GetItemCount answer in the counting client)
	w.slots = { [0] = { { 7, 1 } }, {}, {}, {}, {}, [KEYRING] = { { 7, 1 } } }
	local a = same(7)
	w.slots = { [0] = {}, {}, {}, {}, {}, [KEYRING] = { { 7, 2 } } }
	local b, vals = same(7)
	w.slots = { [0] = { { 7, 2 } }, {}, {}, {}, {}, [KEYRING] = {} }
	local c = same(7)
	w.slots = { [0] = { { 7, 1 } }, {}, {}, {}, {}, [KEYRING] = { { 7, 1 } } }
	local d = same(7)
	res[#res + 1] = { mode = mode, a = a, b = b, c = c, d = d }
end
emit(res)`);
	for (const r of out) assert.deepEqual([r.a, r.b, r.c, r.d], [true, true, true, true], JSON.stringify(r));
});

test('a nil answer, no keyring item and no client function read as before', () => {
	const [out] = run(`
w.slots[0] = { { 9, 3 } }
local plain = Compat.GetItemCount(9)
C_Item.GetItemCount = function() return nil end
w.slots[KEYRING] = { { 7, 1 } }
Polestar.NewMoment()
local nilCount = Compat.GetItemCount(7)
C_Item, GetItemCount = nil, nil
local none = Compat.GetItemCount(7)
emit({ plain = plain, nilCount = nilCount, none = none })`);
	assert.deepEqual(out, { plain: 3, nilCount: 1, none: 0 });
});

test('a filled slot the client cannot read yet is not kept: the next ask scans again and equals the earlier function', () => {
	const [out] = run(`
local res = {}
for _, mode in ipairs({ true, false }) do
	w.countsKeyring = mode
	w.slots = { [0] = { { 7, 1 } }, {}, {}, {}, {}, [KEYRING] = { { 7, 1 } } }
	w.hidden = { ["0:1"] = true }
	local first = same(7)
	w.hidden = {}
	local second, vals = same(7)
	local third = same(7)
	res[#res + 1] = { mode = mode, first = first, second = second, third = third, vals = vals }
end
w.hidden = {}
emit(res)`);
	for (const r of out) assert.deepEqual([r.first, r.second, r.third], [true, true, true], JSON.stringify(r));
});

test('with no free-slot count the answer is not kept, and equals the earlier function', () => {
	const [out] = run(`
w.slots = { [0] = { { 7, 1 } }, {}, {}, {}, {}, [KEYRING] = { { 7, 1 } } }
w.noFree = true
local ok = same(7)
w.infoCalls = 0
for _ = 1, 3 do same(7) end
local noFree = w.infoCalls
w.noFree = false
same(7); w.infoCalls = 0
for _ = 1, 3 do same(7) end
emit({ ok = ok, noFree = noFree, kept = w.infoCalls })`);
	assert.equal(out.ok, true);
	assert.equal(out.noFree, 3 * (20 + 2 * 5 * 20), 'scanned at every ask');
	assert.equal(out.kept, 3 * 20, 'only the keyring is read once kept');
});

test('a free-slot count the client keeps secret is not read: the answer is not kept, and equals the earlier function', () => {
	const [out] = run(`
w.slots = { [0] = { { 7, 1 }, { 9, 1 }, { 9, 1 }, { 9, 1 }, { 9, 1 }, { 9, 1 }, { 9, 1 } }, {}, {}, {}, {}, [KEYRING] = { { 7, 1 } } }
-- 13 free beside 7 filled would add up to the 20 slots; the client keeps that answer secret
issecretvalue = function(v) return v == 13 end
local ok = same(7)
w.infoCalls = 0
for _ = 1, 3 do same(7) end
local secret = w.infoCalls
issecretvalue = nil
same(7); w.infoCalls = 0
for _ = 1, 3 do same(7) end
emit({ ok = ok, secret = secret, kept = w.infoCalls })`);
	assert.equal(out.ok, true);
	assert.equal(out.secret, 3 * (20 + 2 * 5 * 20), 'scanned at every ask');
	assert.equal(out.kept, 3 * 20, 'only the keyring is read once kept');
});
