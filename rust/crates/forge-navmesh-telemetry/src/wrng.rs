//! Streaming WRNG v1 spatial index loader + grid-70532 indoor/WMOAreaTable overlay annotator
//! + bounded local 3D mesh A* geodesic & corridor reconstructor.

use std::cmp::Ordering;
use std::collections::BinaryHeap;
use std::fs::File;
use std::io::Read;
use std::path::Path;

use flate2::read::GzDecoder;
use memmap2::Mmap;
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use smallvec::SmallVec;

pub const TILE_SIDE: f32 = 160.0 / 3.0; // 53.333333 yd
pub const CELL8_SIDE: f32 = TILE_SIDE / 8.0; // 6.666667 yd
pub const ADT_SIDE: f64 = 1600.0 / 3.0;
pub const GRID_CELL: f64 = ADT_SIDE / 256.0;

pub const AREA_BODEN: u8 = 63;
pub const AREA_WASSER: u8 = 20;
pub const AREA_HANG: u8 = 10;
pub const AREA_RUTSCH: u8 = 11;
pub const AREA_AUFZUG: u8 = 30;

pub const POLY_FLAG_INDOOR: u8 = 1 << 0;
pub const POLY_FLAG_WATER: u8 = 1 << 1;
pub const POLY_FLAG_STEEP: u8 = 1 << 2;

/// Compact 32-byte ground polygon record (Recast -> WoW coords already applied).
#[derive(Clone, Copy, Debug)]
pub struct Poly {
	pub cx: f32,
	pub cy: f32,
	pub cz: f32,
	pub vert_off: u32,
	pub nbr_off: u32,
	pub tile_idx: u32,
	pub raw_poly_idx: u16,
	pub wmo_area_id: u16,
	pub vert_cnt: u8,
	pub nbr_cnt: u8,
	pub area: u8,
	pub flags: u8,
}

impl Poly {
	#[inline]
	pub fn is_indoor(&self) -> bool {
		(self.flags & POLY_FLAG_INDOOR) != 0
	}
	#[inline]
	pub fn is_water(&self) -> bool {
		(self.flags & POLY_FLAG_WATER) != 0
	}
	#[inline]
	pub fn is_steep(&self) -> bool {
		(self.flags & POLY_FLAG_STEEP) != 0
	}
}

#[derive(Clone, Copy, Debug)]
pub struct TileMeta {
	pub tx: i16,
	pub ty: i16,
	pub poly_start: u32,
	pub poly_end: u32,
	pub sg_off_base: u32,
	/// Bit `cell8` (0..63) is set iff that 8x8 cell has vertically separated floors (|dz| > 2.5 yd).
	pub multi_floor_mask: u64,
}

#[derive(Clone, Copy, Debug)]
pub struct LiftLink {
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
}

/// Complete compact 3D navmesh spatial index for one continent.
pub struct ContinentMesh {
	pub map_id: u16,
	pub orig_wx: f32,
	pub orig_wy: f32,
	pub orig_wz: f32,
	pub tile_width: f32,
	pub tile_height: f32,
	pub tiles: Vec<TileMeta>,
	pub tile_lookup: FxHashMap<(i16, i16), u32>,
	/// WoW (wx, wy, wz) vertices referenced by kept ground polygons.
	pub verts: Vec<[f32; 3]>,
	/// Flat polygon vertex indices into `verts`.
	pub poly_verts: Vec<u32>,
	/// Kept ground polygons (`type == 0`, `area != 11`).
	pub polys: Vec<Poly>,
	/// Flat CSR neighbor global poly indices (ground-to-ground kept links).
	pub nbrs: Vec<u32>,
	/// `8x8` spatial sub-grid CSR offsets: `tiles.len() * 65` entries.
	pub sg_off: Vec<u32>,
	/// Flat CSR global polygon indices per `8x8` cell.
	pub sg_polys: Vec<u32>,
	/// WRNG curated lift endpoints (`area == 30`) for exclusion / lift verification.
	pub wrng_lifts: Vec<LiftLink>,
}

/// One candidate floor hypothesis at `(wx, wy)`.
#[derive(Clone, Copy, Debug)]
pub struct CandidatePoly {
	pub poly_idx: u32,
	pub dist_xy: f32,
	pub z: f32,
	pub indoor: bool,
	pub water: bool,
	pub steep: bool,
	pub wmo_area_id: u16,
	pub near_water: bool,
}

#[inline]
fn rd_u16(b: &[u8], o: &mut usize) -> u16 {
	let v = u16::from_le_bytes(b[*o..*o + 2].try_into().unwrap());
	*o += 2;
	v
}

#[inline]
fn rd_u32(b: &[u8], o: &mut usize) -> u32 {
	let v = u32::from_le_bytes(b[*o..*o + 4].try_into().unwrap());
	*o += 4;
	v
}

#[inline]
fn rd_i32(b: &[u8], o: &mut usize) -> i32 {
	let v = i32::from_le_bytes(b[*o..*o + 4].try_into().unwrap());
	*o += 4;
	v
}

#[inline]
fn rd_u64(b: &[u8], o: &mut usize) -> u64 {
	let v = u64::from_le_bytes(b[*o..*o + 8].try_into().unwrap());
	*o += 8;
	v
}

#[inline]
fn rd_f32(b: &[u8], o: &mut usize) -> f32 {
	let v = f32::from_le_bytes(b[*o..*o + 4].try_into().unwrap());
	*o += 4;
	v
}

/// Convert WoW `(wx, wy)` to `grid-70532` ADT `(col, row, i, j)`.
#[inline]
pub fn grid_cell_of(wx: f64, wy: f64) -> (i64, i64, i64, i64) {
	let u = (32.0 * ADT_SIDE - wy) / GRID_CELL;
	let v = (32.0 * ADT_SIDE - wx) / GRID_CELL;
	let gi = u.floor() as i64;
	let gj = v.floor() as i64;
	let col = gi.div_euclid(256);
	let row = gj.div_euclid(256);
	(col, row, gi - col * 256, gj - row * 256)
}

