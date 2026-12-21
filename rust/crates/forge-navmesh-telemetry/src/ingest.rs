//! Stage T0: Trust/established filter (`establish_heads` + `verdict.json` + union-find `voters`),
//! deterministic 80/20 voter-stratified split, fast typed schema-2 JSON reader,
//! track segmentation, `TELEPORT_BREAK`, and stale-subzone guard.

use std::fmt;
use std::path::{Path, PathBuf};

use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use serde::de::{Deserializer, IgnoredAny, MapAccess, SeqAccess, Visitor};
use serde::Deserialize;
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::refdata::{MapFrame, RefData};

pub const FLAG_MOUNTED: u8 = 1;
pub const FLAG_SWIMMING: u8 = 2;
pub const FLAG_INDOORS: u8 = 4;
pub const FLAG_FLYING: u8 = 8;
pub const FLAG_FALLING: u8 = 16;
pub const FLAG_DEAD: u8 = 32;
pub const FLAG_TRAIL: u8 = 64;

pub const BUSY_COMBAT: u8 = 1 << 0;
pub const BUSY_REST: u8 = 1 << 1;
pub const BUSY_NPC: u8 = 1 << 2;
pub const BUSY_GATHER: u8 = 1 << 3;
pub const BUSY_AFK: u8 = 1 << 4;

/// Polestar `ESTABLISH` thresholds (`forge-data/src/recordings.rs`).
pub const ESTABLISH_MIN_DAYS: f64 = 3.0;
pub const ESTABLISH_MIN_CHUNKS: f64 = 20.0;
pub const ESTABLISH_MIN_UPLOAD_DAYS: f64 = 3.0;
pub const ESTABLISH_MIN_POS: f64 = 10.0;
pub const ESTABLISH_MIN_KILLS: f64 = 5.0;

pub const CAPITALS: [u32; 6] = [1453, 1454, 1455, 1456, 1457, 1458];
pub const TRACK_MAX_DT: f32 = 12.0;
pub const TELEPORT_SPEED_YD_S: f32 = 26.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum CharClass {
	Unknown = 0,
	Warrior = 1,
	Paladin = 2,
	Hunter = 3,
	Rogue = 4,
	Priest = 5,
	Shaman = 6,
	Mage = 7,
	Warlock = 8,
	Druid = 9,
}

impl CharClass {
	pub fn parse(s: &str) -> Self {
		match s.to_ascii_uppercase().as_str() {
			"WARRIOR" => Self::Warrior,
			"PALADIN" => Self::Paladin,
			"HUNTER" => Self::Hunter,
			"ROGUE" => Self::Rogue,
			"PRIEST" => Self::Priest,
			"SHAMAN" => Self::Shaman,
			"MAGE" => Self::Mage,
			"WARLOCK" => Self::Warlock,
			"DRUID" => Self::Druid,
			_ => Self::Unknown,
		}
	}

	#[inline]
	pub fn bit(self) -> u16 {
		if self == Self::Unknown {
			0
		} else {
			1u16 << (self as u8)
		}
	}

	/// Classes with fall-mitigation spells (Slow Fall, Blink, Ice Block, Levitate, Bubble).
	#[inline]
	pub fn is_mitigated(self) -> bool {
		matches!(self, Self::Mage | Self::Priest | Self::Paladin)
	}

	/// Non-mitigated classes (includes Rogue/Druid for `<= 20 yd` drops).
	#[inline]
	pub fn is_non_mitigated(self) -> bool {
		matches!(self, Self::Warrior | Self::Rogue | Self::Hunter | Self::Warlock | Self::Druid | Self::Shaman)
	}

	/// Strictly zero fall-damage mitigation (required for `> 20 yd` Layer C2 drops).
	#[inline]
	pub fn is_pure_no_fall_mit(self) -> bool {
		matches!(self, Self::Warrior | Self::Hunter | Self::Warlock | Self::Shaman)
	}
}

#[inline]
pub fn is_capital(ui_map_id: u32) -> bool {
	CAPITALS.contains(&ui_map_id)
}

