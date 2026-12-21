'use strict';
// #5293 (Schtenk): at a first login most of the guide window's text stayed blank until a tab switch set it
// again. The #4560 fix set a string's text again a frame after its addon-shipped face was first used, but behind
// the login's loading screen the face may still not be loaded a frame on. Here a face loads only once the loading
// screen has gone and a frame has passed: a string that took it behind the loading screen is set again after.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('#5293: a string that took an addon face behind the loading screen is set again once it has gone', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local T = Polestar.Theme
local gone -- when the loading screen went
local drawn = {}
-- A face is loaded a frame after the loading screen went.
local function loaded() return gone ~= nil and stub.now > gone end
local fs = UIParent:CreateFontString()
local setText = fs.SetText
fs.SetText = function(self, text, ...)
	setText(self, text, ...)
	drawn[self] = loaded() and text or ""
end
stub.fire("PLAYER_LOGIN")
T.SetFace(fs, "Interface\\\\AddOns\\\\Polestar\\\\Media\\\\Fonts\\\\FiraSans-Medium.ttf", 12, "")
fs:SetText("Innkeeper Heather")
stub.advance(0.1)
stub.fire("PLAYER_ENTERING_WORLD", true, false)
stub.advance(0.1)
local behind = drawn[fs]
gone = stub.now
stub.fire("LOADING_SCREEN_DISABLED")
stub.advance(0.1)
stub.advance(1.5)
emit({ behind = behind, after = drawn[fs] })`,
	}).emitted;
	assert.equal(out.behind, '', 'behind the loading screen the string stands blank, even a frame on');
	assert.equal(out.after, 'Innkeeper Heather', 'once the loading screen has gone it is set again and draws');
});

test('#6380: a deferred FontString on a hidden window shown after loading is re-set, and early fonted strings are not re-set twice', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local T = Polestar.Theme
local readyAt
local drawn, sets = {}, {}
local function loaded() return readyAt ~= nil and stub.now > readyAt end
local function watch(fs)
	local setText = fs.SetText
	sets[fs] = 0
	fs.SetText = function(self, text, ...)
		sets[self] = (sets[self] or 0) + 1
		setText(self, text, ...)
		drawn[self] = loaded() and text or ""
	end
end

Polestar.Set("ui.font", "game")
local win = CreateFrame("Frame", nil, UIParent)
win:Hide()
local deferred = win:CreateFontString()
T.Font(deferred, "body")
watch(deferred)
deferred:SetText("Defias Trappers and Smugglers")

local win2 = CreateFrame("Frame", nil, UIParent)
win2:Hide()
local deferred2 = win2:CreateFontString()
T.Font(deferred2, "body")
watch(deferred2)
deferred2:SetText("Along the way")

local early = UIParent:CreateFontString()
T.Font(early, "body")
watch(early)
early:SetText("Westfall")

local hidden = CreateFrame("Frame", nil, UIParent)
hidden:Hide()
local hiddenFs = hidden:CreateFontString()
T.Font(hiddenFs, "body")
watch(hiddenFs)
hiddenFs:SetText("Stay hidden")

local box = CreateFrame("EditBox", nil, UIParent)
T.Font(box, "body")
watch(box)
box:SetText("search text")

stub.fire("PLAYER_LOGIN")
-- Switch to an addon-shipped font while behind the loading screen: early takes
-- it immediately, while deferred, deferred2 and hiddenFs wait in D.staleFont.
Polestar.Set("ui.font", "opensans")
stub.advance(0.1)
stub.fire("PLAYER_ENTERING_WORLD", true, false)
stub.advance(0.1)

readyAt = stub.now + 0.3
stub.fire("LOADING_SCREEN_DISABLED")
-- Show the first deferred window right after loading ends (same frame, before fonts load).
win:Show()
local rightAfterShow = drawn[deferred]
local earlyBefore = sets[early]
local hiddenBefore = sets[hiddenFs]
local boxBefore = sets[box]

-- First post-loading frame: Fonts.afterLoading runs once and Fonts.again marks the font ready.
stub.advance(0.05, 0.05)
local earlyDelta = sets[early] - earlyBefore
local hiddenDelta = sets[hiddenFs] - hiddenBefore
local boxDelta = sets[box] - boxBefore

-- Second deferred window shows after Fonts.ready[path] is already true, still before the font loads:
-- only Fonts.afterLoading scanning visible fonted strings rescues it.
win2:Show()
local rightAfterShow2 = drawn[deferred2]

stub.advance(3.5)
emit({
	rightAfterShow = rightAfterShow,
	rightAfterShow2 = rightAfterShow2,
	afterDeferred = drawn[deferred],
	afterDeferred2 = drawn[deferred2],
	afterEarly = drawn[early],
	earlyDelta = earlyDelta,
	hiddenDelta = hiddenDelta,
	boxDelta = boxDelta,
})`,
	}).emitted;
	assert.equal(out.rightAfterShow, '', 'on the loading-end frame itself the deferred string is still blank');
	assert.equal(out.rightAfterShow2, '', 'on show before the font settles, the second deferred string is still blank');
	assert.equal(out.afterDeferred, 'Defias Trappers and Smugglers', 'deferred FontString shown after loading gets re-set and draws');
	assert.equal(out.afterDeferred2, 'Along the way', 'deferred FontString shown after Fonts.ready is set still gets re-set by Fonts.afterLoading');
	assert.equal(out.afterEarly, 'Westfall', 'early FontString draws after loading');
	assert.equal(out.earlyDelta, 2, 'early + fonted string is re-set once (2 SetText calls), not twice, per afterLoading pass');
	assert.equal(out.hiddenDelta, 0, 'hidden non-early fonted string is not touched by afterLoading');
	assert.equal(out.boxDelta, 0, 'EditBox in fonted is never re-set by afterLoading');
});

