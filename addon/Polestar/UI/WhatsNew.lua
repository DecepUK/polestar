-- What's new: a window in the welcome's look (UI/Welcome.lua's building
-- blocks), 600 wide and centred, that tells a player who updated what the
-- release changed for them. One page: a compact night hero (the band, the
-- haze, the Dipper and the emblem on the right) with "What's new in
-- Polestar <version>" in Hero; the release's notes under hairlines, each a
-- glyph, a heading and its line, in a list that scrolls once it would make
-- the window taller than MAX_H; a footer with "Full notes: polestar.guide"
-- (text only) on the left, "Open the guide list" and "Got it" on the right.
--
-- NOTES holds the releases' notes, newest first: a release with something to
-- tell adds an entry, and the window shows the newest.
--
-- Per account: PolestarDB.whatsNewSeen, the version of the notes last shown.
-- The notes are about the addon, not one character, so a player with alts
-- reads them once. A fresh install (ns.IsNewAccount) gets Install, and
-- the newest notes are marked seen without showing; an account from before
-- this window (no flag) has updated, so its notes are due. At login they
-- open while the flag differs from the newest notes' version; opening sets
-- it, so a /reload or a logout with it still up does not bring it back.
--
-- It opens a few seconds after login, never in combat, during a cinematic,
-- in an instance or battleground, over the route choice, or while the
-- welcome is up or due: it waits for each to end (WELCOME_CLOSED,
-- PLAYER_REGEN_ENABLED, CINEMATIC_STOP, PLAYER_ENTERING_WORLD, the route
-- choice's close). /polestar whatsnew (SHOW_WHATSNEW) and About open it
-- again at any time out of combat.

local ADDON, ns = ...
local UI, Theme, W, Anim = ns.UI, ns.Theme, ns.Widgets, ns.Anim
local L = ns.L
local floor, max, min = math.floor, math.max, math.min

local WN = {}
UI.WhatsNew = WN

local function cmd(text)
	return "|c" .. Theme.Hex("text") .. text .. "|r"
end

-- A zone by its map ID in the client's language (Forever's new zones have
-- no name of Polestar's own to translate).
local function zone(id, english)
	return ns.Compat.GetMapName(id) or english
end

-- The releases' notes, newest first. Each note: its glyph and colour, its
-- heading and its line (a function, so the commands it names take the
-- theme's colours when shown), and the setting it is about when it has one
-- (`setting`, a settings key: the note opens the settings on it).
local NOTES = {
	{
		version = "0.5.1",
		interactive = true,
		notes = {
			{ glyph = "dart", color = "accent", head = L["3D walking routes"], text = function()
				return L["The arrow follows caves under hills, leads you through doors and finds a way back up after a drop."]
			end },
			{ glyph = "icon-group", color = "accent", head = L["Group Finder"], setting = "groupFinder.enabled", text = function()
				return L["Each zone has its own channel. If one is blocked, Group Finder tries another."]
			end },
			{ glyph = "window", color = "accent", head = L["Compact mode"], text = function()
				return L["Tabs stay visible with one guide open. Drag anywhere on the window to move it."]
			end },
			{ glyph = "sliders", color = "accent", head = L["Super compact"], setting = "ui.minimal", text = function()
				return L["Turn on All objectives to see every goal you can work on now in one bar."]
			end },
			{ glyph = "bolt", color = "accent", head = L["Smoother play"], text = function()
				return L["Polestar does less work when you loot items, gain skill points or zoom the map."]
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Repeatable reputation quests reset each round. Report a guide problem with %s."]:format(cmd("/polestar report"))
			end },
		},
	},
	{
		version = "0.5.0",
		interactive = true,
		notes = {
			{ glyph = "guides", color = "accent", head = L["Rebuilt 1-60 leveling routes"], text = function()
				return L["Every Alliance and Horde 1-60 leveling guide rebuilt for smoother flow, safer mob levels, and cleaner pacing."]
			end },
			{ glyph = "sliders", color = "accent", head = L["Refreshed Settings & Guide Menu"], text = function()
				return L["Reorganised Settings tabs, sharper Guide Menu cards, and native floating tabs in WoW Forever, Blizzard, and Classic."]
			end },
			{ glyph = "window", color = "accent", head = L["Super compact window (alpha)"], setting = "ui.minimal", text = function()
				return L["One slim bar with your current goals and While you're here. Turn it on in Settings > Guide window > Layout."]
			end },
			{ glyph = "bolt", color = "accent", head = L["Faster, lighter, smaller"], text = function()
				return L["Lower pathfinder and menu overhead, faster skin switches, and a ~66 MB smaller install (Polestar Arcade is now optional)."]
			end },
			{ glyph = "icon-group", color = "accent", head = L["Quality-of-life upgrades"], setting = "groupFinder.enabled", text = function()
				return L["Group Finder works before escorts, a keybind opens Free mode > Your quests, and Tooltip toggles hide extras."]
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Routes, steps, trainers, flights and UI fixes. Found something off? Type %s."]:format(cmd("/polestar report"))
			end },
		},
	},
	{
		version = "0.4.5",
		notes = {
			{ glyph = "dart", color = "accent", head = L["Ground trail (beta)"], text = function()
				return L["Sparkles on the ground along the guide's walking route. Turn it on in Settings > Guiding > Ground trail, or type %s."]:format(cmd("/polestar trail"))
			end },
			{ glyph = "icon-group", color = "accent", head = L["Group Finder"], text = function()
				return L["Find players on your quests who run Polestar and group in a click. Off until you turn it on in Settings > Group Finder."]
			end },
			{ glyph = "icon-hearth", color = "accent", head = L["Getting there"], text = function()
				return L["More places reachable on foot; Hearthstone and class teleports where they save the walk; flights only where you've been."]
			end },
			{ glyph = "icon-freemode", color = "accent", head = L["Free mode, steadier"], text = function()
				return L["The quest you pick stays first, skips stay skipped, dungeon drops lead to the entrance, and level 60 works."]
			end },
			{ glyph = "icon-dungeon", color = "accent", head = L["Several dungeons, one trip"], text = function()
				return L["Tick more than one in the Dungeons window and Polestar picks up and hands in for all of them."]
			end },
			{ glyph = "check", color = "accent", head = L["End of a guide"], text = function()
				return L["The window says where you'll stand next and has a Start button for the next guide."]
			end },
			{ glyph = "eye", color = "accent", head = L["Your way"], setting = "ui.sounds", text = function()
				return L["Size buttons, text from 50 % to 150 %, a switch for every sound; right-click the XP bar to pick which quests count."]
			end },
			{ glyph = "icon-talk", color = "accent", head = L["Polestar in Turkish"], text = function()
				return L["Choose Türkçe in Settings > Setup > General > Language, or type %s, then %s."]:format(cmd("/polestar language trTR"), cmd("/reload"))
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Steps, floors, cave mouths, flights and hand-ins fixed. Found something off? Type %s."]:format(cmd("/polestar report"))
			end },
		},
	},
	{
		version = "0.4.4",
		notes = {
			{ glyph = "icon-craft", color = "accent", head = L["Profession guides rebuilt"], text = function()
				return L["21 guides, 7 of them pairs: simple steps, pick how to get each material, a shopping list, specialisations."]
			end },
			{ glyph = "prof-mining", color = "accent", head = L["Where to gather"], setting = "nav.gatherNodes", text = function()
				return L["Spawn points on your map and minimap; the arrow leads into areas safe at your level, or to the water's edge."]
			end },
			{ glyph = "icon-freemode", color = "accent", head = L["Free mode"], text = function()
				return L["Take any quests and Polestar orders them and leads you. Type %s; turn it off to go back to your guide."]:format(cmd("/polestar free"))
			end },
			{ glyph = "icon-dungeon", color = "accent", head = L["Dungeons, inside and out"], text = function()
				return L["Inside, a tracker shows what your quests need and which boss drops it; pick-up guides lead the work outside."]
			end },
			{ glyph = "icon-achieve", color = "accent", head = L["Dungeon Set 2"], text = function()
				return L["A Tier 0.5 guide for every class on both sides, in your class quests: what to buy, where each part drops."]
			end },
			{ glyph = "icon-hearth", color = "accent", head = L["Quicker ways there"], text = function()
				return L["The route takes your Hearthstone or class teleport, one click to cast; flight paths kept per character."]
			end },
			{ glyph = "bolt", color = "accent", head = L["Smoother play"], text = function()
				return L["Switching guide tabs takes about half the time; the minimap route line rests while you stand still."]
			end },
			{ glyph = "eye", color = "accent", head = L["Hide quest log notices"], setting = "guideWindow.questLogNotices", text = function()
				return L["Turn off the \"quests aren't part of your route\" line and the guide window's other quest log notices."]
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Steps, floors, cave mouths and flights fixed. Found something off? Type %s."]:format(cmd("/polestar report"))
			end },
		},
	},
	{
		version = "0.4.3",
		notes = {
			{ glyph = "dart", color = "accent", head = L["A smarter arrow"], text = function()
				return L["Walks that follow your own trail, boats and lifts it understands, flights it remembers, enemy towns it goes round."]
			end },
			{ glyph = "guides", color = "accent", head = L["Guides named for their zones"], text = function()
				return L["Titles name the zones you quest in, in walking order. Camping 101 is in for every start-zone profession."]
			end },
			{ glyph = "icon-group", color = "accent", head = L["Escorts are your choice"], text = function()
				return L["Do it or Skip it, with how long other players' runs take and how often they fail."]
			end },
			{ glyph = "window", color = "accent", head = L["Windows your way"], text = function()
				return L["Atlas or Standard layout; Settings and Guides have their own scale; switches for chat messages and the XP line."]
			end },
			{ glyph = "key", color = "accent", head = L["Attunements"], text = function()
				return L["Every attunement and key for your faction in the guide menu, with a progress bar and %s."]:format(L["Guide me"])
			end },
			{ glyph = "icon-talk", color = "accent", head = L["Polestar in your language"], text = function()
				return L["Settings > General > Language shows Polestar in another language than the game's."]
			end },
			{ glyph = "reload", color = "accent", head = L["Fewer folders"], text = function()
				return L["Quit the game fully and start it again: Polestar is 22 folders now, not 45."]
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Steps fixed in dozens of zones. Found something off? Type %s."]:format(cmd("/polestar report"))
			end },
		},
	},
	{
		version = "0.4.0",
		notes = {
			{ glyph = "icon-forever", color = "accent", head = L["Two new zones in your route"], text = function()
				return L["%s and %s are now part of the 1 to 60 route, for both factions."]:format(zone(2548, "Riverglades"), zone(2652, "Shen'dralas"))
			end },
			{ glyph = "guides", color = "accent", head = L["Safer, smoother routes"], text = function()
				return L["Every zone reviewed: less walking back, less grinding, fewer mobs well above your level."]
			end },
			{ glyph = "icon-dungeon", color = "accent", head = L["A dungeon instead of a grind"], text = function()
				return L["Grind steps suggest a dungeon that fits you now, with the game's own level ranges."]
			end },
			{ glyph = "icon-turnin", color = "accent", head = L["Finished quests stay found"], text = function()
				return L["Handed in where the route passes their NPC; when a guide ends, it says what carries on."]
			end },
			{ glyph = "sliders", color = "accent", head = L["A new settings window"], text = function()
				return L["Live previews, search that answers questions, Undo, and a short %s for new characters."]:format(L["Install"])
			end },
			{ glyph = "palette", color = "accent", head = L["New and rebuilt skins"], setting = "ui.skin", text = function()
				return L["Nine new skins; %s, %s, %s and %s rebuilt, arrow and all."]:format(L["WoW Forever"], L["Blizzard"], L["Classic"], L["Hearth"])
			end },
			{ glyph = "qol-target", color = "accent", head = L["A target list"], setting = "qol.targetRows", text = function()
				return L["The target button lists the step's mobs and what they drop; click one to target it."]
			end },
			{ glyph = "icon-repair", color = "accent", head = L["Small helpers"], setting = "behavior.whileHereVendors", text = function()
				return L["Sell and repair reminders before you leave town; compact mode now has tabs."]
			end },
			{ glyph = "icon-talk", color = "accent", head = L["Fully translated"], text = function()
				return L["In 9 languages, now with German and Latin American Spanish guides. Thanks, translators!"]
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Caves, cities, flights and more. Found something off? Type %s."]:format(cmd("/polestar report"))
			end },
		},
	},
	{
		version = "0.3.7",
		notes = {
			{ glyph = "dart", color = "accent", head = L["A steadier arrow"], text = function()
				return L["Keeps up on slopes and ledges, takes the faster flight, and no turning back after you land."]
			end },
			{ glyph = "bolt", color = "accent", head = L["Smoother indoors"], text = function()
				return L["No more stutter in the Undercity, buildings and caves; less work in the background."]
			end },
			{ glyph = "reload", color = "accent", head = L["Update notice"], setting = "update.card", text = function()
				return L["At login, a card says when a newer Polestar is out and how to update."]
			end },
			{ glyph = "icon-train", color = "accent", head = L["New spells"], setting = "qol.levelUpSpells", text = function()
				return L["A level-up card lists what to train; %s updates your bars."]:format(cmd(L["Upgrade"]))
			end },
			{ glyph = "icon-accept", color = "accent", head = L["Quest helpers"], setting = "qol.questLoot", text = function()
				return L["Loot that starts a quest glows on the quest item button; timed quests count down."]
			end },
			{ glyph = "emblem", color = "accent", head = L["Hide it all"], setting = "maps.minimapButton", text = function()
				return L["A click on the minimap button hides all of Polestar; another brings it back."]
			end },
			{ glyph = "menu", color = "accent", head = L["Browse all steps"], text = function()
				return L["Click the step number to see every step of the guide (thanks TTik3r and aalejandrofer)."]
			end },
			{ glyph = "icon-craft", color = "accent", head = L["Profession guides"], text = function()
				return L["Rebuilt on Forever's trainers, and they start where your skill is."]
			end },
			{ glyph = "icon-talk", color = "accent", head = L["Fully translated"], text = function()
				return L["All of 0.3.7 in 9 languages, with thanks to our translators."]
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Routes, trainers, dungeons and more. Found something off? Type %s."]:format(cmd("/polestar report"))
			end },
		},
	},
	{
		version = "0.3.6",
		notes = {
			{ glyph = "guides", color = "accent", head = L["Every route reviewed"], text = function()
				return L["More quests and shorter grinds at 40-60, fewer walk-backs, no pointless travel steps."]
			end },
			{ glyph = "icon-turnin", color = "accent", head = L["Dynamic Questing saves trips"], text = function()
				return L["Hand in and pick up at NPCs on your way; auto-accept takes the next steps' quests."]
			end },
			{ glyph = "qol-target", color = "accent", head = L["The arrow finds your targets"], text = function()
				return L["Grinds go to the nearest spawns, past emptied camps; Target shows who, pings, marks."]
			end },
			{ glyph = "dart", color = "accent", head = L["Route lines your way"], text = function()
				return L["%s, %s or %s on map and minimap: set in Install or in Settings."]:format(L["Line"], L["Dots"], L["Sparkles"])
			end },
			{ glyph = "icon-forever", color = "accent", head = L["New in Forever"], text = function()
				return L["Quests only Forever has carry a small ∞ mark."]
			end },
			{ glyph = "window", color = "accent", head = L["Tabs and windows"], text = function()
				return L["Closed tabs reopen where you were; %s backing; floating button; Esc menu."]:format(L["Transparent"])
			end },
			{ glyph = "icon-dungeon", color = "accent", head = L["Groups and dungeons"], text = function()
				return L["%s in a party; Dungeons shows what fits your level, when more unlock."]:format(cmd(L["Sync to my guide"]))
			end },
			{ glyph = "icon-elite", color = "accent", head = L["Rares"], text = function()
				return L["Target and ping a rare right from its card."]
			end },
			{ glyph = "icon-talk", color = "accent", head = L["Fully translated"], text = function()
				return L["In 9 languages, with thanks to our translators."]
			end },
			{ glyph = "check", color = "success", head = L["Fixes from your reports"], text = function()
				return L["Gear spec, trainers, map spots and more. Found something off? Type %s."]:format(cmd("/polestar report"))
			end },
		},
	},
}
WN.NOTES = NOTES
WN.LATEST = NOTES[1].version

local DELAY = 3 -- seconds after login: after the welcome's own delay, so a due welcome goes first
local MAX_H = 636 -- the window's height at most; longer content scrolls, and smaller viewports fit cleanly
local MARGIN = 24
local TAB_BAR_H = 34
local TAB_BAR_TOP = 6
local TAB_BODY_GAP = 14
local MIN_VIEW_H = 372 -- keeps window height steady as the player steps through 1 -> 2 -> 3
local NOTES_WITH_SECTION = 200 -- the notes' view at most under the layout section (UI/LayoutCard.lua)
local SITE = "polestar.guide"

local TABS = {
	{ key = "mode", label = function() return "1. " .. L["Mode"] end },
	{ key = "skins", label = function() return "2. " .. L["Looks"] end },
	{ key = "highlights", label = function() return "3. " .. L["What's new"] end },
}

local SKIN_COLS, SKIN_GAP, SKIN_THUMB_H, SKIN_NAME_H = 6, 8, 44, 20
local SKIN_H = 4 + SKIN_THUMB_H + SKIN_NAME_H

local F
local openSetting, render, paintTabs -- forward
local pending -- nil | "login" | "asked": waiting for the moment it may open
local hookedRC
local section -- the layout section is in this showing (UI/LayoutCard.lua)
local kept -- closed by one of the footer's buttons, not the ✕ or Escape
local looksLoaded = false
local activeTab = 1

local function LC() return UI.LayoutCard end

local function inCombat()
	return (InCombatLockdown and InCombatLockdown()) or (ns.Compat and ns.Compat.InCombat and ns.Compat.InCombat()) or false
end

-- Lazily load Options (Theme.DrawSkinCard) and bundled skins once out of combat.
local function loadLooks()
	if looksLoaded or inCombat() then return end
	looksLoaded = true
	if UI.LoadOptions then pcall(UI.LoadOptions) end
	if Theme.LoadInstalledSkins then pcall(Theme.LoadInstalledSkins) end
end

local function hydrateSkins()
	if looksLoaded or inCombat() then return end
	loadLooks()
	if F and F:IsShown() and render then render(true) end
end

local function lookInUse()
	return Theme.SkinId and Theme.SkinId() or Theme.SkinKey()
end

local CLASS_SKIN = {
	DRUID = "forest",
	WARRIOR = "class_warrior",
	PALADIN = "class_paladin",
	HUNTER = "class_hunter",
	ROGUE = "class_rogue",
	PRIEST = "class_priest",
	SHAMAN = "class_shaman",
	MAGE = "class_mage",
	WARLOCK = "class_warlock",
}
local FEATURED_CLASSES = { "forest", "class_warlock", "class_mage", "class_paladin" }

-- Showcase the 9 new Polestar looks + 2 new Class looks (the player's own
-- class skin first, then Druid — or Warlock if the player is a Druid), leaving
-- slot 12 of the 2x6 grid for the "See more" card. Falls back to built-in looks
-- when Polestar_Skins is not loaded.
local function showcaseLooks(choices)
	local list, byId, hasPolestar = {}, {}, false
	for _, ch in ipairs(choices) do
		byId[ch.value] = ch
		if ch.group == "polestar" then
			hasPolestar = true
			list[#list + 1] = ch
		end
	end
	if not hasPolestar then
		for _, ch in ipairs(choices) do
			if not ch.addon then list[#list + 1] = ch end
		end
		return list
	end
	local picked, added = {}, 0
	local function addClass(id)
		if added >= 2 or not id or picked[id] or not byId[id] then return end
		picked[id] = true
		added = added + 1
		list[#list + 1] = byId[id]
	end
	local classTag = UnitClass and select(2, UnitClass("player"))
	if classTag then addClass(CLASS_SKIN[classTag]) end
	for _, id in ipairs(FEATURED_CLASSES) do addClass(id) end
	for _, ch in ipairs(choices) do
		if ch.group == "class" then addClass(ch.value) end
	end
	return list
end

local function skinOutline(c)
	c.psEdge = {}
	for i, pts in ipairs({ { "TOPLEFT", "TOPRIGHT" }, { "BOTTOMLEFT", "BOTTOMRIGHT" }, { "TOPLEFT", "BOTTOMLEFT" }, { "TOPRIGHT", "BOTTOMRIGHT" } }) do
		local e = c:CreateTexture(nil, "BORDER", nil, 2)
		e:SetTexture(Theme.Media("white"))
		e:SetPoint(pts[1], c, pts[1], 0, 0)
		e:SetPoint(pts[2], c, pts[2], 0, 0)
		c.psEdge[i] = e
	end
end

local function paintSkinOutline(c, r, g, b, a)
	local px = Theme.Pixel(c)
	for i = 1, 4 do
		local e = c.psEdge[i]
		if i <= 2 then e:SetHeight(px) else e:SetWidth(px) end
		e:SetVertexColor(r, g, b, a)
	end
end

local function paintSkinCard(r)
	if not r.psLook then return end
	local on = lookInUse() == r.psLook
	r.psSelected = on
	r.Sel:SetShown(on)
	r.Check:SetShown(on)
	if on then
		local ar, ag, ab = Theme.Accent()
		paintSkinOutline(r, ar, ag, ab, 1)
	else
		paintSkinOutline(r, Theme.Wash("border"))
	end
	W.Color(r.Name, on and "text" or "textDim")
	local nameW = max(24, (r.psCardW or 80) - (on and 22 or 10))
	r.Name:SetWidth(nameW)
	r.Name:SetText(r.psLabel or r.psLook)
	W.FitText(r.Name, nameW)
	if r.FallbackBg and r.FallbackBg:IsShown() then
		local pr, pg, pb = Theme.Color("panelAlt")
		r.FallbackBg:SetVertexColor(pr, pg, pb, 0.92)
	end
end

local function buildSkinCard(parent, cardW)
	local r = CreateFrame("Button", nil, parent)
	r.psCardW = cardW
	r:SetSize(cardW, SKIN_H)
	W.Fill(r, "panel", "BACKGROUND", -6)
	W.Hover(r)
	skinOutline(r)
	r.Art = CreateFrame("Frame", nil, r)
	r.Art:SetPoint("TOPLEFT", r, "TOPLEFT", 4, -4)
	r.Art:SetSize(cardW - 8, SKIN_THUMB_H)
	r.Art:EnableMouse(false)
	r.Art:EnableMouseWheel(false)
	if r.Art.SetClipsChildren then r.Art:SetClipsChildren(true) end
	r.FallbackBg = r.Art:CreateTexture(nil, "BACKGROUND", nil, -5)
	r.FallbackBg:SetTexture(Theme.Media("white"))
	r.FallbackBg:SetAllPoints(r.Art)
	r.Fallback = W.Text(r.Art, "caption", "textMuted")
	r.Fallback:SetPoint("CENTER", r.Art, "CENTER", 0, 0)
	r.Fallback:SetWidth(cardW - 14)
	r.Fallback:SetJustifyH("CENTER")
	r.Fallback:SetWordWrap(false)
	r.Name = W.Text(r, "small", "textDim")
	r.Name:SetPoint("TOPLEFT", r.Art, "BOTTOMLEFT", 2, 0)
	r.Name:SetHeight(SKIN_NAME_H)
	r.Name:SetJustifyH("LEFT")
	r.Name:SetWordWrap(false)
	r.Check = W.Tex(r, "OVERLAY", "check", "accent")
	r.Check:SetSize(9, 9)
	r.Check:SetPoint("RIGHT", r, "BOTTOMRIGHT", -5, floor(SKIN_NAME_H / 2))
	r.Check:Hide()
	r.Sel = r:CreateTexture(nil, "OVERLAY", nil, 2)
	r.Sel:SetTexture(Theme.Media("white"))
	r.Sel:SetPoint("BOTTOMLEFT", r, "BOTTOMLEFT", 0, 0)
	r.Sel:SetPoint("BOTTOMRIGHT", r, "BOTTOMRIGHT", 0, 0)
	r.Sel:SetHeight(2)
	W.Color(r.Sel, "accent")
	r.Sel:Hide()
	r:RegisterForClicks("LeftButtonUp", "RightButtonUp")
	r:SetScript("OnClick", ns.Hook("click WhatsNew skin", function(self, button)
		if button == "RightButton" then
			ns.Set("ui.skin", nil)
		elseif self.psLook then
			ns.Set("ui.skin", self.psLook)
		end
	end))
	r:HookScript("OnEnter", function(self)
		if not looksLoaded then hydrateSkins() end
		if not self.psLook then return end
		local info = Theme.SkinInfo and Theme.SkinInfo(self.psLook)
		local lines = {}
		if info and type(info.desc) == "string" and info.desc ~= "" then
			lines[#lines + 1] = info.desc
		end
		lines[#lines + 1] = L["Click to wear this look."]
		W.Tooltip(self, "ANCHOR_TOP", self.psLabel or self.psLook, lines)
	end)
	r:HookScript("OnLeave", function(self)
		W.HideTooltip(self)
	end)
	W.Painter(r, function(self)
		if self.psLook and F and F:IsShown() then paintSkinCard(self) end
	end)
	return r
end

local function paintMoreSkinCard(r)
	paintSkinOutline(r, Theme.Wash("border"))
	local pr, pg, pb = Theme.Color("panelAlt")
	r.ArtBg:SetVertexColor(pr, pg, pb, 0.72)
	W.Color(r.Glyph, "accent")
	W.Color(r.Name, "accent")
	W.Color(r.Arrow, "accent")
	local nameW = max(24, (r.psCardW or 80) - 22)
	r.Name:SetWidth(nameW)
	r.Name:SetText(L["See more"])
	W.FitText(r.Name, nameW)
end

local function buildMoreSkinCard(parent, cardW)
	local r = CreateFrame("Button", nil, parent)
	r.psCardW = cardW
	r:SetSize(cardW, SKIN_H)
	W.Fill(r, "panel", "BACKGROUND", -6)
	W.Hover(r)
	skinOutline(r)
	r.Art = CreateFrame("Frame", nil, r)
	r.Art:SetPoint("TOPLEFT", r, "TOPLEFT", 4, -4)
	r.Art:SetSize(cardW - 8, SKIN_THUMB_H)
	r.Art:EnableMouse(false)
	r.Art:EnableMouseWheel(false)
	r.ArtBg = r.Art:CreateTexture(nil, "BACKGROUND", nil, -5)
	r.ArtBg:SetTexture(Theme.Media("white"))
	r.ArtBg:SetAllPoints(r.Art)
	r.Glyph = W.Tex(r.Art, "ARTWORK", "palette", "accent")
	r.Glyph:SetSize(20, 20)
	r.Glyph:SetPoint("CENTER", r.Art, "CENTER", 0, 0)
	r.Name = W.Text(r, "small", "accent")
	r.Name:SetPoint("TOPLEFT", r.Art, "BOTTOMLEFT", 2, 0)
	r.Name:SetHeight(SKIN_NAME_H)
	r.Name:SetJustifyH("LEFT")
	r.Name:SetWordWrap(false)
	r.Arrow = W.Tex(r, "OVERLAY", "chevron-right", "accent")
	r.Arrow:SetSize(9, 9)
	r.Arrow:SetPoint("RIGHT", r, "BOTTOMRIGHT", -5, floor(SKIN_NAME_H / 2))
	r:SetScript("OnClick", ns.Hook("click WhatsNew more skins", function()
		openSetting("ui.skin")
	end))
	r:HookScript("OnEnter", function(self)
		W.Tooltip(self, "ANCHOR_TOP", L["See all skins in Settings"], { L["Click to open this setting."] })
	end)
	r:HookScript("OnLeave", function(self)
		W.HideTooltip(self)
	end)
	W.Painter(r, function(self)
		if F and F:IsShown() then paintMoreSkinCard(self) end
	end)
	return r
end

-- Seen: the newest notes shown, and the 0.4.3 layout choice not due (LC.Due).
local function seen()
	local lc = LC()
	return ns.DB().whatsNewSeen == WN.LATEST and not (lc and lc.Due())
end

local function inCinematic()
	return (InCinematic and InCinematic()) or (IsInCinematicScene and IsInCinematicScene()) or false
end

local function welcomeBusy()
	local Wel = UI.Welcome
	return Wel and Wel.Busy and Wel.Busy() or false
end

local function routeChoiceUp()
	local RC = UI.RouteChoice
	return RC and RC.IsShown and RC.IsShown() or false
end

local function close()
	if F then F:Hide() end
end

-- Got it / Keep this: what the layout section shows stays.
local function keep()
	kept = true
	close()
end

openSetting = function(key)
	if not (key and UI.ShowSetting) then return end
	UI.ShowSetting(key)
	local opt = _G.PolestarOptions
	if opt and opt.Raise then opt:Raise() end
end

-- The guide list on its home view: the open tabs, then "Suggested for you".
-- What's new stays open behind it until Got it or the ✕ closes it.
local function openGuideList()
	UI.ShowPicker()
	if UI.Picker and UI.Picker.SetView then UI.Picker.SetView("home") end
	local picker = _G.PolestarPicker
	if picker and picker.Raise then picker:Raise() end
end

local function paintTab(btn, active)
	btn.psActive = active
	if active then
		local r, g, b, a = Theme.Wash("selected")
		btn.Bg:SetVertexColor(r, g, b, max(a or 0.14, 0.22))
		local ar, ag, ab = Theme.Accent()
		btn.Bar:SetVertexColor(ar, ag, ab, 1)
		btn.Bar:Show()
		W.Color(btn.Label, "text")
	else
		local r, g, b, a = Theme.Wash("control")
		btn.Bg:SetVertexColor(r, g, b, btn.psHover and max((a or 0.1) * 1.3, 0.16) or 0)
		btn.Bar:Hide()
		W.Color(btn.Label, btn.psHover and "text" or "textDim")
	end
end

paintTabs = function()
	if not (F and F.Tabs) then return end
	for i, btn in ipairs(F.Tabs) do
		btn.Label:SetText(TABS[i].label())
		paintTab(btn, i == activeTab)
	end
end

function WN.Tab()
	return TABS[activeTab] and TABS[activeTab].key or "mode"
end

function WN.SetTab(which)
	local idx = type(which) == "number" and which or nil
	if not idx then
		for i, t in ipairs(TABS) do
			if t.key == which then idx = i; break end
		end
	end
	if not idx or idx < 1 or idx > #TABS then return end
	activeTab = idx
	if idx == 2 and not looksLoaded and not inCombat() then loadLooks() end
	if F and F:IsShown() then render(false) end
end

local function stepTab(delta)
	WN.SetTab(activeTab + delta)
end

local function build()
	local K = UI.Welcome.Kit
	F = CreateFrame("Frame", "PolestarWhatsNew", ns.UIParent)
	F:SetFrameStrata("HIGH")
	F:SetToplevel(true)
	F:SetClampedToScreen(true)
	F:EnableMouse(true)
	F:SetMovable(true)
	F:SetWidth(K.WIDTH)
	F:SetPoint("CENTER", UIParent, "CENTER", 0, 0)
	F:Hide()
	Theme.Skin(F, "window")
	local function drag(frame)
		ns.DragWindow(frame, F)
	end
	drag(F)

	-- The hero: the night, the Dipper and the emblem on the right, the title
	-- on the 32 edge. It drags the window.
	local h = CreateFrame("Frame", nil, F)
	h:SetWidth(K.INNER)
	Anim.Anchor(h, "TOPLEFT", F, "TOPLEFT", 1, -1)
	if h.SetClipsChildren then h:SetClipsChildren(true) end
	drag(h)
	h.Sky = CreateFrame("Frame", nil, h)
	h.Sky:SetAllPoints(h)
	h.Night = K.night(h, h.Sky, 108, { haze = 0.8, band = 0.6, bottom = "bg" })
	K.dipper(h.Sky, 400, 48, 0.62, -8)
	K.emblem(h.Sky, 38, K.SIDE_X, 52, 112, 40)
	h.Title = K.para(h.Sky, "hero", "text", K.CHERO_TEXT_W, 2)
	F.Hero = h

	-- 3-step segmented tab strip under the hero (interactive releases):
	-- Mode -> Looks -> What's new, so every section is obvious up front.
	local tb = CreateFrame("Frame", nil, F)
	tb:SetWidth(K.CW)
	tb:SetHeight(TAB_BAR_H)
	tb.Rule = W.Divider(tb)
	tb.Rule:SetPoint("BOTTOMLEFT", tb, "BOTTOMLEFT", 0, 0)
	tb.Rule:SetPoint("BOTTOMRIGHT", tb, "BOTTOMRIGHT", 0, 0)
	tb:Hide()
	F.TabBar = tb
	F.Tabs = {}
	local tabGap = 6
	local tabW = floor((K.CW - tabGap * (#TABS - 1)) / #TABS)
	for i, def in ipairs(TABS) do
		local b = CreateFrame("Button", nil, tb)
		b:SetSize(tabW, TAB_BAR_H - 1)
		b:SetPoint("TOPLEFT", tb, "TOPLEFT", (i - 1) * (tabW + tabGap), 0)
		b.psTabKey = def.key
		b.Bg = b:CreateTexture(nil, "BACKGROUND", nil, -4)
		b.Bg:SetTexture(Theme.Media("white"))
		b.Bg:SetAllPoints(b)
		b.Bar = b:CreateTexture(nil, "OVERLAY", nil, 2)
		b.Bar:SetTexture(Theme.Media("white"))
		b.Bar:SetPoint("BOTTOMLEFT", b, "BOTTOMLEFT", 0, 0)
		b.Bar:SetPoint("BOTTOMRIGHT", b, "BOTTOMRIGHT", 0, 0)
		b.Bar:SetHeight(2)
		b.Label = W.Text(b, "label", "textDim")
		b.Label:SetPoint("CENTER", b, "CENTER", 0, 0)
		b.Label:SetText(def.label())
		b:SetScript("OnClick", ns.Hook("click WhatsNew tab " .. def.key, function()
			WN.SetTab(i)
		end))
		b:SetScript("OnEnter", function(self)
			self.psHover = true
			paintTab(self, self.psActive)
		end)
		b:SetScript("OnLeave", function(self)
			self.psHover = false
			paintTab(self, self.psActive)
		end)
		W.Painter(b, function(self)
			if F and F:IsShown() then paintTab(self, self.psActive) end
		end)
		F.Tabs[i] = b
	end

	-- The page body on the 32 edge, in a scroll view as a safety net for
	-- long translations or smaller screens.
	local sf = W.Scroll(F)
	sf:HookScript("OnVerticalScroll", function(_, offset)
		if activeTab == 2 and not looksLoaded and offset and offset > 0 then hydrateSkins() end
	end)
	F.Scroll = sf
	local p = sf.Child
	p:SetWidth(K.CW)
	F.Body = p
	p.Notes = {}

	-- Interactive Tab 1: Mode picker (Full Mode vs Lite Mode).
	local ms = CreateFrame("Frame", nil, p)
	ms:SetWidth(K.CW)
	ms.Head = W.Text(ms, "heading", "text")
	ms.Head:SetText(L["Choose your mode"])
	ms.Sub = K.para(ms, "note", "textMuted", K.CW, 3)
	ms.Sub:SetText(L["Switch between Full Mode and Lite Mode anytime in Settings."])
	if UI.Mode and UI.Mode.Create then
		ms.Picker = UI.Mode.Create(ms)
		F.ModePicker = ms.Picker
	end
	ms:Hide()
	F.ModeSection = ms

	-- Interactive Tab 2: Try the new 0.5 skins.
	local ss = CreateFrame("Frame", nil, p)
	ss:SetWidth(K.CW)
	ss.Head = W.Text(ss, "heading", "text")
	ss.Head:SetText(L["Try the new 0.5 skins"])
	ss.AllSkins = W.Link(ss, L["See all skins in Settings"], function()
		openSetting("ui.skin")
	end)
	ss.AllSkins.psTip = L["Click to open this setting."]
	ss.Sub = K.para(ss, "note", "textMuted", K.CW, 3)
	ss.Sub:SetText(L["18 new looks and matching 3D arrows. Click any card to wear it now, or browse all 21 (including 9 Class looks) in Settings."])
	ss.Cards = {}
	ss.Upgrade = K.para(ss, "small", "textMuted", K.CW, 3)
	ss.Upgrade:SetText(L["Existing Polestar, Halo, and Hearth setups upgrade smoothly to Celestial, Halo, and Folio."])
	ss:Hide()
	F.SkinSection = ss
	F.Skins = ss.Cards
	F.AllSkins = ss.AllSkins

	-- Interactive Tab 3: Highlights heading.
	local hh = CreateFrame("Frame", nil, p)
	hh:SetWidth(K.CW)
	hh.Head = W.Text(hh, "heading", "text")
	hh.Head:SetText(L["What's new in Polestar %s"]:format(WN.LATEST))
	hh:Hide()
	F.HighlightsHead = hh

	-- The ✕.
	F.Close = W.IconButton(F, "close", 28, L["Close"], close, 12)
	F.Close:SetPoint("TOPRIGHT", F, "TOPRIGHT", -12, -12)
	F.Close:SetFrameLevel(F:GetFrameLevel() + 40)
	W.FrameClose(F, F.Close)

	-- The footer: the notes' site on the left, stepping & finish buttons on the right.
	local foot = CreateFrame("Frame", nil, F)
	foot:SetPoint("BOTTOMLEFT", F, "BOTTOMLEFT", 1, 1)
	foot:SetPoint("BOTTOMRIGHT", F, "BOTTOMRIGHT", -1, 1)
	foot:SetHeight(K.FOOT_H)
	foot:SetFrameLevel(F:GetFrameLevel() + 30)
	W.Fill(foot, "footer")
	local rule = W.Divider(foot)
	rule:SetPoint("TOPLEFT", foot, "TOPLEFT", 0, 0)
	rule:SetPoint("TOPRIGHT", foot, "TOPRIGHT", 0, 0)
	F.Foot = foot
	F.Site = W.Text(foot, "note", "textMuted")
	F.Site:SetPoint("LEFT", foot, "LEFT", K.FOOT_PAD, 0)
	F.GotIt = W.Button(foot, L["Got it"], keep, { primary = true })
	F.Next = W.Button(foot, L["Next"], function() stepTab(1) end, { primary = true })
	F.Next:Hide()
	F.Back = W.Button(foot, L["Back"], function() stepTab(-1) end)
	F.Back:Hide()
	F.GuideList = W.Button(foot, L["Open the guide list"], openGuideList)

	if W.Rim then F.Rim = W.Rim(F) end
	F:SetScript("OnShow", function(self)
		Anim.To(self, "alpha", 0, 1, Anim.BASE, "out")
		Anim.Anchor(h, "TOPLEFT", F, "TOPLEFT", 1, -1)
		Anim.To(h, "alpha", 0, 1, Anim.BASE, "out")
		Anim.To(h, "offset", -8, 0, Anim.BASE, "out")
	end)
	ns.CloseOnEscape("PolestarWhatsNew")
	-- Closed (not hidden with the rest of Polestar): the layout section's
	-- setup goes back unless a footer button closed it (LC.End), and what
	-- waits on What's new may open.
	F:HookScript("OnHide", function(self)
		if self:IsShown() then return end
		local lc = LC()
		if section and lc then lc.End(kept) end
		section, kept = nil, nil
		ns.Fire("WHATSNEW_CLOSED")
	end)
	WN.frame = F
	if ns.Gamepad and ns.Gamepad.Register then
		ns.Gamepad.Register(F, {
			initial = function(rows)
				for i, w in ipairs(rows) do if w == F.GotIt then return i end end
			end,
			reset = function(w)
				if w and (w.psValue ~= nil or w.psLook) then
					w:Click("RightButton")
					return true
				end
			end,
			resetLabel = function(w)
				return w and (w.psValue ~= nil or w.psLook) and L["Default"] or nil
			end,
		})
	end
end

-- A note about a setting leads to it: the whole note answers the pointer
-- (the hover wash, a chevron on its heading's line) and a click opens the
-- settings on that setting's row (UI.ShowSetting) while keeping What's new
-- open behind it until Got it or the ✕ closes it. A note with no setting
-- stays text: no wash, no click.
local function linkNote(p, n, key)
	n.psSetting = key
	if not key then
		if n.Hit then n.Hit:Hide() end
		if n.Chevron then n.Chevron:Hide() end
		n.Link = nil
		return
	end
	if not n.Hit then
		local b = CreateFrame("Button", nil, p)
		W.Hover(b)
		b:SetScript("OnClick", ns.Hook("click WhatsNew b", function()
			openSetting(n.psSetting)
		end))
		b:SetScript("OnEnter", function(self)
			W.Color(n.Chevron, "text")
			W.Tooltip(self, "ANCHOR_TOP", n.Head:GetText(), { L["Click to open this setting."] })
		end)
		b:SetScript("OnLeave", function(self)
			W.Color(n.Chevron, "textMuted")
			W.HideTooltip(self)
		end)
		n.Hit = b
		n.Chevron = W.Tex(p, "ARTWORK", "chevron-right", "textMuted")
		n.Chevron:SetSize(9, 9)
	end
	n.Link = n.Chevron
end

-- Lays out the interactive Mode section (Full vs Lite) inside F.Body.
local function layoutModeSection(K, y)
	local ms = F.ModeSection
	if not (ms and ms.Picker) then
		if ms then ms:Hide() end
		return y
	end
	ms:Show()
	ms:ClearAllPoints()
	ms:SetPoint("TOPLEFT", F.Body, "TOPLEFT", 0, -y)
	local my = 0
	K.place(ms.Head, 0, my)
	my = my + floor(ms.Head:GetStringHeight() + 0.5) + 4
	ms.Sub:SetWidth(K.CW)
	K.place(ms.Sub, 0, my)
	my = my + floor(ms.Sub:GetStringHeight() + 0.5) + 10
	ms.Picker:ClearAllPoints()
	ms.Picker:SetPoint("TOPLEFT", ms, "TOPLEFT", 0, -my)
	my = my + ms.Picker:Layout(K.CW)
	ms:SetHeight(max(1, my))
	return y + my + 16
end

-- Lays out the interactive Skins section (featured clickable skin cards + link to Settings > Theme).
local function layoutSkinSection(K, y)
	local ss = F.SkinSection
	if not ss then return y end
	ss:Show()
	ss:ClearAllPoints()
	ss:SetPoint("TOPLEFT", F.Body, "TOPLEFT", 0, -y)
	local sy = 0
	W.SetLinkText(ss.AllSkins, L["See all skins in Settings"])
	local headW = W.TextWidth(ss.Head)
	local linkW = ss.AllSkins:GetWidth()
	K.place(ss.Head, 0, sy)
	local headH = max(20, floor(ss.Head:GetStringHeight() + 0.5))
	local sameRow = (headW + 12 + linkW) <= K.CW
	if sameRow then
		ss.AllSkins:ClearAllPoints()
		ss.AllSkins:SetPoint("RIGHT", ss, "TOPRIGHT", 0, -(sy + floor(headH / 2)))
		sy = sy + headH + 4
	else
		sy = sy + headH + 4
		ss.AllSkins:ClearAllPoints()
		ss.AllSkins:SetPoint("TOPLEFT", ss, "TOPLEFT", 0, -sy)
		sy = sy + 22
	end
	ss.Sub:SetWidth(K.CW)
	K.place(ss.Sub, 0, sy)
	sy = sy + floor(ss.Sub:GetStringHeight() + 0.5) + 10

	local cardW = floor((K.CW - SKIN_GAP * (SKIN_COLS - 1)) / SKIN_COLS)
	if not looksLoaded then
		for k = 1, #ss.Cards do ss.Cards[k]:Hide() end
		if rawget(ss, "psMoreCard") then ss.psMoreCard:Hide() end
		sy = sy + 2 * (SKIN_H + SKIN_GAP) - SKIN_GAP + 8
	else
		local choices = Theme.SkinChoices and Theme.SkinChoices() or {}
		local list = showcaseLooks(choices)
		if #list > 0 then
			for k, ch in ipairs(list) do
				local r = ss.Cards[k]
				if not r then
					r = buildSkinCard(ss, cardW)
					ss.Cards[k] = r
				end
				r.psLook = ch.value
				r.psLabel = ch.text
				r.psCardW = cardW
				r:SetSize(cardW, SKIN_H)
				local col, row = (k - 1) % SKIN_COLS, floor((k - 1) / SKIN_COLS)
				K.place(r, col * (cardW + SKIN_GAP), sy + row * (SKIN_H + SKIN_GAP))
				local drawn = false
				if Theme.DrawSkinCard then
					if r.psDrawn ~= ch.value then
						local ok = pcall(Theme.DrawSkinCard, r.Art, ch.value, nil, true)
						if ok then
							r.psDrawn = ch.value
							drawn = true
						end
					else
						drawn = true
					end
					if W.DisableMouseTree then W.DisableMouseTree(r.Art) end
				end
				r.FallbackBg:SetShown(not drawn)
				r.Fallback:SetShown(not drawn)
				if not drawn then
					r.Fallback:SetText(ch.text)
					W.FitText(r.Fallback, cardW - 14)
				end
				r:Show()
				paintSkinCard(r)
			end
			local total = #list
			local showMore = #choices > #list
			local m = rawget(ss, "psMoreCard")
			if showMore then
				if not m then
					m = buildMoreSkinCard(ss, cardW)
					ss.psMoreCard = m
					F.MoreSkins = m
				end
				total = total + 1
				m.psCardW = cardW
				m:SetSize(cardW, SKIN_H)
				m.Art:SetSize(cardW - 8, SKIN_THUMB_H)
				local col, row = (total - 1) % SKIN_COLS, floor((total - 1) / SKIN_COLS)
				K.place(m, col * (cardW + SKIN_GAP), sy + row * (SKIN_H + SKIN_GAP))
				m:Show()
				paintMoreSkinCard(m)
			elseif m then
				m:Hide()
			end
			sy = sy + math.ceil(total / SKIN_COLS) * (SKIN_H + SKIN_GAP) - SKIN_GAP + 8
		elseif rawget(ss, "psMoreCard") then
			ss.psMoreCard:Hide()
		end
		for k = #list + 1, #ss.Cards do ss.Cards[k]:Hide() end
	end

	ss.Upgrade:SetWidth(K.CW)
	K.place(ss.Upgrade, 0, sy)
	sy = sy + floor(ss.Upgrade:GetStringHeight() + 0.5)
	ss:SetHeight(max(1, sy))
	return y + sy + 14
end

local function layoutFooter(K, interactive, hasSection)
	local foot = F.Foot
	F.GotIt:ClearAllPoints()
	F.Next:ClearAllPoints()
	F.Back:ClearAllPoints()
	F.GuideList:ClearAllPoints()
	W.SetButtonText(F.GotIt, hasSection and L["Keep this"] or L["Got it"])
	W.SetButtonText(F.Next, L["Next"])
	W.SetButtonText(F.Back, L["Back"])
	W.SetButtonText(F.GuideList, L["Open the guide list"])
	local last = not interactive or activeTab >= #TABS
	F.GotIt.psPrimary = last
	if Theme.Repaint then Theme.Repaint(F.GotIt) end
	if last and not Theme.GameSkin() then
		W.Uncolor(F.GotIt.Label)
		F.GotIt.Label:SetTextColor(Theme.Color("onAccent"))
		Theme.SetShadow(F.GotIt.Label, false)
	else
		W.Color(F.GotIt.Label, "buttonText")
		Theme.SetShadow(F.GotIt.Label, true)
	end
	if not last and rawget(F.GotIt, "psTopHi") then F.GotIt.psTopHi:Hide() end
	if not interactive then
		F.Next:Hide()
		F.Back:Hide()
		F.GotIt:Show()
		F.GuideList:Show()
		F.GotIt:SetPoint("RIGHT", foot, "RIGHT", -K.FOOT_PAD, 0)
		F.GuideList:SetPoint("RIGHT", F.GotIt, "LEFT", -8, 0)
		return
	end
	if last then
		F.Next:Hide()
		F.GotIt:Show()
		F.GuideList:Show()
		F.Back:Show()
		F.GotIt:SetPoint("RIGHT", foot, "RIGHT", -K.FOOT_PAD, 0)
		F.GuideList:SetPoint("RIGHT", F.GotIt, "LEFT", -8, 0)
		F.Back:SetPoint("RIGHT", F.GuideList, "LEFT", -8, 0)
	elseif activeTab == 1 then
		F.Back:Hide()
		F.GuideList:Hide()
		F.Next:Show()
		F.GotIt:Show()
		F.Next:SetPoint("RIGHT", foot, "RIGHT", -K.FOOT_PAD, 0)
		F.GotIt:SetPoint("RIGHT", F.Next, "LEFT", -8, 0)
	else
		F.GuideList:Hide()
		F.GotIt:Hide()
		F.Next:Show()
		F.Back:Show()
		F.Next:SetPoint("RIGHT", foot, "RIGHT", -K.FOOT_PAD, 0)
		F.Back:SetPoint("RIGHT", F.Next, "LEFT", -8, 0)
	end
end

-- Lays the active tab (or newest notes) out; the window takes their height.
-- keepScroll: preserve the current scroll position (live skin/theme switch).
render = function(keepScroll)
	local K = UI.Welcome.Kit
	local entry = NOTES[1]
	local interactive = entry.interactive and true or false
	local h, p = F.Hero, F.Body
	local prevScroll = keepScroll and F.Scroll and F.Scroll:GetVerticalScroll() or 0
	h.Title:SetText(L["What's new in Polestar %s"]:format(entry.version))
	K.place(h.Title, K.EDGE, 34)
	local heroH = max(108, 34 + h.Title:GetStringHeight() + 20)
	h:SetHeight(heroH)

	for _, n in pairs(p.Notes) do
		K.layNote(p, n, 0, false)
		if n.Hit then n.Hit:Hide() end
	end
	if F.ModeSection then F.ModeSection:Hide() end
	if F.SkinSection then F.SkinSection:Hide() end
	if F.HighlightsHead then F.HighlightsHead:Hide() end

	local tabArea = 0
	if interactive and F.TabBar then
		F.TabBar:ClearAllPoints()
		F.TabBar:SetPoint("TOPLEFT", F, "TOPLEFT", 1 + K.EDGE, -(1 + heroH + TAB_BAR_TOP))
		F.TabBar:Show()
		paintTabs()
		tabArea = TAB_BAR_TOP + TAB_BAR_H + TAB_BODY_GAP
	elseif F.TabBar then
		F.TabBar:Hide()
	end

	local y = 0
	local showNotes = not interactive or activeTab == 3
	if interactive and activeTab == 1 then
		y = layoutModeSection(K, y)
	elseif interactive and activeTab == 2 then
		if not looksLoaded and not inCombat() then loadLooks() end
		y = layoutSkinSection(K, y)
	end
	if showNotes then
		for i, note in ipairs(entry.notes) do
			local n = p.Notes[i]
			if not n then
				n = K.noteRow(p, note.glyph, note.color, note.head)
				p.Notes[i] = n
			end
			n.Head:SetText(note.head)
			n.Text:SetText(note.text())
			linkNote(p, n, note.setting)
			local top = y
			y = K.layNote(p, n, y, true)
			if note.setting then
				n.Hit:ClearAllPoints()
				n.Hit:SetPoint("TOPLEFT", p, "TOPLEFT", 0, -top)
				n.Hit:SetPoint("TOPRIGHT", p, "TOPRIGHT", 0, -top)
				n.Hit:SetHeight(max(1, y - top))
				n.Hit:Show()
			end
		end
	end
	local bodyH = max(1, y - (showNotes and 10 or 0))
	-- The layout section (UI/LayoutCard.lua) under the body, outside its
	-- scroll so it is always in view: the view a little shorter then.
	local lc = LC()
	local S = section and lc and lc.Section(F)
	local sectionH = S and (lc.LayoutSection(K.CW) + 8) or 0
	local sw, sh = UIParent and UIParent:GetWidth() or 0, UIParent and UIParent:GetHeight() or 0
	local maxH = MAX_H
	if sh > 0 and sh - MARGIN * 2 < maxH then
		maxH = max(320, floor(sh - MARGIN * 2))
	end
	local contentTop = 1 + heroH + (interactive and tabArea or 10)
	local fixed = contentTop + K.BOTTOM + K.FOOT_H + 1
	local maxView = S and NOTES_WITH_SECTION or max(160, maxH - fixed)
	local wantView = (interactive and not S) and max(MIN_VIEW_H, bodyH) or bodyH
	local viewH = min(wantView, maxView)
	local sf = F.Scroll
	sf:ClearAllPoints()
	sf:SetPoint("TOPLEFT", F, "TOPLEFT", 1 + K.EDGE, -contentTop)
	sf:SetPoint("TOPRIGHT", F, "TOPRIGHT", -1, -contentTop)
	sf:SetHeight(viewH)
	W.SetScrollContent(sf, viewH < bodyH and y or bodyH, viewH) -- scrolled to the end, the last note keeps its margin
	W.ScrollTo(sf, keepScroll and prevScroll or 0)
	if S then
		S:ClearAllPoints()
		S:SetPoint("TOPLEFT", F, "TOPLEFT", 1 + K.EDGE, -(contentTop + viewH + 8))
		S:Show()
	end
	layoutFooter(K, interactive, S and true or false)
	F.Site:SetText(L["Full notes: %s"]:format(SITE))
	F:SetHeight(math.ceil(fixed + viewH + sectionH))
	local fit = 1
	if sh > 0 then fit = min(fit, (sh - MARGIN * 2) / F:GetHeight()) end
	if sw > 0 then fit = min(fit, (sw - MARGIN * 2) / K.WIDTH) end
	F:SetScale(max(0.5, fit))
	if F.Rim and W.LayoutRim then W.LayoutRim(F) end
	if F:IsShown() and Theme.RetextLater then Theme.RetextLater(F) end
end

-- Laid out again (the layout section's buttons changed their words).
function WN.Relayout()
	if F and F:IsShown() then render(true) end
end

local try -- forward

-- Wait for the route choice to close (not for Polestar hiding it with the
-- rest: it stays open then), then try again.
local function afterRouteChoice()
	local RC = UI.RouteChoice
	if not hookedRC and RC and RC.frame then
		hookedRC = true
		RC.frame:HookScript("OnHide", function(self) if not self:IsShown() then try() end end)
	end
end

-- Open now, or once the fight, the cinematic, the instance, the route choice
-- or the welcome allows. A request opens anywhere out of combat.
local function open(why)
	if ns.Compat.InCombat() or inCinematic() then
		pending = pending == "asked" and "asked" or why
		return
	end
	if why == "login" then
		if ns.Compat.IsInInstance() or welcomeBusy() then
			pending = "login"
			return
		end
		if routeChoiceUp() then
			pending = "login"
			afterRouteChoice()
			return
		end
	end
	pending = nil
	ns.DB().whatsNewSeen = WN.LATEST -- shown: a reload or logout from here does not repeat it
	activeTab = 1
	if not F then build() end
	-- The layout section with Atlas installed (UI/LayoutCard.lua): its setup
	-- saved as the window opens, put back by the ✕ or Escape.
	if not F:IsShown() then
		local lc = LC()
		section, kept = lc ~= nil and lc.Offered(), nil
		if section then
			lc.Section(F)
			lc.Begin()
		end
	end
	render(false)
	F:Show()
	F:Raise()
end

function try()
	if pending == "asked" or (pending == "login" and not seen()) then open(pending) end
end

function WN.Show()
	open("asked")
end

function WN.Hide()
	pending = nil
	close()
end

function WN.IsShown()
	return F ~= nil and F:IsShown()
end

-- A fresh install marks the newest notes seen: it gets the welcome instead.
ns.OnInit(function()
	local db = ns.DB()
	if db.whatsNewSeen == nil and ns.IsNewAccount() then db.whatsNewSeen = WN.LATEST end
end)

ns.OnLogin(function()
	if seen() then return end
	pending = "login"
	if C_Timer and C_Timer.After then ns.After(DELAY, try) else try() end
end)

ns.RegisterEvent("PLAYER_REGEN_ENABLED", function() try() end)
ns.RegisterEvent("CINEMATIC_STOP", function()
	if C_Timer and C_Timer.After then ns.After(1, try) else try() end
end)
-- Out of an instance or battleground.
ns.RegisterEvent("PLAYER_ENTERING_WORLD", function()
	if pending and C_Timer and C_Timer.After then ns.After(DELAY, try) end
end)
ns.On("WELCOME_CLOSED", function() try() end)
ns.On("SHOW_WHATSNEW", function() WN.Show() end)
ns.On("MODE_CHANGED", function()
	if F and F:IsShown() and F.ModePicker then F.ModePicker:Refresh() end
end)
ns.On("SETTING_CHANGED", function(path)
	if not (F and F:IsShown()) then return end
	if (path == "ui.mode" or path == "ui" or path == "") and F.ModePicker then
		F.ModePicker:Refresh()
	end
	if (path == "ui.skin" or path == "ui" or path == "") and F.Skins then
		for _, c in ipairs(F.Skins) do
			if c:IsShown() then paintSkinCard(c) end
		end
	end
end)
Theme.OnChanged(function()
	if not (F and F:IsShown()) then return end
	local internal = ns.ThemeInternal
	if internal and internal.skinOnly and internal.fontsMoved == false then
		paintTabs()
		if F.ModePicker then F.ModePicker:Refresh() end
		for _, c in ipairs(F.Skins or {}) do
			if c:IsShown() then paintSkinCard(c) end
		end
		if F.Rim and W.LayoutRim then W.LayoutRim(F) end
		return
	end
	render(true)
end)
