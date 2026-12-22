//! Polestar 3D Convex-Polygon Navigation Mesh Compiler & Shared Router (`format = 6`).
//!
//! Pipeline:
//! 0. `verify`: SHA-256 + byte-length verification of `.wrng` inputs + clean-directory guard
//! 1. `wrng`: streaming WRNG v1 ingest, Recast->WoW transform, voxel quantization, CCW enforce, strip all `art == 1`
//! 2. `overlay`: clean Polestar roads, hubs, WMO areas, indoor/city, `16x16` MCNK `D.zone`, optional telemetry `desireTier`
//! 3. `prune`: select bounded slides and playable components bridged by lifts and overrides
//! 4. `merge`: optional compactness-ordered coplanar convex polygon merger (`zTol = 0.4 yd`, `<= 6` verts)
//! 5. `codec::canonicalize_continent_bfs`: canonical `VXL2+` BFS polygon ordering (locks final `1..=np` indices!)
//! 6. `offmesh`: 100% Polestar-owned 42-byte off-mesh links (lifts, curated overrides, safe drops, telemetry)
//! 7. `macro_graph`: Tier-2 De-Cliqued Sparse Region-Portal Pareto graph + 12-landmark Directed ALT per style
//! 8. `codec` + `emit` + `check`: `VXL2+` `5x5` zlib-9 chunks, deterministic `BTreeMap` Lua addon + `.pmsh` + verifier

pub mod check;
pub mod clearance;
pub mod codec;
pub mod cost;
pub mod cuts;
pub mod emit;
pub mod macro_graph;
pub mod merge;
pub mod offmesh;
pub mod overlay;
pub mod prune;
pub mod router;
pub mod telemetry;
pub mod verify;
pub mod wrng;

use crate::codec::{canonicalize_continent_bfs, compute_border_exceptions, encode_continent_chunks};
use crate::emit::{emit_addon_pack, write_pmsh, CompiledContinent, EmitSummary};
use crate::macro_graph::build_macro_graph;
use crate::merge::{merge_continent, DEFAULT_Z_TOL, MAX_MERGED_VERTS};
use crate::offmesh::{build_offmesh, collect_prune_bridges};
use crate::overlay::{apply_overlays, newest_area_table, recount_overlay_stats, OverlayInputs};
use crate::prune::{collect_seeds, prune_continent_indexed, strip_buried_under_city_indexed, Islands, PruneTier};
use crate::telemetry::{encode_floor_priors, encode_hazards, TelemetryOverlayFile};
use crate::verify::verify_mesh_file;
use crate::wrng::read_wrng;
use forge_nav::grid::Grid;
use forge_nav::legs::Nav;
use forge_nav::pack::chokepoints::{chokepoints, lift_rides, Choke, Side};
use forge_nav::pack::layers::{AreaTable, Frames};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

/// Options for `pack_mesh` (`forge nav pack-mesh`).
pub struct PackMeshOpts<'a> {
	pub root: &'a Path,
	pub mesh_dir: &'a Path,
	pub layers_dir: Option<&'a Path>,
	pub grid_dir: Option<&'a Path>,
	pub out_dir: &'a Path,
	pub pmsh_out: Option<&'a Path>,
	pub telemetry_path: Option<&'a Path>,
	pub overrides_path: Option<&'a Path>,
	pub maps: &'a [u32],
	pub tier: PruneTier,
	pub merge: bool,
	pub synthesize_drops: bool,
	pub clearance: Option<&'a offmesh::LinkFilter<'a>>,
	pub date: &'a str,
	pub log: &'a (dyn Fn(&str) + Sync),
}

