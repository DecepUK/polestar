'use strict';
// Super compact (ui.minimal, UI/GuideFrameLayout.lua): the window keeps only the
// goal in front of you with the gear beside it; While you're here and the banner
// stand by it as plain text, under it, or over it while the window grows upward.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const SCRIPT = `
w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.setLevel(5)
w.setZone("Elwynn Forest", "")
w.moveTo(1429, 47.6, 70.0)
w.onQuest(33, { 8 }, "Wolves Across the Border")
w.onQuest(7, { { required = 10, fulfilled = 8 } }, "Kobold Camp Cleanup")
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/here", pack = "test", title = "Here", minLevel = 1, maxLevel = 10, steps = {
	{ title = "Wolves", goals = { { t = "kill", target = "Young Wolf", npc = 299, count = 8, quest = 33, oi = 1, map = 1429, x = 60, y = 60 } } },
	{ title = "Vermin", goals = { { t = "kill", target = "Kobold Vermin", npc = 6, count = 10, quest = 7, oi = 1, map = 1429, x = 47.6, y = 35.1 } } },
} })
Polestar.CharState().welcomeSeen = 1
stub.login()
Polestar.Engine.SetGuide("test/here")
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
Polestar.Set("ui.shown", true)
local GF, F = Polestar.UI.GuideFrame, PolestarGuideFrame
local P = GF.parts
local function px(v) return math.floor(v + 0.5) end
local function snap()
	GF.Layout()
	stub.advance(1)
	local here, rows = P.here, 0
	for _, r in ipairs(here.Rows) do if r:IsVisible() then rows = rows + 1 end end
	return {
		nav = P.nav:IsShown(), strip = P.strip:IsShown(), foot = P.foot:IsShown(), person = P.person:IsShown(),
		grip = GF.grip:IsShown(), mini = GF.mini:IsShown(), compact = GF.Compact(),
		height = px(F:GetHeight()), width = px(F:GetWidth()), badge = select(2, GF.mini.Menu:GetPoint(1)) == P.card,
		here = here:IsShown(), rows = rows, hereH = px(here:GetHeight()), label = here.Label:GetText() or "",
		panel = select(4, here.Panel:GetVertexColor()), ring = here.psRing and here.psRing:IsShown() or false,
		hereY = select(5, here:GetPoint(1)), cardY = select(5, P.card:GetPoint(1)),
		banner = P.banner:IsShown(), bannerY = P.banner:IsShown() and select(5, P.banner:GetPoint(1)) or false,
		bannerFill = P.banner.Fill:IsShown(), bannerRule = P.banner.Rule:IsShown(),
		fold = here.Fold:IsShown(), chevron = here.Fold.Icon:GetTexture() or false,
		outline = select(3, here.Label:GetFont()) or "",
	}
end
-- Up by the vermin (a later step): While you're here offers them.
w.moveTo(1429, 47.6, 37.6)
stub.advance(0.6)
local out = { full = snap() }
Polestar.Set("ui.minimal", true)
out.mini = snap()
-- Time passes and the target changes: the rows stay, nothing to rest the pointer on.
stub.advance(2)
stub.fire("PLAYER_TARGET_CHANGED")
out.later = snap()
-- A click on the heading folds the rows away; another brings them back.
P.here.Fold:GetScript("OnClick")(P.here.Fold)
out.folded = snap()
P.here.Fold:GetScript("OnClick")(P.here.Fold)
out.unfolded = snap()
-- A tab just closed: its banner, plain text under the goal and While you're here.
Polestar.Fire("TAB_CLOSED", "test/gone")
out.banner = snap()
-- Grow upward: both over the goal, the banner first, so the goal keeps the bottom edge.
Polestar.Set("ui.growUp", true)
out.up = snap()
Polestar.Set("ui.growUp", false)
-- The window hidden and shown again: the rows with it.
stub.cascadeVisibility = true
F:Hide()
F:Show()
out.again = snap()
stub.cascadeVisibility = false
-- The closed tab's offer runs out.
stub.advance(GF.CLOSED_SECONDS + 1)
-- Folded as the mode is left: the full window lists the rows all the same.
P.here.Fold:GetScript("OnClick")(P.here.Fold)
Polestar.Set("ui.minimal", false)
out.back = snap()
P.here.Fold:GetScript("OnClick")(P.here.Fold)
emit(out)`;

test('super compact keeps the goal, the gear and a While you are here line, and leaves the bars out', () => {
	const { full, mini } = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT }).emitted[0];
	assert.equal(full.here, true, 'While you are here shows by the vermin');
	assert.ok(full.rows >= 1);
	assert.deepEqual([full.nav, full.mini], [true, false], 'the full window: navigator, no gear bar');
	assert.deepEqual([mini.nav, mini.strip, mini.foot, mini.person, mini.grip], [false, false, false, false, false],
		'no navigator, tabs, progress bar, step header or grip');
	assert.deepEqual([mini.mini, mini.compact], [true, true], 'the gear shows; compact trims hold');
	assert.equal(mini.badge, true, "the gear a badge on the card's corner");
	assert.ok(mini.height < full.height, `the window shrinks (${mini.height} < ${full.height})`);
	assert.deepEqual([mini.here, mini.rows], [true, full.rows], 'While you are here and every row of it');
	assert.match(mini.label, new RegExp(`\\(${full.rows}\\)`), 'the heading counts the rows');
	assert.ok(!/OUTLINE/.test(full.outline), `the full window's text: no outline (${full.outline})`);
	assert.match(mini.outline, /OUTLINE/, 'super compact: its plain lines stand on the world, outlined');
});

test('While you are here stays as plain text under the goal in super compact, folds on its heading, and goes over the goal with Grow upward', () => {
	const { full, mini, later, folded, unfolded, banner, up, again, back } = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT }).emitted[0];
	assert.deepEqual([mini.panel, mini.ring], [0, true], 'no panel behind it; a ring by its heading');
	assert.ok(full.panel > 0, `the full window keeps its panel (${full.panel})`);
	assert.ok(mini.hereY < mini.cardY, `under the goal (${mini.hereY} < ${mini.cardY})`);
	assert.equal(later.rows, full.rows, 'time passing and a new target leave the rows shown');
	assert.deepEqual([full.fold, mini.fold], [false, true], 'the heading folds in super compact alone');
	assert.match(String(mini.chevron), /chevron-up/, 'open: its chevron points up');
	assert.equal(folded.rows, 0, 'a click on the heading folds the rows away');
	assert.equal(folded.label, mini.label, 'the heading and its count stay');
	assert.match(String(folded.chevron), /chevron-down/, 'folded: its chevron points down');
	assert.ok(folded.hereH < mini.hereH && folded.height < mini.height, `the window gives the room back (${folded.height} < ${mini.height})`);
	assert.deepEqual([unfolded.rows, unfolded.height], [full.rows, mini.height], 'another click brings them back');
	assert.equal(banner.banner, true, 'the closed tab offers itself');
	assert.deepEqual([banner.bannerFill, banner.bannerRule], [false, false], 'the banner is plain text: no tint, no rule');
	assert.ok(banner.bannerY > banner.cardY && banner.cardY > banner.hereY, `banner, goal, While you are here, top down (${banner.bannerY}, ${banner.cardY}, ${banner.hereY})`);
	assert.ok(up.hereY > up.bannerY && up.bannerY > up.cardY, `growing upward: While you are here, banner, goal, top down (${up.hereY}, ${up.bannerY}, ${up.cardY})`);
	assert.equal(up.rows, full.rows);
	assert.equal(again.rows, full.rows, 'the window hidden and shown again brings the rows back');
	assert.deepEqual([back.nav, back.mini, back.grip, back.ring], [true, false, true, false], 'leaving the mode brings the bars and the panel back');
	assert.ok(back.panel > 0);
	assert.equal(back.rows, full.rows, 'the rows in the window again');
	assert.equal(back.height, full.height, 'the window as it was');
});

