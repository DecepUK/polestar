'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const core = { name: 'Polestar', files: ['Core/Init.lua', 'Core/Compat.lua', 'Nav/Nav.xml'] };

test('3D walks use riding and swim abilities before the first sample, then keep the sample', () => {
	const { emitted: [factors] } = runAddon({
		stubs: ['stub_world.lua'], addons: [core],
		script: `
			local N, C = Polestar.Nav, Polestar.Compat
			N.Path = { IsNav3D = function(m) return m == 1 end }
			Polestar.Get = function(k) return k == "nav.navRouting" end
			UnitLevel = function() return 46 end
			N.travel.swimSeen = nil
			local function factor(rank)
				C.GetSkillRank = function(id) assert(id == 762); return rank end
				return N.walk.SwimFactor(false, 1) or false
			end
			local out = {factor(0), factor(75), factor(150)}
			N.travel.druid = true
			C.IsPlayerSpell = function(id) return id == 1066 end
			C.GetSpellCooldown = function() return 0, 0 end
			out[4] = factor(150)
			N.travel.swimSeen = 1.77
			out[5] = factor(0)
			assert(N.walk.SwimFactor(true, 1) == nil and N.walk.SwimFactor(false, 0) == nil)
			emit(out)`,
	});
	assert.deepEqual(factors.map(f => Math.round(f * 100)), [148, 237, 296, 198, 177]);
});

test('untimed ships keep their full expected wait to departure, without blending as a timed connection', () => {
	const { emitted: [times] } = runAddon({
		stubs: ['stub_world.lua'], addons: [core],
		script: `
			local X, N = Polestar.Transit, Polestar.Nav
			local ferry, ride, timed = X.NextDeparture("boat", "boat-feathermoon", 0, "a")
			X.Register({
				routes = { loop = { period = 317000, stops = {{287000,30000},{90000,90000}} } },
				services = { ship = {kind="zeppelin", board=10, routes={{route="loop",a={1},b={2}}},
					wait={a=168.5,b=168.5},ride={a=30,b=30}} }
			})
			N.RegisterTravelData({transports={{
				id="ship", kind="zeppelin", faction=3, ab=30, ba=30, waitA=168.5, waitB=168.5,
				a={"A",0,0,0,1429,10,10}, b={"B",1,0,0,1438,10,10}
			}}}, true)
			local function trip(dep)
				local legs = N.PlanRoute({c=0,wx=0,wy=0,map=1429,faction=1,level=46,speed=7,
					target={c=1,wx=10,wy=0,map=1438,label="Goal"},departure=dep})
				for _,leg in ipairs(legs) do if leg.kind=="zeppelin" then return leg.seconds end end
			end
			emit({ferry, ride, timed, trip(nil), trip(function() return 7, 30, true end)})`,
	});
	assert.deepEqual(times, [168.5, 60.1, false, 199, 37]);
});

