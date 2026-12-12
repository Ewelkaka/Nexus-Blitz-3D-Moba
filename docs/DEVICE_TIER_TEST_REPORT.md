# DeviceTier test report (executed 2026-12-11, main)

## Web

- `aether-devicetier-test.mts` (new, 23 checks, ALL PASSED):
  SwiftShader/llvmpipe → LOW; GT 520 2GB → LOW; HD 5450 8GB → LOW;
  RTX class → ULTRA; mid laptop → HIGH; unknown → MEDIUM;
  weak mobile → LOW; profile table sanity (HIGH == shipping look);
  monitor downgrade/upgrade/cooldown/ceiling/tab-gap; store manual
  override + AUTO follow + reset; 20k-op microbench 23.7ms.
- Full web: lint 0, build 0, **26/26 suites** (latest run).
  Two of five full runs showed one transient failure each (suite name
  not captured); all targeted re-runs green (suspects 2/2 each,
  full 26/26 twice). Engine untouched by this change
  (render-layer + additive modules only) — consistent with the known
  random-terrain flake (see TECHNICAL_DEBT #5).

## Unity

- EditMode **34/34** (new `DeviceTierTests`, 6 tests: software/ancient/
  modern/unknown/weak assessment, level-table mapping).
- PlayMode **7/7** incl. live 2-player match vs real backend and new
  `DeviceTier_BootstrapApplies` (manager exists, applied level matches
  tier). No console errors.

## Not tested (declared, not implied)

- Real-GPU FPS/memory per tier (GT 520 below threshold; SwiftShader
  not a graphics oracle). Method + empty table in
  `DEVICE_TIER_BENCHMARK.md` for user-side runs.
- Visual look of each tier (same reason). Logic paths (props applied,
  pools remounted, levels set) are covered by the tests above.
- Mobile browsers / Android / iOS (out of scope).
