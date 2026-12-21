//! Reference game data loaders (strictly read-only game tables — zero player PII):
//! - `data/forever/map-frames.json`
//! - `data/forever/spawnz.json` & `data/forever/npcs.json`
//! - `data/forever/zones.json` & `data/forever/dungeons.json`
//! - `grid-70532/areas.json` & `addon/Polestar_<locale>/Subzones.lua`
//! - `addon/Polestar/Nav/TravelData.lua` (portals, transports, inns) & `addon/Polestar_Nav/Nav/Chokepoints.lua` (lifts)

use std::path::Path;

use rustc_hash::{FxHashMap, FxHashSet};
use serde_json::Value;

use crate::wrng::LiftLink;

#[derive(Clone, Copy, Debug)]
pub struct MapFrame {
	pub c: u16,
	pub left: f64,
	pub right: f64,
	pub top: f64,
	pub bottom: f64,
}

impl MapFrame {
	#[inline]
	pub fn to_world(&self, x_pct: f64, y_pct: f64) -> (f32, f32) {
		let wx = self.top + (self.bottom - self.top) * (y_pct / 100.0);
		let wy = self.left + (self.right - self.left) * (x_pct / 100.0);
		(wx as f32, wy as f32)
	}
}

#[derive(Clone, Copy, Debug)]
pub struct NpcSpawn {
	pub c: u16,
	pub wx: f32,
	pub wy: f32,
	pub wz: f32,
}

/// Simple 2D spatial bucket index (`cell = 20 yd`) for fast O(1) proximity exclusion checks.
#[derive(Default)]
pub struct PointIndex2D {
	cells: FxHashMap<(u16, i32, i32), Vec<(f32, f32)>>,
}

impl PointIndex2D {
	const CELL: f32 = 20.0;

	pub fn insert(&mut self, c: u16, wx: f32, wy: f32) {
		let bx = (wx / Self::CELL).floor() as i32;
		let by = (wy / Self::CELL).floor() as i32;
		self.cells.entry((c, bx, by)).or_default().push((wx, wy));
	}

	pub fn any_within(&self, c: u16, wx: f32, wy: f32, radius: f32) -> bool {
		let r2 = radius * radius;
		let span = (radius / Self::CELL).ceil() as i32;
		let bx = (wx / Self::CELL).floor() as i32;
		let by = (wy / Self::CELL).floor() as i32;
		for dx in -span..=span {
			for dy in -span..=span {
				if let Some(pts) = self.cells.get(&(c, bx + dx, by + dy)) {
					for &(px, py) in pts {
						let ddx = px - wx;
						let ddy = py - wy;
						if ddx * ddx + ddy * ddy <= r2 {
							return true;
						}
					}
				}
			}
		}
		false
	}

	pub fn len(&self) -> usize {
		self.cells.values().map(Vec::len).sum()
	}

	pub fn is_empty(&self) -> bool {
		self.cells.is_empty()
	}
}

pub struct RefData {
	/// Fallback map frames (`forever` overriding `era`).
	pub frames: FxHashMap<u32, MapFrame>,
	pub era_frames: FxHashMap<u32, MapFrame>,
	/// `uiMapID -> English zone name`.
	pub zone_names: FxHashMap<u32, String>,
	/// `npcId -> list of 3D spawns` from `spawnz.json`.
	pub spawnz: FxHashMap<u32, Vec<NpcSpawn>>,
	/// `WMOAreaTableID`s with non-empty English names.
	pub named_wmo_areas: FxHashSet<u16>,
	/// `(locale, subzone_lowercase) -> Vec<WMOAreaTableID>`.
	pub subzone_to_wmo: FxHashMap<(String, String), Vec<u16>>,
	/// Portal, lift, transport dock, instance entrance, and spirit healer exclusion points (`20 yd` in B1).
	pub portal_lift_excl: PointIndex2D,
	/// Stationary friendly/quest/vendor/trainer/inn NPC exclusion points (`15 yd` in B2 bounce filter).
	pub stationary_npc_excl: PointIndex2D,
}

