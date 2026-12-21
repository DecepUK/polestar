'use strict';
// Restoring older Polestar looks into Settings > Theme > More looks > Old looks:
// - Brand-new installs still default to celestial.
// - Returning players with saved polestar, halo, hearth or any of the 10 legacy
//   Polestar_Skins looks keep their saved look (no forced upgrade remap).
// - Theme.SkinChoices() exposes all 21 curated looks plus all 13 legacy looks
//   grouped as "legacy", and Theme.LoadInstalledSkins() builds every lazy
//   SkinBuilder skin cleanly so switching to any legacy look succeeds without
//   errors.
// - Settings > Theme > Skin shows ONLY the 21 curated looks (Polestar looks,
//   Class looks, Game looks); More looks shows all 13 legacy looks under
//   "Old looks" plus third-party addon skins cleanly separated.
// - Install (Welcome) and What's New still show only the curated looks.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');

const SKINS_TOC = path.join(__dirname, '..', 'addon', 'Polestar_Skins', 'Polestar_Skins.toc');

const CURATED_21 = [
	'celestial', 'obsidian', 'folio', 'tactical', 'halo_craft',
	'rose_pine', 'nord', 'ember', 'mocha',
	'forest', 'class_warrior', 'class_paladin', 'class_hunter', 'class_rogue',
	'class_priest', 'class_shaman', 'class_mage', 'class_warlock',
	'forever', 'blizzard', 'classic',
];

const LEGACY_13 = [
	'polestar', 'halo', 'hearth',
	'vellum', 'lumen', 'beacon', 'aurora', 'hairline',
	'umbra', 'waymark', 'lanterns', 'sheen', 'atlas',
];

function skinsMetaLua() {
	const toc = fs.readFileSync(SKINS_TOC, 'utf8');
	return [...toc.matchAll(/^## (X-[\w-]+):\s*(.*?)\s*$/gm)]
		.map((m) => `[${JSON.stringify(m[1])}] = ${JSON.stringify(m[2])}`)
		.join(', ');
}

function runWithSkins(script, opts = {}) {
	const saved = opts.savedSkin
		? { Polestar: `PolestarDB = { settings = { ui = { skin = ${JSON.stringify(opts.savedSkin)} } } }` }
		: undefined;
	const addons = ['Polestar', 'Polestar_Skins', ...(opts.extraAddons || [])];
	return runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		addons,
		saved,
		login: false,
		script: `uistub.install({ noNav = true })
stub.addons = { { name = "Polestar", loaded = true }, { name = "Polestar_Skins", loaded = true } }
stub.addonMeta["Polestar_Skins"] = { ${skinsMetaLua()} }
stub.login()
${script}`,
	}).emitted[0];
}

test('new installs default to celestial while saved polestar, halo, hearth and legacy Polestar_Skins keep their look', () => {
	const fresh = runWithSkins(`
		local T = Polestar.Theme
		emit({ setting = Polestar.Get("ui.skin"), skinId = T.SkinId() })
	`);
	assert.deepEqual(fresh, { setting: 'celestial', skinId: 'celestial' });

	for (const saved of ['polestar', 'halo', 'hearth', 'vellum', 'atlas']) {
		const kept = runWithSkins(`
			local T = Polestar.Theme
			emit({ setting = Polestar.Get("ui.skin"), skinId = T.SkinId() })
		`, { savedSkin: saved });
		assert.deepEqual(kept, { setting: saved, skinId: saved }, `saved ${saved} is kept instead of remapped`);
	}
});