#[inline]
fn valid_cohort(c: &str) -> bool {
	c.len() == 16 && c.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

#[inline]
fn vouched(contributor: &str) -> bool {
	contributor == "local" || contributor.starts_with("sent-")
}

/// Deterministic 80/20 voter holdout split (`sha256(voter_key)[0] % 5 == 0` -> 20% holdout).
pub fn is_holdout_key(canonical_voter: &str) -> bool {
	let hash = Sha256::digest(canonical_voter.as_bytes());
	hash[0].is_multiple_of(5)
}

#[derive(Default)]
pub struct Verdicts {
	pub excluded_contributors: FxHashSet<String>,
	pub person: FxHashMap<String, String>,
	pub excluded_count: usize,
	pub suspect_count: usize,
}

pub fn read_verdicts(path: &Path) -> Verdicts {
	let mut out = Verdicts::default();
	let Ok(text) = std::fs::read_to_string(path) else {
		return out;
	};
	let Ok(v) = serde_json::from_str::<Value>(&text) else {
		return out;
	};
	if let Some(obj) = v.get("contributors").and_then(Value::as_object) {
		for (c, x) in obj {
			match x.get("status").and_then(Value::as_str) {
				Some("exclude") => {
					out.excluded_count += 1;
					out.excluded_contributors.insert(c.clone());
				}
				Some("suspect") => {
					out.suspect_count += 1;
					out.excluded_contributors.insert(c.clone());
				}
				_ => {}
			}
			if let Some(p) = x.get("person").and_then(Value::as_str).filter(|s| !s.is_empty()) {
				out.person.insert(c.clone(), p.to_string());
			}
		}
	}
	out
}

/// One canonical voter's group of session files (contains ZERO raw identity strings!).
pub struct VoterGroup {
	pub voter_id: u32,
	pub established: bool,
	pub holdout: bool,
	pub files: Vec<PathBuf>,
}

#[derive(Default, Debug, Clone)]
pub struct ArchiveScanStats {
	pub files_total: usize,
	pub valid_sessions: usize,
	pub unreadable_sessions: usize,
	pub excluded_sessions: usize,
	pub total_voters: usize,
	pub established_voters: usize,
	pub train_established_voters: usize,
	pub holdout_established_voters: usize,
	pub established_sessions: usize,
	pub train_established_sessions: usize,
	pub holdout_established_sessions: usize,
	pub max_build: u32,
}

/// Zero-alloc Pass 0 header scanner (counts `pos`/`kill` without building a JSON DOM).
struct Pass0Header {
	contributor: String,
	cohort: Option<String>,
	received: Option<f64>,
	since: Option<f64>,
	chunks: Option<f64>,
	upload_days: Option<f64>,
	build: u32,
	has_events: bool,
	has_bad_verdict: bool,
	pos_count: f64,
	kill_count: f64,
}

struct EventsCountResult {
	pos: f64,
	kills: f64,
}

impl<'de> Deserialize<'de> for EventsCountResult {
	fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
		struct SeqVis;
		impl<'de> Visitor<'de> for SeqVis {
			type Value = EventsCountResult;
			fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
				f.write_str("events array")
			}
			fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Self::Value, A::Error> {
				let mut pos = 0.0f64;
				let mut kills = 0.0f64;
				struct OneEv {
					is_pos: bool,
					is_kill: bool,
				}
				impl<'de> Deserialize<'de> for OneEv {
					fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
						struct MapVis;
						impl<'de> Visitor<'de> for MapVis {
							type Value = OneEv;
							fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
								f.write_str("event object")
							}
							fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Self::Value, M::Error> {
								let mut is_pos = false;
								let mut is_kill = false;
								while let Some(k) = map.next_key::<&str>()? {
									if k == "e" {
										let v: &str = map.next_value()?;
										if v == "pos" {
											is_pos = true;
										} else if v == "kill" {
											is_kill = true;
										}
									} else {
										let _: IgnoredAny = map.next_value()?;
									}
								}
								Ok(OneEv { is_pos, is_kill })
							}
						}
						deserializer.deserialize_map(MapVis)
					}
				}
				while let Some(ev) = seq.next_element::<OneEv>()? {
					if ev.is_pos {
						pos += 1.0;
					} else if ev.is_kill {
						kills += 1.0;
					}
				}
				Ok(EventsCountResult { pos, kills })
			}
		}
		deserializer.deserialize_seq(SeqVis)
	}
}

fn scan_header_only(bytes: &[u8]) -> Option<Pass0Header> {
	#[derive(Deserialize)]
	struct RawHead {
		schema: Option<u32>,
		contributor: Option<String>,
		cohort: Option<String>,
		received: Option<f64>,
		#[serde(rename = "contributorSince")]
		since: Option<f64>,
		#[serde(rename = "contributorChunks")]
		chunks: Option<f64>,
		#[serde(rename = "uploadDays")]
		upload_days: Option<f64>,
		build: Option<u32>,
		verdicts: Option<Value>,
		events: Option<EventsCountResult>,
	}
	let rh: RawHead = serde_json::from_slice(bytes).ok()?;
	let schema = rh.schema?;
	if schema != 1 && schema != 2 {
		return None;
	}
	let evs = rh.events?;
	let mut has_bad_verdict = false;
	if let Some(v) = &rh.verdicts {
		if let Some(arr) = v.as_array() {
			for item in arr {
				if let Some(s) = item.as_str() {
					if s.contains("exclude") || s.contains("suspect") || s.contains("tamper") {
						has_bad_verdict = true;
					}
				}
			}
		} else if let Some(s) = v.as_str() {
			if s.contains("exclude") || s.contains("suspect") || s.contains("tamper") {
				has_bad_verdict = true;
			}
		}
	}
	let contributor = rh.contributor.filter(|s| !s.is_empty()).unwrap_or_else(|| "local".to_string());
	let cohort = rh.cohort.filter(|c| valid_cohort(c));
	Some(Pass0Header {
		contributor,
		cohort,
		received: rh.received.filter(|x| x.is_finite() && *x > 0.0),
		since: rh.since.filter(|x| x.is_finite() && *x > 0.0),
		chunks: rh.chunks.filter(|x| x.is_finite() && *x > 0.0),
		upload_days: rh.upload_days.filter(|x| x.is_finite() && *x > 0.0),
		build: rh.build.unwrap_or(0),
		has_events: true,
		has_bad_verdict,
		pos_count: evs.pos,
		kill_count: evs.kills,
	})
}

