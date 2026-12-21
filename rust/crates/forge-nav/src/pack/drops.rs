//! Ledge drops (maps format 5): the falls our navigation grid knows from a ledge to ground DROP_MIN to DROP_MAX yards
//! below (DROP_MAX is the height a fall starts to hurt), landing on nearby open terrain, become one-way
//! arcs between Leffe's surfaces there, so a walk takes the short way down a ledge instead of going round to a ramp.
//! His maps carry few drops of their own (about 3,200 on Eastern Kingdoms): his drops are motion between the surfaces
//! his builder joined, where a ledge's two sides are usually not joined at all.
//!
//! Ported from Shortest Path Forever v1.33.0 by Cillian Berragan (github.com/cjber/shortest-path-forever,
//! GPL-3.0-or-later, used with his permission): its v1.31 rule (tools/baker, gen_nav.py: a landing between 2.0 and
//! 14.57 yards below a ledge is a one-way link, never climbed, its fall costing the time free fall takes at the
//! client's gravity, run at 7 yd/s), here on our grid's falls, whose fall column and path the grid builder already
//! checked for walls and shelves, instead of his navmesh's off-mesh connections.
//! Portions Copyright (C) 2026 Cillian Berragan (Shortest Path Forever, GPL-3.0-or-later); adapted for Polestar, 2026-11-13.
//!
//! Each candidate follows a fall to a stable landing checked by the grid builder. Keep short slides along
//! exposed terrain within one cluster. Both ends must still be ground after packing. A landing may not serve
//! as the takeoff for another drop without an intervening walk.

use crate::f4::pack::Cluster;
use crate::grid::{flag, Tile, FALL_SLIDE, FALL_SPAN, SAFE_FALL, TILE_CELLS, WALK_MAX};
use rustc_hash::FxHashMap;

/// A fall shorter than this is a step (the player's step reaches 2 yd).
pub const DROP_MIN: f64 = 2.0;
/// The longest fall that does not hurt (grid.rs SAFE_FALL).
pub const DROP_MAX: f64 = SAFE_FALL;
/// The client's gravity (yd/s^2) and the run speed (yd/s) a fall's time is priced at.
pub const GRAVITY: f64 = 19.2911;
pub const RUN: f64 = 7.0;
/// A drop's end stands on his surface in its cell within this of the grid's height (his base heights are stored to
/// 2 yd, his floors to 1 yd).
pub const MATCH_YD: f64 = 3.5;
/// A grid column's side (yd).
const COLUMN: f64 = crate::grid::CELL;
/// Follow a slide for at most two diagonal steps of the shipped 128-cell map.
const RUN_MAX: f64 = COLUMN * 4.0 * std::f64::consts::SQRT_2;
/// The two maps must agree on each end within one height increment on the packed ground.
const GROUND_TOL: f64 = 2.0;

/// A fall of our grid inside one cluster: its ledge's and its landing's local cells (128-cell clusters: x * c + y),
/// their heights, and the yards between the two columns.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GridDrop {
	pub from: u16,
	pub z1: f32,
	pub to: u16,
	pub z2: f32,
	pub h: f32,
}

/// A drop's walk in yards: across, then the free fall's time at run speed.
pub fn drop_yards(h: f64, fall: f64) -> f64 {
	h + RUN * (2.0 * fall.max(0.0) / GRAVITY).sqrt()
}

/// The local cell (of `cells` per side) of column (i, j) of a tile (cells.rs cell_grid's lx and ly).
fn cell_of(i: usize, j: usize, cells: usize) -> usize {
	let tc = TILE_CELLS;
	let lx = ((((tc - 1 - j) as f64) + 0.5) * cells as f64 / tc as f64).floor() as usize;
	let ly = ((((tc - 1 - i) as f64) + 0.5) * cells as f64 / tc as f64).floor() as usize;
	lx * cells + ly
}

