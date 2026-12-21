//! Layer A — Crowd-Proven Corridors ("Desire Lines") & `walkedSeeds`.
//!
//! Counts distinct established voters per `(map, tx, ty, rawPolyIdx)` across grounded,
//! dry-ground, non-falling Viterbi-matched corridors (including reconstructed shortest 3D
//! polygon paths between consecutive ticks so narrow doorways/slivers receive full support).
//!
//! Local-percentile tier scaling (per `10x10` WRNG-tile / 1-ADT macro-cell):
//! - Quiet zones (`p90 <= 50` across `v >= 3` walked polys): exact `5 / 15 / 50`.
//! - Busy cities & hubs (`p90 > 50`):
//!   - Tier 3: `v >= max(50, round(0.65 * p90))`
//!   - Tier 2: `v >= max(15, round(0.30 * p90))`
//!   - Tier 1: `v >= max(5, round(0.12 * p90))`
//! - `walkedSeeds`: `>= 4` grounded non-falling established voters (for `prune.rs`).

use rustc_hash::{FxHashMap, FxHashSet};

use crate::wrng::ContinentMesh;

pub const TIER1_MIN_VOTERS: u16 = 5;
pub const TIER2_MIN_VOTERS: u16 = 15;
pub const TIER3_MIN_VOTERS: u16 = 50;
pub const P90_SAMPLE_MIN_VOTERS: u16 = 3;
pub const WALKED_SEED_MIN_VOTERS: u16 = 4;

#[inline]
pub fn thresholds_for_p90(p90: u16) -> (u16, u16, u16) {
	if p90 <= TIER3_MIN_VOTERS {
		(TIER1_MIN_VOTERS, TIER2_MIN_VOTERS, TIER3_MIN_VOTERS)
	} else {
		let p = p90 as f64;
		let t1 = TIER1_MIN_VOTERS.max((0.12 * p).round() as u16);
		let t2 = TIER2_MIN_VOTERS.max((0.30 * p).round() as u16);
		let t3 = TIER3_MIN_VOTERS.max((0.65 * p).round() as u16);
		(t1, t2, t3)
	}
}

#[inline]
pub fn tier_from_voters_with_thresholds(v: u16, t1: u16, t2: u16, t3: u16) -> u8 {
	if v >= t3 {
		3
	} else if v >= t2 {
		2
	} else if v >= t1 {
		1
	} else {
		0
	}
}

#[inline]
pub fn tier_from_voters(v: u16) -> u8 {
	tier_from_voters_with_thresholds(v, TIER1_MIN_VOTERS, TIER2_MIN_VOTERS, TIER3_MIN_VOTERS)
}

#[inline]
pub fn macro_cell_of_tile(tx: i16, ty: i16) -> (i16, i16) {
	(tx.div_euclid(10), ty.div_euclid(10))
}

/// Per-continent dense distinct-voter counts (1 `u16` per kept ground polygon).
pub struct DesireAccum {
	pub counts: Vec<u16>,
}

impl DesireAccum {
	pub fn new(n_polys: usize) -> Self {
		Self { counts: vec![0u16; n_polys] }
	}

	/// Merge one established voter's deduplicated grounded polygon set into the global counts.
	pub fn merge_voter(&mut self, polys: &FxHashSet<u32>) {
		for &p in polys {
			let slot = &mut self.counts[p as usize];
			*slot = slot.saturating_add(1);
		}
	}

	/// Compute per-polygon desire tiers (`0..=3`) using `10x10`-tile local `p90` scaling.
	pub fn compute_tiers(&self, mesh: &ContinentMesh) -> Vec<u8> {
		let mut cell_vals: FxHashMap<(i16, i16), Vec<u16>> = FxHashMap::default();
		for (pi, &v) in self.counts.iter().enumerate() {
			if v >= P90_SAMPLE_MIN_VOTERS {
				let tile = &mesh.tiles[mesh.polys[pi].tile_idx as usize];
				cell_vals.entry(macro_cell_of_tile(tile.tx, tile.ty)).or_default().push(v);
			}
		}

		let mut cell_thresh: FxHashMap<(i16, i16), (u16, u16, u16)> = FxHashMap::with_capacity_and_hasher(cell_vals.len(), Default::default());
		for (cell, mut vals) in cell_vals {
			vals.sort_unstable();
			let idx = ((vals.len() - 1) as f64 * 0.90).round() as usize;
			let p90 = vals[idx];
			cell_thresh.insert(cell, thresholds_for_p90(p90));
		}

		let mut tiers = vec![0u8; self.counts.len()];
		for (pi, &v) in self.counts.iter().enumerate() {
			if v >= TIER1_MIN_VOTERS {
				let tile = &mesh.tiles[mesh.polys[pi].tile_idx as usize];
				let (t1, t2, t3) = cell_thresh.get(&macro_cell_of_tile(tile.tx, tile.ty)).copied().unwrap_or((TIER1_MIN_VOTERS, TIER2_MIN_VOTERS, TIER3_MIN_VOTERS));
				tiers[pi] = tier_from_voters_with_thresholds(v, t1, t2, t3);
			}
		}
		tiers
	}

	/// Export `(tx, ty, rawPolyIdx, tier)` for `tier >= 1` and `(tx, ty, rawPolyIdx)` for `walkedSeeds` (`>= 4`).
	pub fn finalize(&self, mesh: &ContinentMesh) -> (Vec<(i16, i16, u16, u8)>, Vec<(i16, i16, u16)>, DesireStats) {
		let tiers = self.compute_tiers(mesh);
		let mut desire = Vec::new();
		let mut seeds = Vec::new();
		let mut stats = DesireStats { total_polys: mesh.polys.len(), ..Default::default() };
		for (pi, &v) in self.counts.iter().enumerate() {
			if v >= WALKED_SEED_MIN_VOTERS {
				let p = &mesh.polys[pi];
				let tile = &mesh.tiles[p.tile_idx as usize];
				seeds.push((tile.tx, tile.ty, p.raw_poly_idx));
				stats.walked_seeds += 1;
			}
			let tier = tiers[pi];
			if tier >= 1 {
				let p = &mesh.polys[pi];
				let tile = &mesh.tiles[p.tile_idx as usize];
				desire.push((tile.tx, tile.ty, p.raw_poly_idx, tier));
				match tier {
					1 => stats.tier1 += 1,
					2 => stats.tier2 += 1,
					3 => stats.tier3 += 1,
					_ => {}
				}
			}
		}
		desire.sort_unstable();
		seeds.sort_unstable();
		(desire, seeds, stats)
	}
}

#[derive(Default, Debug, Clone)]
pub struct DesireStats {
	pub total_polys: usize,
	pub walked_seeds: usize,
	pub tier1: usize,
	pub tier2: usize,
	pub tier3: usize,
}
