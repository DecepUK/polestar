-- Polestar Group Finder: opening the panel near a quest's objective.
--
-- With the option `openNear` (off by default), the panel opens when
-- Polestar's arrow has brought you within NEAR yards of the live step's
-- objective, for a step whose quest is worth a group (kill, named, loot,
-- group), once per step: Find a group is then one click away. It only opens
-- the panel; nothing is sent, the search stays a click. Never in combat or
-- in an instance, and not while the panel (or the quest panel) is already
-- on screen.
-- Polestar.Nav.GetDistance (yards to the arrow's target, 0 inside an area
-- objective) is INTERNAL: read under pcall; without it nothing happens.

local ns = select(2, ...).GroupFinder.Private
local L = ns.L

local Nearby = {}
ns.Nearby = Nearby

local NEAR = 120   -- yards
local EVERY = 2    -- seconds between two looks
local opened = {}  -- step key -> true: already opened for that step

-- The live step's quests worth a group, and a key naming that step.
local function stepQuests()
	local ids, out = ns.PolestarStepQuests and ns.PolestarStepQuests() or {}, {}
	for _, id in ipairs(ids) do
		if ns.Quests.Kind(id) then out[#out + 1] = id end
	end
	return out, table.concat(out, ",")
end

local function distance()
	local N = Polestar and Polestar.Nav
	if not (N and type(N.GetDistance) == "function") then return nil end
	local ok, d = pcall(N.GetDistance)
	return ok and tonumber(d) or nil
end

-- One look: opens the panel when it should; returns true when it did.
function Nearby.Check()
	if not (ns.Get("enabled") and ns.Get("openNear")) then return false end
	if ns.P.Hidden and ns.P.Hidden() then return false end
	if (InCombatLockdown and InCombatLockdown()) or (IsInInstance and IsInInstance()) or (ns.OnTaxi and ns.OnTaxi()) then return false end
	if ns.UI.IsShown() or (ns.QuestUI and ns.QuestUI.IsShown()) then return false end
	local quests, key = stepQuests()
	if #quests == 0 or opened[key] then return false end
	local d = distance()
	if not (d and d <= NEAR) then return false end
	opened[key] = true
	ns.UI.Show()
	ns.Debug(L["Near %s: the finder is open, Find a group is one click away."], ns.Quests.Title(quests[1]))
	return true
end

-- The demo: every step may open the panel again.
function Nearby.Reset() wipe(opened) end

-- The look runs every EVERY seconds only while the finder and its openNear option are on. Whatever can change
-- that (the option, the finder's switch, a profile switched, a reset, the interface mode) calls Nearby.Sync, which
-- starts or stops the chain; a stopped chain's pending tick ends at once (gen), and a start while one runs changes
-- nothing.
local gen, running, started = 0, false, false

function Nearby.Sync()
	if not started then return end
	local on = (ns.Get("enabled") and ns.Get("openNear")) and true or false
	if on == running then return end
	running = on
	gen = gen + 1
	if not on then return end
	local mine = gen
	local function tick()
		if mine ~= gen then return end
		pcall(Nearby.Check)
		ns.After(EVERY, tick)
	end
	ns.After(EVERY, tick)
end

ns.On("POLESTAR", function()
	started = true
	Nearby.Sync()
end)

-- The settings that decide it: the two keys, ui.mode (Lite mode turns the finder off), a whole section put
-- back (a path of "groupFinder" or "ui") and every profile switch or reset ("" or nil).
ns.P.On("SETTING_CHANGED", function(path)
	if path == nil or path == "" or path == "groupFinder" or path == "ui" or path == "ui.mode"
		or path == "groupFinder.enabled" or path == "groupFinder.openNear" then
		Nearby.Sync()
	end
end)
