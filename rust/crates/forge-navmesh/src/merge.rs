//! Stage 4 (optional `--merge`) — Compactness-ordered coplanar convex polygon merger.
//!
//! Greedily merges pairs of adjacent same-tile polygons sharing an internal edge when:
//! - Identical `(area, attr, wmo_area)`
//! - Combined vertex count `<= 6`
//! - Strictly convex and CCW in WoW `(wx, wy)`
//! - Coplanar within `z_tol = 0.4 yd` and dihedral angle `<= 8 deg`
//! - Preserves compactness (no sliver creation) and preserves cross-tile `ext_links`.

use crate::cost::cross2d;
use crate::wrng::{ExtLink, RawPoly, RawTile, WrngContinent};
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use std::f64::consts::PI;

pub const DEFAULT_Z_TOL: f64 = 0.4;
pub const MAX_MERGED_VERTS: usize = 6;
const MAX_DIHEDRAL_COS: f64 = 0.951_056_516_295_153_5; // cos(18 deg)

#[derive(Clone, Copy, Debug, Default)]
pub struct MergeStats {
	pub before_polys: usize,
	pub after_polys: usize,
	pub merges: usize,
}

fn poly_normal(pts: &[[f64; 3]]) -> [f64; 3] {
	let n = pts.len();
	let mut nx = 0.0;
	let mut ny = 0.0;
	let mut nz = 0.0;
	for i in 0..n {
		let a = pts[i];
		let b = pts[(i + 1) % n];
		nx += (a[1] - b[1]) * (a[2] + b[2]);
		ny += (a[2] - b[2]) * (a[0] + b[0]);
		nz += (a[0] - b[0]) * (a[1] + b[1]);
	}
	let len = (nx * nx + ny * ny + nz * nz).sqrt();
	if len < 1e-9 {
		[0.0, 0.0, 1.0]
	} else {
		[nx / len, ny / len, nz / len]
	}
}

/// Try merging `pa` (along edge `ea`: `u -> v`) and `pb` (along edge `eb`: `v -> u`).
/// Returns `Some((merged_verts, merged_ext_links, compactness))` if strictly convex, coplanar, and `<= max_verts`.
fn try_merge_pair(tile: &RawTile, orig_wx: f64, orig_wy: f64, pa: &RawPoly, ea: usize, pb: &RawPoly, eb: usize, z_tol: f64, max_verts: usize) -> Option<(Vec<u16>, Vec<ExtLink>, f64)> {
	// Preserve the span and centroid heights used to validate slide edges.
	if pa.area == crate::cost::wrng_area::RUTSCH || pa.area != pb.area || pa.attr != pb.attr || pa.wmo_area != pb.wmo_area {
		return None;
	}
	let na = pa.verts.len();
	let nb = pb.verts.len();
	if na + nb - 2 > max_verts {
		return None;
	}
	// Verify opposite directed shared edge.
	let va = pa.verts[ea];
	let vb = pa.verts[(ea + 1) % na];
	if pb.verts[eb] != vb || pb.verts[(eb + 1) % nb] != va {
		return None;
	}

	// Stitch vertex cycle:
	// A: [a0..a_{na-1}], shared edge ea is a_{ea} -> a_{ea+1}.
	// Non-shared edges of A are: (ea+1)->(ea+2), ..., (ea-1)->(ea)  (na - 1 edges).
	// B: [b0..b_{nb-1}], shared edge eb is b_{eb} (=a_{ea+1}) -> b_{eb+1} (=a_{ea}).
	// Non-shared edges of B are: (eb+1)->(eb+2), ..., (eb-1)->(eb)  (nb - 1 edges).
	// So the merged cycle of length (na + nb - 2) is:
	//   vertices: a_{ea+1}, a_{ea+2}, ..., a_{ea} (= b_{eb+1}), b_{eb+2}, ..., b_{eb-1}
	//   edges:
	//     k = 0..na-1: A's edge (ea + 1 + k) % na
	//     k = 0..nb-1: B's edge (eb + 1 + k) % nb
	let mut verts = Vec::with_capacity(na + nb - 2);
	let mut edge_src: Vec<(bool, u8)> = Vec::with_capacity(na + nb - 2);
	for k in 0..(na - 1) {
		let idx = (ea + 1 + k) % na;
		verts.push(pa.verts[idx]);
		edge_src.push((true, idx as u8));
	}
	for k in 0..(nb - 1) {
		let idx = (eb + 1 + k) % nb;
		verts.push(pb.verts[idx]);
		edge_src.push((false, idx as u8));
	}
	let m = verts.len();
	debug_assert_eq!(m, na + nb - 2);
	// Reject duplicate vertices (would create a hole or pinch).
	for i in 0..m {
		for j in (i + 1)..m {
			if verts[i] == verts[j] {
				return None;
			}
		}
	}

	// Build world coords, verify strict CCW convexity in WoW (wx, wy).
	let mut pts = [[0.0f64; 3]; 8];
	for i in 0..m {
		pts[i] = tile.vert_world(orig_wx, orig_wy, verts[i]);
	}
	let mut area2 = 0.0;
	let mut perim = 0.0;
	for i in 0..m {
		let p0 = pts[i];
		let p1 = pts[(i + 1) % m];
		let p2 = pts[(i + 2) % m];
		let c = cross2d(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]);
		if c < -1e-5 {
			return None;
		}
		perim += ((p1[0] - p0[0]).powi(2) + (p1[1] - p0[1]).powi(2)).sqrt();
		if i > 0 && i + 1 < m {
			area2 += cross2d(pts[0][0], pts[0][1], pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
		}
	}
	if area2 <= 1e-4 || perim <= 1e-4 {
		return None;
	}

	// Check dihedral angle between A and B.
	let pts_a: Vec<[f64; 3]> = pa.verts.iter().map(|&v| tile.vert_world(orig_wx, orig_wy, v)).collect();
	let pts_b: Vec<[f64; 3]> = pb.verts.iter().map(|&v| tile.vert_world(orig_wx, orig_wy, v)).collect();
	let na_n = poly_normal(&pts_a);
	let nb_n = poly_normal(&pts_b);
	let dot = na_n[0] * nb_n[0] + na_n[1] * nb_n[1] + na_n[2] * nb_n[2];
	if dot < MAX_DIHEDRAL_COS {
		return None;
	}

	// Check coplanarity: plane through merged centroid with merged Newell normal.
	let nm = poly_normal(&pts[..m]);
	if nm[2].abs() < 0.25 {
		return None;
	}
	let mut cx = 0.0;
	let mut cy = 0.0;
	let mut cz = 0.0;
	for p in &pts[..m] {
		cx += p[0];
		cy += p[1];
		cz += p[2];
	}
	cx /= m as f64;
	cy /= m as f64;
	cz /= m as f64;
	for p in &pts[..m] {
		let z_plane = cz - (nm[0] * (p[0] - cx) + nm[1] * (p[1] - cy)) / nm[2];
		if (p[2] - z_plane).abs() > z_tol {
			return None;
		}
	}

	let area = 0.5 * area2;
	let compactness = 4.0 * PI * area / (perim * perim);
	if compactness < 0.12 {
		return None;
	}

	// Preserve cross-tile ext_links from surviving outer edges.
	let mut ext_links = Vec::new();
	for (new_e, &(is_a, old_e)) in edge_src.iter().enumerate() {
		let src = if is_a { &pa.ext_links } else { &pb.ext_links };
		for el in src {
			if el.edge == old_e {
				let mut copy = *el;
				copy.edge = new_e as u8;
				ext_links.push(copy);
			}
		}
	}

	Some((verts, ext_links, compactness))
}

