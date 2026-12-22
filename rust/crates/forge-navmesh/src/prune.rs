//! Directional slide selection (`area == 11`), playable-component pruning, and
//! post-overlay buried-terrain stripping under capital city WMOs.
//!
//! Filters `BEREICH_RUTSCH` (`area == 11`), builds the 3D ground connectivity graph across internal
//! shared half-edges, cross-tile portals, lifts, and curated overrides, and retains only playable
//! components seeded by Polestar's game data (`travel.json`, `spawnz.json`, `npcs.json`,
//! `objects.json`, `crossings.json`, `places.json`, optional telemetry `walkedSeeds`).
//! Default tier `V5` keeps strictly seeded components only (never retaining unseeded roof/spire islands).

use crate::cost::{attr, slide_step, tile_key, world_to_tile, wrng_area, WALKABLE_CLIMB};
use crate::telemetry::MapTelemetry;
use crate::wrng::{RawTile, WrngContinent};
use forge_nav::grid::{cell_of, flag, Grid, TILE_CELLS};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use serde_json::Value;
use std::path::Path;

/// Pruning tier policy for unreachable islands and cliff slides.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum PruneTier {
	/// Legacy policy: keep seeded components plus unseeded components with `>= 200` polygons.
	V4,
	/// Default policy: keep strictly seeded components only (prunes all unseeded roofs, spires, and slabs).
	#[default]
	V5,
}

impl PruneTier {
	pub fn parse(s: Option<&str>) -> Result<Self, String> {
		match s {
			None | Some("v5") | Some("V5") => Ok(PruneTier::V5),
			Some("v4") | Some("V4") => Ok(PruneTier::V4),
			Some(other) => Err(format!("prune: unknown --tier {other:?} (expected v5 or v4)")),
		}
	}
}

/// Reachability seed gathered from Polestar's clean data files.
#[derive(Clone, Copy, Debug)]
pub enum PruneSeed {
	/// Trusted 3D fixed anchor (flight masters, inns, docks, portals, lifts, crossings, overrides).
	Point3D { wx: f64, wy: f64, wz: f64 },
	/// 3D NPC or object spawn from `spawnz.json` (subject to overhang/roof and decor guards).
	Spawn3D { wx: f64, wy: f64, wz: f64, is_object: bool },
	/// 2D map-percent position (NPC/object/place spawns without Z).
	Point2D { wx: f64, wy: f64 },
	/// Direct raw WRNG polygon seed from aggregate walked telemetry.
	RawPoly { tx: i16, ty: i16, raw_idx: u16 },
}

/// Bridge endpoints (lifts and curated overrides) that connect separate 3D components during pruning.
#[derive(Clone, Copy, Debug)]
pub struct PruneBridge {
	pub a: [f64; 3],
	pub b: [f64; 3],
}

#[derive(Clone, Copy, Debug, Default)]
pub struct PruneStats {
	pub input_polys: usize,
	pub dropped_rutsch: usize,
	pub buried_shells: usize,
	pub dropped_unseeded: usize,
	pub kept_polys: usize,
	pub kept_tiles: usize,
	pub total_components: usize,
	pub seeded_components: usize,
	pub kept_components: usize,
	pub seeds_matched: usize,
	pub bridges_linked: usize,
}

struct UnionFind {
	parent: Vec<u32>,
	size: Vec<u32>,
}

impl UnionFind {
	fn new(n: usize) -> Self {
		Self { parent: (0..n as u32).collect(), size: vec![1; n] }
	}

	fn find(&mut self, mut x: u32) -> u32 {
		while self.parent[x as usize] != x {
			let p = self.parent[x as usize];
			self.parent[x as usize] = self.parent[p as usize];
			x = p;
		}
		x
	}

	fn union(&mut self, a: u32, b: u32) {
		let mut ra = self.find(a);
		let mut rb = self.find(b);
		if ra == rb {
			return;
		}
		if self.size[ra as usize] < self.size[rb as usize] {
			std::mem::swap(&mut ra, &mut rb);
		}
		self.parent[rb as usize] = ra;
		self.size[ra as usize] += self.size[rb as usize];
	}
}

/// Point-in-convex-polygon test in WoW `(wx, wy)` using CCW winding (allows small boundary slack).
pub fn point_in_poly_2d(tile: &RawTile, orig_wx: f64, orig_wy: f64, pi: usize, wx: f64, wy: f64) -> bool {
	let p = &tile.polys[pi];
	let n = p.verts.len();
	let mut inside = false;
	let mut j = n - 1;
	for i in 0..n {
		let vi = tile.vert_world(orig_wx, orig_wy, p.verts[i]);
		let vj = tile.vert_world(orig_wx, orig_wy, p.verts[j]);
		if ((vi[1] > wy) != (vj[1] > wy)) && (wx < (vj[0] - vi[0]) * (wy - vi[1]) / (vj[1] - vi[1]) + vi[0]) {
			inside = !inside;
		}
		j = i;
	}
	inside
}

fn read_json_opt(path: &Path) -> Option<Value> {
	std::fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok())
}

fn map_pct_to_world(frames: &Value, ui_map: &str, frame_kind: &str, x: f64, y: f64) -> Option<(u32, f64, f64)> {
	let prefer_era = frame_kind == "e" || frame_kind == "era";
	let fr = if prefer_era { frames["era"].get(ui_map).or_else(|| frames["forever"].get(ui_map)) } else { frames["forever"].get(ui_map).or_else(|| frames["era"].get(ui_map)) }?;
	let c = fr["c"].as_u64()? as u32;
	let left = fr["left"].as_f64()?;
	let right = fr["right"].as_f64()?;
	let top = fr["top"].as_f64()?;
	let bottom = fr["bottom"].as_f64()?;
	let wx = top + (y / 100.0) * (bottom - top);
	let wy = left + (x / 100.0) * (right - left);
	Some((c, wx, wy))
}

/// Collect all clean Polestar reachability seeds for `map_id`.
pub fn collect_seeds(root: &Path, map_id: u32, bridges: &[PruneBridge], telemetry: Option<&MapTelemetry>) -> Result<Vec<PruneSeed>, String> {
	let mut seeds = Vec::new();

	// 1. Fixed places from forge-nav (flight masters, inns, boats, zeppelins, trams, lifts, portals, crossings).
	if let Ok(places) = forge_nav::pack::reach::fixed_places(root) {
		for p in places {
			if p.map == map_id {
				seeds.push(PruneSeed::Point3D { wx: p.x, wy: p.y, wz: p.z });
			}
		}
	}

	// 2. Lift and override bridge endpoints themselves.
	for b in bridges {
		seeds.push(PruneSeed::Point3D { wx: b.a[0], wy: b.a[1], wz: b.a[2] });
		seeds.push(PruneSeed::Point3D { wx: b.b[0], wy: b.b[1], wz: b.b[2] });
	}

	let forever = root.join("data/forever");
	// 3. 3D NPC and object spawns from spawnz.json (Pass 1B with roof/overhang and decor guards).
	// Record which NPC/object IDs already have exact 3D coordinates on this continent so we do not
	// re-emit their coarser +/-20 yd 2D map-percent projections as noisy `Point2D` seeds.
	let mut spawnz_npc_ids: FxHashSet<String> = FxHashSet::default();
	let mut spawnz_obj_ids: FxHashSet<String> = FxHashSet::default();
	if let Some(spawnz) = read_json_opt(&forever.join("spawnz.json")) {
		for (section, is_object) in [("npc", false), ("object", true)] {
			for (id, list) in spawnz[section].as_object().into_iter().flat_map(|o| o.iter()) {
				let mut any_on_map = false;
				for s in list.as_array().into_iter().flatten() {
					if let (Some(sc), Some(wx), Some(wy), Some(wz)) = (s[0].as_u64(), s[1].as_f64(), s[2].as_f64(), s[3].as_f64()) {
						if sc as u32 == map_id {
							seeds.push(PruneSeed::Spawn3D { wx, wy, wz, is_object });
							any_on_map = true;
						}
					}
				}
				if any_on_map {
					if is_object {
						spawnz_obj_ids.insert(id.clone());
					} else {
						spawnz_npc_ids.insert(id.clone());
					}
				}
			}
		}
	}

	// 4. 2D spawns from npcs.json, objects.json (for entries lacking 3D spawnz on this map, such as
	// custom zones/continents), and data/places.json via map-frames.json.
	if let Some(frames) = read_json_opt(&forever.join("map-frames.json")) {
		for (file, is_object) in [("npcs.json", false), ("objects.json", true)] {
			if let Some(doc) = read_json_opt(&forever.join(file)) {
				for (id, entry) in doc.as_object().into_iter().flat_map(|o| o.iter()) {
					if is_object {
						if spawnz_obj_ids.contains(id) {
							continue;
						}
					} else if spawnz_npc_ids.contains(id) {
						continue;
					}
					for (ui_map, sp) in entry["spawns"].as_object().into_iter().flatten() {
						let fk = sp["f"].as_str().unwrap_or("e");
						for pt in sp["pts"].as_array().into_iter().flatten() {
							if let (Some(x), Some(y)) = (pt[0].as_f64(), pt[1].as_f64()) {
								if let Some((c, wx, wy)) = map_pct_to_world(&frames, ui_map, fk, x, y) {
									if c == map_id {
										seeds.push(PruneSeed::Point2D { wx, wy });
									}
								}
							}
						}
					}
				}
			}
		}

		if let Some(places_doc) = read_json_opt(&root.join("data/places.json")) {
			for rec in places_doc["places"].as_array().into_iter().flatten() {
				if let Some(at) = rec.get("at").and_then(Value::as_object) {
					if let (Some(m), Some(x), Some(y)) = (at.get("map").and_then(Value::as_u64), at.get("x").and_then(Value::as_f64), at.get("y").and_then(Value::as_f64)) {
						let fk = at.get("frame").and_then(Value::as_str).unwrap_or("e");
						if let Some((c, wx, wy)) = map_pct_to_world(&frames, &m.to_string(), fk, x, y) {
							if c == map_id {
								seeds.push(PruneSeed::Point2D { wx, wy });
							}
						}
					}
				}
				if let Some(path) = rec.get("path").and_then(Value::as_object) {
					if let Some(m) = path.get("map").and_then(Value::as_u64) {
						let fk = path.get("frame").and_then(Value::as_str).unwrap_or("e");
						for pt in path.get("points").and_then(Value::as_array).into_iter().flatten() {
							if let (Some(x), Some(y)) = (pt[0].as_f64(), pt[1].as_f64()) {
								if let Some((c, wx, wy)) = map_pct_to_world(&frames, &m.to_string(), fk, x, y) {
									if c == map_id {
										seeds.push(PruneSeed::Point2D { wx, wy });
									}
								}
							}
						}
					}
				}
			}
		}
	}

	// 5. Optional aggregate walked polygon seeds from telemetry.
	if let Some(tel) = telemetry {
		for ws in &tel.walked_seeds {
			let (tx, ty, raw_idx) = ws.parts();
			seeds.push(PruneSeed::RawPoly { tx, ty, raw_idx });
		}
	}

	Ok(seeds)
}