// A slide below a shelf can have clear endpoints. The packed arc has no way to say
// which side of that shelf to use. Check the top surface of each column in between.
fn exposed_slide(first: &[u32], flags: &[u8], z: &[f32], from: usize, to: usize, high: f32, low: f32) -> bool {
	let steps = (from % TILE_CELLS).abs_diff(to % TILE_CELLS).max((from / TILE_CELLS).abs_diff(to / TILE_CELLS));
	if steps == 0 {
		return false;
	}
	let stride = (to as isize - from as isize) / steps as isize;
	(1..steps).all(|s| {
		let k = (from as isize + stride * s as isize) as usize;
		if first[k] == first[k + 1] {
			return false;
		}
		let i = first[k + 1] as usize - 1;
		if flags[i] & !flag::STEEP == flag::TERRAIN {
			return z[i] <= high && z[i] >= low;
		}
		// A single uncovered rock can form the tread of a step. Require both
		// halves to be walkable and the rock to sit under the descent line.
		let run = if stride.abs() == 1 || stride.abs() == TILE_CELLS as isize { COLUMN } else { COLUMN * std::f64::consts::SQRT_2 };
		let rise = (run * WALK_MAX.to_radians().tan()) as f32;
		steps == 2 && flags[i] == flag::M2 && z[i] >= low && z[i] <= (high + low) / 2. && high - z[i] <= rise && z[i] - low <= rise
	})
}

/// The ledge drops of one tile of our grid, at `cells` cells per tile side.
pub fn tile_drops(t: &Tile, cells: usize) -> Vec<GridDrop> {
	ledges(t, cells).grid
}

pub(super) fn ledges(t: &Tile, cells: usize) -> Ledges {
	let mut centres = FxHashMap::default();
	let tc = TILE_CELLS;
	let at = t.fall_at();
	let mut best: FxHashMap<(u16, i32, u16, i32), GridDrop> = FxHashMap::default();
	for k in 0..tc * tc {
		let (i, j) = (k & 255, k >> 8);
		let lc1 = cell_of(i, j, cells);
		for e in t.first[k] as usize..t.first[k + 1] as usize {
			// A lip can be steep. Only use exposed terrain, with no roof, model or water over it.
			if e + 1 != t.first[k + 1] as usize || t.flags[e] & !flag::STEEP != flag::TERRAIN {
				continue;
			}
			let z1 = t.z[e] as f64;
			for f in at[e] as usize..at[e + 1] as usize {
				let off = (t.fall_to[f] >> 5) as i32;
				let ni = i as i32 + off.div_euclid(FALL_SPAN) - FALL_SLIDE;
				let nj = j as i32 + off.rem_euclid(FALL_SPAN) - FALL_SLIDE;
				if ni < 0 || nj < 0 || ni >= tc as i32 || nj >= tc as i32 {
					continue;
				}
				let (ni, nj) = (ni as usize, nj as usize);
				let dest = nj * tc + ni;
				let land = t.first[dest] as usize + (t.fall_to[f] & 31) as usize;
				if land >= t.z.len() || land + 1 != t.first[dest + 1] as usize || t.flags[land] != flag::TERRAIN || f64::from(t.slope[land]) > WALK_MAX {
					continue;
				}
				let z2 = t.z[land] as f64;
				let fall = z1 - z2;
				if cells * 2 == tc && at[e + 1] == at[e] + 1 {
					if let Some(slide) = centre(t, k, dest, e, land) {
						centres.insert(slide.edge, slide);
					}
				}
				if !(DROP_MIN..=DROP_MAX).contains(&fall) {
					continue;
				}
				let lc2 = cell_of(ni, nj, cells);
				let h = ((ni as f64 - i as f64).powi(2) + (nj as f64 - j as f64).powi(2)).sqrt() * COLUMN;
				if lc1 == lc2 || h > RUN_MAX || !exposed_slide(&t.first, &t.flags, &t.z, k, dest, t.z[e], t.z[land]) {
					continue;
				}
				let d = GridDrop { from: lc1 as u16, z1: z1 as f32, to: lc2 as u16, z2: z2 as f32, h: h as f32 };
				let key = (d.from, z1.round() as i32, d.to, z2.round() as i32);
				let e = best.entry(key).or_insert(d);
				if d.h < e.h {
					*e = d;
				}
			}
		}
	}
	let mut out: Vec<GridDrop> = best.into_values().collect();
	out.sort_by(|a, b| (a.from, a.to).cmp(&(b.from, b.to)).then(a.z1.total_cmp(&b.z1)).then(a.z2.total_cmp(&b.z2)));
	Ledges { grid: out, centres }
}

