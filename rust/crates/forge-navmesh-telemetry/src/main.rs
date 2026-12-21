//! `forge-navmesh-telemetry` CLI — Offline 3D Navmesh Ingest Telemetry Fusion Pipeline.
//!
//! Runs Stage T0 (trust/verdict/cohort dedup, track segmentation, 80/20 split),
//! Stage T1 + T1b (Pass-1 + Pass-2 continent-wide 3D HMM/Viterbi map-matcher),
//! Layers A–E, Privacy Firewall export, and 80/20 held-out evaluation across all 3 continents.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU16, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use clap::Parser;
use rayon::prelude::*;
use rustc_hash::FxHashSet;

use forge_navmesh_telemetry::desire::DesireAccum;
use forge_navmesh_telemetry::drops::{extract_track_layer_c, LayerCAccum, VoterLayerC};
use forge_navmesh_telemetry::eval::{
	check_drop_fatal_overlap, continent_slot, count_fatal_covered_by_veto, eval_holdout_session, round2_f64, Eval8020Report, EvalAccum, LayerCEval, SplitSummary, TrainPriorLookup,
};
use forge_navmesh_telemetry::export::{scan_text_for_privacy, write_checked_json, FakeWalkableReportFile, MapOverlay, MeshGapsReportFile, NpcFloorsFile, PrivacyCheckResult, TelemetryOverlayFile};
use forge_navmesh_telemetry::floors::{extract_track_layer_e, LayerEAccum, VoterLayerE};
use forge_navmesh_telemetry::hazards::{extract_session_incidents_d, extract_track_exposure_d, LayerDAccum, VoterLayerD};
use forge_navmesh_telemetry::ingest::{parse_and_segment_session, scan_archive, VoterGroup, FLAG_DEAD, FLAG_FALLING, FLAG_FLYING, FLAG_SWIMMING};
use forge_navmesh_telemetry::qa_stitch::{extract_track_layer_b, record_corridor_b2, LayerBAccum, VoterLayerB};
use forge_navmesh_telemetry::refdata::RefData;
use forge_navmesh_telemetry::viterbi::{match_track, MatchedTick, ViterbiConfig, ViterbiScratch};
use forge_navmesh_telemetry::wrng::ContinentMesh;

#[derive(Parser, Debug)]
#[command(name = "forge-navmesh-telemetry", about = "Polestar 3D Navmesh Ingest Telemetry Fusion Pipeline")]
struct Cli {
	/// Directory containing `karte_{0,1,2991}_alle.wrng`.
	#[arg(long)]
	wrng_dir: PathBuf,

	/// Read-only Polestar repo checkout (for `data/forever/`, `addon/Polestar*/Subzones.lua`, `TravelData.lua`, `Chokepoints.lua`).
	#[arg(long, default_value = ".")]
	repo_dir: PathBuf,

	/// Read-only navigation grid directory (for `areas.json` and `tiles/<c>/*.{nav,area}.gz` indoor/WMO attribution).
	#[arg(long)]
	grid_dir: PathBuf,

	/// Read-only recordings archive directory.
	#[arg(long)]
	recordings_dir: PathBuf,

	/// Optional ingest-audit `verdict.json` path.
	#[arg(long)]
	verdicts: Option<PathBuf>,

	/// Output directory for `telemetry-overlay.json`, `npc-floors-3d.json`, `mesh-gaps.json`, `fake-walkable.json`, `eval-80-20.json`.
	#[arg(long)]
	out_dir: PathBuf,

	/// Rayon worker thread count (default 8 to keep peak RAM comfortably below 6G).
	#[arg(long, default_value_t = 8)]
	jobs: usize,

	/// Optional cap on number of session files scanned (for quick smoke tests).
	#[arg(long)]
	max_sessions: Option<usize>,
}

const CONTINENTS: [u16; 3] = [0, 1, 2991];

struct FusionAccum {
	desire: [DesireAccum; 3],
	layer_b: [LayerBAccum; 3],
	layer_c: [LayerCAccum; 3],
	layer_d: [LayerDAccum; 3],
	layer_e: [LayerEAccum; 3],
}

impl FusionAccum {
	fn new(meshes: &[ContinentMesh; 3]) -> Self {
		Self {
			desire: [DesireAccum::new(meshes[0].polys.len()), DesireAccum::new(meshes[1].polys.len()), DesireAccum::new(meshes[2].polys.len())],
			layer_b: Default::default(),
			layer_c: Default::default(),
			layer_d: Default::default(),
			layer_e: Default::default(),
		}
	}
}

struct VoterLocalAll {
	desire: [FxHashSet<u32>; 3],
	layer_b: [VoterLayerB; 3],
	layer_c: [VoterLayerC; 3],
	layer_d: [VoterLayerD; 3],
	layer_e: [VoterLayerE; 3],
}