impl ContinentMesh {
	/// Load a WRNG v1 binary file, converting Recast `(rx, ry, rz)` -> WoW `(wx=rz, wy=rx, wz=ry)`,
	/// dropping `type == 1` off-mesh polys and `area == 11` (`BEREICH_RUTSCH`), building CSR
	/// adjacency and `8x8` per-tile spatial grids.
	pub fn load_wrng(map_id: u16, path: &Path) -> Result<Self, String> {
		let file = File::open(path).map_err(|e| format!("open {}: {e}", path.display()))?;
		let mmap = unsafe { Mmap::map(&file).map_err(|e| format!("mmap {}: {e}", path.display()))? };
		let data: &[u8] = &mmap;
		if data.len() < 48 || &data[0..4] != b"WRNG" {
			return Err(format!("{}: bad WRNG magic", path.display()));
		}
		let mut cur = 4usize;
		let version = rd_u32(data, &mut cur);
		if version != 1 {
			return Err(format!("{}: unsupported WRNG version {version}", path.display()));
		}
		let tile_count = rd_u32(data, &mut cur) as usize;
		let poly_bits = rd_u32(data, &mut cur);
		let tile_bits = rd_u32(data, &mut cur);
		let _salt_bits = rd_u32(data, &mut cur);
		let orig_rx = rd_f32(data, &mut cur);
		let orig_ry = rd_f32(data, &mut cur);
		let orig_rz = rd_f32(data, &mut cur);
		let tile_width = rd_f32(data, &mut cur);
		let tile_height = rd_f32(data, &mut cur);

		let orig_wx = orig_rz;
		let orig_wy = orig_rx;
		let orig_wz = orig_ry;

		let poly_mask: u64 = (1u64 << poly_bits) - 1;
		let tile_mask: u64 = (1u64 << tile_bits) - 1;

		let mut tiles: Vec<TileMeta> = Vec::with_capacity(tile_count);
		let mut tile_lookup: FxHashMap<(i16, i16), u32> = FxHashMap::with_capacity_and_hasher(tile_count, Default::default());
		let mut verts: Vec<[f32; 3]> = Vec::with_capacity(tile_count * 120);
		let mut poly_verts: Vec<u32> = Vec::with_capacity(tile_count * 260);
		let mut polys: Vec<Poly> = Vec::with_capacity(tile_count * 70);
		let mut wrng_lifts: Vec<LiftLink> = Vec::new();

		// Map Detour tile index -> (poly_map_base, off_mesh_base) so we can resolve links in O(1).
		let mut detour_tile_to_dense: FxHashMap<u32, u32> = FxHashMap::with_capacity_and_hasher(tile_count, Default::default());
		// For each dense tile: raw_poly_idx -> global_poly_idx (u32::MAX if dropped).
		let mut raw_to_global_offsets: Vec<u32> = Vec::with_capacity(tile_count + 1);
		let mut raw_to_global: Vec<u32> = Vec::with_capacity(tile_count * 100);
		raw_to_global_offsets.push(0);

		// Transient raw ground links: (src_global_poly, target_detour_tile_idx, target_raw_poly_idx)
		let mut raw_links: Vec<(u32, u32, u16)> = Vec::with_capacity(tile_count * 220);

		// Scratch per-tile vertex remap (local tile vert -> global vert index, u32::MAX if unused).
		let mut v_remap: Vec<u32> = Vec::new();
		let mut lift_poly_set: FxHashSet<u16> = FxHashSet::default();

		for ti in 0..tile_count {
			let base_ref = rd_u64(data, &mut cur);
			let tx = rd_i32(data, &mut cur);
			let ty = rd_i32(data, &mut cur);
			let _layer = rd_i32(data, &mut cur);
			cur += 12 + 12 + 4; // bmin[3], bmax[3], walkableClimb
			let nv = rd_u32(data, &mut cur) as usize;
			let np = rd_u32(data, &mut cur) as usize;
			let ndv = rd_u32(data, &mut cur) as usize;
			let ndt = rd_u32(data, &mut cur) as usize;
			let noff = rd_u32(data, &mut cur) as usize;
			let off_base = rd_u32(data, &mut cur) as usize;

			let detour_tile_idx = ((base_ref >> poly_bits) & tile_mask) as u32;
			let dense_ti = tiles.len() as u32;
			detour_tile_to_dense.insert(detour_tile_idx, dense_ti);

			let verts_start = cur;
			cur += nv * 12;

			v_remap.clear();
			v_remap.resize(nv, u32::MAX);
			lift_poly_set.clear();

			let poly_start = polys.len() as u32;
			let r2g_base = raw_to_global.len();
			raw_to_global.resize(r2g_base + off_base, u32::MAX);

			for pi in 0..np {
				let mut pv = [0u16; 6];
				for slot in &mut pv {
					*slot = rd_u16(data, &mut cur);
				}
				let _flags = rd_u16(data, &mut cur);
				let vcnt = data[cur];
				let area = data[cur + 1];
				let ptype = data[cur + 2];
				cur += 3;
				let lcnt = rd_u16(data, &mut cur) as usize;
				let links_start = cur;
				cur += lcnt * 12;

				if ptype == 1 {
					if area == AREA_AUFZUG {
						lift_poly_set.insert(pi as u16);
					}
					continue;
				}
				if pi >= off_base || area == AREA_RUTSCH || vcnt < 3 || vcnt > 6 {
					continue;
				}

				let global_pi = polys.len() as u32;
				raw_to_global[r2g_base + pi] = global_pi;

				let vert_off = poly_verts.len() as u32;
				let mut sum_x = 0.0f32;
				let mut sum_y = 0.0f32;
				let mut sum_z = 0.0f32;
				for k in 0..(vcnt as usize) {
					let lv = pv[k] as usize;
					let gv = if v_remap[lv] != u32::MAX {
						v_remap[lv]
					} else {
						let vo = verts_start + lv * 12;
						let rx = f32::from_le_bytes(data[vo..vo + 4].try_into().unwrap());
						let ry = f32::from_le_bytes(data[vo + 4..vo + 8].try_into().unwrap());
						let rz = f32::from_le_bytes(data[vo + 8..vo + 12].try_into().unwrap());
						let wx = rz;
						let wy = rx;
						let wz = ry;
						let idx = verts.len() as u32;
						verts.push([wx, wy, wz]);
						v_remap[lv] = idx;
						idx
					};
					let vpos = verts[gv as usize];
					sum_x += vpos[0];
					sum_y += vpos[1];
					sum_z += vpos[2];
					poly_verts.push(gv);
				}
				let inv = 1.0 / (vcnt as f32);
				let mut pflags = 0u8;
				if area == AREA_WASSER {
					pflags |= POLY_FLAG_WATER;
				}
				if area == AREA_HANG {
					pflags |= POLY_FLAG_STEEP;
				}

				polys.push(Poly {
					cx: sum_x * inv,
					cy: sum_y * inv,
					cz: sum_z * inv,
					vert_off,
					nbr_off: 0,
					tile_idx: dense_ti,
					raw_poly_idx: pi as u16,
					wmo_area_id: 0,
					vert_cnt: vcnt,
					nbr_cnt: 0,
					area,
					flags: pflags,
				});

				// Record ground-to-ground links (`side == 0xff` or cardinal `0,2,4,6`).
				for li in 0..lcnt {
					let lo = links_start + li * 12;
					let tref = u64::from_le_bytes(data[lo..lo + 8].try_into().unwrap());
					let side = data[lo + 9];
					if side == 0xff || side == 0 || side == 2 || side == 4 || side == 6 {
						let t_tile = ((tref >> poly_bits) & tile_mask) as u32;
						let t_poly = (tref & poly_mask) as u16;
						raw_links.push((global_pi, t_tile, t_poly));
					}
				}
			}

			// Skip detail meshes, detail verts, detail tris.
			cur += off_base * 10;
			cur += ndv * 12;
			cur += ndt * 4;

			// Read off-mesh connections only to capture the 18 curated lifts (`area == 30`).
			if !lift_poly_set.is_empty() {
				for _ in 0..noff {
					let srx = rd_f32(data, &mut cur);
					let sry = rd_f32(data, &mut cur);
					let srz = rd_f32(data, &mut cur);
					let erx = rd_f32(data, &mut cur);
					let ery = rd_f32(data, &mut cur);
					let erz = rd_f32(data, &mut cur);
					let _rad = rd_f32(data, &mut cur);
					let poly = rd_u16(data, &mut cur);
					cur += 6; // flags(1), side(1), userId(4)
					if lift_poly_set.contains(&poly) {
						wrng_lifts.push(LiftLink { sx: srz, sy: srx, sz: sry, ex: erz, ey: erx, ez: ery });
					}
				}
			} else {
				cur += noff * 36;
			}

			// Skip BV tree (`bvQuantFactor: f32`, `bvNodeCount: u32`, `16 * bvNodeCount`).
			cur += 4;
			let nbv = rd_u32(data, &mut cur) as usize;
			cur += nbv * 16;

			let poly_end = polys.len() as u32;
			tiles.push(TileMeta { tx: tx as i16, ty: ty as i16, poly_start, poly_end, sg_off_base: (ti * 65) as u32, multi_floor_mask: 0 });
			tile_lookup.insert((tx as i16, ty as i16), dense_ti);
			raw_to_global_offsets.push(raw_to_global.len() as u32);
		}

		if cur + 4 != data.len() || &data[cur..cur + 4] != b"ENDE" {
			return Err(format!("{}: missing ENDE footer (at {cur}, len {})", path.display(), data.len()));
		}
		drop(mmap);

		// Resolve ground links into compact CSR adjacency (`nbrs`).
		let n_polys = polys.len();
		let mut deg: Vec<u16> = vec![0; n_polys];
		let mut resolved: Vec<(u32, u32)> = Vec::with_capacity(raw_links.len());
		for (src, t_tile, t_poly) in raw_links {
			if let Some(&dst_dense_ti) = detour_tile_to_dense.get(&t_tile) {
				let r_start = raw_to_global_offsets[dst_dense_ti as usize] as usize;
				let r_end = raw_to_global_offsets[dst_dense_ti as usize + 1] as usize;
				let idx = r_start + t_poly as usize;
				if idx < r_end {
					let dst = raw_to_global[idx];
					if dst != u32::MAX && dst != src {
						deg[src as usize] = deg[src as usize].saturating_add(1);
						resolved.push((src, dst));
					}
				}
			}
		}
		drop(detour_tile_to_dense);
		drop(raw_to_global);
		drop(raw_to_global_offsets);

		let mut nbr_cursor: Vec<u32> = Vec::with_capacity(n_polys);
		let mut total_nbrs = 0u32;
		for (i, &d) in deg.iter().enumerate() {
			polys[i].nbr_off = total_nbrs;
			nbr_cursor.push(total_nbrs);
			total_nbrs += d as u32;
		}
		let mut nbrs: Vec<u32> = vec![0; total_nbrs as usize];
		for (src, dst) in resolved {
			let slot = &mut nbr_cursor[src as usize];
			let pos = *slot as usize;
			if pos < (polys[src as usize].nbr_off as usize + deg[src as usize] as usize) {
				nbrs[pos] = dst;
				*slot += 1;
			}
		}
		drop(nbr_cursor);

		// Deduplicate per-polygon neighbor lists in place and store final `nbr_cnt`.
		for i in 0..n_polys {
			let start = polys[i].nbr_off as usize;
			let len = deg[i] as usize;
			if len > 1 {
				let slice = &mut nbrs[start..start + len];
				slice.sort_unstable();
				let mut w = 1usize;
				for r in 1..len {
					if slice[r] != slice[w - 1] {
						slice[w] = slice[r];
						w += 1;
					}
				}
				polys[i].nbr_cnt = w.min(255) as u8;
			} else {
				polys[i].nbr_cnt = len as u8;
			}
		}
		drop(deg);

		// Build `8x8` CSR spatial sub-grids per tile + `multi_floor_mask`.
		let mut sg_off: Vec<u32> = Vec::with_capacity(tiles.len() * 65);
		let mut sg_polys: Vec<u32> = Vec::with_capacity(n_polys * 2);
		let mut buckets: [Vec<u32>; 64] = std::array::from_fn(|_| Vec::new());

		for tile in &mut tiles {
			for b in &mut buckets {
				b.clear();
			}
			let tile_wy0 = orig_wy + tile.tx as f32 * tile_width;
			let tile_wx0 = orig_wx + tile.ty as f32 * tile_height;
			let cell_wy = tile_width / 8.0;
			let cell_wx = tile_height / 8.0;

			for pi in tile.poly_start..tile.poly_end {
				let p = &polys[pi as usize];
				let vo = p.vert_off as usize;
				let vc = p.vert_cnt as usize;
				let mut min_x = f32::INFINITY;
				let mut max_x = f32::NEG_INFINITY;
				let mut min_y = f32::INFINITY;
				let mut max_y = f32::NEG_INFINITY;
				for k in 0..vc {
					let v = verts[poly_verts[vo + k] as usize];
					min_x = min_x.min(v[0]);
					max_x = max_x.max(v[0]);
					min_y = min_y.min(v[1]);
					max_y = max_y.max(v[1]);
				}
				let gx0 = ((min_y - tile_wy0) / cell_wy).floor().clamp(0.0, 7.0) as usize;
				let gx1 = ((max_y - tile_wy0) / cell_wy).floor().clamp(0.0, 7.0) as usize;
				let gy0 = ((min_x - tile_wx0) / cell_wx).floor().clamp(0.0, 7.0) as usize;
				let gy1 = ((max_x - tile_wx0) / cell_wx).floor().clamp(0.0, 7.0) as usize;
				for gx in gx0..=gx1 {
					for gy in gy0..=gy1 {
						buckets[gx * 8 + gy].push(pi);
					}
				}
			}

			tile.sg_off_base = sg_off.len() as u32;
			let mut mf_mask = 0u64;
			for (c8, b) in buckets.iter_mut().enumerate() {
				sg_off.push(sg_polys.len() as u32);
				if b.len() > 1 {
					b.sort_unstable_by(|&a, &c| polys[a as usize].cz.total_cmp(&polys[c as usize].cz));
					let z_min = polys[b[0] as usize].cz;
					let z_max = polys[*b.last().unwrap() as usize].cz;
					if z_max - z_min > 2.5 {
						mf_mask |= 1u64 << c8;
					}
				}
				sg_polys.extend_from_slice(b);
			}
			sg_off.push(sg_polys.len() as u32);
			tile.multi_floor_mask = mf_mask;
		}

		verts.shrink_to_fit();
		poly_verts.shrink_to_fit();
		polys.shrink_to_fit();
		nbrs.shrink_to_fit();
		sg_off.shrink_to_fit();
		sg_polys.shrink_to_fit();

		Ok(Self { map_id, orig_wx, orig_wy, orig_wz, tile_width, tile_height, tiles, tile_lookup, verts, poly_verts, polys, nbrs, sg_off, sg_polys, wrng_lifts })
	}

