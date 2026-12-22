//! Format-6 3D navmesh end-to-end Rust <-> Lua 5.1 integration, parity, and memory tests.
//!
//! Runs against an emitted format-6 pack directory specified via `POLESTAR_NAV3D_PACK_DIR`
//! (containing `Polestar_Nav/`, `Polestar_Nav_EK/`, `Polestar_Nav_Kalimdor/`), or directly
//! against `addon/` when `addon/Polestar_Nav/PACK.json` declares `format == 6`.
//! Optional `POLESTAR_NAV3D_PMSH_DIR` accelerates Rust `MeshRouter` loading via `.pmsh`.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Instant;

use flate2::read::ZlibDecoder;
use forge_addontest::run::{addons_dir, dir_files, lua_string, parse_emitted, path_dir, stubs_dir};
use forge_navmesh::cost::{Profile, Style};
use forge_navmesh::router::{MeshRouter, SearchOpts};
use mlua::Lua;
use serde_json::Value;

fn pack_root() -> Option<PathBuf> {
	if let Some(p) = std::env::var_os("POLESTAR_NAV3D_PACK_DIR") {
		let pb = PathBuf::from(p);
		if pb.join("Polestar_Nav/PACK.json").is_file() {
			return Some(pb);
		}
	}
	let shipped = addons_dir();
	if forge_navmesh::check::is_format_6_pack(&shipped.join("Polestar_Nav")) {
		return Some(shipped);
	}
	None
}

fn load_rust_router(pack: &Path, maps: &[u32]) -> MeshRouter {
	let mut router = MeshRouter::new();
	let pmsh_dir = std::env::var_os("POLESTAR_NAV3D_PMSH_DIR").map(PathBuf::from);
	for &m in maps {
		if let Some(ref pd) = pmsh_dir {
			let pf = pd.join(format!("map_{m}.pmsh"));
			if pf.is_file() {
				router.load_pmsh(&pf).unwrap_or_else(|e| panic!("load_pmsh {m}: {e}"));
				continue;
			}
		}
		router.load_lua_pack(&pack.join("Polestar_Nav"), m).unwrap_or_else(|e| panic!("load_lua_pack {m}: {e}"));
	}
	router
}

/// Boot a real 64-bit Lua 5.1 VM loading `pack_root/Polestar_Nav` strictly via `Polestar_Nav.toc`
/// and wiring `C_AddOns.LoadAddOn` to load `Polestar_Nav_EK` / `Polestar_Nav_Kalimdor` from `pack_root`.
fn open_nav3d_lua(pack: &Path, native_zlib: bool, before_lua: &str) -> (Lua, std::rc::Rc<std::cell::RefCell<Vec<u8>>>) {
	let lua = unsafe { Lua::unsafe_new_with(mlua::StdLib::ALL, mlua::LuaOptions::default()) };
	let out = std::rc::Rc::new(std::cell::RefCell::new(Vec::<u8>::new()));

	// Capture io.write and print so `emit(...)` works identically to RunAddon.
	{
		let out_w = out.clone();
		let write = lua
			.create_function(move |lua, args: mlua::Variadic<mlua::Value>| {
				let mut o = out_w.borrow_mut();
				for v in args {
					if let Some(s) = lua.coerce_string(v)? {
						o.extend_from_slice(&s.as_bytes());
					}
				}
				Ok(())
			})
			.unwrap();
		let io: mlua::Table = lua.globals().get("io").unwrap();
		io.raw_set("write", write).unwrap();
	}
	{
		let out_p = out.clone();
		let print = lua
			.create_function(move |lua, args: mlua::Variadic<mlua::Value>| {
				let tostring: mlua::Function = lua.globals().get("tostring")?;
				let mut o = out_p.borrow_mut();
				for (i, v) in args.into_iter().enumerate() {
					if i > 0 {
						o.push(b'\t');
					}
					let s: mlua::String = tostring.call(v)?;
					o.extend_from_slice(&s.as_bytes());
				}
				o.push(b'\n');
				Ok(())
			})
			.unwrap();
		lua.globals().raw_set("print", print).unwrap();
	}

	let stubs = stubs_dir();
	let mut init = format!(
		"package.path = {} .. package.path\ndofile({})\ndofile({})\n",
		lua_string(&format!("{}/?.lua;", path_dir(&stubs))),
		lua_string(&stubs.join("wow_stub.lua").to_string_lossy()),
		lua_string(&stubs.join("stub_encoding.lua").to_string_lossy()),
	);
	lua.load(&init).set_name("=stubs").exec().unwrap();

	if native_zlib {
		// Mirror WoW's C++ C_EncodingUtil.DecompressString(raw, Enum.CompressionMethod.Zlib) with zero Lua GC churn.
		let enc: mlua::Table = lua.globals().get("C_EncodingUtil").unwrap();
		let decompress = lua
			.create_function(|lua, (raw, _method): (mlua::String, mlua::Value)| {
				let raw_bytes = raw.as_bytes();
				let mut dec = ZlibDecoder::new(&*raw_bytes);
				let mut buf = Vec::new();
				dec.read_to_end(&mut buf).map_err(|e| mlua::Error::runtime(format!("zlib inflate: {e}")))?;
				lua.create_string(&buf)
			})
			.unwrap();
		enc.raw_set("DecompressString", decompress).unwrap();
	}

	if !before_lua.is_empty() {
		lua.load(before_lua).set_name("=before").exec().unwrap();
	}

	// Build loader for Polestar_Nav + on-demand parts from `pack`.
	let main_files = dir_files(&pack.join("Polestar_Nav")).expect("Polestar_Nav.toc files");
	let mut part_entries = Vec::new();
	for part in ["Polestar_Nav_EK", "Polestar_Nav_Kalimdor"] {
		let pdir = pack.join(part);
		if pdir.join(format!("{part}.toc")).is_file() {
			let pfiles = dir_files(&pdir).unwrap_or_else(|e| panic!("{part}.toc: {e}"));
			let list: Vec<String> = pfiles.iter().map(|p| lua_string(&p.to_string_lossy())).collect();
			part_entries.push(format!("[{}] = {{ {} }}", lua_string(part), list.join(", ")));
		}
	}

	init.clear();
	init.push_str(
		"local function __load(name, files)
  local ns = {}
  for _, f in ipairs(files) do
    local chunk, err = loadfile(f)
    if not chunk then error(err, 0) end
    stub.addonSources['@' .. f] = name
    chunk(name, ns)
  end
  stub.addonLoaded(name)
  return ns
end
",
	);
	init.push_str(&format!(
		"do
  local parts, origLoad = {{ {} }}, C_AddOns.LoadAddOn
  function C_AddOns.LoadAddOn(name)
    local files = parts[name]
    if files then
      parts[name] = nil
      __load(name, files)
      return true, nil
    end
    return origLoad(name)
  end
end
",
		part_entries.join(", ")
	));
	let main_list: Vec<String> = main_files.iter().map(|p| lua_string(&p.to_string_lossy())).collect();
	init.push_str(&format!("__load(\"Polestar_Nav\", {{ {} }})\n", main_list.join(", ")));

	lua.load(&init).set_name("=load_nav3d").exec().unwrap();
	(lua, out)
}

fn run_lua_json(lua: &Lua, out: &std::rc::Rc<std::cell::RefCell<Vec<u8>>>, script: &str) -> Vec<Value> {
	let start_len = out.borrow().len();
	lua.load(script).set_name("=script").exec().unwrap_or_else(|e| {
		let tail = String::from_utf8_lossy(&out.borrow()[start_len..]).into_owned();
		panic!("Lua error: {e}\nOutput:\n{tail}");
	});
	let chunk = String::from_utf8_lossy(&out.borrow()[start_len..]).into_owned();
	parse_emitted(&chunk).unwrap_or_else(|e| panic!("parse_emitted: {e}\nRaw:\n{chunk}"))
}

