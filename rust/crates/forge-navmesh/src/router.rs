//! Shared Rust 3D Navmesh Router (`MeshRouter`) reading the exact `VXL2+` / `.pmsh` wire format.
//!
//! Mirrors the in-game Lua 5.1 engine (`Nav3D/`):
//! - `Spatial`: `8x8` Flat CSR micro-grid `surfaces_at`, CCW point-in-poly + fan-triangle Z, 3D `snap_poly`
//! - `LocalAStar`: Tier-1 Line-Projected Entry-Point A* with full `Costs`, `swimFactor`, `waterWalking`,
//!   shore transition penalty, `danger`, `BEREICH_HANG` directional slope, `desireTier`, `hazards`, off-mesh links
//! - `MacroGraph`: Tier-2 Pareto HPA* + Style-Tight Directed ALT (Top-4 active landmarks) + O(1) reverse `find_many`
//! - `Funnel`: Off-mesh segmentation, WoW CCW portal winding (`R = vA, L = vB`), clearance-inset SSFA
//!   (`min(0.85, 0.30 * W)`), 6-iter Golden-Section 1D Snell refraction, crest/ramp Z preservation.
//!
//! Portions of the Simple Stupid Funnel Algorithm adapt the public zlib-licensed
//! Recast & Detour algorithm (Copyright (c) 2009-2010 Mikko Mononen).

use crate::codec::{border_edges_clip_slab, decode_chunk_blob, unescape_lua_literal, unzlib, DecodedTile};
use crate::cost::{
	area_code, attr, chunk_of_tile, chunk_xy, cross2d, macro_cell_of_tile_span, macro_node_flags, move_type, offmesh_flags, poly_mult, tile_key, tile_xy, voxel_to_world, world_to_tile, Profile,
	Style, ADT_SIDE, DEFAULT_SWIM_FACTOR, FALL_COMFORT, FALL_COMFORT_CAP, FALL_COMFORT_FREE, FALL_DMG_YARDS, HANG_UPHILL_MULT, HANG_UPHILL_TAN, SAFE_FALL, TILE_SIDE,
};
use crate::emit::{read_pmsh, PmshContinent};
use crate::macro_graph::{decode_macro_edge, MacroGraph};
use crate::offmesh::{decode_offmesh, OffMeshLink};
use crate::wrng::{border_edge_side, opposite_side, side_delta};
use forge_nav::pack::Hub;
use rustc_hash::{FxHashMap, FxHashSet};
use std::cmp::Ordering;
use std::collections::{BTreeMap, BinaryHeap};
use std::path::Path;

const INV_PHI: f64 = 0.618_033_988_749_894_9;
const LOCAL_DIRECT_MAX_YD: f64 = 1300.0;
const LOCAL_ESCALATE_EXP: usize = 12_000;
const WALL_INSET_MAX_YD: f64 = 0.85;
const WALL_INSET_FRAC: f64 = 0.30;
const MAX_OUTDOOR_SPAN_YD: f64 = 40.0;

pub const SURFACE_WATER: u8 = 1;
pub const SURFACE_INDOOR: u8 = 2;

/// Unique 3D polygon reference: `(tile_key, 1-based poly index)`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct PolyRef {
	pub tile_key: u32,
	pub poly1: u16,
}

/// Decoded floor prior record (`12 B`, sorted by `(tile_key, cell8)`).
#[derive(Clone, Copy, Debug)]
pub struct FloorPriorRec {
	pub tile_key: u32,
	pub cell8: u8,
	pub indoors: bool,
	pub prob: u8,
	pub wmo_id: u16,
	pub z_primary: f64,
	pub z_secondary: f64,
}

/// Decoded hazard disk (`10 B`).
#[derive(Clone, Copy, Debug)]
pub struct HazardDisk {
	pub wx: f64,
	pub wy: f64,
	pub wz: f64,
	pub radius: f64,
	pub max_level: u8,
	pub severity: u8,
	pub elite: bool,
	pub road_ambient: bool,
}

/// One surface sample returned by `surfaces_at`.
#[derive(Clone, Copy, Debug)]
pub struct SurfaceHit {
	pub z: f64,
	pub flags: u8,
	pub wmo_area: u32,
	pub attr: u8,
	pub poly_ref: PolyRef,
}

/// Search options matching `Path.Find` / `FindMany` `opts`.
#[derive(Clone, Debug)]
pub struct SearchOpts {
	pub profile: Profile,
	pub style: Style,
	pub swim_factor: f64,
	pub water_walking: bool,
	pub home_hub: bool,
	pub walk_level: Option<u8>,
	pub danger: FxHashMap<u16, f64>,
	pub allow_crowd_drops: bool,
	pub walk_only: bool,
	pub no_lifts: bool,
	pub direct: bool,
}

impl Default for SearchOpts {
	fn default() -> Self {
		Self {
			profile: Profile::Neutral,
			style: Style::Balanced,
			swim_factor: DEFAULT_SWIM_FACTOR,
			water_walking: false,
			home_hub: false,
			walk_level: None,
			danger: FxHashMap::default(),
			allow_crowd_drops: true,
			walk_only: false,
			no_lifts: false,
			direct: false,
		}
	}
}

/// One output 3D route waypoint matching `Path.Find` `points[i]`.
#[derive(Clone, Debug)]
pub struct Waypoint {
	pub map: u32,
	pub x: f64,
	pub y: f64,
	pub z: f64,
	pub covered: bool,
	pub boarding: bool,
	pub chokepoint_idx: u16,
	pub cls: u8,
}

/// Full route result returned by `MeshRouter::find_path`.
#[derive(Clone, Debug)]
pub struct RouteResult {
	pub points: Vec<Waypoint>,
	pub cost: f64,
	pub yards: f64,
	pub wet_yards: f64,
	pub expansions: usize,
	pub hubs_crossed: Vec<String>,
	pub used_macro: bool,
}

/// Decoded resident tile with `8x8` Flat CSR spatial sub-grid.
pub struct RuntimeTile {
	pub tile: DecodedTile,
	pub verts_world: Vec<[f64; 3]>,
	pub poly_centroids: Vec<[f64; 3]>,
	/// `8x8` CSR micro-grid (`65` offsets, `6.67 yd` cells, polygons sorted ascending by centroid Z).
	pub sg_off: [u32; 65],
	pub sg_polys: Vec<u16>, // 0-based poly indices
	/// Border edges per cardinal side `0..4` (`side / 2`): `(poly0, edge, lo, hi, z0, z1, asc)`.
	pub borders: [Vec<(u16, u8, u8, u8, f64, f64, bool)>; 4],
	/// Precomputed wall-hugging flag matching `LocalAStar.lua::isWallHuggingPoly` (touches a solid
	/// unlinked non-border wall edge AND has at least one internal linked neighbor).
	pub poly_wall_hugging: Vec<bool>,
}

impl RuntimeTile {
	fn build(tile: DecodedTile, orig_wx: f64, orig_wy: f64) -> Self {
		let tx = tile.tx as i32;
		let ty = tile.ty as i32;
		let verts_world: Vec<[f64; 3]> = tile.verts.iter().map(|v| voxel_to_world(orig_wx, orig_wy, tx, ty, tile.z_base, v.gx, v.gz, v.gy)).collect();

		let np = tile.polys.len();
		let mut poly_centroids = Vec::with_capacity(np);
		let mut poly_wall_hugging = Vec::with_capacity(np);
		let mut buckets: [Vec<(f64, u16)>; 64] = std::array::from_fn(|_| Vec::new());
		let mut borders: [Vec<(u16, u8, u8, u8, f64, f64, bool)>; 4] = Default::default();

		for (pi, p) in tile.polys.iter().enumerate() {
			let n = p.verts.len();
			let mut sx = 0.0;
			let mut sy = 0.0;
			let mut sz = 0.0;
			let mut min_gx = 200u8;
			let mut max_gx = 0u8;
			let mut min_gz = 200u8;
			let mut max_gz = 0u8;
			let mut has_wall = false;
			let mut has_internal = false;
			for e in 0..n {
				let vi = p.verts[e] as usize;
				let w = verts_world[vi];
				sx += w[0];
				sy += w[1];
				sz += w[2];
				let vv = tile.verts[vi];
				min_gx = min_gx.min(vv.gx);
				max_gx = max_gx.max(vv.gx);
				min_gz = min_gz.min(vv.gz);
				max_gz = max_gz.max(vv.gz);

				if p.nbrs[e] != 0 {
					has_internal = true;
				} else {
					let vb_i = p.verts[(e + 1) % n] as usize;
					if let Some((side, lo, hi)) = border_edge_side(vv, tile.verts[vb_i]) {
						let asc = if side == 0 || side == 4 { vv.gz <= tile.verts[vb_i].gz } else { vv.gx <= tile.verts[vb_i].gx };
						borders[(side >> 1) as usize].push((pi as u16, e as u8, lo, hi, w[2], verts_world[vb_i][2], asc));
					} else {
						has_wall = true;
					}
				}
			}
			poly_wall_hugging.push(has_wall && has_internal);
			let c = [sx / n as f64, sy / n as f64, sz / n as f64];
			poly_centroids.push(c);

			let c0x = ((min_gx as usize) * 8 / 201).min(7);
			let c1x = ((max_gx as usize) * 8 / 201).min(7);
			let c0z = ((min_gz as usize) * 8 / 201).min(7);
			let c1z = ((max_gz as usize) * 8 / 201).min(7);
			for cx in c0x..=c1x {
				for cz in c0z..=c1z {
					buckets[cx * 8 + cz].push((c[2], pi as u16));
				}
			}
		}

		let mut sg_off = [0u32; 65];
		let mut sg_polys = Vec::new();
		for cell in 0..64 {
			buckets[cell].sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
			sg_off[cell] = sg_polys.len() as u32;
			sg_polys.extend(buckets[cell].iter().map(|&(_, pi)| pi));
		}
		sg_off[64] = sg_polys.len() as u32;

		Self { tile, verts_world, poly_centroids, sg_off, sg_polys, borders, poly_wall_hugging }
	}

	/// Exact CCW point-in-polygon + fan-triangle barycentric Z interpolation.
	pub fn poly_contains_and_z(&self, pi: usize, wx: f64, wy: f64) -> Option<f64> {
		let p = &self.tile.polys[pi];
		let n = p.verts.len();
		// CCW interior test: every directed edge v_i -> v_{i+1} has cross2d >= -1e-4.
		for i in 0..n {
			let a = self.verts_world[p.verts[i] as usize];
			let b = self.verts_world[p.verts[(i + 1) % n] as usize];
			if cross2d(a[0], a[1], b[0], b[1], wx, wy) < -1e-3 {
				return None;
			}
		}
		// Fan triangulation from vertex 0: interpolate exact plane Z on containing triangle.
		let v0 = self.verts_world[p.verts[0] as usize];
		for k in 1..n - 1 {
			let v1 = self.verts_world[p.verts[k] as usize];
			let v2 = self.verts_world[p.verts[k + 1] as usize];
			let area = cross2d(v0[0], v0[1], v1[0], v1[1], v2[0], v2[1]);
			if area.abs() < 1e-8 {
				continue;
			}
			let w0 = cross2d(v1[0], v1[1], v2[0], v2[1], wx, wy) / area;
			let w1 = cross2d(v2[0], v2[1], v0[0], v0[1], wx, wy) / area;
			let w2 = 1.0 - w0 - w1;
			if w0 >= -1e-3 && w1 >= -1e-3 && w2 >= -1e-3 {
				return Some(w0 * v0[2] + w1 * v1[2] + w2 * v2[2]);
			}
		}
		Some(self.poly_centroids[pi][2])
	}

	/// Closest 3D point on convex polygon `pi` (interior or boundary edges), returning `(pt, d2_xy)`.
	pub fn closest_point_on_poly(&self, pi: usize, wx: f64, wy: f64) -> ([f64; 3], f64) {
		if let Some(z) = self.poly_contains_and_z(pi, wx, wy) {
			return ([wx, wy, z], 0.0);
		}
		let p = &self.tile.polys[pi];
		let n = p.verts.len();
		let mut best_d2 = f64::INFINITY;
		let mut best_pt = self.verts_world[p.verts[0] as usize];
		let mut a = self.verts_world[p.verts[n - 1] as usize];
		for i in 0..n {
			let b = self.verts_world[p.verts[i] as usize];
			let ex = b[0] - a[0];
			let ey = b[1] - a[1];
			let l2 = ex * ex + ey * ey;
			let t = if l2 > 1e-12 { (((wx - a[0]) * ex + (wy - a[1]) * ey) / l2).clamp(0.0, 1.0) } else { 0.0 };
			let px = a[0] + ex * t;
			let py = a[1] + ey * t;
			let d2 = (wx - px).powi(2) + (wy - py).powi(2);
			if d2 < best_d2 {
				best_d2 = d2;
				best_pt = [px, py, a[2] + (b[2] - a[2]) * t];
			}
			a = b;
		}
		(best_pt, best_d2)
	}
}

/// Loaded continent inside `MeshRouter`.
pub struct LoadedContinent {
	cuts: Vec<forge_nav::pack::cuts::Cut>,
	pub map_id: u32,
	pub orig_wx: f64,
	pub orig_wy: f64,
	pub cx0: i32,
	pub cy0: i32,
	pub nx: usize,
	pub ny: usize,
	pub tiles: FxHashMap<u32, RuntimeTile>,
	pub offmesh: Vec<OffMeshLink>,
	pub offmesh_from: FxHashMap<u32, Vec<usize>>,
	pub offmesh_to: FxHashMap<u32, Vec<usize>>,
	pub macro_graph: MacroGraph,
	pub zone_grid: BTreeMap<u32, [u16; 256]>,
	pub hubs: Vec<Hub>,
	pub area_names: BTreeMap<u32, String>,
	pub hazards: Vec<HazardDisk>,
	pub hazards_by_tile: FxHashMap<u32, Vec<usize>>,
	pub macro_hazards: FxHashMap<u32, (u8, u8)>,
	pub floor_priors: Vec<FloorPriorRec>,
}

/// Shared Rust 3D Navmesh Router supporting one or more loaded continents.
#[derive(Default)]
pub struct MeshRouter {
	pub continents: BTreeMap<u32, LoadedContinent>,
}

fn decode_hazards(orig_wx: f64, orig_wy: f64, raw: &[u8]) -> Vec<HazardDisk> {
	let mut out = Vec::with_capacity(raw.len() / 10);
	for ch in raw.chunks_exact(10) {
		let qx = u16::from_le_bytes([ch[0], ch[1]]);
		let qy = u16::from_le_bytes([ch[2], ch[3]]);
		let qz = i16::from_le_bytes([ch[4], ch[5]]);
		let sf = ch[8];
		out.push(HazardDisk {
			wx: orig_wx + qx as f64 * 0.5,
			wy: orig_wy + qy as f64 * 0.5,
			wz: qz as f64 * 0.25,
			radius: ch[6] as f64,
			max_level: ch[7],
			severity: sf & 0x0F,
			elite: (sf & 0x10) != 0,
			road_ambient: (sf & 0x20) != 0,
		});
	}
	out
}

fn decode_macro_hazards(raw: &[u8]) -> FxHashMap<u32, (u8, u8)> {
	let mut out = FxHashMap::default();
	for ch in raw.chunks_exact(6) {
		let eoff = u32::from_le_bytes([ch[0], ch[1], ch[2], ch[3]]);
		out.insert(eoff, (ch[4], ch[5]));
	}
	out
}

fn decode_floor_priors(raw: &[u8]) -> Vec<FloorPriorRec> {
	let mut out = Vec::with_capacity(raw.len() / 12);
	for ch in raw.chunks_exact(12) {
		let tk = u32::from_le_bytes([ch[0], ch[1], ch[2], ch[3]]);
		let cell8 = ch[4];
		let ip = ch[5];
		let wmo_id = u16::from_le_bytes([ch[6], ch[7]]);
		let zp = i16::from_le_bytes([ch[8], ch[9]]) as f64 * 0.25;
		let zs = i16::from_le_bytes([ch[10], ch[11]]) as f64 * 0.25;
		out.push(FloorPriorRec { tile_key: tk, cell8, indoors: (ip & 0x80) != 0, prob: ip & 0x7F, wmo_id, z_primary: zp, z_secondary: zs });
	}
	out
}

#[inline]
fn poly_internal_degree(rt: &RuntimeTile, pi: usize) -> usize {
	rt.tile.polys[pi].nbrs.iter().filter(|&&nb| nb != 0).count()
}

/// Heightless (2D) floor preference bonus matching `Spatial.lua::heightlessBonus` (lower is better).
#[inline]
fn heightless_bonus(a: u8, deg: usize, pz: f64, prior_z: Option<f64>, wmo_area: u32, has_city_above: bool) -> f64 {
	let tier = attr::desire_tier(a) as f64;
	let mut bonus = -tier * 3.0;
	if let Some(zp) = prior_z {
		if (pz - zp).abs() <= 3.0 {
			bonus -= 10.0;
		}
	}
	let bc = attr::base_class(a);
	let covered = (a & attr::COVERED_ROOF) != 0;
	if bc == attr::NORMAL && wmo_area == 0 && has_city_above {
		bonus += 40.0;
	} else if bc == attr::CITY && wmo_area > 0 {
		bonus -= 6.0;
	} else if bc == attr::ROAD || bc == attr::CITY {
		bonus -= 1.5;
	} else if bc == attr::NORMAL {
		bonus -= if covered { 1.0 } else { 1.5 };
	} else if bc == attr::STEEP {
		bonus += 2.0;
	}
	bonus -= (deg.min(2) as f64) * 0.8;
	bonus
}

