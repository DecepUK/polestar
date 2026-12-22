//! Exact `VXL2+` chunk + tile binary encoder and decoder,
//! canonical BFS polygon ordering, cross-tile border exception detection,
//! zlib-9 compression, and `regionLiteral()` anti-word-collision Lua string encoding.

use crate::cost::{area_code, chunk_of_tile, tile_key, voxel_to_world, MESH_VERSION, SLAB_TOL};
use crate::wrng::{border_edge_side, opposite_side, side_delta, RawPoly, RawTile, VoxelVert, WrngContinent};
use flate2::read::ZlibDecoder;
use flate2::write::ZlibEncoder;
use flate2::Compression;
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use std::collections::{BTreeMap, VecDeque};
use std::io::{Read, Write};

/// `VXL2+` chunk header magic (`'V'`).
pub const CHUNK_MAGIC: u8 = 0x56;

/// Rare non-slab cross-tile border exception record (`8 B`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BorderException {
	/// 1-based source polygon index (`1..=np`).
	pub src_poly: u16,
	/// Source polygon edge (`0..nv-1`).
	pub src_edge: u8,
	/// Cardinal side (`0, 2, 4, 6`).
	pub side: u8,
	/// 1-based destination polygon index in neighbor tile (`1..=dst_np`).
	pub dst_poly: u16,
	pub bmin: u8,
	pub bmax: u8,
}

