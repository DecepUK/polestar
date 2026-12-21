//! Stage 8 — Format-6 `forge nav check` verifier and provenance/cleanliness guard.

use crate::cost::{ALL_MAPS, FORMAT_VERSION};
use crate::emit::{loader_hash, sha256_hex};
use crate::verify::pin_for;
use serde_json::Value;
use std::collections::BTreeSet;
use std::path::Path;

const PARTS: [&str; 2] = ["Polestar_Nav_EK", "Polestar_Nav_Kalimdor"];

fn own_nav_file(name: &str) -> bool {
	if name == "Chokepoints.lua" {
		return true;
	}
	let Some(rest) = name.strip_prefix("Nav").and_then(|r| r.strip_suffix(".lua")) else {
		return false;
	};
	let (m, part) = rest.split_once('_').map_or((rest, None), |(a, b)| (a, Some(b)));
	ALL_MAPS.iter().any(|x| x.to_string() == m) && part.is_none_or(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
}

fn own_part_file(name: &str) -> bool {
	own_nav_file(name) && name != "Chokepoints.lua" && name.contains('_')
}

fn toc_files(text: &str) -> Vec<String> {
	text.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#')).map(str::to_string).collect()
}

/// Check whether `addon_dir/PACK.json` declares `format == 6`.
pub fn is_format_6_pack(addon_dir: &Path) -> bool {
	let pj = addon_dir.join("PACK.json");
	std::fs::read(pj).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()).is_some_and(|v| v["format"].as_u64() == Some(FORMAT_VERSION as u64))
}

