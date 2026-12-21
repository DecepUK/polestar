'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'], addons: ['Polestar'], login: true,
		script: `
local D, searches, loads = Polestar.Dungeons, {}, 0
local available = { 799, 813, 815, 829, 816, 1603 }
local maps = { [799] = 36, [813] = 429, [815] = 429, [829] = 189, [816] = 329, [1603] = 329, [839] = 409 }
C_LFGInfo = { CanPlayerUsePremadeGroup = function() return true end }
Enum.PremadeGroupFinderStyle = { Vanilla = 1 }
C_LFGList = {
	GetPremadeGroupFinderStyle = function() return 1 end,
	GetActivityInfoTable = function(id)
		return { mapID = maps[id], categoryID = id == 839 and 114 or 2 }
	end,
}
function GroupFinderVanillaStyle_LoadUI()
	loads = loads + 1
	function LFGUtil_GetFilteredActivities(category) return category == 114 and { 839 } or available end
	LFGBrowseFrame = { CategoryDropdown = {}, ActivityDropdown = {} }
	function LFGBrowseFrame:ShowSearchForActivities(ids) searches[#searches + 1] = ids end
end
${script}`,
	}).emitted;
}

test('use the native browser with only available activities for the instance and wing', () => {
	const [searches, loads] = run(`
	D.Browse(429, "east")
	D.Browse(429, "west") -- level filter excludes it, never search the other wings
	D.Browse(429)
	D.Browse(429, { east = true, north = true })
	D.Browse(189, "library")
	D.Browse(329, "undead")
	D.Browse(409, nil, "raid")
	D.Get = function(key) if key == "deadmines" then return { map = 36, kind = "dungeon" } end end
	D.Browse("deadmines")
	maps[813] = 36 -- an activity ID alone cannot establish the instance
	D.Browse(429, "east")
	emit(searches)
	emit(loads)
`);
	assert.deepEqual(searches, [[813], [813, 815], [813, 815], [829], [1603], [839], [799]]);
	assert.equal(loads, 1);
});

test('the browser stays untouched when unavailable, busy or restricted', () => {
	const [before, after] = run(`
	local eligible = C_LFGInfo.CanPlayerUsePremadeGroup
	C_LFGInfo.CanPlayerUsePremadeGroup = function() return false end
	D.Browse(36)
	C_LFGInfo.CanPlayerUsePremadeGroup = eligible
	Enum.PremadeGroupFinderStyle.Vanilla = 2
	D.Browse(36)
	emit(loads)
	Enum.PremadeGroupFinderStyle.Vanilla = 1
	GroupFinderVanillaStyle_LoadUI()
	LFGBrowseFrame.searching = true
	D.Browse(36)
	LFGBrowseFrame.searching = false
	available = {}
	D.Browse(36)
	LFGUtil_GetFilteredActivities = function() error("unavailable") end
	assert(not D.Browse(36))
	emit(#searches)
`);
	assert.deepEqual([before, after], [0, 0]);
});
