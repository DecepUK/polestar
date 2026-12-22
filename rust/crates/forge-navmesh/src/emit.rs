//! Stage 7 — Deterministic `BTreeMap`-ordered Lua addon emitter (`format = 6`),
//! `PACK.json` v6, `Nav.xml`, `.toc` loaders, and `.pmsh` binary bundle writer/reader.

use crate::codec::{region_literal, zlib9, EncodedChunks};
use crate::cost::{map_name, part_of, CHUNK_SPAN, DEFAULT_SWIM_FACTOR, FORMAT_VERSION, MACRO_SPAN, MESH_VERSION, TILE_SIDE, VOXEL};
use crate::macro_graph::{MacroGraph, MacroStats};
use crate::offmesh::{encode_offmesh, OffMeshLink, OffMeshStats};
use crate::overlay::ContinentOverlays;
use crate::prune::PruneStats;
use crate::verify::VerifiedWrng;
use crate::wrng::IngestStats;
use forge_core::jsnum::js_to_string;
use forge_nav::pack::chokepoints::{chokepoints_lua, Choke};
use forge_nav::pack::encode::lua_str;
use forge_nav::pack::{js_str, json_tabs, Hub};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// Target maximum bytes per emitted Lua part file (`512 KiB`, matching `forge-nav`).
pub const PART_BYTES: usize = 512 * 1024;
pub const PMSH_MAGIC: &[u8; 4] = b"PMSH";
pub const PMSH_VERSION: u32 = 1;

/// All compiled artifacts for one continent ready to emit.
pub struct CompiledContinent {
	pub map_id: u32,
	pub verified: VerifiedWrng,
	pub orig_wx: f64,
	pub orig_wy: f64,
	pub tile_count: usize,
	pub poly_count: usize,
	pub vert_count: usize,
	pub ingest_stats: IngestStats,
	pub prune_stats: PruneStats,
	pub overlays: ContinentOverlays,
	pub offmesh_links: Vec<OffMeshLink>,
	pub offmesh_stats: OffMeshStats,
	pub macro_graph: MacroGraph,
	pub macro_stats: MacroStats,
	pub chunks: EncodedChunks,
	pub hazards_raw: Vec<u8>,
	pub macro_hazards_raw: Vec<u8>,
	pub floor_priors_raw: Vec<u8>,
	pub chokepoints: Vec<Choke>,
}

/// Summary of emitted files and sizes.
#[derive(Clone, Debug, Default)]
pub struct EmitSummary {
	pub written_files: Vec<String>,
	pub total_lua_bytes: usize,
	pub per_map_bytes: BTreeMap<u32, usize>,
}

