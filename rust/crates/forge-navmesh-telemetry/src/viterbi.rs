//! Stage T1 & T1b: Continent-wide 3D HMM/Viterbi map-matcher.
//!
//! - O(1) fast path for single-floor outdoor ticks (`~91%` of ticks) with `OFF_MESH` sentinel.
//! - `k <= 8` log-space Viterbi beam for multi-story stacks (Undercity, Ironforge, Thunder Bluff,
//!   Ban'ethil Barrow Den, caves, inns, bridges, overhangs).
//! - Undercity-safe `indoors == false` strict neutrality (`0.0` emission).

use smallvec::SmallVec;

use crate::ingest::{Track, TrackTick, FLAG_FALLING, FLAG_INDOORS, FLAG_SWIMMING};
use crate::wrng::{CandidatePoly, ContinentMesh, LocalAStarScratch};

pub const OFF_MESH_EMISSION: f32 = -4.5;
pub const OFF_MESH_EDGE_PENALTY: f32 = -4.0;
pub const OFF_MESH_STAY_PENALTY: f32 = -0.5;

#[derive(Clone, Copy, Debug)]
pub struct MatchedTick {
	/// Matched global polygon index, or `None` if Viterbi chose the `OFF_MESH` sentinel `∅`.
	pub poly: Option<u32>,
	/// Interpolated exact 3D Z on the matched polygon (or `0.0` if `OFF_MESH`).
	pub z: f32,
	/// XY distance to matched polygon (`0.0` if inside).
	pub dist_xy: f32,
	/// Number of candidate floor hypotheses `|S_t|` at this tick (`>= 2` = multi-story stack).
	pub stack_size: u8,
	/// True if transition from previous matched tick was an unconnected short horizontal gap.
	pub gap_from_prev: bool,
	/// True if transition from previous matched tick was a falling-assisted downward jump.
	pub fall_from_prev: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct ViterbiConfig {
	pub use_npc_anchors: bool,
	pub use_wmo_subzone: bool,
	pub use_indoors: bool,
}

impl Default for ViterbiConfig {
	fn default() -> Self {
		Self { use_npc_anchors: true, use_wmo_subzone: true, use_indoors: true }
	}
}

/// Reusable thread-local scratch buffers for zero-allocation Viterbi decoding.
pub struct ViterbiScratch {
	pub astar: LocalAStarScratch,
	cands_cur: SmallVec<[CandidatePoly; 8]>,
	// Per tick, store candidate snapshots (`<= 8` candidates + 1 `OFF_MESH` slot = 9 states max).
	states_poly: Vec<[Option<u32>; 9]>,
	states_z: Vec<[f32; 9]>,
	states_dist: Vec<[f32; 9]>,
	states_cnt: Vec<u8>, // includes the trailing `OFF_MESH` state at index `cnt - 1`
	backptr: Vec<[u8; 9]>,
	gap_flag: Vec<[u8; 9]>, // bit0 = gap_from_prev, bit1 = fall_from_prev
}

impl ViterbiScratch {
	pub fn new() -> Self {
		Self {
			astar: LocalAStarScratch::new(),
			cands_cur: SmallVec::new(),
			states_poly: Vec::with_capacity(256),
			states_z: Vec::with_capacity(256),
			states_dist: Vec::with_capacity(256),
			states_cnt: Vec::with_capacity(256),
			backptr: Vec::with_capacity(256),
			gap_flag: Vec::with_capacity(256),
		}
	}

