//! Stage 0 — Provenance & SHA-256 verification gate for `.wrng` navmesh inputs.
//!
//! Only the three SHA-256-pinned `.wrng` geometry binaries from `v1.0-navmesh-maps`
//! (or a signed local `local-wrng-manifest.json` written by a local client rebuild)
//! are accepted. Directories containing stray third-party JSON data files are refused.

use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};

/// One SHA-256-pinned `.wrng` mesh archive member (`v1.0-navmesh-maps`).
#[derive(Clone, Copy, Debug)]
pub struct WrngPin {
	pub map_id: u32,
	pub filename: &'static str,
	pub bytes: u64,
	pub sha256: &'static str,
}

/// Exact SHA-256 and byte-length pins for `v1.0-navmesh-maps`.
pub const V1_PINS: [WrngPin; 3] = [
	WrngPin { map_id: 0, filename: "karte_0_alle.wrng", bytes: 722_872_644, sha256: "113f74b584e42cc697365bac59e9ebe20db612811063b6b3e38bad7e56cf5125" },
	WrngPin { map_id: 1, filename: "karte_1_alle.wrng", bytes: 984_347_075, sha256: "ae2e632d3c4d2a46dc90c3a31f97f35876157af050891f57b06119d6729c1f1a" },
	WrngPin { map_id: 2991, filename: "karte_2991_alle.wrng", bytes: 30_568_134, sha256: "170004b490c60373f9e89e1ed18f041eb64101f4808f505aee989486c9f6e4f8" },
];

/// Verified `.wrng` input descriptor returned by `verify_mesh_file`.
#[derive(Clone, Debug)]
pub struct VerifiedWrng {
	pub map_id: u32,
	pub path: PathBuf,
	pub filename: String,
	pub bytes: u64,
	pub sha256: String,
	pub source_tag: String,
}

/// Filenames that must never coexist in a mesh input directory.
const FORBIDDEN_FILENAMES: &[&str] =
	&["essen.json", "aufzuege.json", "kletterstellen.json", "abkuerzungen.json", "vorquests.json", "friedhoefe.json", "waffen_regeln.json", "gegner_laufwege.json", "questziele.lua", "dienste.lua"];

/// Look up the pinned descriptor for `map_id`.
pub fn pin_for(map_id: u32) -> Option<WrngPin> {
	V1_PINS.iter().copied().find(|p| p.map_id == map_id)
}

/// Guard rejecting any directory that contains stray external route/guide JSON data.
pub fn guard_clean_mesh_dir(dir: &Path) -> Result<(), String> {
	if !dir.is_dir() {
		return Err(format!("verify: mesh directory does not exist: {}", dir.display()));
	}
	let data_sub = dir.join("data");
	if data_sub.is_dir() {
		let has_json = std::fs::read_dir(&data_sub).into_iter().flatten().flatten().any(|e| e.file_name().to_string_lossy().to_ascii_lowercase().ends_with(".json"));
		if has_json {
			return Err(format!("verify: refusing mesh directory {} because it contains a data/*.json subfolder; point --mesh at a clean .wrng-only folder", dir.display()));
		}
	}
	for entry in std::fs::read_dir(dir).map_err(|e| format!("verify: {}: {e}", dir.display()))? {
		let entry = entry.map_err(|e| format!("verify: {e}"))?;
		let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
		if FORBIDDEN_FILENAMES.contains(&name.as_str()) {
			return Err(format!("verify: refusing mesh directory {} containing forbidden data file {}", dir.display(), name));
		}
		if name.ends_with(".json") && name != "local-wrng-manifest.json" {
			return Err(format!("verify: refusing mesh directory {} containing unexpected JSON file {}", dir.display(), name));
		}
	}
	Ok(())
}

/// Streaming SHA-256 hex digest + byte length of a file (fixed 1 MiB buffer).
pub fn hash_file(path: &Path) -> Result<(u64, String), String> {
	let file = File::open(path).map_err(|e| format!("verify: {}: {e}", path.display()))?;
	let mut reader = BufReader::with_capacity(1 << 20, file);
	let mut hasher = Sha256::new();
	let mut buf = vec![0u8; 1 << 20];
	let mut total = 0u64;
	loop {
		let n = reader.read(&mut buf).map_err(|e| format!("verify: {}: {e}", path.display()))?;
		if n == 0 {
			break;
		}
		hasher.update(&buf[..n]);
		total += n as u64;
	}
	let digest: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
	Ok((total, digest))
}

/// Verify a single continent's `.wrng` file inside `dir` against `V1_PINS` or `local-wrng-manifest.json`.
pub fn verify_mesh_file(dir: &Path, map_id: u32) -> Result<VerifiedWrng, String> {
	guard_clean_mesh_dir(dir)?;
	let pin = pin_for(map_id).ok_or_else(|| format!("verify: unsupported continent map {map_id}"))?;
	let path = dir.join(pin.filename);
	if !path.is_file() {
		return Err(format!("verify: missing {}", path.display()));
	}

	// Optional local client rebuild manifest check first.
	let local_manifest = dir.join("local-wrng-manifest.json");
	if local_manifest.is_file() {
		let doc: serde_json::Value = serde_json::from_slice(&std::fs::read(&local_manifest).map_err(|e| format!("verify: {}: {e}", local_manifest.display()))?)
			.map_err(|e| format!("verify: {}: {e}", local_manifest.display()))?;
		if let Some(entry) = doc["maps"][map_id.to_string()].as_object() {
			let want_bytes = entry.get("bytes").and_then(|v| v.as_u64()).ok_or("verify: local manifest missing bytes")?;
			let want_sha = entry.get("sha256").and_then(|v| v.as_str()).ok_or("verify: local manifest missing sha256")?;
			let build = doc["build"].as_str().unwrap_or("local");
			let (got_bytes, got_sha) = hash_file(&path)?;
			if got_bytes != want_bytes || got_sha != want_sha {
				return Err(format!("verify: {} failed local manifest check (bytes {got_bytes} != {want_bytes}, sha {got_sha} != {want_sha})", path.display()));
			}
			return Ok(VerifiedWrng { map_id, path, filename: pin.filename.to_string(), bytes: got_bytes, sha256: got_sha, source_tag: format!("local-build:{build}") });
		}
	}

	// Fast metadata byte-length check before full SHA-256 stream.
	let meta = std::fs::metadata(&path).map_err(|e| format!("verify: {}: {e}", path.display()))?;
	if meta.len() != pin.bytes {
		return Err(format!("verify: {} size mismatch: got {} bytes, expected {} bytes", path.display(), meta.len(), pin.bytes));
	}
	let (got_bytes, got_sha) = hash_file(&path)?;
	if got_bytes != pin.bytes || got_sha != pin.sha256 {
		return Err(format!("verify: {} SHA-256 mismatch: got {got_sha}, expected {}", path.display(), pin.sha256));
	}
	Ok(VerifiedWrng { map_id, path, filename: pin.filename.to_string(), bytes: got_bytes, sha256: got_sha, source_tag: "v1.0-navmesh-maps".to_string() })
}
