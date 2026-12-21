'use strict';
// Performance & allocation regression tests for Settings / Theme / Mode / Welcome clicks:
//   1. Theme.Refresh defers hidden FontStrings and bands until shown, and repaints them on show.
//   2. Skin switches skip redundant static swatch repaints and fixed-skin miniature redraws,
//      while colour/font changes still repaint visible miniatures.
//   3. Full <-> Lite Mode flips reuse Settings views (zero frame/memory leak), skip Theme.Refresh,
//      and avoid redundant GuideFrame.Render cascades while keeping Lite Mode trimming intact.
//   4. Unrelated SETTING_CHANGED events skip hidden Welcome repaints and unrelated Presets redraws.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('Theme.Refresh defers hidden FontStrings/bands and updates them on show; skin switches skip static swatches & fixed miniatures', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		saved: { Polestar: 'PolestarDB = { settings = {}, optionsLayout = "grouped" }' },
		addons: ['Polestar', 'Polestar_Options', 'Polestar_Skins'],
		login: false,
		script: `
uistub.install()
stub.login()
local P, T, W, UI = Polestar, Polestar.Theme, Polestar.Widgets, Polestar.UI
local O = UI.Options

local function findUp(fn, name)
	for i = 1, 60 do
		local k, v = debug.getupvalue(fn, i)
		if not k then break end
		if k == name then return i, v end
	end
end

local function countTbl(t)
	local n = 0
	if type(t) == "table" then for _ in pairs(t) do n = n + 1 end end
	return n
end

P.Set("ui.optionsSize", { 1500, 900 })
P.Set("ui.shown", true)
UI.ShowOptions()

for _, spec in ipairs({
	{"theme"}, {"guidewindow"}, {"guidewindow", "Window"}, {"arrow"}, {"alerts"}, {"buttons"}, {"guide"}
}) do
	O.Select(spec[1], spec[2])
end

-- Grab a real FontString inside the GuideWindow -> Window view to verify it updates on revisit.
O.Select("guidewindow", "Window")
local sampleFS
for _, w in pairs(O.view.cache or {}) do
	local lbl = rawget(w, "Label")
	if type(lbl) == "table" and lbl.GetFont then sampleFS = lbl; break end
end
local fontBefore = sampleFS and (sampleFS:GetFont()) or nil

-- Return to Theme so GuideWindow -> Window and all other tabs are hidden.
O.Select("theme")

-- Hook paintFont inside Theme.Refresh -> repaintAll -> paintShownAll -> fontWhenShown
local _, repaintAll = findUp(T.Refresh, "repaintAll")
local _, paintShownAll = findUp(repaintAll, "paintShownAll")
local _, fonted = findUp(paintShownAll, "fonted")
local _, fontWhenShown = findUp(paintShownAll, "fontWhenShown")
local idxPaintFont, origPaintFont = findUp(fontWhenShown, "paintFont")

local fontPaints = 0
debug.setupvalue(fontWhenShown, idxPaintFont, function(...)
	fontPaints = fontPaints + 1
	return origPaintFont(...)
end)

-- Hook paintSwatch inside Theme.DrawSkinSwatch -> drawSwatch
local _, drawSwatch = findUp(T.DrawSkinSwatch, "drawSwatch")
local idxPaintSwatch, origPaintSwatch = findUp(drawSwatch, "paintSwatch")
local swatchPaints = 0
debug.setupvalue(drawSwatch, idxPaintSwatch, function(...)
	swatchPaints = swatchPaints + 1
	return origPaintSwatch(...)
end)

-- Switch polestar -> hearth (changes font from Inter to game font!)
P.Set("ui.skin", "hearth")
local paintsOnHearth = fontPaints
local swatchesOnHearth = swatchPaints
local totalFonted = countTbl(fonted)
-- While GuideWindow -> Window is still hidden, its sample FontString was deferred.
local fontWhileHidden = sampleFS and (sampleFS:GetFont()) or nil

-- Switch hearth -> forever (warm waitFont cache)
fontPaints, swatchPaints = 0, 0
P.Set("ui.skin", "forever")
local paintsOnForever = fontPaints
local swatchesOnForever = swatchPaints

-- Revisit GuideWindow -> Window: showStale must paint the deferred FontString to forever's font!
O.Select("guidewindow", "Window")
local fontAfterShow = sampleFS and (sampleFS:GetFont()) or nil
local expectedFont = select(1, T.FontSpec("label"))

-- Restore upvalues
debug.setupvalue(fontWhenShown, idxPaintFont, origPaintFont)
debug.setupvalue(drawSwatch, idxPaintSwatch, origPaintSwatch)

-- Verify Welcome Look thumbnails do not repaint all fixed skins on ui.skin switch,
-- but DO repaint when a shared accent/colour changes.
UI.Welcome.Show("look")
local _, drawMini = findUp(T.DrawSkinCard, "draw")
local idxPaintCard, origPaintCard = findUp(drawMini, "paintCard")
local miniPaints = 0
debug.setupvalue(drawMini, idxPaintCard, function(...)
	miniPaints = miniPaints + 1
	return origPaintCard(...)
end)

-- Switching forever -> classic keeps the Look page's 6 thumbnails visible;
-- only the single preview card should update (never all 6 fixed thumbnails).
P.Set("ui.skin", "classic")
local miniPaintsOnSkin = miniPaints

miniPaints = 0
P.Set("ui.accent", { 0.2, 0.8, 0.9 })
local miniPaintsOnAccent = miniPaints

debug.setupvalue(drawMini, idxPaintCard, origPaintCard)
UI.Welcome.Hide()

emit({
	totalFonted = totalFonted,
	paintsOnHearth = paintsOnHearth,
	paintsOnForever = paintsOnForever,
	swatchesOnHearth = swatchesOnHearth,
	swatchesOnForever = swatchesOnForever,
	fontBefore = fontBefore,
	fontWhileHidden = fontWhileHidden,
	fontAfterShow = fontAfterShow,
	expectedFont = expectedFont,
	miniPaintsOnSkin = miniPaintsOnSkin,
	miniPaintsOnAccent = miniPaintsOnAccent,
})`,
	}).emitted;

	assert.ok(out.totalFonted >= 800, `expected >= 800 fonted strings across Settings tabs (got ${out.totalFonted})`);
	assert.ok(out.paintsOnHearth < out.totalFonted * 0.25,
		`skin switch should defer hidden FontStrings (${out.paintsOnHearth} / ${out.totalFonted})`);
	assert.ok(out.paintsOnForever < out.totalFonted * 0.25,
		`second skin switch should defer hidden FontStrings (${out.paintsOnForever} / ${out.totalFonted})`);
	assert.equal(out.swatchesOnHearth, 0, 'skin switch must not repaint static native swatches');
	assert.equal(out.swatchesOnForever, 0, 'second skin switch must not repaint static native swatches');
	assert.equal(out.fontWhileHidden, out.fontBefore, 'hidden tab FontString stays deferred while hidden');
	assert.equal(out.fontAfterShow, out.expectedFont, 'deferred FontString updates to the new skin font when tab is shown');
	assert.ok(out.miniPaintsOnSkin <= 1,
		`ui.skin switch skips repainting fixed-skin miniatures (got ${out.miniPaintsOnSkin})`);
	assert.ok(out.miniPaintsOnAccent >= 2 && out.miniPaintsOnAccent > out.miniPaintsOnSkin,
		`ui.accent change still repaints visible miniatures (got ${out.miniPaintsOnAccent})`);
});