/// His surface in local cell lc nearest height z within MATCH_YD (the base first on a tie).
/// Match before filtering. If the best match was discarded, its drop or spawn
/// should not move to a less accurate surface in the same column.
pub(super) fn surface_near(c: &Cluster, lc: usize, z: f64) -> Option<usize> {
	let mut best: Option<(f64, usize)> = None;
	if c.val[lc] != 0 {
		let d = (c.z[lc] as f64 - z).abs();
		if d <= MATCH_YD {
			best = Some((d, lc));
		}
	}
	let mut f = c.first_floor[lc];
	while f >= 0 && (f as usize) < c.n0 && c.at_cell[f as usize] as usize == lc {
		let d = (c.z[f as usize] as f64 - z).abs();
		if d <= MATCH_YD && best.is_none_or(|b| d < b.0) {
			best = Some((d, f as usize));
		}
		f += 1;
	}
	best.map(|b| b.1)
}

/// Whether base cells a and b (neighbours) have an open step between them (the decoded moves: 1 +x, 2 +y, 4 +x+y,
/// 8 +x-y, kept on the lower-x cell).
fn step_open(c: &Cluster, cc: usize, a: usize, b: usize) -> bool {
	let (ax, ay, bx, by) = ((a / cc) as i64, (a % cc) as i64, (b / cc) as i64, (b % cc) as i64);
	let (lo, dx, dy) = if ax < bx || (ax == bx && ay < by) { (a, bx - ax, by - ay) } else { (b, ax - bx, ay - by) };
	let m = c.moves[lo];
	match (dx, dy) {
		(1, 0) => m & 1 != 0,
		(0, 1) => m & 2 != 0,
		(1, 1) => m & 4 != 0,
		(1, -1) => m & 8 != 0,
		_ => false,
	}
}

/// At both ends require a normal walk on retained dry ground, independent of the fall itself.
/// Otherwise the landing can be an isolated ledge whose only way out is another drop.
pub(super) fn grounded(c: &Cluster, cc: usize, cs: f64, gone: &[bool], a: usize) -> bool {
	if gone[a] || c.val[a] != 1 {
		return false;
	}
	let (x, y) = (a / cc, a % cc);
	for i in x.saturating_sub(1)..=(x + 1).min(cc - 1) {
		for j in y.saturating_sub(1)..=(y + 1).min(cc - 1) {
			let b = i * cc + j;
			if b == a || gone[b] || c.val[b] != 1 || !step_open(c, cc, a, b) {
				continue;
			}
			let run = if i == x || j == y { cs } else { cs * std::f64::consts::SQRT_2 };
			if (c.z[a] - c.z[b]).abs() as f64 <= run * crate::f4::pack::WALK_TAN {
				return true;
			}
		}
	}
	false
}

// Two different nodes can represent the same spot even at the same height.
// Where their matching bands overlap, reaching one says nothing about being
// on the other. A drop on the wrong one can require a loop back to its lip.
fn unambiguous_ground(c: &Cluster, a: usize) -> bool {
	let mut f = c.first_floor[a];
	while f >= 0 && (f as usize) < c.n0 && c.at_cell[f as usize] as usize == a {
		if c.val[f as usize] != 0 && (c.z[f as usize] - c.z[a]).abs() <= 2. * GROUND_TOL as f32 {
			return false;
		}
		f += 1;
	}
	true
}

/// The drops of `drops` (one cluster's) as arcs between his surfaces: (from surface, to surface, yards), once per
/// pair (the cheapest), none where his maps already walk between the two (`links`: his direct links, from walks()).
pub fn drop_arcs(c: &Cluster, cc: usize, drops: &[GridDrop], links: &rustc_hash::FxHashSet<(u32, u32)>) -> Vec<(usize, usize, f64)> {
	let n2 = cc * cc;
	let mut best: FxHashMap<(usize, usize), f64> = FxHashMap::default();
	for d in drops {
		let (Some(a), Some(b)) = (surface_near(c, d.from as usize, d.z1 as f64), surface_near(c, d.to as usize, d.z2 as f64)) else { continue };
		if a >= n2 || b >= n2 || a == b || c.val[a] != 1 || c.val[b] != 1 || links.contains(&(a as u32, b as u32)) || step_open(c, cc, a, b) {
			continue;
		}
		if !unambiguous_ground(c, a) || !unambiguous_ground(c, b) {
			continue;
		}
		let fall = c.z[a] as f64 - c.z[b] as f64;
		if !(DROP_MIN..=DROP_MAX).contains(&fall) || (c.z[a] as f64 - d.z1 as f64).abs() > GROUND_TOL || (c.z[b] as f64 - d.z2 as f64).abs() > GROUND_TOL {
			continue;
		}
		let y = drop_yards(d.h as f64, fall);
		let e = best.entry((a, b)).or_insert(y);
		if y < *e {
			*e = y;
		}
	}
	let landings: rustc_hash::FxHashSet<usize> = best.keys().map(|&(_, b)| b).collect();
	let mut out: Vec<(usize, usize, f64)> = best.into_iter().filter(|((a, _), _)| !landings.contains(a)).map(|((a, b), y)| (a, b, y)).collect();
	out.sort_by_key(|x| (x.0, x.1));
	out
}

