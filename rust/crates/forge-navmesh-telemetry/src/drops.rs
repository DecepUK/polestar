//! Layer C — Empirical Safe One-Way Drops & Lethal Drop Vetoes.
//!
//! - Extracts contiguous `FLAG_FALLING` episodes (merging `<= 1.0 s` micro-gaps), recovering
//!   upper-lip launch polygons when Viterbi snapped `run_start` onto the lower landing floor.
//! - Classifies outcome (`FATAL_FALL`, `COMBAT_DEATH`, `LIKELY_DAMAGED`, `CLEAN_SURVIVED`).
//! - Merges nearby drop buckets (`<= 10 yd` source & landing XY, `|dz| <= 5 yd`) with exact
//!   per-voter deduplication and medoid / observed-inlier lip snapping (`r_xy = 6.0, r_z = 4.5`).
//! - Tier C0 (Lethal Drop Veto): `>= 2` established `FATAL_FALL` voters OR (`>= 1` fatal voter and
//!   `fatal_rate > 1.5%`) -> `vetoDrops`. Counts unestablished `FATAL_FALL` too for hard safety.
//! - Tier C1 (Safe `2.0..14.57 yd` dry or `2.0..50.0 yd` water drops): `0` fatal falls across ALL
//!   voters, `0` combat deaths, not matching any C0 veto/fatal fall at matching height,
//!   `>= 4` established clean voters, `>= 2` non-mitigated classes, `d_xy <= 26 yd`, saves `>= 20 yd`.
//! - Tier C2 (Non-lethal `14.57..25.0 yd` crowd shortcuts): `0` fatal falls across ALL voters,
//!   `0` combat deaths, `dmgFrac = 0.018 * h - 0.2426 <= 0.25`, `>= 6` established clean voters,
//!   `>= 4` non-mitigated voters, `>= 3` non-mitigated classes (`>= 2` pure no-mit if `h > 20 yd`),
//!   take rate `>= 15%`, saves `>= max(45 yd, 3 * h)`.

use rustc_hash::{FxHashMap, FxHashSet};
use serde::Serialize;

use crate::ingest::{CharClass, DeathEvent, Track, FLAG_FALLING, FLAG_SWIMMING};
use crate::viterbi::MatchedTick;
use crate::wrng::{dist3d, ContinentMesh, LocalAStarScratch, AREA_BODEN, AREA_WASSER};

pub const SAFE_FALL_YD: f32 = 14.57;
pub const FALL_MAX_YD: f32 = 58.0;
pub const FALL_MAX_DMG_FRAC: f32 = 0.80;
pub const WATER_FALL_MAX_YD: f32 = 50.0;
pub const MAX_DROP_DXY_YD: f32 = 38.0;
pub const VETO_RADIUS_YD: f32 = 8.0;
pub const VETO_Z_TOL_YD: f32 = 10.0;
pub const CLUSTER_MERGE_XY_YD: f32 = 10.0;
pub const CLUSTER_MERGE_Z_YD: f32 = 5.0;

pub const OBS_ESTABLISHED: u8 = 1 << 0;
pub const OBS_CLEAN: u8 = 1 << 1;
pub const OBS_DAMAGED: u8 = 1 << 2;
pub const OBS_FATAL: u8 = 1 << 3;
pub const OBS_COMBAT_DEATH: u8 = 1 << 4;
pub const OBS_TO_WATER: u8 = 1 << 5;

/// Check whether a candidate drop `(sx, sy, sz) -> (ex, ey, ez)` matches a recorded fatal fall
/// `f = [fsx, fsy, fsz, fex, fey, fez]` at matching source lip elevation (so a high-altitude
/// fatal fall landing in a plaza never vetoes a safe lower-deck drop landing in the same plaza).
#[inline]
pub fn drop_matches_fatal(sx: f32, sy: f32, sz: f32, ex: f32, ey: f32, ez: f32, f: &[f32; 6], radius: f32) -> bool {
	let r2 = radius * radius;
	let ds = (f[0] - sx).powi(2) + (f[1] - sy).powi(2);
	let de = (f[3] - ex).powi(2) + (f[4] - ey).powi(2);
	if (f[2] - sz).abs() > VETO_Z_TOL_YD {
		return false;
	}
	if ds <= r2 && de <= r2 {
		return true;
	}
	// Same-height drop lip & matching landing floor with slightly wider landing scatter.
	let r_wide2 = (radius * 1.5) * (radius * 1.5);
	ds <= r2 && de <= r_wide2 && (f[5] - ez).abs() <= VETO_Z_TOL_YD
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct DropKey {
	pub fx: i32,
	pub fy: i32,
	pub fz: i32,
	pub tx: i32,
	pub ty: i32,
	pub tz: i32,
}

impl DropKey {
	#[inline]
	pub fn from_endpoints(sx: f32, sy: f32, sz: f32, ex: f32, ey: f32, ez: f32) -> Self {
		Self {
			fx: (sx / 8.0).floor() as i32,
			fy: (sy / 8.0).floor() as i32,
			fz: (sz / 4.0).floor() as i32,
			tx: (ex / 8.0).floor() as i32,
			ty: (ey / 8.0).floor() as i32,
			tz: (ez / 4.0).floor() as i32,
		}
	}
}

/// 16-yd neighborhood descent pair `(from_b16, to_b16)` for Tier C2 crowd take-rate denominator.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct DescentPairKey {
	pub fx: i32,
	pub fy: i32,
	pub tx: i32,
	pub ty: i32,
}

