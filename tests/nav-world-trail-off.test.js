'use strict';
// The ground trail costs nothing while it is off (#705): its painter and introduction are a folder of their own,
// Polestar_GroundTrail, loaded on demand by Nav/WorldTrail.lua. Off at login, nothing of it is loaded and none of
// its frames or events exist; turned on it loads and starts; turned off again its painter lets go of every event
// and message it heard and paints nothing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

// The game events only the painter listens to (Polestar_GroundTrail/Render.lua's Render.events). Its
// LOADING_SCREEN_DISABLED is left out: the core hears it too, to set early text again (Theme.lua's Fonts, #5293).
// PLAYER_STARTED_LOOKING is left out of the frame count: the arrow hears it too (Nav/Arrow.lua), so the painter's own
// callback is watched instead: a proxy in its place counts the deliveries, and the painter's unregister is looked up
// through it, so a registration it fails to let go of keeps being delivered.
const OWN = ['LOADING_SCREEN_ENABLED'];

test('off, the ground trail loads nothing and hears nothing; on, it loads and starts; off again, it lets go', () => {
	const [out] = runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
local OWN = { ${OWN.map((e) => JSON.stringify(e)).join(', ')} }
local function heard()
 local n = 0
 for _, f in ipairs(stub.frames) do for _, ev in ipairs(OWN) do if f.events[ev] then n = n + 1 end end end
 return n
end
local deliveries, proxies = 0, {}
local register, unregister = Polestar.RegisterEvent, Polestar.UnregisterEvent
local function fromRender() return debug.getinfo(3, "S").source:find("Render.lua", 1, true) ~= nil end
Polestar.RegisterEvent = function(ev, fn, ...)
 if ev == "PLAYER_STARTED_LOOKING" and fromRender() then
  local own = fn
  local proxy = function(...) deliveries = deliveries + 1 return own(...) end
  proxies[own] = proxy
  fn = proxy
 end
 return register(ev, fn, ...)
end
Polestar.UnregisterEvent = function(ev, fn, ...)
 if ev == "PLAYER_STARTED_LOOKING" and proxies[fn] then fn = proxies[fn] end
 return unregister(ev, fn, ...)
end
local function looked()
 local n = deliveries
 stub.fire("PLAYER_STARTED_LOOKING")
 return deliveries - n
end
local function painting()
 local R = Polestar.WorldTrail.Render
 local g = R and R.GroundFrame()
 return g ~= nil and g:GetScript("OnUpdate") ~= nil
end
stub.advance(3)
local out = { offLoaded = C_AddOns.IsAddOnLoaded("Polestar_GroundTrail") and true or false,
 offRender = Polestar.WorldTrail.Render ~= nil, offHeard = heard() }
Polestar.Set("nav.worldTrail", true); stub.advance(1)
out.onLoaded = C_AddOns.IsAddOnLoaded("Polestar_GroundTrail") and true or false
out.onHeard = heard()
out.onLooked = looked()
Polestar.Set("nav.worldTrail", false); stub.advance(1)
out.againHeard, out.againPainting, out.againLooked = heard(), painting(), looked()
out.errors = #Polestar.Errors()
emit(out)`,
	}).emitted;
	assert.deepEqual(out, {
		offLoaded: false, offRender: false, offHeard: 0,
		onLoaded: true, onHeard: OWN.length, onLooked: 1,
		againHeard: 0, againPainting: false, againLooked: 0, errors: 0,
	});
});
