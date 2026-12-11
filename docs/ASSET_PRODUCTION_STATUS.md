# Asset production status

## Shipped (validated, in manifest, tested)

| Asset | Source | Web | Unity | Tests |
|---|---|---|---|---|
| ValkyrieV2 | RFA #184801 (Standard EULA) | GLB, 7 clips, 10/10 grafts | FBX, 19 takes, Playables | rig suite, HeroView PlayMode |
| env-tree / env-rock | dressing-gen (original) | manifest only (procedural kept) | OBJ, SliceArena/EntityViews | stageA suite, StageA PlayMode |
| ground-stageA | ground-bake from lanes | n/a (own painted ground) | PNG 2048×1024 on ground quad | lane parity, StageA PlayMode |
| unit-minion-melee/ranged | dressing-gen (original) | manifest only (rigged GLB kept) | OBJ + team trim | stageB suite, StageB PlayMode |
| melee.glb / ranged.glb | pre-existing repo files | rigged minions + clips | — | rig suite |
| boss.glb | pre-existing repo file | boss model | — (primitive) | jungle suite (logic) |

## Shipped in Stage B2 (this phase)

- structure-tower / structure-nexus / structure-inhibitor ([raport](STAGE_B2_REPORT.md)):
  authored 1:1 in world units (h 146/350/138), team trim + emissive
  crystal, validated GLBs + Unity OBJs; web keeps procedurals.

## Shipped in Stage B3 (this phase)

- unit-monster-small/large/elite + unit-boss ([raport](STAGE_B3_REPORT.md)):
  radius-derived variants (20/35/45/60), glow emissive, validated
  GLBs + Unity OBJs; web keeps rigged boss + SmallBeast.

## Missing (no files, no placeholders claimed)

- Final tower/nexus/inhibitor art (stylized procedurals hold on web).
- Siege minion (no sim type; spec-only).
- Licensed music stems; minion/boss voice sets; zone ambient beds.
- uGUI art; Unity VFX textures/meshes; Unity audio clips.
- Skins (architecture ready, no assets).

## Rules (unchanged)

- Every import: validator `validated` + manifest entry + license note.
- FBX never validates for web; GLB never imports to Unity directly
  (OBJ path instead). One authored source, two emitters.
- No asset with unknown license enters either client.