test("super compact's Hide details moves the line under the goal into its tooltip, only while it is on", () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'],
		script: SCRIPT.replace('x = 60, y = 60 }', 'x = 60, y = 60, note = "By the farm fence" }').replace(/-- Up by the vermin[\s\S]*emit\(out\)/, `
local function line()
	stub.advance(0.5)
	local r = GF.rows[1]
	return { sub = r.Sub:IsShown() and r.Sub:GetText() or false, away = rawget(r, "psSubAway") or false }
end
local out = { full = line() }
Polestar.Set("ui.minimal", true)
out.mini = line()
Polestar.Set("ui.minimalDetailTip", true)
out.tip = line()
Polestar.Set("ui.minimal", false)
out.back = line()
emit(out)`) }).emitted.at(-1);
	const { full, mini, tip, back } = out;
	assert.match(full.sub || '', /farm fence/, `the full window: the note under the goal ${JSON.stringify(full)}`);
	assert.deepEqual([/farm fence/.test(mini.sub || ''), mini.away], [true, false], 'super compact, off by default: the line stays');
	assert.deepEqual([tip.sub, /farm fence/.test(tip.away || '')], [false, true], 'on: the goal alone, the note in its tooltip');
	assert.deepEqual([/farm fence/.test(back.sub || ''), back.away], [true, false], 'out of super compact the setting does nothing');
});

test('super compact shows no tabs in any tab style', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
Polestar.Set("guideWindow.tabStyle", "edge")
GF.Layout()
local res = { full = GF.TabStyle() or false }
Polestar.Set("ui.minimal", true)
GF.Layout()
res.mini = GF.TabStyle() or false
emit(res)`) }).emitted.at(-1);
	assert.equal(out.full, 'edge', 'the edge tabs show out of the mode');
	assert.equal(out.mini, false, 'and not in super compact');
});

test('with no step card the gear stands in a row of its own, clear of the banner and its close button', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
Polestar.Set("ui.minimal", true)
GF.Layout()
local _, onRel = GF.mini.Menu:GetPoint(1)
Polestar.Engine.SetGuide(nil)
stub.advance(0.6)
GF.Layout()
local _, rel = GF.mini.Menu:GetPoint(1)
local _, _, _, _, by = P.banner:GetPoint(1)
emit({ state = GF.State(), onGoals = onRel ~= F, inCorner = rel == F, banner = P.banner:IsShown(), close = P.banner.Close:IsShown(), bannerY = by })`) }).emitted.at(-1);
	assert.equal(out.onGoals, true, 'with goals the gear sits by them');
	assert.deepEqual([out.state, out.inCorner, out.banner, out.close], ['noguide', true, true, true],
		'no guide: the gear in the corner, the closed tab banner with its close button');
	assert.ok(out.bannerY <= -30, `the banner starts under the gear's row (${out.bannerY})`);
});

// Super compact: a notice on one line of text, as the compact heads-up card (GuideFrameBanner.lua: its glyph, its
// text cut short, its action a button, the × last), no pill or tint on either bar (only the goal has a pill); the
// journey of a trip under the goal as plain lines, with nav.journeySteps.
test('super compact puts a notice on one line of plain text and lists the journey under the goal', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local B = P.banner
local route = {
	{ kind = "walk", label = "Walk to the pier", seconds = 30, rest = 60, yards = 200, from = { c = 0, wx = 0, wy = 0 }, to = { c = 0, wx = 200, wy = 0 } },
	{ kind = "boat", label = "Take the boat", rideLabel = "Riding", seconds = 60, wait = 30, ride = 30, rest = 0, yards = 1000,
		transport = { id = "b1" }, side = "a", from = { c = 0, wx = 200, wy = 0 }, to = { c = 1, wx = -200, wy = 0 } },
}
Polestar.Nav.GetRoute = function() return route, 1 end
Polestar.Nav.travel.Active = function() return true end
Polestar.Fire("ROUTE_CHANGED", route)
local function look()
	GF.Layout()
	stub.advance(1)
	local p = rawget(B, "psPill")
	local jf = Polestar.UI.JourneyPanel.frame
	local jp, hp = rawget(jf, "psPill"), rawget(GF.here, "psPill")
	local onLine = B.Jump:IsShown() and select(1, B.Jump:GetPoint(1)) == "RIGHT"
	return { text = B.Text:GetText(), wrap = B.Text.wordWrap, act = onLine and B.Jump.Label:GetText() or false,
		jump = B.Jump:IsShown(), close = B.Close:IsShown(), h = px(B:GetHeight()), pill = p and p.rim.top:IsShown() or false,
		fill = B.Fill:IsShown(), y = select(5, B:GetPoint(1)), cardY = select(5, P.card:GetPoint(1)),
		journey = jf:IsShown(), journeyY = jf:IsShown() and select(5, jf:GetPoint(1)) or false, rule = jf.Head.Rule:IsShown(),
		hereY = GF.here:IsShown() and select(5, GF.here:GetPoint(1)) or false,
		jpill = jp and jp.rim.top:IsShown() or false, jlit = jp and jp.lit or false, hpill = hp and hp.rim.top:IsShown() or false,
		jbar = Polestar.UI.JourneyPanel.rows[1].Bar:IsShown() }
end
Polestar.Fire("TAB_CLOSED", "test/gone")
local res = { full = look() }
Polestar.Set("ui.minimal", true)
res.slim = look()
Polestar.Set("ui.minimalPill", true)
res.pill = look()
-- Journey and While you're here on a bar (ui.minimalPanels, #6661): both on the goal's ground, unlit; none in the
-- Transparent style.
Polestar.Set("ui.minimalPanels", true)
res.panels = look()
Polestar.Set("ui.style", "transparent")
res.clear = look()
Polestar.Set("ui.style", "standard")
Polestar.Set("ui.growUp", true)
res.up = look()
Polestar.Set("ui.growUp", false)
Polestar.Set("nav.journeySteps", false)
res.off = look()
Polestar.Set("nav.journeySteps", true)
Polestar.Set("ui.minimalPill", false)
Polestar.Set("ui.minimal", false)
res.back = look()
emit(res)`) }).emitted.at(-1);
	const { full, slim, pill, panels, clear, up, off, back } = out;
	assert.deepEqual([full.act, full.jump, full.wrap], [false, true, true], 'the full window: its Reopen link under the text');
	assert.deepEqual([slim.act, slim.jump, slim.close, slim.wrap], ['Reopen', true, true, false], 'super compact: one line, the Reopen link at its end, the × kept');
	assert.equal(slim.text, full.text, 'the same words');
	assert.ok(slim.h <= 40, `one line high (${slim.h})`);
	assert.deepEqual([slim.pill, slim.fill, pill.pill, pill.fill], [false, false, false, false], 'plain text on both bars: no pill, no tint');
	assert.deepEqual([pill.act, pill.h], [slim.act, slim.h], 'the same one line on the pill bar');
	assert.ok(pill.y > pill.cardY && pill.cardY > pill.hereY && pill.hereY > pill.journeyY, `notice, goal, While you're here, journey top down (${pill.y}, ${pill.cardY}, ${pill.hereY}, ${pill.journeyY})`);
	assert.ok(up.journeyY > up.hereY && up.hereY > up.y && up.y > up.cardY, `growing upward: journey, While you're here, notice, goal top down (${up.journeyY}, ${up.hereY}, ${up.y}, ${up.cardY})`);
	assert.deepEqual([slim.journey, slim.rule, pill.journey], [true, false, true], 'the journey under the goal, plain, no rule');
	assert.equal(off.journey, false, 'Show the journey off: none');
	assert.deepEqual([back.act, back.jump, back.wrap, back.h, back.journey, back.rule], [false, true, true, full.h, true, true], 'back in the full window: as it was');
	assert.deepEqual([slim.jpill, slim.hpill, pill.jpill, pill.hpill], [false, false, false, false], 'off by default: the journey and While you are here are plain text');
	assert.deepEqual([panels.jpill, panels.jlit, panels.hpill], [true, false, true], 'Journey and While you are here on a bar: both on the ground, unlit');
	assert.deepEqual([pill.jbar, panels.jbar, back.jbar], [true, false, true], 'the live leg\'s edge bar: none on the ground, where it would stand on the rim');
	assert.deepEqual([panels.hereY, panels.journeyY], [pill.hereY, pill.journeyY], 'on its ground or plain, the parts a pill gap (4 px) off the goal, flush with each other');
	assert.deepEqual([clear.jpill, clear.hpill, clear.jbar], [false, false, true], 'the Transparent style draws no ground: plain lines as without the setting');
	assert.equal(clear.journeyY - pill.journeyY, 8, 'the Transparent style stacks flush: no pill gap after the notice or the goal');
	assert.deepEqual([back.jpill, back.hpill], [false, false], 'out of super compact the setting does nothing');
});

