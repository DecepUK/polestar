'use strict';
// Free mode: moving far across the same map without finishing a quest or crossing a zone border replans from the
// player's new position instead of staying on a plan built hundreds of yards away (#5992).

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');
const { writeCodexPack } = require('./helpers/codex');
const { TEST_PACK } = require('./helpers/packs');

const codex = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'codex', 'free-mode.json'), 'utf8'));
const pack = writeCodexPack(codex);
after(() => pack.cleanup());

const maps = Object.entries(codex.frames)
	.map(([id, f]) => `w.addMap(${id}, { name = ${JSON.stringify(codex.zones[id].name)}, c = ${f.c}, left = ${f.left}, right = ${f.right}, top = ${f.top}, bottom = ${f.bottom} })`)
	.join('\n');

test('walking across the same zone replans Nearest mode onto a nearby quest (#5992)', () => {
	const [before, moved, stopped] = runAddon({
		stubs: ['stub_world.lua'],
		before: `${pack.stubLua}
local w = stub.world
${maps}
w.level, w.race, w.raceName, w.faction = 20, "Human", "Human", "Alliance"
w.class, w.className = "WARRIOR", "Warrior"
w.moveTo(9001, 50, 52)`,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Theme/Theme.xml', 'Lookup/Lookup.xml'] }],
		login: true,
		script: `local E, F, w = Polestar.Engine, Polestar.Free, stub.world
Polestar.Set("free.pick", "near")
w.accept(7001, { { text = "Ridge Gnoll slain: 5/5", required = 5, fulfilled = 5 } }, "Gnoll Trouble")
w.progress(7001, 1, 5)
w.accept(7003, { { text = "Marsh Lurker slain: 0/6", required = 6 } }, "Lurkers in the Marsh")
stub.advance(1)
assert(F.Start())
stub.advance(1)
emit({ first = E.GetStepView(1).title, live = E.GetStepView(E.GetStepIndex()).title })

-- Walk ~1,000 yd across the same map to the marsh lurkers and kill 5 of 6 without calling F.Plan().
w.moveTo(9001, 16, 16)
w.progress(7003, 1, 5)
stub.advance(3)
emit({ first = E.GetStepView(1).title, live = E.GetStepView(E.GetStepIndex()).title })

-- Closing Free mode stops the movement watcher cleanly.
local plans = 0
local build = F.Build
F.Build = function(...) plans = plans + 1; return build(...) end
F.Stop()
w.moveTo(9001, 50, 52)
stub.advance(5)
emit({ plans = plans, on = F.IsOn() })`,
	}).emitted;
	assert.equal(before.first, 'Gnoll Trouble');
	assert.equal(before.live, 'Gnoll Trouble');
	assert.equal(moved.first, 'Lurkers in the Marsh');
	assert.equal(moved.live, 'Lurkers in the Marsh');
	assert.equal(stopped.plans, 0);
	assert.equal(stopped.on, false);
});

test('movement replan waits out combat and skips while Free mode is a background tab (#5992)', () => {
	const [inCombat, afterCombat, inBg, backActive] = runAddon({
		stubs: ['stub_world.lua'],
		before: `${pack.stubLua}
local w = stub.world
${maps}
w.level, w.race, w.raceName, w.faction = 20, "Human", "Human", "Alliance"
w.class, w.className = "WARRIOR", "Warrior"
w.moveTo(9001, 50, 52)`,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Theme/Theme.xml', 'Lookup/Lookup.xml'] }],
		login: true,
		script: `local E, F, w = Polestar.Engine, Polestar.Free, stub.world
Polestar.Set("free.pick", "near")
w.accept(7001, { { text = "Ridge Gnoll slain: 5/5", required = 5, fulfilled = 5 } }, "Gnoll Trouble")
w.progress(7001, 1, 5)
w.accept(7003, { { text = "Marsh Lurker slain: 0/6", required = 6 } }, "Lurkers in the Marsh")
stub.advance(1)
assert(F.Start())
stub.advance(1)

local plans = 0
local build = F.Build
F.Build = function(...) plans = plans + 1; return build(...) end

-- Moving while in combat must not replan until combat ends.
stub.inCombat = true
w.moveTo(9001, 16, 16)
stub.advance(4)
emit({ plans = plans })
stub.inCombat = false
stub.advance(3)
emit({ plans = plans })

-- Moving while Free mode is in a background tab must not replan until the tab is selected again.
${TEST_PACK}
assert(Polestar.RegisterGuide({ id = "test/other", pack = "test", title = "Other", minLevel = 1, maxLevel = 60, steps = {
	{ title = "Other", goals = { { t = "goto", map = 9001, x = 50, y = 52, text = "Here" } } },
} }))
assert(E.OpenTab("test/other", true))
assert(E.GetGuide().id == "test/other")
stub.advance(1)
plans = 0
w.moveTo(9001, 50, 52)
stub.advance(4)
emit({ plans = plans })
E.SelectTab(1)
stub.advance(1)
emit({ plans = plans })`,
	}).emitted;
	assert.equal(inCombat.plans, 0, 'no replan while in combat');
	assert.ok(afterCombat.plans >= 1, 'replans once combat ends');
	assert.equal(inBg.plans, 0, 'no replan while Free mode is a background tab');
	assert.ok(backActive.plans >= 1, 'replans on switching back to the Free mode tab');
});
