'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function follow(script) {
	return runAddon({
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.lua', 'Nav/Follow.lua'] }],
		script: `
			local F = Polestar.Nav.follow
			local function path(xs, ys, zs, reach, hill, sight, join, clearReach)
				local n, s = #xs, {}
				local left = { [n] = 0 }
				for i = n - 1, 1, -1 do
					left[i] = left[i + 1] + math.sqrt((xs[i + 1] - xs[i])^2 + (ys[i + 1] - ys[i])^2)
				end
				F.Reset(s)
				F.Mark(xs, ys, zs, left, n, s)
				return function(x, y, stop)
					return F.Step(xs, ys, zs, left, n, s, x, y, stop, join, sight, hill or false, reach, clearReach)
				end, s, left
			end
			${script}
		`,
	}).emitted[0];
}

test('a later lift preserves both turns into an earlier passage', () => {
	const xs = follow(`
		local xs, ys, zs = {0, 5, 10, 15, 20, 25, 30}, {0, 1, 1, 0, 0, 0, 0}, {8, 8, 8, 8, 8, 8, 80}
		xs.covered = { [3] = true, [4] = true }
		xs.boarding = { [7] = true }
		F.Smooth(xs, ys, zs, 7, function() return true end)
		emit({xs[2],xs[3]})
	`);
	assert.deepEqual(xs, [5, 10]);
});

test('a walk to a lift cannot advance onto the shaft before boarding', () => {
	const [idx, along, x, y] = follow(`
		local xs = {0, 20, 20, 50}
		xs.boarding = { [3] = true }
		local aim, state = path(xs, {0, 0, 6, 6}, {1, 1, 122, 122}, nil, true)
		-- Beside the ramp, closer to the landing overhead.
		local x,y = aim(18, 4, 2)
		emit({state.idx, state.along, x, y})
	`);
	assert.deepEqual([idx, along, x, y], [2, 18, 20, 0]);
});

test('a first stop at a lift still holds when the old line has no boarding label', () => {
	const result = follow(`
		local aim = path({0, 0, 0, 0}, {6, 0, -60, -600}, {247.6, 348.3, 348, 350}, nil, true)
		local x,y = aim(9, 6, 1)
		emit({x, y})
	`);
	assert.deepEqual(result, [0, 6]);
});

test('moving while a walk loads keeps its first boarding point on the departure deck', () => {
	const result = follow(`
		local xs = {0, 0, 0, 0}
		xs.boarding = { [2] = true }
		local aim, state = path(xs, {6, 0, -60, -600}, {247.6, 348.3, 348, 350}, nil, true)
		local x,y = aim(9, 6, 1)
		local u,v = aim(0, 14, 1)
		emit({x, y, u, v, state.along, state.off})
	`);
	assert.deepEqual(result, [0, 6, 0, 6, 0, 8]);
});

test('a sheltered bend survives a clear overhead line and keeps its place after shortening the approach', () => {
	const result = follow(`
		local function clear() return true end
		local function walk(covered)
			local xs = {0, 15, 50, 50, 80}
			local ys = {0, 0, 0, 10, 10}
			local zs = {3, 3, 3, 3, 3}
			if covered then xs.covered = { [3] = true } end
			local n = F.Smooth(xs, ys, zs, #xs, clear, true)
			local aim = path(xs, ys, zs, clear, true, clear)
			return { n, xs.covered and xs.covered[2] or false, aim(37, 0) }
		end
		emit({ walk(true), walk(false) })
	`);
	assert.deepEqual(result[0], [3, true, 50, 0]);
	assert.equal(result[1][0], 2, 'the same open road can still go straight to the end');
});

test('keep the line inside a tunnel without pulling an open road back to its centre', () => {
	const [inside, outside] = follow(`
		local function walk(covered)
			local xs = {0, 80, 120}
			if covered then xs.covered = { [2] = true } end
			local aim = path(xs, {0, 0, 0}, {3, 3, 3}, nil, true)
			return { aim(10, 3) }
		end
		emit({ walk(true), walk(false) })
	`);
	assert.ok(inside[0] > 35 && outside[0] > 35);
	assert.equal(inside[1], 0);
	assert.equal(outside[1], 3);
});

