'use strict';
// Install wizard Step 5 ("Your look") with Polestar_Skins loaded:
// - Shows all 9 Polestar looks + 3 Game looks (12 cards, 2 rows of 6) so
//   Celestial and the curated looks never disappear when switching to a Game
//   look such as WoW Forever.
// - Pins any non-curated starting look (such as a Class look) for the whole
//   wizard session so clicking another look never makes a card vanish mid-session.
// - Uses current wording ("Looks", "Class looks and more options are in Settings,
//   Theme.", "Settings, Guide window, Layout.") and keeps the 6 built-ins when
//   Polestar_Skins is absent.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');

const SKINS_TOC = path.join(__dirname, '..', 'addon', 'Polestar_Skins', 'Polestar_Skins.toc');
const EXPECTED_CURATED = [
	'celestial', 'obsidian', 'folio', 'tactical', 'halo_craft',
	'rose_pine', 'nord', 'ember', 'mocha',
	'forever', 'blizzard', 'classic',
];

function skinsMetaLua() {
	const toc = fs.readFileSync(SKINS_TOC, 'utf8');
	return [...toc.matchAll(/^## (X-[\w-]+):\s*(.*?)\s*$/gm)]
		.map((m) => `[${JSON.stringify(m[1])}] = ${JSON.stringify(m[2])}`)
		.join(', ');
}

function runWithSkins(script, savedSkin) {
	const saved = savedSkin
		? { Polestar: `PolestarDB = { settings = { ui = { skin = ${JSON.stringify(savedSkin)} } } }` }
		: undefined;
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar', 'Polestar_Skins'],
		saved,
		login: true,
		script: `
stub.addons = { { name = "Polestar", loaded = true }, { name = "Polestar_Skins", loaded = true } }
stub.addonMeta["Polestar_Skins"] = { ${skinsMetaLua()} }
${script}`,
	}).emitted[0];
}

test('Step 5 shows all 9 Polestar looks + 3 Game looks in 2 rows of 6 and clicking WoW Forever never hides Celestial', () => {
	const out = runWithSkins(`
local UI, T = Polestar.UI, Polestar.Theme
UI.Welcome.Show("look")
stub.advance(0.5)
local F = UI.Welcome.frame
local p = F.LookPage

local function visibleLooks()
	local ids, ys, sel = {}, {}, nil
	for _, r in ipairs(F.Skins) do
		if r:IsShown() then
			ids[#ids + 1] = r.psLook
			local _, _, _, _, y = r:GetPoint(1)
			ys[#ys + 1] = math.floor(-(y or 0) + 0.5)
			if r.psSelected then sel = r.psLook end
		end
	end
	return ids, ys, sel
end
local function cardOf(id)
	for _, r in ipairs(F.Skins) do
		if r:IsShown() and r.psLook == id then return r end
	end
end

local startIds, startYs, startSel = visibleLooks()
local startPreview = { name = p.PreviewName:GetText(), line = p.PreviewLine:GetText() }
local _, _, _, _, moreY = p.MoreLooks:GetPoint(1)
local cardBottom = startYs[#startYs] + F.Skins[1]:GetHeight()
local layoutOverlap = moreY and (-(moreY) < cardBottom) or false

-- Click WoW Forever: Celestial and all other Polestar looks must remain visible.
cardOf("forever"):Click()
local afterForeverIds, _, afterForeverSel = visibleLooks()
local afterForeverSkin = { setting = Polestar.Get("ui.skin"), live = T.SkinId(), preview = p.PreviewName:GetText() }

-- Click back to Celestial.
local celCard = cardOf("celestial")
if celCard then celCard:Click() end
local afterBackIds, _, afterBackSel = visibleLooks()
local afterBackSkin = { setting = Polestar.Get("ui.skin"), live = T.SkinId(), preview = p.PreviewName:GetText() }

-- Switch to Blizzard then right-click to reset to default (Celestial).
cardOf("blizzard"):Click()
cardOf("blizzard"):Click("RightButton")
local afterResetIds, _, afterResetSel = visibleLooks()
local afterResetSkin = { setting = Polestar.Get("ui.skin"), live = T.SkinId(), preview = p.PreviewName:GetText() }

emit({
	startIds = startIds,
	startYs = startYs,
	startSel = startSel,
	startPreview = startPreview,
	layoutOverlap = layoutOverlap,
	moreShown = p.MoreLooks:IsShown(),
	afterForeverIds = afterForeverIds,
	afterForeverSel = afterForeverSel,
	afterForeverSkin = afterForeverSkin,
	afterBackIds = afterBackIds,
	afterBackSel = afterBackSel,
	afterBackSkin = afterBackSkin,
	afterResetIds = afterResetIds,
	afterResetSel = afterResetSel,
	afterResetSkin = afterResetSkin,
})
`);

	assert.deepEqual(out.startIds, EXPECTED_CURATED, 'shows all 9 Polestar looks + 3 Game looks');
	assert.equal(out.startSel, 'celestial', 'Celestial starts selected');
	assert.equal(out.startPreview.name, 'Celestial');
	assert.ok(out.startPreview.line && out.startPreview.line.length > 0, 'Celestial shows a preview description');
	assert.equal(out.moreShown, true, 'MoreLooks note shows because Class looks live in Settings, Theme');
	assert.equal(out.layoutOverlap, false, 'cards do not overlap MoreLooks below them');
	const distinctRows = [...new Set(out.startYs)];
	assert.equal(distinctRows.length, 2, `12 cards sit in 2 neat rows of 6 (got rows at Y=${JSON.stringify(distinctRows)})`);

	assert.deepEqual(out.afterForeverIds, EXPECTED_CURATED, 'clicking WoW Forever keeps Celestial and all 12 curated looks visible');
	assert.equal(out.afterForeverSel, 'forever');
	assert.deepEqual(out.afterForeverSkin, { setting: 'forever', live: 'forever', preview: 'WoW Forever' });

	assert.deepEqual(out.afterBackIds, EXPECTED_CURATED);
	assert.equal(out.afterBackSel, 'celestial', 'clicking back to Celestial selects it again');
	assert.deepEqual(out.afterBackSkin, { setting: 'celestial', live: 'celestial', preview: 'Celestial' });

	assert.deepEqual(out.afterResetIds, EXPECTED_CURATED);
	assert.equal(out.afterResetSel, 'celestial', 'right-click resets highlight to Celestial');
	assert.deepEqual(out.afterResetSkin, { setting: 'celestial', live: 'celestial', preview: 'Celestial' });
});

