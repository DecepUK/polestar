#pragma once
#include <cstdint>

// Both builds follow the same floors and use the same corner and width checks.
// The CPU reads wall ranges only to explain a missing link.
#ifdef __CUDACC__
#define WALK_HD __host__ __device__ inline
#else
#define WALK_HD inline
#endif

namespace pw {
using Tick = int64_t;
constexpr Tick Q = 20000000; // ticks per 25/12 yard cell
constexpr int SIDE = 16384, TILE = 256, N = TILE * TILE, MAX_RADII = 8;
constexpr double UNKNOWN = 1e30, BODY_HEIGHT = 1.6;
constexpr uint8_t BLOCKED = 128, STEEP = 64, SWIM = 16, NO_LINK = 255;

// Keep the ceiling beside its floor so both builds check the same headroom.
struct Entry {
	float z, ceiling;
	uint8_t flags, slope, tslope, falls;
	uint8_t links[8];
};
static_assert(sizeof(Entry) == 20);
struct View {
	const uint32_t *first;
	const Entry *entries;
};
struct Column {
	const Entry *e;
	int n; // -2 outside, -1 missing tile, 0 empty column
};

enum Reason : uint8_t {
	Walk,
	Outside,
	MissingTile,
	Empty,
	Ambiguous,
	Height,
	Blocked,
	Water,
	SteepFace,
	SteepLink,
	Jump,
	Climb,
	Drop,
	UnknownClass,
	MissingLink,
	ReverseMissing,
	WrongFloor,
	InvalidLink,
	Corner,
	NoDirection,
	// More specific reasons for a closed step.
	Wall,
	CornerWall,
	WallHint,
	Clearance,
	HeightGap,
	BlockedStep
};
struct Cell {
	int i, j;
};
struct Ends {
	Cell a, b;
};
struct Segment {
	Tick i, j, I, J;
	double z, Z;
};
struct Shift {
	int32_t i, j;
};
struct Query {
	Segment s;
	Shift shift[MAX_RADII];
	int atlas;
};
struct Policy {
	double tolerance;
	int radii;
	bool literal, connect;
};

struct Result {
	int16_t i, j; // failed column, or final column on success
	uint16_t steps, slopes, ties;
	int8_t d, first, layer; // failing direction, initial and last good layer
	Reason reason;
	uint8_t cornerMask, seam, phase; // phase 0 line, 1 start connector, 2 end connector
};
struct Answer {
	Result center, side;
	uint32_t work; // successful steps on all lines and joins
	uint16_t pass;
	int8_t failed; // first rejected nonzero offset in input order
};

WALK_HD int sign(Tick n) {
	return (n > 0) - (n < 0);
}
WALK_HD Tick mag(Tick n) {
	return n < 0 ? -n : n;
}
WALK_HD int di(int d) {
	return d == 0 || d == 1 || d == 7 ? 1 : d == 3 || d == 4 || d == 5 ? -1 : 0;
}
WALK_HD int dj(int d) {
	return d > 0 && d < 4 ? 1 : d > 4 ? -1 : 0;
}
WALK_HD int direction(int i, int j) {
	return i > 0 ? (j > 0 ? 1 : j < 0 ? 7 : 0) : i < 0 ? (j > 0 ? 3 : j < 0 ? 5 : 4) : (j > 0 ? 2 : 6);
}
WALK_HD int owner(Tick u, Tick v, bool literal) {
	// On a boundary, use the cell the line crosses. Literal mode also
	// includes the cell that owns the endpoint itself.
	return int(u / Q - (u < 0 && u % Q != 0)) - int(!literal && u % Q == 0 && v < u);
}
WALK_HD Ends ends(const Segment &s, bool literal) {
	return {{owner(s.i, s.I, literal), owner(s.j, s.J, literal)},
	    {owner(s.I, s.i, literal), owner(s.J, s.j, literal)}};
}
WALK_HD Column column(const View *grid, int i, int j) {
	if (unsigned(i) >= SIDE || unsigned(j) >= SIDE) return {nullptr, -2};
	const View &t = grid[(j >> 8) * 64 + (i >> 8)];
	if (!t.first) return {nullptr, -1};
	int k = (j & 255) * 256 + (i & 255);
	uint32_t a = t.first[k], b = t.first[k + 1];
	return {b != a ? t.entries + a : nullptr, int(b - a)};
}
WALK_HD Reason unavailable(int n) {
	return n == -2 ? Outside : n == -1 ? MissingTile : Empty;
}
WALK_HD Reason surface(const Entry &e) {
	if (e.flags & SWIM) return Water;
	if (e.flags & BLOCKED) return Blocked;
	if ((e.flags & STEEP) || e.slope > 50 || e.tslope > 50) return SteepFace;
	return Walk;
}
WALK_HD Reason anchor(Column a, double z, double tol, int &layer) {
	if (a.n <= 0) return unavailable(a.n);
	int open = 0, fit = -1;
	for (int k = 0; k < a.n; ++k) {
		const Entry &e = a.e[k];
		if (e.flags & BLOCKED) continue;
		++open;
		const double delta = e.z - z;
		if (z == UNKNOWN || (delta >= -tol && delta <= tol)) {
			if (fit >= 0) return Ambiguous; // never choose between plausible storeys
			fit = k;
		}
	}
	if (!open) return Blocked;
	if (fit < 0) return Height;
	layer = fit;
	return surface(a.e[fit]);
}
WALK_HD Reason linkClass(int code) {
	switch (code >> 5) {
	case 0:
	case 7: return Walk;
	case 1: return SteepLink;
	case 2: return Water;
	case 3: return Jump;
	case 6: return Climb;
	default: return UnknownClass;
	}
}
struct Move {
	Reason why;
	int layer;
	bool slope;
};

WALK_HD Move edge(Column a, int u, int d, Column b) {
	const Entry &from = a.e[u];
	const uint8_t code = from.links[d];
	if (b.n < 0) return {unavailable(b.n), -1, false};
	if (code == NO_LINK) {
		if (from.falls & (1u << d)) return {Drop, -1, false};
		return {b.n == 0 ? Empty : MissingLink, -1, false};
	}
	const int v = code & 31;
	if (v >= b.n) return {InvalidLink, -1, false};
	Reason why = linkClass(code);
	if (why != Walk) return {why, -1, false};
	const Entry &to = b.e[v];
	why = surface(to);
	if (why != Walk) return {why, -1, false};
	const uint8_t back = to.links[d ^ 4];
	if (back == NO_LINK) return {ReverseMissing, -1, false};
	if ((back & 31) >= a.n) return {InvalidLink, -1, false};
	if ((back & 31) != u) return {WrongFloor, -1, false};
	why = linkClass(back);
	if (why != Walk) return {why, -1, false};
	double roof = from.ceiling < to.ceiling ? from.ceiling : to.ceiling;
	double floor = from.z > to.z ? from.z : to.z;
	if (roof - floor < BODY_HEIGHT) return {Clearance, -1, false};
	return {Walk, v, (code >> 5) == 7 || (back >> 5) == 7};
}

// Ordinary moves through both side columns must agree with the diagonal's
// destination. Side tests never substitute for a missing diagonal.
WALK_HD int via(Column a, int u, int d, Column b, int e, Column c) {
	Move m = edge(a, u, d, b);
	if (m.why != Walk) return -1;
	Move n = edge(b, m.layer, e, c);
	return n.why == Walk ? n.layer : -1;
}
WALK_HD Result trace(
    const View *grid, const Segment &s, Ends cells, double tolerance, int forcedStart = -1, int forcedEnd = -1) {
	int i = cells.a.i, j = cells.a.j;
	const int I = cells.b.i, J = cells.b.j;
	Result r{};
	r.d = r.first = r.layer = -1;
	r.i = int16_t(i);
	r.j = int16_t(j);
	r.seam = (s.i == s.I && s.i % Q == 0) || (s.j == s.J && s.j % Q == 0);
	Column a = column(grid, i, j);
	int u = forcedStart;
	if (u < 0) {
		r.reason = anchor(a, s.z, tolerance, u);
		if (r.reason != Walk) return r;
	} else if (u >= a.n) {
		r.reason = InvalidLink;
		return r;
	}
	r.first = r.layer = int8_t(u);
	if (unsigned(I) >= SIDE || unsigned(J) >= SIDE) {
		r.i = int16_t(I);
		r.j = int16_t(J);
		r.reason = Outside;
		return r;
	}
	// The sign of this difference tells us which boundary comes first.
	// Its magnitude stays below 2^63 since each axis spans at most
	// 16384 cells and 16384 * Q * Q fits in a signed 64-bit integer.
	const int sx = sign(I - i), sy = sign(J - j);
	const Tick dx = mag(s.I - s.i), dy = mag(s.J - s.j);
	const Tick toX = mag(Tick(i + (sx > 0)) * Q - s.i);
	const Tick toY = mag(Tick(j + (sy > 0)) * Q - s.j);
	Tick error = toX * dy - toY * dx;
	while (i != I || j != J) {
		const int x = i != I && (j == J || error <= 0) ? sx : 0;
		const int y = j != J && (i == I || error >= 0) ? sy : 0;
		const int d = direction(x, y);
		Column b = column(grid, i + x, j + y);
		Move m = edge(a, u, d, b);
		r.i = int16_t(i + x);
		r.j = int16_t(j + y);
		if (x && y) {
			++r.ties;
			const int h = x > 0 ? 0 : 4, v = y > 0 ? 2 : 6;
			const Column eastWest = column(grid, i + x, j), northSouth = column(grid, i, j + y);
			int byI = via(a, u, h, eastWest, v, b);
			int byJ = via(a, u, v, northSouth, h, b);
			int mask = int(m.why == Walk) | (int(byI >= 0) << 1) | (int(byJ >= 0) << 2);
			// Name a gap in either required side column before diagnosing the corner.
			if ((m.why == Walk || m.why == MissingLink) && (eastWest.n <= 0 || northSouth.n <= 0)) {
				bool horizontal = eastWest.n <= northSouth.n;
				r.reason = unavailable(horizontal ? eastWest.n : northSouth.n);
				r.i = int16_t(horizontal ? i + x : i);
				r.j = int16_t(horizontal ? j : j + y);
				r.d = int8_t(horizontal ? h : v);
				r.cornerMask = uint8_t(mask);
				return r;
			}
			if (m.why == Walk && (byI != m.layer || byJ != m.layer))
				m.why = (byI >= 0 && byI != m.layer) || (byJ >= 0 && byJ != m.layer) ? WrongFloor : Corner;
			if (m.why != Walk) r.cornerMask = uint8_t(mask);
		}
		if (m.why != Walk) {
			r.reason = m.why;
			r.d = int8_t(d);
			return r;
		}
		++r.steps;
		r.slopes += m.slope;
		i += x;
		j += y;
		u = m.layer;
		r.layer = int8_t(u);
		a = b;
		// Only update while both axes still need crossings. Once one axis
		// ends its residual could grow without bound, but isn't used again.
		if (i != I && j != J) {
			if (x) error += Q * dy;
			if (y) error -= Q * dx;
		}
	}
	int target = forcedEnd;
	if (target < 0) {
		r.reason = anchor(a, s.Z, tolerance, target);
		// A bad height estimate alone is not proof of a different storey.
		if (target >= 0 && target != u) r.reason = WrongFloor;
	} else if (target != u)
		r.reason = WrongFloor;
	return r;
}

WALK_HD Answer evaluate(const View *pages, const Query &q, Policy p) {
	const View *grid = pages + q.atlas;
	Answer out{};
	out.failed = -1;
	out.side.d = out.side.first = out.side.layer = -1;
	const Segment &s = q.s;
	const Ends main = ends(s, p.literal);
	out.center = trace(grid, s, main, p.tolerance);
	out.work = out.center.steps;
	for (int k = 0; k < 2 * p.radii; ++k) {
		const int sign = (k & 1) ? 1 : -1;
		const Tick x = sign * q.shift[k / 2].i, y = sign * q.shift[k / 2].j;
		Segment t{s.i + x, s.j + y, s.I + x, s.J + y, s.z, s.Z};
		const Ends side = ends(t, p.literal);
		Result r = trace(grid, t, side, p.tolerance);
		out.work += r.steps;
		if (s.i == s.I && s.j == s.J && r.reason == Walk) r.reason = NoDirection;
		if (p.connect && out.center.reason == Walk && r.reason == Walk) {
			// Connect both ends to the center on the same floors.
			// Picking the nearest height can skip a fence or an overpass.
			Result a =
			    trace(grid, {s.i, s.j, t.i, t.j, 0, 0}, {main.a, side.a}, p.tolerance, out.center.first, r.first);
			out.work += a.steps;
			if (a.reason != Walk) {
				r = a;
				r.phase = 1;
			} else {
				Result b = trace(
				    grid, {s.I, s.J, t.I, t.J, 0, 0}, {main.b, side.b}, p.tolerance, out.center.layer, r.layer);
				out.work += b.steps;
				if (b.reason != Walk) {
					r = b;
					r.phase = 2;
				}
			}
		}
		if (r.reason == Walk)
			out.pass |= uint16_t(1u << k);
		else if (out.failed < 0) {
			out.failed = int8_t(k);
			out.side = r;
		}
	}
	return out;
}
} // namespace pw
#undef WALK_HD
