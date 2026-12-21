'use strict';
// The Characters page's snapshot (Alts/Snapshot.lua) and the materials it counts (Core/Materials.lua) while the
// player plays on: TABS_CHANGED comes after every goal tick, and each one used to walk every registered guide again
// (Materials.Tracked) and, while resting, write the whole entry at once. Now a tab change that leaves the guides,
// steps and titles as they were writes nothing and keeps the tracked materials; the fields that cost much (mats,
// profs, attunes, tabs) are read when their own event came (mats, profs, attunes also every 60 s).
// What is saved at logout (PLAYER_CAMPING) is what a write that reads everything saves. Real Core and Alts
// manifests, stub world.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK, TEST_SOURCE } = require('./helpers/packs');

const GUIDES = `
${TEST_PACK}
${TEST_SOURCE}
local function guide(id, item)
	Polestar.RegisterGuide({ id = id, pack = "test", title = id, faction = "Alliance", minLevel = 1, maxLevel = 60, zone = 1429, steps = {
		{ title = "One", goals = { { t = "collect", item = item, itemName = "Item " .. item, count = 10 }, { t = "auction", item = item, itemName = "Item " .. item, count = 10 } } },
		{ title = "Two", goals = { { t = "level", level = 60 } } },
	} })
end
guide("test/a", 2589)
guide("test/b", 2592)
guide("test/c", 4306)
`;

function run(script, saved) {
	return runAddon({
		stubs: ['stub_world.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Theme/Theme.xml', 'Alts/Alts.xml'] }],
		saved: saved ? { Polestar: saved } : undefined,
		script: `${GUIDES}
stub.login()
local E, A, M, w = Polestar.Engine, Polestar.Alts, Polestar.Materials, stub.world
local entry = function() return PolestarDB.alts.chars[A.Key()] end
-- Reads the Write makes, counted where each is made.
local n = { tabs = 0, mats = 0, profs = 0, walk = 0 }
local getTabs, own, rank, list = E.GetTabs, M.OwnCounts, Polestar.Compat.GetSkillRank, Polestar.Guides.List
E.GetTabs = function(...) n.tabs = n.tabs + 1 return getTabs(...) end
M.OwnCounts = function(...) n.mats = n.mats + 1 return own(...) end
Polestar.Compat.GetSkillRank = function(...) n.profs = n.profs + 1 return rank(...) end
Polestar.Guides.List = function(...) n.walk = n.walk + 1 return list(...) end
local function zero() for k in pairs(n) do n[k] = 0 end end
local function copy(t) local o = {} for k, v in pairs(t) do o[k] = v end return o end
${script}`,
	}).emitted;
}

test('a tab change with the same guides, steps and titles saves nothing and keeps the tracked materials', () => {
	const [out] = run(`
E.OpenTab("test/a", true); E.OpenTab("test/b"); stub.advance(30)
E.OpenTab("test/a", true)
stub.advance(30)
local seen0 = entry().seen
local list0, active0 = E.GetTabs()
M.Tracked(); zero()
-- Goal ticks: the same tabs again and again.
for _ = 1, 20 do Polestar.Fire("TABS_CHANGED", list0, active0) end
local tracked = M.Tracked()
stub.advance(30)
emit({ walks = n.walk, writes = n.tabs, mats = n.mats, tracked = tracked[2589] == true and tracked[2592] == true })`);
	assert.deepEqual(out, { walks: 0, writes: 0, mats: 0, tracked: true });
});

test('a tab opened or closed changes the tracked materials and the saved tabs', () => {
	const [out] = run(`
E.OpenTab("test/a", true); stub.advance(30)
local before = M.Tracked()
local had = before[4306] == true
E.OpenTab("test/c", true); stub.advance(30)
local after = M.Tracked()
local e = entry()
emit({ had = had, has = after[4306] == true, tabs = #e.tabs, ids = { e.tabs[1].id, e.tabs[2] and e.tabs[2].id }, mats = e.mats and e.mats[4306] or false })`);
	assert.equal(out.had, false);
	assert.equal(out.has, true);
	assert.equal(out.tabs, 2);
});

test('while resting a burst of money changes writes at once each, but reads none of the costly fields', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); stub.advance(30)
local writes = 0
Polestar.On("ALTS_UPDATED", function() writes = writes + 1 end)
zero()
for i = 1, 30 do
	w.setMoney(1000 + i)
