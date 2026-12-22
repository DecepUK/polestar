//! Canonical constants, coordinate helpers, and shared cost model for Polestar 3D navmesh (format 6).
//! Matches `addon/Polestar_Nav/Routing/Costs.lua` and the format-6 runtime bit-for-bit.

/// Recast voxel cell size and height (`1600 / 3 / 2000 = 4 / 15` yd).
pub const VOXEL: f64 = 4.0 / 15.0;
/// Navmesh micro-tile side length (`200 * VOXEL = 160 / 3` yd, 10x10 per WoW ADT).
pub const TILE_SIDE: f64 = 160.0 / 3.0;
/// WoW ADT side length (`1600 / 3` yd).
pub const ADT_SIDE: f64 = 1600.0 / 3.0;
/// Number of micro-tiles per chunk side (`5 x 5 = 25` tiles = `266.67` yd).
pub const CHUNK_SPAN: i32 = 5;
/// Number of micro-tiles per Tier-2 macro cell side (`10 x 10 = 100` tiles = 1 WoW ADT = `533.33` yd).
pub const MACRO_SPAN: i32 = 10;
/// Agent walkable climb height (`4 * VOXEL = 1.066667` yd).
pub const WALKABLE_CLIMB: f64 = 4.0 * VOXEL;
/// Detour cross-tile boundary slab tolerance (`2 * WALKABLE_CLIMB = 2.133333` yd).
pub const SLAB_TOL: f64 = 2.0 * WALKABLE_CLIMB;

/// Format version written into `PolestarPathData[map]` and `PACK.json`.
pub const FORMAT_VERSION: u32 = 6;
/// Mesh binary codec version (`VXL2+`).
pub const MESH_VERSION: u8 = 1;

/// Physical movement & fall constants matching `forge-nav` and `Costs.lua`.
pub const RUN_SPEED: f64 = 7.0;
pub const DEFAULT_SWIM_FACTOR: f64 = 3.0;
pub const SAFE_FALL: f64 = 14.57;
/// Non-lethal drop ceiling for player-recorded crowd drops (~80% HP max, strictly below ~65-69 yd lethal).
pub const FALL_MAX: f64 = 58.0;
/// Non-lethal drop ceiling for geometric auto-drops (~69% HP max, strictly below lethal).
pub const GEO_DROP_MAX: f64 = 52.0;
pub const FALL_MAX_WATER: f64 = 50.0;
pub const FALL_COMFORT_FREE: f64 = 5.0;
pub const FALL_COMFORT: f64 = 0.6;
pub const FALL_COMFORT_CAP: f64 = 18.0;
pub const FALL_DMG_YARDS: f64 = 50.0;
pub const FALL_SECONDS: f64 = 1.0;
pub const REGEN_FULL: f64 = 20.0;
pub const GRAVITY: f64 = 19.2911;
pub const HUB_PENALTY: f64 = 20.0;
pub const HANG_UPHILL_MULT: f64 = 50.0;
/// Tangent of 30 deg: uphill threshold for `BEREICH_HANG`.
pub const HANG_UPHILL_TAN: f64 = 0.577_350_269_189_625_7;

/// Fastest, Balanced, Roads, Safest. Replaces the ordinary terrain cost.
pub const RUTSCH_DOWN_MULT: [f64; 4] = [1.15, 1.4, 3.5, 3.5];

#[inline]
pub fn slide_step(dz: f64) -> bool {
	dz <= WALKABLE_CLIMB + 1e-6
}

/// Raw WRNG polygon area codes.
pub mod wrng_area {
	pub const HANG: u8 = 10;
	pub const RUTSCH: u8 = 11;
	pub const WASSER: u8 = 20;
	pub const AUFZUG: u8 = 30;
	pub const KLETTER: u8 = 31;
	pub const TAUCHEN: u8 = 32;
	pub const SPRUNG: u8 = 33;
	pub const SPRUNG_WASSER: u8 = 34;
	pub const BODEN: u8 = 63;
}

/// 2-bit areaCode packed in `VXL2+` `op[p]` (`bits 5..6`).
pub mod area_code {
	pub const BODEN: u8 = 0;
	pub const WASSER: u8 = 1;
	pub const HANG: u8 = 2;
	pub const RUTSCH: u8 = 3;