/// Snap a 3D point `(wx, wy, wz)` to the nearest surviving pre-prune polygon `(gid, centroid_z)` within `max_r` XY.
fn snap_3d_global_with_z(mesh: &WrngContinent, poly_gid: &[Vec<u32>], wx: f64, wy: f64, wz: f64, max_r: f64, max_dz: f64) -> Option<(u32, f64)> {
	let (tx0, ty0) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx - max_r, wy - max_r);
	let (tx1, ty1) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx + max_r, wy + max_r);
	let mut best: Option<(f64, u32, f64)> = None;
	for tx in tx0..=tx1 {
		for ty in ty0..=ty1 {
			let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) else { continue };
			let t = &mesh.tiles[ti];
			let gids = &poly_gid[ti];
			for (pi, &gid) in gids.iter().enumerate() {
				if gid == u32::MAX {
					continue;
				}
				let c = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
				let dxy = ((c[0] - wx).powi(2) + (c[1] - wy).powi(2)).sqrt();
				if dxy > max_r + 25.0 {
					continue;
				}
				let inside = point_in_poly_2d(t, mesh.orig_wx, mesh.orig_wy, pi, wx, wy);
				if !inside && dxy > max_r {
					continue;
				}
				let dz = (c[2] - wz).abs();
				if dz > max_dz {
					continue;
				}
				let score = (if inside { 0.0 } else { dxy }) + dz * 2.5;
				if best.is_none_or(|b| score < b.0) {
					best = Some((score, gid, c[2]));
				}
			}
		}
	}
	best.map(|b| (b.1, b.2))
}

/// Snap a 3D point `(wx, wy, wz)` to the nearest surviving pre-prune polygon global index within `max_r` XY.
fn snap_3d_global(mesh: &WrngContinent, poly_gid: &[Vec<u32>], wx: f64, wy: f64, wz: f64, max_r: f64, max_dz: f64) -> Option<u32> {
	snap_3d_global_with_z(mesh, poly_gid, wx, wy, wz, max_r, max_dz).map(|(gid, _)| gid)
}

/// Return true if any already-seeded component has a polygon near `(wx, wy)` lying steeply below
/// `z_ref` (`z_ref - c[2] > min_gap_below + slope * eff_dxy` within `xy_slack` yd).
/// Catches perched spawns, hanging decor, tower spires, and hollow mid-elevation rock chambers
/// hovering over seeded streets/floors without rejecting normal outdoor mountain slopes.
#[allow(clippy::too_many_arguments)]
fn has_seeded_below(
	mesh: &WrngContinent,
	poly_gid: &[Vec<u32>],
	uf: &mut UnionFind,
	seeded_roots: &FxHashSet<u32>,
	wx: f64,
	wy: f64,
	z_ref: f64,
	min_gap_below: f64,
	slope: f64,
	xy_slack: f64,
) -> bool {
	let (tx0, ty0) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx - xy_slack, wy - xy_slack);
	let (tx1, ty1) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx + xy_slack, wy + xy_slack);
	let z_cut_max = z_ref - min_gap_below;
	for tx in tx0..=tx1 {
		for ty in ty0..=ty1 {
			let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) else { continue };
			let t = &mesh.tiles[ti];
			let gids = &poly_gid[ti];
			for (pi, &gid) in gids.iter().enumerate() {
				if gid == u32::MAX {
					continue;
				}
				let r = uf.find(gid);
				if !seeded_roots.contains(&r) {
					continue;
				}
				let c = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
				if c[2] >= z_cut_max {
					continue;
				}
				let dxy = ((c[0] - wx).powi(2) + (c[1] - wy).powi(2)).sqrt();
				if dxy > xy_slack + 25.0 {
					continue;
				}
				let inside = point_in_poly_2d(t, mesh.orig_wx, mesh.orig_wy, pi, wx, wy);
				if !inside && dxy > xy_slack {
					continue;
				}
				let eff_dxy = if inside { 0.0 } else { dxy };
				if z_ref - c[2] > min_gap_below + slope * eff_dxy {
					return true;
				}
			}
		}
	}
	false
}

/// Return true if any already-seeded component has a polygon containing `(wx, wy)` or within `radius_xy` yd.
fn has_seeded_near_xy(mesh: &WrngContinent, poly_gid: &[Vec<u32>], uf: &mut UnionFind, seeded_roots: &FxHashSet<u32>, wx: f64, wy: f64, radius_xy: f64) -> bool {
	let (tx0, ty0) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx - radius_xy, wy - radius_xy);
	let (tx1, ty1) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx + radius_xy, wy + radius_xy);
	for tx in tx0..=tx1 {
		for ty in ty0..=ty1 {
			let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) else { continue };
			let t = &mesh.tiles[ti];
			let gids = &poly_gid[ti];
			for (pi, &gid) in gids.iter().enumerate() {
				if gid == u32::MAX {
					continue;
				}
				let r = uf.find(gid);
				if !seeded_roots.contains(&r) {
					continue;
				}
				let c = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
				let dxy = ((c[0] - wx).powi(2) + (c[1] - wy).powi(2)).sqrt();
				if dxy <= radius_xy || (dxy <= radius_xy + 25.0 && point_in_poly_2d(t, mesh.orig_wx, mesh.orig_wy, pi, wx, wy)) {
					return true;
				}
			}
		}
	}
	false
}

/// Find the candidate polygon within `radius_xy` yd belonging to the largest connected component
/// (tie-breaking closest horizontal distance, never biased toward `z = 0.0`).
fn snap_2d_largest_comp(mesh: &WrngContinent, poly_gid: &[Vec<u32>], uf: &mut UnionFind, wx: f64, wy: f64, radius_xy: f64) -> Option<u32> {
	let (tx0, ty0) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx - radius_xy, wy - radius_xy);
	let (tx1, ty1) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx + radius_xy, wy + radius_xy);
	let mut best: Option<(u32, f64, u32)> = None; // (comp_size, dxy, root)
	for tx in tx0..=tx1 {
		for ty in ty0..=ty1 {
			let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) else { continue };
			let t = &mesh.tiles[ti];
			let gids = &poly_gid[ti];
			for (pi, &gid) in gids.iter().enumerate() {
				if gid == u32::MAX {
					continue;
				}
				let c = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
				let dxy = ((c[0] - wx).powi(2) + (c[1] - wy).powi(2)).sqrt();
				if dxy > radius_xy + 25.0 {
					continue;
				}
				let inside = point_in_poly_2d(t, mesh.orig_wx, mesh.orig_wy, pi, wx, wy);
				if !inside && dxy > radius_xy {
					continue;
				}
				let eff_d = if inside { 0.0 } else { dxy };
				let r = uf.find(gid);
				let sz = uf.size[r as usize];
				if best.is_none_or(|b| sz > b.0 || (sz == b.0 && eff_d < b.1)) {
					best = Some((sz, eff_d, r));
				}
			}
		}
	}
	best.map(|b| b.2)
}

