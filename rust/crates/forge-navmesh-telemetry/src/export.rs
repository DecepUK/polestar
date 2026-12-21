//! Air-gapped zero-PII export (`telemetry-overlay.json`, `npc-floors-3d.json`,
//! `mesh-gaps.json`, `fake-walkable.json`) + automated Privacy Firewall Scanner.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;

use crate::drops::{VerifiedDropEntry, VetoDropEntry};
use crate::floors::{FloorPriorEntry, NpcFloorEntry};
use crate::hazards::HazardDiskEntry;
use crate::qa_stitch::{FakeWalkableReportEntry, MeshGapReportEntry, StitchEntry};

/// Per-continent telemetry overlay payload.
#[derive(Clone, Debug, Serialize)]
pub struct MapOverlay {
	pub desire: Vec<(i16, i16, u16, u8)>,
	pub stitches: Vec<StitchEntry>,
	pub demotions: Vec<(i16, i16, u16, f32)>,
	#[serde(rename = "vetoDrops")]
	pub veto_drops: Vec<VetoDropEntry>,
	#[serde(rename = "verifiedDrops")]
	pub verified_drops: Vec<VerifiedDropEntry>,
	pub hazards: Vec<HazardDiskEntry>,
	#[serde(rename = "floorPriors")]
	pub floor_priors: Vec<FloorPriorEntry>,
	#[serde(rename = "walkedSeeds")]
	pub walked_seeds: Vec<(i16, i16, u16)>,
}

/// Top-level `telemetry-overlay.json` schema.
#[derive(Clone, Debug, Serialize)]
pub struct TelemetryOverlayFile {
	pub magic: String,
	pub version: u32,
	pub maps: BTreeMap<String, MapOverlay>,
}

/// World-wide `npc-floors-3d.json` matching `data/npc-floors.json`.
#[derive(Clone, Debug, Serialize)]
pub struct NpcFloorsFile {
	pub about: String,
	pub npcs: Vec<NpcFloorEntry>,
}

/// Zero-PII QA report for Layer B1 (`mesh-gaps.json`).
#[derive(Clone, Debug, Serialize)]
pub struct MeshGapsReportFile {
	pub about: String,
	#[serde(rename = "totalFindings")]
	pub total_findings: usize,
	#[serde(rename = "autoStitches")]
	pub auto_stitches: usize,
	#[serde(rename = "reviewQueue")]
	pub review_queue: usize,
	#[serde(rename = "zoneDriftAlerts")]
	pub zone_drift_alerts: Vec<String>,
	pub findings: Vec<MeshGapReportEntry>,
}

/// Zero-PII QA report for Layer B2 (`fake-walkable.json`).
#[derive(Clone, Debug, Serialize)]
pub struct FakeWalkableReportFile {
	pub about: String,
	#[serde(rename = "totalFindings")]
	pub total_findings: usize,
	#[serde(rename = "softDemoted")]
	pub soft_demoted: usize,
	pub findings: Vec<FakeWalkableReportEntry>,
}

#[derive(Clone, Debug, Serialize)]
pub struct PrivacyCheckResult {
	pub passed: bool,
	pub violations: Vec<String>,
	#[serde(rename = "filesChecked")]
	pub files_checked: Vec<String>,
}

/// Hard forbidden substrings (privacy, local paths, timestamps, PII tokens).
const FORBIDDEN_SUBSTRINGS: &[&str] = &["/home/", "/users/", "c:\\users", "recordings", "contributor", "cohort", "installid", "\"install\"", "charid", "sessionid", "2026-", "2025-"];

/// Scan a serialized output artifact text for ANY PII leakage, hex IDs, local paths, or banned terms.
pub fn scan_text_for_privacy(label: &str, text: &str) -> Vec<String> {
	let mut violations = Vec::new();
	let lower = text.to_ascii_lowercase();
	for &pat in FORBIDDEN_SUBSTRINGS {
		if lower.contains(pat) {
			violations.push(format!("{label}: forbidden token `{pat}`"));
		}
	}

	// Check for 16+ contiguous hex characters inside JSON string literals (potential contributor/cohort/install hash).
	let bytes = text.as_bytes();
	let mut in_str = false;
	let mut escaped = false;
	let mut hex_run = 0usize;
	for &b in bytes {
		if in_str {
			if escaped {
				escaped = false;
				hex_run = 0;
				continue;
			}
			if b == b'\\' {
				escaped = true;
				hex_run = 0;
				continue;
			}
			if b == b'"' {
				in_str = false;
				hex_run = 0;
				continue;
			}
			if b.is_ascii_digit() || (b'a'..=b'f').contains(&b) {
				hex_run += 1;
				if hex_run == 16 {
					violations.push(format!("{label}: 16+ hex string detected in JSON string"));
					break;
				}
			} else {
				hex_run = 0;
			}
		} else if b == b'"' {
			in_str = true;
			hex_run = 0;
		}
	}
	violations
}

/// Serialize, privacy-scan, and write JSON safely. Refuses to write if privacy scan fails!
pub fn write_checked_json<T: Serialize>(path: &Path, label: &str, value: &T, pretty: bool) -> Result<(), String> {
	let text =
		if pretty { serde_json::to_string_pretty(value).map_err(|e| format!("serialize {label}: {e}"))? } else { serde_json::to_string(value).map_err(|e| format!("serialize {label}: {e}"))? };
	let violations = scan_text_for_privacy(label, &text);
	if !violations.is_empty() {
		return Err(format!("PRIVACY FIREWALL BLOCKED {label}: {}", violations.join("; ")));
	}
	if let Some(parent) = path.parent() {
		std::fs::create_dir_all(parent).map_err(|e| format!("mkdir {}: {e}", parent.display()))?;
	}
	std::fs::write(path, text).map_err(|e| format!("write {}: {e}", path.display()))
}