	#[inline]
	pub fn from_wrng(area: u8) -> Option<u8> {
		match area {
			super::wrng_area::BODEN => Some(BODEN),
			super::wrng_area::WASSER => Some(WASSER),
			super::wrng_area::HANG => Some(HANG),
			super::wrng_area::RUTSCH => Some(RUTSCH),
			_ => None,
		}
	}

	#[inline]
	pub fn to_wrng(code: u8) -> u8 {
		match code & 3 {
			BODEN => super::wrng_area::BODEN,
			WASSER => super::wrng_area::WASSER,
			HANG => super::wrng_area::HANG,
			_ => super::wrng_area::RUTSCH,
		}
	}
}

/// Polygon `attr` byte layout (format 6).
pub mod attr {
	pub const BASE_MASK: u8 = 0x07;
	pub const NORMAL: u8 = 0;
	pub const ROAD: u8 = 1;
	pub const GENTLE: u8 = 2;
	pub const STEEP: u8 = 3;
	pub const INDOOR: u8 = 4;
	pub const CITY: u8 = 5;
	pub const WATER: u8 = 6;
	pub const RESERVED: u8 = 7;

	pub const HUB_ALLIANCE: u8 = 0x08;
	pub const HUB_HORDE: u8 = 0x10;
	pub const COVERED_ROOF: u8 = 0x20;
	pub const DESIRE_SHIFT: u8 = 6;

	pub const DESIRE_MULT: [f64; 4] = [1.00, 0.96, 0.90, 0.84];

	#[inline]
	pub fn base_class(a: u8) -> u8 {
		a & BASE_MASK
	}

	#[inline]
	pub fn desire_tier(a: u8) -> u8 {
		(a >> DESIRE_SHIFT) & 3
	}

	#[inline]
	pub fn with_desire(a: u8, tier: u8) -> u8 {
		(a & 0x3F) | ((tier.min(3)) << DESIRE_SHIFT)
	}
}

/// Off-mesh link `moveType` (format 6).
pub mod move_type {
	pub const LIFT: u8 = 1;
	pub const DROP: u8 = 2;
	pub const DROP_WATER: u8 = 3;
	pub const DROP_CROWD: u8 = 4;
	pub const CLIMB: u8 = 5;
	pub const DIVE: u8 = 6;
	pub const STITCH: u8 = 7;

	/// Segment class emitted on waypoints (`Baked.lua` / `grid::cls`).
	#[inline]
	pub fn waypoint_cls(mt: u8) -> u8 {
		match mt {
			LIFT => 7,
			DROP | DROP_WATER | DROP_CROWD => 4,
			CLIMB => 6,
			DIVE => 2,
			_ => 0,
		}
	}
}

/// Off-mesh link `flags` (format 6).
pub mod offmesh_flags {
	pub const BIDIR: u8 = 1;
	pub const EMPIRICAL_VERIFIED: u8 = 2;
	pub const COMFORT_FREE: u8 = 4;
}

/// Macro edge `edgeFlags` (format 6).
pub mod macro_edge_flags {
	pub const IS_LIFT: u8 = 1;
	pub const IS_DROP: u8 = 2;
	pub const IS_CROWD_DROP: u8 = 4;
	pub const ALLY_HUB: u8 = 8;
	pub const HORDE_HUB: u8 = 16;
	pub const HAS_WATER: u8 = 32;
	pub const STEEP_SLIDE: u8 = 64;
	pub const SPECIAL_MASK: u8 = IS_LIFT | IS_DROP | IS_CROWD_DROP;
}

/// Macro node `nodeFlags` (format 6).
pub mod macro_node_flags {
	pub const IS_LIFT: u8 = 1;
	pub const IS_PORTAL: u8 = 2;
	pub const IS_WATER: u8 = 4;
}

/// Route style index (`1..=4` in the format-6 macro graph).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Style {
	Fastest = 0,
	Balanced = 1,
	Roads = 2,
	Safest = 3,
}

pub const ALL_STYLES: [Style; 4] = [Style::Fastest, Style::Balanced, Style::Roads, Style::Safest];

impl Style {
	pub fn parse(s: Option<&str>) -> Style {
		match s {
			Some("fastest") => Style::Fastest,
			Some("roads") => Style::Roads,
			Some("safest") => Style::Safest,
			_ => Style::Balanced,
		}
	}

