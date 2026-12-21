//! Baked guide legs for written guide trees (`forge build`'s legs stage, `forge guide bake`): the
//! walk into each step of every leveling guide, routed on the hybrid backend and packed by
//! forge_nav::bake, written beside the guides as `legs.json` (schema 1: `grid`, the maps the legs
//! were routed on; `legs`, per guide id its leg ends' hash and one string per step) and
//! `legs-qa.txt` (the legs not baked, and why). The compiler puts a guide's legs into the race
//! parts (forge_guide::project::read_legs_text) while its leg ends still hash the same. A guide
//! both factions share (no `faction` header: Shen'dralas, Mount Hyjal) is walked once per faction,
//! each without the other faction's steps, and its entry is `{ sides: { Horde: { hash, steps },
//! Alliance: { hash, steps } } }`, each side going into its faction's race parts (#3360).
//!
//! A leg runs from the last located goal before a step to the step's first located goal, on one
//! continent (forge_guide::bake::step_targets), with each goal's spawn height when it has one.
//! Legs are routed once per faction and ends (a yard), however many trees and guides share them:
//! the starts of one faction share the same route after their start zones.

use forge_guide::js::V;
use forge_nav::bake::{Backend, Baked, Baker, Choke, End, Leg, Way, DETOUR, GROUND_YD};
use forge_nav::cost::Profile;
use forge_nav::grid::cls as nav_cls;
use forge_navmesh::cost::{attr, Profile as MeshProfile, Style as MeshStyle, ALL_MAPS};
use forge_navmesh::router::{LoadedContinent, MeshRouter, SearchOpts, SurfaceHit, SURFACE_INDOOR, SURFACE_WATER};
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

pub const LEGS_FILE: &str = "legs.json";
pub const QA_FILE: &str = "legs-qa.txt";

pub struct BakeIn<'a> {
	/// The written guide trees (each a pack folder: pack.json, forever/...).
	pub trees: &'a [PathBuf],
	/// data/forever the trees compile against.
	pub data: &'a Path,
	/// The walking grid (prepared: walk/ graphs and mixes).
	pub grid: &'a Path,
	/// Leffe's navigation maps (a Nav folder, or one holding Nav/); None: the grid alone.
	pub leffe: Option<&'a Path>,
	/// The cached Forever AreaTable.csv and data/forever/zones.json (the grid's zone pricing).
	pub area_table: &'a Path,
	pub zones: &'a Path,
	/// Polestar_Nav's Nav/Chokepoints.lua (the named passages a long way may take).
	pub chokepoints: &'a Path,
	pub threads: usize,
	pub log: &'a (dyn Fn(&str) + Sync),
}

/// Inputs for baking guide legs directly on a format-6 3D navmesh pack or `.pmsh` bundle.
pub struct NavmeshBakeIn<'a> {
	/// The written guide trees (each a pack folder: pack.json, forever/...).
	pub trees: &'a [PathBuf],
	/// data/forever the trees compile against.
	pub data: &'a Path,
	/// Format-6 `Polestar_Nav` pack directory (or parent holding `Polestar_Nav/`), or a `.pmsh` directory/file.
	pub navmesh: &'a Path,
	/// Fallback `Chokepoints.lua` when `navmesh` is a `.pmsh` bundle without `Nav/Chokepoints.lua`.
	pub chokepoints: Option<&'a Path>,
	/// Routing style (`Style::Balanced` by default).
	pub style: MeshStyle,
	pub threads: usize,
	pub log: &'a (dyn Fn(&str) + Sync),
}

/// What a bake did: per tree its legs.json and legs-qa.txt, and the totals.
pub struct BakeOut {
	pub files: Vec<PathBuf>,
	pub stats: Value,
}

/// One tree's bake, in memory: legs.json's `legs` (per guide id `{hash, steps}`, in the tree's guide
/// order) and legs-qa.txt's lines.
pub struct TreeLegs {
	pub dir: PathBuf,
	pub legs: Map<String, Value>,
	pub qa: String,
}

/// A bake in memory: the maps' identity (legs.json `grid`), per tree its legs, and the totals.
pub struct Routed {
	pub maps: String,
	pub trees: Vec<TreeLegs>,
	pub stats: Value,
}

/// A leveling guide (category Leveling or none): the guides a race part's legs are for.
fn leveling(g: &V) -> bool {
	let cat = g.get("category");
	cat.is_nullish() || cat.as_str() == Some("Leveling")
}

