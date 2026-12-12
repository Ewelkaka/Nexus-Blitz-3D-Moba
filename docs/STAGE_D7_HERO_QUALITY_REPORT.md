# Stage D7 Hero Quality Report — audit, pipeline upgrades, AAA gap analysis (2026-12-12)

## 1. Hero audit (measured, GLB parsed byte-level)

| Hero | Web model | Unity model | Tris / bones / anims / textures |
|---|---|---|---|
| Valkyrie | Quaternius `valkyrie.glb` (default) + 18 grafted armor pieces; RFA `valkyrie-v2.glb` (spark opt-in) | RFA FBX via Playables (local player only) | v1: 6.4k tris, 62 bones, 24 clips, 0 textures (7 flat mats). v2: 59.3k tris, 150 bones, 7 clips, 18 textures (2048²+1024² PNG, JPEGs), 5 PBR mats |
| Ignis | single DodecahedronGeometry primitive | generic/capsule fallback | procedural; no rig, no anims, no textures |
| Shadow | single TetrahedronGeometry primitive | generic/capsule fallback | procedural; no rig, no anims, no textures |
| Titan | single CylinderGeometry primitive | generic/capsule fallback | procedural; no rig, none |
| Hawk | single ConeGeometry primitive | generic/capsule fallback | procedural; none |

- Minions: Quaternius rigged (melee 7.3k tris/24 clips, ranged 6.1k/24, flat mats, no textures). Boss: Quaternius zombie 2.1k tris + 1 texture.
-/licenses: Quaternius CC0 documented (`public/models/SOURCES.md`).
  Valkyrie RFA: Unity Asset Store FREE pack #184801, Standard EULA —
  see §8 (compliance finding).
- Verdict per hero: Valkyrie = only hero with real models (v1 stylized
  + v2 semi-realistic, best available); other four = placeholder
  primitives. No hero meets the AAA-realistic bar today.

## 2. Changes delivered (code-verified, no fake assets)

1. **PBR finish table for textured heroes** (`game/materials.ts`):
   the mapped branch was one flat 0.85/0.05 finish for every part
   (plate armour rendered as dull plastic; the file's own metalness
   1.0 is equally wrong on skin). Now per-part: armour/weapon metal
   0.9, head/skin metal 0, hair matte, cloth rough 0.9. Boss keeps its
   neutral finish (asserted).
2. **HeroSelect studio rig** (`HeroSelect.tsx`): local PMREM
   RoomEnvironment (same pattern as GameCanvas — metals need an env
   map or render black), rim/back light, exposure rebalanced for
   bright PBR albedos (key 1.6→1.1, hemi 0.7→0.55, env 0.35).
3. **Rig suite extended** (`aether-rig-test.mts`): v2 clips (7),
   v2 skin/texture presence, all 5 v2 materials intentionally
   finished, 6 finish assertions. Suite green.
4. Screenshots: v1 select (good, no regression), v2 select (renders;
   runs hot — needs GPU-side lookdev tuning, see §6).

## 3. New models and sources

NONE created or imported in D7. Reason, stated plainly: AAA-realistic
human sculpts (faces, hair, hands) cannot be authored by the tools
available in this session (code/procedural/Blender-scripting produce
stylized work at best), and licensed downloads (Mixamo/Asset Store/
Sketchfab) require interactive accounts this session cannot operate.
Fabricating "AAA" here would mean mislabeling procedural work — not
done. Sourcing options researched instead (§5), specs written (§4).

## 4. Per-hero asset specs (for artists or licensed packs)

Common contract (both clients): humanoid rig ≈55–65 bones,
MOBA height ≈120 world units web / 3.2 m Unity, feet at y=0,
clips Idle/Walk/Run/Attack/Hit/Death/Victory (+Cast set where the
kit needs it), PBR BaseColor+Normal+Roughness(+Metallic/AO),
2048² hero textures max (1024² LOW tier), weapon mount at hand bone,
no geometry interpenetration in bind pose.

- VALKYRIE (warrior, sword+shield, frontline): keep RFA identity as
  reference; target 50–70k tris, 4–6 material sets (skin/hair/cloth/
  leather/metal), face with equations-ready topology. Closest to done.
- IGNIS (mage): robed figure, fire accents, staff/wand mount; cloth
  sim optional (skinned fallback required); cast poses per Q/W/E/R.
- SHADOW (assassin): light armor + hood/cowl, dual blades or
  dagger+claw mounts; slim 40–55k silhouette; crouch-friendly hips.
- TITAN (tank): massive 60–80k, heavy plate + pauldrons, reads mass
  at MOBA distance; oversized weapon mount; stomping locomotion.
- HAWK (ranger): light leathers + quiver, bow mount with string
  nock point; aim/draw/fire poses; hood-down readable head.