test('Full <-> Lite Mode cycles reuse Settings views without leaking memory or firing Theme.Refresh', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		saved: { Polestar: 'PolestarDB = { settings = {}, optionsLayout = "grouped" }' },
		addons: ['Polestar', 'Polestar_Options', 'Polestar_Skins'],
		login: false,
		script: `
uistub.install()
stub.login()
local P, T, W, UI = Polestar, Polestar.Theme, Polestar.Widgets, Polestar.UI
local O = UI.Options

local function findUp(fn, name)
	for i = 1, 60 do
		local k, v = debug.getupvalue(fn, i)
		if not k then break end
		if k == name then return i, v end
	end
end

local function countTbl(t)
	local n = 0
	if type(t) == "table" then for _ in pairs(t) do n = n + 1 end end
	return n
end

local _, fileFn = findUp(W.Color, "file")
local _, colored = findUp(fileFn, "colored")
local _, painters = findUp(W.Painter, "painters")
local _, skinned = findUp(T.Skin, "skinned")
local _, repaintAll = findUp(T.Refresh, "repaintAll")
local _, paintShownAll = findUp(repaintAll, "paintShownAll")
local _, fonted = findUp(paintShownAll, "fonted")

P.Set("ui.optionsSize", { 1500, 900 })
P.Set("ui.shown", true)
UI.ShowOptions()
O.Select("theme")
O.Select("guidewindow")
O.Select("guide")

local refreshes, gfRenders = 0, 0
local origRefresh = T.Refresh
local origRender = UI.GuideFrame.Render
T.Refresh = function(...) refreshes = refreshes + 1; return origRefresh(...) end
UI.GuideFrame.Render = function(...) gfRenders = gfRenders + 1; return origRender(...) end

collectgarbage("collect")
collectgarbage("collect")
local memStart = collectgarbage("count")
local countsStart = {
	colored = countTbl(colored),
	painters = countTbl(painters),
	skinned = countTbl(skinned),
	fonted = countTbl(fonted),
}

local function hasNavKey(want)
	for _, it in ipairs(O.Grouped.NavItems()) do
		if it.key == want then return true end
	end
	return false
end

-- 1st cycle: verify Lite Mode still hides Lite-gated groups & restores them in Full Mode
P.SetLiteMode(true)
local refreshesAfterLite = refreshes
local gfRendersAfterLite = gfRenders
local liteHidesQoL = not hasNavKey("b:qol")
O.Select("theme")
O.Select("guidewindow")
P.SetLiteMode(false)
local fullRestoresQoL = hasNavKey("b:qol")

-- Run 3 more full cycles (8 mode flips total) visiting Theme + GuideWindow each time
O.Select("theme")
O.Select("guidewindow")
collectgarbage("collect")
collectgarbage("collect")
local memAfterWarm = collectgarbage("count")
local countsAfterWarm = {
	colored = countTbl(colored),
	painters = countTbl(painters),
	skinned = countTbl(skinned),
	fonted = countTbl(fonted),
}

for _ = 1, 3 do
	P.SetLiteMode(true)
	O.Select("theme")
	O.Select("guidewindow")
	P.SetLiteMode(false)
	O.Select("theme")
	O.Select("guidewindow")
end

T.Refresh = origRefresh
UI.GuideFrame.Render = origRender

collectgarbage("collect")
collectgarbage("collect")
local memEnd = collectgarbage("count")
local countsEnd = {
	colored = countTbl(colored),
	painters = countTbl(painters),
	skinned = countTbl(skinned),
	fonted = countTbl(fonted),
}

emit({
	refreshesTotal = refreshes,
	refreshesAfterLite = refreshesAfterLite,
	gfRendersAfterLite = gfRendersAfterLite,
	liteHidesQoL = liteHidesQoL,
	fullRestoresQoL = fullRestoresQoL,
	memGrowthKB = math.floor((memEnd - memAfterWarm) * 10 + 0.5) / 10,
	coloredDelta = countsEnd.colored - countsAfterWarm.colored,
	paintersDelta = countsEnd.painters - countsAfterWarm.painters,
	skinnedDelta = countsEnd.skinned - countsAfterWarm.skinned,
	fontedDelta = countsEnd.fonted - countsAfterWarm.fonted,
})`,
	}).emitted;

	assert.equal(out.refreshesTotal, 0, 'Full <-> Lite Mode flips must not trigger Theme.Refresh');
	assert.ok(out.gfRendersAfterLite <= 2, `mode flip should not cascade GuideFrame.Render (got ${out.gfRendersAfterLite})`);
	assert.equal(out.liteHidesQoL, true, 'Lite Mode still hides Quality of Life in Settings');
	assert.equal(out.fullRestoresQoL, true, 'Full Mode still restores Quality of Life in Settings');
	assert.ok(out.memGrowthKB < 512, `3 full mode cycles must not leak Settings views (${out.memGrowthKB} KB)`);
	assert.ok(out.coloredDelta <= 25, `colored table must stay flat across mode cycles (+${out.coloredDelta})`);
	assert.ok(out.paintersDelta <= 25, `painters table must stay flat across mode cycles (+${out.paintersDelta})`);
	assert.ok(out.skinnedDelta <= 10, `skinned table must stay flat across mode cycles (+${out.skinnedDelta})`);
	assert.ok(out.fontedDelta <= 25, `fonted table must stay flat across mode cycles (+${out.fontedDelta})`);
});

