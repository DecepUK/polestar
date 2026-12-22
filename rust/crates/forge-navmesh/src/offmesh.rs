//! Stage 5 — 100% Polestar-owned 42-byte off-mesh links.
//!
//! Synthesizes clean off-mesh links after stripping all `.wrng` `art == 1` links:
//! - Lifts from Polestar's `lifts.json` + `TransportAnimation.csv` / `Chokepoints`
//! - Curated overrides from `data/navmesh-overrides.json` (rejecting any portal-pair overlap)
//! - Safe one-way dry drops (`2.0..=14.57 yd`, `BEREICH_BODEN` landing, clear drop shaft,
//!   chained-fall catch-ledge guard, savings filter `>= 15 yd`, Layer C0 telemetry veto, deduped)
//! - Safe deep-water drops (`2.0..=50.0 yd`, `BEREICH_WASSER` landing)
//! - Optional Layer B1/C1/C2 aggregate telemetry links

use crate::codec::border_edges_match_slab;
use crate::cost::{
	attr, drop_extra_cost_yards, move_type, offmesh_flags, tile_key, voxel_to_world, world_to_tile, wrng_area, FALL_COMFORT_FREE, FALL_MAX, FALL_MAX_WATER, GEO_DROP_MAX, RUN_SPEED, SAFE_FALL,
};
use crate::prune::{point_in_poly_2d, Islands, PruneBridge};
use crate::telemetry::{MapTelemetry, VetoDrop};
use crate::wrng::{border_edge_side, side_delta, RawTile, WrngContinent};
use forge_nav::grid::cell_centre;
use forge_nav::pack::chokepoints::{lift_rides, Choke};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use serde::Deserialize;
use serde_json::Value;
use std::collections::VecDeque;
use std::path::Path;

/// Exact fixed byte length of one off-mesh record.
pub const OFFMESH_RECORD_BYTES: usize = 42;

/// One 42-byte continent off-mesh link.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct OffMeshLink {
	pub from_tx: i16,
	pub from_ty: i16,
	/// 1-based polygon index (`1..=np`) in tile `(from_tx, from_ty)`.
	pub from_poly: u16,
	pub to_tx: i16,
	pub to_ty: i16,
	/// 1-based polygon index (`1..=np`) in tile `(to_tx, to_ty)`.
	pub to_poly: u16,
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
	pub move_type: u8,
	pub flags: u8,
	pub extra_cost_half_yd: u16,
	/// 1-based index into `PolestarNavChokepoints[map]`, or `0`.
	pub chokepoint_idx: u16,
}

impl OffMeshLink {
	#[inline]
	pub fn from_tile_key(&self) -> u32 {
		tile_key(self.from_tx as i32, self.from_ty as i32)
	}
	#[inline]
	pub fn to_tile_key(&self) -> u32 {
		tile_key(self.to_tx as i32, self.to_ty as i32)
	}
	#[inline]
	pub fn is_bidir(&self) -> bool {
		(self.flags & offmesh_flags::BIDIR) != 0
	}
	#[inline]
	pub fn extra_cost_yards(&self) -> f64 {
		self.extra_cost_half_yd as f64 * 0.5
	}
	#[inline]
	pub fn dist_3d(&self) -> f64 {
		let dx = (self.ex - self.sx) as f64;
		let dy = (self.ey - self.sy) as f64;
		let dz = (self.ez - self.sz) as f64;
		(dx * dx + dy * dy + dz * dz).sqrt()
	}
}

/// Encode off-mesh links into the exact 42-byte-per-record binary format.
pub fn encode_offmesh(links: &[OffMeshLink]) -> Vec<u8> {
	let mut out = Vec::with_capacity(links.len() * OFFMESH_RECORD_BYTES);
	for l in links {
		out.extend_from_slice(&l.from_tx.to_le_bytes());
		out.extend_from_slice(&l.from_ty.to_le_bytes());
		out.extend_from_slice(&l.from_poly.to_le_bytes());
		out.extend_from_slice(&l.to_tx.to_le_bytes());
		out.extend_from_slice(&l.to_ty.to_le_bytes());
		out.extend_from_slice(&l.to_poly.to_le_bytes());
		out.extend_from_slice(&l.sx.to_le_bytes());
		out.extend_from_slice(&l.sy.to_le_bytes());
		out.extend_from_slice(&l.sz.to_le_bytes());
		out.extend_from_slice(&l.ex.to_le_bytes());
		out.extend_from_slice(&l.ey.to_le_bytes());
		out.extend_from_slice(&l.ez.to_le_bytes());
		out.push(l.move_type);
		out.push(l.flags);
		out.extend_from_slice(&l.extra_cost_half_yd.to_le_bytes());
		out.extend_from_slice(&l.chokepoint_idx.to_le_bytes());
	}
	debug_assert_eq!(out.len(), links.len() * OFFMESH_RECORD_BYTES);
	out
}

/// Decode off-mesh links from the exact 42-byte-per-record binary format.
pub fn decode_offmesh(raw: &[u8]) -> Result<Vec<OffMeshLink>, String> {
	if !raw.len().is_multiple_of(OFFMESH_RECORD_BYTES) {
		return Err(format!("offmesh: byte length {} is not a multiple of {OFFMESH_RECORD_BYTES}", raw.len()));
	}
	let n = raw.len() / OFFMESH_RECORD_BYTES;
	let mut out = Vec::with_capacity(n);
	for i in 0..n {
		let b = &raw[i * OFFMESH_RECORD_BYTES..(i + 1) * OFFMESH_RECORD_BYTES];
		let i16le = |o: usize| i16::from_le_bytes([b[o], b[o + 1]]);
		let u16le = |o: usize| u16::from_le_bytes([b[o], b[o + 1]]);
		let f32le = |o: usize| f32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]]);
		out.push(OffMeshLink {
			from_tx: i16le(0),
			from_ty: i16le(2),
			from_poly: u16le(4),
			to_tx: i16le(6),
			to_ty: i16le(8),
			to_poly: u16le(10),
			sx: f32le(12),
			sy: f32le(16),
			sz: f32le(20),
			ex: f32le(24),
			ey: f32le(28),
			ez: f32le(32),
			move_type: b[36],
			flags: b[37],
			extra_cost_half_yd: u16le(38),
			chokepoint_idx: u16le(40),
		});
	}
	Ok(out)
}

#[derive(Clone, Debug, Deserialize)]
pub struct OverridesFile {
	#[serde(default)]
	pub version: u32,
	#[serde(default)]
	pub overrides: Vec<OverrideEntry>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct OverrideEntry {
	pub id: String,
	pub map: u32,
	pub kind: String,
	#[serde(default)]
	pub bidir: bool,
	pub from: [f64; 3],
	#[serde(default)]
	pub via: Vec<[f64; 3]>,
	pub to: [f64; 3],
	#[serde(default)]
	pub extra_cost: Option<f64>,
}

impl OverridesFile {
	pub fn read(path: &Path) -> Result<Self, String> {
		let bytes = std::fs::read(path).map_err(|e| format!("overrides: {}: {e}", path.display()))?;
		let mut data: Self = serde_json::from_slice(&bytes).map_err(|e| format!("overrides: {}: {e}", path.display()))?;
		let mut segments = Vec::new();
		for mut entry in data.overrides {
			if !entry.via.is_empty() && entry.kind != "swim" {
				return Err(format!("{}: via requires a swim", entry.id));
			}
			for pt in std::mem::take(&mut entry.via) {
				segments.push(OverrideEntry { to: pt, ..entry.clone() });
				entry.from = pt;
			}
			segments.push(entry);
		}
		data.overrides = segments;
		Ok(data)
	}
}

/// Portal pair loaded from `data/forever/travel.json` so no off-mesh link can ever duplicate a portal.
#[derive(Clone, Copy, Debug)]
pub struct PortalPair {
	pub map: u32,
	pub a: [f64; 3],
	pub b: [f64; 3],
}

/// Load same-continent portal pairs from `data/forever/travel.json`.
pub fn load_portal_pairs(root: &Path, map_id: u32) -> Vec<PortalPair> {
	let path = root.join("data/forever/travel.json");
	let mut out = Vec::new();
	if let Ok(bytes) = std::fs::read(&path) {
		if let Ok(doc) = serde_json::from_slice::<Value>(&bytes) {
			for p in doc["transit"]["portals"].as_array().into_iter().flatten() {
				let pt = |v: &Value| -> Option<(u32, [f64; 3])> { Some((v["c"].as_u64()? as u32, [v["wx"].as_f64()?, v["wy"].as_f64()?, v["z"].as_f64().unwrap_or(0.0)])) };
				if let (Some((ca, a)), Some((cb, b))) = (pt(&p["a"]), pt(&p["b"])) {
					if ca == map_id && cb == map_id {
						out.push(PortalPair { map: map_id, a, b });
					}
				}
			}
		}
	}
	// Hard-guard Stormwind Mage Tower portal endpoints even when travel.json is absent.
	if map_id == 0 {
		out.push(PortalPair { map: 0, a: [-9005.0, 860.5, 149.7], b: [-9006.5, 859.5, 29.9] });
	}
	out
}

fn near_portal_pair(portals: &[PortalPair], a: [f64; 3], b: [f64; 3]) -> bool {
	let close = |p: [f64; 3], q: [f64; 3]| -> bool {
		let dxy = ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2)).sqrt();
		dxy <= 20.0 && (p[2] - q[2]).abs() <= 15.0
	};
	portals.iter().any(|pp| (close(a, pp.a) && close(b, pp.b)) || (close(a, pp.b) && close(b, pp.a)))
}

/// Lift specification read from `<grid>/lifts.json` + `TransportAnimation.csv`.
#[derive(Clone, Debug)]
pub struct LiftSpec {
	pub id: String,
	pub name: String,
	pub a: [f64; 3],
	pub b: [f64; 3],
	pub ride_seconds: f64,
}

/// Load Polestar's clean lift specifications for `map_id`.
pub fn load_lifts(grid_dir: Option<&Path>, area_table: Option<&Path>, map_id: u32) -> Vec<LiftSpec> {
	let Some(gdir) = grid_dir else { return Vec::new() };
	let lfile = gdir.join("lifts.json");
	let Ok(bytes) = std::fs::read(&lfile) else { return Vec::new() };
	let Ok(doc) = serde_json::from_slice::<Value>(&bytes) else { return Vec::new() };

	let rides: FxHashMap<String, f64> = area_table.and_then(|at| std::fs::read_to_string(at.with_file_name("TransportAnimation.csv")).ok()).map(|csv| lift_rides(&csv)).unwrap_or_default();

	let mut out = Vec::new();
	for l in doc[map_id.to_string()].as_array().into_iter().flatten() {
		let end_xyz = |v: &Value| -> Option<[f64; 3]> {
			let col = v["col"].as_i64()?;
			let row = v["row"].as_i64()?;
			let k = v["k"].as_i64()?;
			let z = v["z"].as_f64()?;
			let (wx, wy) = cell_centre(col, row, k & 255, k >> 8);
			Some([wx, wy, z])
		};
		let (Some(a), Some(b)) = (end_xyz(&l["a"]), end_xyz(&l["b"])) else { continue };
		let id = l["id"].as_u64().map(|n| n.to_string()).or_else(|| l["id"].as_str().map(str::to_string)).unwrap_or_default();
		let name = l["name"].as_str().unwrap_or("Lift").to_string();
		let dz = (b[2] - a[2]).abs();
		let ride_seconds = rides.get(&id).copied().unwrap_or_else(|| 15.0 + dz / 5.0);
		out.push(LiftSpec { id, name, a, b, ride_seconds });
	}
	out
}

