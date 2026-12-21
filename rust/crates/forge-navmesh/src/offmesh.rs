//! Stage 5 — 100% Polestar-owned 42-byte off-mesh links.
//!
//! Synthesizes clean off-mesh links after stripping all `.wrng` `art == 1` links:
//! - Lifts from Polestar's `lifts.json` + `TransportAnimation.csv` / `Chokepoints`
//! - Curated overrides from `data/navmesh-overrides.json` (rejecting any portal-pair overlap)
//! - Explicitly reviewed and recorded drops only. A gap between walkable
//!   polygons can be a fence, a parapet or an open ledge. Neither the
//!   gap nor a clear line between floors establishes which it is.
//! - Optional Layer B1/C1/C2 aggregate telemetry links

use crate::cost::{drop_extra_cost_yards, move_type, offmesh_flags, tile_key, world_to_tile, wrng_area, FALL_COMFORT_FREE, FALL_MAX, FALL_MAX_WATER, GEO_DROP_MAX, RUN_SPEED, SAFE_FALL};
use crate::prune::{point_in_poly_2d, PruneBridge};
use crate::telemetry::{MapTelemetry, VetoDrop};
use crate::wrng::{RawTile, WrngContinent};
use forge_nav::grid::cell_centre;
use forge_nav::pack::chokepoints::{lift_rides, Choke};
use rustc_hash::FxHashMap;
use serde::Deserialize;
use serde_json::Value;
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

fn floor_z(mesh: &WrngContinent, t: &RawTile, pi: usize, x: f64, y: f64) -> Option<f64> {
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
	pub telemetry_stitches: usize,
	pub telemetry_drops: usize,
	pub rejected_portal: usize,
	pub rejected_veto: usize,
	pub total: usize,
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

/// Reject intervening floors on a reviewed high drop. This cannot detect vertical walls.
fn drop_shaft_clear(mesh: &WrngContinent, s: [f64; 3], e: [f64; 3], src_ti: usize, src_pi: usize, dst_ti: usize, dst_pi: usize) -> bool {
	for step in 1..=5 {
		let t = step as f64 / 6.0;
		let px = s[0] + (e[0] - s[0]) * t;
		let py = s[1] + (e[1] - s[1]) * t;
		// Parabolic trajectory Z (approximate downward fall curve).
		let pz = s[2] + (e[2] - s[2]) * (t * t);
		let (tx, ty) = world_to_tile(mesh.orig_wx, mesh.orig_wy, px, py);
		let Some(&ti) = mesh.by_key.get(&tile_key(tx, ty)) else { continue };
		let tile = &mesh.tiles[ti];
		for pi in 0..tile.polys.len() {
			if (ti == src_ti && pi == src_pi) || (ti == dst_ti && pi == dst_pi) {
				continue;
			}
			if !point_in_poly_2d(tile, mesh.orig_wx, mesh.orig_wy, pi, px, py) {
				continue;
			}
			let cz = floor_z(mesh, tile, pi, px, py).unwrap_or_else(|| tile.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi)[2]);
			// Obstructing floor/ceiling intersecting the 1.6 yd player height along the drop shaft.
			if cz > e[2] + 1.2 && cz < s[2] + 1.6 && (cz - pz).abs() < 2.2 {
				return false;
			}
		}
	}
	true
}

