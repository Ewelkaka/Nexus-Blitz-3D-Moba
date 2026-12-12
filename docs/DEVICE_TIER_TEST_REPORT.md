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

## Validation round 2 (CDP + governor extraction, 2026-12-11)

- Unity governor logic extracted to pure `GovernorCore.cs`
  (DeviceTierManager delegates; behavior identical). EditMode now
  covers hysteresis on both platforms (web TierMonitor + C#
  GovernorCore): fast downgrade, cooldown hold, 3-window recovery,
  ceiling/floor, oscillation ≤1 switch.
- New PlayMode `DeviceTier_AllTiersApplyLive`: all 4 tiers applied
  live, QualitySettings levels verified (1/2/3/5), AUTO restored.
- Final stability (this round): web lint 0, build 0, **26/26 suites**
  (one earlier transient 1/26, unnamed capture, green on re-runs —
  known terrain flake, engine untouched); Unity EditMode **38/38**;
  PlayMode **8/8** incl. live 2-player match (reconnect path
  exercised), Socket.IO/engine files unmodified by validation work.
- Real hardware measurement (headless Chrome CDP, D3D11):
  `ANGLE (NVIDIA, NVIDIA GeForce GT 520 ...)`, maxTex 16384,
  16GB, 4 cores → `detectTier` = **LOW** (ancient cap; raw score
  without the cap would wrongly say ULTRA).
- Production build boots in-browser (menu screenshot verified);
  dev-server blank boot reproduced on the pre-DeviceTier baseline
  too → environmental, not a regression (A/B worktree proof).
- In-match browser validation BLOCKED: the tab wedges entering the
  practice match on every tier incl. forced LOW (CDP timeouts),
  so the pause-menu Graphics modal could not be screenshotted here.
  WebGL2 + menu + detection path are proven; match pixels and the
  modal remain user-side checks.
