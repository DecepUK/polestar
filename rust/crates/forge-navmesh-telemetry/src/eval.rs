//! 80/20 Voter-Stratified Held-Out Evaluator (`eval-80-20.json`).
//!
//! Trains exclusively on the 80% established voters (`!holdout`), then evaluates strictly on
//! the unseen 20% established voters (`holdout`) with ZERO voter overlap:
//! - Snap coverage (overall, per-continent, Forever-new zones)
//! - Multi-floor accuracy vs ground-truth NPC `spawnz.json` anchors (blind Viterbi & runtime cascade vs naive 2D)
//! - Undercity `indoors == false` blind multi-floor accuracy
//! - Layer A held-out corridor overlap & lift
//! - Layer B held-out gap stitch coverage
//! - Layer C0 fatal-fall overlap (`MUST BE 0`!)
//! - Layer D level-banded hazard enrichment & level-60 zero-penalty verification
//! - Privacy firewall scan result

use std::collections::BTreeMap;

use rustc_hash::FxHashMap;
use serde::Serialize;
use smallvec::SmallVec;

use crate::desire::WALKED_SEED_MIN_VOTERS;
use crate::drops::{drop_matches_fatal, VETO_RADIUS_YD};
use crate::export::{MapOverlay, PrivacyCheckResult};
use crate::floors::FloorPriorEntry;
use crate::hazards::point_hits_hazard;
use crate::ingest::{is_capital, ParsedSession, FLAG_FALLING, FLAG_INDOORS, FLAG_SWIMMING};
use crate::viterbi::{match_track, MatchedTick, ViterbiConfig, ViterbiScratch};
use crate::wrng::{CandidatePoly, ContinentMesh};

pub const FOREVER_NEW_ZONES: [u32; 4] = [2548, 2482, 2521, 2652];
pub const UNDERCITY_UI_MAP: u32 = 1458;

#[derive(Default, Clone, Debug, Serialize)]
pub struct AccuracyBucket {
	pub total: u64,
	#[serde(rename = "naive2dCorrect")]
	pub naive2d_correct: u64,
	#[serde(rename = "cascadeCorrect")]
	pub cascade_correct: u64,
	#[serde(rename = "blindViterbiCorrect")]
	pub blind_viterbi_correct: u64,
	#[serde(rename = "naive2dPct")]
	pub naive2d_pct: f64,
	#[serde(rename = "cascadePct")]
	pub cascade_pct: f64,
	#[serde(rename = "blindViterbiPct")]
	pub blind_viterbi_pct: f64,
}

impl AccuracyBucket {
	pub fn finalize(&mut self) {
		if self.total > 0 {
			let d = self.total as f64;
			self.naive2d_pct = round2_f64(100.0 * self.naive2d_correct as f64 / d);
			self.cascade_pct = round2_f64(100.0 * self.cascade_correct as f64 / d);
			self.blind_viterbi_pct = round2_f64(100.0 * self.blind_viterbi_correct as f64 / d);
		}
	}

	pub fn merge(&mut self, other: &Self) {
		self.total += other.total;
		self.naive2d_correct += other.naive2d_correct;
		self.cascade_correct += other.cascade_correct;
		self.blind_viterbi_correct += other.blind_viterbi_correct;
	}
}

#[derive(Default, Clone, Debug, Serialize)]
pub struct SnapBucket {
	pub total: u64,
	pub snapped: u64,
	#[serde(rename = "snapPct")]
	pub snap_pct: f64,
}

impl SnapBucket {
	pub fn finalize(&mut self) {
		if self.total > 0 {
			self.snap_pct = round2_f64(100.0 * self.snapped as f64 / self.total as f64);
		}
	}
	pub fn merge(&mut self, other: &Self) {
		self.total += other.total;
		self.snapped += other.snapped;
	}
}

