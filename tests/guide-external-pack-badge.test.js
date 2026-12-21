'use strict';
// Subtle Community / Imported source badge on the guide window, Play Next card,
// and Guide End window for non-official guides (official Polestar and internal
// guides show no badge).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const FILES = ['Core/Core.xml', 'Theme/Theme.xml', 'UI/UI.xml'];

function run(script) {
	return runAddon({
		stubs: ['stub_ui.lua'],
		addons: [{ name: 'Polestar', files: FILES }],
		script: `uistub.install()\nPolestar.Guides.Pack = uistub.realGuides.Pack\nPolestar.Guides.OWN_EXTRA = uistub.realGuides.OWN_EXTRA\nstub.login()\nlocal GF = Polestar.UI.GuideFrame\nlocal UI = Polestar.UI\nlocal function addGuide(g)\n\tassert(Polestar.RegisterGuide(g))\n\tuistub.guides[g.id] = g\nend\n${script}`,
	}).emitted;
}

test('UI.ExternalPack returns nil on official and internal guides and source metadata on community packs and imported guides', () => {
	const [out] = run(`
		assert(Polestar.RegisterPack({
			id = "community-desolace",
			format = 12,
			addon = "Community_Desolace",
			title = "Desolace Route Pack",
			author = "BeemerFriend",
			version = "1.0.0",
			license = "MIT",
		}))
		assert(Polestar.RegisterPack({ id = "lookup", internal = true, title = "Lookup" }))
		addGuide({
			id = "community-desolace/desolace-40-41",
			pack = "community-desolace",
			title = "Desolace",
			minLevel = 40,
			maxLevel = 41,
			steps = { { title = "Step 1", goals = { { t = "task", text = "Do thing", status = "active" } } } },
		})
		addGuide({
			id = "custom/desolace-40-41",
			pack = "imported",
			title = "Desolace",
			minLevel = 40,
			maxLevel = 41,
			steps = { { title = "Step 1", goals = { { t = "task", text = "Do thing", status = "active" } } } },
		})
		addGuide({
			id = "lookup/test",
			pack = "lookup",
			title = "Lookup Test",
			steps = { { title = "Step 1", goals = { { t = "task", text = "Do thing", status = "active" } } } },
		})

		-- Official Polestar guide
		uistub.setGuide(uistub.elwynn, 1)
		GF.Render(); GF.Layout()
		local officialExt = GF.parts.nav.psExternal ~= nil

		-- Internal lookup guide
		uistub.setGuide("lookup/test", 1)
		GF.Render(); GF.Layout()
		local internalExt = GF.parts.nav.psExternal ~= nil

		-- Community pack guide
		uistub.setGuide("community-desolace/desolace-40-41", 1)
		GF.Render(); GF.Layout()
		local commExt = GF.parts.nav.psExternal

		-- Imported guide
		uistub.setGuide("custom/desolace-40-41", 1)
		GF.Render(); GF.Layout()
		local impExt = GF.parts.nav.psExternal

		emit({
			officialExt = officialExt,
			internalExt = internalExt,
			commLine = commExt and commExt.line or false,
			commAuthor = commExt and commExt.author or false,
			impLine = impExt and impExt.line or false,
			errors = #Polestar.Errors(),
		})
	`);

	assert.equal(out.officialExt, false, 'official Polestar guide has no external source');
	assert.equal(out.internalExt, false, 'internal lookup guide has no external source');
	assert.equal(out.commLine, 'Community pack: Desolace Route Pack');
	assert.equal(out.commAuthor, 'BeemerFriend');
	assert.equal(out.impLine, 'Imported guide');
	assert.equal(out.errors, 0);
});

