-- The floor an NPC beside the player tells (BV Addon Suite - Routing's idea: an NPC's spawn height says which floor
-- the player stands on, so the walk never starts underground). Forever's client gives no player height, and in the
-- capitals the walking floor (Nav/Walk.lua) often has none: after a loading screen, or where a street's cells hold
-- the ground under it, a bridge or the mountain over it. The NPC the player last talked to (a gossip, quest, vendor,
-- trainer, flight master, bank or innkeeper window: its spawns within TALK yards of the player, who stood within
-- interact range of it), else the one targeted, else the newest one moused over or whose nameplate appeared (spawns
-- within REACH yards), within SECONDS, gives its spawn's height (using the loaded Codex).
-- An NPC with spawns on more than one level there (more than LEVEL yards apart in height)
-- tells nothing: an Undercity Guardian at the bank also stands on the Ruins 98 yd over it, 24 yd away. Walk.lua takes the read surface nearest that height (or the
-- trail floor on that level) inside the capitals; outside them only the NPC talked to (NpcFloor.Talked), whose window
-- puts the player within interact range of it (a mob's nameplate on the cliff over a camp says nothing there).
--
--   NpcFloor.Near(c, x, y) -> z | nil: that height for the player at world (x, y) on continent c
--   NpcFloor.Talked(c, x, y) -> z, at | nil: the same from the NPC whose window the player opened only, and when
--     (GetTime: Nav/Walk.lua corrects a followed floor once per window, as it opens)
--
--   NpcFloor.NarrowFloors(c, x, y, levels) -> surviving levels and an optional height for ranking ties.
--   NpcFloor.Range(c, x, y, levels) -> z | nil: the one floor compatible with live range readings.
--
-- Events keep sightings and live nameplate tokens. Only a stacked start with a usable friendly unit can request
-- the Codex on demand. Other hints read it only if already loaded.

local ADDON, ns = ...
local Nav = ns.Nav

local type, tonumber, ipairs, huge = type, tonumber, ipairs, math.huge

local NpcFloor = {}
Nav.npcFloor = NpcFloor

local SECONDS = 15    -- a sighting this old still tells the floor
local REACH = 30      -- yards between the player and the NPC's spawn
local TALK = 10       -- the same, for an NPC whose window the player opened
local LEVEL = 10      -- Routing/PathGrid.lua's ZTOL: spawns this close in height stand on one level
local RING = 8        -- nameplates kept
local WORLD_KEEP = 64 -- NPCs whose spawns' world points are kept
NpcFloor.SECONDS, NpcFloor.REACH, NpcFloor.TALK = SECONDS, REACH, TALK

local talkId, talkAt = nil, -huge          -- talked to (its window opened)
local aimId, aimAt = nil, -huge            -- targeted
local ringId, ringAt, head = {}, {}, 0      -- nameplates, newest at head
local worlds, worldsN = {}, 0               -- [npc id] = { c, wx, wy, z, ... } | false (no spawn with a height)

local function readable(value)
	local C = ns.Compat
	if C and C.Readable then return C.Readable(value) end
	if not (issecretvalue and issecretvalue(value)) then return value end
	return nil
end

-- Some clients return nil outside lockdown. Distinguish that from an
-- unreadable result or an API error before probing any units.
local function read(fn, ...)
	if not fn then return nil end
	local ok, value = pcall(fn, ...)
	if not ok then return nil end
	local v = readable(value)
	if type(value) == "nil" or v ~= nil then return v, true end
end

local function creature(unit)
	local guid = read(UnitGUID, unit)
	if type(guid) ~= "string" then return nil end
	local kind, _, _, _, _, id = strsplit("-", guid)
	if kind ~= "Creature" then return nil end
	return tonumber(id), guid
end

-- Wake an idle arrow for new evidence, including a window opening while
-- standing still. With no visible units there is no need to poll the map.
local function wake()
	NpcFloor.changed = true
end

local function talked(unit)
	local id = creature(unit)
	if id then
		talkId, talkAt = id, GetTime()
		wake()
	end
end

local function targeted(unit)
	wake()
	local id = creature(unit)
	if id then aimId, aimAt = id, GetTime() end
end

local function plate(unit)
	wake()
	local id = creature(unit)
	if not id then return end
	local now = GetTime()
	for i = 1, RING do
		if ringId[i] == id then
			ringAt[i] = now
			return
		end
	end
	head = head % RING + 1
	ringId[head], ringAt[head] = id, now
end

-- The NPC's spawns with a height as world points (flat: c, wx, wy, z, ...), false when it has none, nil while the
-- Codex is not loaded.
local function spawnsOf(id)
	local w = worlds[id]
	if w ~= nil then return w end
	local X, C = ns.Codex, ns.Compat
	if not (X and X.Npc and X.IsLoaded and X.IsLoaded() and C and C.MapToWorld) then return nil end
	local rec = X.Npc(id)
	w = false
	if rec and type(rec.spawns) == "table" then
		local list, n = {}, 0
		for _, s in ipairs(rec.spawns) do
			if type(s) == "table" and type(s.z) == "number" and s.map and s.x and s.y then
				local c, wx, wy = C.MapToWorld(s.map, s.x, s.y, s.f == "e" and "e" or nil)
				if c then
					list[n + 1], list[n + 2], list[n + 3], list[n + 4] = c, wx, wy, s.z
					n = n + 4
				end
			end
		end
		if n > 0 then
			list.unique = #rec.spawns == 1 and (rec.spawnCount or 1) == 1
			w = list
		end
	end
	if worldsN >= WORLD_KEEP then worlds, worldsN = {}, 0 end
	worlds[id], worldsN = w, worldsN + 1
	return w
end

-- The height of NPC id's spawn nearest (x, y) on c within reach yards, nil when none is or its spawns there stand
-- on more than one level.
local function levelOf(id, c, x, y, reach)
	local w = spawnsOf(id)
	if not w then return nil end
	local lo, hi, best, bestD = huge, -huge, nil, huge
	for i = 1, #w, 4 do
		if w[i] == c then
			local dx, dy = w[i + 1] - x, w[i + 2] - y
			local d = dx * dx + dy * dy
			if d <= reach * reach then
				local z = w[i + 3]
				if z < lo then lo = z end
				if z > hi then hi = z end
				if d < bestD then best, bestD = z, d end
			end
		end
	end
	if best == nil or hi - lo > LEVEL then return nil end
	return best
end

function NpcFloor.Near(c, x, y)
	if not (c and x and y) then return nil end
	local now = GetTime()
	if talkId and now - talkAt <= SECONDS then
		local z = levelOf(talkId, c, x, y, TALK)
		if z then return z end
	end
	if aimId and now - aimAt <= SECONDS then
		local z = levelOf(aimId, c, x, y, REACH)
		if z then return z end
	end
	local bestAt, bestZ = -huge, nil
	for i = 1, RING do
		local id, at = ringId[i], ringAt[i]
		if id and now - at <= SECONDS and at > bestAt then
			local z = levelOf(id, c, x, y, REACH)
			if z then bestAt, bestZ = at, z end
		end
	end
	return bestZ
end

function NpcFloor.Talked(c, x, y)
	if not (c and x and y and talkId) or GetTime() - talkAt > SECONDS then return nil end
	local z = levelOf(talkId, c, x, y, TALK)
	if z == nil then return nil end
	return z, talkAt
end

-- Only live tokens can supply a range. A sighting in the history above may
-- have left the screen, or the same token may now belong to another creature.
local plates, seen, excluded, moved = {}, {}, {}, {}
local loadTried
local function clear(t)
	for k in pairs(t) do t[k] = nil end
end

-- CheckInteractDistance index 3 is about 10 yd. Allow for reach (3 yd)
-- and position/range error (1.5 yd) on either side. Testing squared 3D
-- distance is equivalent to bounding dz by sqrt(radius^2 - horizontal^2).
local INNER, OUTER = (9.9 - 4.5)^2, (9.9 + 4.5)^2
local INNER_28, OUTER_28 = 23.5^2, 32.5^2
local closeCount, closeLow, closeHigh
local function band(unit, index, xy, z, levels, inner, outer)
	local near = read(CheckInteractDistance, unit, index)
	if near == 1 then near = true end
	if type(near) ~= "boolean" then return end
	for i = 1, #levels do
		local d = xy + (levels[i] - z)^2
		if (near and d > outer) or (not near and d < inner) then excluded[i] = true end
	end
	return near
end

local function observe(unit, c, x, y, levels)
	local id, guid = creature(unit)
	if not id or seen[guid] then return end
	if read(UnitIsVisible, unit) ~= true or read(UnitIsFriend, "player", unit) ~= true then return end
	NpcFloor.live = true
	if read(UnitAffectingCombat, unit) ~= false then return end
	local speed = read(GetUnitSpeed, unit)
	-- A patrol stopping briefly can still be away from its recorded spawn.
	if type(speed) == "number" and speed > 0 then moved[guid] = GetTime() end
	if speed ~= 0 or moved[guid] then return end
	seen[guid] = true
	local X = ns.Codex
	if not X.IsLoaded() and X.Load and not loadTried then
		loadTried = true
		X.Load()
	end
	local w = spawnsOf(id)
	if not w or not w.unique or w[1] ~= c then return end
	local xy = (w[2] - x)^2 + (w[3] - y)^2
	if xy > OUTER_28 then return end
	if xy <= OUTER and band(unit, 3, xy, w[4], levels, INNER, OUTER) then
		closeCount = closeCount + 1
		closeLow, closeHigh = math.min(closeLow, w[4]), math.max(closeHigh, w[4])
	end
	-- Skip Follow if all floors are inside even its conservative inner radius.
	for i = 1, #levels do
		if xy + (levels[i] - w[4])^2 >= INNER_28 then
			band(unit, 4, xy, w[4], levels, INNER_28, OUTER_28)
			break
		end
	end
end

-- Intersect all readings against the original surfaces. An empty intersection
-- invalidates the whole scan, independent of the order the plates arrived in.
function NpcFloor.NarrowFloors(c, x, y, levels)
	if not CheckInteractDistance or not (ns.Codex and ns.Codex.IsLoaded and ns.Codex.Npc)
		or read(IsFalling) ~= false or read(UnitAffectingCombat, "player") ~= false then return nil end
	if InCombatLockdown then
		local locked, ok = read(InCombatLockdown)
		if not ok or locked then return nil end
	end
	NpcFloor.live = nil
	clear(seen)
	clear(excluded)
	closeCount, closeLow, closeHigh = 0, huge, -huge
	local now = GetTime()
	for guid, at in pairs(moved) do
		if now - at > SECONDS then moved[guid] = nil end
	end
	observe("target", c, x, y, levels)
	observe("mouseover", c, x, y, levels)
	for unit in pairs(plates) do observe(unit, c, x, y, levels) end
	-- Two nearby NPCs on the same deck can rank close survivors without
	-- certifying a floor. A single sighting never breaks a tie.
	local hint
	if closeCount >= 2 and closeHigh - closeLow <= 1 then hint = (closeLow + closeHigh) / 2 end
	if not next(excluded) then return nil, hint end
	local result = {}
	for i = 1, #levels do
		if not excluded[i] then result[#result+1] = levels[i] end
	end
	if #result > 0 then return result, hint end
end

function NpcFloor.Range(c, x, y, levels)
	local kept = NpcFloor.NarrowFloors(c, x, y, levels)
	if kept and #kept == 1 then return kept[1] end
end

-- Forget every sighting (a loading screen: the NPCs seen are elsewhere now).
function NpcFloor.Clear()
	clear(plates)
	clear(moved)
	loadTried, NpcFloor.changed, NpcFloor.live = nil, nil, nil
	talkId, talkAt, aimId, aimAt = nil, -huge, nil, -huge
	for i = 1, RING do ringId[i], ringAt[i] = nil, nil end
	head = 0
end

ns.RegisterEvent("PLAYER_REGEN_ENABLED", wake)
ns.RegisterEvent("PLAYER_TARGET_CHANGED", function() targeted("target") end)
ns.RegisterEvent("UPDATE_MOUSEOVER_UNIT", function() plate("mouseover") end)
ns.RegisterEvent("NAME_PLATE_UNIT_ADDED", function(_, unit)
	local u = readable(unit)
	if type(u) == "string" then
		plates[u] = true
		plate(u)
	end
end)
ns.RegisterEvent("NAME_PLATE_UNIT_REMOVED", function(_, unit)
	local u = readable(unit)
	if type(u) == "string" then
		plates[u] = nil
		wake()
	end
end)
ns.RegisterEvent("PLAYER_ENTERING_WORLD", function() NpcFloor.Clear() end)
for _, event in ipairs({ "GOSSIP_SHOW", "QUEST_GREETING", "QUEST_DETAIL", "QUEST_PROGRESS", "QUEST_COMPLETE",
	"MERCHANT_SHOW", "TRAINER_SHOW", "TAXIMAP_OPENED", "BANKFRAME_OPENED", "CONFIRM_BINDER" }) do
	ns.RegisterEvent(event, function() talked("npc") end)
end