	/// Annotate kept ground polygons with `POLY_FLAG_INDOOR` and named `WMOAreaTable` IDs
	/// by streaming `grid-70532/tiles/<map>/<col>_<row>.{nav,area}.gz` in parallel.
	pub fn annotate_from_grid(&mut self, grid_dir: &Path, named_wmo_areas: &FxHashSet<u16>) -> (usize, usize) {
		let tiles_dir = grid_dir.join("tiles").join(self.map_id.to_string());
		if !tiles_dir.is_dir() {
			return (0, 0);
		}

		// Group polygon indices by ADT `(col, row)`.
		let mut by_adt: FxHashMap<(i64, i64), Vec<u32>> = FxHashMap::default();
		for (pi, p) in self.polys.iter().enumerate() {
			let (col, row, _, _) = grid_cell_of(p.cx as f64, p.cy as f64);
			by_adt.entry((col, row)).or_default().push(pi as u32);
		}

		let work: Vec<((i64, i64), Vec<u32>)> = by_adt.into_iter().collect();
		let polys_ref = &self.polys;

		let updates: Vec<Vec<(u32, bool, u16)>> = work
			.par_iter()
			.filter_map(|&((col, row), ref pids)| {
				let nav_path = tiles_dir.join(format!("{col}_{row}.nav.gz"));
				if !nav_path.is_file() {
					return None;
				}
				let nav_gz = std::fs::read(&nav_path).ok()?;
				let nav_raw = gunzip_bytes(&nav_gz).ok()?;
				let grid_tile = decode_grid_tile_light(&nav_raw)?;

				let area_path = tiles_dir.join(format!("{col}_{row}.area.gz"));
				let areas: Option<Vec<u32>> = if area_path.is_file() {
					std::fs::read(&area_path)
						.ok()
						.and_then(|gz| gunzip_bytes(&gz).ok())
						.filter(|raw| raw.len() == grid_tile.n * 4)
						.map(|raw| raw.chunks_exact(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect())
				} else {
					None
				};

				let mut out = Vec::new();
				for &pi in pids {
					let p = &polys_ref[pi as usize];
					let (_, _, i, j) = grid_cell_of(p.cx as f64, p.cy as f64);
					let mut best_e: Option<usize> = None;
					let mut best_dz = 3.5f32;
					// Check exact cell + 4-neighbors if needed.
					for &(di, dj) in &[(0i64, 0i64), (1, 0), (-1, 0), (0, 1), (0, -1)] {
						let ii = i + di;
						let jj = j + dj;
						if !(0..256).contains(&ii) || !(0..256).contains(&jj) {
							continue;
						}
						let k = (jj as usize) * 256 + (ii as usize);
						let s = grid_tile.first[k] as usize;
						let e_end = grid_tile.first[k + 1] as usize;
						for e in s..e_end {
							let dz = (grid_tile.z[e] - p.cz).abs();
							if dz < best_dz {
								best_dz = dz;
								best_e = Some(e);
							}
						}
						if best_e.is_some() && di == 0 && dj == 0 && best_dz <= 1.5 {
							break;
						}
					}
					if let Some(e) = best_e {
						let indoor = (grid_tile.flags[e] & 8) != 0;
						let wmo = areas.as_ref().and_then(|a| u16::try_from(a[e]).ok()).filter(|id| *id != 0 && named_wmo_areas.contains(id)).unwrap_or(0);
						if indoor || wmo != 0 {
							out.push((pi, indoor, wmo));
						}
					}
				}
				Some(out)
			})
			.collect();

		let mut indoor_cnt = 0usize;
		let mut area_cnt = 0usize;
		for chunk in updates {
			for (pi, indoor, wmo) in chunk {
				let p = &mut self.polys[pi as usize];
				if indoor {
					p.flags |= POLY_FLAG_INDOOR;
					indoor_cnt += 1;
				}
				if wmo != 0 {
					p.wmo_area_id = wmo;
					area_cnt += 1;
				}
			}
		}
		(indoor_cnt, area_cnt)
	}

	#[inline]
	pub fn tile_of_world(&self, wx: f32, wy: f32) -> (i16, i16) {
		let tx = ((wy - self.orig_wy) / self.tile_width).floor() as i16;
		let ty = ((wx - self.orig_wx) / self.tile_height).floor() as i16;
		(tx, ty)
	}

	#[inline]
	pub fn cell8_of_world(&self, tx: i16, ty: i16, wx: f32, wy: f32) -> u8 {
		let tile_wy0 = self.orig_wy + tx as f32 * self.tile_width;
		let tile_wx0 = self.orig_wx + ty as f32 * self.tile_height;
		let gx8 = ((wy - tile_wy0) / (self.tile_width / 8.0)).floor().clamp(0.0, 7.0) as u8;
		let gy8 = ((wx - tile_wx0) / (self.tile_height / 8.0)).floor().clamp(0.0, 7.0) as u8;
		gx8 * 8 + gy8
	}

	#[inline]
	pub fn poly_neighbors(&self, poly_idx: u32) -> &[u32] {
		let p = &self.polys[poly_idx as usize];
		let s = p.nbr_off as usize;
		&self.nbrs[s..s + p.nbr_cnt as usize]
	}

	#[inline]
	pub fn is_multi_floor_at(&self, wx: f32, wy: f32) -> bool {
		let (tx, ty) = self.tile_of_world(wx, wy);
		if let Some(&ti) = self.tile_lookup.get(&(tx, ty)) {
			let c8 = self.cell8_of_world(tx, ty, wx, wy);
			((self.tiles[ti as usize].multi_floor_mask >> c8) & 1) != 0
		} else {
			false
		}
	}

	/// Exact 2D distance from `(wx, wy)` to convex polygon `poly_idx` + interpolated 3D Z.
	pub fn poly_dist_and_z(&self, poly_idx: u32, wx: f32, wy: f32) -> (f32, f32) {
		let p = &self.polys[poly_idx as usize];
		let vo = p.vert_off as usize;
		let vc = p.vert_cnt as usize;

		let mut pts = [[0.0f32; 3]; 6];
		for k in 0..vc {
			pts[k] = self.verts[self.poly_verts[vo + k] as usize];
		}

		// Check winding-agnostic point-in-convex-polygon in WoW (wx, wy).
		let mut has_pos = false;
		let mut has_neg = false;
		for k in 0..vc {
			let a = pts[k];
			let b = pts[(k + 1) % vc];
			let cross = (b[0] - a[0]) * (wy - a[1]) - (b[1] - a[1]) * (wx - a[0]);
			if cross > 1e-4 {
				has_pos = true;
			} else if cross < -1e-4 {
				has_neg = true;
			}
		}
		let inside = !(has_pos && has_neg);

		if inside {
			// Interpolate exact Z via triangle fan `(v0, vk, vk+1)`.
			let a = pts[0];
			let mut best_err = f32::INFINITY;
			let mut best_z = p.cz;
			for k in 1..(vc - 1) {
				let b = pts[k];
				let c = pts[k + 1];
				let v0x = c[0] - a[0];
				let v0y = c[1] - a[1];
				let v1x = b[0] - a[0];
				let v1y = b[1] - a[1];
				let v2x = wx - a[0];
				let v2y = wy - a[1];
				let mut denom = v0x * v1y - v0y * v1x;
				if denom.abs() < 1e-9 {
					continue;
				}
				let mut u = v1y * v2x - v1x * v2y;
				let mut v = v0x * v2y - v0y * v2x;
				if denom < 0.0 {
					denom = -denom;
					u = -u;
					v = -v;
				}
				let un = u / denom;
				let vn = v / denom;
				if un >= -1e-3 && vn >= -1e-3 && un + vn <= 1.0 + 1e-3 {
					let z = a[2] + (c[2] - a[2]) * un + (b[2] - a[2]) * vn;
					return (0.0, z);
				}
				let err = (-un).max(0.0) + (-vn).max(0.0) + (un + vn - 1.0).max(0.0);
				if err < best_err {
					best_err = err;
					let cu = un.clamp(0.0, 1.0);
					let cv = vn.clamp(0.0, 1.0 - cu);
					best_z = a[2] + (c[2] - a[2]) * cu + (b[2] - a[2]) * cv;
				}
			}
			return (0.0, best_z);
		}

		// Outside: closest point on boundary edges.
		let mut best_d2 = f32::INFINITY;
		let mut best_z = p.cz;
		for k in 0..vc {
			let a = pts[k];
			let b = pts[(k + 1) % vc];
			let ex = b[0] - a[0];
			let ey = b[1] - a[1];
			let len2 = ex * ex + ey * ey;
			let t = if len2 > 1e-12 { (((wx - a[0]) * ex + (wy - a[1]) * ey) / len2).clamp(0.0, 1.0) } else { 0.0 };
			let px = a[0] + ex * t;
			let py = a[1] + ey * t;
			let dx = wx - px;
			let dy = wy - py;
			let d2 = dx * dx + dy * dy;
			if d2 < best_d2 {
				best_d2 = d2;
				best_z = a[2] + (b[2] - a[2]) * t;
			}
		}
		(best_d2.sqrt(), best_z)
	}

	/// Query candidate vertical floor hypotheses within `R_snap = 3.5 yd` (expanding to `7.0 yd` if 0 hits).
	/// Collapses same-floor hits (`|dz| <= 1.8 yd` of same water/dry kind) to nearest polygon.
	pub fn query_candidates(&self, wx: f32, wy: f32, out: &mut SmallVec<[CandidatePoly; 8]>) {
		out.clear();
		let mut raw: SmallVec<[CandidatePoly; 24]> = SmallVec::new();
		self.collect_within_radius(wx, wy, 3.5, &mut raw);
		if raw.is_empty() {
			self.collect_within_radius(wx, wy, 7.0, &mut raw);
		}
		if raw.is_empty() {
			return;
		}

		// Track if any water polygon is within 2.5 yd (for swimming edge grace penalty).
		let any_water_near = raw.iter().any(|c| c.water && c.dist_xy <= 2.5);

		// Sort by `(dist_xy, prefer BODEN over HANG over WASSER)` so greedy vertical clustering picks best rep.
		raw.sort_unstable_by(|a, b| a.dist_xy.total_cmp(&b.dist_xy).then_with(|| a.water.cmp(&b.water)).then_with(|| a.steep.cmp(&b.steep)));

		for mut c in raw {
			if any_water_near && !c.water {
				c.near_water = true;
			}
			// Merge into existing floor hypothesis if within `|dz| <= 1.8 yd` AND same dry/water kind.
			let mut merged = false;
			for existing in out.iter_mut() {
				if existing.water == c.water && (existing.z - c.z).abs() <= 1.8 {
					// Propagate indoor / wmo_area if exact same floor and existing lacked it.
					if !existing.indoor && c.indoor && c.dist_xy <= existing.dist_xy + 1.0 {
						existing.indoor = true;
					}
					if existing.wmo_area_id == 0 && c.wmo_area_id != 0 && c.dist_xy <= existing.dist_xy + 1.0 {
						existing.wmo_area_id = c.wmo_area_id;
					}
					merged = true;
					break;
				}
			}
			if !merged && out.len() < 8 {
				out.push(c);
			}
		}
	}

	fn collect_within_radius(&self, wx: f32, wy: f32, r: f32, raw: &mut SmallVec<[CandidatePoly; 24]>) {
		let cell_wy = self.tile_width / 8.0;
		let cell_wx = self.tile_height / 8.0;
		let tx0 = ((wy - r - self.orig_wy) / self.tile_width).floor() as i16;
		let tx1 = ((wy + r - self.orig_wy) / self.tile_width).floor() as i16;
		let ty0 = ((wx - r - self.orig_wx) / self.tile_height).floor() as i16;
		let ty1 = ((wx + r - self.orig_wx) / self.tile_height).floor() as i16;

		let mut seen: SmallVec<[u32; 32]> = SmallVec::new();
		for tx in tx0..=tx1 {
			let tile_wy0 = self.orig_wy + tx as f32 * self.tile_width;
			let gx0 = ((wy - r - tile_wy0) / cell_wy).floor().clamp(0.0, 7.0) as usize;
			let gx1 = ((wy + r - tile_wy0) / cell_wy).floor().clamp(0.0, 7.0) as usize;
			for ty in ty0..=ty1 {
				let Some(&ti) = self.tile_lookup.get(&(tx, ty)) else {
					continue;
				};
				let tile = &self.tiles[ti as usize];
				let tile_wx0 = self.orig_wx + ty as f32 * self.tile_height;
				let gy0 = ((wx - r - tile_wx0) / cell_wx).floor().clamp(0.0, 7.0) as usize;
				let gy1 = ((wx + r - tile_wx0) / cell_wx).floor().clamp(0.0, 7.0) as usize;
				let base = tile.sg_off_base as usize;

				for gx in gx0..=gx1 {
					for gy in gy0..=gy1 {
						let c8 = gx * 8 + gy;
						let s = self.sg_off[base + c8] as usize;
						let e = self.sg_off[base + c8 + 1] as usize;
						for &pi in &self.sg_polys[s..e] {
							if seen.contains(&pi) {
								continue;
							}
							seen.push(pi);
							let (dist_xy, z) = self.poly_dist_and_z(pi, wx, wy);
							if dist_xy <= r {
								let p = &self.polys[pi as usize];
								let near_water = if !p.is_water() && dist_xy <= 2.5 { self.poly_neighbors(pi).iter().any(|&nb| self.polys[nb as usize].is_water()) } else { false };
								raw.push(CandidatePoly { poly_idx: pi, dist_xy, z, indoor: p.is_indoor(), water: p.is_water(), steep: p.is_steep(), wmo_area_id: p.wmo_area_id, near_water });
							}
						}
					}
				}
			}
		}
	}

	/// Snap a 3D world point `(wx, wy, wz)` to the nearest polygon within `r_xy` and `r_z`.
	pub fn snap_3d(&self, wx: f32, wy: f32, wz: f32, r_xy: f32, r_z: f32) -> Option<u32> {
		let mut raw: SmallVec<[CandidatePoly; 24]> = SmallVec::new();
		self.collect_within_radius(wx, wy, r_xy, &mut raw);
		let mut best: Option<(u32, f32)> = None;
		for c in raw {
			let dz = (c.z - wz).abs();
			if dz <= r_z {
				let score = c.dist_xy * c.dist_xy + dz * dz * 2.0;
				if best.is_none_or(|b| score < b.1) {
					best = Some((c.poly_idx, score));
				}
			}
		}
		best.map(|b| b.0)
	}

	/// Project `(wx, wy)` to the closest point strictly inside convex polygon `poly_idx` and return `(px, py, pz)`.
	pub fn poly_closest_point_inside(&self, poly_idx: u32, wx: f32, wy: f32) -> (f32, f32, f32) {
		let p = &self.polys[poly_idx as usize];
		let vo = p.vert_off as usize;
		let vc = p.vert_cnt as usize;

		let mut pts = [[0.0f32; 3]; 6];
		for k in 0..vc {
			pts[k] = self.verts[self.poly_verts[vo + k] as usize];
		}

		let (dist_xy, z_interp) = self.poly_dist_and_z(poly_idx, wx, wy);
		if dist_xy <= 1e-4 {
			// Already inside (or on boundary): nudge slightly toward centroid so downstream point-in-poly is strict.
			let dc = (p.cx - wx).hypot(p.cy - wy);
			let f = if dc > 1e-4 { (0.08 / dc).min(0.15) } else { 0.0 };
			let px = wx + (p.cx - wx) * f;
			let py = wy + (p.cy - wy) * f;
			let (_, pz) = self.poly_dist_and_z(poly_idx, px, py);
			return (px, py, if f > 0.0 { pz } else { z_interp });
		}

		// Outside: closest point on boundary edges, then nudge inward toward polygon centroid.
		let mut best_d2 = f32::INFINITY;
		let mut bx = p.cx;
		let mut by = p.cy;
		let mut bz = p.cz;
		for k in 0..vc {
			let a = pts[k];
			let b = pts[(k + 1) % vc];
			let ex = b[0] - a[0];
			let ey = b[1] - a[1];
			let len2 = ex * ex + ey * ey;
			let t = if len2 > 1e-12 { (((wx - a[0]) * ex + (wy - a[1]) * ey) / len2).clamp(0.0, 1.0) } else { 0.0 };
			let px = a[0] + ex * t;
			let py = a[1] + ey * t;
			let d2 = (wx - px) * (wx - px) + (wy - py) * (wy - py);
			if d2 < best_d2 {
				best_d2 = d2;
				bx = px;
				by = py;
				bz = a[2] + (b[2] - a[2]) * t;
			}
		}
		let dc = (p.cx - bx).hypot(p.cy - by);
		let f = if dc > 1e-4 { (0.25 / dc).min(0.20) } else { 0.0 };
		let px = bx + (p.cx - bx) * f;
		let py = by + (p.cy - by) * f;
		let pz = bz + (p.cz - bz) * f;
		(px, py, pz)
	}

	/// Snap `(wx, wy, wz)` to the closest polygon within `(r_xy, r_z)` matching optional `req_area`,
	/// preferring lip/containing polygons and returning `(poly_idx, px, py, pz)` strictly inside that polygon.
	pub fn snap_3d_lip(&self, wx: f32, wy: f32, wz: f32, r_xy: f32, r_z: f32, req_area: Option<u8>) -> Option<(u32, f32, f32, f32)> {
		let mut raw: SmallVec<[CandidatePoly; 24]> = SmallVec::new();
		self.collect_within_radius(wx, wy, r_xy, &mut raw);
		let mut best: Option<(u32, f32)> = None;
		for c in raw {
			let p = &self.polys[c.poly_idx as usize];
			if let Some(area) = req_area {
				if p.area != area {
					continue;
				}
			}
			let dz = (c.z - wz).abs();
			if dz > r_z {
				continue;
			}
			// Prefer polygons containing the point or right at the lip with close Z.
			let score = c.dist_xy * c.dist_xy + dz * dz * 2.0;
			if best.is_none_or(|b| score < b.1) {
				best = Some((c.poly_idx, score));
			}
		}
		let (pi, _) = best?;
		let (px, py, pz) = self.poly_closest_point_inside(pi, wx, wy);
		let p = &self.polys[pi as usize];
		// Keep emitted Z within 3.5 yd of polygon centroid Z so downstream centroid-Z snap always matches.
		let pz_clamped = pz.clamp(p.cz - 3.5, p.cz + 3.5);
		Some((pi, px, py, pz_clamped))
	}

	/// Check if removing polygon `blocked` still leaves an alternate 3D mesh path between its
	/// neighbors within `<= max_mult * direct_dist` (for Layer B2 reachability preservation!).
	pub fn preserves_reachability_without(&self, blocked: u32, max_mult: f32, scratch: &mut LocalAStarScratch) -> bool {
		let nbrs: SmallVec<[u32; 16]> = self.poly_neighbors(blocked).iter().copied().collect();
		if nbrs.len() <= 1 {
			return true;
		}
		let anchor = nbrs[0];
		let pa = &self.polys[anchor as usize];
		for &other in &nbrs[1..] {
			let pb = &self.polys[other as usize];
			let direct = dist3d(pa.cx, pa.cy, pa.cz, pb.cx, pb.cy, pb.cz).max(4.0);
			let l_max = (direct * max_mult).max(20.0);
			if scratch.geodesic_excluding(self, anchor, other, l_max, 256, blocked).is_none() {
				return false;
			}
		}
		true
	}
}

#[inline]
pub fn dist3d(x1: f32, y1: f32, z1: f32, x2: f32, y2: f32, z2: f32) -> f32 {
	let dx = x2 - x1;
	let dy = y2 - y1;
	let dz = z2 - z1;
	(dx * dx + dy * dy + dz * dz).sqrt()
}

#[derive(Clone, Copy)]
struct HeapItem {
	f: f32,
	g: f32,
	node: u32,
}

impl PartialEq for HeapItem {
	fn eq(&self, other: &Self) -> bool {
		self.f.to_bits() == other.f.to_bits()
	}
}
impl Eq for HeapItem {}
impl PartialOrd for HeapItem {
	fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
		Some(self.cmp(other))
	}
}
impl Ord for HeapItem {
	fn cmp(&self, other: &Self) -> Ordering {
		other.f.total_cmp(&self.f) // min-heap on `f`
	}
}

