-- Leave selection, search, result filters and invitations to WoW's Browse tab.
local D = select(2, ...).Dungeons

-- Only split maps need a wing translation. Forever GroupFinderActivity.csv
-- (1.60.1.70450). Check each ID against the live map and level filters too.
local wingOf = {
	[805] = "graveyard", [827] = "armory", [828] = "cathedral", [829] = "library",
	[816] = "live", [1603] = "undead",
	[813] = "east", [814] = "west", [815] = "north",
}

-- Called while painting the live guide. Never load a pack or the game's
-- finder here. The outdoor map of a door is not the instance's map.
function D.FinderTarget(goal, guide, step)
	if not (C_LFGInfo and C_LFGInfo.CanPlayerUsePremadeGroup and C_LFGList and C_LFGList.GetActivityInfoTable
		and (LFGBrowseFrame or GroupFinderVanillaStyle_LoadUI)) then return end
	local p = goal.party
	if p and p.finder and p.map then return p.map, p.wing end
	if not (guide and step) then return end
	local raw = step.goals and step.goals[goal.index]
	if raw and raw.entrance then return raw.instance or raw.run or raw.visit or guide.dungeon, raw.wing end
	if step.when then
		for _, w in ipairs(step.when) do
			if w.k == "dungeon" and not w.neg then return w.map end
		end
	end
end

local function browse(target, wing, kind)
	if not C_LFGInfo.CanPlayerUsePremadeGroup() then return end
	if C_LFGList.GetPremadeGroupFinderStyle and C_LFGList.GetPremadeGroupFinderStyle() ~= Enum.PremadeGroupFinderStyle.Vanilla then return end
	if type(target) == "string" then
		local d = D.Get(target)
		if not d then return end
		target, kind = d.map, d.kind
	end
	if not target then return end
	if not LFGBrowseFrame then GroupFinderVanillaStyle_LoadUI() end
	local f = LFGBrowseFrame
	if not (f and f.CategoryDropdown and f.ActivityDropdown and f.ShowSearchForActivities) or f.searching then return end
	local category = kind == "raid" and 114 or 2
	local ids = {}
	for _, id in ipairs(LFGUtil_GetFilteredActivities(category)) do
		local w = wingOf[id]
		if not wing or wing == w or (type(wing) == "table" and wing[w]) then
			local info = C_LFGList.GetActivityInfoTable(id)
			if info and info.mapID == target and info.categoryID == category then ids[#ids + 1] = id end
		end
	end
	-- An empty selection would search the entire category.
	if #ids == 0 then return end
	f:ShowSearchForActivities(ids)
	return true
end

-- One hardware click. A missing or restricted UI leaves the manual key hint.
function D.Browse(target, wing, kind)
	if InCombatLockdown() then return false end
	local ok, opened = pcall(browse, target, wing, kind)
	return ok and opened
end