/// A slide is never a seed or a landing. Only dry ground can terminate a run.
fn slide_candidate(t: &RawTile, pi: usize) -> Option<f64> {
	let mut lo = u16::MAX;
	let mut hi = 0;
	for &vi in &t.polys[pi].verts {
		let z = t.verts[vi as usize].gy;
		lo = lo.min(z);
		hi = hi.max(z);
	}
	let slope = crate::overlay::poly_slope_deg(t, 0.0, 0.0, pi);
	((hi - lo) as f64 * crate::cost::VOXEL <= 36.0 && slope <= 66.0).then_some(slope)
}

#[derive(Default)]
struct Slide {
	next: Vec<u32>,
	prev: Vec<u32>,
}

/// Visit the highest starts first (lowest landings in reverse). Each slide then
/// needs just one visit, even on a shelf with cycles. Keep the worst possible
/// drop so two short routes cannot join into an unsafe uninterrupted descent.
fn slide_reach(slides: &[Slide], ends: &[(u32, u32)], heights: &[f64], reverse: bool, keep: &[bool]) -> Vec<Option<u32>> {
	let mut reached = vec![None; slides.len()];
	let mut stack = Vec::new();
	for i in 0..ends.len() {
		let (s, ground) = ends[if reverse { i } else { ends.len() - 1 - i }];
		let dz = heights[s as usize] - heights[ground as usize];
		if !slide_step(if reverse { -dz } else { dz }) {
			continue;
		}
		stack.push(s);
		while let Some(id) = stack.pop() {
			let j = id as usize;
			if keep[j] && reached[j].is_none() {
				reached[j] = Some(ground);
				stack.extend(if reverse { &slides[j].prev } else { &slides[j].next });
			}
		}
	}
	reached
}

fn attach_slides(uf: &mut UnionFind, steep: &[bool], heights: &[f64], indoor: &[bool], seeded: &FxHashSet<u32>, edges: Vec<(u32, u32)>) -> Vec<bool> {
	let count = steep.len();
	let mut slides: Vec<Slide> = (0..count).map(|_| Slide::default()).collect();
	let mut ends = Vec::new();
	for (a, b) in edges {
		let (a, b) = (a.min(b), a.max(b));
		if b as usize >= count {
			ends.push((a, b));
		} else {
			for (u, v) in [(a, b), (b, a)] {
				let dz = heights[v as usize] - heights[u as usize];
				if slide_step(dz) {
					slides[u as usize].next.push(v);
					slides[v as usize].prev.push(u);
				}
			}
		}
	}
	ends.sort_unstable_by(|a, b| heights[a.1 as usize].total_cmp(&heights[b.1 as usize]).then(a.cmp(b)));
	let mut keep = vec![true; count];
	// Recheck after cutting long runs. Otherwise an upstream fragment can
	// survive with its only way out removed.
	loop {
		let starts = slide_reach(&slides, &ends, heights, false, &keep);
		let goals = slide_reach(&slides, &ends, heights, true, &keep);
		let mut changed = false;
		for i in 0..count {
			if !keep[i] {
				continue;
			}
			let valid = match (starts[i], goals[i]) {
				(Some(a), Some(b)) if a != b => {
					let drop = heights[a as usize] - heights[b as usize];

					let ra = uf.find(a);
					let rb = uf.find(b);
					let ramp = (indoor[a as usize] || indoor[b as usize] || indoor[i]) && ra != rb;
					let anchored = seeded.contains(&ra) || seeded.contains(&rb);
					// When both ends already share a walk, skip small folds in the hillside.
					// Keep short connections between distinct components, including level indoor ramps.
					let min_drop = if ra == rb { 8.0 } else { WALKABLE_CLIMB };
					// Each face sees the highest start and lowest landing through it.
					// Cutting a steep face therefore caps every run that crosses it.
					let max_drop = if steep[i] { 48.0 } else { 80.0 };
					anchored && drop <= max_drop && (ramp || drop > min_drop)
				}
				_ => false,
			};
			if !valid {
				keep[i] = false;
				changed = true;
			}
		}
		if !changed {
			break;
		}
	}
	for (s, g) in ends {
		if keep[s as usize] {
			uf.union(s, g);
		}
	}
	for (i, s) in slides.iter().enumerate() {
		if keep[i] {
			for &v in &s.next {
				if keep[v as usize] {
					uf.union(i as u32, v);
				}
			}
		}
	}
	keep
}

/// Raw polygon keys survive tile compaction and the final BFS reorder.
/// Store only islands. Absence from this index means mainland.
#[derive(Default)]
pub struct Islands {
	pub roots: FxHashMap<(u32, u16), u32>,
	pub rooms: FxHashSet<u32>,
}

fn buried_column(mesh: &WrngContinent, t: &RawTile, pi: usize, roots: &[u32], kept: &FxHashSet<u32>, grid: Option<&Grid>) -> bool {
	let [x, y, z] = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
	let (mut above_floor, mut under_ground) = (false, false);
	for (j, &other) in roots.iter().enumerate() {
		if other == roots[pi] || other == u32::MAX || !kept.contains(&other) {
			continue;
		}
		let Some(h) = crate::offmesh::floor_z(mesh, t, j, x, y) else { continue };
		above_floor |= (2.0..=30.0).contains(&(z - h));
		under_ground |= h - z >= 5.0 && t.polys[j].attr & attr::COVERED_ROOF == 0;
		if above_floor && under_ground {
			return true;
		}
	}
	// A mountain can be too steep for the walking mesh. The collision
	// grid still records the terrain over the cave and its walkable floor.
	if let Some(grid) = grid {
		let (col, row, i, j) = cell_of(x, y);
		if let Some(tile) = grid.tile(mesh.map_id, col, row) {
			let k = j as usize * TILE_CELLS + i as usize;
			for e in tile.first[k]..tile.first[k + 1] {
				let e = e as usize;
				let h = tile.z[e] as f64;
				under_ground |= h - z >= 5. && tile.flags[e] & flag::TERRAIN != 0;
				above_floor |= (2.0..=30.0).contains(&(z - h)) && tile.flags[e] & (flag::BLOCKED | flag::INDOOR) == flag::INDOOR;
			}
		}
	}
	above_floor && under_ground
}

// Allowing every outdoor shelf to anchor slides also pulls in large
// unvisited ranges. On a recorded continent, concentrate the outdoor
// budget within one chunk centred on a travel stop or busy path.
fn slide_tiles(mesh: &WrngContinent, seeds: &[PruneSeed]) -> FxHashSet<u32> {
	const BUSY_TILE_POLYS: usize = 80;
	let mut visited = FxHashMap::<u32, usize>::default();
	let mut focus = FxHashSet::default();
	let mut around = |tx, ty| {
		let r = crate::cost::CHUNK_SPAN / 2;
		for dx in -r..=r {
			for dy in -r..=r {
				focus.insert(tile_key(tx + dx, ty + dy));
			}
		}
	};
	for &seed in seeds {
		match seed {
			PruneSeed::Point3D { wx, wy, .. } => {
				let (tx, ty) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx, wy);
				around(tx, ty);
			}
			PruneSeed::RawPoly { tx, ty, .. } => {
				let n = visited.entry(tile_key(tx as i32, ty as i32)).or_default();
				*n += 1;
				if *n == BUSY_TILE_POLYS {
					around(tx as i32, ty as i32);
				}
			}
			_ => {}
		}
	}
	focus
}

/// Attach bounded slides before discarding unseeded components.
pub fn prune_continent(mesh: &mut WrngContinent, seeds: &[PruneSeed], bridges: &[PruneBridge], tier: PruneTier) -> PruneStats {
	prune_continent_indexed(mesh, seeds, bridges, tier, &mut Islands::default(), None)
}