fn hazard_style_mult(style: Style, severity: u8, elite: bool) -> f64 {
	let s = (severity & 0x0F) as f64 / 15.0;
	match style {
		Style::Fastest => 1.0,
		Style::Balanced => 1.0 + if elite { 1.5 } else { 0.8 } * s,
		Style::Roads => 1.0 + if elite { 2.2 } else { 1.2 } * s,
		Style::Safest => 1.0 + if elite { 4.5 } else { 2.5 } * s,
	}
}

// Match LocalAStar's portal tolerance on continuous slide contours.
fn slide_portal(next_area: u8, dz: f64) -> bool {
	if next_area == area_code::RUTSCH {
		dz <= 1.1
	} else {
		crate::cost::slide_step(dz)
	}
}

impl MeshRouter {
	pub fn new() -> Self {
		Self::default()
	}

	/// Load a continent from a `.pmsh` binary file.
	pub fn load_pmsh(&mut self, path: &Path) -> Result<u32, String> {
		let pmsh = read_pmsh(path)?;
		let map_id = pmsh.map_id;
		let loaded = Self::from_pmsh(pmsh)?;
		self.continents.insert(map_id, loaded);
		Ok(map_id)
	}

	/// Load a continent directly from an in-memory `PmshContinent`.
	pub fn from_pmsh(pmsh: PmshContinent) -> Result<LoadedContinent, String> {
		let mut tiles = FxHashMap::default();
		for (_ck, blob) in pmsh.chunks {
			let decoded = decode_chunk_blob(&blob)?;
			for (_li, dt) in decoded {
				let tk = tile_key(dt.tx as i32, dt.ty as i32);
				tiles.insert(tk, RuntimeTile::build(dt, pmsh.orig_wx, pmsh.orig_wy));
			}
		}
		let offmesh = decode_offmesh(&pmsh.offmesh_raw)?;
		let mut offmesh_from: FxHashMap<u32, Vec<usize>> = FxHashMap::default();
		let mut offmesh_to: FxHashMap<u32, Vec<usize>> = FxHashMap::default();
		for (idx, l) in offmesh.iter().enumerate() {
			let ftk = l.from_tile_key();
			let ttk = l.to_tile_key();
			offmesh_from.entry(ftk).or_default().push(idx);
			offmesh_to.entry(ttk).or_default().push(idx);
			if l.is_bidir() && ttk != ftk {
				offmesh_from.entry(ttk).or_default().push(idx);
				offmesh_to.entry(ftk).or_default().push(idx);
			}
		}
		let macro_graph = MacroGraph::decode(&pmsh.macro_raw)?;
		let hazards = decode_hazards(pmsh.orig_wx, pmsh.orig_wy, &pmsh.hazards_raw);
		let mut hazards_by_tile: FxHashMap<u32, Vec<usize>> = FxHashMap::default();
		for (i, h) in hazards.iter().enumerate() {
			let tx0 = ((h.wy - h.radius - pmsh.orig_wy) / TILE_SIDE).floor() as i32;
			let tx1 = ((h.wy + h.radius - pmsh.orig_wy) / TILE_SIDE).floor() as i32;
			let ty0 = ((h.wx - h.radius - pmsh.orig_wx) / TILE_SIDE).floor() as i32;
			let ty1 = ((h.wx + h.radius - pmsh.orig_wx) / TILE_SIDE).floor() as i32;
			for tx in tx0..=tx1 {
				for ty in ty0..=ty1 {
					hazards_by_tile.entry(tile_key(tx, ty)).or_default().push(i);
				}
			}
		}
		let macro_hazards = decode_macro_hazards(&pmsh.macro_hazards_raw);
		let floor_priors = decode_floor_priors(&pmsh.floor_priors_raw);
		Ok(LoadedContinent {
			cuts: crate::cuts::for_map(pmsh.map_id),
			map_id: pmsh.map_id,
			orig_wx: pmsh.orig_wx,
			orig_wy: pmsh.orig_wy,
			cx0: pmsh.cx0,
			cy0: pmsh.cy0,
			nx: pmsh.nx,
			ny: pmsh.ny,
			tiles,
			offmesh,
			offmesh_from,
			offmesh_to,
			macro_graph,
			zone_grid: pmsh.zone_grid,
			hubs: pmsh.hubs,
			area_names: pmsh.area_names,
			hazards,
			hazards_by_tile,
			macro_hazards,
			floor_priors,
		})
	}

	/// Load a continent directly from an emitted format-6 Lua addon directory (`addon_dir` = `Polestar_Nav`).
	pub fn load_lua_pack(&mut self, addon_dir: &Path, map_id: u32) -> Result<(), String> {
		let meta_path = addon_dir.join("Nav").join(format!("Nav{map_id}.lua"));
		let meta_text = std::fs::read_to_string(&meta_path).map_err(|e| format!("router: {}: {e}", meta_path.display()))?;
		let parse_f64 = |key: &str| -> Result<f64, String> {
			let needle = format!("\t{key} = ");
			let line = meta_text.lines().find(|l| l.starts_with(&needle)).ok_or_else(|| format!("router: missing {key}"))?;
			let val = line[needle.len()..].trim().trim_end_matches(',');
			val.parse::<f64>().map_err(|e| format!("router: bad {key} {val:?}: {e}"))
		};
		let orig_wx = parse_f64("origWx")?;
		let orig_wy = parse_f64("origWy")?;
		let cx0 = parse_f64("cx0")? as i32;
		let cy0 = parse_f64("cy0")? as i32;
		let nx = parse_f64("nx")? as usize;
		let ny = parse_f64("ny")? as usize;

		let parent = addon_dir.parent().unwrap_or(Path::new("."));
		let part_dir = match crate::cost::part_of(map_id) {
			Some(p) => parent.join(p),
			None => addon_dir.join("Nav"),
		};

		let mut chunks: BTreeMap<u32, Vec<u8>> = BTreeMap::new();
		let mut offmesh_raw = Vec::new();
		let mut macro_raw = Vec::new();
		let mut hazards_raw = Vec::new();
		let mut macro_hazards_raw = Vec::new();
		let mut floor_priors_raw = Vec::new();
		let mut part_no = 1usize;
		loop {
			let pf = part_dir.join(format!("Nav{map_id}_{part_no}.lua"));
			if !pf.is_file() {
				break;
			}
			let raw_file = std::fs::read(&pf).map_err(|e| format!("router: {}: {e}", pf.display()))?;
			for raw_line in raw_file.split(|&b| b == b'\n') {
				let line = raw_line.strip_suffix(b"\r").unwrap_or(raw_line);
				if let Some(rest) = line.strip_prefix(b"data.packed.offMesh = \"") {
					if let Some(inner) = rest.strip_suffix(b"\"") {
						offmesh_raw = unzlib(&unescape_lua_literal(inner)?)?;
					}
				} else if let Some(rest) = line.strip_prefix(b"data.packed.macro = \"") {
					if let Some(inner) = rest.strip_suffix(b"\"") {
						macro_raw = unzlib(&unescape_lua_literal(inner)?)?;
					}
				} else if let Some(rest) = line.strip_prefix(b"data.packed.hazards = \"") {
					if let Some(inner) = rest.strip_suffix(b"\"") {
						hazards_raw = unzlib(&unescape_lua_literal(inner)?)?;
					}
				} else if let Some(rest) = line.strip_prefix(b"data.packed.macroHazards = \"") {
					if let Some(inner) = rest.strip_suffix(b"\"") {
						macro_hazards_raw = unzlib(&unescape_lua_literal(inner)?)?;
					}
				} else if let Some(rest) = line.strip_prefix(b"data.packed.floorPriors = \"") {
					if let Some(inner) = rest.strip_suffix(b"\"") {
						floor_priors_raw = unzlib(&unescape_lua_literal(inner)?)?;
					}
				} else if let Some(rest) = line.strip_prefix(b"data.packed.chunks[") {
					if let Some(eq_pos) = rest.windows(5).position(|w| w == b"] = \"") {
						let ck_str = std::str::from_utf8(&rest[..eq_pos]).map_err(|e| e.to_string())?;
						let ck: u32 = ck_str.parse().map_err(|e| format!("router: bad chunkKey {ck_str}: {e}"))?;
						let body = &rest[eq_pos + 5..];
						if let Some(inner) = body.strip_suffix(b"\"") {
							let blob = unzlib(&unescape_lua_literal(inner)?)?;
							chunks.insert(ck, blob);
						}
					}
				}
			}
			part_no += 1;
		}

		let pmsh = PmshContinent {
			map_id,
			orig_wx,
			orig_wy,
			cx0,
			cy0,
			nx,
			ny,
			chunks,
			offmesh_raw,
			macro_raw,
			hazards_raw,
			macro_hazards_raw,
			floor_priors_raw,
			zone_grid: BTreeMap::new(),
			hubs: Vec::new(),
			area_names: BTreeMap::new(),
		};
		let loaded = Self::from_pmsh(pmsh)?;
		self.continents.insert(map_id, loaded);
		Ok(())
	}

	/// O(1) `8x8` CSR micro-grid surface query (`SurfacesAt` / `SurfacesLoaded`).
	pub fn surfaces_at(&self, map_id: u32, wx: f64, wy: f64) -> Vec<SurfaceHit> {
		let Some(cont) = self.continents.get(&map_id) else { return Vec::new() };
		cont.surfaces_at(wx, wy)
	}

	/// 3D Z-aware polygon snap (`SnapPoly`).
	pub fn snap_poly(&self, map_id: u32, wx: f64, wy: f64, wz: Option<f64>) -> Option<(PolyRef, [f64; 3])> {
		self.continents.get(&map_id)?.snap_poly(wx, wy, wz)
	}

	/// Admissible lower bound in cost units (`Path.LowerBound` = `hypot(dx, dy) * style.min_mult()`).
	pub fn lower_bound(&self, _map_id: u32, from: [f64; 3], to: [f64; 3], style: Style) -> f64 {
		let dx = to[0] - from[0];
		let dy = to[1] - from[1];
		(dx * dx + dy * dy).sqrt() * style.min_mult()
	}

	/// Full 3D route search (Tier-1 local Entry-Point A* for `<= 600 yd`, escalating to Tier-2 Macro + Funnel).
	pub fn find_path(&self, map_id: u32, from: [f64; 3], to: [f64; 3], opts: &SearchOpts) -> Option<RouteResult> {
		let cont = self.continents.get(&map_id)?;
		cont.find_path(from, to, opts)
	}

	/// Fast Tier-2 Macro coarse sketch (`Path.FindCoarse`).
	pub fn find_coarse(&self, map_id: u32, from: [f64; 3], to: [f64; 3], opts: &SearchOpts) -> Option<(Vec<Waypoint>, f64, f64, usize)> {
		self.continents.get(&map_id)?.find_coarse(from, to, opts)
	}

	/// O(1) reverse/forward single-source multi-target pricing (`Path.FindMany`).
	pub fn find_many(&self, map_id: u32, from: [f64; 3], targets: &[[f64; 3]], opts: &SearchOpts, reverse: bool) -> Vec<Option<(f64, f64)>> {
		match self.continents.get(&map_id) {
			Some(cont) => cont.find_many(from, targets, opts, reverse),
			None => vec![None; targets.len()],
		}
	}
}

#[derive(Clone, Copy)]
struct AStarNode {
	f: f64,
	g: f64,
	pr: PolyRef,
}
impl PartialEq for AStarNode {
	fn eq(&self, other: &Self) -> bool {
		self.f == other.f && self.pr == other.pr
	}
}
impl Eq for AStarNode {}
impl PartialOrd for AStarNode {
	fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
		Some(self.cmp(other))
	}
}
impl Ord for AStarNode {
	fn cmp(&self, other: &Self) -> Ordering {
		other.f.total_cmp(&self.f).then_with(|| self.pr.tile_key.cmp(&other.pr.tile_key)).then_with(|| self.pr.poly1.cmp(&other.pr.poly1))
	}
}

#[derive(Clone, Copy)]
struct MacroHeapItem {
	f: f64,
	g: f64,
	node1: u16,
}
impl PartialEq for MacroHeapItem {
	fn eq(&self, other: &Self) -> bool {
		self.f == other.f && self.node1 == other.node1
	}
}
impl Eq for MacroHeapItem {}
impl PartialOrd for MacroHeapItem {
	fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
		Some(self.cmp(other))
	}
}
impl Ord for MacroHeapItem {
	fn cmp(&self, other: &Self) -> Ordering {
		other.f.total_cmp(&self.f).then_with(|| other.node1.cmp(&self.node1))
	}
}

/// One step in a local polygon corridor before SSFA funneling.
#[derive(Clone, Copy, Debug)]
struct CorridorStep {
	poly: PolyRef,
	/// Shared portal edge `[right, left]` in WoW CCW winding (`R = vA`, `L = vB`), if walking step.
	portal_r: [f64; 3],
	portal_l: [f64; 3],
	r_wall: bool,
	l_wall: bool,
	/// `Some(offmesh_idx)` when this transition uses an off-mesh link.
	offmesh: Option<(usize, bool)>, // (idx, reversed_dir)
}

impl LoadedContinent {
	pub fn zone_at(&self, wx: f64, wy: f64) -> u16 {
		if self.nx == 0 || self.ny == 0 {
			return 0;
		}
		let cx = (wx / ADT_SIDE).floor() as i32;
		let cy = (wy / ADT_SIDE).floor() as i32;
		let kx = cx - self.cx0;
		let ky = cy - self.cy0;
		if kx < 0 || ky < 0 || kx as usize >= self.nx || ky as usize >= self.ny {
			return 0;
		}
		let k = (kx as usize * self.ny + ky as usize) as u32;
		let Some(z) = self.zone_grid.get(&k) else { return 0 };
		let fx = ((wx - cx as f64 * ADT_SIDE) / ADT_SIDE * 16.0).floor().clamp(0.0, 15.0) as usize;
		let fy = ((wy - cy as f64 * ADT_SIDE) / ADT_SIDE * 16.0).floor().clamp(0.0, 15.0) as usize;
		z[fx * 16 + fy]
	}

	/// `8x8` CSR micro-grid `SurfacesAt(wx, wy)` sorted ascending by Z.
	pub fn surfaces_at(&self, wx: f64, wy: f64) -> Vec<SurfaceHit> {
		let (tx, ty) = world_to_tile(self.orig_wx, self.orig_wy, wx, wy);
		let tk = tile_key(tx, ty);
		let Some(rt) = self.tiles.get(&tk) else { return Vec::new() };
		let gx = (((wy - (self.orig_wy + tx as f64 * TILE_SIDE)) / TILE_SIDE) * 8.0).floor().clamp(0.0, 7.0) as usize;
		let gz = (((wx - (self.orig_wx + ty as f64 * TILE_SIDE)) / TILE_SIDE) * 8.0).floor().clamp(0.0, 7.0) as usize;
		let cell = gx * 8 + gz;
		let s = rt.sg_off[cell] as usize;
		let e = rt.sg_off[cell + 1] as usize;
		let mut out = Vec::new();
		for &pi_u16 in &rt.sg_polys[s..e] {
			let pi = pi_u16 as usize;
			if let Some(z) = rt.poly_contains_and_z(pi, wx, wy) {
				let p = &rt.tile.polys[pi];
				let mut fl = 0u8;
				if attr::base_class(p.attr) == attr::WATER || p.area_code == area_code::WASSER {
					fl |= SURFACE_WATER;
				}
				if (p.attr & attr::COVERED_ROOF) != 0 {
					fl |= SURFACE_INDOOR;
				}
				out.push(SurfaceHit { z, flags: fl, wmo_area: p.wmo_area, attr: p.attr, poly_ref: PolyRef { tile_key: tk, poly1: pi_u16 + 1 } });
			}
		}
		out.sort_by(|a, b| a.z.total_cmp(&b.z));
		out
	}

	/// Binary-search `floor_priors` for `(tkey, cell8)`, returning `(z_primary, prob)` for `wmo_id == 0`.
	fn query_floor_prior_cell(&self, tkey: u32, cell8: u8) -> Option<(f64, u8)> {
		if self.floor_priors.is_empty() {
			return None;
		}
		let start = self.floor_priors.partition_point(|r| r.tile_key < tkey || (r.tile_key == tkey && r.cell8 < cell8));
		let mut best: Option<(f64, u8)> = None;
		for r in &self.floor_priors[start..] {
			if r.tile_key != tkey || r.cell8 != cell8 {
				break;
			}
			if r.wmo_id == 0 && best.is_none_or(|b| r.prob > b.1) {
				best = Some((r.z_primary, r.prob));
			}
		}
		best
	}