test('a step just short of a covered turn takes the next piece without passing a stop', () => {
	const [before, near, stop] = follow(`
		local function walk(x, stop)
			local xs = {0, 20, 20, 60}
			xs.covered = { [2] = true }
			local aim = path(xs, {0, 0, 10, 10}, {3, 3, 3, 3}, nil, true)
			return { aim(x, 0, stop) }
		end
		emit({ walk(19), walk(19.97), walk(19.97, 2) })
	`);
	assert.deepEqual(before, [20, 0]);
	assert.deepEqual(near, [20, 10]);
	assert.deepEqual(stop, [20, 0]);
});

test('a clear line over a tunnel cannot skip a bend still several segments away', () => {
	const targets = follow(`
		local function test(x, y, sight, join)
			local xs = {0, 15, 25, 35, 35, 65}
			xs.covered = { [4] = true, [5] = true }
			local aim, state = path(xs, {0, 0, 0, 0, 15, 15}, {3, 3, 3, 3, 3, 3}, nil, true, sight, join)
			state.sightAt = sight and 65 or nil
			return { aim(x, y) }
		end
		local function clear() return true end
		emit({test(10, 0, clear, 50), test(10, 0), test(30, -16, clear)})
	`);
	for (const [x, y] of targets) {
		assert.ok(x > 10 && x <= 35);
		assert.equal(y, 0);
	}
});

test('a straight tunnel ramp keeps moving forward across height samples', () => {
	const [before, after] = follow(`
		local xs = {0, 20, 40, 40, 60}
		xs.covered = { true, true, true, true }
		local aim = path(xs, {0, 0, 0, 12, 12}, {3, 5, 6, 6, 6}, nil, true)
		emit({{aim(19.9, 3)}, {aim(20, 3)}})
	`);
	assert.deepEqual(before, [40, 0]);
	assert.deepEqual(after, before);
});

test('a hillside sampled twice at a tunnel entrance does not send the walk back to the previous cell', () => {
	const [approach, stop] = follow(`
		local d = 25 / 6
		local function walk(stop)
			local xs = {0, -d, 0, 2*d, 3*d, 9*d}
			xs.covered = { [4]=true, [5]=true }
			local aim = path(xs, {0, 0, 0, 6*d, 7*d, 14*d}, {124, 122, 121, 96, 92, 86}, nil, true)
			return { aim(0, 0, stop) }
		end
		emit({ walk(), walk(2) })
	`);
	assert.ok(approach[1] > 0 && approach[1] <= 25, 'keep moving down to the first covered bend');
	assert.ok(stop[0] < -4 && stop[1] === 0, 'keep an explicit stop on the step out');
});

test('the approach and exit of a passage keep their corners when a longer open path is shortened', () => {
	const result = follow(`
		local xs = {0, 10, 20, 20, 40, 40, 70, 90}
		local ys = {0, 0, 0, 8, 8, 0, 0, 0}
		local zs = {3, 3, 3, 3, 3, 3, 3, 3}
		xs.covered = { [4]=true, [5]=true }
		local n = F.Smooth(xs, ys, zs, #xs, function() return true end, true)
		local marks = {}
		for i=1,8 do if xs.covered[i] then marks[#marks+1]=i end end
		xs.covered = nil
		emit({n, xs, ys, marks})
	`);
	assert.deepEqual(result, [6, [0, 20, 20, 40, 40, 90], [0, 0, 8, 8, 0, 0], [3, 4]]);
});

test('the arrow leads around a hairpin before turning back along the far side', () => {
	const walk = follow(`
		-- Two parallel corridors separated by a wall ending at x = 30.
		local function clear(x, y, tx, ty)
			if y >= 2 or ty <= 2 then return true end
			return x + (tx - x) * (2 - y) / (ty - y) >= 30 - 1e-7
		end
		local aim = path({0, 30, 30, -10}, {0, 0, 9, 9}, {0, 0, 0, 0}, clear)
		local x, y = 22, 0
		for i = 1, 50 do
			local ax, ay = aim(x, y)
			if not ax then break end
			assert(clear(x, y, ax, ay), "aim through wall at " .. x .. ", " .. y)
			local d = math.sqrt((ax - x)^2 + (ay - y)^2)
			assert(d > 0.01, "stalled at the bend")
			local t = math.min(1, 1.4 / d)
			x, y = x + (ax - x) * t, y + (ay - y) * t
		end
		emit({ x = x, y = y })
	`);
	assert.ok(Math.hypot(walk.x + 10, walk.y - 9) <= 5, 'follow the return leg to its end');
});

