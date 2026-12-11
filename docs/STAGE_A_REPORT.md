# Stage A Report — Arena & environment (2026-12-11)

First shared art drop: one authored source, both clients.

## Delivered

- `tools/spark/dressing-gen.mjs` — seeded low-poly tree (424 tris) +
  rock (240 tris); emits OBJ+MTL (Unity) and GLB 2.0 (web).
- Both GLBs `validated` via `tools/spark/validate.mjs`, imported to
  `public/assets/spark/{imported,manifest}`; real three.js GLTFLoader
  + OBJLoader loads proven headless (mesh/tri counts match).
- `tools/spark/ground-bake.mjs` — 2048×1024 ground PNG painted FROM
  lane data; lane parity vs `MapGenerator.generateLanes()` asserted by
  test (drift fails loudly). POT size required: Unity Built-in
  upscales NPOT per-axis and would distort the bake.
- Unity: `Assets/Resources/Env/{env-tree,env-rock,ground-stageA}`,
  `TerrainArt.cs` mapping, `EntityViews` TERRAIN branch (mesh + cube
  fallback), `SliceArena` world-UV ground quad (textured + flat
  fallback), `EntityDto.terrainType/radius` (wire already carried them).
- Web keeps procedural TreeModel/RockModel deliberately (higher detail
  near-camera dressing; see note in `StructureModels.tsx`).

## Verification (all executed)

- Web: lint 0, build 0, **22/22 suites** (new `aether-stageA-test`,
  16 checks). `aether-controls` flaked once ("arrival clears order"),
  green on re-run — known random-terrain flake, untouched by this change
  (web diff = 1 comment + new files).
- Unity: EditMode **16/16** (12 old + 4 TerrainArt), PlayMode **3/3**
  incl. live 2-player match vs real backend.
- PNG decode check: lane brighter than off-lane, BLUE/RED pads on
  correct sides. Pixel confirmation on real GPU remains user-side.

## Known issues

- Editor.log: no import errors; new assets got fresh GUIDs (metas).
- Unity merges OBJ `o` objects into one mesh (materials → submeshes);
  asserted, not a problem.
