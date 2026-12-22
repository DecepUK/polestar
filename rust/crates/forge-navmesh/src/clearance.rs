//! Sweep a vertical body along a fall or a walking connector. In coordinates
//! along and across the link, clip each face to the swept strip. Height above
//! the feet is quadratic along an edge, so its extrema include the vertex of
//! that quadratic as well as both ends. This also handles vertical faces.
type Point = [f64; 3];
pub const RADIUS: f64 = 0.25;
const JUMP: f64 = 1.6;

pub struct Sweep {
	start: Point,
	dx: f64,
	dy: f64,
	len: f64,
	rise: f64,
	fall: bool,
}

impl Sweep {
	pub fn new(a: Point, b: Point, fall: bool) -> Self {
		let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
		Self { start: a, dx, dy, len: dx.hypot(dy), rise: b[2] - a[2], fall }
	}

	/// A split edge can have exactly coincident endpoints. Sweep the
	/// body footprint there rather than passing a zero-length chord.
	pub fn stitch(mut a: Point, mut b: Point) -> [Self; 2] {
		let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
		let len = dx.hypot(dy);
		if len < 1e-6 {
			a[0] -= RADIUS;
			b[0] += RADIUS;
		} else {
			// Include a wall flush with either rim despite f32 endpoint rounding.
			for (i, d) in [dx, dy].into_iter().enumerate() {
				a[i] -= d / len * 0.002;
				b[i] += d / len * 0.002;
			}
		}
		[Self::new(a, b, false), Self::new(b, a, false)]
	}

	pub fn stitch_mask(&self, face: [Point; 3]) -> u8 {
		if self.wall(face) {
			3
		} else {
			self.blocked(face, RADIUS)
		}
	}

	// Bits 0 and 1 mark blocked trajectories, first at normal speed and
	// then with a low jump. A *single* trajectory must clear every face.
	pub fn blocked(&self, face: [Point; 3], radius: f64) -> u8 {
		self.check(face, radius, false, false)
	}

	/// Terrain can sit above a simplified floor at either end of a slope.
	/// Taper this allowance to zero within the first and last yard. Never
	/// apply it to a model, an interior slab, or a wall.
	pub fn terrain(&self, face: [Point; 3]) -> u8 {
		self.check(face, RADIUS, false, true)
	}

	/// Reviewed stair and ledge chains follow the supported steps rather
	/// than a free fall. Reject walls through the upper walking level,
	/// leaving the risers themselves and the takeoff floor intact.
	pub fn wall(&self, face: [Point; 3]) -> bool {
		let [a, b, c] = face;
		let u: [f64; 3] = std::array::from_fn(|i| b[i] - a[i]);
		let v: [f64; 3] = std::array::from_fn(|i| c[i] - a[i]);
		let nx = u[1] * v[2] - v[1] * u[2];
		let ny = u[2] * v[0] - v[2] * u[0];
		let nz = u[0] * v[1] - v[0] * u[1];
		// A recording can join two sightings on different storeys. A
		// deck between them invalidates the straight connector even if
		// an actual player could take the stairs between those sightings.
		if self.fall && nz.abs() > nx.hypot(ny) && face.iter().all(|q| q[2] < self.start[2] - 1.8 && q[2] > self.start[2] + self.rise + 1.8) {
			let chord = Self { fall: false, ..*self };
			return chord.blocked(face, RADIUS) & 1 != 0;
		}
		// A 75 degree face is a wall. A sloping stair is support.
		nz.abs() < nx.hypot(ny) * 0.268 && self.check(face, RADIUS, true, false) != 0
	}

