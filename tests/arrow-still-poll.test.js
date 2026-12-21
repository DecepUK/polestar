'use strict';
// The arrow's stillness check (Nav/Arrow.lua, stillState: about ten client calls) ran every 0.05 s for as long as the
// player stood still. After a second still it now runs every 0.25 s; the client's PLAYER_STARTED_MOVING,
// PLAYER_STARTED_TURNING, PLAYER_STARTED_LOOKING, a zone or world event, a mount change and every setting or target
// change bring it back to 0.05 s at the next frame, as does a turn with no event (the facing is read every frame), and a teleport that fires none of them shows within one poll and a frame (0.27 s at 60 fps).
// Real Polestar addon, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local w, N = stub.world, Polestar.Nav
local A = N.arrow
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1429, 48, 42, 12)
Polestar.Set("nav.navRouting", false)
function GetUnitSpeed() return 0, 7, 7, 4.7 end
-- The stillness check's reads (UnitPosition), and the samples the arrow takes.
local reads, samples = 0, 0
local unitPosition = UnitPosition
UnitPosition = function(...)
	for level = 2, 4 do
		local info = debug.getinfo(level, "S")
		if info and info.source:find("Arrow.lua", 1, true) then reads = reads + 1 break end
	end
	return unitPosition(...)
end
local sample = N.Sample
N.Sample = function(...)
	if debug.getinfo(2, "S").source:find("Arrow.lua", 1, true) then samples = samples + 1 end
	return sample(...)
end
N.SetTarget(1429, 60, 60, "Goal A")
stub.advance(3) -- settled, and still for more than a second
${script}`,
	}).emitted[0];
}

test('standing still, the check slows to 4 Hz after a second', () => {
	const out = run(`
local r0 = reads
stub.advance(10)
emit({ reads = reads - r0 })`);
	assert.ok(out.reads <= 45, `${out.reads} reads in ten seconds still (0.05 s apart it was 200)`);
	assert.ok(out.reads >= 35, `${out.reads} reads: the slow poll still runs`);
});

test('the first second still keeps the 20 Hz check', () => {
	const out = run(`
w.moveTo(1429, 49, 42, 12)
stub.fire("PLAYER_STARTED_MOVING")
stub.advance(0.2)
stub.advance(0.3) -- still again
local r0 = reads
stub.advance(0.5)
emit({ reads = reads - r0 })`);
	assert.ok(out.reads >= 8, `${out.reads} reads in the half second after the stop`);
});

test('PLAYER_STARTED_MOVING, _TURNING, _LOOKING, a mount change and the zone and world events wake the check at the next frame', () => {
	const out = run(`
local woke = {}
for _, ev in ipairs({ "PLAYER_STARTED_MOVING", "PLAYER_STARTED_TURNING", "PLAYER_STARTED_LOOKING", "PLAYER_MOUNT_DISPLAY_CHANGED",
	"PLAYER_ENTERING_WORLD", "ZONE_CHANGED_NEW_AREA", "ZONE_CHANGED", "ZONE_CHANGED_INDOORS", "NEW_WMO_CHUNK" }) do
	stub.advance(1.3) -- in the slow poll again
	local r0 = reads
	stub.fire(ev)
	stub.advance(0.06)
	woke[ev] = reads - r0
end
emit(woke)`);
	for (const [ev, n] of Object.entries(out)) assert.ok(n >= 1, `${ev} brought the check back within a frame or two (${n} reads)`);
});

test('the arrow follows a move with the event, and a teleport with no event within the slow poll', () => {
	const out = run(`