/// Decoded `VXL2+` tile matching the runtime `Layout C+` representation.
#[derive(Clone, Debug, PartialEq)]
pub struct DecodedTile {
	pub tx: i16,
	pub ty: i16,
	pub z_base: f32,
	pub tile_flags: u16,
	pub verts: Vec<VoxelVert>,
	pub polys: Vec<DecodedPoly>,
	pub border_exceptions: Vec<BorderException>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct DecodedPoly {
	pub verts: Vec<u16>,
	/// Internal neighbor polygon per edge (`0` = boundary/wall, else 1-based `1..=np`).
	pub nbrs: Vec<u16>,
	pub area_code: u8,
	pub attr: u8,
	pub wmo_area: u32,
}

#[inline]
pub fn push_uvarint(out: &mut Vec<u8>, mut v: u32) {
	while v >= 128 {
		out.push(((v & 0x7F) as u8) | 0x80);
		v >>= 7;
	}
	out.push(v as u8);
}

#[inline]
pub fn read_uvarint(buf: &[u8], pos: &mut usize) -> Result<u32, String> {
	let mut val = 0u32;
	let mut shift = 0u32;
	loop {
		if *pos >= buf.len() {
			return Err("codec: unexpected EOF in uvarint".into());
		}
		let b = buf[*pos];
		*pos += 1;
		if shift >= 32 {
			return Err("codec: uvarint overflow".into());
		}
		val |= ((b & 0x7F) as u32) << shift;
		if (b & 0x80) == 0 {
			return Ok(val);
		}
		shift += 7;
	}
}

#[inline]
pub fn zigzag_enc(n: i32) -> u32 {
	if n >= 0 {
		(n as u32) << 1
	} else {
		((-n) as u32) * 2 - 1
	}
}

#[inline]
pub fn zigzag_dec(u: u32) -> i32 {
	((u >> 1) as i32) ^ -((u & 1) as i32)
}

#[inline]
fn push_u24_le(out: &mut Vec<u8>, v: u32) {
	out.push((v & 0xFF) as u8);
	out.push(((v >> 8) & 0xFF) as u8);
	out.push(((v >> 16) & 0xFF) as u8);
}

#[inline]
fn read_u24_le(b: &[u8], o: usize) -> u32 {
	b[o] as u32 | ((b[o + 1] as u32) << 8) | ((b[o + 2] as u32) << 16)
}

/// Build the unique-manifold directed half-edge table `(va, vb) -> Some((poly_idx, edge_idx))`.
/// Any directed half-edge appearing more than once is marked `None` so BFS traversal stays 100% manifold.
fn manifold_half_edges(polys: &[RawPoly]) -> FxHashMap<(u16, u16), Option<(usize, usize)>> {
	let mut map: FxHashMap<(u16, u16), Option<(usize, usize)>> = FxHashMap::with_capacity_and_hasher(polys.len() * 4, Default::default());
	for (pi, p) in polys.iter().enumerate() {
		let n = p.verts.len();
		for e in 0..n {
			let k = (p.verts[e], p.verts[(e + 1) % n]);
			map.entry(k).and_modify(|slot| *slot = None).or_insert(Some((pi, e)));
		}
	}
	map
}

/// Rotate polygon `p`'s vertices so edge `rot_edge` becomes edge `0`, updating `ext_links` edge indices.
fn rotate_poly(p: &mut RawPoly, rot_edge: usize) {
	if rot_edge == 0 {
		return;
	}
	let n = p.verts.len();
	p.verts.rotate_left(rot_edge);
	for el in &mut p.ext_links {
		el.edge = ((el.edge as usize + n - rot_edge) % n) as u8;
	}
}

/// Reorder a tile's polygons into exact canonical `VXL2+` BFS spanning-forest order and rotate
/// every BFS child polygon so edge `0` is the reversed shared parent edge `(vB -> vA)`.
///
/// Running this BEFORE `offmesh.rs` and `macro_graph.rs` guarantees every polygon's 1-based index
/// `1..=np` is identical before and after `VXL2+` encode/decode!
pub fn canonicalize_tile_bfs(tile: &mut RawTile) {
	let np = tile.polys.len();
	if np <= 1 {
		return;
	}
	let half = manifold_half_edges(&tile.polys);
	let mut visited = vec![false; np];
	let mut order: Vec<(usize, usize)> = Vec::with_capacity(np); // (orig_poly_idx, rot_edge)
	let mut queue: VecDeque<usize> = VecDeque::new(); // index into `order`

	for start in 0..np {
		if visited[start] {
			continue;
		}
		visited[start] = true;
		let root_pos = order.len();
		order.push((start, 0));
		queue.push_back(root_pos);

		while let Some(pos) = queue.pop_front() {
			let (pi, rot) = order[pos];
			let pv = &tile.polys[pi].verts;
			let n = pv.len();
			for e in 0..n {
				let orig_e = (e + rot) % n;
				let va = pv[orig_e];
				let vb = pv[(orig_e + 1) % n];
				// Only traverse strictly manifold shared edges.
				if !matches!(half.get(&(va, vb)), Some(Some((p0, _))) if *p0 == pi) {
					continue;
				}
				if let Some(&Some((nbr, nbr_edge))) = half.get(&(vb, va)) {
					if !visited[nbr] {
						visited[nbr] = true;
						let child_pos = order.len();
						order.push((nbr, nbr_edge));
						queue.push_back(child_pos);
					}
				}
			}
		}
	}

	let mut old_polys: Vec<Option<RawPoly>> = tile.polys.drain(..).map(Some).collect();
	let mut new_polys = Vec::with_capacity(np);
	for (orig_pi, rot) in order {
		let mut p = old_polys[orig_pi].take().unwrap();
		rotate_poly(&mut p, rot);
		new_polys.push(p);
	}
	tile.polys = new_polys;
}

/// Canonicalize all tiles of `mesh` into final `VXL2+` BFS polygon order in parallel.
pub fn canonicalize_continent_bfs(mesh: &mut WrngContinent) {
	mesh.tiles.par_iter_mut().for_each(canonicalize_tile_bfs);
}

/// Maximum vertical separation along a shared cross-tile border overlap (`2 * walkableClimb + 0.05`,
/// matching `TileStore.lua::SLAB_Z`).
pub const BORDER_SLAB_Z: f64 = SLAB_TOL + 0.05;

/// Compute the exact sub-interval `(t0, t1)` (`0.0 <= t0 < t1 <= 1.0`, oriented along edge A `va -> vb`)
/// where two opposite-side cardinal border edges overlap horizontally AND satisfy
/// `|zA(c) - zB(c)| <= BORDER_SLAB_Z`.
///
/// Mirrors `addon/Polestar_Nav/Nav3D/TileStore.lua::LinkSide` line-for-line so a sloping cliff wall
/// can never bridge across a vertical drop onto a street below.
#[inline]
#[allow(clippy::too_many_arguments)]
pub fn border_edges_clip_slab(za0: f64, za1: f64, alo: u8, ahi: u8, zb0: f64, zb1: f64, blo: u8, bhi: u8, a_asc: bool, b_asc: bool) -> Option<(f64, f64)> {
	let ov_lo = alo.max(blo) as f64;
	let ov_hi = ahi.min(bhi) as f64;
	if ov_hi <= ov_lo || ahi <= alo || bhi <= blo {
		return None;
	}
	let (ca1, ca2) = if a_asc { (alo as f64, ahi as f64) } else { (ahi as f64, alo as f64) };
	let (cb1, cb2) = if b_asc { (blo as f64, bhi as f64) } else { (bhi as f64, blo as f64) };
	let inv_a = 1.0 / (ca2 - ca1);
	let inv_b = 1.0 / (cb2 - cb1);
	let z_a_lo = za0 + (za1 - za0) * ((ov_lo - ca1) * inv_a);
	let z_a_hi = za0 + (za1 - za0) * ((ov_hi - ca1) * inv_a);
	let z_b_lo = zb0 + (zb1 - zb0) * ((ov_lo - cb1) * inv_b);
	let z_b_hi = zb0 + (zb1 - zb0) * ((ov_hi - cb1) * inv_b);
	let d_lo = z_a_lo - z_b_lo;
	let d_hi = z_a_hi - z_b_hi;
	if (d_lo > BORDER_SLAB_Z && d_hi > BORDER_SLAB_Z) || (d_lo < -BORDER_SLAB_Z && d_hi < -BORDER_SLAB_Z) {
		return None;
	}
	let mut u0 = 0.0f64;
	let mut u1 = 1.0f64;
	let dd = d_hi - d_lo;
	if dd.abs() > 1e-6 {
		let inv_d = 1.0 / dd;
		let mut ua = (-BORDER_SLAB_Z - d_lo) * inv_d;
		let mut ub = (BORDER_SLAB_Z - d_lo) * inv_d;
		if ua > ub {
			std::mem::swap(&mut ua, &mut ub);
		}
		if ua > u0 {
			u0 = ua;
		}
		if ub < u1 {
			u1 = ub;
		}
	}
	if u1 <= u0 + 1e-4 {
		return None;
	}
	let span_ov = ov_hi - ov_lo;
	let c_lo = ov_lo + span_ov * u0;
	let c_hi = ov_lo + span_ov * u1;
	let t_lo = (c_lo - ca1) * inv_a;
	let t_hi = (c_hi - ca1) * inv_a;
	let tmin = t_lo.min(t_hi).clamp(0.0, 1.0);
	let tmax = t_lo.max(t_hi).clamp(0.0, 1.0);
	if tmax <= tmin + 1e-6 {
		return None;
	}
	Some((tmin, tmax))
}

/// Test whether two opposite-side cardinal border edges match exact interpolated `|zA(c) - zB(c)| <= BORDER_SLAB_Z`.
#[inline]
#[allow(clippy::too_many_arguments)]
pub fn border_edges_match_slab(za0: f64, za1: f64, alo: u8, ahi: u8, zb0: f64, zb1: f64, blo: u8, bhi: u8, a_asc: bool, b_asc: bool) -> bool {
	border_edges_clip_slab(za0, za1, alo, ahi, zb0, zb1, blo, bhi, a_asc, b_asc).is_some()
}

/// Detect the rare (~0.008%) cross-tile WRNG ground links not already reconstructed by the dynamic slab rule.
pub fn compute_border_exceptions(mesh: &WrngContinent) -> Vec<Vec<BorderException>> {
	// Map (tile_idx, raw_idx) -> final 1-based poly idx.
	let raw_maps: Vec<FxHashMap<u16, u16>> = mesh.tiles.par_iter().map(|t| t.polys.iter().enumerate().map(|(pi, p)| (p.raw_idx, (pi + 1) as u16)).collect()).collect();

	(0..mesh.tiles.len())
		.into_par_iter()
		.map(|ti| {
			let t = &mesh.tiles[ti];
			let mut ex = Vec::new();
			for (pi, p) in t.polys.iter().enumerate() {
				for el in &p.ext_links {
					let Some((dtx, dty)) = side_delta(el.side) else { continue };
					let expected_key = tile_key(t.tx + dtx, t.ty + dty);
					if el.dst_tile_key != expected_key {
						continue;
					}
					let Some(&dti) = mesh.by_key.get(&el.dst_tile_key) else { continue };
					let Some(&dst_poly_1) = raw_maps[dti].get(&el.dst_raw_poly) else { continue };
					let nt = &mesh.tiles[dti];
					let npoly = &nt.polys[(dst_poly_1 - 1) as usize];

					// Check if the dynamic slab rule already links (p, el.edge) <-> npoly.
					let e = el.edge as usize;
					if e >= p.verts.len() {
						continue;
					}
					let va = t.verts[p.verts[e] as usize];
					let vb = t.verts[p.verts[(e + 1) % p.verts.len()] as usize];
					let mut matched_by_slab = false;
					let mut rejected_cliff_gap = false;
					if let Some((side, alo, ahi)) = border_edge_side(va, vb) {
						if side == el.side {
							let a_asc = if side == 0 || side == 4 { va.gz <= vb.gz } else { va.gx <= vb.gx };
							let za0 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, t.tx, t.ty, t.z_base, va.gx, va.gz, va.gy)[2];
							let za1 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, t.tx, t.ty, t.z_base, vb.gx, vb.gz, vb.gy)[2];
							let opp = opposite_side(side);
							let mut saw_overlapping_opp = false;
							for ne in 0..npoly.verts.len() {
								let na = nt.verts[npoly.verts[ne] as usize];
								let nb = nt.verts[npoly.verts[(ne + 1) % npoly.verts.len()] as usize];
								if let Some((oside, blo, bhi)) = border_edge_side(na, nb) {
									if oside == opp && ahi > blo && bhi > alo {
										saw_overlapping_opp = true;
										let b_asc = if oside == 0 || oside == 4 { na.gz <= nb.gz } else { na.gx <= nb.gx };
										let zb0 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, nt.tx, nt.ty, nt.z_base, na.gx, na.gz, na.gy)[2];
										let zb1 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, nt.tx, nt.ty, nt.z_base, nb.gx, nb.gz, nb.gy)[2];
										if border_edges_match_slab(za0, za1, alo, ahi, zb0, zb1, blo, bhi, a_asc, b_asc) {
											matched_by_slab = true;
											break;
										}
									}
								}
							}
							if saw_overlapping_opp && !matched_by_slab {
								// Both edges lie on the shared border with horizontal overlap, yet fail exact
								// interpolated Z-overlap: never re-introduce a phantom vertical cliff bridge!
								rejected_cliff_gap = true;
							}
						}
					}
					if !matched_by_slab && !rejected_cliff_gap && ex.len() < 255 {
						ex.push(BorderException { src_poly: (pi + 1) as u16, src_edge: el.edge, side: el.side, dst_poly: dst_poly_1, bmin: el.bmin, bmax: el.bmax });
					}
				}
			}
			ex
		})
		.collect()
}