test('a folded staircase keeps the descent ahead even when a line across floors looks clear', () => {
	const [x, y] = follow(`
		local aim = path({0, 20, 20, 16, 16, 12, 12, 12, 8, 0, 0, -36},
			{0, 0, 4, 4, 0, 0, 4, 4, -4, -4, -12, -12},
			{64, 62, 62, 60, 60, 59, 58, 56, 57, 57, 57, 57}, function() return true end)
		emit({ aim(6, 0) })
	`);
	assert.ok(x >= 16 && y >= 0, `aim toward the stairs before doubling back (${x}, ${y})`);
});

test('a short turn back down the Undercity ramp never aims at the player’s feet', () => {
	const [x, y] = follow(`
		local aim = path({0, 0, 0, -8, -12}, {4, 0, 4, 0, -21}, {-51, -55, -54, -58, -62})
		emit({ aim(0, 2 + 1e-12) })
	`);
	assert.deepEqual([x, y], [0, 0], 'reach the turn before heading back');
});

test('coincident landing points give way to the next drop only at the bend', () => {
	const { before, near, on } = follow(`
		local aim = path({0, 20, 20, 0, -30}, {0, 0, 0, 10, 10}, {10, 10, 7, -20, -20})
		local before = { aim(12, 0) }
		local near = { aim(19.99, 0) }
		local on = { aim(20 - 1e-10, 0) }
		emit({ before = before, near = near, on = on })
	`);
	assert.deepEqual(before, [20, 0]);
	assert.deepEqual(near, [0, 10], 'a fraction of a yard short is already on the landing');
	assert.deepEqual(on, [0, 10], 'leave the landing and stop at the floor change');
});

test('the Burning Steppes descent leads to the next bend before returning to the same spot lower down', () => {
	const [x, y] = follow(`
		local d = 25 / 6
		local aim = path({0, -d, -d, 0, 0, 0, 0, d}, {0, 0, d, 0, d, 0, d, 0},
			{188, 187, 185, 185, 182, 181, 180, 178}, function() return true end, true)
		emit({ aim(0, 0) })
	`);
	assert.ok(x < -4 && Math.abs(y) < 0.01, `reach the first bend (${x}, ${y})`);
});

test('a later point in sight above a Moonglade turn cannot pin the arrow to that turn', () => {
	const [x, y] = follow(`
		local d = 25 / 6
		local aim, s, left = path({0, 0, -d, 0, -d, 0, -d, -60}, {0, d, d, 0, 0, 0, -d, -d},
			{600, 598, 600, 601, 603, 604, 608, 600}, nil, true, function() return true end)
		s.sightX, s.sightY, s.sightAt = 0, 0, left[1] - left[6]
		emit({ aim(0, 0) })
	`);
	assert.ok(Math.abs(x) < 0.01 && y > 4, `follow the bend under the return leg (${x}, ${y})`);
});

test('the approach to a Moonglade corner keeps the last reachable aim when the far side leads straight back', () => {
	const [x, y] = follow(`
		local d = 25 / 6
		local aim = path({5*d, 0, -d, 0, 5*d, 10*d, 16*d}, {7*d, 0, -d, -2*d, -3.25*d, -4.5*d, -6*d},
			{650, 656, 652, 658, 666, 650, 670}, function(_, _, tx, ty)
				return tx == 0 and ty == 0
			end, true)
		emit({ aim(4.5, -1.65) })
	`);
	assert.ok(Math.hypot(x, y) < 0.01, `stay on the last reachable turn (${x}, ${y})`);
});

test('a hillside turn can fold over the start even when the path points are all distinct', () => {
	const [x, y] = follow(`
		local d = 25 / 6
		local aim = path({0, -d, 0, d, 2*d}, {0, -d/4, -d/4, 3*d/4, -d/4},
			{378, 376, 380, 386, 390}, function() return true end, true)
		emit({ aim(0, 0) })
	`);
	assert.ok(x < -4 && y < -1, `take the first checked piece of the climb (${x}, ${y})`);
});

test('beside a folded climb the next reachable turn takes over from a stationary shortcut', () => {
	const [x, y] = follow(`
		local d = 25 / 6
		local aim, s, left = path({-1.6, 0, -d, 0, d, 2*d}, {-3.57, -d/4, -d/4, -d/4, 3*d/4, -d/4},
			{377, 378, 376, 380, 386, 390}, function() return true end, true, function() return false end, 50)
		s.idx = 3 -- already on the second piece
		s.sightX, s.sightY, s.sightAt = 0, 0, left[1] - left[3]
		emit({ aim(0, 0) })
	`);
	assert.ok(x < -4 && y < -1, `keep the visible turn (${x}, ${y})`);
});