// Journey and While you're here on a bar (ui.minimalPanels, #6661) in every skin, the registry read at run time: both
// on the goal's ground, the theme's window colour, on either bar; none in the Transparent style.
test('super compact puts the Journey and While you are here on the theme\'s ground in every skin', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', 'Polestar_Skins'], script: SCRIPT.replace('emit(out)', `
local Theme = Polestar.Theme
Theme._testShowHidden = true
Theme.LoadInstalledSkins()
local route = {
	{ kind = "walk", label = "Walk to the pier", seconds = 30, rest = 60, yards = 200, from = { c = 0, wx = 0, wy = 0 }, to = { c = 0, wx = 200, wy = 0 } },
	{ kind = "boat", label = "Take the boat", rideLabel = "Riding", seconds = 60, wait = 30, ride = 30, rest = 0, yards = 1000,
		transport = { id = "b1" }, side = "a", from = { c = 0, wx = 200, wy = 0 }, to = { c = 1, wx = -200, wy = 0 } },
}
Polestar.Nav.GetRoute = function() return route, 1 end
Polestar.Nav.travel.Active = function() return true end
Polestar.Fire("ROUTE_CHANGED", route)
local function rgba(t) local r, g, b, a = t:GetVertexColor(); return string.format("%.3f %.3f %.3f %.3f", r, g, b, a or 1) end
local function grounds()
	GF.Layout(); stub.advance(1)
	local jp, hp = rawget(Polestar.UI.JourneyPanel.frame, "psPill"), rawget(GF.here, "psPill")
	local r, g, b = Theme.Color("bg")
	return { journey = jp and jp.ground.top:IsShown() or false, here = hp and hp.ground.top:IsShown() or false,
		jColor = jp and rgba(jp.ground.c.TOPRIGHT) or "", hColor = hp and rgba(hp.ground.c.TOPRIGHT) or "",
		bg = string.format("%.3f %.3f %.3f %.3f", r, g, b, Theme.GroundAlpha()) }
end
Polestar.Set("ui.minimal", true)
Polestar.Set("ui.minimalPanels", true)
local res = { skins = {}, cases = {} }
for _, id in ipairs(Theme.SKIN_ORDER) do
	res.skins[#res.skins + 1] = id
	Polestar.Set("ui.skin", id)
	stub.advance(0.5)
	for _, pill in ipairs({ false, true }) do
		Polestar.Set("ui.minimalPill", pill)
		for _, style in ipairs({ "standard", "transparent" }) do
			Polestar.Set("ui.style", style)
			local c = grounds()
			c.id, c.pill, c.style = id, pill, style
			res.cases[#res.cases + 1] = c
		end
		Polestar.Set("ui.style", "standard")
	end
end
emit(res)`) }).emitted.at(-1);
	assert.ok(out.skins.length >= 20, `the registry lists the skins (${out.skins.length})`);
	const broken = [];
	for (const c of out.cases) {
		const at = `${c.id}/${c.pill ? 'pill' : 'slim'}/${c.style}`;
		if (c.style === 'transparent') {
			if (c.journey || c.here) broken.push(`${at}: a ground in the Transparent style`);
		} else if (!c.journey || !c.here) {
			broken.push(`${at}: no ground (journey ${c.journey}, here ${c.here})`);
		} else if (c.jColor !== c.bg || c.hColor !== c.bg) {
			broken.push(`${at}: ground ${c.jColor} / ${c.hColor}, the theme's ${c.bg}`);
		}
	}
	assert.deepEqual(broken, [], 'every skin, both bars, both styles');
});

// While you're here in super compact wears the skin's metal (its guidePill edge) on its ring and its rows' glyphs,
// as the goal's rim and the badge do (Jandro: the Journey had the skin's colour, While you're here none); a skin
// without one keeps the dim colours, and the full window its own.
test('super compact puts the skin\'s metal on While you are here\'s ring and glyphs', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', 'Polestar_Skins'], script: SCRIPT.replace('emit(out)', `
local Theme = Polestar.Theme
Theme._testShowHidden = true
Theme.LoadInstalledSkins()
local function rgb(t) local r, g, b = t:GetVertexColor(); return string.format("%.2f %.2f %.2f", r, g, b) end
local function look()
	GF.Layout(); stub.advance(1); GF.Layout()
	local icon
	for _, r in ipairs(GF.here.Rows) do if r:IsShown() then icon = rgb(r.Icon); break end end
	return { ring = GF.here.psRing and rgb(GF.here.psRing) or false, icon = icon or false }
end
local res = {}
Polestar.Set("ui.minimal", true)
for _, id in ipairs({ "celestial", "class_mage", "polestar" }) do
	Polestar.Set("ui.skin", id)
	stub.advance(0.5)
	res[id] = look()
end
res.dim = string.format("%.2f %.2f %.2f", Theme.Color("textMuted")) .. "/" .. string.format("%.2f %.2f %.2f", Theme.Color("textDim"))
Polestar.Set("ui.minimal", false)
res.back = look()
emit(res)`) }).emitted.at(-1);
	assert.deepEqual([out.celestial.ring, out.celestial.icon], ['0.76 0.60 0.32', '0.76 0.60 0.32'], "Celestial: its brass");
	assert.deepEqual([out.class_mage.ring, out.class_mage.icon], ['0.48 0.56 0.74', '0.48 0.56 0.74'], "Mage: its sapphire steel");
	assert.equal(`${out.polestar.ring}/${out.polestar.icon}`, out.dim, "Polestar's own: the dim colours");
	assert.equal(out.back.icon, out.dim.split('/')[1], 'the full window: the dim glyph');
});

// Settings > Super compact > Order (ui.minimalOrder): the parts around the goal in the player's order, all of them
// over the goal while the window grows upward, those under it mirrored. The other tab's card is plain text there.
test('super compact stacks the other tab, the notice, While you are here and the journey in the Order setting, mirrored growing upward', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local route = {
	{ kind = "walk", label = "Walk to the pier", seconds = 30, rest = 60, yards = 200, from = { c = 0, wx = 0, wy = 0 }, to = { c = 0, wx = 200, wy = 0 } },
	{ kind = "boat", label = "Take the boat", rideLabel = "Riding", seconds = 60, wait = 30, ride = 30, rest = 0, yards = 1000,
		transport = { id = "b1" }, side = "a", from = { c = 0, wx = 200, wy = 0 }, to = { c = 1, wx = -200, wy = 0 } },
}
Polestar.Nav.GetRoute = function() return route, 1 end
Polestar.Nav.travel.Active = function() return true end
Polestar.Fire("ROUTE_CHANGED", route)
-- Another tab's step 10 yd from the player (its map 999 the test's).
local E, C, OT = Polestar.Engine, Polestar.Compat, Polestar.UI.OtherTabCard
local pos, toWorld = C.GetPlayerWorldPosition, C.MapToWorld
E.OtherTabPlaces = function() return { { index = 2, guideId = "test/other", title = "Other", step = 1, stepNumber = 1, map = 999, x = 0, y = 0 } } end
C.MapToWorld = function(m, ...)
	if m ~= 999 then return toWorld(m, ...) end
	local c, wx, wy = pos()
	return c, wx + 10, wy
end
OT.Check()
Polestar.Fire("TAB_CLOSED", "test/gone")
local function y(f) return f:IsShown() and select(5, f:GetPoint(1)) or false end
local function look()
	GF.Layout()
	stub.advance(1)
	local OF = OT.Frame()
	local _, rel = OF:GetPoint(1)
	return { other = y(OF), inCard = rel == P.card, plain = OF.psPlain or false, wash = OF.Wash:IsShown(),
		notice = y(P.banner), goal = y(P.card), here = y(GF.here), journey = y(Polestar.UI.JourneyPanel.frame) }
end
local res = { full = look() }
Polestar.Set("ui.minimal", true)
res.default = look()
-- Unknown and repeated names go; the missing other tab comes last.
Polestar.Set("ui.minimalOrder", "journey,bogus,goal,here,journey,notice")
res.mine = look()
Polestar.Set("ui.growUp", true)
res.up = look()
Polestar.Set("ui.growUp", false)
-- Hidden by their eyes: the notice, While you're here and the journey; a notice the guide waits on still shows.
Polestar.Set("ui.minimalOrder", "otherTab,-notice,goal,-here,-journey")
res.hidden = look()
-- (The closed tab's notice, which comes first, out of the way: its tab open again.)
local lost, tabIds = E.LostQuestion, E.TabIds
E.TabIds = function() local t = {}; for k, v in pairs(tabIds()) do t[k] = v end; t["test/gone"] = true; return t end
E.LostQuestion = function() return 33, "Wolves Across the Border" end
res.waits = look()
E.LostQuestion, E.TabIds = lost, tabIds
Polestar.Set("ui.minimalOrder", "-otherTab")
res.noOther = look()
Polestar.Set("ui.minimalOrder", "otherTab")
res.other = look()
Polestar.Set("ui.minimalOrder", nil)
Polestar.Set("ui.minimal", false)
res.back = look()
emit(res)`) }).emitted.at(-1);
	const { full, default: def, mine, up, back, hidden, waits, noOther, other } = out;
	const order = (s, keys) => keys.every((k, i) => i === 0 || (s[keys[i - 1]] !== false && s[k] !== false && s[keys[i - 1]] > s[k]));
	assert.deepEqual([full.inCard, full.plain, full.wash], [true, false, true], 'the full window: the card on the step card, its own look');
	assert.deepEqual([def.inCard, def.plain, def.wash], [false, true, false], 'super compact: in the stack, plain text');
	assert.ok(order(def, ['other', 'notice', 'goal', 'here', 'journey']), `default: other tab, notice, goal, While you're here, journey top down ${JSON.stringify(def)}`);
	assert.ok(order(mine, ['journey', 'goal', 'here', 'notice', 'other']), `the player's order ${JSON.stringify(mine)}`);
	assert.ok(order(up, ['other', 'notice', 'here', 'journey', 'goal']), `growing upward: under the goal mirrored over it, then what was over it ${JSON.stringify(up)}`);
	assert.deepEqual([hidden.notice, hidden.here, hidden.journey], [false, false, false], `hidden: the notice, While you're here and the journey ${JSON.stringify(hidden)}`);
	assert.ok(hidden.other !== false && hidden.goal !== false, 'hidden: the other tab and the goal still there');
	assert.ok(waits.notice !== false && waits.notice > waits.goal, `a notice the guide waits on shows with Notices hidden, in its place ${JSON.stringify(waits)}`);
	assert.deepEqual([noOther.other, noOther.notice !== false, other.other !== false], [false, true, true], 'the other tab hidden by its eye, back when shown again');
	assert.deepEqual([back.inCard, back.plain, back.wash], [true, false, true], 'back in the full window: as it was');
});

