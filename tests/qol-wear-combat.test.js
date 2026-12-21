'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function twoOffers(refuse) {
	const [waiting, after, final] = runAddon({
		stubs: ['stub_qol.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Core/Hooks.lua', 'Theme/Theme.xml', 'QoL/QoL.xml'] }],
		login: true,
		script: `
			local q, W = stub.qol, Polestar.QoL.Wear
			q.items[14] = { name = "Ridge Helm", quality = 2, equipLoc = "INVTYPE_HEAD" }
			q.items[15] = { name = "Cape", quality = 2, equipLoc = "INVTYPE_CLOAK" }
			Polestar.Gear = {
				IsEnabled = function() return true end,
				IsUpgrade = function() return true, 4, 10 end,
				CompareToEquipped = function(link) return { slot = link:find("item:14", 1, true) and 1 or 15 } end,
				Client = { InventoryLink = function() end },
				GetItemInfo = function() end,
			}
			local function offer() return W.Offer() and W.Offer().id or false end
			W.Scan()
			q.addItem(0, 1, 14, 1); W.Scan()
			q.addItem(0, 2, 15, 1); W.Scan()
			assert(offer() == 14)
			q.refuse[14] = ${refuse}
			local events = {}
			Polestar.On("WEAR_OFFER", function() events[#events + 1] = offer() end)
			q.combat(true)
			W.Take()
			W.Scan()
			emit(offer())
			W.Take()
			assert(not q.worn[1] and not q.worn[15])
			q.combat(false); stub.advance(0.6)
			emit({ head = q.worn[1], back = q.worn[15], offer = offer(), events = events })
			W.Take(); stub.advance(0.6)
			emit({ head = q.worn[1], back = q.worn[15], offer = offer() })
		`,
	}).emitted;
	assert.equal(waiting, false);
	const worn = refuse ? {} : { head: 14 };
	assert.deepEqual(after, { ...worn, offer: 15, events: [false, 15] });
	assert.deepEqual(final, { ...worn, back: 15, offer: false });
}

test('a second Wear it press cannot replace the gear waiting for combat to end (#6847)', () => {
	twoOffers(false);
});

test('the next offer returns even if the client refuses the queued equip (#6847)', () => {
	twoOffers(true);
});