impl RefData {
	pub fn load(repo_dir: &Path, grid_dir: &Path) -> Result<Self, String> {
		let data_forever = repo_dir.join("data/forever");
		let (frames, era_frames) = load_map_frames(&data_forever.join("map-frames.json"))?;
		let zone_names = load_zone_names(&data_forever.join("zones.json"))?;
		let spawnz = load_spawnz(&data_forever.join("spawnz.json"))?;
		let (named_wmo_areas, mut subzone_to_wmo) = load_wmo_areas(&grid_dir.join("areas.json"));
		load_localized_subzones(&repo_dir.join("addon"), &mut subzone_to_wmo);

		let mut portal_lift_excl = PointIndex2D::default();
		let mut stationary_npc_excl = PointIndex2D::default();

		// Spirit Healers (classic NPC ID 6491) + any NPC named "Spirit Healer" + friendly/quest/vendor NPCs.
		load_npc_exclusions(&data_forever.join("npcs.json"), &spawnz, &mut portal_lift_excl, &mut stationary_npc_excl);
		load_travel_exclusions(&repo_dir.join("addon/Polestar/Nav/TravelData.lua"), &mut portal_lift_excl, &mut stationary_npc_excl);
		load_chokepoint_lifts(&repo_dir.join("addon/Polestar_Nav/Nav/Chokepoints.lua"), &mut portal_lift_excl);
		load_dungeon_entrances(&data_forever.join("dungeons.json"), &frames, &era_frames, &mut portal_lift_excl);

		Ok(Self { frames, era_frames, zone_names, spawnz, named_wmo_areas, subzone_to_wmo, portal_lift_excl, stationary_npc_excl })
	}

	/// Add WRNG lift endpoints (`area == 30`) into the portal/lift exclusion index.
	pub fn add_wrng_lifts(&mut self, map_id: u16, lifts: &[LiftLink]) {
		for l in lifts {
			self.portal_lift_excl.insert(map_id, l.sx, l.sy);
			self.portal_lift_excl.insert(map_id, l.ex, l.ey);
		}
	}

	/// Look up stationary/tightly-bounded NPC Z anchor within `<= 10 yd` XY on continent `c`.
	/// Returns `None` if no spawn is within `10 yd` or if local spawns have vertical spread `> 4.0 yd`.
	pub fn npc_anchor_z(&self, npc_id: u32, c: u16, wx: f32, wy: f32) -> Option<f32> {
		let list = self.spawnz.get(&npc_id)?;
		let mut best_d2 = 100.0f32; // 10^2
		let mut best_z = None;
		let mut min_z = f32::INFINITY;
		let mut max_z = f32::NEG_INFINITY;
		let mut count = 0usize;
		for s in list {
			if s.c != c {
				continue;
			}
			let dx = s.wx - wx;
			let dy = s.wy - wy;
			let d2 = dx * dx + dy * dy;
			if d2 <= 100.0 {
				count += 1;
				min_z = min_z.min(s.wz);
				max_z = max_z.max(s.wz);
				if d2 < best_d2 {
					best_d2 = d2;
					best_z = Some(s.wz);
				}
			}
		}
		if count == 0 || (max_z - min_z) > 4.0 {
			return None;
		}
		best_z
	}

	/// Returns true if `spawnz.json` already has a height for `npc_id` within `radius` yd on continent `c`.
	pub fn has_spawn_height(&self, npc_id: u32, c: u16, wx: f32, wy: f32, radius: f32) -> bool {
		let Some(list) = self.spawnz.get(&npc_id) else {
			return false;
		};
		let r2 = radius * radius;
		list.iter().any(|s| {
			if s.c != c {
				return false;
			}
			let dx = s.wx - wx;
			let dy = s.wy - wy;
			dx * dx + dy * dy <= r2
		})
	}

	/// Resolve a recorded `(locale, subzone)` string to its candidate `WMOAreaTable` IDs.
	/// Falls back to `enUS` because localized `Subzones.lua` files omit rows equal to English.
	pub fn lookup_wmo_areas(&self, locale: &str, subzone: &str) -> Option<&[u16]> {
		let key = subzone.trim().to_lowercase();
		if key.is_empty() {
			return None;
		}
		if let Some(ids) = self.subzone_to_wmo.get(&(locale.to_string(), key.clone())) {
			if !ids.is_empty() {
				return Some(ids.as_slice());
			}
		}
		if locale != "enUS" {
			if let Some(ids) = self.subzone_to_wmo.get(&("enUS".to_string(), key)) {
				if !ids.is_empty() {
					return Some(ids.as_slice());
				}
			}
		}
		None
	}

