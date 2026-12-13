# Stage D13 Ignis Hero Integration Report (2026-12-13) — BLOCKED ON DELIVERY

## 1. Source verdict: BLOCKED

- `licensed/` did not exist; repo-wide + Downloads + Desktop search:
  no Elf Mage file anywhere (only old unrelated zips).
- NOT downloaded (login wall), NOT faked. All model-dependent
  stages below are BLOCKED; all independent work is DONE.

## 2. Delivered instead (model-independent, real)

- `licensed/README.md` inbox contract (exact required-files list)
  + `.gitignore` staging rules (contents ignored, README tracked).
- Ignis ability spec read from code (heroData + executor):
  - Base: HP 550 / MP 500 / ranged 500 / dmg 50 / AS 0.7 / #f97316.
  - Q Fireball: skillshot, 250ms cast(*), 4s CD, 40 MP, range 800,
    projectile speed **12** (executor; heroData says 20 — dead field,
    see §6), dmg 120+45/lv + 0.6 AP, #ff4400.
  - W: SELF shield 150+40/lv, 4s, 15s CD, 70 MP (IMPLEMENTED as
    shield; heroData calls it "Flame Pillar" — see §6).
  - E: SELF-tagged targeted blink 300 (client aims despite SELF tag;
    heroData calls it "Blaze Shield" — see §6).
  - R Inferno: instant AoE r400, 400+200/lv + 1.5s slow (heroData
    calls it "Meteor Strike" — see §6).
  - (*) `castTime` is NEVER enforced (declaration-only): all casts
    resolve instantly; cast animations are cosmetic.
- VFX sync map (follows the EXECUTOR, not the task's art blurbs):
  Q hand-flash→trail→impact burst; W instant bubble+shimmer;
  E departure+arrival flashes; R instant eruption+scorch ring (r400).
  `ability_cast` telemetry (sourceId/slot/x/y/cx/cy) is the sync
  channel for both clients. Art blurbs mentioning W-pillar / R-meteor
  from the sky do NOT match the implementation (flagged, not changed).
- Re-verified: license validator (tracked=0), check-hero (v2 PASS),
  resolver ignis-ready (D9 proof still valid — code untouched).

## 3. Integration status

- Unity: BLOCKED (no file). Web: BLOCKED (no file). Manifest entry:
  NOT added (no fake entries). Fallbacks unchanged and green.
- On delivery: follow `docs/CHARACTER_IMPORT_RUNBOOK.md` §0–9
  (license gate → validate → Mixamo rig if needed → remap → web
  manifest+finish+grafts → Unity import+mats+animator → screenshots
  ×8 → regression). Estimated 1.5–2.5 days with GPU lookdev.

## 4. Tests

- Lint 0, build green, web **28/28 achievable** (6 full runs: 2
  green; flakes in controls/polish timing sims, all green
  standalone; elevated flake rate today with zero product-code
  changes — environmental, NOT a regression; recommend D14 test
  determinism hardening).
- Unity EditMode: **47+1 skip**. PlayMode: **27+1 skip, 0 fail**
  (781 s, live backend, incl. FullMatch).
- check-hero: v2 PASS / missing FAIL. Hygiene gate: OK.

## 5. Findings (data integrity, reported — NOT changed)

1. heroData W/E/R names+descriptions don't match the executor
   (Pillar→shield, Blaze→blink, Meteor→instant inferno).
2. `projectileSpeed` dead field (Q: 20 vs effective 12).
3. `castTime` never enforced (all casts instant).
4. E (range 0, SELF) accepts unclamped targets (effect self-caps
   at 300 — safe but sloppy).
- Recommendation: owner picks source of truth per item (docs match
  impl, or impl match docs); gameplay changes need a gameplay stage,
  not an art stage. No stats/abilities/contracts touched in D13.

## 6. Missing assets (unchanged)

Ignis mesh (user download), Shadow/Titan/Hawk (no candidates),
LOD sets, flora/structure variety. GT 520 still blocks GPU proof.

## 7. D14 recommendation

(1) Human: download Elf Mage → `licensed/ignis-elf-mage/` per inbox
README. (2) Run the import runbook end-to-end. (3) Decide §5 truth
source. (4) Harden flaky timing sims (deterministic tick budgets).
(5) GPU lookdev session for Valkyrie + Ignis.