struct EncVertState<'a> {
	tile_verts: &'a [VoxelVert],
	old_to_vid: Vec<u16>,
	vid_coords: Vec<VoxelVert>,
	next_v: u32,
	last_gx: i32,
	last_gz: i32,
	last_gy: i32,
	vref: Vec<u8>,
	dgx: Vec<u8>,
	dgz: Vec<u8>,
	dgy: Vec<u8>,
}

impl<'a> EncVertState<'a> {
	fn emit(&mut self, old_vi: u16) -> u16 {
		let existing = self.old_to_vid[old_vi as usize];
		if existing != 0 {
			let r = self.next_v - (existing as u32) + 1;
			push_uvarint(&mut self.vref, r);
			let vc = self.vid_coords[existing as usize];
			self.last_gx = vc.gx as i32;
			self.last_gz = vc.gz as i32;
			self.last_gy = vc.gy as i32;
			existing
		} else {
			push_uvarint(&mut self.vref, 0);
			self.next_v += 1;
			let vid = self.next_v as u16;
			let vc = self.tile_verts[old_vi as usize];
			push_uvarint(&mut self.dgx, zigzag_enc(vc.gx as i32 - self.last_gx));
			push_uvarint(&mut self.dgz, zigzag_enc(vc.gz as i32 - self.last_gz));
			push_uvarint(&mut self.dgy, zigzag_enc(vc.gy as i32 - self.last_gy));
			self.old_to_vid[old_vi as usize] = vid;
			self.vid_coords.push(vc);
			self.last_gx = vc.gx as i32;
			self.last_gz = vc.gz as i32;
			self.last_gy = vc.gy as i32;
			vid
		}
	}

	fn set_last_to_vid(&mut self, vid1: u16) {
		let vc = self.vid_coords[vid1 as usize];
		self.last_gx = vc.gx as i32;
		self.last_gz = vc.gz as i32;
		self.last_gy = vc.gy as i32;
	}
}

