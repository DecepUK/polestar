//! Use the same faction-specific guard disks as the addon's GroundSafety. The profile is
//! the player side. The packed table already excludes patrols and wandering creatures.
use crate::js::V;
use rustc_hash::FxHashMap;
use std::sync::LazyLock;

struct Disk(f64, f64, f64);

impl Disk {
	fn contains(&self, (x, y): (f64, f64)) -> bool {
		(x - self.0).powi(2) + (y - self.1).powi(2) <= self.2
	}
}

// ground_policy writes two signed 24-bit coordinates in tenths of a yard and a one-based radius index.
static TOWNS: LazyLock<FxHashMap<(u32, &str), Vec<Disk>>> = LazyLock::new(|| {
	let lua = include_str!("../../../../addon/Polestar/Nav/DangerHubs.lua");
	let radii: Vec<f64> = lua.split_once("hubRadii={").unwrap().1.split('}').next().unwrap().split(',').map(|s| s.parse().unwrap()).collect();
	let mut map = 0;
	let mut towns = FxHashMap::default();
	let coord = |p: &[u8]| (f64::from(u32::from_be_bytes([0, p[0], p[1], p[2]])) - 8388608.) / 10.;
	for line in lua.lines() {
		if let Some(key) = line.strip_prefix('[') {
			map = key.split(']').next().unwrap().parse().unwrap();
		}
		if let Some((_, raw)) = line.split_once("disks=\"") {
			let bytes: Vec<u8> = raw.split('"').next().unwrap().split('\\').skip(1).map(|s| s.parse().unwrap()).collect();
			let disks = bytes.chunks_exact(7).map(|d| Disk(coord(d), coord(&d[3..]), radii[d[6] as usize - 1])).collect();
			towns.insert((map, line.split('=').next().unwrap()), disks);
		}
	}
	towns
});

/// Exclude only alternatives in enemy towns. Keep a required camp and a target found only there.
pub fn filter(spots: &mut Vec<V>, frame: &V, sides: &V) {
	if !frame.get("c").is_num() || !spots.iter().any(|s| s.get("alt").truthy()) {
		return;
	}
	let world = |s: &V| {
		let axis = |a: &str, b: &str, n: &str| frame.get(a).num() + (frame.get(b).num() - frame.get(a).num()) * s.get(n).num() / 100.;
		(axis("top", "bottom", "y"), axis("left", "right", "x"))
	};
	let primary: Vec<_> = spots.iter().filter(|s| !s.get("alt").truthy()).map(world).collect();
	let mut excluded = vec![false; spots.len()];
	for side in sides.items() {
		let Some(disks) = TOWNS.get(&(frame.get("c").num() as u32, side.as_str().unwrap_or(""))) else { continue };
		for (i, s) in spots.iter().enumerate().filter(|(_, s)| s.get("alt").truthy()) {
			let p = world(s);
			excluded[i] |= disks.iter().any(|d| d.contains(p) && !primary.iter().any(|&a| d.contains(a)));
		}
	}
	if spots.iter().zip(&excluded).any(|(s, &out)| !out && (s.get("n").num() > 0.0 || s.get("r").num() == 0.0)) {
		let mut remove = excluded.into_iter();
		spots.retain(|_| !remove.next().unwrap());
	}
}