#[derive(Default, Clone, Debug, Serialize)]
pub struct LayerAEval {
	#[serde(rename = "heldoutCorridorSteps")]
	pub heldout_steps: u64,
	#[serde(rename = "inWalkedSeedsPct")]
	pub in_walked_seeds_pct: f64,
	#[serde(rename = "inDesireTier1PlusPct")]
	pub in_tier1_plus_pct: f64,
	#[serde(rename = "inDesireTier2PlusPct")]
	pub in_tier2_plus_pct: f64,
	#[serde(rename = "inDesireTier3Pct")]
	pub in_tier3_pct: f64,
	#[serde(rename = "meshDesireTier1PlusPct")]
	pub mesh_tier1_plus_pct: f64,
	#[serde(rename = "corridorLift")]
	pub corridor_lift: f64,
	#[serde(skip)]
	pub seed_hits: u64,
	#[serde(skip)]
	pub tier1_hits: u64,
	#[serde(skip)]
	pub tier2_hits: u64,
	#[serde(skip)]
	pub tier3_hits: u64,
}

#[derive(Default, Clone, Debug, Serialize)]
pub struct LayerCEval {
	#[serde(rename = "trainVerifiedDrops")]
	pub train_verified_drops: usize,
	#[serde(rename = "heldoutFatalFalls")]
	pub heldout_fatal_falls: usize,
	#[serde(rename = "trainVerifiedOverlappingHeldoutFatal")]
	pub train_verified_overlap_heldout_fatal: usize,
	#[serde(rename = "prodVerifiedOverlappingAllFatal")]
	pub prod_verified_overlap_all_fatal: usize,
	#[serde(rename = "heldoutFatalCoveredByTrainVeto")]
	pub heldout_fatal_covered_by_train_veto: usize,
}

#[derive(Default, Clone, Debug, Serialize)]
pub struct LayerDEval {
	#[serde(rename = "heldoutTransitBoutsInDiskAtOrBelowMaxLevel")]
	pub bouts_in_disk_active: u64,
	#[serde(rename = "heldoutTransitBoutsInDiskAboveMaxLevelIgnored")]
	pub bouts_in_disk_ignored_overlevel: u64,
	#[serde(rename = "heldoutTransitBoutsTotal")]
	pub bouts_total: u64,
	#[serde(rename = "heldoutCombatDeathsInDiskAtOrBelowMaxLevel")]
	pub deaths_in_disk_active: u64,
	#[serde(rename = "heldoutCombatDeathsTotal")]
	pub deaths_total: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct Eval8020Report {
	pub about: String,
	#[serde(rename = "splitSummary")]
	pub split_summary: SplitSummary,
	#[serde(rename = "snapCoverage")]
	pub snap_coverage: SnapBucket,
	#[serde(rename = "snapByContinent")]
	pub snap_by_continent: BTreeMap<String, SnapBucket>,
	#[serde(rename = "snapForeverNew")]
	pub snap_forever_new: SnapBucket,
	#[serde(rename = "multiFloorAll")]
	pub multi_floor_all: AccuracyBucket,
	#[serde(rename = "multiFloorCapitals")]
	pub multi_floor_capitals: AccuracyBucket,
	#[serde(rename = "multiFloorUndercity")]
	pub multi_floor_undercity: AccuracyBucket,
	#[serde(rename = "multiFloorNonCapitals")]
	pub multi_floor_non_capitals: AccuracyBucket,
	#[serde(rename = "layerA")]
	pub layer_a: LayerAEval,
	#[serde(rename = "layerC")]
	pub layer_c: LayerCEval,
	#[serde(rename = "layerD")]
	pub layer_d: LayerDEval,
	#[serde(rename = "privacyScan")]
	pub privacy_scan: PrivacyCheckResult,
}

#[derive(Default, Clone, Debug, Serialize)]
pub struct SplitSummary {
	#[serde(rename = "trainEstablishedVoters")]
	pub train_voters: usize,
	#[serde(rename = "holdoutEstablishedVoters")]
	pub holdout_voters: usize,
	#[serde(rename = "trainEstablishedSessions")]
	pub train_sessions: usize,
	#[serde(rename = "holdoutEstablishedSessions")]
	pub holdout_sessions: usize,
}

/// Lookup table of 80%-trained Layer E floor priors for fast runtime-cascade simulation.
pub struct TrainPriorLookup {
	/// `(tx, ty, cell8, wmo_area_id, indoors) -> z_primary`
	pub map: FxHashMap<(i16, i16, u8, u16, bool), f32>,
}

impl TrainPriorLookup {
	pub fn build(priors: &[FloorPriorEntry]) -> Self {
		let mut map = FxHashMap::with_capacity_and_hasher(priors.len(), Default::default());
		for p in priors {
			map.insert((p.tx, p.ty, p.cell8, p.wmo_area_id, p.indoors), p.z_primary);
		}
		Self { map }
	}