	pub fn zone_name(&self, ui_map_id: u32) -> &str {
		self.zone_names.get(&ui_map_id).map(String::as_str).unwrap_or("Unknown")
	}
}

fn load_map_frames(path: &Path) -> Result<(FxHashMap<u32, MapFrame>, FxHashMap<u32, MapFrame>), String> {
	let text = std::fs::read_to_string(path).map_err(|e| format!("read {}: {e}", path.display()))?;
	let v: Value = serde_json::from_str(&text).map_err(|e| format!("parse {}: {e}", path.display()))?;
	let mut era = FxHashMap::default();
	let mut merged = FxHashMap::default();
	for (side, is_era) in [("era", true), ("forever", false)] {
		if let Some(obj) = v.get(side).and_then(Value::as_object) {
			for (k, fv) in obj {
				let Ok(map_id) = k.parse::<u32>() else { continue };
				let (Some(c), Some(l), Some(r), Some(t), Some(b)) = (
					fv.get("c").and_then(Value::as_u64),
					fv.get("left").and_then(Value::as_f64),
					fv.get("right").and_then(Value::as_f64),
					fv.get("top").and_then(Value::as_f64),
					fv.get("bottom").and_then(Value::as_f64),
				) else {
					continue;
				};
				if l == r || t == b {
					continue;
				}
				let mf = MapFrame { c: c as u16, left: l, right: r, top: t, bottom: b };
				if is_era {
					era.insert(map_id, mf);
				}
				merged.insert(map_id, mf);
			}
		}
	}
	Ok((merged, era))
}

fn load_zone_names(path: &Path) -> Result<FxHashMap<u32, String>, String> {
	let text = std::fs::read_to_string(path).map_err(|e| format!("read {}: {e}", path.display()))?;
	let v: Value = serde_json::from_str(&text).map_err(|e| format!("parse {}: {e}", path.display()))?;
	let mut out = FxHashMap::default();
	if let Some(obj) = v.as_object() {
		for (k, zv) in obj {
			if let (Ok(id), Some(name)) = (k.parse::<u32>(), zv.get("name").and_then(Value::as_str)) {
				out.insert(id, name.to_string());
			}
		}
	}
	Ok(out)
}

fn load_spawnz(path: &Path) -> Result<FxHashMap<u32, Vec<NpcSpawn>>, String> {
	let text = std::fs::read_to_string(path).map_err(|e| format!("read {}: {e}", path.display()))?;
	let v: Value = serde_json::from_str(&text).map_err(|e| format!("parse {}: {e}", path.display()))?;
	let mut out: FxHashMap<u32, Vec<NpcSpawn>> = FxHashMap::default();
	if let Some(obj) = v.get("npc").and_then(Value::as_object) {
		for (k, arr_v) in obj {
			let Ok(npc_id) = k.parse::<u32>() else { continue };
			let Some(arr) = arr_v.as_array() else { continue };
			let mut list = Vec::with_capacity(arr.len());
			for row in arr {
				let Some(a) = row.as_array() else { continue };
				if a.len() < 4 {
					continue;
				}
				let (Some(c), Some(wx), Some(wy), Some(wz)) = (a[0].as_u64(), a[1].as_f64(), a[2].as_f64(), a[3].as_f64()) else {
					continue;
				};
				list.push(NpcSpawn { c: c as u16, wx: wx as f32, wy: wy as f32, wz: wz as f32 });
			}
			if !list.is_empty() {
				out.insert(npc_id, list);
			}
		}
	}
	Ok(out)
}

