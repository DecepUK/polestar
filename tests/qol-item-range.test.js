'use strict';
// The client blocks item range checks in combat, on friendly targets too (#871, #1198).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const FILES = { name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Theme/Theme.xml', 'QoL/QoL.xml'] };

test('item range: no check in combat on any target; still checked out of combat', () => {
	const out = runAddon({ stubs: ['stub_qol.lua'], addons: [FILES], login: true, script: `
		local C, q = Polestar.QoL.Client, stub.qol
		q.inRange = false
		q.target = { name = "Wolf", hostile = true }
		emit({ C.ItemInRange(5185) })
		q.combat(true)
		emit({ pcall(C.ItemInRange, 5185) })
		q.target = { name = "Ally", friend = true }
		emit({ pcall(C.ItemInRange, 5185) })
		q.combat(false)
		emit({ C.ItemInRange(5185) })
	` }).emitted;
	assert.deepEqual(out, [[false], [true], [true], [false]]);
});

test('QoL Client.ItemInRange and Social helpers treat secret UnitExists, UnitAffectingCombat, and invite role flags safely', () => {
	const [out] = runAddon({ stubs: ['stub_qol.lua'], addons: [FILES], login: true, script: `
		local C, S, q = Polestar.QoL.Client, Polestar.QoL.Social, stub.qol
		local function boom() error("secret touched") end
		local SECRET = setmetatable({}, { __eq = boom, __lt = boom, __le = boom, __index = boom, __tostring = function() return "secret" end })
		local baseIsSecret = issecretvalue
		function issecretvalue(v) return rawequal(v, SECRET) or (baseIsSecret and baseIsSecret(v)) end

		local origUnitExists = UnitExists
		UnitExists = function() return SECRET end
		local rangeNil = C.ItemInRange(5185) == nil
		UnitExists = function() return 1 end
		q.inRange = false
		local rangeOne = C.ItemInRange(5185)
		UnitExists = origUnitExists

		Polestar.Set("qol.acceptSummon", true)
		Polestar.Set("qol.acceptResurrect", true)
		local origCombat = UnitAffectingCombat
		for _, flag in ipairs({ SECRET, 1, true }) do
			UnitAffectingCombat = function() return flag end
			assert(not S.TakeResurrect("Priest") and not S.TakeSummon())
		end
		UnitAffectingCombat = function() return nil end
		assert(not S.TakeResurrect("Priest") and not S.TakeSummon())
		UnitAffectingCombat = nil
		assert(not S.TakeResurrect("Priest") and not S.TakeSummon())
		UnitAffectingCombat = origCombat
		assert(S.TakeResurrect("Priest") and S.TakeSummon())

		Polestar.Set("qol.acceptPartyFriends", true)
		Polestar.Set("qol.declinePartyStrangers", true)
		q.social.friends.Fay = true
		local function invite(name, tank, healer, damage)
			q.calls = {}
			S.OnPartyInvite(nil, name, tank, healer, damage)
			for _, c in ipairs(q.calls) do
				if c[1] == "AcceptGroup" or c[1] == "DeclineGroup" then return c[1] end
			end
		end
		for _, name in ipairs({ "Fay", "Stranger" }) do
			assert(not invite(name, SECRET, false, false))
			assert(not invite(name, false, SECRET, false))
			assert(not invite(name, false, false, SECRET))
		end
		assert(invite("Fay", false, false, false) == "AcceptGroup")
		assert(not invite("Fay", 1, false, false))
		assert(invite("Stranger", 1, false, false) == "DeclineGroup")

		issecretvalue = baseIsSecret
		emit({ rangeNil = rangeNil, rangeOne = rangeOne })
	` }).emitted;
	assert.deepEqual(out, { rangeNil: true, rangeOne: false });
});