impl DescentPairKey {
	#[inline]
	pub fn from_xy(sx: f32, sy: f32, ex: f32, ey: f32) -> Self {
		Self { fx: (sx / 16.0).floor() as i32, fy: (sy / 16.0).floor() as i32, tx: (ex / 16.0).floor() as i32, ty: (ey / 16.0).floor() as i32 }
	}
}

#[derive(Clone, Copy, Debug, Default)]
pub struct VoterDropObs {
	pub clean_survived: bool,
	pub likely_damaged: bool,
	pub fatal_fall: bool,
	pub combat_death: bool,
	pub non_mit_mask: u16,
	pub pure_no_mit_mask: u16,
	pub to_water: bool,
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
}

#[derive(Default)]
pub struct VoterLayerC {
	pub drops: FxHashMap<DropKey, VoterDropObs>,
	/// Non-falling steep descents (`z_from - z_to > 14 yd` within `60 s`) for Tier C2 take-rate.
	pub walked_descents: FxHashSet<DescentPairKey>,
	/// All fatal fall positions `(sx, sy, sz, ex, ey, ez)` for 100% C0 overlap checking!
	pub fatal_sites: Vec<[f32; 6]>,
}

impl VoterLayerC {
	pub fn clear(&mut self) {
		self.drops.clear();
		self.walked_descents.clear();
		self.fatal_sites.clear();
	}
}

/// Compact per-voter observation stored inside a drop bucket for exact post-merge voter dedup
/// and medoid / observed-inlier cliff-lip snapping.
#[derive(Clone, Copy, Debug)]
pub struct DropVoterRec {
	pub voter_id: u32,
	pub flags: u8,
	pub non_mit_mask: u16,
	pub pure_no_mit_mask: u16,
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
}

#[derive(Default, Clone, Debug)]
pub struct DropClusterAccum {
	pub records: Vec<DropVoterRec>,
	pub sum_sx: f64,
	pub sum_sy: f64,
	pub sum_sz: f64,
	pub sum_ex: f64,
	pub sum_ey: f64,
	pub sum_ez: f64,
	pub cnt: u32,
}

#[derive(Default)]
pub struct LayerCAccum {
	pub drops: FxHashMap<DropKey, DropClusterAccum>,
	pub walked_descents: FxHashMap<DescentPairKey, u32>,
	/// Every recorded `FATAL_FALL` landing/source pair across ALL voters (for hard C0 overlap guard).
	pub all_fatal_sites: Vec<[f32; 6]>,
}

impl LayerCAccum {
	pub fn merge_voter(&mut self, voter_id: u32, local: &VoterLayerC, established: bool) {
		// Hard safety rule: ALL fatal falls (including unestablished) feed C0 veto safety!
		if !local.fatal_sites.is_empty() {
			self.all_fatal_sites.extend_from_slice(&local.fatal_sites);
		}
		for (&dk, obs) in &local.drops {
			if !established && !obs.fatal_fall {
				continue;
			}
			let e = self.drops.entry(dk).or_default();
			let mut flags = 0u8;
			if established {
				flags |= OBS_ESTABLISHED;
			}
			if obs.clean_survived {
				flags |= OBS_CLEAN;
			}
			if obs.likely_damaged {
				flags |= OBS_DAMAGED;
			}
			if obs.fatal_fall {
				flags |= OBS_FATAL;
			}
			if obs.combat_death {
				flags |= OBS_COMBAT_DEATH;
			}
			if obs.to_water {
				flags |= OBS_TO_WATER;
			}
			e.records.push(DropVoterRec {
				voter_id,
				flags,
				non_mit_mask: if established && obs.clean_survived { obs.non_mit_mask } else { 0 },
				pure_no_mit_mask: if established && obs.clean_survived { obs.pure_no_mit_mask } else { 0 },
				sx: obs.sx,
				sy: obs.sy,
				sz: obs.sz,
				ex: obs.ex,
				ey: obs.ey,
				ez: obs.ez,
			});
			if established || (obs.fatal_fall && e.cnt == 0) {
				e.sum_sx += obs.sx as f64;
				e.sum_sy += obs.sy as f64;
				e.sum_sz += obs.sz as f64;
				e.sum_ex += obs.ex as f64;
				e.sum_ey += obs.ey as f64;
				e.sum_ez += obs.ez as f64;
				e.cnt += 1;
			}
		}
		if established {
			for &dp in &local.walked_descents {
				*self.walked_descents.entry(dp).or_default() += 1;
			}
		}
	}
}