pub fn sha256_hex(b: &[u8]) -> String {
	Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

/// Match `forge-nav/src/pack/regions.rs`: ignore display-only `Title`, `Notes`, `Version` TOC headers.
pub fn loader_hash(key: &str, bytes: &[u8]) -> Option<String> {
	if !key.ends_with(".toc") {
		return Some(sha256_hex(bytes));
	}
	let text = std::str::from_utf8(bytes).ok()?;
	let filtered: Vec<&str> = text
		.split('\n')
		.filter(|line| {
			let Some((k, _)) = line.strip_prefix("## ").and_then(|s| s.split_once(':')) else {
				return true;
			};
			if matches!(k, "Title" | "Notes" | "Version") {
				return false;
			}
			if let Some((kind, locale)) = k.split_once('-') {
				let is_loc = matches!(locale.as_bytes(), [b'a'..=b'z', b'a'..=b'z', b'A'..=b'Z', b'A'..=b'Z']);
				if matches!(kind, "Title" | "Notes") && is_loc {
					return false;
				}
			}
			true
		})
		.collect();
	Some(sha256_hex(filtered.join("\n").as_bytes()))
}

fn push_bin_field(out: &mut Vec<u8>, prefix: &str, raw: &[u8], suffix: &str) {
	out.extend_from_slice(prefix.as_bytes());
	out.push(b'"');
	out.extend_from_slice(&region_literal(raw));
	out.push(b'"');
	out.extend_from_slice(suffix.as_bytes());
}

fn push_line(out: &mut Vec<u8>, s: &str) {
	out.extend_from_slice(s.as_bytes());
	out.push(b'\n');
}

fn build_meta_lua(c: &CompiledContinent, gen_header: &str, addon_part: Option<&str>) -> Vec<u8> {
	let mut out: Vec<u8> = Vec::with_capacity(64 * 1024);

	push_line(&mut out, gen_header);
	push_line(&mut out, "-- Polestar 3D navigation mesh map (format 6, VXL2+ chunks + Tier-2 Pareto macro portal graph).");
	push_line(&mut out, "-- Compiled offline from verified 3D navigation geometry and Polestar's clean game layers.");
	push_line(&mut out, &format!("-- Map {} ({}): {} tiles, {} polygons, {} chunks.", c.map_id, map_name(c.map_id), c.tile_count, c.poly_count, c.chunks.chunks.len()));
	push_line(&mut out, "PolestarPathData = PolestarPathData or {}");
	push_line(&mut out, "");
	push_line(&mut out, "-- stylua: ignore");
	push_line(&mut out, &format!("PolestarPathData[{}] = {{", c.map_id));
	push_line(&mut out, &format!("\tformat = {FORMAT_VERSION},"));
	push_line(&mut out, &format!("\tmeshVersion = {MESH_VERSION},"));
	push_line(&mut out, "\tblocks = \"zlib\",");
	push_line(&mut out, "\tprofiles = { \"Alliance\", \"Horde\" },");
	if let Some(p) = addon_part {
		push_line(&mut out, &format!("\tpart = {},", lua_str(p)));
	}
	push_line(&mut out, &format!("\torigWx = {},", js_to_string(c.orig_wx)));
	push_line(&mut out, &format!("\torigWy = {},", js_to_string(c.orig_wy)));
	push_line(&mut out, &format!("\ttileSize = {},", js_to_string(TILE_SIDE)));
	push_line(&mut out, &format!("\tvoxel = {},", js_to_string(VOXEL)));
	push_line(&mut out, &format!("\tchunkSpan = {CHUNK_SPAN},"));
	push_line(&mut out, &format!("\tmacroSpan = {MACRO_SPAN},"));
	push_line(&mut out, &format!("\tcx0 = {},", c.overlays.cx0));
	push_line(&mut out, &format!("\tcy0 = {},", c.overlays.cy0));
	push_line(&mut out, &format!("\tnx = {},", c.overlays.nx));
	push_line(&mut out, &format!("\tny = {},", c.overlays.ny));
	push_line(&mut out, "\tcells = 128,");
	push_line(&mut out, &format!("\tswim = {:.6},", DEFAULT_SWIM_FACTOR));

	push_line(&mut out, "\tcuts = {");
	for cut in crate::cuts::for_map(c.map_id) {
		push_line(&mut out, &format!("\t\t{{ {}, {}, {}, {}, {}, {}, {} }},", cut.a.0, cut.a.1, cut.b.0, cut.b.1, cut.z.0, cut.z.1, cut.wall));
	}
	push_line(&mut out, "\t},");
	push_line(&mut out, "\tstepFloors = {");
	for j in forge_nav::pack::joins::joins().into_iter().filter(|j| j.mesh && j.floor && j.map == c.map_id) {
		for (x, y, z) in std::iter::once(j.a).chain(j.via).chain([j.b]) {
			if let Some(z) = z {
				push_line(&mut out, &format!("\t\t{{ {x}, {y}, {z} }},"));
			}
		}
	}
	push_line(&mut out, "\t},");
	// Hostile hubs metadata.
	let hub_lines: Vec<String> = c
		.overlays
		.hubs
		.iter()
		.filter(|h| h.side == "Alliance" || h.side == "Horde")
		.map(|h| {
			let disks: Vec<String> = h
				.disks
				.iter()
				.map(|d| {
					let extra = crate::overlay::sentry_clearance(h, d).map(|r| format!(", {r}")).unwrap_or_default();
					format!("{{ {}, {}, {}{extra} }}", js_to_string(d[0]), js_to_string(d[1]), js_to_string(d[2]))
				})
				.collect();
			format!(
				"\t\t{{ id = {}, side = {}, name = {}, areaId = {}, passage = {}, disks = {{ {} }} }},",
				lua_str(&js_str(&h.id)),
				lua_str(&h.side),
				lua_str(&js_str(&h.name)),
				js_to_string(h.area_id),
				h.passage,
				disks.join(", ")
			)
		})
		.collect();
	if hub_lines.is_empty() {
		push_line(&mut out, "\thubs = {},");
	} else {
		push_line(&mut out, "\thubs = {");
		for hl in &hub_lines {
			push_line(&mut out, hl);
		}
		push_line(&mut out, "\t},");
	}

	// Existing 16x16 MCNK D.zone RLE strings (preserves ZoneAt / ZoneTile / opts.danger).
	if c.overlays.zone_rle.is_empty() {
		push_line(&mut out, "\tzone = {},");
	} else {
		push_line(&mut out, "\tzone = {");
		for (&k, s) in &c.overlays.zone_rle {
			push_line(&mut out, &format!("\t\t[{}] = \"{s}\",", k + 1));
		}
		push_line(&mut out, "\t},");
	}

	// Named WMOAreaTable IDs (AreaFormat == 3).
	if c.overlays.area_names.is_empty() {
		push_line(&mut out, "\tareaNames = {},");
	} else {
		push_line(&mut out, "\tareaNames = {");
		for (&id, name) in &c.overlays.area_names {
			push_line(&mut out, &format!("\t\t[{id}] = {},", lua_str(name)));
		}
		push_line(&mut out, "\t},");
	}

	// C17 integrity counts + packed containers (telemetry overlays ship zlib-compressed inside LoD parts).
	push_line(&mut out, &format!("\tcounts = {{ chunks = {} }},", c.chunks.chunks.len()));
	push_line(&mut out, "\tpacked = { chunks = {} },");
	push_line(&mut out, "}");
	out
}

fn push_packed_blob_line(files: &mut Vec<(String, Vec<u8>)>, cur: &mut Vec<u8>, part_no: &mut usize, folder: &str, map: u32, header: &str, footer: &[u8], prefix: &str, zbytes: &[u8]) {
	let mut line = Vec::with_capacity(prefix.len() + zbytes.len() * 2 + 8);
	push_bin_field(&mut line, prefix, zbytes, "\n");
	if cur.len() + line.len() + footer.len() > PART_BYTES && cur.len() > header.len() {
		cur.extend_from_slice(footer);
		files.push((format!("{folder}Nav{map}_{}.lua", *part_no), std::mem::take(cur)));
		*part_no += 1;
		*cur = header.as_bytes().to_vec();
	}
	cur.extend_from_slice(&line);
}

fn build_part_files(c: &CompiledContinent, gen_header: &str, addon_part: Option<&str>) -> Vec<(String, Vec<u8>)> {
	let map = c.map_id;
	let folder = addon_part.map_or(String::new(), |a| format!("{a}/"));
	let header = match addon_part {
		Some(_) => format!(
			"{gen_header}\n-- Compressed 3D navigation mesh chunks (VXL2+ zlib) for on-demand decoding.\nlocal data = PolestarPathData and PolestarPathData[{map}]\nif not data then return end\n-- stylua: ignore start\n"
		),
		None => format!(
			"{gen_header}\n-- Compressed 3D navigation mesh chunks (VXL2+ zlib) for on-demand decoding.\nlocal data = PolestarPathData[{map}]\n-- stylua: ignore start\n"
		),
	};
	let footer = b"-- stylua: ignore end\n";

	let mut files: Vec<(String, Vec<u8>)> = Vec::new();
	let mut part_no = 1usize;
	let mut cur: Vec<u8> = header.as_bytes().to_vec();

	// Emit packed offMesh, macro, and optional telemetry overlay blobs first (zlib-9 + regionLiteral).
	let offmesh_z = zlib9(&encode_offmesh(&c.offmesh_links));
	let macro_z = zlib9(&c.macro_graph.encode());

	push_packed_blob_line(&mut files, &mut cur, &mut part_no, &folder, map, &header, footer, "data.packed.offMesh = ", &offmesh_z);
	push_packed_blob_line(&mut files, &mut cur, &mut part_no, &folder, map, &header, footer, "data.packed.macro = ", &macro_z);
	if !c.hazards_raw.is_empty() {
		let hz = zlib9(&c.hazards_raw);
		push_packed_blob_line(&mut files, &mut cur, &mut part_no, &folder, map, &header, footer, "data.packed.hazards = ", &hz);
	}
	if !c.macro_hazards_raw.is_empty() {
		let mhz = zlib9(&c.macro_hazards_raw);
		push_packed_blob_line(&mut files, &mut cur, &mut part_no, &folder, map, &header, footer, "data.packed.macroHazards = ", &mhz);
	}
	if !c.floor_priors_raw.is_empty() {
		let fpz = zlib9(&c.floor_priors_raw);
		push_packed_blob_line(&mut files, &mut cur, &mut part_no, &folder, map, &header, footer, "data.packed.floorPriors = ", &fpz);
	}

	// Emit chunks in deterministic ascending chunkKey order.
	let mut chunk_line = Vec::with_capacity(32 * 1024);
	for (&ck, (_, zbytes)) in &c.chunks.chunks {
		chunk_line.clear();
		push_bin_field(&mut chunk_line, &format!("data.packed.chunks[{ck}] = "), zbytes, "\n");
		if cur.len() + chunk_line.len() + footer.len() > PART_BYTES && cur.len() > header.len() {
			cur.extend_from_slice(footer);
			files.push((format!("{folder}Nav{map}_{part_no}.lua"), cur));
			part_no += 1;
			cur = header.as_bytes().to_vec();
		}
		cur.extend_from_slice(&chunk_line);
	}

	cur.extend_from_slice(footer);
	files.push((format!("{folder}Nav{map}_{part_no}.lua"), cur));
	files
}

fn toc_heads(root: &Path) -> Result<(String, String), String> {
	let path = root.join("addon/Polestar_Nav/Polestar_Nav.toc");
	let text = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
	let header = |key: &str| text.lines().find(|line| line.strip_prefix(key).is_some_and(|v| !v.trim().is_empty())).map(str::to_owned).ok_or_else(|| format!("{} lacks {key}", path.display()));
	Ok((header("## Interface:")?, header("## Version:")?))
}

fn build_part_toc(part: &str, files: &[String], iface: &str, ver: &str, generator: &str) -> String {
	let continent = match part {
		"Polestar_Nav_EK" => "the Eastern Kingdoms",
		_ => "Kalimdor",
	};
	let mut lines = vec![
		iface.to_string(),
		format!("## Title: Polestar Nav ({})", continent.trim_start_matches("the ")),
		format!("## Notes: 3D walking maps of {continent} for Polestar's arrow, compiled from 3D navigation meshes and game client data. Loaded on demand on that continent."),
	];
	lines.extend(forge_guide::toc::toc_lines(part));
	lines.push("## Author: Polestar; 3D navigation meshes: Sefu (Swiftpath, GPL-3.0)".into());
	lines.push(ver.to_string());
	lines.push("## Category: Polestar".into());
	lines.push("## Group: Polestar".into());
	lines.push("## LoadOnDemand: 1".into());
	lines.push("## Dependencies: Polestar_Nav".into());
	lines.push("## X-License: GPL-3.0-or-later".into());
	lines.push(format!("# Written by {generator}: the 3D navmesh parts Polestar_Nav loads on {continent}."));
	lines.push(String::new());
	lines.extend(files.iter().cloned());
	lines.push(String::new());
	lines.join("\n")
}

/// Write compiled `format = 6` Lua addon packs (`Polestar_Nav`, `Polestar_Nav_EK`, `Polestar_Nav_Kalimdor`),
/// `PACK.json` v6, `Nav/Nav.xml`, and `.toc` loaders deterministically.
pub fn emit_addon_pack(continents: &[CompiledContinent], opts: &crate::PackMeshOpts, tier_label: &str) -> Result<EmitSummary, String> {
	let (addon_dir, date, merged, generator) = (opts.out_dir, opts.date, opts.merge, "forge nav pack-mesh");
	let (iface, ver) = toc_heads(opts.root)?;
	let nav_dir = addon_dir.join("Nav");
	let parent = addon_dir.parent().unwrap_or(Path::new("."));
	std::fs::create_dir_all(&nav_dir).map_err(|e| format!("emit: {}: {e}", nav_dir.display()))?;

	let gen_header = format!("-- Generated by `{generator}` (format {FORMAT_VERSION}, tier {tier_label}{}) on {date}. Do not edit: rebuild with that command.", if merged { ", merged" } else { "" });

	let mut all_files: Vec<(String, Vec<u8>)> = Vec::new();
	let mut by_map_chokes: Vec<(u32, Vec<Choke>)> = Vec::new();
	let mut inputs_json = Map::new();
	let mut maps_json = Map::new();
	let mut per_map_bytes = BTreeMap::new();

	// Sort continents by map_id for deterministic file order.
	let mut sorted_idx: Vec<usize> = (0..continents.len()).collect();
	sorted_idx.sort_by_key(|&i| continents[i].map_id);

	for i in sorted_idx {
		let c = &continents[i];
		let part = part_of(c.map_id);
		let meta_bytes = build_meta_lua(c, &gen_header, part);
		let parts = build_part_files(c, &gen_header, part);
		let map_lua_bytes: usize = meta_bytes.len() + parts.iter().map(|(_, b)| b.len()).sum::<usize>();
		per_map_bytes.insert(c.map_id, map_lua_bytes);

		let mut m = Map::new();
		if let Some(p) = part {
			m.insert("part".into(), json!(p));
		}
		m.insert("blocks".into(), json!("zlib"));
		m.insert("tiles".into(), json!(c.tile_count));
		m.insert("polys".into(), json!(c.poly_count));
		m.insert("verts".into(), json!(c.vert_count));
		m.insert("chunks".into(), json!(c.chunks.chunks.len()));
		m.insert("borderExceptions".into(), json!(c.chunks.total_border_exceptions));
		m.insert("rawChunkBytes".into(), json!(c.chunks.total_raw_bytes));
		m.insert("zlibChunkBytes".into(), json!(c.chunks.total_zlib_bytes));
		m.insert(
			"offMesh".into(),
			json!({
				"total": c.offmesh_stats.total,
				"lifts": c.offmesh_stats.lifts,
				"overrides": c.offmesh_stats.overrides,
				"dryDrops": c.offmesh_stats.dry_drops,
				"waterDrops": c.offmesh_stats.water_drops,
				"telemetryStitches": c.offmesh_stats.telemetry_stitches,
				"indoorStitches": c.offmesh_stats.indoor_stitches,
				"telemetryDrops": c.offmesh_stats.telemetry_drops,
			}),
		);
		m.insert(
			"macro".into(),
			json!({
				"nodes": c.macro_stats.nodes,
				"edges": c.macro_stats.edges,
				"cells": c.macro_stats.cells,
				"macroSpan": MACRO_SPAN,
				"landmarks": c.macro_stats.landmarks,
				"rawBytes": c.macro_stats.raw_bytes,
			}),
		);
		m.insert("hubs".into(), json!(c.overlays.hubs.len()));
		m.insert("areas".into(), json!(c.overlays.area_names.len()));
		m.insert("zoneClusters".into(), json!(c.overlays.zone_rle.len()));
		m.insert("chokepoints".into(), json!(c.chokepoints.len()));
		m.insert("hazards".into(), json!(c.hazards_raw.len() / 10));
		m.insert("macroHazards".into(), json!(c.macro_hazards_raw.len() / 6));
		m.insert("floorPriors".into(), json!(c.floor_priors_raw.len() / 12));
		m.insert("files".into(), json!(1 + parts.len()));
		m.insert("luaBytes".into(), json!(map_lua_bytes));
		m.insert("strippedRawOffMesh".into(), json!(c.ingest_stats.stripped_offmesh_polys));
		maps_json.insert(c.map_id.to_string(), Value::Object(m));

		inputs_json.insert(
			c.verified.filename.clone(),
			json!({
				"map": c.map_id,
				"bytes": c.verified.bytes,
				"sha256": c.verified.sha256,
				"source": c.verified.source_tag,
			}),
		);

		all_files.push((format!("Nav/Nav{}.lua", c.map_id), meta_bytes));
		for (name, bytes) in parts {
			let key = if name.contains('/') { name } else { format!("Nav/{name}") };
			all_files.push((key, bytes));
		}
		by_map_chokes.push((c.map_id, c.chokepoints.clone()));
	}

	let chokes_lua = chokepoints_lua(&by_map_chokes, &gen_header);
	all_files.push(("Nav/Chokepoints.lua".into(), chokes_lua.into_bytes()));

	// Write all Lua files and record SHA-256 hashes in load order.
	let mut file_hashes = Map::new();
	let mut total_lua_bytes = 0usize;
	for (key, bytes) in &all_files {
		let path = if let Some(rest) = key.strip_prefix("Nav/") { nav_dir.join(rest) } else { parent.join(key) };
		if let Some(pdir) = path.parent() {
			std::fs::create_dir_all(pdir).map_err(|e| format!("emit: {}: {e}", pdir.display()))?;
		}
		std::fs::write(&path, bytes).map_err(|e| format!("emit: {}: {e}", path.display()))?;
		file_hashes.insert(key.clone(), json!(sha256_hex(bytes)));
		total_lua_bytes += bytes.len();
	}

	// Remove stale previously-emitted Nav*.lua files so re-emits with fewer parts pass check_pack cleanly.
	let cleanup_stale = |dir: &Path, prefix: &str| {
		for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
			let Some(name) = entry.file_name().into_string().ok() else { continue };
			if name.starts_with("Nav") && name.ends_with(".lua") && !file_hashes.contains_key(&format!("{prefix}{name}")) {
				let _ = std::fs::remove_file(entry.path());
			}
		}
	};
	cleanup_stale(&nav_dir, "Nav/");
	for part in ["Polestar_Nav_EK", "Polestar_Nav_Kalimdor"] {
		let pdir = parent.join(part);
		if pdir.is_dir() {
			cleanup_stale(&pdir, &format!("{part}/"));
		}
	}

	// Write Nav/Nav.xml and load-on-demand part TOCs; record loader hashes.
	let mut loaders_json = Map::new();
	let nav_scripts: Vec<String> = all_files.iter().filter_map(|(k, _)| k.strip_prefix("Nav/").map(str::to_string)).collect();
	let mut xml_lines = vec!["<Ui xmlns=\"http://www.blizzard.com/wow/ui/\">".to_string(), format!("\t<!-- Written by {generator}: Polestar's 3D walking maps (PACK.json), then the chokepoints. -->")];
	for n in nav_scripts.iter().filter(|n| *n != "Chokepoints.lua").chain(nav_scripts.iter().filter(|n| *n == "Chokepoints.lua")) {
		xml_lines.push(format!("\t<Script file=\"{n}\"/>"));
	}
	xml_lines.push("</Ui>".into());
	xml_lines.push(String::new());
	let xml_bytes = xml_lines.join("\n").into_bytes();
	std::fs::write(nav_dir.join("Nav.xml"), &xml_bytes).map_err(|e| format!("emit: Nav.xml: {e}"))?;
	loaders_json.insert("Nav/Nav.xml".into(), json!(sha256_hex(&xml_bytes)));

	for part in ["Polestar_Nav_EK", "Polestar_Nav_Kalimdor"] {
		let prefix = format!("{part}/");
		let pfiles: Vec<String> = all_files.iter().filter_map(|(k, _)| k.strip_prefix(&prefix).map(str::to_string)).collect();
		if pfiles.is_empty() {
			continue;
		}
		let toc_text = build_part_toc(part, &pfiles, &iface, &ver, generator);
		let toc_bytes = toc_text.as_bytes();
		let toc_path = parent.join(part).join(format!("{part}.toc"));
		std::fs::write(&toc_path, toc_bytes).map_err(|e| format!("emit: {}: {e}", toc_path.display()))?;
		let key = format!("{part}/{part}.toc");
		if let Some(h) = loader_hash(&key, toc_bytes) {
			loaders_json.insert(key, json!(h));
		}
	}

	// If Polestar_Nav.toc exists in addon_dir, pin its loader hash too.
	let main_toc = addon_dir.join("Polestar_Nav.toc");
	if main_toc.is_file() {
		if let Ok(b) = std::fs::read(&main_toc) {
			let key = "Polestar_Nav/Polestar_Nav.toc".to_string();
			if let Some(h) = loader_hash(&key, &b) {
				loaders_json.insert(key, json!(h));
			}
		}
	}

	// Write PACK.json v6.
	let mut manifest = Map::new();
	manifest.insert("generator".into(), json!(generator));
	manifest.insert("format".into(), json!(FORMAT_VERSION));
	manifest.insert("meshVersion".into(), json!(MESH_VERSION));
	manifest.insert("tier".into(), json!(tier_label));
	manifest.insert("merged".into(), json!(merged));
	manifest.insert("date".into(), json!(date));
	if let Some(dir) = opts.grid_dir {
		let path = dir.join("index.json");
		let bytes = std::fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
		let index: Value = serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", path.display()))?;
		let mut grid = Map::new();
		for key in ["product", "build", "builtAt", "version"] {
			let field = &index[key];
			if field.is_null() {
				return Err(format!("{} lacks {key}", path.display()));
			}
			grid.insert(key.into(), field.clone());
		}
		manifest.insert("grid".into(), Value::Object(grid));
		manifest.insert("repack".into(), json!({"inputs":{"grid/index.json":sha256_hex(&bytes)}}));
	}
	manifest.insert("inputs".into(), Value::Object(inputs_json));
	manifest.insert("maps".into(), Value::Object(maps_json));
	manifest.insert("files".into(), Value::Object(file_hashes));
	manifest.insert("loaders".into(), Value::Object(loaders_json));

	let pack_json_path = addon_dir.join("PACK.json");
	std::fs::write(&pack_json_path, format!("{}\n", json_tabs(&Value::Object(manifest)))).map_err(|e| format!("emit: {}: {e}", pack_json_path.display()))?;

	Ok(EmitSummary { written_files: all_files.into_iter().map(|(k, _)| k).collect(), total_lua_bytes, per_map_bytes })
}