/// Encode one canonicalized `RawTile` into the exact `VXL2+` binary tile record.
pub fn encode_tile_vxl2(tile: &RawTile, border_ex: &[BorderException]) -> Result<Vec<u8>, String> {
	let np = tile.polys.len();
	if np == 0 || np > 4095 {
		return Err(format!("codec: tile ({},{}) polygon count {np} out of 1..=4095", tile.tx, tile.ty));
	}
	if tile.verts.len() > 8191 {
		return Err(format!("codec: tile ({},{}) vertex count {} out of 1..=8191", tile.tx, tile.ty, tile.verts.len()));
	}

	let half = manifold_half_edges(&tile.polys);
	let mut visited = vec![false; np];
	let mut vid_coords: Vec<VoxelVert> = Vec::with_capacity(tile.verts.len() + 1);
	vid_coords.push(VoxelVert { gx: 0, gz: 0, gy: 0 });
	let mut vs = EncVertState {
		tile_verts: &tile.verts,
		old_to_vid: vec![0u16; tile.verts.len()],
		vid_coords,
		next_v: 0,
		last_gx: 0,
		last_gz: 0,
		last_gy: 0,
		vref: Vec::with_capacity(np * 3),
		dgx: Vec::with_capacity(tile.verts.len() * 2),
		dgz: Vec::with_capacity(tile.verts.len() * 2),
		dgy: Vec::with_capacity(tile.verts.len() * 2),
	};

	let mut op_stream: Vec<u8> = Vec::with_capacity(np);
	let mut child_mask_stream: Vec<u8> = Vec::with_capacity(np);
	let mut attr_stream: Vec<u8> = Vec::with_capacity(np);
	let mut emitted_order: Vec<usize> = Vec::with_capacity(np);

	// FIFO queue matching decoder's exact queue: (child_poly_idx, child_rot_edge, parent_vA_vid, parent_vB_vid).
	let mut queue: VecDeque<(usize, usize, u16, u16)> = VecDeque::new();
	let mut next_scan = 0usize;

	for _ in 0..np {
		let (pi, is_root, rot_edge, parent_va_vid, parent_vb_vid) = if let Some((cpi, rot, va, vb)) = queue.pop_front() {
			(cpi, false, rot, va, vb)
		} else {
			while next_scan < np && visited[next_scan] {
				next_scan += 1;
			}
			let sp = next_scan;
			visited[sp] = true;
			(sp, true, 0, 0, 0)
		};

		let p = &tile.polys[pi];
		let nv_poly = p.verts.len();
		if !(3..=8).contains(&nv_poly) {
			return Err(format!("codec: tile ({},{}) poly {pi} invalid vert count {nv_poly}", tile.tx, tile.ty));
		}
		let ac = area_code::from_wrng(p.area).ok_or_else(|| format!("unsupported ground area {}", p.area))?;
		let op_byte = (if is_root { 0x80 } else { 0x00 }) | ((ac & 3) << 5) | ((nv_poly - 3) as u8 & 0x07);
		op_stream.push(op_byte);
		attr_stream.push(p.attr);
		emitted_order.push(pi);

		let mut poly_vids = [0u16; 8];
		if is_root {
			for k in 0..nv_poly {
				poly_vids[k] = vs.emit(p.verts[(k + rot_edge) % nv_poly]);
			}
		} else {
			// VXL2+ BFS order: vert 0 = vB, vert 1 = vA; set last = vA before decoding k = 2..nv_poly-1.
			poly_vids[0] = parent_vb_vid;
			poly_vids[1] = parent_va_vid;
			vs.set_last_to_vid(parent_va_vid);
			for k in 2..nv_poly {
				poly_vids[k] = vs.emit(p.verts[(k + rot_edge) % nv_poly]);
			}
		}

		// Push unvisited BFS children in ascending edge order e = 0..nv_poly-1.
		let mut cmask: u8 = 0;
		for e in 0..nv_poly {
			let orig_e = (e + rot_edge) % nv_poly;
			let va_old = p.verts[orig_e];
			let vb_old = p.verts[(orig_e + 1) % nv_poly];
			if !matches!(half.get(&(va_old, vb_old)), Some(Some((p0, _))) if *p0 == pi) {
				continue;
			}
			if let Some(&Some((nbr, nbr_edge))) = half.get(&(vb_old, va_old)) {
				if !visited[nbr] {
					visited[nbr] = true;
					cmask |= 1u8 << e;
					let va_vid = poly_vids[e];
					let vb_vid = poly_vids[(e + 1) % nv_poly];
					queue.push_back((nbr, nbr_edge, va_vid, vb_vid));
				}
			}
		}
		child_mask_stream.push(cmask);
	}

	let next_v = vs.next_v;
	let vref_stream = vs.vref;
	let dgx_stream = vs.dgx;
	let dgz_stream = vs.dgz;
	let dgy_stream = vs.dgy;

	// Build sparse WMO area palette (0 on ~95% of tiles); uvarint-encoded so Forever IDs > 65535 fit cleanly.
	let mut area_pal: Vec<u32> = Vec::new();
	let mut area_to_idx: FxHashMap<u32, u8> = FxHashMap::default();
	let mut area_idx_stream: Vec<u8> = Vec::new();
	let has_any_area = emitted_order.iter().any(|&pi| tile.polys[pi].wmo_area != 0);
	if has_any_area {
		area_idx_stream.reserve(np);
		for &pi in &emitted_order {
			let a = tile.polys[pi].wmo_area;
			if a == 0 {
				area_idx_stream.push(0);
			} else if let Some(&idx) = area_to_idx.get(&a) {
				area_idx_stream.push(idx);
			} else if area_pal.len() < 255 {
				area_pal.push(a);
				let idx = area_pal.len() as u8;
				area_to_idx.insert(a, idx);
				area_idx_stream.push(idx);
			} else {
				area_idx_stream.push(0);
			}
		}
	}

	let n_areas = area_pal.len() as u8;
	let mut area_pal_bytes: Vec<u8> = Vec::new();
	if n_areas > 0 {
		area_pal_bytes.reserve(area_pal.len() * 3);
		for &aid in &area_pal {
			push_uvarint(&mut area_pal_bytes, aid);
		}
	}
	let n_border_ex = border_ex.len().min(255) as u8;
	let mut tile_flags: u16 = 0;
	if n_areas > 0 {
		tile_flags |= 1;
	}
	if tile.has_offmesh {
		tile_flags |= 2;
	}

	let len_vref = u16::try_from(vref_stream.len()).map_err(|_| "codec: lenVRef exceeds u16")?;
	let len_dgx = u16::try_from(dgx_stream.len()).map_err(|_| "codec: lenDgx exceeds u16")?;
	let len_dgz = u16::try_from(dgz_stream.len()).map_err(|_| "codec: lenDgz exceeds u16")?;
	let len_dgy = u16::try_from(dgy_stream.len()).map_err(|_| "codec: lenDgy exceeds u16")?;

	let total_len = 24 + np * 3 + vref_stream.len() + dgx_stream.len() + dgz_stream.len() + dgy_stream.len() + if n_areas > 0 { area_pal_bytes.len() + np } else { 0 } + n_border_ex as usize * 8;
	let mut out = Vec::with_capacity(total_len);

	// 24-byte Tile Header.
	out.extend_from_slice(&(tile.tx as i16).to_le_bytes());
	out.extend_from_slice(&(tile.ty as i16).to_le_bytes());
	out.extend_from_slice(&tile.z_base.to_le_bytes());
	out.extend_from_slice(&(np as u16).to_le_bytes());
	out.extend_from_slice(&(next_v as u16).to_le_bytes());
	out.extend_from_slice(&len_vref.to_le_bytes());
	out.extend_from_slice(&len_dgx.to_le_bytes());
	out.extend_from_slice(&len_dgz.to_le_bytes());
	out.extend_from_slice(&len_dgy.to_le_bytes());
	out.push(n_areas);
	out.push(n_border_ex);
	out.extend_from_slice(&tile_flags.to_le_bytes());

	// Streams strictly in VXL2+ tile record order.
	out.extend_from_slice(&op_stream);
	out.extend_from_slice(&child_mask_stream);
	out.extend_from_slice(&vref_stream);
	out.extend_from_slice(&dgx_stream);
	out.extend_from_slice(&dgz_stream);
	out.extend_from_slice(&dgy_stream);
	out.extend_from_slice(&attr_stream);
	if n_areas > 0 {
		out.extend_from_slice(&area_pal_bytes);
		out.extend_from_slice(&area_idx_stream);
	}
	for ex in border_ex.iter().take(n_border_ex as usize) {
		out.extend_from_slice(&ex.src_poly.to_le_bytes());
		out.push(ex.src_edge);
		out.push(ex.side);
		out.extend_from_slice(&ex.dst_poly.to_le_bytes());
		out.push(ex.bmin);
		out.push(ex.bmax);
	}
	debug_assert_eq!(out.len(), total_len);
	Ok(out)
}

