//! Stage 3 — Clean Polestar domain overlays onto surviving 3D navmesh polygons.
//!
//! Layers Polestar's own clean inputs onto every polygon's `attr: u8` and sparse `wmo_area: u32`:
//! - Roads (`<layers>/roads` via `forge_nav::roadmask::road_mask`) -> `CLASS.ROAD (1)`
//! - Hostile faction hubs (`<layers>/hubs.json`) -> `HUB_ALLIANCE (8)` / `HUB_HORDE (16)` + `D.hubs`
//! - Grid indoor/WMO areas (`<grid>/tiles/<c>/*.nav.gz`, `*.area.gz`, `areas.json`) + `AreaTable.csv`
//!   -> `COVERED_ROOF (32)`, `CLASS.INDOOR (4)`, `CLASS.CITY (5)`, per-tile WMO area palette + `D.areaNames`
//! - Existing `16x16` MCNK `D.zone` (`uiMapID` per ADT) for `ZoneAt`/`ZoneTile`/`opts.danger`
//! - Optional aggregate Layer A `desireTier` (`bits 6..7`) from `--telemetry`

use crate::cost::{attr, tile_key, wrng_area, ADT_SIDE};
use crate::prune::point_in_poly_2d;
use crate::telemetry::MapTelemetry;
use crate::wrng::{RawTile, WrngContinent};
use forge_nav::grid::{cell_of, flag, gunzip, Grid, Tile, CELL, TILE_CELLS};
use forge_nav::legs::Nav;
use forge_nav::pack::encode::encode_zones;
use forge_nav::pack::layers::{read_layers, road_weights, AreaTable, Frames};
use forge_nav::pack::Hub;
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::Arc;

/// Continent-level overlays produced by Stage 3 for Lua emission and Rust routing.
#[derive(Clone, Debug)]
pub struct ContinentOverlays {
	pub cx0: i32,
	pub cy0: i32,
	pub nx: usize,
	pub ny: usize,
	/// Encoded `D.zone[k + 1]` RLE strings keyed by 0-based cluster index `k`.
	pub zone_rle: BTreeMap<u32, String>,
	/// Unpacked `16x16` MCNK `uiMapID` per 0-based cluster index `k` (for fast macro-graph & router lookups).
	pub zone_grid: FxHashMap<u32, [u16; 256]>,
	/// Continent hubs metadata for `D.hubs`.
	pub hubs: Vec<Hub>,
	/// Named `WMOAreaTable` IDs present in surviving polygons and loaded continent ADTs (`D.areaNames`).
	pub area_names: BTreeMap<u32, String>,
	pub stats: OverlayStats,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct OverlayStats {
	pub normal: usize,
	pub road: usize,
	pub gentle: usize,
	pub steep: usize,
	pub indoor: usize,
	pub city: usize,
	pub water: usize,
	pub hub_alliance: usize,
	pub hub_horde: usize,
	pub covered: usize,
	pub wmo_polys: usize,
	pub wmo_tiles: usize,
	pub desire_tagged: usize,
	pub zone_clusters: usize,
}

impl ContinentOverlays {
	/// Look up the `uiMapID` at WoW world `(wx, wy)` using the exact `16x16` MCNK zone grid.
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
}

/// Optional paths to Polestar's clean data inputs for Stage 3 overlays.
pub struct OverlayInputs<'a> {
	pub root: &'a Path,
	pub layers_dir: Option<&'a Path>,
	pub grid_dir: Option<&'a Path>,
	pub area_table: Option<&'a Path>,
	pub telemetry: Option<&'a MapTelemetry>,
}