	/// Multipliers for `baseClass` 0..=5: `[NORMAL, ROAD, GENTLE, STEEP, INDOOR, CITY]`.
	#[inline]
	pub const fn mults(self) -> [f64; 6] {
		match self {
			Style::Fastest => [1.0, 1.0, 1.0, 1.2, 2.0, 1.0],
			Style::Balanced => [1.0, 0.8, 1.3, 2.5, 2.0, 1.0],
			Style::Roads => [1.0, 0.5, 1.6, 4.0, 2.0, 1.0],
			Style::Safest => [1.2, 0.6, 1.6, 4.0, 2.0, 1.0],
		}
	}

	/// Minimum ground multiplier for admissible A* heuristics (excluding desire bonus).
	#[inline]
	pub const fn min_mult(self) -> f64 {
		match self {
			Style::Fastest => 1.0,
			Style::Balanced => 0.8,
			Style::Roads => 0.5,
			Style::Safest => 0.6,
		}
	}

	/// Admissible lower-bound weights for the 8 macro class slots:
	/// `[norm, road, gentle, steep, indoor, water, hubA, hubH]`.
	/// Always `<=` any live player state (waterWalking=true, friendly hubs, no danger).
	#[inline]
	pub const fn macro_lb_weights(self) -> [f64; 8] {
		let m = self.mults();
		let h_lb = self.min_mult();
		[m[0], m[1], m[2], m[3], m[4], 1.0, h_lb, h_lb]
	}

	/// Live 8-slot macro weights for a player state.
	#[inline]
	pub fn macro_weights(self, profile: Profile, swim_factor: f64, water_walking: bool, home_hub: bool) -> [f64; 8] {
		let m = self.mults();
		let w_water = if water_walking { 1.0 } else { swim_factor.max(1.0) };
		let w_hub_a = if !home_hub && profile == Profile::Horde { m[0] * HUB_PENALTY } else { m[0] };
		let w_hub_h = if !home_hub && profile == Profile::Alliance { m[0] * HUB_PENALTY } else { m[0] };
		[m[0], m[1], m[2], m[3], m[4], w_water, w_hub_a, w_hub_h]
	}
}

/// Player faction profile for hostile hub pricing.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Default)]
pub enum Profile {
	#[default]
	Neutral,
	Alliance,
	Horde,
}

impl Profile {
	pub fn parse(s: Option<&str>) -> Profile {
		match s {
			Some("Alliance") => Profile::Alliance,
			Some("Horde") => Profile::Horde,
			_ => Profile::Neutral,
		}
	}
}

/// Cost multiplier for traversing a ground polygon with `attr_byte` under `(profile, style, swim_factor, water_walking, home_hub)`.
/// Matches `Nav3D/LocalAStar.lua` (`polyWeight`) bit-for-bit.
#[inline]
pub fn poly_mult(attr_byte: u8, profile: Profile, style: Style, swim_factor: f64, water_walking: bool, home_hub: bool) -> f64 {
	let bc = attr::base_class(attr_byte);
	let mut m = if bc == attr::WATER {
		if water_walking {
			1.0
		} else {
			swim_factor.max(1.0)
		}
	} else {
		let tbl = style.mults();
		tbl.get(bc as usize).copied().unwrap_or(1.0)
	};
	let mut hostile = false;
	if !home_hub {
		hostile = (profile == Profile::Horde && (attr_byte & attr::HUB_ALLIANCE) != 0) || (profile == Profile::Alliance && (attr_byte & attr::HUB_HORDE) != 0);
		if hostile {
			m *= HUB_PENALTY;
		}
	}
	if style != Style::Fastest && !hostile && matches!(bc, attr::NORMAL | attr::GENTLE | attr::INDOOR | attr::CITY) {
		let tier = attr::desire_tier(attr_byte) as usize;
		if tier > 0 {
			m = (m * attr::DESIRE_MULT[tier]).max(style.min_mult());
		}
	}
	m
}

/// Extra cost (in equivalent running yards) for a one-way dry or water drop of height `dz > 0`.
pub fn drop_extra_cost_yards(dz: f64, is_water: bool, include_damage: bool) -> f64 {
	let air = FALL_SECONDS * RUN_SPEED;
	if is_water {
		return air;
	}
	let comfort = if dz > FALL_COMFORT_FREE { ((dz - FALL_COMFORT_FREE) * FALL_COMFORT).min(FALL_COMFORT_CAP) } else { 0.0 };
	let dmg = if include_damage && dz > SAFE_FALL {
		let frac = (0.018 * dz - 0.2426).max(0.0);
		frac * FALL_DMG_YARDS
	} else {
		0.0
	};
	air + comfort + dmg
}