/// Only explicitly selected, short reviewed moves belong in the mesh. A general
/// grid walk's two endpoints do not establish a straight connection.
fn reviewed(map: u32) -> Vec<OverrideEntry> {
	use forge_nav::pack::joins::{joins, step_chain, Kind};
	let mut out = Vec::new();
	for j in joins().into_iter().filter(|j| j.map == map && j.mesh) {
		let mut chain = vec![j.a];
		chain.extend(j.via);
		chain.push(j.b);
		let drop = j.kind == Kind::Drop;
		if !drop && (j.kind != Kind::Step || step_chain(&chain).is_none()) {
			continue;
		}
		for w in chain.windows(2) {
			let ((x, y, Some(z)), (u, v, Some(h))) = (w[0], w[1]) else { continue };
			let kind = if !drop {
				"stitch"
			} else if z - h > SAFE_FALL {
				"drop_crowd"
			} else {
				"drop"
			};
			out.push(OverrideEntry { id: j.id.clone(), map, kind: kind.into(), via: Vec::new(), bidir: !drop, from: [x, y, z], to: [u, v, h], extra_cost: None });
		}
	}
	out
}

pub(crate) fn floor_z(mesh: &WrngContinent, t: &RawTile, pi: usize, x: f64, y: f64) -> Option<f64> {
	let p = &t.polys[pi];
	let vert = |idx: usize| t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[idx]);
	let a = vert(0);
	let pt = [x, y, 0.];
	for k in 1..p.verts.len() - 1 {
		let b = vert(k);
		let c = vert(k + 1);
		let cross = |u: [f64; 3], v: [f64; 3]| crate::cost::cross2d(a[0], a[1], u[0], u[1], v[0], v[1]);
		let den = cross(b, c);
		if den <= 0. {
			continue;
		}
		let (u, v) = (cross(pt, c) / den, cross(b, pt) / den);
		if u >= 0. && v >= 0. && u + v <= 1. {
			return Some(a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]));
		}
	}
	None
}

/// Project to a polygon edge or the triangle under the point, rather than
/// shifting takeoff and landing to the centres of two potentially wide floors.
fn project(mesh: &WrngContinent, pt: [f64; 3], radius: f64, height: f64, areas: &[u8]) -> Option<(usize, usize, [f64; 3])> {
	let [x, y, z] = pt;
	let (tx, ty) = world_to_tile(mesh.orig_wx, mesh.orig_wy, x, y);
	let mut best = None;
	let mut score = f64::INFINITY;
	for i in tx - 1..=tx + 1 {
		for j in ty - 1..=ty + 1 {
			let Some(&ti) = mesh.by_key.get(&tile_key(i, j)) else { continue };
			let t = &mesh.tiles[ti];
			for (pi, p) in t.polys.iter().enumerate() {
				if !areas.contains(&p.area) {
					continue;
				}
				let vert = |idx: usize| t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[idx % p.verts.len()]);
				let mut consider = |q: [f64; 3]| {
					let d = (q[0] - x).hypot(q[1] - y);
					let dz = (q[2] - z).abs();
					if d <= radius && dz <= height && d + dz * 1.5 < score {
						score = d + dz * 1.5;
						best = Some((ti, pi, q));
					}
				};
				if let Some(h) = floor_z(mesh, t, pi, x, y) {
					consider([x, y, h]);
					continue;
				}
				for k in 0..p.verts.len() {
					let b = vert(k);
					let c = vert(k + 1);
					let (dx, dy) = (c[0] - b[0], c[1] - b[1]);
					let f = (((x - b[0]) * dx + (y - b[1]) * dy) / (dx * dx + dy * dy).max(1e-10)).clamp(0., 1.);
					consider([b[0] + f * dx, b[1] + f * dy, b[2] + f * (c[2] - b[2])]);
				}
			}
		}
	}
	best
}

const DRY: &[u8] = &[wrng_area::BODEN, wrng_area::HANG];

/// Off the Stormwind shore, whole water tiles are absent from the mesh.
/// Require continuous swimmable water at the selected grid's surface, all
/// the way between the two real water polygons. Never bridge dry land.
fn open_water(grid_dir: Option<&Path>, map: u32, a: [f64; 3], b: [f64; 3]) -> bool {
	use forge_nav::grid::{cell_of, flag, Grid, TILE_CELLS};
	let Some(grid) = grid_dir.and_then(|dir| Grid::open(dir, 4).ok()) else {
		return false;
	};
	let n = (b[0] - a[0]).hypot(b[1] - a[1]).ceil().max(1.) as usize;
	(0..=n).all(|s| {
		let t = s as f64 / n as f64;
		let (col, row, i, j) = cell_of(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]));
		let Some(tile) = grid.tile(map, col, row) else {
			return false;
		};
		let k = j as usize * TILE_CELLS + i as usize;
		(tile.first[k]..tile.first[k + 1]).any(|e| {
			let e = e as usize;
			tile.flags[e] & (flag::BLOCKED | flag::SWIM) == flag::SWIM && (tile.z[e] as f64 - a[2] - t * (b[2] - a[2])).abs() < 2.
		})
	})
}

/// A recorded step can name a floor missing from the source mesh. Give
/// that point a small isolated footprint reached only via reviewed steps.
/// Drops always require real takeoff and landing polygons.
pub fn preserve_steps(mesh: &mut WrngContinent, root: &Path, overrides_path: Option<&Path>, grid_dir: Option<&Path>) -> Result<(), String> {
	use crate::cost::VOXEL;
	use crate::wrng::{RawPoly, VoxelVert};
	let ov_path = overrides_path.map(Path::to_path_buf).unwrap_or_else(|| root.join("data/navmesh-overrides.json"));
	let mut connections = reviewed(mesh.map_id);
	if ov_path.is_file() {
		for e in OverridesFile::read(&ov_path)?.overrides {
			if e.map == mesh.map_id && e.kind == "swim" && open_water(grid_dir, e.map, e.from, e.to) {
				connections.push(e);
			}
		}
	}
	for e in connections.into_iter().filter(|e| e.bidir) {
		let water = e.kind == "swim";
		let area = if water { wrng_area::WASSER } else { wrng_area::BODEN };
		for pt in [e.from, e.to] {
			if project(mesh, pt, if water { 0.25 } else { 2.0 }, 2.5, if water { &[wrng_area::WASSER] } else { DRY }).is_some() {
				continue;
			}
			let [x, y, z] = pt;
			let (tx, ty) = world_to_tile(mesh.orig_wx, mesh.orig_wy, x, y);
			let key = tile_key(tx, ty);
			if water && !mesh.by_key.contains_key(&key) {
				mesh.by_key.insert(key, mesh.tiles.len());
				mesh.tiles.push(RawTile { tx, ty, detour_tile_idx: u32::MAX, z_base: z as f32, walkable_climb: 1., verts: Vec::new(), polys: Vec::new(), has_offmesh: false });
			}
			let Some(&ti) = mesh.by_key.get(&key) else { continue };
			let t = &mut mesh.tiles[ti];
			let gx = ((y - mesh.orig_wy) / VOXEL - tx as f64 * 200.).round().clamp(4., 196.) as u8;
			let gz = ((x - mesh.orig_wx) / VOXEL - ty as f64 * 200.).round().clamp(4., 196.) as u8;
			let gy = ((z - t.z_base as f64) / VOXEL).round();
			if !(0.0..=65535.).contains(&gy) {
				continue;
			}
			let start = t.verts.len() as u16;
			for (gx, gz) in [(gx - 3, gz - 3), (gx - 3, gz + 3), (gx + 3, gz + 3), (gx + 3, gz - 3)] {
				t.verts.push(VoxelVert { gx, gz, gy: gy as u16 });
			}
			let raw_idx = u16::MAX - t.polys.len() as u16;
			t.polys.push(RawPoly { raw_idx, verts: (start..start + 4).collect(), area, attr: 0, wmo_area: 0, ext_links: Vec::new() });
		}
	}
	Ok(())
}

pub fn collect_prune_bridges(root: &Path, grid_dir: Option<&Path>, area_table: Option<&Path>, overrides_path: Option<&Path>, map_id: u32) -> Vec<PruneBridge> {
	let portals = load_portal_pairs(root, map_id);
	let mut bridges = Vec::new();
	for l in load_lifts(grid_dir, area_table, map_id) {
		bridges.push(PruneBridge { a: l.a, b: l.b });
	}
	let ov_path = overrides_path.map(Path::to_path_buf).unwrap_or_else(|| root.join("data/navmesh-overrides.json"));
	if let Ok(ov) = OverridesFile::read(&ov_path) {
		for e in ov.overrides {
			if e.map == map_id && !near_portal_pair(&portals, e.from, e.to) {
				bridges.push(PruneBridge { a: e.from, b: e.to });
			}
		}
	}
	for e in reviewed(map_id) {
		bridges.push(PruneBridge { a: e.from, b: e.to });
	}
	bridges
}

/// Snap a 3D world point to the closest polygon `(ti, pi, poly_z)` in `mesh`.
pub fn snap_mesh_3d(mesh: &WrngContinent, wx: f64, wy: f64, wz: f64, max_xy: f64, max_dz: f64, area_filter: Option<u8>) -> Option<(usize, usize, [f64; 3])> {
	let (tx0, ty0) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx - max_xy, wy - max_xy);
	let (tx1, ty1) = world_to_tile(mesh.orig_wx, mesh.orig_wy, wx + max_xy, wy + max_xy);
	let mut best: Option<(f64, usize, usize, [f64; 3])> = None;
	for tx in tx0..=tx1 {
		for ty in ty0..=ty1 {
			let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) else { continue };
			let t = &mesh.tiles[ti];
			for (pi, p) in t.polys.iter().enumerate() {
				// Do not move an existing lift, stitch or drop onto a one-way slide.
				if p.area == wrng_area::RUTSCH && area_filter.is_none() {
					continue;
				}
				if let Some(af) = area_filter {
					if p.area != af {
						continue;
					}
				}
				let c = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
				let dxy = ((c[0] - wx).powi(2) + (c[1] - wy).powi(2)).sqrt();
				if dxy > max_xy + 25.0 {
					continue;
				}
				let inside = point_in_poly_2d(t, mesh.orig_wx, mesh.orig_wy, pi, wx, wy);
				if !inside && dxy > max_xy {
					continue;
				}
				let dz = (c[2] - wz).abs();
				if dz > max_dz {
					continue;
				}
				let score = (if inside { 0.0 } else { dxy }) + dz * 2.5;
				if best.is_none_or(|b| score < b.0) {
					best = Some((score, ti, pi, c));
				}
			}
		}
	}
	best.map(|b| (b.1, b.2, b.3))
}