/// Synthesize all 100% Polestar-owned off-mesh links for `mesh` (which must already be in final BFS poly order!).
pub fn build_offmesh(
	mesh: &mut WrngContinent,
	root: &Path,
	grid_dir: Option<&Path>,
	area_table: Option<&Path>,
	overrides_path: Option<&Path>,
	chokepoints: &[Choke],
	telemetry: Option<&MapTelemetry>,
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

	// All checks and prices apply to the actual serialized endpoints. In
	// particular, a verified safe fall cannot become a crowd fall by snapping.
	let cuts = crate::cuts::for_map(map_id);
	let counts = [stats.lifts, stats.overrides, stats.telemetry_stitches, stats.telemetry_drops];
	let mut kept = [0; 4];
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
	links.retain_mut(|l| {
		while index == counts[group] {
			group += 1;
			index = 0;
		}
		index += 1;
		if !validate(l) {
			return false;
		}
		kept[group] += 1;
		true
	});
	stats.lifts = kept[0];
	stats.overrides = kept[1];
	stats.telemetry_stitches = kept[2];
	stats.telemetry_drops = kept[3];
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
	use crate::cost::{attr, TILE_SIDE, VOXEL};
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
	fn open_edges_alone_never_authorise_a_drop() {
		let mut tile = RawTile { tx: 0, ty: 0, detour_tile_idx: 0, z_base: 0., walkable_climb: 1., verts: Vec::new(), polys: Vec::new(), has_offmesh: false };
		// Adjacent floors with no shared edge. A solid vertical wall between them
		// leaves exactly the same walkable polygons as a clear ledge.
		for (i, (height, area)) in [(8., wrng_area::BODEN), (32., wrng_area::BODEN), (32., wrng_area::WASSER)].into_iter().enumerate() {
			let z = |h: f64| (h / VOXEL).round() as u16;
			let row = 10 + i as u8 * 60;
			make_rect_poly(&mut tile, i as u16 * 2, 10, 30, row, row + 30, z(60.), attr::CITY);
			make_rect_poly(&mut tile, i as u16 * 2 + 1, 32, 100, row, row + 30, z(60. - height), attr::CITY);
			tile.polys[i * 2 + 1].area = area;
		}
		let mut by_key = FxHashMap::default();
		by_key.insert(tile.key(), 0);
		let mut mesh = WrngContinent { map_id: 9999, orig_wx: 0., orig_wy: 0., orig_wz: 0., tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![tile], by_key, stats: IngestStats::default() };
		let root = std::env::temp_dir().join("forge-navmesh-empty-offmesh-root");
		let (links, _) = build_offmesh(&mut mesh, &root, None, None, None, &[], None).unwrap();
		assert!(links.is_empty(), "unverified shortcuts: {links:?}");
		assert!(!mesh.tiles[0].has_offmesh);

		let mut tel = MapTelemetry::default();
		for (i, kind) in ["safe", "crowd", "water"].into_iter().enumerate() {
			let x = (25. + 60. * i as f64) * VOXEL;
			tel.verified_drops.push(crate::telemetry::VerifiedDrop { sx: x, sy: 20. * VOXEL, sz: 60., ex: x, ey: 66. * VOXEL, ez: if i == 0 { 52. } else { 28. }, kind: kind.into() });
		}
		let (links, stats) = build_offmesh(&mut mesh, &root, None, None, None, &[], Some(&tel)).unwrap();
		assert_eq!(stats.telemetry_drops, 3);
		assert_eq!(links.iter().map(|l| (l.from_poly, l.to_poly, l.move_type)).collect::<Vec<_>>(), [(1, 2, move_type::DROP), (3, 4, move_type::DROP_CROWD), (5, 6, move_type::DROP_WATER)]);
		assert!(links.iter().all(|l| !l.is_bidir() && l.flags & offmesh_flags::EMPIRICAL_VERIFIED != 0));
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
		let (links, stats) = build_offmesh(&mut mesh, &empty_root, None, None, None, &[], Some(&tel)).expect("build_offmesh empirical");
		assert!(
			links.iter().any(|l| l.from_poly == 1 && l.to_poly == 3 && l.move_type == move_type::DROP_CROWD && (l.flags & offmesh_flags::EMPIRICAL_VERIFIED) != 0),
			"empirical player drop must survive intermediate deck chord check: stats={stats:?} links={links:?}"
		);

		let tel_veto = MapTelemetry {
			verified_drops: tel.verified_drops.clone(),
			veto_drops: vec![VetoDrop { sx: wx(25.0), sy: wy(20.0), sz: 60.0, ex: wx(25.0), ey: wy(70.0), ez: 30.0, radius: 8.0 }],
			..Default::default()
		};
		let (links_vetoed, _) = build_offmesh(&mut mesh, &empty_root, None, None, None, &[], Some(&tel_veto)).expect("build_offmesh empirical veto");
		assert!(!links_vetoed.iter().any(|l| l.from_poly == 1 && l.to_poly == 3), "veto must still block empirical drop 1->3");
		let _ = std::fs::remove_dir_all(&empty_root);
	}
}
