//! Optional aggregate telemetry overlay interchange (format 6).
//!
//! Reads the air-gapped, strictly aggregate `telemetry-overlay.json` emitted by the offline
//! telemetry pipeline when `--telemetry <path>` is passed to `forge nav pack-mesh`.

use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryOverlayFile {
	#[serde(default)]
	pub magic: String,
	#[serde(default)]
	pub version: u32,
	#[serde(default)]
	pub maps: BTreeMap<String, MapTelemetry>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapTelemetry {
	#[serde(default)]
	pub desire: Vec<DesireEntry>,
	#[serde(default)]
	pub stitches: Vec<TelemetryStitch>,
	#[serde(default)]
	pub demotions: Vec<DemotionEntry>,
	#[serde(default)]
	pub veto_drops: Vec<VetoDrop>,
	#[serde(default)]
	pub verified_drops: Vec<VerifiedDrop>,
	#[serde(default)]
	pub hazards: Vec<TelemetryHazard>,
	#[serde(default)]
	pub floor_priors: Vec<TelemetryFloorPrior>,
	#[serde(default)]
	pub walked_seeds: Vec<WalkedSeed>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(untagged)]
pub enum DesireEntry {
	Tuple(i16, i16, u16, u8),
	Obj {
		tx: i16,
		ty: i16,
		#[serde(alias = "rawPolyIdx", alias = "poly")]
		raw_poly_idx: u16,
		tier: u8,
	},
}

impl DesireEntry {
	pub fn parts(&self) -> (i16, i16, u16, u8) {
		match *self {
			DesireEntry::Tuple(tx, ty, p, t) => (tx, ty, p, t),
			DesireEntry::Obj { tx, ty, raw_poly_idx, tier } => (tx, ty, raw_poly_idx, tier),
		}
	}
}

#[derive(Clone, Debug, Deserialize)]
#[serde(untagged)]
pub enum DemotionEntry {
	Tuple(i16, i16, u16, f32),
	Obj {
		tx: i16,
		ty: i16,
		#[serde(alias = "rawPolyIdx", alias = "poly")]
		raw_poly_idx: u16,
		#[serde(alias = "costMult")]
		cost_mult: f32,
	},
}

#[derive(Clone, Debug, Deserialize)]
#[serde(untagged)]
pub enum WalkedSeed {
	Tuple(i16, i16, u16),
	Obj {
		tx: i16,
		ty: i16,
		#[serde(alias = "rawPolyIdx", alias = "poly")]
		raw_poly_idx: u16,
	},
}

impl WalkedSeed {
	pub fn parts(&self) -> (i16, i16, u16) {
		match *self {
			WalkedSeed::Tuple(tx, ty, p) => (tx, ty, p),
			WalkedSeed::Obj { tx, ty, raw_poly_idx } => (tx, ty, raw_poly_idx),
		}
	}
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryStitch {
	pub sx: f64,
	pub sy: f64,
	pub sz: f64,
	pub ex: f64,
	pub ey: f64,
	pub ez: f64,
	#[serde(default = "one_f64")]
	pub cost_factor: f64,
}

fn one_f64() -> f64 {
	1.0
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VetoDrop {
	pub sx: f64,
	pub sy: f64,
	pub sz: f64,
	pub ex: f64,
	pub ey: f64,
	pub ez: f64,
	#[serde(default = "default_veto_r")]
	pub radius: f64,
}

fn default_veto_r() -> f64 {
	8.0
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifiedDrop {
	pub sx: f64,
	pub sy: f64,
	pub sz: f64,
	pub ex: f64,
	pub ey: f64,
	pub ez: f64,
	pub kind: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryHazard {
	pub wx: f64,
	pub wy: f64,
	pub wz: f64,
	pub radius: f64,
	pub max_level: u8,
	pub severity: u8,
	#[serde(default)]
	pub elite: bool,
	#[serde(default)]
	pub road_ambient: bool,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryFloorPrior {
	pub tx: i16,
	pub ty: i16,
	pub cell8: u8,
	#[serde(default)]
	pub wmo_area_id: u16,
	#[serde(default)]
	pub indoors: bool,
	pub z_primary: f64,
	pub prob_pct: u8,
	pub z_secondary: f64,
}

impl TelemetryOverlayFile {
	pub fn read(path: &Path) -> Result<Self, String> {
		let bytes = std::fs::read(path).map_err(|e| format!("telemetry: {}: {e}", path.display()))?;
		let doc: Self = serde_json::from_slice(&bytes).map_err(|e| format!("telemetry: {}: {e}", path.display()))?;
		if !doc.magic.is_empty() && doc.magic != "PTEL" {
			return Err(format!("telemetry: bad magic {:?}, expected \"PTEL\"", doc.magic));
		}
		if doc.version != 0 && doc.version != 1 {
			return Err(format!("telemetry: unsupported version {}", doc.version));
		}
		Ok(doc)
	}

	pub fn for_map(&self, map_id: u32) -> Option<&MapTelemetry> {
		self.maps.get(&map_id.to_string())
	}
}

/// Encode `D.hazards` binary payload (`10 B` per record).
pub fn encode_hazards(orig_wx: f64, orig_wy: f64, hazards: &[TelemetryHazard]) -> Vec<u8> {
	let mut out = Vec::with_capacity(hazards.len() * 10);
	for h in hazards {
		let qx = ((h.wx - orig_wx) * 2.0).round().clamp(0.0, 65535.0) as u16;
		let qy = ((h.wy - orig_wy) * 2.0).round().clamp(0.0, 65535.0) as u16;
		let qz = (h.wz * 4.0).round().clamp(-32768.0, 32767.0) as i16;
		let rad = h.radius.round().clamp(12.0, 120.0) as u8;
		let max_lvl = h.max_level.clamp(1, 65);
		let mut sf = h.severity.clamp(1, 15) & 0x0F;
		if h.elite {
			sf |= 0x10;
		}
		if h.road_ambient {
			sf |= 0x20;
		}
		out.extend_from_slice(&qx.to_le_bytes());
		out.extend_from_slice(&qy.to_le_bytes());
		out.extend_from_slice(&qz.to_le_bytes());
		out.push(rad);
		out.push(max_lvl);
		out.push(sf);
		out.push(0);
	}
	out
}

/// Encode `D.floorPriors` binary payload (`12 B` per record, sorted by `(tileKey, cell8)`).
pub fn encode_floor_priors(priors: &[TelemetryFloorPrior]) -> Vec<u8> {
	let mut rows: Vec<(u32, u8, &TelemetryFloorPrior)> = priors.iter().map(|p| (crate::cost::tile_key(p.tx as i32, p.ty as i32), p.cell8.min(63), p)).collect();
	rows.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.wmo_area_id.cmp(&b.2.wmo_area_id)));
	let mut out = Vec::with_capacity(rows.len() * 12);
	for (tk, c8, p) in rows {
		let mut ip = p.prob_pct.clamp(65, 100) & 0x7F;
		if p.indoors {
			ip |= 0x80;
		}
		let zp = (p.z_primary * 4.0).round().clamp(-32768.0, 32767.0) as i16;
		let zs = (p.z_secondary * 4.0).round().clamp(-32768.0, 32767.0) as i16;
		out.extend_from_slice(&tk.to_le_bytes());
		out.push(c8);
		out.push(ip);
		out.extend_from_slice(&p.wmo_area_id.to_le_bytes());
		out.extend_from_slice(&zp.to_le_bytes());
		out.extend_from_slice(&zs.to_le_bytes());
	}
	out
}