end
emit({ writes = writes, money = entry().money, reads = copy(n) })`);
	assert.equal(out.writes, 30);
	assert.equal(out.money, 1030);
	assert.deepEqual(out.reads, { tabs: 0, mats: 0, profs: 0, walk: 0 });
});

test('a reload right after a money change while resting saves the new money', () => {
	const [out] = run(`
w.resting = true
stub.advance(30)
w.setMoney(321)
stub.fire("PLAYER_LEAVING_WORLD")
stub.fire("PLAYER_LOGOUT")
emit(entry().money)`);
	assert.equal(out, 321);
});

test('a guide\'s steps replaced in an open tab are tracked at once; moving a tab changes nothing', () => {
	const [out] = run(`
E.OpenTab("test/a", true); E.OpenTab("test/b"); stub.advance(30)
M.Tracked(); zero()
E.MoveTab(1, 2); stub.advance(1)
M.Tracked()
local moved = n.walk
local ok = Polestar.API.ReplaceSteps("test/a", { { title = "New", goals = { { t = "collect", item = 4306, itemName = "Item 4306", count = 10 }, { t = "auction", item = 4306, itemName = "Item 4306", count = 10 } } } })
w.addItem(4306, 4)
stub.fire("PLAYER_CAMPING")
local t = M.Tracked()
emit({ ok = ok, moved = moved, old = t[2589] == true, new = t[4306] == true, saved = entry().mats and entry().mats[4306] or 0 })`);
	assert.deepEqual(out, { ok: true, moved: 0, old: false, new: true, saved: 4 });
});

test('bag changes are saved within the coalescing time and at camping', () => {
	const [out] = run(`
E.OpenTab("test/a", true); w.addItem(2589, 1); stub.advance(30)
local first = entry().mats and entry().mats[2589]
w.addItem(2589, 2)
stub.advance(90)
local later = entry().mats[2589]
w.addItem(2589, 5)
stub.fire("PLAYER_CAMPING")
emit({ first = first, later = later, camping = entry().mats[2589] })`);
	assert.deepEqual(out, { first: 1, later: 3, camping: 8 });
});

test('resting changes, camping and quitting still write at once', () => {
	const [out] = run(`
stub.advance(30)
local writes = 0
Polestar.On("ALTS_UPDATED", function() writes = writes + 1 end)
w.resting = true; stub.fire("PLAYER_UPDATE_RESTING")
local a = writes
stub.fire("PLAYER_CAMPING")
local b = writes
stub.fire("PLAYER_QUITING")
emit({ resting = a, camping = b, quitting = writes })`);
	assert.deepEqual(out, { resting: 1, camping: 2, quitting: 3 });
});

test('a coalesced write reads money at once but mats, profs and tabs only on their trigger or after 60 s', () => {
	const [out] = run(`
E.OpenTab("test/a", true); stub.advance(30)
w.learnSkill(171, "Alchemy", 5, 75); stub.advance(11)
local first = { profs = entry().profs and entry().profs[171] or false }
zero()
w.money = 12345; stub.fire("PLAYER_MONEY"); stub.advance(11)
local quiet = { money = entry().money, walk = copy(n) }
-- Skills change without their event: the entry keeps the old rank until the 60 s are up.
w.skills[171].rank = 9
w.money = 20000; stub.fire("PLAYER_MONEY"); stub.advance(11)
local held = { rank = entry().profs[171], money = entry().money }
stub.advance(60); w.money = 30000; stub.fire("PLAYER_MONEY"); stub.advance(11)
local aged = { rank = entry().profs[171], money = entry().money }
-- Their own events do read them.
w.skills[171].rank = 12
stub.fire("SKILL_LINES_CHANGED"); stub.advance(11)
local own = entry().profs[171]
zero()
Polestar.Fire("MATERIALS_COUNTS"); stub.advance(11)
local mats = copy(n)
emit({ first = first, quiet = quiet, held = held, aged = aged, own = own, mats = mats })`);
	assert.deepEqual(out.first, { profs: 5 });
	assert.equal(out.quiet.money, 12345);
	assert.deepEqual(out.quiet.walk, { tabs: 0, mats: 0, profs: 0, walk: 0 });
	assert.deepEqual(out.held, { rank: 5, money: 20000 });
	assert.deepEqual(out.aged, { rank: 9, money: 30000 });
	assert.equal(out.own, 12);
	assert.equal(out.mats.mats, 1);
	assert.equal(out.mats.profs, 0);
});

test('at logout the entry equals a write that reads everything', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); E.OpenTab("test/b"); stub.advance(30)
w.learnSkill(171, "Alchemy", 5, 75); stub.advance(3)
-- Changes with no trigger of their own, then the logout request.
w.skills[171].rank = 40
E.OpenTab("test/c", true)
w.money = 99999; stub.fire("PLAYER_MONEY")
stub.fire("PLAYER_CAMPING")
local camped = entry()
camped.seen = nil
local saved = copy(camped)
A.Write(true)
local full = entry()
full.seen = nil
local function same(a, b)
	if type(a) ~= "table" or type(b) ~= "table" then return a == b end
	for k, v in pairs(a) do if not same(v, b[k]) then return false end end
	for k in pairs(b) do if a[k] == nil then return false end end
	return true
end
emit({ same = same(saved, full), profs = saved.profs and saved.profs[171], tabs = #saved.tabs, money = saved.money })`);
	assert.deepEqual(out, { same: true, profs: 40, tabs: 3, money: 99999 });
});