#[derive(Clone, Copy, Debug, Default)]
pub struct OffMeshStats {
	pub lifts: usize,
	pub overrides: usize,
	pub dry_drops: usize,
	pub water_drops: usize,
	pub telemetry_stitches: usize,
	pub indoor_stitches: usize,
	pub telemetry_drops: usize,
	pub rejected_portal: usize,
	pub rejected_veto: usize,
	pub total: usize,
}

fn poly_area_2d(tile: &RawTile, orig_wx: f64, orig_wy: f64, pi: usize) -> f64 {
	let p = &tile.polys[pi];
	let v0 = tile.vert_world(orig_wx, orig_wy, p.verts[0]);
	let mut a2 = 0.0;
	for k in 1..p.verts.len() - 1 {
		let v1 = tile.vert_world(orig_wx, orig_wy, p.verts[k]);
		let v2 = tile.vert_world(orig_wx, orig_wy, p.verts[k + 1]);
		a2 += crate::cost::cross2d(v0[0], v0[1], v1[0], v1[1], v2[0], v2[1]);
	}
	0.5 * a2.abs()
}

/// Check if a drop `(s -> e)` falls inside any Layer C0 fatal-fall veto region.
fn is_vetoed(vetos: &[VetoDrop], s: [f64; 3], e: [f64; 3]) -> bool {
	for v in vetos {
		let r2 = v.radius * v.radius;
		let ds = (s[0] - v.sx).powi(2) + (s[1] - v.sy).powi(2);
		let de = (e[0] - v.ex).powi(2) + (e[1] - v.ey).powi(2);
		if ds <= r2 && de <= r2 && (s[2] - v.sz).abs() <= 6.0 && (e[2] - v.ez).abs() <= 6.0 {
			return true;
		}
	}
	false
}

/// Verify no intervening polygon blocks the parabolic drop shaft from `s` to `e`.
fn drop_shaft_clear(mesh: &WrngContinent, s: [f64; 3], e: [f64; 3], src_ti: usize, src_pi: usize, dst_ti: usize, dst_pi: usize) -> bool {
	let sweep = crate::clearance::Sweep::new(s, e, true);
	let (x, y) = world_to_tile(mesh.orig_wx, mesh.orig_wy, s[0], s[1]);
	let (u, v) = world_to_tile(mesh.orig_wx, mesh.orig_wy, e[0], e[1]);
	for tx in x.min(u)..=x.max(u) {
		for ty in y.min(v)..=y.max(v) {
			let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) else { continue };
			let tile = &mesh.tiles[ti];
			let vert = |i| tile.vert_world(mesh.orig_wx, mesh.orig_wy, i);
			for (pi, poly) in tile.polys.iter().enumerate() {
				if (ti, pi) == (src_ti, src_pi) || (ti, pi) == (dst_ti, dst_pi) {
					continue;
				}
				let a = vert(poly.verts[0]);
				for pair in poly.verts[1..].windows(2) {
					let face = [a, vert(pair[0]), vert(pair[1])];
					if (0..2).any(|k| face.iter().all(|p| p[k] < s[k].min(e[k])) || face.iter().all(|p| p[k] > s[k].max(e[k]))) {
						continue;
					}
					if sweep.blocked(face, 0.) & 1 != 0 {
						return false;
					}
				}
			}
		}
	}
	true
}

/// Bounded local walk BFS checking whether `(src_ti, src_pi)` already walks to `(dst_ti, dst_pi)` within `max_dist`.
fn has_short_walk(mesh: &WrngContinent, internal_adj: &[Vec<Vec<u16>>], src_ti: usize, src_pi: usize, dst_ti: usize, dst_pi: usize, max_dist: f64) -> bool {
	if src_ti == dst_ti && src_pi == dst_pi {
		return true;
	}
	let mut vis: FxHashMap<(usize, usize), f64> = FxHashMap::default();
	let mut q: VecDeque<(usize, usize, f64)> = VecDeque::new();
	vis.insert((src_ti, src_pi), 0.0);
	q.push_back((src_ti, src_pi, 0.0));
	let mut pops = 0usize;
	while let Some((ti, pi, d)) = q.pop_front() {
		pops += 1;
		if pops > 320 {
			break;
		}
		let c = mesh.tiles[ti].poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
		// Internal neighbors.
		for &npi_u16 in &internal_adj[ti][pi] {
			let npi = npi_u16 as usize;
			let nc = mesh.tiles[ti].poly_centroid(mesh.orig_wx, mesh.orig_wy, npi);
			let nd = d + ((nc[0] - c[0]).powi(2) + (nc[1] - c[1]).powi(2) + (nc[2] - c[2]).powi(2)).sqrt();
			if nd > max_dist {
				continue;
			}
			if ti == dst_ti && npi == dst_pi {
				return true;
			}
			if vis.get(&(ti, npi)).is_none_or(|&old| nd + 0.25 < old) {
				vis.insert((ti, npi), nd);
				q.push_back((ti, npi, nd));
			}
		}
		// Cross-tile neighbors (only if close to border).
		let tile = &mesh.tiles[ti];
		let poly = &tile.polys[pi];
		for e in 0..poly.verts.len() {
			let va = tile.verts[poly.verts[e] as usize];
			let vb = tile.verts[poly.verts[(e + 1) % poly.verts.len()] as usize];
			let Some((side, alo, ahi)) = border_edge_side(va, vb) else { continue };
			let Some((dtx, dty)) = side_delta(side) else { continue };
			let Some(&nti) = mesh.by_key.get(&tile_key(tile.tx + dtx, tile.ty + dty)) else { continue };
			let nt = &mesh.tiles[nti];
			let a_asc = if side == 0 || side == 4 { va.gz <= vb.gz } else { va.gx <= vb.gx };
			let za0 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, tile.tx, tile.ty, tile.z_base, va.gx, va.gz, va.gy)[2];
			let za1 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, tile.tx, tile.ty, tile.z_base, vb.gx, vb.gz, vb.gy)[2];
			let opp = crate::wrng::opposite_side(side);
			for npi in 0..nt.polys.len() {
				let nc = nt.poly_centroid(mesh.orig_wx, mesh.orig_wy, npi);
				let dxy = ((nc[0] - c[0]).powi(2) + (nc[1] - c[1]).powi(2)).sqrt();
				if dxy > 25.0 {
					continue;
				}
				// Verify exact interpolated Z-overlap along the opposite border edge.
				let npoly = &nt.polys[npi];
				let touches = (0..npoly.verts.len()).any(|ne| {
					let na = nt.verts[npoly.verts[ne] as usize];
					let nb = nt.verts[npoly.verts[(ne + 1) % npoly.verts.len()] as usize];
					border_edge_side(na, nb).is_some_and(|(os, blo, bhi)| {
						if os != opp || bhi <= alo || ahi <= blo {
							return false;
						}
						let b_asc = if os == 0 || os == 4 { na.gz <= nb.gz } else { na.gx <= nb.gx };
						let zb0 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, nt.tx, nt.ty, nt.z_base, na.gx, na.gz, na.gy)[2];
						let zb1 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, nt.tx, nt.ty, nt.z_base, nb.gx, nb.gz, nb.gy)[2];
						border_edges_match_slab(za0, za1, alo, ahi, zb0, zb1, blo, bhi, a_asc, b_asc)
					})
				});
				if !touches {
					continue;
				}
				let nd = d + (dxy * dxy + (nc[2] - c[2]).powi(2)).sqrt();
				if nd > max_dist {
					continue;
				}
				if nti == dst_ti && npi == dst_pi {
					return true;
				}
				if vis.get(&(nti, npi)).is_none_or(|&old| nd + 0.25 < old) {
					vis.insert((nti, npi), nd);
					q.push_back((nti, npi, nd));
				}
			}
		}
	}
	false
}

/// Build internal adjacency list per tile (for drop synthesis and catch-ledge area checks).
fn build_internal_adj(mesh: &WrngContinent) -> Vec<Vec<Vec<u16>>> {
	mesh.tiles
		.par_iter()
		.map(|t| {
			let np = t.polys.len();
			let mut half: FxHashMap<(u16, u16), usize> = FxHashMap::with_capacity_and_hasher(np * 4, Default::default());
			for (pi, p) in t.polys.iter().enumerate() {
				let n = p.verts.len();
				for e in 0..n {
					half.entry((p.verts[e], p.verts[(e + 1) % n])).or_insert(pi);
				}
			}
			let mut adj = vec![Vec::new(); np];
			for (pi, p) in t.polys.iter().enumerate() {
				let n = p.verts.len();
				for e in 0..n {
					if let Some(&nbr) = half.get(&(p.verts[(e + 1) % n], p.verts[e])) {
						if nbr != pi {
							adj[pi].push(nbr as u16);
						}
					}
				}
			}
			adj
		})
		.collect()
}

/// Check if landing polygon `(ti, pi)` sits on a tiny `< 100 yd^2` catch-ledge (for chained-fall protection).
fn ledge_area_under_100(mesh: &WrngContinent, internal_adj: &[Vec<Vec<u16>>], ti: usize, pi: usize) -> bool {
	let mut area = 0.0;
	let mut vis: FxHashSet<usize> = FxHashSet::default();
	let mut q: VecDeque<usize> = VecDeque::new();
	vis.insert(pi);
	q.push_back(pi);
	let t = &mesh.tiles[ti];
	while let Some(u) = q.pop_front() {
		area += poly_area_2d(t, mesh.orig_wx, mesh.orig_wy, u);
		if area >= 100.0 {
			return false;
		}
		// If ledge touches a tile border, assume it continues into neighbor tile (not a tiny isolated shelf).
		let p = &t.polys[u];
		for e in 0..p.verts.len() {
			if border_edge_side(t.verts[p.verts[e] as usize], t.verts[p.verts[(e + 1) % p.verts.len()] as usize]).is_some() {
				return false;
			}
		}
		for &v in &internal_adj[ti][u] {
			if vis.insert(v as usize) {
				q.push_back(v as usize);
			}
		}
	}
	area < 100.0
}

type Point = [f64; 3];

#[derive(Clone, Copy)]
struct Rim {
	tile: usize,
	poly: usize,
	a: Point,
	b: Point,
}

impl Rim {
	fn at(self, t: f64) -> Point {
		std::array::from_fn(|i| self.a[i] + t * (self.b[i] - self.a[i]))
	}

