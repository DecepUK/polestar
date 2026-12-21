//! Layer E — Floor-Anchor Priors (`floorPriors`) & World-Wide `npc-floors-3d.json`.
//!
//! - `floorPriors`: Sparse conditional priors ONLY for genuinely bimodal multi-story stacks
//!   where `>= 2` vertically separated floors (`|dz| > 2.5 yd`) each have `>= 5` established voters.
//!   Emitted per `(tx, ty, cell8, wmoAreaId, indoors)` context with `>= 5` voters and `>= 65%` majority.
//!   Enforces Undercity `indoors == false` neutrality (`indoors == false` ticks never emit `indoors: true` priors).
//! - `npc-floors-3d.json`: World-wide NPC interaction floor aggregation (`>= 3` established voters,
//!   or `>= 5` on multi-floor columns, with `>= 75%` floor agreement within `5.0 yd`).

use rustc_hash::FxHashMap;
use serde::Serialize;

use crate::ingest::{Track, FLAG_INDOORS, FLAG_SWIMMING};
use crate::viterbi::MatchedTick;
use crate::wrng::ContinentMesh;

pub const BIMODAL_FLOOR_MIN_VOTERS: u32 = 5;
pub const PRIOR_MIN_VOTERS: u32 = 5;
pub const PRIOR_MIN_PCT: u8 = 65;
pub const FLOOR_CLUSTER_DZ: f32 = 2.5;

pub const NPC_PLACE_YD: f32 = 25.0;
pub const NPC_LEVEL_DZ: f32 = 5.0;
pub const NPC_MIN_VOTERS_SINGLE: usize = 3;
pub const NPC_MIN_VOTERS_MULTI: usize = 5;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct FloorContextKey {
	pub tile_idx: u32,
	pub cell8: u8,
	pub wmo_area_id: u16,
	pub indoors: bool,
}

#[derive(Default)]
pub struct VoterLayerE {
	/// Per `(tile_idx, cell8, wmo_area_id, indoors)` -> this voter's quantized Z observations (`round(z * 2)`).
	pub floor_obs: FxHashMap<FloorContextKey, Vec<i16>>,
	/// Per `(npc_id)` -> this voter's matched `(wx, wy, z)` observations at NPC interaction windows.
	pub npc_obs: FxHashMap<u32, Vec<(f32, f32, f32)>>,
}

impl VoterLayerE {
	pub fn clear(&mut self) {
		self.floor_obs.clear();
		self.npc_obs.clear();
	}
}

/// Global Layer E accumulator for one continent.
#[derive(Default)]
pub struct LayerEAccum {
	/// `(tile_idx, cell8)` -> `(wmo_area_id, indoors)` -> quantized Z (`round(z * 2)`) -> voter count.
	pub cell_contexts: FxHashMap<(u32, u8), FxHashMap<(u16, bool), FxHashMap<i16, u32>>>,
	/// `npc_id -> Vec<(wx, wy, z)>` (strictly 1 median `(wx, wy, z)` per established voter per 25-yd place!).
	pub npc_voter_points: FxHashMap<u32, Vec<(f32, f32, f32)>>,
}

fn median_i16(vals: &mut [i16]) -> i16 {
	vals.sort_unstable();
	vals[vals.len() / 2]
}

fn median_f32(vals: &mut [f32]) -> f32 {
	vals.sort_by(f32::total_cmp);
	vals[(vals.len() - 1) / 2]
}