/// Decode one `VXL2+` binary tile record, reconstructing 100% of internal links.
pub fn decode_tile_vxl2(buf: &[u8]) -> Result<DecodedTile, String> {
	if buf.len() < 24 {
		return Err("codec: tile record shorter than 24 bytes".into());
	}
	let i16le = |o: usize| i16::from_le_bytes([buf[o], buf[o + 1]]);
	let u16le = |o: usize| u16::from_le_bytes([buf[o], buf[o + 1]]);
	let f32le = |o: usize| f32::from_le_bytes([buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]);

	let tx = i16le(0);
	let ty = i16le(2);
	let z_base = f32le(4);
	let np = u16le(8) as usize;
	let nv = u16le(10) as usize;
	let len_vref = u16le(12) as usize;
	let len_dgx = u16le(14) as usize;
	let len_dgz = u16le(16) as usize;
	let len_dgy = u16le(18) as usize;
	let n_areas = buf[20] as usize;
	let n_border_ex = buf[21] as usize;
	let tile_flags = u16le(22);

	let mut off = 24usize;
	let need_base = off + np * 3 + len_vref + len_dgx + len_dgz + len_dgy + if n_areas > 0 { n_areas + np } else { 0 } + n_border_ex * 8;
	if buf.len() < need_base {
		return Err(format!("codec: tile ({tx},{ty}) truncated: have {} bytes, need >= {need_base}", buf.len()));
	}

	let op_slice = &buf[off..off + np];
	off += np;
	let cm_slice = &buf[off..off + np];
	off += np;
	let vref_slice = &buf[off..off + len_vref];
	off += len_vref;
	let dgx_slice = &buf[off..off + len_dgx];
	off += len_dgx;
	let dgz_slice = &buf[off..off + len_dgz];
	off += len_dgz;
	let dgy_slice = &buf[off..off + len_dgy];
	off += len_dgy;
	let attr_slice = &buf[off..off + np];
	off += np;

	let mut area_pal: Vec<u32> = Vec::with_capacity(n_areas);
	let mut area_idx_slice: &[u8] = &[];
	if n_areas > 0 {
		for _ in 0..n_areas {
			area_pal.push(read_uvarint(buf, &mut off)?);
		}
		if off + np + n_border_ex * 8 > buf.len() {
			return Err(format!("codec: tile ({tx},{ty}) truncated after area palette"));
		}
		area_idx_slice = &buf[off..off + np];
		off += np;
	} else if off + n_border_ex * 8 > buf.len() {
		return Err(format!("codec: tile ({tx},{ty}) truncated before border exceptions"));
	}

	let mut border_exceptions = Vec::with_capacity(n_border_ex);
	for _ in 0..n_border_ex {
		let src_poly = u16::from_le_bytes([buf[off], buf[off + 1]]);
		let src_edge = buf[off + 2];
		let side = buf[off + 3];
		let dst_poly = u16::from_le_bytes([buf[off + 4], buf[off + 5]]);
		let bmin = buf[off + 6];
		let bmax = buf[off + 7];
		off += 8;
		border_exceptions.push(BorderException { src_poly, src_edge, side, dst_poly, bmin, bmax });
	}

	// BFS decode matching the VXL2+ tile record format line-for-line.
	struct DecVertState<'a> {
		tx: i16,
		ty: i16,
		vref: &'a [u8],
		dgx: &'a [u8],
		dgz: &'a [u8],
		dgy: &'a [u8],
		p_vref: usize,
		p_dgx: usize,
		p_dgz: usize,
		p_dgy: usize,
		verts: Vec<VoxelVert>,
		next_v: u32,
		last_gx: i32,
		last_gz: i32,
		last_gy: i32,
	}
	impl<'a> DecVertState<'a> {
		fn dec(&mut self) -> Result<u16, String> {
			let r = read_uvarint(self.vref, &mut self.p_vref)?;
			if r == 0 {
				self.next_v += 1;
				let gx = self.last_gx + zigzag_dec(read_uvarint(self.dgx, &mut self.p_dgx)?);
				let gz = self.last_gz + zigzag_dec(read_uvarint(self.dgz, &mut self.p_dgz)?);
				let gy = self.last_gy + zigzag_dec(read_uvarint(self.dgy, &mut self.p_dgy)?);
				if !(0..=200).contains(&gx) || !(0..=200).contains(&gz) || !(0..=65535).contains(&gy) {
					return Err(format!("codec: tile ({},{}) decoded out-of-range voxel ({gx},{gz},{gy})", self.tx, self.ty));
				}
				self.verts.push(VoxelVert { gx: gx as u8, gz: gz as u8, gy: gy as u16 });
				self.last_gx = gx;
				self.last_gz = gz;
				self.last_gy = gy;
				Ok((self.next_v - 1) as u16)
			} else {
				if r > self.next_v {
					return Err(format!("codec: tile ({},{}) invalid vRef back-ref {r} > nextV {}", self.tx, self.ty, self.next_v));
				}
				let vid1 = self.next_v - r + 1;
				let v0 = (vid1 - 1) as usize;
				let vc = self.verts[v0];
				self.last_gx = vc.gx as i32;
				self.last_gz = vc.gz as i32;
				self.last_gy = vc.gy as i32;
				Ok(v0 as u16)
			}
		}

		fn set_last_to_v0(&mut self, v0: u16) {
			let vc = self.verts[v0 as usize];
			self.last_gx = vc.gx as i32;
			self.last_gz = vc.gz as i32;
			self.last_gy = vc.gy as i32;
		}
	}

	let mut ds = DecVertState {
		tx,
		ty,
		vref: vref_slice,
		dgx: dgx_slice,
		dgz: dgz_slice,
		dgy: dgy_slice,
		p_vref: 0,
		p_dgx: 0,
		p_dgz: 0,
		p_dgy: 0,
		verts: Vec::with_capacity(nv),
		next_v: 0,
		last_gx: 0,
		last_gz: 0,
		last_gy: 0,
	};
	let mut polys: Vec<DecodedPoly> = Vec::with_capacity(np);
	let mut queue: VecDeque<(usize, usize, u16, u16)> = VecDeque::new(); // (parent_poly_0, parent_edge, vA_0, vB_0)

	for p in 0..np {
		let op = op_slice[p];
		let is_root = (op & 0x80) != 0;
		let ac = (op >> 5) & 3;
		let nv_poly = (op & 0x07) as usize + 3;
		if nv_poly > 8 {
			return Err(format!("codec: tile ({tx},{ty}) poly {p} has unsupported vertex count {nv_poly}"));
		}
		let mut pverts = vec![0u16; nv_poly];
		let mut pnbrs = vec![0u16; nv_poly];

		if is_root {
			for k in 0..nv_poly {
				pverts[k] = ds.dec()?;
			}
		} else {
			let (par_p, par_e, va0, vb0) = queue.pop_front().ok_or_else(|| format!("codec: tile ({tx},{ty}) BFS queue underflow at poly {p}"))?;
			pverts[0] = vb0;
			pverts[1] = va0;
			// Immediately link p's edge 0 <-> parent's par_e.
			pnbrs[0] = (par_p + 1) as u16;
			polys[par_p].nbrs[par_e] = (p + 1) as u16;
			ds.set_last_to_v0(va0);
			for k in 2..nv_poly {
				pverts[k] = ds.dec()?;
			}
		}

		let cm = cm_slice[p];
		for e in 0..nv_poly {
			if (cm & (1u8 << e)) != 0 {
				queue.push_back((p, e, pverts[e], pverts[(e + 1) % nv_poly]));
			}
		}

		let wmo_area = if n_areas > 0 {
			let ai = area_idx_slice[p] as usize;
			if ai > 0 && ai <= area_pal.len() {
				area_pal[ai - 1]
			} else {
				0
			}
		} else {
			0
		};

		polys.push(DecodedPoly { verts: pverts, nbrs: pnbrs, area_code: ac, attr: attr_slice[p], wmo_area });
	}

	let verts = ds.verts;

	if verts.len() != nv {
		return Err(format!("codec: tile ({tx},{ty}) vertex count mismatch: decoded {}, header {nv}", verts.len()));
	}
	if !queue.is_empty() {
		return Err(format!("codec: tile ({tx},{ty}) {} leftover items in BFS queue", queue.len()));
	}

	// 1-pass cycle-edge half-edge linker for remaining internal edges with nbr == 0.
	let mut open: FxHashMap<(u16, u16), (usize, usize)> = FxHashMap::default();
	for p in 0..np {
		let n = polys[p].verts.len();
		for e in 0..n {
			if polys[p].nbrs[e] != 0 {
				continue;
			}
			let va = polys[p].verts[e];
			let vb = polys[p].verts[(e + 1) % n];
			if let Some((op_p, op_e)) = open.remove(&(vb, va)) {
				polys[p].nbrs[e] = (op_p + 1) as u16;
				polys[op_p].nbrs[op_e] = (p + 1) as u16;
			} else {
				open.insert((va, vb), (p, e));
			}
		}
	}

	Ok(DecodedTile { tx, ty, z_base, tile_flags, verts, polys, border_exceptions })
}

