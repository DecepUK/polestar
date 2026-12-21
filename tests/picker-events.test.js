'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

test('Events appears in the Guides sidebar and groups holiday routes for the current faction', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua', 'stub_ui.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Theme/Theme.xml', 'UI/UI.xml'] }],
		script: `
uistub.install()
stub.world.faction = "Alliance"
stub.login()

local function add(id, title, faction, category, folder)
	uistub.guides[id] = {
		id = id, pack = "guides", title = title, faction = faction, category = category, folder = folder,
		minLevel = 10, maxLevel = 60, steps = { { title = title, goals = { { t = "note", text = title } } } },
	}
	table.insert(uistub.order, id)
end
add("forever/winter-test/alliance", "Winter Veil: Ironforge", "Alliance", "Events", "Feast of Winter Veil")
add("forever/winter-test/horde", "Winter Veil: Orgrimmar", "Horde", "Events", "Feast of Winter Veil")
add("forever/lunar-test", "Lunar Festival", nil, "Events", "Lunar Festival")
add("forever/misc-test", "Winter Veil Notes", nil, "Miscellaneous", nil)

local P = Polestar.UI.Picker
Polestar.UI.ShowPicker()
P.SetView("browse")
P.SetCategory("Events")
P.Render()

local index = {}
for i, category in ipairs(P.categories) do index[category] = i end
local entries, count = P.Entries("", "Events")
local rows = {}
for _, entry in ipairs(entries) do
	rows[#rows + 1] = entry.kind == "folder" and entry.text or entry.guide.id
end
local _, searchCount = P.Entries("winter veil", "Events")
emit({ category = P.Category(), count = count, searchCount = searchCount, rows = rows,
	eventsBeforeMisc = index.Events and index.Miscellaneous and index.Events < index.Miscellaneous })
`,
	}).emitted;

	assert.deepEqual(result, {
		category: 'Events',
		count: 2,
		searchCount: 1,
		rows: ['Feast of Winter Veil', 'forever/winter-test/alliance', 'Lunar Festival', 'forever/lunar-test'],
		eventsBeforeMisc: true,
	});
});