test('Roads limits detours without extra drops or swimming, and Balanced swims the bay on foot', () => {
	const { emitted } = runAddon({
		stubs: ['stub_world.lua', 'stub_encoding.lua'], before: "stub.clientBuild = '70532'",
		addons: [core, 'Polestar_Nav', 'Polestar_Nav_EK', 'Polestar_Nav_Kalimdor'],
		script: `
			local N, P = Polestar.Nav, Polestar_NavEngine
			N.Path, P.budget = P, math.huge
			Polestar.Maps = {}
			assert(loadfile("addon/Polestar/Maps/WorldMap.lua"))("Polestar", Polestar)
			assert(loadfile("addon/Polestar/Maps/ZoneLevels.lua"))("Polestar", Polestar)
			Polestar.Compat.GetSkillRank = function() return 0 end
			N.travel.swimSeen = nil
			local function route(id,m,f,l,x,y,z,u,v,w,style,factor)
				local a,b = {map=m,x=x,y=y,z=z},{map=m,x=u,y=v,z=w}
				local safe = style == "safe"
				local pts,cost,_,job = P.FindSync(m,a,b,{
					profile=f, walkLevel=l, danger=N.danger.Table(l,P.ZoneAt(m,x,y),P.ZoneAt(m,u,v)),
					style=safe and "balanced" or style, noCrowdDrop=safe,
					swimFactor=factor,
				})
				assert(pts and job.walkChecked, id .. " " .. tostring(cost))
				local yards,drop = 0,0
				for i=2,#pts do
					local p,q = pts[i-1],pts[i]
					yards = yards + math.sqrt((p.x-q.x)^2 + (p.y-q.y)^2)
					if q.cls == 4 then drop = math.max(drop,p.z-q.z) end
				end
				emit({id=id,style=style,yards=yards,drop=drop,wet=pts.wet or 0,search=job.yards})
			end
			-- Roads walks with high drops on unprotected routes, long road
			-- detours or a drier alternative. Reuse the same endpoints for
			-- Balanced with the Roads fall limit and the same swim price.
			local function roads(id,m,f,l,x,y,z,u,v,w)
				route(id,m,f,l,x,y,z,u,v,w,"roads",3)
				if id=="5-007" or id=="5-039" or id=="6-003" then
					route(id,m,f,l,x,y,z,u,v,w,"safe",3)
				end
			end
			roads("2-018", 0, "Horde", 49, -6554.9, -1100.1, 309.6, -6905.2, -1207.3, 178.1)
			roads("2-024", 0, "Horde", 40, -6234.2, -2374.6, 453.2, -6634, -2180.1, 244.1)
			roads("2-032", 1, "Alliance", 47, -4014.7, -152.1, 135.2, -4419.9, 199.3, 25.1)
			roads("2-034", 0, "Alliance", 54, -270.966559, -3798.375, 238.417037964, -240.6798884, -4126.01, 118)
			roads("2-036", 0, "Alliance", 54, -506.8432563, -3891.16, 231.072242848, -290.7298949, -4133.71, 136)
			roads("2-040", 0, "Horde", 54, -7824.4, -2572.5, 194.9, -7955, -2533.2, 131)
			roads("3-021", 1, "Horde", 57, 4919.8139077, -1963.4022328, 1131, 4946.6630705, -2014.4541274, nil)
			roads("3-046", 2991, "Horde", 8, 2289.958573, 1361, nil, 2453.125225, 1372.125, 642.6)
			roads("4-001", 1, "Alliance", 46, -4500.3168465, 3134.962, 2, -5384.3567829, 2285.672, -2.1)
			roads("4-006", 1, "Alliance", 47, -5494.3, 3622.2, 0.8, -5384.3567829, 2285.672, -2.1)
			roads("5-007", 0, "Alliance", 17, -10640.8664894, 1177.067, 34.8, -9939.4665896, 1448.667, 39.6)
			roads("5-023", 1, "Alliance", 38, 252.1220028, 2963.7097608, nil, 192.1636828, 2890.4276829, 3)
			roads("5-037", 0, "Alliance", 55, 1780.5401489, -1247.003, 59.8, 947.4867187, -1427.173, 64)
			roads("5-039", 0, "Alliance", 9, -5582.775013, -536.7995, 403.6, -5467.5299896, -627.912, 393.9)
			roads("5-044", 2991, "Alliance", 10, 2448.6752254, 1365.45, nil, 1917.2711065, 1633.5625, 649.6)
			roads("5-075", 2991, "Horde", 8, 2112.7002556, 552.76875, 735.3, 2198.7335812, 566.675, 699.1)
			roads("6-003", 0, "Alliance", 26, -258.7, -450, 65.2, 208.4, -1175.2, 48.5)
			roads("6-019", 0, "Horde", 33, -1807.2, -1416, 50.9, -1604, -2227, 32.2)
			roads("7-005", 0, "Alliance", 49, -6554.9, -1100.1, 309.6, -6929.1, -1125.1, 148.8)
			roads("7-015", 0, "Alliance", 21, -8963.7, -1998.5, 136.7, -9240.7, -2124.5, 64.2)
			roads("7-016", 0, "Alliance", 54, -7824.4, -2572.5, 194.9, -7769.3, -2593, 140.1)
			roads("7-021", 1, "Horde", 35, 1677.6, -4315.7, 61.2, 978.6, -4052.4, -13)
			route("4-001", 1, "Alliance", 46, -4500.3168465, 3134.962, 2, -5384.3567829, 2285.672, -2.1, "balanced", N.walk.SwimFactor(false, 1))
			route("6-002", 0, "Alliance", 33, -1090, -3821, 129.3, -757, -3193, 92.3, "balanced", 3)
			route("6-023", 1, "Alliance", 49, -4479.5, 1687.5, 150.6, -4781, 931.6, 148.7, "balanced", 3)
		`,
	});
	const find = (id, style) => emitted.find(r => r.id === id && r.style === style);
	for (const r of emitted) assert.ok(r.drop <= 14.57, JSON.stringify(r));
	for (const id of ['5-007', '5-039', '6-003']) {
		const road = find(id, 'roads'), safe = find(id, 'safe');
		assert.ok(road.yards <= safe.yards * 1.25, JSON.stringify({ road, safe }));
		assert.ok(road.search <= safe.search * 1.25 || road.search - safe.search <= 120, id);
	}
	assert.equal(find('5-037', 'roads').wet, 0);
	assert.ok(find('4-001', 'roads').wet < 500);
	assert.ok(find('4-006', 'roads').wet < 710);
	assert.ok(find('6-002', 'balanced').yards < 860);
	const gordok = find('6-023', 'balanced');
	assert.ok(gordok.yards < 1120 && gordok.drop > 11);
	const bay = find('4-001', 'balanced');
	assert.ok(bay.yards < 1750 && (bay.yards - bay.wet) / 7 + bay.wet / 4.722 < 310, JSON.stringify(bay));
});
