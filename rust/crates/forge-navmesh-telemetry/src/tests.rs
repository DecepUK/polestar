//! Unit tests for Stage T0, Stage T1 3D Viterbi, Undercity `indoors==false` neutrality,
//! Layers A–E quorum & anti-poisoning rules, and Privacy Firewall assertions.

use rustc_hash::{FxHashMap, FxHashSet};

use crate::desire::{thresholds_for_p90, tier_from_voters, DesireAccum, WALKED_SEED_MIN_VOTERS};
use crate::drops::{drop_matches_fatal, extract_track_layer_c, LayerCAccum, VoterLayerC, VETO_RADIUS_YD};
use crate::eval::check_drop_fatal_overlap;
use crate::export::{scan_text_for_privacy, MapOverlay, TelemetryOverlayFile};
use crate::floors::{extract_track_layer_e, LayerEAccum, VoterLayerE};
use crate::hazards::{point_hits_hazard, HazardCellAccum, HazardCellKey, LayerDAccum};
use crate::ingest::{is_holdout_key, CharClass, DeathEvent, Track, TrackTick, FLAG_FALLING, FLAG_INDOORS, FLAG_MOUNTED};
use crate::qa_stitch::{extract_track_layer_b, LayerBAccum, VoterLayerB};
use crate::refdata::{PointIndex2D, RefData};
use crate::viterbi::{emission_log_prob, match_track, MatchedTick, ViterbiConfig, ViterbiScratch};
use crate::wrng::{CandidatePoly, ContinentMesh, Poly, TileMeta, AREA_BODEN, POLY_FLAG_INDOOR, TILE_SIDE};

/// Build a small synthetic 3D navmesh with arbitrary rectangular horizontal quads and explicit adjacency.
fn make_synthetic_mesh(
	quads: &[(f32, f32, f32, f32, f32, bool, u16)], // (x0, x1, y0, y1, z, indoor, wmo_id)
	edges: &[(u32, u32)],
) -> ContinentMesh {
	let orig_wx = -100.0f32;
	let orig_wy = -100.0f32;
	let mut verts = Vec::new();
	let mut poly_verts = Vec::new();
	let mut polys = Vec::new();

	let mut adj: Vec<Vec<u32>> = vec![Vec::new(); quads.len()];
	for &(u, v) in edges {
		adj[u as usize].push(v);
		adj[v as usize].push(u);
	}
	let mut nbrs = Vec::new();

	for (pi, &(x0, x1, y0, y1, z, indoor, wmo_id)) in quads.iter().enumerate() {
		let vo = poly_verts.len() as u32;
		let base_v = verts.len() as u32;
		verts.push([x0, y0, z]);
		verts.push([x1, y0, z]);
		verts.push([x1, y1, z]);
		verts.push([x0, y1, z]);
		poly_verts.extend_from_slice(&[base_v, base_v + 1, base_v + 2, base_v + 3]);

		let no = nbrs.len() as u32;
		adj[pi].sort_unstable();
		adj[pi].dedup();
		nbrs.extend_from_slice(&adj[pi]);

		polys.push(Poly {
			cx: 0.5 * (x0 + x1),
			cy: 0.5 * (y0 + y1),
			cz: z,
			vert_off: vo,
			nbr_off: no,
			tile_idx: 0,
			raw_poly_idx: pi as u16,
			wmo_area_id: wmo_id,
			vert_cnt: 4,
			nbr_cnt: adj[pi].len() as u8,
			area: AREA_BODEN,
			flags: if indoor { POLY_FLAG_INDOOR } else { 0 },
		});
	}

	// Place everything into tile (0, 0) covering [-100..-46.67] x [-100..-46.67] (or wide tile).
	let tile_w = 200.0f32;
	let tile_h = 200.0f32;
	let mut buckets: [Vec<u32>; 64] = std::array::from_fn(|_| Vec::new());
	for (pi, &(x0, x1, y0, y1, _, _, _)) in quads.iter().enumerate() {
		let gx0 = ((y0 - orig_wy) / (tile_w / 8.0)).floor().clamp(0.0, 7.0) as usize;
		let gx1 = ((y1 - orig_wy) / (tile_w / 8.0)).floor().clamp(0.0, 7.0) as usize;
		let gy0 = ((x0 - orig_wx) / (tile_h / 8.0)).floor().clamp(0.0, 7.0) as usize;
		let gy1 = ((x1 - orig_wx) / (tile_h / 8.0)).floor().clamp(0.0, 7.0) as usize;
		for gx in gx0..=gx1 {
			for gy in gy0..=gy1 {
				buckets[gx * 8 + gy].push(pi as u32);
			}
		}
	}
	let mut sg_off = Vec::with_capacity(65);
	let mut sg_polys = Vec::new();
	let mut mf_mask = 0u64;
	for (c8, b) in buckets.iter_mut().enumerate() {
		sg_off.push(sg_polys.len() as u32);
		b.sort_unstable_by(|&a, &c| polys[a as usize].cz.total_cmp(&polys[c as usize].cz));
		if b.len() > 1 {
			let z0 = polys[b[0] as usize].cz;
			let z1 = polys[*b.last().unwrap() as usize].cz;
			if z1 - z0 > 2.5 {
				mf_mask |= 1u64 << c8;
			}
		}
		sg_polys.extend_from_slice(b);
	}
	sg_off.push(sg_polys.len() as u32);

	let mut tile_lookup = FxHashMap::default();
	tile_lookup.insert((0, 0), 0);

	ContinentMesh {
		map_id: 0,
		orig_wx,
		orig_wy,
		orig_wz: -100.0,
		tile_width: tile_w,
		tile_height: tile_h,
		tiles: vec![TileMeta { tx: 0, ty: 0, poly_start: 0, poly_end: polys.len() as u32, sg_off_base: 0, multi_floor_mask: mf_mask }],
		tile_lookup,
		verts,
		poly_verts,
		polys,
		nbrs,
		sg_off,
		sg_polys,
		wrng_lifts: Vec::new(),
	}
}

