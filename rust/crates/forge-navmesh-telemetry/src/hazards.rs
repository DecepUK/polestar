//! Layer D — Level-Banded Empirical Danger & Combat-Slowdown Heatmaps.
//!
//! - Intent-filtered transit aggro (mounted pulls + zero-kill/zero-progress bouts, excluding quest grinding & capital PvP)
//! - Positioned in-combat NPC deaths (weighted `3.0x` for elites / `+3` level delta; excluding fall deaths)
//! - Exposure normalization (`N_pass` traveling voters `>= 40 yd`) + Empirical Bayes shrinkage (`α_0 = 15, β_0 = 25`)
//! - Clustered minimal bounding hazard disks with `maxLevel = min(P80(victims)+5, P80(killers/elites)+6)` so
//!   a level 60 walks straight through low-level zones with zero penalty!

use rustc_hash::FxHashMap;
use serde::Serialize;

use crate::ingest::{CombatBout, DeathEvent, EliteSighting, Track, FLAG_SWIMMING};
use crate::viterbi::MatchedTick;
use crate::wrng::ContinentMesh;

pub const HAZARD_CELL_XY: f32 = 16.0;
pub const HAZARD_CELL_Z: f32 = 12.0;
pub const ALPHA_0: f32 = 15.0;
pub const BETA_0: f32 = 25.0;
pub const H_MIN_THRESHOLD: f32 = 0.15;
pub const MIN_PASS_VOTERS: u32 = 15;
pub const MIN_AGGRO_VOTERS: u32 = 5;
pub const MIN_ELITE_DEATH_VOTERS: u32 = 3;
pub const MAX_DISKS_PER_CONTINENT: usize = 1500;