pub(crate) fn prune_continent_indexed(mesh: &mut WrngContinent, seeds: &[PruneSeed], bridges: &[PruneBridge], tier: PruneTier, islands: &mut Islands, grid: Option<&Grid>) -> PruneStats {
	let mut stats = PruneStats::default();

	// Slide ids come first, so adjacency storage scales with candidates only.
	let mut poly_gid = Vec::with_capacity(mesh.tiles.len());
	let mut heights = Vec::new();
	let focus = slide_tiles(mesh, seeds);
	let mut candidates = Vec::new();
	let mut steep = Vec::new();
	let mut indoor = Vec::new();
	for (ti, t) in mesh.tiles.iter().enumerate() {
		let active = focus.is_empty() || focus.contains(&t.key());
		let mut gids = vec![u32::MAX; t.polys.len()];
		stats.input_polys += t.polys.len();
		for (pi, p) in t.polys.iter().enumerate() {
			if p.area == wrng_area::RUTSCH {
				if !active && p.attr & attr::COVERED_ROOF == 0 {
					stats.dropped_rutsch += 1;
					continue;
				}
				if let Some(slope) = slide_candidate(t, pi) {
					steep.push(slope > 60.0);
					candidates.push((ti, pi));
					gids[pi] = heights.len() as u32;
					heights.push(t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi)[2]);
					indoor.push(p.attr & attr::COVERED_ROOF != 0 || p.wmo_area != 0);
				} else {
					stats.dropped_rutsch += 1;
				}
			}
		}
		poly_gid.push(gids);
	}
	let count = heights.len();
	let mut raw_to_gid = Vec::with_capacity(mesh.tiles.len());
	for (t, gids) in mesh.tiles.iter().zip(&mut poly_gid) {
		let mut rmap = FxHashMap::default();
		for (pi, p) in t.polys.iter().enumerate() {
			if p.area != wrng_area::RUTSCH {
				gids[pi] = heights.len() as u32;
				// Water still needs an independently verified landing.
				let interior = p.attr & attr::COVERED_ROOF != 0 || p.wmo_area != 0;
				let rest = matches!(p.area, wrng_area::BODEN | wrng_area::HANG);
				heights.push(if rest { t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi)[2] } else { f64::NAN });
				indoor.push(interior);
			}
			if gids[pi] != u32::MAX {
				rmap.insert(p.raw_idx, gids[pi]);
			}
		}
		raw_to_gid.push(rmap);
	}
	let total_alive = heights.len() as u32;
	let mut uf = UnionFind::new(total_alive as usize);

	let mut edges = Vec::new();
	let mut connect = |a: u32, b: u32| {
		if a.min(b) as usize >= count {
			uf.union(a, b);
		} else if heights[a as usize].is_finite() && heights[b as usize].is_finite() {
			edges.push((a, b));
		}
	};

	// 1. Internal shared half-edge connectivity per tile.
	let mut edge_map: FxHashMap<(u16, u16), u32> = FxHashMap::default();
	for (ti, t) in mesh.tiles.iter().enumerate() {
		edge_map.clear();
		let gids = &poly_gid[ti];
		for (pi, p) in t.polys.iter().enumerate() {
			let gid = gids[pi];
			if gid == u32::MAX {
				continue;
			}
			let n = p.verts.len();
			for e in 0..n {
				let va = p.verts[e];
				let vb = p.verts[(e + 1) % n];
				if let Some(&nbr) = edge_map.get(&(vb, va)) {
					connect(gid, nbr);
				} else {
					edge_map.insert((va, vb), gid);
				}
			}
		}
	}

	// 2. Cross-tile ground links read from WRNG.
	for (ti, t) in mesh.tiles.iter().enumerate() {
		let gids = &poly_gid[ti];
		for (pi, p) in t.polys.iter().enumerate() {
			let gid = gids[pi];
			if gid == u32::MAX {
				continue;
			}
			for el in &p.ext_links {
				if let Some(&dti) = mesh.by_key.get(&el.dst_tile_key) {
					if let Some(&dgid) = raw_to_gid[dti].get(&el.dst_raw_poly) {
						connect(gid, dgid);
					}
				}
			}
		}
	}

	// Only walkable ground provides anchors. Do not let a slide capture a
	// seed intended for a nearby path or seed a chain of isolated ledges.

	for &(ti, pi) in &candidates {
		raw_to_gid[ti].remove(&mesh.tiles[ti].polys[pi].raw_idx);
		poly_gid[ti][pi] = u32::MAX;
	}
	// 3. Bridge components joined by lifts and curated overrides.
	for b in bridges {
		let ga = snap_3d_global(mesh, &poly_gid, b.a[0], b.a[1], b.a[2], 12.0, 8.0).or_else(|| snap_3d_global(mesh, &poly_gid, b.a[0], b.a[1], b.a[2], 25.0, 15.0));
		let gb = snap_3d_global(mesh, &poly_gid, b.b[0], b.b[1], b.b[2], 12.0, 8.0).or_else(|| snap_3d_global(mesh, &poly_gid, b.b[0], b.b[1], b.b[2], 25.0, 15.0));
		if let (Some(a), Some(b)) = (ga, gb) {
			uf.union(a, b);
			stats.bridges_linked += 1;
		}
	}

	// 4. Mark seeded components in structured passes so perched/flying spawns, hanging objects,
	// stray telemetry overhangs, and 2D heightless seeds never resurrect unreachable roofs or spires
	// stacked above an already-playable floor component.
	let mut seeded_roots: FxHashSet<u32> = FxHashSet::default();

	// Pass 1A-i: Trusted fixed places (flight masters, inns, docks, portals, lifts, crossings) and bridge endpoints.
	for seed in seeds {
		let PruneSeed::Point3D { wx, wy, wz } = *seed else { continue };
		if let Some(gid) = snap_3d_global(mesh, &poly_gid, wx, wy, wz, 12.0, 8.0).or_else(|| snap_3d_global(mesh, &poly_gid, wx, wy, wz, 20.0, 16.0)) {
			seeded_roots.insert(uf.find(gid));
			stats.seeds_matched += 1;
		}
	}

	let mut populated = seeded_roots.clone();

	// Pass 1A-ii: Telemetry walkedSeeds (`RawPoly`) — guard against isolated roof/spire overhangs
	// hovering > 2.5 yd directly above an already-seeded playable floor component.
	for seed in seeds {
		let PruneSeed::RawPoly { tx, ty, raw_idx } = *seed else { continue };
		let Some(&ti) = mesh.by_key.get(&tile_key(tx as i32, ty as i32)) else { continue };
		let Some(&gid) = raw_to_gid[ti].get(&raw_idx) else { continue };
		let r = uf.find(gid);
		if seeded_roots.contains(&r) {
			stats.seeds_matched += 1;
			continue;
		}
		if let Some(pi) = mesh.tiles[ti].polys.iter().position(|p| p.raw_idx == raw_idx) {
			let c = mesh.tiles[ti].poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
			if has_seeded_below(mesh, &poly_gid, &mut uf, &seeded_roots, c[0], c[1], c[2], 2.5, 1.5, 4.0) {
				continue;
			}
			seeded_roots.insert(r);
			stats.seeds_matched += 1;
		}
	}

	// Pass 1B: 3D NPC and object spawns from `spawnz.json`.
	// Tight vertical snap (max_dz = 5 yd) so hanging decor never snaps up 16 yd onto a roof;
	// NPCs hovering steeply above an already-seeded floor never seed overhanging roof/spire islands;
	// decorative objects never seed unseeded ledges within 12 yd XY of an already-seeded component.
	for seed in seeds {
		let PruneSeed::Spawn3D { wx, wy, wz, is_object } = *seed else { continue };
		let Some((gid, poly_z)) = snap_3d_global_with_z(mesh, &poly_gid, wx, wy, wz, 8.0, 5.0) else { continue };
		let r = uf.find(gid);
		// A walked seed can get there first. Only NPCs and fixed places
		// establish that a room is populated, since decor can sit on roofs.
		if !is_object {
			populated.insert(r);
		}
		if seeded_roots.contains(&r) {
			stats.seeds_matched += 1;
			continue;
		}
		if is_object && has_seeded_near_xy(mesh, &poly_gid, &mut uf, &seeded_roots, wx, wy, 12.0) {
			continue;
		}
		let z_ref = poly_z.min(wz);
		if has_seeded_below(mesh, &poly_gid, &mut uf, &seeded_roots, wx, wy, z_ref, 8.0, 1.5, 16.0) {
			continue;
		}
		seeded_roots.insert(r);
		stats.seeds_matched += 1;
	}

	// Pass 2: 2D heightless seeds — never seed any new component if an already-seeded component
	// exists within 35 yd XY (covers map-percent quantization jitter so city 2D spawns never jump
	// across a wall onto roofs, canyon rims, or hollow rock chambers, while isolated zones/islands
	// lacking 3D seeds remain 100% seeded).
	for seed in seeds {
		let PruneSeed::Point2D { wx, wy } = *seed else { continue };
		if has_seeded_near_xy(mesh, &poly_gid, &mut uf, &seeded_roots, wx, wy, 35.0) {
			stats.seeds_matched += 1;
			continue;
		}
		let (tx, ty) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx, wy);
		let mut hit = false;
		if let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) {
			let t = &mesh.tiles[ti];
			let gids = &poly_gid[ti];
			let mut best_unseeded: Option<(u32, f64, u32)> = None; // (comp_size, centroid_z, root)
			for (pi, &gid) in gids.iter().enumerate() {
				if gid != u32::MAX && point_in_poly_2d(t, mesh.orig_wx, mesh.orig_wy, pi, wx, wy) {
					hit = true;
					let r = uf.find(gid);
					let sz = uf.size[r as usize];
					let cz = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi)[2];
					if best_unseeded.is_none_or(|b| sz > b.0 || (sz == b.0 && cz < b.1)) {
						best_unseeded = Some((sz, cz, r));
					}
				}
			}
			if let Some((_, _, r)) = best_unseeded {
				seeded_roots.insert(r);
			}
		}
		if !hit {
			// Fallback within 10 yd XY when no seeded component is nearby: pick largest component (no z=0 bias).
			if let Some(r) = snap_2d_largest_comp(mesh, &poly_gid, &mut uf, wx, wy, 10.0) {
				seeded_roots.insert(r);
				hit = true;
			}
		}
		if hit {
			stats.seeds_matched += 1;
		}
	}

	// A bridge may attach an otherwise unseeded plateau. Resolve the final
	// component roots only after the retained bridges have been joined.
	let mut anchors = seeded_roots.clone();
	if tier == PruneTier::V4 {
		for gid in count as u32..total_alive {
			let root = uf.find(gid);
			if uf.size[root as usize] >= 200 {
				anchors.insert(root);
			}
		}
	}
	let keep = attach_slides(&mut uf, &steep, &heights, &indoor, &anchors, edges);
	for (id, (ti, pi)) in candidates.into_iter().enumerate() {
		if keep[id] {
			poly_gid[ti][pi] = id as u32;
		} else {
			stats.dropped_rutsch += 1;
		}
	}
	let seeded_roots: FxHashSet<u32> = seeded_roots.into_iter().map(|g| uf.find(g)).collect();

	// Count components and decide keep mask per root.
	let mut all_roots: FxHashSet<u32> = FxHashSet::default();
	let mut kept_roots: FxHashSet<u32> = FxHashSet::default();
	for gid in count as u32..total_alive {
		let r = uf.find(gid);
		if all_roots.insert(r) {
			let keep = seeded_roots.contains(&r) || (tier == PruneTier::V4 && uf.size[r as usize] >= 200);
			if keep {
				kept_roots.insert(r);
			}
		}
	}
	// A covered surface between a playable floor and outdoor terrain can
	// be the exterior skin of a cave. Heightless sightings alone cannot
	// distinguish it from the room underneath.
	let main = kept_roots.iter().copied().max_by_key(|&r| (uf.size[r as usize], r));
	let populated: FxHashSet<_> = populated.into_iter().map(|g| uf.find(g)).collect();
	let mut counts = FxHashMap::<u32, (usize, usize)>::default();
	for (t, roots) in mesh.tiles.iter().zip(&mut poly_gid) {
		for id in roots.iter_mut().filter(|id| **id != u32::MAX) {
			*id = uf.find(*id);
		}
		for (pi, &r) in roots.iter().enumerate() {
			if Some(r) == main || !kept_roots.contains(&r) {
				continue;
			}
			let (covered, buried) = counts.entry(r).or_default();
			*covered += usize::from(t.polys[pi].attr & attr::COVERED_ROOF != 0);
			if !populated.contains(&r) && buried_column(mesh, t, pi, roots, &kept_roots, grid) {
				*buried += 1;
			}
		}
	}
	*islands = Islands::default();
	for (r, (covered, buried)) in counts {
		let n = uf.size[r as usize] as usize;
		if covered * 2 >= n {
			if !populated.contains(&r) && buried * 2 >= n {
				kept_roots.remove(&r);
				stats.buried_shells += 1;
			} else if n >= 8 && populated.contains(&r) && seeded_roots.contains(&r) {
				islands.rooms.insert(r);
			}
		}
	}
	stats.total_components = all_roots.len();
	stats.seeded_components = seeded_roots.len();
	stats.kept_components = kept_roots.len();

	// 5. Filter tiles and polygons in-place, compacting vertices.
	let mut new_tiles = Vec::with_capacity(mesh.tiles.len());
	let mut new_by_key = FxHashMap::default();

	for (ti, mut tile) in std::mem::take(&mut mesh.tiles).into_iter().enumerate() {
		let gids = &poly_gid[ti];
		let key = tile.key();
		let mut kept_polys = Vec::with_capacity(tile.polys.len());
		for (pi, poly) in tile.polys.into_iter().enumerate() {
			let r = gids[pi];
			if r == u32::MAX {
				continue;
			}
			if kept_roots.contains(&r) {
				if Some(r) != main {
					islands.roots.insert((key, poly.raw_idx), r);
				}
				kept_polys.push(poly);
			} else {
				stats.dropped_unseeded += 1;
			}
		}
		if kept_polys.is_empty() {
			continue;
		}
		tile.polys = kept_polys;
		tile.compact_verts();
		stats.kept_polys += tile.polys.len();
		new_by_key.insert(tile.key(), new_tiles.len());
		new_tiles.push(tile);
	}

	stats.kept_tiles = new_tiles.len();
	mesh.tiles = new_tiles;
	mesh.by_key = new_by_key;
	stats
}

