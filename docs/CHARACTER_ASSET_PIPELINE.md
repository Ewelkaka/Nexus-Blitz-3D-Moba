# Character Asset Pipeline (Unity + Three.js)

## 1. ValkyrieV2 status (reference character)

- Source: FAB #184801 "Female Assassin" (FREE, Standard EULA; build
  used: Standard). Original GUIDs preserved in `AetherRiftClient/`.
- Unity: `Assets/RFA/Characters/...FBX` + 19 `@`-takes, Generic rig,
  6 Playables states, `HeroView` scripted paths, 5 Standard materials,
  18 TGAs. 13 dangling texture GUIDs are vendor-side dead refs (head
  mesh), no impact — DO NOT "fix" by deletion.
- Web: `public/assets/spark/imported/valkyrie-v2.glb`, resolver +
  opt-in flag (default OFF), 10/10 equipment grafts on real bones
  (`findBone`, sanitization-aware), 7 clips proven headless.
- Validation: strict `validated`-only + engine contracts;
  FBX never validates for web, GLB validates.

## 2. Shared pipeline (one source → two clients)

```
Spark/blender source ─┬─► .fbx ─► Unity client (Generic rig, per-take clips)
                      └─► .glb ─► web client (CharacterRig, grafts, clips)
                      manifest.json (bones, animations, status, EULA)
```

- Bone contract: UE skeleton → contract names at export
  (`docs/ASSET_PIPELINE.md`); three.js strips `[] .:/` + spaces→`_`
  at load — graft lookups must sanitize (already fixed in
  `CharacterRig.tsx`).
- Animation identifiers are contract, not filenames
  (`contracts/v1/animations.schema.json`).
- Every new asset ships: source file, export script/settings, manifest
  entry, license receipt, headless validation log.

## 3. Standard for new heroes

Model + Generic-compatible rig; clips: Idle, Walk, Run, Basic Attack,
Q/W/E/R casts (or Cast generic), Hit, Death, Victory; PBR maps
(albedo/normal/rough [+metal/ao]); equipment mount points documented;
Playables states on Unity side; graft defs on web side; golden-vector
parity test where rules change.

## 4. Next heroes

`ARENA_PRODUCTION_PLAN` needs no new heroes; roster growth follows the
same procedure: import → validate → Playables/grafts → parity tests →
opt-in flag → pixels on real GPU.
