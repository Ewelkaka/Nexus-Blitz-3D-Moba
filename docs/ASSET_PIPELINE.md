# Asset Pipeline (both clients)

Chain (IMPLEMENTED, verified end-to-end 2026-12-11):

```
Asset Store #184801 (RFA/Female Assassin, FREE, Standard EULA)
  -> AetherRiftAssetWorkshop (Unity 6000.7.0f1, Built-in, UnityGLTF 2.25.1)
  -> SparkExport.cs (RFA profile: bone remap + Animator rebuild, GLB v2)
  -> tools/spark/validate.mjs (gates) -> manifest.json
  -> public/assets/spark/imported/valkyrie-v2.glb (validated)
  -> CharacterRig.tsx (opt-in override, shipped fallback)
```

## 1. Source formats

- Unity import: FBX + TGA (RFA pack: `RFA/*/Models/*.fbx`,
  `RFA/Common/Textures/*.tga` 1024²) + `.controller`/prefabs.
- Browser import: GLB 2.0 only. FBX is magic-checked, never `validated`
  (no FBX parser vendored). GLB v3 rejected (three.js cannot read it).

## 2. Rig and bone contract

File-level names (exact): `Wrist.R/L`, `LowerArm.L/R`,
`Shoulder.L/R`, `LowerLeg.L/R`, `Chest`, `Head`.
RFA source is UE-convention (`hand_r`, `lowerarm_r`, …) and is remapped
at export; the pack on disk is untouched.

CRITICAL runtime rule (proven in headless Chrome): three.js
`GLTFLoader` sanitizes node names (`PropertyBinding.sanitizeNodeName`:
strips `[] . : /`, spaces → `_`, `_N` dedupe). Runtime names are
`WristR`, `LowerArmL`, … — `CharacterRig.tsx findBone()` mirrors this
rule and prefers `isBone` (disambiguates mesh `Head` vs bone `Head`).
The Unity client MUST use file-level names; the browser client MUST use
sanitized names. Both are pinned by this doc.

## 3. Animation identifiers

GLB clip = Animator state name: `Idle_Sword`, `Walk`, `Run`,
`Attack_Sword_Slash`, `Death`, `HitRecieve` (intentional `ie` spelling —
matches rig prefs AND validator gates), `Victory_Wave`. Matching is
case-insensitive substring on both sides.

## 4. Materials and equipment

- PBR Standard/Lit, textures ≤4096 px, embedded in GLB.
- Equipment grafts mount by bone name with authored offsets
  (`UnitModels.tsx` Valkyrie graft set). Graft offsets were authored for
  the shipped proportions — re-verify visually per model.

## 5. Asset versioning (PARTIAL)

Manifest entries carry id/status/format/skeleton/animations
(`public/assets/spark/manifest/manifest.json`), sources in
`public/assets/spark/SOURCES.md`. PROPOSED: `assetVersion` per entry +
validator support, so clients can pin and roll back models.

## 6. Cross-client reuse

Yes — non-destructive: Unity consumes the source FBX (+ DOTween-free
Animator), the browser consumes validated GLB v2. No conversion touches
sources. Unity-side import requirements for new assets: Humanoid/Generic
rig, contract bone names (or a documented export-time remap profile),
Animator states from §3, Built-in (current) or URP (post-migration)
materials.
