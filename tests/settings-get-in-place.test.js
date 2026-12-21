'use strict';
// ns.Get reads a two-key path in place: no function calls, no cached values. It
// must answer exactly what the plain lookup (stored value, then the layout's
// default, then Polestar's) answers, for every shape of the saved table.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const PRELUDE = `
local P = Polestar
P.RegisterDefaults("tz", { a = 1, f = false, t = { x = 1 }, n = 5, deep = { x = 4 } })
P.RegisterDefaults("nav", { x = "dx" })
P.SetLayoutDefaults({ ["tz.a"] = 2, ["tz.lf"] = false, ["tz.layerOnly"] = 7, ["tz.deep.x"] = 3, ["one"] = 9, ["tz.f"] = true })

-- The old lookup, written plainly.
local function oldGet(path)
	local keys = {}
	for k in path:gmatch("[^.]+") do keys[#keys + 1] = k end
	local node = P.DB().settings
	for i = 1, #keys do
		if type(node) ~= "table" then node = nil break end
		node = node[keys[i]]
	end
	if node == nil then node = P.GetDefault(path) end
	return node
end

local PATHS = { "tz.a", "tz.f", "tz.t", "tz.t.x", "tz.n", "tz.layerOnly", "tz.lf", "tz.deep.x", "tz.deep", "tz.missing",
	"one", "nav.x", "nav.y", "nosec.y", "", ".", "a..b", "tz.", ".tz", "tz.a.b.c", "tz.f.x", "tz", "nav" }
local bad, count = {}, 0
local function same(label, path, n, o)
	count = count + 1
	-- (a database made on the spot has a new empty settings table each time)
	if type(n) == "table" and type(o) == "table" and next(n) == nil and next(o) == nil then return end
	if n ~= o then bad[#bad + 1] = label .. " " .. path .. ": " .. tostring(n) .. " vs " .. tostring(o) end
end
local function cmp(label)
	for _, path in ipairs(PATHS) do same(label, path, P.Get(path), oldGet(path)) end
end
`;

test('ns.Get answers what the plain lookup answers over malformed databases, profiles, batches and writes', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		saved: { Polestar: 'PolestarDB = { schema = 1, settings = {} }' },
		addons: ['Polestar'],
		login: false,
		script: `${PRELUDE}
stub.login()
local shared = { x = false }
local fixtures = {
	normal = function() return { tz = { a = 10, f = false, t = shared, deep = { x = false } }, one = false, nav = { x = 5 } } end,
	sectionNotTable = function() return { tz = 5, nav = "s", one = {}, nosec = true } end,
	falseSection = function() return { tz = false, nav = { x = false } } end,
	empty = function() return {} end,
}
-- every state is built twice: the new Get runs first on one, the plain lookup on the other
local function states()
	local list = {}
	for name, make in pairs(fixtures) do
		local settings = make()
		list[#list + 1] = { name, function() PolestarDB = { schema = 1, settings = settings } end }
	end
	list[#list + 1] = { "rootNil", function() PolestarDB = nil end }
	list[#list + 1] = { "rootString", function() PolestarDB = "junk" end }
	list[#list + 1] = { "rootNoSettings", function() PolestarDB = { schema = 1 } end }
	list[#list + 1] = { "rootSettingsString", function() PolestarDB = { schema = 1, settings = "s" } end }
	list[#list + 1] = { "settingsReplacedAfterCheck", function() P.DB(); PolestarDB.settings = "s" end }
	list[#list + 1] = { "settingsNilAfterCheck", function() P.DB(); PolestarDB.settings = nil end }
	return list
end
for _, st in ipairs(states()) do
	for _, path in ipairs(PATHS) do
		st[2]()
		local n = P.Get(path)
		local afterN = type(PolestarDB) .. type(PolestarDB and PolestarDB.settings)
		st[2]()
		local o = oldGet(path)
		local afterO = type(PolestarDB) .. type(PolestarDB and PolestarDB.settings)
		same(st[1], path, n, o)
		same(st[1] .. " side effect", path, afterN, afterO)
	end
end
-- non-string input fails the same way
for _, v in ipairs({ 5, true, {} }) do
	PolestarDB = { schema = 1, settings = {} }
	same("input " .. type(v), "", (pcall(P.Get, v)), (pcall(oldGet, v)))
end
same("input nil", "", (pcall(P.Get, nil)), (pcall(oldGet, nil)))

-- a normal database from here on
PolestarDB = { schema = 1, settings = fixtures.normal() }
P.DB()
cmp("start")
-- inside a batch: writes show at once, a write back to the default clears the stored value
P.Batch(function()
	P.Set("tz.a", 33); cmp("batch set")
	P.Set("tz.f", false); cmp("batch set false")
	P.Set("nav.x", "dx"); cmp("batch default")
	P.Set("tz.n", nil); cmp("batch nil")
	P.Set("tz.t", { x = 2 }); cmp("batch table")
end)
cmp("after batch")
-- a direct write into the saved table, as a drag does
PolestarDB.settings.tz = { a = 99, f = 0 }
cmp("direct write")
PolestarDB.settings.tz.a = nil
cmp("direct clear")
PolestarDB.settings.nav = nil
cmp("direct section gone")
-- a new layout default and a new registered default are seen at once
P.SetLayoutDefaults({ ["tz.a"] = "layer2", ["nav.x"] = false })
cmp("layout change")
P.SetLayoutDefaults(nil)
cmp("layout cleared")
P.RegisterDefaults("tz", { late = "L" })
P.RegisterDefaults("late", { z = 1 })
PATHS[#PATHS + 1] = "tz.late"
PATHS[#PATHS + 1] = "late.z"
cmp("late defaults")
-- profiles
P.Set("tz.a", 5)
P.Set("nav.x", "mine")
assert(P.Profiles.New("Other"))
cmp("profile made")
assert(P.Profiles.Switch("Other"))
cmp("profile switched")
P.Set("tz.a", 6)
cmp("profile other write")
assert(P.Profiles.Switch(P.Profiles.List()[1] and "Default" or "Default"))
cmp("profile back")
-- resets
P.ResetSettings("tz")
cmp("reset section")
P.Set("tz.a", 8)
P.ResetSettings()
cmp("reset all")
emit({ bad = table.concat(bad, " | "), count = count })
`,
	}).emitted;
	assert.equal(out.bad, "");
	assert.ok(out.count >= 600, `only ${out.count} checks`);
});

test('ns.Get makes no function call for a path of two keys', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		saved: { Polestar: 'PolestarDB = { schema = 1, settings = { tz = { a = 3 } } }' },
		addons: ['Polestar'],
		login: false,
		script: `${PRELUDE}
stub.login()
local Get, calls = P.Get, 0
for _, p in ipairs({ "tz.a", "tz.f", "nav.x", "tz.missing" }) do Get(p) end -- the first read of a path parses it
debug.sethook(function()
	local info = debug.getinfo(2, "Sf")
	if info.what == "Lua" and info.func ~= Get then calls = calls + 1 end
end, "c")
for _ = 1, 100 do Get("tz.a"); Get("tz.f"); Get("nav.x"); Get("tz.missing") end
debug.sethook()
emit(calls)
`,
	}).emitted;
	assert.equal(out, 0);
});