/// Reusable thread-local scratch + small distance cache for bounded 3D polygon A*.
pub struct LocalAStarScratch {
	heap: BinaryHeap<HeapItem>,
	best_g: FxHashMap<u32, (f32, u32)>,
	/// Cache of `(continent_tag, src, dst, l_max_bucket) -> Option<f32>`.
	dist_cache: FxHashMap<(u64, u32, u32), Option<f32>>,
}

impl Default for LocalAStarScratch {
	fn default() -> Self {
		Self::new()
	}
}

impl LocalAStarScratch {
	pub fn new() -> Self {
		Self { heap: BinaryHeap::with_capacity(256), best_g: FxHashMap::with_capacity_and_hasher(256, Default::default()), dist_cache: FxHashMap::with_capacity_and_hasher(16384, Default::default()) }
	}

	pub fn clear_cache(&mut self) {
		self.dist_cache.clear();
	}

	/// Bounded 3D mesh geodesic distance `d_mesh(src, dst) <= l_max` (cached).
	pub fn geodesic_cached(&mut self, mesh: &ContinentMesh, src: u32, dst: u32, l_max: f32, max_expansions: usize) -> Option<f32> {
		if src == dst {
			return Some(0.0);
		}
		let ps = &mesh.polys[src as usize];
		let pd = &mesh.polys[dst as usize];
		let h0 = dist3d(ps.cx, ps.cy, ps.cz, pd.cx, pd.cy, pd.cz);
		// Fast 1-hop check BEFORE `l_max` cutoff: adjacent large polygons sharing an edge are
		// always directly connected even when their centroids are far apart!
		if mesh.poly_neighbors(src).contains(&dst) {
			return Some(h0);
		}
		if h0 > l_max {
			return None;
		}
		let bucket = (l_max / 10.0).ceil() as u64;
		let cache_key = (((mesh.map_id as u64) << 16) | bucket, src, dst);
		if let Some(&hit) = self.dist_cache.get(&cache_key) {
			return hit;
		}
		let res = self.geodesic_impl(mesh, src, dst, l_max, max_expansions, u32::MAX, None);
		if self.dist_cache.len() >= 131072 {
			self.dist_cache.clear();
		}
		self.dist_cache.insert(cache_key, res);
		res
	}

