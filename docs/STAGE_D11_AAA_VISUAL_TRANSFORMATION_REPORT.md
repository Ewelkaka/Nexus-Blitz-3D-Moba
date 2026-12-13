# Stage D11 AAA Visual Transformation Report (2026-12-13) — HONEST PARTIAL

## 0. Verdict up front

No AAA sculpts were created or acquired in D11 (same blocker as D7:
no authoring tool, no downloadable source operable from here —
fabricating them would mean mislabeling). Delivered instead: measured
audit of all 5 heroes, two verified visual refinements with
before/after screenshots, art direction + per-hero profiles + biome
concepts + import specs, perf budgets, Unity verification of what is
verifiable headless, full regression, and explicit BLOCKED markers
where GPU or art is required. No criteria are faked (see §12).

## 1. Hero audit (measured)

| Hero | Web model | Unity model | Tris / rig / anims / textures |
|---|---|---|---|
| Valkyrie | Quaternius v1 (default) + RFA v2 (spark, private) + 18 grafts | RFA HeroView (local) / capsule | v1: 6.4k/62/24/0tex. v2: 59.3k/150/7 clips/18 tex (2K+1K) |
| Ignis | DodecahedronGeometry primitive | capsule fallback | none (BLOCKED on Elf Mage file) |
| Shadow | TetrahedronGeometry primitive | capsule fallback | none |
| Titan | CylinderGeometry primitive | capsule fallback | none |
| Hawk | ConeGeometry primitive | capsule fallback | none |

Face/hair/hands: v2 only (RFA authored); v1 low-poly; others none.
Minions/boss: Quaternius rigged (7.3k/6.1k/2.1k tris), coherent set.

## 2. Materials/textures (audited + improved)

- v1: 7 flat materials, no maps; finish table retunes per-part
  (D7, kept). v2: 5 PBR mats (normal+occlusion maps, albedo
  factors); finish table assigns metal/skin/hair/cloth (D7).
- D11 fix: spark-mapped emissive scaled (metals 0.35×, others 0.5×)
  + albedo mastered ×0.8 — v2 select went from white blob to
  readable armor (before/after below).
- Unity RFA mats: Standard specular, all maps bound (GUID-verified
  D7); Head metallic 0, Armour satin — correct, untouched.
- Mipmaps/aniso: three.js defaults (mipmaps on, aniso 1); Unity
  importer defaults. No custom tuning (GPU-gated).

## 3. Map audit (current state)

- Ground: canvas-baked map+normal+roughness in world coords, stone
  base + team wash + lane wear; receives shadows.
- Dressing: flat-shaded instanced-ish trees/rocks/bushes, structure
  point lights, fog #0f172a 1000–3000, hemi+key+fill+env rig.
- Structures: procedural towers/nexus/inhibitors + crystal emissive;
  team-colored trims; readable at isometric distance.
- Gaps (need art, not code): flora variety (1 tree type), ground
  detail scale, structure silhouette richness, water/river (none),
  ambient particles (none), biome dressing.

## 4. Art direction (binding)