fn blank_refdata() -> RefData {
	RefData {
		frames: FxHashMap::default(),
		era_frames: FxHashMap::default(),
		zone_names: FxHashMap::default(),
		spawnz: FxHashMap::default(),
		named_wmo_areas: FxHashSet::default(),
		subzone_to_wmo: FxHashMap::default(),
		portal_lift_excl: PointIndex2D::default(),
		stationary_npc_excl: PointIndex2D::default(),
	}
}

fn make_tick(t: f32, wx: f32, wy: f32, flags: u8, npc_z: Option<f32>) -> TrackTick {
	TrackTick {
		t,
		wx,
		wy,
		real_z: None,
		ui_map_id: 1458,
		flags,
		speed: Some(7.0),
		level: 24,
		wmo_start: 0,
		wmo_len: 0,
		npc_anchor_z: npc_z,
		npc_anchor_id: None,
		busy_mask: 0,
		in_combat: false,
		dist_from_step: 50.0,
	}
}

#[test]
fn test_viterbi_multifloor_synthetic_stack() {
	// 3 stacked horizontal corridors along X in [0..40], Y in [0..10]:
	// Floor 0 (z = 0.0, outdoor): polys 0, 1, 2
	// Floor 1 (z = 12.0, indoor): polys 3, 4, 5
	// Floor 2 (z = 26.0, roof):   polys 6, 7, 8
	// Notice NO vertical edges between floors -> Viterbi must lock onto Floor 1 from an NPC anchor
	// at tick 1 AND propagate Floor 1 backward to tick 0 and forward to tick 2!
	let quads = vec![
		(0.0, 15.0, 0.0, 10.0, 0.0, false, 100),
		(15.0, 30.0, 0.0, 10.0, 0.0, false, 100),
		(30.0, 45.0, 0.0, 10.0, 0.0, false, 100),
		(0.0, 15.0, 0.0, 10.0, 12.0, true, 200),
		(15.0, 30.0, 0.0, 10.0, 12.0, true, 200),
		(30.0, 45.0, 0.0, 10.0, 12.0, true, 200),
		(0.0, 15.0, 0.0, 10.0, 26.0, false, 300),
		(15.0, 30.0, 0.0, 10.0, 26.0, false, 300),
		(30.0, 45.0, 0.0, 10.0, 26.0, false, 300),
	];
	let edges = vec![(0, 1), (1, 2), (3, 4), (4, 5), (6, 7), (7, 8)];
	let mesh = make_synthetic_mesh(&quads, &edges);

	let track = Track {
		c: 0,
		ticks: vec![
			make_tick(0.0, 7.0, 5.0, 0, None),
			make_tick(2.0, 22.0, 5.0, FLAG_INDOORS, Some(12.2)), // NPC anchor on Floor 1
			make_tick(4.0, 37.0, 5.0, 0, None),
		],
		npc_windows: Vec::new(),
		rest_times: Vec::new(),
		terminal_death: None,
		ended_by_teleport: false,
	};

	let mut scratch = ViterbiScratch::new();
	let mut out = Vec::new();
	match_track(&mesh, &track, &[], None, ViterbiConfig::default(), &mut scratch, &mut out);

	assert_eq!(out.len(), 3);
	assert_eq!(out[0].poly, Some(3), "should propagate Floor 1 backward to tick 0");
	assert_eq!(out[1].poly, Some(4), "should anchor on Floor 1 at tick 1");
	assert_eq!(out[2].poly, Some(5), "should propagate Floor 1 forward to tick 2");
	assert!((out[1].z - 12.0).abs() < 0.1);
}

#[test]
fn test_undercity_indoors_false_strictly_neutral() {
	// Undercity reports `IsIndoors() == false` on 100% of ticks even underground (`z = -42.6`).
	// Verify `emission_log_prob` gives IDENTICAL score for `indoor=true` vs `indoor=false` when `flags == 0`!
	let tick = make_tick(0.0, 10.0, 5.0, 0, None);
	let covered = CandidatePoly { poly_idx: 0, dist_xy: 0.0, z: -42.6, indoor: true, water: false, steep: false, wmo_area_id: 1497, near_water: false };
	let exposed = CandidatePoly { poly_idx: 1, dist_xy: 0.0, z: 62.5, indoor: false, water: false, steep: false, wmo_area_id: 153, near_water: false };

	let cfg = ViterbiConfig::default();
	let e_cov = emission_log_prob(&tick, &covered, &[], None, 0, 2, cfg);
	let e_exp = emission_log_prob(&tick, &exposed, &[], None, 0, 2, cfg);
	assert!((e_cov - e_exp).abs() < 1e-6, "indoors==false MUST be strictly neutral (got covered={e_cov}, exposed={e_exp})");

	// With Trade Quarter WMO subzone active (`1497`), underground covered floor wins cleanly even with `indoors == false`!
	let e_cov_wmo = emission_log_prob(&tick, &covered, &[1497], None, 0, 2, cfg);
	let e_exp_wmo = emission_log_prob(&tick, &exposed, &[1497], None, 0, 2, cfg);
	assert!(e_cov_wmo > e_exp_wmo + 7.0);

	// Conversely, when `flags == FLAG_INDOORS`, covered gets +2.5 and exposed gets -3.5 (+6.0 delta).
	let tick_in = make_tick(0.0, 10.0, 5.0, FLAG_INDOORS, None);
	let e_cov_in = emission_log_prob(&tick_in, &covered, &[], None, 0, 2, cfg);
	let e_exp_in = emission_log_prob(&tick_in, &exposed, &[], None, 0, 2, cfg);
	assert!((e_cov_in - e_exp_in - 6.0).abs() < 1e-5);
}

