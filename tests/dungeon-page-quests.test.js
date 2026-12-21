'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('checking an off-page prerequisite does not compile every dungeon page (#6704, #5237)', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local D = Polestar.Dungeons
D.Register("meta", { build = 1 })
D.Register("marks", { A = "11:x;12:x;13:x:11;14:x:11:b;15:x", H = "21:y;15:x" })
D.Register("dungeon", {}, {
	x = "return {quests={{id=11},{id=12},{id=15}}}",
	y = "return {quests={{id=21},{id=15}}}",
})
local real, compiled = loadstring, 0
loadstring = function(src, name)
	if type(name) == "string" and name:find("^=Dungeons:") then compiled = compiled + 1 end
	return real(src, name)
end
local other = D.OnOtherPage
local r = { alliance = other("y", 11), horde = other("x", 21), prerequisite = other("y", 13),
	breadcrumb = other("y", 14), absent = other("x", 99) }
r.compiled = compiled
-- A mark names one owner, even when two pages share a quest.
r.shared, r.only = other("x", 15), other("x", 12)
D.Register("marks", { A = "31:x", H = "21:y" })
D.Register("dungeon", {}, { x = "return {quests={{id=31}}}" })
r.added, r.removed = other("y", 31), other("y", 11)
-- Older packs can have no marks at all.
D.Register("marks", {})
D.Register("dungeon", {}, { y = "return {quests={{id=32}}}" })
r.legacy = other("x", 32)
emit(r)`,
	}).emitted;
	assert.deepEqual(out, {
		alliance: true, horde: true, prerequisite: false, breadcrumb: false, absent: false,
		compiled: 0, shared: true, only: false, added: true, removed: false, legacy: true,
	});
});