/// A single recorded fall on the first open interval of a packed diagonal.
#[derive(Clone, Copy)]
pub(super) struct Slide {
	edge: (usize, usize),
	high: f32,
	low: f32,
}

pub struct Ledges {
	pub grid: Vec<GridDrop>,
	pub(super) centres: FxHashMap<(usize, usize), Slide>,
}

// Two packed diagonal steps cross four fine columns. Start on the
// outgoing corner. A short fall must land in the fourth column. A
// longer one may keep sliding past it. Skip lips with competing falls.
fn centre(t: &Tile, k: usize, dest: usize, e: usize, land: usize) -> Option<Slide> {
	let c = TILE_CELLS / 2;
	let (i, j) = (k % TILE_CELLS, k / TILE_CELLS);
	let (x, y) = (dest % TILE_CELLS, dest / TILE_CELLS);
	let n = i.abs_diff(x);
	if n < 3 || n != j.abs_diff(y) || (i % 2 == 1) != (x > i) || (j % 2 == 1) != (y > j) {
		return None;
	}
	let (di, dj) = ((x as i32 - i as i32) / n as i32, (y as i32 - j as i32) / n as i32);
	let dir = crate::grid::DIRS.iter().position(|&d| d == (di, dj))?;
	if t.links[e * 8 + dir] != crate::grid::NO_LINK {
		return None;
	}
	let (high, low) = (t.z[e], t.z[land]);
	if f64::from(high) - f64::from(low) <= DROP_MAX && (n != 3 || !exposed_slide(&t.first, &t.flags, &t.z, k, dest, high, low)) {
		return None;
	}
	let b = cell_of((i as i32 + 3 * di) as usize, (j as i32 + 3 * dj) as usize, c);
	Some(Slide { edge: (cell_of(i, j, c), b), high, low })
}

