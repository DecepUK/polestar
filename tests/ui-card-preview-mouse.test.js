'use strict';
// Settings picture-card preview mouse passthrough:
// - Clicking or hovering anywhere over a picture card (including its preview art)
//   must reach the card button itself, never be intercepted by a preview copy,
//   button, check, tag or status bar inside card.Art.
// - Saved setup cards keep their Remove (trash) button clickable while their
//   preview art passes mouse/wheel events through to the card.
// - The large GuideWindowScene preview band still keeps mouse enabled on its
//   copy frame so hovering it triggers idle-alpha / transparent hover-reveal.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const ALL = [
	'Core/Core.xml', 'Theme/Theme.xml', 'Nav/Nav.xml', 'Quests/Quests.xml',
	'Gear/Gear.xml', 'Maps/Maps.xml', 'QoL/QoL.xml', 'Lookup/Lookup.xml',
	'Dungeons/Dungeons.xml', 'UI/UI.xml', 'Rares/Rares.xml', 'Alts/Alts.xml',
];

const ATLAS = { name: 'Polestar_Skins', files: ['Skins/Atlas/Atlas.lua', 'Layouts/Atlas/Atlas.lua'] };
const arr = (x) => (Array.isArray(x) ? x : []);

function run(script, extraAddons = []) {
	return runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		saved: { Polestar: 'PolestarDB = { settings = {}, optionsLayout = "grouped" }' },
		addons: [{ name: 'Polestar', files: ALL }, ...extraAddons],
		script: `Polestar.UI.LoadOptions()
			uistub.install()
			stub.login()
			${script}`,
	}).emitted[0];
}

const COLLECT_HELPERS = `
local function collectLeaks(root, prefix, out)
	if not root then return end
	if root.IsMouseEnabled and root:IsMouseEnabled() then
		out[#out + 1] = prefix .. ":mouse(" .. tostring(root:GetObjectType()) .. ")"
	end
	if root.IsMouseWheelEnabled and root:IsMouseWheelEnabled() then
		out[#out + 1] = prefix .. ":wheel(" .. tostring(root:GetObjectType()) .. ")"
	end
	if root.GetChildren then
		for i, c in ipairs({ root:GetChildren() }) do
			collectLeaks(c, prefix .. ".c" .. i, out)
		end
	end
end

local function checkCard(card, tag, out)
	if not card:IsMouseEnabled() then
		out[#out + 1] = tag .. ":card-not-mouse-enabled"
	end
	collectLeaks(card.Art, tag .. ".Art", out)
	local check = rawget(card, "Check")
	if check then collectLeaks(check, tag .. ".Check", out) end
	local cardTag = rawget(card, "Tag")
	if cardTag then collectLeaks(cardTag, tag .. ".Tag", out) end
	local rem = rawget(card, "Remove")
	if card.psRemove and (not rem or not rem:IsMouseEnabled()) then
		out[#out + 1] = tag .. ".Remove-not-mouse-enabled"
	end
end
`;

