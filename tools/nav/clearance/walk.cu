#include "grid.hpp"
#include <atomic>
#include <charconv>
#include <chrono>
#include <cstdlib>
#include <exception>
#include <iostream>
#include <string_view>
#include <thread>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#endif

namespace pw {
using std::string_view;
using Clock = std::chrono::steady_clock;
inline double ms(Clock::time_point a) {
	return std::chrono::duration<double, std::milli>(Clock::now() - a).count();
}
constexpr int MAX_ROWS = 131072, MAPS = 8, PAGES = MAPS * 4096;
constexpr size_t CACHE_LIMIT = 640 * MiB, BATCH_LIMIT = 576 * MiB;
constexpr uint32_t NONE = 0xffffffff;
struct Stats {
	size_t rows = 0, batches = 0, nav = 0, high = 0, center = 0, envelope = 0, work = 0;
	size_t upload = 0, download = 0, kernels = 0, devicePeak = 0;
	double setup = 0, input = 0, planning = 0, load = 0, h2d = 0, d2h = 0, trace = 0, output = 0, maxKernel = 0;
};

struct Options {
	string root;
	int threads = 4, rows = MAX_ROWS;
	vector<double> offsets{0.5};
	string signedOffsets[MAX_RADII * 2];
	Policy policy{1.0, 1, false, true};
	bool gpu = false, stats = false, pairs = false;
	Tick pad = 0;
};
template <class T> T number(string_view s) {
	if (!s.empty() && s.front() == '+') {
		s.remove_prefix(1);
		require(!s.empty() && s.front() != '-', "Invalid numeric sign");
	}
	T v{};
	auto [p, ec] = std::from_chars(s.data(), s.data() + s.size(), v);
	if (ec != std::errc{} || p != s.data() + s.size() || !std::isfinite(double(v)))
		throw std::runtime_error("Expected a finite number");
	return v;
}
inline double height(string_view s) {
	if (s == "?") return UNKNOWN;
	double z = number<double>(s);
	require(std::abs(z) <= 1e6, "Height outside supported range");
	return z;
}
Options options(int argc, char **argv) {
	Options o;
	for (int i = 1; i < argc; ++i) {
		string_view a(argv[i]);
		auto value = [&]() -> string_view {
			require(i + 1 < argc, "Missing argument after " + string(a));
			return argv[++i];
		};
		if (a == "--grid")
			o.root = value();
		else if (a == "--threads")
			o.threads = number<int>(value());
		else if (a == "--batch")
			o.rows = number<int>(value());
		else if (a == "--z-tol")
			o.policy.tolerance = number<double>(value());
		else if (a == "--gpu")
			o.gpu = true;
		else if (a == "--literal")
			o.policy.literal = true;
		else if (a == "--pairs")
			o.pairs = true;
		else if (a == "--independent")
			o.policy.connect = false;
		else if (a == "--stats")
			o.stats = true;
		else if (a == "--offsets") {
			string_view rest = value();
			o.offsets.clear();
			while (true) {
				size_t comma = rest.find(',');
				double r = std::abs(number<double>(rest.substr(0, comma)));
				require(r == 0 || (r >= 0.000001 && r <= 16), "Radius must be 0 or 0.000001 to 16 yards");
				if (r && std::find(o.offsets.begin(), o.offsets.end(), r) == o.offsets.end()) {
					require(o.offsets.size() < MAX_RADII, "At most eight nonzero radii");
					o.offsets.push_back(r);
				}
				if (comma == string_view::npos) break;
				rest.remove_prefix(comma + 1);
			}
			o.policy.radii = int(o.offsets.size());
		} else if (a == "--help") {
			std::cout << "walk --grid DIR [--threads 1..4] [--offsets 0,0.5] [--z-tol 1]\n"
			          << "            [--literal] [--independent] [--pairs] [--batch 131072] [--stats] [--gpu]\n"
			          << "Read tab-separated key continent wx wy z wx2 wy2 z2. Use ? for an unknown height.\n"
			          << "Each radius tests negative then positive. Offset 0 is always included.\n";
			std::exit(0);
		} else
			throw std::runtime_error("Unknown option " + string(a));
	}
	require(!o.root.empty() && std::filesystem::is_directory(o.root + "/tiles"),
	    "Expected --grid DIR containing tiles/");
	require(
	    o.threads >= 1 && o.threads <= 4 && o.rows >= 1 && o.rows <= MAX_ROWS, "Invalid thread or batch limit");
	require(!o.pairs || o.rows % 2 == 0, "--pairs requires an even batch limit");
	require(o.policy.tolerance >= 0 && o.policy.tolerance <= 10, "Height tolerance must be 0 to 10 yards");
	for (double r : o.offsets) o.pad = std::max(o.pad, Tick(std::ceil(r * Q * 12 / 25)));
	for (int n = 0; n < 2 * o.policy.radii; ++n) {
		char digits[32];
		auto result = std::to_chars(digits, digits + sizeof(digits), o.offsets[n / 2] * ((n & 1) ? 1 : -1));
		o.signedOffsets[n].assign(digits, result.ptr);
	}
	++o.pad; // include either possible incident cell on a tile plane
#ifndef __CUDACC__
	require(!o.gpu, "This binary was built without CUDA");
#endif
	return o;
}

inline Tick coord(string_view s) {
	double x = number<double>(s);
	require(std::abs(x) <= 34000, "Coordinate outside supported range");
	return std::llround((8192.0 - x * 12 / 25) * Q);
}
struct Row {
	string_view name;
	int c;
	Query q;
};
Row parse(string_view line, const Options &o) {
	string_view a[8];
	for (int n = 0; n < 8; ++n) {
		auto sep = line.find('\t');
		require((sep == string_view::npos) == (n == 7), "Expected exactly eight tab-separated columns");
		a[n] = line.substr(0, sep);
		if (n < 7) line.remove_prefix(sep + 1);
	}
	Row row{};
	require(
	    !a[0].empty() && a[0].size() <= 2048 && a[0].find_first_of("\r\n") == string_view::npos, "Invalid key");
	row.name = a[0];
	row.c = number<int>(a[1]);
	require(row.c >= 0 && row.c <= 65535, "Invalid continent");
	Query &q = row.q;
	q.s = {coord(a[3]), coord(a[2]), coord(a[6]), coord(a[5]), height(a[4]), height(a[7])};
	double x = double(q.s.I - q.s.i), y = double(q.s.J - q.s.j);
	// World (-delta wy, delta wx) projects to (+delta j, -delta i).
	double len = std::sqrt(x * x + y * y);
	for (int k = 0; k < o.policy.radii && len > 0; ++k) {
		double scale = o.offsets[k] * Q * 12 / 25 / len;
		q.shift[k] = {int32_t(std::llround(y * scale)), int32_t(std::llround(-x * scale))};
	}
	return row;
}

// Limit each batch by row count and tile size. Follow a narrow strip
// along the line to avoid loading a whole rectangle on long diagonals.
template <class F> void tilesFor(const Segment &s, Tick pad, F add) {
	constexpr Tick unit = 256 * Q;
	auto tile = [](Tick x) { return int(x / unit - (x < 0 && x % unit != 0)); };
	int j0 = std::max(0, tile(std::min(s.j, s.J) - pad)), j1 = std::min(63, tile(std::max(s.j, s.J) + pad));
	for (int j = j0; j <= j1; ++j) {
		Tick lo = std::min(s.i, s.I), hi = std::max(s.i, s.I);
		if (j1 - j0 > 1 && hi - lo > unit) {
			auto cut = [&](Tick t) {
				double f = std::clamp(double(t - s.j) / double(s.J - s.j), 0., 1.);
				return s.i + std::llround(f * (s.I - s.i));
			};
			Tick a = cut(j * unit - pad), b = cut((j + 1) * unit + pad);
			lo = std::min(a, b) - 2;
			hi = std::max(a, b) + 2;
		}
		int i0 = std::max(0, tile(lo - pad)), i1 = std::min(63, tile(hi + pad));
		for (int i = i0; i <= i1; ++i) add(i, j);
	}
}

// Use the caller as one worker. Exceptions rethrow after all workers join.
template <class F> void workers(int count, size_t size, size_t block, F fn) {
	if (!size) return;
	if (count == 1 || size <= block) {
		fn(0, size);
		return;
	}
	std::atomic<size_t> next{0};
	std::exception_ptr errors[4];
	size_t failed[4]{};
	auto work = [&](int id) {
		size_t start = 0;
		try {
			for (;;) {
				start = next.fetch_add(block, std::memory_order_relaxed);
				if (start >= size) break;
				fn(start, std::min(start + block, size));
			}
		} catch (...) {
			failed[id] = start;
			errors[id] = std::current_exception();
			next.store(size);
		}
	};
	vector<std::thread> threads;
	try {
		for (int k = 1; k < count && size > k * block; ++k) threads.emplace_back(work, k);
	} catch (...) {
		for (auto &t : threads) t.join();
		throw;
	}
	work(0);
	for (auto &t : threads) t.join();
	// Report the earliest failed block regardless of thread scheduling.
	int first = -1;
	for (int i = 0; i < count; ++i)
		if (errors[i] && (first < 0 || failed[i] < failed[first])) first = i;
	if (first >= 0) std::rethrow_exception(errors[first]);
}

// The per-batch text buffer owns all key views until output is complete.
// Cap both the number of records and the input bytes for unusually long IDs.
struct Reader {
	size_t lineNo = 0;
	string body;
	vector<size_t> index;
	vector<Row> rows;

