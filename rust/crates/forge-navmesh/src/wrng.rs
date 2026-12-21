//! Stage 1 — Streaming WRNG v1 binary navmesh reader.
//!
//! Reads verified `.wrng` binaries one continent at a time:
//! - Converts Recast `(rx, ry, rz)` immediately into WoW `(wx = rz, wy = rx, wz = ry)`
//! - Quantizes ground vertices onto the exact Recast voxel grid `(gx in 0..=200, gz in 0..=200, gy: u16)`
//! - Deduplicates exact voxel-identical vertices inside each tile
//! - Enforces CCW winding in WoW `(wx, wy)` on every ground polygon
//! - Strips ALL `poly_type == 1` off-mesh polygons (`474,361` across the 3 continents)
//! - Drops detail meshes (eliminating the `RC_UNSET_HEIGHT` corrupt vertices) and BV trees

use crate::cost::{cross2d, tile_key, voxel_to_world, TILE_SIDE, VOXEL};
use rustc_hash::FxHashMap;
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;

/// Quantized tile-local vertex (`gx, gz in 0..=200`, `gy in 0..=65535`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct VoxelVert {
	pub gx: u8,
	pub gz: u8,
	pub gy: u16,
}

/// Cross-tile ground portal link read from WRNG (kept through pruning/merging to detect rare non-slab exceptions).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ExtLink {
	/// Local edge index (`0..verts.len()`) in CCW vertex order.
	pub edge: u8,
	/// Detour cardinal side (`0=+tx, 2=+ty, 4=-tx, 6=-ty`).
	pub side: u8,
	/// Target tile key (`tile_key(dst_tx, dst_ty)`).
	pub dst_tile_key: u32,
	/// Target polygon index in the destination tile's raw ground polygon table (`0..off_mesh_base`).
	pub dst_raw_poly: u16,
	/// Portal sub-segment start/end along edge in `0..=255`.
	pub bmin: u8,
	pub bmax: u8,
}

/// One ground convex polygon (`3..=6` vertices on ingest, up to `8` in `VXL2+`).
#[derive(Clone, Debug)]
pub struct RawPoly {
	/// Original raw WRNG ground polygon index (`0..off_mesh_base`) for telemetry mapping.
	pub raw_idx: u16,
	/// Vertex indices into `RawTile::verts`, guaranteed CCW in WoW `(wx, wy)`.
	pub verts: Vec<u16>,
	/// WRNG area byte (`63=BODEN, 20=WASSER, 10=HANG, 11=RUTSCH`).
	pub area: u8,
	/// Polestar overlay `attr` byte (populated in Stage 3 `overlay.rs`).
	pub attr: u8,
	/// Named `WMOAreaTable` ID (`0` = none, populated in Stage 3 `overlay.rs`).
	pub wmo_area: u32,
	/// Cross-tile ground links read from WRNG.
	pub ext_links: Vec<ExtLink>,
}

/// One decoded WRNG tile (ground polygons only, off-mesh & detail stripped).
#[derive(Clone, Debug)]
pub struct RawTile {
	pub tx: i32,
	pub ty: i32,
	pub detour_tile_idx: u32,
	pub z_base: f32,
	pub walkable_climb: f32,
	pub verts: Vec<VoxelVert>,
	pub polys: Vec<RawPoly>,
	pub has_offmesh: bool,
}

impl RawTile {
	#[inline]
	pub fn key(&self) -> u32 {
		tile_key(self.tx, self.ty)
	}

	/// World `(wx, wy, wz)` of vertex `vi`.
	#[inline]
	pub fn vert_world(&self, orig_wx: f64, orig_wy: f64, vi: u16) -> [f64; 3] {
		let v = self.verts[vi as usize];
		voxel_to_world(orig_wx, orig_wy, self.tx, self.ty, self.z_base, v.gx, v.gz, v.gy)
	}

	/// Centroid `(wx, wy, wz)` of polygon `pi`.
	pub fn poly_centroid(&self, orig_wx: f64, orig_wy: f64, pi: usize) -> [f64; 3] {
		let p = &self.polys[pi];
		let n = p.verts.len() as f64;
		let mut sx = 0.0;
		let mut sy = 0.0;
		let mut sz = 0.0;
		for &vi in &p.verts {
			let w = self.vert_world(orig_wx, orig_wy, vi);
			sx += w[0];
			sy += w[1];
			sz += w[2];
		}
		[sx / n, sy / n, sz / n]
	}