/// Pass 0: Scan all session files in `archive_dir`, apply `verdicts`, compute exact `establish_heads`
/// and canonical union-find `voters`, and return privacy-stripped `VoterGroup`s.
pub fn scan_archive(archive_dir: &Path, verdicts_path: Option<&Path>, max_sessions: Option<usize>) -> Result<(Vec<VoterGroup>, ArchiveScanStats), String> {
	let mut files: Vec<PathBuf> = std::fs::read_dir(archive_dir)
		.map_err(|e| format!("read_dir {}: {e}", archive_dir.display()))?
		.flatten()
		.filter_map(|e| {
			let name = e.file_name();
			let s = name.to_string_lossy();
			if s.ends_with(".json") && !s.starts_with('.') && s != "config.json" {
				Some(e.path())
			} else {
				None
			}
		})
		.collect();
	files.sort();
	if let Some(lim) = max_sessions {
		files.truncate(lim);
	}

	let verdicts = verdicts_path.map(read_verdicts).unwrap_or_default();

	// Check optional config.json exclusions.
	let mut cfg_exclude: FxHashSet<String> = FxHashSet::default();
	let mut cfg_min_build: Option<u32> = None;
	if let Ok(text) = std::fs::read_to_string(archive_dir.join("config.json")) {
		if let Ok(v) = serde_json::from_str::<Value>(&text) {
			if let Some(arr) = v.get("exclude").and_then(Value::as_array) {
				for x in arr {
					if let Some(s) = x.as_str() {
						cfg_exclude.insert(s.to_string());
					}
				}
			}
			cfg_min_build = v.get("minBuild").and_then(Value::as_u64).map(|b| b as u32);
		}
	}

	let mut stats = ArchiveScanStats { files_total: files.len(), ..Default::default() };

	let scanned: Vec<Option<(PathBuf, Pass0Header)>> = files
		.par_iter()
		.map(|p| {
			let bytes = std::fs::read(p).ok()?;
			let h = scan_header_only(&bytes)?;
			Some((p.clone(), h))
		})
		.collect();

	let mut valid: Vec<(PathBuf, Pass0Header)> = Vec::with_capacity(scanned.len());
	for item in scanned {
		match item {
			None => stats.unreadable_sessions += 1,
			Some((p, h)) => {
				if !h.has_events {
					stats.unreadable_sessions += 1;
					continue;
				}
				if h.has_bad_verdict || verdicts.excluded_contributors.contains(&h.contributor) || cfg_exclude.contains(&h.contributor) || cfg_min_build.is_some_and(|mb| h.build < mb) {
					stats.excluded_sessions += 1;
					continue;
				}
				stats.max_build = stats.max_build.max(h.build);
				stats.valid_sessions += 1;
				valid.push((p, h));
			}
		}
	}

	// 1. Resolve each contributor's cohort to its most recently received valid cohort.
	let mut best_cohort: FxHashMap<String, (f64, String)> = FxHashMap::default();
	for (_, h) in &valid {
		if let Some(c) = &h.cohort {
			let at = h.received.unwrap_or(f64::NEG_INFINITY);
			let e = best_cohort.entry(h.contributor.clone()).or_insert_with(|| (f64::NEG_INFINITY, c.clone()));
			if at >= e.0 {
				*e = (at, c.clone());
			}
		}
	}
	for (_, h) in &mut valid {
		if let Some((_, c)) = best_cohort.get(&h.contributor) {
			h.cohort = Some(c.clone());
		}
	}

	// 2. Per-contributor play stats for `establish_heads`.
	struct Play {
		since: f64,
		newest: f64,
		chunks: f64,
		upload_days: f64,
		pos: f64,
		kills: f64,
	}
	let mut play_by: FxHashMap<&str, Play> = FxHashMap::default();
	for (_, h) in &valid {
		let p = play_by.entry(&h.contributor).or_insert(Play { since: f64::INFINITY, newest: f64::NEG_INFINITY, chunks: 0.0, upload_days: 0.0, pos: 0.0, kills: 0.0 });
		if let Some(x) = h.since {
			p.since = p.since.min(x);
		}
		if let Some(x) = h.received {
			p.newest = p.newest.max(x);
		}
		if let Some(x) = h.chunks {
			p.chunks = p.chunks.max(x);
		}
		if let Some(x) = h.upload_days {
			p.upload_days = p.upload_days.max(x);
		}
		p.pos += h.pos_count;
		p.kills += h.kill_count;
	}

	let contrib_established = |c: &str| -> bool {
		vouched(c)
			|| (!c.starts_with("anon-")
				&& play_by.get(c).is_some_and(|p| {
					p.newest - p.since >= ESTABLISH_MIN_DAYS * 86400.0
						&& p.chunks >= ESTABLISH_MIN_CHUNKS
						&& p.upload_days >= ESTABLISH_MIN_UPLOAD_DAYS
						&& p.pos >= ESTABLISH_MIN_POS
						&& p.kills >= ESTABLISH_MIN_KILLS
				}))
	};

	// 3. Union-find canonical voters (merging `cohort:<id>` / `contributor` with `verdicts.person`).
	let mut name_to_id: FxHashMap<String, usize> = FxHashMap::default();
	let mut id_to_name: Vec<String> = Vec::new();
	let mut parent: Vec<usize> = Vec::new();
	fn get_id(name_to_id: &mut FxHashMap<String, usize>, id_to_name: &mut Vec<String>, parent: &mut Vec<usize>, s: String) -> usize {
		if let Some(&id) = name_to_id.get(&s) {
			return id;
		}
		let id = parent.len();
		parent.push(id);
		id_to_name.push(s.clone());
		name_to_id.insert(s, id);
		id
	}
	fn uf_find(p: &mut [usize], mut i: usize) -> usize {
		while p[i] != i {
			p[i] = p[p[i]];
			i = p[i];
		}
		i
	}

	let mut sess_base: Vec<usize> = Vec::with_capacity(valid.len());
	for (_, h) in &valid {
		let base_key = match &h.cohort {
			Some(c) => format!("cohort:{c}"),
			None => h.contributor.clone(),
		};
		let a = get_id(&mut name_to_id, &mut id_to_name, &mut parent, base_key);
		if let Some(person) = verdicts.person.get(&h.contributor) {
			let b = get_id(&mut name_to_id, &mut id_to_name, &mut parent, format!("person\0{person}"));
			let (ra, rb) = (uf_find(&mut parent, a), uf_find(&mut parent, b));
			if ra != rb {
				parent[ra.max(rb)] = ra.min(rb);
			}
		}
		sess_base.push(a);
	}

	// Group sessions by union-find root, compute canonical voter key (lexicographically smallest
	// member name so `is_holdout` is 100% deterministic!), and propagate `established`.
	let mut root_min_name: FxHashMap<usize, String> = FxHashMap::default();
	let mut root_est: FxHashMap<usize, bool> = FxHashMap::default();
	let mut root_files: FxHashMap<usize, Vec<PathBuf>> = FxHashMap::default();

	for (idx, (path, h)) in valid.iter().enumerate() {
		let r = uf_find(&mut parent, sess_base[idx]);
		let name = &id_to_name[sess_base[idx]];
		root_min_name
			.entry(r)
			.and_modify(|cur| {
				if name < cur {
					*cur = name.clone();
				}
			})
			.or_insert_with(|| name.clone());
		let ok = contrib_established(&h.contributor);
		*root_est.entry(r).or_insert(false) |= ok;
		root_files.entry(r).or_default().push(path.clone());
	}

	let mut groups_tmp: Vec<(String, bool, Vec<PathBuf>)> = root_files
		.into_iter()
		.map(|(r, fs)| {
			let cname = root_min_name.remove(&r).unwrap_or_default();
			let est = root_est.get(&r).copied().unwrap_or(false);
			(cname, est, fs)
		})
		.collect();
	groups_tmp.sort_by(|a, b| a.0.cmp(&b.0));

	let mut groups: Vec<VoterGroup> = Vec::with_capacity(groups_tmp.len());
	for (vi, (cname, est, fs)) in groups_tmp.into_iter().enumerate() {
		let holdout = is_holdout_key(&cname);
		if est {
			stats.established_voters += 1;
			stats.established_sessions += fs.len();
			if holdout {
				stats.holdout_established_voters += 1;
				stats.holdout_established_sessions += fs.len();
			} else {
				stats.train_established_voters += 1;
				stats.train_established_sessions += fs.len();
			}
		}
		groups.push(VoterGroup { voter_id: vi as u32, established: est, holdout, files: fs });
	}
	stats.total_voters = groups.len();
	Ok((groups, stats))
}

