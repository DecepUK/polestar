'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon, ADDONS } = require('./helpers/lua');
const { encodeLeg } = require('../tools/lib/nav/bake');

const leg = encodeLeg({
	pts: [[0, 0, 20], [0, -50, 20], [0, -100, 20], [0, -150, 4], [0, -200, 4], [0, -250, 4], [0, -300, 20], [0, -600, 20]],
	cls: [0, 3, 4, 5, 6, 7, 0], tail: 0, strip: [20, 20],
});

function run(script) {
	return runAddon({
		stubs: ['stub_nav.lua'],
		before: `Polestar_NavEngine = {
 Find = function(map, from, to, cb) answer = cb; return {} end,
 Cancel = function() end, Busy = function() return false end, Available = function() return true end,
 Sight = function() return true end,
}`,
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml', 'Maps/RouteStrokes.lua', 'Maps/RouteSparkle.lua', 'Maps/RouteLines.lua'] }],
		login: true,
		script: `
local N, R, nav = Polestar.Nav, Polestar.RouteLines, stub.nav
local function start()
 nav.place(0,0)
 local m,x,y = nav.mapPoint(0,-600)
 N.SetTarget(m,x,y,"Goal")
 N.Sample()
end
local function actions()
 local pts = N.GetRouteGeometry().legs[1].pts
 local result = {}
 for _,m in ipairs(pts.markers or {}) do
  assert(m.map == 0 and pts[m.i][2] == m.x and pts[m.i][3] == m.y)
  result[#result+1] = {m.kind,m.y}
 end
 emit(result)
end
${script}
`,
	}).emitted[0];
}

test('the baked decoder and follower preserve take-offs and indoor boundaries through smoothing', () => {
	assert.deepEqual(run(`
local guide = { id = "t/g", legs = { [1] = ${JSON.stringify(leg)} } }
Polestar.Engine.GetGuide = function() return guide end
nav.engine.views[1] = { goals = { { map = 9000, x = 80, y = 50 } } }
start()
assert(N.walk.trail.taken)
actions()`), [['jump', -50], ['drop_high', -100], ['cave', -150], ['jump', -200], ['lift', -250]]);
});

test('a baked fall into a swim keeps the water cue and an indoor start has no entrance', () => {
	const wet = encodeLeg({
		pts: [[0, 0, 30], [0, -50, 30], [0, -80, 30], [0, -100, 4], [0, -600, 4]],
		cls: [5, 0, 4, 2], tail: 0, strip: [30, 30],
	});
	assert.deepEqual(run(`
local guide = { id = "t/g", legs = { [1] = ${JSON.stringify(wet)} } }
Polestar.Engine.GetGuide = function() return guide end
nav.engine.views[1] = { goals = { { map = 9000, x = 80, y = 50 } } }
start()
assert(N.walk.trail.taken)
actions()`), [['drop', -80]]);
});

test('live links, covered runs, short gaps, origin, overhangs and water landings', () => {
	assert.deepEqual(run(`
start()
local pts = {}
local function point(d,z,cls,cover,water)
 pts[#pts+1] = {x=0,y=-d,z=z,cls=cls,covered=cover,waterDrop=water}
end
point(0,60,nil,true)
point(25,60,nil,true)
point(70,60)
point(80,60,nil,true)
point(91,60,nil,true)
point(100,60)
point(140,60,nil,true)
point(152,60,nil,true)
point(156,60)
point(162,60,nil,true)
point(174,60,nil,true)
point(220,60)
point(230,45.43,4)
point(240,30,4)
point(250,10,4,nil,true)
point(260,10,3)
point(270,12,6)
point(280,40,7)
point(600,40)
answer(pts)
N.Sample()
actions()`), [['cave', -140], ['drop', -220], ['drop_high', -230], ['drop', -240], ['jump', -250], ['jump', -260], ['lift', -270]]);
});

const scene = `
local pts = {{0,0,0},{0,0,-40},{0,0,-75},{0,0,-120}}
N.RouteActions.Publish(pts, {[3]="inside",[4]="jump"}, 0)
local geom = {legs={{kind="walk",current=true,pts=pts,walkLive=true,walkGen=1}}}
local prog = {generation=1,c=0,idx=2,along=0,off=0}
N.GetRouteGeometry = function() return geom end
N.walk.LiveProgress = function() return prog end
WorldMapFrame:GetCanvas():SetSize(1000,1000)
nav.viewRadius = 100
Polestar.Set("nav.lineStyle","line")
Polestar.Set("nav.drawIn",false)
nav.showWorldMap(9000)
R.Refresh()
local w,m = R.GetWorldFrame(), R.GetMinimapFrame()
local function dim(surface)
 local s = R.GetStrokes(surface)
 for i=1,s.n do if s.alpha[i]==0.58 then return true end end
 return false
end
`;

