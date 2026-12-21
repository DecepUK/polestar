CXX ?= c++
NVCC ?= nvcc
ARCH ?= native
FLAGS = -std=c++17 -O3 -DNDEBUG
DEPS = walk.cu grid.hpp trace.hpp Makefile

.PHONY: all walk walk-cuda clean self-test self-test-gpu
all: walk
walk: dist/walk

dist/walk: $(DEPS)
	mkdir -p dist
	$(CXX) $(CPPFLAGS) $(FLAGS) $(CXXFLAGS) -Wall -Wextra -Wpedantic -ffp-contract=off -pthread -x c++ walk.cu $(LDFLAGS) -lz -o $@.new
	mv -f $@.new $@

walk-cuda: $(DEPS)
	mkdir -p dist
	$(NVCC) $(FLAGS) -arch=$(if $(filter native,$(ARCH)),native,sm_$(ARCH)) --fmad=false -Xcompiler=-ffp-contract=off,-pthread walk.cu -lz -o dist/$@.new
	mv -f dist/$@.new dist/$@

clean:
	rm -f dist/walk dist/walk-cuda dist/walk.new dist/walk-cuda.new

# Only these explicit targets run the synthetic checks. Each run owns its files.
self-test self-test-gpu:
	@set -eu; \
	test -x dist/walk || { echo 'Run make walk first.' >&2; exit 1; }; \
	dir=$$(mktemp -d dist/check.XXXXXXXX); \
	trap 'rm -rf "$$dir"' 0; \
	node fixtures.cjs write "$$dir"; \
	check() { \
		name=$$1; shift; \
		dist/walk --grid "$$dir" --stats "$$@" < "$$dir/$$name.in" > "$$dir/$$name.out" 2> "$$dir/$$name.cpu" \
			|| { cat "$$dir/$$name.cpu" >&2; exit 1; }; \
		if [ "$@" = self-test-gpu ]; then \
			dist/walk-cuda --gpu --grid "$$dir" --stats "$$@" < "$$dir/$$name.in" > "$$dir/device.out" 2> "$$dir/$$name.gpu" \
				|| { cat "$$dir/$$name.gpu" >&2; exit 1; }; \
			cmp "$$dir/$$name.out" "$$dir/device.out"; \
		fi; \
	}; \
	check cases --offsets 0; \
	check replay --literal; \
	check width --offsets 0,0.5,1.5; \
	check free --independent --offsets 1.5; \
	check turns --pairs --offsets 0 --batch 4; \
	check order --offsets 0; \
	check literal --literal --offsets 0; \
	dist/walk --grid "$$dir" --threads 1 --batch 97 --offsets 0 < "$$dir/order.in" > "$$dir/serial.out"; \
	cmp "$$dir/order.out" "$$dir/serial.out"; \
	reject() { \
		file=$$1; shift; status=0; \
		dist/walk --grid "$$dir" "$$@" < "$$file" > "$$dir/rejected.out" 2> "$$file.err" || status=$$?; \
		test "$$status" = 2 || { echo "Expected input rejection for $$file" >&2; exit 1; }; \
	}; \
	for file in "$$dir"/bad-*.in; do reject "$$file"; done; \
	reject "$$dir/odd.in" --pairs; \
	reject "$$dir/broken.in" --pairs; \
	reject "$$dir/cases.in" --z-tol -0.1; \
	reject "$$dir/cases.in" --threads 5; \
	reject "$$dir/cases.in" --batch 0; \
	reject "$$dir/cases.in" --offsets 99; \
	reject "$$dir/cases.in" --offsets 1,2,3,4,5,6,7,8,9; \
	reject "$$dir/cases.in" --pairs --batch 3; \
	reject "$$dir/cases.in" --gpu; \
	node fixtures.cjs "$@" "$$dir"
