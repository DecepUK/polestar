'use strict';

const { test } = require('node:test');
const { runAddon, tocFiles } = require('./helpers/lua');

// All eight neighbours of the test chunk are present in this flat 4 x 4
// page, even where a padded stride must stop at the seam.
function check(script, build = '70532') {
	const files = tocFiles('Polestar_Nav').filter((file) => /Routing\/|API\.lua$/.test(file));
	runAddon({
		stubs: ['stub_encoding.lua', 'stub_nav.lua'],
		addons: [{ name: 'Polestar', files: ['Core/Init.lua', 'Nav/Nav.xml'] }, { name: 'Polestar_Nav', files }],
		login: true,
		before: 'stub.clientBuild = ' + JSON.stringify(build),
		script: `
			local P, U = Polestar_NavEngine, 25/6
			local key, pad = (32*64+32)*16, .55/U
			local d = {terminalGround={}, obstructionBounds={}}
			PolestarPathData = {[0]=d}
			local function encode(s)
				return C_EncodingUtil.EncodeBase64(C_EncodingUtil.CompressString(s))
			end
			local function page(row, col, shared)
				local bits, offsets = {}, {}
				for i=0,7 do bits[i+1]=string.char(i==row and 255-2^col or 255) end
				local data=table.concat(bits)
				if not shared then data=string.char(0,0,0,0,10,0)..data..string.rep(string.char(0),290) end
				for i=0,15 do
					local k=32+#data*i
					offsets[i+1]=string.char(k%256,math.floor(k/256)+(shared and 128 or 0))
				end
				return encode(table.concat(offsets)..string.rep(data,16))
			end
			local function xy(r) return -(r+8)*U end
			local function dry(r,c,R,C,z,Z)
				return P.FootprintDrySight(0,xy(r),xy(c),z or 10,xy(R),xy(C),Z or 10)
			end
			local function diagonal() return dry(2.2,2.6,3.4,3.8) end
		` + script,
	});
}

test('the entire padded player must clear an unmarked corner in every direction', () => {
	check(`
		for _,x in ipairs({1,-1}) do for _,y in ipairs({1,-1}) do
			local function r(i) return 4+x*(i-4) end
			local function c(i) return 4+y*(i-4) end
			d.terminalGround[key]=page(math.floor(r(3.5)),math.floor(c(2.5)))
			for _,gap in ipairs({.4,2*pad+.0001,2*pad,2*pad-.0001,0,-.2}) do
				local a,b,A,B=r(2.2),c(2.2+gap),r(3.4),c(3.4+gap)
				assert(dry(a,b,A,B)==(gap>2*pad))
				assert(dry(A,B,a,b)==(gap>2*pad))
			end
			d.terminalGround[key]=page()
			assert(dry(r(2.2),c(2.2),r(3.4),c(3.4)))
			assert(not dry(r(pad),c(pad),r(1.2),c(1.2)))
			assert(not dry(r(.8),c(.8),r(-.2),c(-.2)))
		end end
	`);
});

test('both sides of an edge own a touch and a padded step stays in one source chunk', () => {
	check(`
		for _,flip in ipairs({false,true}) do for _,swap in ipairs({false,true}) do
			local function edge(a,b)
				if flip then a,b=8-a,8-b end
				if swap then return dry(2.25,a,3.75,b) end
				return dry(a,2.25,b,3.75)
			end
			local i=flip and 5 or 2
			d.terminalGround[key]=swap and page(3,i) or page(i,3)
			assert(edge(3+pad+.0001,3+pad+.0001))
			assert(not edge(3+pad,3+pad) and not edge(3,3))
			assert(edge(3+pad,3.5) and not edge(3.5,3+pad)) -- only the far endpoint touches the missing bit
			d.terminalGround[key]=page()
			assert(edge(pad+.0001,pad+.0001))
			assert(not edge(pad,pad) and not edge(.2,-.2))
		end end
	`);
});