// The bar: the star a badge over the card's top-left corner, and no room
// under the last row (the card's 6px under it read as the text sitting high).
test("super compact puts the star on the card's corner as a badge and leaves no room under the goals", () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local function bar()
	GF.Layout()
	local r = GF.rows[1]
	local p, rel, rp = GF.mini.Menu:GetPoint(1)
	return { corner = rel == P.card and p .. " " .. rp, badge = GF.mini.Menu:GetWidth() == 25, under = math.floor(P.card:GetHeight() - r:GetHeight() + 0.5) }
end
Polestar.Set("ui.minimal", true)
local mini = bar()
Polestar.Set("ui.guideTextSize", 1.5)
Polestar.Set("guideWindow.goalSize", 1.4)
local big = bar()
emit({ mini = mini, big = big })`) }).emitted.at(-1);
	assert.deepEqual([out.mini.corner, out.mini.badge], ['CENTER TOPLEFT', true], "the star a badge on the card's corner");
	assert.deepEqual([out.big.corner, out.big.badge], ['CENTER TOPLEFT', true], 'and still there with bigger goals');
	assert.equal(out.mini.under, 0, 'no room under the last row in super compact');
});

// The goal's row is the whole bar: a press and drag on it moves the window there (its click skipped), not in the
// full window nor locked; the live goal marked by the rim of its ground, not the row's light.
test("super compact moves the window by its goal's row and marks the goal by its ground's rim, not a light", () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local function drag()
	GF.Layout()
	stub.advance(0.1)
	local r = GF.rows[1]
	local started, start = false, GF.DragStart
	GF.DragStart = function(...) started = true; return start(...) end
	stub.cursor = { 500, 500 }
	stub.RunScript(r, "OnMouseDown", "LeftButton")
	stub.cursor = { 540, 470 }
	stub.advance(0.1)
	stub.RunScript(r, "OnMouseUp", "LeftButton")
	GF.DragStart = start
	-- The click that ends the press: no aim after a move.
	local aimed, aim = false, GF.AimGoal
	GF.AimGoal = function(...) aimed = true; return aim(...) end
	stub.RunScript(r, "OnClick", "LeftButton")
	GF.AimGoal = aim
	-- A right-click after it: the row's menu, the last move forgotten.
	local menu, show = false, Polestar.Widgets.ShowMenu
	Polestar.Widgets.ShowMenu = function(owner) menu = owner == r end
	stub.RunScript(r, "OnMouseDown", "RightButton")
	stub.RunScript(r, "OnMouseUp", "RightButton")
	stub.RunScript(r, "OnClick", "RightButton")
	Polestar.Widgets.ShowMenu = show
	return { moved = started, skipped = not aimed, menu = menu }
end
local function lit()
	local l = rawget(GF.rows[1].Mark, "psLit")
	return l and l:IsShown() and l:GetAlpha() or false
end
local res = { full = drag(), fullLit = lit() }
Polestar.Set("ui.minimal", true)
res.mini, res.miniLit = drag(), lit()
Polestar.Set("ui.locked", true)
res.locked = drag()
emit(res)`) }).emitted.at(-1);
	assert.deepEqual(out.mini, { moved: true, skipped: true, menu: true }, 'super compact: the goal row drags the window, its click skipped; a right-click after still opens its menu');
	assert.deepEqual([out.full, out.locked], [{ moved: false, skipped: false, menu: true }, { moved: false, skipped: false, menu: true }], 'not in the full window, nor locked: a click there aims');
	assert.deepEqual([out.fullLit, out.miniLit], [1, false], "no light on the live goal in super compact: its ground's rim marks it");
});