/// Merge coplanar convex polygons inside a single tile. Returns number of merges performed.
fn merge_tile(tile: &mut RawTile, orig_wx: f64, orig_wy: f64, z_tol: f64, max_verts: usize) -> usize {
	let mut total_merges = 0usize;
	for _pass in 0..4 {
		let np = tile.polys.len();
		if np < 2 {
			break;
		}
		// Build unique directed half-edge table; exclude non-manifold edges (appearing >1 time).
		let mut half: FxHashMap<(u16, u16), Option<(usize, usize)>> = FxHashMap::default();
		for (pi, p) in tile.polys.iter().enumerate() {
			let n = p.verts.len();
			for e in 0..n {
				let k = (p.verts[e], p.verts[(e + 1) % n]);
				half.entry(k).and_modify(|v| *v = None).or_insert(Some((pi, e)));
			}
		}

		// Collect all valid merge candidates sorted by compactness descending (tie-break deterministically).
		let mut cands: Vec<(f64, usize, usize, usize, usize)> = Vec::new();
		for (&(va, vb), &entry) in &half {
			let Some((pa, ea)) = entry else { continue };
			let Some(&Some((pb, eb))) = half.get(&(vb, va)) else { continue };
			if pa >= pb {
				continue;
			}
			if let Some((_, _, comp)) = try_merge_pair(tile, orig_wx, orig_wy, &tile.polys[pa], ea, &tile.polys[pb], eb, z_tol, max_verts) {
				cands.push((comp, pa, ea, pb, eb));
			}
		}
		if cands.is_empty() {
			break;
		}
		cands.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)).then(a.3.cmp(&b.3)));

		let mut merged = vec![false; np];
		let mut replacements: Vec<(usize, Vec<u16>, Vec<ExtLink>)> = Vec::new();
		let mut dropped = vec![false; np];

		for (_, pa, ea, pb, eb) in cands {
			if merged[pa] || merged[pb] {
				continue;
			}
			if let Some((verts, ext_links, _)) = try_merge_pair(tile, orig_wx, orig_wy, &tile.polys[pa], ea, &tile.polys[pb], eb, z_tol, max_verts) {
				merged[pa] = true;
				merged[pb] = true;
				dropped[pb] = true;
				replacements.push((pa, verts, ext_links));
				total_merges += 1;
			}
		}
		if replacements.is_empty() {
			break;
		}
		for (pa, verts, ext_links) in replacements {
			tile.polys[pa].verts = verts;
			tile.polys[pa].ext_links = ext_links;
		}
		let mut keep_idx = 0;
		tile.polys.retain(|_| {
			let k = !dropped[keep_idx];
			keep_idx += 1;
			k
		});
	}
	if total_merges > 0 {
		tile.compact_verts();
	}
	total_merges
}

/// Run compactness-ordered coplanar convex polygon merging across all tiles in parallel.
pub fn merge_continent(mesh: &mut WrngContinent, z_tol: f64, max_verts: usize) -> MergeStats {
	let before_polys: usize = mesh.tiles.iter().map(|t| t.polys.len()).sum();
	let orig_wx = mesh.orig_wx;
	let orig_wy = mesh.orig_wy;
	let merges: usize = mesh.tiles.par_iter_mut().map(|t| merge_tile(t, orig_wx, orig_wy, z_tol, max_verts)).sum();
	let after_polys: usize = mesh.tiles.iter().map(|t| t.polys.len()).sum();
	MergeStats { before_polys, after_polys, merges }
}
