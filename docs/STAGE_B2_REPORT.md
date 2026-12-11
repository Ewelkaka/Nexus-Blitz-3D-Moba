# Stage B2 Report — shared structures (2026-12-11)

Towers, nexuses and inhibitors for Unity via the shared generator.
Unity placeholders they replace were wrong-scale primitives (2–5u
vs sim radii 50–80); new meshes are authored 1:1 in world units
from `StructureModels.tsx` dimensions.

## Delivered

- Generator: `buildTower()` (272 tris, h 146), `buildNexus()`
  (320 tris, beam 350), `buildInhibitor()` (140 tris, h 138);
  new `octa()` helper (winding-verified); 4 materials
  (stone/darkmetal/trim/crystal).
- GLBs `validated` + imported (`structures` category); real
  GLTFLoader loads proven (mesh/tri/height exact). Web keeps its
  detailed animated procedurals (superior; untouched).
- Unity: 3 OBJs in `Assets/Resources/Env/`, `StructureArt.cs`
  (type→mesh, trim team-tinted, crystal team + emissive, slots by
  NAME), EntityViews TOWER/NEXUS/INHIBITOR branches (primitive
  fallback kept).

## Verification (all executed, merged main)

- Web: lint 0, build 0, **24/24 suites** (new `aether-stageB2-test`,
  20 checks: octa, determinism, validation, budgets, scale, slots).
- Unity: EditMode **25/25** (+4 StructureArt), PlayMode **5/5** incl.
  live 2-player match vs real backend (trim/crystal/emissive asserted).
- Pixels on real GPU remain user-side (GT 520 below threshold).