test('Unrelated SETTING_CHANGED skips hidden Welcome repaints and unrelated Presets card redraws', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		saved: { Polestar: 'PolestarDB = { settings = {}, optionsLayout = "grouped" }' },
		addons: ['Polestar', 'Polestar_Options', 'Polestar_Skins'],
		login: false,
		script: `
uistub.install()
stub.login()
local P, UI = Polestar, Polestar.UI
local O = UI.Options

P.Set("ui.optionsSize", { 1500, 900 })
P.Set("ui.shown", true)
UI.ShowOptions()
O.Select("guidewindow") -- Layout tab with 4 GuideFrame.Copy preset cards visible

-- Build Welcome once, then hide it.
UI.Welcome.Show("look")
UI.Welcome.Hide()

local presetValuesCalls = 0
local origPV = O.PresetValues
O.PresetValues = function(...)
	presetValuesCalls = presetValuesCalls + 1
	return origPV(...)
end

local welcomeRenderCalls = 0
local origWR = UI.Welcome._render
UI.Welcome._render = function(...)
	welcomeRenderCalls = welcomeRenderCalls + 1
	return origWR(...)
end

-- Toggle an unrelated setting (not watched by GuideWindow Layout/Mode presets)
P.Set("behavior.autoAccept", false)
P.Set("behavior.autoAccept", true)

O.PresetValues = origPV
UI.Welcome._render = origWR

emit({
	presetValuesCalls = presetValuesCalls,
	welcomeRenderCalls = welcomeRenderCalls,
})`,
	}).emitted;

	assert.equal(out.presetValuesCalls, 0, 'unrelated setting change must not redraw visible GuideWindow preset cards');
	assert.equal(out.welcomeRenderCalls, 0, 'hidden Welcome window must not re-render on unrelated setting change');
});