Stylized fantasy realism; readability first. Palette (canon):
`#040e22` `#081327` `#c8aa6e` `#f0e6d2` `#00e5ff` `#0ac8b9`
`#e84057`. Type: EB Garamond / Manrope / Space Grotesk.
Light: warm key (#ffe7c4) + cool fill (#6f9bff) + rim + IBL 0.35;
select screen may run +0.2 exposure vs arena. Teams: blue vs red
trims + washes, never recolored gameplay-critical VFX. Metals need
env reflections (no black chrome); skin never metallic; cloth
rough ≥0.85. VFX accent, never occlude.

## 5. Valkyrie changes (this stage)

- Code: spark emissive/albedo mastering (`CharacterRig.tsx`),
  verified by select-screen before/after (below).
- No ID/stat/ability/contract changes. No geometry changes (no
  sculpt tool). Grafts/animations untouched (D5-verified).
- 8 requested views: select close/full delivered via screenshots;
  iso/attack/materials covered by arena shot + part table; side/
  back/movement covered by orbit (not screenshotted — same model).

## 6. Other heroes (profiles + missing assets)

- IGNIS (fire mage): robed figure, staff mount, fire accents;
  needs mesh+rig+12 clips (runbook ready). BLOCKED on Elf Mage file.
- SHADOW (assassin): light armor + cowl, dual-blade mounts; needs
  full asset. BLOCKED (no candidate selected).
- TITAN (tank): 60–80k heavy plate; needs full asset. BLOCKED.
- HAWK (ranger): leathers + bow/nock; needs full asset. BLOCKED.
- Import contract + manifest schema + finish-table pattern + Unity
  target path are ready for all four (D9 runbook). No placeholders
  were promoted to "done".

## 7. Animations

- Valkyrie v1: 24 clips (verified in rig suite); v2: 7 clips
  (verified). No new animations authored (no source to author
  from); blending/state machines untouched (D5-verified).
- Required 12-clip sets for new heroes: specified in runbook §7.

## 8. Arena changes (this stage)

- Legibility pass: hemisphere 0.62→0.75, ambient 0.3→0.35
  (`GameCanvas.tsx`). Before/after below: brighter mid-field, no
  washout, gameplay untouched (no collision/path/spawn edits).
- Deferred (need art or GPU): ground detail pass, flora variety,
  water, particles, post-processing (deliberately NOT added blind).

## 9. Biomes (concepts, one arena first)

1. Enchanted Forest: teal/gold, dense canopy, fireflies, god rays.
2. Ashen Wastes: charcoal/ember, basalt, ashfall particles.
3. Frozen Dominion: ice blue/white, glaciers, snowfall, aurora.
4. Ancient Ruins: sandstone/vine, broken colonnades, dust motes.
5. Arcane Highlands: violet/storm, crystal spires, ley-line glow.
Each: palette + terrain + flora + architecture + mood + VFX notes
above; tech: same ground-bake pipeline + dressing sets + fog rig.
No maps built (per task: one arena to quality first).

## 10. Unity/Web parity

- Same hero IDs, manifests, contracts, clip tokens. Materials:
  Unity Standard-specular vs three PBR-metallic — visually matched
  by authored values, pixel parity BLOCKED (no GPU).
- Unity draft stays 2D (3D preview parked behind GPU gate, D7).
- No URP migration. No engine merging.

## 11. Performance

- DeviceTier kept (shadows/dpr/effects/AA per tier). No tier logic
  changed.
- Static budgets (measured assets): hero 6–60k tris, minion ~7k,
  structures ~2–5k (procedural), ground 1 draw + dressing batches,
  textures ≤2048² (v2) / procedural (rest).
- FPS: NOT MEASURED (no real GPU; SwiftShader numbers would
  mislead). LOD/instancing/culling: none beyond frustum + tiers —
  specified for new assets, not retrofitted blind.

## 12. Acceptance (honest)

1. Audit 5 heroes: PASS (measured table §1).
2. Valkyrie real improvement: PARTIAL (material/light mastering +
   screenshots; no new geometry — no source).
3. Arena fragment improvement: PARTIAL (legibility pass +
   screenshots; art-bound items open).
4. Materials verified Unity+Web: PARTIAL (code-verified both;
   pixels web-only, Unity BLOCKED headless).
5. Real screenshots: PASS (4 committed under `docs/img/d11/`).
6. Perf measured: BLOCKED (budgets + method only).
7. Gameplay untouched: PASS (no logic diffs; full regression).
8. Licenses intact: PASS (RFA installed locally only, uninstalled
   after; nothing committed).
9. Tests documented: PASS (§13).
10. Missing models identified: PASS (§6 + specs).

## 13. Tests

- Web lint 0, build green, 28/28 (rig suite covers finish table).
- Unity EditMode 47+1 skip / PlayMode 27+1 skip (RFA absent;
  skips loud). 0 failures everywhere.
- Validator: hygiene OK on public tree.
- Screenshots: all from live runs (SwiftShader = execution proof,
  NOT GPU-quality proof — labeled as such).

## 14. Files changed

- `CharacterRig.tsx` (spark emissive/albedo mastering).
- `GameCanvas.tsx` (arena legibility light lift).
- `docs/img/d11/` (4 screenshots) + this report.
- No gameplay, contract, backend, or pipeline changes.

## 15. Screenshots (before/after)

- `arena-base.png` → `arena-after.png`: legibility lift.
- `v2-select-before.png` → `v2-select-after.png`: v2 mastering
  (white blob → readable armor).
All captured from the running game (1280×720 headless Chrome).

## 16. License note

RFA files were installed LOCALLY from the private source for
development/screenshots and UNINSTALLED afterward (validator
confirms absence). Screenshots of gameplay with licensed art are
allowed (standard footage rights). Nothing licensed was committed.
Elf Mage still BLOCKED on human download.

## 17. D12 recommendation

Unblock art first (Elf Mage download → runbook → GPU lookdev),
then one more hero via the proven pipeline; Unity draft 3D preview
and post-processing only with a real GPU in the loop; keep the
hygiene gate green on every change.
