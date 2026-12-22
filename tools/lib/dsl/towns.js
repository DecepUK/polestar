'use strict';
// The same enemy guard disks as GroundSafety. Each profile is the player's side.
// Each disk holds two signed 24-bit coordinates in tenths of a yard and a radius index.
const { readFileSync } = require('node:fs');
const lua = readFileSync(require.resolve('../../../addon/Polestar/Nav/DangerHubs.lua'), 'utf8');
const radii = lua.match(/hubRadii=\{([^}]+)\}/)[1].split(',').map(Number);
const towns = new Map();
let map;
for (const line of lua.split('\n')) {
	if (line.startsWith('[')) map = Number(line.slice(1, line.indexOf(']')));
	const raw = line.match(/^(Alliance|Horde)=.*disks="([^"]+)"/);
	if (!raw) continue;
	const bytes = Buffer.from(raw[2].split('\\').slice(1).map(Number));
	const coord = (i) => (bytes.readUIntBE(i, 3) - 0x800000) / 10;
	const disks = [];
	for (let i = 0; i < bytes.length; i += 7) disks.push([coord(i), coord(i + 3), radii[bytes[i + 6] - 1]]);
	towns.set(map + raw[1], disks);
}

function outsideTowns(spots, frame, sides) {
	if (!frame || !spots?.some((s) => s.alt)) return spots;
	const world = (s) => [frame.top + (frame.bottom - frame.top) * s.y / 100, frame.left + (frame.right - frame.left) * s.x / 100];
	const inside = ([x, y], [a, b, r2]) => (x - a) ** 2 + (y - b) ** 2 <= r2;
	const primary = spots.filter((s) => !s.alt).map(world);
	const kept = spots.filter((s) => {
		if (!s.alt) return true;
		const p = world(s);
		return !sides.some((side) => towns.get(frame.c + side)?.some((d) => inside(p, d) && !primary.some((a) => inside(a, d))));
	});
	return kept.some((s) => s.n > 0 || s.r === 0) ? kept : spots;
}

module.exports = { outsideTowns };