/// Validate a format-6 navmesh addon pack (`PACK.json`, file SHA-256s, loaders, provenance, forbidden files).
/// Returns an empty vector when clean.
pub fn check_pack(addon_dir: &Path) -> Vec<String> {
	let file = addon_dir.join("PACK.json");
	if !file.is_file() {
		return vec![format!("{} is missing: run `forge nav pack-mesh`", file.display())];
	}
	let manifest: Value = match std::fs::read(&file).map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice(&b).map_err(|e| e.to_string())) {
		Ok(v) => v,
		Err(e) => return vec![format!("{} is not valid JSON ({e})", file.display())],
	};

	let mut problems = Vec::new();
	if manifest["format"].as_u64() != Some(FORMAT_VERSION as u64) {
		problems.push(format!("PACK.json format is {}, expected {FORMAT_VERSION}", manifest["format"]));
	}
	if manifest["generator"].as_str() != Some("forge nav pack-mesh") {
		problems.push(format!("PACK.json generator is {:?}, expected \"forge nav pack-mesh\"", manifest["generator"]));
	}

	// 1. Provenance pin verification on inputs.
	if let Some(inputs) = manifest["inputs"].as_object() {
		for (name, rec) in inputs {
			let lower = name.to_ascii_lowercase();
			if lower.ends_with(".json") || lower.contains("data/") {
				problems.push(format!("PACK.json inputs contains forbidden JSON entry {name:?}"));
				continue;
			}
			let Some(map_id) = rec["map"].as_u64().map(|n| n as u32) else {
				problems.push(format!("PACK.json input {name} lacks map id"));
				continue;
			};
			let source = rec["source"].as_str().unwrap_or("");
			if !source.starts_with("local-build:") {
				if let Some(pin) = pin_for(map_id) {
					if name != pin.filename || rec["bytes"].as_u64() != Some(pin.bytes) || rec["sha256"].as_str() != Some(pin.sha256) {
						problems.push(format!("PACK.json input {name} does not match pinned v1.0-navmesh-maps digest for map {map_id}"));
					}
				} else {
					problems.push(format!("PACK.json input {name} has unsupported map id {map_id}"));
				}
			}
		}
	} else {
		problems.push("PACK.json lacks inputs provenance table".into());
	}

	// 2. Verify all listed files exist and match SHA-256.
	let Some(listed) = manifest["files"].as_object() else {
		problems.push("PACK.json lacks files table".into());
		return problems;
	};
	let parent = addon_dir.parent().unwrap_or(Path::new("."));
	for (rel, want) in listed {
		let (dir, name) = rel.split_once('/').unwrap_or(("", ""));
		let ours = if dir == "Nav" { own_nav_file(name) } else { PARTS.contains(&dir) && own_part_file(name) };
		if !ours {
			problems.push(format!("{rel} in PACK.json is not a packed format-6 file"));
			continue;
		}
		let path = if dir == "Nav" { addon_dir.join("Nav").join(name) } else { parent.join(dir).join(name) };
		match std::fs::read(&path) {
			Err(_) => problems.push(format!("{rel} is missing")),
			Ok(b) => {
				if Some(sha256_hex(&b).as_str()) != want.as_str() {
					problems.push(format!("{rel} differs from PACK.json"));
				}
			}
		}
	}

	// 3. Scan addon directories for unlisted Lua files or forbidden binaries (.wrng, .tar.gz, UPSTREAM.json).
	let nav_dir = addon_dir.join("Nav");
	let scan_dir = |dir: &Path, label: &str, problems: &mut Vec<String>| {
		let mut names: Vec<String> = std::fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok()).collect();
		names.sort();
		for name in names {
			let low = name.to_ascii_lowercase();
			if low.ends_with(".wrng") || low.ends_with(".tar.gz") || low.ends_with(".bin") || low == "upstream.json" {
				problems.push(format!("{label}/{name} is a forbidden raw archive/binary inside addon folder"));
			}
		}
	};
	scan_dir(addon_dir, "Polestar_Nav", &mut problems);
	scan_dir(&nav_dir, "Nav", &mut problems);

	let mut nav_names: Vec<String> = std::fs::read_dir(&nav_dir).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok()).collect();
	nav_names.sort();
	for name in nav_names {
		if own_nav_file(&name) && !listed.contains_key(&format!("Nav/{name}")) {
			problems.push(format!("Nav/{name} is not listed in PACK.json"));
		}
	}

	for part in PARTS {
		let dir = parent.join(part);
		if dir.is_dir() {
			scan_dir(&dir, part, &mut problems);
		}
		let want: Vec<String> = listed.keys().filter_map(|k| k.strip_prefix(&format!("{part}/")).map(str::to_string)).collect();
		let mut pnames: Vec<String> = std::fs::read_dir(&dir).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok()).collect();
		pnames.sort();
		for name in pnames {
			if own_part_file(&name) && !want.contains(&name) {
				problems.push(format!("{part}/{name} is not listed in PACK.json"));
			}
		}
		let toc = std::fs::read_to_string(dir.join(format!("{part}.toc"))).ok();
		match (want.is_empty(), toc) {
			(false, None) => problems.push(format!("{part}/{part}.toc is missing")),
			(false, Some(t)) if toc_files(&t) != want => problems.push(format!("{part}/{part}.toc does not load its packed maps in order")),
			(true, Some(_)) => problems.push(format!("{part}/{part}.toc is left over")),
			_ => {}
		}
	}

	// 4. Verify Nav/Nav.xml and loader hashes.
	if let Some(loaders) = manifest["loaders"].as_object() {
		let mut expected = BTreeSet::from(["Nav/Nav.xml".to_string()]);
		if addon_dir.join("Polestar_Nav.toc").is_file() {
			expected.insert("Polestar_Nav/Polestar_Nav.toc".to_string());
		}
		for part in PARTS {
			if listed.keys().any(|k| k.starts_with(&format!("{part}/"))) {
				expected.insert(format!("{part}/{part}.toc"));
			}
		}
		for key in &expected {
			let path = if key.starts_with("Nav/") { addon_dir.join(key) } else { parent.join(key) };
			let got = std::fs::read(&path).ok().and_then(|b| loader_hash(key, &b));
			if got.is_none() || got.as_deref() != loaders.get(key).and_then(Value::as_str) {
				problems.push(format!("{key} loader differs from PACK.json"));
			}
		}
		for k in loaders.keys() {
			if !expected.contains(k) {
				problems.push(format!("{k} is not a packed loader"));
			}
		}
	} else {
		problems.push("PACK.json lacks loaders table".into());
	}

	// 5. Verify Nav.xml lists every Nav/*.lua script with Chokepoints.lua last.
	let want_scripts: Vec<String> = listed.keys().filter_map(|k| k.strip_prefix("Nav/").map(str::to_string)).collect();
	let mut ordered_scripts: Vec<String> = want_scripts.iter().filter(|n| *n != "Chokepoints.lua").cloned().collect();
	if want_scripts.iter().any(|n| n == "Chokepoints.lua") {
		ordered_scripts.push("Chokepoints.lua".into());
	}
	let xml = std::fs::read_to_string(nav_dir.join("Nav.xml")).unwrap_or_default();
	let got_scripts: Vec<String> = xml.lines().filter_map(|l| l.trim().strip_prefix("<Script file=\"")?.strip_suffix("\"/>").map(str::to_string)).collect();
	if got_scripts != ordered_scripts {
		problems.push("Nav/Nav.xml does not list the packed format-6 maps in order".into());
	}

	problems
}