// =========================================================================
// Fast Typed Full Session Deserializer + Stage T0 Track Segmentation
// =========================================================================

#[derive(Deserialize)]
struct RawMapFrame {
	c: Option<u16>,
	left: Option<f64>,
	right: Option<f64>,
	top: Option<f64>,
	bottom: Option<f64>,
}

#[derive(Deserialize, Default)]
struct RawChar {
	class: Option<String>,
	level: Option<f64>,
}

#[derive(Deserialize)]
struct RawEvent {
	e: Option<String>,
	t: Option<f64>,
	map: Option<u32>,
	x: Option<f64>,
	y: Option<f64>,
	z: Option<f64>,
	flags: Option<u64>,
	speed: Option<f64>,
	on: Option<bool>,
	subzone: Option<String>,
	npc: Option<u32>,
	killer: Option<u32>,
	#[serde(rename = "killerLvl")]
	killer_lvl: Option<i32>,
	lvl: Option<f64>,
	#[serde(rename = "npcLvl")]
	npc_lvl: Option<i32>,
	cls: Option<String>,
	text: Option<String>,
}

#[derive(Deserialize)]
struct RawSessionFull {
	schema: Option<u32>,
	build: Option<u32>,
	locale: Option<String>,
	ruleset: Option<String>,
	#[serde(rename = "char")]
	ch: Option<RawChar>,
	maps: Option<FxHashMap<String, RawMapFrame>>,
	events: Option<Vec<RawEvent>>,
}