test('markers and indoor dimming follow progress on both surfaces and recycle across settings and zoom', () => {
	assert.equal(run(scene + `
assert(w.markerCount==2 and m.markerCount==2, "both maps")
assert(dim("world") and dim("minimap"), "upcoming")
local icon,small = w.markers[1].icon,m.markers[1].icon
local size = icon:GetWidth()
WorldMapFrame.ScrollContainer.currentScale=2
stub.advance(0.3)
assert(icon:GetWidth()==size/2, "zoom")
prog.along,prog.idx = 40,3
nav.place(0,-40)
R.Refresh()
assert(not dim("world") and not dim("minimap"), "entered")
assert(w.markerCount==1 and m.markerCount==1)
prog.along,prog.idx = 78,4
R.Refresh()
assert(w.markerCount==1, "three yards inclusive")
prog.along=78.1
R.Refresh()
assert(w.markerCount==0 and not icon:IsShown())
prog.along,prog.idx = 0,2
nav.place(0,0)
Polestar.Set("nav.routeMarkers",false)
assert(not dim("world") and w.markerCount==0 and m.markerCount==0)
Polestar.Set("nav.routeMarkers",true)
assert(w.markers[1].icon==icon and m.markers[1].icon==small and icon:IsShown())
geom.legs={}
R.Refresh()
assert(not icon:IsShown() and not small:IsShown())
emit(true)`), true);
});

test('marker placement respects rotation, centre, cropped square and round rims, and steady redraw allocates nothing', () => {
	assert.equal(run(scene + `
local v = {c=0,x=0,y=0,width=140,height=140,radius=70,facing=0}
local paths = R.GetPaths()
local list = paths[1].markers
local a,b = list[1],list[2]
a.x,a.y,b.x,b.y=0,-30,0,-30
local draw = R.DrawMarkers
draw(m,paths,v,nil,1,1)
local first,second = m.markers[1],m.markers[2]
assert(m.markerCount==2 and math.abs(first.x-second.x)>=first.icon:GetWidth())
a.y,b.y=-10,-65
draw(m,paths,v,nil,1,1)
assert(m.markerCount==0, "centre and rim")
b.x,b.y=48,-48
draw(m,paths,v,nil,1,1)
assert(m.markerCount==0)
v.square=true
draw(m,paths,v,nil,1,1)
assert(m.markerCount==1)
v.cropY=18
draw(m,paths,v,nil,1,1)
assert(m.markerCount==0)
v.cropY,v.facing=0,math.pi/2
draw(m,paths,v,nil,1,1)
assert(first.x==118 and math.abs(first.y+118)<0.001)
collectgarbage("stop")
local before=collectgarbage("count")
for i=1,1000 do draw(m,paths,v,nil,1,1) end
local delta=collectgarbage("count")-before
collectgarbage("restart")
assert(delta<1,"steady redraw allocated "..delta.." KiB")
emit(true)`),true);
});

test('a split lift stays on its approach and roofs dim on dots and sparkles', () => {
	assert.equal(run(scene + `
local A = N.RouteActions
local approach = {{0,0,0},{0,0,-15},{0,0,-35}}
A.Board(approach)
assert(approach.markers[1].kind=="lift" and approach.markers[1].along==35)
local landing = {{0,0,-35},{0,0,-36},{0,0,-85}}
A.Publish(landing,{[4]="lift"},2)
assert(not landing.markers)
Polestar.Set("nav.lineStyle","dots")
assert(dim("world") and dim("minimap"))
Polestar.Set("nav.lineStyle","sparkle")
local _, runs = R.GetSparkles("world")
local function brightness(from)
 local result
 Polestar.RouteSparkle.Emit(runs[1],from,5,0,100,function(x,y,k,nx,ny,a) if y==-60 then result=a end end)
 return result
end
assert(brightness(0)==0.58 and brightness(45)==1)
assert(w.markerCount==2 and m.markerCount==2)
Polestar.Set("nav.routeMarkers",false)
assert(w.markerCount==0 and m.markerCount==0)
emit(true)`),true);
});

