'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ADDONS, runAddon } = require('./helpers/lua');
const { DATA, needs } = require('./helpers/data');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Check the actual packed goals, including guides whose steps only load when opened.
test('every packed spawn list fits Regions.WORK and keeps its target indices', { skip: needs('map-frames.json', 'professions.json') }, (t) => {
	const frames = JSON.parse(readFileSync(join(DATA, 'map-frames.json'), 'utf8'));
	const scales = (rows) => Object.entries(rows).map(([id, f]) =>
		`[${Number(id)}]={${Math.abs(f.left - f.right) / 100},${Math.abs(f.top - f.bottom) / 100}}`).join(',');
	const { emitted: [[guides, lists, largest]] } = runAddon({ script: `
		local ns, guides, lists, largest = {}, 0, 0, 0
		assert(loadfile("addon/Polestar/Nav/Regions.lua"))("Polestar",ns)
		local era,live = {${scales(frames.era)}},{${scales(frames.forever)}}
		local function check(g)
			if not g.spotsPacked then return end
			local size = (g.f == "e" and era[g.map] or live[g.map]) or era[g.map]
			local c,x,y,r = {},{},{},{}
			for s in g.spotsPacked:gmatch("[^;]+") do
				local a,b,d = s:match("^([^,]+),([^,]+),[^,]*,([^,]+)")
				c[#c+1],x[#x+1],y[#y+1],r[#r+1] = 1,a*size[1],b*size[2],tonumber(d)
			end
			if g.fromNpcsAt then
				local _,separators = g.fromNpcsAt:gsub(";","")
				assert(separators+1 == #c)
				for k in g.fromNpcsAt:gmatch("%d+") do assert(g.fromNpcs[tonumber(k)]) end
			end
			assert(ns.Regions.Of(c,x,y,r), "Regions.WORK exceeded")
			lists,largest = lists+1,math.max(largest,#c)
		end
		local function register(g)
			guides = guides+1
			local steps = g.steps or setfenv(assert(loadstring(g.stepsSrc)),{})()
			for _,step in ipairs(steps) do
				for _,goal in ipairs(step.goals) do check(goal) end
			end
		end
		local env = {Polestar={RegisterGuide=register,RetireGuides=function()end}}
		for _,suffix in ipairs({"","_Alliance","_Horde"}) do
			setfenv(assert(loadfile(${JSON.stringify(ADDONS)}.."/Polestar_Guides"..suffix.."/Guides.lua")),env)()
		end
		emit({guides,lists,largest})
	` });
	assert.ok(guides > 0 && lists > 0);
	t.diagnostic(`${guides} guides, ${lists} lists, largest ${largest} spots`);
});
