'use strict';
// A minimap addon that crops the square minimap canvas (EllesmereUI's Rectangular map, its WoW Forever square under
// a title bar) masks off a strip top and bottom and says so with the minimap's hit rect insets. Pins.MinimapFace
// tracks the shown part without enabling SetClipsChildren(true) (which hides child frames' textures in WoW: Forever):
// edge pins stop at the shown edge instead of the canvas rim, non-edge pins inside a cropped strip are hidden, and a
// round map keeps the whole canvas unclipped.
// Runs the real Core/Init.lua + Nav/Nav.xml against tests/lua/stub_nav.lua.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('a cropped square minimap never clips MinimapFace and stops edge pins at its shown edge', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `local P, nav = Polestar.Pins, stub.nav
nav.viewRadius = 200
-- A pin 600 yd north of the player: past the rim, so an edge layer clamps it.
local m, x, y = nav.mapPoint(600, 0)
P.SetLayer("test.edge", { { map = m, x = x, y = y, icon = "map:rare", color = { 1, 1, 1, 1 } } },
	{ world = false, minimap = true, edge = true })
local function look()
	stub.advance(0.5)
	local f = P.GetMinimapFrames("test.edge")[1]
	local face = P.MinimapFace()
	local _, _, _, _, top = face:GetPoint(1)
	local _, _, _, _, py = f:GetPoint(1)
	return { y = py, onFace = f:GetParent() == face, clips = face:DoesClipChildren(), top = top }
end
local r = { round = look() }
GetMinimapShape = function() return "SQUARE" end
Minimap:SetHitRectInsets(0, 0, 17.5, 17.5)
r.cropped = look()
Minimap:SetHitRectInsets(0, 0, 0, 0)
r.square = look()
emit(r)`,
	}).emitted[0];
	const half = 70; // the stub minimap is 140 px
	assert.equal(out.round.onFace, true, 'pins draw on the face');
	assert.equal(out.round.clips, false, 'a round minimap is not clipped');
	assert.ok(out.round.y > half - 17.5 && out.round.y < half, `round: at the canvas rim (${out.round.y})`);
	assert.equal(out.cropped.clips, false, 'MinimapFace never clips children on a square minimap');
	assert.equal(out.cropped.top, -17.5, 'the face leaves the cropped strip off');
	assert.ok(out.cropped.y < half - 17.5, `cropped: inside the shown edge (${out.cropped.y})`);
	assert.ok(out.cropped.y > half - 17.5 - 15, `cropped: at the shown edge (${out.cropped.y})`);
	assert.equal(out.square.clips, false, 'uncropped square minimap never clips children');
	assert.ok(out.square.y > half - 17.5, `the crop gone: back at the canvas rim (${out.square.y})`);
	assert.equal(out.square.top, 0);
});

// WoW: Forever draws no Line region inside a frame that clips its children, so the route line's frame hangs on the
// Minimap outside the face, and the strokes keep inside a cropped square map's shown part themselves.
test('route strokes stop at a cropped square minimap\'s shown edge, with no clipping frame over them', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml', 'Maps/RouteStrokes.lua'] }],
		login: true,
		script: `local S = Polestar.RouteStrokes
-- A walk from the player 1000 yd north, far past the top of a 200 yd view.
local path = S.Path("walk", { { 1, 0, 0 }, { 1, 1000, 0 } })
local function top(style, square, cropY)
	local buffer = S.New()
	S.Minimap(buffer, { path }, { c = 1, x = 0, y = 0, radius = 200, facing = 0, width = 140, height = 140, scale = 1,
		square = square, cropX = 0, cropY = cropY, style = style, colors = { walk = { 1, 1, 1 } } })
	local y = -math.huge
	for i = 1, buffer.n do y = math.max(y, buffer.y1[i], buffer.y2[i]) end
	return y