	/// Lookup nearest `floorPrior` within `10 yd` XY (exact sub-cell first, matching `Spatial.lua::queryFloorPriorNear`).
	fn query_floor_prior_near(&self, wx: f64, wy: f64) -> Option<f64> {
		if self.floor_priors.is_empty() {
			return None;
		}
		let (tx, ty) = world_to_tile(self.orig_wx, self.orig_wy, wx, wy);
		let cell_side = TILE_SIDE * 0.125;
		let sx = (((wx - (self.orig_wx + ty as f64 * TILE_SIDE)) / cell_side).floor() as i32).clamp(0, 7);
		let sy = (((wy - (self.orig_wy + tx as f64 * TILE_SIDE)) / cell_side).floor() as i32).clamp(0, 7);
		if let Some((zp, _)) = self.query_floor_prior_cell(tile_key(tx, ty), (sy * 8 + sx) as u8) {
			return Some(zp);
		}
		let mut best: Option<(u8, f64, f64)> = None; // (prob, d2, z)
		for dx in -1..=1 {
			let mut nsx = sx + dx;
			let mut nty = ty;
			if nsx < 0 {
				nsx += 8;
				nty -= 1;
			} else if nsx > 7 {
				nsx -= 8;
				nty += 1;
			}
			let cx = self.orig_wx + nty as f64 * TILE_SIDE + (nsx as f64 + 0.5) * cell_side;
			let ddx = cx - wx;
			for dy in -1..=1 {
				if dx == 0 && dy == 0 {
					continue;
				}
				let mut nsy = sy + dy;
				let mut ntx = tx;
				if nsy < 0 {
					nsy += 8;
					ntx -= 1;
				} else if nsy > 7 {
					nsy -= 8;
					ntx += 1;
				}
				let cy = self.orig_wy + ntx as f64 * TILE_SIDE + (nsy as f64 + 0.5) * cell_side;
				let ddy = cy - wy;
				let d2 = ddx * ddx + ddy * ddy;
				if d2 <= 100.0 {
					if let Some((zp, prob)) = self.query_floor_prior_cell(tile_key(ntx, nty), (nsy * 8 + nsx) as u8) {
						if best.is_none_or(|b| prob > b.0 || (prob == b.0 && d2 < b.1)) {
							best = Some((prob, d2, zp));
						}
					}
				}
			}
		}
		best.map(|b| b.2)
	}

	/// 3D Z-aware polygon snap (matches `Spatial.lua::SnapPoly` / `pickHeightlessCandidate`).
	pub fn snap_poly(&self, wx: f64, wy: f64, wz: Option<f64>) -> Option<(PolyRef, [f64; 3])> {
		let prior_z = if wz.is_none() { self.query_floor_prior_near(wx, wy) } else { None };
		let hits = self.surfaces_at(wx, wy);
		let mut p1_fallback: Option<(f64, PolyRef, [f64; 3])> = None;
		let mut p1_far: Option<(PolyRef, [f64; 3])> = None;
		if !hits.is_empty() {
			match wz {
				Some(z) => {
					let mut best: Option<(&SurfaceHit, f64, u8)> = None;
					let mut closest_any = &hits[0];
					let mut closest_any_dz = (closest_any.z - z).abs();
					for h in &hits {
						let dz = (h.z - z).abs();
						let tier = attr::desire_tier(h.attr);
						if dz < closest_any_dz {
							closest_any = h;
							closest_any_dz = dz;
						}
						if dz <= 10.0 && best.is_none_or(|b| dz < b.1 - 0.1 || ((dz - b.1).abs() <= 0.1 && tier > b.2)) {
							best = Some((h, dz, tier));
						}
					}
					if let Some((pick, best_dz, _)) = best {
						if best_dz <= 2.5 {
							return Some((pick.poly_ref, [wx, wy, pick.z]));
						}
						p1_fallback = Some((best_dz * 2.0, pick.poly_ref, [wx, wy, pick.z]));
					} else {
						p1_far = Some((closest_any.poly_ref, [wx, wy, closest_any.z]));
					}
				}
				None => {
					// Unified heightless floor scoring matching Spatial.lua::pickHeightlessCandidate.
					let top_city_z = hits.iter().filter(|h| attr::base_class(h.attr) == attr::CITY && h.wmo_area > 0).map(|h| h.z).fold(f64::NEG_INFINITY, f64::max);
					let mut best = &hits[0];
					let mut best_score = f64::INFINITY;
					for h in &hits {
						let deg = self.tiles.get(&h.poly_ref.tile_key).map_or(0, |rt| poly_internal_degree(rt, h.poly_ref.poly1 as usize - 1));
						let has_city_above = top_city_z.is_finite() && (top_city_z - h.z) > 3.0;
						let sc = heightless_bonus(h.attr, deg, h.z, prior_z, h.wmo_area, has_city_above);
						if sc < best_score {
							best_score = sc;
							best = h;
						}
					}
					return Some((best.poly_ref, [wx, wy, best.z]));
				}
			}
		}
		// Nearby fallback within 12 yd (expanding to 18 yd if empty), using exact closest-point-on-poly.
		for r in [12.0f64, 18.0] {
			let r2 = r * r;
			let (tx0, ty0) = world_to_tile(self.orig_wx, self.orig_wy, wx - r, wy - r);
			let (tx1, ty1) = world_to_tile(self.orig_wx, self.orig_wy, wx + r, wy + r);
			let mut best: Option<(f64, PolyRef, [f64; 3])> = p1_fallback;
			for tx in tx0..=tx1 {
				for ty in ty0..=ty1 {
					let tk = tile_key(tx, ty);
					let Some(rt) = self.tiles.get(&tk) else { continue };
					for (pi, &c) in rt.poly_centroids.iter().enumerate() {
						if (c[0] - wx).abs() > r + 25.0 || (c[1] - wy).abs() > r + 25.0 {
							continue;
						}
						let (pt, d2) = rt.closest_point_on_poly(pi, wx, wy);
						if d2 > r2 {
							continue;
						}
						let dz = wz.map_or(0.0, |z| (pt[2] - z).abs());
						if wz.is_some() && dz > 10.0 && r <= 12.0 {
							continue;
						}
						let pa = rt.tile.polys[pi].attr;
						let score = if wz.is_some() {
							let tier = attr::desire_tier(pa) as f64;
							d2.sqrt() + dz * 2.0 - tier * 0.15
						} else {
							let deg = poly_internal_degree(rt, pi);
							d2.sqrt() + heightless_bonus(pa, deg, pt[2], prior_z, rt.tile.polys[pi].wmo_area, false)
						};
						if best.is_none_or(|b| score < b.0) {
							best = Some((score, PolyRef { tile_key: tk, poly1: (pi + 1) as u16 }, pt));
						}
					}
				}
			}
			if let Some((_, pr, pt)) = best {
				return Some((pr, pt));
			}
		}
		p1_far
	}

	#[inline]
	fn hazard_mult_at(&self, tk: u32, pt: [f64; 3], opts: &SearchOpts, start: [f64; 3], goal: Option<[f64; 3]>) -> f64 {
		let Some(hlist) = self.hazards_by_tile.get(&tk) else { return 1.0 };
		let mut best_hm = 1.0f64;
		for &hi in hlist {
			let h = &self.hazards[hi];
			if let Some(lvl) = opts.walk_level {
				if lvl > 0 && lvl > h.max_level {
					continue;
				}
			}
			let ds = (h.wx - start[0]).powi(2) + (h.wy - start[1]).powi(2);
			if ds <= 1600.0 {
				continue;
			}
			if let Some(g) = goal {
				let dg = (h.wx - g[0]).powi(2) + (h.wy - g[1]).powi(2);
				if dg <= 1600.0 {
					continue;
				}
			}
			let d2 = (pt[0] - h.wx).powi(2) + (pt[1] - h.wy).powi(2);
			if d2 <= h.radius * h.radius && (pt[2] - h.wz).abs() <= 15.0 {
				let hm = hazard_style_mult(opts.style, h.severity, h.elite);
				if hm > best_hm {
					best_hm = hm;
				}
			}
		}
		best_hm
	}

	/// Evaluate polygon traversal weight multiplier including gentle wall-hugging avoidance,
	/// zone danger & Layer D hazards (matches `LocalAStar.lua::polyWeight` bit-for-bit).
	fn poly_weight(&self, rt: &RuntimeTile, pi: usize, pt: [f64; 3], opts: &SearchOpts, start: [f64; 3], goal: Option<[f64; 3]>) -> f64 {
		let p = &rt.tile.polys[pi];
		let eff_attr = if p.area_code == area_code::BODEN { p.attr } else { p.attr & 0x3F };
		let mut w = poly_mult(eff_attr, opts.profile, opts.style, opts.swim_factor, opts.water_walking, opts.home_hub);
		let hostile = !opts.home_hub && ((opts.profile == Profile::Horde && (p.attr & attr::HUB_ALLIANCE) != 0) || (opts.profile == Profile::Alliance && (p.attr & attr::HUB_HORDE) != 0));
		if p.area_code == area_code::RUTSCH {
			w = crate::cost::RUTSCH_DOWN_MULT[opts.style as usize] * if hostile { crate::cost::HUB_PENALTY } else { 1.0 };
		}
		let bc = attr::base_class(p.attr);
		// Gentle wall-hugging penalty (1.10x) on dry open/city polys touching a solid non-border wall edge.
		if opts.style != Style::Fastest && !hostile && p.area_code == area_code::BODEN && matches!(bc, attr::NORMAL | attr::CITY) && rt.poly_wall_hugging[pi] {
			w *= 1.10;
		}
		if !opts.danger.is_empty() {
			let z = self.zone_at(pt[0], pt[1]);
			if let Some(&dm) = opts.danger.get(&z) {
				if dm > 1.0 {
					let eff = if bc == attr::ROAD && dm > 3.0 && dm <= 20.0 { 3.0 } else { dm };
					w *= eff;
				}
			}
		}
		if opts.style != Style::Fastest {
			let tk = tile_key(rt.tile.tx as i32, rt.tile.ty as i32);
			let hm1 = self.hazard_mult_at(tk, pt, opts, start, goal);
			let hm2 = self.hazard_mult_at(tk, rt.poly_centroids[pi], opts, start, goal);
			w *= hm1.max(hm2);
		}
		w
	}

	#[inline]
	fn macro_hazard_mult(&self, fwd_off1: u32, opts: &SearchOpts) -> f64 {
		if opts.style == Style::Fastest || self.macro_hazards.is_empty() {
			return 1.0;
		}
		let Some(&(max_lvl, sf)) = self.macro_hazards.get(&fwd_off1) else {
			return 1.0;
		};
		if let Some(lvl) = opts.walk_level {
			if lvl > 0 && lvl > max_lvl {
				return 1.0;
			}
		}
		hazard_style_mult(opts.style, sf & 0x0F, (sf & 0x10) != 0)
	}