fn load_wmo_areas(path: &Path) -> (FxHashSet<u16>, FxHashMap<(String, String), Vec<u16>>) {
	let mut named = FxHashSet::default();
	let mut rev: FxHashMap<(String, String), Vec<u16>> = FxHashMap::default();
	let Ok(text) = std::fs::read_to_string(path) else {
		return (named, rev);
	};
	let Ok(v) = serde_json::from_str::<Value>(&text) else {
		return (named, rev);
	};
	if let Some(obj) = v.as_object() {
		for (k, row) in obj {
			let Ok(id) = k.parse::<u16>() else { continue };
			let Some(name) = row.as_array().and_then(|a| a.first()).and_then(Value::as_str) else {
				continue;
			};
			let trimmed = name.trim();
			if !trimmed.is_empty() {
				named.insert(id);
				let entry = rev.entry(("enUS".to_string(), trimmed.to_lowercase())).or_default();
				if !entry.contains(&id) {
					entry.push(id);
				}
			}
		}
	}
	(named, rev)
}

fn percent_decode(s: &str) -> String {
	let bytes = s.as_bytes();
	let mut out = Vec::with_capacity(bytes.len());
	let mut i = 0;
	while i < bytes.len() {
		if bytes[i] == b'%' && i + 2 < bytes.len() {
			if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
				if let Ok(b) = u8::from_str_radix(hex, 16) {
					out.push(b);
					i += 3;
					continue;
				}
			}
		}
		out.push(bytes[i]);
		i += 1;
	}
	String::from_utf8_lossy(&out).into_owned()
}

fn load_localized_subzones(addon_dir: &Path, rev: &mut FxHashMap<(String, String), Vec<u16>>) {
	const LOCALES: [&str; 9] = ["deDE", "esES", "esMX", "frFR", "koKR", "ptBR", "ruRU", "zhCN", "zhTW"];
	for loc in LOCALES {
		let p = addon_dir.join(format!("Polestar_{loc}/Subzones.lua"));
		let Ok(text) = std::fs::read_to_string(&p) else {
			continue;
		};
		for line in text.lines() {
			let Some((id_str, raw_name)) = line.split_once('\t') else {
				continue;
			};
			let Ok(id) = id_str.trim().parse::<u16>() else {
				continue;
			};
			let decoded = percent_decode(raw_name.trim());
			let low = decoded.trim().to_lowercase();
			if low.is_empty() {
				continue;
			}
			let entry = rev.entry((loc.to_string(), low)).or_default();
			if !entry.contains(&id) {
				entry.push(id);
			}
		}
	}
}

fn load_npc_exclusions(npcs_path: &Path, spawnz: &FxHashMap<u32, Vec<NpcSpawn>>, portal_lift_excl: &mut PointIndex2D, stationary_npc_excl: &mut PointIndex2D) {
	// Spirit Healer (6491) -> portal/lift/spirit-healer exclusion.
	if let Some(spawns) = spawnz.get(&6491) {
		for s in spawns {
			portal_lift_excl.insert(s.c, s.wx, s.wy);
		}
	}
	let Ok(text) = std::fs::read_to_string(npcs_path) else {
		return;
	};
	let Ok(v) = serde_json::from_str::<Value>(&text) else {
		return;
	};
	let Some(obj) = v.as_object() else { return };
	for (k, nv) in obj {
		let Ok(npc_id) = k.parse::<u32>() else { continue };
		let name = nv.get("name").and_then(Value::as_str).unwrap_or("");
		let faction = nv.get("faction").and_then(Value::as_str);
		if name == "Spirit Healer" {
			if let Some(spawns) = spawnz.get(&npc_id) {
				for s in spawns {
					portal_lift_excl.insert(s.c, s.wx, s.wy);
				}
			}
		}
		// Friendly / faction NPCs with <= 4 spawns are stationary quest givers / vendors / trainers / flightmasters.
		if faction.is_some() {
			if let Some(spawns) = spawnz.get(&npc_id) {
				if spawns.len() <= 4 {
					for s in spawns {
						stationary_npc_excl.insert(s.c, s.wx, s.wy);
					}
				}
			}
		}
	}
}