test('resting, a bag change saves the new counts and the attunement at once, a reload after it included', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); w.addItem(2589, 1); stub.advance(30)
local owned = false
local reads = 0
Polestar.Codex = Polestar.Codex or {}
Polestar.Codex.IsLoaded = function() return true end
Polestar.Dungeons = { Load = function() return true end, List = function() return { { key = "d", attune = { A = 1, H = 1 } } } end,
	Attunements = function() return { {} } end, AttunementState = function() reads = reads + 1 return { done = owned } end }
w.setMoney(5); stub.advance(1)
local before = entry().attunes and entry().attunes.done
owned = true
w.addItem(2589, 2)
stub.fire("PLAYER_LEAVING_WORLD"); stub.fire("PLAYER_LOGOUT")
emit({ before = before, mats = entry().mats[2589], done = entry().attunes.done })`);
	assert.deepEqual(out, { before: 0, mats: 3, done: 1 });
});

test('not resting, a bag change is saved by the coalesced write', () => {
	const [out] = run(`
E.OpenTab("test/a", true); w.addItem(2589, 1); stub.advance(30)
w.addItem(2589, 2)
local at0 = entry().mats[2589]
stub.advance(11)
emit({ at0 = at0, later = entry().mats[2589] })`);
	assert.deepEqual(out, { at0: 1, later: 3 });
});

// The same steps in the same places (titles, counts) with one item changed: no tab change comes of it, so only GUIDE_REPLACED
// can bring the new materials into the entry.
const SAME_STEPS = `{ { title = "One", goals = { { t = "collect", item = 4306, itemName = "Item 4306", count = 10 }, { t = "auction", item = 4306, itemName = "Item 4306", count = 10 } } },
	{ title = "Two", goals = { { t = "level", level = 60 } } } }`;

test('resting, a guide whose item is replaced (same titles and counts) saves its new materials at once', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); w.addItem(2589, 1); w.addItem(4306, 4); stub.advance(30)
local first = { entry().mats[2589], entry().mats[4306] or 0 }
Polestar.API.ReplaceSteps("test/a", ${SAME_STEPS})
stub.fire("PLAYER_LEAVING_WORLD"); stub.fire("PLAYER_LOGOUT")
emit({ first = first, mats = { entry().mats[2589] or 0, entry().mats[4306] or 0 } })`);
	assert.deepEqual(out, { first: [1, 0], mats: [0, 4] });
});

test('away from rest, a guide whose item is replaced (same titles and counts) is saved by the timer', () => {
	const [out] = run(`
E.OpenTab("test/a", true); w.addItem(2589, 1); w.addItem(4306, 4); stub.advance(30)
Polestar.API.ReplaceSteps("test/a", ${SAME_STEPS})
local at0 = entry().mats[4306] or 0
stub.advance(11)
emit({ at0 = at0, later = entry().mats[4306] or 0 })`);
	assert.deepEqual(out, { at0: 0, later: 4 });
});

test('guides registered later have their materials counted at the next partial write', () => {
	const [out] = run(`
E.OpenTab("test/a", true); stub.advance(70)
w.setMoney(1999); stub.advance(11) -- the counts are fresh from here
zero()
w.setMoney(2000); stub.advance(11)
local before = n.mats
Polestar.Fire("GUIDES_REGISTERED")
w.setMoney(2001); stub.advance(11)
local after = n.mats
-- An imported guide saved again under its id: only PACKS_CHANGED comes.
M.Tracked(); zero()
Polestar.Fire("PACKS_CHANGED", "import")
w.setMoney(2002); stub.advance(11)
emit({ before = before, after = after, saved = n.mats, walked = n.walk > 0 })`);
	assert.deepEqual(out, { before: 0, after: 1, saved: 1, walked: true });
});