// Super compact's goal bar (UI/GuideFramePill.lua): the window bare, the goal on a ground of its own and While
// you're here plain text, the menu button (Polestar's star) a small badge over the ground's top-left corner on a
// disc, the tick box at the goal's right edge. The Pill bar (ui.minimalPill) rounds the ground's corners; off,
// they are square. With no step on screen, the window's ground again.
test('super compact puts each goal on a ground over a bare window, rounded with the pill bar, the star on its corner', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local function pills()
	GF.Layout()
	stub.advance(1)
	local r = GF.rows[1]
	local p = rawget(r, "psPill")
	local _, rel, _, menuX, menuY = GF.mini.Menu:GetPoint(1)
	local hereRows, herePills = 0, 0
	for _, h in ipairs(P.here.Rows) do
		if h:IsShown() then
			hereRows = hereRows + 1
			local hp = rawget(h, "psPill")
			if hp and hp.rim.top:IsShown() then herePills = herePills + 1 end
		end
	end
	local m = GF.Metrics()
	local checkX = select(4, r.Check:GetPoint(1))
	local checkLeft = F:GetWidth() + checkX - m.check
	-- The badge: a disc in the theme's ground ringed in the accent, its glyph small.
	local b = GF.mini.Menu
	local badgeDrawn = b.Ring:IsShown() and b.Disc:IsShown()
	r.Alt:Show()
	GF.Layout()
	local alt, _, _, altX = r.Alt:GetPoint(1)
	local altGap = -altX + (r.Alt:GetWidth() - r.Alt.Icon:GetWidth()) / 2 + checkX - m.check
	r.Alt:Hide()
	GF.Layout()
	local drawn = 0
	for _, t in ipairs({ GF.mini:GetRegions() }) do if t:IsShown() then drawn = drawn + 1 end end
	return { bare = F.psBare or false, pill = p and p.rim.top:IsShown() or false, round = p and p.rim.c.TOPLEFT:GetTexture() ~= p.rim.top:GetTexture() or false, lit = p and p.lit or false, alt = alt, drawn = drawn,
		badgeDrawn = badgeDrawn, altGap = altGap,
		menuAtCorner = rel == P.card and menuX, tickEdge = -checkX <= m.pad,
		fullW = px(P.card:GetWidth()) == px(F:GetWidth()), icon = GF.mini.Menu.psIconName,
		textW = px(r.Text:GetWidth()), clear = px(checkLeft - 4 - (m.textX + r.Text:GetWidth())), hereRows = hereRows, herePills = herePills,
		panel = select(4, P.here.Panel:GetVertexColor()), ring = P.here.psRing and P.here.psRing:IsShown() or false,
		mark = r.Mark:IsShown() and select(4, r.Mark:GetPoint(1)) .. "/" .. select(5, r.Mark:GetPoint(1)) or false,
		starSize = b.Icon:GetWidth(),
		mid = select(3, r.Icon:GetPoint(1)) .. "/" .. select(3, r.Check:GetPoint(1)) }
end
Polestar.Set("ui.minimal", true)
local res = { slim = pills() }
-- The full window: the arrow's mark at the row's edge.
Polestar.Set("ui.minimal", false)
GF.Layout()
res.fullMark = GF.rows[1].Mark:IsShown() and select(4, GF.rows[1].Mark:GetPoint(1)) .. "/" .. select(5, GF.rows[1].Mark:GetPoint(1)) or false
GF.rows[1].Alt:Show()
GF.Layout()
res.fullAlt = select(1, GF.rows[1].Alt:GetPoint(1))
GF.rows[1].Alt:Hide()
Polestar.Set("ui.minimal", true)
Polestar.Set("ui.minimalPill", true)
res.pill = pills()
Polestar.Engine.SetGuide(nil)
stub.advance(0.6)
GF.Layout()
res.noguide = F.psBare or false
Polestar.Engine.SetGuide("test/here")
stub.advance(0.6)
Polestar.Set("ui.minimalPill", false)
res.back = pills()
emit(res)`) }).emitted.at(-1);
	const { slim, pill, back } = out;
	assert.deepEqual([slim.bare, slim.pill, slim.round, slim.lit, slim.fullW], [true, true, false, true, true], 'the slim bar: a bare window, the live goal on a lit square ground');
	assert.deepEqual([pill.tickEdge, pill.fullW], [true, true], 'the tick box at the right edge, the goal full width');
	for (const g of [slim, pill]) assert.ok(g.menuAtCorner >= 0 && g.menuAtCorner <= 3, `the star on the card's corner, at most 3 px in (${g.menuAtCorner})`);
	assert.deepEqual([slim.mid, pill.mid, back.mid], ['LEFT/RIGHT', 'LEFT/RIGHT', 'LEFT/RIGHT'], "the glyph and the tick box on the goal's middle on both bars");
	assert.deepEqual([slim.badgeDrawn, pill.badgeDrawn, slim.starSize], [true, true, 19], 'the star on its disc on both bars');
	assert.deepEqual([slim.alt, pill.alt, out.fullAlt], ['RIGHT', 'RIGHT', 'TOPRIGHT'], "the row's other buttons on the goal's middle with the tick box in super compact, on the first line in the full window");
	assert.deepEqual([slim.drawn, pill.drawn], [0, 0], 'no hairline by the star on either bar');
	for (const [bar, g] of [['slim', slim], ['pill', pill]]) {
		assert.ok(Math.abs(g.altGap - 8) <= 0.5, `${bar}: the ↻ glyph 8 px from the tick box (${g.altGap})`);
	}
	assert.ok(pill.clear >= 0, `the goal's text stops short of the tick box (${pill.clear} px)`);
	assert.ok(pill.hereRows >= 1 && pill.herePills === 0, `no While you are here row on a pill (${pill.herePills}/${pill.hereRows})`);
	assert.deepEqual([pill.panel, pill.ring, slim.panel, slim.ring], [0, true, 0, true], 'no panel behind them on either bar; a ring by their heading');
	assert.equal(out.noguide, false, 'with no step on screen the window has its ground');
	assert.deepEqual([back.bare, back.pill, back.round, back.icon], [true, true, false, 'emblem'], 'off again: the square ground');
	assert.equal(back.textW, slim.textW);
	assert.deepEqual([slim.mark, out.fullMark], [false, '0/-3'], "no arrow's mark in super compact (the ground's rim marks the goal); at the edge in the full window");
});

// Two people in one step: the full window reads the second on a "Then:" line;
// super compact shows the first person's goal alone.
test('super compact shows only the goals in front of you, no Then lines', () => {
	const [out] = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: `
w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.setLevel(5)
w.setZone("Elwynn Forest", "")
w.moveTo(1429, 47.6, 70.0)
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/then", pack = "test", title = "Then", minLevel = 1, maxLevel = 10, steps = {
	{ title = "Northshire", goals = {
		{ t = "accept", quest = 783, title = "A Threat Within", npc = 823, npcName = "Deputy Willem", map = 1429, x = 48, y = 42 },
		{ t = "accept", quest = 5261, title = "Eagan Peltskinner", npc = 196, npcName = "Eagan Peltskinner", map = 1429, x = 48, y = 40 },
	} },
	{ title = "Wolves", goals = { { t = "kill", target = "Young Wolf", npc = 299, count = 8, quest = 33, oi = 1, map = 1429, x = 60, y = 60 } } },
} })
Polestar.CharState().welcomeSeen = 1
stub.login()
Polestar.Engine.SetGuide("test/then")
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
Polestar.Set("ui.shown", true)
local GF, P = Polestar.UI.GuideFrame, Polestar.UI.GuideFrame.parts
local function texts()
	local seen = {}
	local function walk(f)
		if not f:IsShown() then return end
		for _, r in ipairs({ f:GetRegions() }) do
			if r.GetText and r:IsShown() and r:GetText() and r:GetText() ~= "" then seen[#seen + 1] = r:GetText() end
		end
		for _, c in ipairs({ f:GetChildren() }) do walk(c) end
	end
	walk(P.card)
	return table.concat(seen, "\\n")
end
GF.Render(); GF.Layout(); stub.advance(1)
local out = { full = texts() }
Polestar.Set("ui.minimal", true)
stub.advance(1)
out.mini = texts()
emit(out)` }).emitted;
	assert.match(out.full, /Then:/, 'the full window names the next person on a Then line');
	assert.match(out.mini, /A Threat Within/, 'super compact keeps the goal in front of you');
	assert.doesNotMatch(out.mini, /Then:|Eagan Peltskinner/, 'and leaves the next person out');
});

