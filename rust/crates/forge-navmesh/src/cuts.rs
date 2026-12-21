//! Apply the same reviewed boundaries to local edges, tile portals and explicit links.
use forge_nav::pack::cuts::{cuts, Cut};

pub fn for_map(map: u32) -> Vec<Cut> {
	cuts().into_iter().filter(|c| c.map == map).collect()
}

pub fn blocked(cuts: &[Cut], a: [f64; 3], b: [f64; 3]) -> bool {
	cuts.iter().any(|c| c.blocks(a, b))
}

#[cfg(test)]
mod tests {
	use super::*;
	#[test]
	fn swamp_temple_wall_only_blocks_the_upper_walk() {
		let cuts = for_map(0);
		let a = [-10588.758, -3173.360, 24.112];
		let b = [-10614.569, -3149.450, 29.035];
		assert!(blocked(&cuts, a, b) && blocked(&cuts, b, a));
		assert!(!blocked(&cuts, [a[0], a[1], 7.], [b[0], b[1], 7.]));
	}

	#[test]
	fn wall_applies_in_both_directions_only_on_its_floor() {
		let cuts = for_map(0);
		let a = [2900., -2620., 95.];
		let b = [2910., -2620., 95.];
		assert!(blocked(&cuts, a, b) && blocked(&cuts, b, a));
		assert!(!blocked(&cuts, [2900., -2620., 130.], [2910., -2620., 130.]));
		let cuts = for_map(1);
		let a = [3820., -4726., 225.];
		let b = [3820., -4729., 229.];
		assert!(blocked(&cuts, a, b) && !blocked(&cuts, b, a));
	}
}