	// A closest pair either includes an endpoint or is perpendicular
	// to both edges. Also project in XY to catch split sloping edges.
	fn matches(self, other: Self, mut visit: impl FnMut(Point, Point, bool)) {
		let sub = |a: Point, b: Point| -> Point { std::array::from_fn(|i| a[i] - b[i]) };
		let dot = |a: Point, b: Point| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
		let (u, v, w) = (sub(self.b, self.a), sub(other.b, other.a), sub(self.a, other.a));
		for (edge, points, flip) in [(self, other, false), (other, self, true)] {
			let mut d = sub(edge.b, edge.a);
			for xy in [false, true] {
				if xy {
					d[2] = 0.;
				}
				let len2 = dot(d, d);
				if len2 == 0. {
					continue;
				}
				for p in [points.a, points.b] {
					let q = edge.at((dot(sub(p, edge.a), d) / len2).clamp(0., 1.));
					if flip {
						visit(p, q, xy)
					} else {
						visit(q, p, xy)
					}
				}
			}
		}
		let (a, b, c, d, e) = (dot(u, u), dot(u, v), dot(v, v), dot(u, w), dot(v, w));
		let det = a * c - b * b;
		if det > 1e-9 {
			let (s, t) = ((b * e - c * d) / det, (a * e - b * d) / det);
			if (0.0..=1.).contains(&s) && (0.0..=1.).contains(&t) {
				visit(self.at(s), other.at(t), false);
			}
		}
	}
}

fn headroom(grid: &forge_nav::grid::Grid, map: u32, pt: Point) -> bool {
	use forge_nav::grid::{cell_of, flag, TILE_CELLS};
	let (col, row, i, j) = cell_of(pt[0], pt[1]);
	let Some(tile) = grid.tile(map, col, row) else {
		return false;
	};
	let k = j as usize * TILE_CELLS + i as usize;
	(tile.first[k]..tile.first[k + 1])
		.map(|e| e as usize)
		.min_by(|&a, &b| (tile.z[a] as f64 - pt[2]).abs().total_cmp(&(tile.z[b] as f64 - pt[2]).abs()))
		.is_some_and(|e| (tile.z[e] as f64 - pt[2]).abs() <= 1.1 && tile.flags[e] & flag::BLOCKED == 0 && tile.ceil[e] - tile.z[e] >= 1.6)
}

fn indoor_stitches(mesh: &WrngContinent, islands: &Islands, grid_dir: Option<&Path>) -> Result<Vec<(u32, bool, OffMeshLink)>, String> {
	let rooms = &islands.rooms;
	if rooms.is_empty() {
		return Ok(vec![]);
	}
	let grid = grid_dir.map(|dir| forge_nav::grid::Grid::open(dir, 8)).transpose().map_err(|e| e.to_string())?;
	let mut nearby = FxHashSet::default();
	for (&(key, _), r) in &islands.roots {
		if rooms.contains(r) {
			let t = &mesh.tiles[mesh.by_key[&key]];
			for dx in -1..=1 {
				for dy in -1..=1 {
					nearby.insert(tile_key(t.tx + dx, t.ty + dy));
				}
			}
		}
	}
	let mut mainland = FxHashMap::<u32, Vec<Rim>>::default();
	let mut inner = Vec::new();
	for (ti, t) in mesh.tiles.iter().enumerate().filter(|(_, t)| nearby.contains(&t.key())) {
		let mut edges = FxHashSet::default();
		for p in &t.polys {
			for (i, &v) in p.verts.iter().enumerate() {
				edges.insert((v, p.verts[(i + 1) % p.verts.len()]));
			}
		}
		for (pi, p) in t.polys.iter().enumerate() {
			if !DRY.contains(&p.area) || p.raw_idx >= 32768 {
				continue;
			}
			let root = islands.roots.get(&(t.key(), p.raw_idx));
			for (i, &v) in p.verts.iter().enumerate() {
				let w = p.verts[(i + 1) % p.verts.len()];
				if edges.contains(&(w, v)) || p.ext_links.iter().any(|e| e.edge as usize == i) {
					continue;
				}
				let rim = Rim { tile: ti, poly: pi, a: t.vert_world(mesh.orig_wx, mesh.orig_wy, v), b: t.vert_world(mesh.orig_wx, mesh.orig_wy, w) };
				match root {
					None => mainland.entry(t.key()).or_default().push(rim),
					Some(&r) if rooms.contains(&r) => inner.push((r, rim)),
					_ => {}
				}
			}
		}
	}
	let mut candidates = Vec::new();
	for (r, src) in inner {
		let t = &mesh.tiles[src.tile];
		for dx in -1..=1 {
			for dy in -1..=1 {
				let key = tile_key(t.tx + dx, t.ty + dy);
				let Some(outer) = mainland.get(&key) else { continue };
				for &dst in outer {
					if (0..3).any(|i| src.a[i].min(src.b[i]) > dst.a[i].max(dst.b[i]) + 3.5 || dst.a[i].min(dst.b[i]) > src.a[i].max(src.b[i]) + 3.5) {
						continue;
					}
					src.matches(dst, |a, b, xy| {
						let dxy = (a[0] - b[0]).hypot(a[1] - b[1]);
						let dz = (a[2] - b[2]).abs();
						let crack = src.tile == dst.tile && dxy <= 0.6 && dz <= 1.1 && xy;
						if !crack && (xy || dxy > 3.5 || dz > 2.2 || dxy.hypot(dz) > 3.8) {
							return;
						}
						if !crack && grid.as_ref().is_some_and(|g| ![a, b, std::array::from_fn(|i| (a[i] + b[i]) * 0.5)].into_iter().all(|p| headroom(g, mesh.map_id, p))) {
							return;
						}
						let u = &mesh.tiles[dst.tile];
						candidates.push((
							r,
							crack,
							OffMeshLink {
								from_tx: t.tx as i16,
								from_ty: t.ty as i16,
								from_poly: src.poly as u16 + 1,
								to_tx: u.tx as i16,
								to_ty: u.ty as i16,
								to_poly: dst.poly as u16 + 1,
								sx: a[0] as f32,
								sy: a[1] as f32,
								sz: a[2] as f32,
								ex: b[0] as f32,
								ey: b[1] as f32,
								ez: b[2] as f32,
								move_type: move_type::STITCH,
								flags: offmesh_flags::BIDIR,
								extra_cost_half_yd: 0,
								chokepoint_idx: 0,
							},
						));
					});
				}
			}
		}
	}
	// Prefer a split edge, then the shortest clear doorway. Keep alternatives
	// until the collision pass has seen the entire batch.
	candidates.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.cmp(&a.1)).then_with(|| a.2.dist_3d().total_cmp(&b.2.dist_3d())));
	candidates.dedup();
	Ok(candidates)
}

/// A local packer may check the final endpoints against collision geometry.
/// The leading links are authored lifts and overrides. Return one decision
/// per link, in input order, before any rejected links are removed.
pub type LinkFilter<'a> = dyn Fn(u32, &[OffMeshLink], usize) -> Result<Vec<bool>, String> + Sync + 'a;