// A walk of waypoints (Mount Hyjal's way in): the full window lists every one;
// super compact the one the arrow leads to, then the next once it is reached.
test('super compact shows one goal, the next one once it is done', () => {
	const [out] = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: `
w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.setLevel(5)
w.setZone("Elwynn Forest", "")
w.moveTo(1429, 47.6, 70.0)
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/walk", pack = "test", title = "Walk", minLevel = 1, maxLevel = 10, steps = {
	{ title = "The way in", goals = {
		{ t = "goto", map = 1429, x = 40, y = 40, text = "The road" },
		{ t = "goto", map = 1429, x = 30, y = 30, text = "The mouth" },
		{ t = "goto", map = 1429, x = 20, y = 20, text = "Into the zone" },
	} },
	{ title = "Wolves", goals = { { t = "kill", target = "Young Wolf", npc = 299, count = 8, quest = 33, oi = 1, map = 1429, x = 60, y = 60 } } },
} })
Polestar.CharState().welcomeSeen = 1
stub.login()
Polestar.Engine.SetGuide("test/walk")
stub.advance(0.6)
Polestar.Set("ui.shown", true)
local GF = Polestar.UI.GuideFrame
local function rows()
	GF.Render(); GF.Layout(); stub.advance(1)
	local t = {}
	for _, r in ipairs(GF.rows) do if r:IsShown() then t[#t + 1] = r.Text:GetText() end end
	return t
end
local out = { full = rows() }
Polestar.Set("ui.minimal", true)
Polestar.Set("ui.minimalPill", true)
out.mini = rows()
w.moveTo(1429, 40, 40)
stub.advance(1)
out.next = rows()
-- A skin takes the current goal off the list (Skin API hooks.guideTakes): the first goal left shows instead.
local T = Polestar.Theme
local hookValue = T.SkinHookValue
T.SkinHookValue = function(name, goal, ...)
	if name == "guideTakes" then return true, goal.index == 2 or nil end
	return hookValue(name, goal, ...)
end
out.taken = rows()
emit(out)` }).emitted;
	assert.equal(out.full.length, 3, `the full window lists the walk (${out.full.join(' | ')})`);
	assert.equal(out.mini.length, 1, `super compact one goal (${out.mini.join(' | ')})`);
	assert.match(out.mini[0], /The road/);
	assert.equal(out.next.length, 1, `still one goal (${out.next.join(' | ')})`);
	assert.match(out.next[0], /The mouth/, 'the next waypoint once the first is reached');
	assert.equal(out.taken.length, 1, `a skin taking the current goal leaves the next one (${out.taken.join(' | ')})`);
	assert.doesNotMatch(out.taken[0], /The mouth/);
});

// One quest, two kinds to kill (#6660): super compact shows the one in front of you; with All objectives
// (ui.minimalGoals) every open one but the step's notes, all on one lit pill (the card's), none on its own; a
// finished one leaves.
test('super compact with All objectives lists every open goal of the step on one pill', () => {
	const [out] = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: `
w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.setLevel(5)
w.setZone("Elwynn Forest", "")
w.moveTo(1429, 47.6, 70.0)
w.onQuest(900, { { required = 20, fulfilled = 4 }, { required = 20, fulfilled = 15 } }, "Two Kinds")
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/both", pack = "test", title = "Both", minLevel = 1, maxLevel = 10, steps = {
	{ title = "Two kinds", goals = {
		{ t = "note", text = "Kill wolves and kobolds for their pelts" },
		{ t = "goto", map = 1429, x = 40, y = 40, text = "The kobold camp" },
		{ t = "kill", target = "Young Wolf", npc = 299, count = 20, quest = 900, oi = 1, map = 1429, x = 60, y = 60 },
		{ t = "kill", target = "Kobold Vermin", npc = 6, count = 20, quest = 900, oi = 2, map = 1429, x = 47.6, y = 35.1 },
	} },
	{ title = "Wolves", goals = { { t = "kill", target = "Young Wolf", npc = 299, count = 8, quest = 33, oi = 1, map = 1429, x = 60, y = 60 } } },
} })
Polestar.CharState().welcomeSeen = 1
stub.login()
Polestar.Engine.SetGuide("test/both")
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
Polestar.Set("ui.shown", true)
local GF = Polestar.UI.GuideFrame
local function rows()
	GF.Render(); GF.Layout(); stub.advance(1)
	local t, lit, pills, rowsH = {}, 0, 0, 0
	for _, r in ipairs(GF.rows) do
		if r:IsShown() and r.psGoal then
			t[#t + 1] = r.Text:GetText()
			rowsH = rowsH + r:GetHeight()
			local p = rawget(r, "psPill")
			if p and p.rim.top:IsShown() then pills = pills + 1 end
			if p and p.rim.top:IsShown() and p.lit then lit = lit + 1 end
		end
	end
	local card = GF.parts.card
	local cp = rawget(card, "psPill")
	return { texts = t, lit = lit, pills = pills, card = cp and cp.rim.top:IsShown() or false, cardLit = cp and cp.lit or false,
		covers = card:GetHeight() + 0.5 >= rowsH }
end
local out = { full = rows() }
Polestar.Set("ui.minimal", true)
out.mini = rows()
Polestar.Set("ui.minimalGoals", true)
out.all = rows()
Polestar.Set("ui.minimal", false)
out.back = rows()
Polestar.Set("ui.minimal", true)
w.progress(900, 2, 20)
stub.advance(1)
out.oneLeft = rows()
emit(out)` }).emitted;
	const names = (r) => r.texts.join(' | ');
	assert.equal(out.full.texts.length, 4, `the full window lists the note, the waypoint and both (${names(out.full)})`);
	assert.equal(out.mini.texts.length, 1, `super compact, off by default: one goal (${names(out.mini)})`);
	assert.equal(out.all.texts.length, 2, `All objectives: both kinds (${names(out.all)})`);
	assert.match(names(out.all), /Young Wolf/);
	assert.match(names(out.all), /Kobold Vermin/);
	assert.doesNotMatch(names(out.all), /pelts|kobold camp/, 'no note or Go to line');
	assert.deepEqual([out.all.pills, out.all.card, out.all.cardLit, out.all.covers], [0, true, true, true], 'one lit pill round both, none of their own');
	assert.deepEqual([out.mini.pills, out.mini.lit, out.mini.card], [1, 1, false], 'one goal: its own lit pill');
	assert.deepEqual([out.oneLeft.pills, out.oneLeft.lit, out.oneLeft.card], [1, 1, false], 'one left: back on its own pill');
	assert.equal(out.oneLeft.texts.length, 1, `a finished kind leaves (${names(out.oneLeft)})`);
	assert.match(names(out.oneLeft), /Young Wolf/);
	assert.equal(out.back.texts.length, out.full.texts.length, 'out of super compact the setting does nothing');
});

// Atlas dresses While you're here as a card of its own; in super compact it leaves it to Polestar: the count on
// the heading, every row, the heading where Polestar puts it, and no panel behind it (Atlas gives its faded panel
// back solid; Polestar paints it again).
test('under Atlas, super compact keeps While you are here counted and plain', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', { name: 'Polestar_Skins', files: ['Skins/Atlas/Atlas.lua', 'Layouts/Atlas/Atlas.lua'] }],
		script: SCRIPT.replace('emit(out)', `
Polestar.Set("ui.skin", "atlas")
Polestar.Theme.SetLayout("atlas")
Polestar.Set("ui.compact", true)
local full = snap()
Polestar.Set("ui.minimal", true)
local mini = snap()
local _, rel = P.here.Label:GetPoint(1)
Polestar.Set("ui.minimalPill", true)
local pill = snap()
emit({ full = full, mini = mini, pill = pill, labelOnBody = rel == P.here.Body, failed = Polestar.Theme.LayoutInfo("atlas").failed or false })`) }).emitted.at(-1);
	assert.equal(out.failed, false, 'no hook failed');
	assert.match(out.mini.label, new RegExp(`^While you're here \\(${out.full.rows}\\)$`), `the heading counts the rows (${out.mini.label})`);
	assert.equal(out.labelOnBody, true, 'the heading stays on its body');
	assert.deepEqual([out.mini.rows, out.pill.rows], [out.full.rows, out.full.rows], 'every row shows on both bars');
	assert.deepEqual([out.mini.panel, out.pill.panel], [0, 0], 'no panel behind it on either bar');
});

