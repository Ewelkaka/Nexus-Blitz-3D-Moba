# Stage D8 License & Ignis Report (2026-12-12) — STATUS: PARTIAL (license plan done, Ignis BLOCKED on acquisition)

## 1. Initial state

Clean `main` @ `6c9f9a6` (D7, pushed). No code changes since; Unity +
Web + backend green per D7 baselines (web 28/28, EditMode 48/48,
PlayMode 28/28).

## 2. Commits

- Start: `6c9f9a6`.
- End: this commit (see `git log`; no push per D8 rules).

## 3. Asset audit (complete inventory, verified on disk)

| Asset group | Files | Source | License | Public repo | Build | Status |
|---|---|---|---|---|---|---|
| RFA Valkyrie | 20 FBX + 18 TGA + 5 .mat (+ metas) | Asset Store #184801 (RetroStyle Games) | Standard EULA, game-embed only | NO | YES | VIOLATION — see §5–6 |
| valkyrie-v2.glb (15.6 MB) | 1, converted from RFA | same chain | same EULA | NO | YES | VIOLATION — see §5–6 |
| Quaternius set | 4 GLB (valkyrie/melee/ranged/boss) | quaternius.com via Poly Pizza mirror | CC0 (boss mirror note: CC-BY 3.0) | YES | YES | OK, attributed in SOURCES.md |
| Spark generated | 11 GLB + 11 OBJ/MTL + ground PNG | own `tools/spark` | project-original | YES | YES | OK |
| Audio | 0 files (Mixkit CDN URLs + procedural Web Audio) | mixkit.co / own `game/music.ts` | Mixkit SFX License (free, commercial OK) / own | YES | YES | OK; CDN dependency (local copies on wishlist) |
| Code/docs/contracts/tests | — | own | project | YES | YES | OK |

RFA acquired 2026-12-11 (commits `9e9cd20`, `b737da1`) → current
post-Dec-2024 EULA applied. No separate license files ship with the
pack in-repo; terms taken from Unity's published as-terms + support
statements (Dec 2026). Audio SOURCES.md + spark SOURCES.md verified
readable UTF-8 (earlier mojibake was a shell-rendering artifact).

## 4. License verification (RFA)

