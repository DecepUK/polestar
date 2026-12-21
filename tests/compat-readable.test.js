'use strict';
// Compat.Readable answers nil for a secret value and the value itself
// otherwise, with the secret check written out (no call to Compat.IsSecret).
// Compat.IsSecret stays a plain boolean.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('Compat.Readable and Compat.IsSecret over issecretvalue absent, present, truthy non-boolean and added later', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		saved: { Polestar: 'PolestarDB = { schema = 1, settings = {} }' },
		addons: ['Polestar'],
		login: false,
		script: `
stub.login()
local C = Polestar.Compat
local bad = {}
local function check(label, got, want)
	if got ~= want then bad[#bad + 1] = label .. ": " .. tostring(got) .. " vs " .. tostring(want) end
end
local tbl = {}
local SECRET = { s = true }

issecretvalue = nil
check("absent readable 5", C.Readable(5), 5)
check("absent readable nil", C.Readable(nil), nil)
check("absent readable false", C.Readable(false), false)
check("absent readable table", C.Readable(tbl), tbl)
check("absent secret", C.IsSecret(5), false)
check("absent secret nil", C.IsSecret(nil), false)

local seen = 0
issecretvalue = function(v) seen = seen + 1; return v == SECRET end
check("present readable 5", C.Readable(5), 5)
check("present readable secret", C.Readable(SECRET), nil)
check("present readable false", C.Readable(false), false)
check("present readable nil", C.Readable(nil), nil)
check("present secret yes", C.IsSecret(SECRET), true)
check("present secret no", C.IsSecret(5), false)
check("present secret false", C.IsSecret(false), false)
seen = 0
C.Readable(nil); C.IsSecret(nil)
check("nil never asked", seen, 0)

issecretvalue = function(v) return v == SECRET and "yes" or nil end
check("truthy readable secret", C.Readable(SECRET), nil)
check("truthy readable other", C.Readable("x"), "x")
check("truthy IsSecret is boolean", C.IsSecret(SECRET), true)
check("falsy IsSecret is boolean", C.IsSecret("x"), false)

issecretvalue = function() return 0 end -- 0 is truthy in Lua
check("zero is truthy", C.Readable("x"), nil)

issecretvalue = nil
check("removed again", C.Readable(SECRET), SECRET)
issecretvalue = function(v) return v == SECRET end
check("added after load", C.Readable(SECRET), nil)
emit({ bad = table.concat(bad, " | "), identity = tostring(Polestar.Compat.IsSecret == C.IsSecret) })
`,
	}).emitted;
	assert.equal(out.bad, '');
});

test('Compat.Readable makes no function call besides issecretvalue', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		saved: { Polestar: 'PolestarDB = { schema = 1, settings = {} }' },
		addons: ['Polestar'],
		login: false,
		script: `
stub.login()
local Readable = Polestar.Compat.Readable
issecretvalue = function() return false end
local calls = 0
debug.sethook(function()
	local info = debug.getinfo(2, "Sf")
	if info.what == "Lua" and info.func ~= Readable and info.func ~= issecretvalue then calls = calls + 1 end
end, "c")
for i = 1, 100 do Readable(i); Readable(nil) end
debug.sethook()
emit(calls)
`,
	}).emitted;
	assert.equal(out, 0);
});
