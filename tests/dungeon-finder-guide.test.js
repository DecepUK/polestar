'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('one dungeon search per guide card, only on a click outside combat', () => {
	const [searches] = runAddon({
		stubs: ['stub_world.lua'], addons: ['Polestar'], login: true,
		script: `
local w, GF = stub.world, Polestar.UI.GuideFrame
w.addMap(1444, { name = "Feralas", c = 1, left = 2000, right = -2000, top = 2000, bottom = -2000 })
w.moveTo(1444, 50, 50)
w.setLevel(60)
local searches = {}
Enum.PremadeGroupFinderStyle = { Vanilla = 1 }
C_LFGInfo = { CanPlayerUsePremadeGroup = function() return true end }
C_LFGList = {
	GetPremadeGroupFinderStyle = function() return Enum.PremadeGroupFinderStyle.Vanilla end,
	GetActivityInfoTable = function(id)
		return { categoryID = 2, mapID = 429, fullName = id == 813 and "Dire Maul - East" or "Dire Maul - West" }
	end,
}
function LFGUtil_GetFilteredActivities(category) if category == 2 then return { 814, 813 } end end
LFGBrowseFrame = { CategoryDropdown = {}, ActivityDropdown = {} }
function LFGBrowseFrame:ShowSearchForActivities(ids) searches[#searches + 1] = ids end
local group = { kind = "dungeon", name = "Dire Maul", map = 429, finder = true, wing = "east" }
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/east", pack = "test", title = "Dire Maul", minLevel = 54, maxLevel = 60,
	steps = { { goals = {
		{ t = "kill", target = "Lethtendris", npc = 14327, map = 1444, x = 64.8, y = 30, group = group },
		{ t = "kill", target = "Zevrim Thornhoof", npc = 11490, map = 1444, x = 64.8, y = 30, group = group },
	} } } })
Polestar.Engine.SetGuide("test/east")
stub.advance(1)
GF.Render()
GF.Update()
assert(#searches == 0, "painting a card never starts a search")
local line, n = nil, 0
for _, l in ipairs(GF.lines) do
	if l:IsShown() and l.psKey == "browse" then line, n = l, n + 1 end
end
assert(n == 1, "two objectives share one search line")
assert(line.Text:GetText():find("Dire Maul (East)", 1, true))
for _, r in ipairs(GF.rows) do
	if r:IsShown() then assert(not (r.Sub:GetText() or ""):find("Need a group?", 1, true), "old hint is replaced") end
end
stub.inCombat = true
line:GetScript("OnClick")(line)
assert(#searches == 0, "combat blocks the click")
stub.inCombat = false
line:GetScript("OnClick")(line)
GetNumSubgroupMembers = function() return 4 end
line:GetScript("OnClick")(line) -- the party filled while the guide was still painted
GF.Render()
assert(not line:IsShown() or line.psKey ~= "browse")
emit(searches)`,
	}).emitted;
	assert.deepEqual(searches, [[813]]);
});
