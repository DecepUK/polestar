# Check walking segments

This offline tool checks straight walks on a linked version 4 navigation grid.
Keep maps, replay files and results private.

## Build and test

From the repository root, use Make, a C++17 compiler with floating point
parsing, threads and zlib. The self-test uses Node and invented tiles only.

```sh
make -C tools/nav/clearance walk
make -C tools/nav/clearance self-test
```

For an optional CUDA check, use a compatible compiler and GPU with 2 GiB
free. The test runs both builds and checks every output byte.

```sh
make -C tools/nav/clearance walk-cuda
make -C tools/nav/clearance self-test-gpu
```

## Check a replay

Follow [Walking checks across the world](../../../docs/nav/WORLD-CHECKS.md)
to set `NAV_GRID` and `OUT` and create the cases. Use the same grid throughout.
The checker reads tiles directly and cannot verify the grid build.
Choose a new file for `--segments`.

```sh
node tools/lib/nav/eval/world-replay.js "$OUT/cases.json" --motion --grid "$NAV_GRID" \
  --segments "$OUT/segments.tsv" > "$OUT/replay.jsonl"
tools/nav/clearance/dist/walk --grid "$NAV_GRID" --literal \
  < "$OUT/segments.tsv" > "$OUT/clearance.tsv"
```

For CUDA, use `dist/walk-cuda --gpu` in place of `dist/walk`. Discard partial
output if the command fails. A successful run can still contain rejected walks.

Each tab-separated row gives an id, a continent and two positions in north,
west and height order, measured in yards. `--literal` includes the cells
containing both endpoints. By default, each endpoint needs exactly one
unblocked floor within a yard of its height. Set `--z-tol` to change this
distance. Results preserve input order and ids.

- `center_ok` requires dry ground, enough headroom and links in both directions.
  At a corner, all three ways across must reach the same floor.
- `envelope_ok` also checks half a yard to either side and the connections
  at both ends. Use `--offsets 0` for the center alone.
- `reason` and `offset_reason` explain failures. Missing tiles, empty cells
  and uncertain heights leave coverage gaps. Wall files are optional and
  help explain closed steps.

Replay can skip steps or switch walks. Use `--pairs` only for prepared pairs
of segments that share a turn. These samples can miss small obstacles.
The checks are stricter than replay at corners and on slopes. A rejected
segment can still have a walk around it.