	/// Compact tile vertices to only those referenced by surviving polygons and re-rebase `z_base`
	/// to the exact minimum voxel height so `gy` starts at 0.
	pub fn compact_verts(&mut self) {
		let mut used = vec![false; self.verts.len()];
		for p in &self.polys {
			for &vi in &p.verts {
				if (vi as usize) < used.len() {
					used[vi as usize] = true;
				}
			}
		}
		let min_gy = self.verts.iter().enumerate().filter(|(i, _)| used[*i]).map(|(_, v)| v.gy).min().unwrap_or(0);
		if min_gy > 0 {
			self.z_base = (self.z_base as f64 + min_gy as f64 * VOXEL) as f32;
		}
		let mut remap = vec![u16::MAX; self.verts.len()];
		let mut new_verts = Vec::with_capacity(self.verts.len());
		for (i, v) in self.verts.iter().enumerate() {
			if used[i] {
				remap[i] = new_verts.len() as u16;
				new_verts.push(VoxelVert { gx: v.gx, gz: v.gz, gy: v.gy - min_gy });
			}
		}
		for p in &mut self.polys {
			for vi in &mut p.verts {
				*vi = remap[*vi as usize];
			}
		}
		self.verts = new_verts;
	}
}

/// Complete ground-only navmesh of one continent after Stage 1 WRNG ingest.
#[derive(Clone, Debug)]
pub struct WrngContinent {
	pub map_id: u32,
	pub orig_wx: f64,
	pub orig_wy: f64,
	pub orig_wz: f64,
	pub tile_w: f64,
	pub tile_h: f64,
	pub tiles: Vec<RawTile>,
	pub by_key: FxHashMap<u32, usize>,
	pub stats: IngestStats,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct IngestStats {
	pub tiles: usize,
	pub raw_ground_polys: usize,
	pub stripped_offmesh_polys: usize,
	pub dropped_degenerate_polys: usize,
	pub reversed_to_ccw: usize,
	pub welded_dup_verts: usize,
	pub max_quant_err_yd: f64,
}

#[inline]
fn rd_u16(b: &[u8], o: usize) -> u16 {
	u16::from_le_bytes([b[o], b[o + 1]])
}
#[inline]
fn rd_u32(b: &[u8], o: usize) -> u32 {
	u32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}
#[inline]
fn rd_i32(b: &[u8], o: usize) -> i32 {
	i32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}
#[inline]
fn rd_u64(b: &[u8], o: usize) -> u64 {
	u64::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4], b[o + 5], b[o + 6], b[o + 7]])
}
#[inline]
fn rd_f32(b: &[u8], o: usize) -> f32 {
	f32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}

/// Temporary per-link record before Detour tile-index resolution (second pass once all tile headers are known).
struct PendingExtLink {
	src_tile: usize,
	src_poly: usize,
	edge: u8,
	side: u8,
	dst_detour_tile: u32,
	dst_raw_poly: u32,
	bmin: u8,
	bmax: u8,
}