- Store in finished built game (incl. commercial): ALLOWED.
- Store sources (FBX/TGA) in public GitHub: FORBIDDEN (redistribution
  bar; Unity support: "Assets cannot be redistributed as standalone
  items"; forums: "can't redistribute... including putting it in a
  public repository").
- Converted GLB in public repo: still the asset → FORBIDDEN.
- Private repo/storage: ALLOWED (no distribution).
- Publisher's free-direct channels (own site/ArtStation/itch.io) carry
  their own terms — our chain is the Asset Store EULA; switching
  chains needs a fresh download + terms filing, not an assumption.
- Pre-Dec-2024 (legacy) EULA had the same redistribution bar, so the
  acquisition date does not change the conclusion.

## 5. Legal risks

1. **RFA sources + v2 GLB in public history since Dec 2026** (pushed).
   Forward-removal stops NEW distribution; history still carries the
   files. Complete fix = history purge (BFG/filter-repo + coordinated
   force-push) — owner/legal decision, NOT executed.
2. Same trap awaits ANY standard-marketplace Ignis (Asset Store, Fab,
   ArtStation Standard, most paid itch/CGTrader/Sketchfab-Standard):
   only CC0/CC-BY (or written permission) may land in the public tree.
3. Mixkit hotlinking: license-clean for use; availability depends on
   their CDN (already documented as a gap with offline fallbacks).

## 6. Remediation recommendation

| Variant | Unity | Web | CI | Risk/effort |
|---|---|---|---|---|
| A. Written publisher permission | none | none | none | Best if granted; uncertain timeline; keep reply on file |
| B. Whole repo private | none | none | secrets fine | One switch; loses public visibility |
| C. Private art submodule/package (RECOMMENDED target) | UPM git URL + token (Resources-compatible) | build-time fetch with CI secret + fallback message | green without files (fallbacks already cover suites) | Moderate setup; code stays public |
| D. Replace with clean models | re-rig/re-tune per hero | same | green | Highest effort; web default already RFA-free (Quaternius v1) |

Delivered now (all reversible, no deletions): `docs/ASSET_LICENSE_POLICY.md`
(binding inventory + rules + acquisition runbook + permission-request
template). NO asset moved or deleted, NO history touched — awaiting
owner pick. Suggested sequence: send A-request this week (template in
policy doc) AND prepare C in parallel; if A lands, file it and stop.

## 7–8. Ignis candidates (researched, not downloaded)

| # | Candidate | Source | Price | Geo/rig/textures | License | Fit verdict |
|---|---|---|---|---|---|---|
| 1 | Elf Mage (Stuffin3D) | Sketchfab | FREE | 29.8k tris, PBR 2K + emissive, clean UVs, GLB; RIG-READY (needs rig) | CC0 (AI-made + Blender retouch) | BEST LICENSE FIT: public-repo safe, GLB-native; needs Mixamo rig + anims + fire recolor |
| 2 | Cultist Mage (theheheo) | Sketchfab | FREE | rigged + animated (LD48 jam); specs unverified | CC-BY 4.0 | license-safe + animated; dark theme off-brief, quality risk |
| 3 | Heroic Mage (marcomyly) | itch.io | $4.99 | mid+high poly + anims + 3 staffs (page summary) | "royalty-free" (full text UNVERIFIED) | best value IF terms allow hosting — verify before download |
| 4 | Fire Mage (HaydenMay) | itch.io | $2.99 | stylized, rigged + animated + textures | commercial use + mods allowed; redistribution UNVERIFIED | on-theme (fire!) but stylized, not realistic |
| 5 | Realistic Dark Sorceress | ArtStation | $35.67 | realistic, rigged, hi-res PBR (Blender/Maya/Unreal files) | Standard Use | best look; REGION-BLOCKED here, no Unity/GLB/game anims listed, no public hosting |
| 6 | Ice Queen Sorceress | ArtStation | $9 | rigged + staff (page summary) | pres. Standard (UNVERIFIED) | cheap but ice theme + same hosting bar |
| 7 | Mage Mega Pack (Navy Spade) | Asset Store | $9.90 | female mage + weapons/skins (page summary) | Standard EULA | same hosting bar as RFA |
| 8 | Rigged Female Character (ilyaainz3) | Fab/ArtStation | $39.99 | rigged base body (page summary) | pres. Fab standard (UNVERIFIED) | generic base, needs armor/kit; hosting bar |

Ranking: (1) Elf Mage — only candidate that is free + CC0 + GLB/PBR;
(2) Cultist Mage — free + CC-BY + pre-animated, theme/quality risk;
(3) Heroic Mage — cheapest full kit IF its full license allows our
use+hosting (must read before paying). All paid/ArtStation/Fab
options inherit the §5 hosting bar. Mixamo (free, Adobe ID,
royalty-free incl. games) recommended as the RIG+ANIMATION backbone
for whichever mesh wins — needs a human downloader.

## 9–10. Selected model and license

NONE selected for integration — every path needs a human action
(download with account, purchase, or license-text verification), and
D8 rules forbid faking acquisition. §7–8 is research, not procurement.
Top pick on paper: Elf Mage (CC0).

## 11–13. Unity / Web / animation integration

NOT EXECUTED (no asset). Prepared instead: import contract (humanoid
≈55–65 bones, bind feet y=0, MOBA height, clips Idle/Walk/Run/Attack/
Hit/Death/Victory + casts, PBR+normal+roughness, 2048² max), manifest
schema (same as valkyrie-v2 entry), resolver path (manifest category
`characters`, id `ignis-*`, spark flag flow), Unity target
`Assets/AetherGame/Characters/Ignis/` (mat-per-part like RFA),
graft-bone remap procedure (RFA profile pattern in SparkExport).
Estimated integration once files land: rig/import 0.5d, grafts+tuning
0.5d, both-client verification 0.5d.

## 14. Magic VFX concept (Ignis)

Hand fire (idle glow sprites), cast flashes per Q/W/E/R tinted
orange→gold, spark trails on projectiles, ground scorch decal on
impacts, explosion burst + shockwave ring on R. Reuse `CombatFX`
emitters + team palette; budget: ≤3 live systems per cast, LOW tier
halves particles. No VFX replaces the missing mesh — concept only.

## 15. Tests

- Web lint: 0. Build: green. Suite: 28/28 (D8: docs/policy only —
  baselines held).
- Unity EditMode: **48/48**. PlayMode: **28/28** (live backend, incl. FullMatch, 805 s).
- No new suites (nothing acquirable to test); no baselines lowered.

## 16. Screenshots

None new (no new model). D7 select-screen shots remain current.

## 17. Limitations

- No downloads, purchases, or license acceptances performed (D8
  rules + no operable accounts from here).
- ArtStation/Sketchfab/Fab/itch pages are JS-heavy; facts above come
  from search snippets + fetched page text and are marked where
  UNVERIFIED — re-verify at purchase time (prices/terms change).
- GT 520: no real-GPU validation possible.

## 18. User actions required (owner)

1. PICK an RFA remediation variant (§6) — suggested: C (+A request).
2. Authorize or reject any history purge (irreversible, coordinated).
3. Approve an Ignis candidate (§7–8) + budget (free–$40).
4. Download with your account (Sketchfab/itch/ArtStation/Adobe ID
   for Mixamo) into `licensed/<asset>/` + file LICENSE.txt.
5. Confirm whether the repo stays public.

## 19. D9 recommendation

After (18): import the approved mesh through the §11 contract,
rig via Mixamo if needed, grafts + finish-table entries + manifest,
both-client verification incl. GPU lookdev, then Shadow per the same
pipeline. Keep the license policy enforced at every step.