test('out of radius outdoors on a dense path advances 35 yd along the path instead of snapping sideways at the next vertex', () => {
	const [ax, ay, angle] = follow(`
		local xs, ys, zs = {}, {}, {}
		for i = 0, 20 do
			xs[i + 1], ys[i + 1], zs[i + 1] = i * 5, 0, 0
		end
		-- Player 40 yd beside a dense 5-yd-spaced path, right behind vertex (25, 0), with sight blocked.
		local aim = path(xs, ys, zs, nil, true, nil)
		local ax, ay = aim(24, 40)
		local deg = math.deg(math.atan2(40 - ay, ax - 24))
		emit({ ax, ay, deg })
	`);
	assert.ok(ax >= 58 && ax <= 60, `aim should advance ~35 yd along the path to x~59, got (${ax}, ${ay})`);
	assert.ok(Math.abs(ay) < 0.01, `aim stays on path y=0 (${ay})`);
	assert.ok(angle < 52, `angle back to path should be ~49 deg, not an 88 deg sideways snap (${angle})`);
});

test('out of radius fallback still stops at a stop chokepoint or a steep floor change', () => {
	const [stopAim, floorAim] = follow(`
		local xs, ys, zs = {0, 10, 20, 30, 60}, {0, 0, 0, 0, 0}, {0, 0, 0, 0, 0}
		local aimStop = path(xs, ys, zs, nil, true, nil)
		local sx, sy = aimStop(5, 40, 2) -- stop at index 2 (x = 10)
		local aimFloor = path({0, 10, 20, 30, 60}, {0, 0, 0, 0, 0}, {0, 0, 40, 40, 40}, nil, true, nil)
		local fx, fy = aimFloor(5, 40) -- steep floor jump at index 3 (x = 20)
		emit({ { sx, sy }, { fx, fy } })
	`);
	assert.deepEqual(stopAim, [10, 0], 'never passes stop chokepoint');
	assert.deepEqual(floorAim, [10, 0], 'never passes steep floor change');
});

test('drifting across BODY (24 to 30 yd) without sight fades the parallel offset smoothly instead of snapping', () => {
	const angles = follow(`
		local xs, ys, zs = {0, 40, 80, 120, 160, 200}, {0, 0, 0, 0, 0, 0}, {0, 0, 0, 0, 0, 0}
		local out = {}
		for _, off in ipairs({23, 24, 25, 26, 27, 29, 30}) do
			local aim = path(xs, ys, zs, nil, true, nil)
			local ax, ay = aim(40, off)
			out[#out + 1] = math.deg(math.atan2(off - ay, ax - 40))
		end
		emit(out)
	`);
	assert.ok(angles[0] < 0.1 && angles[1] < 0.1, `parallel within BODY (<=24 yd): ${angles}`);
	assert.ok(angles[2] - angles[1] < 8, `smooth transition from 24 to 25 yd (jump ${(angles[2] - angles[1]).toFixed(1)} deg): ${angles}`);
	for (let i = 1; i < angles.length; i++) {
		assert.ok(angles[i] >= angles[i - 1] - 0.01, `monotonic fade back toward path: ${angles}`);
	}
	assert.ok(angles[angles.length - 1] > 40, `fully pulling back toward path by BODY_FADE (30 yd): ${angles}`);
});

test('wide covered corridors carry aim parallel when unobstructed and pull back into narrow doorways', () => {
	const [openParallel, blockedWall] = follow(`
		local xs, ys, zs = {0, 20, 40, 60, 80}, {0, 0, 0, 0, 0}, {0, 0, 0, 0, 0}
		xs.covered = {true, true, true, true, true}
		local clearReach = function() return true end
		local aimOpen = path(xs, ys, zs, clearReach, true, nil)
		local ox, oy = aimOpen(10, 6)
		local wallReach = function(_, _, tx, ty) return math.abs(ty) < 2 end
		local aimWall = path(xs, ys, zs, wallReach, true, nil)
		local wx, wy = aimWall(10, 6)
		emit({ { ox, oy }, { wx, wy } })
	`);
	assert.ok(Math.abs(openParallel[1] - 6) < 0.5 && openParallel[0] >= 35, `wide covered corridor aims parallel straight ahead (${openParallel})`);
	assert.ok(Math.abs(blockedWall[1]) < 0.5, `narrow covered corridor with wall pulls cleanly back onto corridor center (${blockedWall})`);
});

