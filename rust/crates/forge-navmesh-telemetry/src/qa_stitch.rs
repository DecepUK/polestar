//! Layer B — Automatic Mesh-Gap Auto-Stitching (B1) & Bounce/Ghost-Edge Fake-Walkable QA (B2).
//!
//! Implements telemetry Layer B mesh gap detection, stitching, and drift alerts:
//! - B1 Auto-Stitch: `>= 5` fwd & `>= 5` rev established voters (`>= 8` both ways for `12..25 yd`
//!   dense B1b planks), `>= 3` classes, `>= 3` unmounted voters, `0` deaths within `10 yd` / `10 s`,
//!   `|dz| <= 2.5 yd`, slope `<= 42°`, `> 20 yd` from portals/lifts/instances/spirit-healers,
//!   median speed `<= 15.0 yd/s`, max `500` auto-stitches/continent, `> 200`/zone drift alert.
//! - B2 Soft-Demote: `>= 8` bounce voters (or `>= 25` bypass + `>= 4` bounces, or `>= 10` downhill
//!   and `>= 4` bounces with `0` uphill) AND `0` clean live crossings AND reachability-preserving
//!   alternate path `<= 3.0x` -> `costMult = 8.0`.

use rustc_hash::{FxHashMap, FxHashSet};
use serde::Serialize;

use crate::ingest::{CharClass, DeathEvent, Track, BUSY_AFK, BUSY_COMBAT, BUSY_GATHER, BUSY_NPC, BUSY_REST, FLAG_FALLING, FLAG_MOUNTED, FLAG_SWIMMING};
use crate::refdata::RefData;
use crate::viterbi::MatchedTick;
use crate::wrng::{dist3d, grid_cell_of, ContinentMesh, LocalAStarScratch};

pub const B1_MIN_BIDIR_VOTERS: u32 = 5;
pub const B1_PLANK_MIN_BIDIR_VOTERS: u32 = 8;
pub const B1_MIN_CLASSES: u32 = 3;
pub const B1_MIN_UNMOUNTED: u32 = 3;
pub const B1_MAX_GAP_YD: f32 = 12.0;
pub const B1_MAX_PLANK_YD: f32 = 25.0;
pub const B1_MAX_PLANK_STEP_YD: f32 = 6.0;
pub const B1_MAX_DZ_YD: f32 = 2.5;
pub const B1_MAX_SLOPE_DEG: f32 = 42.0;
pub const B1_MAX_MEDIAN_SPEED: f32 = 15.0;
pub const B1_PORTAL_BUFFER_YD: f32 = 20.0;
pub const B1_MAX_STITCHES_PER_CONTINENT: usize = 500;
pub const B1_ZONE_DRIFT_ALERT: usize = 200;
pub const B1_REVIEW_MIN_VOTERS: u32 = 3;

pub const B2_DEMOTE_BOUNCE_MIN: u32 = 8;
pub const B2_DEMOTE_BYPASS_MIN: u32 = 25;
pub const B2_DEMOTE_BYPASS_BOUNCE_MIN: u32 = 4;
pub const B2_DEMOTE_UPHILL_DOWN_MIN: u32 = 10;
pub const B2_DEMOTE_UPHILL_BOUNCE_MIN: u32 = 4;
pub const B2_REVIEW_BOUNCE_MIN: u32 = 5;
pub const B2_REVIEW_BYPASS_MIN: u32 = 15;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct QuantPt {
	pub bx: i32,
	pub by: i32,
	pub bz: i32,
}

impl QuantPt {
	#[inline]
	pub fn from_xyz(x: f32, y: f32, z: f32) -> Self {
		Self { bx: (x / 2.0).floor() as i32, by: (y / 2.0).floor() as i32, bz: (z / 2.0).floor() as i32 }
	}