test('all 13 legacy looks register, switch cleanly, and live under More looks > Old looks alongside third-party skins', () => {
	const out = runWithSkins(`
		Polestar.UI.LoadOptions()
		local T, UI, O = Polestar.Theme, Polestar.UI, Polestar.UI.Options
		local choices = T.SkinChoices()
		local groups = {}
		local legacyIds = {}
		local curatedIds = {}
		for _, c in ipairs(choices) do
			groups[c.value] = c.group or false
			if c.group == "legacy" then
				legacyIds[#legacyIds + 1] = c.value
			elseif c.group == "polestar" or c.group == "class" or c.group == "game" then
				curatedIds[#curatedIds + 1] = c.value
			end
		end

		-- Every legacy skin builds and switches cleanly without failing.
		local switchOk = {}
		for _, id in ipairs(legacyIds) do
			Polestar.Set("ui.skin", id)
			local info = T.SkinInfo(id)
			switchOk[id] = { inUse = T.SkinId() == id, failed = info and info.failed or false }
		end
		Polestar.Set("ui.skin", nil)

		UI.ShowOptions("theme")
		O.Select("theme", "Skin")
		local mainRow = O.Controls("theme", "Skin")["ui.skin"]
		local moreRow = O.Controls("theme", "Skin")["More looks"]

		local function shownIds(row)
			local ids = {}
			for id, card in pairs(row.psCardBy or {}) do
				if card:IsShown() then ids[#ids + 1] = id end
			end
			table.sort(ids)
			return ids
		end
		local function shownHeads(row)
			local heads = {}
			for name, fs in pairs(row.psGroupBy or {}) do
				if fs:IsShown() then
					local _, _, _, _, y = fs:GetPoint(1)
					heads[#heads + 1] = { name, -y }
				end
			end
			table.sort(heads, function(a, b) return a[2] < b[2] end)
			local out = {}
			for i, h in ipairs(heads) do out[i] = h[1] end
			return out
		end

		-- Clicking a legacy card in More looks puts it on; right-clicking resets to default.
		moreRow.psCardBy.hearth:Click("LeftButton")
		local afterHearth = { skin = T.SkinId(), checked = moreRow.psCardBy.hearth.Check:IsShown() }
		moreRow.psCardBy.vellum:Click("LeftButton")
		local afterVellum = { skin = T.SkinId(), checked = moreRow.psCardBy.vellum.Check:IsShown() }
		moreRow.psCardBy.vellum:Click("RightButton")
		local afterReset = { skin = T.SkinId(), vellumChecked = moreRow.psCardBy.vellum.Check:IsShown() }

		local vellumTip = moreRow.psCardBy.vellum.psTipLines and moreRow.psCardBy.vellum.psTipLines[1] or ""
		local moonlitTip = moreRow.psCardBy.moonlit.psTipLines and moreRow.psCardBy.moonlit.psTipLines[1] or ""

		emit({
			curatedIds = curatedIds,
			legacyIds = legacyIds,
			switchOk = switchOk,
			mainIds = shownIds(mainRow),
			moreIds = shownIds(moreRow),
			mainHeads = shownHeads(mainRow),
			moreHeads = shownHeads(moreRow),
			afterHearth = afterHearth,
			afterVellum = afterVellum,
			afterReset = afterReset,
			vellumTip = vellumTip,
			moonlitTip = moonlitTip,
		})
	`, { extraAddons: ['Polestar_Skin_Example'] });

	assert.deepEqual(out.curatedIds, CURATED_21);
	assert.deepEqual(out.legacyIds, LEGACY_13);
	for (const id of LEGACY_13) {
		assert.deepEqual(out.switchOk[id], { inUse: true, failed: false }, `${id} switches cleanly without error`);
	}
	assert.deepEqual(out.mainIds, [...CURATED_21].sort(), 'Skin row shows ONLY the 21 curated looks');
	assert.deepEqual(out.moreIds, [...LEGACY_13, 'moonlit'].sort(), 'More looks shows all 13 legacy looks plus third-party skins');
	assert.deepEqual(out.mainHeads, ['Polestar looks', 'Class looks', 'Game looks']);
	assert.deepEqual(out.moreHeads, ['Old looks', 'More looks']);
	assert.deepEqual(out.afterHearth, { skin: 'hearth', checked: true });
	assert.deepEqual(out.afterVellum, { skin: 'vellum', checked: true });
	assert.deepEqual(out.afterReset, { skin: 'celestial', vellumChecked: false });
	assert.equal(out.vellumTip.includes('From the addon'), false, 'Polestar legacy look does not claim to be a third-party addon');
	assert.equal(out.moonlitTip.includes('From the addon Polestar_Skin_Example'), true, 'third-party skin keeps its addon attribution');
});