/// Extract falling episodes + non-falling steep descents from one Viterbi-matched track.
pub fn extract_track_layer_c(mesh: &ContinentMesh, track: &Track, matched: &[MatchedTick], class: CharClass, session_deaths: &[DeathEvent], astar: &mut LocalAStarScratch, out: &mut VoterLayerC) {
	let n = track.ticks.len();
	if n == 0 {
		return;
	}

	// Prefix sum of `FLAG_FALLING` ticks so `walked_descents` strictly excludes jumping/falling spans!
	let mut falling_prefix: Vec<u32> = Vec::with_capacity(n + 1);
	falling_prefix.push(0);
	for tk in &track.ticks {
		let prev = *falling_prefix.last().unwrap();
		falling_prefix.push(prev + u32::from((tk.flags & FLAG_FALLING) != 0));
	}

	// Track strictly non-falling descents `> 14 yd` within `60 s` for Tier C2 crowd take-rate denominator.
	let mut win_start = 0usize;
	for i in 0..n {
		if matched[i].poly.is_none() || (track.ticks[i].flags & FLAG_FALLING) != 0 {
			continue;
		}
		let ti = track.ticks[i].t;
		while win_start < i && ti - track.ticks[win_start].t > 60.0 {
			win_start += 1;
		}
		// Sample every ~4th anchor tick to keep this strictly O(n).
		if i.is_multiple_of(4) {
			for j in (win_start..i).step_by(4) {
				if matched[j].poly.is_some() && (track.ticks[j].flags & FLAG_FALLING) == 0 && falling_prefix[i + 1] == falling_prefix[j] && matched[j].z - matched[i].z > 14.0 {
					let dp = DescentPairKey::from_xy(track.ticks[j].wx, track.ticks[j].wy, track.ticks[i].wx, track.ticks[i].wy);
					if dp.fx != dp.tx || dp.fy != dp.ty {
						out.walked_descents.insert(dp);
					}
				}
			}
		}
	}

	let mut i = 0usize;
	while i < n {
		if (track.ticks[i].flags & FLAG_FALLING) == 0 {
			i += 1;
			continue;
		}
		// Contiguous falling run, merging micro-gaps `<= 1.0 s`.
		let run_start = i;
		let mut run_end = i;
		let mut j = i + 1;
		while j < n {
			if (track.ticks[j].flags & FLAG_FALLING) != 0 {
				run_end = j;
				j += 1;
			} else if track.ticks[j].t - track.ticks[run_end].t <= 1.0 {
				j += 1;
			} else {
				break;
			}
		}

		let t_start = track.ticks[run_start].t;
		let t_end = track.ticks[run_end].t;

		// Find last grounded tick `<= 4.0 s` before `t_start`.
		let mut prev_grounded: Option<usize> = None;
		for k in (0..run_start).rev() {
			if t_start - track.ticks[k].t > 4.0 {
				break;
			}
			if (track.ticks[k].flags & FLAG_FALLING) == 0 && matched[k].poly.is_some() {
				prev_grounded = Some(k);
				break;
			}
		}

		// Prefer `run_start` itself (exact cliff-lip tick when `IsFalling()` flips true) ONLY if
		// Viterbi did NOT already snap `run_start` onto the lower landing floor!
		// Use a `3.5 yd` drop margin (or explicit `fall_from_prev`) so gentle downhill slopes
		// don't erroneously pull `from_idx` back to an earlier tick 20+ yd uphill.
		let from_idx = match (matched[run_start].poly, prev_grounded) {
			(Some(_), Some(pk)) => {
				if matched[run_start].fall_from_prev || matched[pk].z > matched[run_start].z + 3.5 {
					Some(pk)
				} else {
					Some(run_start)
				}
			}
			(Some(_), None) => Some(run_start),
			(None, Some(pk)) => Some(pk),
			(None, None) => None,
		};

		// First grounded/water matched polygon `<= 5.0 s` after `t_end`.
		let mut to_idx = None;
		for k in (run_end + 1)..n {
			if track.ticks[k].t - t_end > 5.0 {
				break;
			}
			if (track.ticks[k].flags & FLAG_FALLING) == 0 && matched[k].poly.is_some() {
				to_idx = Some(k);
				break;
			}
		}

		// Check for death within `[t_start, t_end + 10.0 s]`.
		let mut near_death: Option<&DeathEvent> = None;
		if let Some(ref td) = track.terminal_death {
			if td.t >= t_start && td.t <= t_end + 10.0 {
				near_death = Some(td);
			}
		}
		if near_death.is_none() {
			for d in session_deaths {
				if d.c == track.c && d.t >= t_start && d.t <= t_end + 10.0 {
					near_death = Some(d);
					break;
				}
			}
		}

		let Some(fi) = from_idx else {
			i = run_end + 1;
			continue;
		};
		let p_from = matched[fi].poly.unwrap();
		let sx = track.ticks[fi].wx;
		let sy = track.ticks[fi].wy;
		let sz = matched[fi].z;

		let (ex, ey, ez, to_water, p_to_opt) = if let Some(ti) = to_idx {
			let p_to = matched[ti].poly.unwrap();
			let water = mesh.polys[p_to as usize].is_water() || (track.ticks[ti].flags & FLAG_SWIMMING) != 0;
			(track.ticks[ti].wx, track.ticks[ti].wy, matched[ti].z, water, Some(p_to))
		} else if let Some(d) = near_death {
			// Fatal fall where player died mid-air or at landing before next grounded tick!
			let dz_snap = mesh.snap_3d(d.wx, d.wy, sz - 15.0, 7.0, 80.0);
			let ez = dz_snap.map_or(sz - 15.0, |p| mesh.polys[p as usize].cz);
			let water = dz_snap.is_some_and(|p| mesh.polys[p as usize].is_water());
			(d.wx, d.wy, ez, water, dz_snap)
		} else {
			i = run_end + 1;
			continue;
		};

		let h = sz - ez;
		let d_xy = (ex - sx).hypot(ey - sy);

		// Classify empirical outcome.
		let (is_fatal_fall, is_combat_death) = if let Some(d) = near_death {
			if d.killer.is_none() || !d.in_combat {
				(true, false)
			} else {
				(false, true)
			}
		} else {
			(false, false)
		};

		// Discard trivial bunny-hops (`h < 2.0 yd` unless fatal OR bridging a `>= 3.0 yd` unwalkable seam).
		let bridges_seam = d_xy >= 3.0 && p_to_opt.is_some_and(|pt| pt != p_from && astar.geodesic_cached(mesh, p_from, pt, (d_xy * 2.5).max(15.0), 96).is_none());
		if !is_fatal_fall && h < 2.0 && !bridges_seam {
			i = run_end + 1;
			continue;
		}

		if is_fatal_fall {
			out.fatal_sites.push([sx, sy, sz, ex, ey, ez]);
		}

		// Check `LIKELY_DAMAGED`: no death, 0 combat in `[t_start - 15, t_end + 15]`, and `rest` within 15s.
		let mut any_combat = false;
		for k in 0..n {
			let tk = &track.ticks[k];
			if tk.t >= t_start - 15.0 && tk.t <= t_end + 15.0 && tk.in_combat {
				any_combat = true;
				break;
			}
		}
		let rested_after = track.rest_times.iter().any(|&rt| rt >= t_end && rt <= t_end + 15.0);
		let is_likely_damaged = !is_fatal_fall && !is_combat_death && !any_combat && rested_after;

		// Check `CLEAN_SURVIVED`: no death, no post-fall rest, continued moving >= 10 yd after landing.
		let continued_10yd = to_idx.is_some_and(|ti| {
			let mut moved = 0.0f32;
			let mut k = ti;
			while k + 1 < n {
				let d = (track.ticks[k + 1].wx - track.ticks[k].wx).hypot(track.ticks[k + 1].wy - track.ticks[k].wy);
				moved += d;
				if moved >= 10.0 {
					return true;
				}
				k += 1;
			}
			false
		});
		// For zero-damage drops (`<= SAFE_FALL_YD`) require no post-fall rest; for higher non-lethal crowd
		// drops, surviving with zero deaths and continuing `>= 10 yd` proves the drop is non-lethal even if
		// the player ate food afterwards.
		let is_clean_survived = !is_fatal_fall && !is_combat_death && continued_10yd && (h > SAFE_FALL_YD || !is_likely_damaged);

		let dk = DropKey::from_endpoints(sx, sy, sz, ex, ey, ez);
		let entry = out.drops.entry(dk).or_insert(VoterDropObs { sx, sy, sz, ex, ey, ez, ..Default::default() });
		entry.fatal_fall |= is_fatal_fall;
		entry.combat_death |= is_combat_death;
		entry.likely_damaged |= is_likely_damaged;
		entry.clean_survived |= is_clean_survived;
		entry.to_water |= to_water;
		if is_clean_survived {
			if class.is_non_mitigated() {
				entry.non_mit_mask |= class.bit();
			}
			if class.is_pure_no_fall_mit() {
				entry.pure_no_mit_mask |= class.bit();
			}
		}

		i = run_end + 1;
	}
}