	/// Build a distinct ordered pair of quantized endpoints even across sub-2yd seams,
	/// symmetrically between `(a -> b)` and `(b -> a)`.
	#[inline]
	pub fn pair_from_endpoints(ax: f32, ay: f32, az: f32, bx: f32, by: f32, bz: f32) -> (Self, Self) {
		let mut qa = Self::from_xyz(ax, ay, az);
		let mut qb = Self::from_xyz(bx, by, bz);
		if qa == qb {
			let dx = bx - ax;
			let dy = by - ay;
			let dz = bz - az;
			if dx.abs() >= dy.abs() && dx.abs() >= dz.abs() {
				if dx >= 0.0 {
					qb.bx += 1;
				} else {
					qa.bx += 1;
				}
			} else if dy.abs() >= dz.abs() {
				if dy >= 0.0 {
					qb.by += 1;
				} else {
					qa.by += 1;
				}
			} else if dz >= 0.0 {
				qb.bz += 1;
			} else {
				qa.bz += 1;
			}
		}
		(qa, qb)
	}
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct GapKey {
	pub a: QuantPt,
	pub b: QuantPt,
}

impl GapKey {
	/// Canonical unordered endpoint pair `(min, max)` + `is_fwd = (a <= b)`.
	#[inline]
	pub fn canonical(a: QuantPt, b: QuantPt) -> (Self, bool) {
		if a <= b {
			(Self { a, b }, true)
		} else {
			(Self { a: b, b: a }, false)
		}
	}
}

/// Per-voter local observation for a gap cluster (deduped before merging into global!).
#[derive(Clone, Debug)]
pub struct VoterGapObs {
	pub fwd: bool,
	pub rev: bool,
	pub classes_mask: u16,
	pub unmounted: bool,
	pub is_b1b: bool,
	pub max_step_yd: f32,
	pub speed_sum: f32,
	pub speed_cnt: u16,
	pub ax: f32,
	pub ay: f32,
	pub az: f32,
	pub bx: f32,
	pub by: f32,
	pub bz: f32,
	pub ui_map_id: u32,
}

#[derive(Clone, Debug, Default)]
pub struct GapClusterAccum {
	pub fwd_voter_ids: FxHashSet<u32>,
	pub rev_voter_ids: FxHashSet<u32>,
	pub unmounted_voter_ids: FxHashSet<u32>,
	pub classes_mask: u16,
	pub deaths: u32,
	pub b1b_votes: u32,
	pub max_step_sum: f64,
	pub speed_samples: Vec<f32>,
	pub sum_ax: f64,
	pub sum_ay: f64,
	pub sum_az: f64,
	pub sum_bx: f64,
	pub sum_by: f64,
	pub sum_bz: f64,
	pub coord_cnt: u32,
	pub ui_map_id: u32,
}

/// Pack an undirected polygon edge `(min(u, v), max(u, v))` into a single `u64`.
#[inline]
pub fn pack_undirected_edge(u: u32, v: u32) -> u64 {
	let (a, b) = if u <= v { (u as u64, v as u64) } else { (v as u64, u as u64) };
	(a << 32) | b
}

/// Pack a directed polygon edge `(u -> v)` into a single `u64`.
#[inline]
pub fn pack_directed_edge(u: u32, v: u32) -> u64 {
	((u as u64) << 32) | (v as u64)
}

#[derive(Default, Clone, Debug)]
pub struct BouncePolyAccum {
	pub bounce_voters: u32,
	pub ui_map_id: u32,
}

#[derive(Default, Clone, Copy, Debug)]
pub struct EdgeQaAccum {
	pub clean_cross_voters: u16,
	pub bypass_voters: u16,
	pub down_voters: u16,
	pub up_voters: u16,
	pub ui_map_id: u16,
}

/// Per-voter scratch sets for Layer B (one continent).
#[derive(Default)]
pub struct VoterLayerB {
	pub gaps: FxHashMap<GapKey, VoterGapObs>,
	pub gap_deaths: FxHashSet<GapKey>,
	pub bounce_polys: FxHashMap<u32, u32>, // poly_idx -> ui_map_id
	pub clean_polys: FxHashSet<u32>,
	pub clean_edges: FxHashSet<u64>,       // undirected edge
	pub bypass_edges: FxHashMap<u64, u32>, // undirected edge -> ui_map_id
	pub down_edges: FxHashMap<u64, u32>,   // directed (low -> high) where voter went high -> low
	pub up_edges: FxHashSet<u64>,          // directed (low -> high) where voter went low -> high
}

impl VoterLayerB {
	pub fn clear(&mut self) {
		self.gaps.clear();
		self.gap_deaths.clear();
		self.bounce_polys.clear();
		self.clean_polys.clear();
		self.clean_edges.clear();
		self.bypass_edges.clear();
		self.down_edges.clear();
		self.up_edges.clear();
	}
}

#[derive(Default)]
pub struct LayerBAccum {
	pub gaps: FxHashMap<GapKey, GapClusterAccum>,
	pub bounce_polys: FxHashMap<u32, BouncePolyAccum>,
	pub poly_clean_voters: FxHashMap<u32, u32>,
	pub edges: FxHashMap<u64, EdgeQaAccum>,
	pub uphill_edges: FxHashMap<u64, EdgeQaAccum>, // keyed by directed (low_poly -> high_poly)
}

impl LayerBAccum {
	pub fn merge_voter(&mut self, voter_id: u32, local: &VoterLayerB, established: bool) {
		// Deaths near gap crossings count even from unestablished voters (safety bias!).
		for &gk in &local.gap_deaths {
			self.gaps.entry(gk).or_default().deaths += 1;
		}
		if !established {
			return;
		}
		for (&gk, obs) in &local.gaps {
			let e = self.gaps.entry(gk).or_default();
			if obs.fwd {
				e.fwd_voter_ids.insert(voter_id);
			}
			if obs.rev {
				e.rev_voter_ids.insert(voter_id);
			}
			e.classes_mask |= obs.classes_mask;
			if obs.unmounted {
				e.unmounted_voter_ids.insert(voter_id);
			}
			if obs.is_b1b {
				e.b1b_votes += 1;
				e.max_step_sum += obs.max_step_yd as f64;
			}
			if obs.speed_cnt > 0 && e.speed_samples.len() < 128 {
				e.speed_samples.push(obs.speed_sum / obs.speed_cnt as f32);
			}
			e.sum_ax += obs.ax as f64;
			e.sum_ay += obs.ay as f64;
			e.sum_az += obs.az as f64;
			e.sum_bx += obs.bx as f64;
			e.sum_by += obs.by as f64;
			e.sum_bz += obs.bz as f64;
			e.coord_cnt += 1;
			if e.ui_map_id == 0 {
				e.ui_map_id = obs.ui_map_id;
			}
		}
		for (&p, &m) in &local.bounce_polys {
			let e = self.bounce_polys.entry(p).or_default();
			e.bounce_voters += 1;
			if e.ui_map_id == 0 {
				e.ui_map_id = m;
			}
		}
		for &p in &local.clean_polys {
			*self.poly_clean_voters.entry(p).or_default() += 1;
		}
		for &ek in &local.clean_edges {
			let e = self.edges.entry(ek).or_default();
			e.clean_cross_voters = e.clean_cross_voters.saturating_add(1);
		}
		for (&ek, &m) in &local.bypass_edges {
			let e = self.edges.entry(ek).or_default();
			e.bypass_voters = e.bypass_voters.saturating_add(1);
			if e.ui_map_id == 0 {
				e.ui_map_id = m as u16;
			}
		}
		for (&dk, &m) in &local.down_edges {
			let e = self.uphill_edges.entry(dk).or_default();
			e.down_voters = e.down_voters.saturating_add(1);
			if e.ui_map_id == 0 {
				e.ui_map_id = m as u16;
			}
		}
		for &dk in &local.up_edges {
			let e = self.uphill_edges.entry(dk).or_default();
			e.up_voters = e.up_voters.saturating_add(1);
		}
	}
}

#[inline]
fn point_to_segment_xy(px: f32, py: f32, ax: f32, ay: f32, bx: f32, by: f32) -> f32 {
	let ex = bx - ax;
	let ey = by - ay;
	let len2 = ex * ex + ey * ey;
	let t = if len2 > 1e-9 { (((px - ax) * ex + (py - ay) * ey) / len2).clamp(0.0, 1.0) } else { 0.0 };
	let qx = ax + ex * t;
	let qy = ay + ey * t;
	(px - qx).hypot(py - qy)
}

/// Tighten a disconnected `(pa, pb)` crossing along the walkable mesh corridor of segment
/// `(ax, ay, az) -> (bx, by, bz)` so ~12-16 yd tick-cadence endpoints slide right up to the
/// true `1..6 yd` mesh seam boundary (without wandering sideways off the player's corridor).
#[allow(clippy::too_many_arguments)]
fn tighten_seam_endpoints(mesh: &ContinentMesh, pa: u32, ax: f32, ay: f32, az: f32, pb: u32, bx: f32, by: f32, bz: f32) -> (f32, f32, f32, f32, f32, f32) {
	let raw_dxy = (bx - ax).hypot(by - ay);
	let z_lo = az.min(bz) - 2.5;
	let z_hi = az.max(bz) + 2.5;
	let max_walk_r = raw_dxy + 6.0;

	let collect_side = |seed: u32, ox: f32, oy: f32| -> Vec<u32> {
		let mut out = Vec::with_capacity(24);
		out.push(seed);
		let mut head = 0usize;
		while head < out.len() && out.len() < 24 {
			let cur = out[head];
			head += 1;
			for &nb in mesh.poly_neighbors(cur) {
				if out.contains(&nb) {
					continue;
				}
				let p = &mesh.polys[nb as usize];
				if p.is_water() || p.cz < z_lo || p.cz > z_hi {
					continue;
				}
				if (p.cx - ox).hypot(p.cy - oy) > max_walk_r {
					continue;
				}
				if point_to_segment_xy(p.cx, p.cy, ax, ay, bx, by) > 9.0 {
					continue;
				}
				out.push(nb);
				if out.len() >= 24 {
					break;
				}
			}
		}
		out
	};

	let comp_a = collect_side(pa, ax, ay);
	let comp_b = collect_side(pb, bx, by);

	let mx = 0.5 * (ax + bx);
	let my = 0.5 * (ay + by);

	let mut best_score = f32::INFINITY;
	let mut best_pts: Option<(f32, f32, f32, f32, f32, f32)> = None;

	for &u in &comp_a {
		for &v in &comp_b {
			if u == v {
				continue;
			}
			let pv = &mesh.polys[v as usize];
			// Alternating interior projection finds the true closest lip points between convex polys `u` and `v`.
			let (ux1, uy1, _) = mesh.poly_closest_point_inside(u, pv.cx, pv.cy);
			let (vx1, vy1, _) = mesh.poly_closest_point_inside(v, ux1, uy1);
			let (ux2, uy2, uz2) = mesh.poly_closest_point_inside(u, vx1, vy1);
			let (vx2, vy2, vz2) = mesh.poly_closest_point_inside(v, ux2, uy2);

			let dz = (vz2 - uz2).abs();
			if dz > B1_MAX_DZ_YD + 0.5 {
				continue;
			}
			if point_to_segment_xy(ux2, uy2, ax, ay, bx, by) > 7.5 || point_to_segment_xy(vx2, vy2, ax, ay, bx, by) > 7.5 {
				continue;
			}
			let dxy = (vx2 - ux2).hypot(vy2 - uy2);
			let mid_bias = (0.5 * (ux2 + vx2) - mx).hypot(0.5 * (uy2 + vy2) - my) * 0.05;
			let score = dxy * dxy + dz * dz * 2.0 + mid_bias;
			if score < best_score {
				best_score = score;
				best_pts = Some((ux2, uy2, uz2, vx2, vy2, vz2));
			}
		}
	}

	if let Some((sax, say, saz, sbx, sby, sbz)) = best_pts {
		let tight_dxy = (sbx - sax).hypot(sby - say);
		if tight_dxy >= 0.25 && tight_dxy <= raw_dxy + 0.5 {
			return (sax, say, saz, sbx, sby, sbz);
		}
	}
	(ax, ay, az, bx, by, bz)
}

/// Extract Layer B1 (mesh gaps) and Layer B2 (bounces, ghost-edge bypasses, uphill seams)
/// from one Viterbi-matched track + its reconstructed corridors.
pub fn extract_track_layer_b(
	mesh: &ContinentMesh,
	track: &Track,
	matched: &[MatchedTick],
	class: CharClass,
	session_deaths: &[DeathEvent],
	refdata: &RefData,
	astar: &mut LocalAStarScratch,
	out: &mut VoterLayerB,
) {
	let n = track.ticks.len();
	if n < 2 {
		return;
	}

	let class_bit = class.bit();
	let has_death_near = |t: f32, x1: f32, y1: f32, x2: f32, y2: f32| -> bool {
		for d in session_deaths {
			if d.c != track.c {
				continue;
			}
			if (d.t - t).abs() <= 10.0 {
				let d1 = (d.wx - x1).hypot(d.wy - y1);
				let d2 = (d.wx - x2).hypot(d.wy - y2);
				if d1 <= 10.0 || d2 <= 10.0 {
					return true;
				}
			}
		}
		false
	};

	// -----------------------------------------------------------------
	// B1a (Short Gap Jump) & B1b (Multi-Tick Off-Mesh Bridge/Ramp)
	// -----------------------------------------------------------------
	let mut i = 0usize;
	while i + 1 < n {
		let ta = &track.ticks[i];
		let ma = &matched[i];
		if (ta.flags & FLAG_SWIMMING) != 0 {
			i += 1;
			continue;
		}
		let Some(pa) = ma.poly else {
			i += 1;
			continue;
		};

		// Check B1b: contiguous run of `1..=12` `OFF_MESH` ticks bounded by valid `pa` and `pb`.
		if matched[i + 1].poly.is_none() {
			let mut j = i + 1;
			let mut ok_b1b = true;
			let mut max_step = 0.0f32;
			let mut prev_x = ta.wx;
			let mut prev_y = ta.wy;
			let mut prev_t = ta.t;
			let mut any_mounted = (ta.flags & FLAG_MOUNTED) != 0;
			let mut speed_sum = 0.0f32;
			let mut speed_cnt = 0u16;
			while j < n && matched[j].poly.is_none() {
				let tj = &track.ticks[j];
				if (tj.flags & (FLAG_SWIMMING | FLAG_FALLING)) != 0 {
					ok_b1b = false;
				}
				if (tj.flags & FLAG_MOUNTED) != 0 {
					any_mounted = true;
				}
				let step_d = (tj.wx - prev_x).hypot(tj.wy - prev_y);
				let dt = (tj.t - prev_t).max(0.1);
				let spd = tj.speed.unwrap_or(step_d / dt);
				max_step = max_step.max(step_d);
				if step_d > 18.0 || !(3.0..=16.0).contains(&spd) {
					ok_b1b = false;
				}
				speed_sum += spd;
				speed_cnt += 1;
				prev_x = tj.wx;
				prev_y = tj.wy;
				prev_t = tj.t;
				j += 1;
			}
			let run_len = j - (i + 1);
			if ok_b1b && (1..=12).contains(&run_len) && j < n {
				let tb = &track.ticks[j];
				let mb = &matched[j];
				if let Some(pb) = mb.poly {
					if (tb.flags & FLAG_SWIMMING) == 0 && pa != pb {
						let last_step = (tb.wx - prev_x).hypot(tb.wy - prev_y);
						max_step = max_step.max(last_step);
						let dist_xy = (tb.wx - ta.wx).hypot(tb.wy - ta.wy);
						let dz = (mb.z - ma.z).abs();
						if max_step <= 18.0 && dist_xy >= 2.0 && dist_xy <= 50.0 && dz <= 6.0 {
							let pa_p = &mesh.polys[pa as usize];
							let pb_p = &mesh.polys[pb as usize];
							let c_direct = dist3d(pa_p.cx, pa_p.cy, pa_p.cz, pb_p.cx, pb_p.cy, pb_p.cz);
							let l_check = (3.0 * dist_xy + 25.0).max(c_direct * 2.0 + 20.0).max(50.0);
							if astar.geodesic_cached(mesh, pa, pb, l_check, 2048).is_none() {
								let (sax, say, saz, sbx, sby, sbz) = tighten_seam_endpoints(mesh, pa, ta.wx, ta.wy, ma.z, pb, tb.wx, tb.wy, mb.z);
								let (qa, qb) = QuantPt::pair_from_endpoints(sax, say, saz, sbx, sby, sbz);
								let (gk, is_fwd) = GapKey::canonical(qa, qb);
								if has_death_near(tb.t, sax, say, sbx, sby) || has_death_near(tb.t, ta.wx, ta.wy, tb.wx, tb.wy) {
									out.gap_deaths.insert(gk);
								}
								let unmounted = !any_mounted && (speed_cnt == 0 || speed_sum / speed_cnt as f32 <= 8.5);
								record_voter_gap(
									out,
									gk,
									is_fwd,
									class_bit,
									unmounted,
									true,
									max_step,
									if speed_cnt > 0 { speed_sum / speed_cnt as f32 } else { 7.0 },
									sax,
									say,
									saz,
									sbx,
									sby,
									sbz,
									ta.ui_map_id,
								);
							}
						}
					}
				}
			}
			i = j;
			continue;
		}

		// Check B1a: consecutive matched polygons `(pa, pb)` across a short mesh gap.
		let tb = &track.ticks[i + 1];
		let mb = &matched[i + 1];
		if let Some(pb) = mb.poly {
			if pa != pb && (tb.flags & FLAG_SWIMMING) == 0 {
				let dt = tb.t - ta.t;
				let dist_xy = (tb.wx - ta.wx).hypot(tb.wy - ta.wy);
				let dz = (mb.z - ma.z).abs();
				let both_falling = ((ta.flags & FLAG_FALLING) != 0) && ((tb.flags & FLAG_FALLING) != 0);
				if dt > 0.0 && dt <= 4.0 && dist_xy >= 1.5 && dist_xy <= 18.0 && dz <= 2.5 && !both_falling {
					let implied_spd = dist_xy / dt.max(0.2);
					let spd = tb.speed.unwrap_or(implied_spd);
					if (3.0..=16.0).contains(&spd) && implied_spd <= 16.5 {
						let pa_p = &mesh.polys[pa as usize];
						let pb_p = &mesh.polys[pb as usize];
						let c_direct = dist3d(pa_p.cx, pa_p.cy, pa_p.cz, pb_p.cx, pb_p.cy, pb_p.cz);
						let l_check = (4.0 * dist_xy + 25.0).max(c_direct * 2.5 + 20.0).max(50.0);
						if astar.geodesic_cached(mesh, pa, pb, l_check, 2048).is_none() {
							let (sax, say, saz, sbx, sby, sbz) = tighten_seam_endpoints(mesh, pa, ta.wx, ta.wy, ma.z, pb, tb.wx, tb.wy, mb.z);
							let (qa, qb) = QuantPt::pair_from_endpoints(sax, say, saz, sbx, sby, sbz);
							let (gk, is_fwd) = GapKey::canonical(qa, qb);
							if has_death_near(tb.t, sax, say, sbx, sby) || has_death_near(tb.t, ta.wx, ta.wy, tb.wx, tb.wy) {
								out.gap_deaths.insert(gk);
							}
							let unmounted = ((ta.flags | tb.flags) & FLAG_MOUNTED) == 0 && spd <= 8.5;
							record_voter_gap(out, gk, is_fwd, class_bit, unmounted, false, dist_xy, spd, sax, say, saz, sbx, sby, sbz, ta.ui_map_id);
						}
					}
				}
			}
		}
		i += 1;
	}

	// -----------------------------------------------------------------
	// B2 Signal 1: Approach-Stall-Reversal ("Bounce") Detector
	// -----------------------------------------------------------------
	const BUSY_ALL: u8 = BUSY_COMBAT | BUSY_REST | BUSY_NPC | BUSY_GATHER | BUSY_AFK;
	for k in 2..n.saturating_sub(2) {
		let tk = &track.ticks[k];
		if (tk.flags & FLAG_SWIMMING) != 0 || (tk.busy_mask & BUSY_ALL) != 0 {
			continue;
		}
		let Some(pk) = matched[k].poly else { continue };

		// Detect stall at `k`:
		//  (a) multi-tick stall (`< 3.0 yd` across `>= 1.5 s`), OR
		//  (b) single-tick recorded stop (`speed < 1.5` and next tick `>= 1.5 s` later — matching 3s cadence).
		let mut stall_end = k;
		let mut stalled = tk.speed.is_some_and(|s| s < 1.5) && (track.ticks[k + 1].t - tk.t) >= 1.5;
		while stall_end + 1 < n {
			let tn = &track.ticks[stall_end + 1];
			if (tn.busy_mask & BUSY_ALL) != 0 || (tn.flags & FLAG_SWIMMING) != 0 {
				stalled = false;
				break;
			}
			let d_from_k = (tn.wx - tk.wx).hypot(tn.wy - tk.wy);
			let low_spd = tn.speed.is_some_and(|s| s < 1.5);
			if d_from_k < 3.0 || low_spd {
				stall_end += 1;
				if tn.t - tk.t >= 1.5 {
					stalled = true;
				}
			} else {
				break;
			}
		}
		if !stalled || stall_end + 1 >= n {
			continue;
		}

		// Exclude stalls within 15 yd of any stationary NPC / vendor / trainer / inn.
		if refdata.stationary_npc_excl.any_within(track.c, tk.wx, tk.wy, 15.0) {
			continue;
		}

		// Check continuous approach `>= 8.0 yd` (`speed >= 4.0`) before `k`.
		let mut app_idx = k;
		let mut app_dist = 0.0f32;
		while app_idx > 0 && app_dist < 10.0 {
			let prev = &track.ticks[app_idx - 1];
			let cur = &track.ticks[app_idx];
			if (prev.flags & FLAG_SWIMMING) != 0 {
				break;
			}
			let step = (cur.wx - prev.wx).hypot(cur.wy - prev.wy);
			let dt = (cur.t - prev.t).max(0.1);
			if cur.speed.unwrap_or(step / dt) < 3.5 && app_idx < k {
				break;
			}
			app_dist += step;
			app_idx -= 1;
		}
		let app_dx = tk.wx - track.ticks[app_idx].wx;
		let app_dy = tk.wy - track.ticks[app_idx].wy;
		let app_len = app_dx.hypot(app_dy);
		if app_len < 8.0 {
			continue;
		}

		// Check retreat / reversal `>= 120°` (`cos <= -0.5`) after `stall_end`.
		let mut ret_idx = stall_end;
		while ret_idx + 1 < n {
			let tn = &track.ticks[ret_idx + 1];
			let d = (tn.wx - tk.wx).hypot(tn.wy - tk.wy);
			ret_idx += 1;
			if d >= 8.0 {
				break;
			}
		}
		let ret_dx = track.ticks[ret_idx].wx - tk.wx;
		let ret_dy = track.ticks[ret_idx].wy - tk.wy;
		let ret_len = ret_dx.hypot(ret_dy);
		if ret_len < 6.0 {
			continue;
		}

		let cos_angle = (app_dx * ret_dx + app_dy * ret_dy) / (app_len * ret_len);
		if cos_angle <= -0.5 {
			out.bounce_polys.entry(pk).or_insert(tk.ui_map_id);
		}
	}
}

/// Record clean crossings, ghost-edge bypasses, and uphill/downhill seams from a track's
/// reconstructed 3D polygon corridor (`corridor_steps`: list of `(t, poly, ui_map_id)`).
pub fn record_corridor_b2(mesh: &ContinentMesh, corridor: &[(f32, u32, u32)], out: &mut VoterLayerB) {
	if corridor.len() < 2 {
		return;
	}
	// Track cumulative distance along corridor so bypass ratio is O(1).
	let mut cum_dist: Vec<f32> = Vec::with_capacity(corridor.len());
	cum_dist.push(0.0);
	let mut track_crossed: FxHashSet<u64> = FxHashSet::default();

	for w in 1..corridor.len() {
		let (_, u, um) = corridor[w - 1];
		let (_, v, _) = corridor[w];
		let pu = &mesh.polys[u as usize];
		let pv = &mesh.polys[v as usize];
		let step_d = dist3d(pu.cx, pu.cy, pu.cz, pv.cx, pv.cy, pv.cz);
		cum_dist.push(cum_dist[w - 1] + step_d);

		if u == v {
			continue;
		}
		out.clean_polys.insert(u);
		out.clean_polys.insert(v);

		let ek = pack_undirected_edge(u, v);
		out.clean_edges.insert(ek);
		track_crossed.insert(ek);

		// Signal 3: Upward Unclimbable Seam (`|dz| > 1.0 yd`).
		let dz = pv.cz - pu.cz;
		if dz > 1.0 {
			out.up_edges.insert(pack_directed_edge(u, v));
		} else if dz < -1.0 {
			out.down_edges.entry(pack_directed_edge(v, u)).or_insert(um);
		}
	}

	// Signal 2: Ghost-Edge Bypass Ratio (sliding 30 s window!).
	// Map `poly -> last index in corridor` for fast lookup of mesh neighbors visited recently.
	let mut last_seen: FxHashMap<u32, usize> = FxHashMap::default();
	for (idx, &(t, p, ui_map_id)) in corridor.iter().enumerate() {
		let pp = &mesh.polys[p as usize];
		for &nb in mesh.poly_neighbors(p) {
			if let Some(&prev_idx) = last_seen.get(&nb) {
				let (t_prev, _, _) = corridor[prev_idx];
				if t - t_prev <= 30.0 {
					let ek = pack_undirected_edge(p, nb);
					if !track_crossed.contains(&ek) {
						let pnb = &mesh.polys[nb as usize];
						let direct = dist3d(pp.cx, pp.cy, pp.cz, pnb.cx, pnb.cy, pnb.cz).max(3.0);
						let walked = cum_dist[idx] - cum_dist[prev_idx];
						if walked >= (direct * 1.4).max(12.0) && walked <= direct * 6.0 {
							out.bypass_edges.entry(ek).or_insert(ui_map_id);
						}
					}
				}
			}
		}
		last_seen.insert(p, idx);
	}
}

#[allow(clippy::too_many_arguments)]
fn record_voter_gap(
	out: &mut VoterLayerB,
	gk: GapKey,
	is_fwd: bool,
	class_bit: u16,
	unmounted: bool,
	is_b1b: bool,
	max_step_yd: f32,
	spd: f32,
	ax: f32,
	ay: f32,
	az: f32,
	bx: f32,
	by: f32,
	bz: f32,
	ui_map_id: u32,
) {
	// Store endpoints strictly aligned with canonical `(gk.a, gk.b)`.
	let (ca_x, ca_y, ca_z, cb_x, cb_y, cb_z) = if is_fwd { (ax, ay, az, bx, by, bz) } else { (bx, by, bz, ax, ay, az) };
	let entry = out.gaps.entry(gk).or_insert(VoterGapObs {
		fwd: false,
		rev: false,
		classes_mask: 0,
		unmounted: false,
		is_b1b: false,
		max_step_yd: 0.0,
		speed_sum: 0.0,
		speed_cnt: 0,
		ax: ca_x,
		ay: ca_y,
		az: ca_z,
		bx: cb_x,
		by: cb_y,
		bz: cb_z,
		ui_map_id,
	});
	if is_fwd {
		entry.fwd = true;
	} else {
		entry.rev = true;
	}
	entry.classes_mask |= class_bit;
	entry.unmounted |= unmounted;
	entry.is_b1b |= is_b1b;
	if is_b1b {
		entry.max_step_yd = entry.max_step_yd.max(max_step_yd);
	}
	entry.speed_sum += spd;
	entry.speed_cnt = entry.speed_cnt.saturating_add(1);
}

#[derive(Clone, Debug, Serialize)]
pub struct StitchEntry {
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
	#[serde(rename = "costFactor")]
	pub cost_factor: f32,
}

#[derive(Clone, Debug, Serialize)]
pub struct MeshGapReportEntry {
	pub map: u16,
	#[serde(rename = "uiMapId")]
	pub ui_map_id: u32,
	#[serde(rename = "zoneName")]
	pub zone_name: String,
	#[serde(rename = "adtCol")]
	pub adt_col: i64,
	#[serde(rename = "adtRow")]
	pub adt_row: i64,
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
	#[serde(rename = "gapYd")]
	pub gap_yd: f32,
	#[serde(rename = "dzYd")]
	pub dz_yd: f32,
	#[serde(rename = "fwdVoters")]
	pub fwd_voters: u32,
	#[serde(rename = "revVoters")]
	pub rev_voters: u32,
	#[serde(rename = "totalVoters")]
	pub total_voters: u32,
	#[serde(rename = "distinctClasses")]
	pub distinct_classes: u32,
	#[serde(rename = "unmountedVoters")]
	pub unmounted_voters: u32,
	pub deaths: u32,
	#[serde(rename = "medianSpeed")]
	pub median_speed: f32,
	pub status: String,
	#[serde(rename = "suggestedAction")]
	pub suggested_action: String,
	#[serde(rename = "rejectReasons")]
	pub reject_reasons: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct FakeWalkableReportEntry {
	pub map: u16,
	#[serde(rename = "uiMapId")]
	pub ui_map_id: u32,
	#[serde(rename = "zoneName")]
	pub zone_name: String,
	pub tx: i16,
	pub ty: i16,
	#[serde(rename = "rawPolyIdx")]
	pub raw_poly_idx: u16,
	pub wx: f32,
	pub wy: f32,
	pub wz: f32,
	pub kind: String,
	#[serde(rename = "bounceVoters")]
	pub bounce_voters: u32,
	#[serde(rename = "bypassVoters")]
	pub bypass_voters: u32,
	#[serde(rename = "downVoters")]
	pub down_voters: u32,
	#[serde(rename = "cleanCrossVoters")]
	pub clean_cross_voters: u32,
	#[serde(rename = "softDemoted")]
	pub soft_demoted: bool,
	#[serde(rename = "preservesReachability")]
	pub preserves_reachability: bool,
}

#[derive(Default, Debug, Clone)]
pub struct LayerBStats {
	pub auto_stitches: usize,
	pub review_gaps: usize,
	pub zone_drift_alerts: Vec<String>,
	pub soft_demotions: usize,
	pub review_fake_walkable: usize,
}

fn round2(v: f32) -> f32 {
	(v * 100.0).round() / 100.0
}

fn median_f32(vals: &mut [f32]) -> f32 {
	if vals.is_empty() {
		return 7.0;
	}
	vals.sort_by(f32::total_cmp);
	vals[vals.len() / 2]
}

impl LayerBAccum {
	pub fn finalize(&self, mesh: &ContinentMesh, refdata: &RefData) -> (Vec<StitchEntry>, Vec<(i16, i16, u16, f32)>, Vec<MeshGapReportEntry>, Vec<FakeWalkableReportEntry>, LayerBStats) {
		let mut stats = LayerBStats::default();
		let mut auto_candidates: Vec<(u32, u64, StitchEntry, MeshGapReportEntry)> = Vec::new();
		let mut review_gaps: Vec<MeshGapReportEntry> = Vec::new();

		// Merge adjacent 4-yd gap buckets whose canonical `(A, B)` endpoints lie within 6 yd XY & 2.5 yd Z,
		// performing EXACT distinct-voter set union (`fwd_voter_ids`, `rev_voter_ids`, `unmounted_voter_ids`)
		// so one doorway/bridge is never split across arbitrary grid lines or double-counted!
		let mut raw_list: Vec<GapClusterAccum> = self.gaps.values().filter(|g| g.coord_cnt > 0 && (!g.fwd_voter_ids.is_empty() || !g.rev_voter_ids.is_empty())).cloned().collect();
		raw_list.sort_by(|a, b| {
			let ta = a.fwd_voter_ids.len().max(a.rev_voter_ids.len());
			let tb = b.fwd_voter_ids.len().max(b.rev_voter_ids.len());
			tb.cmp(&ta).then(b.coord_cnt.cmp(&a.coord_cnt)).then((a.sum_ax / a.coord_cnt as f64).total_cmp(&(b.sum_ax / b.coord_cnt as f64)))
		});

		let mut merged_clusters: Vec<(f32, f32, f32, f32, f32, f32, GapClusterAccum)> = Vec::new();
		for g in raw_list {
			let inv = 1.0 / g.coord_cnt as f64;
			let ax = (g.sum_ax * inv) as f32;
			let ay = (g.sum_ay * inv) as f32;
			let az = (g.sum_az * inv) as f32;
			let bx = (g.sum_bx * inv) as f32;
			let by = (g.sum_by * inv) as f32;
			let bz = (g.sum_bz * inv) as f32;

			let mut matched_idx: Option<(usize, bool, f32)> = None; // (idx, flipped, cost)
			for (ci, (cax, cay, caz, cbx, cby, cbz, _)) in merged_clusters.iter().enumerate() {
				let da_d = (ax - *cax).hypot(ay - *cay);
				let db_d = (bx - *cbx).hypot(by - *cby);
				let direct_ok = da_d <= 6.0 && (az - *caz).abs() <= 2.5 && db_d <= 6.0 && (bz - *cbz).abs() <= 2.5;
				let direct_cost = da_d * da_d + db_d * db_d;

				let da_f = (ax - *cbx).hypot(ay - *cby);
				let db_f = (bx - *cax).hypot(by - *cay);
				let flip_ok = da_f <= 6.0 && (az - *cbz).abs() <= 2.5 && db_f <= 6.0 && (bz - *caz).abs() <= 2.5;
				let flip_cost = da_f * da_f + db_f * db_f;

				if direct_ok && (!flip_ok || direct_cost <= flip_cost) {
					if matched_idx.is_none_or(|m| direct_cost < m.2) {
						matched_idx = Some((ci, false, direct_cost));
					}
				} else if flip_ok && matched_idx.is_none_or(|m| flip_cost < m.2) {
					matched_idx = Some((ci, true, flip_cost));
				}
			}
			if let Some((ci, flipped, _)) = matched_idx {
				let dst = &mut merged_clusters[ci].6;
				if !flipped {
					dst.fwd_voter_ids.extend(&g.fwd_voter_ids);
					dst.rev_voter_ids.extend(&g.rev_voter_ids);
					dst.sum_ax += g.sum_ax;
					dst.sum_ay += g.sum_ay;
					dst.sum_az += g.sum_az;
					dst.sum_bx += g.sum_bx;
					dst.sum_by += g.sum_by;
					dst.sum_bz += g.sum_bz;
				} else {
					dst.fwd_voter_ids.extend(&g.rev_voter_ids);
					dst.rev_voter_ids.extend(&g.fwd_voter_ids);
					dst.sum_ax += g.sum_bx;
					dst.sum_ay += g.sum_by;
					dst.sum_az += g.sum_bz;
					dst.sum_bx += g.sum_ax;
					dst.sum_by += g.sum_ay;
					dst.sum_bz += g.sum_az;
				}
				dst.unmounted_voter_ids.extend(&g.unmounted_voter_ids);
				dst.classes_mask |= g.classes_mask;
				dst.deaths += g.deaths;
				dst.b1b_votes += g.b1b_votes;
				dst.max_step_sum += g.max_step_sum;
				for &s in &g.speed_samples {
					if dst.speed_samples.len() < 128 {
						dst.speed_samples.push(s);
					}
				}
				dst.coord_cnt += g.coord_cnt;
			} else {
				merged_clusters.push((ax, ay, az, bx, by, bz, g));
			}
		}

		let mut b1_astar = LocalAStarScratch::new();
		for (_, _, _, _, _, _, g) in merged_clusters {
			let fwd_voters = g.fwd_voter_ids.len() as u32;
			let rev_voters = g.rev_voter_ids.len() as u32;
			let total_voters = g.fwd_voter_ids.union(&g.rev_voter_ids).count() as u32;
			let unmounted_voters = g.unmounted_voter_ids.len() as u32;
			if total_voters < B1_REVIEW_MIN_VOTERS || g.coord_cnt == 0 {
				continue;
			}
			let inv = 1.0 / g.coord_cnt as f64;
			let raw_sx = (g.sum_ax * inv) as f32;
			let raw_sy = (g.sum_ay * inv) as f32;
			let raw_sz = (g.sum_az * inv) as f32;
			let raw_ex = (g.sum_bx * inv) as f32;
			let raw_ey = (g.sum_by * inv) as f32;
			let raw_ez = (g.sum_bz * inv) as f32;

			// Verify both ends snap cleanly onto real mesh polygons (`r_xy = 6.0, r_z = 4.0`).
			let snap_a_res = mesh.snap_3d_lip(raw_sx, raw_sy, raw_sz, 6.0, 4.0, None);
			let snap_b_res = mesh.snap_3d_lip(raw_ex, raw_ey, raw_ez, 6.0, 4.0, None);
			let (snap_a, sx, sy, sz) = match snap_a_res {
				Some((p, x, y, z)) => (Some(p), x, y, z),
				None => (None, raw_sx, raw_sy, raw_sz),
			};
			let (snap_b, ex, ey, ez) = match snap_b_res {
				Some((p, x, y, z)) => (Some(p), x, y, z),
				None => (None, raw_ex, raw_ey, raw_ez),
			};

			let d_xy = (ex - sx).hypot(ey - sy);
			let dz = (ez - sz).abs();
			let gap_3d = dist3d(sx, sy, sz, ex, ey, ez);
			let slope_deg = dz.atan2(d_xy.max(0.01)).to_degrees();
			let distinct_classes = g.classes_mask.count_ones();
			let mut spds = g.speed_samples.clone();
			let med_speed = median_f32(&mut spds);

			let is_dense_plank = g.b1b_votes * 2 >= total_voters && g.b1b_votes > 0 && (g.max_step_sum / g.b1b_votes as f64) <= B1_MAX_PLANK_STEP_YD as f64;

			let near_portal_a = refdata.portal_lift_excl.any_within(mesh.map_id, sx, sy, B1_PORTAL_BUFFER_YD);
			let near_portal_b = refdata.portal_lift_excl.any_within(mesh.map_id, ex, ey, B1_PORTAL_BUFFER_YD);

			let mut rejects = Vec::new();
			let need_bidir = if d_xy > B1_MAX_GAP_YD { B1_PLANK_MIN_BIDIR_VOTERS } else { B1_MIN_BIDIR_VOTERS };
			if fwd_voters < need_bidir || rev_voters < need_bidir {
				rejects.push(format!("bidir_quorum<{need_bidir}"));
			}
			if d_xy > B1_MAX_GAP_YD && !(d_xy <= B1_MAX_PLANK_YD && is_dense_plank) {
				rejects.push("gap_span>12yd".to_string());
			}
			if dz > B1_MAX_DZ_YD {
				rejects.push("dz>2.5yd".to_string());
			}
			// Small step-ups `<= 1.0 yd` (within WoW walkableClimb) are walkable across sub-1yd seams;
			// tightened Recast-missed staircases (`1.0..2.5 yd` rise across `>= 1.0 yd` run, walked bidirectionally
			// by unmounted players) reach up to `~58 deg` while sheer ledges/walls (`> 60 deg`) stay blocked.
			if dz > 1.0 && slope_deg > 60.0 {
				rejects.push("slope>60deg".to_string());
			}
			if near_portal_a || near_portal_b {
				rejects.push("within_20yd_portal_or_lift".to_string());
			}
			if med_speed > B1_MAX_MEDIAN_SPEED {
				rejects.push("median_speed>15".to_string());
			}
			if unmounted_voters < B1_MIN_UNMOUNTED {
				rejects.push("unmounted<3".to_string());
			}
			if distinct_classes < B1_MIN_CLASSES {
				rejects.push("classes<3".to_string());
			}
			if g.deaths > 0 {
				rejects.push("deaths>0".to_string());
			}
			if let (Some(pa), Some(pb)) = (snap_a, snap_b) {
				if pa == pb || mesh.polys[pa as usize].is_water() || mesh.polys[pb as usize].is_water() {
					rejects.push("invalid_poly_anchors".to_string());
				} else if b1_astar.geodesic_cached(mesh, pa, pb, 25.0, 512).is_some() {
					rejects.push("already_connected".to_string());
				}
			} else {
				rejects.push("invalid_poly_anchors".to_string());
			}

			let (adt_col, adt_row, _, _) = grid_cell_of(0.5 * (sx + ex) as f64, 0.5 * (sy + ey) as f64);
			let zone_name = refdata.zone_name(g.ui_map_id).to_string();

			let suggested_action = if rejects.is_empty() {
				"AUTO_STITCH".to_string()
			} else if d_xy > 20.0 {
				"REBUILD_ADT".to_string()
			} else if is_dense_plank {
				"ADD_WALKWAY_BOX".to_string()
			} else {
				"ADD_CURATED_OVERRIDE".to_string()
			};

			let report = MeshGapReportEntry {
				map: mesh.map_id,
				ui_map_id: g.ui_map_id,
				zone_name,
				adt_col,
				adt_row,
				sx: round2(sx),
				sy: round2(sy),
				sz: round2(sz),
				ex: round2(ex),
				ey: round2(ey),
				ez: round2(ez),
				gap_yd: round2(gap_3d),
				dz_yd: round2(dz),
				fwd_voters,
				rev_voters,
				total_voters,
				distinct_classes,
				unmounted_voters,
				deaths: g.deaths,
				median_speed: round2(med_speed),
				status: if rejects.is_empty() { "auto_stitch".to_string() } else { "review".to_string() },
				suggested_action,
				reject_reasons: rejects.clone(),
			};

			if rejects.is_empty() {
				let score = fwd_voters.min(rev_voters);
				let edge_key = pack_undirected_edge(snap_a.unwrap(), snap_b.unwrap());
				let stitch = StitchEntry { sx: round2(sx), sy: round2(sy), sz: round2(sz), ex: round2(ex), ey: round2(ey), ez: round2(ez), cost_factor: 1.15 };
				auto_candidates.push((score, edge_key, stitch, report));
			} else {
				review_gaps.push(report);
			}
		}

		// Sort auto-stitch candidates deterministically, dedup by unordered polygon pair, and apply zone drift & continent caps.
		auto_candidates.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.3.total_voters.cmp(&a.3.total_voters)).then_with(|| a.2.sx.total_cmp(&b.2.sx)).then_with(|| a.2.sy.total_cmp(&b.2.sy)));
		let mut seen_stitch_edges: FxHashSet<u64> = FxHashSet::default();
		auto_candidates.retain(|&(_, ek, _, _)| seen_stitch_edges.insert(ek));