test('both map painters keep all five symbols legible in every bundled look, style and scale', () => {
	const [rows] = runAddon({
		stubs: ['stub_world.lua'], addons: ['Polestar', 'Polestar_Skins'], login: true,
		script: `
local T, R, N = Polestar.Theme, Polestar.RouteLines, Polestar.Nav
T._testShowHidden = true
local world, mini = R.NewCanvas(CreateFrame("Frame")), R.NewCanvas(CreateFrame("Frame"))
local pts = {{0,0,0},{0,35,-40},{0,20,-90},{0,-20,-130},{0,0,-180},{0,25,-225},{0,20,-265},{0,0,-300}}
N.RouteActions.Publish(pts,{[3]="jump",[4]="drop",[5]="lift",[6]="inside",[7]="drop_high"},0)
local p = Polestar.RouteStrokes.Path("walk",pts)
p.markers,p.indoor = pts.markers,pts.indoor
local paths = {p}
local v = {c=0,left=25,top=60,kx=-1/350,ky=-1/120,width=350,height=120}
local mv = {c=0,x=0,y=-140,radius=180,width=280,height=280}
local function rgb(t)
 local r,g,b=t:GetVertexColor()
 return {r,g,b}
end
local rows={}
for _,choice in ipairs(T.SkinChoices()) do
 Polestar.Set("ui.skin",choice.value)
 assert(T.SkinId()==choice.value,choice.value)
 for _,style in ipairs({"standard","transparent"}) do
  Polestar.Set("ui.style",style)
  for _,scale in ipairs({0.64,1,1.5}) do
   UIParent:SetScale(scale)
   R.DrawMarkers(world,paths,v,1,1,1)
   R.DrawMarkers(mini,paths,mv,nil,1,1)
   assert(world.markerCount==5 and mini.markerCount==5, choice.value)
   local row={look=choice.value,style=style,scale=scale,icons={},walk={R.DefaultColor("walk")}}
   for i=1,5 do
    local item,small=world.markers[i],mini.markers[i]
    local fg,bg=rgb(item.icon),rgb(item.back)
    assert(item.icon:GetWidth()*scale>=12 and small.icon:GetWidth()*scale>=11)
    assert(item.kind==small.kind and item.icon:GetTexture()==small.icon:GetTexture())
    assert(math.max(unpack(fg))>0.6 and math.max(unpack(bg))<0.5,choice.value.." "..item.kind.." "..table.concat(fg,",").." on "..table.concat(bg,","))
    row.icons[i]={item.kind,fg,bg,item.x,-item.y,small.x,-small.y}
   end
   rows[#rows+1]=row
  end
 end
end
emit(rows)`,
	}).emitted;
	assert.ok(rows.length >= 34 * 6);
	assert.equal(rows.length, new Set(rows.map(r => r.look)).size * 6);
	const luminance = rgb => rgb.reduce((sum, channel, i) => {
		const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
		return sum + linear * [0.2126, 0.7152, 0.0722][i];
	}, 0);
	for (const { look, style, icons } of rows) {
		for (const [kind, fg, bg] of icons) {
			assert.ok((luminance(fg) + 0.05) / (luminance(bg) + 0.05) >= 3, `${look} ${style} ${kind}`);
		}
	}
});

test('the 3D funnel retains roof boundaries across a straight corridor and distinguishes water from dry links', () => {
	const funnel = require('node:path').join(ADDONS, 'Polestar_Nav/Nav3D/Funnel.lua');
	assert.equal(run(`
local xyz = {[13]=10,[17]=0,[21]=30,[25]=13,[29]=0,[33]=0}
local ns = {
 Nav3DTileStore={ReadF32=function(_,i) return xyz[i] end, ReadU16=function() return 0 end},
 Nav3DSpatial={
  UpperCoverInfo=function() return false,0 end,
  SurfaceHeight=function() end,
  VertXYZ=function(_,v) return v<=3 and 10 or 40,v%3==1 and -5 or 5,0 end,
 },
}
assert(loadfile(${JSON.stringify(funnel)}))("Polestar_Nav",ns)
local t = {pa={0,32,0},p={0,96,192},c={},offFwd={1,1,1}}
for i=1,9 do t.c[i]=65536+i end
local a = {tbTile={t,t,t},tbPoly={1,2,3},tbLink={0,0},
 pRx={},pRy={},pRz={},pLx={},pLy={},pLz={},pAttr={},pW={}}
local function markers(points)
 local xs,pts={},{}
 for i,p in ipairs(points) do
  N.RouteActions.Live(xs,i,points[i-1],p)
  pts[i]={0,p.x,p.y}
 end
 N.RouteActions.Publish(pts,xs.actions,0)
 return pts.markers or {}
end
local st={map=0}
local marks=markers(ns.Nav3DFunnel.Build(st,a,3,0,0,0,50,0,0))
assert(#marks==1 and marks[1].kind=="cave" and marks[1].x==10,"straight tunnel")
a.tbLink[1]=129
t.pa[2]=0
for move,kind in ipairs({"lift","drop_high","drop","drop_high","jump"}) do
 st.offMeshBlob=string.rep(" ",36)..string.char(move)
 local result=markers(ns.Nav3DFunnel.Build(st,a,2,0,0,30,30,0,0))
 assert(#result==1 and result[1].kind==kind and result[1].x==10,kind)
end
emit(true)`),true);
});