	bool read(const Options &o) {
		char line[8192];
		rows.clear();
		body.clear();
		index.clear();
		index.push_back(0);
		body.reserve(o.rows * 128);
		while (index.size() <= size_t(o.rows) && std::cin.getline(line, sizeof(line))) {
			++lineNo;
			string_view s(line, size_t(std::cin.gcount()) - (!std::cin.eof()));
			require(s.find('\0') == string_view::npos, "NUL in input");
			if (!s.empty() && s.back() == '\r') s.remove_suffix(1);
			if (lineNo == 1 &&
			    (s == "key\tcontinent\twx\twy\tz\twx2\twy2\tz2" || s == "key\tc\twx\twy\tz\twx2\twy2\tz2"))
				continue;
			body += s;
			index.push_back(body.size());
			if (body.size() >= 32 * MiB && (!o.pairs || index.size() % 2 == 1)) break;
		}
		require(
		    !std::cin.bad() && (!std::cin.fail() || std::cin.eof()), "Unreadable input or row over 8190 bytes");
		size_t n = index.size() - 1;
		if (!n) return false;
		require(!o.pairs || n % 2 == 0, "--pairs requires two consecutive rows per turn");
		rows.resize(n);
		const string_view data(body);
		workers(o.threads, n, 1024, [&](size_t a, size_t b) {
			for (size_t j = a; j < b; ++j) {
				try {
					rows[j] = parse(data.substr(index[j], index[j + 1] - index[j]), o);
				} catch (const std::runtime_error &e) {
					throw std::runtime_error("Row " + std::to_string(lineNo - n + j + 1) + " failed. " + e.what());
				}
			}
		});
		return true;
	}
};

struct Resident {
	Tile t;
	uint64_t stamp = 0;
	View device{};
};

#ifdef __CUDACC__
inline void cudaCheck(cudaError_t code) {
	if (code != cudaSuccess) throw std::runtime_error(string("CUDA failed. ") + cudaGetErrorString(code));
}
__global__ void sweep(const View *grid, const Query *q, Answer *a, int n, Policy p) {
	int i = blockDim.x * blockIdx.x + threadIdx.x;
	if (i < n) a[i] = evaluate(grid, q[i], p);
}
class Device {
	View *pages = nullptr;
	Query *in = nullptr;
	Answer *out = nullptr;
	size_t allocated = 0;
	Stats &st;
	template <class T> void reserve(T *&p, size_t bytes) {
		require(allocated + bytes <= 704 * MiB, "Device allocation cap");
		cudaCheck(cudaMalloc(reinterpret_cast<void **>(&p), bytes));
		allocated += bytes;
		st.devicePeak = std::max(st.devicePeak, allocated);
	}
	void send(void *p, const void *src, size_t bytes) {
		cudaCheck(cudaMemcpy(p, src, bytes, cudaMemcpyHostToDevice));
		st.upload += bytes;
	}