test('Opening Install while wearing a Class look keeps it pinned mid-session after clicking WoW Forever', () => {
	const out = runWithSkins(`
local UI, T = Polestar.UI, Polestar.Theme
UI.Welcome.Show("look")
stub.advance(0.5)
local F = UI.Welcome.frame

local function visibleLooks()
	local ids, sel = {}, nil
	for _, r in ipairs(F.Skins) do
		if r:IsShown() then
			ids[#ids + 1] = r.psLook
			if r.psSelected then sel = r.psLook end
		end
	end
	return ids, sel
end
local function cardOf(id)
	for _, r in ipairs(F.Skins) do
		if r:IsShown() and r.psLook == id then return r end
	end
end

local startIds, startSel = visibleLooks()

-- Click WoW Forever: class_mage must stay visible so the card never vanishes mid-session.
cardOf("forever"):Click()
local afterForeverIds, afterForeverSel = visibleLooks()

-- Click back to class_mage while still in the same wizard session.
local mageCard = cardOf("class_mage")
if mageCard then mageCard:Click() end
local afterBackIds, afterBackSel = visibleLooks()

-- Switch to Forever, close Install, reopen Install: the old pin clears for a new session.
cardOf("forever"):Click()
F:Hide()
UI.Welcome.Show("look")
stub.advance(0.5)
local reopenIds, reopenSel = visibleLooks()

emit({
	startIds = startIds,
	startSel = startSel,
	afterForeverIds = afterForeverIds,
	afterForeverSel = afterForeverSel,
	afterBackIds = afterBackIds,
	afterBackSel = afterBackSel,
	reopenIds = reopenIds,
	reopenSel = reopenSel,
})
`, 'class_mage');

	const expectedWithMage = [...EXPECTED_CURATED, 'class_mage'];
	assert.deepEqual(out.startIds, expectedWithMage, 'starting on class_mage shows the 12 curated looks plus class_mage');
	assert.equal(out.startSel, 'class_mage');
	assert.deepEqual(out.afterForeverIds, expectedWithMage, 'clicking WoW Forever keeps class_mage pinned for the session');
	assert.equal(out.afterForeverSel, 'forever');
	assert.deepEqual(out.afterBackIds, expectedWithMage);
	assert.equal(out.afterBackSel, 'class_mage', 'clicking back to the pinned Class look works');
	assert.deepEqual(out.reopenIds, EXPECTED_CURATED, 'reopening Install after closing on WoW Forever clears the old pin');
	assert.equal(out.reopenSel, 'forever');
});

test('Step 5 uses current wording without stale 0.4 labels and falls back to built-ins without Polestar_Skins', () => {
	const withSkins = runWithSkins(`
local UI = Polestar.UI
UI.Welcome.Show("look")
stub.advance(0.5)
local F = UI.Welcome.frame
local p = F.LookPage
emit({
	builtTitle = p.BuiltTitle:GetText(),
	moreText = p.MoreLooks:GetText(),
	moreShown = p.MoreLooks:IsShown(),
	layoutNote = F.LayoutPick and F.LayoutPick.Note and F.LayoutPick.Note:GetText() or "",
})
`);

	assert.equal(withSkins.builtTitle, 'Looks');
	assert.equal(withSkins.moreShown, true);
	assert.equal(withSkins.moreText, 'Class looks and more options are in Settings, Theme.');
	assert.equal(withSkins.layoutNote, 'How the guide window lays out the step. More in Settings, Guide window, Layout.');

	const [withoutSkins] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local UI = Polestar.UI
UI.Welcome.Show("look")
stub.advance(0.5)
local F = UI.Welcome.frame
local ids = {}
for _, r in ipairs(F.Skins) do
	if r:IsShown() then ids[#ids + 1] = r.psLook end
end
emit({ ids = ids, moreShown = F.LookPage.MoreLooks:IsShown() })
`,
	}).emitted;

	assert.deepEqual(withoutSkins.ids, ['polestar', 'halo', 'hearth', 'forever', 'blizzard', 'classic'],
		'without Polestar_Skins, all 6 built-in looks stay visible');
	assert.equal(withoutSkins.moreShown, false);
});