type LegKey = (&'static str, u32, i64, i64, i64, i64);

fn end_of(w: &forge_guide::bake::World) -> Option<End> {
	Some(End { c: w.c.as_num()? as u32, wx: w.wx, wy: w.wy, z: w.z })
}

/// The maps' identity a bake's strings are routed on (legs.json `grid`, the guides' `legsGrid`): our grid, Leffe's
/// maps and the lift layer spliced into them (its content hash).
pub fn maps_id(grid: &forge_nav::grid::Grid, leffe: Option<&Path>, lifts: Option<&str>) -> Result<String, String> {
	let mut s = format!("grid {}", forge_nav::walker::grid_id(grid));
	if let Some(p) = leffe {
		let dir = if p.join("Nav.xml").exists() { p.to_path_buf() } else { p.join("Nav") };
		let id = forge_nav::f4walks::F4Backend::pack_id(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
		s.push_str(&format!(", leffe {}", &id[..id.len().min(12)]));
		if let Some(l) = lifts {
			s.push_str(&format!(" lifts {}", &l[..l.len().min(12)]));
		}
	}
	Ok(s)
}

fn sha256_hex(bytes: &[u8]) -> String {
	Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn resolve_navmesh_pack_dir(navmesh: &Path) -> Option<PathBuf> {
	if navmesh.join("PACK.json").is_file() && navmesh.join("Nav").is_dir() {
		return Some(navmesh.to_path_buf());
	}
	let sub = navmesh.join("Polestar_Nav");
	if sub.join("PACK.json").is_file() && sub.join("Nav").is_dir() {
		return Some(sub);
	}
	None
}

fn sorted_pmsh_files(dir: &Path) -> Result<Vec<PathBuf>, String> {
	let mut files: Vec<PathBuf> =
		std::fs::read_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?.filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.is_file() && p.extension().is_some_and(|x| x == "pmsh")).collect();
	files.sort();
	Ok(files)
}

/// Maps identity for a format-6 3D navmesh pack or `.pmsh` directory (`"navmesh <12-hex sha256>"`).
pub fn navmesh_maps_id(navmesh: &Path) -> Result<String, String> {
	if let Some(pack_dir) = resolve_navmesh_pack_dir(navmesh) {
		let pj = pack_dir.join("PACK.json");
		let bytes = std::fs::read(&pj).map_err(|e| format!("{}: {e}", pj.display()))?;
		let doc: Value = serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", pj.display()))?;
		if doc["format"].as_u64() != Some(u64::from(forge_navmesh::cost::FORMAT_VERSION)) {
			return Err(format!("{}: expected format-6 navmesh PACK.json, got {}", pj.display(), doc["format"]));
		}
		let digest = sha256_hex(&bytes);
		return Ok(format!("navmesh {}", &digest[..12]));
	}
	if navmesh.is_file() && navmesh.extension().is_some_and(|x| x == "pmsh") {
		let bytes = std::fs::read(navmesh).map_err(|e| format!("{}: {e}", navmesh.display()))?;
		let digest = sha256_hex(&bytes);
		return Ok(format!("navmesh {}", &digest[..12]));
	}
	if navmesh.is_dir() {
		let pj = navmesh.join("PACK.json");
		if pj.is_file() {
			let bytes = std::fs::read(&pj).map_err(|e| format!("{}: {e}", pj.display()))?;
			let digest = sha256_hex(&bytes);
			return Ok(format!("navmesh {}", &digest[..12]));
		}
		let files = sorted_pmsh_files(navmesh)?;
		if files.is_empty() {
			return Err(format!("{}: no format-6 PACK.json or .pmsh files found", navmesh.display()));
		}
		let mut h = Sha256::new();
		for p in &files {
			let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
			let bytes = std::fs::read(p).map_err(|e| format!("{}: {e}", p.display()))?;
			h.update(name.as_bytes());
			h.update(b"\0");
			h.update(sha256_hex(&bytes).as_bytes());
			h.update(b"\n");
		}
		let digest: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
		return Ok(format!("navmesh {}", &digest[..12]));
	}
	Err(format!("{}: no such format-6 pack directory or .pmsh path", navmesh.display()))
}

fn load_chokes_opt(primary: Option<PathBuf>, fallback: Option<&Path>) -> Result<Vec<Choke>, String> {
	let chosen = primary.filter(|p| p.is_file()).or_else(|| fallback.filter(|p| p.is_file()).map(Path::to_path_buf));
	match chosen {
		Some(p) => Ok(forge_nav::bake::load_chokepoints(&std::fs::read_to_string(&p).map_err(|e| format!("{}: {e}", p.display()))?)),
		None => Ok(Vec::new()),
	}
}

/// Load a `MeshRouter`, chokepoints, and `"navmesh <12-hex>"` identity from a format-6 pack dir or `.pmsh` path.
pub fn load_navmesh_router(navmesh: &Path, fallback_chokepoints: Option<&Path>) -> Result<(MeshRouter, Vec<Choke>, String), String> {
	let maps = navmesh_maps_id(navmesh)?;
	let mut router = MeshRouter::new();
	if let Some(pack_dir) = resolve_navmesh_pack_dir(navmesh) {
		let pj = pack_dir.join("PACK.json");
		let doc: Value = serde_json::from_slice(&std::fs::read(&pj).map_err(|e| format!("{}: {e}", pj.display()))?).map_err(|e| format!("{}: {e}", pj.display()))?;
		let mut map_ids: Vec<u32> = doc["maps"].as_object().map(|m| m.keys().filter_map(|k| k.parse::<u32>().ok()).collect()).unwrap_or_default();
		if map_ids.is_empty() {
			map_ids = ALL_MAPS.into_iter().filter(|m| pack_dir.join(format!("Nav/Nav{m}.lua")).is_file()).collect();
		}
		map_ids.sort_unstable();
		if map_ids.is_empty() {
			return Err(format!("{}: no continent maps listed in PACK.json", pack_dir.display()));
		}
		for map_id in map_ids {
			router.load_lua_pack(&pack_dir, map_id)?;
		}
		let chokes = load_chokes_opt(Some(pack_dir.join("Nav/Chokepoints.lua")), fallback_chokepoints)?;
		return Ok((router, chokes, maps));
	}
	if navmesh.is_file() {
		router.load_pmsh(navmesh)?;
		let chokes = load_chokes_opt(None, fallback_chokepoints)?;
		return Ok((router, chokes, maps));
	}
	let files = sorted_pmsh_files(navmesh)?;
	for p in &files {
		router.load_pmsh(p)?;
	}
	let chokes_primary = [navmesh.join("Chokepoints.lua"), navmesh.join("Nav/Chokepoints.lua")].into_iter().find(|p| p.is_file());
	let chokes = load_chokes_opt(chokes_primary, fallback_chokepoints)?;
	Ok((router, chokes, maps))
}

const SEAM_DEDUP_Z: f64 = 0.25;

/// Deduplicated ascending vertical surface stack at `(x, y)` matching `Nav3D/Spatial.lua`.
fn dedup_surfaces(cont: &LoadedContinent, x: f64, y: f64) -> Vec<SurfaceHit> {
	let mut stack: Vec<SurfaceHit> = Vec::new();
	for hit in cont.surfaces_at(x, y) {
		if let Some(prev) = stack.last() {
			if (hit.z - prev.z).abs() < SEAM_DEDUP_Z && hit.flags == prev.flags {
				continue;
			}
		}
		stack.push(hit);
	}
	stack
}

/// Nearest surface in the deduplicated `SurfacesAt` vertical stack within `GROUND_YD`: `(floor_rank 0..N, SurfaceHit)`.
fn navmesh_surface(cont: &LoadedContinent, x: f64, y: f64, z: f64) -> Option<(u8, SurfaceHit)> {
	dedup_surfaces(cont, x, y)
		.into_iter()
		.enumerate()
		.filter(|(_, h)| (h.z - z).abs() <= GROUND_YD)
		.min_by(|(_, a), (_, b)| (a.z - z).abs().total_cmp(&(b.z - z).abs()))
		.map(|(idx, h)| (idx.min(255) as u8, h))
}

fn segment_class_navmesh(w0: &forge_navmesh::router::Waypoint, w1: &forge_navmesh::router::Waypoint, s0: Option<&SurfaceHit>, s1: Option<&SurfaceHit>) -> u8 {
	if w0.boarding && w1.cls == nav_cls::LIFT {
		return nav_cls::LIFT;
	}
	if matches!(w1.cls, nav_cls::JUMP | nav_cls::FALL | nav_cls::CLIMB | nav_cls::LIFT | nav_cls::SWIM) {
		return w1.cls;
	}
	let is_water = |h: &SurfaceHit| (h.flags & SURFACE_WATER) != 0 || attr::base_class(h.attr) == attr::WATER;
	let is_indoor = |h: &SurfaceHit| (h.flags & SURFACE_INDOOR) != 0 || attr::base_class(h.attr) == attr::INDOOR;
	let is_steep = |h: &SurfaceHit| attr::base_class(h.attr) == attr::STEEP;
	if w0.covered || w1.covered || s0.is_some_and(is_indoor) || s1.is_some_and(is_indoor) {
		nav_cls::INDOOR
	} else if s0.is_some_and(is_steep) || s1.is_some_and(is_steep) {
		nav_cls::STEEP
	} else if s0.is_some_and(is_water) && s1.is_some_and(is_water) {
		nav_cls::SWIM
	} else {
		nav_cls::WALK
	}
}

/// Route one leg on a 3D `MeshRouter` and pack it into a `Baked.lua` v2 string using `forge_nav::bake::encode`.
pub fn bake_navmesh_leg(router: &MeshRouter, chokes: &[Choke], a: &End, b: &End, faction: Option<&str>, style: MeshStyle) -> Baked {
	let Some(cont) = router.continents.get(&a.c) else {
		return Baked::Qa { reason: format!("navmesh: continent {} not loaded", a.c) };
	};
	let Some((_, start_pt)) = cont.snap_poly(a.wx, a.wy, a.z) else {
		return Baked::Qa { reason: "navmesh: start off mesh".into() };
	};
	let Some((_, goal_pt)) = cont.snap_poly(b.wx, b.wy, b.z) else {
		return Baked::Qa { reason: "navmesh: goal off mesh".into() };
	};
	let opts = SearchOpts { profile: MeshProfile::parse(faction), style, ..SearchOpts::default() };
	let Some(route) = cont.find_path(start_pt, goal_pt, &opts) else {
		return Baked::Qa { reason: "no way on navmesh".into() };
	};
	if route.points.len() < 2 {
		return Baked::Qa { reason: "navmesh: an empty way".into() };
	}
	let n = route.points.len();
	let pts: Vec<[f64; 3]> = route.points.iter().map(|p| [p.x, p.y, p.z]).collect();
	let surfs: Vec<Option<(u8, SurfaceHit)>> = route.points.iter().map(|p| navmesh_surface(cont, p.x, p.y, p.z)).collect();
	let mut cls = Vec::with_capacity(n - 1);
	let mut floor = Vec::with_capacity(n - 1);
	for i in 0..n - 1 {
		let s0 = surfs[i];
		let s1 = surfs[i + 1];
		cls.push(segment_class_navmesh(&route.points[i], &route.points[i + 1], s0.as_ref().map(|s| &s.1), s1.as_ref().map(|s| &s.1)));
		floor.push(s0.or(s1).map_or(0, |(rank, _)| rank));
	}
	let way = Way { pts, cls, floor };
	let yards = way.yards();
	let straight = ((b.wx - a.wx).powi(2) + (b.wy - a.wy).powi(2)).sqrt();
	let kept = forge_nav::bake::simplify(&way);
	let has_lift = kept.cls.contains(&nav_cls::LIFT);
	if yards > DETOUR * straight && !has_lift && !forge_nav::bake::passes_named(&kept.pts, a.c, chokes) {
		return Baked::Qa { reason: format!("detour {:.2}x straight on navmesh, no named passage", yards / straight.max(1e-9)) };
	}
	let last = kept.pts[kept.pts.len() - 1];
	let tail = ((b.wx - last[0]).powi(2) + (b.wy - last[1]).powi(2)).sqrt();
	let strip = forge_nav::bake::strip(&kept.pts, |x, y, z| navmesh_surface(cont, x, y, z).map(|(_, h)| h.z));
	let corners = kept.pts.len();
	let leg = Leg { pts: kept.pts, cls: kept.cls, floor: kept.floor, tail, strip };
	Baked::Leg { string: forge_nav::bake::encode(&leg), backend: Backend::Grid, yards, corners }
}

struct CollectedTree {
	dir: PathBuf,
	// id, then per side (None: the guide's own faction; Some(faction): a shared guide's side) its hash and (step, leg)
	guides: Vec<(String, Vec<(Option<&'static str>, String, Vec<(usize, LegKey)>)>)>,
}

fn collect_trees(trees_in: &[PathBuf], data_dir: &Path, only: Option<&[String]>, log: &(dyn Fn(&str) + Sync)) -> Result<(Vec<CollectedTree>, FxHashMap<LegKey, (End, End)>), String> {
	let mut ddiag = forge_guide::diag::Diagnostics::new();
	let data = forge_guide::project::load_project_data(data_dir, &mut ddiag)?;
	let mut trees = Vec::new();
	let mut legs: FxHashMap<LegKey, (End, End)> = FxHashMap::default();
	for dir in trees_in {
		let (manifest, _) = forge_guide::manifest::read_manifest(dir, true);
		let manifest = manifest.ok_or_else(|| format!("{}: no pack.json", dir.display()))?;
		let project = forge_guide::project::compile_project(dir, &manifest, &data, forge_guide::diag::Diagnostics::new(), false, None);
		let mut guides = Vec::new();
		for g in project.guides.iter().filter(|g| leveling(g) && only.is_none_or(|o| o.contains(&g.get("id").to_js_string()))) {
			// A guide both factions share (no `faction`: Shen'dralas, Mount Hyjal) is walked once per faction (#3360).
			let factions = forge_guide::bake::leg_factions(g);
			let shared = factions.len() > 1;
			let mut sides = Vec::new();
			for faction in factions {
				let side = shared.then_some(faction);
				let mut steps = Vec::new();
				for (s, from, to) in forge_guide::bake::step_targets_for(g, &data.map_frames, side) {
					let (Some(a), Some(b)) = (end_of(&from), end_of(&to)) else { continue };
					let key = (faction, a.c, a.wx.round() as i64, a.wy.round() as i64, b.wx.round() as i64, b.wy.round() as i64);
					legs.entry(key).or_insert((a, b));
					steps.push((s, key));
				}
				sides.push((side, forge_guide::bake::guide_hash_for(g, &data.map_frames, side), steps));
			}
			guides.push((g.get("id").to_js_string(), sides));
		}
		let count: usize = guides.iter().flat_map(|g| &g.1).map(|s| s.2.len()).sum();
		log(&format!("  legs: {}: {} leveling guides, {count} legs", dir.display(), guides.len()));
		trees.push(CollectedTree { dir: dir.clone(), guides });
	}
	Ok((trees, legs))
}

fn assemble_trees(trees: &[CollectedTree], baked: &FxHashMap<LegKey, Baked>) -> Vec<TreeLegs> {
	let mut out = Vec::new();
	for t in trees {
		let mut doc = Map::new();
		let mut qa = String::new();
		for (id, sides) in &t.guides {
			let mut by_side = Map::new();
			let mut own = None;
			for (side, hash, steps) in sides {
				let mut st = Map::new();
				for (s, k) in steps {
					match &baked[k] {
						Baked::Leg { string, .. } => {
							st.insert(s.to_string(), json!(string));
						}
						Baked::Qa { reason } => {
							let who = side.map(|f| format!(" ({f})")).unwrap_or_default();
							qa.push_str(&format!("{id}{who}\tstep {s}\t{}:{},{}>{},{}\t{reason}\n", k.1, k.2, k.3, k.4, k.5))
						}
					}
				}
				let entry = json!({ "hash": hash, "steps": st });
				match side {
					Some(f) => {
						by_side.insert(f.to_string(), entry);
					}
					None => own = Some(entry),
				}
			}
			let entry = own.unwrap_or_else(|| {
				let mut m = Map::new();
				m.insert(forge_guide::bake::SIDES.to_string(), Value::Object(by_side));
				Value::Object(m)
			});
			doc.insert(id.clone(), entry);
		}
		out.push(TreeLegs { dir: t.dir.clone(), legs: doc, qa });
	}
	out
}

fn write_routed(r: Routed) -> Result<BakeOut, String> {
	let mut files = Vec::new();
	for t in r.trees {
		let legs_file = t.dir.join(LEGS_FILE);
		let text = serde_json::to_string_pretty(&json!({ "schema": 1, "grid": r.maps, "legs": t.legs })).map_err(|e| e.to_string())?;
		std::fs::write(&legs_file, format!("{text}\n")).map_err(|e| format!("{}: {e}", legs_file.display()))?;
		let qa_file = t.dir.join(QA_FILE);
		std::fs::write(&qa_file, t.qa).map_err(|e| format!("{}: {e}", qa_file.display()))?;
		files.push(legs_file);
		files.push(qa_file);
	}
	Ok(BakeOut { files, stats: r.stats })
}

pub fn bake_trees(i: &BakeIn) -> Result<BakeOut, String> {
	write_routed(route_trees(i, None)?)
}

/// Route and write `legs.json` / `legs-qa.txt` for every tree using a format-6 3D navmesh pack or `.pmsh` dir.
pub fn bake_trees_navmesh(i: &NavmeshBakeIn) -> Result<BakeOut, String> {
	write_routed(route_trees_navmesh(i, None)?)
}

/// The legs of every tree's leveling guides (`only`: of those guides alone), routed on a 3D navmesh, in memory.
pub fn route_trees_navmesh(i: &NavmeshBakeIn, only: Option<&[String]>) -> Result<Routed, String> {
	let t0 = std::time::Instant::now();
	let (trees, legs) = collect_trees(i.trees, i.data, only, i.log)?;
	let (router, chokes, maps) = load_navmesh_router(i.navmesh, i.chokepoints)?;
	let mut todo: Vec<(LegKey, End, End)> = legs.into_iter().map(|(k, (a, b))| (k, a, b)).collect();
	todo.sort_by(|x, y| x.0.partial_cmp(&y.0).unwrap());
	let n = todo.len();
	(i.log)(&format!("  legs: {n} distinct legs to route on {maps}"));
	let done = AtomicUsize::new(0);
	let pool = rayon::ThreadPoolBuilder::new().num_threads(i.threads.max(1)).build().map_err(|e| e.to_string())?;
	let baked: FxHashMap<LegKey, Baked> = pool.install(|| {
		todo.par_iter()
			.map(|(k, a, b)| {
				let r = bake_navmesh_leg(&router, &chokes, a, b, Some(k.0), i.style);
				let d = done.fetch_add(1, Ordering::Relaxed) + 1;
				if d.is_multiple_of(500) {
					(i.log)(&format!("  legs: {d}/{n} routed, {:.0} s", t0.elapsed().as_secs_f64()));
				}
				(*k, r)
			})
			.collect()
	});
	let (mut by_navmesh, mut qa_n, mut bytes, mut corners) = (0usize, 0usize, 0usize, 0usize);
	for b in baked.values() {
		match b {
			Baked::Leg { string, corners: c, .. } => {
				by_navmesh += 1;
				bytes += string.len();
				corners += c;
			}
			Baked::Qa { .. } => qa_n += 1,
		}
	}
	let out = assemble_trees(&trees, &baked);
	let stats = json!({
		"maps": maps, "distinct": n, "navmesh": by_navmesh, "qa": qa_n,
		"bytes": bytes, "corners": corners, "seconds": t0.elapsed().as_secs_f64(),
	});
	Ok(Routed { maps, trees: out, stats })
}

/// The legs of every tree's leveling guides (`only`: of those guides alone), routed, in memory.
pub fn route_trees(i: &BakeIn, only: Option<&[String]>) -> Result<Routed, String> {
	let t0 = std::time::Instant::now();
	let (trees, legs) = collect_trees(i.trees, i.data, only, i.log)?;
	// The maps.
	let grid = Arc::new(forge_nav::grid::Grid::open(i.grid, 640)?);
	let f4 = match i.leffe {
		Some(p) => {
			let dir = if p.join("Nav.xml").exists() { p.to_path_buf() } else { p.join("Nav") };
			Some(forge_nav::f4::F4::open(&dir, crate::LEFFE_CACHE_MB)?)
		}
		None => None,
	};
	let maps = maps_id(&grid, i.leffe, f4.as_ref().and_then(|f| f.lift_layer()))?;
	let pricing: FxHashMap<&'static str, Profile> =
		["Horde", "Alliance"].into_iter().map(|f| forge_nav::stage::pricing(&grid, f, i.area_table, i.zones, Vec::new()).map(|p| (f, p.profile(&[])))).collect::<Result<_, _>>()?;
	let zones_tag = forge_nav::stage::pricing(&grid, "Horde", i.area_table, i.zones, Vec::new())?.zones.tag.clone();
	let walker = forge_nav::walker::Walker::new(grid.clone());
	let chokes = forge_nav::bake::load_chokepoints(&std::fs::read_to_string(i.chokepoints).map_err(|e| format!("{}: {e}", i.chokepoints.display()))?);
	let baker = Baker { walker: &walker, zones_tag, f4: f4.as_ref(), chokes };
	// Route every distinct leg.
	let mut todo: Vec<(LegKey, End, End)> = legs.into_iter().map(|(k, (a, b))| (k, a, b)).collect();
	todo.sort_by(|x, y| x.0.partial_cmp(&y.0).unwrap());
	let n = todo.len();
	(i.log)(&format!("  legs: {n} distinct legs to route on {maps}"));
	let done = AtomicUsize::new(0);
	let pool = rayon::ThreadPoolBuilder::new().num_threads(i.threads.max(1)).build().map_err(|e| e.to_string())?;
	let baked: FxHashMap<LegKey, Baked> = pool.install(|| {
		todo.par_iter()
			.map(|(k, a, b)| {
				let r = baker.bake(a, b, Some(k.0), &pricing[k.0]);
				let d = done.fetch_add(1, Ordering::Relaxed) + 1;
				if d.is_multiple_of(500) {
					(i.log)(&format!("  legs: {d}/{n} routed, {:.0} s", t0.elapsed().as_secs_f64()));
				}
				r.map(|r| (*k, r))
			})
			.collect::<Result<_, String>>()
	})?;
	// Per tree: its legs and the QA list.
	let (mut by_leffe, mut by_grid, mut qa_n, mut bytes, mut corners) = (0usize, 0usize, 0usize, 0usize, 0usize);
	for b in baked.values() {
		match b {
			Baked::Leg { string, backend, corners: c, .. } => {
				match backend {
					Backend::Leffe => by_leffe += 1,
					Backend::Grid => by_grid += 1,
				}
				bytes += string.len();
				corners += c;
			}
			Baked::Qa { .. } => qa_n += 1,
		}
	}
	let out = assemble_trees(&trees, &baked);
	let stats = json!({
		"maps": maps, "distinct": n, "leffe": by_leffe, "grid": by_grid, "qa": qa_n,
		"bytes": bytes, "corners": corners, "seconds": t0.elapsed().as_secs_f64(),
	});
	Ok(Routed { maps, trees: out, stats })
}

#[cfg(test)]
mod tests {
	use super::*;
	use forge_navmesh::codec::{canonicalize_tile_bfs, encode_chunk_blob, encode_tile_vxl2};
	use forge_navmesh::cost::{chunk_of_tile, move_type, offmesh_flags, wrng_area, VOXEL};
	use forge_navmesh::emit::PmshContinent;
	use forge_navmesh::macro_graph::MacroGraph;
	use forge_navmesh::offmesh::{encode_offmesh, OffMeshLink};
	use forge_navmesh::wrng::{RawPoly, RawTile, VoxelVert};
	use std::collections::BTreeMap;

	/// Build a synthetic single-tile 3D navmesh with two stacked floors (ground floor ramp + indoor upper deck)
	/// linked by an off-mesh lift, and verify `bake_navmesh_leg` encodes into a valid `Baked.lua` v2 string
	/// that decodes identically in both Rust (`forge_nav::bake::decode`) and Lua 5.1 (`addon/Polestar/Nav/Baked.lua`).
	#[test]
	fn navmesh_3d_leg_encodes_to_baked_v2_and_decodes_identically_in_rust_and_lua() {
		// World coords inside tile (0, 0) with orig_wx = 0, orig_wy = 0:
		// wx = gz * VOXEL, wy = gx * VOXEL, wz = z_base + gy * VOXEL.
		// In WoW (wx, wy), CCW quad from (gz_lo, gx_lo) -> (gz_hi, gx_lo) -> (gz_hi, gx_hi) -> (gz_lo, gx_hi):
		// cross2d((0,0), (dx,0), (dx,dy)) = dx * dy > 0.
		let mut tile = RawTile {
			tx: 0,
			ty: 0,
			detour_tile_idx: 0,
			z_base: 10.0,
			walkable_climb: 1.0,
			verts: vec![
				// Ground floor (floor rank 0): sloped ramp rising from gy=0 (z=10) at gz=10 to gy=15 (z=14) at gz=100.
				VoxelVert { gx: 10, gz: 10, gy: 0 },   // 0
				VoxelVert { gx: 10, gz: 100, gy: 15 }, // 1
				VoxelVert { gx: 60, gz: 100, gy: 15 }, // 2
				VoxelVert { gx: 60, gz: 10, gy: 0 },   // 3
				// Upper indoor deck directly above ground floor (floor rank 1): gy=90 (z=34), gz=60..140, gx=10..60.
				VoxelVert { gx: 10, gz: 60, gy: 90 },  // 4
				VoxelVert { gx: 10, gz: 140, gy: 90 }, // 5
				VoxelVert { gx: 60, gz: 140, gy: 90 }, // 6
				VoxelVert { gx: 60, gz: 60, gy: 90 },  // 7
			],
			polys: vec![
				RawPoly { raw_idx: 0, verts: vec![0, 1, 2, 3], area: wrng_area::BODEN, attr: attr::NORMAL, wmo_area: 0, ext_links: vec![] },
				RawPoly { raw_idx: 1, verts: vec![4, 5, 6, 7], area: wrng_area::BODEN, attr: attr::INDOOR | attr::COVERED_ROOF, wmo_area: 0, ext_links: vec![] },
			],
			has_offmesh: false,
		};
		canonicalize_tile_bfs(&mut tile);
		let ground_p1 = (tile.polys.iter().position(|p| p.raw_idx == 0).unwrap() + 1) as u16;
		let upper_p1 = (tile.polys.iter().position(|p| p.raw_idx == 1).unwrap() + 1) as u16;

		let enc_tile = encode_tile_vxl2(&tile, &[]).expect("encode_tile_vxl2");
		let (ck, li) = chunk_of_tile(0, 0);
		let chunk_blob = encode_chunk_blob(vec![(li, enc_tile)]).expect("encode_chunk_blob");

		// Off-mesh lift connecting ground poly at (gz=80, gx=35, z≈13.11) to upper indoor deck at (gz=80, gx=35, z=34.0).
		let lift_x = 80.0 * VOXEL;
		let lift_y = 35.0 * VOXEL;
		let lift_z0 = 10.0 + (70.0 / 90.0) * 15.0 * VOXEL;
		let lift_z1 = 10.0 + 90.0 * VOXEL;
		let offmesh_raw = encode_offmesh(&[OffMeshLink {
			from_tx: 0,
			from_ty: 0,
			from_poly: ground_p1,
			to_tx: 0,
			to_ty: 0,
			to_poly: upper_p1,
			sx: lift_x as f32,
			sy: lift_y as f32,
			sz: lift_z0 as f32,
			ex: lift_x as f32,
			ey: lift_y as f32,
			ez: lift_z1 as f32,
			move_type: move_type::LIFT,
			flags: offmesh_flags::BIDIR,
			extra_cost_half_yd: 20,
			chokepoint_idx: 1,
		}]);

		let macro_raw =
			MacroGraph { n_landmarks: 0, n_styles: 4, macro_span: 10, nodes: vec![], m_edges: vec![], n_edges: 0, rev_off: vec![0], rev_edges: vec![], cell_dir: vec![], m_alt: vec![] }.encode();

		let mut chunks = BTreeMap::new();
		chunks.insert(ck, chunk_blob);
		let pmsh = PmshContinent {
			map_id: 2991,
			orig_wx: 0.0,
			orig_wy: 0.0,
			cx0: 0,
			cy0: 0,
			nx: 1,
			ny: 1,
			chunks,
			offmesh_raw,
			macro_raw,
			hazards_raw: vec![],
			macro_hazards_raw: vec![],
			floor_priors_raw: vec![],
			zone_grid: BTreeMap::new(),
			hubs: vec![],
			area_names: BTreeMap::new(),
		};
		let mut router = MeshRouter::new();
		router.continents.insert(2991, MeshRouter::from_pmsh(pmsh).expect("from_pmsh"));

		let start = End { c: 2991, wx: 20.0 * VOXEL, wy: 35.0 * VOXEL, z: Some(10.5) };
		let goal = End { c: 2991, wx: 130.0 * VOXEL, wy: 35.0 * VOXEL, z: Some(34.0) };
		let baked = bake_navmesh_leg(&router, &[], &start, &goal, Some("Alliance"), MeshStyle::Balanced);
		let Baked::Leg { string, corners, .. } = baked else {
			panic!("expected Baked::Leg, got {baked:?}");
		};
		assert!(corners >= 4, "walk + lift + indoor walk has >= 4 corners, got {corners}");

		// Rust v2 decode check.
		let decoded = forge_nav::bake::decode(&string).expect("forge_nav::bake::decode");
		assert_eq!(decoded.pts.len(), corners);
		assert_eq!(decoded.cls.len(), corners - 1);
		assert_eq!(decoded.floor.len(), corners - 1);
		assert_eq!(decoded.cls[0], nav_cls::WALK, "ground ramp segment is WALK");
		assert!(decoded.cls.contains(&nav_cls::LIFT), "lift segment preserved: {:?}", decoded.cls);
		assert_eq!(*decoded.cls.last().unwrap(), nav_cls::INDOOR, "upper deck segment is INDOOR");
		assert_eq!(decoded.floor[0], 0, "ground ramp has floor rank 0");
		assert_eq!(*decoded.floor.last().unwrap(), 1, "stacked upper deck directly over ground has floor rank 1: {:?}", decoded.floor);
		assert!(!decoded.strip.is_empty(), "2-yd 3D surface strip is populated");
		// First strip height is on the ground ramp (~10.44 yd), last is on the upper indoor deck (34.0 yd).
		assert!((decoded.strip[0] - 10.5).abs() <= 0.5, "strip start height {}", decoded.strip[0]);
		assert!((*decoded.strip.last().unwrap() - 34.0).abs() <= 0.5, "strip end height {}", decoded.strip.last().unwrap());
		// Re-encoding the decoded leg yields the exact same wire string.
		assert_eq!(forge_nav::bake::encode(&decoded), string);

		// Verify real Lua 5.1 addon/Polestar/Nav/Baked.lua decodes the exact same leg identically!
		let repo = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().parent().unwrap().parent().unwrap();
		let baked_lua = std::fs::read_to_string(repo.join("addon/Polestar/Nav/Baked.lua")).expect("read Baked.lua");
		let lua = mlua::Lua::new();
		let ns = lua.create_table().unwrap();
		let nav_tbl = lua.create_table().unwrap();
		let engine_tbl = lua.create_table().unwrap();
		let compat_tbl = lua.create_table().unwrap();
		let guide = lua.create_table().unwrap();
		let legs_tbl = lua.create_table().unwrap();
		legs_tbl.set(1, string.as_str()).unwrap();
		guide.set("id", "test-navmesh-bake").unwrap();
		guide.set("legs", legs_tbl).unwrap();
		engine_tbl.set("GetGuide", lua.create_function(move |_, ()| Ok(guide.clone())).unwrap()).unwrap();
		engine_tbl
			.set(
				"GetStepView",
				lua.create_function(|lua, ()| {
					let view = lua.create_table()?;
					let goals = lua.create_table()?;
					let g = lua.create_table()?;
					g.set("map", 2991)?;
					g.set("x", 50.0)?;
					g.set("y", 50.0)?;
					goals.set(1, g)?;
					view.set("goals", goals)?;
					Ok(view)
				})
				.unwrap(),
			)
			.unwrap();
		compat_tbl.set("MapToWorld", lua.create_function(|_, ()| Ok(2991u32)).unwrap()).unwrap();
		ns.set("Nav", nav_tbl.clone()).unwrap();
		ns.set("Engine", engine_tbl).unwrap();
		ns.set("Compat", compat_tbl).unwrap();
		lua.load(&baked_lua).set_name("Baked.lua").call::<()>(("Polestar", ns.clone())).expect("load Baked.lua");
		let baked_fn: mlua::Function = nav_tbl.get("BakedLeg").unwrap();
		let lua_leg: mlua::Table = baked_fn.call(1).expect("Nav.BakedLeg(1)");
		let ln: usize = lua_leg.get("n").unwrap();
		let lm: usize = lua_leg.get("m").unwrap();
		assert_eq!(ln, decoded.pts.len());
		assert_eq!(lm, decoded.strip.len());
		let xs: mlua::Table = lua_leg.get("xs").unwrap();
		let ys: mlua::Table = lua_leg.get("ys").unwrap();
		let zs: mlua::Table = lua_leg.get("zs").unwrap();
		let lcls: mlua::Table = lua_leg.get("cls").unwrap();
		let lfloor: mlua::Table = lua_leg.get("floor").unwrap();
		let lstrip: mlua::Table = lua_leg.get("strip").unwrap();
		for i in 0..ln {
			assert_eq!(xs.get::<f64>(i + 1).unwrap(), decoded.pts[i][0]);
			assert_eq!(ys.get::<f64>(i + 1).unwrap(), decoded.pts[i][1]);
			assert_eq!(zs.get::<f64>(i + 1).unwrap(), decoded.pts[i][2]);
		}
		for i in 0..ln - 1 {
			assert_eq!(lcls.get::<u8>(i + 1).unwrap(), decoded.cls[i]);
			assert_eq!(lfloor.get::<u8>(i + 1).unwrap(), decoded.floor[i]);
		}
		for i in 0..lm {
			assert_eq!(lstrip.get::<f64>(i + 1).unwrap(), decoded.strip[i]);
		}
	}

	#[test]
	fn navmesh_maps_id_hashes_format6_pack_json() {
		let tmp = std::env::temp_dir().join(format!("forge-bake-navmesh-id-{}", std::process::id()));
		let _ = std::fs::remove_dir_all(&tmp);
		let pack = tmp.join("Polestar_Nav");
		std::fs::create_dir_all(pack.join("Nav")).unwrap();
		let body = b"{\"format\":6,\"maps\":{\"2991\":{}}}\n";
		std::fs::write(pack.join("PACK.json"), body).unwrap();
		let want = format!("navmesh {}", &sha256_hex(body)[..12]);
		assert_eq!(navmesh_maps_id(&pack).unwrap(), want);
		assert_eq!(navmesh_maps_id(&tmp).unwrap(), want);
		let _ = std::fs::remove_dir_all(&tmp);
	}
}