/// Compile one continent from verified `.wrng` + Polestar overlays into `CompiledContinent`.
pub fn compile_continent(opts: &PackMeshOpts, map_id: u32, telemetry_doc: Option<&TelemetryOverlayFile>, area_table_path: Option<&Path>) -> Result<CompiledContinent, String> {
	let t0 = Instant::now();
	let log = opts.log;
	let tel = telemetry_doc.and_then(|t| t.for_map(map_id));

	// Stage 0: Verify .wrng SHA-256 & byte length + clean directory.
	let verified = verify_mesh_file(opts.mesh_dir, map_id)?;
	log(&format!("map {map_id}: verified {} ({:.1} MiB, sha256 {}..)", verified.filename, verified.bytes as f64 / (1024.0 * 1024.0), &verified.sha256[..12]));

	// Stage 1: Stream-read WRNG v1, Recast->WoW transform, voxel quantization, CCW enforce, strip art==1.
	let mut mesh = read_wrng(&verified.path, map_id)?;
	let ingest_stats = mesh.stats;
	log(&format!(
		"map {map_id}: ingest {} tiles, {} ground polys, stripped {} raw off-mesh polys, reversed {} to CCW (max quant err {:.4} yd) [{:.1}s]",
		ingest_stats.tiles,
		ingest_stats.raw_ground_polys,
		ingest_stats.stripped_offmesh_polys,
		ingest_stats.reversed_to_ccw,
		ingest_stats.max_quant_err_yd,
		t0.elapsed().as_secs_f64()
	));

	// Stage 2: Prepare the walkable anchors and classify indoor ramp endpoints.
	offmesh::preserve_steps(&mut mesh, opts.root, opts.overrides_path, opts.grid_dir)?;
	let bridges = collect_prune_bridges(opts.root, opts.grid_dir, area_table_path, opts.overrides_path, map_id);
	let seeds = collect_seeds(opts.root, map_id, &bridges, tel)?;

	let mut overlays = apply_overlays(&mut mesh, &OverlayInputs { root: opts.root, layers_dir: opts.layers_dir, grid_dir: opts.grid_dir, area_table: area_table_path, telemetry: tel })?;

	// Stage 3: Prune unsafe slides and unreachable components.
	let mut islands = Islands::default();
	let grid = opts.grid_dir.map(|dir| Grid::open(dir, 8)).transpose().map_err(|e| e.to_string())?;
	let prune_stats = prune_continent_indexed(&mut mesh, &seeds, &bridges, opts.tier, &mut islands, grid.as_ref());
	log(&format!(
		"map {map_id}: prune ({:?}) kept {} polys in {} tiles (dropped {} rutsch, {} unseeded, {} buried shells; {}/{} comps kept, {} seeds, {} bridges) [{:.1}s]",
		opts.tier,
		prune_stats.kept_polys,
		prune_stats.kept_tiles,
		prune_stats.dropped_rutsch,
		prune_stats.dropped_unseeded,
		prune_stats.buried_shells,
		prune_stats.kept_components,
		prune_stats.total_components,
		prune_stats.seeds_matched,
		prune_stats.bridges_linked,
		t0.elapsed().as_secs_f64()
	));

	// Stage 3.5: Strip buried ADT terrain slabs underneath capital city WMOs + re-prune orphaned fragments.
	let strip_stats = strip_buried_under_city_indexed(&mut mesh, &seeds, &bridges, opts.tier, &mut islands, grid.as_ref());
	recount_overlay_stats(&mesh, &mut overlays);
	if strip_stats.stripped_buried > 0 || strip_stats.stripped_orphans > 0 {
		log(&format!(
			"map {map_id}: stripped {} buried under-city terrain polys (+{} orphans) -> {} polys in {} tiles [{:.1}s]",
			strip_stats.stripped_buried,
			strip_stats.stripped_orphans,
			strip_stats.kept_polys,
			strip_stats.kept_tiles,
			t0.elapsed().as_secs_f64()
		));
	}

	let os = overlays.stats;
	log(&format!(
		"map {map_id}: overlays road={}, gentle={}, steep={}, indoor={}, city={}, covered={}, water={}, hubA={}, hubH={}, wmoPolys={} ({} areas), zones={} [{:.1}s]",
		os.road,
		os.gentle,
		os.steep,
		os.indoor,
		os.city,
		os.covered,
		os.water,
		os.hub_alliance,
		os.hub_horde,
		os.wmo_polys,
		overlays.area_names.len(),
		os.zone_clusters,
		t0.elapsed().as_secs_f64()
	));

	// Stage 4 (optional): Compactness-ordered coplanar convex polygon merge.
	if opts.merge {
		let ms = merge_continent(&mut mesh, DEFAULT_Z_TOL, MAX_MERGED_VERTS);
		log(&format!("map {map_id}: merge {} -> {} polys ({} merges) [{:.1}s]", ms.before_polys, ms.after_polys, ms.merges, t0.elapsed().as_secs_f64()));
	}

	// Canonicalize polygon order inside every tile into exact VXL2+ BFS order BEFORE offmesh & macro indexing!
	canonicalize_continent_bfs(&mut mesh);

	// Compute Chokepoints (reusing Polestar's clean grid chokepoints when --grid is available).
	let chokes = build_continent_chokepoints(opts.root, opts.grid_dir, area_table_path, map_id);

	// Stage 5: Synthesize 100% Polestar-owned 42-byte off-mesh links.
	let (offmesh_links, offmesh_stats) = build_offmesh(&mut mesh, opts.root, opts.grid_dir, area_table_path, opts.overrides_path, &chokes, tel, opts.synthesize_drops, opts.clearance, &islands)?;
	log(&format!(
		"map {map_id}: off-mesh {} total (lifts={}, overrides={}, dryDrops={}, waterDrops={}, telStitches={}, indoorStitches={}, telDrops={}) [{:.1}s]",
		offmesh_stats.total,
		offmesh_stats.lifts,
		offmesh_stats.overrides,
		offmesh_stats.dry_drops,
		offmesh_stats.water_drops,
		offmesh_stats.telemetry_stitches,
		offmesh_stats.indoor_stitches,
		offmesh_stats.telemetry_drops,
		t0.elapsed().as_secs_f64()
	));

	// Detect rare cross-tile border exceptions after final BFS indexing.
	let border_ex = compute_border_exceptions(&mesh);

	// Stage 6: Build Tier-2 De-Cliqued Sparse Region-Portal Pareto Macro Graph + 4-style 12-landmark ALT.
	let (macro_graph, mut macro_stats) = build_macro_graph(&mesh, &overlays, &offmesh_links, &border_ex)?;
	macro_stats.zlib_bytes = crate::codec::zlib9(&macro_graph.encode()).len();
	log(&format!(
		"map {map_id}: macro {} nodes, {} edges, {} cells, {} landmarks (raw {:.1} KiB, zlib {:.1} KiB) [{:.1}s]",
		macro_stats.nodes,
		macro_stats.edges,
		macro_stats.cells,
		macro_stats.landmarks,
		macro_stats.raw_bytes as f64 / 1024.0,
		macro_stats.zlib_bytes as f64 / 1024.0,
		t0.elapsed().as_secs_f64()
	));

	// Stage 7a: Encode all tiles into 5x5 VXL2+ zlib-9 chunks.
	let chunks = encode_continent_chunks(&mesh, &border_ex)?;
	let tile_count = mesh.tiles.len();
	let poly_count: usize = mesh.tiles.iter().map(|t| t.polys.len()).sum();
	let vert_count: usize = mesh.tiles.iter().map(|t| t.verts.len()).sum();
	log(&format!(
		"map {map_id}: VXL2+ {} chunks, {} borderEx (raw {:.2} MiB, zlib9 {:.2} MiB) [{:.1}s]",
		chunks.chunks.len(),
		chunks.total_border_exceptions,
		chunks.total_raw_bytes as f64 / (1024.0 * 1024.0),
		chunks.total_zlib_bytes as f64 / (1024.0 * 1024.0),
		t0.elapsed().as_secs_f64()
	));

	// Encode optional telemetry hazard & floor-prior overlays.
	let hazards_raw = tel.map_or_else(Vec::new, |t| encode_hazards(mesh.orig_wx, mesh.orig_wy, &t.hazards));
	let macro_hazards_raw = tel.map_or_else(Vec::new, |t| macro_graph.encode_macro_hazards(mesh.orig_wx, mesh.orig_wy, &t.hazards));
	let floor_priors_raw = tel.map_or_else(Vec::new, |t| encode_floor_priors(&t.floor_priors));

	Ok(CompiledContinent {
		map_id,
		verified,
		orig_wx: mesh.orig_wx,
		orig_wy: mesh.orig_wy,
		tile_count,
		poly_count,
		vert_count,
		ingest_stats,
		prune_stats,
		overlays,
		offmesh_links,
		offmesh_stats,
		macro_graph,
		macro_stats,
		chunks,
		hazards_raw,
		macro_hazards_raw,
		floor_priors_raw,
		chokepoints: chokes,
	})
}