	pub fn clear_astar_cache(&mut self) {
		self.astar.clear_cache();
	}
}

impl Default for ViterbiScratch {
	fn default() -> Self {
		Self::new()
	}
}

/// Compute emission log-likelihood `E(t, p)` for a telemetry sample on candidate polygon `p`.
#[inline]
pub fn emission_log_prob(tick: &TrackTick, cand: &CandidatePoly, wmo_slice: &[u16], pass1_voters: Option<&[u16]>, stack_total_voters: u32, stack_k: usize, cfg: ViterbiConfig) -> f32 {
	// 1. XY snap offset: `-0.35 * dist_xy^2`, clamped at `-6.0`.
	let mut score = (-0.35 * cand.dist_xy * cand.dist_xy).max(-6.0);

	// 2. Indoors signal (STRICTLY Undercity-safe: `indoors == false` is 0.0 neutral!).
	// On single-floor stacks (`stack_k == 1`), cap missing-indoor-tag penalty at -1.0 so
	// Forever-new buildings/caves lacking older grid-70532 indoor tags never bounce to OFF_MESH.
	if cfg.use_indoors && (tick.flags & FLAG_INDOORS) != 0 {
		if cand.indoor {
			score += 2.5;
		} else if stack_k >= 2 {
			score -= 3.5;
		} else {
			score -= 1.0;
		}
	}

	// 3. Swimming signal.
	if (tick.flags & FLAG_SWIMMING) != 0 {
		if cand.water {
			score += 4.0;
		} else if cand.near_water {
			score -= 1.0;
		} else {
			score -= 5.0;
		}
	} else if cand.water {
		score -= 3.0;
	}

	// 4. Localized `WMOAreaTable` subzone signal.
	if cfg.use_wmo_subzone && !wmo_slice.is_empty() && cand.wmo_area_id != 0 {
		if wmo_slice.contains(&cand.wmo_area_id) {
			score += 4.5;
		} else {
			score -= 4.0;
		}
	}

	// 5. Direct NPC interaction `±2 s` Z anchor (`spawnz.json`).
	if cfg.use_npc_anchors {
		if let Some(npc_z) = tick.npc_anchor_z {
			let dz = (cand.z - npc_z).abs();
			if dz <= 2.5 {
				score += 8.0;
			} else if dz >= 5.0 {
				score -= 8.0;
			}
		}
	}

	// 6. Pass-2 empirical occupancy prior (multi-story stacks `stack_k >= 2` only!).
	if stack_k >= 2 {
		if let Some(pv) = pass1_voters {
			let v = pv.get(cand.poly_idx as usize).copied().unwrap_or(0) as f32;
			let prior = ((v + 1.0) / (stack_total_voters as f32 + stack_k as f32)).ln();
			score += 0.8 * prior;
		}
	}

	// 7. Forward-compatible real client Z (if ever present).
	if let Some(rz) = tick.real_z {
		let dz = cand.z - rz;
		score += (-1.5 * dz * dz).max(-20.0);
	}

	score
}

/// Compute transition log-likelihood `T(prev -> cur)` and return `(log_prob, is_gap, is_fall)`.
#[inline]
pub fn transition_log_prob(
	mesh: &ContinentMesh,
	prev_tick: &TrackTick,
	cur_tick: &TrackTick,
	prev_poly: Option<u32>,
	prev_z: f32,
	cur_poly: Option<u32>,
	cur_z: f32,
	astar: &mut LocalAStarScratch,
) -> (f32, bool, bool) {
	match (prev_poly, cur_poly) {
		(None, None) => (OFF_MESH_STAY_PENALTY, false, false),
		(Some(_), None) | (None, Some(_)) => (OFF_MESH_EDGE_PENALTY, false, false),
		(Some(pa), Some(pb)) => {
			if pa == pb {
				return (0.0, false, false);
			}
			let dist_xy = (cur_tick.wx - prev_tick.wx).hypot(cur_tick.wy - prev_tick.wy);
			let dt = (cur_tick.t - prev_tick.t).max(0.1);
			let speed_avg = match (prev_tick.speed, cur_tick.speed) {
				(Some(a), Some(b)) => 0.5 * (a + b),
				(Some(a), None) => a,
				(None, Some(b)) => b,
				(None, None) => 7.0,
			};
			let d_expected = dist_xy.max(speed_avg * dt).max(1.0);
			// Add +30 yd centroid slack because large outdoor polygons (20-35 yd across) have
			// centroid-to-centroid lengths larger than point-to-point `dist_xy`, and use 1024
			// expansions so dense 150-triangle bridges/stairs never time out prematurely!
			let pa_p = &mesh.polys[pa as usize];
			let pb_p = &mesh.polys[pb as usize];
			let c_direct = crate::wrng::dist3d(pa_p.cx, pa_p.cy, pa_p.cz, pb_p.cx, pb_p.cy, pb_p.cz);
			let l_max = (1.8 * dist_xy + 30.0).max(c_direct * 1.4 + 18.0).max(45.0);

			if let Some(d_mesh) = astar.geodesic_cached(mesh, pa, pb, l_max, 1024) {
				let d_ref = d_expected.max(c_direct);
				let excess = (d_mesh - d_ref).max(0.0);
				let pen = -0.25 * excess * excess / d_ref.max(10.0);
				return (pen.max(-8.0), false, false);
			}

			let dz_down = prev_z - cur_z;
			let falling_any = ((prev_tick.flags | cur_tick.flags) & FLAG_FALLING) != 0;
			if dz_down > 2.0 && falling_any {
				return (-1.0, false, true);
			}
			if cur_z - prev_z > 3.0 {
				return (-14.0, false, false);
			}
			if dz_down.abs() <= 2.5 && dist_xy <= 14.0 {
				return (-5.5, true, false);
			}
			if dz_down.abs() <= 3.5 && dist_xy <= 45.0 {
				return (-7.5, false, false);
			}
			(-14.0, false, false)
		}
	}
}

/// Run exact 3D HMM/Viterbi map-matching on one contiguous track.
/// Writes `track.ticks.len()` entries into `out`.
pub fn match_track(mesh: &ContinentMesh, track: &Track, wmo_id_pool: &[u16], pass1_voters: Option<&[u16]>, cfg: ViterbiConfig, scratch: &mut ViterbiScratch, out: &mut Vec<MatchedTick>) {
	out.clear();
	let n = track.ticks.len();
	if n == 0 {
		return;
	}

	scratch.states_poly.clear();
	scratch.states_z.clear();
	scratch.states_dist.clear();
	scratch.states_cnt.clear();
	scratch.backptr.clear();
	scratch.gap_flag.clear();

	let mut dp_prev = [f32::NEG_INFINITY; 9];
	let mut dp_cur = [f32::NEG_INFINITY; 9];
	let mut prev_cnt = 0usize;

	for (ti, tick) in track.ticks.iter().enumerate() {
		scratch.cands_cur.clear();
		mesh.query_candidates(tick.wx, tick.wy, &mut scratch.cands_cur);
		let k = scratch.cands_cur.len().min(8);
		let cnt = k + 1; // last state `k` is `OFF_MESH` sentinel `∅`

		let wmo_slice = if tick.wmo_len > 0 {
			let s = tick.wmo_start as usize;
			let e = s + tick.wmo_len as usize;
			if e <= wmo_id_pool.len() {
				&wmo_id_pool[s..e]
			} else {
				&[]
			}
		} else {
			&[]
		};

		let stack_total_voters: u32 = if k >= 2 {
			if let Some(pv) = pass1_voters {
				scratch.cands_cur[..k].iter().map(|c| pv.get(c.poly_idx as usize).copied().unwrap_or(0) as u32).sum()
			} else {
				0
			}
		} else {
			0
		};

		let mut sp = [None; 9];
		let mut sz = [0.0f32; 9];
		let mut sd = [0.0f32; 9];
		let mut emis = [0.0f32; 9];

		for j in 0..k {
			let c = &scratch.cands_cur[j];
			sp[j] = Some(c.poly_idx);
			sz[j] = c.z;
			sd[j] = c.dist_xy;
			emis[j] = emission_log_prob(tick, c, wmo_slice, pass1_voters, stack_total_voters, k, cfg);
		}
		sp[k] = None;
		sz[k] = 0.0;
		sd[k] = 99.0;
		emis[k] = OFF_MESH_EMISSION;

		let mut bp = [0u8; 9];
		let mut gf = [0u8; 9];

		if ti == 0 {
			for j in 0..cnt {
				dp_cur[j] = emis[j];
				bp[j] = j as u8;
			}
		} else {
			let prev_tick = &track.ticks[ti - 1];
			let prev_sp = &scratch.states_poly[ti - 1];
			let prev_sz = &scratch.states_z[ti - 1];
			for j in 0..cnt {
				let mut best_val = f32::NEG_INFINITY;
				let mut best_i = 0u8;
				let mut best_gf = 0u8;
				for i in 0..prev_cnt {
					if !dp_prev[i].is_finite() {
						continue;
					}
					let (trans, is_gap, is_fall) = transition_log_prob(mesh, prev_tick, tick, prev_sp[i], prev_sz[i], sp[j], sz[j], &mut scratch.astar);
					let val = dp_prev[i] + trans + emis[j];
					if val > best_val {
						best_val = val;
						best_i = i as u8;
						best_gf = (is_gap as u8) | ((is_fall as u8) << 1);
					}
				}
				dp_cur[j] = best_val;
				bp[j] = best_i;
				gf[j] = best_gf;
			}
		}

		scratch.states_poly.push(sp);
		scratch.states_z.push(sz);
		scratch.states_dist.push(sd);
		scratch.states_cnt.push(cnt as u8);
		scratch.backptr.push(bp);
		scratch.gap_flag.push(gf);

		std::mem::swap(&mut dp_prev, &mut dp_cur);
		prev_cnt = cnt;
	}

	// Backtrack from best terminal state.
	let mut best_s = 0usize;
	let mut best_score = f32::NEG_INFINITY;
	for j in 0..prev_cnt {
		if dp_prev[j] > best_score {
			best_score = dp_prev[j];
			best_s = j;
		}
	}

	out.resize(n, MatchedTick { poly: None, z: 0.0, dist_xy: 99.0, stack_size: 0, gap_from_prev: false, fall_from_prev: false });

	let mut s = best_s;
	for ti in (0..n).rev() {
		let cnt = scratch.states_cnt[ti] as usize;
		let stack_size = cnt.saturating_sub(1) as u8;
		let gf = scratch.gap_flag[ti][s];
		out[ti] =
			MatchedTick { poly: scratch.states_poly[ti][s], z: scratch.states_z[ti][s], dist_xy: scratch.states_dist[ti][s], stack_size, gap_from_prev: (gf & 1) != 0, fall_from_prev: (gf & 2) != 0 };
		s = scratch.backptr[ti][s] as usize;
	}
}