#[test]
fn test_antipoisoning_sybil_and_class_filters() {
	// Disconnected 6 yd gap between poly 0 (x: 0..10) and poly 1 (x: 16..26) at same Z = 10.0.
	let quads = vec![(0.0, 10.0, 0.0, 10.0, 10.0, false, 0), (16.0, 26.0, 0.0, 10.0, 10.0, false, 0)];
	let mesh = make_synthetic_mesh(&quads, &[]);
	let refdata = blank_refdata();

	let make_crossing = |fwd: bool, mounted: bool| -> (Track, Vec<MatchedTick>) {
		let flags = if mounted { FLAG_MOUNTED } else { 0 };
		let (x0, x1, p0, p1) = if fwd { (8.0, 18.0, 0, 1) } else { (18.0, 8.0, 1, 0) };
		let mut t0 = make_tick(0.0, x0, 5.0, flags, None);
		let mut t1 = make_tick(1.5, x1, 5.0, flags, None);
		t0.speed = Some(if mounted { 14.0 } else { 7.0 });
		t1.speed = Some(if mounted { 14.0 } else { 7.0 });
		let tr = Track { c: 0, ticks: vec![t0, t1], npc_windows: Vec::new(), rest_times: Vec::new(), terminal_death: None, ended_by_teleport: false };
		let mt = vec![
			MatchedTick { poly: Some(p0), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(p1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: true, fall_from_prev: false },
		];
		(tr, mt)
	};

	let mut astar = crate::wrng::LocalAStarScratch::new();

	// Case 1: 20 unestablished Sybil voters cross both ways -> MUST produce 0 stitches!
	let mut acc_sybil = LayerBAccum::default();
	for v_id in 0..20u32 {
		let mut local = VoterLayerB::default();
		for fwd in [true, false] {
			let (tr, mt) = make_crossing(fwd, false);
			extract_track_layer_b(&mesh, &tr, &mt, CharClass::Warrior, &[], &refdata, &mut astar, &mut local);
		}
		acc_sybil.merge_voter(v_id, &local, false); // NOT established!
	}
	let (st_sybil, _, _, _, _) = acc_sybil.finalize(&mesh, &refdata);
	assert_eq!(st_sybil.len(), 0, "unestablished Sybil voters must never auto-stitch");

	// Case 2: 6 established MAGE-ONLY voters cross both ways -> MUST fail `classes >= 3`!
	let mut acc_mage = LayerBAccum::default();
	for v_id in 0..6u32 {
		let mut local = VoterLayerB::default();
		for fwd in [true, false] {
			let (tr, mt) = make_crossing(fwd, false);
			extract_track_layer_b(&mesh, &tr, &mt, CharClass::Mage, &[], &refdata, &mut astar, &mut local);
		}
		acc_mage.merge_voter(v_id, &local, true);
	}
	let (st_mage, _, _, _, _) = acc_mage.finalize(&mesh, &refdata);
	assert_eq!(st_mage.len(), 0, "single-class Mage voters must fail >=3 classes gate");

	// Case 3: 5 established voters across 5 classes, unmounted, 0 deaths -> MUST PASS auto-stitch!
	let classes = [CharClass::Warrior, CharClass::Hunter, CharClass::Rogue, CharClass::Shaman, CharClass::Druid];
	let mut acc_good = LayerBAccum::default();
	for (v_id, &cls) in classes.iter().enumerate() {
		let mut local = VoterLayerB::default();
		for fwd in [true, false] {
			let (tr, mt) = make_crossing(fwd, false);
			extract_track_layer_b(&mesh, &tr, &mt, cls, &[], &refdata, &mut astar, &mut local);
		}
		acc_good.merge_voter(v_id as u32, &local, true);
	}
	let (st_good, _, _, _, _) = acc_good.finalize(&mesh, &refdata);
	assert_eq!(st_good.len(), 1, "5 bidir established voters across 5 classes must auto-stitch");

	// Case 4: Same 5 voters, but within 20 yd of a portal -> MUST REJECT!
	let mut ref_portal = blank_refdata();
	ref_portal.portal_lift_excl.insert(0, 12.0, 5.0);
	let (st_portal, _, _, _, _) = acc_good.finalize(&mesh, &ref_portal);
	assert_eq!(st_portal.len(), 0, "gap within 20 yd of portal must never auto-stitch");
}

#[test]
fn test_layer_c_drop_safety_and_class_filter() {
	// Drop of 20.0 yd (Tier C2 range `14.57..30.0`): poly 0 at z = 30.0, poly 1 at z = 10.0, disconnected.
	let quads = vec![(0.0, 10.0, 0.0, 10.0, 30.0, false, 0), (12.0, 40.0, 0.0, 10.0, 10.0, false, 0)];
	let mesh = make_synthetic_mesh(&quads, &[]);
	let mut astar = crate::wrng::LocalAStarScratch::new();

	let mut run_drop = |acc: &mut LayerCAccum, voter_id: u32, cls: CharClass, established: bool, fatal: bool| {
		let mut local = VoterLayerC::default();
		let death = fatal.then_some(DeathEvent {
			t: 2.5,
			c: 0,
			ui_map_id: 1413,
			wx: 15.0,
			wy: 5.0,
			in_combat: false,
			killer: None,
			killer_lvl: None,
			killer_elite: false,
			player_lvl: 20,
			after_falling_10s: true,
		});
		let deaths: Vec<DeathEvent> = death.into_iter().collect();
		let tr = Track {
			c: 0,
			ticks: vec![
				make_tick(0.0, 5.0, 5.0, 0, None),
				make_tick(1.0, 10.0, 5.0, FLAG_FALLING, None),
				make_tick(2.0, 15.0, 5.0, 0, None),
				make_tick(4.0, 30.0, 5.0, 0, None), // continued >= 10 yd
			],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: death,
			ended_by_teleport: false,
		};
		let mt = vec![
			MatchedTick { poly: Some(0), z: 30.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(0), z: 30.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: true },
			MatchedTick { poly: Some(1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
		];
		extract_track_layer_c(&mesh, &tr, &mt, cls, &deaths, &mut astar, &mut local);
		acc.merge_voter(voter_id, &local, established);
	};

	// 12 Mages only -> MUST NOT ship C2 drop (mitigated class!).
	let mut acc_mage = LayerCAccum::default();
	for v_id in 0..12u32 {
		run_drop(&mut acc_mage, v_id, CharClass::Mage, true, false);
	}
	let (_, ver_mage, _) = acc_mage.finalize(&mesh);
	assert_eq!(ver_mage.len(), 0, "Mage-only drops >14.57 yd must be rejected");

	// 6 non-mitigated established voters across 3 classes -> MUST ship C2 `crowd` drop!
	let mut acc_ok = LayerCAccum::default();
	let non_mit = [CharClass::Warrior, CharClass::Hunter, CharClass::Warlock, CharClass::Shaman];
	for i in 0..6u32 {
		run_drop(&mut acc_ok, i, non_mit[i as usize % non_mit.len()], true, false);
	}
	let (veto_ok, ver_ok, _) = acc_ok.finalize(&mesh);
	assert_eq!(veto_ok.len(), 0);
	assert_eq!(ver_ok.len(), 1);
	assert_eq!(ver_ok[0].kind, "crowd");

	// Add EVEN ONE unestablished FATAL_FALL voter -> MUST HARD-VETO the drop (0 verified drops)!
	run_drop(&mut acc_ok, 999, CharClass::Warrior, false, true);
	let (veto_fatal, ver_fatal, _) = acc_ok.finalize(&mesh);
	assert_eq!(ver_fatal.len(), 0, "even 1 fatal fall must hard-block C1/C2 drop!");
	assert!(!veto_fatal.is_empty(), "fatal rate > 1.5% must emit C0 vetoDrop");
}

#[test]
fn test_layer_d_level_60_ignores_low_level_hazard_disk() {
	let mut acc = LayerDAccum::default();
	// Create a hot cell in level band [21..25] (`band = 4`) with 20 passersby, 15 aggro, 4 elite deaths.
	let ck = HazardCellKey { bx: 10, by: 10, bz: 0, band: 4 };
	acc.cells.insert(
		ck,
		HazardCellAccum {
			n_pass: 20,
			aggro_w_sum: 15.0,
			aggro_voters: 15,
			death_w_sum: 12.0,
			death_voters: 4,
			elite_death_voters: 4,
			ui_map_id: 1431,
			sum_wx: 168.0 * 19.0,
			sum_wy: 168.0 * 19.0,
			sum_wz: 10.0 * 19.0,
			inc_cnt: 19,
			victim_lvls: vec![22; 19],
			killer_lvls: vec![26; 4],
		},
	);
	// Add benign baseline cells so zone baseline `r_z` is low (`~0.02`).
	for k in 0..20 {
		acc.cells.insert(HazardCellKey { bx: 100 + k, by: 100, bz: 0, band: 4 }, HazardCellAccum { n_pass: 50, aggro_w_sum: 1.0, aggro_voters: 1, ui_map_id: 1431, ..Default::default() });
	}

	let (disks, _) = acc.finalize();
	assert_eq!(disks.len(), 1);
	assert!(disks[0].elite);
	// Victim P80 = 22 (+5 = 27), Killer P80 = 26 (+6 = 32) -> maxLevel = min(27, 32) = 27!
	assert_eq!(disks[0].max_level, 27);
	assert!(point_hits_hazard(&disks, 168.0, 168.0, 10.0, 24).is_some(), "level 24 must see disk");
	assert!(point_hits_hazard(&disks, 168.0, 168.0, 10.0, 60).is_none(), "level 60 MUST ignore level-27 disk");
}

#[test]
fn test_layer_a_desire_and_layer_e_bimodal_priors() {
	assert_eq!(tier_from_voters(4), 0);
	assert_eq!(tier_from_voters(5), 1);
	assert_eq!(tier_from_voters(14), 1);
	assert_eq!(tier_from_voters(15), 2);
	assert_eq!(tier_from_voters(49), 2);
	assert_eq!(tier_from_voters(50), 3);

	// 2 stacked floors in same cell (`z = 0.0` and `z = 12.0`).
	let quads = vec![(0.0, 15.0, 0.0, 15.0, 0.0, false, 100), (0.0, 15.0, 0.0, 15.0, 12.0, true, 200)];
	let mesh = make_synthetic_mesh(&quads, &[]);

	let mut desire = DesireAccum::new(2);
	let mut layer_e = LayerEAccum::default();

	// 12 established voters on ground floor (z=0), 6 on upper indoor floor (z=12) -> bimodal!
	for v in 0..18 {
		let on_upper = v >= 12;
		let mut pset = FxHashSet::default();
		pset.insert(if on_upper { 1 } else { 0 });
		desire.merge_voter(&pset);

		let mut le = VoterLayerE::default();
		let tr = Track {
			c: 0,
			ticks: vec![make_tick(0.0, 5.0, 5.0, if on_upper { FLAG_INDOORS } else { 0 }, None)],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: None,
			ended_by_teleport: false,
		};
		let mt = vec![MatchedTick { poly: Some(if on_upper { 1 } else { 0 }), z: if on_upper { 12.0 } else { 0.0 }, dist_xy: 0.0, stack_size: 2, gap_from_prev: false, fall_from_prev: false }];
		extract_track_layer_e(&mesh, &tr, &mt, &mut le);
		layer_e.merge_voter(&mut le, true);
	}

	let (des, seeds, _) = desire.finalize(&mesh);
	assert_eq!(seeds.len(), 2);
	assert_eq!(des.len(), 2); // 12 -> tier 1, 6 -> tier 1

	let (priors, _, st) = layer_e.finalize(&mesh);
	assert_eq!(st.bimodal_cells, 1);
	assert!(priors.iter().any(|p| p.wmo_area_id == 0 && !p.indoors && p.prob_pct == 67 && (p.z_primary - 0.0).abs() < 0.5), "general prior should pick ground floor at 67% (12/18)");
	assert!(priors.iter().any(|p| p.wmo_area_id == 0 && p.indoors && p.prob_pct == 100 && (p.z_primary - 12.0).abs() < 0.5), "indoors=true prior should pick upper floor at 100% (6/6)");
}

#[test]
fn test_privacy_firewall_and_deterministic_80_20_split() {
	// Verify 80/20 split is deterministic and near 20%.
	let mut hold = 0usize;
	for i in 0..1000 {
		let k = format!("voter-{i:04}");
		let h1 = is_holdout_key(&k);
		let h2 = is_holdout_key(&k);
		assert_eq!(h1, h2);
		if h1 {
			hold += 1;
		}
	}
	assert!((160..=240).contains(&hold), "expected ~20% holdout, got {hold}/1000");

	// Clean overlay must pass privacy scanner with 0 violations.
	let mut maps = std::collections::BTreeMap::new();
	maps.insert(
		"0".to_string(),
		MapOverlay {
			desire: vec![(10, 20, 3, 2)],
			stitches: Vec::new(),
			demotions: Vec::new(),
			veto_drops: Vec::new(),
			verified_drops: Vec::new(),
			hazards: Vec::new(),
			floor_priors: Vec::new(),
			walked_seeds: vec![(10, 20, 3)],
		},
	);
	let clean = serde_json::to_string(&TelemetryOverlayFile { magic: "PTEL".to_string(), version: 1, maps }).unwrap();
	assert!(scan_text_for_privacy("clean.json", &clean).is_empty());

	// Any leaked path, cohort, hex token, timestamp, or contributor key MUST fail!
	assert!(!scan_text_for_privacy("bad1", r#"{"path":"/home/user/file"}"#).is_empty());
	assert!(!scan_text_for_privacy("bad2", r#"{"id":"a1b2c3d4e5f60718"}"#).is_empty());
	assert!(!scan_text_for_privacy("bad3", r#"{"cohort":"x"}"#).is_empty());
	assert!(!scan_text_for_privacy("bad4", r#"{"ts":"2026-12-17"}"#).is_empty());
	assert!(!scan_text_for_privacy("bad5", r#"{"contributor":"local"}"#).is_empty());
	let _ = TILE_SIDE;
}

#[test]
fn test_desire_local_percentile_city_scaling_and_seed_quorum() {
	assert_eq!(WALKED_SEED_MIN_VOTERS, 4);
	// Quiet zone (`p90 <= 50`) preserves exact `5 / 15 / 50`.
	assert_eq!(thresholds_for_p90(30), (5, 15, 50));
	assert_eq!(thresholds_for_p90(50), (5, 15, 50));
	// Busy city (`p90 = 400`) scales to `(48, 120, 260)`.
	assert_eq!(thresholds_for_p90(400), (48, 120, 260));

	// Build a 2-tile synthetic mesh:
	// - Tile (90, 270) = busy city macro-cell (9, 27) with 20 polygons spanning 3..420 voters
	// - Tile (10, 10)  = quiet wilderness macro-cell (1, 1) with 5 polygons spanning 3..55 voters
	let mut quads = Vec::new();
	for i in 0..25 {
		let x0 = (i as f32) * 3.0;
		quads.push((x0, x0 + 2.5, 0.0, 5.0, 0.0, false, 0));
	}
	let mut mesh = make_synthetic_mesh(&quads, &[]);
	mesh.tiles = vec![
		TileMeta { tx: 90, ty: 270, poly_start: 0, poly_end: 20, sg_off_base: 0, multi_floor_mask: 0 },
		TileMeta { tx: 10, ty: 10, poly_start: 20, poly_end: 25, sg_off_base: 0, multi_floor_mask: 0 },
	];
	for pi in 0..20 {
		mesh.polys[pi].tile_idx = 0;
		mesh.polys[pi].raw_poly_idx = pi as u16;
	}
	for pi in 20..25 {
		mesh.polys[pi].tile_idx = 1;
		mesh.polys[pi].raw_poly_idx = (pi - 20) as u16;
	}

	let mut acc = DesireAccum::new(25);
	// Busy city cell: 10 wall-hugging strips (50..80), 6 side alleys (100..220), 4 main highways (280..420).
	let city_counts: [u16; 20] = [3, 4, 15, 30, 50, 55, 60, 65, 70, 80, 100, 130, 150, 180, 200, 220, 280, 320, 400, 420];
	for (pi, &c) in city_counts.iter().enumerate() {
		acc.counts[pi] = c;
	}
	// Quiet zone cell: p90 across [3, 4, 10, 20, 55] -> idx = round(4 * 0.90) = 4 -> wait: make 10 polys or keep p90 <= 50.
	// With [3, 4, 10, 20, 50], p90 = 50 -> exact 5/15/50!
	let quiet_counts: [u16; 5] = [3, 4, 10, 20, 50];
	for (off, &c) in quiet_counts.iter().enumerate() {
		acc.counts[20 + off] = c;
	}

	let (desire, seeds, _) = acc.finalize(&mesh);

	// `walkedSeeds` requires `v >= 4`: poly 0 (v=3) and poly 20 (v=3) MUST be excluded!
	assert!(!seeds.contains(&(90, 270, 0)), "v=3 must NOT enter walkedSeeds");
	assert!(seeds.contains(&(90, 270, 1)), "v=4 MUST enter walkedSeeds");
	assert!(!seeds.contains(&(10, 10, 0)), "v=3 in quiet zone must NOT enter walkedSeeds");
	assert!(seeds.contains(&(10, 10, 1)), "v=4 in quiet zone MUST enter walkedSeeds");
	assert_eq!(seeds.len(), 23);

	// Busy city: sorted has 20 walked polys (`v >= 3`), idx = round(19 * 0.90) = 17 -> p90 = 320 -> (38, 96, 208).
	let city_tiers: Vec<(u16, u8)> = desire.iter().filter(|d| d.0 == 90 && d.1 == 270).map(|d| (d.2, d.3)).collect();
	let city_t3 = city_tiers.iter().filter(|&&(_, t)| t == 3).count();
	// Only the 5 true highway polys (`220, 280, 320, 400, 420 >= 208`) get Tier 3 (~25%), NOT the 16 polys with `v >= 50` (80%)!
	assert_eq!(city_t3, 5, "city Tier 3 must isolate top highways, not saturate at v>=50");
	assert!(city_tiers.iter().any(|&(p, t)| p == 4 && t == 1), "v=50 wall-hugging strip in busy city must drop to Tier 1");
	assert!(!city_tiers.iter().any(|&(p, _)| p == 3), "v=30 below city t1=38 must drop to Tier 0");

	// Quiet zone: p90 = 50 -> exact 5 / 15 / 50 preserved!
	let quiet_tiers: Vec<(u16, u8)> = desire.iter().filter(|d| d.0 == 10 && d.1 == 10).map(|d| (d.2, d.3)).collect();
	assert_eq!(quiet_tiers, vec![(2, 1), (3, 2), (4, 3)]);
}

#[test]
fn test_drops_high_altitude_fatal_does_not_veto_lower_safe_deck() {
	// 3 stacked/adjacent decks:
	// - Poly 0 (x 0..12, y 0..12, z = 65.0): high tower top (fatal 65 yd fall into plaza!)
	// - Poly 1 (x 0..12, y 0..12, z = 12.0): safe lower balcony (12 yd drop into same plaza!)
	// - Poly 2 (x 14..40, y 0..12, z = 0.0): lower plaza landing
	let quads = vec![(0.0, 12.0, 0.0, 12.0, 65.0, false, 0), (0.0, 12.0, 0.0, 12.0, 12.0, false, 0), (14.0, 40.0, 0.0, 12.0, 0.0, false, 0)];
	let mesh = make_synthetic_mesh(&quads, &[]);
	let mut astar = crate::wrng::LocalAStarScratch::new();
	let mut acc = LayerCAccum::default();

	// 1. Two players fall fatally from the 65 yd tower top onto the plaza `(18, 6, 0)`!
	for v_id in 0..2u32 {
		let mut local = VoterLayerC::default();
		let death = DeathEvent { t: 3.0, c: 0, ui_map_id: 1454, wx: 18.0, wy: 6.0, in_combat: false, killer: None, killer_lvl: None, killer_elite: false, player_lvl: 30, after_falling_10s: true };
		let tr = Track {
			c: 0,
			ticks: vec![make_tick(0.0, 6.0, 6.0, 0, None), make_tick(1.0, 11.0, 6.0, FLAG_FALLING, None), make_tick(2.8, 18.0, 6.0, 0, None)],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: Some(death),
			ended_by_teleport: false,
		};
		let mt = vec![
			MatchedTick { poly: Some(0), z: 65.0, dist_xy: 0.0, stack_size: 2, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(0), z: 65.0, dist_xy: 0.0, stack_size: 2, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(2), z: 0.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: true },
		];
		extract_track_layer_c(&mesh, &tr, &mt, CharClass::Warrior, &[death], &mut astar, &mut local);
		acc.merge_voter(v_id, &local, true);
	}

	// 2. Four established players across 2 non-mit classes safely jump off the 12 yd lower balcony into the SAME plaza `(18, 6, 0)`!
	let classes = [CharClass::Warrior, CharClass::Hunter, CharClass::Rogue, CharClass::Shaman];
	for (idx, &cls) in classes.iter().enumerate() {
		let mut local = VoterLayerC::default();
		let tr = Track {
			c: 0,
			ticks: vec![make_tick(0.0, 6.0, 6.0, 0, None), make_tick(1.0, 11.0, 6.0, FLAG_FALLING, None), make_tick(2.0, 18.0, 6.0, 0, None), make_tick(4.0, 34.0, 6.0, 0, None)],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: None,
			ended_by_teleport: false,
		};
		let mt = vec![
			MatchedTick { poly: Some(1), z: 12.0, dist_xy: 0.0, stack_size: 2, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(1), z: 12.0, dist_xy: 0.0, stack_size: 2, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(2), z: 0.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: true },
			MatchedTick { poly: Some(2), z: 0.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
		];
		extract_track_layer_c(&mesh, &tr, &mt, cls, &[], &mut astar, &mut local);
		acc.merge_voter(100 + idx as u32, &local, true);
	}

	let (vetos, verified, _) = acc.finalize(&mesh);
	assert_eq!(vetos.len(), 1, "high-altitude fatal fall must still emit C0 vetoDrop");
	assert_eq!(verified.len(), 1, "high-altitude fatal fall MUST NOT veto safe 12 yd lower balcony drop!");
	assert_eq!(verified[0].kind, "safe");
	assert_eq!(check_drop_fatal_overlap(&verified, &acc.all_fatal_sites), 0, "eval fatal overlap check must agree: 0 overlaps");

	// Direct check: same-height fatal fall DOES match, high-altitude does NOT.
	let high_fatal = [11.0, 6.0, 65.0, 18.0, 6.0, 0.0];
	let same_fatal = [11.0, 6.0, 14.0, 18.0, 6.0, 0.0];
	assert!(!drop_matches_fatal(11.0, 6.0, 12.0, 18.0, 6.0, 0.0, &high_fatal, VETO_RADIUS_YD));
	assert!(drop_matches_fatal(11.0, 6.0, 12.0, 18.0, 6.0, 0.0, &same_fatal, VETO_RADIUS_YD));
}

#[test]
fn test_drops_medoid_snapping_on_curved_cliff_lip_and_cluster_merge() {
	// Horseshoe / twin-battlement cliff lip at z = 25.0 wrapping around an empty air bay at (2.75, 2.75):
	// - Poly 0: x in [-6..-0.2], y in [5.8..12], z = 25.0 (lip point (-0.5, 6.0))
	// - Poly 1: x in [5.8..12], y in [-6..-0.2], z = 25.0 (lip point (6.0, -0.5))
	// - Poly 2: landing plaza x in [8..35], y in [8..35], z = 15.0 (10 yd safe drop, d_xy ~ 17 yd!)
	// Observed lips (-0.5, 6.0) and (6.0, -0.5) are 9.19 yd apart (merge into 1 cluster!).
	// Their geometric mean (2.75, 2.75) sits 4.24 yd over open air (fails old 4.0 yd snap_3d!),
	// while the medoid lies directly ON the observed cliff lip polygon!
	let quads = vec![(-6.0, -0.2, 5.8, 12.0, 25.0, false, 0), (5.8, 12.0, -6.0, -0.2, 25.0, false, 0), (8.0, 35.0, 8.0, 35.0, 15.0, false, 0)];
	let mesh = make_synthetic_mesh(&quads, &[(0, 1)]);
	assert!(mesh.snap_3d(2.75, 2.75, 25.0, 4.0, 3.5).is_none(), "sanity: geometric mean (2.75,2.75) is in mid-air outside 4.0 yd snap");

	let mut astar = crate::wrng::LocalAStarScratch::new();
	let mut acc = LayerCAccum::default();

	// 4 distinct established voters split 2+2 across the two arms (each arm alone has only 2 < 4,
	// so ONLY cluster merging + medoid snapping recovers this drop!).
	// Also feed voter 0 on BOTH arms to verify exact distinct-voter dedup (cannot double-count voter 0!).
	let obs_specs = [
		(0u32, CharClass::Warrior, -0.5f32, 6.0f32, 0u32),
		(0u32, CharClass::Warrior, 6.0f32, -0.5f32, 1u32), // duplicate voter across merged buckets!
		(1u32, CharClass::Hunter, -0.5f32, 6.0f32, 0u32),
		(2u32, CharClass::Shaman, 6.0f32, -0.5f32, 1u32),
	];
	for &(v_id, cls, lx, ly, lpoly) in &obs_specs {
		let mut local = VoterLayerC::default();
		let tr = Track {
			c: 0,
			ticks: vec![make_tick(0.0, lx, ly, FLAG_FALLING, None), make_tick(1.5, 14.0, 14.0, 0, None), make_tick(3.5, 28.0, 28.0, 0, None)],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: None,
			ended_by_teleport: false,
		};
		let mt = vec![
			MatchedTick { poly: Some(lpoly), z: 25.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(2), z: 15.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: true },
			MatchedTick { poly: Some(2), z: 15.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
		];
		extract_track_layer_c(&mesh, &tr, &mt, cls, &[], &mut astar, &mut local);
		acc.merge_voter(v_id, &local, true);
	}
	// Only 3 distinct voters (0, 1, 2) even though 4 records exist -> MUST NOT pass C1 quorum of 4!
	let (_, ver_three, _) = acc.finalize(&mesh);
	assert_eq!(ver_three.len(), 0, "duplicate voter across merged buckets must not inflate quorum past 3");

	// Add 4th distinct established voter on arm 1 -> now 4 distinct voters across 3 classes -> MUST PASS!
	{
		let mut local = VoterLayerC::default();
		let tr = Track {
			c: 0,
			ticks: vec![make_tick(0.0, 6.0, -0.5, FLAG_FALLING, None), make_tick(1.5, 14.0, 14.0, 0, None), make_tick(3.5, 28.0, 28.0, 0, None)],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: None,
			ended_by_teleport: false,
		};
		let mt = vec![
			MatchedTick { poly: Some(1), z: 25.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(2), z: 15.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: true },
			MatchedTick { poly: Some(2), z: 15.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
		];
		extract_track_layer_c(&mesh, &tr, &mt, CharClass::Rogue, &[], &mut astar, &mut local);
		acc.merge_voter(3, &local, true);
	}

	let (_, ver_four, _) = acc.finalize(&mesh);
	assert_eq!(ver_four.len(), 1, "merged curved-lip cluster with medoid snapping & d_xy ~ 19 yd must ship C1 safe drop");
	assert_eq!(ver_four[0].kind, "safe");
	assert!(mesh.snap_3d(ver_four[0].sx, ver_four[0].sy, ver_four[0].sz, 1.0, 1.0).is_some(), "emitted launch point must sit strictly on cliff lip polygon");
}

#[test]
fn test_drops_c2_crowd_gates_and_walked_descents_ignore_jumpers() {
	// 22.0 yd drop (`h > 20.0 yd`, `dmg_frac = 0.018*22 - 0.2426 = 0.1534 <= 0.25`): requires `pure_no_mit_voters >= 2` and `take_rate >= 0.15`.
	let quads = vec![(0.0, 10.0, 0.0, 10.0, 32.0, false, 0), (20.0, 50.0, 0.0, 10.0, 10.0, false, 0)];
	let mesh = make_synthetic_mesh(&quads, &[]);
	let mut astar = crate::wrng::LocalAStarScratch::new();

	// 6 Rogues/Druids/Mages only (0 pure_no_mit voters) -> MUST fail `h > 20 => pure_no_mit >= 2`!
	let mut acc_no_pure = LayerCAccum::default();
	let mix = [CharClass::Rogue, CharClass::Druid, CharClass::Rogue, CharClass::Druid, CharClass::Rogue, CharClass::Druid];
	for (v_id, &cls) in mix.iter().enumerate() {
		let mut local = VoterLayerC::default();
		let tr = Track {
			c: 0,
			ticks: vec![
				make_tick(0.0, 5.0, 5.0, 0, None),
				make_tick(1.0, 9.0, 5.0, FLAG_FALLING, None),
				make_tick(2.5, 22.0, 5.0, 0, None),
				make_tick(4.0, 30.0, 5.0, 0, None),
				make_tick(6.0, 42.0, 5.0, 0, None),
			],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: None,
			ended_by_teleport: false,
		};
		let mt = vec![
			MatchedTick { poly: Some(0), z: 32.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(0), z: 32.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: true },
			MatchedTick { poly: Some(1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
		];
		extract_track_layer_c(&mesh, &tr, &mt, cls, &[], &mut astar, &mut local);
		// Verify jumpers do NOT pollute `walked_descents` even when grounded ticks span > 14 yd within 60 s!
		assert!(local.walked_descents.is_empty(), "falling track must not record non-falling walked_descent");
		acc_no_pure.merge_voter(v_id as u32, &local, true);
	}
	let (_, ver_no_pure, _) = acc_no_pure.finalize(&mesh);
	assert_eq!(ver_no_pure.len(), 0, "h > 20 yd with 0 pure_no_mit voters must be rejected");

	// Add 2 Warriors (pure no-mit) -> now 8 clean voters, 3 non-mit classes, 2 pure_no_mit -> MUST PASS!
	for v_id in 10..12u32 {
		let mut local = VoterLayerC::default();
		let tr = Track {
			c: 0,
			ticks: vec![make_tick(0.0, 5.0, 5.0, 0, None), make_tick(1.0, 9.0, 5.0, FLAG_FALLING, None), make_tick(2.5, 22.0, 5.0, 0, None), make_tick(4.5, 40.0, 5.0, 0, None)],
			npc_windows: Vec::new(),
			rest_times: Vec::new(),
			terminal_death: None,
			ended_by_teleport: false,
		};
		let mt = vec![
			MatchedTick { poly: Some(0), z: 32.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(0), z: 32.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
			MatchedTick { poly: Some(1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: true },
			MatchedTick { poly: Some(1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
		];
		extract_track_layer_c(&mesh, &tr, &mt, CharClass::Warrior, &[], &mut astar, &mut local);
		acc_no_pure.merge_voter(v_id, &local, true);
	}
	let (_, ver_ok, _) = acc_no_pure.finalize(&mesh);
	assert_eq!(ver_ok.len(), 1, "22 yd drop with 8 clean voters, 3 non-mit classes, 2 pure_no_mit must ship C2 crowd drop");
	assert_eq!(ver_ok[0].kind, "crowd");
}

#[test]
fn test_qa_stitch_tightens_cadence_ticks_to_true_narrow_seam() {
	// Two connected corridors separated by a 2.0 yd mesh seam between x=12.0 and x=14.0 (z=10.0):
	// Side A: poly 0 (x 0..6) -- poly 1 (x 6..12)
	// Side B: poly 2 (x 14..20) -- poly 3 (x 20..26)
	// Players walk at 7 yd/s with ~2s tick cadence: ticks land at x=4.0 (poly 0) and x=18.0 (poly 2) -> raw 14.0 yd > 12 yd!
	// Seam tightening slides endpoints to x~11.75 (poly 1) and x~14.25 (poly 2) -> true 2.5 yd seam!
	let quads = vec![(0.0, 6.0, 0.0, 8.0, 10.0, false, 0), (6.0, 12.0, 0.0, 8.0, 10.0, false, 0), (14.0, 20.0, 0.0, 8.0, 10.0, false, 0), (20.0, 26.0, 0.0, 8.0, 10.0, false, 0)];
	let mesh = make_synthetic_mesh(&quads, &[(0, 1), (2, 3)]);
	let refdata = blank_refdata();
	let mut astar = crate::wrng::LocalAStarScratch::new();
	let mut acc = LayerBAccum::default();

	let classes = [CharClass::Warrior, CharClass::Hunter, CharClass::Rogue, CharClass::Shaman, CharClass::Druid];
	for (v_id, &cls) in classes.iter().enumerate() {
		let mut local = VoterLayerB::default();
		// Forward tick pair shifted left (x=4 -> x=18, 14 yd); reverse tick pair shifted right (x=22 -> x=8, 14 yd).
		for (x0, p0, x1, p1) in [(4.0f32, 0u32, 18.0f32, 2u32), (22.0f32, 3u32, 8.0f32, 1u32)] {
			let tr = Track {
				c: 0,
				ticks: vec![make_tick(0.0, x0, 4.0, 0, None), make_tick(2.0, x1, 4.0, 0, None)],
				npc_windows: Vec::new(),
				rest_times: Vec::new(),
				terminal_death: None,
				ended_by_teleport: false,
			};
			let mt = vec![
				MatchedTick { poly: Some(p0), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: false, fall_from_prev: false },
				MatchedTick { poly: Some(p1), z: 10.0, dist_xy: 0.0, stack_size: 1, gap_from_prev: true, fall_from_prev: false },
			];
			extract_track_layer_b(&mesh, &tr, &mt, cls, &[], &refdata, &mut astar, &mut local);
		}
		acc.merge_voter(v_id as u32, &local, true);
	}

	let (stitches, _, _, _, _) = acc.finalize(&mesh, &refdata);
	assert_eq!(stitches.len(), 1, "asymmetric 14 yd cadence ticks across a 2 yd seam must tighten & merge into 1 auto-stitch");
	let st = &stitches[0];
	let gap = (st.ex - st.sx).hypot(st.ey - st.sy);
	assert!(gap <= 3.5, "tightened stitch should span the ~2.5 yd seam, got {gap:.2} yd");
}
