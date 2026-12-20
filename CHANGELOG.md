# Changelog

## [0.1.1] - 2026-12-19

Output is identical to 0.1.0 on all existing test fixtures

- Fixed the event queue handing out a removed vertex when contours share a point (polygons over 128 vertices), which gave wrong triangles
- 2-3x faster with hundreds of contours: joining or splitting face loops relabels the smaller one
- 15-20% faster on large shapes: typed-array merge sort for the event queue
- Many-contour workload in the benchmark suite

## [0.1.0] - 2026-12-15

- Fixed type declarations under `moduleResolution: "node16"` / `"nodenext"` ([#2](https://github.com/countertype/libtess-ts/issues/2))
- Updated dev dependencies

## [0.0.2] - 2026-07-02

Performance release. Output is byte-identical to 0.0.1 on all test fixtures.

### Performance

3-8% faster on real-world inputs, strongest on large sweep-heavy polygons:

- `Vertex` stores coordinates as scalar `x`/`y`/`z` fields instead of a per-vertex array (one less allocation per vertex)
- Monotone-face rendering: no integer modulo in the chain-merge loop, inlined vertex comparisons, and the diagonal-validity cross product is reused for triangle orientation instead of recomputed

### Fixed

- Benchmark suite no longer aborts when a comparison library (tess2.js) crashes on degenerate input; the affected column is reported as `crash`

## [0.0.1] - 2026-02-11

Initial release. TypeScript port of the SGI GLU tessellator, API-compatible with libtess.js

### Features

- Full GLU tessellator: all 5 winding rules, boundary extraction, combine callbacks
- `GluTesselator` class with standard `gluTess*` API matching libtess.js
- GLU error recovery: out-of-order calls fire error callbacks and auto-correct
- `gluTessNormal(0, 0, 1)` fast path for 2D inputs (skips normal computation)
- `WINDING` and `ELEMENT` enums for type-safe property values
- Debug assertions stripped at build time

### Performance

15-30% faster than libtess.js on typical inputs:

- Zero-allocation `computeNormal` (scalar locals, no temp arrays)
- `ActiveRegion` merged into `DictNode` (~120 fewer allocations per call)
- `Int32Array`-backed priority queue with inlined comparators
- 2D projection shortcut when normal is axis-aligned
- Module-level functions (no class dispatch overhead)
