'use strict';
// Frequent events that bring one kind of fact (money, XP, reputation, exploration,
// achievements) weigh the guide only once something has read a fact of that kind (Compat.reads): a guide
// no step of which asks for it runs no evaluation on a loot, a kill or a reputation tick. Each kind: a
// guide without a goal that reads it counts evaluations (Compat.GetPlayerInfo is read by each one) and a
// guide with one still follows the fact. The Engine side: Core/Engine.lua, "Events that bring one kind of fact".

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { playGuide } = require('./helpers/play-guide');

const PLAIN = ['step Wait', '  task "Wait here"', 'step Then', '  task "Go on"'];

// Lua: the evaluations run while `change` fires its events, 20 times over (the Engine's reads only: Core/Unlocks.lua
// reads the player on a timer of its own).
const evaluations = (change) => `
	local n, info = 0, Polestar.Compat.GetPlayerInfo
	Polestar.Compat.GetPlayerInfo = function(...)
		if debug.traceback():find("Engine.lua", 1, true) then n = n + 1 end
		return info(...)
	end
	snap()
	n = 0
	for i = 1, 20 do
		${change}
		stub.advance(0.5)
	end
	emit({ evaluations = n })`;

const KINDS = {
	money: { change: 'w.setMoney(100 + i)', goal: ['step Earn', '  money 5000', 'step Then', '  task "Go on"'], fact: 'w.money = 6000', events: ['PLAYER_MONEY'] },
	xp: { change: 'w.setXP(100 + i); stub.fire("PLAYER_XP_UPDATE", "player")', goal: ['step Level', '  level 5.5', 'step Then', '  task "Go on"'], fact: 'w.xp = w.xpMax', events: ['PLAYER_XP_UPDATE'] },
	faction: { change: 'w.setRep(72, "Stormwind", 5, 1000 + i, 0, 3000)', goal: ['step Grind', '  rep Stormwind Revered', 'step Then', '  task "Go on"'], fact: 'w.factions[72] = { name = "Stormwind", standing = 7, value = 21100, barMin = 21000, barMax = 42000 }', events: ['UPDATE_FACTION', 'CHAT_MSG_COMBAT_FACTION_CHANGE'] },
	explored: { change: 'stub.fire("MAP_EXPLORATION_UPDATED")', goal: ['step Look', '  explore 50,40', 'step Then', '  task "Go on"'], before: 'w.addArea(1429, 0, 0, 100, 100, 87)', prep: 'E.GetGuide().steps[1].goals[1].f = nil -- the stub has no Era map frames', fact: 'w.explored[87] = true', events: ['MAP_EXPLORATION_UPDATED'] },
	achievement: { change: 'stub.fire("CRITERIA_UPDATE")', goal: ['step Win', '  achieve 9001 "Legacy: Test"', 'step Then', '  task "Go on"'], before: 'w.addAchievement(9001, "Legacy: Test", { { "Kill 10", 10 } })', fact: 'local a = w.achievements[9001] a.completed = true a.criteria[1].cur, a.criteria[1].completed = 10, true', events: ['ACHIEVEMENT_EARNED', 'CRITERIA_UPDATE', 'CRITERIA_EARNED'] },
};

for (const [kind, k] of Object.entries(KINDS)) {
	test(`${kind}: a guide that never reads it runs no evaluation on its events`, () => {
		const out = playGuide(PLAIN, evaluations(k.change), k.before || '').pop();
		assert.equal(out.evaluations, 0);
	});
	// The fact changes without any event; each event alone must bring the guide to it (so a missing registration fails).
	for (const event of k.events) {
		test(`${kind}: a guide with a goal that reads it follows ${event} alone`, () => {
			const [open, done] = playGuide(k.goal, `${k.prep || ''}
				snap()
				${k.fact}
				stub.fire("${event}", "player")
				snap()`, k.before || '');
			assert.equal(open.live, 1);
			assert.equal(done.live, 2, 'the fact reached the goal: the step passes');
		});
	}
}

test('xp: XP events passed over keep the XP that a first read outside an evaluation shows', () => {
	// Nothing has read the XP yet (cleared here: the login evaluation already looked ahead at the level goal).
	const [out] = playGuide(['step Wait', '  task "Wait here"', 'step Level', '  level 6', 'step Then', '  task "Go on"'], `
		stub.advance(0.5)
		Polestar.Compat.reads.xp = nil
		w.xpMax = 1000
		w.setXP(100); stub.fire("PLAYER_XP_UPDATE", "player")
		w.setXP(400); stub.fire("PLAYER_XP_UPDATE", "player")
		emit({ left = E.GetStepView(2).goals[1].xpLeft or -1 })`);
	assert.equal(out.left, 600, 'XP to go from the XP the character has now');
});

test('xp: a level reached while only an XP event comes still moves the guide, after a look at the skip warning', () => {
	// Engine.SkipWarning() reads the player again without evaluating the guide: the XP event must compare the client's
	// level with the one the last evaluation saw, not with that refreshed read.
	const [before, after] = playGuide(['step One', '  when level < 6', '  task "One"', 'step Two', '  task "Two"'], `
		snap()
		w.level = 6 -- as the client does it, with no event of its own
		E.SkipWarning()
		stub.fire("PLAYER_XP_UPDATE", "player")
		snap()`);
	assert.equal(before.live, 1);
	assert.equal(after.live, 2, 'the level 6 character is past the `when level < 6` step');
});

test('xp: an XP event passed over with no XP readable shows what an evaluation shows (none)', () => {
	const [out] = playGuide(['step Wait', '  task "Wait here"', 'step Level', '  level 6', 'step Then', '  task "Go on"'], `
		stub.advance(0.5)
		Polestar.Compat.reads.xp = nil
		w.xpMax = 1000
		w.setXP(400); stub.fire("PLAYER_XP_UPDATE", "player")
		UnitXP = function() return nil end
		stub.fire("PLAYER_XP_UPDATE", "player")
		emit({ left = E.GetStepView(2).goals[1].xpLeft or -1 })`);
	assert.equal(out.left, 1000, 'no XP read counts as none, as Compat.GetPlayerInfo does');
});