/// Synthesize all 100% Polestar-owned off-mesh links for `mesh` (which must already be in final BFS poly order!).
pub fn build_offmesh(
	mesh: &mut WrngContinent,
	root: &Path,
	grid_dir: Option<&Path>,
	area_table: Option<&Path>,
	overrides_path: Option<&Path>,
	chokepoints: &[Choke],
	telemetry: Option<&MapTelemetry>,
	synthesize_drops: bool,
	clearance: Option<&LinkFilter>,
	islands: &Islands,
) -> Result<(Vec<OffMeshLink>, OffMeshStats), String> {
	let map_id = mesh.map_id;
	let portals = load_portal_pairs(root, map_id);
	let vetos: &[VetoDrop] = telemetry.map_or(&[], |t| t.veto_drops.as_slice());

	let mut links: Vec<OffMeshLink> = Vec::new();
	let mut cost_floors = FxHashMap::default();
	let mut stats = OffMeshStats::default();

	// 1. Lifts from lifts.json + TransportAnimation.csv, matched to PolestarNavChokepoints[map].
	for l in load_lifts(grid_dir, area_table, map_id) {
		let sa = snap_mesh_3d(mesh, l.a[0], l.a[1], l.a[2], 12.0, 6.0, None).or_else(|| snap_mesh_3d(mesh, l.a[0], l.a[1], l.a[2], 20.0, 12.0, None));
		let sb = snap_mesh_3d(mesh, l.b[0], l.b[1], l.b[2], 12.0, 6.0, None).or_else(|| snap_mesh_3d(mesh, l.b[0], l.b[1], l.b[2], 20.0, 12.0, None));
		let (Some((ta, pa, ca)), Some((tb, pb, cb))) = (sa, sb) else { continue };
		// Match bottom landing to its 1-based chokepoint index (if present).
		let bottom = if l.a[2] <= l.b[2] { l.a } else { l.b };
		let choke_idx = chokepoints
			.iter()
			.enumerate()
			.filter(|(_, ch)| ch.kind == "lift")
			.min_by(|(_, c1), (_, c2)| {
				let dz1 = c1.z.map_or(100.0, |z| (z - bottom[2]).abs());
				let dz2 = c2.z.map_or(100.0, |z| (z - bottom[2]).abs());
				let d1 = ((c1.wx - bottom[0]).powi(2) + (c1.wy - bottom[1]).powi(2)).sqrt() + dz1 * 2.0;
				let d2 = ((c2.wx - bottom[0]).powi(2) + (c2.wy - bottom[1]).powi(2)).sqrt() + dz2 * 2.0;
				d1.total_cmp(&d2)
			})
			.filter(|(_, ch)| ((ch.wx - bottom[0]).powi(2) + (ch.wy - bottom[1]).powi(2)).sqrt() <= 15.0 && ch.z.is_some_and(|z| (z - bottom[2]).abs() <= 6.0))
			.map_or(0u16, |(idx, _)| (idx + 1) as u16);

		let extra_yd = (l.ride_seconds * RUN_SPEED).clamp(0.0, 32767.0);
		links.push(OffMeshLink {
			from_tx: mesh.tiles[ta].tx as i16,
			from_ty: mesh.tiles[ta].ty as i16,
			from_poly: (pa + 1) as u16,
			to_tx: mesh.tiles[tb].tx as i16,
			to_ty: mesh.tiles[tb].ty as i16,
			to_poly: (pb + 1) as u16,
			sx: ca[0] as f32,
			sy: ca[1] as f32,
			sz: ca[2] as f32,
			ex: cb[0] as f32,
			ey: cb[1] as f32,
			ez: cb[2] as f32,
			move_type: move_type::LIFT,
			flags: offmesh_flags::BIDIR | offmesh_flags::EMPIRICAL_VERIFIED,
			extra_cost_half_yd: (extra_yd * 2.0).round() as u16,
			chokepoint_idx: choke_idx,
		});
		stats.lifts += 1;
	}

	// 2. Curated overrides from data/navmesh-overrides.json (with strict portal-exclusion guard).
	let ov_path = overrides_path.map(Path::to_path_buf).unwrap_or_else(|| root.join("data/navmesh-overrides.json"));
	{
		let overrides = if ov_path.is_file() { OverridesFile::read(&ov_path)?.overrides } else { Vec::new() };
		for (e, reviewed_step) in overrides.into_iter().map(|e| (e, false)).chain(reviewed(map_id).into_iter().map(|e| (e, true))) {
			if e.map != map_id {
				continue;
			}
			if near_portal_pair(&portals, e.from, e.to) {
				stats.rejected_portal += 1;
				continue;
			}
			let (sa, sb) = if e.kind == "swim" {
				let water = &[wrng_area::WASSER];
				(project(mesh, e.from, 2., 2., water), project(mesh, e.to, 2., 2., water))
			} else if e.kind == "dive" {
				// Water polygons mark the surface. Keep a reviewed dive's
				// depth below it, otherwise the swimmer hits the lintel.
				let dive = |p: [f64; 3]| {
					project(mesh, p, 2., 2., &[wrng_area::WASSER, wrng_area::BODEN, wrng_area::HANG])
						.map(|(ti, pi, mut q)| {
							if mesh.tiles[ti].polys[pi].area == wrng_area::WASSER {
								q[2] = q[2].min(p[2]);
							}
							(ti, pi, q)
						})
						.or_else(|| snap_mesh_3d(mesh, p[0], p[1], p[2], 12., 6., None))
				};
				(dive(e.from), dive(e.to))
			} else if e.kind.starts_with("drop") || reviewed_step {
				let landing: &[u8] = if e.kind == "drop_water" {
					&[wrng_area::WASSER]
				} else if e.bidir {
					DRY
				} else {
					&[wrng_area::BODEN]
				};
				(project(mesh, e.from, 5., 3., DRY), project(mesh, e.to, 5., 3., landing))
			} else {
				let snap = |p: [f64; 3]| snap_mesh_3d(mesh, p[0], p[1], p[2], 12., 6., None).or_else(|| snap_mesh_3d(mesh, p[0], p[1], p[2], 25., 12., None));
				(snap(e.from), snap(e.to))
			};
			let (Some((ta, pa, ca)), Some((tb, pb, cb))) = (sa, sb) else { continue };
			if ta == tb && pa == pb {
				continue;
			}
			let (mt, default_extra, mut fl) = match e.kind.as_str() {
				"stitch" => (move_type::STITCH, 0.0, offmesh_flags::EMPIRICAL_VERIFIED),
				"climb" => {
					let d3 = ((cb[0] - ca[0]).powi(2) + (cb[1] - ca[1]).powi(2) + (cb[2] - ca[2]).powi(2)).sqrt();
					(move_type::CLIMB, d3 * 2.0, offmesh_flags::EMPIRICAL_VERIFIED)
				}
				"swim" if open_water(grid_dir, map_id, ca, cb) => (move_type::DIVE, 0.0, 0),
				"dive" => (move_type::DIVE, 0.0, offmesh_flags::EMPIRICAL_VERIFIED),
				"drop" => {
					let dz = (ca[2] - cb[2]).max(0.0);
					let mut f = offmesh_flags::EMPIRICAL_VERIFIED;
					if dz <= FALL_COMFORT_FREE {
						f |= offmesh_flags::COMFORT_FREE;
					}
					(move_type::DROP, drop_extra_cost_yards(dz, false, false), f)
				}
				"drop_water" => {
					let dz = (ca[2] - cb[2]).max(0.0);
					let mut f = offmesh_flags::EMPIRICAL_VERIFIED;
					if dz <= FALL_COMFORT_FREE {
						f |= offmesh_flags::COMFORT_FREE;
					}
					(move_type::DROP_WATER, drop_extra_cost_yards(dz, true, false), f)
				}
				"drop_crowd" => {
					let dz = (ca[2] - cb[2]).max(0.0);
					(move_type::DROP_CROWD, drop_extra_cost_yards(dz, false, true), offmesh_flags::EMPIRICAL_VERIFIED)
				}
				_ => continue,
			};
			if e.bidir {
				fl |= offmesh_flags::BIDIR;
			}
			if let Some(cost) = e.extra_cost {
				cost_floors.insert((ta, pa, tb, pb), cost);
			}
			// Hand-set geometric falls do not have the recorded-player allowance.
			if mt == move_type::DROP_CROWD && !reviewed_step {
				fl &= !offmesh_flags::EMPIRICAL_VERIFIED;
			}
			let extra = e.extra_cost.unwrap_or(default_extra).clamp(0.0, 32767.0);
			links.push(OffMeshLink {
				from_tx: mesh.tiles[ta].tx as i16,
				from_ty: mesh.tiles[ta].ty as i16,
				from_poly: (pa + 1) as u16,
				to_tx: mesh.tiles[tb].tx as i16,
				to_ty: mesh.tiles[tb].ty as i16,
				to_poly: (pb + 1) as u16,
				sx: ca[0] as f32,
				sy: ca[1] as f32,
				sz: ca[2] as f32,
				ex: cb[0] as f32,
				ey: cb[1] as f32,
				ez: cb[2] as f32,
				move_type: mt,
				flags: fl,
				extra_cost_half_yd: (extra * 2.0).round() as u16,
				chokepoint_idx: 0,
			});
			stats.overrides += 1;
		}
	}

	// 3. Optional Layer B1/C1/C2 aggregate telemetry links.
	if let Some(tel) = telemetry {
		for st in &tel.stitches {
			let a = [st.sx, st.sy, st.sz];
			let b = [st.ex, st.ey, st.ez];
			if near_portal_pair(&portals, a, b) {
				stats.rejected_portal += 1;
				continue;
			}
			if let (Some((ta, pa, ca)), Some((tb, pb, cb))) = (snap_mesh_3d(mesh, a[0], a[1], a[2], 8.0, 4.0, None), snap_mesh_3d(mesh, b[0], b[1], b[2], 8.0, 4.0, None)) {
				if ta == tb && pa == pb {
					continue;
				}
				let d3 = ((cb[0] - ca[0]).powi(2) + (cb[1] - ca[1]).powi(2) + (cb[2] - ca[2]).powi(2)).sqrt();
				let extra = ((st.cost_factor.max(1.0) - 1.0) * d3).clamp(0.0, 32767.0);
				links.push(OffMeshLink {
					from_tx: mesh.tiles[ta].tx as i16,
					from_ty: mesh.tiles[ta].ty as i16,
					from_poly: (pa + 1) as u16,
					to_tx: mesh.tiles[tb].tx as i16,
					to_ty: mesh.tiles[tb].ty as i16,
					to_poly: (pb + 1) as u16,
					sx: ca[0] as f32,
					sy: ca[1] as f32,
					sz: ca[2] as f32,
					ex: cb[0] as f32,
					ey: cb[1] as f32,
					ez: cb[2] as f32,
					move_type: move_type::STITCH,
					flags: offmesh_flags::BIDIR | offmesh_flags::EMPIRICAL_VERIFIED,
					extra_cost_half_yd: (extra * 2.0).round() as u16,
					chokepoint_idx: 0,
				});
				stats.telemetry_stitches += 1;
			}
		}

		for vd in &tel.verified_drops {
			let a = [vd.sx, vd.sy, vd.sz];
			let b = [vd.ex, vd.ey, vd.ez];
			if near_portal_pair(&portals, a, b) {
				stats.rejected_portal += 1;
				continue;
			}
			if is_vetoed(vetos, a, b) {
				stats.rejected_veto += 1;
				continue;
			}
			let dz = a[2] - b[2];
			if dz < 2.0 {
				continue;
			}
			let (mt, max_h, area_f, include_dmg) = match vd.kind.as_str() {
				"safe" => (move_type::DROP, SAFE_FALL, Some(wrng_area::BODEN), false),
				"water" => (move_type::DROP_WATER, FALL_MAX_WATER, Some(wrng_area::WASSER), false),
				"crowd" => (move_type::DROP_CROWD, FALL_MAX, Some(wrng_area::BODEN), true),
				_ => continue,
			};
			if dz > max_h {
				continue;
			}
			if let (Some((ta, pa, ca)), Some((tb, pb, cb))) = (snap_mesh_3d(mesh, a[0], a[1], a[2], 6.0, 4.0, Some(wrng_area::BODEN)), snap_mesh_3d(mesh, b[0], b[1], b[2], 6.0, 4.0, area_f)) {
				if ta == tb && pa == pb {
					continue;
				}
				let mut fl = offmesh_flags::EMPIRICAL_VERIFIED;
				if dz <= FALL_COMFORT_FREE {
					fl |= offmesh_flags::COMFORT_FREE;
				}
				let extra = drop_extra_cost_yards(dz, mt == move_type::DROP_WATER, include_dmg).clamp(0.0, 32767.0);
				links.push(OffMeshLink {
					from_tx: mesh.tiles[ta].tx as i16,
					from_ty: mesh.tiles[ta].ty as i16,
					from_poly: (pa + 1) as u16,
					to_tx: mesh.tiles[tb].tx as i16,
					to_ty: mesh.tiles[tb].ty as i16,
					to_poly: (pb + 1) as u16,
					sx: ca[0] as f32,
					sy: ca[1] as f32,
					sz: ca[2] as f32,
					ex: cb[0] as f32,
					ey: cb[1] as f32,
					ez: cb[2] as f32,
					move_type: mt,
					flags: fl,
					extra_cost_half_yd: (extra * 2.0).round() as u16,
					chokepoint_idx: 0,
				});
				stats.telemetry_drops += 1;
			}
		}
	}

	// 4. Safe one-way dry drops (2.5..=14.57 yd, DROP), non-lethal high drops (14.57..=52.0 yd,
	// DROP_CROWD — forbidden in Roads/Safest/Hardcore/escort/danger zones), and deep-water drops (2.5..=50.0 yd).
	if synthesize_drops {
		let internal_adj = build_internal_adj(mesh);
		let mesh_ref: &WrngContinent = mesh;

		let cand_drops: Vec<(OffMeshLink, bool, bool, bool)> = (0..mesh_ref.tiles.len())
			.into_par_iter()
			.flat_map_iter(|ti| {
				let tile = &mesh_ref.tiles[ti];
				let mut local_out: Vec<(OffMeshLink, bool, bool, bool)> = Vec::new();
				let np = tile.polys.len();
				let mut half: FxHashSet<(u16, u16)> = FxHashSet::with_capacity_and_hasher(np * 4, Default::default());
				for p in &tile.polys {
					let n = p.verts.len();
					for e in 0..n {
						half.insert((p.verts[e], p.verts[(e + 1) % n]));
					}
				}

				for (pi, p) in tile.polys.iter().enumerate() {
					// Takeoff from dry walkable BODEN polygons that are not inside a roofed interior
					// (open-sky city bridges, tower balconies, terraces, and outdoor cliffs all have COVERED_ROOF == 0).
					if p.area != wrng_area::BODEN || (p.attr & attr::COVERED_ROOF) != 0 {
						continue;
					}
					let src_is_city = attr::base_class(p.attr) == attr::CITY;
					let n = p.verts.len();
					for e in 0..n {
						let va = p.verts[e];
						let vb = p.verts[(e + 1) % n];
						// Skip internal shared edges.
						if half.contains(&(vb, va)) {
							continue;
						}
						// If this edge lies on a tile border, skip it ONLY when a neighbor tile polygon
						// links across it via the exact Z-overlap slab rule (open cliff/bridge rims on
						// a tile seam remain eligible drop edges).
						if let Some((side, alo, ahi)) = border_edge_side(tile.verts[va as usize], tile.verts[vb as usize]) {
							if let Some((dtx, dty)) = side_delta(side) {
								if let Some(&nti) = mesh_ref.by_key.get(&tile_key(tile.tx + dtx, tile.ty + dty)) {
									let nt = &mesh_ref.tiles[nti];
									let a_asc =
										if side == 0 || side == 4 { tile.verts[va as usize].gz <= tile.verts[vb as usize].gz } else { tile.verts[va as usize].gx <= tile.verts[vb as usize].gx };
									let za0 = tile.vert_world(mesh_ref.orig_wx, mesh_ref.orig_wy, va)[2];
									let za1 = tile.vert_world(mesh_ref.orig_wx, mesh_ref.orig_wy, vb)[2];
									let opp = crate::wrng::opposite_side(side);
									let linked = nt.polys.iter().any(|npoly| {
										let nn = npoly.verts.len();
										(0..nn).any(|ne| {
											let na = nt.verts[npoly.verts[ne] as usize];
											let nb = nt.verts[npoly.verts[(ne + 1) % nn] as usize];
											border_edge_side(na, nb).is_some_and(|(os, blo, bhi)| {
												if os != opp || bhi <= alo || ahi <= blo {
													return false;
												}
												let b_asc = if os == 0 || os == 4 { na.gz <= nb.gz } else { na.gx <= nb.gx };
												let zb0 = voxel_to_world(mesh_ref.orig_wx, mesh_ref.orig_wy, nt.tx, nt.ty, nt.z_base, na.gx, na.gz, na.gy)[2];
												let zb1 = voxel_to_world(mesh_ref.orig_wx, mesh_ref.orig_wy, nt.tx, nt.ty, nt.z_base, nb.gx, nb.gz, nb.gy)[2];
												border_edges_match_slab(za0, za1, alo, ahi, zb0, zb1, blo, bhi, a_asc, b_asc)
											})
										})
									});
									if linked {
										continue;
									}
								}
							}
						}
						let wa = tile.vert_world(mesh_ref.orig_wx, mesh_ref.orig_wy, va);
						let wb = tile.vert_world(mesh_ref.orig_wx, mesh_ref.orig_wy, vb);
						let dx = wb[0] - wa[0];
						let dy = wb[1] - wa[1];
						let elen = (dx * dx + dy * dy).sqrt();
						if elen < 1.2 {
							continue;
						}
						// CCW polygon -> interior is LEFT (-dy, dx), outward is RIGHT (dy, -dx).
						let nx = dy / elen;
						let ny = -dx / elen;
						let mx = 0.5 * (wa[0] + wb[0]);
						let my = 0.5 * (wa[1] + wb[1]);
						let mz = 0.5 * (wa[2] + wb[2]);
						let start_pt = [mx, my, mz];

						// Probe outward distances and evaluate full validity per candidate so an
						// invalid/short-walk near step never masks a valid bridge/tower/terrace drop further out.
						let mut best_valid: Option<(f64, f64, usize, usize, [f64; 3], bool, f64)> = None; // (dz, dist, nti, npi, land_pt, is_water, extra)
						for dist in [1.8f64, 3.0, 4.5, 6.5, 9.0, 12.0] {
							let px = mx + nx * dist;
							let py = my + ny * dist;
							let (ntx, nty) = world_to_tile(mesh_ref.orig_wx, mesh_ref.orig_wy, px, py);
							let Some(&nti) = mesh_ref.by_key.get(&tile_key(ntx, nty)) else { continue };
							let nt = &mesh_ref.tiles[nti];
							let mut hit_at_dist: Option<(f64, usize, [f64; 3], bool)> = None;
							for (npi, npoly) in nt.polys.iter().enumerate() {
								if nti == ti && npi == pi {
									continue;
								}
								if npoly.area != wrng_area::BODEN && npoly.area != wrng_area::WASSER {
									continue;
								}
								// Never drop from open sky onto an indoor/roofed interior (a ceiling lies in between,
								// e.g. Wizard's Sanctum chamber beneath Stormwind), nor from a city WMO street down
								// through cobblestones onto buried outdoor ADT terrain (`wmo_area == 0`).
								if attr::base_class(npoly.attr) == attr::INDOOR || (npoly.attr & attr::COVERED_ROOF) != 0 {
									continue;
								}
								if !point_in_poly_2d(nt, mesh_ref.orig_wx, mesh_ref.orig_wy, npi, px, py) {
									continue;
								}
								let lz = nt.poly_centroid(mesh_ref.orig_wx, mesh_ref.orig_wy, npi)[2];
								let dz = mz - lz;
								let is_water = npoly.area == wrng_area::WASSER;
								if src_is_city && !is_water && attr::base_class(npoly.attr) != attr::CITY && npoly.wmo_area == 0 && dz > 15.0 {
									continue;
								}
								let min_h = 2.5;
								let max_h = if is_water { FALL_MAX_WATER } else { GEO_DROP_MAX };
								if dz < min_h || dz > max_h {
									continue;
								}
								// Physically reachable horizontal throw for fall height `dz`.
								let max_throw = (2.5 + 0.35 * dz).min(12.5);
								if dist > max_throw {
									continue;
								}
								// Pick the highest landing surface below takeoff at this horizontal probe (the one a falling player actually lands on).
								if hit_at_dist.is_none_or(|b| dz < b.0) {
									hit_at_dist = Some((dz, npi, [px, py, lz], is_water));
								}
							}
							let Some((dz, npi, land_pt, is_water)) = hit_at_dist else { continue };
							if best_valid.is_some_and(|b| dz >= b.0) {
								continue;
							}
							if near_portal_pair(&portals, start_pt, land_pt) {
								continue;
							}
							if is_vetoed(vetos, start_pt, land_pt) {
								continue;
							}
							if !drop_shaft_clear(mesh_ref, start_pt, land_pt, ti, pi, nti, npi) {
								continue;
							}
							let is_high = !is_water && dz > SAFE_FALL;
							let extra = drop_extra_cost_yards(dz, is_water, is_high);
							let drop_cost = dist + extra;
							// Savings filter: emit when walking around takes meaningfully longer than the drop.
							let min_save = if is_high { 20.0 } else { 15.0 };
							if has_short_walk(mesh_ref, &internal_adj, ti, pi, nti, npi, drop_cost + min_save) {
								continue;
							}
							best_valid = Some((dz, dist, nti, npi, land_pt, is_water, extra));
						}

						let Some((dz, _dist, nti, npi, land_pt, is_water, extra)) = best_valid else { continue };

						let mut fl = 0u8;
						if dz <= FALL_COMFORT_FREE {
							fl |= offmesh_flags::COMFORT_FREE;
						}
						let is_small_ledge = !is_water && ledge_area_under_100(mesh_ref, &internal_adj, nti, npi);
						let mt = if is_water {
							move_type::DROP_WATER
						} else if dz > SAFE_FALL {
							move_type::DROP_CROWD
						} else {
							move_type::DROP
						};
						local_out.push((
							OffMeshLink {
								from_tx: tile.tx as i16,
								from_ty: tile.ty as i16,
								from_poly: (pi + 1) as u16,
								to_tx: mesh_ref.tiles[nti].tx as i16,
								to_ty: mesh_ref.tiles[nti].ty as i16,
								to_poly: (npi + 1) as u16,
								sx: mx as f32,
								sy: my as f32,
								sz: mz as f32,
								ex: land_pt[0] as f32,
								ey: land_pt[1] as f32,
								ez: land_pt[2] as f32,
								move_type: mt,
								flags: fl,
								extra_cost_half_yd: (extra.clamp(0.0, 32767.0) * 2.0).round() as u16,
								chokepoint_idx: 0,
							},
							is_water,
							is_small_ledge,
							src_is_city,
						));
					}
				}
				local_out
			})
			.collect();

		// Chained-fall catch-ledge guard: compute min outgoing drop height per (from_tile, from_poly)
		// and reject any drop onto a <100 yd^2 catch-ledge whose sum(dz) would exceed SAFE_FALL.
		let mut min_out_drop: FxHashMap<(u32, u16), f64> = FxHashMap::default();
		for (l, is_water, _, _) in &cand_drops {
			if !is_water {
				let dz = (l.sz - l.ez) as f64;
				let k = (l.from_tile_key(), l.from_poly);
				min_out_drop.entry(k).and_modify(|m| *m = m.min(dz)).or_insert(dz);
			}
		}

		// Spatial deduplication along cliff/ledge rims (12 yd buckets in cities, 18 yd outdoors, keeping lowest dz per move_type).
		let mut dedup: FxHashMap<(i32, i32, i32, i32, i32, u8), (f64, OffMeshLink)> = FxHashMap::default();
		for (l, _is_water, is_small_ledge, is_city) in cand_drops {
			let dz = (l.sz - l.ez) as f64;
			if is_small_ledge {
				if let Some(&next_dz) = min_out_drop.get(&(l.to_tile_key(), l.to_poly)) {
					// Safe zero-damage DROP must not chain past SAFE_FALL; high DROP_CROWD must not chain past non-lethal FALL_MAX.
					let chain_cap = if l.move_type == move_type::DROP { SAFE_FALL } else { FALL_MAX };
					if dz + next_dz > chain_cap {
						continue;
					}
				}
			}
			let bucket_xy = if is_city { 12.0 } else { 18.0 };
			let key = (
				(l.sx as f64 / bucket_xy).floor() as i32,
				(l.sy as f64 / bucket_xy).floor() as i32,
				(l.ex as f64 / bucket_xy).floor() as i32,
				(l.ey as f64 / bucket_xy).floor() as i32,
				(l.sz as f64 / 6.0).floor() as i32,
				l.move_type,
			);
			match dedup.get_mut(&key) {
				Some(existing) => {
					if dz < existing.0 {
						*existing = (dz, l);
					}
				}
				None => {
					dedup.insert(key, (dz, l));
				}
			}
		}

		let mut kept_drops: Vec<OffMeshLink> = dedup.into_values().map(|(_, l)| l).collect();
		kept_drops.sort_by(|a, b| {
			a.from_tx.cmp(&b.from_tx).then(a.from_ty.cmp(&b.from_ty)).then(a.from_poly.cmp(&b.from_poly)).then(a.to_tx.cmp(&b.to_tx)).then(a.to_ty.cmp(&b.to_ty)).then(a.to_poly.cmp(&b.to_poly))
		});
		for l in kept_drops {
			if l.move_type == move_type::DROP_WATER {
				stats.water_drops += 1;
			} else {
				stats.dry_drops += 1;
			}
			links.push(l);
		}
	}

	// All checks and prices apply to the actual serialized endpoints. In
	// particular, a verified safe fall cannot become a crowd fall by snapping.
	let cuts = crate::cuts::for_map(map_id);
	let counts = [stats.lifts, stats.overrides, stats.telemetry_stitches, stats.telemetry_drops, stats.dry_drops + stats.water_drops];
	let ordinary = links.len();
	let candidates = if clearance.is_some() { indoor_stitches(mesh, islands, grid_dir)? } else { Vec::new() };
	links.extend(candidates.iter().map(|c| c.2));
	let clear = clearance.map(|check| check(map_id, &links, stats.lifts + stats.overrides)).transpose()?;
	if clear.as_ref().is_some_and(|ok| ok.len() != links.len()) {
		return Err("collision pass returned the wrong number of links".into());
	}
	links.truncate(ordinary);
	let mut decisions = clear.into_iter().flatten();
	let mut kept = [0; 5];
	let (mut index, mut group) = (0, 0);
	let validate = |l: &mut OffMeshLink| {
		let a = [l.sx as f64, l.sy as f64, l.sz as f64];
		let b = [l.ex as f64, l.ey as f64, l.ez as f64];
		if near_portal_pair(&portals, a, b) {
			return false;
		}
		let forward = crate::cuts::blocked(&cuts, a, b);
		if l.is_bidir() && !matches!(l.move_type, move_type::DROP | move_type::DROP_CROWD | move_type::DROP_WATER) {
			let reverse = crate::cuts::blocked(&cuts, b, a);
			if forward && reverse {
				return false;
			}
			if forward || reverse {
				l.flags &= !offmesh_flags::BIDIR;
			}
			if forward {
				use std::mem::swap;
				swap(&mut l.from_tx, &mut l.to_tx);
				swap(&mut l.from_ty, &mut l.to_ty);
				swap(&mut l.from_poly, &mut l.to_poly);
				swap(&mut l.sx, &mut l.ex);
				swap(&mut l.sy, &mut l.ey);
				swap(&mut l.sz, &mut l.ez);
			}
		} else if forward {
			return false;
		}

		let water = l.move_type == move_type::DROP_WATER;
		let crowd = l.move_type == move_type::DROP_CROWD;
		if !water && !crowd && l.move_type != move_type::DROP {
			return true;
		}
		let dz = a[2] - b[2];
		let empirical = l.flags & offmesh_flags::EMPIRICAL_VERIFIED != 0;
		let cap = if water {
			FALL_MAX_WATER
		} else if !crowd {
			SAFE_FALL
		} else if empirical {
			FALL_MAX
		} else {
			GEO_DROP_MAX
		};
		if l.is_bidir() || !(2.0..=cap).contains(&dz) || (a[0] - b[0]).hypot(a[1] - b[1]) > 38. || is_vetoed(vetos, a, b) {
			return false;
		}
		let (ta, tb) = (mesh.by_key[&l.from_tile_key()], mesh.by_key[&l.to_tile_key()]);
		let (pa, pb) = (l.from_poly as usize - 1, l.to_poly as usize - 1);
		// Footprints for recorded steps are not evidence of a safe drop.
		if mesh.tiles[ta].polys[pa].raw_idx >= 32768 || mesh.tiles[tb].polys[pb].raw_idx >= 32768 {
			return false;
		}
		if !matches!(mesh.tiles[ta].polys[pa].area, wrng_area::BODEN | wrng_area::HANG)
			|| mesh.tiles[tb].polys[pb].area != if water { wrng_area::WASSER } else { wrng_area::BODEN }
			|| (!empirical && !drop_shaft_clear(mesh, a, b, ta, pa, tb, pb))
		{
			return false;
		}
		l.flags &= !offmesh_flags::COMFORT_FREE;
		if dz <= FALL_COMFORT_FREE {
			l.flags |= offmesh_flags::COMFORT_FREE;
		}
		l.extra_cost_half_yd = (2. * drop_extra_cost_yards(dz, water, crowd).max(*cost_floors.get(&(ta, pa, tb, pb)).unwrap_or(&0.))).round() as u16;
		true
	};
	let mut water = 0;
	links.retain_mut(|l| {
		while index == counts[group] {
			group += 1;
			index = 0;
		}
		index += 1;
		if decisions.next() == Some(false) || !validate(l) {
			return false;
		}
		kept[group] += 1;
		if group == 4 && l.move_type == move_type::DROP_WATER {
			water += 1;
		}
		true
	});
	// A rejected drop does not connect a room. Count the links that survived
	// collision checks and cuts before choosing a single stitch per room.
	let mut connected = FxHashSet::default();
	if !candidates.is_empty() {
		for l in &links {
			for (key, p) in [(l.from_tile_key(), l.from_poly), (l.to_tile_key(), l.to_poly)] {
				let raw = mesh.tiles[mesh.by_key[&key]].polys[p as usize - 1].raw_idx;
				if let Some(&r) = islands.roots.get(&(key, raw)) {
					connected.insert(r);
				}
			}
		}
	}
	for ((room, _, mut l), clear) in candidates.into_iter().zip(decisions) {
		if clear && validate(&mut l) && l.is_bidir() && connected.insert(room) {
			links.push(l);
			stats.indoor_stitches += 1;
		}
	}
	stats.lifts = kept[0];
	stats.overrides = kept[1];
	stats.telemetry_stitches = kept[2];
	stats.telemetry_drops = kept[3];
	stats.water_drops = water;
	stats.dry_drops = kept[4] - water;
	// Deterministic sort by (from_tile_key, from_poly, move_type, to_tile_key, to_poly) so the Lua
	// runtime can binary-search forward off-mesh links in O(log N) directly on the raw binary string
	// with zero continent-wide hash-of-table allocations.
	links.sort_by(|a, b| {
		a.from_tile_key().cmp(&b.from_tile_key()).then(a.from_poly.cmp(&b.from_poly)).then(a.move_type.cmp(&b.move_type)).then(a.to_tile_key().cmp(&b.to_tile_key())).then(a.to_poly.cmp(&b.to_poly))
	});

	for l in &links {
		if let Some(&ti) = mesh.by_key.get(&l.from_tile_key()) {
			mesh.tiles[ti].has_offmesh = true;
		}
		if let Some(&ti) = mesh.by_key.get(&l.to_tile_key()) {
			mesh.tiles[ti].has_offmesh = true;
		}
	}

	stats.total = links.len();
	Ok((links, stats))
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::cost::{TILE_SIDE, VOXEL};
	use crate::wrng::{IngestStats, RawPoly, RawTile, VoxelVert};

	fn make_rect_poly(tile: &mut RawTile, raw_idx: u16, gx0: u8, gx1: u8, gz0: u8, gz1: u8, gy: u16, attr_byte: u8) {
		let base = tile.verts.len() as u16;
		tile.verts.push(VoxelVert { gx: gx0, gz: gz0, gy });
		tile.verts.push(VoxelVert { gx: gx0, gz: gz1, gy });
		tile.verts.push(VoxelVert { gx: gx1, gz: gz1, gy });
		tile.verts.push(VoxelVert { gx: gx1, gz: gz0, gy });
		tile.polys.push(RawPoly { raw_idx, verts: vec![base, base + 1, base + 2, base + 3], area: wrng_area::BODEN, attr: attr_byte, wmo_area: 144_410, ext_links: Vec::new() });
	}

	#[test]
	fn indoor_stitches_require_clear_collision_in_both_directions() {
		let build = |gap: u8, rise: u16, wall: bool| {
			let mut t = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0., walkable_climb: 1., verts: vec![], polys: vec![], has_offmesh: false };
			make_rect_poly(&mut t, 0, 10, 30, 10, 20, 0, attr::COVERED_ROOF);
			make_rect_poly(&mut t, 1, 15, 25, 20 + gap, 30 + gap, rise, attr::COVERED_ROOF);
			let mut islands = Islands::default();
			islands.rooms.insert(7);
			islands.roots.insert((t.key(), 1), 7);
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
			let check = |_, links: &[OffMeshLink], _: usize| {
				let x = (20. + gap as f64 / 2.) * VOXEL;
				let face = [[x, -20., -2.], [x, 20., -2.], [x, 5., 12.]];
				Ok(links
					.iter()
					.map(|l| {
						let a = [l.sx as f64, l.sy as f64, l.sz as f64];
						let b = [l.ex as f64, l.ey as f64, l.ez as f64];
						crate::clearance::Sweep::stitch(a, b).iter().all(|s| s.stitch_mask(if wall { face } else { [[x, 0., 0.], [x, 10., 0.], [x + 10., 10., 0.]] }) != 3)
					})
					.collect())
			};
			build_offmesh(&mut mesh, Path::new(""), None, None, None, &[], None, false, Some(&check), &islands).unwrap().0
		};
		for (gap, rise) in [(0, 0), (6, 0), (4, 4)] {
			let links = build(gap, rise, false);
			assert_eq!(links.len(), 1);
			assert!(links[0].is_bidir() && links[0].move_type == move_type::STITCH);
			assert_eq!(links[0].extra_cost_half_yd, 0);
			assert!(build(gap, rise, true).is_empty());
		}
		assert!(build(14, 0, false).is_empty());
		assert!(build(4, 9, false).is_empty());
	}

	#[test]
	fn blackfathom_last_sixth_of_a_fall_hits_a_slab_above_water_or_dry_land() {
		let mut tile = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: -20., walkable_climb: 1., verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		make_rect_poly(&mut tile, 0, 10, 30, 10, 40, 112, attr::NORMAL);
		make_rect_poly(&mut tile, 1, 31, 70, 10, 40, 6, attr::NORMAL);
		let mut by_key = FxHashMap::default();
		by_key.insert(tile.key(), 0);
		let mut mesh = WrngContinent { map_id: 1, orig_wx: 0., orig_wy: 0., orig_wz: 0., tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![tile], by_key, stats: IngestStats::default() };
		let clear = |mesh: &WrngContinent| drop_shaft_clear(mesh, [6., 8., 9.814], [6., 9.8, -18.453], 0, 0, 0, 1);
		assert!(clear(&mesh));
		make_rect_poly(&mut mesh.tiles[0], 2, 33, 70, 10, 40, 16, attr::NORMAL);
		for area in [wrng_area::WASSER, wrng_area::BODEN] {
			mesh.tiles[0].polys[1].area = area;
			assert!(!clear(&mesh));
		}
	}

	#[test]
	fn geometric_drops_emit_safe_city_ledge_and_respect_veto_indoor_and_catch_ledge() {
		let z_gy = |z: f64| -> u16 { (z / VOXEL).round() as u16 };
		let mut t0 = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };

		// Case 1: Open-sky CITY balcony (z=30, gx=10..30, gz=10..40, COVERED_ROOF=0) overlooking a large
		//         open-sky CITY plaza (z=22, dz=8 <= 14.57, gx=32..100, gz=5..45, area ~ 200 yd^2).
		//         No short walk connects them -> MUST emit a safe dry drop!
		make_rect_poly(&mut t0, 0, 10, 30, 10, 40, z_gy(30.0), attr::CITY);
		make_rect_poly(&mut t0, 1, 32, 100, 5, 45, z_gy(22.0), attr::CITY);

		// Case 2: Roofed indoor room (COVERED_ROOF=1, z=30, gx=10..30, gz=70..100) next to lower plaza (z=22).
		//         MUST NOT emit a drop through an indoor wall!
		make_rect_poly(&mut t0, 2, 10, 30, 70, 100, z_gy(30.0), attr::CITY | attr::COVERED_ROOF);
		make_rect_poly(&mut t0, 3, 32, 100, 65, 105, z_gy(22.0), attr::CITY);

		// Case 3: Chained-fall catch-ledge: open-sky ledge (z=30, gx=10..30, gz=130..155) ->
		//         tiny <100 yd^2 shelf (z=22, dz=8, gx=32..50, gz=130..155, area ~ 32 yd^2) ->
		//         lower ground (z=12, dz=10, gx=52..120, gz=125..160).
		//         Total chained drop 8 + 10 = 18 > SAFE_FALL (14.57) -> top->shelf drop MUST be rejected!
		make_rect_poly(&mut t0, 4, 10, 30, 130, 155, z_gy(30.0), attr::CITY);
		make_rect_poly(&mut t0, 5, 32, 50, 130, 155, z_gy(22.0), attr::CITY);
		make_rect_poly(&mut t0, 6, 52, 120, 125, 160, z_gy(12.0), attr::CITY);

		let mut by_key = FxHashMap::default();
		by_key.insert(t0.key(), 0);
		let mut mesh = WrngContinent { map_id: 9999, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![t0], by_key, stats: IngestStats::default() };

		let empty_root = std::env::temp_dir().join("forge-navmesh-empty-offmesh-root");
		let _ = std::fs::create_dir_all(&empty_root);

		let (links, _stats) = build_offmesh(&mut mesh, &empty_root, None, None, None, &[], None, true, None, &Islands::default()).expect("build_offmesh");
		// Case 1 emits drop from poly 1 (raw 0) -> poly 2 (raw 1).
		assert!(links.iter().any(|l| l.from_poly == 1 && l.to_poly == 2 && l.move_type == move_type::DROP), "expected open-sky city ledge drop 1->2, got {links:?}");
		// Case 2 (indoor COVERED_ROOF) must NOT emit any drop from poly 3 (raw 2).
		assert!(!links.iter().any(|l| l.from_poly == 3), "COVERED_ROOF room must not emit drops: {links:?}");
		// Case 3 (chained catch-ledge 8+10=18 > 14.57): shelf->ground drop 6->7 exists, so top->shelf drop 5->6 must be rejected!
		assert!(links.iter().any(|l| l.from_poly == 6 && l.to_poly == 7 && l.move_type == move_type::DROP), "expected shelf->ground drop 6->7 to exist so chained-fall guard fires: {links:?}");
		assert!(!links.iter().any(|l| l.from_poly == 5 && l.to_poly == 6), "chained-fall catch-ledge drop 5->6 must be rejected: {links:?}");

		// Case 4: C0 fatal veto suppresses the Case 1 drop when matched.
		let drop12 = links.iter().find(|l| l.from_poly == 1 && l.to_poly == 2).unwrap();
		let tel = MapTelemetry {
			veto_drops: vec![VetoDrop { sx: drop12.sx as f64, sy: drop12.sy as f64, sz: drop12.sz as f64, ex: drop12.ex as f64, ey: drop12.ey as f64, ez: drop12.ez as f64, radius: 5.0 }],
			..Default::default()
		};
		let (links_vetoed, _) = build_offmesh(&mut mesh, &empty_root, None, None, None, &[], Some(&tel), true, None, &Islands::default()).expect("build_offmesh vetoed");
		assert!(!links_vetoed.iter().any(|l| l.from_poly == 1 && l.to_poly == 2), "C0 veto must suppress matched geometric drop 1->2");

		// Case 5: High non-lethal 32 yd city tower bridge drop (z=62 -> z=30) emits DROP_CROWD (not DROP),
		// while a lethal 65 yd cliff (z=95 -> z=30) is rejected.
		let mut t1 = RawTile { tx: 1, ty: 0, detour_tile_idx: 1, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		make_rect_poly(&mut t1, 0, 10, 30, 10, 40, z_gy(62.0), attr::CITY);
		make_rect_poly(&mut t1, 1, 35, 110, 5, 45, z_gy(30.0), attr::CITY);
		make_rect_poly(&mut t1, 2, 10, 30, 80, 110, z_gy(95.0), attr::CITY);
		make_rect_poly(&mut t1, 3, 35, 110, 75, 115, z_gy(30.0), attr::CITY);
		let mut by_key1 = FxHashMap::default();
		by_key1.insert(t1.key(), 0);
		let mut mesh1 = WrngContinent { map_id: 9998, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![t1], by_key: by_key1, stats: IngestStats::default() };
		let (links_hi, _) = build_offmesh(&mut mesh1, &empty_root, None, None, None, &[], None, true, None, &Islands::default()).expect("build_offmesh high");
		assert!(links_hi.iter().any(|l| l.from_poly == 1 && l.to_poly == 2 && l.move_type == move_type::DROP_CROWD), "32 yd open-sky tower drop must emit DROP_CROWD: {links_hi:?}");
		assert!(!links_hi.iter().any(|l| l.from_poly == 3 && l.to_poly == 4), "65 yd lethal cliff must NEVER emit a drop: {links_hi:?}");

		// Case 6: Open-sky city street must never drop through a roof into a COVERED_ROOF chamber
		// (e.g. Wizard's Sanctum beneath Stormwind) or onto buried non-city ADT terrain (`wmo_area == 0`).
		let mut t2 = RawTile { tx: 2, ty: 0, detour_tile_idx: 2, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		make_rect_poly(&mut t2, 0, 10, 30, 10, 40, z_gy(105.0), attr::CITY);
		make_rect_poly(&mut t2, 1, 35, 110, 5, 45, z_gy(60.0), attr::NORMAL);
		t2.polys[1].wmo_area = 0;
		make_rect_poly(&mut t2, 2, 10, 30, 80, 110, z_gy(60.0), attr::NORMAL);
		t2.polys[2].wmo_area = 0;
		make_rect_poly(&mut t2, 3, 35, 110, 75, 115, z_gy(30.0), attr::CITY | attr::COVERED_ROOF);
		let mut by_key2 = FxHashMap::default();
		by_key2.insert(t2.key(), 0);
		let mut mesh2 = WrngContinent { map_id: 9997, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![t2], by_key: by_key2, stats: IngestStats::default() };
		let (links_roof, _) = build_offmesh(&mut mesh2, &empty_root, None, None, None, &[], None, true, None, &Islands::default()).expect("build_offmesh roof");
		assert!(!links_roof.iter().any(|l| l.from_poly == 1 && l.to_poly == 2), "city street must not drop onto buried non-city ADT terrain: {links_roof:?}");
		assert!(!links_roof.iter().any(|l| l.from_poly == 3 && l.to_poly == 4), "open-sky ledge must not drop into a COVERED_ROOF chamber: {links_roof:?}");
		let _ = std::fs::remove_dir_all(&empty_root);
	}

	#[test]
	fn empirical_verified_drops_survive_parabolic_overhang_while_respecting_vetoes() {
		let z_gy = |z: f64| -> u16 { (z / VOXEL).round() as u16 };
		let mut t = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0.0, walkable_climb: 1.0, verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		// Tower deck (z=60, gx=10..30) -> intermediate railing/roof (z=45, gx=32..46) -> plaza (z=30, gx=48..100).
		// A straight chord from tower to plaza intersects the intermediate deck, so geometric drops reject it,
		// while a player-recorded empirical drop jumping outward in an arc must survive validation unless vetoed.
		make_rect_poly(&mut t, 0, 10, 30, 10, 40, z_gy(60.0), attr::CITY);
		make_rect_poly(&mut t, 1, 32, 46, 5, 45, z_gy(45.0), attr::CITY);
		make_rect_poly(&mut t, 2, 48, 100, 5, 45, z_gy(30.0), attr::CITY);

		let wx = |gz: f64| gz * VOXEL;
		let wy = |gx: f64| gx * VOXEL;
		let mut by_key = FxHashMap::default();
		by_key.insert(t.key(), 0);
		let mut mesh = WrngContinent { map_id: 9996, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![t], by_key, stats: IngestStats::default() };

		let empty_root = std::env::temp_dir().join("forge-navmesh-empirical-drop-test");
		let _ = std::fs::create_dir_all(&empty_root);

		let tel = MapTelemetry {
			verified_drops: vec![crate::telemetry::VerifiedDrop { sx: wx(25.0), sy: wy(20.0), sz: 60.0, ex: wx(25.0), ey: wy(70.0), ez: 30.0, kind: "crowd".into() }],
			..Default::default()
		};
		let (links, stats) = build_offmesh(&mut mesh, &empty_root, None, None, None, &[], Some(&tel), true, None, &Islands::default()).expect("build_offmesh empirical");
		assert!(
			links.iter().any(|l| l.from_poly == 1 && l.to_poly == 3 && l.move_type == move_type::DROP_CROWD && (l.flags & offmesh_flags::EMPIRICAL_VERIFIED) != 0),
			"empirical player drop must survive intermediate deck chord check: stats={stats:?} links={links:?}"
		);

		let tel_veto = MapTelemetry {
			verified_drops: tel.verified_drops.clone(),
			veto_drops: vec![VetoDrop { sx: wx(25.0), sy: wy(20.0), sz: 60.0, ex: wx(25.0), ey: wy(70.0), ez: 30.0, radius: 8.0 }],
			..Default::default()
		};
		let (links_vetoed, _) = build_offmesh(&mut mesh, &empty_root, None, None, None, &[], Some(&tel_veto), true, None, &Islands::default()).expect("build_offmesh empirical veto");
		assert!(!links_vetoed.iter().any(|l| l.from_poly == 1 && l.to_poly == 3), "veto must still block empirical drop 1->3");
		let _ = std::fs::remove_dir_all(&empty_root);
	}
}
