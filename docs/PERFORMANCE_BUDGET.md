# Performance Budget

## 1. Hardware reality (do NOT design down to it)

- Dev/gate machine GPU: GT 520 (2011, 2GB) — below practical threshold
  for Unity 6.7 and full-scene web 3D. SwiftShader is a logic harness,
  not a graphics validator. Pixels must be confirmed on a real GPU
  (user-side) before any "visual: verified" claim.

## 2. Requirements

- Minimum: DX11-class GPU, 4GB VRAM, 8GB RAM, 4-core CPU.
- Recommended: DX12-class GPU, 8GB VRAM, 16GB RAM, 6-core CPU.
- Browser: WebGL2; mobile browsers explicitly out of Phase 4 scope.

## 3. Budgets (per full match scene)

| Resource | Web target | Unity target |
|---|---|---|
| Draw calls | ≤300 | ≤400 |
| Triangles | ≤500k | ≤800k |
| Texture memory | ≤512MB | ≤768MB |
| Shadow map | 2048 (one dir light) | 2048 (one dir light) |
| Active particles | ≤2k instanced | ≤2k |
| Animators/mixers | ≤12 heroes + minion pool | same |
| Frame time (rec. HW) | ≤16.6ms | ≤16.6ms |

## 4. Techniques (mandated)

Instancing for repeated units/dressing (web already: grass, arrows,
spark pools); LOD per `UNITS_AND_STRUCTURES.md`; texture atlases for
UI; frustum + distance culling (already in `Arena.tsx`, `UnitModels`);
dispose-on-unmount everywhere; no per-frame allocations in hot loops.

## 5. Profiling gates

Before closing any Phase 4 stage: Unity Profiler capture (CPU/GPU) +
browser `performance` capture on recommended-class HW; attach to the
stage report. No captures = stage not done.