fn build_continent_chokepoints(root: &Path, grid_dir: Option<&Path>, area_table: Option<&Path>, map_id: u32) -> Vec<Choke> {
	let Some(gdir) = grid_dir.filter(|g| g.join("index.json").is_file()) else {
		return Vec::new();
	};
	let Some(at_path) = area_table.filter(|p| p.is_file()) else {
		return Vec::new();
	};
	let Ok(areas) = AreaTable::read(at_path) else { return Vec::new() };
	let Ok(grid) = Grid::open(gdir, 16) else { return Vec::new() };
	let nav = Nav::new(Arc::new(grid));
	let read_opt = |p: PathBuf| std::fs::read(p).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()).unwrap_or(Value::Null);
	let forever = root.join("data/forever");
	let zones = read_opt(forever.join("zones.json"));
	let map_frames = read_opt(forever.join("map-frames.json"));
	let frames = Frames::new(&map_frames, zones);
	let aids = read_opt(gdir.join("aids.json"));
	let lifts_doc = read_opt(gdir.join("lifts.json"));
	let lifts_c: Vec<Value> = lifts_doc[map_id.to_string()].as_array().cloned().unwrap_or_default();
	let rides = std::fs::read_to_string(at_path.with_file_name("TransportAnimation.csv")).map(|s| lift_rides(&s)).unwrap_or_default();
	let mut out = chokepoints(&nav, map_id, &aids, &lifts_c, &rides, &frames, &areas);
	if map_id == 1 {
		// Reviewed Darkcloud Pinnacle rope bridges between mesas (Thousand Needles).
		let bridges: [(f64, f64, f64, (f64, f64), (f64, f64)); 8] = [
			(-4887.2, -2029.3, 84.2, (-4878.8, -2005.1), (-4896.1, -2053.9)),
			(-4837.1, -1923.5, 84.0, (-4808.6, -1896.9), (-4865.6, -1950.1)),
			(-4990.4, -1876.5, 79.0, (-4955.0, -1857.3), (-5025.1, -1895.4)),
			(-4955.9, -1954.3, 80.8, (-4903.9, -1965.8), (-5007.9, -1942.8)),
			(-5137.4, -2060.3, 82.0, (-5127.2, -2007.8), (-5147.5, -2112.4)),
			(-4964.9, -2079.5, 80.0, (-4940.8, -2066.9), (-4989.1, -2092.0)),
			(-4960.6, -1885.0, 12.9, (-4927.1, -1879.2), (-4996.1, -1891.4)),
			(-4843.9, -1846.8, 62.6, (-4809.8, -1851.5), (-4880.0, -1842.2)),
		];
		for (wx, wy, z, sa, sb) in bridges {
			if out.iter().any(|c| c.kind == "bridge" && (c.wx - wx).hypot(c.wy - wy) < 20.0) {
				continue;
			}
			out.push(Choke {
				wx,
				wy,
				z: Some(z),
				r: 8.0,
				kind: "bridge".into(),
				name: "Darkcloud Pinnacle".into(),
				area: Some(2097),
				zone: "Thousand Needles".into(),
				zone_area: Some(400),
				lift: None,
				lift_object: None,
				lift_end: None,
				ride: None,
				pair: None,
				sides: Some(vec![Side { wx: sa.0, wy: sa.1, area: "Darkcloud Pinnacle".into(), zone_area: None }, Side { wx: sb.0, wy: sb.1, area: "Darkcloud Pinnacle".into(), zone_area: None }]),
			});
		}
	}
	out
}