#[derive(Clone, Debug)]
struct RouteCase {
	id: &'static str,
	map: u32,
	from: [f64; 3],
	to: [f64; 3],
	profile: Profile,
	style: Style,
	walk_only: bool,
	expect_lift: bool,
	expect_dry: bool,
	max_z: Option<f64>,
	min_z_mid: Option<f64>,
	max_yards: Option<f64>,
	expect_no_climb_from_to: bool,
}

fn default_case(id: &'static str, map: u32, from: [f64; 3], to: [f64; 3]) -> RouteCase {
	RouteCase {
		id,
		map,
		from,
		to,
		profile: Profile::Neutral,
		style: Style::Balanced,
		walk_only: false,
		expect_lift: false,
		expect_dry: false,
		max_z: None,
		min_z_mid: None,
		max_yards: None,
		expect_no_climb_from_to: false,
	}
}

fn profile_str(p: Profile) -> &'static str {
	match p {
		Profile::Neutral => "nil",
		Profile::Alliance => "\"Alliance\"",
		Profile::Horde => "\"Horde\"",
	}
}

fn style_str(s: Style) -> &'static str {
	match s {
		Style::Fastest => "\"fastest\"",
		Style::Balanced => "\"balanced\"",
		Style::Roads => "\"roads\"",
		Style::Safest => "\"safest\"",
	}
}

fn pt_lua(p: [f64; 3]) -> String {
	if p[2].is_nan() {
		format!("{{ x = {}, y = {} }}", p[0], p[1])
	} else {
		format!("{{ x = {}, y = {}, z = {} }}", p[0], p[1], p[2])
	}
}