test('a realm name that comes in mid-session gets a whole entry, its tabs included', () => {
	const [out] = run(`
E.OpenTab("test/a", true); stub.advance(30)
local key = A.Key()
local realm = "Some Realm"
GetRealmName = function() return realm end
GetNormalizedRealmName = function() return "SomeRealm" end
w.setMoney(2000); stub.advance(11)
emit({ moved = A.Key() ~= key, tabs = entry() and entry().tabs and #entry().tabs or 0, money = entry() and entry().money or 0 })`);
	assert.deepEqual(out, { moved: true, tabs: 1, money: 2000 });
});

// A bag change reads the materials and the attunements again only when an item count or worn state Polestar has read
// reads differently (Compat.ItemsChanged, Compat.ItemsVersion).
const ATTUNE_STUB = `
local attunes = 0
local Compat = Polestar.Compat
Polestar.Codex = Polestar.Codex or {}
Polestar.Codex.IsLoaded = function() return true end
Polestar.Dungeons = { Load = function() return true end, List = function() return { { key = "d", attune = { A = 1, H = 1 } } } end,
	Attunements = function() return { {} } end,
	AttunementState = function()
		attunes = attunes + 1
		local held = Compat.GetItemCount(77, true) > 0 or Compat.IsItemEquipped(77) == true
		return { done = held }
	end }
`;

test('a bag change that leaves every item Polestar read as it was reads no materials and no attunements', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); w.addItem(2589, 1); ${ATTUNE_STUB}
stub.advance(30)
w.setMoney(5)
zero(); attunes = 0
w.addItem(9999, 3) -- an item no step and no attunement asks about
w.addItem(9998, 1)
local quiet = { mats = n.mats, attunes = attunes }
w.addItem(2589, 2)
local own = { mats = n.mats, attunes = attunes, saved = entry().mats[2589] }
emit({ quiet = quiet, own = own })`);
	assert.deepEqual(out.quiet, { mats: 0, attunes: 0 });
	assert.deepEqual(out.own, { mats: 1, attunes: 1, saved: 3 });
});

test('a bank count, a worn item and a count read for the first time still bring the reads', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); ${ATTUNE_STUB}
stub.advance(30)
w.setMoney(5)
local done0 = entry().attunes.done
zero(); attunes = 0
w.bank[77] = 1; stub.fire("BAG_UPDATE_DELAYED")
local banked = { attunes = attunes, done = entry().attunes.done }
w.bank[77] = nil; stub.fire("BAG_UPDATE_DELAYED")
w.equipped[77] = true; stub.fire("BAG_UPDATE_DELAYED")
local worn = entry().attunes.done
w.equipped[77] = nil; stub.fire("BAG_UPDATE_DELAYED")
emit({ done0 = done0, banked = banked, worn = worn, back = entry().attunes.done })`);
	assert.equal(out.done0, 0);
	assert.deepEqual(out.banked, { attunes: 1, done: 1 });
	assert.equal(out.worn, 1);
	assert.equal(out.back, 0);
});

test('another caller of Compat.ItemsChanged between two bag events does not swallow the change', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); w.addItem(2589, 1); stub.advance(30)
w.setMoney(5)
-- A change with no bag event; someone else finds it first.
w.items[2589] = 9
local found = Polestar.Compat.ItemsChanged()
zero()
stub.fire("BAG_UPDATE_DELAYED")
emit({ found = found, mats = n.mats, saved = entry().mats[2589] })`);
	assert.deepEqual(out, { found: true, mats: 1, saved: 9 });
});

test('a coalesced write away from rest keeps the stale flags until it reads', () => {
	const [out] = run(`
