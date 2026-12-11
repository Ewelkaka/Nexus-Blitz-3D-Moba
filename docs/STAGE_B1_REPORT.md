# Stage B1 Report — shared minions (2026-12-11)

First gameplay-unit drop of the shared pipeline (UNITS_AND_STRUCTURES:
minions first — most numerous on screen).

## Delivered

- Generator: `buildMinionMelee()` (172 tris, h 67) + `buildMinionRanged()`
  (108 tris, h 51.8), 1:1 world units, 4 materials (armor/cloth/steel/
  trim). New `box()` helper (winding-verified outward normals).
- GLBs `validated` + imported (`units` category); real GLTFLoader loads
  proven (mesh/tri/height match). Web keeps its rigged
  `melee.glb`/`ranged.glb` + CharacterRig (superior; untouched).
- Unity: `Resources/Env/unit-minion-{melee,ranged}.obj`, `MinionArt.cs`
  (type→mesh, trim tinted per-team by material NAME), `EntityViews`
  MINION branch (mesh + capsule fallback). Minions glide unanimated
  (as before); rigged/animated Unity minions are a later stage.
- No SIEGE: `MinionType` has MELEE/RANGED only; spec table updated when
  the sim grows the type.

## Verification (all executed)

- Web: lint 0, build 0, **23/23 suites** (new `aether-stageB-test`,
  14 checks: determinism, validation, budgets, scale, trim slot).
- Unity: EditMode **21/21** (+5 MinionArt), PlayMode **4/4** incl. live
  2-player match vs real backend (trim colors + 4 submeshes asserted).
- Pixels on real GPU remain user-side (GT 520 below threshold).