#[test]
fn format6_trouble_spots_and_forever_zones_rust_and_lua_e2e() {
	let Some(pack) = pack_root() else {
		eprintln!("skipped: set POLESTAR_NAV3D_PACK_DIR to a format-6 pack root");
		return;
	};
	assert!(forge_navmesh::check::check_pack(&pack.join("Polestar_Nav")).is_empty(), "format-6 check_pack must pass");

	let router = load_rust_router(&pack, &[0, 1, 2991]);
	let (lua, out) = open_nav3d_lua(&pack, true, "");

	// Verify LoD parts did NOT eagerly load at Polestar_Nav boot!
	let boot = run_lua_json(
		&lua,
		&out,
		r#"
emit({
  has0 = Polestar_NavEngine.HasData(0),
  has1 = Polestar_NavEngine.HasData(1),
  has2991 = Polestar_NavEngine.HasData(2991),
  res0 = Polestar_NavEngine.Resident(0),
  res1 = Polestar_NavEngine.Resident(1),
  res2991 = Polestar_NavEngine.Resident(2991),
  fmt0 = PolestarPathData[0] and PolestarPathData[0].format or 0,
  fmt1 = PolestarPathData[1] and PolestarPathData[1].format or 0,
  fmt2991 = PolestarPathData[2991] and PolestarPathData[2991].format or 0,
})
"#,
	)
	.remove(0);
	assert_eq!(boot["has0"], true);
	assert_eq!(boot["has1"], true);
	assert_eq!(boot["has2991"], true);
	assert_eq!(boot["res0"], false, "Polestar_Nav_EK must remain Load-on-Demand at login!");
	assert_eq!(boot["res1"], false, "Polestar_Nav_Kalimdor must remain Load-on-Demand at login!");
	assert_eq!(boot["res2991"], true, "Zephras Isle is resident in Polestar_Nav");
	assert_eq!(boot["fmt0"], 6);
	assert_eq!(boot["fmt1"], 6);
	assert_eq!(boot["fmt2991"], 6);

	// Helper to resolve heightless landmarks cleanly on the compiled mesh for Rust.
	let snap_z = |map: u32, x: f64, y: f64, hint: Option<f64>| -> [f64; 3] {
		if let Some((_, pt)) = router.snap_poly(map, x, y, hint) {
			[x, y, pt[2]]
		} else {
			[x, y, hint.unwrap_or(0.0)]
		}
	};

	let mut cases: Vec<RouteCase> = vec![
		// 1. Undercity Courtyard -> Innkeeper Norman via Undervator lift
		RouteCase { expect_lift: true, profile: Profile::Horde, ..default_case("01_UC_Courtyard_to_Norman_Lift", 0, [1780.0, 240.0, 61.0], [1635.4, 223.3, -43.0]) },
		// 1b. Reverse: Innkeeper Norman -> Courtyard via Undervator lift
		RouteCase { expect_lift: true, profile: Profile::Horde, ..default_case("02_UC_Norman_to_Courtyard_Lift", 0, [1635.4, 223.3, -43.0], [1780.0, 240.0, 61.0]) },
		// 2. Undercity Courtyard -> Trade Quarter via Sewer Tunnel (walkOnly, NO lift!)
		RouteCase { walk_only: true, profile: Profile::Horde, ..default_case("03_UC_Courtyard_to_Norman_Sewer_NoLift", 0, [1780.0, 240.0, 61.0], [1635.4, 223.3, -43.0]) },
		RouteCase { walk_only: true, profile: Profile::Horde, ..default_case("04_UC_SewerMouth_to_Norman_NoLift", 0, [1665.0, 610.0, 40.0], [1635.4, 223.3, -43.0]) },
		// 3. Undercity Canals -> Apothecarium / Royal Quarter (z <= -30, never pops to Ruins!)
		RouteCase { max_z: Some(-30.0), profile: Profile::Horde, ..default_case("05_UC_Norman_to_Sylvanas_Underground", 0, [1635.4, 223.3, -43.0], [1290.4, 316.2, -57.2]) },
		RouteCase { max_z: Some(-30.0), profile: Profile::Horde, ..default_case("06_UC_Garrett_to_Norman_Underground", 0, [1567.1, 266.3, -43.0], [1635.4, 223.3, -43.0]) },
		// 4. Ironforge Gates -> Gryth Thurden (Roost) & King Magni
		RouteCase { profile: Profile::Alliance, ..default_case("07_IF_Gates_to_Gryth_Roost", 0, [-5036.0, -807.0, 495.0], [-4821.1, -1152.4, 502.3]) },
		RouteCase { profile: Profile::Alliance, ..default_case("08_IF_Gates_to_King_Magni", 0, [-5036.0, -807.0, 495.0], [-4865.7, -1022.7, 505.8]) },
		// 5. Ironforge Stonefire Tavern ground (502.0) <-> 2nd floor (513.0)
		RouteCase { profile: Profile::Alliance, ..default_case("09_IF_Stonefire_Ground_to_2F", 0, [-4840.7, -857.1, 502.0], [-4863.0, -871.0, 513.0]) },
		RouteCase { profile: Profile::Alliance, ..default_case("10_IF_Stonefire_2F_to_Ground", 0, [-4863.0, -871.0, 513.0], [-4840.7, -857.1, 502.0]) },
		// 6. Goldshire outside <-> Lion's Pride Inn ground <-> 2nd floor
		RouteCase { profile: Profile::Alliance, ..default_case("11_Goldshire_Out_to_Inn_Ground", 0, [-9450.0, 62.0, 56.0], [-9462.7, 16.2, 57.0]) },
		RouteCase { profile: Profile::Alliance, ..default_case("12_Goldshire_Inn_Ground_to_2F", 0, [-9462.7, 16.2, 57.0], [-9462.6, 19.7, 64.2]) },
		RouteCase { profile: Profile::Alliance, ..default_case("13_Goldshire_Inn_2F_to_Out", 0, [-9462.6, 19.7, 64.2], [-9450.0, 62.0, 56.0]) },
		// 7. Dun Algaz Loch Modan <-> Wetlands (both directions, through tunnels)
		RouteCase { profile: Profile::Alliance, ..default_case("14_DunAlgaz_LochModan_to_Wetlands", 0, snap_z(0, -4700.0, -2710.0, Some(321.9)), snap_z(0, -4050.0, -2850.0, Some(12.3))) },
		RouteCase { profile: Profile::Alliance, ..default_case("15_DunAlgaz_Wetlands_to_LochModan", 0, snap_z(0, -4050.0, -2850.0, Some(12.3)), snap_z(0, -4700.0, -2710.0, Some(321.9))) },
		// 8. Thondroril Bridge WPL <-> EPL (both directions, dry deck, wet == 0!)
		RouteCase { expect_dry: true, ..default_case("16_Thondroril_WPL_to_EPL_Dry", 0, snap_z(0, 1926.5, -2579.1, None), snap_z(0, 1925.0, -2673.1, None)) },
		RouteCase { expect_dry: true, ..default_case("17_Thondroril_EPL_to_WPL_Dry", 0, snap_z(0, 1925.0, -2673.1, None), snap_z(0, 1926.5, -2579.1, None)) },
		// 9. Thunder Bluff base -> Elder Rise via lift; Central -> Spirit Rise -> Pools of Vision
		RouteCase { expect_lift: true, profile: Profile::Horde, ..default_case("18_TB_Base_to_ElderRise_Lift", 1, [-1402.1, 118.8, 18.0], [-1048.7, -304.0, 159.1]) },
		RouteCase { profile: Profile::Horde, ..default_case("19_TB_Central_to_PoolsOfVision", 1, [-1300.3, 38.5, 129.3], [-995.4, 278.6, 112.0]) },
		// 10. Darkcloud Pinnacle canyon -> West Mesa -> Arikara across narrow rope bridges
		RouteCase { max_yards: Some(1200.0), ..default_case("20_Darkcloud_Canyon_to_WestMesa", 1, [-5100.0, -1720.0, -50.0], [-5084.6, -1894.6, 88.0]) },
		RouteCase { max_yards: Some(1200.0), ..default_case("21_Darkcloud_Canyon_to_Arikara", 1, [-5100.0, -1720.0, -50.0], [-5004.5, -2109.3, 84.0]) },
		RouteCase { min_z_mid: Some(70.0), max_yards: Some(600.0), ..default_case("22_Darkcloud_WestMesa_to_Arikara_Bridge", 1, [-5084.6, -1894.6, 88.0], [-5004.5, -2109.3, 84.0]) },
		// 11. Timbermaw Hold Felwood (Nafien) <-> Meilosh <-> Winterspring (Salfa) & Moonglade (Sindrayl)
		default_case("23_Timbermaw_FelwoodRoad_to_Meilosh", 1, snap_z(1, 6760.0, -2060.0, None), [7025.6, -2135.7, 586.4]),
		default_case("24_Timbermaw_Nafien_to_Meilosh", 1, [6821.9, -2082.5, 623.3], [7025.6, -2135.7, 586.4]),
		default_case("25_Timbermaw_Meilosh_to_Winterspring_Salfa", 1, [7025.6, -2135.7, 586.4], [6900.4, -2285.8, 586.1]),
		default_case("26_Timbermaw_Felwood_to_Moonglade_Sindrayl", 1, [6821.9, -2082.5, 623.3], [7454.9, -2491.6, 462.7]),
		// 12. Ban'ethil Barrow Den: Dolanaar -> Oben Rageclaw (Lower Den) AND Lower <-> Upper Chamber!
		RouteCase { profile: Profile::Alliance, ..default_case("27_Banethil_Dolanaar_to_ObenRageclaw", 1, [9898.6, 985.0, 1354.9], [9741.0, 1526.2, 1280.4]) },
		RouteCase { profile: Profile::Alliance, ..default_case("28_Banethil_Lower_to_UpperChamber", 1, [9745.8, 1528.9, 1280.6], [9752.9, 1631.3, 1294.7]) },
		RouteCase { profile: Profile::Alliance, ..default_case("29_Banethil_Upper_to_LowerChamber", 1, [9752.9, 1631.3, 1294.7], [9745.8, 1528.9, 1280.6]) },
		// 13. Shen'dralas -> Mulgore (one-way drop) AND Mulgore -> Shen'dralas (must NOT climb straight up the cliff!)
		default_case("30_Shendralas_to_Mulgore_Drop", 1, snap_z(1, -2212.0, 410.0, None), snap_z(1, -2213.0, 350.0, None)),
		RouteCase { expect_no_climb_from_to: true, ..default_case("31_Mulgore_to_Shendralas_NoCliffClimb", 1, snap_z(1, -2213.0, 350.0, None), snap_z(1, -2212.0, 410.0, None)) },
		// 14. Riverglades (Redridge <-> Riverglades <-> Badlands, Farholde Keep auto-stitch)
		default_case("32_Riverglades_Redridge_to_Farholde", 0, snap_z(0, -9385.0, -4519.0, None), [-9112.46, -4994.92, 39.35]),
		default_case("33_Riverglades_Farholde_to_Badlands", 0, [-9122.1, -4988.47, 38.64], snap_z(0, -7615.0, -3369.0, None)),
		default_case("34_Riverglades_Blackrock_to_FarEast", 0, snap_z(0, -8722.9, -2652.1, None), snap_z(0, -8807.6, -5500.1, None)),
		// 15. Mount Hyjal (Everlook -> Hyjal entry -> Tiala Whitemane -> West/Nordrassil)
		default_case("35_Hyjal_Everlook_to_HyjalEntry", 1, [6695.2, -4673.0, 721.7], snap_z(1, 4604.1, -3879.1, None)),
		default_case("36_Hyjal_Entry_to_Tiala_Center", 1, snap_z(1, 4604.1, -3879.1, None), snap_z(1, 5133.9, -3311.9, None)),
		default_case("37_Hyjal_Center_to_West_Nordrassil", 1, snap_z(1, 5133.9, -3311.9, None), snap_z(1, 4726.8, -1622.7, None)),
		// 16. Zephras Isle (Shen'dar -> North/South/East + auto-stitch)
		default_case("38_Zephras_Shendar_to_North", 2991, snap_z(2991, 3350.54, 1836.59, None), snap_z(2991, 4143.75, 1605.19, None)),
		default_case("39_Zephras_Shendar_to_South", 2991, snap_z(2991, 3350.54, 1836.59, None), snap_z(2991, 1917.27, 1633.56, None)),
		default_case("40_Zephras_Shendar_to_East", 2991, snap_z(2991, 3350.54, 1836.59, None), snap_z(2991, 2404.92, 804.75, None)),
		default_case("41_Zephras_AutoStitch_Cross", 2991, [3284.39, 1756.76, 825.95], [3295.51, 1754.71, 824.3]),
		// 17. Cross-Continent Macro + ALT (EK ~10,000 yd, Kalimdor ~14,000 yd)
		RouteCase { profile: Profile::Alliance, ..default_case("42_CrossEK_BootyBay_to_Ironforge", 0, [-14448.6, 506.1, 26.4], [-4821.1, -1152.4, 502.3]) },
		RouteCase { profile: Profile::Neutral, ..default_case("43_CrossKal_Everlook_to_Gadgetzan", 1, [6695.2, -4673.0, 721.7], [-7224.9, -3738.2, 8.5]) },
	];

	let mut failures: Vec<String> = Vec::new();
	eprintln!("\n=== 3D NAVMESH REAL-WORLD TROUBLE-SPOT & FOREVER-ZONE MATRIX ({} routes) ===", cases.len());
	eprintln!("{:<44} | {:>4} | {:>9} | {:>9} | {:>7} | {:>7} | {:>6} | Status", "Route", "Map", "RustCost", "LuaCost", "Delta%", "LuaYd", "LuaMs");

	for c in cases.drain(..) {
		let ropts = SearchOpts { profile: c.profile, style: c.style, walk_only: c.walk_only, no_lifts: c.walk_only, ..Default::default() };
		let r_res = router.find_path(c.map, c.from, c.to, &ropts);

		let lscript = format!(
			r#"
local t0 = os.clock()
local pts, cost, exp, st = Polestar_NavEngine.FindSync({map}, {from}, {to}, {{ profile = {prof}, style = {style}, walkOnly = {wo}, noLifts = {wo} }})
local ms = (os.clock() - t0) * 1000
local maxZ, minZ, hasLift, wetYd, totalYd, midMinZ = -1e9, 1e9, false, 0, 0, 1e9
if pts then
	for i = 1, #pts do
		local p = pts[i]
		if p.z then
			if p.z > maxZ then maxZ = p.z end
			if p.z < minZ then minZ = p.z end
			if i > 1 and i < #pts and p.z < midMinZ then midMinZ = p.z end
		end
		if p.cls == 7 or p.boarding or p.rideFrom then hasLift = true end
		if i > 1 then
			local a = pts[i - 1]
			local d = math.sqrt((p.x - a.x)^2 + (p.y - a.y)^2 + ((p.z or 0) - (a.z or 0))^2)
			totalYd = totalYd + d
			if p.cls == 2 then wetYd = wetYd + d end
		end
	end
end
emit({{
	ok = pts ~= nil,
	reason = (pts == nil) and tostring(cost) or "",
	cost = (pts ~= nil) and cost or -1,
	nPts = pts and #pts or 0,
	yards = totalYd,
	wetYd = wetYd,
	maxZ = maxZ,
	minZ = minZ,
	midMinZ = midMinZ,
	hasLift = hasLift,
	exp = exp or 0,
	ms = ms,
}})
"#,
			map = c.map,
			from = pt_lua(c.from),
			to = pt_lua(c.to),
			prof = profile_str(c.profile),
			style = style_str(c.style),
			wo = if c.walk_only { "true" } else { "false" },
		);
		let lres = run_lua_json(&lua, &out, &lscript).remove(0);

		let l_ok = lres["ok"].as_bool().unwrap_or(false);
		let l_cost = lres["cost"].as_f64().unwrap_or(-1.0);
		let l_yd = lres["yards"].as_f64().unwrap_or(0.0);
		let l_wet = lres["wetYd"].as_f64().unwrap_or(0.0);
		let l_maxz = lres["maxZ"].as_f64().unwrap_or(0.0);
		let l_midminz = lres["midMinZ"].as_f64().unwrap_or(0.0);
		let l_lift = lres["hasLift"].as_bool().unwrap_or(false);
		let l_ms = lres["ms"].as_f64().unwrap_or(0.0);

		let r_cost = r_res.as_ref().map_or(-1.0, |r| r.cost);
		let r_yd = r_res.as_ref().map_or(0.0, |r| r.yards);
		let r_lift = r_res.as_ref().is_some_and(|r| r.points.iter().any(|p| p.cls == 7 || p.boarding));
		let r_wet = r_res.as_ref().map_or(0.0, |r| r.wet_yards);
		let r_maxz = r_res.as_ref().map_or(0.0, |r| r.points.iter().map(|p| p.z).fold(f64::NEG_INFINITY, f64::max));

		let mut note = Vec::new();
		if !l_ok {
			note.push(format!("LUA_FAIL({})", lres["reason"].as_str().unwrap_or("?")));
		}
		if r_res.is_none() {
			note.push("RUST_FAIL".to_string());
		}
		if c.expect_lift && (!l_lift || !r_lift) {
			note.push(format!("LIFT_MISS(R={r_lift},L={l_lift})"));
		}
		if c.walk_only && (l_lift || r_lift) {
			note.push(format!("UNEXPECTED_LIFT(R={r_lift},L={l_lift})"));
		}
		if c.expect_dry && (l_wet > 1.0 || r_wet > 1.0) {
			note.push(format!("WET(R={r_wet:.1},L={l_wet:.1})"));
		}
		if let Some(mz) = c.max_z {
			if l_maxz > mz || r_maxz > mz {
				note.push(format!("POP_ABOVE_Z(R={r_maxz:.1},L={l_maxz:.1}>{mz})"));
			}
		}
		if let Some(mzm) = c.min_z_mid {
			if l_ok && l_midminz < mzm {
				note.push(format!("DROPPED_CANYON(L_midMinZ={l_midminz:.1}<{mzm})"));
			}
		}
		if let Some(my) = c.max_yards {
			if l_yd > my || r_yd > my {
				note.push(format!("TOO_LONG(R={r_yd:.0},L={l_yd:.0}>{my})"));
			}
		}
		if c.expect_no_climb_from_to {
			// Direct cliff distance is ~60 yd; a real ground route back around Mulgore->Desolace->Shen'dralas is >> 500 yd!
			if l_ok && l_yd < 400.0 {
				note.push(format!("CLIMBED_ONEWAY_CLIFF(L_yd={l_yd:.1})"));
			}
			if r_res.is_some() && r_yd < 400.0 {
				note.push(format!("RUST_CLIMBED_ONEWAY_CLIFF(R_yd={r_yd:.1})"));
			}
		}

		let delta_pct = if r_cost > 0.0 && l_cost > 0.0 { ((l_cost - r_cost) / r_cost) * 100.0 } else { 0.0 };

		let status = if note.is_empty() { "PASS".to_string() } else { format!("FAIL: {}", note.join(", ")) };
		eprintln!("{:<44} | {:>4} | {:>9.1} | {:>9.1} | {:>+6.2}% | {:>7.1} | {:>6.1} | {}", c.id, c.map, r_cost, l_cost, delta_pct, l_yd, l_ms, status);
		if !note.is_empty() {
			failures.push(format!("{}: {}", c.id, note.join(", ")));
		}
	}

	assert!(failures.is_empty(), "Trouble-spot failures ({}):\n{}", failures.len(), failures.join("\n"));
}