/// Full end-to-end `forge nav pack-mesh` compiler: processes one continent at a time to bound peak RAM,
/// emits deterministic Lua addon files + optional `.pmsh` bundles, and runs `check_pack` self-verification.
pub fn pack_mesh(opts: &PackMeshOpts) -> Result<EmitSummary, String> {
	let telemetry_doc = match opts.telemetry_path {
		Some(p) => Some(TelemetryOverlayFile::read(p)?),
		None => None,
	};
	let area_table_path = newest_area_table(opts.root);
	let mut maps = opts.maps.to_vec();
	maps.sort_unstable();
	maps.dedup();

	let mut compiled = Vec::with_capacity(maps.len());
	for &map_id in &maps {
		let c = compile_continent(opts, map_id, telemetry_doc.as_ref(), area_table_path.as_deref())?;
		if let Some(pdir) = opts.pmsh_out {
			let p = write_pmsh(&c, pdir)?;
			(opts.log)(&format!("map {map_id}: wrote {}", p.display()));
		}
		compiled.push(c);
	}

	let tier_label = match opts.tier {
		PruneTier::V4 => "v4",
		PruneTier::V5 => "v5",
	};
	let summary = emit_addon_pack(&compiled, opts, tier_label)?;

	// Stage 8: Immediate self-verification via format-6 check_pack.
	let problems = check::check_pack(opts.out_dir);
	if !problems.is_empty() {
		return Err(format!("pack-mesh self-check failed ({} problems): {}", problems.len(), problems.join("; ")));
	}
	Ok(summary)
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::codec::{decode_chunk_blob, decode_tile_vxl2, encode_chunk_blob, encode_tile_vxl2, region_literal, unescape_lua_literal};
	use crate::cost::{cross2d, Profile, Style, ALL_STYLES};
	use crate::offmesh::{decode_offmesh, encode_offmesh, load_portal_pairs};
	use crate::router::{MeshRouter, SearchOpts};
	use rustc_hash::FxHashMap;
	use std::path::Path;

	fn env_dir(name: &str) -> Option<PathBuf> {
		std::env::var_os(name).map(PathBuf::from).filter(|p| p.is_dir())
	}

	fn repo_root() -> PathBuf {
		Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().parent().unwrap().parent().unwrap().to_path_buf()
	}

	#[test]
	fn portal_guard_blocks_stormwind_mage_tower_and_overrides_file_parses() {
		let root = repo_root();
		let portals0 = load_portal_pairs(&root, 0);
		assert!(!portals0.is_empty(), "expected Stormwind Mage Tower portal in map 0 portal guard");
		let ov = offmesh::OverridesFile::read(&root.join("data/navmesh-overrides.json")).expect("parse data/navmesh-overrides.json");
		assert!(ov.overrides.iter().any(|e| e.id == "stoutlager-inn-stairs" && e.map == 0 && e.bidir && e.kind == "stitch" && (e.to[2] - e.from[2] - 8.3).abs() < 0.1));
		assert!(ov.overrides.iter().any(|e| e.id == "timbermaw-felwood-gate"));
		assert!(ov.overrides.iter().any(|e| e.id == "banethil-upper-chamber"));
		assert!(ov.overrides.iter().any(|e| e.id == "barrens-bruuz-dive"));
		assert!(ov.overrides.iter().any(|e| e.id == "durotar-cactus-apple-step"));
		assert!(ov.overrides.iter().any(|e| e.id == "barrens-wailing-caverns-eye-drop"));
		assert!(ov.overrides.iter().any(|e| e.id == "barrens-wailing-caverns-eye-step"));
		// Assert K009 / Stormwind Mage Tower is strictly absent from overrides!
		assert!(!ov.overrides.iter().any(|e| e.map == 0 && (e.from[0] + 9005.0).abs() < 25.0 && (e.from[1] - 860.5).abs() < 25.0));
	}

	#[test]
	fn merge_coplanar_convex_reduces_polys_and_preserves_ccw() {
		let Some(sefu_buf) = env_dir("POLESTAR_NAVMESH_DIR") else {
			return;
		};
		let sefu = sefu_buf.as_path();
		if !sefu.join("karte_2991_alle.wrng").is_file() {
			return;
		}
		let mut mesh = read_wrng(&sefu.join("karte_2991_alle.wrng"), 2991).unwrap();
		prune::prune_continent(&mut mesh, &[], &[], PruneTier::V4);
		let ms = merge::merge_continent(&mut mesh, merge::DEFAULT_Z_TOL, merge::MAX_MERGED_VERTS);
		assert!(ms.merges > 1000, "expected coplanar merges on Zephras, got {}", ms.merges);
		assert!(ms.after_polys < ms.before_polys);
		for t in &mesh.tiles {
			for p in &t.polys {
				assert!(p.verts.len() >= 3 && p.verts.len() <= 6);
				let v0 = t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[0]);
				let mut a2 = 0.0;
				for k in 1..p.verts.len() - 1 {
					let v1 = t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[k]);
					let v2 = t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[k + 1]);
					a2 += cross2d(v0[0], v0[1], v1[0], v1[1], v2[0], v2[1]);
				}
				assert!(a2 > 0.0, "merged poly not CCW");
			}
		}
	}

	#[test]
	fn verify_rejects_dir_with_forbidden_json() {
		let tmp = std::env::temp_dir().join(format!("forge-navmesh-verify-test-{}", std::process::id()));
		let _ = std::fs::remove_dir_all(&tmp);
		std::fs::create_dir_all(tmp.join("data")).unwrap();
		std::fs::write(tmp.join("data/essen.json"), b"{}").unwrap();
		let err = verify::guard_clean_mesh_dir(&tmp).unwrap_err();
		assert!(err.contains("refusing mesh directory"), "unexpected err: {err}");
		let _ = std::fs::remove_dir_all(&tmp);
	}

	#[test]
	fn region_literal_roundtrips_all_256_bytes_and_has_no_3_letter_runs() {
		let mut raw = Vec::new();
		for b in 0..=255u8 {
			raw.push(b);
		}
		raw.extend_from_slice(b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ");
		let lit = region_literal(&raw);
		// Verify zero [A-Za-z]{3} runs anywhere in the literal.
		let mut run = 0;
		for &b in &lit {
			if b.is_ascii_alphabetic() {
				run += 1;
				assert!(run < 3, "found 3-letter run in region_literal");
			} else {
				run = 0;
			}
		}
		let dec = unescape_lua_literal(&lit).unwrap();
		assert_eq!(dec, raw);
	}

	#[test]
	fn offmesh_42_byte_wire_roundtrip() {
		let sample = vec![offmesh::OffMeshLink {
			from_tx: 130,
			from_ty: 372,
			from_poly: 438,
			to_tx: 132,
			to_ty: 368,
			to_poly: 226,
			sx: 6840.53,
			sy: -2104.27,
			sz: 627.09,
			ex: 6843.73,
			ey: -2106.76,
			ez: 626.82,
			move_type: cost::move_type::STITCH,
			flags: cost::offmesh_flags::BIDIR | cost::offmesh_flags::EMPIRICAL_VERIFIED,
			extra_cost_half_yd: 15,
			chokepoint_idx: 3,
		}];
		let enc = encode_offmesh(&sample);
		assert_eq!(enc.len(), 42);
		let dec = decode_offmesh(&enc).unwrap();
		assert_eq!(dec, sample);
	}

	#[test]
	fn map_2991_wrng_ingest_ccw_and_vxl2_bit_exact_roundtrip_all_2042_tiles() {
		let Some(sefu_buf) = env_dir("POLESTAR_NAVMESH_DIR") else {
			return;
		};
		let sefu = sefu_buf.as_path();
		if !sefu.join("karte_2991_alle.wrng").is_file() {
			eprintln!("skipping real WRNG test: {} missing", sefu.display());
			return;
		}
		let v = verify_mesh_file(sefu, 2991).expect("map 2991 SHA-256 pin verification");
		assert_eq!(v.bytes, 30_568_134);

		let mut mesh = read_wrng(&v.path, 2991).expect("read_wrng 2991");
		assert_eq!(mesh.tiles.len(), 2042, "expected all 2042 tiles of Zephras Isle");
		assert_eq!(mesh.stats.stripped_offmesh_polys, 10_066, "must strip all 10,066 art==1 off-mesh polys");
		assert!(mesh.stats.max_quant_err_yd < 0.005, "voxel quantization must be lossless (<5mm), got {}", mesh.stats.max_quant_err_yd);

		// Verify 100% of ground polygons are strictly CCW in WoW (wx, wy).
		for t in &mesh.tiles {
			for (pi, p) in t.polys.iter().enumerate() {
				let v0 = t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[0]);
				let mut area2 = 0.0;
				for k in 1..p.verts.len() - 1 {
					let v1 = t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[k]);
					let v2 = t.vert_world(mesh.orig_wx, mesh.orig_wy, p.verts[k + 1]);
					area2 += cross2d(v0[0], v0[1], v1[0], v1[1], v2[0], v2[1]);
				}
				assert!(area2 > 0.0, "tile ({},{}) poly {pi} is not CCW in WoW (wx, wy): area2={area2}", t.tx, t.ty);
			}
		}

		// Exercise all four area codes on the unpruned tiles.
		canonicalize_continent_bfs(&mut mesh);
		let border_ex = compute_border_exceptions(&mesh);

		let mut total_internal_links = 0usize;
		let mut total_polys_checked = 0usize;
		let mut total_border_ex = 0usize;

		for (ti, t) in mesh.tiles.iter().enumerate() {
			let enc = encode_tile_vxl2(t, &border_ex[ti]).expect("encode_tile_vxl2");
			let dec = decode_tile_vxl2(&enc).expect("decode_tile_vxl2");
			assert_eq!(dec.tx as i32, t.tx);
			assert_eq!(dec.ty as i32, t.ty);
			assert_eq!(dec.z_base.to_bits(), t.z_base.to_bits());
			assert_eq!(dec.polys.len(), t.polys.len());
			assert_eq!(dec.border_exceptions, border_ex[ti]);
			total_border_ex += dec.border_exceptions.len();

			// Bit-exact check of every polygon's world vertices, area, attr, wmo_area!
			for (pi, (orig_p, dec_p)) in t.polys.iter().zip(dec.polys.iter()).enumerate() {
				assert_eq!(dec_p.verts.len(), orig_p.verts.len(), "vert count mismatch tile ({},{}) p={pi}", t.tx, t.ty);
				assert_eq!(cost::area_code::to_wrng(dec_p.area_code), orig_p.area);
				assert_eq!(dec_p.attr, orig_p.attr);
				assert_eq!(dec_p.wmo_area, orig_p.wmo_area);
				for k in 0..orig_p.verts.len() {
					let ov = t.verts[orig_p.verts[k] as usize];
					let dv = dec.verts[dec_p.verts[k] as usize];
					assert_eq!(dv, ov, "voxel mismatch tile ({},{}) p={pi} k={k}", t.tx, t.ty);
				}
				total_polys_checked += 1;
			}

			// Verify 100% of manifold internal half-edge links were reconstructed!
			let mut half: FxHashMap<(u16, u16), usize> = FxHashMap::default();
			for (pi, p) in dec.polys.iter().enumerate() {
				let n = p.verts.len();
				for e in 0..n {
					half.entry((p.verts[e], p.verts[(e + 1) % n])).or_insert(pi);
				}
			}
			for (pi, p) in dec.polys.iter().enumerate() {
				let n = p.verts.len();
				for e in 0..n {
					let va = p.verts[e];
					let vb = p.verts[(e + 1) % n];
					if let Some(&nbr) = half.get(&(vb, va)) {
						if nbr != pi {
							assert_ne!(p.nbrs[e], 0, "missed internal half-edge link in tile ({},{}) p={pi} e={e}", t.tx, t.ty);
							total_internal_links += 1;
						}
					}
				}
			}

			// Also test chunk framing round-trip on first 50 tiles.
			if ti < 50 {
				let (_, li) = cost::chunk_of_tile(t.tx, t.ty);
				let chunk_blob = encode_chunk_blob(vec![(li, enc)]).unwrap();
				let dec_chunk = decode_chunk_blob(&chunk_blob).unwrap();
				assert_eq!(dec_chunk.len(), 1);
				assert_eq!(dec_chunk[0].0, li);
				assert_eq!(dec_chunk[0].1, dec);
			}
		}

		assert!(total_polys_checked > 100_000);
		assert!(total_internal_links > 200_000);
		assert!(total_border_ex < 200, "expected very few border exceptions on 2991, got {total_border_ex}");
	}

	#[test]
	fn map_2991_full_compile_macro_alt_admissibility_and_router_routes() {
		let Some(sefu_buf) = env_dir("POLESTAR_NAVMESH_DIR") else {
			return;
		};
		let sefu = sefu_buf.as_path();
		if !sefu.join("karte_2991_alle.wrng").is_file() {
			return;
		}
		let root = repo_root();
		let tmp_out = std::env::temp_dir().join(format!("forge-navmesh-2991-test-{}", std::process::id()));
		let _ = std::fs::remove_dir_all(&tmp_out);
		let pmsh_dir = tmp_out.join("pmsh");
		let addon_dir = tmp_out.join("Polestar_Nav");
		let log = |_: &str| {};
		let layers = env_dir("POLESTAR_LAYERS_DIR");
		let grid = env_dir("POLESTAR_GRID_DIR");
		let opts = PackMeshOpts {
			root: &root,
			mesh_dir: sefu,
			layers_dir: layers.as_deref(),
			grid_dir: grid.as_deref(),
			out_dir: &addon_dir,
			pmsh_out: Some(&pmsh_dir),
			telemetry_path: None,
			overrides_path: None,
			maps: &[2991],
			tier: PruneTier::V5,
			merge: false,
			synthesize_drops: true,
			clearance: None,
			date: "2026-12-17",
			log: &log,
		};
		let summary = pack_mesh(&opts).expect("pack_mesh 2991");
		assert!(!summary.written_files.is_empty());
		assert!(check::check_pack(&addon_dir).is_empty(), "format-6 check_pack must pass with 0 problems");

		// Open BOTH via .pmsh AND via emitted Lua files and verify exact parity!
		let mut r_pmsh = MeshRouter::new();
		r_pmsh.load_pmsh(&pmsh_dir.join("map_2991.pmsh")).expect("load_pmsh 2991");
		let mut r_lua = MeshRouter::new();
		r_lua.load_lua_pack(&addon_dir, 2991).expect("load_lua_pack 2991");

		let cont = &r_pmsh.continents[&2991];
		let cont_lua = &r_lua.continents[&2991];
		assert_eq!(cont.tiles.len(), cont_lua.tiles.len());
		assert_eq!(cont.offmesh.len(), cont_lua.offmesh.len());
		assert_eq!(cont.macro_graph.nodes.len(), cont_lua.macro_graph.nodes.len());
		assert_eq!(cont.macro_graph.n_edges, cont_lua.macro_graph.n_edges);

		// Verify MacroGraph ALT admissibility & consistency across all 4 styles on sampled pairs!
		let mg = &cont.macro_graph;
		assert!(mg.nodes.len() > 50, "expected macro nodes on Zephras, got {}", mg.nodes.len());
		assert_eq!(mg.n_landmarks, crate::macro_graph::MAX_LANDMARKS as u8);
		for s_idx in 0..ALL_STYLES.len() {
			let w_live = ALL_STYLES[s_idx].macro_weights(Profile::Alliance, 2.37, false, false);
			let step = (mg.nodes.len() / 40).max(1);
			for u0 in (0..mg.nodes.len()).step_by(step) {
				let u1 = (u0 + 1) as u16;
				for e in mg.out_edges(u1) {
					let v1 = e.dst_node;
					let live_cost = e.price(&w_live, 1.0, 1.0);
					let lb_int = e.alt_lb_int(s_idx) as f64;
					assert!(lb_int <= live_cost + 1e-6, "style {s_idx}: LB {lb_int} > live {live_cost}");
					// Check triangle-inequality consistency for every landmark k:
					// d(L, v) <= d(L, u) + w_lb(u,v)  and  d(u, L) <= w_lb(u,v) + d(v, L)
					for k in 0..(mg.n_landmarks as usize) {
						let (uf, ut) = mg.alt_dist(s_idx, k, u1);
						let (vf, vt) = mg.alt_dist(s_idx, k, v1);
						if uf < 65535 && vf < 65535 {
							assert!((vf as f64) <= (uf as f64) + live_cost + 1e-6, "ALT forward consistency violated style={s_idx} lm={k}: d(L,v)={vf} > d(L,u)={uf} + {live_cost}");
						}
						if ut < 65535 && vt < 65535 {
							assert!((ut as f64) <= (vt as f64) + live_cost + 1e-6, "ALT backward consistency violated style={s_idx} lm={k}: d(u,L)={ut} > d(v,L)={vt} + {live_cost}");
						}
					}
				}
			}
		}

		// Route tests on Zephras Isle across real playable landmarks (Shen'dar <-> North, South, East).
		let snap_pt = |wx: f64, wy: f64| -> [f64; 3] {
			let surfs = r_pmsh.surfaces_at(2991, wx, wy);
			if let Some(s) = surfs.last() {
				[wx, wy, s.z]
			} else {
				r_pmsh.snap_poly(2991, wx, wy, None).expect("snap Zephras landmark").1
			}
		};
		let shendar = snap_pt(3350.54, 1836.59);
		let north = snap_pt(4143.75, 1605.19);
		let south = snap_pt(1917.27, 1633.56);
		let east = snap_pt(2404.92, 804.75);

		let search_opts = SearchOpts { profile: Profile::Alliance, style: Style::Balanced, ..Default::default() };
		let r_north = r_pmsh.find_path(2991, shendar, north, &search_opts).expect("Shen'dar -> North");
		let r_south = r_pmsh.find_path(2991, shendar, south, &search_opts).expect("Shen'dar -> South");
		let r_east = r_pmsh.find_path(2991, shendar, east, &search_opts).expect("Shen'dar -> East");
		let r_cross = r_pmsh.find_path(2991, south, north, &search_opts).expect("South -> North cross-island");
		for (label, r) in [("north", &r_north), ("south", &r_south), ("east", &r_east), ("cross", &r_cross)] {
			assert!(r.points.len() >= 2 && r.yards > 100.0 && r.cost > 0.0, "bad route {label}: {r:?}");
		}

		// Verify LowerBound is strictly admissible against FindPath cost.
		let lb = r_pmsh.lower_bound(2991, south, north, Style::Balanced);
		assert!(lb <= r_cross.cost + 1e-3, "LowerBound {lb} > route cost {}", r_cross.cost);

		// Verify FindCoarse returns a fast sketch.
		let (cpts, ccost, cyards, _) = r_pmsh.find_coarse(2991, south, north, &search_opts).expect("FindCoarse South -> North");
		assert!(cpts.len() >= 3 && ccost > 0.0 && cyards > 100.0);

		// Verify Lua-loaded router produces identical route cost & yards as .pmsh router!
		let r_north_lua = r_lua.find_path(2991, shendar, north, &search_opts).expect("Lua pack route");
		assert!((r_north.cost - r_north_lua.cost).abs() < 1e-4, "pmsh cost {} != lua cost {}", r_north.cost, r_north_lua.cost);
		assert!((r_north.yards - r_north_lua.yards).abs() < 1e-4, "pmsh yards {} != lua yards {}", r_north.yards, r_north_lua.yards);

		// Verify reverse FindMany reaches North, South, and East from Shen'dar!
		let many = r_pmsh.find_many(2991, shendar, &[north, south, east], &search_opts, true);
		assert!(many[0].is_some() && many[1].is_some() && many[2].is_some(), "reverse FindMany failed on Zephras: {many:?}");

		// Verify SurfacesAt returns exact surface height at Shen'dar.
		let surfs = r_pmsh.surfaces_at(2991, shendar[0], shendar[1]);
		assert!(!surfs.is_empty(), "SurfacesAt returned empty at Shen'dar");

		let _ = std::fs::remove_dir_all(&tmp_out);
	}
}
