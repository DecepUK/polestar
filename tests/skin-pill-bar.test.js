'use strict';
// Super compact's Pill bar (ui.minimalPill, UI/GuideFramePill.lua) in every skin: the goal is a pill on its own
// ground, rim and accent. A skin's live-goal dress (the band and edge bar its guideRow hook draws for the current
// goal, Celestial's gold pillar among them) would square it off, so the pill is never "current" to the skin
// (GF.PaintRow's info.pill). The skin list is read from the registry at run time, so a new skin is covered. The
// non-pill bar keeps the skin's dress. A skin dresses the pill only through its guidePill hook (its own edge in
// place of the rim), never in the Transparent style.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const SCRIPT = `
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.setLevel(5)
w.setZone("Elwynn Forest", "")
w.moveTo(1429, 47.6, 70.0)
w.onQuest(33, { 8 }, "Wolves Across the Border")
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/here", pack = "test", title = "Here", minLevel = 1, maxLevel = 10, steps = {
	{ title = "Wolves", goals = { { t = "kill", target = "Young Wolf", npc = 299, count = 8, quest = 33, oi = 1, map = 1429, x = 60, y = 60 } } },
} })
Polestar.CharState().welcomeSeen = 1
stub.login()
Polestar.Engine.SetGuide("test/here")
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
Polestar.Set("ui.shown", true)
local Theme, GF = Polestar.Theme, Polestar.UI.GuideFrame
Theme._testShowHidden = true
Theme.LoadInstalledSkins()
local function own(f)
	local keep = {}
	for k, v in pairs(f) do if type(v) == "table" and v.GetObjectType then keep[v] = true end end
	local p = rawget(f, "psPill")
	if p then for _, s in pairs({ p.rim, p.ground }) do
		for _, t in pairs(s.c) do keep[t] = true end
		for _, k in ipairs({ "top", "bottom", "mid" }) do keep[s[k]] = true end
	end end
	return keep