test('Install wizard and What\'s New keep only curated looks, and core-only third-party skins keep addon tooltips', () => {
	const welcome = runWithSkins(`
		Polestar.UI.Welcome.Show("look")
		stub.advance(0.5)
		local F = Polestar.UI.Welcome.frame
		local ids = {}
		for _, r in ipairs(F.Skins) do
			if r:IsShown() then ids[#ids + 1] = r.psLook end
		end
		emit({ ids = ids })
	`, { savedSkin: 'hearth' });
	assert.deepEqual(welcome.ids, [
		'celestial', 'obsidian', 'folio', 'tactical', 'halo_craft',
		'rose_pine', 'nord', 'ember', 'mocha',
		'forever', 'blizzard', 'classic', 'hearth',
	], 'Install shows the 12 curated looks plus the saved legacy look pinned, not all 13 legacy looks');

	const [thirdParty] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		addons: ['Polestar'],
		login: false,
		script: `uistub.install({ noNav = true })
stub.login()
Polestar.UI.LoadOptions()
local T, UI, O = Polestar.Theme, Polestar.UI, Polestar.UI.Options
assert(T.RegisterSkin("umbra", { name = "Umbra", addon = "Polestar_Skin_Umbra", desc = "Deep shade." }))
UI.ShowOptions("theme")
O.Select("theme", "Skin")
local more = O.Controls("theme", "Skin")["More looks"]
local card = more.psCardBy.umbra
local ids = {}
for _, c in ipairs(T.SkinChoices()) do ids[#ids + 1] = c.value end
emit({ ids = ids, tip = card.psTipLines and card.psTipLines[1] or "" })`,
	}).emitted;
	assert.deepEqual(thirdParty.ids, ['polestar', 'halo', 'hearth', 'forever', 'blizzard', 'classic', 'umbra']);
	assert.equal(thirdParty.tip, 'Deep shade.\nFrom the addon Polestar_Skin_Umbra');
});

test('resizable Shell lifts scrollbar bottom above the resize grip when no footer is shown', () => {
	const [noFootBottom, withFootBottom, downAboveGrip] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		addons: ['Polestar', 'Polestar_Skins'],
		login: false,
		script: `uistub.install({ noNav = true })
stub.login()
Polestar.Set("ui.skin", "forever")
Polestar.UI.LoadOptions()
local W = Polestar.Widgets
local f = W.Shell("PolestarTestGripShell", {
	width = 600, height = 400, title = "Test",
	resizable = { minW = 400, minH = 300 },
})
W.ShellFooter(f, nil)
W.SetScrollContent(f.Scroll, 1200, f.psViewH)
local noFoot = f.Scroll.Bar.psBottom
local _, _, _, _, barY = f.Scroll.Bar:GetPoint(2)
local gripH = f.Grip:GetHeight()
-- Scroll sits 4px above f bottom, Grip sits 2px above f bottom (height 16 -> top at 18); bar bottom must clear Grip.
local clearsGrip = (4 + (barY or 0)) >= (2 + gripH)
W.ShellFooter(f, { { label = "Reset", onClick = function() end } })
local withFoot = f.Scroll.Bar.psBottom
emit(noFoot)
emit(withFoot)
emit(clearsGrip)`,
	}).emitted;
	assert.equal(noFootBottom, 18, 'scrollbar bottom lifts above resize grip when footer is hidden');
	assert.equal(withFootBottom, 0, 'scrollbar bottom resets to 0 when footer is shown');
	assert.equal(downAboveGrip, true, 'scrollbar bottom arrow sits clear of the resize grip');
});