  public:
	explicit Device(Stats &s) : st(s) {
		cudaCheck(cudaSetDeviceFlags(cudaDeviceScheduleBlockingSync));
		size_t free = 0, total = 0;
		cudaCheck(cudaMemGetInfo(&free, &total));
		require(free >= 2 * 1024 * MiB, "CUDA needs 2 GiB of free GPU memory");
		reserve(pages, PAGES * sizeof(View));
		reserve(in, MAX_ROWS * sizeof(Query));
		reserve(out, MAX_ROWS * sizeof(Answer));
	}
	~Device() {
		cudaFree(out);
		cudaFree(in);
		cudaFree(pages);
	}
	void release(Resident &r) {
		if (r.device.first) {
			cudaCheck(cudaFree(const_cast<uint32_t *>(r.device.first)));
			allocated -= r.t.bytes();
			r.device = {};
		}
	}
	void upload(Resident &r) {
		uint32_t *p = nullptr;
		reserve(p, r.t.bytes());
		auto *e = reinterpret_cast<Entry *>(p + N + 4);
		r.device = {p, e};
		send(p, r.t.first.data(), FIRST_BYTES);
		if (!r.t.spans.empty()) send(e, r.t.spans.data(), r.t.spans.size() * sizeof(Entry));
	}
	void run(const View *map, int slots, const vector<Query> &q, vector<Answer> &answers, Policy p) {
		auto t = Clock::now();
		send(pages, map, slots * 4096 * sizeof(View));
		send(in, q.data(), q.size() * sizeof(Query));
		st.h2d += ms(t);
		size_t first = 0;
		while (first < q.size()) {
			size_t end = first, bound = 0;
			do {
				const auto &s = q[end++].s;
				size_t edges = 2 + (mag(s.I - s.i) + mag(s.J - s.j)) / Q;
				bound += edges * (1 + 2 * p.radii) + 2 * p.radii * 32;
			} while (end < q.size() && end - first < 16384 && bound < 4'000'000);
			int n = int(end - first);
			t = Clock::now();
			sweep<<<(n + 127) / 128, 128>>>(pages, in + first, out + first, n, p);
			cudaCheck(cudaGetLastError());
			cudaCheck(cudaDeviceSynchronize());
			double dt = ms(t);
			st.trace += dt;
			st.maxKernel = std::max(st.maxKernel, dt);
			++st.kernels;
			first = end;
		}
		t = Clock::now();
		size_t size = answers.size() * sizeof(Answer);
		cudaCheck(cudaMemcpy(answers.data(), out, size, cudaMemcpyDeviceToHost));
		st.download += size;
		st.d2h += ms(t);
	}
};
#else
struct Device {
	explicit Device(Stats &) { throw std::runtime_error("CUDA unavailable"); }
	void release(Resident &) {}
	void upload(Resident &) {}
	void run(const View *, int, const vector<Query> &, vector<Answer> &, Policy) {}
};
#endif

struct Plan {
	int maps[MAPS]{}, slots = 0;
	vector<uint32_t> ids, active;
	vector<Query> queries;
	size_t bytes = 0;
	Plan() : ids(PAGES, NONE) {}
	void clear() {
		for (auto k : active) ids[k] = NONE;
		active.clear();
		queries.clear();
		slots = 0;
		bytes = 0;
	}
	int find(int c) {
		for (int j = 0; j < slots; ++j)
			if (maps[j] == c) return j;
		if (slots == MAPS) return -1;
		maps[slots] = c;
		return slots++;
	}
};
class Cache {
	const Options &o;
	Stats &st;
	Device *gpu;
	std::unordered_map<uint32_t, uint32_t> sizes;
	std::unordered_map<uint32_t, Resident> mem;
	size_t used = 0;
	uint64_t stamp = 0;
	uint32_t fileSize(uint32_t k) {
		auto [it, newKey] = sizes.try_emplace(k);
		if (newKey) {
			uint32_t size = rawSize(tilePath(o.root, k) + ".nav.gz");
			require(!size || size >= HEADER, "Tile shorter than header");
			it->second = size;
		}
		return it->second;
	}
	void evict() {
		auto victim = mem.end();
		for (auto it = mem.begin(); it != mem.end(); ++it) {
			if (it->second.stamp == stamp) continue;
			if (victim == mem.end() || it->second.stamp < victim->second.stamp) victim = it;
		}
		require(victim != mem.end(), "No space for required tiles");
		if (gpu) gpu->release(victim->second);
		used -= victim->second.t.bytes();
		mem.erase(victim);
	}