test('covered straight ramps with small height-sample bends keep looking ahead instead of clamping to nearby vertices', () => {
	const [aimOnRamp, straightBlocked] = follow(`
		-- Covered ramp heading east with slight <10-deg micro-bends at height samples, player 5 yd south of center.
		local xs = {0, 10, 20, 30, 40, 50, 60}
		local ys = {0, 0.5, 0.2, 0.8, 0.4, 0.9, 0.5}
		local zs = {0, 2, 4, 6, 8, 10, 12}
		xs.covered = {true, true, true, true, true, true, true}
		local aim = path(xs, ys, zs, nil, true, nil)
		local ax, ay = aim(5, -5)
		-- Straight outdoor road with reach blocked by a roadside post: must not yank aim back to nearby vertex.
		local xs2, ys2, zs2 = {0, 10, 20, 30, 40, 50, 60}, {0, 0, 0, 0, 0, 0, 0}, {0, 0, 0, 0, 0, 0, 0}
		local blockedReach = function() return false end
		local aim2 = path(xs2, ys2, zs2, nil, true, blockedReach)
		local bx, by = aim2(5, -6)
		emit({ { ax, ay }, { bx, by } })
	`);
	assert.ok(aimOnRamp[0] >= 30, `covered ramp looks ahead past micro-bends instead of clamping at x=10 (${aimOnRamp})`);
	assert.ok(Math.abs(aimOnRamp[1]) < 2.5, `covered ramp aims calmly down the tunnel center (${aimOnRamp})`);
	assert.ok(straightBlocked[0] >= 30, `straight line with blocked reach does not yank aim back to x=10 (${straightBlocked})`);
});

test('on-path open-ground lookahead reaches up to 70 yd on straights while stopping at a real 90-degree corner', () => {
	const [farAim, cornerAim] = follow(`
		local clear = function() return true end
		-- Straight down -y to a 90-deg corner at (0, -70), then east to (200, -70)
		local xs, ys, zs = {0, 0, 200}, {0, -70, -70}, {0, 0, 0}
		local aimFar = path(xs, ys, zs, nil, true, clear)
		local fx, fy = aimFar(0, 0) -- 70 yd before corner
		local aimNear = path(xs, ys, zs, nil, true, clear)
		local nx, ny = aimNear(0, -30) -- 40 yd before corner: must stop at corner, not cut diagonally
		emit({ { fx, fy }, { nx, ny } })
	`);
	assert.ok(Math.abs(farAim[0]) < 0.1 && farAim[1] <= -69.9, `aims 70 yd straight to the corner (${farAim})`);
	assert.ok(Math.abs(cornerAim[0]) < 0.1 && cornerAim[1] <= -69.9 && cornerAim[1] >= -70.1, `stops at the 90-deg corner instead of cutting across (${cornerAim})`);
});

test('on-path lookahead tapers from 70 yd to 40 yd inside the final 70 yd so a blocked endpoint does not stop short', () => {
	const [ax, ay] = follow(`
		-- Straight path of 100 yd where the final 8 yd (x > 92) is inside a blocked cave mouth.
		local xs, ys, zs = {0, 75, 100}, {0, 0, 0}, {0, 0, 0}
		local sight = function(_, _, x) return x <= 92 end
		local aim = path(xs, ys, zs, nil, true, sight)
		-- At x = 50 (50 yd left, between LOOK_END=40 and LOOK_AHEAD=70), cap must be 50+40=90 (visible!),
		-- not 50+70=120 overshooting the blocked endpoint x=100 and falling back to vertex x=75.
		emit({ aim(50, 0) })
	`);
	assert.ok(ax >= 89.5 && ax <= 90.5, `aims smoothly to x=90 along the approach instead of stopping at x=75 (${ax}, ${ay})`);
	assert.ok(Math.abs(ay) < 0.01, `stays on path (${ay})`);
});

