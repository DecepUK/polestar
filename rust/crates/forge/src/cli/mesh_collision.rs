//! Optional local collision pass. Read each touched terrain tile once and
//! index short links, not the much larger set of model triangles.
use forge_navbuild::{
	format::{cell_of, ADT},
	geom,
};
use forge_navmesh::{
	clearance::{Sweep, RADIUS},
	cost::{move_type, offmesh_flags},
	offmesh::OffMeshLink,
};
use std::{collections::BTreeMap, path::Path};

pub fn check(root: &Path, wow: &Path, map: u32, links: &[OffMeshLink], reviewed: usize) -> Result<Vec<bool>, String> {
	let src = geom::ClientSource::open(wow, "wowf")?;
	let client = forge_gamedata::Client::open(wow, "wowf", &root.join("data/sources/wowdbdefs"))?;
	let tables = geom::Tables::from_csv(|name| {
		let t = client.table(name, "enUS")?;
		String::from_utf8(forge_gamedata::csv::write_table(&t)).map_err(|e| format!("{name}: {e}"))
	})?;
	eprintln!("map {map}: collision build {:?}", client.build);
	drop(client);
	let tiles = geom::continent_tiles(&src, &tables, map)?;
	let cache = geom::ModelCache::default();
	let mut jobs = BTreeMap::new();
	let mut masks = vec![0; links.len()];
	for (i, l) in links.iter().enumerate() {
		if !matches!(l.move_type, move_type::DROP | move_type::DROP_WATER | move_type::DROP_CROWD | move_type::STITCH) {
			continue;
		}
		let a = [l.sx as f64, l.sy as f64, l.sz as f64];
		let b = [l.ex as f64, l.ey as f64, l.ez as f64];
		let lo = [a[0].min(b[0]) - RADIUS, a[1].min(b[1]) - RADIUS];
		let hi = [a[0].max(b[0]) + RADIUS, a[1].max(b[1]) + RADIUS];
		let (c, r, _, _) = cell_of(hi[0], hi[1]);
		let (cc, rr, _, _) = cell_of(lo[0], lo[1]);
		// Reviewed steps and recorded drops can include a supported
		// descent. All other links need a clear flight or walking arc.
		let stitch = l.move_type == move_type::STITCH;
		let recorded = !stitch && l.flags & offmesh_flags::EMPIRICAL_VERIFIED != 0;
		let wall_only = (i < reviewed && stitch) || recorded;
		let automatic = stitch && i >= reviewed && l.flags & offmesh_flags::EMPIRICAL_VERIFIED == 0;
		let fall = !stitch && (i >= reviewed || !recorded);
		for col in c..=cc {
			for row in r..=rr {
				jobs.entry((col, row)).or_insert_with(Vec::new).push((i, lo, hi, Sweep::new(a, b, fall), wall_only, automatic.then(|| Sweep::stitch(a, b))));
			}
		}
	}
	for ((col, row), group) in jobs {
		let tile = tiles.iter().find(|t| t.col == col && t.row == row).ok_or_else(|| format!("missing collision tile {map} {col} {row}"))?;
		let g = geom::tile_geometry(&src, &tables, map, tile, &cache)?;
		if !g.stats.missing.is_empty() {
			return Err(format!("incomplete collision tile {map} {col} {row}: {:?}", g.stats.missing));
		}
		let bin = |x: f64, k: i32| (((32. - k as f64 - x / ADT) * 32.).floor() as i32).clamp(0, 31) as usize;
		let mut bins = vec![Vec::new(); 32 * 32];
		for (j, (_, lo, hi, ..)) in group.iter().enumerate() {
			for x in bin(hi[0], row)..=bin(lo[0], row) {
				for y in bin(hi[1], col)..=bin(lo[1], col) {
					bins[x * 32 + y].push(j);
				}
			}
		}
		for (tri, t) in g.tris.chunks_exact(9).enumerate() {
			let min = |k: usize| t[k].min(t[k + 3]).min(t[k + 6]) as f64;
			let max = |k: usize| t[k].max(t[k + 3]).max(t[k + 6]) as f64;
			let (x0, x1, y0, y1) = (min(0), max(0), min(1), max(1));
			for x in bin(x1, row)..=bin(x0, row) {
				for y in bin(y1, col)..=bin(y0, col) {
					for &j in &bins[x * 32 + y] {
						let (i, lo, hi, sweep, wall_only, stitch) = &group[j];
						if masks[*i] & 3 == 3 || masks[*i] & 12 == 12 || x1 < lo[0] || x0 > hi[0] || y1 < lo[1] || y0 > hi[1] {
							continue;
						}
						let face = std::array::from_fn(|m| std::array::from_fn(|k| t[3 * m + k] as f64));
						if let Some([forward, reverse]) = stitch {
							masks[*i] |= forward.stitch_mask(face) | (reverse.stitch_mask(face) << 2);
						} else if *wall_only {
							if sweep.wall(face) {
								masks[*i] = 3;
							}
						} else {
							masks[*i] |= if tri < g.stats.terrain_tris { sweep.terrain(face) } else { sweep.blocked(face, RADIUS) };
						}
					}
				}
			}
		}
	}
	let clear = |m: u8| m & 3 != 3 && m & 12 != 12;
	eprintln!("map {map}: collision rejected {} connectors", masks.iter().filter(|&&m| !clear(m)).count());
	Ok(masks.into_iter().map(clear).collect())
}
