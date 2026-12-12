# Character import runbook (Stage D9; reusable for Ignis/Shadow/Titan/Hawk)

Provenance chain: RFA Valkyrie import (Dec 2026). Every step must leave
evidence (command output, screenshot, or test line) — never declare an
import done from file presence alone.

## 0. License gate (STOP if any answer is no)

1. Is the license text saved next to the download?
2. Does it allow commercial game use + needed modifications?
3. Is public-repo hosting allowed (CC0/CC-BY/written permission)?
   If NO → files go to the PRIVATE source only
   (`docs/PRIVATE_ART_SETUP.md`); the public tree keeps fallbacks.

## 1. Acquire (human)

- Download with your own account; never share credentials.
- Save to a staging dir OUTSIDE the repo; record URL, author, date,
  price/order in `SOURCES.md` next to the final location.
- Verify integrity (size + SHA-256 in your notes).

## 2. Validate raw asset (executed)

```powershell
node tools/spark/validate.mjs <file> --category=characters --id=<hero>-v1 [--check-only]
```

Expect `validated` (skeleton + mount bones + min clips). Inspect
counts with the D7 GLB auditor pattern (meshes/tris/bones/anims/
materials/images) and record them in the report.

## 3. Rig (only if the mesh is unrigged, e.g. Elf Mage)

- Preferred: Mixamo (free, Adobe ID, royalty-free incl. games):
  upload FBX/OBJ/ZIP, place markers, download T-pose + each clip.
- Alternative: Blender Rigify / automatic weights (fully offline).
- Requirement: humanoid ≈55–65 bones, feet at y=0 in bind pose.
- Re-export: GLB (web, embedded textures) + FBX (Unity).

## 4. Retarget / remap

- Map source bones/clips to the CharacterRig contract
  (`Idle/Walk/Run/Attack/Hit/Death/Victory` + casts); add a profile
  next to the RFA one if names differ (`tools/spark/*`, SparkExport).
- Weapon/equipment mounts: hand bone + named sockets; verify with the
  rig suite graft section (extend bone lists per hero).

## 5. Web integration

- Place GLB at `public/assets/spark/imported/<hero>-vX.glb`
  (CC0/CC-BY/permitted ONLY — else private source + fallback).
- Add the manifest entry (`status: validated` only after §2).
- Extend `game/materials.ts` finish rules for the file's part names;
  extend `tests/aether-rig-test.mts` (clips + materials + joints).
- Screenshot HeroSelect + arena (default + new model); compare.

## 6. Unity integration

- Import FBX + textures under
  `Assets/AetherGame/Characters/<Hero>/` (private path if licensed).
- Materials per part (Standard, maps assigned); Animator/Playables
  graph mirroring the web state priority; prefab + mount points.
- Extend `HeroView`-style spawn or generalize it; add
  `Vickyrie_ModelClipsAndGraph`-style parity coverage.
- Verify on real GPU before declaring visual PASS.

## 7. Animations (all 12)

Idle, Walk, Run, Basic Attack, Cast Q/W/E/R, Hit, Death, Respawn,
Victory. Check hands/skin­ning/transitions in both clients; keep
ability behavior unchanged (animation follows gameplay, not reverse).

## 8. VFX + DeviceTier

- Hero-tinted emitters via `CombatFX`; LOW tier halves particles.
- Tri/texture budgets per tier (see D7 report §4/§6); record actuals.

## 9. Regression before commit

- `node tools/licensed-assets-check.mjs` (both modes as applicable),
  lint, build, 28 web suites, EditMode, full PlayMode, select-screen
  screenshots. Resolve or report every red/skip honestly.