/// Compute the plane slope angle (in degrees, `0..90`) of a convex 3D polygon via Newell's normal.
pub(crate) fn poly_slope_deg(tile: &RawTile, orig_wx: f64, orig_wy: f64, pi: usize) -> f64 {
	let p = &tile.polys[pi];
	let n = p.verts.len();
	let mut nx = 0.0;
	let mut ny = 0.0;
	let mut nz = 0.0;
	for i in 0..n {
		let a = tile.vert_world(orig_wx, orig_wy, p.verts[i]);
		let b = tile.vert_world(orig_wx, orig_wy, p.verts[(i + 1) % n]);
		nx += (a[1] - b[1]) * (a[2] + b[2]);
		ny += (a[2] - b[2]) * (a[0] + b[0]);
		nz += (a[0] - b[0]) * (a[1] + b[1]);
	}
	let len = (nx * nx + ny * ny + nz * nz).sqrt();
	if len < 1e-9 {
		return 0.0;
	}
	let cos_a = (nz.abs() / len).clamp(0.0, 1.0);
	cos_a.acos().to_degrees()
}

/// Sample the closest grid surface entry in `(col, row)` near `(i, j, wz)`.
fn sample_grid_entry(tile: &Tile, i: i64, j: i64, wz: f64) -> Option<usize> {
	let mut best: Option<(f64, usize)> = None;
	for dj in -1..=1i64 {
		let nj = j + dj;
		if !(0..TILE_CELLS as i64).contains(&nj) {
			continue;
		}
		for di in -1..=1i64 {
			let ni = i + di;
			if !(0..TILE_CELLS as i64).contains(&ni) {
				continue;
			}
			let k = (nj as usize) * TILE_CELLS + (ni as usize);
			let start = tile.first[k] as usize;
			let end = tile.first[k + 1] as usize;
			let xy_pen = if di == 0 && dj == 0 { 0.0 } else { 1.5 };
			for e in start..end {
				let dz = (tile.z[e] as f64 - wz).abs();
				if dz > 5.0 {
					continue;
				}
				let score = dz + xy_pen;
				if best.is_none_or(|b| score < b.0) {
					best = Some((score, e));
				}
			}
		}
	}
	best.map(|b| b.1)
}

// Through traffic needs extra room around the exposed Ashenvale sentries.
// Keep the post's actual boundary for reporting and destinations inside it.
pub fn sentry_clearance(hub: &Hub, disk: &[f64]) -> Option<f64> {
	(!hub.passage && matches!((hub.id.as_str().unwrap_or_default(), disk[0], disk[1]), ("alliance-maestras-post", 3223.5, 229.0) | ("alliance-astranaar", 2851.5, -343.0))).then_some(200.)
}

fn read_json_file(path: &Path) -> Result<Value, String> {
	serde_json::from_slice(&std::fs::read(path).map_err(|e| format!("overlay: {}: {e}", path.display()))?).map_err(|e| format!("overlay: {}: {e}", path.display()))
}

