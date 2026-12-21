'use strict';
// QoL/Space.lua: BAG_SPACE goes out for every change of the free count, the spare bag, the cheapest junk or the armed
// item, as other addons may listen. Its first value says "quiet" when only the free count changed while the bags were
// not low and are not now: nothing Polestar shows depends on the count then (the bag button and the banner come only
// while the bags are low), so the guide window's layout skips. The buttons' full refresh does not: the step key reads
// the bags.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const FILES = { name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Theme/Theme.xml', 'QoL/QoL.xml'] };

function qol(body) {
	return runAddon({ stubs: ['stub_qol.lua'], addons: [FILES], login: true, script: `
local q, S, B = stub.qol, Polestar.QoL.Space, Polestar.QoL.Buttons
q.bags[0].size = 10
local fired, quiet = 0, 0
Polestar.On("BAG_SPACE", function(isQuiet) fired = fired + 1; if isQuiet then quiet = quiet + 1 end end)
-- The Buttons' full refreshes, seen where each reads the ping line.
local full = 0
local ping = B.QuestPingLine
B.QuestPingLine = function(...) full = full + 1; return ping(...) end
local steps = 0
local stepAction = B.StepAction
B.StepAction = function(...) steps = steps + 1; return stepAction(...) end
-- n slots of bag 0 filled with white items, as one bag event.
local function fill(n)
	for slot = 1, 10 do q.bags[0].slots[slot] = nil end
	for slot = 1, n do q.addItem(0, slot, 100 + slot) end
	-- No bag event: the other listeners of it would refresh the buttons too.
	S.Refresh(); stub.runTimers()
end
local function count(f)
	local a, b, c, d = fired, quiet, full, steps
	f()
	return { fired = fired - a, quiet = quiet - b, full = full - c, step = steps - d }
end
fill(0)
${body}` }).emitted;
}

test('a free-slot change while the bags are not low still fires, as quiet, and the count is read', () => {
	const [out] = qol(`
local a = count(function() fill(1) end)
local b = count(function() fill(4) end)
local c = count(function() fill(7) end)
local free, total = S.Free()
emit({ a = a, b = b, c = c, free = free, total = total, low = S.Low() })`);
	for (const k of ['a', 'b', 'c']) {
		assert.equal(out[k].fired, 1);
		assert.equal(out[k].quiet, 1);
		assert.ok(out[k].full > 0, 'the buttons refresh in full: the step key reads the bags');
		assert.ok(out[k].step > 0, 'the step key is worked out again');
	}
	assert.deepEqual([out.free, out.total, out.low], [3, 10, false]);
});

test('crossing the line, and every change while low, fire not quiet and refresh the buttons', () => {
	const [out] = qol(`
fill(5)
local into = count(function() fill(8) end)  -- 2 free: low
local lower = count(function() fill(9) end) -- 1 free
local same = count(function() fill(9) end)
local out = count(function() fill(5) end)   -- 5 free: not low again
local after = count(function() fill(6) end)
emit({ into = into, lower = lower, same = same, out = out, after = after })`);
	assert.equal(out.into.fired, 1); assert.equal(out.into.quiet, 0); assert.ok(out.into.full > 0);
	assert.equal(out.lower.fired, 1); assert.equal(out.lower.quiet, 0); assert.ok(out.lower.full > 0);
	assert.equal(out.same.fired, 0);
	assert.equal(out.out.fired, 1); assert.equal(out.out.quiet, 0); assert.ok(out.out.full > 0, 'the button that was up goes');
	assert.equal(out.after.fired, 1);
	assert.equal(out.after.quiet, 1);
	assert.ok(out.after.full > 0, 'a quiet change refreshes the buttons too');
});

test('the threshold changing moves the line, and the banner and button read the live count', () => {
	const [out] = qol(`
fill(6) -- 4 free
local before = count(function() Polestar.Set("qol.bagsLow", 4); stub.runTimers() end)
local free = S.Free()
emit({ before = before, low = S.Low(), free = free })`);
	assert.equal(out.before.fired, 1);
	assert.equal(out.before.quiet, 0);
	assert.deepEqual([out.low, out.free], [true, 4]);
});
