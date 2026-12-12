# DeviceTier benchmark

## What was actually measured (this machine)

Only tier-*logic* cost — the one thing measurable without a real GPU.
From `aether-devicetier-test.mts` (executed, tsx, Node 26):

- 10k `detectTier` + 10k `TierMonitor.push`: **23.7ms** total
  (~1.2µs/op). Bound asserted: <1000ms. Verdict: detection and
  governing are free relative to a frame budget.

## What was NOT measured (no capable GPU here)

Per-profile FPS, frame time, memory, active-effect counts and scene
load time. The dev GPU (GT 520, 2GB, 2011) is below Unity 6.7's
practical threshold and SwiftShader numbers would be fiction, so no
table below is filled. Any numbers appearing here in the future must
name the machine, driver, resolution and match scenario.

## User-side benchmark method (both clients)

1. Fresh boot, fixed scenario: same lobby, same draft, 5:00 match
   timer, camera locked, 1920×1080 (repeat at 2560×1440 if available).
2. Web: DevTools Performance, one run per tier (AUTO off, manual
   LOW/MEDIUM/HIGH/ULTRA via Graphics Settings). Record: median FPS,
   p95 frame time, JS heap at 5:00, `renderer.info` draw calls/tris.
3. Unity: Profiler (CPU + GPU modules), same 4 manual tiers via the
   pre-connect quality row. Record: median FPS, CPU main-thread ms,
   GPU ms, total reserved memory, draw calls, tris.
4. Report per tier: machine + driver + resolution + scenario hash.

## Results

| Tier | Client | Machine | FPS med | Frame p95 | Mem | Draws | Tris |
|---|---|---|---|---|---|---|---|
| — | — | — | NOT MEASURED | — | — | — | — |

## Expectations to confirm (not claims)

- LOW should roughly halve GPU cost vs HIGH (no shadow pass, no
  composer, DPR 1, no grass): expect the biggest win on fill-rate
  bound iGPUs.
- MEDIUM→HIGH step is mostly shadows 1024→2048 + composer on.
- ULTRA over HIGH is grass 700→1100 + DPR 2→2.5 (fill-rate only).
- Unity level jumps follow Unity's built-in tables (pixel lights,
  shadow resolution/distance, texture limits, AA).