-- With the event: the next frame.
w.moveTo(1429, 52, 42, 12)
stub.fire("PLAYER_STARTED_MOVING")
local s0 = samples
stub.advance(0.06)
local withEvent = samples - s0
stub.advance(2)
-- No event at all (a teleport, a summon on the same map): inside the slow poll, 0.25 s.
w.moveTo(1429, 30, 42, 12)
s0 = samples
stub.advance(0.3)
local noEvent = samples - s0
stub.advance(2)
-- A turn with no event (the keyboard's): the facing is read every frame, so the check is back within two.
w.facing = 2.5
s0 = samples
stub.advance(0.04, 1/60)
local turn = samples - s0
emit({ withEvent = withEvent, noEvent = noEvent, turn = turn })`);
	assert.ok(out.withEvent >= 1, 'the move event brings the sample at the next frame');
	assert.ok(out.noEvent >= 1, 'a teleport with no event is sampled within 0.3 s');
	assert.ok(out.turn >= 1, 'a turn with no event is sampled within two frames');
});

test('turning from a standstill with no event turns the arrow in the same frame, and the check slows again after it', () => {
	const out = run(`
Polestar.Set("nav.arrowStyle", "3d") -- the sheet's frame for an angle: Nav.ArrowBlend
stub.advance(3)
local angle
local blend = N.ArrowBlend
N.ArrowBlend = function(a, ...) angle = a return blend(a, ...) end
local facings = 0
local getFacing = GetPlayerFacing
GetPlayerFacing = function(...)
	for level = 2, 5 do
		local info = debug.getinfo(level, "S")
		if info and info.source:find("Arrow.lua", 1, true) then facings = facings + 1 break end
	end
	return getFacing(...)
end
stub.advance(1, 1/60)
local each = facings
-- One frame after a turn of half a radian: the arrow has turned with it.
stub.advance(0.05, 1/60)
angle = nil
w.facing = (w.facing or 0) + 0.5
stub.advance(1/60, 1/60)
local sameFrame = angle ~= nil
local from = angle
w.facing = w.facing + 0.5
stub.advance(1/60, 1/60)
local by = from and angle and (from - angle) % (2 * math.pi) or false
stub.advance(3, 1/60)
-- A keyboard turn: a little each frame, no event. The check is back at 20 Hz while it lasts.
local r0 = reads
for i = 1, 60 do w.facing = (w.facing or 0) + 0.02 stub.advance(1/60, 1/60) end
local turning = reads - r0
stub.advance(2, 1/60)
r0 = reads
stub.advance(10, 1/60)
emit({ each = each, sameFrame = sameFrame, by = by, turning = turning, after = reads - r0 })`);
	assert.ok(out.each >= 55, `${out.each} facing reads in 60 frames of standing still: one a frame`);
	assert.equal(out.sameFrame, true, 'the arrow turned in the frame of the turn');
	assert.ok(Math.abs(out.by - 0.5) < 0.01, `turned by ${out.by}, the player by 0.5`);
	assert.ok(out.turning >= 12, `${out.turning} checks in a second of turning`);
	assert.ok(out.after <= 45, `${out.after} checks in the ten seconds after it: the slow poll again`);
});

test('a new target and a setting change still wake the check at once', () => {
	const out = run(`
local s0 = samples
N.SetTarget(1429, 70, 70, "Goal B")
local atTarget = samples - s0
stub.advance(1.5)
s0 = samples
Polestar.Set("nav.arrowScale", 1.5)
stub.advance(0.06)
emit({ atTarget = atTarget, atSetting = samples - s0 })`);
	assert.ok(out.atTarget >= 1);
	assert.ok(out.atSetting >= 1);
});

test('3D arrows use HD as soon as the sprite outgrows its native cell (#6116)', () => {
	const out = run(`
local d = A.BuildDial(A.frame)
local lk = A.ReadLook({})
local function sheet(px)
	Polestar.Theme.PixelsPerUnit = function() return px / (A.DIAL * 1.5) end
	A.PaintDial(d, lk, "3d", "travel", 0, 300, "Goal")
	return d.hd
end
emit({ sheet(96), sheet(102), sheet(115.2), sheet(126), sheet(144), sheet(96) })`);
	assert.deepEqual(out, [false, false, true, true, true, false]);
});

test('both 3D frames and their highlights point at the same heading throughout a blend (#6116)', () => {
	const out = run(`
local d = A.BuildDial(A.frame)
local lk, step = A.ReadLook({}), 2 * math.pi / 100
local worst, highlights = 0, true
for _, k in ipairs({ 10.25, 10.75, 11.25, 11.5, 99.75, 0.25, -0.5, 0 }) do
	local a = k * step
	A.PaintDial(d, lk, "3d", "travel", a, 300, "Goal")
	local function errorAt(f, t)
		return math.abs((f * step + t:GetRotation() - a + math.pi) % (2 * math.pi) - math.pi)
	end
	worst = math.max(worst, errorAt(d.shownFrame, d.sheet), errorAt(d.nextFrame, d.sheet2))
	highlights = highlights and d.sheet:GetRotation() == d.sheetSpec:GetRotation()
		and d.sheet2:GetRotation() == d.sheetSpec2:GetRotation()
end
emit({ worst = worst, highlights = highlights })`);
	assert.ok(out.worst < 0.0002, JSON.stringify(out));
	assert.equal(out.highlights, true);
});

test('calm arrow turning eases world bearing smoothly and filters sub-2-degree walking jitter without lagging player facing', () => {
	const out = run(`
local drawn
local blend = N.ArrowBlend
N.ArrowBlend = function(a, ...) drawn = a return blend(a, ...) end
Polestar.Set("nav.arrowStyle", "3d")
Polestar.Set("nav.arrowTurn", "smooth")
w.facing = 0.25
stub.advance(2, 1/60)
local a0 = drawn
-- Tiny 0.02 rad (< 0.035 rad deadband) aim jitter while walking on the same route: arrow holds steady.
local baseSample = N.Sample
local jitterDelta = 0
N.Sample = function(...)
	local st, dist, ang, a, b, measured = baseSample(...)
	if ang and jitterDelta ~= 0 then
		ang = ang + jitterDelta
	end
	return st, dist, ang, a, b, measured
end
jitterDelta = 0.02
w.moveTo(1429, 48.01, 42, 12)
stub.fire("PLAYER_STARTED_MOVING")
stub.advance(0.2, 1/60)
local afterSmallJitter = drawn
-- Large 1.0 rad aim swing: critically damped smooth turn (omega = 9) eases calmly (~0.23 rad in 0.1 s, well under half the old omega = 20 jump).
jitterDelta = 1.0
w.moveTo(1429, 48.02, 42, 12)
stub.fire("PLAYER_STARTED_MOVING")
stub.advance(0.1, 1/60)
local afterBigSwing = drawn
local function angDiff(a, b)
	return math.abs((a - b + math.pi) % (2 * math.pi) - math.pi)
end
emit({
	turns = A.Turns,
	smallMove = angDiff(afterSmallJitter, a0),
	bigStep = angDiff(afterBigSwing, a0),
})
`);
	assert.deepEqual(out.turns, { snappy: 24, smooth: 9, gentle: 5 });
	assert.ok(out.smallMove < 0.005, `sub-2-degree jitter should be filtered, moved ${out.smallMove} rad`);
	assert.ok(out.bigStep > 0.05 && out.bigStep <= 0.30, `calm swing over 0.1 s expected in (0.05, 0.30] rad, got ${out.bigStep}`);
});