	pub fn lookup(&self, tx: i16, ty: i16, cell8: u8, wmo_ids: &[u16], indoors: bool) -> Option<f32> {
		for &w in wmo_ids {
			if indoors {
				if let Some(&z) = self.map.get(&(tx, ty, cell8, w, true)) {
					return Some(z);
				}
			}
			if let Some(&z) = self.map.get(&(tx, ty, cell8, w, false)) {
				return Some(z);
			}
		}
		if indoors {
			if let Some(&z) = self.map.get(&(tx, ty, cell8, 0, true)) {
				return Some(z);
			}
		}
		self.map.get(&(tx, ty, cell8, 0, false)).copied()
	}
}

/// Per-worker accumulator during held-out evaluation.
#[derive(Default)]
pub struct EvalAccum {
	pub snap_all: SnapBucket,
	pub snap_by_c: [SnapBucket; 3], // 0 -> EK, 1 -> Kal, 2 -> Zephras
	pub snap_forever_new: SnapBucket,
	pub mf_all: AccuracyBucket,
	pub mf_capitals: AccuracyBucket,
	pub mf_undercity: AccuracyBucket,
	pub mf_non_capitals: AccuracyBucket,
	pub layer_a: LayerAEval,
	pub layer_d: LayerDEval,
	pub heldout_fatal_sites: [Vec<[f32; 6]>; 3],
}

impl EvalAccum {
	pub fn merge(&mut self, other: &Self) {
		self.snap_all.merge(&other.snap_all);
		for i in 0..3 {
			self.snap_by_c[i].merge(&other.snap_by_c[i]);
			self.heldout_fatal_sites[i].extend_from_slice(&other.heldout_fatal_sites[i]);
		}
		self.snap_forever_new.merge(&other.snap_forever_new);
		self.mf_all.merge(&other.mf_all);
		self.mf_capitals.merge(&other.mf_capitals);
		self.mf_undercity.merge(&other.mf_undercity);
		self.mf_non_capitals.merge(&other.mf_non_capitals);
		self.layer_a.heldout_steps += other.layer_a.heldout_steps;
		self.layer_a.seed_hits += other.layer_a.seed_hits;
		self.layer_a.tier1_hits += other.layer_a.tier1_hits;
		self.layer_a.tier2_hits += other.layer_a.tier2_hits;
		self.layer_a.tier3_hits += other.layer_a.tier3_hits;
		self.layer_d.bouts_in_disk_active += other.layer_d.bouts_in_disk_active;
		self.layer_d.bouts_in_disk_ignored_overlevel += other.layer_d.bouts_in_disk_ignored_overlevel;
		self.layer_d.bouts_total += other.layer_d.bouts_total;
		self.layer_d.deaths_in_disk_active += other.layer_d.deaths_in_disk_active;
		self.layer_d.deaths_total += other.layer_d.deaths_total;
	}
}

#[inline]
pub fn continent_slot(map_id: u16) -> Option<usize> {
	match map_id {
		0 => Some(0),
		1 => Some(1),
		2991 => Some(2),
		_ => None,
	}
}

/// Evaluate one held-out established voter's session strictly against 80%-trained layers.
#[allow(clippy::too_many_arguments)]
pub fn eval_holdout_session(
	sess: &ParsedSession,
	meshes: &[ContinentMesh; 3],
	train_pass1_voters: &[Vec<u16>; 3],
	train_desire_counts: &[Vec<u16>; 3],
	train_desire_tiers: &[Vec<u8>; 3],
	train_priors: &[TrainPriorLookup; 3],
	train_overlays: &[&MapOverlay; 3],
	scratch: &mut ViterbiScratch,
	out: &mut EvalAccum,
) {
	let mut blind_matched: Vec<MatchedTick> = Vec::new();
	let mut cands: SmallVec<[CandidatePoly; 8]> = SmallVec::new();
	let blind_cfg = ViterbiConfig {
		use_npc_anchors: false, // STRICTLY BLIND: mask out ground-truth NPC Z anchors!
		use_wmo_subzone: true,
		use_indoors: true,
	};

	for tr in &sess.tracks {
		let Some(ci) = continent_slot(tr.c) else { continue };
		let mesh = &meshes[ci];

		match_track(mesh, tr, &sess.wmo_id_pool, Some(&train_pass1_voters[ci]), blind_cfg, scratch, &mut blind_matched);

		let desire_c = &train_desire_counts[ci];
		let desire_t = &train_desire_tiers[ci];

		for (ti, tick) in tr.ticks.iter().enumerate() {
			let m = &blind_matched[ti];
			out.snap_all.total += 1;
			out.snap_by_c[ci].total += 1;
			if FOREVER_NEW_ZONES.contains(&tick.ui_map_id) {
				out.snap_forever_new.total += 1;
			}
			if let Some(p_idx) = m.poly {
				out.snap_all.snapped += 1;
				out.snap_by_c[ci].snapped += 1;
				if FOREVER_NEW_ZONES.contains(&tick.ui_map_id) {
					out.snap_forever_new.snapped += 1;
				}

				// Layer A corridor overlap on grounded dry-ground non-falling ticks.
				if (tick.flags & (FLAG_SWIMMING | FLAG_FALLING)) == 0 {
					let v = desire_c[p_idx as usize];
					let tier = desire_t[p_idx as usize];
					out.layer_a.heldout_steps += 1;
					if v >= WALKED_SEED_MIN_VOTERS {
						out.layer_a.seed_hits += 1;
					}
					if tier >= 1 {
						out.layer_a.tier1_hits += 1;
					}
					if tier >= 2 {
						out.layer_a.tier2_hits += 1;
					}
					if tier >= 3 {
						out.layer_a.tier3_hits += 1;
					}
				}

				// Blind multi-floor accuracy against ground-truth `spawnz.json` NPC anchor!
				if m.stack_size >= 2 {
					if let Some(true_z) = tick.npc_anchor_z {
						mesh.query_candidates(tick.wx, tick.wy, &mut cands);
						if cands.len() >= 2 {
							// 1. Naive 2D baseline: `cands[0]` (closest XY polygon).
							let naive_ok = (cands[0].z - true_z).abs() <= 3.0;

							// 2. Runtime Layer E 6-tier cold-start cascade (`Spatial.lua` without track history):
							let wmo_slice = if tick.wmo_len > 0 {
								let s = tick.wmo_start as usize;
								let e = s + tick.wmo_len as usize;
								if e <= sess.wmo_id_pool.len() {
									&sess.wmo_id_pool[s..e]
								} else {
									&[]
								}
							} else {
								&[]
							};
							let cascade_z = simulate_runtime_cascade(mesh, tick.wx, tick.wy, (tick.flags & FLAG_INDOORS) != 0, wmo_slice, &cands, desire_t, &train_priors[ci]);
							let cascade_ok = (cascade_z - true_z).abs() <= 3.0;

							// 3. Full blind 3D Viterbi with 80%-trained Pass-2 prior.
							let vit_ok = (m.z - true_z).abs() <= 3.0;

							let add_acc = |b: &mut AccuracyBucket| {
								b.total += 1;
								if naive_ok {
									b.naive2d_correct += 1;
								}
								if cascade_ok {
									b.cascade_correct += 1;
								}
								if vit_ok {
									b.blind_viterbi_correct += 1;
								}
							};
							add_acc(&mut out.mf_all);
							if is_capital(tick.ui_map_id) {
								add_acc(&mut out.mf_capitals);
								if tick.ui_map_id == UNDERCITY_UI_MAP {
									add_acc(&mut out.mf_undercity);
								}
							} else {
								add_acc(&mut out.mf_non_capitals);
							}
						}
					}
				}
			}
		}
	}

	// Evaluate Layer D held-out transit aggro & deaths against 80%-trained hazard disks.
	for b in &sess.combat_bouts {
		if b.in_capital || b.had_progress {
			continue;
		}
		let is_transit = b.mounted_start || (!b.had_kill && !b.had_progress);
		if !is_transit {
			continue;
		}
		let Some(ci) = continent_slot(b.c) else { continue };
		out.layer_d.bouts_total += 1;
		let mesh = &meshes[ci];
		mesh.query_candidates(b.wx, b.wy, &mut cands);
		let wz = cands.first().map_or(0.0, |c| c.z);
		let disks = &train_overlays[ci].hazards;
		if point_hits_hazard(disks, b.wx, b.wy, wz, b.player_lvl).is_some() {
			out.layer_d.bouts_in_disk_active += 1;
		} else if point_hits_hazard(disks, b.wx, b.wy, wz, 1).is_some() {
			// Point sits in a low-level disk, cleanly IGNORED because `player_lvl > maxLevel`!
			out.layer_d.bouts_in_disk_ignored_overlevel += 1;
		}
	}

	for d in &sess.deaths {
		if d.after_falling_10s || !d.in_combat || d.killer.is_none() || is_capital(d.ui_map_id) {
			continue;
		}
		let Some(ci) = continent_slot(d.c) else { continue };
		out.layer_d.deaths_total += 1;
		let mesh = &meshes[ci];
		mesh.query_candidates(d.wx, d.wy, &mut cands);
		let wz = cands.first().map_or(0.0, |c| c.z);
		if point_hits_hazard(&train_overlays[ci].hazards, d.wx, d.wy, wz, d.player_lvl).is_some() {
			out.layer_d.deaths_in_disk_active += 1;
		}
	}
}

/// Simulate the 6-tier runtime Layer E cold-start cascade.
#[allow(clippy::too_many_arguments)]
fn simulate_runtime_cascade(mesh: &ContinentMesh, wx: f32, wy: f32, indoors: bool, wmo_slice: &[u16], cands: &[CandidatePoly], desire_tiers: &[u8], priors: &TrainPriorLookup) -> f32 {
	// Tier 2: Exact WMO subzone unique match.
	if !wmo_slice.is_empty() {
		let mut matched_wmo: SmallVec<[&CandidatePoly; 4]> = SmallVec::new();
		for c in cands {
			if c.wmo_area_id != 0 && wmo_slice.contains(&c.wmo_area_id) {
				matched_wmo.push(c);
			}
		}
		if matched_wmo.len() == 1 {
			return matched_wmo[0].z;
		}
	}

	// Tier 4: Conditional `D.floorPriors` lookup.
	let (tx, ty) = mesh.tile_of_world(wx, wy);
	let cell8 = mesh.cell8_of_world(tx, ty, wx, wy);
	if let Some(pz) = priors.lookup(tx, ty, cell8, wmo_slice, indoors) {
		let mut best = cands[0].z;
		let mut best_dz = f32::INFINITY;
		for c in cands {
			let dz = (c.z - pz).abs();
			if dz < best_dz {
				best_dz = dz;
				best = c.z;
			}
		}
		if best_dz <= 3.5 {
			return best;
		}
	}

	// Tier 5: Indoors flag (Undercity-safe: only indoors==true prefers covered!) + Layer A `desireTier`.
	let mut best_c = &cands[0];
	let mut best_score = i32::MIN;
	for c in cands {
		let tier = desire_tiers[c.poly_idx as usize] as i32;
		let ind_bonus = if indoors {
			if c.indoor {
				4
			} else {
				-4
			}
		} else {
			0
		};
		let s = ind_bonus + tier * 3 - (c.dist_xy as i32);
		if s > best_score {
			best_score = s;
			best_c = c;
		}
	}
	best_c.z
}

pub fn check_drop_fatal_overlap(verified: &[crate::drops::VerifiedDropEntry], fatal_sites: &[[f32; 6]]) -> usize {
	let mut hits = 0usize;
	for d in verified {
		let overlaps = fatal_sites.iter().any(|f| drop_matches_fatal(d.sx, d.sy, d.sz, d.ex, d.ey, d.ez, f, VETO_RADIUS_YD));
		if overlaps {
			hits += 1;
		}
	}
	hits
}

pub fn count_fatal_covered_by_veto(vetos: &[crate::drops::VetoDropEntry], fatal_sites: &[[f32; 6]]) -> usize {
	let mut covered = 0usize;
	for f in fatal_sites {
		let hit = vetos.iter().any(|v| drop_matches_fatal(v.sx, v.sy, v.sz, v.ex, v.ey, v.ez, f, v.radius));
		if hit {
			covered += 1;
		}
	}
	covered
}

pub fn round2_f64(v: f64) -> f64 {
	(v * 100.0).round() / 100.0
}