test('#6380: a FontString created after loading ends still queues when the font was touched behind the loading screen', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local T = Polestar.Theme
local FONT = "Interface\\\\AddOns\\\\Polestar\\\\Media\\\\Fonts\\\\OpenSans-Regular.ttf"
local gone
local drawn = {}
local function loaded() return gone ~= nil and stub.now > gone end
local function watch(fs)
	local setText = fs.SetText
	fs.SetText = function(self, text, ...)
		setText(self, text, ...)
		drawn[self] = loaded() and text or ""
	end
end

stub.fire("PLAYER_LOGIN")
local early = UIParent:CreateFontString()
T.SetFace(early, FONT, 12, "")
early:SetText("Westfall")
-- Fonts.again runs while still behind the loading screen; it must NOT mark FONT ready yet.
stub.advance(0.1)
stub.fire("PLAYER_ENTERING_WORLD", true, false)
stub.advance(0.1)

gone = stub.now
stub.fire("LOADING_SCREEN_DISABLED")
-- First render right after loading creates a new FontString using FONT directly.
local row = UIParent:CreateFontString()
watch(row)
T.SetFace(row, FONT, 12, "")
row:SetText("Kill Defias Smuggler 1/15")
local atRender = drawn[row]

stub.advance(0.1)
emit({ atRender = atRender, after = drawn[row] })`,
	}).emitted;
	assert.equal(out.atRender, '', 'on the loading-end frame itself the newly created row stands blank');
	assert.equal(out.after, 'Kill Defias Smuggler 1/15', 'next frame re-sets the row because the font was not marked ready behind the loading screen');
});

test('#6380: a heavy first-frame hitch (>1s) still gets a later settle pass', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local T = Polestar.Theme
local FONT = "Interface\\\\AddOns\\\\Polestar\\\\Media\\\\Fonts\\\\OpenSans-Regular.ttf"
local readyAt
local drawn = {}
local function loaded() return readyAt ~= nil and stub.now > readyAt end
local fs = UIParent:CreateFontString()
local setText = fs.SetText
fs.SetText = function(self, text, ...)
	setText(self, text, ...)
	drawn[self] = loaded() and text or ""
end

stub.fire("PLAYER_LOGIN")
T.SetFace(fs, FONT, 12, "")
fs:SetText("Defias Trappers and Smugglers")
stub.advance(0.1)
stub.fire("PLAYER_ENTERING_WORLD", true, false)
stub.advance(0.1)

readyAt = stub.now + 1.15
stub.fire("LOADING_SCREEN_DISABLED")
-- A single 1.1s hitch frame fires both the 0s and 1s timers before fonts settle.
stub.advance(1.1, 1.1)
local afterHitch = drawn[fs]

-- The later settle pass (3s) runs after the hitch clears and draws the text.
stub.advance(2.5)
emit({ afterHitch = afterHitch, afterFinal = drawn[fs] })`,
	}).emitted;
	assert.equal(out.afterHitch, '', 'during the 1.1s first-frame hitch the font is not ready yet');
	assert.equal(out.afterFinal, 'Defias Trappers and Smugglers', 'a later settle pass after the hitch re-sets the string and draws');
});