- Minions/boss: Quaternius CC0 set is coherent; no change needed.

## 5. Sourcing research (all licenses checked, Dec 2026)

- **Mixamo (Adobe)**: FREE with Adobe ID, royalty-free incl.
  commercial games; auto-rig + 100s of animations, FBX export.
  Best for: rigging/animating custom meshes. Limits: characters are
  generic (no fantasy armor); needs a human to download. Strongly
  recommended as the animation backbone.
- **Unity Asset Store paid packs**: e.g. realistic Female Warrior
  ~$35, Mage Mega Pack ~$10, bundles $80+. Quality varies per
  author; art direction must be curated. EULA: game use OK, see §8.
- **RetroStyle Games** (current Valkyrie author): same-author sets
  would match art direction; check publisher page for mage/male
  counterparts. Also distributes free packs directly (terms vary by
  channel — verify per download).
- **Quaternius (CC0)**: stays for minions/boss; author has no
  realistic humans — not a hero source.
- NOT viable autonomously: any login-walled download; AI mesh
  generators (no approved tool/output contract here).

## 6. Materials, textures, presentation

- Web: finish table (§2.1) + studio rig (§2.2); v1 verified good on
  screenshot; v2 renders with correct part separation but runs hot
  (bright albedo + emissive lift + env). Remaining knob list for a
  GPU session: emissive lift scale for bright albedos, key/env trim,
  per-skin exposure. Do NOT iterate blind further.
- Unity: RFA mats fully wired (Standard specular, Base/Normal/
  Specular/Occlusion assigned, Head metallic 0, GUIDs verified bound).
  No change needed; pixels need real GPU.
- Unity draft is 2D uGUI (no 3D preview). A RenderTexture preview is
  implementable but unverifiable headless — parked behind the GPU
  gate with this note instead of shipping blind.
- LOD: no hero LOD sets exist (single-geometry assets). Policy set:
  ship LOD0 only until real sculpts land; DeviceTier governs
  pixelRatio/shadows/effects, not geometry swaps. Tri budgets per
  hero in §4 cap future assets.

## 7. Unity integration

- RFA FBX + 16 clips + 18 TGAs + 5 mats load via Resources; GUID
  binding verified (`Head_BaseColor` GUID matches). Playables graph
  (Idle/Run/Attack/Death/Hit/Victory) covered by EditMode graph test.
- Non-valkyrie heroes: fallback views only (matches web gap).
- No Unity code changed in D7 (audit + materials verification only).

## 8. Licenses — COMPLIANCE FINDING (HIGH, legal, needs owner action)

Unity Asset Store Standard EULA forbids redistributing asset sources
— including in a PUBLIC GitHub repository; assets may ship only
inside finished built games (Unity support + forum consensus,
verified Dec 2026). This public repo currently hosts RFA sources
(`Assets/Resources/Heroes/Valkyrie/*`: FBX + TGA) AND the converted
`valkyrie-v2.glb`. Remediation options (owner decision, not taken
unilaterally): (a) publisher permission for public hosting;
(b) re-source from RetroStyle's free-direct channel if its terms
allow; (c) move licensed art to a private submodule/LFS + gitignore;
(d) make the repo private. Quaternius CC0 assets are unaffected.

## 9. Test results

- Web lint: 0 errors. Web build: green.
- Web suite: **28/28** (2 consecutive clean runs; 1 transient single
  failure, known no-load flake pattern, unreproduced).
- Rig suite: v2 clips/materials/finishes all green (14 new checks).
- HeroSelect screenshots: v1 good, v2 rendering (hot — GPU tuning).
- Unity EditMode: 48/48. Unity PlayMode: see line below.
- Unity PlayMode: **28/28** (live backend, incl. FullMatch, 676 s).

## 10. Per-hero quality grades (honest, today)

- Valkyrie: v1 stylized-good / v2 semi-realistic-good (best in
  project; needs GPU lookdev). Mechanics: full.
- Ignis/Shadow/Titan/Hawk: PLACEHOLDER (single primitives web,
  fallbacks Unity). Mechanics: full (stats/abilities untouched).
- No hero is declared AAA. No model was faked.

## 11. Limitations and next step

- No real-GPU verification possible here (GT 520); all pixel claims
  are SwiftShader-observed and labeled as such.
- AAA sculpts need artists or licensed packs + a human downloader;
  pipeline (rig/graft/finish/manifest/resolver/Unity import) is
  ready to receive them — that was the attainable D7 win, done.
- Recommended next: resolve §8 FIRST (blocks public beta with RFA
  art), then acquire/commission Ignis per §4 (proves the pipeline on
  hero #2), GPU lookdev pass, Unity draft 3D preview.