impl LayerEAccum {
	pub fn merge_voter(&mut self, local: &mut VoterLayerE, established: bool) {
		if !established {
			return;
		}
		for (k, zs) in local.floor_obs.iter_mut() {
			if zs.is_empty() {
				continue;
			}
			let zq = median_i16(zs);
			*self.cell_contexts.entry((k.tile_idx, k.cell8)).or_default().entry((k.wmo_area_id, k.indoors)).or_default().entry(zq).or_default() += 1;
		}
		for (&npc_id, pts) in &local.npc_obs {
			if pts.is_empty() {
				continue;
			}
			// Group this single voter's observations for `npc_id` into 25-yd places so a voter
			// contributes at most 1 vote per NPC place!
			let mut places: Vec<Vec<(f32, f32, f32)>> = Vec::new();
			for &(wx, wy, z) in pts {
				if let Some(g) = places.iter_mut().find(|g| {
					let (gx, gy, _) = g[0];
					(gx - wx).hypot(gy - wy) <= NPC_PLACE_YD
				}) {
					g.push((wx, wy, z));
				} else {
					places.push(vec![(wx, wy, z)]);
				}
			}
			let out = self.npc_voter_points.entry(npc_id).or_default();
			for g in places {
				let mut xs: Vec<f32> = g.iter().map(|p| p.0).collect();
				let mut ys: Vec<f32> = g.iter().map(|p| p.1).collect();
				let mut zs: Vec<f32> = g.iter().map(|p| p.2).collect();
				// Take voter's most-matched 5-yd Z level median (matches `npcfloors.js`!).
				let best_z = dominant_level_median(&mut zs, NPC_LEVEL_DZ);
				out.push((median_f32(&mut xs), median_f32(&mut ys), best_z));
			}
		}
	}
}

/// Extract Layer E floor-stack occupancy and NPC interaction floor observations from one Viterbi-matched track.
pub fn extract_track_layer_e(mesh: &ContinentMesh, track: &Track, matched: &[MatchedTick], out: &mut VoterLayerE) {
	for (ti, tick) in track.ticks.iter().enumerate() {
		if (tick.flags & FLAG_SWIMMING) != 0 {
			continue;
		}
		let m = &matched[ti];
		let Some(p_idx) = m.poly else { continue };
		let poly = &mesh.polys[p_idx as usize];
		let tile = &mesh.tiles[poly.tile_idx as usize];
		let cell8 = mesh.cell8_of_world(tile.tx, tile.ty, tick.wx, tick.wy);
		if ((tile.multi_floor_mask >> cell8) & 1) == 0 {
			continue;
		}

		let zq = (m.z * 2.0).round() as i16;
		let is_indoors = (tick.flags & FLAG_INDOORS) != 0;
		let wmo = poly.wmo_area_id;

		// Always record general (`indoors = false` = ANY / outdoor-neutral) context so Undercity
		// (`IsIndoors() == false` 100%) builds clean floor priors!
		// When `is_indoors == true`, ALSO record the specific `indoors = true` context!
		let push_ctx = |map: &mut FxHashMap<FloorContextKey, Vec<i16>>, w: u16, ind: bool| {
			let v = map.entry(FloorContextKey { tile_idx: poly.tile_idx, cell8, wmo_area_id: w, indoors: ind }).or_default();
			if v.len() < 32 {
				v.push(zq);
			}
		};
		push_ctx(&mut out.floor_obs, 0, false);
		if is_indoors {
			push_ctx(&mut out.floor_obs, 0, true);
		}
		if wmo != 0 {
			push_ctx(&mut out.floor_obs, wmo, false);
			if is_indoors {
				push_ctx(&mut out.floor_obs, wmo, true);
			}
		}
	}

	// Collect NPC interaction windows where the track had >= 2 ticks and matched cleanly.
	if track.ticks.len() >= 2 {
		for w in &track.npc_windows {
			let idx = w.tick_idx as usize;
			if idx < matched.len() && matched[idx].poly.is_some() {
				out.npc_obs.entry(w.npc_id).or_default().push((w.wx, w.wy, matched[idx].z));
			}
		}
	}
}

#[derive(Clone, Debug, Serialize)]
pub struct FloorPriorEntry {
	pub tx: i16,
	pub ty: i16,
	pub cell8: u8,
	#[serde(rename = "wmoAreaId")]
	pub wmo_area_id: u16,
	pub indoors: bool,
	#[serde(rename = "zPrimary")]
	pub z_primary: f32,
	#[serde(rename = "probPct")]
	pub prob_pct: u8,
	#[serde(rename = "zSecondary")]
	pub z_secondary: f32,
}