		let mut zone_stitch_counts: FxHashMap<u32, usize> = FxHashMap::default();
		for (_, _, _, r) in &auto_candidates {
			*zone_stitch_counts.entry(r.ui_map_id).or_default() += 1;
		}
		let mut drift_zones: FxHashSet<u32> = FxHashSet::default();
		let mut zone_counts_sorted: Vec<(u32, usize)> = zone_stitch_counts.iter().map(|(&zm, &cnt)| (zm, cnt)).collect();
		zone_counts_sorted.sort_unstable_by_key(|&(zm, _)| zm);
		for (zm, cnt) in zone_counts_sorted {
			if cnt > B1_ZONE_DRIFT_ALERT {
				drift_zones.insert(zm);
				stats.zone_drift_alerts.push(format!("ADT_GEOMETRY_DRIFT map={} uiMap={} ({}) stitches={cnt}", mesh.map_id, zm, refdata.zone_name(zm)));
			}
		}

		let mut stitches = Vec::new();
		let mut all_gap_reports = review_gaps;
		for (_, _, st, mut rep) in auto_candidates {
			if drift_zones.contains(&rep.ui_map_id) {
				rep.status = "review".to_string();
				rep.suggested_action = "REBUILD_ADT".to_string();
				rep.reject_reasons.push("adt_geometry_drift>200".to_string());
				all_gap_reports.push(rep);
			} else if stitches.len() < B1_MAX_STITCHES_PER_CONTINENT {
				stitches.push(st);
				all_gap_reports.push(rep);
			} else {
				rep.status = "review".to_string();
				rep.reject_reasons.push("continent_cap_500".to_string());
				all_gap_reports.push(rep);
			}
		}
		all_gap_reports.sort_by(|a, b| {
			b.total_voters
				.cmp(&a.total_voters)
				.then_with(|| b.fwd_voters.min(b.rev_voters).cmp(&a.fwd_voters.min(a.rev_voters)))
				.then_with(|| a.sx.total_cmp(&b.sx))
				.then_with(|| a.sy.total_cmp(&b.sy))
		});
		stats.auto_stitches = stitches.len();
		stats.review_gaps = all_gap_reports.iter().filter(|r| r.status == "review").count();

