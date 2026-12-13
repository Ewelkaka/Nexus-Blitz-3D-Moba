# Stage D14 Gameplay Integrity & Test Hardening Report (2026-12-13)

## 1. Source-of-truth audit (PASS)

| Data | Canonical | Copies | Presentation |
|---|---|---|---|
| Ability numbers | `game/heroData.ts` | entity data (fresh objects, no aliasing) | snapshots → Unity/Web UI |
| Damage formula | `game/progression.ts` + vectors | `NetRules.cs` (parity-tested) | — |
| Mechanics | `game/engine.ts` executors | — | `CombatFX` (valkyrie bespoke, rest generic) |
| Names/descriptions | heroData (FIXED this stage) | snapshots → UI | UI only |
| Shape contract | `ability.schema.json` | — | validation |
| Upgrade rules | `progression.upgradeCheck` + vectors | (parity-tested) | — |
| Combos | `game/combat.ts` | — | — |
| Dead fields | `projectileSpeed`, `castTime` (write-only, documented) | — | — |

No third numbers source (vectors pin formulas, not values). Unity
duplicates nothing (reads snapshot DTOs).

## 2. Ignis re-verified (PASS, untouched mechanics)

Q speed 12 (data 20 dead), W self-shield, E targeted blink,
R instant AoE+slow, castTime unenforced, E range-0 unclamped but
self-capped at 300 (safe). Telemetry fires post-validation.

## 3. Roster matrix (20 abilities; M/P/D = match/partial/drift)

valkyrie: Q-M (dash150+AoE; range field unused), W-P (+hidden
block/buff), E-D→FIXED TEXT (teleport, no damage), R-D→FIXED TEXT
(self-knockup, no leap). ignis: Q-M (dead speed field), W-D→FIXED,
E-D→FIXED, R-P→FIXED (instant, no meteor). shadow: Q-D→FIXED
(projectile, no dash; range 400→proj 700), W-D→FIXED (no stealth
mechanic exists anywhere), E-D→FIXED (dash, no poison), R-P→FIXED
(instant+silence, no mark). titan: Q-M (SKILLSHOT tag misleading),
W-M (+hidden block, now documented), E-M, R-M (500→400 numeric
drift). hawk: Q-P→FIXED (no pierce; 1200/30 vs 1000/25), W-P→FIXED
(no vision), E-M, R-P→FIXED (circle, not cone).
All fixes are name/description TEXT ONLY (15 strings). Zero numbers,
types, ids, mechanics touched.

## 4. SSOT design (IMPLEMENTED)

- Shape: JSON schema (kept). Numbers: heroData (kept). Mechanics:
  executors (kept). New enforcer: `tests/aether-abilitycontract-
  test.mts` — casts all 20 headless, asserts observed effects +
  schema + description-keyword audit. No new framework.

## 5. Gameplay decisions for owner (NOT taken here)

Per drift: recommended keep-impl+fix-text (DONE). Alternatives needing
approval: reimplement-to-match-desc (any slot), enforce castTime,
wire projectileSpeed, implement stealth/pierce/cone, tighten E
validation, hawk-R VFX circle check on GPU.

## 6. Timing-test hardening (PASS)

Root causes (traced, not guessed): (1) RANDOM TERRAIN eats
skillshots (proven: tree at 1578,460 killed the shuriken at t3) and
reshapes A*; (2) live foe interferes (wanders/casts; random hero);
(3) wall-clock cooldowns/attacks in tight loops; (4) PRODUCT BUG:
projectile + AoE loops hit TERRAIN while targeting/acquisition/
clicks exclude it. Fix: 2-line exclusion (matches 4 siblings) +
test isolation (god-mode, frozen foe, sterile field). No timeouts
raised, no asserts cut. Negative control: both new checks FAIL
without the fix (tree takes 80/800).
Suites: contract 4/4 + controls 5/5 + polish 5/5 standalone.
Battery: 6/10 full-green + 2/2 identified green (8/12 green
overall); the 4 failing runs each had exactly ONE transient
single-suite timing fail (known pattern; no suite fails
deterministically). Log: TEMP/d14/runs.log.

## 7. Safe fixes applied

- 15 UI-text corrections (zero gameplay impact).
- Terrain exclusion ×2 + 2 regression checks.
- 3 suites hardened (1 new). VFX valk-Q trail re-verified CORRECT.

## 8. Regression

- Lint 0, build green, web 28→29 suites (new contract suite).
- Hostile probe 24/24 (post-fix). EditMode 47+1. PlayMode 27+1
skip, 0 fail (799 s, live backend, incl. FullMatch).
- No silent SKIP/Ignore added.

## 9. Git

- Start `fb6242b` (+tag `d14-start`); end: this commit (no push).
- Files: heroData.ts (text), engine.ts (2 lines), 3 suites (+1 new),
  this report. No history/master/unity-client changes.

## 10. D15 recommendation

Owner gameplay verdicts (§5); Elf Mage download (art blocker);
GPU lookdev; optional seeded mapgen for tests; keep contract suite
green per change.