#[derive(Clone, Debug, Serialize)]
pub struct VetoDropEntry {
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
	pub radius: f32,
}

#[derive(Clone, Debug, Serialize)]
pub struct VerifiedDropEntry {
	pub sx: f32,
	pub sy: f32,
	pub sz: f32,
	pub ex: f32,
	pub ey: f32,
	pub ez: f32,
	pub kind: String, // "safe" | "water" | "crowd"
}

#[derive(Default, Debug, Clone)]
pub struct LayerCStats {
	pub veto_drops: usize,
	pub verified_safe: usize,
	pub verified_water: usize,
	pub verified_crowd: usize,
	pub total_fatal_sites: usize,
}

fn round2(v: f32) -> f32 {
	(v * 100.0).round() / 100.0
}

struct MergedDropCluster {
	// Fixed anchor from highest-support seed bucket (prevents single-linkage drift along cliffs).
	anchor_sx: f32,
	anchor_sy: f32,
	anchor_sz: f32,
	anchor_ex: f32,
	anchor_ey: f32,
	anchor_ez: f32,
	records: Vec<DropVoterRec>,
}

struct DedupedDropStats {
	clean_voters: u32,
	est_fatal_voters: u32,
	all_fatal_voters: u32,
	total_attempt_voters: u32,
	combat_death_voters: u32,
	non_mit_voters: u32,
	pure_no_mit_voters: u32,
	non_mit_classes: u16,
	water_votes: u32,
	mean_sx: f32,
	mean_sy: f32,
	mean_sz: f32,
	mean_ex: f32,
	mean_ey: f32,
	mean_ez: f32,
	clean_obs: Vec<DropVoterRec>,
}