#[derive(Clone, Copy, Debug)]
pub struct TrackTick {
	pub t: f32,
	pub wx: f32,
	pub wy: f32,
	pub real_z: Option<f32>,
	pub ui_map_id: u32,
	pub flags: u8,
	pub speed: Option<f32>,
	pub level: u8,
	/// Range into `ParsedSession.wmo_id_pool` (0..0 if none / stale subzone).
	pub wmo_start: u32,
	pub wmo_len: u16,
	/// `±2 s` stationary NPC `spawnz.json` Z anchor.
	pub npc_anchor_z: Option<f32>,
	pub npc_anchor_id: Option<u32>,
	/// Bitmask (`BUSY_*`) excluding bounce detection near combat/rest/NPC/gather/AFK.
	pub busy_mask: u8,
	pub in_combat: bool,
	pub dist_from_step: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct NpcWindowObs {
	pub tick_idx: u32,
	pub npc_id: u32,
	pub wx: f32,
	pub wy: f32,
	pub ui_map_id: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct DeathEvent {
	pub t: f32,
	pub c: u16,
	pub ui_map_id: u32,
	pub wx: f32,
	pub wy: f32,
	pub in_combat: bool,
	pub killer: Option<u32>,
	pub killer_lvl: Option<i32>,
	pub killer_elite: bool,
	pub player_lvl: u8,
	pub after_falling_10s: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct CombatBout {
	pub t_start: f32,
	pub t_end: f32,
	pub c: u16,
	pub ui_map_id: u32,
	pub wx: f32,
	pub wy: f32,
	pub player_lvl: u8,
	pub mounted_start: bool,
	pub had_kill: bool,
	pub had_progress: bool,
	pub had_quest_window_30s: bool,
	pub dist_from_step: f32,
	pub in_capital: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct EliteSighting {
	pub c: u16,
	pub wx: f32,
	pub wy: f32,
	pub level: u8,
}

pub struct Track {
	pub c: u16,
	pub ticks: Vec<TrackTick>,
	pub npc_windows: Vec<NpcWindowObs>,
	pub rest_times: Vec<f32>,
	pub terminal_death: Option<DeathEvent>,
	pub ended_by_teleport: bool,
}

pub struct ParsedSession {
	pub build: u32,
	pub class: CharClass,
	pub hardcore: bool,
	pub has_real_z: bool,
	pub tracks: Vec<Track>,
	pub wmo_id_pool: Vec<u16>,
	pub deaths: Vec<DeathEvent>,
	pub combat_bouts: Vec<CombatBout>,
	pub elite_sightings: Vec<EliteSighting>,
	pub total_pos_ticks: u64,
	pub dead_ticks_stripped: u64,
	pub teleport_breaks: u64,
}

fn is_npc_interaction_kind(k: &str) -> bool {
	matches!(k, "unitx" | "offer" | "accept" | "turnin" | "vendor" | "trainer" | "gossip" | "bind" | "fp" | "detail")
}

fn is_quest_window_kind(k: &str) -> bool {
	matches!(k, "progress" | "complete" | "accept" | "turnin")
}

fn is_elite_cls(cls: Option<&str>) -> bool {
	matches!(cls, Some("elite" | "rareelite" | "worldboss"))
}

/// Parse one schema-2 session JSON file and run Stage T0 track segmentation.
pub fn parse_and_segment_session(path: &Path, refdata: &RefData) -> Option<ParsedSession> {
	let bytes = std::fs::read(path).ok()?;
	parse_and_segment_bytes(&bytes, refdata)
}

pub fn parse_and_segment_bytes(bytes: &[u8], refdata: &RefData) -> Option<ParsedSession> {
	let raw: RawSessionFull = serde_json::from_slice(bytes).ok()?;
	let schema = raw.schema?;
	if schema != 1 && schema != 2 {
		return None;
	}
	let events = raw.events?;

	let build = raw.build.unwrap_or(0);
	let locale = raw.locale.unwrap_or_else(|| "enUS".to_string());
	let hardcore = raw.ruleset.as_deref().is_some_and(|r| r.contains('h'));
	let ch = raw.ch.unwrap_or_default();
	let class = ch.class.as_deref().map(CharClass::parse).unwrap_or(CharClass::Unknown);
	let mut cur_lvl: u8 = ch.level.filter(|x| x.is_finite() && *x >= 1.0 && *x <= 60.0).map_or(1, |x| x as u8);

	// Build session-specific map frame lookup (overrides fallback `map-frames.json`).
	let mut sess_frames: FxHashMap<u32, MapFrame> = FxHashMap::default();
	if let Some(m) = raw.maps {
		for (k, fv) in m {
			let Ok(mid) = k.parse::<u32>() else { continue };
			let (Some(c), Some(l), Some(r), Some(t), Some(b)) = (fv.c, fv.left, fv.right, fv.top, fv.bottom) else {
				continue;
			};
			if l.is_finite() && r.is_finite() && t.is_finite() && b.is_finite() && l != r && t != b {
				sess_frames.insert(mid, MapFrame { c, left: l, right: r, top: t, bottom: b });
			}
		}
	}

	let to_world = |map_id: u32, x: f64, y: f64| -> Option<(u16, f32, f32)> {
		if !x.is_finite() || !y.is_finite() {
			return None;
		}
		let mf = sess_frames.get(&map_id).or_else(|| refdata.frames.get(&map_id))?;
		if mf.c != 0 && mf.c != 1 && mf.c != 2991 {
			return None;
		}
		let (wx, wy) = mf.to_world(x, y);
		Some((mf.c, wx, wy))
	};

	// Quick pre-scan over events for:
	//  - `height: real` mark
	//  - NPC elite status (`unit`/`kill`/`rare`)
	//  - NPC interaction anchor timestamps (`±2 s` lookup)
	//  - `rest`, `gather`/`open`/`drop`/`loot`, `quest_window` timestamps
	let mut has_real_z = false;
	let mut elite_npcs: FxHashSet<u32> = FxHashSet::default();
	let mut npc_anchors: Vec<(f32, u16, u32, f32, f32, u32)> = Vec::new(); // (t, c, npc, wx, wy, map)
	let mut rest_ts: Vec<f32> = Vec::new();
	let mut gather_ts: Vec<f32> = Vec::new();
	let mut quest_win_ts: Vec<f32> = Vec::new();
	let mut npc_busy_ts: Vec<f32> = Vec::new();
	let mut combat_intervals: Vec<(f32, f32)> = Vec::new();
	let mut elite_sightings: Vec<EliteSighting> = Vec::new();

	{
		let mut tmp_in_combat = false;
		let mut tmp_c_start = 0.0f32;
		for ev in &events {
			let Some(ek) = ev.e.as_deref() else { continue };
			let t = ev.t.filter(|x| x.is_finite()).unwrap_or(0.0) as f32;
			match ek {
				"mark" => {
					if let Some(txt) = ev.text.as_deref() {
						if txt.trim() == "height: real" {
							has_real_z = true;
						}
					}
				}
				"unit" | "rare" | "kill" => {
					if is_elite_cls(ev.cls.as_deref()) {
						if let Some(npc) = ev.npc {
							elite_npcs.insert(npc);
						}
						if let (Some(m), Some(x), Some(y)) = (ev.map, ev.x, ev.y) {
							if let Some((c, wx, wy)) = to_world(m, x, y) {
								if let Some(lv) = ev.npc_lvl.filter(|&l| l > 0 && l <= 65) {
									elite_sightings.push(EliteSighting { c, wx, wy, level: lv as u8 });
								}
							}
						}
					}
				}
				"rest" => rest_ts.push(t),
				"gather" | "open" | "drop" | "loot" => gather_ts.push(t),
				"combat" => {
					if ev.on == Some(true) {
						tmp_in_combat = true;
						tmp_c_start = t;
					} else if tmp_in_combat {
						combat_intervals.push((tmp_c_start, t));
						tmp_in_combat = false;
					}
				}
				_ => {}
			}
			if is_quest_window_kind(ek) {
				quest_win_ts.push(t);
			}
			if is_npc_interaction_kind(ek) {
				npc_busy_ts.push(t);
				if let (Some(npc), Some(m), Some(x), Some(y)) = (ev.npc, ev.map, ev.x, ev.y) {
					if let Some((c, wx, wy)) = to_world(m, x, y) {
						npc_anchors.push((t, c, npc, wx, wy, m));
					}
				}
			}
		}
		if tmp_in_combat {
			combat_intervals.push((tmp_c_start, tmp_c_start + 30.0));
		}
	}

	let mut parsed = ParsedSession {
		build,
		class,
		hardcore,
		has_real_z,
		tracks: Vec::new(),
		wmo_id_pool: Vec::new(),
		deaths: Vec::new(),
		combat_bouts: Vec::new(),
		elite_sightings,
		total_pos_ticks: 0,
		dead_ticks_stripped: 0,
		teleport_breaks: 0,
	};

	// Stale-subzone hygiene: `(last_zone_map, wmo_range_in_pool)`!
	let mut active_subzone_map: u32 = 0;
	let mut active_wmo_start: u32 = 0;
	let mut active_wmo_len: u16 = 0;
	let mut wmo_cache: FxHashMap<String, (u32, u16)> = FxHashMap::default();

	let mut in_ride = false;
	let mut in_taxi = false;
	let mut in_combat = false;
	let mut in_afk = false;
	let mut combat_start_t = 0.0f32;
	let mut combat_pos: Option<(u16, u32, f32, f32)> = None;
	let mut combat_mounted = false;
	let mut combat_had_kill = false;
	let mut combat_had_progress = false;
	let mut combat_step_dist = f32::INFINITY;

	let mut last_pos_mounted = false;
	let mut last_pos_any: Option<(f32, u16, u32, f32, f32)> = None;
	let mut last_falling_t = -1e9f32;
	let mut last_step_pos: Option<(u16, f32, f32)> = None;

	let mut cur_track: Option<Track> = None;

	let flush_track = |cur: &mut Option<Track>, tracks: &mut Vec<Track>, death: Option<DeathEvent>, teleport: bool| {
		if let Some(mut tr) = cur.take() {
			tr.terminal_death = death;
			tr.ended_by_teleport = teleport;
			if !tr.ticks.is_empty() {
				// Collect rest events occurring during or within 15 s after the track.
				let t0 = tr.ticks[0].t;
				let t1 = tr.ticks.last().unwrap().t + 15.0;
				let i0 = rest_ts.partition_point(|&rt| rt < t0);
				for &rt in &rest_ts[i0..] {
					if rt > t1 {
						break;
					}
					tr.rest_times.push(rt);
				}
				tracks.push(tr);
			}
		}
	};

	// Helper closures for binary-searching sorted timestamp vectors (`±window`).
	let any_near = |ts: &[f32], t: f32, win: f32| -> bool {
		let i = ts.partition_point(|&x| x < t - win);
		ts.get(i).is_some_and(|&x| x <= t + win)
	};
	let in_or_near_combat = |t: f32, win: f32| -> bool {
		let i = combat_intervals.partition_point(|&(_, e)| e < t - win);
		combat_intervals.get(i).is_some_and(|&(s, _)| s <= t + win)
	};

	let mut npc_anchor_cursor = 0usize;

	for ev in &events {
		let Some(ek) = ev.e.as_deref() else { continue };
		let t = ev.t.filter(|x| x.is_finite()).unwrap_or(0.0) as f32;

		match ek {
			"level" | "session" => {
				if let Some(lv) = ev.lvl.filter(|x| x.is_finite() && *x >= 1.0 && *x <= 60.0) {
					cur_lvl = lv as u8;
				}
			}
			"afk" => {
				in_afk = ev.on.unwrap_or(false);
			}
			"zone" => {
				let m = ev.map.or_else(|| last_pos_any.map(|p| p.2)).unwrap_or(0);
				if let Some(sz) = ev.subzone.as_deref().filter(|s| !s.is_empty()) {
					let (st, ln) = if let Some(&cached) = wmo_cache.get(sz) {
						cached
					} else {
						let range = if let Some(ids) = refdata.lookup_wmo_areas(&locale, sz) {
							let start = parsed.wmo_id_pool.len() as u32;
							parsed.wmo_id_pool.extend_from_slice(ids);
							(start, ids.len().min(u16::MAX as usize) as u16)
						} else {
							(0, 0)
						};
						wmo_cache.insert(sz.to_string(), range);
						range
					};
					active_subzone_map = m;
					active_wmo_start = st;
					active_wmo_len = ln;
				} else if m != 0 && m != active_subzone_map {
					active_subzone_map = 0;
					active_wmo_len = 0;
				}
			}
			"where" => {
				let m = last_pos_any.map(|p| p.2).unwrap_or(active_subzone_map);
				if let Some(sz) = ev.subzone.as_deref().filter(|s| !s.is_empty()) {
					let (st, ln) = if let Some(&cached) = wmo_cache.get(sz) {
						cached
					} else {
						let range = if let Some(ids) = refdata.lookup_wmo_areas(&locale, sz) {
							let start = parsed.wmo_id_pool.len() as u32;
							parsed.wmo_id_pool.extend_from_slice(ids);
							(start, ids.len().min(u16::MAX as usize) as u16)
						} else {
							(0, 0)
						};
						wmo_cache.insert(sz.to_string(), range);
						range
					};
					active_subzone_map = m;
					active_wmo_start = st;
					active_wmo_len = ln;
				}
			}
			"step" => {
				if let (Some(m), Some(x), Some(y)) = (ev.map, ev.x, ev.y) {
					if let Some((c, wx, wy)) = to_world(m, x, y) {
						last_step_pos = Some((c, wx, wy));
					}
				}
			}
			"kill" => {
				if in_combat {
					combat_had_kill = true;
				}
			}
			"progress" => {
				if in_combat {
					combat_had_progress = true;
				}
			}
			"combat" => {
				if ev.on == Some(true) {
					in_combat = true;
					combat_start_t = t;
					combat_mounted = last_pos_mounted;
					combat_had_kill = false;
					combat_had_progress = false;
					combat_pos =
						ev.map.and_then(|m| to_world(m, ev.x?, ev.y?).map(|(c, wx, wy)| (c, m, wx, wy))).or_else(|| last_pos_any.filter(|p| (t - p.0).abs() <= 5.0).map(|p| (p.1, p.2, p.3, p.4)));
					combat_step_dist = match (combat_pos, last_step_pos) {
						(Some((c, _, wx, wy)), Some((sc, sx, sy))) if c == sc => (wx - sx).hypot(wy - sy),
						_ => f32::INFINITY,
					};
				} else {
					if in_combat {
						let dur = t - combat_start_t;
						if (0.0..=600.0).contains(&dur) {
							if let Some((c, m, wx, wy)) = combat_pos {
								parsed.combat_bouts.push(CombatBout {
									t_start: combat_start_t,
									t_end: t,
									c,
									ui_map_id: m,
									wx,
									wy,
									player_lvl: cur_lvl,
									mounted_start: combat_mounted,
									had_kill: combat_had_kill,
									had_progress: combat_had_progress,
									had_quest_window_30s: any_near(&quest_win_ts, t, 30.0) || any_near(&quest_win_ts, combat_start_t, 30.0),
									dist_from_step: combat_step_dist,
									in_capital: is_capital(m),
								});
							}
						}
					}
					in_combat = false;
				}
			}
			"ride" => {
				let on = ev.on.unwrap_or(true);
				in_ride = on;
				flush_track(&mut cur_track, &mut parsed.tracks, None, false);
			}
			"taxi" => {
				in_taxi = true;
				flush_track(&mut cur_track, &mut parsed.tracks, None, false);
			}
			"land" => {
				in_taxi = false;
				flush_track(&mut cur_track, &mut parsed.tracks, None, false);
			}
			"enter" | "imap" | "revive" => {
				in_ride = false;
				in_taxi = false;
				flush_track(&mut cur_track, &mut parsed.tracks, None, false);
			}
			"death" => {
				let pos_opt =
					ev.map.and_then(|m| to_world(m, ev.x?, ev.y?).map(|(c, wx, wy)| (c, m, wx, wy))).or_else(|| last_pos_any.filter(|p| (t - p.0).abs() <= 5.0).map(|p| (p.1, p.2, p.3, p.4)));
				let death_opt = pos_opt.map(|(c, m, wx, wy)| {
					let killer = ev.killer;
					let killer_lvl = ev.killer_lvl;
					let killer_elite = killer.is_some_and(|k| elite_npcs.contains(&k)) || killer_lvl == Some(-1) || killer_lvl.is_some_and(|kl| kl >= cur_lvl as i32 + 3);
					DeathEvent { t, c, ui_map_id: m, wx, wy, in_combat, killer, killer_lvl, killer_elite, player_lvl: cur_lvl, after_falling_10s: (t - last_falling_t) <= 10.0 }
				});
				if let Some(d) = death_opt {
					parsed.deaths.push(d);
				}
				flush_track(&mut cur_track, &mut parsed.tracks, death_opt, false);
				in_combat = false;
			}
			"pos" => {
				parsed.total_pos_ticks += 1;
				let flags = ev.flags.unwrap_or(0) as u8;
				last_pos_mounted = (flags & FLAG_MOUNTED) != 0;

				// Strip dead/ghost and flying ticks immediately (Stage T0 hard rule!).
				if (flags & (FLAG_DEAD | FLAG_FLYING)) != 0 {
					if (flags & FLAG_DEAD) != 0 {
						parsed.dead_ticks_stripped += 1;
					}
					flush_track(&mut cur_track, &mut parsed.tracks, None, false);
					continue;
				}
				if in_ride || in_taxi {
					continue;
				}
				let (Some(m), Some(x), Some(y)) = (ev.map, ev.x, ev.y) else {
					flush_track(&mut cur_track, &mut parsed.tracks, None, false);
					continue;
				};
				let Some((c, wx, wy)) = to_world(m, x, y) else {
					flush_track(&mut cur_track, &mut parsed.tracks, None, false);
					continue;
				};

				if (flags & FLAG_FALLING) != 0 {
					last_falling_t = t;
				}
				last_pos_any = Some((t, c, m, wx, wy));

				// Stale-subzone guard: ONLY keep active subzone when `pos.map == active_subzone_map`!
				let (wmo_start, wmo_len) = if m == active_subzone_map && active_wmo_len > 0 {
					(active_wmo_start, active_wmo_len)
				} else {
					if m != active_subzone_map {
						active_subzone_map = 0;
						active_wmo_len = 0;
					}
					(0, 0)
				};

				// Check track break conditions against previous tick in `cur_track`.
				let mut teleport_break = false;
				if let Some(tr) = &cur_track {
					if let Some(prev) = tr.ticks.last() {
						let dt = t - prev.t;
						let dist_xy = (wx - prev.wx).hypot(wy - prev.wy);
						if tr.c != c || dt < 0.0 || dt > TRACK_MAX_DT {
							flush_track(&mut cur_track, &mut parsed.tracks, None, false);
						} else if (dt >= 1.0 && dist_xy / dt > TELEPORT_SPEED_YD_S) || (dt < 1.0 && dist_xy > TELEPORT_SPEED_YD_S) {
							parsed.teleport_breaks += 1;
							teleport_break = true;
							flush_track(&mut cur_track, &mut parsed.tracks, None, true);
						}
					}
				}
				let _ = teleport_break;

				// Attach `±2.0 s` direct NPC interaction `spawnz.json` anchor (within `<= 10 yd` XY).
				while npc_anchor_cursor < npc_anchors.len() && npc_anchors[npc_anchor_cursor].0 < t - 2.0 {
					npc_anchor_cursor += 1;
				}
				let mut npc_anchor_z: Option<f32> = None;
				let mut npc_anchor_id: Option<u32> = None;
				let mut best_anchor_d2 = 100.0f32; // 10^2
				let mut idx = npc_anchor_cursor;
				while idx < npc_anchors.len() && npc_anchors[idx].0 <= t + 2.0 {
					let (_, ac, anpc, awx, awy, _) = npc_anchors[idx];
					if ac == c {
						let d2 = (awx - wx).powi(2) + (awy - wy).powi(2);
						if d2 <= best_anchor_d2 {
							if let Some(az) = refdata.npc_anchor_z(anpc, c, awx, awy) {
								best_anchor_d2 = d2;
								npc_anchor_z = Some(az);
								npc_anchor_id = Some(anpc);
							}
						}
					}
					idx += 1;
				}

				let mut busy_mask = 0u8;
				if in_combat || in_or_near_combat(t, 10.0) {
					busy_mask |= BUSY_COMBAT;
				}
				if any_near(&rest_ts, t, 10.0) {
					busy_mask |= BUSY_REST;
				}
				if any_near(&npc_busy_ts, t, 10.0) {
					busy_mask |= BUSY_NPC;
				}
				if any_near(&gather_ts, t, 10.0) {
					busy_mask |= BUSY_GATHER;
				}
				if in_afk {
					busy_mask |= BUSY_AFK;
				}

				let dist_from_step = match last_step_pos {
					Some((sc, sx, sy)) if sc == c => (wx - sx).hypot(wy - sy),
					_ => f32::INFINITY,
				};

				let real_z = if has_real_z { ev.z.filter(|z| z.is_finite() && *z != 0.0).map(|z| z as f32) } else { None };

				let tr = cur_track.get_or_insert_with(|| Track { c, ticks: Vec::with_capacity(64), npc_windows: Vec::new(), rest_times: Vec::new(), terminal_death: None, ended_by_teleport: false });
				tr.ticks.push(TrackTick {
					t,
					wx,
					wy,
					real_z,
					ui_map_id: m,
					flags,
					speed: ev.speed.filter(|s| s.is_finite()).map(|s| s as f32),
					level: cur_lvl,
					wmo_start,
					wmo_len,
					npc_anchor_z,
					npc_anchor_id,
					busy_mask,
					in_combat,
					dist_from_step,
				});
			}
			_ => {
				// Attach direct NPC interaction events to the current track's latest tick (within 2.5 s)
				// for Layer E `npc-floors-3d.json` and blind held-out evaluation!
				if is_npc_interaction_kind(ek) {
					if let (Some(npc), Some(m), Some(x), Some(y)) = (ev.npc, ev.map, ev.x, ev.y) {
						if let Some((c, wx, wy)) = to_world(m, x, y) {
							if let Some(tr) = &mut cur_track {
								if tr.c == c {
									if let Some(last_t) = tr.ticks.last() {
										if (t - last_t.t).abs() <= 2.5 && (wx - last_t.wx).hypot(wy - last_t.wy) <= 12.0 {
											let tick_idx = (tr.ticks.len() - 1) as u32;
											tr.npc_windows.push(NpcWindowObs { tick_idx, npc_id: npc, wx, wy, ui_map_id: m });
										}
									}
								}
							}
						}
					}
				}
			}
		}
	}

	flush_track(&mut cur_track, &mut parsed.tracks, None, false);
	Some(parsed)
}