/// Encode a `5x5` chunk of tiles `(local_idx in 0..25, encoded_tile_bytes)` into an uncompressed `VXL2+` chunk blob.
pub fn encode_chunk_blob(mut entries: Vec<(u8, Vec<u8>)>) -> Result<Vec<u8>, String> {
	if entries.is_empty() || entries.len() > 25 {
		return Err(format!("codec: chunk tile count {} out of 1..=25", entries.len()));
	}
	entries.sort_by_key(|(li, _)| *li);
	let n_tiles = entries.len();
	let header_len = 6 + 4 * n_tiles + 3; // +3 for trailing u24 endOffset1Based
	let payload_len: usize = entries.iter().map(|(_, b)| b.len()).sum();
	let total_len = header_len + payload_len;
	if total_len + 1 > 0x00FF_FFFF {
		return Err(format!("codec: chunk size {total_len} exceeds u24 offset limit"));
	}

	let mut out = Vec::with_capacity(total_len);
	out.push(CHUNK_MAGIC);
	out.push(MESH_VERSION);
	out.push(n_tiles as u8);
	out.push(0); // flags
	out.extend_from_slice(&0u16.to_le_bytes()); // reserved

	let mut cur_1based = (header_len + 1) as u32;
	for (li, bytes) in &entries {
		out.push(*li);
		push_u24_le(&mut out, cur_1based);
		cur_1based += bytes.len() as u32;
	}
	push_u24_le(&mut out, cur_1based); // endOffset1Based == #blob + 1

	for (_, bytes) in entries {
		out.extend_from_slice(&bytes);
	}
	debug_assert_eq!(out.len(), total_len);
	debug_assert_eq!(cur_1based as usize, out.len() + 1);
	Ok(out)
}

/// Decode a `VXL2+` chunk blob into `(localIdx, DecodedTile)` pairs.
pub fn decode_chunk_blob(blob: &[u8]) -> Result<Vec<(u8, DecodedTile)>, String> {
	if blob.len() < 13 {
		return Err("codec: chunk blob shorter than minimum header".into());
	}
	if blob[0] != CHUNK_MAGIC {
		return Err(format!("codec: bad chunk magic 0x{:02x}", blob[0]));
	}
	if blob[1] != MESH_VERSION {
		return Err(format!("codec: unsupported chunk version {}", blob[1]));
	}
	let n_tiles = blob[2] as usize;
	if n_tiles == 0 || n_tiles > 25 {
		return Err(format!("codec: bad chunk nTiles {n_tiles}"));
	}
	let header_len = 6 + 4 * n_tiles + 3;
	if blob.len() < header_len {
		return Err("codec: truncated chunk directory".into());
	}
	let mut dir = Vec::with_capacity(n_tiles);
	for i in 0..n_tiles {
		let off = 6 + i * 4;
		let li = blob[off];
		let o1 = read_u24_le(blob, off + 1) as usize;
		dir.push((li, o1));
	}
	let end_1 = read_u24_le(blob, 6 + 4 * n_tiles) as usize;
	if end_1 != blob.len() + 1 {
		return Err(format!("codec: chunk endOffset1Based {end_1} != blob.len()+1 {}", blob.len() + 1));
	}
	let mut out = Vec::with_capacity(n_tiles);
	for i in 0..n_tiles {
		let (li, start_1) = dir[i];
		let next_1 = if i + 1 < n_tiles { dir[i + 1].1 } else { end_1 };
		if start_1 < header_len + 1 || next_1 < start_1 || next_1 - 1 > blob.len() {
			return Err(format!("codec: invalid tile slice [{start_1}..{next_1}) in chunk"));
		}
		let tile = decode_tile_vxl2(&blob[start_1 - 1..next_1 - 1])?;
		out.push((li, tile));
	}
	Ok(out)
}