/// Lightweight parser for `TravelData.lua` portals, transports, and inns.
fn load_travel_exclusions(path: &Path, portal_lift_excl: &mut PointIndex2D, stationary_npc_excl: &mut PointIndex2D) {
	let Ok(text) = std::fs::read_to_string(path) else {
		return;
	};
	let mut section = "";
	for line in text.lines() {
		let t = line.trim();
		if t.starts_with("transports = {") {
			section = "transports";
			continue;
		} else if t.starts_with("portals = {") {
			section = "portals";
			continue;
		} else if t.starts_with("inns = {") {
			section = "inns";
			continue;
		} else if t == "}," {
			section = "";
			continue;
		}
		if section == "portals" || section == "transports" {
			// Pattern: `a={"Name",c,wx,wy,...}` and `b={"Name",c,wx,wy,...}`
			for tag in ["a={", "b={"] {
				if let Some(pos) = t.find(tag) {
					let rest = &t[pos + tag.len()..];
					if let Some(end_q) = rest.find("\",") {
						let nums = &rest[end_q + 2..];
						let parts: Vec<&str> = nums.split(',').take(3).collect();
						if parts.len() == 3 {
							if let (Ok(c), Ok(wx), Ok(wy)) = (parts[0].trim().parse::<u16>(), parts[1].trim().parse::<f32>(), parts[2].trim().parse::<f32>()) {
								portal_lift_excl.insert(c, wx, wy);
							}
						}
					}
				}
			}
		} else if section == "inns" {
			// Pattern: `c=0,...,wx=...,wy=...`
			if let (Some(c), Some(wx), Some(wy)) = (extract_lua_num(t, "c=").map(|v| v as u16), extract_lua_num(t, "wx="), extract_lua_num(t, "wy=")) {
				stationary_npc_excl.insert(c, wx as f32, wy as f32);
			}
		}
	}
}

fn load_chokepoint_lifts(path: &Path, portal_lift_excl: &mut PointIndex2D) {
	let Ok(text) = std::fs::read_to_string(path) else {
		return;
	};
	let mut cur_c: Option<u16> = None;
	for line in text.lines() {
		let t = line.trim();
		if let Some(rest) = t.strip_prefix("PolestarNavChokepoints[") {
			if let Some((num, _)) = rest.split_once(']') {
				cur_c = num.trim().parse::<u16>().ok();
			}
			continue;
		}
		if let Some(c) = cur_c {
			if t.contains("kind = \"lift\"") {
				if let (Some(wx), Some(wy)) = (extract_lua_num(t, "wx = "), extract_lua_num(t, "wy = ")) {
					portal_lift_excl.insert(c, wx as f32, wy as f32);
				}
			}
		}
	}
}

fn extract_lua_num(line: &str, key: &str) -> Option<f64> {
	let idx = line.find(key)?;
	let rest = &line[idx + key.len()..];
	let end = rest.find(|ch: char| !(ch.is_ascii_digit() || ch == '.' || ch == '-')).unwrap_or(rest.len());
	rest[..end].parse::<f64>().ok()
}

fn load_dungeon_entrances(path: &Path, frames: &FxHashMap<u32, MapFrame>, era_frames: &FxHashMap<u32, MapFrame>, portal_lift_excl: &mut PointIndex2D) {
	let Ok(text) = std::fs::read_to_string(path) else {
		return;
	};
	let Ok(v) = serde_json::from_str::<Value>(&text) else {
		return;
	};
	let Some(arr) = v.get("dungeons").and_then(Value::as_array) else {
		return;
	};
	for d in arr {
		let Some(ent) = d.get("entrance") else { continue };
		let (Some(map), Some(x), Some(y)) = (ent.get("map").and_then(Value::as_u64), ent.get("x").and_then(Value::as_f64), ent.get("y").and_then(Value::as_f64)) else {
			continue;
		};
		let f_flag = ent.get("f").and_then(Value::as_str).unwrap_or("l");
		let mf = if f_flag == "e" { era_frames.get(&(map as u32)).or_else(|| frames.get(&(map as u32))) } else { frames.get(&(map as u32)).or_else(|| era_frames.get(&(map as u32))) };
		if let Some(mf) = mf {
			let (wx, wy) = mf.to_world(x, y);
			portal_lift_excl.insert(mf.c, wx, wy);
		}
	}
}