/// Stream-read a verified WRNG v1 file into a `WrngContinent` (ground polygons only, CCW in WoW `(wx, wy)`).
pub fn read_wrng(path: &Path, map_id: u32) -> Result<WrngContinent, String> {
	let file = File::open(path).map_err(|e| format!("wrng: {}: {e}", path.display()))?;
	let mut r = BufReader::with_capacity(1 << 20, file);

	let mut hdr = [0u8; 44];
	r.read_exact(&mut hdr).map_err(|e| format!("wrng: header {}: {e}", path.display()))?;
	if &hdr[0..4] != b"WRNG" {
		return Err(format!("wrng: {} bad magic {:?}", path.display(), &hdr[0..4]));
	}
	let version = rd_u32(&hdr, 4);
	if version != 1 {
		return Err(format!("wrng: {} unsupported version {version}", path.display()));
	}
	let tile_count = rd_u32(&hdr, 8) as usize;
	let poly_bits = rd_u32(&hdr, 12);
	let tile_bits = rd_u32(&hdr, 16);
	let orig_rx = rd_f32(&hdr, 24) as f64; // Recast X = WoW wy
	let orig_ry = rd_f32(&hdr, 28) as f64; // Recast Y = WoW wz
	let orig_rz = rd_f32(&hdr, 32) as f64; // Recast Z = WoW wx
	let tile_w = rd_f32(&hdr, 36) as f64;
	let tile_h = rd_f32(&hdr, 40) as f64;

	if (tile_w - TILE_SIDE).abs() > 0.01 || (tile_h - TILE_SIDE).abs() > 0.01 {
		return Err(format!("wrng: unexpected tile size ({tile_w}, {tile_h})"));
	}

	if poly_bits == 0 || poly_bits >= 64 || tile_bits == 0 || tile_bits >= 64 {
		return Err(format!("wrng: invalid bit allocation poly_bits={poly_bits} tile_bits={tile_bits}"));
	}
	let poly_mask = (1u64 << poly_bits) - 1;
	let tile_mask = (1u64 << tile_bits) - 1;

	let mut tiles = Vec::with_capacity(tile_count);
	let mut by_key = FxHashMap::with_capacity_and_hasher(tile_count, Default::default());
	let mut detour_to_info: FxHashMap<u32, (u32, u32)> = FxHashMap::with_capacity_and_hasher(tile_count, Default::default());
	let mut pending_ext: Vec<PendingExtLink> = Vec::new();
	let mut stats = IngestStats::default();

	let mut thdr = [0u8; 72];
	let mut vbuf: Vec<u8> = Vec::new();
	let mut link_buf: Vec<u8> = Vec::new();
	let mut poly_hdr = [0u8; 19];

	for _ in 0..tile_count {
		r.read_exact(&mut thdr).map_err(|e| format!("wrng: tile header: {e}"))?;
		let base_ref = rd_u64(&thdr, 0);
		let tx = rd_i32(&thdr, 8);
		let ty = rd_i32(&thdr, 12);
		let _layer = rd_i32(&thdr, 16);
		let bmin_ry = rd_f32(&thdr, 24);
		let walkable_climb = rd_f32(&thdr, 44);
		let vert_count = rd_u32(&thdr, 48) as usize;
		let poly_count = rd_u32(&thdr, 52) as usize;
		let detail_vert_count = rd_u32(&thdr, 56) as u64;
		let detail_tri_count = rd_u32(&thdr, 60) as u64;
		let off_mesh_con_count = rd_u32(&thdr, 64) as u64;
		let off_mesh_base = rd_u32(&thdr, 68) as usize;

		let detour_tile_idx = ((base_ref >> poly_bits) & tile_mask) as u32;
		let tkey = tile_key(tx, ty);
		detour_to_info.insert(detour_tile_idx, (tkey, off_mesh_base as u32));

		// Read vertex pool (12 B each).
		vbuf.resize(vert_count * 12, 0);
		r.read_exact(&mut vbuf).map_err(|e| format!("wrng: verts ({tx},{ty}): {e}"))?;

		let nom_wy = orig_rx + tx as f64 * tile_w;
		let nom_wx = orig_rz + ty as f64 * tile_h;
		let z_base = bmin_ry as f64;

		// Quantize ground vertices lazily on first reference (so off-mesh verts at tail are skipped).
		let mut vert_remap: Vec<u16> = vec![u16::MAX; vert_count];
		let mut voxel_dedup: FxHashMap<VoxelVert, u16> = FxHashMap::default();
		let mut verts: Vec<VoxelVert> = Vec::new();

		let ti = tiles.len();
		let mut polys = Vec::with_capacity(off_mesh_base);

		for p in 0..poly_count {
			r.read_exact(&mut poly_hdr).map_err(|e| format!("wrng: poly {p} ({tx},{ty}): {e}"))?;
			let link_count = rd_u16(&poly_hdr, 17) as usize;
			link_buf.resize(link_count * 12, 0);
			if link_count > 0 {
				r.read_exact(&mut link_buf).map_err(|e| format!("wrng: links {p}: {e}"))?;
			}

			let poly_type = poly_hdr[16];
			if p >= off_mesh_base || poly_type != 0 {
				// Strictly strip ALL off-mesh polygons on ingest!
				stats.stripped_offmesh_polys += 1;
				continue;
			}
			stats.raw_ground_polys += 1;

			let nv = (poly_hdr[14] as usize).min(6);
			let area = poly_hdr[15];
			if nv < 3 {
				stats.dropped_degenerate_polys += 1;
				continue;
			}

			let mut pverts = Vec::with_capacity(nv);
			let mut orig_edge_of_kept: Vec<u8> = Vec::with_capacity(nv);
			for k in 0..nv {
				let raw_vi = rd_u16(&poly_hdr, k * 2) as usize;
				if raw_vi >= vert_count {
					pverts.clear();
					break;
				}
				let qvi = if vert_remap[raw_vi] != u16::MAX {
					vert_remap[raw_vi]
				} else {
					let off = raw_vi * 12;
					let rx = rd_f32(&vbuf, off) as f64;
					let ry = rd_f32(&vbuf, off + 4) as f64;
					let rz = rd_f32(&vbuf, off + 8) as f64;
					let gx_f = (rx - nom_wy) / VOXEL;
					let gz_f = (rz - nom_wx) / VOXEL;
					let gy_f = (ry - z_base) / VOXEL;
					let gx = gx_f.round().clamp(0.0, 200.0) as u8;
					let gz = gz_f.round().clamp(0.0, 200.0) as u8;
					let gy = gy_f.round().clamp(0.0, 65535.0) as u16;
					let err = ((gx as f64 - gx_f).abs().max((gz as f64 - gz_f).abs()).max((gy as f64 - gy_f).abs())) * VOXEL;
					if err > stats.max_quant_err_yd {
						stats.max_quant_err_yd = err;
					}
					let vv = VoxelVert { gx, gz, gy };
					let id = match voxel_dedup.get(&vv) {
						Some(&existing) => {
							stats.welded_dup_verts += 1;
							existing
						}
						None => {
							let nid = verts.len() as u16;
							verts.push(vv);
							voxel_dedup.insert(vv, nid);
							nid
						}
					};
					vert_remap[raw_vi] = id;
					id
				};
				if pverts.last().copied() != Some(qvi) {
					pverts.push(qvi);
					orig_edge_of_kept.push(k as u8);
				}
			}
			if pverts.len() >= 2 && pverts.first() == pverts.last() {
				pverts.pop();
				orig_edge_of_kept.pop();
			}
			if pverts.len() < 3 {
				stats.dropped_degenerate_polys += 1;
				continue;
			}

			// Compute signed 2D area in WoW (wx, wy) plane using exact integer voxel coords:
			// wx = tileWx0 + gz * VOXEL, wy = tileWy0 + gx * VOXEL.
			// cross2d((wx1-wx0, wy1-wy0), (wx2-wx0, wy2-wy0)) proportional to (gz1-gz0)*(gx2-gx0) - (gx1-gx0)*(gz2-gz0).
			let mut area2 = 0.0f64;
			let v0 = verts[pverts[0] as usize];
			let (x0, y0) = (v0.gz as f64, v0.gx as f64);
			for k in 1..pverts.len() - 1 {
				let v1 = verts[pverts[k] as usize];
				let v2 = verts[pverts[k + 1] as usize];
				area2 += cross2d(x0, y0, v1.gz as f64, v1.gx as f64, v2.gz as f64, v2.gx as f64);
			}
			if area2.abs() < 1e-6 {
				stats.dropped_degenerate_polys += 1;
				continue;
			}

			let reversed = area2 < 0.0;
			let n = pverts.len();
			if reversed {
				pverts.reverse();
				stats.reversed_to_ccw += 1;
			}

			let poly_local_idx = polys.len();
			// Record cross-tile links (side in {0,2,4,6}) to resolve after all tiles are read.
			for l in 0..link_count {
				let lo = l * 12;
				let lref = rd_u64(&link_buf, lo);
				let orig_edge = link_buf[lo + 8];
				let side = link_buf[lo + 9];
				let bmin = link_buf[lo + 10];
				let bmax = link_buf[lo + 11];
				if side == 0xFF || (side & 1) != 0 {
					continue;
				}
				let Some(pos) = orig_edge_of_kept.iter().position(|&e| e == orig_edge) else {
					continue;
				};
				let (new_edge, new_bmin, new_bmax) = if reversed {
					let ne = (n - 1 - ((pos + 1) % n)) as u8;
					(ne, 255 - bmax, 255 - bmin)
				} else {
					(pos as u8, bmin, bmax)
				};
				let dst_dt = ((lref >> poly_bits) & tile_mask) as u32;
				let dst_rp = (lref & poly_mask) as u32;
				pending_ext.push(PendingExtLink { src_tile: ti, src_poly: poly_local_idx, edge: new_edge, side, dst_detour_tile: dst_dt, dst_raw_poly: dst_rp, bmin: new_bmin, bmax: new_bmax });
			}

			polys.push(RawPoly { raw_idx: p as u16, verts: pverts, area, attr: 0, wmo_area: 0, ext_links: Vec::new() });
		}

		// Skip detail mesh, detail verts, detail tris, off-mesh connections, and BV tree.
		let skip_mid = (off_mesh_base as u64) * 10 + detail_vert_count * 12 + detail_tri_count * 4 + off_mesh_con_count * 36;
		r.seek(SeekFrom::Current(skip_mid as i64)).map_err(|e| format!("wrng: seek skip ({tx},{ty}): {e}"))?;
		let mut bvh = [0u8; 8];
		r.read_exact(&mut bvh).map_err(|e| format!("wrng: bv header ({tx},{ty}): {e}"))?;
		let bv_count = rd_u32(&bvh, 4) as u64;
		if bv_count > 0 {
			r.seek(SeekFrom::Current((bv_count * 16) as i64)).map_err(|e| format!("wrng: seek bv ({tx},{ty}): {e}"))?;
		}

		by_key.insert(tkey, ti);
		tiles.push(RawTile { tx, ty, detour_tile_idx, z_base: bmin_ry, walkable_climb, verts, polys, has_offmesh: false });
	}

	// Verify exact "ENDE" footer.
	let mut footer = [0u8; 4];
	r.read_exact(&mut footer).map_err(|e| format!("wrng: footer: {e}"))?;
	if &footer != b"ENDE" {
		return Err(format!("wrng: {} bad footer {:?}", path.display(), footer));
	}

	// Resolve cross-tile ground links (discarding any pointing to stripped off-mesh polys).
	for pl in pending_ext {
		if let Some(&(dst_tkey, dst_off_base)) = detour_to_info.get(&pl.dst_detour_tile) {
			if pl.dst_raw_poly < dst_off_base {
				tiles[pl.src_tile].polys[pl.src_poly].ext_links.push(ExtLink {
					edge: pl.edge,
					side: pl.side,
					dst_tile_key: dst_tkey,
					dst_raw_poly: pl.dst_raw_poly as u16,
					bmin: pl.bmin,
					bmax: pl.bmax,
				});
			}
		}
	}

	stats.tiles = tiles.len();

	Ok(WrngContinent { map_id, orig_wx: orig_rz, orig_wy: orig_rx, orig_wz: orig_ry, tile_w, tile_h, tiles, by_key, stats })
}