/// Compress bytes with zlib level 9 (`C_EncodingUtil.DecompressString(..., Enum.CompressionMethod.Zlib)`).
pub fn zlib9(raw: &[u8]) -> Vec<u8> {
	let mut enc = ZlibEncoder::new(Vec::new(), Compression::new(9));
	enc.write_all(raw).unwrap();
	enc.finish().unwrap()
}

/// Decompress zlib bytes.
pub fn unzlib(compressed: &[u8]) -> Result<Vec<u8>, String> {
	let mut dec = ZlibDecoder::new(compressed);
	let mut out = Vec::new();
	dec.read_to_end(&mut out).map_err(|e| format!("codec: zlib decode: {e}"))?;
	Ok(out)
}

/// Polestar `regionLiteral()` binary Lua 5.1 string emitter:
/// escapes `0x00, 0x0A, 0x0D, 0x1A, '"', '\\'` as `\DDD` AND escapes the 3rd byte of every
/// `[A-Za-z]{3}` run as `\DDD` so random compressed bytes can never collide with text scanners.
/// Returns the inner string literal bytes (without surrounding quotes).
pub fn region_literal(raw: &[u8]) -> Vec<u8> {
	let mut out = Vec::with_capacity(raw.len() + raw.len() / 8);
	let mut alpha_run = 0u8;
	for &b in raw {
		match b {
			0 | 10 | 13 | 26 | b'"' | b'\\' => {
				push_dec_esc(&mut out, b);
				alpha_run = 0;
			}
			b'A'..=b'Z' | b'a'..=b'z' => {
				if alpha_run == 2 {
					push_dec_esc(&mut out, b);
					alpha_run = 0;
				} else {
					out.push(b);
					alpha_run += 1;
				}
			}
			_ => {
				out.push(b);
				alpha_run = 0;
			}
		}
	}
	out
}

#[inline]
fn push_dec_esc(out: &mut Vec<u8>, b: u8) {
	out.push(b'\\');
	out.push(b'0' + (b / 100));
	out.push(b'0' + ((b / 10) % 10));
	out.push(b'0' + (b % 10));
}

/// Decode a `region_literal` (Lua 5.1 double-quoted string body with `\DDD` escapes) back to raw bytes.
pub fn unescape_lua_literal(lit: &[u8]) -> Result<Vec<u8>, String> {
	let mut out = Vec::with_capacity(lit.len());
	let mut i = 0;
	while i < lit.len() {
		if lit[i] == b'\\' {
			if i + 1 >= lit.len() {
				return Err("codec: trailing backslash in Lua literal".into());
			}
			let next = lit[i + 1];
			if next.is_ascii_digit() {
				let mut val: u16 = 0;
				let mut digits = 0;
				while digits < 3 && i + 1 + digits < lit.len() && lit[i + 1 + digits].is_ascii_digit() {
					val = val * 10 + (lit[i + 1 + digits] - b'0') as u16;
					digits += 1;
				}
				if val > 255 {
					return Err(format!("codec: Lua escape \\{val} > 255"));
				}
				out.push(val as u8);
				i += 1 + digits;
			} else {
				let ch = match next {
					b'n' => b'\n',
					b'r' => b'\r',
					b't' => b'\t',
					b'\\' => b'\\',
					b'"' => b'"',
					b'\'' => b'\'',
					other => other,
				};
				out.push(ch);
				i += 2;
			}
		} else {
			out.push(lit[i]);
			i += 1;
		}
	}
	Ok(out)
}

/// Encoded `5x5` chunks of a continent (sorted deterministically by `chunkKey`).
pub struct EncodedChunks {
	/// `chunkKey -> (raw_vxl2_blob, zlib9_bytes)`
	pub chunks: BTreeMap<u32, (Vec<u8>, Vec<u8>)>,
	pub total_raw_bytes: usize,
	pub total_zlib_bytes: usize,
	pub total_border_exceptions: usize,
}