impl VoterLocalAll {
	fn new() -> Self {
		Self { desire: Default::default(), layer_b: Default::default(), layer_c: Default::default(), layer_d: Default::default(), layer_e: Default::default() }
	}

	fn clear(&mut self) {
		for i in 0..3 {
			self.desire[i].clear();
			self.layer_b[i].clear();
			self.layer_c[i].clear();
			self.layer_d[i].clear();
			self.layer_e[i].clear();
		}
	}
}

fn read_vm_hwm_mb() -> f64 {
	let Ok(s) = std::fs::read_to_string("/proc/self/status") else {
		return 0.0;
	};
	for line in s.lines() {
		if let Some(rest) = line.strip_prefix("VmHWM:") {
			let kb: f64 = rest.split_whitespace().next().and_then(|x| x.parse().ok()).unwrap_or(0.0);
			return kb / 1024.0;
		}
	}
	0.0
}

fn read_vm_rss_mb() -> f64 {
	let Ok(s) = std::fs::read_to_string("/proc/self/status") else {
		return 0.0;
	};
	for line in s.lines() {
		if let Some(rest) = line.strip_prefix("VmRSS:") {
			let kb: f64 = rest.split_whitespace().next().and_then(|x| x.parse().ok()).unwrap_or(0.0);
			return kb / 1024.0;
		}
	}
	0.0
}

