'use strict';
// The Characters snapshot counts this character's attunements for every dungeon at each write. Dungeons.AttunementFacts keeps
// each page's attunements, so a write compiles no page again (Dungeons.Attunements keeps one page only).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('the attunements of every dungeon are read from their pages once, and again only when a dungeon is registered', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local D = Polestar.Dungeons
local function src(n) return 'return {attunement={{id="a' .. n .. '",kind="key",faction="H",steps={}},{id="b' .. n .. '",kind="key",steps={}},{id="c' .. n .. '",kind="key",faction="A",steps={}}}}' end
D.Register("meta", { build = 1 })
D.Register("dungeon", { x = { name = "X" }, y = { name = "Y" }, none = { name = "None" } }, { x = src(1), y = src(2), none = "return {}" })
local real, compiled = loadstring, 0
loadstring = function(s, name) if type(name) == "string" and name:find("^=Dungeons:") then compiled = compiled + 1 end return real(s, name) end
local function ids(f, key, side) local t = {} for _, a in ipairs(f(key, side)) do t[#t + 1] = a.id end return table.concat(t, " ") end
local out = { same = true }
for _, side in ipairs({ "H", "A", "all" }) do
	for _, key in ipairs({ "x", "y", "none", "unknown" }) do
		local s = side ~= "all" and side or nil
		if ids(D.AttunementFacts, key, s) ~= ids(D.Attunements, key, s) then out.same = false end
	end
end
out.horde = ids(D.AttunementFacts, "x", "H")
D.AttunementFacts("x", "H")[1] = nil -- a caller's list is its own
out.own = ids(D.AttunementFacts, "x", "H")
compiled = 0
for _ = 1, 5 do for _, key in ipairs({ "x", "y", "none" }) do D.AttunementFacts(key, "H") end end
out.compiled = compiled
D.Register("dungeon", nil, { x = src(3) })
out.fresh = ids(D.AttunementFacts, "x", "H")
emit(out)`,
	}).emitted;
	assert.equal(out.same, true, 'the same attunements as Dungeons.Attunements gives');
	assert.equal(out.horde, 'a1 b1');
	assert.equal(out.own, 'a1 b1');
	assert.equal(out.compiled, 0, 'no page is compiled again');
	assert.equal(out.fresh, 'a3 b3', 'a page registered again is read again');
});