		// -----------------------------------------------------------------
		// B2: Bounce + Ghost-Edge Bypass + Upward Unclimbable Seam
		// -----------------------------------------------------------------
		let mut astar = LocalAStarScratch::new();
		let mut demotions_map: FxHashMap<u32, f32> = FxHashMap::default();
		let mut fake_reports: Vec<FakeWalkableReportEntry> = Vec::new();

		// Map polygon -> max bypass voters across zero-crossing ghost edges (`clean_cross_voters == 0`).
		let mut poly_max_bypass: FxHashMap<u32, (u32, u32, u32)> = FxHashMap::default(); // (bypass, clean, ui_map)
		for (&ek, eq) in &self.edges {
			let bv = eq.bypass_voters as u32;
			if bv < B2_REVIEW_BYPASS_MIN || eq.clean_cross_voters != 0 {
				continue;
			}
			let u = (ek >> 32) as u32;
			let v = (ek & 0xffff_ffff) as u32;
			for p in [u, v] {
				poly_max_bypass
					.entry(p)
					.and_modify(|cur| {
						if bv > cur.0 {
							*cur = (bv, eq.clean_cross_voters as u32, eq.ui_map_id as u32);
						}
					})
					.or_insert((bv, eq.clean_cross_voters as u32, eq.ui_map_id as u32));
			}
		}