/// Unique `u32` tile key: `(tx + 32768) * 65536 + (ty + 32768)`.
#[inline]
pub fn tile_key(tx: i32, ty: i32) -> u32 {
	(((tx + 32768) as u32) << 16) | ((ty + 32768) as u32 & 0xFFFF)
}

/// Decode `(tx, ty)` from a `tile_key`.
#[inline]
pub fn tile_xy(key: u32) -> (i32, i32) {
	((key >> 16) as i32 - 32768, (key & 0xFFFF) as i32 - 32768)
}

/// Chunk key and `0..24` local tile index for a 5x5 chunk.
#[inline]
pub fn chunk_of_tile(tx: i32, ty: i32) -> (u32, u8) {
	let cx = tx.div_euclid(CHUNK_SPAN);
	let cy = ty.div_euclid(CHUNK_SPAN);
	let lx = (tx - cx * CHUNK_SPAN) as u8;
	let ly = (ty - cy * CHUNK_SPAN) as u8;
	let ck = (((cx + 32768) as u32) << 16) | ((cy + 32768) as u32 & 0xFFFF);
	(ck, lx * (CHUNK_SPAN as u8) + ly)
}

/// Decode `(cx, cy)` from a `chunk_key` or `macro_cell_key`.
#[inline]
pub fn chunk_xy(chunk_key: u32) -> (i32, i32) {
	((chunk_key >> 16) as i32 - 32768, (chunk_key & 0xFFFF) as i32 - 32768)
}

/// Macro cell key for a micro-tile `(tx, ty)` using arbitrary `span` (default `MACRO_SPAN = 10`).
#[inline]
pub fn macro_cell_of_tile_span(tx: i32, ty: i32, span: i32) -> u32 {
	let s = span.max(1);
	let cx = tx.div_euclid(s);
	let cy = ty.div_euclid(s);
	(((cx + 32768) as u32) << 16) | ((cy + 32768) as u32 & 0xFFFF)
}

/// Canonical Tier-2 macro cell key (`10 x 10` Recast tiles = 1 WoW ADT = `533.33` yd).
#[inline]
pub fn macro_cell_of_tile(tx: i32, ty: i32) -> u32 {
	macro_cell_of_tile_span(tx, ty, MACRO_SPAN)
}

/// Convert world `(wx, wy)` to navmesh micro-tile `(tx, ty)`.
#[inline]
pub fn world_to_tile(orig_wx: f64, orig_wy: f64, wx: f64, wy: f64) -> (i32, i32) {
	let tx = ((wy - orig_wy) / TILE_SIDE).floor() as i32;
	let ty = ((wx - orig_wx) / TILE_SIDE).floor() as i32;
	(tx, ty)
}

/// Convert tile-local voxel `(gx, gz, gy)` back to WoW world `(wx, wy, wz)`.
#[inline]
pub fn voxel_to_world(orig_wx: f64, orig_wy: f64, tx: i32, ty: i32, z_base: f32, gx: u8, gz: u8, gy: u16) -> [f64; 3] {
	let wy = orig_wy + (tx as f64 * 200.0 + gx as f64) * VOXEL;
	let wx = orig_wx + (ty as f64 * 200.0 + gz as f64) * VOXEL;
	let wz = z_base as f64 + gy as f64 * VOXEL;
	[wx, wy, wz]
}

/// Signed 2D cross product `(b - a) x (c - a)` in WoW `(wx, wy)` plane.
/// Strictly positive means CCW (`interior` is to the LEFT of `a -> b`).
#[inline]
pub fn cross2d(ax: f64, ay: f64, bx: f64, by: f64, cx: f64, cy: f64) -> f64 {
	(bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
}

/// Continent display name (public-text clean).
pub fn map_name(map: u32) -> &'static str {
	match map {
		0 => "Eastern Kingdoms",
		1 => "Kalimdor",
		2991 => "Zephras Isle",
		_ => "Unknown",
	}
}

/// Load-on-demand part addon name for continent `map`, if any.
pub fn part_of(map: u32) -> Option<&'static str> {
	match map {
		0 => Some("Polestar_Nav_EK"),
		1 => Some("Polestar_Nav_Kalimdor"),
		_ => None,
	}
}

/// Packed continent IDs in canonical order.
pub const ALL_MAPS: [u32; 3] = [0, 1, 2991];
