-- A sound as a quest in the log becomes ready to hand in (qol.questCompleteSound,
-- off by default; a Discord request): the game's quest complete chime
-- (IG_QUEST_LIST_COMPLETE), once each time a quest the log held with work left
-- has all its objectives done (Compat.IsQuestReadyForTurnIn). A quest that is
-- ready the moment it is taken, and the quests already done at login or when
-- the switch is turned on, stay quiet: the first reading only learns the log.
-- A quest that drops back (an item sold) and is done again chimes again.
-- Several done in one update chime once. Nothing is read while the switch is
-- off. Silent while Polestar is hidden or Polestar sounds is off
-- (Polestar.PlaySound).

local ADDON, ns = ...

ns.RegisterDefaults("qol", {
	questCompleteSound = false, -- a chime as a quest in the log is ready to hand in (Quests/QuestDone.lua)
})

local KEY = "qol.questCompleteSound"

local ready, nextReady = {}, {} -- questID -> true ready / false work left, at the last reading; swapped each reading
local known = false -- the log has been read once since the switch was last on
local logQuests = {} -- Compat.GetLogQuests' scratch

local function forget()
	for q in pairs(ready) do ready[q] = nil end
	known = false
end

local function read()
	if not ns.Get(KEY) then
		if known then forget() end
		return
	end
	local C = ns.Compat
	local chime = false
	for _, q in ipairs(C.GetLogQuests(nil, logQuests)) do
		local r = C.IsQuestReadyForTurnIn(q)
		if r and known and ready[q] == false then chime = true end
		nextReady[q] = r
	end
	for q in pairs(ready) do ready[q] = nil end
	ready, nextReady = nextReady, ready
	known = true
	if chime then pcall(ns.PlaySound, (SOUNDKIT and SOUNDKIT.IG_QUEST_LIST_COMPLETE) or 878, "SFX") end
end

ns.RegisterEvent("QUEST_LOG_UPDATE", read)
-- Turned on: learn the log now, so the next quest done chimes. Off: forget it.
ns.On("SETTING_CHANGED", function(path)
	if path == KEY or path == "" or path == "qol" then
		forget()
		if ns.IsLoggedIn() then read() end
	end
end)