	fn check(&self, face: [Point; 3], radius: f64, reviewed: bool, terrain: bool) -> u8 {
		if self.len < 1e-6 {
			return 3;
		}
		let mut p = [[0.; 3]; 8];
		for (i, [x, y, z]) in face.into_iter().enumerate() {
			let (x, y) = (x - self.start[0], y - self.start[1]);
			p[i] = [(x * self.dx + y * self.dy) / (self.len * self.len), (x * self.dy - y * self.dx) / self.len, z - self.start[2]];
		}
		let mut n = 3;
		let inset = if reviewed { (0.5 / self.len).min(0.25) } else { 0. };
		for (axis, sign, limit) in [(0, -1., -inset), (0, 1., 1. - inset), (1, -1., radius), (1, 1., radius)] {
			let mut out = [[0.; 3]; 8];
			let mut count = 0;
			let mut a = p[n - 1];
			for &b in &p[..n] {
				let (u, v) = (a[axis] * sign - limit, b[axis] * sign - limit);
				if (u > 0.) != (v > 0.) {
					out[count] = std::array::from_fn(|k| a[k] + (b[k] - a[k]) * u / (u - v));
					count += 1;
				}
				if v <= 0. {
					out[count] = b;
					count += 1;
				}
				a = b;
			}
			if count == 0 {
				return 0;
			}
			n = count;
			p = out;
		}
		if reviewed {
			let floor = self.rise.max(0.);
			// A wall can be split diagonally between two triangles. Its
			// upper corner may lie outside the strip even as its lower
			// half spans the entire body on the way down.
			// A lower riser entirely below the takeoff by a body height
			// can cross the chord even though a jumper passes above it.
			let reaches_lip = face.iter().any(|q| q[2] >= self.start[2] - 1.8);
			return if p[..n].iter().any(|q| q[2] > floor + 1.8 || (self.fall && reaches_lip && q[2] > q[0] * self.rise + 1.8))
				&& p[..n].iter().any(|q| q[2] < q[0] * self.rise + if self.fall { 1.8 } else { 0.82 })
			{
				3
			} else {
				0
			};
		}
		let mut mask = 0;
		for (bit, jump) in [(1, 0.), (2, JUMP)] {
			// Set the apex above the takeoff floor, including on deep falls.
			let lift = if self.fall { 2. * (jump + (jump * (jump - self.rise)).sqrt()) } else { 4. * jump };
			let quadratic = if self.fall { -self.rise } else { 0. } + lift;
			let linear = if self.fall { 0. } else { -self.rise } - lift;
			let relative = |t: f64, z: f64| z + t * (linear + quadratic * t);
			let (mut lo, mut hi) = (f64::INFINITY, f64::NEG_INFINITY);
			let [mut t, _, mut z] = p[n - 1];
			for &[u, _, w] in &p[..n] {
				let h = relative(u, w);
				lo = lo.min(h);
				let support = if terrain { 0.65 * (1. - self.len * u.min(1. - u)).max(0.) } else { 0. };
				hi = hi.max(h - support);
				if quadratic > 0. && (u - t).abs() > 1e-9 {
					let slope = (w - z) / (u - t);
					let v = -(slope + linear) / (2. * quadratic);
					if v > t.min(u) && v < t.max(u) {
						lo = lo.min(relative(v, z + slope * (v - t)));
					}
				}
				(t, z) = (u, w);
			}
			// Leave room for floor quantisation and the supported takeoff lip.
			if lo <= 1.8 && hi > 0.20 {
				mask |= bit;
			}
		}
		mask
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	#[test]
	fn jump_needs_a_clear_landing_and_headroom() {
		let walk = Sweep::new([0.; 3], [6., 0., 0.], false);
		let wall = |x, h| [[x, -1., 0.], [x, 1., 0.], [x, 0., h]];
		for h in [1.447, 0.670, 1.340, 0.879, 1.6] {
			assert_eq!(walk.blocked(wall(3., h), RADIUS), 1);
		}
		assert_eq!(walk.blocked(wall(3., 1.81), RADIUS), 3);
		assert_eq!(walk.blocked(wall(5.99, 1.), RADIUS), 3);
		assert_eq!(walk.blocked([[2., -1., 2.], [4., -1., 2.], [3., 1., 2.]], RADIUS), 2);
	}
	#[test]
	fn a_recording_cannot_cut_a_deck_or_the_lower_half_of_a_split_wall() {
		let fall = Sweep::new([0., 0., 10.], [6., 0., 0.], true);
		assert!(fall.wall([[1., -1., 5.], [5., -1., 5.], [3., 1., 5.]]));
		assert!(fall.wall([[3., -1., 4.], [3., 1., 4.], [3., 0., 10.]]));
		assert!(fall.wall([[3., -1., 4.], [3., 1., 4.], [3., 0., 8.4]]));
		assert!(!fall.wall([[4., -1., 3.], [4., 1., 3.], [4., 0., 5.8]]));
		assert!(!fall.wall([[0., -1., 10.], [0., 1., 10.], [1., 0., 10.]]));
	}

	#[test]
	fn a_wall_beside_the_centre_line_still_blocks_the_body() {
		let walk = Sweep::new([0.; 3], [6., 0., 0.], false);
		let face = [[3., 0.15, 0.], [3., 0.15, 4.], [3., 1., 0.]];
		assert_eq!(walk.blocked(face, 0.), 0);
		assert_eq!(walk.blocked(face, RADIUS), 3);
	}

	#[test]
	fn late_slab_and_clear_launch_lip() {
		let fall = Sweep::new([0., 0., 10.], [2., 0., -18.], true);
		let slab = |x, z| [[x, -1., z], [x, 1., z], [x + 1., 0., z]];
		assert_eq!(fall.blocked(slab(1.7, -15.), RADIUS), 3);
		assert_eq!(fall.blocked(slab(-0.9, 10.), RADIUS), 0);
		assert_eq!(fall.blocked(slab(0., 10.), RADIUS), 3);
	}
}