// Atlas in super compact: an optional goal stays in the window, under its one-goal rule (no Optional card over
// it), and on a step with no goal the header's title keeps clear of the star's badge on the card's corner.
test('under Atlas, super compact keeps optional goals in the window and the title clear of the star', () => {
	const [out] = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', { name: 'Polestar_Skins', files: ['Skins/Atlas/Atlas.lua', 'Layouts/Atlas/Atlas.lua'] }], script: `
w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.setLevel(5)
w.setZone("Elwynn Forest", "")
w.moveTo(1429, 47.6, 70.0)
w.onQuest(33, { { required = 8, fulfilled = 2 } }, "Wolves Across the Border")
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/atlas", pack = "test", title = "Atlas", minLevel = 1, maxLevel = 10, steps = {
	{ title = "Wolves", goals = {
		{ t = "kill", target = "Young Wolf", npc = 299, count = 8, quest = 33, oi = 1, map = 1429, x = 60, y = 60 },
		{ t = "goto", map = 1429, x = 40, y = 40, text = "The side path", optional = true },
	} },
	{ title = "The Maclure Vineyards: kill these as you go by on the road", goals = { { t = "kill", target = "Kobold Vermin", npc = 6, count = 10, quest = 999, oi = 1, map = 1429, x = 47.6, y = 35.1 } } },
} })
Polestar.CharState().welcomeSeen = 1
stub.login()
Polestar.Engine.SetGuide("test/atlas")
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
Polestar.Set("ui.shown", true)
Polestar.Set("ui.skin", "atlas")
Polestar.Theme.SetLayout("atlas")
Polestar.Set("ui.minimal", true)
Polestar.Set("ui.minimalPill", true)
local GF = Polestar.UI.GuideFrame
local function draw() GF.Render(); GF.Layout(); stub.advance(1); GF.Layout() end
draw()
local out = { rows = {}, cards = {} }
for _, r in ipairs(GF.rows) do if r:IsShown() then out.rows[#out.rows + 1] = r.Text:GetText() end end
local function texts(f, list)
	for _, rg in ipairs({ f:GetRegions() }) do
		if rg:GetObjectType() == "FontString" and rg:IsVisible() and (rg:GetText() or "") ~= "" then list[#list + 1] = rg:GetText() end
	end
	for _, c in ipairs({ f:GetChildren() }) do if c:IsVisible() then texts(c, list) end end
end
if PolestarGuideFrameCards then texts(PolestarGuideFrameCards, out.cards) end
Polestar.Engine.Goto(2)
draw()
local name, star = GF.parts.person.Name, GF.mini.Menu
out.person = GF.parts.person:IsShown()
-- The title's top-left corner, in the card, out of the badge's disc (centred on its point, star:GetPoint).
local _, _, _, nx, ny = name:GetPoint(1)
local _, _, _, px, py = GF.parts.person:GetPoint(1)
local sp, srel, srp, sx, sy = star:GetPoint(1)
local dx, dy = px + nx - sx, py + ny - sy
out.cw, out.starAt, out.clear = GF.parts.card:GetWidth(), srel == GF.parts.card and sp .. " " .. srp, math.sqrt(dx * dx + dy * dy) >= star:GetWidth() / 2
out.failed = Polestar.Theme.LayoutInfo("atlas").failed or false
out.n, out.rows, out.cards = #out.rows, table.concat(out.rows, " | "), table.concat(out.cards, " | ")
emit(out)` }).emitted;
	assert.equal(out.failed, false, "no hook failed");
	assert.equal(out.n, 1, `one goal, the one in front of you (${out.rows})`);
	assert.match(out.rows, /Young Wolf/);
	assert.doesNotMatch(out.cards, /side path/i, "no card over the window repeats it");
	assert.equal(out.person, true, 'a step with no goal shows its header');
	assert.ok(out.cw > 200, `the card has its width (${out.cw})`);
	assert.equal(out.starAt, 'CENTER TOPLEFT', "the star's badge on the card's corner");
	assert.equal(out.clear, true, 'the title clear of the badge');
});

// Super compact has no tabs, navigator or goal highlight to dress: a game look's art for them (Blizzard's damage meter
// header over the navigator, the highlight under the live goal, which a pill's round ends would stick out of) has
// nothing to sit on there; the goal's own ground and its rim mark it.
test('super compact leaves the game looks\' header bar and lit-goal art out', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local function art()
	local kit = P.strip.psSkin and P.strip.psSkin.kit
	local row = GF.rows[1].psSkin and GF.rows[1].psSkin.kit
	return {
		header = kit and kit.stripHost and kit.stripHost:IsShown() or false,
		lit = GF.rows[1].psKitLit and true or false,
		litShown = row and row.rowLit and row.rowLit:IsShown() or false,
	}
end
local res = {}
for _, skin in ipairs({ "blizzard", "classic" }) do
	Polestar.Set("ui.minimal", false)
	Polestar.Set("ui.skin", skin)
	GF.Render(); GF.Layout(); stub.advance(1)
	res[skin .. "Full"] = art()
	Polestar.Set("ui.minimal", true)
	GF.Render(); GF.Layout(); stub.advance(1)
	res[skin .. "Mini"] = art()
	Polestar.Set("ui.minimalPill", true)
	GF.Render(); GF.Layout(); stub.advance(1)
	res[skin .. "Pill"] = art()
	Polestar.Set("ui.minimalPill", false)
end
emit(res)`) }).emitted[0];
	assert.equal(out.blizzardFull.header, true, "the full window: Blizzard's header bar over the navigator");
	for (const skin of ['blizzard', 'classic']) {
		assert.deepEqual([out[`${skin}Full`].lit, out[`${skin}Full`].litShown], [true, true], `${skin}: the full window lights the live goal with the game's art`);
		for (const bar of ['Mini', 'Pill']) {
			const a = out[`${skin}${bar}`];
			assert.deepEqual([a.header, a.lit, a.litShown], [false, false, false], `${skin} on the ${bar === 'Mini' ? 'slim' : 'pill'} bar: no header bar, no lit-goal art`);
		}
	}
});

// The transparent style stands super compact's goals on the world in every look: plain outlined text, no ground or
// rim behind them (Classic, Blizzard and Forever drew the goal's ground edge to edge). The standard style gives it back.
test('super compact in the transparent style draws no ground behind the goal in any look', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local function ground()
	GF.Render(); GF.Layout(); stub.advance(1)
	local p = rawget(GF.rows[1], "psPill")
	local shown = false
	if p then
		for _, s in ipairs({ p.rim, p.ground }) do
			for _, t in pairs(s.c) do shown = shown or t:IsShown() end
			shown = shown or s.top:IsShown() or s.bottom:IsShown() or s.mid:IsShown()
		end
	end
	return { ground = shown, bare = F.psBare or false, outline = select(3, GF.rows[1].Text:GetFont()) or "" }
end
local res = {}
Polestar.Set("ui.minimal", true)
for _, skin in ipairs({ "polestar", "classic", "blizzard", "forever" }) do
	Polestar.Set("ui.skin", skin)
	for _, bar in ipairs({ "slim", "pill" }) do
		Polestar.Set("ui.minimalPill", bar == "pill")
		Polestar.Set("ui.style", "transparent")
		res[skin .. "/" .. bar .. "/clear"] = ground()
		Polestar.Set("ui.style", "standard")
		res[skin .. "/" .. bar .. "/standard"] = ground()
	end
end
emit(res)`) }).emitted.at(-1);
	for (const skin of ['polestar', 'classic', 'blizzard', 'forever']) {
		for (const bar of ['slim', 'pill']) {
			const clear = out[`${skin}/${bar}/clear`], standard = out[`${skin}/${bar}/standard`];
			assert.deepEqual([clear.ground, clear.bare], [false, true], `${skin}, ${bar} bar, transparent: no ground behind the goal on a bare window`);
			assert.match(clear.outline, /OUTLINE/, `${skin}, ${bar} bar, transparent: the goal's text outlined`);
			assert.equal(standard.ground, true, `${skin}, ${bar} bar, standard: the goal on its ground`);
		}
	}
});