// Only newly admitted ledge arcs are eligible. On the final graph, insist
// on a level step either side of an equally priced parallel drop. A short
// centre cannot be a removal, so every substitute survives the entire pass.
pub(super) fn omit_slides(c: &mut super::ingame::Cluster, slides: &[Slide]) -> usize {
	let mut steps = Vec::new();
	let mut level = |a: usize, b: usize| {
		c.moves(a, false, &mut steps);
		c.z[a] == c.z[b] && !c.arcs.contains_key(&(a as u32, b as u32)) && steps.iter().any(|&(n, _)| n == b)
	};
	let mut omit = Vec::new();
	for s in slides {
		let (a, b) = s.edge;
		if f64::from(s.high) - f64::from(s.low) <= DROP_MAX || (c.z[a] - f64::from(s.high)).abs() > GROUND_TOL {
			continue;
		}
		let edge = (a as u32, b as u32);
		let Some(price) = c.arcs.get(&edge) else { continue };
		if slides.iter().any(|d| {
			let (u, v) = d.edge;
			(DROP_MIN..=DROP_MAX).contains(&(f64::from(d.high) - f64::from(d.low)))
				&& a + v == u + b
				&& (u / c.c).abs_diff(a / c.c) == 1
				&& (u % c.c).abs_diff(a % c.c) == 1
				&& (c.z[u] - f64::from(d.high)).abs() <= GROUND_TOL
				&& (c.z[v] - f64::from(d.low)).abs() <= GROUND_TOL
				&& (c.cls[u] | c.cls[v]) & (super::HUB_ALLIANCE | super::HUB_HORDE) == 0
				&& c.arcs.get(&(u as u32, v as u32)) == Some(price)
				&& level(a, u)
				&& level(v, b)
		}) {
			omit.push(edge);
		}
	}
	for edge in &omit {
		c.arcs.remove(edge);
	}
	if !omit.is_empty() {
		c.index();
	}
	omit.len()
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_drop_costs_its_walk_across_and_the_time_free_fall_takes() {
		assert!((drop_yards(0.0, 14.57) - 7.0 * (2.0 * 14.57 / 19.2911f64).sqrt()).abs() < 1e-9, "SPF's drop_cost(0, 14.57)");
		assert!(drop_yards(0.0, 14.57) > drop_yards(0.0, 10.0));
		assert!((drop_yards(4.0, 0.0) - 4.0).abs() < 1e-9);
	}

	#[test]
	fn a_column_lies_in_the_cell_cells_rs_puts_it_in() {
		// 256 columns into 128 cells: two columns a cell, rows and columns reversed (cells.rs lx, ly).
		assert_eq!(cell_of(255, 255, 128), 0);
		assert_eq!(cell_of(254, 254, 128), 0);
		assert_eq!(cell_of(253, 255, 128), 1);
		assert_eq!(cell_of(255, 253, 128), 128);
		assert_eq!(cell_of(0, 0, 128), 127 * 128 + 127);
	}

	#[test]
	fn the_open_steps_of_a_cell_pair_read_from_the_lower_cell() {
		let cc = 4;
		let mut c = Cluster { n0: 16, val: vec![1; 16], z: vec![0.0; 16], moves: vec![0; 16], first_floor: vec![-1; 16], at_cell: vec![-1; 16], ..Default::default() };
		c.moves[5] = 1 | 8; // 5 -> 9 (+x) and 5 -> 8 (+x -y)
		assert!(step_open(&c, cc, 5, 9) && step_open(&c, cc, 9, 5));
		assert!(step_open(&c, cc, 8, 5) && step_open(&c, cc, 5, 8));
		assert!(!step_open(&c, cc, 5, 6) && !step_open(&c, cc, 5, 10));
	}

	#[test]
	fn a_slide_cannot_go_through_a_shelf_or_across_a_gap() {
		let terrain = flag::TERRAIN;
		let z = [120., 115., 117., 110.];
		let first = [0, 1, 3, 4];
		let mut flags = [terrain; 4];
		assert!(exposed_slide(&first, &flags, &z, 2, 0, 120., 110.));
		flags[2] = flag::M2;
		assert!(!exposed_slide(&first, &flags, &z, 0, 2, 120., 110.));
		assert!(exposed_slide(&first, &flags, &z, 0, 2, 119., 115.));
		assert!(!exposed_slide(&first, &flags, &z, 0, 2, 119., 114.));
		flags[2] = terrain;
		assert!(!exposed_slide(&first, &flags, &z, 0, 2, 116., 110.));
		assert!(!exposed_slide(&[0, 1, 1, 2], &flags, &z, 0, 2, 120., 110.));
	}

	#[test]
	fn the_packed_landing_must_still_be_a_short_drop_on_the_ground() {
		let mut c = Cluster { n0: 17, val: vec![1; 17], z: vec![0.0; 17], moves: vec![0; 16], first_floor: vec![-1; 16], at_cell: vec![-1; 17], ..Default::default() };
		let none = rustc_hash::FxHashSet::default();
		c.z[5] = 26.0;
		c.z[9] = 10.0;
		let mut d = GridDrop { from: 5, to: 9, z1: 25.0, z2: 11.0, h: 4.2 };
		assert!(drop_arcs(&c, 4, &[d], &none).is_empty(), "14 yd on the grid became 16 on the packed map");
		c.z[5] = 24.0;
		c.z[9] = 14.0;
		assert!(drop_arcs(&c, 4, &[d], &none).is_empty(), "the snapped landing is three yards high");
		c.first_floor[9] = 16;
		c.at_cell[16] = 9;
		c.z[16] = 11.0;
		assert!(drop_arcs(&c, 4, &[d], &none).is_empty(), "never jump onto another layer");
		c.z[9] = 10.0;
		d.z2 = 10.0;
		d.z1 = 24.0;
		assert!(drop_arcs(&c, 4, &[d], &none).is_empty(), "a second layer is still only one yard away");
		c.first_floor[9] = -1;
		assert_eq!(drop_arcs(&c, 4, &[d], &none).len(), 1);
		for i in [5, 9] {
			c.val[i] = 2;
			assert!(drop_arcs(&c, 4, &[d], &none).is_empty(), "water at either end");
			c.val[i] = 1;
		}
	}

	#[test]
	fn the_landing_needs_an_open_step_on_the_same_ground() {
		let mut c = Cluster { val: vec![1; 16], z: vec![10.0; 16], moves: vec![0; 16], ..Default::default() };
		let mut gone = [false; 16];
		assert!(!grounded(&c, 4, 4.17, &gone, 9));
		c.moves[5] = 1;
		assert!(grounded(&c, 4, 4.17, &gone, 9));
		gone[5] = true;
		assert!(!grounded(&c, 4, 4.17, &gone, 9));
		gone[5] = false;
		c.z[5] = 20.0;
		assert!(!grounded(&c, 4, 4.17, &gone, 9));
	}

	#[test]
	fn a_drop_cannot_pick_between_overlapping_heights_in_one_cell() {
		let mut c = Cluster { n0: 17, val: vec![1; 17], z: vec![0.0; 17], moves: vec![0; 16], first_floor: vec![-1; 16], at_cell: vec![-1; 17], ..Default::default() };
		let d = GridDrop { from: 5, to: 9, z1: 288., z2: 274., h: 8.3 };
		let links = rustc_hash::FxHashSet::default();
		c.z[5] = d.z1;
		c.z[9] = d.z2;
		for i in [5, 9] {
			c.first_floor[i] = 16;
			c.at_cell[16] = i as i32;
			for gap in [0., 1., -2., 4.] {
				c.z[16] = c.z[i] + gap;
				assert!(drop_arcs(&c, 4, &[d], &links).is_empty(), "ambiguous cell {i} at {gap}");
				c.val[16] = 0;
				assert_eq!(drop_arcs(&c, 4, &[d], &links).len(), 1, "an isolated floor removed by the packer cannot be reached");
				c.val[16] = 1;
			}
			c.z[16] = c.z[i] + 8.;
			assert_eq!(drop_arcs(&c, 4, &[d], &links).len(), 1);
			c.z[16] = c.z[i];
			c.val[16] = 0;
			c.z[i] += 1.;
			assert!(drop_arcs(&c, 4, &[d], &links).is_empty(), "the best match was discarded");
			c.z[i] -= 1.;
			c.val[16] = 1;
			c.first_floor[i] = -1;
		}
	}

	#[test]
	fn a_descent_cannot_connect_two_falls_without_a_walking_step() {
		let mut c = Cluster { n0: 16, val: vec![1; 16], z: vec![0.0; 16], moves: vec![0; 16], first_floor: vec![-1; 16], at_cell: vec![-1; 16], ..Default::default() };
		c.z[1] = 30.0;
		c.z[5] = 20.0;
		c.z[9] = 10.0;
		let drops = [GridDrop { from: 1, to: 5, z1: 30., z2: 20., h: 4.2 }, GridDrop { from: 5, to: 9, z1: 20., z2: 10., h: 4.2 }];
		let arcs = drop_arcs(&c, 4, &drops, &rustc_hash::FxHashSet::default());
		assert!(arcs.len() <= 1, "two 10-yard falls without a walk between them");
	}

	#[test]
	fn a_drop_lands_on_his_nearest_surface_and_is_left_out_where_he_already_walks_it() {
		let cc = 4;
		// Cell 5 a ledge at 20, cell 9 ground at 10 and a floor of 9 at 19.5 (a balcony beside the ledge).
		let mut c = Cluster { n0: 17, val: vec![1; 17], z: vec![0.0; 17], moves: vec![0; 16], first_floor: vec![-1; 16], at_cell: vec![-1; 17], ..Default::default() };
		c.z[5] = 20.0;
		c.z[9] = 10.0;
		c.z[16] = 19.5;
		c.first_floor[9] = 16;
		c.at_cell[16] = 9;
		let drop = GridDrop { from: 5, z1: 20.2, to: 9, z2: 10.4, h: 4.2 };
		let none = rustc_hash::FxHashSet::default();
		let arcs = drop_arcs(&c, cc, &[drop], &none);
		assert_eq!(arcs.len(), 1);
		assert_eq!((arcs[0].0, arcs[0].1), (5, 9), "from the ledge to the ground, not to the balcony");
		assert!((arcs[0].2 - drop_yards(4.2, 10.0)).abs() < 1e-6);
		let walked: rustc_hash::FxHashSet<(u32, u32)> = [(5u32, 9u32)].into_iter().collect();
		assert!(drop_arcs(&c, cc, &[drop], &walked).is_empty(), "a link his maps have already walks it");
		c.moves[5] = 1;
		assert!(drop_arcs(&c, cc, &[drop], &none).is_empty(), "so does an open step");
	}
}
