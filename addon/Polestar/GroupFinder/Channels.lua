-- Polestar Group Finder: which channels carry our messages, and sending
-- on them.
--
-- Searches go on CHANNEL only: a hidden per-zone channel rotated daily by
-- server UTC day (PSZ<zone><tag>, with automatic fallback slots 2..8 if a
-- slot is ever passworded, banned, moderated, or disabled by the server).
-- Splitting by zone keeps traffic scoped to players actually questing in the
-- same area, avoids single mega-channel caps, and prevents one bad actor from
-- locking out the whole realm. WHISPER carries the answers and the updates to
-- the players found. No SAY or YELL (Forever's client refuses addon messages
-- there) and no GUILD (the finder talks to the players who run it, wherever
-- their guild). Channels.status says what the channel did: "ok" (our message
-- came back), "sent" (the client took it, no echo yet), "fail" (refused, with
-- the code) or "skip" (not joined yet). Nothing is sent to test them unless
-- the player asks (Channels.Test: the Test button, /polestar finder test);
-- the first search tells too.

local ns = select(2, ...).GroupFinder.Private
local L = ns.L
local Throttle = ns.Throttle
local Protocol = ns.Protocol

local Channels = {}
ns.Channels = Channels

local LEGACY_NAME = "PSGroupFinder"
local PREFIX = "PSZ"
local MAX_SLOTS = 8
local BAD_TTL = 1800       -- seconds before retrying a slot that failed or was restricted
local MAX_TEST_HOPS = 1    -- automatic slot hop during /polestar finder test on silent drop
local ZONE_DWELL = 4       -- seconds in a new zone before switching channels (avoids taxi/border churn)
local PROBE_WAIT = 4       -- seconds to wait for a probe's echo
local JOIN_DELAY = 6       -- seconds after login before joining (keeps /1, /2 for the game's)
local LOGIN_POLL = 2       -- seconds between checks for default zone channels on heavy logins
local MAX_LOGIN_WAIT = 30  -- cap on waiting for default channels (in case the player left them all)
local REPAIR_COOLDOWN = 30 -- seconds between automatic leave/rejoin repairs (InvalidChannel, a greyed-out channel)
local LEAVE_POLL = 0.5     -- a repair checks this often whether the game has dropped the channel (leaving takes a moment)
local LEAVE_WAIT = 5       -- and gives up after this long: the game keeps the channel (disabled, #6576)
local MAX_WHISPERS = 8     -- players told by whisper when a search changes
local MAX_CHANNELS = 10    -- joined-channel cap when the client doesn't say (Forever's says 20)
local SAID_EVERY = 10      -- seconds: the same notice (about the same player) is said once

-- Capital cities: stay out of channels while idle here so AFK city players
-- never sit in a channel; join on demand when the panel opens or a search runs.
local CAPITALS = {
	[1453] = true, -- Stormwind
	[1454] = true, -- Orgrimmar
	[1455] = true, -- Ironforge
	[1456] = true, -- Thunder Bluff
	[1457] = true, -- Darnassus
	[1458] = true, -- Undercity
}

local ZONE_TYPE = Enum and Enum.UIMapType and Enum.UIMapType.Zone or 3
local SUBMAP_TYPES = { [4] = true, [5] = true, [6] = true } -- Dungeon, Micro, Orphan
local B36 = "0123456789abcdefghijklmnopqrstuvwxyz"

Channels.LEGACY_NAME = LEGACY_NAME
Channels.MAX_SLOTS = MAX_SLOTS
Channels.ORDER = { "CHANNEL" }
Channels.status = {} -- chatType -> { state, code, at }

local prefixReady = false
local waitingLogin, loginDeadline, loginToken = false, 0, 0
local zoneToken = 0
local lastRepair = -math.huge
-- All fallback slots for this zone+day are unavailable (locked): said once,
-- cleared when a channel works or the zone/day moves on.
local locked = false
local lockSaid = -math.huge
local badSlots = {} -- lower(channelName) -> expireTime

---------------------------------------------------------------------------
-- Per-zone, daily-rotating channel names and fallback ladder
---------------------------------------------------------------------------

local function hashTag(zone, day)
	local h = (day * 2654435 + zone * 40503 + 1013904223) % 46656
	local c3 = h % 36; h = math.floor(h / 36)
	local c2 = h % 36; h = math.floor(h / 36)
	local c1 = h % 36
	return B36:sub(c1 + 1, c1 + 1) .. B36:sub(c2 + 1, c2 + 1) .. B36:sub(c3 + 1, c3 + 1)
end

local function currentDay()
	local sec = (GetServerTime and GetServerTime()) or (os and os.time and os.time()) or 0
	if type(sec) ~= "number" or sec < 0 then sec = 0 end
	return math.floor(sec / 86400)
end

-- Walk cave/micro sub-maps up to their parent Zone uiMapID so players inside
-- and outside a cave in the same zone share one channel.
local function currentZone()
	local map = ns.Quests and ns.Quests.Position and ns.Quests.Position() or nil
	if type(map) ~= "number" or map <= 0 then return 0 end
	if C_Map and C_Map.GetMapInfo then
		local cur = map
		for _ = 1, 6 do
			local ok, info = pcall(C_Map.GetMapInfo, cur)
			if not ok or type(info) ~= "table" then break end
			if info.mapType == ZONE_TYPE then return cur end
			if not SUBMAP_TYPES[info.mapType] or not info.parentMapID or info.parentMapID == 0 or info.parentMapID == cur then break end
			cur = info.parentMapID
		end
	end
	return map
end

function Channels.NameFor(zone, day, slot)
	zone = tonumber(zone) or 0
	day = tonumber(day) or 0
	slot = tonumber(slot) or 1
	local base = PREFIX .. tostring(zone) .. hashTag(zone, day)
	return slot <= 1 and base or (base .. tostring(slot))
end

local function stripChannelPrefix(s)
	if type(s) ~= "string" then return nil end
	return s:match("^%d+%.%s*(.+)$") or s
end

function Channels.IsFinderChannel(name)
	local clean = stripChannelPrefix(name)
	if not clean then return false end
	local low = clean:lower()
	if low == LEGACY_NAME:lower() then return true end
	return low:match("^psz%d+[0-9a-z][0-9a-z][0-9a-z]%d?$") ~= nil
end

local function isLegacyName(name)
	local clean = stripChannelPrefix(name)
	return clean ~= nil and clean:lower() == LEGACY_NAME:lower()
end

local function isBad(name)
	if type(name) ~= "string" then return false end
	local key = name:lower()
	local untilAt = badSlots[key]
	if not untilAt then return false end
	if ns.Now() >= untilAt then
		badSlots[key] = nil
		return false
	end
	return true
end

local function markBad(name)
	if type(name) ~= "string" or isLegacyName(name) then return end
	badSlots[name:lower()] = ns.Now() + BAD_TTL
end

local function pickSlot(zone, day)
	for slot = 1, MAX_SLOTS do
		local name = Channels.NameFor(zone, day, slot)
		if not isBad(name) then return name, slot end
	end
	return nil, nil
end

Channels.NAME = Channels.NameFor(0, currentDay(), 1)

local function syncTargetName()
	local z, d = currentZone(), currentDay()
	local name = pickSlot(z, d)
	if name then
		if Channels.NAME ~= name then locked = false end
		Channels.NAME = name
		return name
	end
	Channels.NAME = Channels.NameFor(z, d, 1)
	return nil
end

function Channels.Zone() return currentZone() end
function Channels.Day() return currentDay() end

local function inCapital()
	return CAPITALS[currentZone()] == true
end

local function passiveAllowed()
	if ns.InInstance and ns.InInstance() then return false end
	if ns.OnTaxi and ns.OnTaxi() then return false end
	if inCapital() then return false end
	return true
end

-- Idle on purpose (capital city, instance, or flight path with no active search
-- and panel closed): not a broken channel.
function Channels.IsIdle()
	if not ns.Get("enabled") then return true end
	if ns.InInstance and ns.InInstance() then return true end
	if ns.OnTaxi and ns.OnTaxi() then return true end
	if inCapital() and not (ns.Session and ns.Session.Active()) and not (ns.UI and ns.UI.IsShown and ns.UI.IsShown()) then
		return true
	end
	return false
end

function Channels.SetStatus(chatType, state, code)
	local old = Channels.status[chatType]
	-- An echo is proof: a later "sent" does not take it back.
	if old and old.state == "ok" and state == "sent" then return end
	if chatType == "CHANNEL" and state == "ok" then locked = false end
	Channels.status[chatType] = { state = state, code = code, at = ns.Now() }
	ns.Fire("CHANNELS")
end

function Channels.RegisterPrefix()
	if prefixReady or not (C_ChatInfo and C_ChatInfo.RegisterAddonMessagePrefix) then return end
	prefixReady = pcall(C_ChatInfo.RegisterAddonMessagePrefix, Protocol.PREFIX)
end

---------------------------------------------------------------------------
-- Channel inspection
---------------------------------------------------------------------------

-- Scan GetChannelList() triples (id, name, disabled) for `targetName`:
-- total count (excluding active non-disabled finder channels we can leave),
-- whether any non-finder channel is already joined, and target's id + disabled.
local function scanChannels(targetName, ...)
	local wantLow = type(targetName) == "string" and targetName:lower() or nil
	local n, nonFinderCount, other, ourId, ourDisabled = select("#", ...), 0, false, nil, false
	local i = 1
	while i <= n - 1 do
		local id, name, disabled = select(i, ...)
		if type(id) == "number" and type(name) == "string" then
			local isDis = disabled == true
			local isFinder = Channels.IsFinderChannel(name)
			if wantLow and name:lower() == wantLow then
				ourId, ourDisabled = id, isDis
			end
			if not isFinder then
				other = true
				nonFinderCount = nonFinderCount + 1
			elseif isDis and (not wantLow or name:lower() ~= wantLow) then
				-- A stuck disabled ghost channel (e.g. legacy PSGroupFinder) still takes a slot.
				nonFinderCount = nonFinderCount + 1
			end
			i = i + 3
		else
			i = i + 1
		end
	end
	return nonFinderCount, other, ourId, ourDisabled
end

local function rawChannelId(targetName)
	targetName = targetName or Channels.NAME
	if GetChannelName then
		local id = ns.Readable(GetChannelName(targetName))
		if type(id) == "number" and id > 0 then return id end
	end
	if GetChannelList then
		local _, _, ourId = scanChannels(targetName, GetChannelList())
		if ourId and ourId > 0 then return ourId end
	end
	return nil
end

function Channels.IsDisabled(targetName)
	targetName = targetName or Channels.NAME
	if not GetChannelList then return false end
	local _, _, ourId, disabled = scanChannels(targetName, GetChannelList())
	return ourId ~= nil and disabled == true
end

function Channels.ChannelId(targetName)
	targetName = targetName or Channels.NAME
	if Channels.IsDisabled(targetName) then return nil end
	if not GetChannelName then return nil end
	local id = ns.Readable(GetChannelName(targetName))
	return (type(id) == "number" and id > 0) and id or nil
end

local function hasOtherChannel()
	if not GetChannelList then return true end
	local _, other = scanChannels(Channels.NAME, GetChannelList())
	return other
end

-- Forever's client: Constants.ChatFrameConstants.MaxChatChannels (20); MAX_WOW_CHAT_CHANNELS is its
-- deprecated alias.
local function channelLimit()
	local c = Constants and Constants.ChatFrameConstants and Constants.ChatFrameConstants.MaxChatChannels
	if type(c) == "number" and c > 0 then return c end
	return (type(MAX_WOW_CHAT_CHANNELS) == "number" and MAX_WOW_CHAT_CHANNELS > 0) and MAX_WOW_CHAT_CHANNELS or MAX_CHANNELS
end

-- Every chat slot is taken by another channel (or an un-leavable disabled channel).
local function full()
	if not GetChannelList then return false end
	local count = scanChannels(Channels.NAME, GetChannelList())
	return count >= channelLimit()
end

local function sayFull()
	local limit = channelLimit()
	Channels.SetStatus("CHANNEL", "skip", L["all %d chat channels are full"]:format(limit))
	ns.Print(L["The group finder could not join its channel %s: all %d chat channels are full. Leave one custom channel, then try Find a group or Test again."], Channels.NAME, limit)
end

local function hideChannel(name)
	name = name or Channels.NAME
	if not ChatFrame_RemoveChannel then return end
	for i = 1, (NUM_CHAT_WINDOWS or 10) do
		local f = _G["ChatFrame" .. i]
		if f then pcall(ChatFrame_RemoveChannel, f, name) end
	end
end

-- Leaves any active (non-disabled) finder channels other than `keepName`,
-- including a non-disabled legacy PSGroupFinder. Never fights a stuck
-- disabled legacy channel.
local function leaveOtherFinderChannels(keepName)
	if not (LeaveChannelByName and GetChannelList) then return end
	local keepLow = type(keepName) == "string" and keepName:lower() or nil
	local list = { GetChannelList() }
	local i = 1
	while i <= #list - 1 do
		local id, name, disabled = list[i], list[i + 1], list[i + 2]
		if type(id) == "number" and type(name) == "string" then
			if Channels.IsFinderChannel(name) and name:lower() ~= keepLow and disabled ~= true then
				pcall(LeaveChannelByName, name)
			end
			i = i + 3
		else
			i = i + 1
		end
	end
end

local pending = {} -- explicit Find and Test requests waiting for channel membership
local joining, loginJoin

local function resumeRequests()
	local actions = pending
	pending = {}
	for _, action in pairs(actions) do action() end
end

function Channels.Locked() return locked end
function Channels.Joining() return joining ~= nil or loginJoin ~= nil end

-- True when the panel should show its channel warning: a real failure, lock,
-- or full channel list (not while waiting to join or idle in a capital/instance).
function Channels.Broken()
	if not ns.Get("enabled") or Channels.IsIdle() then return false end
	if locked or full() then return true end
	local s = Channels.status.CHANNEL
	if s and s.state == "fail" then return true end
	if Channels.ChannelId() then return false end
	return not Channels.Joining()
end

-- Says the channel is locked, once per SAID_EVERY (the lock and the click that ran into it).
function Channels.SayLocked()
	local now = ns.Now()
	if now - lockSaid < SAID_EVERY then return end
	lockSaid = now
	ns.Print(L["The game does not allow the group finder's channel %s for this character, so searches can't go out. Polestar can't lift this; whisper replies still work."], Channels.NAME)
end

local function lock()
	Channels.SetStatus("CHANNEL", "fail", "NotAllowed")
	if locked then return end
	locked = true
	Channels.SayLocked()
end

-- Marks `badName` unavailable for BAD_TTL, leaves it, and advances to the
-- next available fallback slot for the current zone+day. Returns true when a
-- fallback slot is being tried; false when all MAX_SLOTS are exhausted.
local function stepToNextSlot(badName, reason)
	if type(badName) ~= "string" or isLegacyName(badName) then return false end
	if full() then
		sayFull()
		resumeRequests()
		return false
	end
	markBad(badName)
	joining = nil
	if LeaveChannelByName and rawChannelId(badName) and not Channels.IsDisabled(badName) then
		pcall(LeaveChannelByName, badName)
	end
	local z, d = currentZone(), currentDay()
	local nextName = pickSlot(z, d)
	if nextName then
		locked = false
		Channels.NAME = nextName
		Channels.status.CHANNEL = nil
		ns.Debug("Finder channel %s unavailable (%s); switching to %s.", badName, tostring(reason), nextName)
		Channels.Join(true)
		return true
	end
	lock()
	resumeRequests()
	return false
end

-- Leaves `targetName`, waits until the game has dropped it (leaving is not
-- instant), then joins again. If the game keeps it disabled (#6576), abandons
-- that slot and steps automatically to the next fallback slot.
local function rejoin(targetName)
	targetName = targetName or Channels.NAME
	local attempt, waited = {}, 0
	joining = attempt
	if LeaveChannelByName then pcall(LeaveChannelByName, targetName) end
	local function check()
		if joining ~= attempt then return end
		if not ns.Get("enabled") then joining = nil return end
		if not rawChannelId(targetName) then
			joining = nil
			Channels.Join(true)
		elseif waited >= LEAVE_WAIT then
			joining = nil
			stepToNextSlot(targetName, "disabled")
		else
			waited = waited + LEAVE_POLL
			ns.After(LEAVE_POLL, check)
		end
	end
	ns.After(LEAVE_POLL, check)
end

-- Joins the current zone+day channel (and leaves any stale finder channel).
-- `force`: true for explicit user actions (Search, Test, opening the panel),
-- bypassing the capital-city idle skip.
function Channels.Join(force)
	waitingLogin = false
	if not ns.Get("enabled") then return end
	if joining then return end
	if not force and not passiveAllowed() then
		if ns.InInstance and ns.InInstance() then
			leaveOtherFinderChannels(nil)
		elseif inCapital() and Channels.IsIdle() then
			leaveOtherFinderChannels(nil)
		end
		return
	end
	local target = syncTargetName()
	if not target then
		lock()
		resumeRequests()
		return
	end
	leaveOtherFinderChannels(target)
	if Channels.ChannelId(target) then
		locked = false
		hideChannel(target)
		resumeRequests()
		return
	end
	if Channels.IsDisabled(target) then
		local now = ns.Now()
		if now - lastRepair >= REPAIR_COOLDOWN then
			lastRepair = now
			rejoin(target)
		else
			stepToNextSlot(target, "disabled")
		end
		return
	end
	if full() then
		sayFull()
		resumeRequests()
		return
	end
	local join = JoinTemporaryChannel or JoinChannelByName
	if not join then resumeRequests() return end
	local attempt = {}
	joining = attempt
	pcall(join, target)
	if Channels.ChannelId(target) then
		joining = nil
		locked = false
		hideChannel(target)
		ns.Fire("CHANNELS")
		resumeRequests()
		return
	end
	ns.After(1, function() hideChannel(target) end)
	ns.After(3, function()
		if not ns.Get("enabled") then Channels.Leave() return end
		if joining ~= attempt then return end
		joining = nil
		if Channels.ChannelId(target) then
			locked = false
			hideChannel(target)
		elseif full() then
			sayFull()
		elseif Channels.IsDisabled(target) then
			stepToNextSlot(target, "disabled")
			return
		elseif not locked then
			ns.Print(L["The group finder could not join its channel %s. If a line above says why (a password, a ban), the finder can't search until that is lifted."], target)
		end
		resumeRequests()
	end)
end

-- Called when opening the panel: join on demand in a capital city so the
-- channel is ready before the player clicks Find a group.
function Channels.EnsureJoined()
	if not ns.Get("enabled") then return end
	if (ns.InInstance and ns.InInstance()) or (ns.OnTaxi and ns.OnTaxi()) then return end
	local target = syncTargetName()
	if not target or Channels.ChannelId(target) or full() then return end
	loginJoin = nil
	Channels.Join(true)
end

-- Retry membership only for an explicit action. A login join already scheduled
-- keeps its delay in questing zones so General and Trade still come first,
-- unless we are in a capital (where passive login join won't run).
function Channels.WaitForJoin(kind, action)
	local target = syncTargetName()
	if target and Channels.ChannelId(target) then return false end
	if full() then return false end
	pending[kind] = action
	if not loginJoin or inCapital() then
		loginJoin = nil
		Channels.Join(true)
	end
	return true
end

function Channels.CancelSearch()
	pending.search = nil
end

---------------------------------------------------------------------------
-- The channel's notices
---------------------------------------------------------------------------

-- Our own join, leave and change: only our traffic (ChatFilter.lua hides them).
Channels.ROUTINE = { YOU_JOINED = true, YOU_LEFT = true, YOU_CHANGED = true }

-- Notices indicating this specific channel slot is restricted/griefed: step
-- automatically to the next fallback slot instead of failing the finder.
local FAILOVER_NOTICE = {
	NOT_ALLOWED_IN_CHANNEL = true,
	WRONG_PASSWORD = true,
	BANNED = true,
	MUTED = true,
	PASSWORD_CHANGED = true,
}

local function findNoticeChannel(...)
	for i = 1, select("#", ...) do
		local v = select(i, ...)
		if type(v) == "string" and Channels.IsFinderChannel(v) then
			return stripChannelPrefix(v)
		end
	end
	return nil
end

-- True when a notice's arguments name any finder channel ("5. PSZ1434k7p",
-- "PSZ1434k7p", or legacy "PSGroupFinder").
function Channels.Names(...)
	return findNoticeChannel(...) ~= nil
end

local NOTICE = {
	WRONG_PASSWORD = L["it has a password: the finder can't join it"],
	PASSWORD_CHANGED = L["a password was set on it"],
	BANNED = L["you are banned from it: the finder can't search there"],
	PLAYER_BANNED = L["a player was banned"],
	PLAYER_KICKED = L["a player was kicked"],
	OWNER_CHANGED = L["it has a new owner"],
	CHANNELS_FULL = L["all %d chat channels are full"],
}
local said = {}

local function isSelf(name)
	if type(name) ~= "string" or name == "" or not UnitName then return false end
	local me = ns.Readable(UnitName("player"))
	return type(me) == "string" and ns.NameKey(name) == ns.NameKey(me)
end

-- Every other notice about the channel (a password, a ban, a kick, a new
-- owner): on a slot-blocking notice for our active channel, step automatically
-- to the next fallback slot so a troll cannot lock everyone out.
function Channels.OnNotice(event, kind, who, ...)
	if not ns.Get("enabled") or type(kind) ~= "string" then return end
	local chan = findNoticeChannel(who, ...)
	if Channels.ROUTINE[kind] then
		-- A heavy login just finished joining a default zone channel (General/Trade):
		-- if our login join was waiting so we don't steal /1, join shortly after (#6447).
		-- Forever's client says YOU_CHANGED for a join.
		local joined = kind == "YOU_JOINED" or kind == "YOU_CHANGED"
		if waitingLogin and joined and not chan then
			waitingLogin = false
			loginToken = loginToken + 1
			local tok = loginToken
			ns.After(1, function()
				if tok == loginToken and ns.Get("enabled") then
					loginJoin = nil
					Channels.Join(false)
				end
			end)
		elseif joined and chan and chan:lower() == Channels.NAME:lower() and Channels.ChannelId(Channels.NAME) then
			locked = false
			hideChannel(Channels.NAME)
			if next(pending) then resumeRequests() end
		end
		return
	end
	if not chan then return end
	-- Ignore stray notices from a stuck legacy PSGroupFinder channel.
	if isLegacyName(chan) then return end
	local isCurrent = chan:lower() == Channels.NAME:lower()
	if isCurrent and (FAILOVER_NOTICE[kind] or (event == "CHAT_MSG_CHANNEL_NOTICE_USER" and kind == "PLAYER_KICKED" and isSelf(who))) then
		stepToNextSlot(Channels.NAME, kind)
		return
	end
	if kind == "CHANNELS_FULL" then
		sayFull()
		return
	end
	local player = event == "CHAT_MSG_CHANNEL_NOTICE_USER" and type(who) == "string" and who ~= "" and who or nil
	local key, now = kind .. "|" .. (player or ""), ns.Now()
	if said[key] and now - said[key] < SAID_EVERY then return end
	said[key] = now
	local what = NOTICE[kind] or kind:lower():gsub("_", " ")
	if player then what = what .. " (" .. player .. ")" end
	ns.Print(L["The group finder's channel %s: %s."], chan, what)
end
ns.RegisterEvent("CHAT_MSG_CHANNEL_NOTICE", Channels.OnNotice)
ns.RegisterEvent("CHAT_MSG_CHANNEL_NOTICE_USER", Channels.OnNotice)

function Channels.Leave()
	if rawChannelId(Channels.NAME) and LeaveChannelByName then
		pcall(LeaveChannelByName, Channels.NAME)
	end
	leaveOtherFinderChannels(nil)
end

-- Leave and rejoin once when the server reports InvalidChannel; if still
-- failing within cooldown, advance to the next fallback slot.
local function repairInvalidChannel()
	if not ns.Get("enabled") or joining then return end
	local now = ns.Now()
	if now - lastRepair >= REPAIR_COOLDOWN then
		lastRepair = now
		rejoin(Channels.NAME)
	else
		stepToNextSlot(Channels.NAME, "InvalidChannel")
	end
end

---------------------------------------------------------------------------
-- Sending
---------------------------------------------------------------------------

-- The target argument for a chat type, or nil plus why it cannot be used.
local function targetFor(chatType)
	if chatType == "CHANNEL" then
		syncTargetName()
		local id = Channels.ChannelId(Channels.NAME)
		if not id then
			if locked then return nil, L["the game does not allow it"] end
			if full() then return nil, L["all %d chat channels are full"]:format(channelLimit()) end
			return nil, L["channel not joined"]
		end
		return id
	end
	return false
end

local function trySend(chatType, text)
	local target, why = targetFor(chatType)
	if target == nil then
		Channels.SetStatus(chatType, "skip", why)
		return false
	end
	local ok, code = Throttle.SendNow(Protocol.PREFIX, text, chatType, target or nil)
	local name = ok and "ok" or Throttle.ResultName(code)
	if ok then
		Channels.SetStatus(chatType, "sent")
	else
		Channels.SetStatus(chatType, "fail", name)
		if chatType == "CHANNEL" and name == "InvalidChannel" then repairInvalidChannel() end
	end
	ns.Debug("-> %s on %s (%s): %s", text:sub(1, 1), chatType, Channels.NAME, name)
	return ok
end

-- The channel searches go out on, unless the client refused it.
function Channels.Best()
	local s = Channels.status.CHANNEL
	if not Channels.ChannelId(Channels.NAME) or (s and s.state == "fail") then return nil end
	return "CHANNEL"
end

-- A search, on the finder's channel. Returns the chat
-- types it went out on (empty when it could not).
function Channels.SendPublic(text)
	Channels.RegisterPrefix()
	return trySend("CHANNEL", text) and { "CHANNEL" } or {}
end

-- An update of your own search (a quest left it, or it ended): on the
-- channel, and by whisper to each player found. `whispered`: the text for
-- the players found (our position goes only to them), else `text`.
function Channels.SendQuiet(text, whispered)
	Channels.RegisterPrefix()
	local sent = trySend("CHANNEL", text)
	local names = ns.Matcher.Names()
	for i = 1, math.min(#names, MAX_WHISPERS) do
		Channels.Whisper(whispered or text, names[i])
		sent = true
	end
	return sent
end

-- Through the queue: answers, group requests, updates.
function Channels.Whisper(text, name)
	Channels.RegisterPrefix()
	ns.Debug("-> %s whispered to %s", text:sub(1, 1), name)
	if ns.ChatFilter then ns.ChatFilter.NoteWhisper(name) end
	return Throttle.Send(Protocol.PREFIX, text, "WHISPER", name)
end

---------------------------------------------------------------------------
-- Channel test
---------------------------------------------------------------------------

-- Only when the player asks: the Test button or /polestar finder test.
-- If a probe sends cleanly yet never echoes back (e.g. a silently moderated
-- channel), automatically hops to the next fallback slot and re-probes.
local probing = false
function Channels.Test(afterJoin, hops)
	hops = hops or 0
	if probing then return end
	if not ns.Get("enabled") then ns.Print(L["The group finder is off. Turn it on in its panel or in Polestar's settings."]) return end
	if not afterJoin and Channels.WaitForJoin("test", function() Channels.Test(true, hops) end) then return end
	Channels.RegisterPrefix()
	probing = true
	local text = Protocol.Probe(string.format("%x", math.random(0, 0xfffff)))
	if hops == 0 then ns.Print(L["Testing the channels, results in %d s..."], PROBE_WAIT) end
	for _, ct in ipairs(Channels.ORDER) do
		local s = Channels.status[ct]
		if s and s.state == "ok" then s.state = "sent" end -- prove it again
		trySend(ct, text)
	end
	ns.After(PROBE_WAIT, function()
		probing = false
		local s = Channels.status.CHANNEL
		if s and s.state == "sent" and hops < MAX_TEST_HOPS and not locked then
			local prev = Channels.NAME
			if stepToNextSlot(prev, "no echo") then
				if not Channels.WaitForJoin("test", function() Channels.Test(true, hops + 1) end) then
					Channels.Test(true, hops + 1)
				end
				return
			end
		end
		Channels.Report(true)
	end)
end

-- `verbose`: one chat line per channel and the one in use; otherwise only in
-- debug mode. The panel shows the colours either way.
function Channels.Report(verbose)
	local say = verbose and ns.Print or ns.Debug
	local any = false
	for _, ct in ipairs(Channels.ORDER) do
		local s = Channels.status[ct]
		if s then
			if s.state == "ok" then any = true end
			if s.state == "ok" then say(L["%s: works (message came back)."], ct)
			elseif s.state == "sent" then say(L["%s: accepted, no echo (unsure)."], ct)
			elseif s.state == "fail" then say(L["%s: refused (%s)."], ct, tostring(s.code))
			else say(L["%s: not available (%s)."], ct, tostring(s.code)) end
		end
	end
	local best = Channels.Best()
	if best then
		say(L["Search channel in use: %s."], best)
		ns.Debug("Active zone channel: %s", Channels.NAME)
	elseif not any then
		say(L["No channel answered. Only whisper replies will work."])
	end
	ns.Fire("CHANNELS")
end

---------------------------------------------------------------------------
-- Login and zone transitions
---------------------------------------------------------------------------

local function tryLoginJoin(tok)
	if tok ~= loginToken or not ns.Get("enabled") then return end
	if Channels.ChannelId() or hasOtherChannel() or ns.Now() >= loginDeadline then
		waitingLogin = false
		loginJoin = nil
		Channels.Join(false)
		return
	end
	waitingLogin = true
	ns.After(LOGIN_POLL, function() tryLoginJoin(tok) end)
end

local function scheduleZoneSync()
	if not ns.Get("enabled") or loginJoin then return end
	zoneToken = zoneToken + 1
	local tok = zoneToken
	ns.After(ZONE_DWELL, function()
		if tok ~= zoneToken or not ns.Get("enabled") or loginJoin then return end
		if ns.OnTaxi and ns.OnTaxi() then return end
		if ns.InInstance and ns.InInstance() then
			leaveOtherFinderChannels(nil)
			ns.Fire("CHANNELS")
			return
		end
		local activeSearch = ns.Session and ns.Session.Active()
		local panelOpen = ns.UI and ns.UI.IsShown and ns.UI.IsShown()
		if inCapital() and not activeSearch and not panelOpen then
			leaveOtherFinderChannels(nil)
			ns.Fire("CHANNELS")
			return
		end
		local target = syncTargetName()
		if target and not Channels.ChannelId(target) then
			Channels.Join(activeSearch or panelOpen)
		end
	end)
end

ns.RegisterEvent("ZONE_CHANGED_NEW_AREA", scheduleZoneSync)
ns.RegisterEvent("PLAYER_ENTERING_WORLD", scheduleZoneSync)
ns.RegisterEvent("PLAYER_CONTROL_GAINED", scheduleZoneSync)

-- Tests.
function Channels.ResetForTest()
	wipe(badSlots)
	locked = false
	lockSaid = -math.huge
	lastRepair = -math.huge
	joining = nil
	probing = false
end

ns.On("ENABLED", function(on)
	loginToken = loginToken + 1
	zoneToken = zoneToken + 1
	waitingLogin = false
	if on then
		Channels.RegisterPrefix()
		syncTargetName()
		local tok = loginToken
		local scheduled = {}
		loginJoin = scheduled
		loginDeadline = ns.Now() + MAX_LOGIN_WAIT
		ns.After(JOIN_DELAY, function()
			if loginJoin == scheduled then tryLoginJoin(tok) end
		end)
	else
		loginJoin, joining, pending, locked, probing = nil, nil, {}, false, false
		Channels.Leave()
		wipe(Channels.status)
		ns.Fire("CHANNELS")
	end
end)