#[derive(Clone, Copy, Debug, Default)]
pub struct BuriedStripStats {
	pub stripped_buried: usize,
	pub stripped_orphans: usize,
	pub kept_polys: usize,
	pub kept_tiles: usize,
}

/// Stage 3.5 — Strip buried ADT terrain slabs (`NORMAL`/`GENTLE`/`STEEP`, `wmo_area == 0`, non-water,
/// non-road) lying strictly (`> 3.0 yd`) underneath a `CITY` WMO polygon (`base == CITY && wmo_area > 0`)
/// in the same column, then re-run connected-component pruning so no orphaned fragments survive
/// (such as isolated dirt inside hollow city towers).
///
/// Safe for all 6 capitals:
/// - Ironforge (`wmo_area > 0`, `z ~ 501`) sits BELOW Dun Morogh mountain (`z ~ 768..814`), so neither is stripped.
/// - Undercity real floors (`base == CITY, wmo_area > 0`, `z ~ -62..-41`) and Ruins surface (`z ~ +60`) stay intact,
///   while hollow Tirisfal dirt slabs (`wmo_area == 0`, `z ~ -7..+35`) beneath Ruins are stripped.
/// - Orgrimmar / Stormwind / Darnassus buried ADT terrain under WMO streets is completely stripped.
pub fn strip_buried_under_city(mesh: &mut WrngContinent, seeds: &[PruneSeed], bridges: &[PruneBridge], tier: PruneTier) -> BuriedStripStats {
	strip_buried_under_city_indexed(mesh, seeds, bridges, tier, &mut Islands::default(), None)
}