test('Guide window Layout, Mode, and Saved setups cards pass mouse through preview art, while GuideWindowScene keeps hover', () => {
	const out = run(`
		${COLLECT_HELPERS}
		local O = Polestar.UI.Options
		local G = O.Grouped
		local L = Polestar.L
		-- Register Polestar_Skins metadata so Theme.LayoutPresets includes Atlas.
		stub.addons[#stub.addons + 1] = { name = "Polestar_Skins", title = "Polestar Skins", loaded = true, enabled = true }
		stub.addonMeta["Polestar_Skins"] = { ["X-Polestar-Layout"] = "atlas" }
		-- Seed a saved setup so Saved setups renders both a snapshot card and Save this setup.
		if Polestar.UI.LayoutCard and Polestar.UI.LayoutCard.Take then
			Polestar.UI.LayoutCard.Take("Test setup", true)
		end
		Polestar.Set("ui.optionsSize", { 1500, 900 })
		Polestar.UI.ShowOptions()
		stub.advance(0.5)
		G.Select("guidewindow", L["Layout"])
		stub.advance(0.1)

		local initialLeaks, checkedCards, savedRemoveOk, hasAtlasCard = {}, 0, false, false
		local layoutRows = {}
		for c, row in pairs(O.view.cache or {}) do
			if row.psCardBy and row:IsShown() then
				layoutRows[#layoutRows + 1] = { label = tostring(c.label or c.key or "?"), row = row }
				for val, card in pairs(row.psCardBy) do
					if card:IsShown() then
						checkedCards = checkedCards + 1
						if val == "layout:atlas" then hasAtlasCard = true end
						checkCard(card, tostring(c.label or c.key) .. "[" .. tostring(val) .. "]", initialLeaks)
						local rem = rawget(card, "Remove")
						if card.psRemove and rem and rem:IsMouseEnabled() then
							savedRemoveOk = true
						end
					end
				end
			end
		end

		-- Trigger a setting-driven redraw of all visible preset/setup cards.
		Polestar.Set("ui.bgOpacity", 0.7)
		Polestar.Set("ui.style", "transparent")
		stub.advance(0.1)
		local redrawLeaks = {}
		for _, entry in ipairs(layoutRows) do
			for val, card in pairs(entry.row.psCardBy) do
				if card:IsShown() then
					checkCard(card, entry.label .. "[" .. tostring(val) .. "]@redraw", redrawLeaks)
				end
			end
		end

		-- The large side-by-side GuideWindowScene preview must STILL keep mouse enabled for hover-reveal.
		local band = Polestar.UI.Preview.Band(O.frame)
		local scene = Polestar.UI.GuideWindowScene(band)
		scene:Layout(420, 320)
		local sceneWindowMouse = scene.Window:IsMouseEnabled()
		local sceneChildLeaks = {}
		for i, c in ipairs({ scene.Window:GetChildren() }) do
			collectLeaks(c, "scene.Window.c" .. i, sceneChildLeaks)
		end

		emit({
			checkedCards = checkedCards,
			hasAtlasCard = hasAtlasCard,
			savedRemoveOk = savedRemoveOk,
			initialLeaks = initialLeaks,
			redrawLeaks = redrawLeaks,
			sceneWindowMouse = sceneWindowMouse,
			sceneChildLeaks = sceneChildLeaks,
		})
	`, [ATLAS]);

	const initialLeaks = arr(out.initialLeaks);
	const redrawLeaks = arr(out.redrawLeaks);
	const sceneChildLeaks = arr(out.sceneChildLeaks);
	assert.ok(out.checkedCards >= 6, `expected at least 6 Guide window Layout/Mode/Saved cards checked, got ${out.checkedCards}`);
	assert.equal(out.hasAtlasCard, true, 'Atlas layout card is rendered and checked');
	assert.equal(out.savedRemoveOk, true, 'Saved setup card keeps Remove (trash) button clickable');
	assert.deepEqual(initialLeaks, [], `initial draw card mouse/wheel leaks: ${initialLeaks.join(', ')}`);
	assert.deepEqual(redrawLeaks, [], `post-redraw card mouse/wheel leaks: ${redrawLeaks.join(', ')}`);
	assert.equal(out.sceneWindowMouse, true, 'GuideWindowScene keeps its preview window mouse-enabled for hover-reveal');
	assert.deepEqual(sceneChildLeaks, [], `GuideWindowScene child frames must stay mouse-off: ${sceneChildLeaks.join(', ')}`);
});