test('Fonts.ready tracks (path, size, flags) separately and hidden strings do not poison readiness', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local T = Polestar.Theme
local FONT = "Interface\\\\AddOns\\\\Polestar\\\\Media\\\\Fonts\\\\OpenSans-Bold.ttf"
local firstVisible, drawn = {}, {}
local function keyOf(fs)
	local p, s, f = fs:GetFont()
	return tostring(p) .. ":" .. tostring(s) .. ":" .. tostring(f or "")
end
local function watch(fs)
	local setText = fs.SetText
	fs.SetText = function(self, text, ...)
		local prev = self:GetText()
		setText(self, text, ...)
		if prev == text then return end
		local k = keyOf(self)
		if self:IsVisible() and text and text ~= "" then
			if firstVisible[k] == nil then firstVisible[k] = stub.now end
			drawn[self] = (stub.now > firstVisible[k]) and text or ""
		else
			drawn[self] = ""
		end
	end
end

stub.fire("PLAYER_LOGIN")
stub.fire("PLAYER_ENTERING_WORLD", true, false)
stub.fire("LOADING_SCREEN_DISABLED")
stub.advance(0.1)

-- Warm up OpenSans-Bold at 13px (heading, like GuideFrame at login).
local heading = UIParent:CreateFontString()
watch(heading)
T.SetFace(heading, FONT, 13, "")
heading:SetText("Choose your mode")
stub.advance(3.5)

-- A hidden FontString taking 26px must NOT mark 26px ready before anything draws.
local hiddenFrame = CreateFrame("Frame", nil, UIParent)
hiddenFrame:Hide()
local hiddenHero = hiddenFrame:CreateFontString()
watch(hiddenHero)
T.SetFace(hiddenHero, FONT, 26, "")
hiddenHero:SetText("Hidden hero")
stub.advance(0.2)

-- Now a visible FontString takes OpenSans-Bold at 26px (hero) for the first time.
local hero = UIParent:CreateFontString()
watch(hero)
T.SetFace(hero, FONT, 26, "")
hero:SetText("What's new in Polestar 0.5.0")
local atFirstPaint = drawn[hero]
stub.advance(0.1)

emit({
	heading = drawn[heading],
	atFirstPaint = atFirstPaint,
	heroAfter = drawn[hero],
})`,
	}).emitted;
	assert.equal(out.heading, 'Choose your mode', '13px heading draws after its first frame');
	assert.equal(out.atFirstPaint, '', 'brand-new 26px face starts blank on its first frame');
	assert.equal(out.heroAfter, "What's new in Polestar 0.5.0", '26px hero is queued separately from 13px and draws on the next frame');
});

test('WhatsNew Tab 1, hero, footer and switched tabs re-set strings on a cold start after login settle has passed', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		addons: ['Polestar', 'Polestar_Skins'],
		login: false,
		script: `
uistub.install()
stub.login()
Polestar.Set("ui.skin", "celestial")
stub.fire("LOADING_SCREEN_DISABLED")
-- Warm OpenSans-Regular (12px) and OpenSans-Bold (13px) like GuideFrame at login,
-- then advance well past Fonts.SETTLE_FINAL (3s).
local warm1 = Polestar.UIParent:CreateFontString()
Polestar.Theme.Font(warm1, "label")
warm1:SetText("Guide step")
local warm2 = Polestar.UIParent:CreateFontString()
Polestar.Theme.Font(warm2, "heading")
warm2:SetText("Guide heading")
stub.advance(4.0)

local hooked = {}
local function modelColdWindow(frame)
	local shownAt = stub.now
	local function visit(obj)
		if obj.GetRegions then
			for _, r in ipairs({ obj:GetRegions() }) do
				if r.GetObjectType and r:GetObjectType() == "FontString" and not hooked[r] then
					hooked[r] = true
					r.psBlank = true
					local setText = r.SetText
					r.SetText = function(self, text, ...)
						local prev = self:GetText()
						setText(self, text, ...)
						-- Forever ignores identical SetText and only draws once text changes in a later frame.
						if prev ~= text and stub.now > shownAt then
							self.psBlank = nil
						end
					end
				end
			end
		end
		if obj.GetChildren then
			for _, c in ipairs({ obj:GetChildren() }) do visit(c) end
		end
	end
	visit(frame)
end

local function visibleText(fs)
	if not (fs and fs:IsVisible()) then return nil end
	return fs.psBlank and "" or (fs:GetText() or "")
end

Polestar.UI.WhatsNew.Show()
local F = PolestarWhatsNew
modelColdWindow(F)

stub.advance(0.3)

local card1 = F.ModePicker.Cards[1]
local card2 = F.ModePicker.Cards[2]
local tab1 = {
	hero = visibleText(F.Hero.Title),
	tab = visibleText(F.Tabs[1].Label),
	head = visibleText(F.ModeSection.Head),
	sub = visibleText(F.ModeSection.Sub),
	fullTitle = visibleText(card1.Title),
	fullChip = visibleText(card1.Chip.Text),
	fullTagline = visibleText(card1.Tagline),
	fullRow1 = visibleText(card1.Rows[1].text),
	fullRow6 = visibleText(card1.Rows[6].text),
	liteTitle = visibleText(card2.Title),
	liteRow6 = visibleText(card2.Rows[6].text),
	site = visibleText(F.Site),
	gotIt = visibleText(F.GotIt.Label),
	nextBtn = visibleText(F.Next.Label),
}

-- Switch to Tab 2 (2. Looks) where F.SkinSection was built hidden.
Polestar.UI.WhatsNew.SetTab("skins")
modelColdWindow(F.SkinSection)
stub.advance(0.1)
local tab2 = {
	head = visibleText(F.SkinSection.Head),
	sub = visibleText(F.SkinSection.Sub),
	upgrade = visibleText(F.SkinSection.Upgrade),
}

-- Switch to Tab 3 (3. What's new) and back to Tab 1.
Polestar.UI.WhatsNew.SetTab("highlights")
modelColdWindow(F.Body)
stub.advance(0.1)
local tab3 = {
	noteHead = visibleText(F.Body.Notes[1].Head),
	noteText = visibleText(F.Body.Notes[1].Text),
}

emit({ tab1 = tab1, tab2 = tab2, tab3 = tab3 })`,
	}).emitted;
	for (const [k, v] of Object.entries(out.tab1)) {
		assert.ok(typeof v === 'string' && v.length > 0, `Tab 1 ${k} must not be blank (got ${JSON.stringify(v)})`);
	}
	assert.match(out.tab1.hero, /Polestar 0\.5\.1/);
	assert.match(out.tab1.site, /polestar\.guide/);
	assert.equal(out.tab1.fullTitle, 'Full Mode');
	assert.equal(out.tab1.liteTitle, 'Lite Mode');
	for (const [k, v] of Object.entries(out.tab2)) {
		assert.ok(typeof v === 'string' && v.length > 0, `Tab 2 ${k} must not be blank (got ${JSON.stringify(v)})`);
	}
	for (const [k, v] of Object.entries(out.tab3)) {
		assert.ok(typeof v === 'string' && v.length > 0, `Tab 3 ${k} must not be blank (got ${JSON.stringify(v)})`);
	}
});

test('Whole-class: Theme.Skin(frame, "window") re-sets strings on Show even after SetScript("OnShow") and skips redundant Show', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		script: `
local T, W = Polestar.Theme, Polestar.Widgets
stub.fire("PLAYER_LOGIN")
stub.fire("PLAYER_ENTERING_WORLD", true, false)
stub.fire("LOADING_SCREEN_DISABLED")
stub.advance(4.0)

local f = CreateFrame("Frame", "PolestarTestLazyWin", Polestar.UIParent)
f.psNoShadow = true
f:Hide()
T.Skin(f, "window")
local label = W.Text(f, "note", "text")
label:SetText("Lazy window text")
-- Overwrite OnShow after Theme.Skin, just like WhatsNew, Welcome, Report, RouteChoice, etc.
local onShowRan = 0
f:SetScript("OnShow", function() onShowRan = onShowRan + 1 end)

local sets = 0
local origSetText = label.SetText
label.SetText = function(self, text, ...)
	sets = sets + 1
	return origSetText(self, text, ...)
end

f:Show()
stub.advance(0.1)
local afterFirstFrame = sets
stub.advance(0.3)
local afterFirstSettle = sets

-- Calling Show again while already shown must not spam extra retexts.
f:Show()
stub.advance(0.3)
local afterRedundantShow = sets

-- Once settled after loading with all faces ready, hiding and showing again does zero extra work.
f:Hide()
f:Show()
stub.advance(0.1)
local afterReopenSettled = sets

-- If a new unready face is queued before reopen, Show retexts cleanly again.
T.SetFace(label, "Interface\\\\AddOns\\\\Polestar\\\\Media\\\\Fonts\\\\OpenSans-Bold.ttf", 22, "")
f:Hide()
f:Show()
stub.advance(0.1)
local afterReopenPending = sets

emit({
	onShowRan = onShowRan,
	afterFirstFrame = afterFirstFrame,
	afterFirstSettle = afterFirstSettle,
	afterRedundantShow = afterRedundantShow,
	afterReopenSettled = afterReopenSettled,
	afterReopenPending = afterReopenPending,
})`,
	}).emitted;
	assert.equal(out.onShowRan, 3, 'frame own OnShow still runs on every open');
	assert.ok(out.afterFirstFrame >= 2, 'first Show re-sets visible strings on the next frame');
	assert.ok(out.afterFirstSettle >= out.afterFirstFrame, 'first Show settle completes cleanly');
	assert.equal(out.afterRedundantShow, out.afterFirstSettle, 'redundant Show while already shown does not retext again');
	assert.equal(out.afterReopenSettled, out.afterRedundantShow, 'settled reopen with ready faces does zero extra retext work');
	assert.ok(out.afterReopenPending > out.afterReopenSettled, 'reopen with a newly queued unready face triggers a fresh next-frame retext');
});

test('Whole-class: Install (Welcome) and its Mode page re-set strings on Show and page switches', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		addons: ['Polestar', 'Polestar_Skins'],
		login: false,
		script: `
uistub.install()
stub.login()
Polestar.Set("ui.skin", "celestial")
stub.fire("LOADING_SCREEN_DISABLED")
stub.advance(4.0)

local hooked = {}
local function watchTree(frame)
	local shownAt = stub.now
	local function visit(obj)
		if obj.GetRegions then
			for _, r in ipairs({ obj:GetRegions() }) do
				if r.GetObjectType and r:GetObjectType() == "FontString" and not hooked[r] then
					hooked[r] = true
					r.psBlank = true
					local setText = r.SetText
					r.SetText = function(self, text, ...)
						local prev = self:GetText()
						setText(self, text, ...)
						if prev ~= text and stub.now > shownAt then
							self.psBlank = nil
						end
					end
				end
			end
		end
		if obj.GetChildren then
			for _, c in ipairs({ obj:GetChildren() }) do visit(c) end
		end
	end
	visit(frame)
end

Polestar.UI.Welcome.Show("welcome")
local F = PolestarWelcome
watchTree(F)
stub.advance(0.1)
local stepBefore = F.Step.psBlank and "" or (F.Step:GetText() or "")

-- Switch to the Mode page while Install is already open.
Polestar.UI.Welcome.Show("mode")
local modePage = F.pages and F.pages.mode
watchTree(modePage)
stub.advance(0.1)
local card = modePage and modePage.Body and modePage.Body.Picker and modePage.Body.Picker.Cards[1]
emit({
	stepBefore = stepBefore,
	modeTitle = card and (card.Title.psBlank and "" or (card.Title:GetText() or "")) or nil,
	modeRow1 = card and (card.Rows[1].text.psBlank and "" or (card.Rows[1].text:GetText() or "")) or nil,
})`,
	}).emitted;
	assert.ok(out.stepBefore && out.stepBefore.length > 0, 'Install footer step string draws after first Show');
	assert.equal(out.modeTitle, 'Full Mode', 'Install Mode page card title draws after page switch');
	assert.ok(out.modeRow1 && out.modeRow1.length > 0, 'Install Mode page checklist row draws after page switch');
});