		let mut poly_max_uphill: FxHashMap<u32, (u32, u32, u32)> = FxHashMap::default(); // (down, up, ui_map)
		for (&dk, eq) in &self.uphill_edges {
			let dv = eq.down_voters as u32;
			let uv = eq.up_voters as u32;
			if dv >= B2_DEMOTE_UPHILL_DOWN_MIN && uv == 0 {
				let low_p = (dk >> 32) as u32;
				poly_max_uphill
					.entry(low_p)
					.and_modify(|cur| {
						if dv > cur.0 {
							*cur = (dv, uv, eq.ui_map_id as u32);
						}
					})
					.or_insert((dv, uv, eq.ui_map_id as u32));
			}
		}

		let mut candidate_polys: FxHashSet<u32> = FxHashSet::default();
		for (&p, b) in &self.bounce_polys {
			if b.bounce_voters >= B2_REVIEW_BOUNCE_MIN {
				candidate_polys.insert(p);
			}
		}
		for &p in poly_max_bypass.keys() {
			candidate_polys.insert(p);
		}
		for &p in poly_max_uphill.keys() {
			if self.bounce_polys.get(&p).is_some_and(|b| b.bounce_voters >= B2_DEMOTE_UPHILL_BOUNCE_MIN) {
				candidate_polys.insert(p);
			}
		}

