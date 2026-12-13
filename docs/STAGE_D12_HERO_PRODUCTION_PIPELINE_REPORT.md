# Stage D12 Hero Production Pipeline Report (2026-12-13) — PIPELINE READY, ART BLOCKED

## 1. Pipeline audit

| Stage | Verdict | Evidence |
|---|---|---|
| SOURCE ASSET | PARTIAL | Quaternius CC0 + private RFA present; 4 heroes have no source |
| LICENSE VALIDATION | PASS | policy + per-asset SOURCES + hygiene gate (validator green) |
| IMPORT | PASS | validate.mjs + runbook + check-hero.mjs (PASS-baselined) |
| MODEL VALIDATION | PASS | rig suite (joints/tris/clips/materials) |
| MATERIAL VALIDATION | PASS | finish table + 35-material suite coverage |
| RIG VALIDATION | PASS | graft-bone + joint checks (v1 62, v2 150 joints) |
| ANIMATION VALIDATION | PASS | clip-presence checks (v1 24, v2 7) |
| MANIFEST | PASS | extended schema enforced by suite (12 entries) |
| UNITY + WEB | PARTIAL | web manifest-driven; Unity paths hardcoded (documented rule) |

Single standard exists and is enforced; no second pipeline created.

## 2. Valkyrie benchmark (re-verified + lookdev)

- v1: 6.4k tris / 62 joints / 24 clips / 0 textures (unchanged).
- v2: 59.3k tris / 150 joints / 7 clips / 18 textures (unchanged).
- Lookdev: front/side/back/face screenshots captured (spark, local
  RFA install). Grades: silhouette GOOD, armor detail GOOD at select
  distance, face/hair FAIR (small, bright; needs GPU close-ups),
  materials read per-part after D11 mastering.
- Walk/Attack screenshots: NOT VERIFIED (clips asserted present +
  exercised in D5 live matches; no staged combat shots this round).
- Verdict: best-in-project reference; NOT declared AAA (needs GPU).

## 3. Ignis (BLOCKED, re-verified)

- Elf Mage page live: CC0 badge, 29.8k tris, GLB PBR 2K, downloadable
  flag — unchanged. File NOT acquired (login wall; no local copy).
- Import path ready: resolver proven, check-hero proven, runbook
  ready, Unity target path reserved. Needs human download ONLY.

## 4–6. Shadow / Titan / Hawk (production briefs)

- SHADOW (assassin): slim 40–55k humanoid, cowl + light plate +
  leather, dual-blade mounts, violet-black energy accents; anims:
  crouch-idle, dash-run, dual slash combo, stealth-cast set.
- TITAN (tank): massive 60–80k, full plate + pauldrons + greaves,
  hammer/shield mounts, stomping locomotion, ground-slam casts.
- HAWK (ranger): athletic 45–60k, leathers + quiver, bow + nock
  point + arrow projectiles, draw/aim/fire poses, roll dodge.
- Shared: PBR + normal + roughness (+AO), 2048² max, bind feet y=0,
  MOBA height, 12-clip set, mount bones, CC0/CC-BY-or-better
  license with filed text. Briefs only — NO models (honest).

## 7–9. Tech/material/animation standards

- Geometry: clean topology, correct normals/UVs, 5k–120k tri budget
  (enforced by check-hero), LOD schema ready (`LODProfiles: []`).
- Materials: BaseColor + Normal + Roughness (+Metallic/AO/Emission
  where authored); finish table maps parts; skin never metallic.
- Rig: humanoid ≈55–65 bones; graft-bone + joint-count suite gates;
  retarget via Mixamo/Rigify path documented.

## 10. Manifests/resolvers

- Manifest extended (D12): assetVersion, source, license,
  texturePaths, materialProfile, rigProfile, LODProfiles, checksum,
  heroId (characters). Model→`path`, animationSet→`animations`,
  validationStatus→`status` mapped (no duplicated data).
- Suite enforces the schema on the real manifest (12/12 green).
- v2 checksum matches the D9 backup hash (cross-verified).
- Web resolves from manifest; Unity uses Resources-path convention
  (documented mapping rule; no code change — unverifiable headless).

## 11. Screenshots (`docs/img/d12/`)

`valk-v2-front/side/back/face.png` — live runs, SwiftShader
(execution proof, NOT GPU-quality proof).

## 12. Tests

- Hygiene: OK. Lint: 0. Build: green. Web: **28/28** (2/3 full
  runs; 1 transient `aether-controls` flake, known pattern, 2/2
  green standalone — NOT a regression: D12 touches no engine code).
- Unity EditMode: **47+1 skip**. PlayMode: **27+1 skip, 0 fail**
  (755 s, live backend, incl. FullMatch).
- check-hero: v2 PASS / missing-file FAIL / v1 honest partial-FAIL.
- Validator modes + installer battery carried from D9/D10 (unchanged
  code paths re-verified where touched: none).

## 13. Hardware limits

- GT 520: pixels SwiftShader-only; FPS unmeasured; Unity visuals
  unverifiable headless. All pixel claims labeled accordingly.

## 14. License issues

- None new. RFA installed locally ONLY for benchmark screenshots,
  uninstalled after (validator confirms absence). Screenshots show
  gameplay renders (allowed footage use). Elf Mage CC0 re-verified.

## 15. Missing assets

- Ignis mesh (blocked: human download). Shadow/Titan/Hawk meshes
  (blocked: no candidates selected). LOD sets (none authored).
  Flora/structure variety art (concepts only).

## 16. D13 recommendation

First human action unlocks everything: download Elf Mage → run the
import runbook end-to-end (proves the pipeline on hero #2) → GPU
lookdev pass → repeat for Shadow. Keep every gate green per change.