	/// Bounded 3D mesh geodesic + reconstructed polygon path (inclusive of `src` and `dst`).
	pub fn geodesic_with_path(&mut self, mesh: &ContinentMesh, src: u32, dst: u32, l_max: f32, max_expansions: usize, path_out: &mut Vec<u32>) -> Option<f32> {
		path_out.clear();
		if src == dst {
			path_out.push(src);
			return Some(0.0);
		}
		let ps = &mesh.polys[src as usize];
		let pd = &mesh.polys[dst as usize];
		let h0 = dist3d(ps.cx, ps.cy, ps.cz, pd.cx, pd.cy, pd.cz);
		if mesh.poly_neighbors(src).contains(&dst) {
			path_out.push(src);
			path_out.push(dst);
			return Some(h0);
		}
		if h0 > l_max {
			return None;
		}
		self.geodesic_impl(mesh, src, dst, l_max, max_expansions, u32::MAX, Some(path_out))
	}

	/// Bounded 3D mesh geodesic avoiding one blocked polygon.
	pub fn geodesic_excluding(&mut self, mesh: &ContinentMesh, src: u32, dst: u32, l_max: f32, max_expansions: usize, blocked: u32) -> Option<f32> {
		if src == blocked || dst == blocked {
			return None;
		}
		if src == dst {
			return Some(0.0);
		}
		self.geodesic_impl(mesh, src, dst, l_max, max_expansions, blocked, None)
	}

