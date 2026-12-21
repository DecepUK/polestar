#pragma once
#include "trace.hpp"
#include <zlib.h>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

// Read linked PNAV v4 tiles and PNWL v1 walls as defined in grid/format.js.
// Decompress the files in memory.
namespace pw {
using std::string;
using std::vector;
using Bytes = vector<uint8_t>;
constexpr size_t MiB = 1024 * 1024;
constexpr size_t FIRST_BYTES = (N + 4) * sizeof(uint32_t);
constexpr size_t HEADER = 32 + 512 + N;
constexpr size_t MAX_RAW = 96 * MiB;

inline uint32_t key(int c, int col, int row) {
	return uint32_t(c) * 4096u + row * 64 + col;
}
inline string tilePath(const string &root, uint32_t k) {
	return root + "/tiles/" + std::to_string(k >> 12) + "/" + std::to_string(k & 63) + "_" +
	       std::to_string((k >> 6) & 63);
}
inline uint32_t word(const uint8_t *p) {
	return uint32_t(p[0]) | (uint32_t(p[1]) << 8) | (uint32_t(p[2]) << 16) | (uint32_t(p[3]) << 24);
}
inline uint16_t half(const uint8_t *p) {
	return p[0] | (p[1] << 8);
}
inline float real(const uint8_t *p) {
	uint32_t bits = word(p);
	float value;
	static_assert(sizeof(value) == sizeof(bits) && std::numeric_limits<float>::is_iec559);
	std::memcpy(&value, &bits, 4);
	return value;
}
inline void require(bool test, const string &what) {
	if (!test) throw std::runtime_error(what);
}
inline void require(bool test, const char *what) {
	if (!test) throw std::runtime_error(what);
}
inline uint32_t rawSize(const string &path) {
	std::ifstream f(path, std::ios::binary);
	if (!f && !std::filesystem::exists(path)) return 0;
	uint8_t bytes[4]{};
	f.seekg(-4, std::ios::end);
	f.read(reinterpret_cast<char *>(bytes), 4);
	uint32_t size = word(bytes);
	require(f && size >= 12 && size <= MAX_RAW, "Invalid gzip size for " + path);
	return size;
}
inline Bytes inflateFile(const string &path, uint32_t length) {
	std::ifstream f(path, std::ios::binary | std::ios::ate);
	const auto size = f.tellg();
	require(size >= 18 && size <= std::streamoff(MAX_RAW), "Invalid gzip file " + path);
	Bytes gz(size, 0), raw(length);
	f.seekg(0);
	f.read(reinterpret_cast<char *>(gz.data()), size);
	require(bool(f), "Cannot read " + path);
	z_stream z{};
	z.next_in = gz.data();
	z.avail_in = uInt(gz.size());
	z.next_out = raw.data();
	z.avail_out = uInt(raw.size());
	require(inflateInit2(&z, 16 + MAX_WBITS) == Z_OK, "Cannot start gzip reader");
	int rc = inflate(&z, Z_FINISH);
	inflateEnd(&z);
	require(
	    rc == Z_STREAM_END && z.total_in == gz.size() && z.total_out == raw.size(), "Corrupt gzip file " + path);
	return raw;
}
struct Tile {
	vector<uint32_t> first;
	vector<Entry> spans;
	size_t bytes() const { return FIRST_BYTES + spans.size() * sizeof(Entry); }
	View view() const { return {first.data(), spans.data()}; }
};

inline Tile loadTile(const string &base, uint32_t k, uint32_t size) {
	const string path = base + ".nav.gz";
	const auto raw = inflateFile(path, size);
	const uint8_t *p = raw.data();
	require(size >= HEADER && word(p) == 0x564e4150 && word(p + 4) == 4 && word(p + 8) == k >> 12 &&
	            half(p + 12) == (k & 63) && half(p + 14) == ((k >> 6) & 63) && word(p + 28) == 1,
	    "Expected linked PNAV v4 with matching coordinates in " + path);
	size_t n = word(p + 16), m = word(p + 20);
	const size_t padded = (2 * m + 3) & ~size_t(3);
	require(n <= N * 31 && m <= n * 8 && word(p + 24) <= n && HEADER + 23 * n + 4 * m + padded == raw.size(),
	    "Bad nav layout " + path);
	const uint8_t *count = p + 544, *z = p + HEADER, *ceil = z + 4 * n;
	const uint8_t *from = ceil + 8 * n, *to = from + 4 * m, *flags = to + padded;
	const uint8_t *slope = flags + n, *links = slope + n, *tslope = links + 8 * n;
	Tile t;
	t.first.resize(N + 4);
	t.spans.resize(n);
	for (int i = 0; i < N; ++i) {
		if (count[i] > 31) throw std::runtime_error("Too many layers in " + path);
		t.first[i + 1] = t.first[i] + count[i];
	}
	require(t.first[N] == n, "Bad column totals " + path);
	for (size_t j = 0; j < n; ++j) {
		Entry &e = t.spans[j];
		e.z = real(z + 4 * j);
		e.ceiling = real(ceil + 4 * j);
		e.flags = flags[j];
		e.slope = slope[j];
		e.tslope = tslope[j];
		e.falls = 0;
		// An open sky has a positive infinite ceiling. A dry, usable entry
		// must fit a standing player even before any move is attempted.
		if (!std::isfinite(e.z) || !(e.ceiling >= e.z) ||
		    (!(e.flags & (SWIM | BLOCKED)) && double(e.ceiling) - e.z < BODY_HEIGHT))
			throw std::runtime_error("Invalid surface height " + path);
		if (e.slope > 90 || e.tslope > 90) throw std::runtime_error("Invalid slope " + path);
		std::memcpy(e.links, links + 8 * j, 8);
	}
	for (int i = 0; i < N; ++i) {
		for (auto k = t.first[i] + 1; k < t.first[i + 1]; ++k) {
			if (t.spans[k - 1].z > t.spans[k].z) throw std::runtime_error("Unsorted floors " + path);
		}
	}
	for (size_t j = 0; j < m; ++j) {
		uint32_t u = word(from + 4 * j), target = half(to + 2 * j), offset = target >> 5;
		int x = int(offset / 25) - 12, y = int(offset % 25) - 12;
		if (u >= n || offset >= 625 || (target & 31) == 31 || (!x && !y) || (x && y && std::abs(x) != std::abs(y)))
			throw std::runtime_error("Invalid fall record " + path);
		const int d = direction(x, y);
		if (t.spans[u].links[d] != NO_LINK || (t.spans[u].falls & (1u << d)))
			throw std::runtime_error("Conflicting fall record " + path);
		t.spans[u].falls |= uint8_t(1u << d);
	}
	return t;
}

struct Walls {
	vector<uint32_t> at;
	vector<float> lo, hi;
	uint64_t stamp = 0;
	size_t bytes() const { return at.size() * 4 + lo.size() * 8; }
};
inline Walls loadWalls(const string &base, uint32_t size) {
	const string path = base + ".walls.gz";
	if (!size) return {};
	const auto raw = inflateFile(path, size);
	auto p = raw.data();
	const size_t w = word(p + 8);
	require(word(p) == 0x4c574e50 && word(p + 4) == 1 && 12 + 4 * N + 8 * w == size, "Bad PNWL v1 layout " + path);
	Walls walls;
	walls.at.resize(4 * N + 1);
	// Keep an empty, present wall page distinct from an absent wall file.
	for (int k = 0; k < 4 * N; ++k) walls.at[k + 1] = walls.at[k] + p[12 + k];
	require(walls.at.back() == w, "Bad wall counts " + path);
	walls.lo.resize(w);
	walls.hi.resize(w);
	for (size_t r = 0; r < w; ++r) {
		walls.lo[r] = real(p + 12 + 4 * N + 4 * r);
		walls.hi[r] = real(p + 12 + 4 * N + 4 * w + 4 * r);
		if (!std::isfinite(walls.lo[r]) || !std::isfinite(walls.hi[r]) || walls.lo[r] > walls.hi[r])
			throw std::runtime_error("Bad wall range " + path);
	}
	return walls;
}

// A wall is positive evidence only if a sampled half-line actually intersects
// the body interval. Do not equate no link, a missing tile or a fall with a wall.
class WallCache {
	const string root;
	std::unordered_map<uint32_t, Walls> cache;
	uint64_t clock = 0;
	size_t used = 0;
	Walls &get(uint32_t k) {
		auto it = cache.find(k);
		if (it == cache.end()) {
			const auto base = tilePath(root, k);
			Walls w = loadWalls(base, rawSize(base + ".walls.gz"));
			++loads;
			while (!cache.empty() && used + w.bytes() > 160 * MiB) {
				auto old = std::min_element(
				    cache.begin(), cache.end(), [](auto &a, auto &b) { return a.second.stamp < b.second.stamp; });
				used -= old->second.bytes();
				cache.erase(old);
			}
			used += w.bytes();
			it = cache.emplace(k, std::move(w)).first;
		}
		it->second.stamp = ++clock;
		return it->second;
	}