	/// Polyanya 1-step line-projected entry point on portal `[a, b]` from `eu` toward `goal`.
	fn project_portal_entry(eu: [f64; 3], a: [f64; 3], b: [f64; 3], goal: Option<[f64; 3]>) -> [f64; 3] {
		let dx = b[0] - a[0];
		let dy = b[1] - a[1];
		let len2 = dx * dx + dy * dy;
		if len2 < 1e-10 {
			return [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2])];
		}
		let t = if let Some(goal) = goal {
			// Reflect goal across line AB if `eu` and `goal` lie on the same side of AB.
			let s_eu = dx * (eu[1] - a[1]) - dy * (eu[0] - a[0]);
			let s_g = dx * (goal[1] - a[1]) - dy * (goal[0] - a[0]);
			let (gx, gy) = if s_eu * s_g > 0.0 {
				let k = 2.0 * s_g / len2;
				(goal[0] + dy * k, goal[1] - dx * k)
			} else {
				(goal[0], goal[1])
			};
			let rx = gx - eu[0];
			let ry = gy - eu[1];
			let denom = dx * ry - dy * rx;
			if denom.abs() > 1e-6 {
				(((eu[0] - a[0]) * ry - (eu[1] - a[1]) * rx) / denom).clamp(0.0, 1.0)
			} else {
				(((eu[0] - a[0]) * dx + (eu[1] - a[1]) * dy) / len2).clamp(0.0, 1.0)
			}
		} else {
			(((eu[0] - a[0]) * dx + (eu[1] - a[1]) * dy) / len2).clamp(0.0, 1.0)
		};
		[a[0] + t * dx, a[1] + t * dy, a[2] + t * (b[2] - a[2])]
	}

	#[inline]
	fn calc_drop_cost(dx: f64, dy: f64, h: f64, style: Style) -> f64 {
		let base = (dx * dx + dy * dy).sqrt() + 7.0;
		let comfort = if h > FALL_COMFORT_FREE && style != Style::Fastest { ((h - FALL_COMFORT_FREE) * FALL_COMFORT).min(FALL_COMFORT_CAP) } else { 0.0 };
		let dmg_cost = if h > SAFE_FALL {
			let dmg_frac = 0.018 * h - 0.2426;
			if dmg_frac > 0.0 {
				dmg_frac * FALL_DMG_YARDS
			} else {
				0.0
			}
		} else {
			0.0
		};
		base + comfort + dmg_cost
	}

	#[inline]
	fn offmesh_link_cost(l: &OffMeshLink, fs: [f64; 3], fe: [f64; 3], opts: &SearchOpts) -> f64 {
		let ldx = fe[0] - fs[0];
		let ldy = fe[1] - fs[1];
		let ldz = fe[2] - fs[2];
		let d_link = (ldx * ldx + ldy * ldy + ldz * ldz).sqrt();
		let ex = l.extra_cost_yards();
		match l.move_type {
			move_type::LIFT => {
				if ex > 0.0 {
					ex
				} else {
					105.0 + ldz.abs() * 1.4
				}
			}
			move_type::DIVE => {
				let w_swim = if opts.water_walking { 1.0 } else { opts.swim_factor.max(1.0) };
				d_link * w_swim + ex
			}
			_ if ex > 0.0 => d_link + ex,
			move_type::DROP | move_type::DROP_CROWD => Self::calc_drop_cost(ldx, ldy, fs[2] - fe[2], opts.style),
			move_type::DROP_WATER => (ldx * ldx + ldy * ldy).sqrt() + 7.0,
			move_type::CLIMB => d_link * 3.0,
			_ => d_link,
		}
	}

	#[inline]
	fn shore_penalty(opts: &SearchOpts) -> f64 {
		if opts.water_walking {
			0.0
		} else if opts.swim_factor >= 2.0 {
			15.0
		} else if opts.swim_factor > 1.05 {
			2.0
		} else {
			0.0
		}
	}

	/// Collect all outgoing (or incoming when `reverse == true`) neighbors of `u`.
	fn neighbors_of(&self, u: PolyRef, tile_box: Option<(i32, i32, i32, i32)>, reverse: bool, opts: &SearchOpts, out: &mut Vec<(PolyRef, [f64; 3], [f64; 3], bool, bool, Option<(usize, bool)>)>) {
		out.clear();
		let Some(rt) = self.tiles.get(&u.tile_key) else { return };
		let pi = (u.poly1 - 1) as usize;
		let p = &rt.tile.polys[pi];
		let nv = p.verts.len();
		let in_box = |tx: i32, ty: i32| tile_box.is_none_or(|(x0, x1, y0, y1)| tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1);

		// Pre-flag which vertices touch a boundary wall (edge with nbr == 0 that isn't a tile border).
		let mut vert_wall = [false; 8];
		for e in 0..nv {
			if p.nbrs[e] == 0 {
				let va = rt.tile.verts[p.verts[e] as usize];
				let vb = rt.tile.verts[p.verts[(e + 1) % nv] as usize];
				if border_edge_side(va, vb).is_none() {
					vert_wall[e] = true;
					vert_wall[(e + 1) % nv] = true;
				}
			}
		}

		// 1. Internal polygon edges.
		for e in 0..nv {
			let nbr1 = p.nbrs[e];
			if nbr1 != 0 {
				let va_i = p.verts[e] as usize;
				let vb_i = p.verts[(e + 1) % nv] as usize;
				out.push((
					PolyRef { tile_key: u.tile_key, poly1: nbr1 },
					rt.verts_world[va_i], // R = vA (WoW CCW)
					rt.verts_world[vb_i], // L = vB
					vert_wall[e],
					vert_wall[(e + 1) % nv],
					None,
				));
			} else {
				// 2. Cross-tile dynamic slab rule.
				let va_i = p.verts[e] as usize;
				let vb_i = p.verts[(e + 1) % nv] as usize;
				let va = rt.tile.verts[va_i];
				let vb = rt.tile.verts[vb_i];
				let Some((side, alo, ahi)) = border_edge_side(va, vb) else { continue };
				let Some((dtx, dty)) = side_delta(side) else { continue };
				let ntx = rt.tile.tx as i32 + dtx;
				let nty = rt.tile.ty as i32 + dty;
				if !in_box(ntx, nty) {
					continue;
				}
				let ntk = tile_key(ntx, nty);
				let Some(nrt) = self.tiles.get(&ntk) else { continue };
				let wa = rt.verts_world[va_i];
				let wb = rt.verts_world[vb_i];
				let a_asc = if side == 0 || side == 4 { va.gz <= vb.gz } else { va.gx <= vb.gx };
				let opp = opposite_side(side);
				for &(npi0, _ne, blo, bhi, zb0, zb1, b_asc) in &nrt.borders[(opp >> 1) as usize] {
					if let Some((t0, t1)) = border_edges_clip_slab(wa[2], wb[2], alo, ahi, zb0, zb1, blo, bhi, a_asc, b_asc) {
						let pa = [wa[0] + (wb[0] - wa[0]) * t0, wa[1] + (wb[1] - wa[1]) * t0, wa[2] + (wb[2] - wa[2]) * t0];
						let pb = [wa[0] + (wb[0] - wa[0]) * t1, wa[1] + (wb[1] - wa[1]) * t1, wa[2] + (wb[2] - wa[2]) * t1];
						out.push((PolyRef { tile_key: ntk, poly1: npi0 + 1 }, pa, pb, vert_wall[e], vert_wall[(e + 1) % nv], None));
					}
				}
			}
		}

		// 3. Rare border exceptions.
		for ex in &rt.tile.border_exceptions {
			if ex.src_poly != u.poly1 {
				continue;
			}
			let Some((dtx, dty)) = side_delta(ex.side) else { continue };
			let ntx = rt.tile.tx as i32 + dtx;
			let nty = rt.tile.ty as i32 + dty;
			if !in_box(ntx, nty) {
				continue;
			}
			let ntk = tile_key(ntx, nty);
			if !self.tiles.contains_key(&ntk) {
				continue;
			}
			let e = ex.src_edge as usize;
			if e < nv {
				let wa = rt.verts_world[p.verts[e] as usize];
				let wb = rt.verts_world[p.verts[(e + 1) % nv] as usize];
				out.push((PolyRef { tile_key: ntk, poly1: ex.dst_poly }, wa, wb, false, false, None));
			}
		}

		// All three sources of surface edges obey the same reviewed boundaries.
		let a = rt.poly_centroids[pi];
		out.retain(|(v, ..)| {
			let dst = &self.tiles[&v.tile_key];
			let vi = v.poly1 as usize - 1;
			let b = dst.poly_centroids[vi];
			// Only entry from dry ground needs the centroid guard. On a
			// slide the search checks actual entry and exit portal heights.
			let from_slide = p.area_code == area_code::RUTSCH;
			let to_slide = dst.tile.polys[vi].area_code == area_code::RUTSCH;
			let entering = if reverse { from_slide && !to_slide } else { !from_slide && to_slide };
			if entering && !crate::cost::slide_step(if reverse { a[2] - b[2] } else { b[2] - a[2] }) {
				return false;
			}
			if reverse {
				!crate::cuts::blocked(&self.cuts, b, a)
			} else {
				!crate::cuts::blocked(&self.cuts, a, b)
			}
		});

		// 4. Off-mesh links (forward from `u`, or reverse arriving at `u`, matching `LocalAStar.lua`).
		let om_map = if reverse { &self.offmesh_to } else { &self.offmesh_from };
		if let Some(indices) = om_map.get(&u.tile_key) {
			for &oi in indices {
				let l = &self.offmesh[oi];
				if l.move_type == move_type::DROP_CROWD && (!opts.allow_crowd_drops || opts.walk_only || matches!(opts.style, Style::Roads | Style::Safest)) {
					continue;
				}
				if opts.walk_only && matches!(l.move_type, move_type::DROP | move_type::DROP_WATER | move_type::DROP_CROWD) {
					continue;
				}
				if opts.no_lifts && l.move_type == move_type::LIFT {
					continue;
				}

				let mut try_dir = |rev_dir: bool| {
					let (fs, fe, dst_tx, dst_ty, dst_tk, dst_poly) = if !rev_dir {
						let fs = [l.sx as f64, l.sy as f64, l.sz as f64];
						let fe = [l.ex as f64, l.ey as f64, l.ez as f64];
						if !reverse {
							(fs, fe, l.to_tx as i32, l.to_ty as i32, l.to_tile_key(), l.to_poly)
						} else {
							(fs, fe, l.from_tx as i32, l.from_ty as i32, l.from_tile_key(), l.from_poly)
						}
					} else {
						let fs = [l.ex as f64, l.ey as f64, l.ez as f64];
						let fe = [l.sx as f64, l.sy as f64, l.sz as f64];
						if !reverse {
							(fs, fe, l.from_tx as i32, l.from_ty as i32, l.from_tile_key(), l.from_poly)
						} else {
							(fs, fe, l.to_tx as i32, l.to_ty as i32, l.to_tile_key(), l.to_poly)
						}
					};
					let drop_h = fs[2] - fe[2];
					if l.move_type == move_type::DROP && matches!(opts.style, Style::Roads | Style::Safest) && (l.flags & offmesh_flags::COMFORT_FREE) == 0 && drop_h > SAFE_FALL {
						return;
					}
					if l.move_type == move_type::DROP_CROWD && !opts.danger.is_empty() {
						let lz = self.zone_at(fe[0], fe[1]);
						if opts.danger.get(&lz).copied().unwrap_or(1.0) > 1.0 {
							return;
						}
					}
					if !in_box(dst_tx, dst_ty) {
						return;
					}
					let leave = if reverse { fe } else { fs };
					out.push((PolyRef { tile_key: dst_tk, poly1: dst_poly }, leave, leave, false, false, Some((oi, rev_dir))));
				};

				if !reverse {
					if l.from_tile_key() == u.tile_key && l.from_poly == u.poly1 {
						try_dir(false);
					}
					if l.is_bidir() && l.to_tile_key() == u.tile_key && l.to_poly == u.poly1 {
						try_dir(true);
					}
				} else {
					if l.to_tile_key() == u.tile_key && l.to_poly == u.poly1 {
						try_dir(false);
					}
					if l.is_bidir() && l.from_tile_key() == u.tile_key && l.from_poly == u.poly1 {
						try_dir(true);
					}
				}
			}
		}
	}

	/// Tier-1 Line-Projected Entry-Point A*.
	/// Returns `(found, escalated, expansions)` where `found = Some((steps, cost))`.
	fn local_astar(
		&self,
		start_pr: PolyRef,
		start_pt: [f64; 3],
		goal_pr: PolyRef,
		goal_pt: [f64; 3],
		opts: &SearchOpts,
		tile_box: Option<(i32, i32, i32, i32)>,
		max_exp: usize,
	) -> (Option<(Vec<CorridorStep>, f64)>, bool, usize) {
		let eff_water = if opts.water_walking { 1.0 } else { opts.swim_factor.max(1.0) };
		let h_min = opts.style.min_mult().min(eff_water);
		let shore_pen = Self::shore_penalty(opts);

		let heur = |p: [f64; 3]| -> f64 { ((goal_pt[0] - p[0]).powi(2) + (goal_pt[1] - p[1]).powi(2)).sqrt() * h_min };

		let mut g_score: FxHashMap<PolyRef, f64> = FxHashMap::default();
		let mut f_score: FxHashMap<PolyRef, f64> = FxHashMap::default();
		let mut entry_pt: FxHashMap<PolyRef, [f64; 3]> = FxHashMap::default();
		let mut parent: FxHashMap<PolyRef, (PolyRef, CorridorStep)> = FxHashMap::default();
		let mut heap: BinaryHeap<AStarNode> = BinaryHeap::new();

		if start_pr == goal_pr {
			let rt_g = &self.tiles[&start_pr.tile_key];
			if rt_g.tile.polys[start_pr.poly1 as usize - 1].area_code == area_code::RUTSCH && !crate::cost::slide_step(goal_pt[2] - start_pt[2]) {
				return (None, false, 1);
			}
			let w_g = self.poly_weight(rt_g, (start_pr.poly1 - 1) as usize, start_pt, opts, start_pt, Some(goal_pt));
			let tail = ((goal_pt[0] - start_pt[0]).powi(2) + (goal_pt[1] - start_pt[1]).powi(2) + (goal_pt[2] - start_pt[2]).powi(2)).sqrt();
			return (Some((Vec::new(), tail * w_g)), false, 1);
		}

		let f0 = heur(start_pt);
		g_score.insert(start_pr, 0.0);
		f_score.insert(start_pr, f0);
		entry_pt.insert(start_pr, start_pt);
		heap.push(AStarNode { f: f0, g: 0.0, pr: start_pr });

		let mut nbrs = Vec::with_capacity(16);
		let mut expansions = 0usize;
		let mut best_goal_cost = f64::INFINITY;

		while let Some(AStarNode { f, g, pr: u }) = heap.pop() {
			if f >= best_goal_cost - 1e-6 {
				break;
			}
			if u == goal_pr {
				break;
			}
			if f > f_score.get(&u).copied().unwrap_or(f64::INFINITY) + 1e-6 {
				continue;
			}
			expansions += 1;
			if expansions > max_exp {
				return (None, true, expansions);
			}

			let eu = entry_pt[&u];
			let rt_u = &self.tiles[&u.tile_key];
			let upi = (u.poly1 - 1) as usize;
			let u_poly = &rt_u.tile.polys[upi];
			let u_water = attr::base_class(u_poly.attr) == attr::WATER;
			let w_u = self.poly_weight(rt_u, upi, eu, opts, start_pt, Some(goal_pt));

			self.neighbors_of(u, tile_box, false, opts, &mut nbrs);
			for &(v, pr_r, pr_l, r_wall, l_wall, om) in &nbrs {
				let Some(rt_v) = self.tiles.get(&v.tile_key) else { continue };
				let vpi = (v.poly1 - 1) as usize;
				let v_poly = &rt_v.tile.polys[vpi];
				let v_water = attr::base_class(v_poly.attr) == attr::WATER;

				let (ev, step_cost) = if let Some((oi, rev_dir)) = om {
					let l = &self.offmesh[oi];
					let (fs, fe) = if rev_dir {
						([l.ex as f64, l.ey as f64, l.ez as f64], [l.sx as f64, l.sy as f64, l.sz as f64])
					} else {
						([l.sx as f64, l.sy as f64, l.sz as f64], [l.ex as f64, l.ey as f64, l.ez as f64])
					};
					let d_approach = ((fs[0] - eu[0]).powi(2) + (fs[1] - eu[1]).powi(2) + (fs[2] - eu[2]).powi(2)).sqrt();
					let link_cost = Self::offmesh_link_cost(l, fs, fe, opts);
					(fe, d_approach * w_u + link_cost)
				} else {
					let ev = Self::project_portal_entry(eu, pr_r, pr_l, Some(goal_pt));
					let dx = ev[0] - eu[0];
					let dy = ev[1] - eu[1];
					let dz = ev[2] - eu[2];
					let flat = (dx * dx + dy * dy).sqrt();
					let d3 = (dx * dx + dy * dy + dz * dz).sqrt();
					if u_poly.area_code == area_code::RUTSCH && !slide_portal(v_poly.area_code, dz) {
						continue;
					}
					let mut m = w_u;
					if u_poly.area_code == area_code::HANG && flat > 1e-3 && dz > HANG_UPHILL_TAN * flat {
						m *= HANG_UPHILL_MULT;
					}
					let shore = if !u_water && v_water { shore_pen } else { 0.0 };
					(ev, d3 * m + shore)
				};

				let ng = g + step_cost;
				if v == goal_pr {
					if v_poly.area_code == area_code::RUTSCH && !crate::cost::slide_step(goal_pt[2] - ev[2]) {
						continue;
					}
					let w_g = self.poly_weight(rt_v, vpi, ev, opts, start_pt, Some(goal_pt));
					let tail = ((goal_pt[0] - ev[0]).powi(2) + (goal_pt[1] - ev[1]).powi(2) + (goal_pt[2] - ev[2]).powi(2)).sqrt();
					let tot = ng + tail * w_g;
					if tot + 1e-4 < best_goal_cost {
						best_goal_cost = tot;
						g_score.insert(v, ng);
						f_score.insert(v, tot);
						entry_pt.insert(v, ev);
						parent.insert(v, (u, CorridorStep { poly: v, portal_r: pr_r, portal_l: pr_l, r_wall, l_wall, offmesh: om }));
						heap.push(AStarNode { f: tot, g: ng, pr: v });
					}
				} else {
					// Wide-polygon `f = g + h` domination (matches `LocalAStar.lua::relaxNode`) so a lower-g
					// entry on the far back edge of a 40 yd city polygon can never clobber a closer-to-goal entry!
					let nf = ng + heur(ev);
					if nf + 1e-3 < f_score.get(&v).copied().unwrap_or(f64::INFINITY) {
						g_score.insert(v, ng);
						f_score.insert(v, nf);
						entry_pt.insert(v, ev);
						parent.insert(v, (u, CorridorStep { poly: v, portal_r: pr_r, portal_l: pr_l, r_wall, l_wall, offmesh: om }));
						heap.push(AStarNode { f: nf, g: ng, pr: v });
					}
				}
			}
		}

		if best_goal_cost.is_finite() {
			let mut steps = Vec::new();
			let mut cur = goal_pr;
			while let Some(&(par, step)) = parent.get(&cur) {
				steps.push(step);
				cur = par;
			}
			steps.reverse();
			return (Some((steps, best_goal_cost)), false, expansions);
		}

		(None, false, expansions)
	}

	/// Exact local single-source Dijkstra (forward or reverse) mirroring `Local.DijkstraTargets` in `LocalAStar.lua`.
	fn local_dijkstra_targets(
		&self,
		start_pr: PolyRef,
		start_pt: [f64; 3],
		targets: &[(u16, PolyRef, [f64; 3])],
		opts: &SearchOpts,
		reverse: bool,
		tile_box: Option<(i32, i32, i32, i32)>,
		max_exp: usize,
	) -> (FxHashMap<u16, (f64, f64)>, usize) {
		let mut out: FxHashMap<u16, (f64, f64)> = FxHashMap::default();
		if targets.is_empty() {
			return (out, 0);
		}
		let mut by_pr: FxHashMap<PolyRef, Vec<(u16, [f64; 3])>> = FxHashMap::default();
		let mut remaining = 0usize;
		for &(id, pr, pt) in targets {
			by_pr.entry(pr).or_default().push((id, pt));
			remaining += 1;
		}
		let shore_pen = Self::shore_penalty(opts);

		let mut g_score: FxHashMap<PolyRef, f64> = FxHashMap::default();
		let mut y_score: FxHashMap<PolyRef, f64> = FxHashMap::default();
		let mut entry_pt: FxHashMap<PolyRef, [f64; 3]> = FxHashMap::default();
		let mut heap: BinaryHeap<AStarNode> = BinaryHeap::new();

		g_score.insert(start_pr, 0.0);
		y_score.insert(start_pr, 0.0);
		entry_pt.insert(start_pr, start_pt);
		heap.push(AStarNode { f: 0.0, g: 0.0, pr: start_pr });

		let mut nbrs = Vec::with_capacity(16);
		let mut expansions = 0usize;

		while remaining > 0 {
			let Some(AStarNode { g, pr: u, .. }) = heap.pop() else { break };
			if g > g_score.get(&u).copied().unwrap_or(f64::INFINITY) + 1e-6 {
				continue;
			}
			expansions += 1;
			if expansions > max_exp {
				break;
			}

			let eu = entry_pt[&u];
			let uy = y_score[&u];
			let rt_u = &self.tiles[&u.tile_key];
			let upi = (u.poly1 - 1) as usize;
			let w_u = self.poly_weight(rt_u, upi, eu, opts, start_pt, None);

			if let Some(bucket) = by_pr.get(&u) {
				for &(tid, tpt) in bucket {
					if rt_u.tile.polys[upi].area_code == area_code::RUTSCH && !crate::cost::slide_step(if reverse { eu[2] - tpt[2] } else { tpt[2] - eu[2] }) {
						continue;
					}
					if let std::collections::hash_map::Entry::Vacant(e) = out.entry(tid) {
						let clen = ((tpt[0] - eu[0]).powi(2) + (tpt[1] - eu[1]).powi(2) + (tpt[2] - eu[2]).powi(2)).sqrt();
						e.insert((g + clen * w_u, uy + clen));
						remaining -= 1;
					}
				}
			}
			if remaining == 0 {
				break;
			}

			let u_poly = &rt_u.tile.polys[upi];
			let u_water = attr::base_class(u_poly.attr) == attr::WATER;

			self.neighbors_of(u, tile_box, reverse, opts, &mut nbrs);
			for &(v, pr_r, pr_l, _, _, om) in &nbrs {
				let Some(rt_v) = self.tiles.get(&v.tile_key) else { continue };
				let vpi = (v.poly1 - 1) as usize;
				let v_poly = &rt_v.tile.polys[vpi];
				let v_water = attr::base_class(v_poly.attr) == attr::WATER;

				let (ev, step_len, step_cost) = if let Some((oi, rev_dir)) = om {
					let l = &self.offmesh[oi];
					let (fs, fe) = if rev_dir {
						([l.ex as f64, l.ey as f64, l.ez as f64], [l.sx as f64, l.sy as f64, l.sz as f64])
					} else {
						([l.sx as f64, l.sy as f64, l.sz as f64], [l.ex as f64, l.ey as f64, l.ez as f64])
					};
					let (leave, arrive) = if reverse { (fe, fs) } else { (fs, fe) };
					let d_app = ((leave[0] - eu[0]).powi(2) + (leave[1] - eu[1]).powi(2) + (leave[2] - eu[2]).powi(2)).sqrt();
					let d_link = ((fe[0] - fs[0]).powi(2) + (fe[1] - fs[1]).powi(2) + (fe[2] - fs[2]).powi(2)).sqrt();
					let link_cost = Self::offmesh_link_cost(l, fs, fe, opts);
					(arrive, d_app + d_link, d_app * w_u + link_cost)
				} else {
					let ev = Self::project_portal_entry(eu, pr_r, pr_l, None);
					let dx = ev[0] - eu[0];
					let dy = ev[1] - eu[1];
					let dz = ev[2] - eu[2];
					let flat = (dx * dx + dy * dy).sqrt();
					let d3 = (dx * dx + dy * dy + dz * dz).sqrt();
					if u_poly.area_code == area_code::RUTSCH && !slide_portal(v_poly.area_code, if reverse { -dz } else { dz }) {
						continue;
					}
					let mut m = w_u;
					if u_poly.area_code == area_code::HANG && flat > 1e-3 {
						let fwd_dz = if reverse { -dz } else { dz };
						if fwd_dz > HANG_UPHILL_TAN * flat {
							m *= HANG_UPHILL_MULT;
						}
					}
					let shore = if shore_pen > 0.0 {
						if !reverse {
							if !u_water && v_water {
								shore_pen
							} else {
								0.0
							}
						} else if u_water && !v_water {
							shore_pen
						} else {
							0.0
						}
					} else {
						0.0
					};
					(ev, d3, d3 * m + shore)
				};

				let ng = g + step_cost;
				if ng + 1e-3 < g_score.get(&v).copied().unwrap_or(f64::INFINITY) {
					g_score.insert(v, ng);
					y_score.insert(v, uy + step_len);
					entry_pt.insert(v, ev);
					heap.push(AStarNode { f: ng, g: ng, pr: v });
				}
			}
		}

		(out, expansions)
	}

	/// 6-iteration Golden-Section 1D Snell Refraction on cost-transition portal `[a, b]`.
	fn snell_portal_point(prev: [f64; 3], next: [f64; 3], a: [f64; 3], b: [f64; 3], w1: f64, w2: f64) -> [f64; 3] {
		let dx = b[0] - a[0];
		let dy = b[1] - a[1];
		let dz = b[2] - a[2];
		let eval = |t: f64| -> f64 {
			let px = a[0] + t * dx;
			let py = a[1] + t * dy;
			let d1 = ((px - prev[0]).powi(2) + (py - prev[1]).powi(2)).sqrt();
			let d2 = ((next[0] - px).powi(2) + (next[1] - py).powi(2)).sqrt();
			w1 * d1 + w2 * d2
		};
		let mut lo = 0.0;
		let mut hi = 1.0;
		let mut c = hi - INV_PHI * (hi - lo);
		let mut d = lo + INV_PHI * (hi - lo);
		let mut fc = eval(c);
		let mut fd = eval(d);
		for _ in 0..6 {
			if fc < fd {
				hi = d;
				d = c;
				fd = fc;
				c = hi - INV_PHI * (hi - lo);
				fc = eval(c);
			} else {
				lo = c;
				c = d;
				fc = fd;
				d = lo + INV_PHI * (hi - lo);
				fd = eval(d);
			}
		}
		let t = 0.5 * (lo + hi);
		[a[0] + t * dx, a[1] + t * dy, a[2] + t * dz]
	}

	/// Clearance-inset 3D SSFA over a contiguous walking portal run (`R = vA, L = vB` in WoW CCW).
	fn ssfa_run(start: [f64; 3], goal: [f64; 3], portals: &[([f64; 3], [f64; 3], bool, bool)]) -> Vec<[f64; 3]> {
		let mut pts_r: Vec<[f64; 3]> = Vec::with_capacity(portals.len() + 2);
		let mut pts_l: Vec<[f64; 3]> = Vec::with_capacity(portals.len() + 2);
		pts_r.push(start);
		pts_l.push(start);
		for &(r, l, rw, lw) in portals {
			let dx = l[0] - r[0];
			let dy = l[1] - r[1];
			let dz = l[2] - r[2];
			let w = (dx * dx + dy * dy).sqrt();
			let (ir, il) = if w > 1e-4 {
				let dr = if rw { WALL_INSET_MAX_YD.min(WALL_INSET_FRAC * w) / w } else { 0.0 };
				let dl = if lw { WALL_INSET_MAX_YD.min(WALL_INSET_FRAC * w) / w } else { 0.0 };
				([r[0] + dx * dr, r[1] + dy * dr, r[2] + dz * dr], [l[0] - dx * dl, l[1] - dy * dl, l[2] - dz * dl])
			} else {
				(r, l)
			};
			pts_r.push(ir);
			pts_l.push(il);
		}
		pts_r.push(goal);
		pts_l.push(goal);

		let n = pts_r.len();
		let mut out = vec![start];
		let mut apex = start;
		let mut left = pts_l[1];
		let mut right = pts_r[1];
		let mut left_i = 1usize;
		let mut right_i = 1usize;

		let mut i = 1usize;
		while i < n {
			let l = pts_l[i];
			let r = pts_r[i];

			// Update right side of funnel (in WoW CCW: cross2d(apex, right, r) >= 0 means r is inward/left of right).
			if cross2d(apex[0], apex[1], right[0], right[1], r[0], r[1]) >= 0.0 {
				if (apex[0] == right[0] && apex[1] == right[1]) || cross2d(apex[0], apex[1], left[0], left[1], r[0], r[1]) < 0.0 {
					right = r;
					right_i = i;
				} else {
					// Right crossed over left -> commit left as new apex!
					out.push(left);
					apex = left;
					let apex_i = left_i;
					left = apex;
					right = apex;
					left_i = apex_i;
					right_i = apex_i;
					i = apex_i + 1;
					continue;
				}
			}

			// Update left side of funnel (cross2d(apex, left, l) <= 0 means l is inward/right of left).
			if cross2d(apex[0], apex[1], left[0], left[1], l[0], l[1]) <= 0.0 {
				if (apex[0] == left[0] && apex[1] == left[1]) || cross2d(apex[0], apex[1], right[0], right[1], l[0], l[1]) > 0.0 {
					left = l;
					left_i = i;
				} else {
					// Left crossed over right -> commit right as new apex!
					out.push(right);
					apex = right;
					let apex_i = right_i;
					left = apex;
					right = apex;
					left_i = apex_i;
					right_i = apex_i;
					i = apex_i + 1;
					continue;
				}
			}
			i += 1;
		}
		if out.last().is_none_or(|p| ((p[0] - goal[0]).powi(2) + (p[1] - goal[1]).powi(2)).sqrt() > 0.05) {
			out.push(goal);
		}
		out
	}

	/// Convert a corridor into final 3D waypoints with off-mesh segmentation, inset SSFA, Snell refraction, and crest Z.
	fn funnel_corridor(&self, start_pr: PolyRef, start_pt: [f64; 3], goal_pt: [f64; 3], corridor: &[CorridorStep], opts: &SearchOpts) -> (Vec<Waypoint>, f64, f64, Vec<String>) {
		let mut waypoints: Vec<Waypoint> = Vec::new();
		let mut wet_yards = 0.0;
		let mut hubs_seen: FxHashSet<String> = FxHashSet::default();

		// Split corridor on off-mesh links into continuous walking segments.
		let mut seg_start = start_pt;
		let mut seg_start_poly = start_pr;
		let mut seg_steps: Vec<CorridorStep> = Vec::new();

		let flush_walk_seg = |this: &Self, s_poly: PolyRef, s_pt: [f64; 3], e_pt: [f64; 3], steps: &[CorridorStep], waypoints: &mut Vec<Waypoint>, wet_yards: &mut f64| {
			// Partition walk segment at cost-transition boundaries for 1D Snell refraction.
			let mut portals: Vec<([f64; 3], [f64; 3], bool, bool)> = Vec::with_capacity(steps.len());
			let mut weights: Vec<f64> = Vec::with_capacity(steps.len() + 1);
			let rt0 = &this.tiles[&s_poly.tile_key];
			let p0i = (s_poly.poly1 - 1) as usize;
			weights.push(this.poly_weight(rt0, p0i, rt0.poly_centroids[p0i], opts, start_pt, Some(goal_pt)));
			for st in steps {
				portals.push((st.portal_r, st.portal_l, st.r_wall, st.l_wall));
				let rtv = &this.tiles[&st.poly.tile_key];
				let pvi = (st.poly.poly1 - 1) as usize;
				weights.push(this.poly_weight(rtv, pvi, rtv.poly_centroids[pvi], opts, start_pt, Some(goal_pt)));
			}

			// Run SSFA over uniform-weight sub-runs and relax cost-transition crossings via Snell!
			let mut raw_pts: Vec<[f64; 3]> = Vec::new();
			let mut splits: Vec<usize> = Vec::new();
			for k in 0..portals.len() {
				if (weights[k] - weights[k + 1]).abs() > 0.05 {
					splits.push(k);
				}
			}

			if splits.is_empty() {
				raw_pts = Self::ssfa_run(s_pt, e_pt, &portals);
			} else {
				// Initial anchor midpoints at each cost transition, then 2 Gauss-Seidel Snell passes.
				let mut anchors: Vec<[f64; 3]> = splits
					.iter()
					.map(|&k| {
						let (r, l, _, _) = portals[k];
						[0.5 * (r[0] + l[0]), 0.5 * (r[1] + l[1]), 0.5 * (r[2] + l[2])]
					})
					.collect();
				for _pass in 0..2 {
					for (si, &k) in splits.iter().enumerate() {
						let prev = if si == 0 { s_pt } else { anchors[si - 1] };
						let next = if si + 1 == splits.len() { e_pt } else { anchors[si + 1] };
						let (r, l, _, _) = portals[k];
						anchors[si] = Self::snell_portal_point(prev, next, r, l, weights[k], weights[k + 1]);
					}
				}
				let mut sub_start = s_pt;
				let mut prev_k = 0usize;
				for (si, &k) in splits.iter().enumerate() {
					let sub = Self::ssfa_run(sub_start, anchors[si], &portals[prev_k..k]);
					if raw_pts.is_empty() {
						raw_pts.extend(sub);
					} else {
						raw_pts.extend(sub.into_iter().skip(1));
					}
					sub_start = anchors[si];
					prev_k = k + 1;
				}
				let tail = Self::ssfa_run(sub_start, e_pt, &portals[prev_k..]);
				if raw_pts.is_empty() {
					raw_pts.extend(tail);
				} else {
					raw_pts.extend(tail.into_iter().skip(1));
				}
			}

			// Crest/ramp Z preservation + 40 yd outdoor span subdivision + wet/covered tagging.
			for (idx, pt) in raw_pts.iter().enumerate() {
				if idx > 0 {
					let prev = raw_pts[idx - 1];
					let dxy = ((pt[0] - prev[0]).powi(2) + (pt[1] - prev[1]).powi(2)).sqrt();
					let subs = (dxy / MAX_OUTDOOR_SPAN_YD).ceil().max(1.0) as usize;
					for s in 1..subs {
						let t = s as f64 / subs as f64;
						let mx = prev[0] + (pt[0] - prev[0]) * t;
						let my = prev[1] + (pt[1] - prev[1]) * t;
						let mut mz = prev[2] + (pt[2] - prev[2]) * t;
						let mut cov = false;
						let mut cls = 0u8;
						let hits = this.surfaces_at(mx, my);
						if let Some(h) = hits.iter().min_by(|a, b| (a.z - mz).abs().total_cmp(&(b.z - mz).abs())) {
							mz = h.z;
							cov = (h.flags & SURFACE_INDOOR) != 0;
							if (h.flags & SURFACE_WATER) != 0 && !opts.water_walking {
								cls = 2;
							}
						}
						waypoints.push(Waypoint { map: this.map_id, x: mx, y: my, z: mz, covered: cov, boarding: false, chokepoint_idx: 0, cls });
					}
				}
				let hits = this.surfaces_at(pt[0], pt[1]);
				let best_h = hits.iter().min_by(|a, b| (a.z - pt[2]).abs().total_cmp(&(b.z - pt[2]).abs()));
				let cov = best_h.is_some_and(|h| (h.flags & SURFACE_INDOOR) != 0);
				let is_wet = best_h.is_some_and(|h| (h.flags & SURFACE_WATER) != 0) && !opts.water_walking;
				if idx > 0 && is_wet {
					let prev = raw_pts[idx - 1];
					*wet_yards += ((pt[0] - prev[0]).powi(2) + (pt[1] - prev[1]).powi(2)).sqrt();
				}
				let cls = if is_wet {
					2
				} else if cov {
					5
				} else {
					0
				};
				if waypoints.last().is_none_or(|w| ((w.x - pt[0]).powi(2) + (w.y - pt[1]).powi(2) + (w.z - pt[2]).powi(2)).sqrt() > 0.05) {
					waypoints.push(Waypoint { map: this.map_id, x: pt[0], y: pt[1], z: pt[2], covered: cov, boarding: false, chokepoint_idx: 0, cls });
				}
			}
		};

		for &step in corridor {
			if let Some((oi, rev)) = step.offmesh {
				let l = &self.offmesh[oi];
				let (sp, ep) = if rev {
					([l.ex as f64, l.ey as f64, l.ez as f64], [l.sx as f64, l.sy as f64, l.sz as f64])
				} else {
					([l.sx as f64, l.sy as f64, l.sz as f64], [l.ex as f64, l.ey as f64, l.ez as f64])
				};
				flush_walk_seg(self, seg_start_poly, seg_start, sp, &seg_steps, &mut waypoints, &mut wet_yards);
				if let Some(last) = waypoints.last_mut() {
					if l.move_type == move_type::LIFT {
						last.boarding = true;
						last.chokepoint_idx = l.chokepoint_idx;
					}
				}
				waypoints.push(Waypoint {
					map: self.map_id,
					x: ep[0],
					y: ep[1],
					z: ep[2],
					covered: false,
					boarding: false,
					chokepoint_idx: l.chokepoint_idx,
					cls: move_type::waypoint_cls(l.move_type),
				});
				if l.move_type == move_type::DIVE && !opts.water_walking {
					wet_yards += ((ep[0] - sp[0]).powi(2) + (ep[1] - sp[1]).powi(2) + (ep[2] - sp[2]).powi(2)).sqrt();
				}
				seg_steps.clear();
				seg_start = ep;
				seg_start_poly = step.poly;
			} else {
				seg_steps.push(step);
			}
		}
		flush_walk_seg(self, seg_start_poly, seg_start, goal_pt, &seg_steps, &mut waypoints, &mut wet_yards);

		// Compute geometric yards + hostile hubs crossed.
		let mut yards = 0.0;
		for w in waypoints.windows(2) {
			yards += ((w[1].x - w[0].x).powi(2) + (w[1].y - w[0].y).powi(2) + (w[1].z - w[0].z).powi(2)).sqrt();
		}
		if opts.profile != Profile::Neutral {
			for wp in &waypoints {
				for h in &self.hubs {
					let hostile = (opts.profile == Profile::Horde && h.side == "Alliance") || (opts.profile == Profile::Alliance && h.side == "Horde");
					if !hostile {
						continue;
					}
					if h.disks.iter().any(|d| (wp.x - d[0]).powi(2) + (wp.y - d[1]).powi(2) <= d[2] * d[2]) {
						hubs_seen.insert(forge_nav::pack::js_str(&h.name));
					}
				}
			}
		}
		let mut hubs_crossed: Vec<String> = hubs_seen.into_iter().collect();
		hubs_crossed.sort();
		(waypoints, yards, wet_yards, hubs_crossed)
	}

	#[inline]
	fn macro_span(&self) -> i32 {
		(self.macro_graph.macro_span as i32).max(1)
	}

	#[inline]
	fn macro_cell_box(&self, tx: i32, ty: i32, pad: i32) -> (i32, i32, i32, i32) {
		let span = self.macro_span();
		let cx = tx.div_euclid(span);
		let cy = ty.div_euclid(span);
		(cx * span - pad, (cx + 1) * span - 1 + pad, cy * span - pad, (cy + 1) * span - 1 + pad)
	}

	#[inline]
	fn union_box(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> (i32, i32, i32, i32) {
		(a.0.min(b.0), a.1.max(b.1), a.2.min(b.2), a.3.max(b.3))
	}

	/// Gather macro portals in the `macro_span x macro_span` macro cell of `(tx, ty)` (and 3x3 ring if empty or `wide`).
	fn collect_cell_portals(&self, tx: i32, ty: i32, wide: bool) -> Vec<(u16, PolyRef, [f64; 3])> {
		let span = self.macro_span();
		let ck = macro_cell_of_tile_span(tx, ty, span);
		let (cx, cy) = chunk_xy(ck);
		let mut out = Vec::new();
		if let Some((first, count)) = self.macro_graph.chunk_nodes(ck) {
			for u1 in first..(first + count) {
				let n = &self.macro_graph.nodes[u1 as usize - 1];
				let pr = PolyRef { tile_key: tile_key(n.tx as i32, n.ty as i32), poly1: n.poly };
				out.push((u1, pr, n.world(self.orig_wx, self.orig_wy)));
			}
			if !wide && !out.is_empty() {
				return out;
			}
		}
		for dx in -1..=1i32 {
			for dy in -1..=1i32 {
				if dx == 0 && dy == 0 {
					continue;
				}
				let nck = (((cx + dx + 32768) as u32) << 16) | ((cy + dy + 32768) as u32 & 0xFFFF);
				if let Some((first, count)) = self.macro_graph.chunk_nodes(nck) {
					for u1 in first..(first + count) {
						let n = &self.macro_graph.nodes[u1 as usize - 1];
						let pr = PolyRef { tile_key: tile_key(n.tx as i32, n.ty as i32), poly1: n.poly };
						out.push((u1, pr, n.world(self.orig_wx, self.orig_wy)));
					}
				}
			}
		}
		out
	}

	/// Pick the nearest macro node (1-based) to world point `pt` inside its macro cell (or 3x3 neighbor cells).
	pub fn nearest_macro_nodes(&self, pt: [f64; 3], max_nodes: usize) -> Vec<(u16, f64)> {
		let (tx, ty) = world_to_tile(self.orig_wx, self.orig_wy, pt[0], pt[1]);
		let span = self.macro_span();
		let ck = macro_cell_of_tile_span(tx, ty, span);
		let (cx, cy) = chunk_xy(ck);
		let mut cands: Vec<(u16, f64)> = Vec::new();
		for r in 0..=1i32 {
			for dx in -r..=r {
				for dy in -r..=r {
					if r > 0 && dx.abs() < r && dy.abs() < r {
						continue;
					}
					let nck = (((cx + dx + 32768) as u32) << 16) | ((cy + dy + 32768) as u32 & 0xFFFF);
					if let Some((first, count)) = self.macro_graph.chunk_nodes(nck) {
						for u1 in first..(first + count) {
							let n = &self.macro_graph.nodes[u1 as usize - 1];
							let nw = n.world(self.orig_wx, self.orig_wy);
							let d = ((nw[0] - pt[0]).powi(2) + (nw[1] - pt[1]).powi(2)).sqrt() + (nw[2] - pt[2]).abs() * 2.0;
							cands.push((u1, d));
						}
					}
				}
			}
			if !cands.is_empty() {
				break;
			}
		}
		cands.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
		cands.truncate(max_nodes);
		cands
	}

	/// Top-4 Active Landmark Directed ALT lower bound from `u1` to `goal1`.
	fn select_top4_landmarks(&self, style: usize, s1: u16, t1: u16) -> ([usize; 4], usize) {
		let nl = self.macro_graph.n_landmarks as usize;
		if nl == 0 {
			return ([0; 4], 0);
		}
		let mut scored: Vec<(i32, usize)> = (0..nl)
			.map(|k| {
				let (sf, st) = self.macro_graph.alt_dist(style, k, s1);
				let (tf, tt) = self.macro_graph.alt_dist(style, k, t1);
				let mut lb = 0i32;
				if sf < 65535 && tf < 65535 {
					lb = lb.max(tf as i32 - sf as i32 - 1);
				}
				if st < 65535 && tt < 65535 {
					lb = lb.max(st as i32 - tt as i32 - 1);
				}
				(lb, k)
			})
			.collect();
		scored.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
		let cnt = nl.min(4);
		let mut top = [0usize; 4];
		for i in 0..cnt {
			top[i] = scored[i].1;
		}
		(top, cnt)
	}

	#[inline]
	fn eval_alt_top4(&self, style: usize, top: &[usize; 4], cnt: usize, u1: u16, t1: u16) -> f64 {
		let mut best = 0i32;
		for &k in &top[..cnt] {
			let (uf, ut) = self.macro_graph.alt_dist(style, k, u1);
			let (tf, tt) = self.macro_graph.alt_dist(style, k, t1);
			if uf < 65535 && tf < 65535 {
				let d = tf as i32 - uf as i32 - 1;
				if d > best {
					best = d;
				}
			}
			if ut < 65535 && tt < 65535 {
				let d = ut as i32 - tt as i32 - 1;
				if d > best {
					best = d;
				}
			}
		}
		best as f64
	}

	/// Admissible macro ALT lower bound between two world points.
	pub fn macro_lower_bound(&self, from: [f64; 3], to: [f64; 3], style: Style) -> Option<f64> {
		if self.macro_graph.nodes.is_empty() || self.macro_graph.n_landmarks == 0 {
			return None;
		}
		let s = self.nearest_macro_nodes(from, 1);
		let t = self.nearest_macro_nodes(to, 1);
		let (s1, sd) = *s.first()?;
		let (t1, td) = *t.first()?;
		let s_idx = style as usize;
		let (top, cnt) = self.select_top4_landmarks(s_idx, s1, t1);
		let lb = self.eval_alt_top4(s_idx, &top, cnt, s1, t1);
		Some((lb - (sd + td) * 1.2).max(0.0))
	}

	/// Tier-2 Macro Graph A* from pre-attached `(node1, attach_cost, attach_yards)` start/goal lists.
	fn macro_astar_attached(&self, starts: &[(u16, f64, f64)], goals: &[(u16, f64, f64)], to: [f64; 3], opts: &SearchOpts) -> Option<(Vec<u16>, f64, f64, usize)> {
		let mg = &self.macro_graph;
		if mg.nodes.is_empty() || starts.is_empty() || goals.is_empty() {
			return None;
		}
		let mut goal_map: FxHashMap<u16, (f64, f64)> = FxHashMap::default();
		let mut primary_goal = goals[0].0;
		let mut primary_gc = goals[0].1;
		for &(g1, gc, gy) in goals {
			if gc < primary_gc {
				primary_gc = gc;
				primary_goal = g1;
			}
			goal_map
				.entry(g1)
				.and_modify(|e| {
					if gc < e.0 {
						*e = (gc, gy);
					}
				})
				.or_insert((gc, gy));
		}
		let rep_start = starts.iter().min_by(|a, b| a.1.total_cmp(&b.1)).map(|x| x.0).unwrap_or(starts[0].0);
		let s_idx = opts.style as usize;
		let (top, cnt) = self.select_top4_landmarks(s_idx, rep_start, primary_goal);
		let weights = opts.style.macro_weights(opts.profile, opts.swim_factor, opts.water_walking, opts.home_hub);
		let eff_water = if opts.water_walking { 1.0 } else { opts.swim_factor.max(1.0) };
		let h_min = opts.style.min_mult().min(eff_water);
		let shore_pen = Self::shore_penalty(opts);

		let h_multi = |v1: u16| -> f64 {
			let vw = mg.nodes[v1 as usize - 1].world(self.orig_wx, self.orig_wy);
			let h_euc = ((to[0] - vw[0]).powi(2) + (to[1] - vw[1]).powi(2)).sqrt() * h_min;
			let mut best_alt = f64::INFINITY;
			for &(g1, gc, _) in goals {
				let h = self.eval_alt_top4(s_idx, &top, cnt, v1, g1) + gc;
				if h < best_alt {
					best_alt = h;
				}
			}
			if best_alt.is_finite() {
				h_euc.max(best_alt)
			} else {
				h_euc
			}
		};

		let mut g_score = vec![f64::INFINITY; mg.nodes.len() + 1];
		let mut y_score = vec![0.0f64; mg.nodes.len() + 1];
		let mut parent = vec![0u16; mg.nodes.len() + 1];
		let mut heap: BinaryHeap<MacroHeapItem> = BinaryHeap::new();

		for &(s1, sc, sy) in starts {
			if sc < g_score[s1 as usize] {
				g_score[s1 as usize] = sc;
				y_score[s1 as usize] = sy;
				heap.push(MacroHeapItem { f: sc + h_multi(s1), g: sc, node1: s1 });
			}
		}

		let mut expansions = 0usize;
		let mut best_goal_cost = f64::INFINITY;
		let mut best_goal_yards = 0.0;
		let mut best_goal_node = 0u16;

		while let Some(MacroHeapItem { f, g, node1: u1 }) = heap.pop() {
			if f >= best_goal_cost - 1e-6 {
				break;
			}
			if g > g_score[u1 as usize] + 1e-6 {
				continue;
			}
			if let Some(&(gc, gy)) = goal_map.get(&u1) {
				let tot = g + gc;
				if tot < best_goal_cost {
					best_goal_cost = tot;
					best_goal_yards = y_score[u1 as usize] + gy;
					best_goal_node = u1;
				}
			}
			expansions += 1;
			let u_node = &mg.nodes[u1 as usize - 1];
			let d_z1 = opts.danger.get(&u_node.zone_id).copied().unwrap_or(1.0);
			let u_is_water = (u_node.node_flags & macro_node_flags::IS_WATER) != 0;
			let mut off1 = u_node.edge_byte_off as usize;
			for _ in 0..u_node.out_deg {
				let e_off1 = off1 as u32;
				let Ok((e, next)) = decode_macro_edge(&mg.m_edges, off1) else { break };
				off1 = next;
				if (e.edge_flags & crate::cost::macro_edge_flags::IS_CROWD_DROP) != 0 && (!opts.allow_crowd_drops || opts.walk_only || matches!(opts.style, Style::Roads | Style::Safest)) {
					continue;
				}
				if opts.walk_only && (e.edge_flags & crate::cost::macro_edge_flags::IS_DROP) != 0 {
					continue;
				}
				if opts.no_lifts && (e.edge_flags & crate::cost::macro_edge_flags::IS_LIFT) != 0 {
					continue;
				}
				let d_z2 = if e.zone2 == 0 { d_z1 } else { opts.danger.get(&e.zone2).copied().unwrap_or(1.0) };
				let shore = if shore_pen > 0.0 && e.has_water_dist() && !u_is_water { shore_pen } else { 0.0 };
				let ec = (e.price(&weights, d_z1, d_z2) + shore) * self.macro_hazard_mult(e_off1, opts);
				let ng = g + ec;
				let v1 = e.dst_node;
				if ng + 1e-6 < g_score[v1 as usize] {
					g_score[v1 as usize] = ng;
					y_score[v1 as usize] = y_score[u1 as usize] + e.yards_half as f64 * 0.5;
					parent[v1 as usize] = u1;
					heap.push(MacroHeapItem { f: ng + h_multi(v1), g: ng, node1: v1 });
				}
			}
		}

		if best_goal_node == 0 {
			return None;
		}
		let mut path = Vec::new();
		let mut cur = best_goal_node;
		while cur != 0 {
			path.push(cur);
			cur = parent[cur as usize];
		}
		path.reverse();
		Some((path, best_goal_cost, best_goal_yards, expansions))
	}

	/// Tier-2 Macro Graph A* with Euclidean cell-portal attachment (used by `find_coarse`).
	fn macro_astar(&self, from: [f64; 3], to: [f64; 3], opts: &SearchOpts) -> Option<(Vec<u16>, f64, f64, usize)> {
		let (ftx, fty) = world_to_tile(self.orig_wx, self.orig_wy, from[0], from[1]);
		let (ttx, tty) = world_to_tile(self.orig_wx, self.orig_wy, to[0], to[1]);
		let sp = self.collect_cell_portals(ftx, fty, false);
		let gp = self.collect_cell_portals(ttx, tty, false);
		if sp.is_empty() || gp.is_empty() {
			return None;
		}
		let eff_water = if opts.water_walking { 1.0 } else { opts.swim_factor.max(1.0) };
		let h_min = opts.style.min_mult().min(eff_water);
		let starts: Vec<(u16, f64, f64)> = sp
			.iter()
			.map(|&(id, _, p)| {
				let d = ((p[0] - from[0]).powi(2) + (p[1] - from[1]).powi(2)).sqrt();
				(id, d * h_min, d)
			})
			.collect();
		let goals: Vec<(u16, f64, f64)> = gp
			.iter()
			.map(|&(id, _, p)| {
				let d = ((p[0] - to[0]).powi(2) + (p[1] - to[1]).powi(2)).sqrt();
				(id, d * h_min, d)
			})
			.collect();
		self.macro_astar_attached(&starts, &goals, to, opts)
	}

	/// `Path.FindCoarse` — fast Tier-2 Macro polyline sketch.
	pub fn find_coarse(&self, from: [f64; 3], to: [f64; 3], opts: &SearchOpts) -> Option<(Vec<Waypoint>, f64, f64, usize)> {
		let (nodes, cost, yards, exp) = self.macro_astar(from, to, opts)?;
		let mut pts = Vec::with_capacity(nodes.len() + 2);
		pts.push(Waypoint { map: self.map_id, x: from[0], y: from[1], z: from[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 });
		for u1 in nodes {
			let n = &self.macro_graph.nodes[u1 as usize - 1];
			let w = n.world(self.orig_wx, self.orig_wy);
			pts.push(Waypoint { map: self.map_id, x: w[0], y: w[1], z: w[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 });
		}
		pts.push(Waypoint { map: self.map_id, x: to[0], y: to[1], z: to[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 });
		Some((pts, cost, yards, exp))
	}

	/// `Path.FindMany` — O(1) forward or reverse Dijkstra on `MacroGraph` using `mRevOff`/`mRevEdges`.
	pub fn find_many(&self, from: [f64; 3], targets: &[[f64; 3]], opts: &SearchOpts, reverse: bool) -> Vec<Option<(f64, f64)>> {
		let mg = &self.macro_graph;
		if mg.nodes.is_empty() || targets.is_empty() {
			return vec![None; targets.len()];
		}
		let weights = opts.style.macro_weights(opts.profile, opts.swim_factor, opts.water_walking, opts.home_hub);
		let eff_water = if opts.water_walking { 1.0 } else { opts.swim_factor.max(1.0) };
		let h_min = opts.style.min_mult().min(eff_water);
		let shore_pen = Self::shore_penalty(opts);

		let attach_point = |pt: [f64; 3], rev_attach: bool| -> Vec<(u16, f64, f64)> {
			if let Some((pr, spt)) = self.snap_poly(pt[0], pt[1], Some(pt[2])) {
				let (tx, ty) = tile_xy(pr.tile_key);
				let portals = self.collect_cell_portals(tx, ty, false);
				let cbox = self.macro_cell_box(tx, ty, 2);
				let (m, _) = self.local_dijkstra_targets(pr, spt, &portals, opts, rev_attach, Some(cbox), 6_000);
				let mut res: Vec<(u16, f64, f64)> = m.into_iter().map(|(id, (c, y))| (id, c, y)).collect();
				if !res.is_empty() {
					return res;
				}
				let portals_w = self.collect_cell_portals(tx, ty, true);
				let cbox_w = self.macro_cell_box(tx, ty, self.macro_span() + 2);
				let (mw, _) = self.local_dijkstra_targets(pr, spt, &portals_w, opts, rev_attach, Some(cbox_w), 24_000);
				res = mw.into_iter().map(|(id, (c, y))| (id, c, y)).collect();
				if !res.is_empty() {
					return res;
				}
			}
			self.nearest_macro_nodes(pt, 6).into_iter().map(|(n1, d)| (n1, d * h_min, d)).collect()
		};

		let seeds = attach_point(from, reverse);
		if seeds.is_empty() {
			return vec![None; targets.len()];
		}

		let mut g_score = vec![f64::INFINITY; mg.nodes.len() + 1];
		let mut y_score = vec![0.0f64; mg.nodes.len() + 1];
		let mut heap: BinaryHeap<MacroHeapItem> = BinaryHeap::new();
		for &(s1, sc, sy) in &seeds {
			if sc < g_score[s1 as usize] {
				g_score[s1 as usize] = sc;
				y_score[s1 as usize] = sy;
				heap.push(MacroHeapItem { f: sc, g: sc, node1: s1 });
			}
		}

		while let Some(MacroHeapItem { g, node1: u1, .. }) = heap.pop() {
			if g > g_score[u1 as usize] + 1e-6 {
				continue;
			}
			if !reverse {
				let u_node = &mg.nodes[u1 as usize - 1];
				let d_z1 = opts.danger.get(&u_node.zone_id).copied().unwrap_or(1.0);
				let u_is_water = (u_node.node_flags & macro_node_flags::IS_WATER) != 0;
				let mut off1 = u_node.edge_byte_off as usize;
				for _ in 0..u_node.out_deg {
					let e_off1 = off1 as u32;
					let Ok((e, next)) = decode_macro_edge(&mg.m_edges, off1) else { break };
					off1 = next;
					if (e.edge_flags & crate::cost::macro_edge_flags::IS_CROWD_DROP) != 0 && (!opts.allow_crowd_drops || opts.walk_only || matches!(opts.style, Style::Roads | Style::Safest)) {
						continue;
					}
					if opts.walk_only && (e.edge_flags & crate::cost::macro_edge_flags::IS_DROP) != 0 {
						continue;
					}
					if opts.no_lifts && (e.edge_flags & crate::cost::macro_edge_flags::IS_LIFT) != 0 {
						continue;
					}
					let d_z2 = if e.zone2 == 0 { d_z1 } else { opts.danger.get(&e.zone2).copied().unwrap_or(1.0) };
					let shore = if shore_pen > 0.0 && e.has_water_dist() && !u_is_water { shore_pen } else { 0.0 };
					let ng = g + (e.price(&weights, d_z1, d_z2) + shore) * self.macro_hazard_mult(e_off1, opts);
					let v1 = e.dst_node;
					if ng + 1e-6 < g_score[v1 as usize] {
						g_score[v1 as usize] = ng;
						y_score[v1 as usize] = y_score[u1 as usize] + e.yards_half as f64 * 0.5;
						heap.push(MacroHeapItem { f: ng, g: ng, node1: v1 });
					}
				}
			} else {
				// Reverse search from goal `u1` backwards along incoming edges `src -> u1` priced in the FORWARD direction!
				let r0 = mg.rev_off[u1 as usize - 1] as usize;
				let r1 = mg.rev_off[u1 as usize] as usize;
				for &(src1, fwd_off1) in &mg.rev_edges[r0..r1] {
					let Ok((e, _)) = decode_macro_edge(&mg.m_edges, fwd_off1 as usize) else { continue };
					if (e.edge_flags & crate::cost::macro_edge_flags::IS_CROWD_DROP) != 0 && (!opts.allow_crowd_drops || opts.walk_only || matches!(opts.style, Style::Roads | Style::Safest)) {
						continue;
					}
					if opts.walk_only && (e.edge_flags & crate::cost::macro_edge_flags::IS_DROP) != 0 {
						continue;
					}
					if opts.no_lifts && (e.edge_flags & crate::cost::macro_edge_flags::IS_LIFT) != 0 {
						continue;
					}
					let src_node = &mg.nodes[src1 as usize - 1];
					let d_z1 = opts.danger.get(&src_node.zone_id).copied().unwrap_or(1.0);
					let d_z2 = if e.zone2 == 0 { d_z1 } else { opts.danger.get(&e.zone2).copied().unwrap_or(1.0) };
					let src_is_water = (src_node.node_flags & macro_node_flags::IS_WATER) != 0;
					let shore = if shore_pen > 0.0 && e.has_water_dist() && !src_is_water { shore_pen } else { 0.0 };
					let ng = g + (e.price(&weights, d_z1, d_z2) + shore) * self.macro_hazard_mult(fwd_off1, opts);
					if ng + 1e-6 < g_score[src1 as usize] {
						g_score[src1 as usize] = ng;
						y_score[src1 as usize] = y_score[u1 as usize] + e.yards_half as f64 * 0.5;
						heap.push(MacroHeapItem { f: ng, g: ng, node1: src1 });
					}
				}
			}
		}

		targets
			.iter()
			.map(|&t| {
				let cands = attach_point(t, !reverse);
				let mut best: Option<(f64, f64)> = None;
				for (n1, tc, ty) in cands {
					let g = g_score[n1 as usize];
					if g.is_finite() {
						let total_c = g + tc;
						let total_y = y_score[n1 as usize] + ty;
						if best.is_none_or(|b| total_c < b.0) {
							best = Some((total_c, total_y));
						}
					}
				}
				best
			})
			.collect()
	}

	/// Anchor-stepping corridor refinement matching `MacroGraph.lua::refineMacroCorridor` identically!
	fn refine_macro_corridor(
		&self,
		start_pr: PolyRef,
		start_pt: [f64; 3],
		goal_pr: PolyRef,
		goal_pt: [f64; 3],
		seq: &[u16],
		opts: &SearchOpts,
	) -> (Vec<Waypoint>, Option<f64>, f64, f64, Vec<String>, usize) {
		let mut points: Vec<Waypoint> = Vec::new();
		let mut total_cost = 0.0;
		let mut total_yards = 0.0;
		let mut total_wet = 0.0;
		let mut hubs_seen: FxHashSet<String> = FxHashSet::default();
		let mut total_exp = 0usize;
		let mut all_ok = true;

		let mut cur_pr = start_pr;
		let mut cur_pt = start_pt;

		let append_seg = |points: &mut Vec<Waypoint>, seg_pts: Vec<Waypoint>| {
			for wp in seg_pts {
				if points.last().is_none_or(|p| ((p.x - wp.x).powi(2) + (p.y - wp.y).powi(2) + (p.z - wp.z).powi(2)).sqrt() > 0.05) {
					points.push(wp);
				}
			}
		};

		let span = self.macro_span();
		let (stx0, sty0) = tile_xy(start_pr.tile_key);
		let start_ck = macro_cell_of_tile_span(stx0, sty0, span);
		let (gtx0, gty0) = tile_xy(goal_pr.tile_key);
		let goal_ck = macro_cell_of_tile_span(gtx0, gty0, span);

		let mut i = 0usize;
		let n_seq = seq.len();
		// Skip a first plain-walking border portal when both seq[0] and seq[1] sit in start's macro cell
		// (avoids backwards HPA* portal doglegs right at the player's start point).
		if n_seq >= 2 {
			let n0 = &self.macro_graph.nodes[seq[0] as usize - 1];
			let n1 = &self.macro_graph.nodes[seq[1] as usize - 1];
			if (n0.node_flags & macro_node_flags::IS_PORTAL) != 0
				&& (n0.node_flags & macro_node_flags::IS_LIFT) == 0
				&& macro_cell_of_tile_span(n0.tx as i32, n0.ty as i32, span) == start_ck
				&& macro_cell_of_tile_span(n1.tx as i32, n1.ty as i32, span) == start_ck
			{
				i = 1;
			}
		}
		while i < n_seq {
			let u1 = seq[i];
			let n1 = &self.macro_graph.nodes[u1 as usize - 1];
			if i + 1 == n_seq
				&& (n1.node_flags & macro_node_flags::IS_PORTAL) != 0
				&& (n1.node_flags & macro_node_flags::IS_LIFT) == 0
				&& macro_cell_of_tile_span(n1.tx as i32, n1.ty as i32, span) == goal_ck
			{
				let (ctx, cty) = tile_xy(cur_pr.tile_key);
				if macro_cell_of_tile_span(ctx, cty, span) == goal_ck {
					break;
				}
			}
			let mut target_node = n1;
			let mut skipped_tx_ty: Option<(i32, i32)> = None;

			// Collapse trivial 1-tile same-level cross-border walking portal pairs `(n1, n2)`.
			if i + 1 < n_seq {
				let n2 = &self.macro_graph.nodes[seq[i + 1] as usize - 1];
				if (n1.node_flags & macro_node_flags::IS_PORTAL) != 0
					&& (n2.node_flags & macro_node_flags::IS_PORTAL) != 0
					&& (n1.node_flags & macro_node_flags::IS_LIFT) == 0
					&& (n2.node_flags & macro_node_flags::IS_LIFT) == 0
					&& (n1.tx as i32 - n2.tx as i32).abs() + (n1.ty as i32 - n2.ty as i32).abs() == 1
					&& (n1.qz as i32 - n2.qz as i32).abs() <= 10
					&& macro_cell_of_tile_span(n1.tx as i32, n1.ty as i32, span) != macro_cell_of_tile_span(n2.tx as i32, n2.ty as i32, span)
				{
					skipped_tx_ty = Some((n1.tx as i32, n1.ty as i32));
					target_node = n2;
					i += 2;
				} else {
					i += 1;
				}
			} else {
				i += 1;
			}

			let dst_tk = tile_key(target_node.tx as i32, target_node.ty as i32);
			let dst_pr = PolyRef { tile_key: dst_tk, poly1: target_node.poly };
			let dst_pt = target_node.world(self.orig_wx, self.orig_wy);

			let valid_dst = self.tiles.get(&dst_tk).is_some_and(|rt| target_node.poly >= 1 && (target_node.poly as usize) <= rt.tile.polys.len());
			if !valid_dst {
				all_ok = false;
				append_seg(&mut points, vec![Waypoint { map: self.map_id, x: dst_pt[0], y: dst_pt[1], z: dst_pt[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 }]);
				cur_pt = dst_pt;
				continue;
			}

			let (ctx, cty) = tile_xy(cur_pr.tile_key);
			let mut box2 = Self::union_box(self.macro_cell_box(ctx, cty, 2), self.macro_cell_box(target_node.tx as i32, target_node.ty as i32, 2));
			if let Some((stx, sty)) = skipped_tx_ty {
				box2 = Self::union_box(box2, self.macro_cell_box(stx, sty, 2));
			}

			let (mut found, _, exp1) = self.local_astar(cur_pr, cur_pt, dst_pr, dst_pt, opts, Some(box2), 30_000);
			total_exp += exp1;
			if found.is_none() {
				let box7 = (box2.0 - 5, box2.1 + 5, box2.2 - 5, box2.3 + 5);
				let (f2, _, exp2) = self.local_astar(cur_pr, cur_pt, dst_pr, dst_pt, opts, Some(box7), 30_000);
				total_exp += exp2;
				found = f2;
			}

			if let Some((corridor, seg_cost)) = found {
				let (seg_pts, seg_yd, seg_wet, seg_hubs) = self.funnel_corridor(cur_pr, cur_pt, dst_pt, &corridor, opts);
				append_seg(&mut points, seg_pts);
				total_cost += seg_cost;
				total_yards += seg_yd;
				total_wet += seg_wet;
				for h in seg_hubs {
					hubs_seen.insert(h);
				}
			} else {
				all_ok = false;
				append_seg(&mut points, vec![Waypoint { map: self.map_id, x: dst_pt[0], y: dst_pt[1], z: dst_pt[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 }]);
			}
			cur_pr = dst_pr;
			cur_pt = dst_pt;
		}

		// Final leg from last macro portal to exact goal.
		let (ctx, cty) = tile_xy(cur_pr.tile_key);
		let (gtx, gty) = tile_xy(goal_pr.tile_key);
		let box2 = Self::union_box(self.macro_cell_box(ctx, cty, 2), self.macro_cell_box(gtx, gty, 2));
		let (mut found, _, exp1) = self.local_astar(cur_pr, cur_pt, goal_pr, goal_pt, opts, Some(box2), 30_000);
		total_exp += exp1;
		if found.is_none() {
			let box7 = (box2.0 - 5, box2.1 + 5, box2.2 - 5, box2.3 + 5);
			let (f2, _, exp2) = self.local_astar(cur_pr, cur_pt, goal_pr, goal_pt, opts, Some(box7), 30_000);
			total_exp += exp2;
			found = f2;
		}
		if let Some((corridor, seg_cost)) = found {
			let (seg_pts, seg_yd, seg_wet, seg_hubs) = self.funnel_corridor(cur_pr, cur_pt, goal_pt, &corridor, opts);
			append_seg(&mut points, seg_pts);
			total_cost += seg_cost;
			total_yards += seg_yd;
			total_wet += seg_wet;
			for h in seg_hubs {
				hubs_seen.insert(h);
			}
		} else {
			all_ok = false;
			append_seg(&mut points, vec![Waypoint { map: self.map_id, x: goal_pt[0], y: goal_pt[1], z: goal_pt[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 }]);
		}

		let mut hubs_crossed: Vec<String> = hubs_seen.into_iter().collect();
		hubs_crossed.sort();
		(points, if all_ok { Some(total_cost) } else { None }, total_yards, total_wet, hubs_crossed, total_exp)
	}

	/// Full 3D route search combining Tier-1 LocalAStar, Tier-2 MacroGraph portal attachment + anchor refinement, and SSFA Funnel.
	pub fn find_path(&self, from: [f64; 3], to: [f64; 3], opts: &SearchOpts) -> Option<RouteResult> {
		let route = self.search_path(from, to, opts)?;
		// A straightened chord can cross a boundary even when every portal
		// in the corridor is legal. Check the final walk as the addon does.
		for pair in route.points.windows(2) {
			let (a, b) = (&pair[0], &pair[1]);
			if crate::cuts::blocked(&self.cuts, [a.x, a.y, a.z], [b.x, b.y, b.z]) {
				return None;
			}
		}
		Some(route)
	}

	fn search_path(&self, from: [f64; 3], to: [f64; 3], opts: &SearchOpts) -> Option<RouteResult> {
		let (start_pr, start_pt) = self.snap_poly(from[0], from[1], Some(from[2]))?;
		let (goal_pr, goal_pt) = self.snap_poly(to[0], to[1], Some(to[2]))?;
		if start_pr == goal_pr {
			let d = ((goal_pt[0] - start_pt[0]).powi(2) + (goal_pt[1] - start_pt[1]).powi(2) + (goal_pt[2] - start_pt[2]).powi(2)).sqrt();
			let rt = &self.tiles[&start_pr.tile_key];
			if rt.tile.polys[start_pr.poly1 as usize - 1].area_code == area_code::RUTSCH && !crate::cost::slide_step(goal_pt[2] - start_pt[2]) {
				return None;
			}
			let w = self.poly_weight(rt, (start_pr.poly1 - 1) as usize, start_pt, opts, start_pt, Some(goal_pt));
			return Some(RouteResult {
				points: vec![
					Waypoint { map: self.map_id, x: start_pt[0], y: start_pt[1], z: start_pt[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 },
					Waypoint { map: self.map_id, x: goal_pt[0], y: goal_pt[1], z: goal_pt[2], covered: false, boarding: false, chokepoint_idx: 0, cls: 0 },
				],
				cost: d * w,
				yards: d,
				wet_yards: 0.0,
				expansions: 1,
				hubs_crossed: Vec::new(),
				used_macro: false,
			});
		}

		let (stx, sty) = tile_xy(start_pr.tile_key);
		let (gtx, gty) = tile_xy(goal_pr.tile_key);
		let same_chunk = chunk_of_tile(stx, sty).0 == chunk_of_tile(gtx, gty).0;
		let straight = ((goal_pt[0] - start_pt[0]).powi(2) + (goal_pt[1] - start_pt[1]).powi(2)).sqrt();
		let has_macro = !self.macro_graph.nodes.is_empty();
		let direct_only = opts.direct || !has_macro;

		if direct_only || same_chunk || straight <= LOCAL_DIRECT_MAX_YD {
			let cap = if direct_only { 200_000 } else { LOCAL_ESCALATE_EXP };
			let (found, escalated, exp) = self.local_astar(start_pr, start_pt, goal_pr, goal_pt, opts, None, cap);
			if let Some((corridor, cost)) = found {
				let (points, yards, wet_yards, hubs_crossed) = self.funnel_corridor(start_pr, start_pt, goal_pt, &corridor, opts);
				return Some(RouteResult { points, cost, yards, wet_yards, expansions: exp, hubs_crossed, used_macro: false });
			}
			if direct_only || (same_chunk && !escalated) {
				return None;
			}
		}

		// Tier-2 MacroGraph: exact local Dijkstra portal attachment + multi-goal ALT + anchor-stepping refinement!
		let mut total_exp = 0usize;
		let span = self.macro_span();
		let (scx, scy) = (stx.div_euclid(span), sty.div_euclid(span));
		let (gcx, gcy) = (gtx.div_euclid(span), gty.div_euclid(span));
		let adj_macro_cell = (scx - gcx).abs() <= 1 && (scy - gcy).abs() <= 1;
		let mut macro_disconnected = false;

		let start_portals = self.collect_cell_portals(stx, sty, false);
		let goal_portals = self.collect_cell_portals(gtx, gty, false);
		if !start_portals.is_empty() && !goal_portals.is_empty() {
			let sbox = self.macro_cell_box(stx, sty, 2);
			let gbox = self.macro_cell_box(gtx, gty, 2);
			let (sc_map, exp1) = self.local_dijkstra_targets(start_pr, start_pt, &start_portals, opts, false, Some(sbox), 6_000);
			let (gc_map, exp2) = self.local_dijkstra_targets(goal_pr, goal_pt, &goal_portals, opts, true, Some(gbox), 6_000);
			total_exp += exp1 + exp2;

			let mut starts: Vec<(u16, f64, f64)> = start_portals.iter().filter_map(|&(id, _, _)| sc_map.get(&id).map(|&(c, y)| (id, c, y))).collect();
			if starts.is_empty() {
				let sp_w = self.collect_cell_portals(stx, sty, true);
				let sbox_w = self.macro_cell_box(stx, sty, span + 2);
				let (sc2, e1b) = self.local_dijkstra_targets(start_pr, start_pt, &sp_w, opts, false, Some(sbox_w), 24_000);
				total_exp += e1b;
				starts = sp_w.iter().filter_map(|&(id, _, _)| sc2.get(&id).map(|&(c, y)| (id, c, y))).collect();
			}

			let mut goals: Vec<(u16, f64, f64)> = goal_portals.iter().filter_map(|&(id, _, _)| gc_map.get(&id).map(|&(c, y)| (id, c, y))).collect();
			if goals.is_empty() {
				let gp_w = self.collect_cell_portals(gtx, gty, true);
				let gbox_w = self.macro_cell_box(gtx, gty, span + 2);
				let (gc2, e2b) = self.local_dijkstra_targets(goal_pr, goal_pt, &gp_w, opts, true, Some(gbox_w), 24_000);
				total_exp += e2b;
				goals = gp_w.iter().filter_map(|&(id, _, _)| gc2.get(&id).map(|&(c, y)| (id, c, y))).collect();
			}

			if !starts.is_empty() && !goals.is_empty() {
				if let Some((macro_nodes, mcost, myards, m_exp)) = self.macro_astar_attached(&starts, &goals, goal_pt, opts) {
					total_exp += m_exp;
					let (points, rcost, ryards, wet_yards, hubs_crossed, r_exp) = self.refine_macro_corridor(start_pr, start_pt, goal_pr, goal_pt, &macro_nodes, opts);
					total_exp += r_exp;
					return Some(RouteResult {
						points,
						cost: rcost.unwrap_or(mcost),
						yards: if rcost.is_some() { ryards } else { myards },
						wet_yards,
						expansions: total_exp,
						hubs_crossed,
						used_macro: true,
					});
				}
				macro_disconnected = true;
			}
		}

		// Local-mesh fallback within 1500 yd when macro portal attachment misses (skip when macro proved non-adjacent cells disconnected).
		if straight <= 1500.0 && !same_chunk && !(macro_disconnected && !adj_macro_cell) {
			let (found, _, l_exp) = self.local_astar(start_pr, start_pt, goal_pr, goal_pt, opts, None, 32_000);
			if let Some((corridor, cost)) = found {
				let (points, yards, wet_yards, hubs_crossed) = self.funnel_corridor(start_pr, start_pt, goal_pt, &corridor, opts);
				return Some(RouteResult { points, cost, yards, wet_yards, expansions: total_exp + l_exp, hubs_crossed, used_macro: false });
			}
		}

		None
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::codec::{decode_tile_vxl2, encode_tile_vxl2};
	use crate::cost::VOXEL;
	use crate::wrng::{RawPoly, RawTile, VoxelVert};

	fn router_from_tile(tile: RawTile) -> MeshRouter {
		let enc = encode_tile_vxl2(&tile, &[]).expect("encode");
		let dec = decode_tile_vxl2(&enc).expect("decode");
		let tk = tile_key(tile.tx, tile.ty);
		let rt = RuntimeTile::build(dec, 0.0, 0.0);
		let mut tiles = FxHashMap::default();
		tiles.insert(tk, rt);
		let cont = LoadedContinent {
			cuts: Vec::new(),
			map_id: 1,
			orig_wx: 0.0,
			orig_wy: 0.0,
			cx0: 0,
			cy0: 0,
			nx: 1,
			ny: 1,
			tiles,
			offmesh: Vec::new(),
			offmesh_from: FxHashMap::default(),
			offmesh_to: FxHashMap::default(),
			macro_graph: MacroGraph {
				n_landmarks: 0,
				n_styles: 0,
				macro_span: 10,
				nodes: Vec::new(),
				m_edges: Vec::new(),
				n_edges: 0,
				rev_off: vec![0],
				rev_edges: Vec::new(),
				cell_dir: Vec::new(),
				m_alt: Vec::new(),
			},
			zone_grid: BTreeMap::new(),
			hubs: Vec::new(),
			area_names: BTreeMap::new(),
			hazards: Vec::new(),
			hazards_by_tile: FxHashMap::default(),
			macro_hazards: FxHashMap::default(),
			floor_priors: Vec::new(),
		};
		let mut r = MeshRouter::new();
		r.continents.insert(1, cont);
		r
	}

	// Each row is ten voxels wide. A fall of sixteen voxels gives a 58 degree slide.
	fn slide_tile(count: u16, fall: u16, landing: bool) -> RawTile {
		use crate::cost::wrng_area::{BODEN, RUTSCH};
		let mut tile = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0.0, walkable_climb: 1.0, has_offmesh: false, verts: vec![], polys: vec![] };
		let n = count + 1 + u16::from(landing);
		for i in 0..=n {
			let gy = (count + 1).saturating_sub(i.max(1)) * fall;
			for gx in [0, 10] {
				tile.verts.push(VoxelVert { gx, gz: i as u8 * 10, gy });
			}
			if i < n {
				let a = i * 2;
				let area = if i == 0 || i > count { BODEN } else { RUTSCH };
				tile.polys.push(RawPoly { raw_idx: i, verts: vec![a, a + 2, a + 3, a + 1], area, attr: 0, wmo_area: 0, ext_links: vec![] });
			}
		}
		tile
	}

	#[test]
	fn rutsch_vxl2_round_trip() {
		let tile = slide_tile(1, 16, true);
		let dec = decode_tile_vxl2(&encode_tile_vxl2(&tile, &[]).unwrap()).unwrap();
		assert_eq!(dec.polys[1].area_code, 3);
		assert_eq!(area_code::to_wrng(dec.polys[1].area_code), crate::cost::wrng_area::RUTSCH);
	}

	#[test]
	fn rutsch_direction() {
		let router = router_from_tile(slide_tile(1, 16, true));
		let a = [5.0 * VOXEL, 5.0 * VOXEL, 16.0 * VOXEL];
		let b = [25.0 * VOXEL, 5.0 * VOXEL, 0.0];
		let opts = SearchOpts::default();
		assert!(router.find_path(1, a, b, &opts).is_some());
		assert!(router.find_path(1, b, a, &opts).is_none());
		let c = &router.continents[&1];
		let (top, _) = c.snap_poly(a[0], a[1], Some(a[2])).unwrap();
		let (bottom, _) = c.snap_poly(b[0], b[1], Some(b[2])).unwrap();
		assert!(c.local_dijkstra_targets(bottom, b, &[(1, top, a)], &opts, true, None, 10).0.contains_key(&1));
		assert!(c.local_dijkstra_targets(top, a, &[(1, bottom, b)], &opts, true, None, 10).0.is_empty());
	}

	#[test]
	fn rutsch_macro_edges_preserve_direction_and_hardcore_veto() {
		use crate::cost::macro_edge_flags::STEEP_SLIDE;
		use crate::macro_graph::build_macro_graph;
		use crate::overlay::ContinentOverlays;
		use crate::wrng::WrngContinent;

		let overlays = ContinentOverlays {
			cx0: 0,
			cy0: 0,
			nx: 0,
			ny: 0,
			zone_rle: Default::default(),
			zone_grid: Default::default(),
			hubs: Vec::new(),
			area_names: Default::default(),
			stats: Default::default(),
		};
		// Promote each landing to a macro node without linking the two landings.
		let marker = |poly| OffMeshLink {
			from_tx: 0,
			from_ty: 0,
			from_poly: poly,
			to_tx: 0,
			to_ty: 0,
			to_poly: poly,
			sx: 0.,
			sy: 0.,
			sz: 0.,
			ex: 0.,
			ey: 0.,
			ez: 0.,
			move_type: move_type::STITCH,
			flags: 0,
			extra_cost_half_yd: 0,
			chokepoint_idx: 0,
		};
		for (fall, flag) in [(16, 0), (20, STEEP_SLIDE), (120, 0)] {
			let mut tile = slide_tile(1, fall, true);
			if fall == 120 {
				// The centroids on a smooth 32-yard face are 16 yards from each landing.
				for v in &mut tile.verts[4..] {
					v.gz += 70;
				}
			}
			tile.polys[1].attr = attr::STEEP;
			let mesh = WrngContinent {
				map_id: 1,
				orig_wx: 0.,
				orig_wy: 0.,
				orig_wz: 0.,
				tile_w: TILE_SIDE,
				tile_h: TILE_SIDE,
				by_key: [(tile.key(), 0)].into_iter().collect(),
				tiles: vec![tile],
				stats: Default::default(),
			};
			let (graph, _) = build_macro_graph(&mesh, &overlays, &[marker(1), marker(3)], &[vec![]]).unwrap();
			let graph = MacroGraph::decode(&graph.encode()).unwrap();
			assert_eq!(graph.nodes.len(), 2);
			assert_eq!(graph.out_edges(1).len(), 1);
			assert_eq!(graph.out_edges(1)[0].edge_flags & STEEP_SLIDE, flag);
			assert!(graph.out_edges(2).is_empty());
		}
	}

	#[test]
	fn rutsch_prune_bridges_before_seed_filter() {
		use crate::prune::{prune_continent, PruneSeed, PruneTier};
		use crate::wrng::WrngContinent;
		let kept = |tile: RawTile| {
			let mut mesh = WrngContinent {
				map_id: 1,
				orig_wx: 0.0,
				orig_wy: 0.0,
				orig_wz: 0.0,
				tile_w: TILE_SIDE,
				tile_h: TILE_SIDE,
				by_key: [(tile.key(), 0)].into_iter().collect(),
				tiles: vec![tile],
				stats: Default::default(),
			};
			prune_continent(&mut mesh, &[PruneSeed::RawPoly { tx: 0, ty: 0, raw_idx: 0 }], &[], PruneTier::V5).kept_polys
		};
		assert_eq!(kept(slide_tile(1, 16, false)), 1);
		let mut tall = slide_tile(1, 75, true);
		for v in &mut tall.verts[4..] {
			v.gz += 40;
		}
		tall.polys[0].area = crate::cost::wrng_area::HANG;
		tall.polys[2].attr = attr::GENTLE;
		assert_eq!(kept(tall), 3); // 20-yard face between sloping shelves
		let mut oversize = slide_tile(1, 136, true);
		for v in &mut oversize.verts[4..] {
			v.gz += 80;
		}
		assert_eq!(kept(oversize), 1); // smooth but spans more than 36 yards
		let mut wall = slide_tile(1, 16, true);
		for v in &mut wall.verts[4..] {
			v.gz -= 6;
		}
		assert_eq!(kept(wall), 1); // 76 degrees
		assert_eq!(kept(slide_tile(20, 15, true)), 22); // 80 yards
		assert_eq!(kept(slide_tile(21, 15, true)), 1);
		assert_eq!(kept(slide_tile(10, 18, true)), 12); // 48 yards above 60 degrees
		assert_eq!(kept(slide_tile(11, 18, true)), 1);
		assert_eq!(kept(slide_tile(9, 16, true)), 11);
		assert_eq!(kept(slide_tile(8, 16, true)), 10);
		let mut mine = slide_tile(1, 2, true);
		mine.polys[0].attr = attr::COVERED_ROOF | attr::INDOOR;
		assert_eq!(kept(mine), 3);
	}

	#[test]
	fn a_wall_inside_one_polygon_still_blocks_the_final_segment() {
		let tile = RawTile {
			tx: 0,
			ty: 0,
			detour_tile_idx: 0,
			z_base: 0.0,
			walkable_climb: 1.0,
			has_offmesh: false,
			verts: [(20, 20), (20, 100), (100, 100), (100, 20)].into_iter().map(|(gx, gz)| VoxelVert { gx, gz, gy: 0 }).collect(),
			polys: vec![RawPoly { raw_idx: 0, verts: vec![0, 1, 2, 3], area: 63, attr: attr::NORMAL, wmo_area: 0, ext_links: Vec::new() }],
		};
		let mut router = router_from_tile(tile);
		let a = [40.0 * VOXEL, 60.0 * VOXEL, 0.0];
		let b = [80.0 * VOXEL, 60.0 * VOXEL, 0.0];
		let opts = SearchOpts::default();
		assert!(router.find_path(1, a, b, &opts).is_some());
		router.continents.get_mut(&1).unwrap().cuts.push(forge_nav::pack::cuts::Cut {
			id: "wall".into(),
			map: 1,
			a: (60.0 * VOXEL, 0.0),
			b: (60.0 * VOXEL, 100.0 * VOXEL),
			z: (-1.0, 1.0),
			wall: true,
		});
		assert!(router.find_path(1, a, b, &opts).is_none());
		assert!(router.find_path(1, b, a, &opts).is_none());
	}

	#[test]
	fn wide_polygon_f_domination_and_wall_avoidance_and_desire_parity() {
		// Calibrated local-percentile desire multipliers must match Lua LocalAStar.
		assert_eq!(attr::DESIRE_MULT, [1.00, 0.96, 0.90, 0.84]);

		// Construct a wide 40-yd STEEP polygon P_wide (gz in 20..170 = 5.3..45.3 yd, gx in 60..100):
		//  - Start poly S (gx=30..60, gz=20..40) touches the BACK edge of P_wide (tiny g ~ 4, huge h ~ 38),
		//    and also connects to a ROAD bypass B1+B2 (0.88x) entering P_wide's FRONT edge near the goal.
		// Without f = g + h domination, P_wide's small back-edge g would lock out the lower-f front-edge entry.
		let mut tile = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		let mut vmap: FxHashMap<(u8, u8), u16> = FxHashMap::default();
		let mut gv = |verts: &mut Vec<VoxelVert>, gx: u8, gz: u8| -> u16 {
			*vmap.entry((gx, gz)).or_insert_with(|| {
				let id = verts.len() as u16;
				verts.push(VoxelVert { gx, gz, gy: 0 });
				id
			})
		};
		// Poly 0: Start S (gx=30..60, gz=20..40)
		let (s0, s1, s2, s3) = (gv(&mut tile.verts, 30, 20), gv(&mut tile.verts, 30, 40), gv(&mut tile.verts, 60, 40), gv(&mut tile.verts, 60, 20));
		tile.polys.push(RawPoly { raw_idx: 0, verts: vec![s0, s1, s2, s3], area: 63, attr: attr::NORMAL, wmo_area: 0, ext_links: Vec::new() });
		// Poly 1 & 2: ROAD bypass along gx=0..30 then gx=30..60 entering P_wide at its front edge (gz=150..170).
		let (b0, b1) = (gv(&mut tile.verts, 0, 20), gv(&mut tile.verts, 0, 170));
		let (c0, c1, c2, c3) = (gv(&mut tile.verts, 30, 150), gv(&mut tile.verts, 30, 170), gv(&mut tile.verts, 60, 170), gv(&mut tile.verts, 60, 150));
		tile.polys.push(RawPoly { raw_idx: 1, verts: vec![b0, b1, c1, c0, s1, s0], area: 63, attr: attr::ROAD, wmo_area: 0, ext_links: Vec::new() });
		tile.polys.push(RawPoly { raw_idx: 2, verts: vec![c0, c1, c2, c3], area: 63, attr: attr::ROAD, wmo_area: 0, ext_links: Vec::new() });
		// Poly 3: Wide high-cost STEEP polygon P_wide (gx=60..100, gz=20..170, mult ~ 1.45 in Balanced!)
		// Shares back edge (60,20)-(60,40) with S AND front edge (60,150)-(60,170) with B2!
		let (w0, w1, w2, w3) = (gv(&mut tile.verts, 60, 20), gv(&mut tile.verts, 60, 40), gv(&mut tile.verts, 60, 150), gv(&mut tile.verts, 60, 170));
		let (w4, w5) = (gv(&mut tile.verts, 100, 170), gv(&mut tile.verts, 100, 20));
		tile.polys.push(RawPoly { raw_idx: 3, verts: vec![w0, w1, w2, w3, w4, w5], area: 63, attr: attr::STEEP, wmo_area: 0, ext_links: Vec::new() });

		let router = router_from_tile(tile);
		let start = [30.0 * VOXEL, 45.0 * VOXEL, 0.0];
		let goal = [165.0 * VOXEL, 80.0 * VOXEL, 0.0];
		let opts = SearchOpts { style: Style::Balanced, ..Default::default() };
		let res = router.find_path(1, start, goal, &opts).expect("route across wide poly");
		// Direct through STEEP P_wide (1.45x over ~40 yd) costs ~58 yd; taking ROAD B1+B2 (0.88x) to P_wide front edge costs ~46 yd!
		assert!(res.cost < 52.0, "wide-poly f-domination should allow road front-edge entry (cost ~46) instead of locking stale back-edge entry (cost ~58), got {:.2}", res.cost);

		// Test gentle +10% wall-hugging avoidance on a 3-lane interior corridor (not touching tile border gx=0):
		// Left wall lane (gx=20..60), Center interior lane (gx=60..100), Right wall lane (gx=100..140).
		let mut wt = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		let mut wv: FxHashMap<(u8, u8), u16> = FxHashMap::default();
		let mut g2 = |verts: &mut Vec<VoxelVert>, gx: u8, gz: u8| -> u16 {
			*wv.entry((gx, gz)).or_insert_with(|| {
				let id = verts.len() as u16;
				verts.push(VoxelVert { gx, gz, gy: 0 });
				id
			})
		};
		let xs = [20u8, 60, 100, 140];
		let zs = [20u8, 70, 120, 170];
		let mut rid = 0u16;
		for r in 0..3 {
			for c in 0..3 {
				let v0 = g2(&mut wt.verts, xs[c], zs[r]);
				let v1 = g2(&mut wt.verts, xs[c], zs[r + 1]);
				let v2 = g2(&mut wt.verts, xs[c + 1], zs[r + 1]);
				let v3 = g2(&mut wt.verts, xs[c + 1], zs[r]);
				wt.polys.push(RawPoly { raw_idx: rid, verts: vec![v0, v1, v2, v3], area: 63, attr: attr::CITY, wmo_area: 144_410, ext_links: Vec::new() });
				rid += 1;
			}
		}
		let wr = router_from_tile(wt);
		let tk = tile_key(0, 0);
		let rtile = &wr.continents[&1].tiles[&tk];
		// Center cell (row 1, col 1) has internal neighbors on all 4 sides -> NOT wall-hugging.
		// Side cells (col 0 and col 2) touch solid interior walls (gx=20 / gx=140) AND internal neighbors -> wall-hugging!
		let center_pi = rtile.poly_centroids.iter().position(|c| (c[0] - 95.0 * VOXEL).abs() < 1.0 && (c[1] - 80.0 * VOXEL).abs() < 1.0).unwrap();
		let wall_pi = rtile.poly_centroids.iter().position(|c| (c[0] - 95.0 * VOXEL).abs() < 1.0 && (c[1] - 40.0 * VOXEL).abs() < 1.0).unwrap();
		assert!(!rtile.poly_wall_hugging[center_pi], "center interior poly must not be wall-hugging");
		assert!(rtile.poly_wall_hugging[wall_pi], "outer wall-touching poly must be wall-hugging");

		let p_c = rtile.poly_centroids[center_pi];
		let p_w = rtile.poly_centroids[wall_pi];
		let w_bal_center = wr.continents[&1].poly_weight(rtile, center_pi, p_c, &SearchOpts { style: Style::Balanced, ..Default::default() }, p_c, None);
		let w_bal_wall = wr.continents[&1].poly_weight(rtile, wall_pi, p_w, &SearchOpts { style: Style::Balanced, ..Default::default() }, p_w, None);
		let w_fast_center = wr.continents[&1].poly_weight(rtile, center_pi, p_c, &SearchOpts { style: Style::Fastest, ..Default::default() }, p_c, None);
		let w_fast_wall = wr.continents[&1].poly_weight(rtile, wall_pi, p_w, &SearchOpts { style: Style::Fastest, ..Default::default() }, p_w, None);
		assert!((w_bal_wall / w_bal_center - 1.10).abs() < 1e-6, "Balanced must apply 1.10x wall avoidance");
		assert!((w_fast_wall - w_fast_center).abs() < 1e-6, "Fastest must not apply wall avoidance");
	}
}