end
GetMinimapShape = function() return "SQUARE" end
Minimap:SetHitRectInsets(0, 0, 17.5, 17.5)
stub.advance(0.5)
local clipped, f = false, Polestar.Pins.MinimapCover(3, true)
while f do clipped = clipped or f.clips == true; f = f:GetParent() end
emit({ line = top("line", true, 17.5), dots = top(nil, true, 17.5), whole = top("line", true, 0),
	round = top("line", false, 17.5), faceClips = Polestar.Pins.MinimapFace():DoesClipChildren(), coverClipped = clipped })`,
	}).emitted[0];
	assert.ok(out.line <= -17.5 && out.line > -17.5 - 6, `the line stops at the shown edge (${out.line})`);
	assert.ok(out.dots <= -17.5 && out.dots > -17.5 - 12, `the dots stop at the shown edge (${out.dots})`);
	assert.ok(out.whole > -17.5, `uncropped: up to the canvas rim (${out.whole})`);
	assert.ok(out.round > -17.5, `a round map has no crop (${out.round})`);
	assert.equal(out.faceClips, false, 'the face never clips children on a square map');
	assert.equal(out.coverClipped, false, 'the route line\'s frame has no clipping frame over it');
});

// EllesmereUI moves the Minimap out of MinimapCluster a frame after it loads. A frame anchored to the Minimap before
// the move has no size in the client and draws nothing (the route line's frame: no line on the minimap); the face and
// the covers on it are anchored again once the move is seen.
test('the minimap moving to another parent leaves the face and its covers drawable', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `local P, nav = Polestar.Pins, stub.nav
nav.viewRadius = 200
local m, x, y = nav.mapPoint(50, 0)
P.SetLayer("test.near", { { map = m, x = x, y = y, icon = "map:rare", color = { 1, 1, 1, 1 } } },
	{ world = false, minimap = true })
stub.advance(0.5)
local cover = P.MinimapCover(3)
local before = cover:IsRectValid()
Minimap:SetParent(CreateFrame("Frame", nil, UIParent))
local stale = cover:IsRectValid()
stub.advance(0.5)
emit({ before = before, stale = stale, face = P.MinimapFace():IsRectValid(), cover = cover:IsRectValid() })`,
	}).emitted[0];
	assert.equal(out.before, true);
	assert.equal(out.stale, false, 'the stub models the stale anchor');
	assert.equal(out.face, true, 'the face is anchored again');
	assert.equal(out.cover, true, 'the cover is anchored again');
});

// WoW: Forever hides textures drawn on child frames inside a SetClipsChildren(true) child of Minimap (which broke
// minimap pins as well as covers on square minimaps). Neither MinimapFace nor any MinimapCover clips child frames.
test('minimap pins and covers have no clipping ancestor on a square minimap', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `local P, nav = Polestar.Pins, stub.nav
nav.viewRadius = 200
local m, x, y = nav.mapPoint(50, 0)
P.SetLayer("test.pin", { { map = m, x = x, y = y, icon = "map:rare", color = { 1, 1, 1, 1 } } },
	{ world = false, minimap = true })
GetMinimapShape = function() return "SQUARE" end
Minimap:SetHitRectInsets(0, 0, 17.5, 17.5)
stub.advance(0.5)
local face = P.MinimapFace()
local function ancestorClips(f)
	local p = f:GetParent()
	while p do
		if p.DoesClipChildren and p:DoesClipChildren() then return true end
		p = p:GetParent()
	end
	return false