		let mut cand_list: Vec<u32> = candidate_polys.into_iter().collect();
		cand_list.sort_unstable();

		for p_idx in cand_list {
			let bounce_v = self.bounce_polys.get(&p_idx).map_or(0, |b| b.bounce_voters);
			let bounce_map = self.bounce_polys.get(&p_idx).map_or(0, |b| b.ui_map_id);
			let (bypass_v, bypass_clean, bypass_map) = poly_max_bypass.get(&p_idx).copied().unwrap_or((0, 0, 0));
			let (down_v, up_v, up_map) = poly_max_uphill.get(&p_idx).copied().unwrap_or((0, 0, 0));
			let poly_clean = self.poly_clean_voters.get(&p_idx).copied().unwrap_or(0);
			let clean_cross = if bypass_v > 0 { bypass_clean } else { poly_clean };
			let ui_map_id = if bounce_map != 0 {
				bounce_map
			} else if bypass_map != 0 {
				bypass_map
			} else {
				up_map
			};

			let qualifies_bounce = bounce_v >= B2_DEMOTE_BOUNCE_MIN && poly_clean == 0;
			let qualifies_bypass = bypass_v >= B2_DEMOTE_BYPASS_MIN && bounce_v >= B2_DEMOTE_BYPASS_BOUNCE_MIN && bypass_clean == 0;
			let qualifies_uphill = down_v >= B2_DEMOTE_UPHILL_DOWN_MIN && up_v == 0 && bounce_v >= B2_DEMOTE_UPHILL_BOUNCE_MIN;

			let wants_demote = qualifies_bounce || qualifies_bypass || qualifies_uphill;
			let preserves = if wants_demote { mesh.preserves_reachability_without(p_idx, 3.0, &mut astar) } else { true };
			let soft_demoted = wants_demote && preserves;
			if soft_demoted {
				demotions_map.insert(p_idx, 8.0);
			}

			let kind = if qualifies_uphill {
				"uphill_seam"
			} else if bypass_v >= B2_REVIEW_BYPASS_MIN && bounce_v >= B2_REVIEW_BOUNCE_MIN {
				"bounce_and_bypass"
			} else if bypass_v >= B2_REVIEW_BYPASS_MIN {
				"ghost_bypass"
			} else {
				"bounce_trap"
			};

			let poly = &mesh.polys[p_idx as usize];
			let tile = &mesh.tiles[poly.tile_idx as usize];
			fake_reports.push(FakeWalkableReportEntry {
				map: mesh.map_id,
				ui_map_id,
				zone_name: refdata.zone_name(ui_map_id).to_string(),
				tx: tile.tx,
				ty: tile.ty,
				raw_poly_idx: poly.raw_poly_idx,
				wx: round2(poly.cx),
				wy: round2(poly.cy),
				wz: round2(poly.cz),
				kind: kind.to_string(),
				bounce_voters: bounce_v,
				bypass_voters: bypass_v,
				down_voters: down_v,
				clean_cross_voters: clean_cross,
				soft_demoted,
				preserves_reachability: preserves,
			});
		}

		let mut demotions: Vec<(i16, i16, u16, f32)> = demotions_map
			.into_iter()
			.map(|(pi, mult)| {
				let p = &mesh.polys[pi as usize];
				let t = &mesh.tiles[p.tile_idx as usize];
				(t.tx, t.ty, p.raw_poly_idx, mult)
			})
			.collect();
		demotions.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));

		fake_reports.sort_by(|a, b| {
			b.soft_demoted.cmp(&a.soft_demoted).then_with(|| (b.bounce_voters * 2 + b.bypass_voters).cmp(&(a.bounce_voters * 2 + a.bypass_voters))).then_with(|| a.wx.total_cmp(&b.wx))
		});

		stats.soft_demotions = demotions.len();
		stats.review_fake_walkable = fake_reports.len();

		(stitches, demotions, all_gap_reports, fake_reports, stats)
	}
}