test('GuideEnd and PlayNext surface the external source on community and imported guides, never on official guides', () => {
	const [out] = run(`
		assert(Polestar.RegisterPack({
			id = "comm-next",
			format = 12,
			addon = "Community_Next",
			title = "Wanderer Routes",
			author = "Scout",
			version = "1.0.0",
			license = "MIT",
		}))
		addGuide({
			id = "comm-next/part-1",
			pack = "comm-next",
			title = "Desolace",
			minLevel = 40, maxLevel = 41,
			next = "comm-next/part-2",
			steps = { { title = "Done", goals = { { t = "task", text = "Finish", status = "done" } } } },
		})
		addGuide({
			id = "comm-next/part-2",
			pack = "comm-next",
			title = "Feralas",
			minLevel = 41, maxLevel = 43,
			steps = { { title = "Start", goals = { { t = "task", text = "Begin", status = "active" } } } },
		})
		addGuide({
			id = "custom/part-2",
			pack = "imported",
			title = "Tanaris",
			minLevel = 43, maxLevel = 45,
			steps = { { title = "Start", goals = { { t = "task", text = "Begin", status = "active" } } } },
		})

		local GE = Polestar.UI.GuideEnd
		uistub.setGuide("comm-next/part-1", 1)
		GE.Show({ guideId = "comm-next/part-1", next = "comm-next/part-2" })
		local endText = GE.frame.Text:GetText()
		GE.Hide()

		GF.PlayNext.Paint(Polestar.Guides.Get("comm-next/part-2"), "comm-next/part-1")
		local commEyebrow = GF.PlayNext.card().Eyebrow:GetText()

		GF.PlayNext.Paint(Polestar.Guides.Get("custom/part-2"), "comm-next/part-1")
		local impEyebrow = GF.PlayNext.card().Eyebrow:GetText()

		GF.PlayNext.Paint(Polestar.Guides.Get(uistub.elwynn), uistub.elwynn)
		local offEyebrow = GF.PlayNext.card().Eyebrow:GetText()

		emit({
			endText = endText,
			commEyebrow = commEyebrow,
			impEyebrow = impEyebrow,
			offEyebrow = offEyebrow,
			errors = #Polestar.Errors(),
		})
	`);

	assert.match(out.endText, /Community pack: Wanderer Routes/);
	assert.equal(out.commEyebrow, 'PLAY NEXT · WANDERER ROUTES');
	assert.equal(out.impEyebrow, 'PLAY NEXT · IMPORTED');
	assert.equal(out.offEyebrow, 'PLAY NEXT');
	assert.equal(out.errors, 0);
});

test('Report a problem warns when reporting on a community pack or imported guide, never on an official guide', () => {
	const [out] = run(`
		assert(Polestar.RegisterPack({
			id = "comm-report",
			format = 12,
			addon = "Community_Report",
			title = "Desolace Route Pack",
			author = "BeemerFriend",
			version = "1.0.0",
			license = "MIT",
		}))
		addGuide({
			id = "comm-report/desolace-40-41",
			pack = "comm-report",
			title = "Desolace",
			minLevel = 40, maxLevel = 41,
			steps = { { title = "Step 1", goals = { { t = "task", text = "Do thing", status = "active" } } } },
		})
		addGuide({
			id = "custom/desolace-40-41",
			pack = "imported",
			title = "Desolace",
			minLevel = 40, maxLevel = 41,
			steps = { { title = "Step 1", goals = { { t = "task", text = "Do thing", status = "active" } } } },
		})

		uistub.setGuide(uistub.elwynn, 1)
		UI.ShowReport()
		local officialShown = PolestarReport.Outdated:IsShown()

		uistub.setGuide("comm-report/desolace-40-41", 1)
		UI.ShowReport()
		local commShown = PolestarReport.Outdated:IsShown()
		local commText = PolestarReport.Outdated:GetText()

		uistub.setGuide("custom/desolace-40-41", 1)
		UI.ShowReport()
		local impShown = PolestarReport.Outdated:IsShown()
		local impText = PolestarReport.Outdated:GetText()

		emit({
			officialShown = officialShown,
			commShown = commShown,
			commText = commText,
			impShown = impShown,
			impText = impText,
			errors = #Polestar.Errors(),
		})
	`);

	assert.equal(out.officialShown, false, 'official guide leaves the Report warning hidden');
	assert.equal(out.commShown, true, 'community pack shows the Report warning');
	assert.match(out.commText, /Desolace Route Pack/);
	assert.match(out.commText, /BeemerFriend/);
	assert.match(out.commText, /not an official Polestar guide/);
	assert.equal(out.impShown, true, 'imported guide shows the Report warning');
	assert.match(out.impText, /imported guide, not an official Polestar guide/);
	assert.equal(out.errors, 0);
});