end
local defaultCover = P.MinimapCover(2)
local openCover = P.MinimapCover(2, true)
local pinFrame = assert(P.GetMinimapFrames("test.pin")[1], "expected minimap pin frame")
emit({
	faceClips = face:DoesClipChildren(),
	pinAncestorClips = ancestorClips(pinFrame),
	defaultAncestorClips = ancestorClips(defaultCover),
	openAncestorClips = ancestorClips(openCover),
	defaultParentIsMinimap = defaultCover:GetParent() == Minimap,
	openParentIsMinimap = openCover:GetParent() == Minimap,
})`,
	}).emitted[0];
	assert.equal(out.faceClips, false, 'MinimapFace never clips children on a square map');
	assert.equal(out.pinAncestorClips, false, 'minimap pin frames have no clipping ancestor');
	assert.equal(out.defaultAncestorClips, false, 'MinimapCover has no clipping ancestor');
	assert.equal(out.openAncestorClips, false, 'open MinimapCover has no clipping ancestor');
	assert.equal(out.defaultParentIsMinimap, true, 'MinimapCover parents directly to Minimap');
	assert.equal(out.openParentIsMinimap, true, 'open MinimapCover parents directly to Minimap');
});

// Without SetClipsChildren(true) on MinimapFace, drawMinimap() hides non-edge pins whose projected position falls
// outside the cropped shown face so they never bleed over a minimap addon's title bar or clock, and restores them
// when the crop is removed.
test('non-edge pins inside a cropped square minimap strip are hidden and return when uncropped', () => {
	const out = runAddon({
		stubs: ['stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }],
		login: true,
		script: `local P, nav = Polestar.Pins, stub.nav
nav.viewRadius = 200
-- Minimap is 140x140 (half = 70 px, 70/200 = 0.35 px/yd).
-- 80 yd north -> y = 28 (inside 70 - 17.5 = 52.5); 170 yd north/south -> y = +/-59.5 (inside cropped strip).
-- 170 yd east -> x = 59.5 (used to check non-square width crop math).
local m1, x1, y1 = nav.mapPoint(80, 0)
local m2, x2, y2 = nav.mapPoint(170, 0)
local m3, x3, y3 = nav.mapPoint(-170, 0)
local m4, x4, y4 = nav.mapPoint(0, -170)
P.SetLayer("test.nonedge", {
	{ map = m1, x = x1, y = y1, icon = "map:rare", tooltip = "inside", color = { 1, 1, 1, 1 } },
	{ map = m2, x = x2, y = y2, icon = "map:rare", tooltip = "north", color = { 1, 1, 1, 1 } },
	{ map = m3, x = x3, y = y3, icon = "map:rare", tooltip = "south", color = { 1, 1, 1, 1 } },
	{ map = m4, x = x4, y = y4, icon = "map:rare", tooltip = "east", color = { 1, 1, 1, 1 } },
}, { world = false, minimap = true })
local function shownNames()
	stub.advance(0.5)
	local names = {}
	for _, f in ipairs(P.GetMinimapFrames("test.nonedge")) do
		names[#names + 1] = f.pin.tooltip
	end
	table.sort(names)
	return names
end
local r = { round = shownNames() }
GetMinimapShape = function() return "SQUARE" end
Minimap:SetHitRectInsets(0, 0, 17.5, 17.5)
r.cropped = shownNames()
-- Non-square minimap (180x140, halfW = 90, halfH = 70): east at x = 59.5 stays inside 90 - 15 = 75,
-- but is hidden once side insets reach 35 (90 - 35 = 55).
Minimap:SetSize(180, 140)
Minimap:SetHitRectInsets(15, 15, 17.5, 17.5)
r.wideMild = shownNames()
Minimap:SetHitRectInsets(35, 35, 17.5, 17.5)
r.wideTight = shownNames()
Minimap:SetSize(140, 140)
Minimap:SetHitRectInsets(0, 0, 0, 0)
r.uncropped = shownNames()
emit(r)`,
	}).emitted[0];
	assert.deepEqual(out.round, ['east', 'inside', 'north', 'south'], 'round minimap shows all pins within reach');
	assert.deepEqual(out.cropped, ['east', 'inside'], 'cropped square minimap hides north/south pins in masked strip');
	assert.deepEqual(out.wideMild, ['east', 'inside'], 'non-square width uses width/2 - cropX so east stays visible');
	assert.deepEqual(out.wideTight, ['inside'], 'tighter side crop hides east pin outside width/2 - cropX');
	assert.deepEqual(out.uncropped, ['east', 'inside', 'north', 'south'], 'removing crop restores all pins');
});
