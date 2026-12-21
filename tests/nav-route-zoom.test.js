'use strict';
// Maps/RouteLines: a zoom of the world map changes its scale on every frame. The strokes are laid out again at most every
// 0.1 s of it (the canvas scales them along in between), and once more as soon as the scale holds still.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('the route on the world map is laid out again a few times in a zoom, and right once it settles', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N, R = stub.world, Polestar.Nav, Polestar.RouteLines
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 20, 50, 12)
Polestar.Set("nav.routeLines", true)
Polestar.Set("nav.navRouting", false)
Polestar.Set("nav.travel", false)
Polestar.Set("ui.reduceMotion", true)
N.SetTarget(1429, 80, 50, "Goal")
stub.worldMapID = 1429
WorldMapFrame:GetCanvas():SetSize(1000, 668)
WorldMapFrame:Show()
stub.advance(2, 0.02)
local pin, sc = R.GetWorldFrame(), WorldMapFrame.ScrollContainer
local line = pin.lines[1]
local draws, was = 0, pin.SetSize
pin.SetSize = function(...) draws = draws + 1 return was(...) end
local function look()
	local s, t = R.GetStrokes("world"), {}
	for i = 1, s.n do t[i] = table.concat({ s.x1[i], s.y1[i], s.x2[i], s.y2[i], s.width[i] }, " ") end
	return table.concat(t, ";")
end
local out = { strokes = R.GetStrokes("world").n }
for i = 1, 60 do
	sc.currentScale, sc.zoomPercent = 1 + i / 30, i / 60
	stub.advance(0.02, 0.02)
end
out.zooming = draws
stub.advance(0.04, 0.02)
out.settled = draws - out.zooming
stub.advance(1, 0.02)
out.still = draws - out.zooming - out.settled
local settled = look()
R.Refresh() -- the same as laid out afresh
stub.advance(0.02, 0.02)
out.same = look() == settled
-- One step of the wheel: drawn on its own frame, once more at rest.
draws, sc.currentScale = 0, 2
stub.advance(0.02, 0.02)
out.step = draws
stub.advance(1, 0.02)
-- The canvas and its scale change on one frame (full screen and back): one layout then, one at rest.
draws, sc.currentScale = 0, 1.5
WorldMapFrame:GetCanvas():SetSize(1200, 800)
stub.advance(0.02, 0.02)
out.both = draws
stub.advance(1, 0.02)
out.bothRest = draws
emit(out)`,
	}).emitted;
	assert.ok(out.strokes > 0, 'a route is drawn');
	assert.ok(out.zooming >= 8 && out.zooming <= 13, `60 frames of zoom in 1.2 s: ${out.zooming} layouts`);
	assert.equal(out.settled, 1, 'once more when the scale holds still');
	assert.equal(out.same, true, 'the strokes as a fresh layout at that scale has them');
	assert.equal(out.still, 0, 'nothing more while the map stands still');
	assert.equal(out.step, 1, 'a single step shows at once');
	assert.equal(out.both, 1, 'a new size and scale on one frame: one layout');
	assert.equal(out.bothRest, 2);
});

test('with no clock the world map still lays out the route on show and on every frame of a zoom, without an error', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N, R = stub.world, Polestar.Nav, Polestar.RouteLines
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 20, 50, 12)
Polestar.Set("nav.routeLines", true)
Polestar.Set("nav.navRouting", false)
Polestar.Set("nav.travel", false)
Polestar.Set("ui.reduceMotion", true)
N.SetTarget(1429, 80, 50, "Goal")
stub.worldMapID = 1429
WorldMapFrame:GetCanvas():SetSize(1000, 668)
WorldMapFrame:Show()
stub.advance(2, 0.02)
WorldMapFrame:Hide()
stub.advance(0.1, 0.02)
local pin, sc = R.GetWorldFrame(), WorldMapFrame.ScrollContainer
local draws, was = 0, pin.SetSize
pin.SetSize = function(...) draws = draws + 1 return was(...) end
local clock = GetTime
GetTime = nil
local ok, err = pcall(function()
	WorldMapFrame:Show()
	stub.advance(0.1, 0.02)
end)
local out = { shown = draws, ok = ok, err = tostring(err) }
draws = 0
local ok2, err2 = pcall(function()
	for i = 1, 10 do
		sc.currentScale, sc.zoomPercent = 1 + i / 30, i / 60
		stub.advance(0.02, 0.02)
	end
end)
out.zoomed, out.ok2, out.err2 = draws, ok2, tostring(err2)
GetTime = clock
emit(out)`,
	}).emitted;
	assert.ok(out.shown >= 1, `shown: ${out.shown} layouts ${out.err}`);
	assert.ok(out.zoomed >= 10, `ten frames of zoom lay out at every frame: ${out.zoomed} ${out.err2}`);
});