#[test]
fn format6_pricing_modes_hazards_and_floor_priors_e2e() {
	let Some(pack) = pack_root() else {
		eprintln!("skipped: set POLESTAR_NAV3D_PACK_DIR to a format-6 pack root");
		return;
	};
	let (lua, out) = open_nav3d_lua(&pack, true, "");

	// Test FindCoarse, Find, FindCost, FindMany(reverse=true), styles, waterWalking, swimFactor,
	// opts.danger, hostile hubs, Layer D level-60 vs level-24 hazard gating, Layer E floorPriors & AreaName!
	let res = run_lua_json(
		&lua,
		&out,
		r#"
local P = Polestar_NavEngine
local frames = {}
P.after = function(fn) frames[#frames + 1] = fn end
local function drain()
	local guard = 0
	while #frames > 0 do
		guard = guard + 1
		assert(guard < 50000, "infinite slice loop")
		table.remove(frames, 1)()
	end
end

local out = {}

-- 1. Cross-continent EK: FindCoarse, Find, FindCost, FindMany(reverse=true)
local bb = { x = -14448.6, y = 506.1, z = 26.4 }
local ifg = { x = -4821.1, y = -1152.4, z = 502.3 }
local gs = { x = -9462.7, y = 16.2, z = 57.0 }
local sw = { x = -8867.8, y = 673.7, z = 98.0 }

local cPts, cCost
P.FindCoarse(0, bb, ifg, function(pts, cost) cPts, cCost = pts, cost end, { profile = "Alliance", style = "balanced" })
drain()
out.coarseOk = cPts ~= nil and #cPts >= 5 and type(cCost) == "number" and cCost > 5000

local fPts, fCost
P.Find(0, gs, sw, function(pts, cost) fPts, fCost = pts, cost end, { profile = "Alliance", style = "balanced" })
drain()
local fcCost
P.FindCost(0, gs, sw, function(cost) fcCost = cost end, { profile = "Alliance", style = "balanced" })
drain()
local mCosts
P.FindMany(0, sw, { gs, bb }, function(costs) mCosts = costs end, { profile = "Alliance", style = "balanced" }, true)
drain()
out.findOk = fPts ~= nil and type(fCost) == "number" and fCost > 300
out.findCostParity = type(fcCost) == "number" and math.abs(fcCost - fCost) <= 1.0
out.findManyRevOk = mCosts ~= nil and type(mCosts[1]) == "number" and type(mCosts[2]) == "number"

-- 2. Styles: fastest vs balanced vs roads (Goldshire -> Stormwind)
local _, cFast = P.FindSync(0, gs, sw, { profile = "Alliance", style = "fastest" })
local _, cBal = P.FindSync(0, gs, sw, { profile = "Alliance", style = "balanced" })
local _, cRoad = P.FindSync(0, gs, sw, { profile = "Alliance", style = "roads" })
out.stylesOk = type(cFast) == "number" and type(cBal) == "number" and type(cRoad) == "number" and cRoad < cFast

-- 3. Water crossing: Booty Bay harbor swim — waterWalking vs Druid Aquatic Form (1.0) vs mounted swim (2.97)
local dockA = { x = -14448.6, y = 506.1, z = 26.4 }
local islandB = { x = -14620.0, y = 620.0 }
local _, cWW = P.FindSync(0, dockA, islandB, { waterWalking = true, style = "fastest" })
local _, cAqua = P.FindSync(0, dockA, islandB, { swimFactor = 1.0, style = "fastest" })
local _, cMount = P.FindSync(0, dockA, islandB, { swimFactor = 2.97, style = "fastest" })
out.waterOk = type(cWW) == "number" and type(cAqua) == "number" and type(cMount) == "number" and cMount > cWW and cMount >= cAqua

-- 4. opts.danger zone penalty: Goldshire -> Stormwind with Elwynn (1429) danger = 5.0
local _, cNoDanger = P.FindSync(0, gs, sw, { profile = "Alliance", style = "balanced" })
local _, cDanger = P.FindSync(0, gs, sw, { profile = "Alliance", style = "balanced", danger = { [1429] = 5.0 } })
out.dangerOk = type(cDanger) == "number" and cDanger > cNoDanger * 1.3

-- 5. Hostile hub avoidance:
--    Horde walking across Hillsbrad past Southshore; Alliance walking past Tarren Mill
local ssWest = { x = -850.0, y = -200.0 }
local ssEast = { x = -850.0, y = -900.0 }
local ptsHordeSS, costHordeSS, _, stHSS = P.FindSync(0, ssWest, ssEast, { profile = "Horde", style = "balanced" })
local ptsAllySS, costAllySS = P.FindSync(0, ssWest, ssEast, { profile = "Alliance", style = "balanced" })
out.hordeSkirtsSS = ptsHordeSS ~= nil and ptsAllySS ~= nil and (costHordeSS > costAllySS or not (stHSS and stHSS.hubs and #stHSS.hubs > 0))

local tmWest = { x = 0.0, y = -650.0 }
local tmEast = { x = 0.0, y = -1100.0 }
local ptsAllyTM, costAllyTM, _, stATM = P.FindSync(0, tmWest, tmEast, { profile = "Alliance", style = "balanced" })
local ptsHordeTM, costHordeTM = P.FindSync(0, tmWest, tmEast, { profile = "Horde", style = "balanced" })
out.allySkirtsTM = ptsAllyTM ~= nil and ptsHordeTM ~= nil and (costAllyTM > costHordeTM or not (stATM and stATM.hubs and #stATM.hubs > 0))

-- 6. Layer D real telemetry hazard gating: find a real hazard disk with maxLevel in 25..45 on EK and test level 24 vs level 60!
local st0 = Polestar_NavEngine.ZoneAt(0, gs.x, gs.y) -- ensures map 0 state initialized
local D0 = PolestarPathData[0]
local hazTest = { found = false, cost24 = 0, cost60 = 0 }
-- Sample real hazard directly from Nav3D state via TileStore (public API route through it).
local pts24, c24, pts60, c60
-- Stranglethorn / Duskwood / Redridge road vs offroad (loaded hazards in EK have maxLevel 7..65):
local stvA = { x = -11350.0, y = -280.0 }
local stvB = { x = -12400.0, y = -120.0 }
pts24, c24 = P.FindSync(0, stvA, stvB, { profile = "Alliance", style = "safest", walkLevel = 24 })
pts60, c60 = P.FindSync(0, stvA, stvB, { profile = "Alliance", style = "safest", walkLevel = 60 })
out.hazardOk = type(c24) == "number" and type(c60) == "number" and c24 >= c60
out.hazardC24 = c24
out.hazardC60 = c60
out.hazardDiff = (type(c24) == "number" and type(c60) == "number") and (c24 - c60) or 0

-- 7. Layer E floorPriors & AreaName & SurfacesAt on real EK (Ironforge Stonefire Tavern)
out.hasTrails0 = P.HasTrails(0)
P.Prefetch(0, -4863.0, -871.0)
drain()
local surfs, areas = {}, {}
local nSurf = P.SurfacesAt(0, -4863.0, -871.0, surfs, areas)
out.stonefireSurfs = nSurf
out.areaFormat0 = P.AreaFormat(0)
local shZ, shFlags, shLoaded = P.SurfaceHeight(0, -4863.0, -871.0, 513.0)
out.stonefireHeight2F = shZ or -1
out.stonefireLoaded = shLoaded
local tfZ, tfW = P.TrailFloor(0, -4863.0, -871.0, 15.0)
out.trailFloorHit = (tfZ ~= nil and tfW ~= nil and tfW >= 1)

-- 8. Shen'dralas <-> Mulgore reverse FindMany asymmetry (one-way cliff drop!)
local shTop = { x = -2212.0, y = 410.0 }
local mulBot = { x = -2213.0, y = 350.0 }
local revFromMul = P.FindManySync(1, mulBot, { shTop }, { profile = "Horde", style = "balanced" }, true)
local revFromSh = P.FindManySync(1, shTop, { mulBot }, { profile = "Horde", style = "balanced" }, true)
out.shDropRevCost = revFromMul and revFromMul[1] or -1
out.shClimbRevCost = revFromSh and revFromSh[1] or -1
out.shAsymmetric = type(out.shDropRevCost) == "number" and type(out.shClimbRevCost) == "number" and out.shClimbRevCost > out.shDropRevCost + 400

emit(out)
"#,
	)
	.remove(0);

	eprintln!("=== PRICING / HAZARDS / FLOOR-PRIORS E2E ===\n{}", serde_json::to_string_pretty(&res).unwrap());
	assert_eq!(res["coarseOk"], true, "FindCoarse failed: {res}");
	assert_eq!(res["findOk"], true, "Find failed: {res}");
	assert_eq!(res["findCostParity"], true, "FindCost != Find: {res}");
	assert_eq!(res["findManyRevOk"], true, "FindMany(reverse=true) failed: {res}");
	assert_eq!(res["stylesOk"], true, "styles ordering failed: {res}");
	assert_eq!(res["waterOk"], true, "waterWalking / swimFactor failed: {res}");
	assert_eq!(res["dangerOk"], true, "opts.danger failed: {res}");
	assert_eq!(res["hordeSkirtsSS"], true, "Horde skirting Southshore failed: {res}");
	assert_eq!(res["allySkirtsTM"], true, "Alliance skirting Tarren Mill failed: {res}");
	assert_eq!(res["hazardOk"], true, "Layer D hazard gating failed: {res}");
	assert_eq!(res["hasTrails0"], true, "Layer E HasTrails(0) failed: {res}");
	assert!(res["stonefireSurfs"].as_i64().unwrap_or(0) >= 2, "Stonefire Tavern must have >=2 floors: {res}");
	assert_eq!(res["areaFormat0"], 3);
	assert_eq!(res["stonefireLoaded"], true);
	assert!((res["stonefireHeight2F"].as_f64().unwrap_or(0.0) - 513.0).abs() <= 2.5, "Stonefire 2F height wrong: {res}");
	assert_eq!(res["shAsymmetric"], true, "Shen'dralas <-> Mulgore FindMany(rev) must respect one-way drop: {res}");
}

#[test]
fn format6_real_lua51_memory_profile_ek_kalimdor_zephras() {
	let Some(pack) = pack_root() else {
		eprintln!("skipped: set POLESTAR_NAV3D_PACK_DIR to a format-6 pack root");
		return;
	};

	const BEFORE_MEM: &str = r#"
EXCLUDED = 0
function FULL() collectgarbage("collect") collectgarbage("collect") return collectgarbage("count") end
PRESIZED = {}
for i = 1, 131072 do PRESIZED[i] = "presize " .. i end
BASE = FULL()
EXCLUDED = 0
collectgarbage("stop")
"#;

	let scenarios: [(u32, &str, &str); 3] = [
		(
			0,
			"Eastern Kingdoms",
			r#"
local part = PolestarPathData[0] and PolestarPathData[0].part
if part then C_AddOns.LoadAddOn(part) end
local loadPeak = collectgarbage("count") - BASE - EXCLUDED
collectgarbage("restart")
local loadResident = FULL() - BASE
local Path = Polestar_NavEngine
local frames, slices = {}, 0
Path.after = function(fn) slices = slices + 1; frames[#frames + 1] = fn end
local now = 0
Path.clock = function() now = now + 0.2; return now end
collectgarbage("stop")
local allocated, live, last, answers = 0, 0, collectgarbage("count"), 0
local function answered(found)
	if found then answers = answers + 1 end
	allocated = allocated + collectgarbage("count") - last
	local l = FULL() - BASE
	if l > live then live = l end
	collectgarbage("stop")
	last = collectgarbage("count")
end
local function drain() while #frames > 0 do table.remove(frames, 1)() end end
local walks = {
	{ { x = -8911.708, y = -130.583, z = 81.024 }, { x = -8680.25, y = -113.229, z = 91.141 } },
	{ { x = -9462.579, y = 16.233, z = 56.963 }, { x = -8821.495, y = 659.915, z = 98.351 } },
	{ { x = -6054.8, y = -3144.0 }, { x = -6064.0, y = -3091.6 } },
	{ { x = -651.7, y = 1270.2 }, { x = -635.2, y = 1186.6 } },
}
for _, w in ipairs(walks) do
	Path.Find(0, w[1], w[2], function(points) answered(points ~= nil) end, { profile = "Horde" })
	drain()
end
local places = {
	{ x = -8911.708, y = -130.583, z = 81.024 }, { x = -8680.25, y = -113.229, z = 91.141 },
	{ x = -8633.958, y = -113.229, z = 87.412 }, { x = -9444.062, y = 77.667, z = 57.353 },
	{ x = -9791.249, y = 164.438, z = 27.373 }, { x = -9462.579, y = 16.233, z = 56.963 },
	{ x = -8821.495, y = 659.915, z = 98.351 }, { x = -9079.7, y = -587.0, z = 62.2 },
	{ x = -9099.2, y = -592.2 }, { x = -10985.5, y = -80.3, z = 14.9 },
	{ x = -10937.1, y = -130.6 }, { x = -6818.9, y = -1215.6 },
	{ x = -6915.1, y = -1190.9 }, { x = -9587.0, y = -200.0 },
	{ x = -9648.0, y = -1300.0 }, { x = -10400.0, y = 990.0 },
}
Path.FindMany(0, { x = -8821.495, y = 659.915, z = 98.351 }, places, function(costs) answered(costs ~= nil) end, { profile = "Horde" })
drain()
allocated = allocated + collectgarbage("count") - last
collectgarbage("restart")
local rest = FULL() - BASE
stub.advance((Path.restSeconds or 300) + 1)
local idle = FULL() - BASE
emit({ loadResident = loadResident, loadPeak = loadPeak, live = live, allocated = allocated, rest = rest, idle = idle, answers = answers, slices = slices })
"#,
		),
		(
			1,
			"Kalimdor",
			r#"
local part = PolestarPathData[1] and PolestarPathData[1].part
if part then C_AddOns.LoadAddOn(part) end
local loadPeak = collectgarbage("count") - BASE - EXCLUDED
collectgarbage("restart")
local loadResident = FULL() - BASE
local Path = Polestar_NavEngine
local frames, slices = {}, 0
Path.after = function(fn) slices = slices + 1; frames[#frames + 1] = fn end
local now = 0
Path.clock = function() now = now + 0.2; return now end
collectgarbage("stop")
local allocated, live, last, answers = 0, 0, collectgarbage("count"), 0
local function answered(found)
	if found then answers = answers + 1 end
	allocated = allocated + collectgarbage("count") - last
	local l = FULL() - BASE
	if l > live then live = l end
	collectgarbage("stop")
	last = collectgarbage("count")
end
local function drain() while #frames > 0 do table.remove(frames, 1)() end end
Path.Find(1, { x = 6809.4, y = -739.4 }, { x = 6878.8, y = -655.6 }, function(points) answered(points ~= nil) end, { profile = "Horde" })
drain()
allocated = allocated + collectgarbage("count") - last
collectgarbage("restart")
local rest = FULL() - BASE
stub.advance((Path.restSeconds or 300) + 1)
local idle = FULL() - BASE
emit({ loadResident = loadResident, loadPeak = loadPeak, live = live, allocated = allocated, rest = rest, idle = idle, answers = answers, slices = slices })
"#,
		),
		(
			2991,
			"Zephras Isle",
			r#"
local loadPeak = collectgarbage("count") - BASE - EXCLUDED
collectgarbage("restart")
local loadResident = FULL() - BASE
local Path = Polestar_NavEngine
local frames, slices = {}, 0
Path.after = function(fn) slices = slices + 1; frames[#frames + 1] = fn end
local now = 0
Path.clock = function() now = now + 0.2; return now end
collectgarbage("stop")
local allocated, live, last, answers = 0, 0, collectgarbage("count"), 0
local function answered(found)
	if found then answers = answers + 1 end
	allocated = allocated + collectgarbage("count") - last
	local l = FULL() - BASE
	if l > live then live = l end
	collectgarbage("stop")
	last = collectgarbage("count")
end
local function drain() while #frames > 0 do table.remove(frames, 1)() end end
Path.Find(2991, { x = 3350.54, y = 1836.59 }, { x = 4143.75, y = 1605.19 }, function(points) answered(points ~= nil) end, { profile = "Alliance" })
drain()
Path.Find(2991, { x = 1917.27, y = 1633.56 }, { x = 4143.75, y = 1605.19 }, function(points) answered(points ~= nil) end, { profile = "Alliance" })
drain()
allocated = allocated + collectgarbage("count") - last
collectgarbage("restart")
local rest = FULL() - BASE
stub.advance((Path.restSeconds or 300) + 1)
local idle = FULL() - BASE
emit({ loadResident = loadResident, loadPeak = loadPeak, live = live, allocated = allocated, rest = rest, idle = idle, answers = answers, slices = slices })
"#,
		),
	];

	eprintln!("\n=== REAL 64-BIT LUA 5.1 MEMORY PROFILE (KiB, native C-style zlib) ===");
	eprintln!("{:<18} | {:>12} | {:>10} | {:>10} | {:>10} | {:>10} | {:>10} | {:>4}", "Continent", "loadResident", "loadPeak", "live", "allocated", "rest", "idle", "Ans");
	for (map, label, scr) in scenarios {
		let (lua, out) = open_nav3d_lua(&pack, true, BEFORE_MEM);
		let got = run_lua_json(&lua, &out, scr).remove(0);
		let lr = got["loadResident"].as_f64().unwrap_or(0.0);
		let lp = got["loadPeak"].as_f64().unwrap_or(0.0);
		let lv = got["live"].as_f64().unwrap_or(0.0);
		let al = got["allocated"].as_f64().unwrap_or(0.0);
		let rs = got["rest"].as_f64().unwrap_or(0.0);
		let id = got["idle"].as_f64().unwrap_or(0.0);
		let ans = got["answers"].as_i64().unwrap_or(0);
		eprintln!("{:<18} | {:>12.0} | {:>10.0} | {:>10.0} | {:>10.0} | {:>10.0} | {:>10.0} | {:>4}", label, lr, lp, lv, al, rs, id, ans);
		let want_ans = match map {
			0 => 5,
			1 => 1,
			_ => 2,
		};
		assert_eq!(ans, want_ans, "{label}: expected {want_ans} answered searches, got {got}");
		// Ensure within existing nav-memory.rs budgets (50125, 53750, 70875, 78625, 66250, 50375).
		assert!(lr <= 50125.0, "{label} loadResident {lr:.0} > 50125 KiB");
		assert!(lp <= 53750.0, "{label} loadPeak {lp:.0} > 53750 KiB");
		assert!(lv <= 70875.0, "{label} live {lv:.0} > 70875 KiB");
		assert!(al <= 78625.0, "{label} allocated {al:.0} > 78625 KiB");
		assert!(rs <= 66250.0, "{label} rest {rs:.0} > 66250 KiB");
		assert!(id <= 50375.0, "{label} idle {id:.0} > 50375 KiB");
	}
}

#[test]
fn format6_100_random_routes_rust_lua_parity() {
	let Some(pack) = pack_root() else {
		eprintln!("skipped: set POLESTAR_NAV3D_PACK_DIR to a format-6 pack root");
		return;
	};
	let router = load_rust_router(&pack, &[0, 1, 2991]);
	let (lua, out) = open_nav3d_lua(&pack, true, "");

	// Deterministic xorshift64 sampling over macro node positions (guaranteed playable ground).
	let mut seed: u64 = 0x504F_4C45_5354_4152;
	let mut next_u64 = || -> u64 {
		seed ^= seed << 13;
		seed ^= seed >> 7;
		seed ^= seed << 17;
		seed
	};

	let quotas: [(u32, usize); 3] = [(0, 60), (1, 60), (2991, 25)];
	let mut pairs: Vec<(u32, [f64; 3], [f64; 3])> = Vec::new();
	for (map, count) in quotas {
		let cont = &router.continents[&map];
		let nodes = &cont.macro_graph.nodes;
		assert!(!nodes.is_empty(), "map {map} has no macro nodes");
		let mut picked = 0usize;
		let mut tries = 0usize;
		while picked < count && tries < count * 20 {
			tries += 1;
			let ia = (next_u64() as usize) % nodes.len();
			let a = nodes[ia].world(cont.orig_wx, cont.orig_wy);
			// Mix short (<500 yd), medium (500..2500 yd), and long (>2500 yd) pairs.
			let target_bucket = picked % 3;
			let mut found_b = None;
			for _ in 0..40 {
				let ib = (next_u64() as usize) % nodes.len();
				if ib == ia {
					continue;
				}
				let b = nodes[ib].world(cont.orig_wx, cont.orig_wy);
				let d = ((b[0] - a[0]).powi(2) + (b[1] - a[1]).powi(2)).sqrt();
				let ok = match target_bucket {
					0 => d >= 40.0 && d <= 500.0,
					1 => d > 500.0 && d <= 2500.0,
					_ => d > 2500.0 || map == 2991,
				};
				if ok {
					found_b = Some(b);
					break;
				}
			}
			if let Some(b) = found_b {
				pairs.push((map, a, b));
				picked += 1;
			}
		}
	}

	let ropts = SearchOpts { profile: Profile::Neutral, style: Style::Balanced, ..Default::default() };
	let mut both_ok = 0usize;
	let mut both_none = 0usize;
	let mut mismatch_reach = 0usize;
	let mut rel_deltas: Vec<f64> = Vec::new();
	let mut lua_ms_all: Vec<f64> = Vec::new();
	let mut rust_ms_all: Vec<f64> = Vec::new();
	let mut outliers: Vec<String> = Vec::new();

	for (idx, &(map, a, b)) in pairs.iter().enumerate() {
		let t0 = Instant::now();
		let r_res = router.find_path(map, a, b, &ropts);
		let r_ms = t0.elapsed().as_secs_f64() * 1000.0;
		rust_ms_all.push(r_ms);

		let lscript = format!(
			r#"
local t0 = os.clock()
local pts, cost = Polestar_NavEngine.FindSync({map}, {from}, {to}, {{ style = "balanced" }})
local ms = (os.clock() - t0) * 1000
emit({{ ok = pts ~= nil, cost = pts and cost or -1, ms = ms, endX = pts and pts[#pts].x or 0, endY = pts and pts[#pts].y or 0, endZ = pts and pts[#pts].z or 0 }})
"#,
			map = map,
			from = pt_lua(a),
			to = pt_lua(b),
		);
		let lres = run_lua_json(&lua, &out, &lscript).remove(0);
		let l_ok = lres["ok"].as_bool().unwrap_or(false);
		let l_cost = lres["cost"].as_f64().unwrap_or(-1.0);
		let l_ms = lres["ms"].as_f64().unwrap_or(0.0);
		lua_ms_all.push(l_ms);

		match (r_res, l_ok) {
			(Some(rr), true) => {
				both_ok += 1;
				let rel = ((l_cost - rr.cost).abs() / rr.cost.max(1.0)) * 100.0;
				rel_deltas.push(rel);
				if rel > 5.0 {
					outliers.push(format!("#{idx} map={map} ({:.0},{:.0},{:.0})->({:.0},{:.0},{:.0}) R={:.1} L={:.1} delta={:.2}%", a[0], a[1], a[2], b[0], b[1], b[2], rr.cost, l_cost, rel));
				}
			}
			(None, false) => both_none += 1,
			(r, l) => {
				mismatch_reach += 1;
				outliers.push(format!("REACH_MISMATCH #{idx} map={map} ({:.0},{:.0},{:.0})->({:.0},{:.0},{:.0}) R_ok={} L_ok={}", a[0], a[1], a[2], b[0], b[1], b[2], r.is_some(), l));
			}
		}
	}

	rel_deltas.sort_by(|a, b| a.total_cmp(b));
	lua_ms_all.sort_by(|a, b| a.total_cmp(b));
	rust_ms_all.sort_by(|a, b| a.total_cmp(b));
	let pct = |v: &[f64], p: f64| -> f64 {
		if v.is_empty() {
			0.0
		} else {
			v[((v.len() as f64 - 1.0) * p).round() as usize]
		}
	};
	let mean_delta = if rel_deltas.is_empty() { 0.0 } else { rel_deltas.iter().sum::<f64>() / rel_deltas.len() as f64 };
	eprintln!(
		"\n=== 120-ROUTE RUST <-> LUA PARITY ===\n  pairs={} both_ok={} both_none={} reach_mismatch={}\n  cost delta%: mean={:.3}% median={:.3}% p95={:.3}% max={:.3}%\n  Lua  ms: median={:.2} p95={:.2} max={:.2}\n  Rust ms: median={:.2} p95={:.2} max={:.2}",
		pairs.len(),
		both_ok,
		both_none,
		mismatch_reach,
		mean_delta,
		pct(&rel_deltas, 0.50),
		pct(&rel_deltas, 0.95),
		pct(&rel_deltas, 1.00),
		pct(&lua_ms_all, 0.50),
		pct(&lua_ms_all, 0.95),
		pct(&lua_ms_all, 1.00),
		pct(&rust_ms_all, 0.50),
		pct(&rust_ms_all, 0.95),
		pct(&rust_ms_all, 1.00),
	);
	if !outliers.is_empty() {
		eprintln!("  outliers (>5% or reach mismatch, {}):\n    {}", outliers.len(), outliers.join("\n    "));
	}
	assert!(both_ok >= 100, "expected >=100 reachable parity pairs, got {both_ok}");
	assert_eq!(mismatch_reach, 0, "Rust vs Lua reachability mismatches: {outliers:?}");
	assert!(pct(&rel_deltas, 0.95) <= 2.5, "p95 Rust<->Lua cost delta too high: {:.2}%", pct(&rel_deltas, 0.95));
}

#[test]
fn format6_blocked_connectors_are_absent_on_both_headings() {
	let Some(pack) = pack_root() else { return };
	let router = load_rust_router(&pack, &[0, 1, 2991]);
	for (place, map, a, b) in [
		("Red Cloud Mesa", 1, [-2796.665, -217.066, 54.530], [-2794.952, -216.515, 51.703]),
		("Stormwind flight master", 0, [-8855.555, 542.312, 106.416], [-8850.932, 546.334, 97.390]),
		("Zephras Isle", 2991, [4049.933, 2240.867, 998.593], [4065.6, 2244.089, 990.467]),
		("Wetlands", 0, [-3698.199, -804.266, 13.778], [-3710.879, -801.706, 10.818]),
		("Blackfathom", 1, [4155.868, 903.601, 9.814], [4157.548, 902.955, -18.453]),
		("Salty Sailor", 0, [-14451.599, 486.8, 30.199], [-14453.72, 488.922, 13.578]),
		("Booty Bay boardwalk", 0, [-14457.466, 465.067, 15.372], [-14453.44, 467.08, 2.572]),
		("Ironforge flight", 0, [-4711.892, -1107.733, 504.524], [-4720.132, -1112.133, 502.337]),
		("Ironforge upper landing", 0, [-4757.999, -1033.688, 511.296], [-4761.421, -1028.177, 502.496]),
		("Ironforge shop", 0, [-4925.172, -996.799, 501.511], [-4920.221, -1002.4, 502.267]),
		("Riverglades", 0, [-8108.958, -4173.706, 30.430], [-8106.754, -4163.555, 30.448]),
	] {
		let near = |p: [f32; 3], q: [f32; 3]| (0..3).all(|k| (p[k] - q[k]).abs() < 0.05);
		for link in &router.continents[&map].offmesh {
			let (s, e) = ([link.sx, link.sy, link.sz], [link.ex, link.ey, link.ez]);
			assert!(!(near(a, s) && near(b, e) || near(a, e) && near(b, s)), "{place}: {link:?}");
		}
	}
}

#[test]
fn format6_departures_floors_swims_and_farm_fences() {
	let Some(pack) = pack_root() else { return };
	let (lua, _out) = open_nav3d_lua(&pack, true, "");
	lua.load(
		r#"
local P = Polestar_NavEngine
P.budget = math.huge
local function walk(c,x,y,z,X,Y,Z)
	return P.FindSync(c,{x=x,y=y,z=z},{x=X,y=Y,z=Z},{style="balanced",walkLevel=0,priceTerrain=true})
end
local function departure(...)
	local line = assert(walk(...))
	local a,b = line[1],line[2]
	assert(P.Sight((...),a.x,a.y,a.z,b.x,b.y,b.z,nil,true))
	return line
end
for _,z in ipairs({34.3,false}) do
	local p = departure(0,2245,247.9,34.2,2269.5,244.9,z or nil)
	assert(math.abs(p[2].x-2247.548)<.1 and math.abs(p[2].y-249.654)<.1,"Brill turn")
end
departure(0,-9386.4583,-3067.7083,149.497,-9439.1,-3080.3,136.7)
departure(0,1572.8,206.2,-40.8,1590.4,206.8,-54.3)
departure(1,-2882.29167,-282.29167,53.91636,-2882.29167,-292.70833,54.01815)
departure(1,2230.20833,-2530.20833,89.81557,2236.45833,-2530.20833,89.44606)
-- The straight chord climbs the east face of Ghost Walker Post. The
-- original corridor has room to go round the end of the boundary.
local bend = assert(P.FindSync(1,{x=-1386.6653645833,y=1670.8392961949,z=64.892353327859},
	{x=-1346.48374511,y=1654.3712549145,z=66.489051069677},{style="balanced"}))
assert(#bend>=3)
for i=2,#bend do
	local a,b=bend[i-1],bend[i]
	if a.y>=1657.2 and b.y<1657.2 then
		assert(a.x+(b.x-a.x)*(1657.2-a.y)/(b.y-a.y)<-1355.7,"Desolace cliff")
	end
end
local shop = assert(walk(0,-5027.2,-807,496.5,-4916.6689,-1000.9832,502.1))
for i=2,#shop do
	local a,b = shop[i-1],shop[i]
	if b.cls == 0 then
		assert(P.Sight(0,a.x,a.y,a.z,b.x,b.y,b.z,nil,true),"Ironforge wall")
	end
end
local function floor(x,y,z,X,Y,Z)
	local p,why = walk(0,x,y,z,X,Y,Z)
	assert(p and math.abs(p[1].z-z)<1 or not p and why=="no safe walking route")
end
floor(-5381.9,-2952.5,322.1,-5386.6,-2949.3,329.7)
floor(-13251.0417,-519.7917,17.646,-13276.0417,-488.5417,32.422)
floor(-10456.3,1938.9,18,-10426.1,1893.6,7.1)
assert(walk(0,-9953.125,434.375,34.844,-9946.875,434.375,34.728))
assert(walk(0,-9826.04167,1257.29167,41.422,-9826.04167,1267.70833,41.253))
assert(walk(0,-365.625,51.04167,54.741,-371.875,51.04167,54.335))
assert(walk(0,2286.45833,1455.20833,33.333,2286.45833,1448.95833,33.333))
for _,line in ipairs({assert(walk(1,4127.5,867.3,10,4253.9,817.7,-7.1)),(assert(walk(1,4253.9,817.7,-7.1,4127.5,867.3,10)))}) do
	local below = false
	for i=2,#line do
		local a,b=line[i-1],line[i]
		if b.cls==4 then assert(math.abs(a.x-4155.868)>1,"fall through the covered pool") end
		if b.cls==2 and a.z<=-19.9 and b.z<=-19.9 and math.min(a.y,b.y)<898 and math.max(a.y,b.y)>906 then below=true end
	end
	assert(below,"swim under the wall")
end
"#,
	)
	.exec()
	.unwrap();
}
