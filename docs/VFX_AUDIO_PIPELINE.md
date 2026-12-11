# VFX & Audio Pipeline

## 1. VFX standard (both clients)

- Visual-only layer: particle meshes are never gameplay truth; combat
  math stays in `game/` (web) / parity core (Unity keeps rules, not
  sim). All FX subscribe to events, never emit them.
- Web reference: `CombatFX.tsx` architecture (instanced spark bursts,
  expanding rings, slash arcs, cast beams, boss telegraphs, hit
  flashes, level-up, victory rays) — port per-effect to Unity
  (ParticleSystem / line renderers), not as one blob.
- Budgets: ≤X live particle systems per scene TBD in
  `PERFORMANCE_BUDGET.md`; pooled meshes, dispose on unmount.

## 2. Audio standard

- Web reference: `SoundManager.ts` categories (music/sfx/ambient/chat)
  + `music.ts` generative score + positional 3D attenuation.
- Unity: AudioMixer with same 4 groups; SFX triggered by the same
  match events; music stems per screen/match-phase.
- Sources/licences logged per file (existing `mixkit` remote URLs are
  logged, not shipped — replace with licensed local stems).

## 3. Missing inventory

- Unity: ALL VFX + ALL audio (nothing shipped).
- Web: licensed music stems (generative score holds), boss/minion
  voice sets, arena ambient beds per zone.
