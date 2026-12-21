'use strict';
// Lookup's mount spotter (Lookup/Spotter.lua): UPDATE_MOUSEOVER_UNIT reads the mouseover's auras and the mount
// journal to fire MOUNT_SPOTTED, which nothing in Polestar listens to. The scan now runs only while some
// handler is subscribed (asked at each event: another addon can subscribe with Polestar.On at any time).
// A target change, the unit tooltip and /polestar mount read the mount as before.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function run(script) {
	return runAddon({
		stubs: ['stub_world.lua', 'stub_lookup_runtime.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Lookup/Lookup.xml'] }],
		login: true,
		script: `
lookuprt.units.mouseover = { guid = "Player-1-0000BEEF", player = true }
lookuprt.units.target = { guid = "Player-1-0000BEEF", player = true }
for _, u in ipairs({ "mouseover", "target" }) do
	lookuprt.auras[u] = {}
	for i = 1, 10 do lookuprt.auras[u][i] = { spellId = 5000 + i, name = "Blessing " .. i } end
	lookuprt.auras[u][10] = { spellId = 7777, name = "Gale" }
end
lookuprt.journal[7777] = { id = 55, name = "Swift Gale", icon = 7 }
local reads, got = 0, {}
local aura = C_UnitAuras.GetAuraDataByIndex
C_UnitAuras.GetAuraDataByIndex = function(...) reads = reads + 1 return aura(...) end
local function hover() reads = 0 stub.fire("UPDATE_MOUSEOVER_UNIT") return reads end
${script}`,
	}).emitted;
}

test('mouseover reads no auras while nobody listens to MOUNT_SPOTTED', () => {
	const [out] = run(`emit({ reads = hover(), has = Polestar.HasListener("MOUNT_SPOTTED") })`);
	assert.deepEqual(out, { reads: 0, has: false });
});

test('a subscriber added later is served from the next mouseover, one removed is not', () => {
	const [out] = run(`
local before = hover()
local h = Polestar.On("MOUNT_SPOTTED", function(unit, info) got[#got + 1] = { unit, info.name } end)
local during = hover()
Polestar.Off(h)
local after = hover()
emit({ before = before, during = during > 0, after = after, got = got })`);
	assert.deepEqual(out, { before: 0, during: true, after: 0, got: [['mouseover', 'Swift Gale']] });
});

test('a subscriber removed from inside its own handler stops the next scan', () => {
	const [out] = run(`
local h
h = Polestar.On("MOUNT_SPOTTED", function(unit) got[#got + 1] = unit Polestar.Off(h) end)
local first = hover()
emit({ first = first > 0, second = hover(), got = got })`);
	assert.deepEqual(out, { first: true, second: 0, got: ['mouseover'] });
});

test('the target change still scans, the tooltip and /polestar mount still read the mount', () => {
	const [out] = run(`
stub.fire("PLAYER_TARGET_CHANGED")
local viaTarget = reads
local shows = {}
Polestar.On("SHOW_LOOKUP", function(q) shows[#shows + 1] = q or false end)
reads = 0
GameTooltip:SetOwner(UIParent); lookuprt.showUnit(GameTooltip, "target")
local tip = GameTooltip.lines
SlashCmdList.POLESTAR("mount")
emit({ viaTarget = viaTarget > 0, tip = tip, shows = shows })`);
	assert.equal(out.viaTarget, true);
	assert.equal(out.tip[0], 'Mount: Swift Gale');
	assert.deepEqual(out.shows, ['Swift Gale']);
});

test('with a listener, the existing checks still hold: the setting off or Lite mode scans nothing', () => {
	const [out] = run(`
Polestar.On("MOUNT_SPOTTED", function(unit, info) got[#got + 1] = unit end)
local on = hover()
Polestar.Set("lookup.mounts", false)
local off = hover()
Polestar.Set("lookup.mounts", true)
Polestar.SetLiteMode(true)
local lite = hover()
emit({ on = on > 0, off = off, lite = lite, got = got })`);
	assert.deepEqual(out, { on: true, off: 0, lite: 0, got: ['mouseover'] });
});