test('Whole-class sweep: zero preview descendants steal mouse across all Settings card surfaces', () => {
	const out = run(`
		${COLLECT_HELPERS}
		local O = Polestar.UI.Options
		local G = O.Grouped
		local L = Polestar.L
		Polestar.Set("ui.optionsSize", { 1500, 900 })
		Polestar.UI.ShowOptions()
		stub.advance(0.5)

		local surfaces = {
			{ "theme", L["Skin"] },
			{ "buttons", L["Action buttons"] },
			{ "mappins", L["Pins"] },
			{ "mappins", L["Icons"] },
			{ "alerts", L["All alerts"] },
			{ "trackers", L["Presets"] },
			{ "arrow", L["Look"] },
			{ "arrow", L["Dedicated theme"] },
			{ "routelines", L["Sparkles"] },
		}

		local leaks, counts = {}, {}
		for _, s in ipairs(surfaces) do
			local page, tab = s[1], s[2]
			G.Select(page, tab)
			stub.advance(0.05)
			local n = 0
			for c, row in pairs(O.view.cache or {}) do
				if row.psCardBy and row:IsShown() then
					for val, card in pairs(row.psCardBy) do
						if card:IsShown() then
							n = n + 1
							checkCard(card, page .. "/" .. tab .. "/" .. tostring(c.label or c.key) .. "[" .. tostring(val) .. "]", leaks)
						end
					end
				end
			end
			counts[page .. "/" .. tab] = n
		end

		-- Trigger a redraw on Action buttons & Alerts preset cards to ensure redraws keep mouse off.
		G.Select("buttons", L["Action buttons"])
		Polestar.Set("qol.buttonScale", 1.1)
		stub.advance(0.05)
		for c, row in pairs(O.view.cache or {}) do
			if row.psCardBy and row:IsShown() then
				for val, card in pairs(row.psCardBy) do
					if card:IsShown() then
						checkCard(card, "buttons@redraw[" .. tostring(val) .. "]", leaks)
					end
				end
			end
		end

		-- Setup > General: W.ModeCards (Full Mode / Lite Mode)
		G.Select("language", "")
		stub.advance(0.05)
		local modeCount = 0
		for _, row in pairs(O.view.cache or {}) do
			if row.psMode and row.psMode.Cards then
				for _, card in ipairs(row.psMode.Cards) do
					modeCount = modeCount + 1
					if not card:IsMouseEnabled() then
						leaks[#leaks + 1] = "mode[" .. tostring(card.psValue) .. "]:card-not-mouse-enabled"
					end
					collectLeaks(card.Stage, "mode[" .. tostring(card.psValue) .. "].Stage", leaks)
					collectLeaks(card.Chip, "mode[" .. tostring(card.psValue) .. "].Chip", leaks)
				end
			end
		end

		-- Setup > Profiles: Profile cards + In use chip
		G.Select("profiles", L["Profiles"])
		stub.advance(0.05)
		local profCount = 0
		local function walkProfiles(frame)
			if not frame then return end
			if rawget(frame, "CardRow") and frame.CardRow.psCardBy then
				for val, card in pairs(frame.CardRow.psCardBy) do
					if card:IsShown() then
						profCount = profCount + 1
						checkCard(card, "profiles[" .. tostring(val) .. "]", leaks)
						local chip = frame.Chips and frame.Chips[card]
						if chip then collectLeaks(chip, "profiles[" .. tostring(val) .. "].Chip", leaks) end
					end
				end
				return
			end
			if frame.GetChildren then
				for _, child in ipairs({ frame:GetChildren() }) do walkProfiles(child) end
			end
		end
		walkProfiles(O.frame)

		-- SkinPicker miniature (Theme.DrawSkinCard) on a W.Cards card, as used by Variant cards.
		local miniRow = Polestar.Widgets.Cards(O.frame, "SkinMini", nil, {
			{ value = "polestar", label = "Polestar", draw = function(art) Polestar.Theme.DrawSkinCard(art, "polestar") end },
		}, nil, { get = function() return "polestar" end, set = function() end })
		miniRow.psBelow(miniRow, 600, 24)
		checkCard(miniRow.psCardBy.polestar, "DrawSkinCard[polestar]", leaks)

		emit({
			counts = counts,
			modeCount = modeCount,
			profCount = profCount,
			leaks = leaks,
		})
	`);

	const leaks = arr(out.leaks);
	assert.ok(out.counts['theme/Skin'] >= 3, `expected theme/Skin cards, got ${out.counts['theme/Skin']}`);
	assert.ok(out.counts['buttons/Action buttons'] >= 4, `expected buttons preset cards, got ${out.counts['buttons/Action buttons']}`);
	assert.ok(out.counts['mappins/Pins'] >= 4, `expected mappins preset cards, got ${out.counts['mappins/Pins']}`);
	assert.ok(out.counts['alerts/All alerts'] >= 4, `expected alerts preset cards, got ${out.counts['alerts/All alerts']}`);
	assert.ok(out.counts['trackers/Presets'] >= 3, `expected trackers preset cards, got ${out.counts['trackers/Presets']}`);
	assert.ok(out.counts['arrow/Look'] >= 4, `expected arrow style cards, got ${out.counts['arrow/Look']}`);
	assert.equal(out.modeCount, 2, 'Setup > General renders both Full Mode and Lite Mode cards');
	assert.ok(out.profCount >= 2, `expected Profiles cards, got ${out.profCount}`);
	assert.deepEqual(leaks, [], `whole-class card preview mouse/wheel leaks:\n${leaks.join('\n')}`);
});