test('a warm sweep still needs current bits, heights, clear volumes and the correct build', () => {
	check(`
		d.terminalGround[key]=page(3,2)
		assert(diagonal())
		assert(not P.FootprintDrySight(0,xy(2.2),xy(2.6),nil,xy(3.4),xy(3.8),10))
		assert(not P.FootprintDrySight(0,xy(2.2),xy(2.6),10,xy(3.4),xy(3.8),nil))
		assert(not dry(2.2,2.6,3.4,3.8,10.11) and not dry(2.2,2.6,3.4,3.8,10,10.31))
		assert(not dry(2.2,2.6,3.8,3.8))
		for _,name in ipairs({"FinalBodyBlocked","ContradictsPointFloor","OnSeparateLocalFloors"}) do
			local prior=P[name]
			P[name]=function() return true end
			assert(not diagonal(),name)
			P[name]=prior
		end
		local function mm(v)
			v=v*1000
			return string.char(v%256,math.floor(v/256)%256,math.floor(v/65536)%256,math.floor(v/16777216)%256)
		end
		d.obstructionBounds[255*512+255]=encode(mm(-46)..mm(-48)..mm(9)..mm(-44)..mm(-46)..mm(11))
		assert(not diagonal())
		d.obstructionBounds=nil
		assert(not diagonal())
		d.obstructionBounds={}
		d.terminalGround[key]=page(2,3)
		assert(not diagonal())
		d.terminalGround[key]=nil
		assert(not diagonal())
		d.terminalGround={detailMap=0,directory=string.char(0,130,0,1)}
		assert(not diagonal()) -- a directory entry with no available page
	`);
	check('d.terminalGround[key]=page(3,2); assert(not diagonal())', '70374');
});

test('shared heights cannot grant either dry sight without its own evidence', () => {
	check(`
		local function final() return P.FinalDrySight(0,xy(2.2),xy(2.6),10,xy(3.4),xy(3.8),10) end
		d.terminalGround[key]=page(3,2,true)
		assert(not diagonal())
		d.nativeTerrain={[key]=page(2,3)}
		assert(diagonal() and not final())
		d.terminalGround[key]=page(2,3,true)
		assert(not diagonal())
		P.ClearCaches()
		d.nativeTerrain[key]=page()
		assert(final() and not diagonal())
		P.ClearCaches()
		local zero=string.char(0)
		d.nativeTerrain[key]=encode(string.rep(zero,10)..string.char(32,0)..string.rep(zero,20))
		assert(not final() and not diagonal())
		d.nativeTerrain[key]=nil
		assert(not diagonal())
	`);
});

test('a chosen bearing and an exhausted walk both require the dry stride before a visit', () => {
	check(`
		local N,nav,answer=Polestar.Nav,stub.nav
		nav.Compat.GetPlayerUnitPosition=function() return nav.player.wx,nav.player.wy,10,0 end
		N.Path={
			Find=function(c,a,b,cb)
				answer=function() cb({a,b},8,{walkChecked=true}) end
				return {map=c}
			end,
			FinalDrySight=P.FinalDrySight, FootprintDrySight=P.FootprintDrySight,
		}
		d.terminalGround[key]=page(3,2)
		local m,x,y=nav.mapPoint(xy(3.4),xy(3.8))
		nav.place(xy(2.2),xy(2.6))
		N.SetTarget(m,x,y,"Slope",nil,nil,10.2)
		N.Sample()
		answer()
		local function step(distance)
			local f=distance/(math.sqrt(2)*U)
			nav.place(xy(3.4-f),xy(3.8-f))
			local state,_,_,dx,dy=N.Sample()
			assert(state=="travel" and math.abs(dx^2+dy^2-distance^2)<.00001,state)
		end
		step(7)
		step(4.998)
		local c,gx,gy,gz=N.GetTargetWorld()
		assert(N.walk.ExhaustedAt(c,gx,gy,gz))
		assert(not N.walk.ExhaustedAt(c,gx+.01,gy,gz) and not N.walk.ExhaustedAt(c,gx,gy,gz+.01))
		d.terminalGround[key]=page(2,3)
		assert(N.Sample()=="unmapped")
		nav.place(xy(3.4),xy(3.8))
		assert(N.Sample()=="arrived")
	`);
});