#[derive(Clone, Debug, Serialize)]
pub struct NpcFloorEntry {
	pub npc: u32,
	pub c: u16,
	pub wx: f32,
	pub wy: f32,
	pub z: f32,
	pub people: usize,
	pub of: usize,
}

#[derive(Default, Debug, Clone)]
pub struct LayerEStats {
	pub bimodal_cells: usize,
	pub floor_priors: usize,
	pub npc_floors: usize,
}

/// Cluster weighted quantized Z counts (`zq = round(z * 2)`) into vertical levels separated by `> dz_yd`.
/// Returns `Vec<(weighted_mean_z, total_voters)>` sorted descending by `total_voters`.
fn cluster_z_hist(hist: &FxHashMap<i16, u32>, dz_yd: f32) -> Vec<(f32, u32)> {
	let mut items: Vec<(f32, u32)> = hist.iter().map(|(&zq, &c)| (zq as f32 * 0.5, c)).collect();
	if items.is_empty() {
		return Vec::new();
	}
	items.sort_by(|a, b| a.0.total_cmp(&b.0));

	let mut groups: Vec<(f64, u32, f32)> = Vec::new(); // (weighted_z_sum, count, last_z)
	for (z, cnt) in items {
		if let Some(last) = groups.last_mut() {
			if z - last.2 <= dz_yd {
				last.0 += z as f64 * cnt as f64;
				last.1 += cnt;
				last.2 = z;
				continue;
			}
		}
		groups.push((z as f64 * cnt as f64, cnt, z));
	}

	let mut out: Vec<(f32, u32)> = groups.into_iter().map(|(zsum, cnt, _)| ((zsum / cnt as f64) as f32, cnt)).collect();
	out.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.total_cmp(&b.0)));
	out
}

/// Cluster raw Z values into contiguous runs separated by `<= level_dz`, returning the median of the largest run.
fn dominant_level_median(zs: &mut [f32], level_dz: f32) -> f32 {
	zs.sort_by(f32::total_cmp);
	let mut best_start = 0usize;
	let mut best_len = 0usize;
	let mut cur_start = 0usize;
	for i in 1..=zs.len() {
		if i == zs.len() || zs[i] - zs[i - 1] > level_dz {
			let len = i - cur_start;
			if len > best_len {
				best_len = len;
				best_start = cur_start;
			}
			cur_start = i;
		}
	}
	let slice = &zs[best_start..best_start + best_len];
	slice[(slice.len() - 1) / 2]
}

fn round1(v: f32) -> f32 {
	(v * 10.0).round() / 10.0
}

fn round2(v: f32) -> f32 {
	(v * 100.0).round() / 100.0
}

