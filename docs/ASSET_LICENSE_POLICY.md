# Asset License Policy — Aether Rift (D8, binding for contributors)

## 1. Rules

1. Every binary asset (model, texture, sound, animation) MUST have a
   row in the inventory (§2) with source + license BEFORE it enters
   `main`.
2. Public-repo hosting is allowed ONLY for: project-original content,
   CC0, CC-BY (with attribution kept in the nearest SOURCES.md), and
   assets with WRITTEN public-hosting permission on file.
3. Marketplace assets under standard EULAs (Unity Asset Store, Fab,
   ArtStation Standard, most itch.io/CGTrader/Sketchfab-Standard
   licenses) allow GAME USE (including commercial) but FORBID
   redistributing sources — including public Git. They must live in
   the licensed-art location (§4), never in `main`'s public tree.
4. No purchase, license acceptance, or account action is ever taken
   by automation. Humans acquire; automation integrates and validates.
5. Never commit tokens, store credentials, or private URLs.

## 2. Inventory (2026-12-12)

| Asset group | Files | Source | License | Public repo | Build | Status |
|---|---|---|---|---|---|---|
| RFA Valkyrie sources | 20 FBX + 18 TGA + 5 .mat | Asset Store #184801 (RetroStyle) | Standard EULA (game-embed only) | NO | YES | VIOLATION — remediate (D8 report §6) |
| valkyrie-v2.glb | 1 (derived from RFA) | same chain | same EULA | NO | YES | VIOLATION — remediate |
| Quaternius set | 4 GLB | quaternius.com via Poly Pizza | CC0 (+CC-BY 3.0 mirror note: boss) | YES | YES | OK, attributed |
| Spark generated | 11 GLB + 11 OBJ/MTL + ground PNG | own tools (`tools/spark`) | project-original | YES | YES | OK |
| SFX | 0 files (Mixkit CDN URLs) | mixkit.co | Mixkit SFX License (free, commercial OK) | YES (no files) | YES | OK; vendor dependency noted |
| Music/ambient/motifs | procedural (Web Audio) | own (`game/music.ts`) | project-original | YES | YES | OK |

## 3. Evaluated candidates (Ignis) — license snapshot

| Candidate | License (as advertised) | Public-repo safe? |
|---|---|---|
| Elf Mage (Sketchfab, Stuffin3D) | CC0 | YES |
| Cultist Mage (Sketchfab, theheheo) | CC-BY 4.0 | YES + attribution |
| Fire Mage (itch.io, HaydenMay) | commercial use + mods allowed | UNVERIFIED for redistribution — read full terms before hosting |
| Heroic Mage (itch.io, marcomyly) | royalty-free (page summary) | UNVERIFIED — read full terms before hosting |
| Realistic Dark Sorceress (ArtStation) | Standard Use License | NO (paid marketplace standard) |
| Ice Queen Sorceress (ArtStation) | pres. Standard (UNVERIFIED) | assume NO until verified |
| Mage Mega Pack (Asset Store) | Standard EULA | NO |
| Rigged Female Character (Fab) | pres. Fab standard (UNVERIFIED) | assume NO until verified |

"UNVERIFIED" means: not hosted until a human reads the full license
text at purchase/download time and files it next to the asset.

## 4. Licensed-art location (target, after owner picks a variant)

- `licensed/` (repo root, GITIGNORED): publisher-original downloads,
  with `<asset>/LICENSE.txt` (full text) + `<asset>/RECEIPT.txt`
  (where/when/by whom acquired).
- Processed, game-ready derivatives of licensed art ALSO stay out of
  the public tree unless §1.2 allows them.
- Missing-asset behavior: validators + resolver fall back with a
  clear console message (never a crash, never a silent wrong model).
- CI runs green WITHOUT licensed files (Quaternius + procedural
  fallbacks cover every suite).

## 5. Remediation variants (RFA) — summary

See D8 report §6 for the full analysis. Options: (A) written
publisher permission; (B) whole repo private; (C) private art
submodule/package (RECOMMENDED as target); (D) replace with
cleanly-licensed models. History contains the files since Dec 2026:
forward-removal stops new distribution; a history purge (BFG +
force-push, coordinated) is the complete fix — owner decision only.

## 6. Publisher permission request (template)

> Subject: Permission to host [PACK NAME] sources in a public
> development repository
>
> Hello [publisher], I am developing [GAME] using your pack [PACK,
> order/account]. The project lives in a public GitHub repository.
> I am writing to request written permission to include the pack's
> source files (models/textures) in that repository for development
> purposes. The game itself will be distributed separately. If you
> prefer, I can limit hosting to processed derivatives, keep sources
> private, or credit you as follows: [credit line]. Thank you!
>
> Attach: exact file list + repo URL. File any reply under
> `licensed/<asset>/PERMISSION.txt` and link it in SOURCES.md.