fn dedup_cluster(cluster: &MergedDropCluster) -> DedupedDropStats {
	let mut recs = cluster.records.clone();
	recs.sort_unstable_by_key(|r| r.voter_id);

	let mut dedup: Vec<DropVoterRec> = Vec::with_capacity(recs.len());
	for r in recs {
		if let Some(last) = dedup.last_mut() {
			if last.voter_id == r.voter_id {
				// Combine flags/masks for same voter across merged adjacent buckets; prefer clean obs coords.
				let last_clean = (last.flags & OBS_CLEAN) != 0 && (last.flags & (OBS_FATAL | OBS_COMBAT_DEATH)) == 0;
				let cur_clean = (r.flags & OBS_CLEAN) != 0 && (r.flags & (OBS_FATAL | OBS_COMBAT_DEATH)) == 0;
				if cur_clean && !last_clean {
					last.sx = r.sx;
					last.sy = r.sy;
					last.sz = r.sz;
					last.ex = r.ex;
					last.ey = r.ey;
					last.ez = r.ez;
				}
				last.flags |= r.flags;
				last.non_mit_mask |= r.non_mit_mask;
				last.pure_no_mit_mask |= r.pure_no_mit_mask;
				continue;
			}
		}
		dedup.push(r);
	}

	let mut clean_voters = 0u32;
	let mut est_fatal_voters = 0u32;
	let mut all_fatal_voters = 0u32;
	let mut total_attempt_voters = 0u32;
	let mut combat_death_voters = 0u32;
	let mut non_mit_voters = 0u32;
	let mut pure_no_mit_voters = 0u32;
	let mut non_mit_classes = 0u16;
	let mut water_votes = 0u32;
	let mut sum_sx = 0.0f64;
	let mut sum_sy = 0.0f64;
	let mut sum_sz = 0.0f64;
	let mut sum_ex = 0.0f64;
	let mut sum_ey = 0.0f64;
	let mut sum_ez = 0.0f64;
	let mut mean_cnt = 0u32;
	let mut clean_obs = Vec::new();

	for r in dedup {
		let est = (r.flags & OBS_ESTABLISHED) != 0;
		let fatal = (r.flags & OBS_FATAL) != 0;
		let combat_death = (r.flags & OBS_COMBAT_DEATH) != 0;
		let clean = (r.flags & OBS_CLEAN) != 0 && !fatal && !combat_death;
		let to_water = (r.flags & OBS_TO_WATER) != 0;

		if fatal {
			all_fatal_voters += 1;
			if est {
				est_fatal_voters += 1;
			}
		}
		if est {
			total_attempt_voters += 1;
			if combat_death {
				combat_death_voters += 1;
			}
			if to_water {
				water_votes += 1;
			}
			if clean {
				clean_voters += 1;
				if r.non_mit_mask != 0 {
					non_mit_voters += 1;
					non_mit_classes |= r.non_mit_mask;
				}
				if r.pure_no_mit_mask != 0 {
					pure_no_mit_voters += 1;
				}
				clean_obs.push(r);
			}
			sum_sx += r.sx as f64;
			sum_sy += r.sy as f64;
			sum_sz += r.sz as f64;
			sum_ex += r.ex as f64;
			sum_ey += r.ey as f64;
			sum_ez += r.ez as f64;
			mean_cnt += 1;
		} else if fatal && mean_cnt == 0 {
			sum_sx += r.sx as f64;
			sum_sy += r.sy as f64;
			sum_sz += r.sz as f64;
			sum_ex += r.ex as f64;
			sum_ey += r.ey as f64;
			sum_ez += r.ez as f64;
			mean_cnt += 1;
		}
	}

	let (mean_sx, mean_sy, mean_sz, mean_ex, mean_ey, mean_ez) = if mean_cnt > 0 {
		let inv = 1.0 / mean_cnt as f64;
		((sum_sx * inv) as f32, (sum_sy * inv) as f32, (sum_sz * inv) as f32, (sum_ex * inv) as f32, (sum_ey * inv) as f32, (sum_ez * inv) as f32)
	} else {
		(cluster.anchor_sx, cluster.anchor_sy, cluster.anchor_sz, cluster.anchor_ex, cluster.anchor_ey, cluster.anchor_ez)
	};

	DedupedDropStats {
		clean_voters,
		est_fatal_voters,
		all_fatal_voters,
		total_attempt_voters,
		combat_death_voters,
		non_mit_voters,
		pure_no_mit_voters,
		non_mit_classes,
		water_votes,
		mean_sx,
		mean_sy,
		mean_sz,
		mean_ex,
		mean_ey,
		mean_ez,
		clean_obs,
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

/// Tighten a drop's `(p_from, p_to)` along each deck's connected walkable corridor toward the true
/// cliff/bridge lip and landing spot so 4s recording-cadence strides (`18..26 yd`) snap right to
/// the real ledge edge (`~3..12 yd`) without wandering onto a different elevation or off the line.
#[allow(clippy::too_many_arguments)]
fn tighten_drop_endpoints(mesh: &ContinentMesh, p_from: u32, sx: f32, sy: f32, sz: f32, p_to: u32, ex: f32, ey: f32, ez: f32, req_end_area: u8) -> (u32, f32, f32, f32, u32, f32, f32, f32) {
	let raw_dxy = (ex - sx).hypot(ey - sy);
	if raw_dxy <= 6.0 {
		return (p_from, sx, sy, sz, p_to, ex, ey, ez);
	}
	let seg_dx = ex - sx;
	let seg_dy = ey - sy;
	let seg_len2 = (seg_dx * seg_dx + seg_dy * seg_dy).max(1e-6);

	let collect_deck = |seed: u32, oz: f32, req_area: u8| -> Vec<u32> {
		let mut out = Vec::with_capacity(48);
		out.push(seed);
		let mut head = 0usize;
		while head < out.len() && out.len() < 48 {
			let cur = out[head];
			head += 1;
			for &nb in mesh.poly_neighbors(cur) {
				if out.contains(&nb) {
					continue;
				}
				let p = &mesh.polys[nb as usize];
				if p.area != req_area || (p.cz - oz).abs() > 2.5 {
					continue;
				}
				let proj_t = ((p.cx - sx) * seg_dx + (p.cy - sy) * seg_dy) / seg_len2;
				if !(-0.15..=1.15).contains(&proj_t) {
					continue;
				}
				if point_to_segment_xy(p.cx, p.cy, sx, sy, ex, ey) > 8.0 {
					continue;
				}
				out.push(nb);
				if out.len() >= 48 {
					break;
				}
			}
		}
		out
	};

	let deck_from = collect_deck(p_from, sz, AREA_BODEN);
	let deck_to = collect_deck(p_to, ez, req_end_area);

	// Prefer pairs whose XY separation is at least ~2.5 yd (clean forward leap past lip/overhang),
	// minimizing XY distance while preserving the observed deck heights within ±2.5 yd.
	let mut best_score = f32::INFINITY;
	let mut best: Option<(u32, f32, f32, f32, u32, f32, f32, f32)> = None;

	for &u in &deck_from {
		for &v in &deck_to {
			if u == v {
				continue;
			}
			let pv = &mesh.polys[v as usize];
			let (ux1, uy1, _) = mesh.poly_closest_point_inside(u, pv.cx, pv.cy);
			let (vx1, vy1, _) = mesh.poly_closest_point_inside(v, ux1, uy1);
			let (ux2, uy2, uz2) = mesh.poly_closest_point_inside(u, vx1, vy1);
			let (vx2, vy2, vz2) = mesh.poly_closest_point_inside(v, ux2, uy2);

			let pu = &mesh.polys[u as usize];
			let uz = uz2.clamp(pu.cz - 3.5, pu.cz + 3.5);
			let vz = vz2.clamp(pv.cz - 3.5, pv.cz + 3.5);
			if (uz - sz).abs() > 2.5 || (vz - ez).abs() > 2.5 {
				continue;
			}
			let h = uz - vz;
			if h <= 2.0 {
				continue;
			}
			if point_to_segment_xy(ux2, uy2, sx, sy, ex, ey) > 7.5 || point_to_segment_xy(vx2, vy2, sx, sy, ex, ey) > 7.5 {
				continue;
			}
			let dxy = (vx2 - ux2).hypot(vy2 - uy2);
			// Small penalty if landing ducks directly beneath lip (`< 2.0 yd`), favoring clean `2..6 yd` leaps.
			let overhang_pen = if dxy < 2.0 { (2.0 - dxy) * 4.0 } else { 0.0 };
			let score = dxy + overhang_pen;
			if score < best_score {
				best_score = score;
				best = Some((u, ux2, uy2, uz, v, vx2, vy2, vz));
			}
		}
	}

	if let Some(res) = best {
		let tight_dxy = (res.5 - res.1).hypot(res.6 - res.2);
		if tight_dxy <= raw_dxy + 0.5 {
			return res;
		}
	}
	(p_from, sx, sy, sz, p_to, ex, ey, ez)
}

/// Rank observed endpoints `(sx, sy, sz, ex, ey, ez)` starting with the exact medoid,
/// followed by nearest inliers in ascending distance from the medoid.
fn rank_medoid_inliers(obs: &[DropVoterRec]) -> Vec<usize> {
	let m = obs.len();
	if m <= 1 {
		return (0..m).collect();
	}
	let step = (m / 64).max(1);
	let mut best_idx = 0usize;
	let mut best_cost = f64::INFINITY;
	for i in 0..m {
		let a = &obs[i];
		let mut cost = 0.0f64;
		let mut j = 0usize;
		while j < m {
			let b = &obs[j];
			cost += dist3d(a.sx, a.sy, a.sz, b.sx, b.sy, b.sz) as f64 + dist3d(a.ex, a.ey, a.ez, b.ex, b.ey, b.ez) as f64;
			j += step;
		}
		if cost < best_cost {
			best_cost = cost;
			best_idx = i;
		}
	}
	let med = &obs[best_idx];
	let mut order: Vec<(usize, f32)> = (0..m)
		.map(|i| {
			let o = &obs[i];
			let d = dist3d(o.sx, o.sy, o.sz, med.sx, med.sy, med.sz) + dist3d(o.ex, o.ey, o.ez, med.ex, med.ey, med.ez);
			(i, d)
		})
		.collect();
	order.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
	order.into_iter().map(|(i, _)| i).collect()
}

impl LayerCAccum {
	pub fn finalize(&self, mesh: &ContinentMesh) -> (Vec<VetoDropEntry>, Vec<VerifiedDropEntry>, LayerCStats) {
		let mut vetos = Vec::new();
		let mut verified = Vec::new();
		let mut stats = LayerCStats { total_fatal_sites: self.all_fatal_sites.len(), ..Default::default() };

		// 1. Merge nearby raw `8x8x4` drop buckets (`<= 10 yd` source & landing XY, `|dz| <= 5 yd`)
		// using an O(N) spatial hash grid keyed on `(sx/10, sy/10, sz/5)`.
		let mut raw_buckets: Vec<(f32, f32, f32, f32, f32, f32, &DropClusterAccum)> = self
			.drops
			.values()
			.filter(|d| d.cnt > 0 && !d.records.is_empty())
			.map(|d| {
				let inv = 1.0 / d.cnt as f64;
				((d.sum_sx * inv) as f32, (d.sum_sy * inv) as f32, (d.sum_sz * inv) as f32, (d.sum_ex * inv) as f32, (d.sum_ey * inv) as f32, (d.sum_ez * inv) as f32, d)
			})
			.collect();

		raw_buckets.sort_by(|a, b| {
			b.6.records.len().cmp(&a.6.records.len()).then(a.0.total_cmp(&b.0)).then(a.1.total_cmp(&b.1)).then(a.2.total_cmp(&b.2)).then(a.3.total_cmp(&b.3)).then(a.4.total_cmp(&b.4))
		});

		let mut merged: Vec<MergedDropCluster> = Vec::with_capacity(raw_buckets.len() / 2 + 1);
		let mut grid: FxHashMap<(i32, i32, i32), Vec<usize>> = FxHashMap::default();
		let merge_r2 = CLUSTER_MERGE_XY_YD * CLUSTER_MERGE_XY_YD;

		for (sx, sy, sz, ex, ey, ez, bucket) in raw_buckets {
			let gx = (sx / CLUSTER_MERGE_XY_YD).floor() as i32;
			let gy = (sy / CLUSTER_MERGE_XY_YD).floor() as i32;
			let gz = (sz / CLUSTER_MERGE_Z_YD).floor() as i32;

			let mut best_match: Option<(usize, f32)> = None;
			for dx in -1..=1 {
				for dy in -1..=1 {
					for dz in -1..=1 {
						if let Some(indices) = grid.get(&(gx + dx, gy + dy, gz + dz)) {
							for &ci in indices {
								let c = &merged[ci];
								if (c.anchor_sz - sz).abs() > CLUSTER_MERGE_Z_YD || (c.anchor_ez - ez).abs() > CLUSTER_MERGE_Z_YD {
									continue;
								}
								let ds2 = (c.anchor_sx - sx).powi(2) + (c.anchor_sy - sy).powi(2);
								if ds2 > merge_r2 {
									continue;
								}
								let de2 = (c.anchor_ex - ex).powi(2) + (c.anchor_ey - ey).powi(2);
								if de2 > merge_r2 {
									continue;
								}
								let score = ds2 + de2;
								if best_match.is_none_or(|b| score < b.1) {
									best_match = Some((ci, score));
								}
							}
						}
					}
				}
			}

			if let Some((ci, _)) = best_match {
				merged[ci].records.extend_from_slice(&bucket.records);
			} else {
				let ci = merged.len();
				merged.push(MergedDropCluster { anchor_sx: sx, anchor_sy: sy, anchor_sz: sz, anchor_ex: ex, anchor_ey: ey, anchor_ez: ez, records: bucket.records.clone() });
				grid.entry((gx, gy, gz)).or_default().push(ci);
			}
		}

		// Deduplicate exact distinct voters per merged cluster.
		let mut deduped: Vec<DedupedDropStats> = merged.iter().map(dedup_cluster).collect();

		// 2. Tier C0: Lethal Drop Veto (all-voter safety bias).
		for d in &deduped {
			let total = d.total_attempt_voters.max(d.all_fatal_voters).max(1);
			let fatal_rate = d.all_fatal_voters as f32 / total as f32;
			let is_veto = d.est_fatal_voters >= 2 || (d.all_fatal_voters >= 1 && fatal_rate > 0.015);
			if is_veto {
				vetos.push(VetoDropEntry {
					sx: round2(d.mean_sx),
					sy: round2(d.mean_sy),
					sz: round2(d.mean_sz),
					ex: round2(d.mean_ex),
					ey: round2(d.mean_ey),
					ez: round2(d.mean_ez),
					radius: VETO_RADIUS_YD,
				});
			}
		}
		vetos.sort_by(|a, b| a.sx.total_cmp(&b.sx).then(a.sy.total_cmp(&b.sy)).then(a.sz.total_cmp(&b.sz)));

		// Helper: check if `(sx, sy, sz) -> (ex, ey, ez)` overlaps ANY recorded fatal fall OR C0 veto at matching height!
		let near_any_fatal = |sx: f32, sy: f32, sz: f32, ex: f32, ey: f32, ez: f32| -> bool {
			for v in &vetos {
				if drop_matches_fatal(sx, sy, sz, ex, ey, ez, &[v.sx, v.sy, v.sz, v.ex, v.ey, v.ez], v.radius) {
					return true;
				}
			}
			for f in &self.all_fatal_sites {
				if drop_matches_fatal(sx, sy, sz, ex, ey, ez, f, VETO_RADIUS_YD) {
					return true;
				}
			}
			false
		};

		// Sort candidate clusters strongest-first so `(p_from, p_to)` dedup keeps highest-quorum cluster.
		deduped.sort_by(|a, b| b.clean_voters.cmp(&a.clean_voters).then(a.mean_sx.total_cmp(&b.mean_sx)).then(a.mean_sy.total_cmp(&b.mean_sy)).then(a.mean_sz.total_cmp(&b.mean_sz)));

		// 3. Tier C1 & C2: Verified Safe / Water / Non-Lethal Crowd Drops.
		let mut astar = LocalAStarScratch::new();
		let mut emitted_poly_pairs: FxHashSet<(u32, u32)> = FxHashSet::default();

		for d in &deduped {
			// HARD SAFETY INVARIANT: strictly ZERO fatal falls across ALL voters and ZERO combat deaths!
			if d.all_fatal_voters > 0 || d.combat_death_voters > 0 || d.clean_voters < 4 || d.clean_obs.is_empty() {
				continue;
			}
			// Reject entire cluster immediately if mean or medoid overlaps any fatal fall at matching height.
			if near_any_fatal(d.mean_sx, d.mean_sy, d.mean_sz, d.mean_ex, d.mean_ey, d.mean_ez) {
				continue;
			}

			let is_water = d.water_votes * 2 >= d.total_attempt_voters.max(1);
			let non_mit_class_cnt = d.non_mit_classes.count_ones();
			if non_mit_class_cnt < 2 {
				continue;
			}

			let order = rank_medoid_inliers(&d.clean_obs);
			let med = &d.clean_obs[order[0]];
			if near_any_fatal(med.sx, med.sy, med.sz, med.ex, med.ey, med.ez) {
				continue;
			}

			// Snap the medoid (or nearest real observed inlier endpoint if medoid was in mid-air over cliff edge)
			// onto real mesh lip/landing polygons (`r_xy = 6.0, r_z = 4.5`), then tighten along each deck toward
			// the true cliff/bridge lip so 4s recording-cadence strides resolve to crisp ledge-to-landing jumps.
			let end_area = if is_water { AREA_WASSER } else { AREA_BODEN };
			let mut snapped: Option<(u32, u32, f32, f32, f32, f32, f32, f32)> = None;
			for &idx in order.iter().take(16) {
				let o = &d.clean_obs[idx];
				let Some((pf_raw, sn_sx, sn_sy, sn_sz)) = mesh.snap_3d_lip(o.sx, o.sy, o.sz, 6.0, 4.5, Some(AREA_BODEN)) else {
					continue;
				};
				let Some((pt_raw, sn_ex, sn_ey, sn_ez)) = mesh.snap_3d_lip(o.ex, o.ey, o.ez, 6.0, 4.5, Some(end_area)) else {
					continue;
				};
				if pf_raw == pt_raw {
					continue;
				}
				let raw_dxy = (sn_ex - sn_sx).hypot(sn_ey - sn_sy);
				if sn_sz - sn_ez <= 2.0 || raw_dxy > MAX_DROP_DXY_YD {
					continue;
				}
				let (pf_idx, t_sx, t_sy, t_sz, pt_idx, t_ex, t_ey, t_ez) = tighten_drop_endpoints(mesh, pf_raw, sn_sx, sn_sy, sn_sz, pt_raw, sn_ex, sn_ey, sn_ez, end_area);
				if pf_idx == pt_idx {
					continue;
				}
				let rsx = round2(t_sx);
				let rsy = round2(t_sy);
				let rsz = round2(t_sz);
				let rex = round2(t_ex);
				let rey = round2(t_ey);
				let rez = round2(t_ez);
				let h = rsz - rez;
				let d_xy = (rex - rsx).hypot(rey - rsy);
				if h <= 2.0 || d_xy > MAX_DROP_DXY_YD {
					continue;
				}
				// Reject shallow gentle-slope bunny-hops (`angle < ~16.7 deg`, i.e., `h / d_xy < 0.30`).
				if h < 0.30 * d_xy {
					continue;
				}
				if near_any_fatal(rsx, rsy, rsz, rex, rey, rez) {
					continue;
				}
				snapped = Some((pf_idx, pt_idx, rsx, rsy, rsz, rex, rey, rez));
				break;
			}

			let Some((p_from, p_to, sx, sy, sz, ex, ey, ez)) = snapped else {
				continue;
			};
			if emitted_poly_pairs.contains(&(p_from, p_to)) {
				continue;
			}

			let h = sz - ez;
			let d_xy = (ex - sx).hypot(ey - sy);
			let pf = &mesh.polys[p_from as usize];
			let pt = &mesh.polys[p_to as usize];
			let c_direct = dist3d(pf.cx, pf.cy, pf.cz, pt.cx, pt.cy, pt.cz);

			if is_water && h <= WATER_FALL_MAX_YD {
				// Tier C1 water plunge (`2.0..50.0 yd`).
				if d.clean_voters >= 4 && non_mit_class_cnt >= 2 {
					let save_check = d_xy.max(c_direct) + 20.0;
					if astar.geodesic_cached(mesh, p_from, p_to, save_check, 1024).is_none() {
						emitted_poly_pairs.insert((p_from, p_to));
						verified.push(VerifiedDropEntry { sx, sy, sz, ex, ey, ez, kind: "water".to_string() });
						stats.verified_water += 1;
					}
				}
			} else if !is_water && h <= SAFE_FALL_YD {
				// Tier C1 safe zero-damage dry drop (`2.0..14.57 yd`).
				if d.clean_voters >= 4 && non_mit_class_cnt >= 2 {
					let save_check = d_xy.max(c_direct) + 20.0;
					if astar.geodesic_cached(mesh, p_from, p_to, save_check, 1024).is_none() {
						emitted_poly_pairs.insert((p_from, p_to));
						verified.push(VerifiedDropEntry { sx, sy, sz, ex, ey, ez, kind: "safe".to_string() });
						stats.verified_safe += 1;
					}
				}
			} else if !is_water && h > SAFE_FALL_YD && h <= FALL_MAX_YD {
				// Tier C2 non-lethal crowd-proven shortcut (`14.57..58.0 yd`, <= 80% HP, disabled in Roads/Safest/Escort/Hardcore).
				let dmg_frac = 0.018 * h - 0.2426;
				if dmg_frac > FALL_MAX_DMG_FRAC {
					continue;
				}
				if d.clean_voters < 4 || d.non_mit_voters < 3 || non_mit_class_cnt < 2 {
					continue;
				}
				if h > 20.0 && d.pure_no_mit_voters < 2 {
					continue;
				}
				// Crowd take rate `>= 10%`.
				let dp = DescentPairKey::from_xy(sx, sy, ex, ey);
				let walk_around = self.walked_descents.get(&dp).copied().unwrap_or(0);
				let take_rate = d.clean_voters as f32 / (d.clean_voters + walk_around).max(1) as f32;
				if take_rate < 0.10 {
					continue;
				}
				// Detour savings `>= max(25 yd, 1.5 * h)`.
				let need_save = d_xy.max(c_direct) + (25.0f32).max(1.5 * h);
				if astar.geodesic_cached(mesh, p_from, p_to, need_save, 1024).is_none() {
					emitted_poly_pairs.insert((p_from, p_to));
					verified.push(VerifiedDropEntry { sx, sy, sz, ex, ey, ez, kind: "crowd".to_string() });
					stats.verified_crowd += 1;
				}
			}
		}

		verified.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.sx.total_cmp(&b.sx)).then(a.sy.total_cmp(&b.sy)));
		stats.veto_drops = vetos.len();
		(vetos, verified, stats)
	}
}