	fn geodesic_impl(&mut self, mesh: &ContinentMesh, src: u32, dst: u32, l_max: f32, max_expansions: usize, blocked: u32, path_out: Option<&mut Vec<u32>>) -> Option<f32> {
		self.heap.clear();
		self.best_g.clear();

		let ps = &mesh.polys[src as usize];
		let pd = &mesh.polys[dst as usize];
		let (gx, gy, gz) = (pd.cx, pd.cy, pd.cz);
		let h0 = dist3d(ps.cx, ps.cy, ps.cz, gx, gy, gz);
		if h0 > l_max {
			return None;
		}

		self.best_g.insert(src, (0.0, u32::MAX));
		self.heap.push(HeapItem { f: h0, g: 0.0, node: src });

		let mut expanded = 0usize;
		while let Some(cur) = self.heap.pop() {
			if cur.f > l_max {
				return None;
			}
			if cur.node == dst {
				if let Some(out) = path_out {
					let mut p = dst;
					while p != u32::MAX {
						out.push(p);
						p = self.best_g.get(&p).map_or(u32::MAX, |x| x.1);
					}
					out.reverse();
				}
				return Some(cur.g);
			}
			if let Some(&(bg, _)) = self.best_g.get(&cur.node) {
				if cur.g > bg + 1e-4 {
					continue;
				}
			}
			expanded += 1;
			if expanded > max_expansions {
				return None;
			}
			let pu = &mesh.polys[cur.node as usize];
			for &nb in mesh.poly_neighbors(cur.node) {
				if nb == blocked {
					continue;
				}
				let pv = &mesh.polys[nb as usize];
				let step = dist3d(pu.cx, pu.cy, pu.cz, pv.cx, pv.cy, pv.cz);
				let ng = cur.g + step;
				let h = dist3d(pv.cx, pv.cy, pv.cz, gx, gy, gz);
				if ng + h > l_max {
					continue;
				}
				let nf = ng + h * 1.05; // tiny tie-break bias keeps dense bridge/stair A* razor-focused!
				let better = self.best_g.get(&nb).is_none_or(|&(old_g, _)| ng < old_g - 1e-4);
				if better {
					self.best_g.insert(nb, (ng, cur.node));
					self.heap.push(HeapItem { f: nf, g: ng, node: nb });
				}
			}
		}
		None
	}
}