/// Cardinal neighbor `(dtx, dty)` for Detour `side in {0, 2, 4, 6}`.
#[inline]
pub fn side_delta(side: u8) -> Option<(i32, i32)> {
	match side {
		0 => Some((1, 0)),
		2 => Some((0, 1)),
		4 => Some((-1, 0)),
		6 => Some((0, -1)),
		_ => None,
	}
}

/// Opposite Detour cardinal side (`0 <-> 4`, `2 <-> 6`).
#[inline]
pub fn opposite_side(side: u8) -> u8 {
	(side + 4) & 6
}

/// Check if edge `(v_a -> v_b)` lies on a cardinal tile border; returns `Some((side, lo, hi, z_a, z_b))`
/// where `lo <= hi` are the along-border integer voxel coordinates (`0..=200`).
#[inline]
pub fn border_edge_side(a: VoxelVert, b: VoxelVert) -> Option<(u8, u8, u8)> {
	if a.gx == 200 && b.gx == 200 {
		Some((0, a.gz.min(b.gz), a.gz.max(b.gz)))
	} else if a.gz == 200 && b.gz == 200 {
		Some((2, a.gx.min(b.gx), a.gx.max(b.gx)))
	} else if a.gx == 0 && b.gx == 0 {
		Some((4, a.gz.min(b.gz), a.gz.max(b.gz)))
	} else if a.gz == 0 && b.gz == 0 {
		Some((6, a.gx.min(b.gx), a.gx.max(b.gx)))
	} else {
		None
	}
}
