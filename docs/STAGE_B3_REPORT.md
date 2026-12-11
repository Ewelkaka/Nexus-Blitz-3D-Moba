# Stage B3 Report — shared beasts (2026-12-11)

Jungle monsters + boss for Unity via the shared generator. The sim
sends no size-type field (radii SMALL 20 / LARGE 35 / ELITE 45,
BOSS 60), so Unity variants resolve by radius — same rule the web
client uses visually (BOSS vs SmallBeast). No contract changes.

## Delivered

- Generator: `buildMonsterSmall()` (216 tris, h 31),
  `buildMonsterLarge()` (216 tris, h 54.3, shared parametrized
  beast), `buildMonsterElite()` (228 tris, h 52, crystal growths),
  `buildBoss()` (236 tris, h 183, horned brute, glow cracks).
- GLBs `validated` + imported (`units` category); real GLTFLoader
  loads proven (mesh/tri/height exact). Web keeps rigged
  `boss.glb` + procedural SmallBeast (superior; untouched).
- Unity: 4 OBJs in `Assets/Resources/Env/`, `MonsterArt.cs`
  (radius-derived variants, glow slot emissive), EntityViews
  MONSTER/BOSS branches (sphere fallback kept).

## Verification (all executed, merged main)

- Web: lint 0, build 0, **25/25 suites** (new `aether-stageB3-test`,
  24 checks). One transient flake on first full run (known
  random-terrain pattern), 25/25 on two re-runs.
- Unity: EditMode **28/28** (+3 MonsterArt), PlayMode **6/6** incl.
  live 2-player match vs real backend (glow emissive asserted).
- Pixels on real GPU remain user-side (GT 520 below threshold).