struct LightGridTile {
	n: usize,
	first: Vec<u32>,
	z: Vec<f32>,
	flags: Vec<u8>,
}

fn gunzip_bytes(gz: &[u8]) -> std::io::Result<Vec<u8>> {
	let isize = if gz.len() >= 18 { u32::from_le_bytes(gz[gz.len() - 4..].try_into().unwrap()) as usize } else { 0 };
	let mut out = Vec::with_capacity(isize.min(16 * 1024 * 1024));
	GzDecoder::new(gz).read_to_end(&mut out)?;
	Ok(out)
}

fn decode_grid_tile_light(raw: &[u8]) -> Option<LightGridTile> {
	if raw.len() < 32 {
		return None;
	}
	let u32at = |o: usize| u32::from_le_bytes(raw[o..o + 4].try_into().unwrap());
	if u32at(0) != 0x564e_4150 {
		return None;
	}
	let version = u32at(4);
	if version != 3 && version != 4 {
		return None;
	}
	let n = u32at(16) as usize;
	let m = u32at(20) as usize;
	let has_links = (u32at(28) & 1) == 1;
	let mut o = 32usize;
	o += 256 * 2; // areas
	if raw.len() < o + 65536 {
		return None;
	}
	let count = &raw[o..o + 65536];
	o += 65536;
	if raw.len() < o + n * 4 {
		return None;
	}
	let z: Vec<f32> = raw[o..o + n * 4].chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect();
	o += n * 4;
	o += n * 4; // ceil
	if has_links {
		o += n * 4; // comp
		o += m * 4; // fall_from
		o += m * 2; // fall_to
		o = (o + 3) & !3;
	}
	if raw.len() < o + n {
		return None;
	}
	let flags = raw[o..o + n].to_vec();
	let mut first = vec![0u32; 65536 + 1];
	for k in 0..65536 {
		first[k + 1] = first[k] + count[k] as u32;
	}
	Some(LightGridTile { n, first, z, flags })
}