#[inline]
pub fn level_band(lvl: u8) -> u8 {
	lvl.saturating_sub(1).min(59) / 5 // 0..=11 ([1..5] .. [56..60])
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct HazardCellKey {
	pub bx: i32,
	pub by: i32,
	pub bz: i32,
	pub band: u8,
}

impl HazardCellKey {
	#[inline]
	pub fn from_xyz_lvl(wx: f32, wy: f32, wz: f32, lvl: u8) -> Self {
		Self { bx: (wx / HAZARD_CELL_XY).floor() as i32, by: (wy / HAZARD_CELL_XY).floor() as i32, bz: (wz / HAZARD_CELL_Z).floor() as i32, band: level_band(lvl) }
	}
}

#[derive(Clone, Copy, Debug)]
pub struct VoterHazardObs {
	pub aggro_w: f32,
	pub death_w: f32,
	pub elite_death: bool,
	pub victim_lvl: u8,
	pub killer_lvl: u8,
	pub wx: f32,
	pub wy: f32,
	pub wz: f32,
	pub ui_map_id: u32,
}

#[derive(Default)]
pub struct VoterLayerD {
	pub pass_cells: FxHashMap<HazardCellKey, u32>, // key -> ui_map_id
	pub incidents: FxHashMap<HazardCellKey, VoterHazardObs>,
	pub elite_cells: FxHashMap<(i32, i32), Vec<u8>>, // 16-yd XY cell -> seen elite levels
}

impl VoterLayerD {
	pub fn clear(&mut self) {
		self.pass_cells.clear();
		self.incidents.clear();
		self.elite_cells.clear();
	}
}

#[derive(Clone, Debug, Default)]
pub struct HazardCellAccum {
	pub n_pass: u32,
	pub aggro_w_sum: f32,
	pub aggro_voters: u32,
	pub death_w_sum: f32,
	pub death_voters: u32,
	pub elite_death_voters: u32,
	pub ui_map_id: u32,
	pub sum_wx: f64,
	pub sum_wy: f64,
	pub sum_wz: f64,
	pub inc_cnt: u32,
	pub victim_lvls: Vec<u8>,
	pub killer_lvls: Vec<u8>,
}

#[derive(Default)]
pub struct LayerDAccum {
	pub cells: FxHashMap<HazardCellKey, HazardCellAccum>,
	/// Elite mob levels sighted per 16-yd XY bucket (used to refine `maxLevel` & `elite` flag).
	pub elite_sightings: FxHashMap<(i32, i32), Vec<u8>>,
}

impl LayerDAccum {
	pub fn merge_voter(&mut self, local: &VoterLayerD, established: bool) {
		if !established {
			return;
		}
		for (&ck, &ui_map_id) in &local.pass_cells {
			let e = self.cells.entry(ck).or_default();
			e.n_pass += 1;
			if e.ui_map_id == 0 {
				e.ui_map_id = ui_map_id;
			}
		}
		for (&ck, obs) in &local.incidents {
			let e = self.cells.entry(ck).or_default();
			if e.ui_map_id == 0 {
				e.ui_map_id = obs.ui_map_id;
			}
			if obs.aggro_w > 0.0 {
				e.aggro_w_sum += obs.aggro_w;
				e.aggro_voters += 1;
			}
			if obs.death_w > 0.0 {
				e.death_w_sum += obs.death_w;
				e.death_voters += 1;
				if obs.elite_death {
					e.elite_death_voters += 1;
				}
			}
			e.sum_wx += obs.wx as f64;
			e.sum_wy += obs.wy as f64;
			e.sum_wz += obs.wz as f64;
			e.inc_cnt += 1;
			if obs.victim_lvl > 0 && e.victim_lvls.len() < 128 {
				e.victim_lvls.push(obs.victim_lvl);
			}
			if obs.killer_lvl > 0 && e.killer_lvls.len() < 128 {
				e.killer_lvls.push(obs.killer_lvl);
			}
		}
		for (&xy, lvls) in &local.elite_cells {
			let e = self.elite_sightings.entry(xy).or_default();
			for &lv in lvls {
				if e.len() < 64 {
					e.push(lv);
				}
			}
		}
	}
}

/// Extract Layer D exposure (`N_pass`) from one Viterbi-matched traveling track.
pub fn extract_track_exposure_d(track: &Track, matched: &[MatchedTick], out: &mut VoterLayerD) {
	let n = track.ticks.len();
	if n < 2 {
		return;
	}
	// Check if track is a genuine transit track (total displacement `>= 40 yd`).
	let mut total_disp = 0.0f32;
	let first = &track.ticks[0];
	let last = &track.ticks[n - 1];
	let net_disp = (last.wx - first.wx).hypot(last.wy - first.wy);
	if net_disp < 40.0 {
		for i in 1..n {
			total_disp += (track.ticks[i].wx - track.ticks[i - 1].wx).hypot(track.ticks[i].wy - track.ticks[i - 1].wy);
			if total_disp >= 40.0 {
				break;
			}
		}
		if total_disp < 40.0 {
			return;
		}
	}

	for (ti, tick) in track.ticks.iter().enumerate() {
		if (tick.flags & FLAG_SWIMMING) != 0 {
			continue;
		}
		let m = &matched[ti];
		if m.poly.is_none() {
			continue;
		}
		let ck = HazardCellKey::from_xyz_lvl(tick.wx, tick.wy, m.z, tick.level);
		out.pass_cells.entry(ck).or_insert(tick.ui_map_id);
	}
}

/// Extract Layer D intent-filtered combat bouts, in-combat NPC deaths, and elite sightings.
pub fn extract_session_incidents_d(mesh: &ContinentMesh, bouts: &[CombatBout], deaths: &[DeathEvent], elites: &[EliteSighting], out: &mut VoterLayerD) {
	let map_id = mesh.map_id;
	let mut cands = smallvec::SmallVec::new();

	for b in bouts {
		if b.c != map_id || b.in_capital || b.had_progress {
			continue;
		}
		let weight = if b.mounted_start || (!b.had_kill && !b.had_progress) {
			1.0f32
		} else if b.had_kill && !b.had_quest_window_30s && b.dist_from_step > 30.0 {
			0.25f32
		} else {
			0.0f32
		};
		if weight <= 0.0 {
			continue;
		}
		mesh.query_candidates(b.wx, b.wy, &mut cands);
		let wz = cands.first().map_or(0.0, |c| c.z);
		let ck = HazardCellKey::from_xyz_lvl(b.wx, b.wy, wz, b.player_lvl);
		// Ensure a voter who got aggroed here also counts as passing through the cell.
		out.pass_cells.entry(ck).or_insert(b.ui_map_id);
		let entry = out.incidents.entry(ck).or_insert(VoterHazardObs {
			aggro_w: 0.0,
			death_w: 0.0,
			elite_death: false,
			victim_lvl: b.player_lvl,
			killer_lvl: 0,
			wx: b.wx,
			wy: b.wy,
			wz,
			ui_map_id: b.ui_map_id,
		});
		if weight > entry.aggro_w {
			entry.aggro_w = weight;
		}
	}

	for d in deaths {
		if d.c != map_id || d.after_falling_10s || !d.in_combat || d.killer.is_none() {
			continue;
		}
		if crate::ingest::is_capital(d.ui_map_id) {
			continue;
		}
		mesh.query_candidates(d.wx, d.wy, &mut cands);
		let wz = cands.first().map_or(0.0, |c| c.z);
		let ck = HazardCellKey::from_xyz_lvl(d.wx, d.wy, wz, d.player_lvl);
		out.pass_cells.entry(ck).or_insert(d.ui_map_id);
		let w = if d.killer_elite { 3.0f32 } else { 1.0f32 };
		let kl = d.killer_lvl.filter(|&l| l > 0 && l <= 65).map_or(0, |l| l as u8);
		let entry = out.incidents.entry(ck).or_insert(VoterHazardObs {
			aggro_w: 0.0,
			death_w: 0.0,
			elite_death: false,
			victim_lvl: d.player_lvl,
			killer_lvl: kl,
			wx: d.wx,
			wy: d.wy,
			wz,
			ui_map_id: d.ui_map_id,
		});
		if w > entry.death_w {
			entry.death_w = w;
		}
		entry.elite_death |= d.killer_elite;
		if kl > entry.killer_lvl {
			entry.killer_lvl = kl;
		}
	}

	for el in elites {
		if el.c != map_id {
			continue;
		}
		let bx = (el.wx / HAZARD_CELL_XY).floor() as i32;
		let by = (el.wy / HAZARD_CELL_XY).floor() as i32;
		let v = out.elite_cells.entry((bx, by)).or_default();
		if v.len() < 8 {
			v.push(el.level);
		}
	}
}

#[derive(Clone, Debug, Serialize)]
pub struct HazardDiskEntry {
	pub wx: f32,
	pub wy: f32,
	pub wz: f32,
	pub radius: f32,
	#[serde(rename = "maxLevel")]
	pub max_level: u8,
	pub severity: u8,
	pub elite: bool,
}

#[derive(Default, Debug, Clone)]
pub struct LayerDStats {
	pub active_cells: usize,
	pub disks: usize,
	pub elite_disks: usize,
}

fn p80(vals: &mut [u8]) -> Option<u8> {
	if vals.is_empty() {
		return None;
	}
	vals.sort_unstable();
	let idx = ((vals.len() * 80) / 100).min(vals.len() - 1);
	Some(vals[idx])
}

fn round2(v: f32) -> f32 {
	(v * 100.0).round() / 100.0
}

struct HotCell {
	key: HazardCellKey,
	wx: f32,
	wy: f32,
	wz: f32,
	score: f32,
	impact: f32,
	elite: bool,
	victim_lvls: Vec<u8>,
	killer_lvls: Vec<u8>,
}

impl LayerDAccum {
	pub fn finalize(&self) -> (Vec<HazardDiskEntry>, LayerDStats) {
		// 1. Compute per-(ui_map_id, band) zone baseline rates `(\bar{r}_z, \bar{d}_z)`.
		let mut zone_base: FxHashMap<(u32, u8), (f64, f64, f64)> = FxHashMap::default();
		let mut global_base: [(f64, f64, f64); 12] = [(0.0, 0.0, 0.0); 12];
		for (ck, c) in &self.cells {
			let np = c.n_pass as f64;
			let e = zone_base.entry((c.ui_map_id, ck.band)).or_insert((0.0, 0.0, 0.0));
			e.0 += np;
			e.1 += c.aggro_w_sum as f64;
			e.2 += c.death_w_sum as f64;
			let gb = &mut global_base[ck.band as usize];
			gb.0 += np;
			gb.1 += c.aggro_w_sum as f64;
			gb.2 += c.death_w_sum as f64;
		}

		// 2. Empirical Bayes shrinkage + excess hazard score `H(c, B)` (deterministic order).
		let mut cell_keys: Vec<HazardCellKey> = self.cells.keys().copied().collect();
		cell_keys.sort_unstable_by_key(|k| (k.bx, k.by, k.bz, k.band));
		let mut hot: Vec<HotCell> = Vec::new();
		for ck in cell_keys {
			let c = &self.cells[&ck];
			if c.n_pass < MIN_PASS_VOTERS || (c.aggro_voters < MIN_AGGRO_VOTERS && c.elite_death_voters < MIN_ELITE_DEATH_VOTERS) || c.inc_cnt == 0 {
				continue;
			}
			let (base_n, base_a, base_d) = zone_base.get(&(c.ui_map_id, ck.band)).copied().filter(|z| z.0 >= 50.0).unwrap_or(global_base[ck.band as usize]);
			let r_z = if base_n > 0.0 { (base_a / base_n) as f32 } else { 0.05 };
			let d_z = if base_n > 0.0 { (base_d / base_n) as f32 } else { 0.002 };

			let np = c.n_pass as f32;
			let r_aggro_hat = (c.aggro_w_sum + ALPHA_0 * r_z) / (np + ALPHA_0);
			let r_death_hat = (c.death_w_sum + BETA_0 * d_z) / (np + BETA_0);
			let h = (2.5 * (r_aggro_hat - r_z) + 12.0 * (r_death_hat - d_z)).max(0.0);
			if h < H_MIN_THRESHOLD {
				continue;
			}

			let inv = 1.0 / c.inc_cnt as f64;
			let wx = (c.sum_wx * inv) as f32;
			let wy = (c.sum_wy * inv) as f32;
			let wz = (c.sum_wz * inv) as f32;

			let mut killer_lvls = c.killer_lvls.clone();
			let mut has_elite_mob = c.elite_death_voters >= 2;
			if let Some(el_lvls) = self.elite_sightings.get(&(ck.bx, ck.by)) {
				if !el_lvls.is_empty() {
					has_elite_mob = true;
					killer_lvls.extend_from_slice(el_lvls);
				}
			}

			hot.push(HotCell { key: ck, wx, wy, wz, score: h, impact: h * (c.aggro_voters + c.death_voters * 3) as f32, elite: has_elite_mob, victim_lvls: c.victim_lvls.clone(), killer_lvls });
		}

		let active_cells = hot.len();

		// 3. Connected-component clustering into minimal bounding hazard disks.
		// Index hot cells by `(bx, by, bz)` for fast neighbor lookup.
		let mut by_xyz: FxHashMap<(i32, i32, i32), Vec<usize>> = FxHashMap::default();
		for (idx, hc) in hot.iter().enumerate() {
			by_xyz.entry((hc.key.bx, hc.key.by, hc.key.bz)).or_default().push(idx);
		}

		let mut visited = vec![false; hot.len()];
		let mut disks_ranked: Vec<(f32, HazardDiskEntry)> = Vec::new();
		let mut queue = Vec::new();
		let mut comp = Vec::new();

		for start in 0..hot.len() {
			if visited[start] {
				continue;
			}
			visited[start] = true;
			queue.clear();
			comp.clear();
			queue.push(start);
			while let Some(u) = queue.pop() {
				comp.push(u);
				let hu = &hot[u];
				for dx in -1..=1 {
					for dy in -1..=1 {
						for dz in -1..=1 {
							if let Some(list) = by_xyz.get(&(hu.key.bx + dx, hu.key.by + dy, hu.key.bz + dz)) {
								for &v in list {
									if visited[v] {
										continue;
									}
									let hv = &hot[v];
									// Merge overlapping or adjacent level bands (`|band_u - band_v| <= 1`)
									// and cap cluster diameter to keep disks sharp (`<= 120 yd` radius).
									if hu.key.band.abs_diff(hv.key.band) <= 1 && comp.len() < 36 {
										visited[v] = true;
										queue.push(v);
									}
								}
							}
						}
					}
				}
			}

			// Compute weighted centroid, bounding radius, `maxLevel`, `severity`, `elite`.
			let mut sum_w = 0.0f64;
			let mut cx = 0.0f64;
			let mut cy = 0.0f64;
			let mut cz = 0.0f64;
			let mut max_score = 0.0f32;
			let mut total_impact = 0.0f32;
			let mut elite = false;
			let mut all_victims: Vec<u8> = Vec::new();
			let mut all_killers: Vec<u8> = Vec::new();

			for &idx in &comp {
				let hc = &hot[idx];
				let w = hc.impact.max(0.1) as f64;
				sum_w += w;
				cx += hc.wx as f64 * w;
				cy += hc.wy as f64 * w;
				cz += hc.wz as f64 * w;
				max_score = max_score.max(hc.score);
				total_impact += hc.impact;
				elite |= hc.elite;
				all_victims.extend_from_slice(&hc.victim_lvls);
				all_killers.extend_from_slice(&hc.killer_lvls);
			}
			let wx = (cx / sum_w) as f32;
			let wy = (cy / sum_w) as f32;
			let wz = (cz / sum_w) as f32;

			let mut max_r = 12.0f32;
			for &idx in &comp {
				let hc = &hot[idx];
				let d = (hc.wx - wx).hypot(hc.wy - wy) + 10.0;
				max_r = max_r.max(d);
			}
			let radius = max_r.clamp(12.0, 120.0);

			let max_by_victim = p80(&mut all_victims).map(|l| l.saturating_add(5));
			let max_by_killer = p80(&mut all_killers).map(|l| l.saturating_add(6));
			let max_level = match (max_by_victim, max_by_killer) {
				(Some(a), Some(b)) => a.min(b),
				(Some(a), None) => a,
				(None, Some(b)) => b,
				(None, None) => ((hot[comp[0]].key.band + 1) * 5).saturating_add(5),
			}
			.clamp(1, 65);

			let severity = ((max_score / 1.5) * 15.0).round().clamp(1.0, 15.0) as u8;

			disks_ranked.push((total_impact, HazardDiskEntry { wx: round2(wx), wy: round2(wy), wz: round2(wz), radius: round2(radius), max_level, severity, elite }));
		}

		disks_ranked.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.wx.total_cmp(&b.1.wx)).then(a.1.wy.total_cmp(&b.1.wy)));
		disks_ranked.truncate(MAX_DISKS_PER_CONTINENT);

		let mut disks: Vec<HazardDiskEntry> = disks_ranked.into_iter().map(|(_, d)| d).collect();
		disks.sort_by(|a, b| a.wx.total_cmp(&b.wx).then(a.wy.total_cmp(&b.wy)).then(a.max_level.cmp(&b.max_level)));

		let elite_disks = disks.iter().filter(|d| d.elite).count();
		let stats = LayerDStats { active_cells, disks: disks.len(), elite_disks };
		(disks, stats)
	}
}

/// Helper used by Layer D & eval to test if a point/level falls inside a hazard disk.
pub fn point_hits_hazard(disks: &[HazardDiskEntry], wx: f32, wy: f32, wz: f32, player_level: u8) -> Option<&HazardDiskEntry> {
	for d in disks {
		if player_level > d.max_level {
			continue;
		}
		if (wz - d.wz).abs() > 16.0 {
			continue;
		}
		let dx = wx - d.wx;
		let dy = wy - d.wy;
		if dx * dx + dy * dy <= d.radius * d.radius {
			return Some(d);
		}
	}
	None
}