fn main() -> Result<(), String> {
	let t_total = Instant::now();
	let cli = Cli::parse();

	rayon::ThreadPoolBuilder::new().num_threads(cli.jobs).build_global().map_err(|e| format!("rayon thread pool: {e}"))?;

	eprintln!("[init] Starting forge-navmesh-telemetry (jobs={}, out_dir={})", cli.jobs, cli.out_dir.display());

	// 1. Load reference game tables.
	let t0 = Instant::now();
	let mut refdata = RefData::load(&cli.repo_dir, &cli.grid_dir)?;
	eprintln!(
		"[refdata] Loaded in {:.2}s: {} frames, {} spawnz NPCs, {} named WMO areas, {} localized subzone keys, {} portal/lift excl, {} stationary NPC excl (RSS {:.0} MB)",
		t0.elapsed().as_secs_f64(),
		refdata.frames.len(),
		refdata.spawnz.len(),
		refdata.named_wmo_areas.len(),
		refdata.subzone_to_wmo.len(),
		refdata.portal_lift_excl.len(),
		refdata.stationary_npc_excl.len(),
		read_vm_rss_mb()
	);

	// 2. Load WRNG v1 meshes for all 3 continents & annotate indoor / WMOAreaTable from grid-70532.
	let t0 = Instant::now();
	let mut meshes_vec = Vec::with_capacity(3);
	for map_id in CONTINENTS {
		let p = cli.wrng_dir.join(format!("karte_{map_id}_alle.wrng"));
		let tm = Instant::now();
		let mut mesh = ContinentMesh::load_wrng(map_id, &p)?;
		let (ind_cnt, wmo_cnt) = mesh.annotate_from_grid(&cli.grid_dir, &refdata.named_wmo_areas);
		refdata.add_wrng_lifts(map_id, &mesh.wrng_lifts);
		eprintln!(
			"[wrng] map {map_id}: {} tiles, {} kept polys, {} verts, {} links, {} indoor, {} wmo-tagged, {} lifts in {:.2}s (RSS {:.0} MB)",
			mesh.tiles.len(),
			mesh.polys.len(),
			mesh.verts.len(),
			mesh.nbrs.len(),
			ind_cnt,
			wmo_cnt,
			mesh.wrng_lifts.len(),
			tm.elapsed().as_secs_f64(),
			read_vm_rss_mb()
		);
		meshes_vec.push(mesh);
	}
	let meshes: [ContinentMesh; 3] = meshes_vec.try_into().ok().unwrap();
	eprintln!("[wrng] All 3 continents loaded & annotated in {:.2}s (RSS {:.0} MB, Peak {:.0} MB)", t0.elapsed().as_secs_f64(), read_vm_rss_mb(), read_vm_hwm_mb());

	// 3. Stage T0 — Pass 0 fast archive header scan (`establish_heads`, `verdict.json`, 80/20 split).
	let t0 = Instant::now();
	let verdicts_opt = cli.verdicts.as_deref().filter(|p| p.is_file());
	let (voters, scan_stats) = scan_archive(&cli.recordings_dir, verdicts_opt, cli.max_sessions)?;
	eprintln!(
		"[T0] Scanned {} files in {:.2}s: valid={} unreadable={} excluded={} | voters={} established={} (train={} / holdout={}) | est_sessions={} (train={} / holdout={}) max_build={} (RSS {:.0} MB)",
		scan_stats.files_total,
		t0.elapsed().as_secs_f64(),
		scan_stats.valid_sessions,
		scan_stats.unreadable_sessions,
		scan_stats.excluded_sessions,
		scan_stats.total_voters,
		scan_stats.established_voters,
		scan_stats.train_established_voters,
		scan_stats.holdout_established_voters,
		scan_stats.established_sessions,
		scan_stats.train_established_sessions,
		scan_stats.holdout_established_sessions,
		scan_stats.max_build,
		read_vm_rss_mb()
	);

	// 4. Stage T1 Pass 1 — Build multi-story occupancy prior STRICTLY from 80% training established voters!
	let t0 = Instant::now();
	let pass1_atomic: [Vec<AtomicU16>; 3] = [
		(0..meshes[0].polys.len()).map(|_| AtomicU16::new(0)).collect(),
		(0..meshes[1].polys.len()).map(|_| AtomicU16::new(0)).collect(),
		(0..meshes[2].polys.len()).map(|_| AtomicU16::new(0)).collect(),
	];
	let pass1_ticks = AtomicU64::new(0);
	let pass1_multifloor_ticks = AtomicU64::new(0);

	let train_voters: Vec<&VoterGroup> = voters.iter().filter(|v| v.established && !v.holdout).collect();

	train_voters.par_iter().for_each_init(
		|| (ViterbiScratch::new(), Vec::<MatchedTick>::with_capacity(256), [FxHashSet::<u32>::default(), FxHashSet::<u32>::default(), FxHashSet::<u32>::default()]),
		|(scratch, matched, seen_polys), vg| {
			for s in seen_polys.iter_mut() {
				s.clear();
			}
			scratch.clear_astar_cache();
			let cfg = ViterbiConfig::default();
			let mut local_ticks = 0u64;
			let mut local_mf = 0u64;
			for path in &vg.files {
				let Some(sess) = parse_and_segment_session(path, &refdata) else {
					continue;
				};
				for tr in &sess.tracks {
					let Some(ci) = continent_slot(tr.c) else { continue };
					let mesh = &meshes[ci];
					// Fast check: only need full Viterbi in Pass 1 if any tick touches a multi-floor cell!
					let touches_mf = tr.ticks.iter().any(|tk| mesh.is_multi_floor_at(tk.wx, tk.wy));
					local_ticks += tr.ticks.len() as u64;
					if !touches_mf {
						continue;
					}
					match_track(mesh, tr, &sess.wmo_id_pool, None, cfg, scratch, matched);
					for m in matched.iter() {
						if let Some(p) = m.poly {
							if m.stack_size >= 2 {
								local_mf += 1;
							}
							seen_polys[ci].insert(p);
						}
					}
				}
			}
			pass1_ticks.fetch_add(local_ticks, Ordering::Relaxed);
			pass1_multifloor_ticks.fetch_add(local_mf, Ordering::Relaxed);
			for ci in 0..3 {
				for &p in &seen_polys[ci] {
					pass1_atomic[ci][p as usize].fetch_add(1, Ordering::Relaxed);
				}
			}
		},
	);

	let pass1_train: [Vec<u16>; 3] = [
		pass1_atomic[0].iter().map(|a| a.load(Ordering::Relaxed)).collect(),
		pass1_atomic[1].iter().map(|a| a.load(Ordering::Relaxed)).collect(),
		pass1_atomic[2].iter().map(|a| a.load(Ordering::Relaxed)).collect(),
	];
	drop(pass1_atomic);
	eprintln!(
		"[T1-Pass1] Training multi-floor prior built in {:.2}s: train_ticks={} multi_floor_ticks={} (RSS {:.0} MB, Peak {:.0} MB)",
		t0.elapsed().as_secs_f64(),
		pass1_ticks.load(Ordering::Relaxed),
		pass1_multifloor_ticks.load(Ordering::Relaxed),
		read_vm_rss_mb(),
		read_vm_hwm_mb()
	);

	// 5. Stage T1b + Layers A–E — Full Pass-2 Viterbi & Fusion grouped by voter!
	let t0 = Instant::now();
	let train_acc = Mutex::new(FusionAccum::new(&meshes));
	let prod_acc = Mutex::new(FusionAccum::new(&meshes));
	let total_pos_all = AtomicU64::new(0);
	let total_matched_ticks = AtomicU64::new(0);
	let total_snapped_ticks = AtomicU64::new(0);
	let total_dead_stripped = AtomicU64::new(0);
	let total_teleport_breaks = AtomicU64::new(0);

	// Separate held-out fatal fall sites for C0 zero-overlap check in `eval-80-20.json`.
	let holdout_fatal_sites: Mutex<[Vec<[f32; 6]>; 3]> = Mutex::new(Default::default());

	voters.par_iter().for_each_init(
		|| (ViterbiScratch::new(), Vec::<MatchedTick>::with_capacity(256), Vec::<u32>::with_capacity(64), Vec::<(f32, u32, u32)>::with_capacity(512), VoterLocalAll::new()),
		|(scratch, matched, path_buf, track_corridor, local), vg| {
			local.clear();
			scratch.clear_astar_cache();
			let cfg = ViterbiConfig::default();

			let mut l_pos = 0u64;
			let mut l_mt = 0u64;
			let mut l_sn = 0u64;
			let mut l_dead = 0u64;
			let mut l_tp = 0u64;

			for path in &vg.files {
				let Some(sess) = parse_and_segment_session(path, &refdata) else {
					continue;
				};
				l_pos += sess.total_pos_ticks;
				l_dead += sess.dead_ticks_stripped;
				l_tp += sess.teleport_breaks;

				for tr in &sess.tracks {
					let Some(ci) = continent_slot(tr.c) else { continue };
					let mesh = &meshes[ci];

					match_track(mesh, tr, &sess.wmo_id_pool, Some(&pass1_train[ci]), cfg, scratch, matched);

					l_mt += matched.len() as u64;
					for m in matched.iter() {
						if m.poly.is_some() {
							l_sn += 1;
						}
					}

					// Layer C (runs for ALL voters so unestablished FATAL_FALL triggers C0 veto!).
					extract_track_layer_c(mesh, tr, matched, sess.class, &sess.deaths, &mut scratch.astar, &mut local.layer_c[ci]);

					// Layer B1 death guard also runs for all voters; B1/B2/A/D/E voting gates on `vg.established` at merge.
					extract_track_layer_b(mesh, tr, matched, sess.class, &sess.deaths, &refdata, &mut scratch.astar, &mut local.layer_b[ci]);

					if vg.established {
						// Layer A: grounded dry-ground non-falling matched polygons + reconstructed shortest 3D corridors!
						const UNGROUNDED_FLAGS: u8 = FLAG_SWIMMING | FLAG_FALLING | FLAG_FLYING | FLAG_DEAD;
						track_corridor.clear();
						for (ti, tick) in tr.ticks.iter().enumerate() {
							if (tick.flags & UNGROUNDED_FLAGS) != 0 {
								continue;
							}
							let Some(pb) = matched[ti].poly else { continue };
							if matched[ti].dist_xy <= 3.5 && !mesh.polys[pb as usize].is_water() {
								local.desire[ci].insert(pb);
							}
							if ti > 0 && (tr.ticks[ti - 1].flags & UNGROUNDED_FLAGS) == 0 && !matched[ti].gap_from_prev && !matched[ti].fall_from_prev {
								if let Some(pa) = matched[ti - 1].poly {
									let dist_xy = (tick.wx - tr.ticks[ti - 1].wx).hypot(tick.wy - tr.ticks[ti - 1].wy);
									let pa_p = &mesh.polys[pa as usize];
									let pb_p = &mesh.polys[pb as usize];
									let c_direct = forge_navmesh_telemetry::wrng::dist3d(pa_p.cx, pa_p.cy, pa_p.cz, pb_p.cx, pb_p.cy, pb_p.cz);
									let l_max = (1.8 * dist_xy + 30.0).max(c_direct * 1.4 + 18.0).max(45.0);
									if scratch.astar.geodesic_with_path(mesh, pa, pb, l_max, 1024, path_buf).is_some() {
										for &cp in path_buf.iter() {
											if !mesh.polys[cp as usize].is_water() {
												local.desire[ci].insert(cp);
											}
											if track_corridor.last().is_none_or(|last| last.1 != cp) {
												track_corridor.push((tick.t, cp, tick.ui_map_id));
											}
										}
									} else if track_corridor.last().is_none_or(|last| last.1 != pb) {
										track_corridor.push((tick.t, pb, tick.ui_map_id));
									}
								}
							} else if track_corridor.last().is_none_or(|last| last.1 != pb) {
								track_corridor.push((tick.t, pb, tick.ui_map_id));
							}
						}

						// Layer B2 corridor clean-crossings, ghost-edge bypasses, and uphill seams!
						record_corridor_b2(mesh, track_corridor, &mut local.layer_b[ci]);

						// Layer D traveling exposure.
						extract_track_exposure_d(tr, matched, &mut local.layer_d[ci]);

						// Layer E multi-floor occupancy & NPC windows.
						extract_track_layer_e(mesh, tr, matched, &mut local.layer_e[ci]);
					}
				}

				// Layer D combat bouts, in-combat NPC deaths, and elite sightings.
				if vg.established {
					for ci in 0..3 {
						extract_session_incidents_d(&meshes[ci], &sess.combat_bouts, &sess.deaths, &sess.elite_sightings, &mut local.layer_d[ci]);
					}
				}
			}

			total_pos_all.fetch_add(l_pos, Ordering::Relaxed);
			total_matched_ticks.fetch_add(l_mt, Ordering::Relaxed);
			total_snapped_ticks.fetch_add(l_sn, Ordering::Relaxed);
			total_dead_stripped.fetch_add(l_dead, Ordering::Relaxed);
			total_teleport_breaks.fetch_add(l_tp, Ordering::Relaxed);

			// Merge this voter ONCE into `prod_acc` (and into `train_acc` if `!vg.holdout`).
			if vg.holdout {
				let mut hf = holdout_fatal_sites.lock().unwrap();
				for ci in 0..3 {
					hf[ci].extend_from_slice(&local.layer_c[ci].fatal_sites);
				}
			} else {
				let mut tr_g = train_acc.lock().unwrap();
				for ci in 0..3 {
					if vg.established {
						tr_g.desire[ci].merge_voter(&local.desire[ci]);
					}
					tr_g.layer_b[ci].merge_voter(vg.voter_id, &local.layer_b[ci], vg.established);
					tr_g.layer_c[ci].merge_voter(vg.voter_id, &local.layer_c[ci], vg.established);
					tr_g.layer_d[ci].merge_voter(&local.layer_d[ci], vg.established);
					tr_g.layer_e[ci].merge_voter(&mut local.layer_e[ci], vg.established);
				}
			}

			{
				let mut pr_g = prod_acc.lock().unwrap();
				for ci in 0..3 {
					if vg.established {
						pr_g.desire[ci].merge_voter(&local.desire[ci]);
					}
					pr_g.layer_b[ci].merge_voter(vg.voter_id, &local.layer_b[ci], vg.established);
					pr_g.layer_c[ci].merge_voter(vg.voter_id, &local.layer_c[ci], vg.established);
					pr_g.layer_d[ci].merge_voter(&local.layer_d[ci], vg.established);
					pr_g.layer_e[ci].merge_voter(&mut local.layer_e[ci], vg.established);
				}
			}
		},
	);

	eprintln!(
		"[T1-Pass2+Fusion] Completed in {:.2}s: total_pos={} live_matched={} snapped={} ({:.2}%) dead_stripped={} teleport_breaks={} (RSS {:.0} MB, Peak {:.0} MB)",
		t0.elapsed().as_secs_f64(),
		total_pos_all.load(Ordering::Relaxed),
		total_matched_ticks.load(Ordering::Relaxed),
		total_snapped_ticks.load(Ordering::Relaxed),
		100.0 * total_snapped_ticks.load(Ordering::Relaxed) as f64 / total_matched_ticks.load(Ordering::Relaxed).max(1) as f64,
		total_dead_stripped.load(Ordering::Relaxed),
		total_teleport_breaks.load(Ordering::Relaxed),
		read_vm_rss_mb(),
		read_vm_hwm_mb()
	);

	// 6. Finalize Production (100% established voters + all-voter C0) & 80% Training Overlays.
	let t0 = Instant::now();
	let prod_acc = prod_acc.into_inner().unwrap();
	let train_acc = train_acc.into_inner().unwrap();
	let holdout_fatals = holdout_fatal_sites.into_inner().unwrap();

	let mut prod_maps: BTreeMap<String, MapOverlay> = BTreeMap::new();
	let mut all_npc_floors = Vec::new();
	let mut all_mesh_gaps = Vec::new();
	let mut all_fake_walkable = Vec::new();
	let mut all_drift_alerts = Vec::new();
	let mut total_auto_stitches = 0usize;
	let mut total_review_gaps = 0usize;
	let mut total_soft_demotions = 0usize;
	let mut prod_verified_overlap_all_fatal = 0usize;

	for ci in 0..3 {
		let map_id = CONTINENTS[ci];
		let mesh = &meshes[ci];
		let (desire, walked_seeds, d_st) = prod_acc.desire[ci].finalize(mesh);
		let (stitches, demotions, gaps, fakes, b_st) = prod_acc.layer_b[ci].finalize(mesh, &refdata);
		let (veto_drops, verified_drops, c_st) = prod_acc.layer_c[ci].finalize(mesh);
		let (hazards, h_st) = prod_acc.layer_d[ci].finalize();
		let (floor_priors, npc_floors, e_st) = prod_acc.layer_e[ci].finalize(mesh);

		prod_verified_overlap_all_fatal += check_drop_fatal_overlap(&verified_drops, &prod_acc.layer_c[ci].all_fatal_sites);

		eprintln!(
            "[prod map {map_id}] A(seeds={}, t1={}, t2={}, t3={}) B(stitches={}, reviewGaps={}, demotions={}, fakeReview={}) C(vetos={}, safe={}, water={}, crowd={}, fatalSites={}) D(cells={}, disks={}, elite={}) E(bimodal={}, priors={}, npcFloors={})",
            d_st.walked_seeds,
            d_st.tier1,
            d_st.tier2,
            d_st.tier3,
            b_st.auto_stitches,
            b_st.review_gaps,
            b_st.soft_demotions,
            b_st.review_fake_walkable,
            c_st.veto_drops,
            c_st.verified_safe,
            c_st.verified_water,
            c_st.verified_crowd,
            c_st.total_fatal_sites,
            h_st.active_cells,
            h_st.disks,
            h_st.elite_disks,
            e_st.bimodal_cells,
            e_st.floor_priors,
            e_st.npc_floors
        );

		total_auto_stitches += b_st.auto_stitches;
		total_review_gaps += b_st.review_gaps;
		total_soft_demotions += b_st.soft_demotions;
		all_drift_alerts.extend(b_st.zone_drift_alerts);
		all_npc_floors.extend(npc_floors);
		all_mesh_gaps.extend(gaps);
		all_fake_walkable.extend(fakes);

		prod_maps.insert(map_id.to_string(), MapOverlay { desire, stitches, demotions, veto_drops, verified_drops, hazards, floor_priors, walked_seeds });
	}

	// Sort combined world reports deterministically.
	all_npc_floors.sort_by(|a, b| a.npc.cmp(&b.npc).then(a.c.cmp(&b.c)).then(a.wx.total_cmp(&b.wx)).then(a.wy.total_cmp(&b.wy)));
	all_mesh_gaps.sort_by(|a, b| b.total_voters.cmp(&a.total_voters).then(b.fwd_voters.min(b.rev_voters).cmp(&a.fwd_voters.min(a.rev_voters))).then(a.map.cmp(&b.map)).then(a.sx.total_cmp(&b.sx)));
	all_fake_walkable.sort_by(|a, b| {
		b.soft_demoted.cmp(&a.soft_demoted).then((b.bounce_voters * 2 + b.bypass_voters).cmp(&(a.bounce_voters * 2 + a.bypass_voters))).then(a.map.cmp(&b.map)).then(a.wx.total_cmp(&b.wx))
	});

	// Finalize 80% training overlays for strictly leak-free 80/20 evaluation.
	let mut train_overlays_vec = Vec::with_capacity(3);
	let mut train_priors_vec = Vec::with_capacity(3);
	let mut total_mesh_polys = 0usize;
	let mut total_train_tier1_plus_polys = 0usize;
	let mut train_verified_drops_total = 0usize;
	let mut train_verified_overlap_heldout_fatal = 0usize;
	let mut heldout_fatal_total = 0usize;
	let mut heldout_fatal_covered = 0usize;

	for ci in 0..3 {
		let mesh = &meshes[ci];
		let (desire, walked_seeds, d_st) = train_acc.desire[ci].finalize(mesh);
		let (stitches, demotions, _, _, _) = train_acc.layer_b[ci].finalize(mesh, &refdata);
		let (veto_drops, verified_drops, _) = train_acc.layer_c[ci].finalize(mesh);
		let (hazards, _) = train_acc.layer_d[ci].finalize();
		let (floor_priors, _, _) = train_acc.layer_e[ci].finalize(mesh);

		total_mesh_polys += d_st.total_polys;
		total_train_tier1_plus_polys += d_st.tier1 + d_st.tier2 + d_st.tier3;
		train_verified_drops_total += verified_drops.len();
		heldout_fatal_total += holdout_fatals[ci].len();
		train_verified_overlap_heldout_fatal += check_drop_fatal_overlap(&verified_drops, &holdout_fatals[ci]);
		heldout_fatal_covered += count_fatal_covered_by_veto(&veto_drops, &holdout_fatals[ci]);

		train_priors_vec.push(TrainPriorLookup::build(&floor_priors));
		train_overlays_vec.push(MapOverlay { desire, stitches, demotions, veto_drops, verified_drops, hazards, floor_priors, walked_seeds });
	}
	let train_priors: [TrainPriorLookup; 3] = train_priors_vec.try_into().ok().unwrap();
	let train_overlay_refs: [&MapOverlay; 3] = [&train_overlays_vec[0], &train_overlays_vec[1], &train_overlays_vec[2]];
	let train_desire_tiers: [Vec<u8>; 3] = [train_acc.desire[0].compute_tiers(&meshes[0]), train_acc.desire[1].compute_tiers(&meshes[1]), train_acc.desire[2].compute_tiers(&meshes[2])];
	let [d0, d1, d2] = train_acc.desire;
	let train_desire_counts: [Vec<u16>; 3] = [d0.counts, d1.counts, d2.counts];
	eprintln!("[finalize] Finalized prod & 80% train overlays in {:.2}s (RSS {:.0} MB, Peak {:.0} MB)", t0.elapsed().as_secs_f64(), read_vm_rss_mb(), read_vm_hwm_mb());

	// 7. Pass 3 — Strictly Held-Out 20% Evaluation (`eval-80-20.json`).
	let t0 = Instant::now();
	let holdout_voters: Vec<&VoterGroup> = voters.iter().filter(|v| v.established && v.holdout).collect();

	let eval_acc = holdout_voters
		.par_iter()
		.fold(
			|| (ViterbiScratch::new(), EvalAccum::default()),
			|(mut scratch, mut acc), vg| {
				scratch.clear_astar_cache();
				for path in &vg.files {
					if let Some(sess) = parse_and_segment_session(path, &refdata) {
						eval_holdout_session(&sess, &meshes, &pass1_train, &train_desire_counts, &train_desire_tiers, &train_priors, &train_overlay_refs, &mut scratch, &mut acc);
					}
				}
				(scratch, acc)
			},
		)
		.map(|(_, acc)| acc)
		.reduce(EvalAccum::default, |mut a, b| {
			a.merge(&b);
			a
		});

	let mut snap_coverage = eval_acc.snap_all;
	snap_coverage.finalize();
	let mut snap_by_continent = BTreeMap::new();
	for (ci, map_id) in CONTINENTS.iter().enumerate() {
		let mut sb = eval_acc.snap_by_c[ci].clone();
		sb.finalize();
		snap_by_continent.insert(map_id.to_string(), sb);
	}
	let mut snap_forever_new = eval_acc.snap_forever_new;
	snap_forever_new.finalize();

	let mut mf_all = eval_acc.mf_all;
	mf_all.finalize();
	let mut mf_capitals = eval_acc.mf_capitals;
	mf_capitals.finalize();
	let mut mf_undercity = eval_acc.mf_undercity;
	mf_undercity.finalize();
	let mut mf_non_capitals = eval_acc.mf_non_capitals;
	mf_non_capitals.finalize();

	let mut layer_a_eval = eval_acc.layer_a;
	if layer_a_eval.heldout_steps > 0 {
		let d = layer_a_eval.heldout_steps as f64;
		layer_a_eval.in_walked_seeds_pct = round2_f64(100.0 * layer_a_eval.seed_hits as f64 / d);
		layer_a_eval.in_tier1_plus_pct = round2_f64(100.0 * layer_a_eval.tier1_hits as f64 / d);
		layer_a_eval.in_tier2_plus_pct = round2_f64(100.0 * layer_a_eval.tier2_hits as f64 / d);
		layer_a_eval.in_tier3_pct = round2_f64(100.0 * layer_a_eval.tier3_hits as f64 / d);
	}
	if total_mesh_polys > 0 {
		layer_a_eval.mesh_tier1_plus_pct = round2_f64(100.0 * total_train_tier1_plus_polys as f64 / total_mesh_polys as f64);
		if layer_a_eval.mesh_tier1_plus_pct > 0.0 {
			layer_a_eval.corridor_lift = round2_f64(layer_a_eval.in_tier1_plus_pct / layer_a_eval.mesh_tier1_plus_pct);
		}
	}

	let layer_c_eval = LayerCEval {
		train_verified_drops: train_verified_drops_total,
		heldout_fatal_falls: heldout_fatal_total,
		train_verified_overlap_heldout_fatal,
		prod_verified_overlap_all_fatal,
		heldout_fatal_covered_by_train_veto: heldout_fatal_covered,
	};

	eprintln!(
        "[eval-80-20] Evaluated {} holdout voters in {:.2}s: snap={:.2}% (foreverNew={:.2}%) | multiFloor blindViterbi={:.2}% cascade={:.2}% naive2D={:.2}% (n={}, UC={:.2}%, nonCap={:.2}%) | LayerA tier1+={:.2}% (lift {:.2}x) | LayerC overlap(train->holdout={}, prod->all={})",
        holdout_voters.len(),
        t0.elapsed().as_secs_f64(),
        snap_coverage.snap_pct,
        snap_forever_new.snap_pct,
        mf_all.blind_viterbi_pct,
        mf_all.cascade_pct,
        mf_all.naive2d_pct,
        mf_all.total,
        mf_undercity.blind_viterbi_pct,
        mf_non_capitals.blind_viterbi_pct,
        layer_a_eval.in_tier1_plus_pct,
        layer_a_eval.corridor_lift,
        layer_c_eval.train_verified_overlap_heldout_fatal,
        layer_c_eval.prod_verified_overlap_all_fatal,
    );

	// 8. Air-gapped Privacy-Checked Export of all 5 output artifacts!
	let t0 = Instant::now();
	std::fs::create_dir_all(&cli.out_dir).map_err(|e| format!("mkdir {}: {e}", cli.out_dir.display()))?;

	let overlay_doc = TelemetryOverlayFile { magic: "PTEL".to_string(), version: 1, maps: prod_maps };
	let npc_floors_doc = NpcFloorsFile {
		about: "World-wide 3D navmesh NPC interaction floors aggregated by established voter quorum (>=3 single-floor, >=5 multi-floor, >=75% agreement within 5 yd). Zero personal data.".to_string(),
		npcs: all_npc_floors,
	};
	let mesh_gaps_doc = MeshGapsReportFile {
		about: "Aggregate 3D navmesh false-negative gap findings sorted by established voter support. Zero personal data.".to_string(),
		total_findings: all_mesh_gaps.len(),
		auto_stitches: total_auto_stitches,
		review_queue: total_review_gaps,
		zone_drift_alerts: all_drift_alerts,
		findings: all_mesh_gaps,
	};
	let fake_walkable_doc = FakeWalkableReportFile {
		about: "Aggregate 3D navmesh false-positive bounce, ghost-edge bypass, and uphill seam findings. Zero personal data.".to_string(),
		total_findings: all_fake_walkable.len(),
		soft_demoted: total_soft_demotions,
		findings: all_fake_walkable,
	};

	let f_overlay = cli.out_dir.join("telemetry-overlay.json");
	let f_npc = cli.out_dir.join("npc-floors-3d.json");
	let f_gaps = cli.out_dir.join("mesh-gaps.json");
	let f_fake = cli.out_dir.join("fake-walkable.json");
	let f_eval = cli.out_dir.join("eval-80-20.json");

	write_checked_json(&f_overlay, "telemetry-overlay.json", &overlay_doc, false)?;
	write_checked_json(&f_npc, "npc-floors-3d.json", &npc_floors_doc, true)?;
	write_checked_json(&f_gaps, "mesh-gaps.json", &mesh_gaps_doc, true)?;
	write_checked_json(&f_fake, "fake-walkable.json", &fake_walkable_doc, true)?;

	// Full post-write privacy re-scan over all 4 files before writing `eval-80-20.json`.
	let mut privacy_violations = Vec::new();
	let checked_names = vec!["telemetry-overlay.json".to_string(), "npc-floors-3d.json".to_string(), "mesh-gaps.json".to_string(), "fake-walkable.json".to_string(), "eval-80-20.json".to_string()];
	for (p, name) in [(&f_overlay, "telemetry-overlay.json"), (&f_npc, "npc-floors-3d.json"), (&f_gaps, "mesh-gaps.json"), (&f_fake, "fake-walkable.json")] {
		let txt = std::fs::read_to_string(p).map_err(|e| format!("re-read {name}: {e}"))?;
		privacy_violations.extend(scan_text_for_privacy(name, &txt));
	}

	let eval_doc = Eval8020Report {
		about: "80/20 voter-stratified held-out evaluation of 3D navmesh telemetry fusion layers (zero voter overlap, zero personal data).".to_string(),
		split_summary: SplitSummary {
			train_voters: scan_stats.train_established_voters,
			holdout_voters: scan_stats.holdout_established_voters,
			train_sessions: scan_stats.train_established_sessions,
			holdout_sessions: scan_stats.holdout_established_sessions,
		},
		snap_coverage,
		snap_by_continent,
		snap_forever_new,
		multi_floor_all: mf_all,
		multi_floor_capitals: mf_capitals,
		multi_floor_undercity: mf_undercity,
		multi_floor_non_capitals: mf_non_capitals,
		layer_a: layer_a_eval,
		layer_c: layer_c_eval,
		layer_d: eval_acc.layer_d,
		privacy_scan: PrivacyCheckResult { passed: privacy_violations.is_empty(), violations: privacy_violations, files_checked: checked_names },
	};
	write_checked_json(&f_eval, "eval-80-20.json", &eval_doc, true)?;

	eprintln!(
		"[done] Exported all 5 privacy-verified artifacts in {:.2}s | TOTAL WALL TIME: {:.2}s | PEAK RAM (VmHWM): {:.1} MB",
		t0.elapsed().as_secs_f64(),
		t_total.elapsed().as_secs_f64(),
		read_vm_hwm_mb()
	);

	if !eval_doc.privacy_scan.passed {
		return Err("Privacy scan failed!".to_string());
	}
	if eval_doc.layer_c.prod_verified_overlap_all_fatal != 0 {
		return Err(format!("Layer C safety violation: {} prod verified drops overlapped fatal falls!", eval_doc.layer_c.prod_verified_overlap_all_fatal));
	}
	Ok(())
}