test('unloaded clearReach never authorizes covered curve release or parallel offset, and ramp/terrain marks stay protected', () => {
	const [nilCurve, nilPar, rampHold, terrainHold] = follow(`
		local xs = {0, 20, 40, 60}
		local ys = {0, 0, 9.3, 18.6}
		local zs = {0, 0, 0, 0}
		local permissiveWall = function() return true end
		local coldTile = function() return nil end
		local clear = function() return true end

		xs.covered = {true, true, true, true}
		local a1 = path(xs, ys, zs, permissiveWall, true, nil, nil, coldTile)
		local x1, y1 = a1(10, 0) -- 10 yd before 25 deg curve on cold tile: must hold (20, 0)

		local xsS, ysS, zsS = {0, 20, 40, 60, 80}, {0, 0, 0, 0, 0}, {0, 0, 0, 0, 0}
		xsS.covered = {true, true, true, true, true}
		local a2 = path(xsS, ysS, zsS, permissiveWall, true, nil, nil, coldTile)
		local x2, y2 = a2(10, 6) -- cold tile parallel offset must stay on corridor center (y=0)

		xs.covered = {"ramp", "ramp", "ramp", "ramp"}
		local a3 = path(xs, ys, zs, clear, true, nil, nil, clear)
		local x3, y3 = a3(10, 0) -- boarding ramp must hold (20, 0)

		xs.covered = {"terrain", "terrain", "terrain", "terrain"}
		local a4 = path(xs, ys, zs, clear, true, nil, nil, clear)
		local x4, y4 = a4(10, 0) -- terrain turn must hold (20, 0)

		emit({ {x1, y1}, {x2, y2}, {x3, y3}, {x4, y4} })
	`);
	assert.ok(Math.abs(nilCurve[0] - 20) < 0.1 && Math.abs(nilCurve[1]) < 0.1, `cold tile holds covered curve at (20,0), got ${nilCurve}`);
	assert.ok(Math.abs(nilPar[1]) < 0.1, `cold tile refuses covered parallel shift, got ${nilPar}`);
	assert.ok(Math.abs(rampHold[0] - 20) < 0.1 && Math.abs(rampHold[1]) < 0.1, `boarding ramp holds (20,0), got ${rampHold}`);
	assert.ok(Math.abs(terrainHold[0] - 20) < 0.1 && Math.abs(terrainHold[1]) < 0.1, `terrain turn holds (20,0), got ${terrainHold}`);
});

test('covered parallel offset tapers smoothly into a protected stop without a sudden sideways snap', () => {
	const [maxStepDeg, atStop] = follow(`
		local xs, ys, zs = {0, 20, 40, 60, 80}, {0, 0, 0, 0, 0}, {0, 0, 0, 0, 0}
		xs.covered = {true, true, true, true, true}
		xs.detail = { [2] = true }
		local clear = function() return true end
		local aim = path(xs, ys, zs, clear, true, nil, nil, clear)
		local prevAng, maxStep = nil, 0
		local lastX, lastY
		for x = 0, 15 do
			local ax, ay = aim(x, 6, 2)
			local ang = math.deg(math.atan2(ay - 6, ax - x))
			if prevAng then
				local d = math.abs((ang - prevAng + 540) % 360 - 180)
				if d > maxStep then maxStep = d end
			end
			prevAng = ang
			lastX, lastY = ax, ay
		end
		emit({ maxStep, { lastX, lastY } })
	`);
	assert.ok(maxStepDeg < 10, `max 1-yard aim change approaching stop must stay smooth (< 10 deg), got ${maxStepDeg.toFixed(1)} deg`);
	assert.ok(Math.abs(atStop[0] - 20) < 0.1 && Math.abs(atStop[1]) < 0.1, `by REACH before stop aim converges cleanly to (20,0), got ${atStop}`);
});

test('parallel lane shift never collapses aim onto the player feet near a corner (#6769)', () => {
	const minDist = follow(`
		local xs, ys, zs = {0, 30, 30, 30}, {0, 0, 30, 60}, {0, 0, 0, 0}
		local clear = function() return true end
		local minD = 999
		for _, covered in ipairs({false, true}) do
			if covered then xs.covered = {true, true, true, true} else xs.covered = nil end
			local aim = path(xs, ys, zs, covered and clear or nil, true, nil, nil, covered and clear or nil)
			for x = 10, 30, 2 do
				local ax, ay = aim(x, -8)
				if ax then
					local d = math.sqrt((ax - x) ^ 2 + (ay + 8) ^ 2)
					if d < minD then minD = d end
				end
			end
		end
		emit(minD)
	`);
	assert.ok(minDist >= 5, `parallel shift never shrinks aim below REACH (5 yd), got minDist=${minDist.toFixed(2)}`);
});