  public:
	vector<View> host, device;
	WallCache walls;
	Cache(const Options &options, Stats &stats, Device *d)
	    : o(options), st(stats), gpu(d), host(PAGES), device(PAGES), walls(o.root) {}
	~Cache() {
		if (gpu)
			for (auto &entry : mem) {
				try {
					gpu->release(entry.second);
				} catch (...) {
				}
			}
	}
	bool add(Plan &p, const Row &row) {
		int slot = p.find(row.c);
		if (slot < 0) return false;
		size_t oldCount = p.active.size(), prev = p.bytes;
		tilesFor(row.q.s, o.pad, [&](int i, int j) {
			int a = slot * 4096 + j * 64 + i;
			if (p.ids[a] != NONE) return;
			uint32_t k = key(row.c, i, j);
			auto size = fileSize(k);
			p.ids[a] = k;
			p.active.push_back(a);
			if (size) p.bytes += FIRST_BYTES + (size - HEADER) / 23 * sizeof(Entry);
		});
		if (p.bytes > BATCH_LIMIT) {
			require(!p.queries.empty(), "Single segment requires too many tiles");
			while (p.active.size() > oldCount) {
				p.ids[p.active.back()] = NONE;
				p.active.pop_back();
			}
			p.bytes = prev;
			return false;
		}
		p.queries.push_back(row.q);
		p.queries.back().atlas = slot * 4096;
		return true;
	}
	bool addPair(Plan &p, const Row &a, const Row &b) {
		const auto &s = a.q.s, &t = b.q.s;
		require(a.c == b.c && s.I == t.i && s.J == t.j, "Turn legs must share a continent and XY pin");
		size_t active = p.active.size(), size = p.bytes;
		if (!add(p, a)) return false;
		if (add(p, b)) return true;
		p.queries.pop_back();
		while (p.active.size() > active) {
			p.ids[p.active.back()] = NONE;
			p.active.pop_back();
		}
		p.bytes = size;
		require(!p.queries.empty(), "Single turn requires too many tiles");
		return false;
	}
	void prepare(const Plan &p) {
		++stamp;
		struct Fetch {
			uint32_t id, size;
			Resident *r;
		};
		vector<Fetch> need;
		size_t incoming = 0;
		for (auto pos : p.active) {
			auto k = p.ids[pos], size = sizes.at(k);
			if (!size) continue;
			auto [it, fresh] = mem.try_emplace(k);
			it->second.stamp = stamp;
			if (fresh) {
				need.push_back({k, size, &it->second});
				incoming += FIRST_BYTES + (size - HEADER) / 23 * sizeof(Entry);
			}
		}
		while (used + incoming > CACHE_LIMIT) evict();
		auto t = Clock::now();
		workers(o.threads, need.size(), 1, [&](size_t a, size_t b) {
			for (size_t j = a; j < b; ++j) {
				const auto &f = need[j];
				f.r->t = loadTile(tilePath(o.root, f.id), f.id, f.size);
			}
		});
		for (auto &f : need) used += f.r->t.bytes();
		st.high = std::max(st.high, used);
		st.nav += need.size();
		st.load += ms(t);
		if (gpu) {
			t = Clock::now();
			for (auto &f : need) gpu->upload(*f.r);
			st.h2d += ms(t);
		}
		// Do not retain stale page pointers when a slot is reassigned.
		std::fill_n(host.begin(), p.slots * 4096, View{});
		if (gpu) std::fill_n(device.begin(), p.slots * 4096, View{});
		for (auto pos : p.active) {
			auto it = mem.find(p.ids[pos]);
			if (it != mem.end()) {
				host[pos] = it->second.t.view();
				if (gpu) device[pos] = it->second.device;
			}
		}
	}
	const char *explain(Result &r, int c, int atlas) {
		if (r.reason != MissingLink) return "-";
		return diagnose(r, c, host.data() + atlas, walls);
	}
	void preload(const Plan &p, const vector<Answer> &answers) {
		vector<uint8_t> seen(p.slots * 4096);
		vector<uint32_t> keys;
		for (size_t n = 0; n < answers.size(); ++n) {
			auto need = [&](const Result &r) {
				if (r.reason != MissingLink) return;
				int i = r.i - di(r.d), j = r.j - dj(r.d);
				auto request = [&](int x, int y) {
					int slot = p.queries[n].atlas + (y >> 8) * 64 + (x >> 8);
					if (!seen[slot] && p.ids[slot] != NONE) {
						keys.push_back(p.ids[slot]);
						seen[slot] = 1;
					}
				};
				request(i, j);
				request(r.i, r.j);
				if (r.d & 1) {
					request(i, r.j);
					request(r.i, j);
				}
			};
			need(answers[n].center);
			need(answers[n].side);
		}
		walls.preload(keys, [&](size_t n, auto load) { workers(o.threads, n, 1, load); });
	}
};

inline const char *label(Reason r) {
	constexpr const char *names[]{"walk", "outside", "missing_tile", "empty", "ambiguous", "height", "blocked",
	    "swim", "steep_face", "steep", "jump", "climb", "drop", "unsafe_class", "no_link", "reverse_missing",
	    "wrong_floor", "invalid_link", "corner", "no_direction", "wall", "corner_wall", "wall_hint", "clearance",
	    "height_gap", "blocked_step"};
	static_assert(sizeof(names) / sizeof(*names) == BlockedStep + 1);
	return names[r];
}
constexpr const char *HEADER_OUT =
    "key\tcenter_ok\tenvelope_ok\treason\tbad_i\tbad_j\tsteps\toffset_reason\toffset\tbad_offset_i\tbad_offset_j"
    "\tbad_from_i\tbad_from_j\td\tbad_offset_from_i\tbad_offset_from_j\toffset_d"
    "\tties\tcorner_mask\tseam\tslopes\tevidence\toffset_evidence\toffset_mask\toffset_stage\toffset_steps"
    "\tstart_i\tstart_j\tstart_layer\tend_i\tend_j\tend_layer\tbad_from_layer";
constexpr const char *TURN_HEADER =
    "\tturn_center_ok\tturn_envelope_ok\tjoin_reason\tjoin_d\tjoin_steps\tturn_steps\tjoin_corner_mask\tjoin_evidence";

struct Turn {
	bool reached = false, center = false, envelope = false;
	int total = -1;
	Result join{};
	const char *evidence = "-";
};
// Two segments that meet on a boundary can stop and start in different
// columns. Check the step between them even if both segments passed.
Turn turn(
    const Query &a, const Query &b, const Answer &u, const Answer &v, int c, const Policy &policy, Cache &cache) {
	Turn result;
	if (u.center.reason != Walk || v.center.reason != Walk) return result;
	result.reached = true;
	const Cell x = ends(a.s, policy.literal).b, y = ends(b.s, policy.literal).a;
	auto mid = [](int cell) { return cell * Q + Q / 2; };
	const Segment bridge{mid(x.i), mid(x.j), mid(y.i), mid(y.j), 0, 0};
	result.join =
	    trace(cache.host.data() + a.atlas, bridge, {x, y}, policy.tolerance, u.center.layer, v.center.first);
	result.evidence = cache.explain(result.join, c, a.atlas);
	result.center = result.join.reason == Walk;
	result.envelope = result.center && u.failed < 0 && v.failed < 0;
	if (result.center) result.total = u.center.steps + v.center.steps + result.join.steps;
	return result;
}
// Adjacent chunks are often formatted by different cores. Keep their string
// lengths on separate cache lines during the per-field appends.
struct alignas(64) Writer {
	string block;
	void flush() {
		std::cout.write(block.data(), std::streamsize(block.size()));
		require(bool(std::cout), "Output write failed");
		block.clear();
	}
	void field(const char *v) {
		block += '\t';
		block += v;
	}
	void field(int v) {
		char buf[24];
		auto s = std::to_chars(buf, buf + sizeof(buf), v);
		block += '\t';
		block.append(buf, s.ptr);
	}
	void from(const Result &r) {
		field(r.d < 0 ? -1 : r.i - di(r.d));
		field(r.d < 0 ? -1 : r.j - dj(r.d));
		field(int(r.d));
	}
	void write(const Row &row, const Options &o, const Answer &a, const char *e, const char *f, const Turn &pair) {
		const Result &r = a.center, &s = a.side;
		int ok = r.reason == Walk, sideOk = a.failed < 0;
		block += row.name;
		field(ok);
		field(int(ok && sideOk));
		field(label(r.reason));
		field(ok ? -1 : r.i);
		field(ok ? -1 : r.j);
		field(int(r.steps));
		field(label(s.reason));
		field(sideOk ? "0" : o.signedOffsets[a.failed].c_str());
		field(sideOk ? -1 : s.i);
		field(sideOk ? -1 : s.j);
		from(r);
		from(s);
		field(int(r.ties));
		field(int(r.cornerMask));
		field(int(r.seam));
		field(int(r.slopes));
		field(e);
		field(f);
		field(int(a.pass));
		field(sideOk ? "-" : s.phase == 1 ? "start" : s.phase == 2 ? "end" : "parallel");
		field(int(s.steps));
		Ends b = ends(row.q.s, o.policy.literal);
		field(b.a.i);
		field(b.a.j);
		field(int(r.first));
		field(b.b.i);
		field(b.b.j);
		field(ok ? int(r.layer) : -1);
		field(r.d < 0 ? -1 : int(r.layer));
		if (o.pairs) {
			field(int(pair.center));
			field(int(pair.envelope));
			field(pair.reached ? label(pair.join.reason) : "unreached");
			field(pair.reached ? int(pair.join.d) : -1);
			field(pair.reached ? int(pair.join.steps) : -1);
			field(pair.total);
			field(int(pair.join.cornerMask));
			field(pair.evidence);
		}
		block += '\n';
	}
};

void execute(Plan &p, const vector<Row> &rows, size_t start, const Options &o, Cache &cache, Device *gpu,
    Stats &st, vector<Writer> &writers) {
	++st.batches;
	cache.prepare(p);
	size_t n = p.queries.size();
	vector<Answer> answers(n);
	if (gpu)
		gpu->run(cache.device.data(), p.slots, p.queries, answers, o.policy);
	else {
		auto t = Clock::now();
		workers(o.threads, n, 128, [&](size_t a, size_t b) {
			for (size_t j = a; j < b; ++j) answers[j] = evaluate(cache.host.data(), p.queries[j], o.policy);
		});
		st.trace += ms(t);
	}
	auto t = Clock::now();
	cache.preload(p, answers);
	struct Evidence {
		const char *center, *side;
	};
	vector<Evidence> evidence(n);
	vector<Turn> pairs(o.pairs ? n / 2 : 1);
	for (size_t k = 0; k < n; ++k) {
		const auto &row = rows[start + k];
		int atlas = p.queries[k].atlas;
		auto &a = answers[k];
		if (o.pairs && k % 2 == 0) {
			pairs[k / 2] = turn(p.queries[k], p.queries[k + 1], a, answers[k + 1], row.c, o.policy, cache);
			st.work += pairs[k / 2].join.steps;
		}
		evidence[k] = {cache.explain(a.center, row.c, atlas), cache.explain(a.side, row.c, atlas)};
		st.center += a.center.reason == Walk;
		st.envelope += a.center.reason == Walk && a.failed < 0;
		st.work += a.work;
	}
	// Format rows in parallel and write the blocks in input order.
	// Only the calling thread updates the cache or writes to the stream.
	constexpr size_t block = 2048;
	size_t chunks = (n + block - 1) / block;
	if (writers.size() < chunks) writers.resize(chunks);
	workers(o.threads, chunks, 1, [&](size_t a, size_t b) {
		for (size_t j = a; j < b; ++j) {
			Writer &w = writers[j];
			w.block.reserve(block * 180);
			for (size_t k = j * block; k < std::min(n, (j + 1) * block); ++k) {
				w.write(rows[start + k], o, answers[k], evidence[k].center, evidence[k].side,
				    pairs[o.pairs ? k / 2 : 0]);
			}
		}
	});
	for (size_t j = 0; j < chunks; ++j) writers[j].flush();
	st.rows += n;
	st.output += ms(t);
	p.clear();
}
void report(const Stats &st, const Options &o, size_t walls, double total) {
	std::cerr << std::fixed;
	std::cerr.precision(3);
	std::cerr << "{\"mode\":\"" << (o.gpu ? "gpu" : "cpu") << "\",\"threads\":" << o.threads
	          << ",\"rows\":" << st.rows << ",\"rays\":" << st.rows * (1 + 2 * o.policy.radii)
	          << ",\"steps\":" << st.work << ",\"center_ok\":" << st.center << ",\"envelope_ok\":" << st.envelope
	          << ",\"batches\":" << st.batches << ",\"tiles\":" << st.nav << ",\"walls\":" << walls
	          << ",\"peak_tile_bytes\":" << st.high << ",\"peak_cuda_alloc\":" << st.devicePeak
	          << ",\"h2d_bytes\":" << st.upload << ",\"d2h_bytes\":" << st.download
	          << ",\"kernels\":" << st.kernels << ",\"max_launch_sync_ms\":" << st.maxKernel
	          << ",\"setup_ms\":" << st.setup << ",\"read_parse_ms\":" << st.input
	          << ",\"planning_ms\":" << st.planning << ",\"decode_ms\":" << st.load << ",\"h2d_ms\":" << st.h2d
	          << ",\"trace_ms\":" << st.trace << ",\"d2h_ms\":" << st.d2h << ",\"diagnose_write_ms\":" << st.output
	          << ",\"total_ms\":" << total << "}\n";
}
int run(int argc, char **argv) {
	const auto begin = Clock::now();
	std::ios::sync_with_stdio(false);
	std::cin.tie(nullptr);
	Options o = options(argc, argv);
	Stats stats;
	size_t walls = 0;
	{
		std::unique_ptr<Device> gpu;
		if (o.gpu) gpu = std::make_unique<Device>(stats);
		Cache cache(o, stats, gpu.get());
		Plan plan;
		Reader input;
		const auto &rows = input.rows;
		input.rows.reserve(o.rows);
		plan.queries.reserve(o.rows);
		vector<Writer> writers;
		std::cout << HEADER_OUT << (o.pairs ? TURN_HEADER : "") << '\n';
		stats.setup = ms(begin);
		for (;;) {
			auto t = Clock::now();
			bool more = input.read(o);
			stats.input += ms(t);
			if (!more) break;
			size_t k = 0;
			while (k < rows.size()) {
				t = Clock::now();
				size_t start = k;
				if (o.pairs) {
					while (k < rows.size() && cache.addPair(plan, rows[k], rows[k + 1])) k += 2;
				} else {
					while (k < rows.size() && cache.add(plan, rows[k])) ++k;
				}
				stats.planning += ms(t);
				execute(plan, rows, start, o, cache, gpu.get(), stats, writers);
			}
		}
		auto t = Clock::now();
		std::cout.flush();
		require(bool(std::cout), "Output flush failed");
		stats.output += ms(t);
		walls = cache.walls.loads;
	}
	if (o.stats) report(stats, o, walls, ms(begin));
	return 0;
}
} // namespace pw

int main(int argc, char **argv) {
	try {
		return pw::run(argc, argv);
	} catch (const std::exception &e) {
		std::cerr << "walk failed. " << e.what() << '\n';
		return 2;
	}
}