// Super compact's tick box is the house box with its tick in every game look, not the look's check box art (Classic's
// dark square at the goal's right end); the full window gets the art back.
test('super compact draws the goal\'s tick box plain in every game look, the art back in the full window', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local function box()
	GF.Render(); GF.Layout(); stub.advance(1)
	local d = GF.rows[1].Check.psSkin
	local k = d.kit
	return { art = k and k.check and k.check:IsShown() or false, box = d.box and d.box:IsShown() or false }
end
local res = {}
for _, skin in ipairs({ "classic", "blizzard", "forever" }) do
	Polestar.Set("ui.minimal", false)
	Polestar.Set("ui.skin", skin)
	res[skin .. "/full"] = box()
	Polestar.Set("ui.minimal", true)
	res[skin .. "/slim"] = box()
	Polestar.Set("ui.minimalPill", true)
	res[skin .. "/pill"] = box()
	Polestar.Set("ui.minimalPill", false)
	Polestar.Set("ui.minimal", false)
	res[skin .. "/back"] = box()
end
emit(res)`) }).emitted.at(-1);
	for (const skin of ['classic', 'blizzard', 'forever']) {
		for (const bar of ['slim', 'pill']) {
			assert.deepEqual(out[`${skin}/${bar}`], { art: false, box: true }, `${skin}, ${bar} bar: the house tick box, no check box art`);
		}
		assert.equal(out[`${skin}/back`].box, false, `${skin}: out of super compact the house box goes`);
	}
	for (const skin of ['classic', 'blizzard']) {
		for (const at of ['full', 'back']) {
			assert.deepEqual(out[`${skin}/${at}`], { art: true, box: false }, `${skin}, the full window (${at}): the look's check box art`);
		}
	}
});

// Super compact's and the transparent style's buttons are their glyph alone in every look: Classic's red close art
// comes off While you're here's and the banner's ×, and comes back with the standard style.
test('super compact and the transparent style draw their close buttons as the plain glyph, not a game look\'s art', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
Polestar.Fire("TAB_CLOSED", "test/gone")
local function look(b)
	local k = b.psSkin and b.psSkin.kit
	return { art = k and k.closeN and k.closeN:IsShown() or false, glyph = b.Icon:GetAlpha() }
end
local function both()
	GF.Render(); GF.Layout(); stub.advance(1)
	return { here = look(P.here.Rows[1].Close), banner = look(P.banner.Close) }
end
Polestar.Set("ui.minimal", false)
Polestar.Set("ui.skin", "classic")
local res = { full = both() }
Polestar.Set("ui.minimal", true)
res.mini = both()
Polestar.Set("ui.minimal", false)
res.back = both()
Polestar.Set("ui.style", "transparent")
res.clear = both()
Polestar.Set("ui.style", "standard")
res.again = both()
emit(res)`) }).emitted[0];
	for (const part of ['here', 'banner']) {
		assert.deepEqual(out.full[part], { art: true, glyph: 0 }, `the full window: Classic's close art on the ${part}'s ×`);
		assert.deepEqual(out.mini[part], { art: false, glyph: 1 }, `super compact: the ${part}'s × is the plain glyph`);
		assert.deepEqual(out.back[part], { art: true, glyph: 0 }, `out of the mode: the ${part}'s close art is back`);
		assert.deepEqual(out.clear[part], { art: false, glyph: 1 }, `transparent: the ${part}'s × is the plain glyph`);
		assert.deepEqual(out.again[part], { art: true, glyph: 0 }, `standard again: the ${part}'s close art is back`);
	}
});

// A skin's art for the window's title (Aurora's curtain over the band) is for a window with a title: on the bare
// window (super compact on a step) it would hang over the world; where the window keeps its ground again (no guide
// open) the curtain comes back.
test('super compact leaves a skin\'s title art off the bare window and gives it back with the ground', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', { name: 'Polestar_Skins', files: ['Skins/Aurora/Aurora.lua'] }], script: SCRIPT.replace('emit(out)', `
local function curtain()
	local own = Polestar.Theme.SkinKit.store(F)
	return own.curtain and own.curtain:IsShown() or false
end
local res = {}
Polestar.Set("ui.skin", "aurora")
GF.Render(); GF.Layout(); stub.advance(1)
res.full = curtain()
Polestar.Set("ui.minimal", true)
GF.Render(); GF.Layout(); stub.advance(1)
res.mini, res.bare = curtain(), F.psBare
Polestar.Engine.SetGuide(nil)
stub.advance(0.6)
GF.Layout()
res.noguide, res.noguideBare = curtain(), F.psBare
Polestar.Engine.SetGuide("test/here")
stub.advance(0.6)
GF.Render(); GF.Layout(); stub.advance(1)
res.again = curtain()
res.failed = Polestar.Theme.SkinInfo and Polestar.Theme.SkinInfo("aurora") and Polestar.Theme.SkinInfo("aurora").failed or false
emit(res)`) }).emitted[0];
	assert.equal(out.full, true, "the full window: Aurora's curtain over the band");
	assert.deepEqual([out.bare, out.mini], [true, false], 'super compact on a step: a bare window, no curtain');
	assert.deepEqual([out.noguideBare, out.noguide], [false, true], 'no guide open: the window has its ground and its curtain back');
	assert.equal(out.again, false, 'a step again: the curtain goes');
	assert.equal(out.failed, false, 'no hook failed');
});

// A heads-up card (UI/ClassToast.lua: "Buy scrolls", "Show me the auctioneer") on super compact's window is not a
// framed card over the window: it is a plain line in the notices stack, its icon runs the card's action, × drops it.
test("super compact draws a heads-up card as a plain notice line, its icon the action and × the dismissal", () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], script: SCRIPT.replace('emit(out)', `
local CT, B = Polestar.UI.ClassToast, P.banner
local ran, later = 0, 0
local function card()
	return { kind = "test", icon = "Interface\\\\Icons\\\\INV_Misc_Note_01", iconColor = "accent", head = "AUCTION HOUSE", title = "Buy Scrolls",
		act = { label = "Show me the auctioneer", run = function() ran = ran + 1 return true end }, later = { label = "Got it", run = function() later = later + 1 end } }
end
local res = {}
Polestar.Set("ui.minimal", true)
GF.Render(); GF.Layout(); stub.advance(1)
Polestar.Set("ui.classCardSound", true)
local sounds = #stub.sounds
CT.ShowCard(card())
CT.ShowCard(card())
res.sounds = #stub.sounds - sounds
stub.advance(1)
local frame = CT.frame
res.frameShown = frame and frame:IsShown() or false
res.banner, res.text, res.close, res.act = B:IsShown(), B.Text:GetText(), B.Close:IsShown(), B.OneAct and B.OneAct:IsShown() or false
res.fill = B.Fill:IsShown()
res.jump = B.Jump:IsShown()
B.OneAct:Click()
res.ran = ran
B.Close:Click()
stub.advance(1)
res.later, res.current, res.bannerAfter = later, CT.current ~= nil, B:IsShown() and B.psKind or false
-- Out of super compact the same card is a frame again.
CT.ShowCard(card())
stub.advance(1)
Polestar.Set("ui.minimal", false)
GF.Render(); GF.Layout(); stub.advance(1)
res.fullFrame = CT.frame:IsShown()
res.fullKind = B:IsShown() and B.psKind or false
emit(res)`) }).emitted[0];
	assert.equal(out.frameShown, false, 'no framed card over the window');
	assert.equal(out.sounds, 1, 'the line plays the card sound once, as the card does');
	assert.deepEqual([out.banner, out.text, out.close, out.act], [true, 'Buy Scrolls', true, true], 'one notice line with its icon as a button and a ×');
	assert.deepEqual([out.fill, out.jump], [false, false], 'plain: no tint, no big action button');
	assert.equal(out.ran, 1, 'the icon runs the card action');
	assert.deepEqual([out.later, out.current, out.bannerAfter], [1, false, false], '× dismisses the card and the line goes');
	assert.equal(out.fullFrame, true, 'the full window shows the card as a frame again');
	assert.notEqual(out.fullKind, 'headsup', 'no line in the full window');
});