/// Binary `.pmsh` bundle representation for zero-escaping Rust `MeshRouter` loading.
#[derive(Clone, Debug)]
pub struct PmshContinent {
	pub map_id: u32,
	pub orig_wx: f64,
	pub orig_wy: f64,
	pub cx0: i32,
	pub cy0: i32,
	pub nx: usize,
	pub ny: usize,
	/// Uncompressed `VXL2+` chunk blobs keyed by `chunkKey`.
	pub chunks: BTreeMap<u32, Vec<u8>>,
	pub offmesh_raw: Vec<u8>,
	pub macro_raw: Vec<u8>,
	pub hazards_raw: Vec<u8>,
	pub macro_hazards_raw: Vec<u8>,
	pub floor_priors_raw: Vec<u8>,
	pub zone_grid: BTreeMap<u32, [u16; 256]>,
	pub hubs: Vec<Hub>,
	pub area_names: BTreeMap<u32, String>,
}

/// Write a compiled continent as a compact `.pmsh` binary bundle (`map_<id>.pmsh`).
pub fn write_pmsh(c: &CompiledContinent, dir: &Path) -> Result<PathBuf, String> {
	std::fs::create_dir_all(dir).map_err(|e| format!("pmsh: {}: {e}", dir.display()))?;
	let path = dir.join(format!("map_{}.pmsh", c.map_id));

	let offmesh_raw = encode_offmesh(&c.offmesh_links);
	let macro_raw = c.macro_graph.encode();
	let hubs_val: Value = Value::Array(
		c.overlays
			.hubs
			.iter()
			.map(|h| {
				json!({
					"id": h.id,
					"side": h.side,
					"name": h.name,
					"areaId": h.area_id,
					"disks": h.disks,
					"passage": h.passage,
				})
			})
			.collect(),
	);
	let hubs_bytes = serde_json::to_vec(&hubs_val).map_err(|e| format!("pmsh: hubs: {e}"))?;
	let area_bytes = serde_json::to_vec(&c.overlays.area_names).map_err(|e| format!("pmsh: areas: {e}"))?;

	let mut out = Vec::new();
	out.extend_from_slice(PMSH_MAGIC);
	out.extend_from_slice(&PMSH_VERSION.to_le_bytes());
	out.extend_from_slice(&c.map_id.to_le_bytes());
	out.extend_from_slice(&c.orig_wx.to_le_bytes());
	out.extend_from_slice(&c.orig_wy.to_le_bytes());
	out.extend_from_slice(&c.overlays.cx0.to_le_bytes());
	out.extend_from_slice(&c.overlays.cy0.to_le_bytes());
	out.extend_from_slice(&(c.overlays.nx as u32).to_le_bytes());
	out.extend_from_slice(&(c.overlays.ny as u32).to_le_bytes());
	out.extend_from_slice(&(c.chunks.chunks.len() as u32).to_le_bytes());
	out.extend_from_slice(&(offmesh_raw.len() as u32).to_le_bytes());
	out.extend_from_slice(&(macro_raw.len() as u32).to_le_bytes());
	out.extend_from_slice(&(c.hazards_raw.len() as u32).to_le_bytes());
	out.extend_from_slice(&(c.macro_hazards_raw.len() as u32).to_le_bytes());
	out.extend_from_slice(&(c.floor_priors_raw.len() as u32).to_le_bytes());
	out.extend_from_slice(&(c.overlays.zone_grid.len() as u32).to_le_bytes());
	out.extend_from_slice(&(hubs_bytes.len() as u32).to_le_bytes());
	out.extend_from_slice(&(area_bytes.len() as u32).to_le_bytes());

	for (&ck, (raw, _)) in &c.chunks.chunks {
		out.extend_from_slice(&ck.to_le_bytes());
		out.extend_from_slice(&(raw.len() as u32).to_le_bytes());
		out.extend_from_slice(raw);
	}
	out.extend_from_slice(&offmesh_raw);
	out.extend_from_slice(&macro_raw);
	out.extend_from_slice(&c.hazards_raw);
	out.extend_from_slice(&c.macro_hazards_raw);
	out.extend_from_slice(&c.floor_priors_raw);

	let sorted_zones: BTreeMap<u32, [u16; 256]> = c.overlays.zone_grid.iter().map(|(&k, &v)| (k, v)).collect();
	for (k, z) in sorted_zones {
		out.extend_from_slice(&k.to_le_bytes());
		for v in z {
			out.extend_from_slice(&v.to_le_bytes());
		}
	}
	out.extend_from_slice(&hubs_bytes);
	out.extend_from_slice(&area_bytes);

	std::fs::write(&path, &out).map_err(|e| format!("pmsh: {}: {e}", path.display()))?;
	Ok(path)
}