pub(crate) fn strip_buried_under_city_indexed(mesh: &mut WrngContinent, seeds: &[PruneSeed], bridges: &[PruneBridge], tier: PruneTier, islands: &mut Islands, grid: Option<&Grid>) -> BuriedStripStats {
	let orig_wx = mesh.orig_wx;
	let orig_wy = mesh.orig_wy;

	// Mark buried terrain polygons per tile in parallel.
	let drop_masks: Vec<Vec<bool>> = mesh
		.tiles
		.par_iter()
		.map(|t| {
			let np = t.polys.len();
			let mut drop = vec![false; np];
			// Collect city WMO polygons (index + centroid Z + 2D AABB for fast rejection).
			let mut city_polys: Vec<(usize, f64, f64, f64, f64, f64)> = Vec::new();
			for (pi, p) in t.polys.iter().enumerate() {
				if attr::base_class(p.attr) == attr::CITY && p.wmo_area != 0 {
					let mut x0 = f64::INFINITY;
					let mut x1 = f64::NEG_INFINITY;
					let mut y0 = f64::INFINITY;
					let mut y1 = f64::NEG_INFINITY;
					let mut sz = 0.0;
					for &vi in &p.verts {
						let w = t.vert_world(orig_wx, orig_wy, vi);
						x0 = x0.min(w[0]);
						x1 = x1.max(w[0]);
						y0 = y0.min(w[1]);
						y1 = y1.max(w[1]);
						sz += w[2];
					}
					let cz = sz / p.verts.len() as f64;
					city_polys.push((pi, cz, x0, x1, y0, y1));
				}
			}
			if city_polys.is_empty() {
				return drop;
			}
			// Protect real player-walked city doorways, archways, sewer mouths, and tower ramps
			// (`desire_tier > 0`, `wmo_area == 0`) that are seamlessly stitched by shared edges
			// (up to 2 hops, or across a tile border) to a `CITY && wmo_area != 0` floor polygon.
			// Detached buried ADT terrain sheets far below city foundations never share an edge
			// with a `CITY && wmo_area != 0` polygon and are still stripped completely.
			let mut edge_to_polys: FxHashMap<(u16, u16), Vec<usize>> = FxHashMap::default();
			for (pi, p) in t.polys.iter().enumerate() {
				let nv = p.verts.len();
				for i in 0..nv {
					let a = p.verts[i];
					let b = p.verts[(i + 1) % nv];
					let key = if a < b { (a, b) } else { (b, a) };
					edge_to_polys.entry(key).or_default().push(pi);
				}
			}
			let mut near_city_walked = vec![false; np];
			let mut bfs: Vec<(usize, u8)> = Vec::new();
			for &(ci, _, _, _, _, _) in &city_polys {
				near_city_walked[ci] = true;
				bfs.push((ci, 0));
			}
			// Also seed walked `wmo_area == 0` border polygons touching a `CITY && wmo_area != 0`
			// polygon on an adjacent cardinal tile within walkable climb (`2.14 yd`).
			for (pi, p) in t.polys.iter().enumerate() {
				if near_city_walked[pi] || p.wmo_area != 0 || attr::desire_tier(p.attr) == 0 {
					continue;
				}
				let mut sides = 0u8;
				let mut z_min = f64::INFINITY;
				let mut z_max = f64::NEG_INFINITY;
				for &vi in &p.verts {
					let v = t.verts[vi as usize];
					if v.gx == 0 {
						sides |= 1;
					}
					if v.gx == 200 {
						sides |= 2;
					}
					if v.gz == 0 {
						sides |= 4;
					}
					if v.gz == 200 {
						sides |= 8;
					}
					let wz = t.vert_world(orig_wx, orig_wy, vi)[2];
					z_min = z_min.min(wz);
					z_max = z_max.max(wz);
				}
				if sides == 0 {
					continue;
				}
				let dirs: [(u8, i32, i32, u8, bool); 4] = [(1, -1, 0, 200, true), (2, 1, 0, 0, true), (4, 0, -1, 200, false), (8, 0, 1, 0, false)];
				'border_search: for &(bit, dtx, dty, opp_coord, is_gx) in &dirs {
					if (sides & bit) == 0 {
						continue;
					}
					let Some(&nti) = mesh.by_key.get(&crate::cost::tile_key(t.tx + dtx, t.ty + dty)) else {
						continue;
					};
					let nt = &mesh.tiles[nti];
					for np_poly in &nt.polys {
						if attr::base_class(np_poly.attr) != attr::CITY || np_poly.wmo_area == 0 {
							continue;
						}
						for &nvi in &np_poly.verts {
							let nv = nt.verts[nvi as usize];
							let on_opp = if is_gx { nv.gx == opp_coord } else { nv.gz == opp_coord };
							if on_opp {
								let nwz = nt.vert_world(orig_wx, orig_wy, nvi)[2];
								if nwz >= z_min - 2.14 && nwz <= z_max + 2.14 {
									near_city_walked[pi] = true;
									bfs.push((pi, 1));
									break 'border_search;
								}
							}
						}
					}
				}
			}
			let mut head = 0usize;
			while head < bfs.len() {
				let (u, depth) = bfs[head];
				head += 1;
				if depth >= 2 {
					continue;
				}
				let nv = t.polys[u].verts.len();
				for i in 0..nv {
					let a = t.polys[u].verts[i];
					let b = t.polys[u].verts[(i + 1) % nv];
					let key = if a < b { (a, b) } else { (b, a) };
					if let Some(nbrs) = edge_to_polys.get(&key) {
						for &v in nbrs {
							if !near_city_walked[v] && attr::desire_tier(t.polys[v].attr) > 0 {
								near_city_walked[v] = true;
								bfs.push((v, depth + 1));
							}
						}
					}
				}
			}
			let under_city = |wx: f64, wy: f64, wz: f64| -> bool {
				for &(qi, qz, x0, x1, y0, y1) in &city_polys {
					if qz - wz > 3.0 && wx >= x0 - 0.1 && wx <= x1 + 0.1 && wy >= y0 - 0.1 && wy <= y1 + 0.1 && point_in_poly_2d(t, orig_wx, orig_wy, qi, wx, wy) {
						return true;
					}
				}
				false
			};
			for (pi, p) in t.polys.iter().enumerate() {
				if p.wmo_area != 0 || near_city_walked[pi] {
					continue;
				}
				let bc = attr::base_class(p.attr);
				if !matches!(bc, attr::NORMAL | attr::GENTLE | attr::STEEP) {
					continue;
				}
				let c = t.poly_centroid(orig_wx, orig_wy, pi);
				if under_city(c[0], c[1], c[2]) {
					drop[pi] = true;
					continue;
				}
				// Also catch wide buried triangles spanning a pillar/shaft gap whose majority of vertices sit under city WMO.
				let mut verts_under = 0usize;
				for &vi in &p.verts {
					let w = t.vert_world(orig_wx, orig_wy, vi);
					if under_city(w[0], w[1], w[2]) {
						verts_under += 1;
						if verts_under >= 2 {
							drop[pi] = true;
							break;
						}
					}
				}
			}
			drop
		})
		.collect();

	let mut stripped_buried = 0usize;
	let mut new_tiles = Vec::with_capacity(mesh.tiles.len());
	let mut new_by_key = FxHashMap::default();

	for (ti, mut tile) in std::mem::take(&mut mesh.tiles).into_iter().enumerate() {
		let mask = &drop_masks[ti];
		let any_drop = mask.iter().any(|&d| d);
		if any_drop {
			let mut kept = Vec::with_capacity(tile.polys.len());
			for (pi, p) in tile.polys.into_iter().enumerate() {
				if mask[pi] {
					stripped_buried += 1;
				} else {
					kept.push(p);
				}
			}
			if kept.is_empty() {
				continue;
			}
			tile.polys = kept;
			tile.compact_verts();
		}
		new_by_key.insert(tile.key(), new_tiles.len());
		new_tiles.push(tile);
	}
	mesh.tiles = new_tiles;
	mesh.by_key = new_by_key;

	// Re-run connected-component pruning after stripping buried terrain so orphaned slabs (e.g. hollow tower cores) drop.
	let mut stripped_orphans = 0usize;
	if stripped_buried > 0 {
		let reprune = prune_continent_indexed(mesh, seeds, bridges, tier, islands, grid);
		stripped_orphans = reprune.dropped_unseeded;
	}

	let kept_polys: usize = mesh.tiles.iter().map(|t| t.polys.len()).sum();
	BuriedStripStats { stripped_buried, stripped_orphans, kept_polys, kept_tiles: mesh.tiles.len() }
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::cost::{TILE_SIDE, VOXEL};
	use crate::overlay::refresh_city_covered_from_mesh;
	use crate::wrng::{IngestStats, RawPoly, VoxelVert};

	fn push_rect_poly(tile: &mut RawTile, raw_idx: u16, gx0: u8, gx1: u8, gz0: u8, gz1: u8, gy: u16, area: u8, attr_byte: u8, wmo_area: u32) {
		let base = tile.verts.len() as u16;
		tile.verts.push(VoxelVert { gx: gx0, gz: gz0, gy });
		tile.verts.push(VoxelVert { gx: gx0, gz: gz1, gy });
		tile.verts.push(VoxelVert { gx: gx1, gz: gz1, gy });
		tile.verts.push(VoxelVert { gx: gx1, gz: gz0, gy });
		tile.polys.push(RawPoly { raw_idx, verts: vec![base, base + 1, base + 2, base + 3], area, attr: attr_byte, wmo_area, ext_links: Vec::new() });
	}

	fn build_grid_component(tile: &mut RawTile, start_raw: u16, gx0: u8, gz0: u8, cols: usize, rows: usize, step: u8, gy: u16, attr_byte: u8, wmo_area: u32) {
		let mut v_idx: FxHashMap<(u8, u8, u16), u16> = FxHashMap::default();
		let mut get_v = |verts: &mut Vec<VoxelVert>, gx: u8, gz: u8, gy: u16| -> u16 {
			*v_idx.entry((gx, gz, gy)).or_insert_with(|| {
				let id = verts.len() as u16;
				verts.push(VoxelVert { gx, gz, gy });
				id
			})
		};
		let mut raw = start_raw;
		for r in 0..rows {
			for c in 0..cols {
				let x0 = gx0 + (c as u8) * step;
				let x1 = x0 + step;
				let z0 = gz0 + (r as u8) * step;
				let z1 = z0 + step;
				let v0 = get_v(&mut tile.verts, x0, z0, gy);
				let v1 = get_v(&mut tile.verts, x0, z1, gy);
				let v2 = get_v(&mut tile.verts, x1, z1, gy);
				let v3 = get_v(&mut tile.verts, x1, z0, gy);
				tile.polys.push(RawPoly { raw_idx: raw, verts: vec![v0, v1, v2, v3], area: wrng_area::BODEN, attr: attr_byte, wmo_area, ext_links: Vec::new() });
				raw += 1;
			}
		}
	}

	#[test]
	fn outdoor_slide_selection_follows_stops_and_busy_tiles() {
		let mesh = WrngContinent { map_id: 0, orig_wx: 0., orig_wy: 0., orig_wz: 0., tile_w: TILE_SIDE, tile_h: TILE_SIDE, by_key: Default::default(), tiles: vec![], stats: Default::default() };
		let mut seeds = vec![PruneSeed::Point3D { wx: TILE_SIDE * 1.5, wy: TILE_SIDE * 2.5, wz: 0. }];
		seeds.extend((0..79).map(|raw_idx| PruneSeed::RawPoly { tx: 10, ty: 12, raw_idx }));
		let focus = slide_tiles(&mesh, &seeds);
		assert_eq!(focus.len(), 25);
		assert!(focus.contains(&tile_key(4, -1)));
		assert!(!focus.contains(&tile_key(10, 12)));
		seeds.push(PruneSeed::RawPoly { tx: 10, ty: 12, raw_idx: 79 });
		let focus = slide_tiles(&mesh, &seeds);
		assert!(focus.contains(&tile_key(12, 14)));
		assert!(!focus.contains(&tile_key(13, 14)));
	}

	#[test]
	fn rutsch_caps_the_entire_run_across_overlapping_paths() {
		// Two slides share a middle section. Separate short routes must not
		// combine into a longer descent when packed with all shared edges.
		let keep = |top: f64, steep: bool| {
			let heights = [30., 15., 10., top, 0., 26., 12.];
			let edges = vec![(3, 0), (0, 1), (1, 2), (2, 4), (5, 1), (1, 6)];
			attach_slides(&mut UnionFind::new(7), &[false, steep, false], &heights, &[false; 7], &(3..7).collect(), edges)
		};
		assert_eq!(keep(80., false), [true, true, true]);
		assert_eq!(keep(80.1, false), [false, false, false]);
		assert_eq!(keep(48., true), [true, true, true]);
		assert_eq!(keep(48.1, true), [false, false, false]);
	}

	#[test]
	fn buried_shell_requires_a_real_floor_seed() {
		let mut t = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0., walkable_climb: 1., verts: vec![], polys: vec![], has_offmesh: false };
		build_grid_component(&mut t, 0, 0, 0, 2, 2, 20, 0, attr::COVERED_ROOF, 1);
		push_rect_poly(&mut t, 4, 0, 40, 0, 40, 24, wrng_area::BODEN, attr::COVERED_ROOF, 1);
		push_rect_poly(&mut t, 5, 0, 40, 0, 40, 80, wrng_area::BODEN, attr::NORMAL, 0);
		let mut mesh = WrngContinent {
			map_id: 0,
			orig_wx: 0.,
			orig_wy: 0.,
			orig_wz: 0.,
			tile_w: TILE_SIDE,
			tile_h: TILE_SIDE,
			by_key: [(t.key(), 0)].into_iter().collect(),
			tiles: vec![t],
			stats: Default::default(),
		};
		// The roof is seen first, so the walked-seed guard alone cannot catch it.
		let mut seeds: Vec<_> = [4, 0, 5].map(|raw_idx| PruneSeed::RawPoly { tx: 0, ty: 0, raw_idx }).into();
		seeds[2] = PruneSeed::Point3D { wx: 4., wy: 4., wz: 80. * VOXEL };
		let stats = prune_continent(&mut mesh.clone(), &seeds, &[], PruneTier::V5);
		assert_eq!((stats.kept_polys, stats.buried_shells), (5, 1));
		seeds.push(PruneSeed::Spawn3D { wx: 4., wy: 4., wz: 24. * VOXEL, is_object: true });
		assert_eq!(prune_continent(&mut mesh.clone(), &seeds, &[], PruneTier::V5).kept_polys, 5);
		seeds.push(PruneSeed::Spawn3D { wx: 4., wy: 4., wz: 24. * VOXEL, is_object: false });
		assert_eq!(prune_continent(&mut mesh, &seeds, &[], PruneTier::V5).kept_polys, 6);
	}

	#[test]
	fn prune_v5_drops_unseeded_roof_and_guards_perched_spawns_and_2d_seeds() {
		assert_eq!(PruneTier::default(), PruneTier::V5);
		assert_eq!(PruneTier::parse(None), Ok(PruneTier::V5));

		// Tile (0,0): street at z=10 (gy=38), 225-poly unreachable roof at z=55 (gy=206) directly above,
		// plus a small decorative overhang at z=40 (gy=150) offset by 8 yd.
		let mut t0 = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		build_grid_component(&mut t0, 0, 10, 10, 2, 2, 30, 38, attr::CITY, 144_410); // 4-poly street
		build_grid_component(&mut t0, 10, 10, 10, 15, 15, 4, 206, attr::CITY, 144_411); // 225-poly roof (would survive V4 >= 200!)
		push_rect_poly(&mut t0, 300, 95, 115, 10, 40, 150, wrng_area::BODEN, attr::NORMAL, 0); // overhang 8 yd from street

		// Tile (2,0): genuinely separate playable horizontal island ~110 yd away, seeded ONLY by Point2D.
		let mut t2 = RawTile { tx: 2, ty: 0, detour_tile_idx: 1, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		build_grid_component(&mut t2, 0, 20, 20, 2, 2, 25, 38, attr::NORMAL, 0);

		let make_mesh = || {
			let tiles = vec![t0.clone(), t2.clone()];
			let by_key = tiles.iter().enumerate().map(|(i, t)| (t.key(), i)).collect();
			WrngContinent { map_id: 1, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles, by_key, stats: IngestStats::default() }
		};

		let street_wx = 40.0 * VOXEL;
		let street_wy = 40.0 * VOXEL;
		let street_wz = 38.0 * VOXEL;
		let roof_wz = 206.0 * VOXEL;
		let overhang_wx = 25.0 * VOXEL;
		let overhang_wy = 105.0 * VOXEL;
		let island_wx = 45.0 * VOXEL;
		let island_wy = (2.0 * 200.0 + 45.0) * VOXEL;

		// Legacy V4 keeps the unseeded 225-poly roof because size >= 200.
		let mut mesh_v4 = make_mesh();
		let seeds_basic = vec![PruneSeed::Point3D { wx: street_wx, wy: street_wy, wz: street_wz }, PruneSeed::Point2D { wx: island_wx, wy: island_wy }];
		let s4 = prune_continent(&mut mesh_v4, &seeds_basic, &[], PruneTier::V4);
		assert!(s4.kept_polys >= 225 + 8, "V4 should retain >=200 unseeded roof, kept {}", s4.kept_polys);

		// V5 drops the unseeded 225-poly roof AND resists perched bird spawns, hanging objects,
		// stray RawPoly telemetry overhangs, and noisy nearby Point2D seeds while keeping the distant island.
		let mut mesh_v5 = make_mesh();
		let seeds_adversarial = vec![
			PruneSeed::Point3D { wx: street_wx, wy: street_wy, wz: street_wz },
			PruneSeed::RawPoly { tx: 0, ty: 0, raw_idx: 10 },                                            // stray telemetry on z=55 roof
			PruneSeed::Spawn3D { wx: street_wx, wy: street_wy, wz: roof_wz, is_object: false },          // perched bird on roof
			PruneSeed::Spawn3D { wx: overhang_wx, wy: overhang_wy, wz: 150.0 * VOXEL, is_object: true }, // hanging banner
			PruneSeed::Point2D { wx: overhang_wx, wy: overhang_wy },                                     // noisy 2D seed within 35 yd of street
			PruneSeed::Point2D { wx: island_wx, wy: island_wy },                                         // isolated island > 100 yd away
		];
		let s5 = prune_continent(&mut mesh_v5, &seeds_adversarial, &[], PruneTier::V5);
		assert_eq!(s5.kept_polys, 8, "expected only 4 street + 4 island polys under V5, got {}", s5.kept_polys);
		assert_eq!(s5.kept_tiles, 2, "expected street tile and isolated island tile to survive");
		for t in &mesh_v5.tiles {
			for (pi, _) in t.polys.iter().enumerate() {
				let cz = t.poly_centroid(0.0, 0.0, pi)[2];
				assert!(cz < 20.0, "roof/overhang poly at z={cz} must be pruned");
			}
		}
	}

	#[test]
	fn strip_buried_under_city_removes_buried_adt_and_orphans_but_keeps_undercity_and_mountain_above() {
		let mut t0 = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: -60.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		let z_to_gy = |z: f64| -> u16 { ((z + 60.0) / VOXEL).round() as u16 };

		// 1. Open-sky CITY street at z = 20 (wmo_area = 144410), spanning gx=10..100, gz=10..50.
		push_rect_poly(&mut t0, 1, 10, 100, 10, 50, z_to_gy(20.0), wrng_area::BODEN, attr::CITY, 144_410);
		// 2. Buried NORMAL ADT slab directly underneath at z = 2 (wmo_area = 0), connected to an unseeded
		//    hollow-tower core poly offset far from the buried seed (> 22 yd away at gx=100..120, not under city).
		let gy_buried = z_to_gy(2.0);
		let b0 = t0.verts.len() as u16;
		t0.verts.push(VoxelVert { gx: 10, gz: 10, gy: gy_buried });
		t0.verts.push(VoxelVert { gx: 10, gz: 50, gy: gy_buried });
		t0.verts.push(VoxelVert { gx: 100, gz: 50, gy: gy_buried });
		t0.verts.push(VoxelVert { gx: 100, gz: 10, gy: gy_buried });
		t0.verts.push(VoxelVert { gx: 120, gz: 50, gy: gy_buried });
		t0.verts.push(VoxelVert { gx: 120, gz: 10, gy: gy_buried });
		t0.polys.push(RawPoly { raw_idx: 2, verts: vec![b0, b0 + 1, b0 + 2, b0 + 3], area: wrng_area::BODEN, attr: attr::NORMAL, wmo_area: 0, ext_links: Vec::new() });
		t0.polys.push(RawPoly { raw_idx: 3, verts: vec![b0 + 3, b0 + 2, b0 + 4, b0 + 5], area: wrng_area::BODEN, attr: attr::NORMAL, wmo_area: 0, ext_links: Vec::new() });
		// 3. Underground playable CITY floor (like Undercity) at z = -50 beneath an upper CITY plaza at z = 60.
		push_rect_poly(&mut t0, 4, 150, 190, 10, 50, z_to_gy(-50.0), wrng_area::BODEN, attr::CITY, 141_120);
		push_rect_poly(&mut t0, 5, 150, 190, 10, 50, z_to_gy(60.0), wrng_area::BODEN, attr::CITY, 141_099);
		// 4. Outdoor NORMAL mountain ABOVE an underground CITY (like Dun Morogh above Ironforge) at z = 120.
		push_rect_poly(&mut t0, 6, 150, 190, 100, 140, z_to_gy(50.0), wrng_area::BODEN, attr::CITY, 142_255);
		push_rect_poly(&mut t0, 7, 150, 190, 100, 140, z_to_gy(120.0), wrng_area::BODEN, attr::NORMAL, 0);
		// 5. WATER canal beneath a CITY bridge (like Stormwind canals): must NEVER be stripped.
		push_rect_poly(&mut t0, 8, 10, 50, 100, 140, z_to_gy(20.0), wrng_area::BODEN, attr::CITY, 144_199);
		push_rect_poly(&mut t0, 9, 10, 50, 100, 140, z_to_gy(5.0), wrng_area::WASSER, attr::WATER, 0);

		let mut by_key = FxHashMap::default();
		by_key.insert(t0.key(), 0);
		let mut mesh = WrngContinent { map_id: 0, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![t0], by_key, stats: IngestStats::default() };

		let seeds = vec![
			PruneSeed::Point3D { wx: 30.0 * VOXEL, wy: 55.0 * VOXEL, wz: 20.0 },    // city street
			PruneSeed::Point3D { wx: 30.0 * VOXEL, wy: 15.0 * VOXEL, wz: 2.0 },     // buried slab seed (>25 yd from hollow core)
			PruneSeed::Point3D { wx: 30.0 * VOXEL, wy: 170.0 * VOXEL, wz: -50.0 },  // Undercity
			PruneSeed::Point3D { wx: 30.0 * VOXEL, wy: 170.0 * VOXEL, wz: 60.0 },   // Ruins
			PruneSeed::Point3D { wx: 120.0 * VOXEL, wy: 170.0 * VOXEL, wz: 50.0 },  // Ironforge
			PruneSeed::Point3D { wx: 120.0 * VOXEL, wy: 170.0 * VOXEL, wz: 120.0 }, // Dun Morogh above IF
			PruneSeed::Point3D { wx: 120.0 * VOXEL, wy: 30.0 * VOXEL, wz: 20.0 },   // SW bridge
			PruneSeed::Point3D { wx: 120.0 * VOXEL, wy: 30.0 * VOXEL, wz: 5.0 },    // SW canal water
		];

		let ss = strip_buried_under_city(&mut mesh, &seeds, &[], PruneTier::V5);
		assert_eq!(ss.stripped_buried, 1, "buried NORMAL slab under city must be stripped");
		assert_eq!(ss.stripped_orphans, 1, "unseeded hollow-tower core attached only via buried slab must be orphaned");
		assert_eq!(ss.kept_polys, 7);

		let kept_raws: FxHashSet<u16> = mesh.tiles[0].polys.iter().map(|p| p.raw_idx).collect();
		assert!(!kept_raws.contains(&2), "buried slab raw_idx=2 must be gone");
		assert!(!kept_raws.contains(&3), "orphan hollow core raw_idx=3 must be gone");
		for must_keep in [1u16, 4, 5, 6, 7, 8, 9] {
			assert!(kept_raws.contains(&must_keep), "playable poly raw_idx={must_keep} must survive");
		}

		// True 3D COVERED_ROOF from mesh geometry: open-sky city street (1) stays uncovered,
		// while Undercity (4) beneath Ruins (5) and Ironforge (6) beneath mountain (7) become covered.
		refresh_city_covered_from_mesh(&mut mesh);
		let by_raw: FxHashMap<u16, u8> = mesh.tiles[0].polys.iter().map(|p| (p.raw_idx, p.attr)).collect();
		assert_eq!(by_raw[&1] & attr::COVERED_ROOF, 0, "open-sky city street must NOT have COVERED_ROOF");
		assert_ne!(by_raw[&4] & attr::COVERED_ROOF, 0, "underground city under upper plaza must have COVERED_ROOF");
		assert_eq!(by_raw[&5] & attr::COVERED_ROOF, 0, "upper open-sky Ruins plaza must NOT have COVERED_ROOF");
		assert_ne!(by_raw[&6] & attr::COVERED_ROOF, 0, "underground city under mountain must have COVERED_ROOF");
	}

	#[test]
	fn strip_buried_under_city_protects_walked_archway_threshold_but_strips_buried_city_slab() {
		let mut t0 = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: -20.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		let z_to_gy = |z: f64| -> u16 { ((z + 20.0) / VOXEL).round() as u16 };

		// 1. Overhead CITY archway roof at z = 99 spanning gx=10..90, gz=10..50.
		push_rect_poly(&mut t0, 1, 10, 90, 10, 50, z_to_gy(99.0), wrng_area::BODEN, attr::CITY, 141_166);
		// 2. Walked STEEP terrain threshold (`wmo_area == 0`, `desire_tier = 2`) at z = 79 passing under the
		//    overhead arch, stitched by a shared edge at gx=50 to a CITY floor poly (`wmo_area = 141166`) at z = 79.
		let gy_arch = z_to_gy(79.0);
		let a0 = t0.verts.len() as u16;
		t0.verts.push(VoxelVert { gx: 10, gz: 10, gy: gy_arch });
		t0.verts.push(VoxelVert { gx: 10, gz: 50, gy: gy_arch });
		t0.verts.push(VoxelVert { gx: 50, gz: 50, gy: gy_arch });
		t0.verts.push(VoxelVert { gx: 50, gz: 10, gy: gy_arch });
		t0.verts.push(VoxelVert { gx: 90, gz: 50, gy: gy_arch });
		t0.verts.push(VoxelVert { gx: 90, gz: 10, gy: gy_arch });
		t0.polys.push(RawPoly { raw_idx: 2, verts: vec![a0, a0 + 1, a0 + 2, a0 + 3], area: wrng_area::HANG, attr: attr::with_desire(attr::STEEP, 2), wmo_area: 0, ext_links: Vec::new() });
		t0.polys.push(RawPoly { raw_idx: 3, verts: vec![a0 + 3, a0 + 2, a0 + 4, a0 + 5], area: wrng_area::BODEN, attr: attr::CITY, wmo_area: 141_166, ext_links: Vec::new() });
		// 3. Detached buried ADT terrain at z = 9 underneath the same city column, even with stale `desire_tier = 3`:
		//    must STILL be stripped because it does NOT share a walkable edge with any CITY WMO floor.
		push_rect_poly(&mut t0, 4, 10, 90, 10, 50, z_to_gy(9.0), wrng_area::BODEN, attr::with_desire(attr::NORMAL, 3), 0);

		let mut by_key = FxHashMap::default();
		by_key.insert(t0.key(), 0);
		let mut mesh = WrngContinent { map_id: 0, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![t0], by_key, stats: IngestStats::default() };

		let seeds = vec![
			PruneSeed::Point3D { wx: 30.0 * VOXEL, wy: 50.0 * VOXEL, wz: 99.0 },
			PruneSeed::Point3D { wx: 30.0 * VOXEL, wy: 70.0 * VOXEL, wz: 79.0 },
			PruneSeed::Point3D { wx: 30.0 * VOXEL, wy: 50.0 * VOXEL, wz: 9.0 },
		];

		let ss = strip_buried_under_city(&mut mesh, &seeds, &[], PruneTier::V5);
		assert_eq!(ss.stripped_buried, 1, "only detached buried slab raw_idx=4 should be stripped");
		let kept: FxHashSet<u16> = mesh.tiles[0].polys.iter().map(|p| p.raw_idx).collect();
		assert!(kept.contains(&2), "walked archway threshold raw_idx=2 stitched to CITY floor must survive");
		assert!(kept.contains(&3), "CITY floor raw_idx=3 must survive");
		assert!(!kept.contains(&4), "detached buried slab raw_idx=4 must be stripped even with desire_tier=3");
	}
}