  public:
	size_t loads = 0;
	explicit WallCache(const string &path) : root(path) {}
	// Load wall data only for failed walks. Read one tile at a time
	// if the whole group would exceed the cache limit.
	template <class Parallel> void preload(const vector<uint32_t> &keys, Parallel parallel) {
		struct Page {
			uint32_t id, size;
			Walls contents;
		};
		vector<Page> pages;
		size_t bytes = used;
		for (auto k : keys) {
			if (cache.find(k) != cache.end()) continue;
			auto size = rawSize(tilePath(root, k) + ".walls.gz");
			bytes += size ? size + 12 * N : 0;
			if (bytes > 160 * MiB) return;
			pages.push_back({k, size, {}});
		}
		parallel(pages.size(), [&](size_t a, size_t b) {
			for (size_t j = a; j < b; ++j) {
				auto &p = pages[j];
				p.contents = loadWalls(tilePath(root, p.id), p.size);
			}
		});
		for (auto &p : pages) {
			p.contents.stamp = ++clock;
			used += p.contents.bytes();
			++loads;
			cache.emplace(p.id, std::move(p.contents));
		}
	}
	struct Hit {
		bool source = false, target = false, both = false, missing = false;
	};
	Hit scan(int c, int i, int j, int d, double z, double Z) {
		Hit result;
		auto test = [&](int a, int b, int h) {
			Walls &w = get(key(c, a >> 8, b >> 8));
			if (w.at.empty()) {
				result.missing = true;
				return;
			}
			int u = 4 * ((b & 255) * 256 + (a & 255)) + h;
			for (auto v = w.at[u]; v < w.at[u + 1]; ++v) {
				bool source = w.lo[v] < z + BODY_HEIGHT && w.hi[v] > z + 1.0;
				bool target = w.lo[v] < Z + BODY_HEIGHT && w.hi[v] > Z + 1.0;
				result.source |= source;
				result.target |= target;
				result.both |= source && target;
			}
		};
		int x = di(d), y = dj(d), h = x > 0 ? 0 : 2, v = y > 0 ? 1 : 3;
		if (x) {
			test(i, j, h);
			test(i + x, j, h ^ 2);
		}
		if (y) {
			test(i, j, v);
			test(i, j + y, v ^ 2);
		}
		if (x && y) {
			test(i + x, j, v);
			test(i + x, j + y, v ^ 2);
			test(i, j + y, h);
			test(i + x, j + y, h ^ 2);
		}
		return result;
	}
};

// Use a nearby floor to explain a missing link only when there is one
// possible match. The walk itself always stops at the gap.
inline const char *diagnose(Result &r, int c, const View *grid, WallCache &walls) {
	if (r.reason != MissingLink) return "-";
	const int d = r.d, i = r.i - di(d), j = r.j - dj(d);
	Column a = column(grid, i, j), b = column(grid, r.i, r.j);
	if (!a.e || !b.e || r.layer < 0 || r.layer >= a.n || d < 0 || d >= 8)
		throw std::runtime_error("Closed edge lost its source or target column");
	const Entry &u = a.e[r.layer];
	int open = 0, near = 0, pick = -1;
	double gap = UNKNOWN;
	for (int v = 0; v < b.n; ++v) {
		if (b.e[v].flags & BLOCKED) continue;
		++open;
		double dz = std::abs(double(b.e[v].z) - u.z);
		if (dz <= 1.6) ++near;
		if (dz < gap) {
			gap = dz;
			pick = v;
		}
	}
	const Entry *v = near == 1 ? &b.e[pick] : nullptr;
	auto hit = walls.scan(c, i, j, d, u.z, v ? v->z : UNKNOWN);
	if (v && surface(*v) == Walk && hit.both && !hit.missing && v->links[d ^ 4] == NO_LINK &&
	    !(v->falls & (1u << (d ^ 4)))) {
		r.reason = (d & 1) ? CornerWall : Wall;
		return "both";
	}
	if (hit.source) {
		r.reason = WallHint;
		return hit.both ? "both_weak" : "source";
	}
	if (!open)
		r.reason = BlockedStep;
	else if (!near)
		r.reason = HeightGap;
	else if (near > 1)
		r.reason = Ambiguous;
	else if (v) {
		double roof = std::min(u.ceiling, v->ceiling);
		if (roof - std::max(u.z, v->z) < BODY_HEIGHT)
			r.reason = Clearance;
		else if (d & 1)
			r.reason = Corner;
	}
	return hit.missing ? "unavailable" : hit.target ? "target" : "none";
}
} // namespace pw