/// Read a `.pmsh` binary bundle back into memory.
pub fn read_pmsh(path: &Path) -> Result<PmshContinent, String> {
	let buf = std::fs::read(path).map_err(|e| format!("pmsh: {}: {e}", path.display()))?;
	if buf.len() < 80 || &buf[0..4] != PMSH_MAGIC {
		return Err(format!("pmsh: {} bad magic or truncated header", path.display()));
	}
	let u32le = |o: usize| u32::from_le_bytes([buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]);
	let i32le = |o: usize| i32::from_le_bytes([buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]);
	let f64le = |o: usize| f64::from_le_bytes(buf[o..o + 8].try_into().unwrap());

	let ver = u32le(4);
	if ver != PMSH_VERSION {
		return Err(format!("pmsh: unsupported version {ver}"));
	}
	let map_id = u32le(8);
	let orig_wx = f64le(12);
	let orig_wy = f64le(20);
	let cx0 = i32le(28);
	let cy0 = i32le(32);
	let nx = u32le(36) as usize;
	let ny = u32le(40) as usize;
	let n_chunks = u32le(44) as usize;
	let offmesh_len = u32le(48) as usize;
	let macro_len = u32le(52) as usize;
	let hazards_len = u32le(56) as usize;
	let macro_hazards_len = u32le(60) as usize;
	let floor_priors_len = u32le(64) as usize;
	let n_zones = u32le(68) as usize;
	let hubs_len = u32le(72) as usize;
	let areas_len = u32le(76) as usize;

	let mut off = 80usize;
	let mut chunks = BTreeMap::new();
	for _ in 0..n_chunks {
		if off + 8 > buf.len() {
			return Err("pmsh: truncated chunk header".into());
		}
		let ck = u32le(off);
		let len = u32le(off + 4) as usize;
		off += 8;
		if off + len > buf.len() {
			return Err("pmsh: truncated chunk payload".into());
		}
		chunks.insert(ck, buf[off..off + len].to_vec());
		off += len;
	}
	let take = |off: &mut usize, len: usize| -> Result<Vec<u8>, String> {
		if *off + len > buf.len() {
			return Err("pmsh: truncated payload".into());
		}
		let v = buf[*off..*off + len].to_vec();
		*off += len;
		Ok(v)
	};
	let offmesh_raw = take(&mut off, offmesh_len)?;
	let macro_raw = take(&mut off, macro_len)?;
	let hazards_raw = take(&mut off, hazards_len)?;
	let macro_hazards_raw = take(&mut off, macro_hazards_len)?;
	let floor_priors_raw = take(&mut off, floor_priors_len)?;

	let mut zone_grid = BTreeMap::new();
	for _ in 0..n_zones {
		if off + 4 + 512 > buf.len() {
			return Err("pmsh: truncated zone grid".into());
		}
		let k = u32le(off);
		off += 4;
		let mut z = [0u16; 256];
		for i in 0..256 {
			z[i] = u16::from_le_bytes([buf[off + i * 2], buf[off + i * 2 + 1]]);
		}
		off += 512;
		zone_grid.insert(k, z);
	}
	let hubs_bytes = take(&mut off, hubs_len)?;
	let areas_bytes = take(&mut off, areas_len)?;
	let hubs_val: Value = serde_json::from_slice(&hubs_bytes).map_err(|e| format!("pmsh: hubs json: {e}"))?;
	let hubs: Vec<Hub> = hubs_val.as_array().into_iter().flatten().map(Hub::from_json).collect();
	let area_names: BTreeMap<u32, String> = serde_json::from_slice(&areas_bytes).map_err(|e| format!("pmsh: areas json: {e}"))?;

	Ok(PmshContinent { map_id, orig_wx, orig_wy, cx0, cy0, nx, ny, chunks, offmesh_raw, macro_raw, hazards_raw, macro_hazards_raw, floor_priors_raw, zone_grid, hubs, area_names })
}