/// Find the newest cached `AreaTable.csv` under `<root>/data/sources/wago/`.
pub fn newest_area_table(root: &Path) -> Option<std::path::PathBuf> {
	let wago = root.join("data/sources/wago");
	let mut builds: Vec<String> =
		std::fs::read_dir(&wago).into_iter().flatten().filter_map(|e| e.ok()?.file_name().into_string().ok()).filter(|b| wago.join(b).join("AreaTable.csv").is_file()).collect();
	builds.sort_by_key(|b| b.split('.').map(|p| p.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>());
	builds.pop().map(|b| wago.join(b).join("AreaTable.csv"))
}

/// Apply all clean Polestar overlays onto `mesh` in parallel across ADTs.
pub fn apply_overlays(mesh: &mut WrngContinent, inputs: &OverlayInputs) -> Result<ContinentOverlays, String> {
	let map_id = mesh.map_id;
	let forever = inputs.root.join("data/forever");

	// Load AreaTable, zones.json, map-frames.json if available.
	let area_table_path = inputs.area_table.map(Path::to_path_buf).or_else(|| newest_area_table(inputs.root));
	let areas_tbl = match area_table_path {
		Some(ref p) if p.is_file() => Some(AreaTable::read(p)?),
		_ => None,
	};
	let zones_json = read_json_file(&forever.join("zones.json")).unwrap_or(Value::Null);
	let frames_json = read_json_file(&forever.join("map-frames.json")).unwrap_or(Value::Null);
	let frames = Frames::new(&frames_json, zones_json.clone());
	let capitals = areas_tbl.as_ref().map(AreaTable::capitals).unwrap_or_default();
	let zone_of_fn = areas_tbl.as_ref().map(|a| a.zone_of(&zones_json));

	// Load hubs and roads from layers_dir.
	let (roads_dir, mut hubs): (Option<std::path::PathBuf>, Vec<Hub>) = match inputs.layers_dir {
		Some(ldir) if ldir.is_dir() => {
			let gl = read_layers(ldir)?;
			(Some(gl.roads), gl.hubs.get(&map_id).cloned().unwrap_or_default())
		}
		_ => (None, Vec::new()),
	};

	// Load named WMOAreaTable entries from grid/areas.json.
	let grid_areas_json: Value = inputs.grid_dir.map(|g| g.join("areas.json")).filter(|p| p.is_file()).and_then(|p| read_json_file(&p).ok()).unwrap_or(Value::Null);
	let mut named_wmo: FxHashMap<u32, String> = FxHashMap::default();
	if let Some(obj) = grid_areas_json.as_object() {
		for (k, v) in obj {
			if let (Ok(id), Some(name)) = (k.parse::<u32>(), v[0].as_str()) {
				if !name.is_empty() {
					named_wmo.insert(id, name.to_string());
				}
			}
		}
	}

	// Determine ADT (col, row) for each WRNG tile, and collect all ADTs present in mesh or grid.
	let mut adt_to_tiles: BTreeMap<(u32, u32), Vec<usize>> = BTreeMap::new();
	for (ti, t) in mesh.tiles.iter().enumerate() {
		// Centre of the 53.33 yd micro-tile lies cleanly inside one 533.33 yd ADT.
		let mid_wx = mesh.orig_wx + (t.ty as f64 + 0.5) * mesh.tile_h;
		let mid_wy = mesh.orig_wy + (t.tx as f64 + 0.5) * mesh.tile_w;
		let (col, row, _, _) = cell_of(mid_wx, mid_wy);
		if (0..64).contains(&col) && (0..64).contains(&row) {
			adt_to_tiles.entry((col as u32, row as u32)).or_default().push(ti);
		}
	}

	// Open legacy grid optionally (for roadmask bridge walkability + ADT bounds + zone/area sidecars).
	let grid_opt = inputs.grid_dir.filter(|g| g.join("index.json").is_file()).and_then(|g| Grid::open(g, 32).ok()).map(Arc::new);
	let nav_opt = grid_opt.as_ref().map(|g| Nav::new(g.clone()));

	let mut all_adts: BTreeSet<(u32, u32)> = adt_to_tiles.keys().copied().collect();
	if let Some(ref g) = grid_opt {
		for v in g.index["continents"][map_id.to_string()]["tiles"].as_array().into_iter().flatten() {
			if let Some((a, b)) = v.as_str().and_then(|s| s.split_once('_')) {
				if let (Ok(col), Ok(row)) = (a.parse::<u32>(), b.parse::<u32>()) {
					all_adts.insert((col, row));
				}
			}
		}
	}

	let (cx0, cy0, nx, ny, max_row, max_col) = if all_adts.is_empty() {
		(0, 0, 0, 0, 0, 0)
	} else {
		let min_col = all_adts.iter().map(|t| t.0).min().unwrap();
		let max_col = all_adts.iter().map(|t| t.0).max().unwrap();
		let min_row = all_adts.iter().map(|t| t.1).min().unwrap();
		let max_row = all_adts.iter().map(|t| t.1).max().unwrap();
		(31 - max_row as i32, 31 - max_col as i32, (max_row - min_row + 1) as usize, (max_col - min_col + 1) as usize, max_row, max_col)
	};

	// Build full-continent road mask via Polestar's exact hysteresis + gap-bridging roadmask.
	let adt_vec: Vec<(u32, u32)> = all_adts.iter().copied().collect();
	let road_map: FxHashMap<(u32, u32), Vec<u8>> = if let Some(ref rdir) = roads_dir {
		let mut weights: FxHashMap<(u32, u32), Vec<u8>> = FxHashMap::default();
		for &(col, row) in &adt_vec {
			if let Ok(Some(w)) = road_weights(rdir, map_id, col, row) {
				weights.insert((col, row), w);
			}
		}
		if weights.is_empty() {
			FxHashMap::default()
		} else {
			let mask = forge_nav::roadmask::road_mask(map_id, &adt_vec, |col, row| weights.get(&(col, row)).cloned(), nav_opt.as_ref());
			mask.tiles.into_iter().collect()
		}
	} else {
		FxHashMap::default()
	};

	// Older layer snapshots predate the road exemptions in hub-passages.json.
	for passage in forge_nav::hubs::passages().iter().filter(|p| p.map == map_id) {
		for hub in &mut hubs {
			if hub.side == passage.side && hub.disks.iter().any(|d| forge_nav::hubs::road_crosses(&passage.road, d)) {
				hub.passage = true;
			}
		}
	}
	// Pre-extract non-passage hostile hub disks for fast per-polygon lookup.
	struct HubDisk {
		wx: f64,
		wy: f64,
		r2: f64,
		bit: u8,
	}
	let mut hub_disks: Vec<HubDisk> = Vec::new();
	for h in &hubs {
		if h.passage {
			continue;
		}
		let bit = match h.side.as_str() {
			"Alliance" => attr::HUB_ALLIANCE,
			"Horde" => attr::HUB_HORDE,
			_ => continue,
		};
		for d in &h.disks {
			if d[0].is_finite() && d[1].is_finite() && d[2].is_finite() && d[2] > 0.0 {
				hub_disks.push(HubDisk { wx: d[0], wy: d[1], r2: sentry_clearance(h, d).unwrap_or(d[2]).powi(2), bit });
			}
		}
	}

	// Build ADT-indexed hub disk buckets (expanding by disk radius) so each polygon only tests local disks.
	let mut adt_hubs: FxHashMap<(u32, u32), Vec<usize>> = FxHashMap::default();
	for (hi, d) in hub_disks.iter().enumerate() {
		let r = d.r2.sqrt();
		let (c0, r0, _, _) = cell_of(d.wx + r, d.wy + r);
		let (c1, r1, _, _) = cell_of(d.wx - r, d.wy - r);
		for col in c0.min(c1).max(0)..=c0.max(c1).min(63) {
			for row in r0.min(r1).max(0)..=r0.max(r1).min(63) {
				adt_hubs.entry((col as u32, row as u32)).or_default().push(hi);
			}
		}
	}

	let orig_wx = mesh.orig_wx;
	let orig_wy = mesh.orig_wy;
	let tiles_ref: &[RawTile] = &mesh.tiles;

	// Per-ADT parallel attribution pass.
	struct AdtResult {
		k: u32,
		zone_256: Option<[u16; 256]>,
		tile_updates: Vec<(usize, Vec<(u8, u32)>)>,
		adt_wmo: Vec<u32>,
	}

	let grid_tiles_root = inputs.grid_dir.map(|g| g.join("tiles").join(map_id.to_string()));

	let adt_results: Vec<AdtResult> = adt_vec
		.par_iter()
		.map(|&(col, row)| {
			let kx = (max_row - row) as usize;
			let ky = (max_col - col) as usize;
			let k = (kx * ny + ky) as u32;

			// Load optional legacy grid tile + WMO area sidecar for this ADT once.
			let (grid_tile, tile_areas): (Option<Tile>, Option<Vec<u32>>) = if let Some(ref gtr) = grid_tiles_root {
				let nf = gtr.join(format!("{col}_{row}.nav.gz"));
				let gt = std::fs::read(&nf).ok().and_then(|b| gunzip(&b).ok()).and_then(|raw| Tile::decode(&raw).ok());
				let ta = if let Some(ref t) = gt {
					let af = gtr.join(format!("{col}_{row}.area.gz"));
					std::fs::read(&af).ok().and_then(|b| gunzip(&b).ok()).and_then(|raw| {
						if raw.len() == t.n * 4 {
							Some(raw.chunks_exact(4).map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect())
						} else {
							None
						}
					})
				} else {
					None
				};
				(gt, ta)
			} else {
				(None, None)
			};

			// Compute 16x16 MCNK uiMapID chunk table.
			let mut zone_256 = [0u16; 256];
			let mut any_zone = false;
			if let Some(ref zfn) = zone_of_fn {
				if let Some(ref gt) = grid_tile {
					for q in 0..256 {
						let z = zfn(gt.areas[255 - q] as u32) as u16;
						if z != 0 {
							zone_256[q] = z;
							any_zone = true;
						}
					}
				} else {
					// Fallback for ADTs newer than the legacy grid: sample map-frames at each MCNK center.
					for q in 0..256 {
						let ch = 255 - q;
						let wx = (32 - row as i64) as f64 * ADT_SIDE - (((ch >> 4) * 16 + 8) as f64) * CELL;
						let wy = (32 - col as i64) as f64 * ADT_SIDE - (((ch & 15) * 16 + 8) as f64) * CELL;
						let aid = frames.zone_area_at(map_id, wx, wy);
						let z = zfn(aid) as u16;
						if z != 0 {
							zone_256[q] = z;
							any_zone = true;
						}
					}
				}
			}

			let rmask = road_map.get(&(col, row));
			let local_hubs = adt_hubs.get(&(col, row));
			let mut tile_updates = Vec::new();

			if let Some(tlist) = adt_to_tiles.get(&(col, row)) {
				for &ti in tlist {
					let t = &tiles_ref[ti];
					// Precompute per-polygon (centroid_z, aabb) for fast 3D overhead roof/floor checks.
					let poly_bounds: Vec<(f64, f64, f64, f64, f64)> = t
						.polys
						.iter()
						.map(|p| {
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
							(sz / p.verts.len() as f64, x0, x1, y0, y1)
						})
						.collect();

					let mut upd = Vec::with_capacity(t.polys.len());
					for (pi, p) in t.polys.iter().enumerate() {
						let c = t.poly_centroid(orig_wx, orig_wy, pi);
						let (ccol, crow, ci, cj) = cell_of(c[0], c[1]);
						let in_this_adt = ccol == col as i64 && crow == row as i64 && (0..256).contains(&ci) && (0..256).contains(&cj);

						// 1. Hostile hub bits (check centroid and vertices).
						let mut hub_bits = 0u8;
						if let Some(hidx) = local_hubs {
							for &hi in hidx {
								let d = &hub_disks[hi];
								let dx = c[0] - d.wx;
								let dy = c[1] - d.wy;
								if dx * dx + dy * dy <= d.r2 {
									hub_bits |= d.bit;
									continue;
								}
								for &vi in &p.verts {
									let vw = t.vert_world(orig_wx, orig_wy, vi);
									let vx = vw[0] - d.wx;
									let vy = vw[1] - d.wy;
									if vx * vx + vy * vy <= d.r2 {
										hub_bits |= d.bit;
										break;
									}
								}
							}
						}

						// 2. Indoor flag, WMO flag, exact 3D ceiling, WMOAreaTable ID, and city status from legacy grid tile.
						let mut is_indoor = false;
						let mut is_wmo = false;
						let mut grid_has_ceil = false;
						let mut centroid_pure_terr = false;
						let mut wmo_area = 0u32;
						let mut mcnk_area = 0u32;
						if in_this_adt {
							if let Some(ref gt) = grid_tile {
								mcnk_area = gt.areas[((cj as usize >> 4) * 16 + (ci as usize >> 4)).min(255)] as u32;
								if let Some(e) = sample_grid_entry(gt, ci, cj, c[2]) {
									let fl = gt.flags[e];
									is_indoor = (fl & flag::INDOOR) != 0;
									is_wmo = (fl & flag::WMO) != 0;
									centroid_pure_terr = (fl & flag::TERRAIN) != 0 && (fl & (flag::WMO | flag::INDOOR)) == 0;
									let ce = gt.ceil[e];
									grid_has_ceil = ce.is_finite() && (ce as f64 - c[2]) > 1.5;
									if let Some(ref ta) = tile_areas {
										let raw_a = ta[e];
										if named_wmo.contains_key(&raw_a) {
											wmo_area = raw_a;
										}
									}
								}
								if wmo_area == 0 && !centroid_pure_terr {
									if let Some(ref ta) = tile_areas {
										for &vi in &p.verts {
											let vw = t.vert_world(orig_wx, orig_wy, vi);
											let (vc, vr, vci, vcj) = cell_of(vw[0], vw[1]);
											if vc == col as i64 && vr == row as i64 && (0..256).contains(&vci) && (0..256).contains(&vcj) {
												if let Some(e) = sample_grid_entry(gt, vci, vcj, vw[2]) {
													if (gt.flags[e] & (flag::WMO | flag::INDOOR)) != 0 {
														let raw_a = ta[e];
														if named_wmo.contains_key(&raw_a) {
															wmo_area = raw_a;
															is_wmo = true;
															if !grid_has_ceil {
																let ce = gt.ceil[e];
																grid_has_ceil = ce.is_finite() && (ce as f64 - vw[2]) > 1.5;
															}
															break;
														}
													}
												}
											}
										}
									}
								}
							}
						}
						let is_city = capitals.contains(&mcnk_area) || capitals.contains(&frames.zone_area_at(map_id, c[0], c[1]));
						let is_city_wmo = is_city && (is_indoor || (is_wmo && wmo_area != 0));

						// 3. Road bitmask test on dry outdoor ground polygons.
						let mut is_road = false;
						if p.area == wrng_area::BODEN && !is_indoor && !is_city_wmo {
							if let Some(rm) = rmask {
								let mut hits = 0usize;
								let mut total = 0usize;
								let mut centroid_hit = false;
								if in_this_adt {
									total += 1;
									if rm[(cj as usize) * TILE_CELLS + (ci as usize)] != 0 {
										hits += 1;
										centroid_hit = true;
									}
								}
								for &vi in &p.verts {
									let vw = t.vert_world(orig_wx, orig_wy, vi);
									let mx = 0.5 * (c[0] + vw[0]);
									let my = 0.5 * (c[1] + vw[1]);
									let (mc, mr, mi, mj) = cell_of(mx, my);
									if mc == col as i64 && mr == row as i64 && (0..256).contains(&mi) && (0..256).contains(&mj) {
										total += 1;
										if rm[(mj as usize) * TILE_CELLS + (mi as usize)] != 0 {
											hits += 1;
										}
									}
								}
								if total > 0 && (hits * 2 >= total || (centroid_hit && hits * 3 >= total)) {
									is_road = true;
								}
							}
						}

						// 4. Base class precedence matching Costs.lua.
						let base = if p.area == wrng_area::WASSER {
							attr::WATER
						} else if matches!(p.area, wrng_area::HANG | wrng_area::RUTSCH) {
							attr::STEEP
						} else if is_city_wmo {
							attr::CITY
						} else if is_indoor {
							attr::INDOOR
						} else if is_road {
							attr::ROAD
						} else if poly_slope_deg(t, orig_wx, orig_wy, pi) >= 30.0 {
							attr::GENTLE
						} else {
							attr::NORMAL
						};

						// 5. True 3D COVERED_ROOF:
						//    - Non-city indoor interiors (inns, caves, tunnels) keep COVERED_ROOF = 1.
						//    - Capital city WMO streets (Orgrimmar, Stormwind, Darnassus, Ruins courtyard) get
						//      COVERED_ROOF = 1 ONLY when a real ceiling/roof (`grid_has_ceil`) OR another
						//      navmesh polygon sits overhead (`z_above > c[2] + 2.5`) — open-sky streets get 0!
						let mut covered = base == attr::INDOOR || (p.area == wrng_area::RUTSCH && is_indoor);
						if !covered && base == attr::CITY {
							if grid_has_ceil {
								covered = true;
							} else {
								for (qi, &(qz, x0, x1, y0, y1)) in poly_bounds.iter().enumerate() {
									if qi != pi
										&& qz > c[2] + 2.5
										&& c[0] >= x0 - 0.1
										&& c[0] <= x1 + 0.1
										&& c[1] >= y0 - 0.1
										&& c[1] <= y1 + 0.1
										&& point_in_poly_2d(t, orig_wx, orig_wy, qi, c[0], c[1])
									{
										covered = true;
										break;
									}
								}
							}
						}

						let mut a = base | hub_bits;
						if covered {
							a |= attr::COVERED_ROOF;
						}
						upd.push((a, wmo_area));
					}
					tile_updates.push((ti, upd));
				}
			}

			let mut adt_wmo: Vec<u32> = Vec::new();
			if let Some(ref ta) = tile_areas {
				let mut seen: BTreeSet<u32> = BTreeSet::new();
				for &raw_a in ta {
					if raw_a != 0 && named_wmo.contains_key(&raw_a) {
						seen.insert(raw_a);
					}
				}
				adt_wmo.extend(seen);
			}

			AdtResult { k, zone_256: any_zone.then_some(zone_256), tile_updates, adt_wmo }
		})
		.collect();

	// Apply per-ADT results back to mesh deterministically and build D.zone + D.areaNames.
	let mut zone_rle = BTreeMap::new();
	let mut zone_grid = FxHashMap::default();
	let mut used_wmo: BTreeSet<u32> = BTreeSet::new();

	for res in adt_results {
		if let Some(z) = res.zone_256 {
			zone_rle.insert(res.k, encode_zones(&z)?);
			zone_grid.insert(res.k, z);
		}
		for a in res.adt_wmo {
			used_wmo.insert(a);
		}
		for (ti, upd) in res.tile_updates {
			let t = &mut mesh.tiles[ti];
			for (pi, (a, wmo)) in upd.into_iter().enumerate() {
				t.polys[pi].attr = a;
				t.polys[pi].wmo_area = wmo;
				if wmo != 0 {
					used_wmo.insert(wmo);
				}
			}
		}
	}

	// Apply optional aggregate Layer A desireTier from telemetry.
	if let Some(tel) = inputs.telemetry {
		let mut by_tile: FxHashMap<u32, Vec<(u16, u8)>> = FxHashMap::default();
		for d in &tel.desire {
			let (tx, ty, raw_idx, tier) = d.parts();
			if tier > 0 {
				by_tile.entry(tile_key(tx as i32, ty as i32)).or_default().push((raw_idx, tier.min(3)));
			}
		}
		for (tk, list) in by_tile {
			if let Some(&ti) = mesh.by_key.get(&tk) {
				let t = &mut mesh.tiles[ti];
				let raw_map: FxHashMap<u16, usize> = t.polys.iter().enumerate().map(|(pi, p)| (p.raw_idx, pi)).collect();
				for (raw_idx, tier) in list {
					if let Some(&pi) = raw_map.get(&raw_idx) {
						t.polys[pi].attr = attr::with_desire(t.polys[pi].attr, tier);
					}
				}
			}
		}
	}

	let area_names: BTreeMap<u32, String> = used_wmo.into_iter().filter_map(|id| named_wmo.get(&id).map(|n| (id, n.clone()))).collect();

	let mut ov = ContinentOverlays { cx0, cy0, nx, ny, zone_rle, zone_grid, hubs, area_names, stats: OverlayStats::default() };
	recount_overlay_stats(mesh, &mut ov);
	Ok(ov)
}

/// Recompute `overlays.stats` after post-overlay polygon stripping (e.g. `strip_buried_under_city`).
pub fn recount_overlay_stats(mesh: &WrngContinent, overlays: &mut ContinentOverlays) {
	let mut stats = OverlayStats { zone_clusters: overlays.zone_rle.len(), ..Default::default() };
	for t in &mesh.tiles {
		let mut tile_has_wmo = false;
		for p in &t.polys {
			match attr::base_class(p.attr) {
				attr::NORMAL => stats.normal += 1,
				attr::ROAD => stats.road += 1,
				attr::GENTLE => stats.gentle += 1,
				attr::STEEP => stats.steep += 1,
				attr::INDOOR => stats.indoor += 1,
				attr::CITY => stats.city += 1,
				attr::WATER => stats.water += 1,
				_ => stats.normal += 1,
			}
			if p.attr & attr::HUB_ALLIANCE != 0 {
				stats.hub_alliance += 1;
			}
			if p.attr & attr::HUB_HORDE != 0 {
				stats.hub_horde += 1;
			}
			if p.attr & attr::COVERED_ROOF != 0 {
				stats.covered += 1;
			}
			if attr::desire_tier(p.attr) > 0 {
				stats.desire_tagged += 1;
			}
			if p.wmo_area != 0 {
				stats.wmo_polys += 1;
				tile_has_wmo = true;
			}
		}
		if tile_has_wmo {
			stats.wmo_tiles += 1;
		}
	}
	overlays.stats = stats;
}

/// Pure-mesh 3D `COVERED_ROOF` pass for `CITY` polygons: sets `COVERED_ROOF` iff another mesh polygon
/// in the same tile sits overhead (`z_above > cz + 2.5`) at the polygon's centroid. Useful when no
/// grid ceiling sidecar is available (or in standalone unit tests).
pub fn refresh_city_covered_from_mesh(mesh: &mut WrngContinent) {
	let orig_wx = mesh.orig_wx;
	let orig_wy = mesh.orig_wy;
	mesh.tiles.par_iter_mut().for_each(|t| {
		let bounds: Vec<(f64, f64, f64, f64, f64)> = t
			.polys
			.iter()
			.map(|p| {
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
				(sz / p.verts.len() as f64, x0, x1, y0, y1)
			})
			.collect();
		let mut covered_flags = Vec::with_capacity(t.polys.len());
		for (pi, p) in t.polys.iter().enumerate() {
			if attr::base_class(p.attr) != attr::CITY {
				covered_flags.push((p.attr & attr::COVERED_ROOF) != 0);
				continue;
			}
			let c = t.poly_centroid(orig_wx, orig_wy, pi);
			let mut has_above = false;
			for (qi, &(qz, x0, x1, y0, y1)) in bounds.iter().enumerate() {
				if qi != pi && qz > c[2] + 2.5 && c[0] >= x0 - 0.1 && c[0] <= x1 + 0.1 && c[1] >= y0 - 0.1 && c[1] <= y1 + 0.1 && point_in_poly_2d(t, orig_wx, orig_wy, qi, c[0], c[1]) {
					has_above = true;
					break;
				}
			}
			covered_flags.push(has_above);
		}
		for (p, cov) in t.polys.iter_mut().zip(covered_flags) {
			if cov {
				p.attr |= attr::COVERED_ROOF;
			} else {
				p.attr &= !attr::COVERED_ROOF;
			}
		}
	});
}