end
-- Shown textures on f that Polestar did not put there itself.
local function chrome(f)
	local keep, out = own(f), {}
	for _, t in ipairs({ f:GetRegions() }) do
		if t.GetObjectType and t:GetObjectType() == "Texture" and t:IsShown() and not keep[t] then
			out[#out + 1] = (t:GetTexture() or "?") .. "@" .. tostring(t:GetDrawLayer())
		end
	end
	return out
end
local function look(id, style, pill)
	Polestar.Set("ui.minimal", false)
	Polestar.Set("ui.minimalPill", false)
	Polestar.Set("ui.style", "standard")
	Polestar.Set("ui.skin", id)
	stub.advance(0.5)
	Polestar.Set("ui.style", style)
	Polestar.Set("ui.minimal", true)
	Polestar.Set("ui.minimalPill", pill)
	GF.Layout(); stub.advance(1)
	local r = GF.rows[1]
	local p = rawget(r, "psPill")
	return { id = id, style = style, shown = r:IsShown(), ground = p and p.ground.top:IsShown() or false, rim = p and p.rim.top:IsShown() or false,
		round = p and p.ground.c.TOPLEFT:GetTexture() ~= p.ground.top:GetTexture() or false, chrome = chrome(r),
		hooked = Theme.SkinHooks("guidePill") }
end
local res = { skins = {}, cases = {} }
for _, id in ipairs(Theme.SKIN_ORDER) do
	res.skins[#res.skins + 1] = id
	for _, style in ipairs({ "standard", "transparent" }) do res.cases[#res.cases + 1] = look(id, style, true) end
end
res.slim = look("celestial", "standard", false)
emit(res)
`;

// (An empty Lua table comes through as an object.)
const list = (x) => (Array.isArray(x) ? x : []);

test('the Pill bar keeps its pill shape and its own ground in every skin, with no skin chrome on the goal but its guidePill dress', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', 'Polestar_Skins'], script: SCRIPT }).emitted.at(-1);
	assert.ok(out.skins.length >= 20, `the registry lists the skins (${out.skins.length})`);
	const base = { standard: out.cases.find((c) => c.id === 'polestar' && c.style === 'standard'), transparent: out.cases.find((c) => c.id === 'polestar' && c.style === 'transparent') };
	const broken = [];
	for (const c of out.cases) {
		const own = list(base[c.style].chrome).length;
		// Standard: the pill's ground and rim, rounded; a skin with the guidePill hook may draw its own edge in place
		// of the rim. Transparent draws no ground in any look (the goal is outlined text).
		const shape = c.style === 'standard' ? c.shown && c.ground && (c.rim || c.hooked) && c.round : c.shown && !c.ground && !c.rim;
		const dress = list(c.chrome).length - own;
		const dressOk = dress === 0 || (c.hooked && c.style === 'standard');
		if (!shape || !dressOk) broken.push(`${c.id}/${c.style}: ${shape ? '' : 'pill shape lost; '}${dressOk ? '' : `${dress} skin textures on the goal (${list(c.chrome).slice(own).join(', ')})`}`);
	}
	assert.deepEqual(broken, [], 'every skin, both styles');
	assert.ok(list(out.slim.chrome).length > list(base.standard.chrome).length, "off the Pill bar the skin's own live-goal dress stays (Celestial)");
});

// The looks built on window frame art (Celestial, Obsidian, Folio, the Polestar Looks and the class looks) and their
// metal (Theme.SkinKit.pillFrame's opts.metal).
const METAL = {
	celestial: '0.76 0.60 0.32',
	obsidian: '0.68 0.74 0.84',
	folio: '0.74 0.56 0.28',
	ember: '0.74 0.50 0.30',
	forest: '0.56 0.44 0.28',
	halo_craft: '0.76 0.62 0.34',
	class_hunter: '0.58 0.46 0.30',
	class_mage: '0.48 0.56 0.74',
	mocha: '0.66 0.64 0.80',
	nord: '0.56 0.66 0.76',
	class_paladin: '0.76 0.66 0.42',
	class_priest: '0.74 0.72 0.68',
	class_rogue: '0.48 0.48 0.54',
	rose_pine: '0.74 0.54 0.50',
	class_shaman: '0.52 0.44 0.34',
	tactical: '0.62 0.66 0.74',
	class_warlock: '0.54 0.44 0.62',
	class_warrior: '0.56 0.46 0.38'
};

// Those looks dress super compact like their window (hooks.guidePill): a 2 px rim of their metal and the
// star's badge ringed the same. The Pill bar keeps its round rim; off it, a tall pill (All objectives' card) wears
// the window frame's corners and rails in place of the rim, on a touch of its grain. Polestar's own keeps the house
// 1 px rim and accent. The Transparent style and a switch to a look without the hook take the frame off and give
// the rim back.
const lua = ids => '{ ' + [...ids, 'polestar'].map(i => `"${i}"`).join(', ') + ' }';
const DRESS = `
local w = stub.world
w.addMap(1429, { name = "Elwynn Forest", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.setLevel(5)
w.setZone("Elwynn Forest", "")
w.moveTo(1429, 47.6, 70.0)
w.onQuest(900, { { required = 20, fulfilled = 4 }, { required = 20, fulfilled = 15 } }, "Two Kinds")
Polestar.RegisterPack({ addon = "Polestar_Test", id = "test", format = 1, title = "Test", author = "Test", version = "1", license = "MIT" })
Polestar.RegisterGuide({ id = "test/both", pack = "test", title = "Both", minLevel = 1, maxLevel = 10, steps = {
	{ title = "Two kinds", goals = {
		{ t = "kill", target = "Young Wolf", npc = 299, count = 20, quest = 900, oi = 1, map = 1429, x = 60, y = 60 },
		{ t = "kill", target = "Kobold Vermin", npc = 6, count = 20, quest = 900, oi = 2, map = 1429, x = 47.6, y = 35.1 },
	} },
} })
Polestar.CharState().welcomeSeen = 1
stub.login()
Polestar.Engine.SetGuide("test/both")
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
Polestar.Set("ui.shown", true)
local Theme, GF = Polestar.Theme, Polestar.UI.GuideFrame
Theme._testShowHidden = true
Theme.LoadInstalledSkins()
local function rgb(t) local r, g, b = t:GetVertexColor(); return string.format("%.2f %.2f %.2f", r, g, b) end
-- The skin's frame corners shown on f (its corner art, Polestar_Skins/Skins/<Skin>/Media/Chrome/corner).
local function corners(f)
	local n = 0
	for _, t in ipairs({ f:GetRegions() }) do
		if t.GetObjectType and t:GetObjectType() == "Texture" and t:IsShown() and tostring(t:GetTexture() or ""):find("Chrome\\\\corner$") then n = n + 1 end
	end
	return n
end
local function snap()
	GF.Render(); GF.Layout(); stub.advance(1); GF.Layout()
	local card = GF.parts.card
	local p = rawget(card, "psPill")
	local m = GF.mini.Menu
	local row
	for _, r in ipairs(GF.rows) do if r:IsShown() and rawget(r, "psPill") and r.psPill.ground.top:IsShown() then row = r end end
	local rp = row and row.psPill
	local inset
	if p then inset = select(4, p.ground.c.TOPLEFT:GetPoint(1)) end
	local _, _, _, disc = m.Disc:GetPoint(1)
	return { cardH = card:GetHeight(), cardRim = p and p.rim.top:IsShown() or false, cardGround = p and p.ground.top:IsShown() or false,
		cardRound = p and p.ground.c.TOPLEFT:GetTexture() ~= p.ground.top:GetTexture() or false, cardInset = inset or 0,
		cardRight = p and rgb(p.rim.c.TOPRIGHT) or "none", cardLeft = p and rgb(p.rim.c.TOPLEFT) or "none", cardLit = p and p.lit or false,
		cardCorners = corners(card), ring = m.Ring:IsShown() and rgb(m.Ring) or "hidden",
		disc = disc or 0, row = row and { h = row:GetHeight(), rim = rp.rim.top:IsShown(), right = rgb(rp.rim.c.TOPRIGHT), corners = corners(row) } or false }
end
local out = {}
for _, id in ipairs(${lua(Object.keys(METAL))}) do
	Polestar.Set("ui.minimal", false)
	Polestar.Set("ui.style", "standard")
	Polestar.Set("ui.skin", id)
	stub.advance(0.5)
	Polestar.Set("ui.minimal", true)
	Polestar.Set("ui.minimalPill", true)
	Polestar.Set("ui.minimalGoals", true)
	local pill = snap()
	Polestar.Set("ui.minimalPill", false)
	local square = snap()
	Polestar.Set("ui.minimalGoals", false)
	local one = snap()
	out[id] = { pill = pill, square = square, one = one, accent = string.format("%.2f %.2f %.2f", Theme.Accent()), muted = string.format("%.2f %.2f %.2f", Theme.Color("textMuted")) }
end
Polestar.Set("ui.skin", "celestial")
Polestar.Set("ui.minimalGoals", true)
stub.advance(0.5)
snap()
Polestar.Set("ui.style", "transparent")
stub.advance(0.5)
out.transparent = snap()
Polestar.Set("ui.style", "standard")
stub.advance(0.5)
snap()
Polestar.Set("ui.skin", "polestar")
stub.advance(0.5)
out.left = snap()
emit(out)
`;

test('the looks on window frame art dress the super compact pills and badge like their window', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', 'Polestar_Skins'], script: DRESS }).emitted.at(-1);
	for (const [id, rgb] of Object.entries(METAL)) {
		const o = out[id];
		assert.ok(o.pill.cardH >= 26, `${id}: All objectives' card is a tall pill (${o.pill.cardH})`);
		assert.deepEqual([o.pill.cardRound, o.pill.cardRim, o.pill.cardCorners, o.pill.cardRight, o.pill.cardInset], [true, true, 0, rgb, 2],
			`${id}: the Pill bar keeps its round rim, 2 px of the metal, no frame corners`);
		assert.deepEqual([o.pill.ring, o.pill.disc], [rgb, 2], `${id}: the badge rings in the metal, 2 px`);
		assert.deepEqual([o.pill.cardLit, o.pill.cardLeft], [true, rgb], `${id}: the live goal's rim is the metal end to end, no accent`);
		assert.deepEqual([o.square.cardGround, o.square.cardRim, o.square.cardCorners], [true, false, 4], `${id}: off the Pill bar the card wears the frame's four corners in place of the rim`);
		assert.ok(o.one.row, `${id}: one goal on its own pill`);
		if (o.one.row.h < 26) {
			assert.deepEqual([o.one.row.rim, o.one.row.right, o.one.row.corners], [true, rgb, 0], `${id}: a one-line pill keeps a thin rim, in the metal`);
		} else {
			assert.deepEqual([o.one.row.rim, o.one.row.corners], [false, 4], `${id}: a tall square goal pill wears the frame`);
		}
	}
	const own = out.polestar;
	assert.deepEqual([own.pill.cardRim, own.pill.cardCorners, own.pill.ring, own.pill.cardInset, own.pill.disc], [true, 0, own.accent, 1, 1], "Polestar's own: the house 1 px rim and the accent ring");
	assert.deepEqual([own.pill.cardLit, own.pill.cardLeft], [true, own.accent], "Polestar's own: the live goal's rim starts in the accent");
	assert.deepEqual([own.square.cardRim, own.square.cardCorners], [true, 0], "Polestar's own: no frame off the Pill bar either");
	assert.equal(own.one.row.right, own.muted, "Polestar's own: the rim fades to the muted text colour");
	assert.deepEqual([out.transparent.cardGround, out.transparent.cardRim, out.transparent.cardCorners, out.transparent.ring], [false, false, 0, 'hidden'], 'Transparent: no ground, rim, frame or ring');
	assert.deepEqual([out.left.cardRim, out.left.cardCorners], [true, 0], 'leaving Celestial takes its frame off and gives the rim back');
});

// A goal's pill holds its text GF.PILL_PAD (2 px) further off each rim than a plain row (Jandro: with Hide details
// the one-line pill was too tight), on either bar, at the same wrap; back in the window, the plain row again.
test('a goal on its pill has 2 px more room over and under its text than a plain row', () => {
	const out = runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar', 'Polestar_Skins'], script: DRESS.split('local function rgb')[0] + `
local function goal()
	GF.Render(); GF.Layout(); stub.advance(1); GF.Layout()
	for _, r in ipairs(GF.rows) do
		if r:IsShown() and r.psGoal then
			local _, _, _, _, y = r.Text:GetPoint(1)
			local pp = rawget(r, "psPill")
			return { h = r:GetHeight(), y = y, lines = r.Text:GetNumLines(), pill = pp and pp.ground.top:IsShown() or false }
		end
	end
end
Polestar.Set("ui.skin", "polestar")
Polestar.Set("ui.compact", true)
local out = { compact = goal() }
Polestar.Set("ui.minimal", true)
Polestar.Set("ui.minimalDetailTip", true)
Polestar.Set("ui.minimalPill", true)
out.pill = goal()
Polestar.Set("ui.minimalPill", false)
out.slim = goal()
Polestar.Set("ui.minimal", false)
out.back = goal()
emit(out)
` }).emitted.at(-1);
	const { compact, pill, slim, back } = out;
	for (const [name, o] of [['Pill bar', pill], ['slim bar', slim]]) {
		assert.deepEqual([o.pill, o.lines, o.h, o.y], [true, compact.lines, compact.h + 4, compact.y - 2], `${name}: the pill 4 px taller, its text 2 px lower`);
	}
	assert.deepEqual([back.pill, back.h, back.y], [false, compact.h, compact.y], 'back in the window: the plain row');
});