/// Encode every surviving tile in `mesh` into `5x5` `VXL2+` chunks in parallel via `rayon`.
pub fn encode_continent_chunks(mesh: &WrngContinent, border_ex: &[Vec<BorderException>]) -> Result<EncodedChunks, String> {
	// Encode each tile in parallel.
	let encoded_tiles: Vec<(u32, u8, Vec<u8>)> = (0..mesh.tiles.len())
		.into_par_iter()
		.map(|ti| -> Result<(u32, u8, Vec<u8>), String> {
			let t = &mesh.tiles[ti];
			let bytes = encode_tile_vxl2(t, &border_ex[ti])?;
			let (ck, li) = chunk_of_tile(t.tx, t.ty);
			Ok((ck, li, bytes))
		})
		.collect::<Result<Vec<_>, _>>()?;

	let total_border_exceptions: usize = border_ex.iter().map(Vec::len).sum();

	// Group by chunkKey deterministically.
	let mut grouped: BTreeMap<u32, Vec<(u8, Vec<u8>)>> = BTreeMap::new();
	for (ck, li, bytes) in encoded_tiles {
		grouped.entry(ck).or_default().push((li, bytes));
	}

	// Build and zlib-9 compress chunks in parallel.
	let grouped_vec: Vec<(u32, Vec<(u8, Vec<u8>)>)> = grouped.into_iter().collect();
	let compressed: Vec<(u32, Vec<u8>, Vec<u8>)> = grouped_vec
		.into_par_iter()
		.map(|(ck, list)| -> Result<(u32, Vec<u8>, Vec<u8>), String> {
			let raw = encode_chunk_blob(list)?;
			let z = zlib9(&raw);
			Ok((ck, raw, z))
		})
		.collect::<Result<Vec<_>, _>>()?;

	let mut chunks = BTreeMap::new();
	let mut total_raw_bytes = 0usize;
	let mut total_zlib_bytes = 0usize;
	for (ck, raw, z) in compressed {
		total_raw_bytes += raw.len();
		total_zlib_bytes += z.len();
		chunks.insert(ck, (raw, z));
	}
	Ok(EncodedChunks { chunks, total_raw_bytes, total_zlib_bytes, total_border_exceptions })
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn vxl2_roundtrips_u32_wmo_area_ids_above_u16() {
		let tile = RawTile {
			tx: 10,
			ty: 20,
			detour_tile_idx: 0,
			z_base: 50.0,
			walkable_climb: 1.0,
			verts: vec![
				VoxelVert { gx: 0, gz: 0, gy: 0 },
				VoxelVert { gx: 0, gz: 40, gy: 0 },
				VoxelVert { gx: 40, gz: 40, gy: 0 },
				VoxelVert { gx: 40, gz: 0, gy: 0 },
				VoxelVert { gx: 80, gz: 40, gy: 0 },
				VoxelVert { gx: 80, gz: 0, gy: 0 },
			],
			polys: vec![
				RawPoly { raw_idx: 0, verts: vec![0, 1, 2, 3], area: 63, attr: 5, wmo_area: 141_154, ext_links: Vec::new() },
				RawPoly { raw_idx: 1, verts: vec![3, 2, 4, 5], area: 63, attr: 5, wmo_area: 141_070, ext_links: Vec::new() },
			],
			has_offmesh: false,
		};
		let enc = encode_tile_vxl2(&tile, &[]).expect("encode");
		let dec = decode_tile_vxl2(&enc).expect("decode");
		assert_eq!(dec.polys.len(), 2);
		assert_eq!(dec.polys[0].wmo_area, 141_154);
		assert_eq!(dec.polys[1].wmo_area, 141_070);
	}

	#[test]
	fn border_edges_clip_slab_rejects_phantom_cliff_bridges_and_clips_valid_overlap() {
		// 1. Flat cliff separation (zA=10, zB=22): must never match.
		assert!(border_edges_clip_slab(10.0, 10.0, 0, 100, 22.0, 22.0, 0, 100, true, false).is_none());
		assert!(!border_edges_match_slab(10.0, 10.0, 0, 100, 22.0, 22.0, 0, 100, true, false));

		// 2. Crossing X-ramps DO overlap near their intersection midpoint (c=60).
		assert!(border_edges_clip_slab(0.0, 15.0, 0, 120, 15.0, 0.0, 0, 120, true, true).is_some());

		// Exact non-overlapping counter-sloping edges on [0..40]:
		// Edge A spans c in [0..100], z = 0..20 (a_asc=true => on [0..40], zA(c) in [0..8]).
		// Edge B spans c in [0..40], z = 20..12 (b_asc=true => on [0..40], zB(c) in [20..12]).
		// Bounding Z boxes overlap ([0..20] vs [12..20]), yet min |zB(c) - zA(c)| = 12 - 8 = 4.0 > BORDER_SLAB_Z!
		assert!(border_edges_clip_slab(0.0, 20.0, 0, 100, 20.0, 12.0, 0, 40, true, true).is_none(), "bounding-box Z overlap without true pointwise Z overlap must be rejected");

		// 3. Partial sloping match: A flat at z=10 on [0..100], B slopes 0..20 on [0..100] (b_asc=false => zB(0)=20, zB(100)=0).
		//    |zA(c) - zB(c)| <= BORDER_SLAB_Z (~2.1834) => normalized t along A in [(10 - SLAB)/20, (10 + SLAB)/20].
		let clipped = border_edges_clip_slab(10.0, 10.0, 0, 100, 20.0, 0.0, 0, 100, true, false).expect("expected clipped sub-interval");
		assert!((clipped.0 - (10.0 - BORDER_SLAB_Z) / 20.0).abs() < 1e-6, "lo={}", clipped.0);
		assert!((clipped.1 - (10.0 + BORDER_SLAB_Z) / 20.0).abs() < 1e-6, "hi={}", clipped.1);

		// 4. compute_border_exceptions must NOT resurrect a rejected phantom cliff gap as a BorderException.
		use crate::cost::{TILE_SIDE, VOXEL};
		use crate::wrng::{ExtLink, IngestStats, WrngContinent};
		let t_a = RawTile {
			tx: 0,
			ty: 0,
			detour_tile_idx: 0,
			z_base: 0.0,
			walkable_climb: 1.0,
			verts: vec![
				VoxelVert { gx: 150, gz: 0, gy: 0 },
				VoxelVert { gx: 150, gz: 100, gy: (20.0 / VOXEL).round() as u16 },
				VoxelVert { gx: 200, gz: 100, gy: (20.0 / VOXEL).round() as u16 },
				VoxelVert { gx: 200, gz: 0, gy: 0 },
			],
			polys: vec![RawPoly {
				raw_idx: 0,
				verts: vec![0, 1, 2, 3],
				area: 63,
				attr: 0,
				wmo_area: 0,
				ext_links: vec![ExtLink { edge: 2, side: 0, bmin: 0, bmax: 255, dst_tile_key: tile_key(1, 0), dst_raw_poly: 0 }],
			}],
			has_offmesh: false,
		};
		let t_b = RawTile {
			tx: 1,
			ty: 0,
			detour_tile_idx: 1,
			z_base: 0.0,
			walkable_climb: 1.0,
			verts: vec![
				VoxelVert { gx: 0, gz: 0, gy: (20.0 / VOXEL).round() as u16 },
				VoxelVert { gx: 0, gz: 40, gy: (12.0 / VOXEL).round() as u16 },
				VoxelVert { gx: 50, gz: 40, gy: (12.0 / VOXEL).round() as u16 },
				VoxelVert { gx: 50, gz: 0, gy: (20.0 / VOXEL).round() as u16 },
			],
			polys: vec![RawPoly { raw_idx: 0, verts: vec![0, 1, 2, 3], area: 63, attr: 0, wmo_area: 0, ext_links: Vec::new() }],
			has_offmesh: false,
		};
		let mut by_key = FxHashMap::default();
		by_key.insert(t_a.key(), 0);
		by_key.insert(t_b.key(), 1);
		let mesh = WrngContinent { map_id: 1, orig_wx: 0.0, orig_wy: 0.0, orig_wz: 0.0, tile_w: TILE_SIDE, tile_h: TILE_SIDE, tiles: vec![t_a, t_b], by_key, stats: IngestStats::default() };
		let ex = compute_border_exceptions(&mesh);
		assert!(ex[0].is_empty(), "rejected cliff gap must NOT become a BorderException: {:?}", ex[0]);
	}
}