E.OpenTab("test/a", true); w.addItem(2589, 1); stub.advance(30)
zero()
w.addItem(2589, 1) -- changed: stale until the write
w.addItem(9999, 1) -- unrelated: must not clear it
stub.advance(11)
emit({ mats = n.mats, saved = entry().mats[2589] })`);
	assert.deepEqual(out, { mats: 1, saved: 2 });
});

test('a count that moved and moved back between two bag events does not leave the sampled one saved', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); stub.advance(70)
w.setMoney(5)
stub.fire("BAG_UPDATE_DELAYED") -- the first bag event reads whatever it finds
-- Bought, sampled by a money write that is due its 60 s read, sold again before the bag event.
w.items[2589] = 1
stub.advance(70); w.setMoney(6)
local sampled = entry().mats and entry().mats[2589] or 0
w.items[2589] = nil
stub.fire("BAG_UPDATE_DELAYED")
local after = entry().mats and entry().mats[2589] or 0
-- Nothing changing counts nothing up.
local v1 = Polestar.Compat.ItemsVersion()
for _ = 1, 20 do Polestar.Compat.GetItemCount(2589); Polestar.Compat.GetItemCount(2589, true); Polestar.Compat.IsItemEquipped(2589) end
stub.fire("BAG_UPDATE_DELAYED")
emit({ sampled = sampled, after = after, steady = Polestar.Compat.ItemsVersion() == v1 })`);
	assert.deepEqual(out, { sampled: 1, after: 0, steady: true });
});

test('a read between two bag events leaves ItemsChanged reporting the change, once', () => {
	const [out] = run(`
E.OpenTab("test/a", true); stub.advance(30)
local C = Polestar.Compat
C.GetItemCount(2589)
w.items[2589] = 3
C.GetItemCount(2589) -- sampled
local first = C.ItemsChanged()
local second = C.ItemsChanged()
C.IsItemEquipped(2589)
w.equipped[2589] = true
C.IsItemEquipped(2589) -- sampled
emit({ first = first, second = second, worn = C.ItemsChanged(), again = C.ItemsChanged() })`);
	assert.deepEqual(out, { first: true, second: false, worn: true, again: false });
});

// A quest turned in: the client's completion flag can still be false when the attunement is read at the event.
test('an attunement read at a turn-in with the flag not set yet is read again until the quest log refreshes', () => {
	const [out] = run(`
w.resting = true
E.OpenTab("test/a", true); ${ATTUNE_STUB}
local flag = false
Polestar.Dungeons.AttunementState = function() attunes = attunes + 1; return { done = flag } end
stub.advance(30)
w.addItem(9990, 1) -- the first bag event: the version is known from here
w.setMoney(5)
stub.fire("QUEST_TURNED_IN") -- saved with the flag still false
local atTurnIn = entry().attunes.done
flag = true
w.addItem(9999, 1) -- a bag change that reads no watched item differently
local afterBag = entry().attunes.done
stub.advance(1)
stub.fire("QUEST_LOG_UPDATE") -- settled: one more read a frame later, then back to reading on a change only
stub.advance(0)
local afterLog = entry().attunes.done
attunes = 0
w.addItem(9998, 1)
emit({ atTurnIn = atTurnIn, afterBag = afterBag, afterLog = afterLog, laterReads = attunes })`);
	assert.equal(out.atTurnIn, 0);
	assert.equal(out.afterBag, 1, 'the flag settled: the next write reads it');
	assert.equal(out.afterLog, 1);
	assert.equal(out.laterReads, 0, 'an unrelated bag change reads no attunement again');
});

const TURN_IN = `
w.resting = true
E.OpenTab("test/a", true); ${ATTUNE_STUB}
Polestar.Dungeons.AttunementState = function() attunes = attunes + 1; return { done = true } end
stub.advance(30)
w.addItem(9990, 1)
w.setMoney(5)
`;

test('a quest log update in the same frame as the turn-in ends the attunement wait', () => {
	const [out] = run(`${TURN_IN}
stub.fire("QUEST_TURNED_IN")
stub.fire("QUEST_LOG_UPDATE") -- the same frame: the clock has not moved
stub.advance(0)
attunes = 0
w.setMoney(6)
w.setMoney(7)
emit({ reads = attunes })`);
	assert.equal(out.reads, 0, 'later money changes read no attunement');
});

test('without a quest log update the attunement wait ends a few seconds after the turn-in', () => {
	const [out] = run(`${TURN_IN}
stub.fire("QUEST_TURNED_IN")
attunes = 0
w.setMoney(6)
local during = attunes
stub.advance(10)
attunes = 0
w.setMoney(7)
w.setMoney(8)
emit({ during = during, after = attunes })`);
	assert.ok(out.during > 0, 'the attunement is read again while waiting');
	assert.equal(out.after, 0, 'the wait has ended');
});