impl LayerEAccum {
	pub fn finalize(&self, mesh: &ContinentMesh) -> (Vec<FloorPriorEntry>, Vec<NpcFloorEntry>, LayerEStats) {
		let mut priors = Vec::new();
		let mut bimodal_cells = 0usize;

		for (&(tile_idx, cell8), contexts) in &self.cell_contexts {
			// Check bimodality on the general `(wmo=0, indoors=false)` union across all contexts.
			let Some(all_hist) = contexts.get(&(0, false)) else {
				continue;
			};
			let all_levels = cluster_z_hist(all_hist, FLOOR_CLUSTER_DZ);
			if all_levels.len() < 2 || all_levels[0].1 < BIMODAL_FLOOR_MIN_VOTERS || all_levels[1].1 < BIMODAL_FLOOR_MIN_VOTERS {
				continue;
			}
			bimodal_cells += 1;
			let tile = &mesh.tiles[tile_idx as usize];
			let global_secondary_z = all_levels[1].0;

			for (&(wmo_area_id, indoors), hist) in contexts {
				let levels = cluster_z_hist(hist, FLOOR_CLUSTER_DZ);
				let total: u32 = levels.iter().map(|l| l.1).sum();
				if total < PRIOR_MIN_VOTERS || levels.is_empty() {
					continue;
				}
				let prob_pct = ((levels[0].1 as f32 * 100.0) / total as f32).round().clamp(0.0, 100.0) as u8;
				if prob_pct < PRIOR_MIN_PCT {
					continue;
				}
				let z_primary = round2(levels[0].0);
				let z_secondary = if levels.len() >= 2 {
					round2(levels[1].0)
				} else if (global_secondary_z - levels[0].0).abs() > FLOOR_CLUSTER_DZ {
					round2(global_secondary_z)
				} else {
					round2(all_levels[0].0)
				};

				priors.push(FloorPriorEntry { tx: tile.tx, ty: tile.ty, cell8, wmo_area_id, indoors, z_primary, prob_pct, z_secondary });
			}
		}

		priors.sort_by(|a, b| a.tx.cmp(&b.tx).then(a.ty.cmp(&b.ty)).then(a.cell8.cmp(&b.cell8)).then(a.wmo_area_id.cmp(&b.wmo_area_id)).then(a.indoors.cmp(&b.indoors)));

		// World-wide `npc-floors-3d.json` aggregation (`>= 3` voters single-floor, `>= 5` multi-floor, `>= 75%` agreement).
		let mut npc_floors = Vec::new();
		for (&npc_id, pts) in &self.npc_voter_points {
			if pts.len() < NPC_MIN_VOTERS_SINGLE {
				continue;
			}
			let mut places: Vec<Vec<(f32, f32, f32)>> = Vec::new();
			for &(wx, wy, z) in pts {
				if let Some(g) = places.iter_mut().find(|g| {
					let (gx, gy, _) = g[0];
					(gx - wx).hypot(gy - wy) <= NPC_PLACE_YD
				}) {
					g.push((wx, wy, z));
				} else {
					places.push(vec![(wx, wy, z)]);
				}
			}
			for g in places {
				let total = g.len();
				if total < NPC_MIN_VOTERS_SINGLE {
					continue;
				}
				let mut xs: Vec<f32> = g.iter().map(|p| p.0).collect();
				let mut ys: Vec<f32> = g.iter().map(|p| p.1).collect();
				let mut zs: Vec<f32> = g.iter().map(|p| p.2).collect();
				let med_x = median_f32(&mut xs);
				let med_y = median_f32(&mut ys);

				let min_v = if mesh.is_multi_floor_at(med_x, med_y) { NPC_MIN_VOTERS_MULTI } else { NPC_MIN_VOTERS_SINGLE };
				if total < min_v {
					continue;
				}

				// Cluster voters' Zs into levels within `5.0 yd`.
				zs.sort_by(f32::total_cmp);
				let mut best_start = 0usize;
				let mut best_len = 0usize;
				let mut cur_start = 0usize;
				for i in 1..=zs.len() {
					if i == zs.len() || zs[i] - zs[i - 1] > NPC_LEVEL_DZ {
						let len = i - cur_start;
						if len > best_len {
							best_len = len;
							best_start = cur_start;
						}
						cur_start = i;
					}
				}
				// `>= 75%` floor agreement AND `>= min_v` voters on the dominant floor.
				if best_len < min_v || best_len * 4 < total * 3 {
					continue;
				}
				let slice = &zs[best_start..best_start + best_len];
				let med_z = slice[(slice.len() - 1) / 2];
				npc_floors.push(NpcFloorEntry { npc: npc_id, c: mesh.map_id, wx: round1(med_x), wy: round1(med_y), z: round1(med_z), people: best_len, of: total });
			}
		}

		npc_floors.sort_by(|a, b| a.npc.cmp(&b.npc).then(a.c.cmp(&b.c)).then(a.wx.total_cmp(&b.wx)).then(a.wy.total_cmp(&b.wy)));

		let stats = LayerEStats { bimodal_cells, floor_priors: priors.len(), npc_floors: npc_floors.len() };
		(priors, npc_floors, stats)
	}
}
