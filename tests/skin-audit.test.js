'use strict';
// The skin audit (tools/preview/audit.js; the "every look, every time"
// rule): every bundled look on every surface at UI scales 0.64, 1 and 1.5,
// each look saved before login as a player's is, checked for covered
// controls, overlapping and clipped text, contrast, close sizes, big-window
// frames on the guide window and its toasts, Lua errors, and surfaces that
// fail to show. Any finding not in EXPECTED fails the test, and so does an
// EXPECTED entry nothing matches any more (it was fixed: take it out). Each
// expected entry names its breakage and its owner; a check is never loosened
// to pass.
//
// The detectors below prove each check still fires: a probe breaks one thing
// on purpose and the audit has to report it.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { groups, skip, audit, line, LOOKS, SURFACES, TAB_STYLES } = require('./helpers/skin-audit');

test('the audit partitions cover both layouts and every alternate guide tab exactly once', { skip }, () => {
	const pairs = (looks, surfaces, style) => looks.flatMap((l) => surfaces.map((s) => [style, l.id, s.key]));
	const wanted = [
		...pairs(LOOKS, SURFACES, 'default'),
		...pairs(LOOKS, SURFACES, 'atlas'),
		...TAB_STYLES.filter((s) => s !== 'underline').flatMap((s) => pairs(LOOKS, SURFACES.filter((f) => f.family === 'guide'), s)),
	];
	const actual = [];
	for (const kind of ['default', 'atlas', 'tabs']) {
		for (const index of [0, 1, 2]) {
			require('node:fs').accessSync(require.resolve(`./skin-audit-${kind}-${index + 1}.test.js`));
			for (const g of groups(kind, index)) actual.push(...pairs(g.looks, g.surfaces, g.tabStyle || g.layout || 'default'));
		}
	}
	assert.deepEqual(actual.sort(), wanted.sort());
});

// Probes on the guide window, each breaking one thing the audit checks.
const TABS = 'uistub.openTabs({ { uistub.elwynn, 3 }, { uistub.tailoring, 2 }, { uistub.stormwindRep, 2 } }, 1)';
const PROBE = (key, script, roots = []) => ({ key, title: `the audit's probe: ${key}`, family: 'guide', roots: ['PolestarGuideFrame', ...roots], script: `${TABS}\nlocal F, GF = PolestarGuideFrame, Polestar.UI.GuideFrame\n${script}` });
const DETECTORS = [
	{
		check: 'clickable', match: 'covered by',
		surface: PROBE('cover', `local b = GF.parts.nav.Prev
local c = CreateFrame("Button", nil, F)
c:SetFrameLevel(F:GetFrameLevel() + 400)
c:SetAllPoints(b)`),
	},
	{
		check: 'overlap', match: 'Audit probe one',
		surface: PROBE('overlap', `for i, word in ipairs({ "one", "two" }) do
	local s = F:CreateFontString(nil, "OVERLAY")
	s:SetFont(STANDARD_TEXT_FONT, 14, "")
	s:SetText("Audit probe " .. word)
	s:SetPoint("CENTER", F, "CENTER", 0, 0)
end`),
	},
	{
		check: 'clipped', match: 'Audit probe running past the edge',
		surface: PROBE('clipped', `local s = F:CreateFontString(nil, "OVERLAY")
s:SetFont(STANDARD_TEXT_FONT, 14, "")
s:SetText("Audit probe running past the edge of the window")
s:SetPoint("LEFT", F, "RIGHT", -40, 0)`),
	},
	{
		check: 'contrast', match: 'Audit probe grey on grey',
		surface: PROBE('contrast', `local p = CreateFrame("Frame", nil, F)
p:SetFrameLevel(F:GetFrameLevel() + 400)
p:SetSize(220, 40)
p:SetPoint("CENTER", F, "CENTER", 0, 0)
local t = p:CreateTexture(nil, "BACKGROUND")
t:SetAllPoints(p)
t:SetColorTexture(0.2, 0.2, 0.2, 1)
local s = p:CreateFontString(nil, "OVERLAY")
s:SetFont(STANDARD_TEXT_FONT, 14, "")
s:SetText("Audit probe grey on grey")
s:SetTextColor(0.26, 0.26, 0.26, 1)
s:SetPoint("CENTER", p, "CENTER", 0, 0)`),
	},
	{
		check: 'close', match: 'units drawn',
		surface: PROBE('close', `local b = Polestar.Widgets.IconButton(F, "close", 30, "Audit probe", function() end)
b:SetFrameLevel(F:GetFrameLevel() + 400)
b:SetPoint("CENTER", F, "CENTER", 0, -60)
Polestar.Theme.KitIconButton(b)`),
	},
	{
		// #1802's order: painted as a window, then marked as the guide window.
		check: 'frame', match: 'drag',
		surface: PROBE('frame', `local p = CreateFrame("Frame", "PolestarAuditProbe", UIParent)
p:SetSize(320, 160)
p:SetPoint("CENTER", UIParent, "CENTER", 0, 0)
Polestar.Theme.Skin(p, "window")
p.psGuide = true`, ['PolestarAuditProbe']),
	},
	{ check: 'error', match: 'Audit probe error', surface: PROBE('error', 'geterrorhandler()("Audit probe error")') },
	{ check: 'shown', match: 'not on screen', surface: PROBE('shown', 'F:Hide()') },
];

test('the audit reports each kind of breakage a probe makes', { timeout: 5 * 60 * 1000, skip }, async () => {
	const forever = LOOKS.filter((l) => l.id === 'forever');
	const { findings } = await audit({ looks: forever, surfaces: DETECTORS.map((d) => d.surface), scales: [1] });
	const missed = DETECTORS.filter((d) => !findings.some((f) => f.surface === d.surface.key && f.check === d.check && `${f.where}: ${f.detail}`.includes(d.match)));
	assert.deepEqual(missed.map((d) => `${d.surface.key}: no ${d.check} finding`), [], findings.map(line).join('\n'));
});

test('long menus keep their rows clear of each game look scrollbar', { skip }, async () => {
	const surface = {
		...PROBE('long-menu', `local items = {}
for i = 1, 13 do items[i] = { text = "Audit option " .. i } end
Polestar.Widgets.ShowMenu(GF.menuButton, items)
assert(PolestarMenu.Scroll:IsShown(), "the probe must exercise a scrolling menu")`, ['PolestarMenu']),
		targets: ['PolestarMenu'],
	};
	const looks = LOOKS.filter((l) => ['forever', 'blizzard', 'classic'].includes(l.id));
	const { findings } = await audit({ looks, surfaces: [surface] });
	assert.deepEqual(findings.map(line), []);
});

test('disabled menu rows are captured without disabling their enabled neighbours', { skip }, async () => {
	const surface = {
		...PROBE('disabled-menu', `Polestar.Widgets.ShowMenu(GF.menuButton, {
	{ text = "Audit disabled row", disabled = true },
	{ text = "Audit enabled row" },
})
local disabled, enabled = {}, {}
preview.entryExtra(PolestarMenu.rows[1], disabled)
preview.entryExtra(PolestarMenu.rows[2], enabled)
assert(disabled.disabled == true, "the snapshot must record the menu item's disabled state")
assert(not enabled.disabled, "enabled neighbours must still receive the normal audit checks")`, ['PolestarMenu']),
		targets: ['PolestarMenu'],
	};
	const { findings } = await audit({ looks: LOOKS.filter((l) => l.id === 'polestar'), surfaces: [surface], scales: [1] });
	assert.deepEqual(findings.map(line), []);
});
