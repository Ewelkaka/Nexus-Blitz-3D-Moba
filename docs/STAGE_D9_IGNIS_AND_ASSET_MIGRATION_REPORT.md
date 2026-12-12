# Stage D9 Ignis & Asset Migration Report (2026-12-12) — LICENSE DONE LOCALLY, IGNIS BLOCKED

## 1–2. Commits

- Start: `9fc0206` (D8, local-only) / `origin/main` @ `6c9f9a6`.
- End: this commit (see `git log`; NO push per D9 rules).
- Note: local history was rewritten (Stage D); see §7.

## 3. Backup status (Stage A)

- Location: `C:\Users\eweli\Aether-Rift-Backups\d9-backup-20261212\`.
- `repo-mirror.git`: full mirror incl. all branches + 4 tags; HEAD
  verified identical (`9fc0206`), fsck clean (2 benign dangling trees).
- `rfa-files/`: 88 RFA files (142,141,619 bytes) + `rfa-sha256.txt`
  manifest + `RESTORE.txt`. Restore verified byte-identical post-test
  (88/88 hashes, §6).
- Restore: copy `rfa-files/*` over a checkout, or clone the mirror.

## 4. RFA inventory (88 files + 2 folder metas)

- `Assets/Resources/Heroes/Valkyrie/`: 20 FBX + 18 TGA + 5 .mat +
  metas (incl. `Extra.meta`); plus orphan `Assets/RFA.meta`
  (empty-dir leftover) and `Heroes/Valkyrie.meta` (folder meta).
- `public/assets/spark/imported/valkyrie-v2.glb` (15.6 MB derivative).
- History: introduced by `9e9cd20` + `b737da1` (2026-12-11, current
  EULA); merged via `55d8d7d`. Present on main (88), unity-client
  (87), local-unity-b1 (87), master (1: the GLB).

## 5. Private source (Stage B)

- `C:\Users\eweli\AetherRift-PrivateAssets\` (local git repo
  `6818d5e`, NO remote): `RFA/{Models,Textures,Materials,Exports}/`,
  `Manifests/rfa-install.json` (88 entries, src→dest+SHA-256),
  `Licenses/` (record + TODOs for EULA text/receipt/permission),
  `tools/install.ps1` (tested: `INSTALL-CHECK OK: 88 files verified`).
- Layout note: files regrouped by kind (not repo paths); the install
  script maps them back exactly (Unity GUID/path coupling preserved).
- USER ACTION: create the PRIVATE GitHub repo, add it as remote,
  push; never add a public remote (procedure in its README).

## 6. Public tree (Stage C)

- `.gitignore` blocks all licensed paths (incl. both orphan metas).
- `tools/licensed-assets-check.mjs`: report / `--ci-public` (fails
  if tracked) / `--ci-private` (fails if missing; sentinel files,
  not dirs — an empty dir gave one false positive during testing).
- CI: hygiene gate added first in `ci.yml`.
- Fallbacks (all PROVEN with files moved aside, then restored
  byte-identical): web rig suite loud-SKIPs v2; Unity tests
  `Assert.Ignore`; Unity renders capsules; web spark-missing falls
  back to v1 (fixed 2 real bugs found by the test: SPA fallback
  masked 404s as 200+HTML → server now 404s `/assets/*` misses;
  client requires a GLB content-type before swapping — screenshot
  verified, no error panel).
- `docs/PRIVATE_ART_SETUP.md`: install + fallback table.
- Commits: `21f9257` (hygiene), `806a4ac` (orphan metas).

## 7. Local history purge (Stage D)

- Tool: git-filter-repo 2.47.0 on a scratch clone (live tree adopted
  after verification). Paths: `Assets/Resources/Heroes/Valkyrie/`,
  both orphan metas, `Assets/RFA/`, `valkyrie-v2.glb`.
- Verified: 33/33 commits preserved; 0 RFA paths across rewritten
  branches+tags; 3 sampled RFA blobs absent; fsck clean; 0
  unreachable blobs; rewritten tree = original minus exactly 90
  paths, 0 other diffs; 4 tags + 3 branches rewritten.
- New `main` HEAD: `c672c78` (+ later D9 commits).
- Old objects still referenced by `origin/*` locally (nothing pushed
  yet) — expected; they drop after the approved force-push + prune.

## 8. GitHub publication (REQUIRES SEPARATE APPROVAL — NOT DONE)

- Scope: force-push rewritten `main` (+`master` if desired; `master`
  carries 1 RFA blob) and retag. Exact commands (run from the live
  checkout AFTER approval):
  `git push --force-with-lease origin main` (+ tags:
  `git push --force origin refs/tags/*:refs/tags/*`).
- Consequences: every open PR/old clone diverges (ahead/behind);
  GitHub caches/PR blobs may retain files briefly; branch
  protection must allow the push.
- Old clones: `git fetch origin`, `git checkout main`,
  `git reset --hard origin/main`, delete stale branches, re-clone if
  unsure; NEVER merge old into new.
- Recovery: Stage-A mirror restores everything pre-purge.

## 9. Stale-clone instruction (ship with the push announcement)

> Main history was rewritten to remove licensed files. Update with:
> `git fetch origin && git checkout main && git reset --hard
> origin/main && git clean -fd` (stashes/saves your work first!).
> Delete local `master`/`unity-client` copies and re-fetch. Do not
> merge pre-purge branches back. RFA users: install from the private
> source afterward (see PRIVATE_ART_SETUP.md).

## 10–11. Elf Mage source & license

- Sketchfab `f5def0142f1d4a0aa790f2f91cc7a267` by Stuffin3D.com
  (@noobozkurt): 29.8k tris, GLB PBR 2K + emissive, clean UVs,
  A-pose, rig-READY (unrigged), staff/grimoire/rings. Badge: CC0.
  AI-assisted (Z-Image/TRELLIS.2) + Blender retouch (disclosed).
- Author mirror (stuffin3d.vercel.app/product/mage-elfe): HTTP 402
  from here. Sketchfab download requires login — NO session here.
- VERDICT: license verified as ADVERTISED (CC0); file NOT acquired
  (see §18). CC0 needs no attribution but SOURCES.md entry is ready
  to add on import.

## 12. Model validation / rig / animation / integration

- NOT EXECUTED — no file. Prepared instead: `docs/CHARACTER_IMPORT_
  RUNBOOK.md` (9-step procedure incl. Mixamo rig path), resolver
  proven ignis-ready (`sparkModelFor('ignis',…)` →
  `/assets/spark/imported/ignis-v1.glb`, executed), D8 VFX concept
  + D7 hero spec reused unchanged. Unity target path reserved:
  `Assets/AetherGame/Characters/Ignis/` (NOT created without asset).

## 13. Unity integration / 14. Web integration

- BLOCKED on acquisition. No placeholders added; fallbacks unchanged
  (procedural Ignis on web, capsule in Unity).

## 15. Tests

- Hygiene gate: `LICENSE-HYGIENE OK` on cleaned tree.
- Web lint: 0. Build: green. Suite: **28/28** (RFA-free tree).
- Unity EditMode: **47 passed, 0 failed, 1 skipped** (RFA test,
  loud Ignore — the honest count on a public-only tree).
- Unity PlayMode: **27 passed, 0 failed, 1 skipped** (HeroView RFA
  test Ignored; live backend, incl. FullMatch, 802 s).
- Fallback proof: spark-ON screenshot renders v1, no error panel;
  restore verified 88/88 hashes.
- CI config updated (gate runs before lint).

## 16. Screenshots

- `fallback-spark-on-no-file.png` (error panel that exposed the
  404-masking bug — fixed), `fallback-v1-ok.png` (clean v1 fallback)
  in `%TEMP%\d9\`. No Ignis shots (no asset).

## 17. Limitations

- No remote publication yet (§8 needs approval).
- No Ignis file (needs human download, §18).
- No real-GPU verification (GT 520).
- Sketchfab/itch license pages partially JS-gated; re-verify terms
  at download time.

## 18. Actions needing approval (owner)

1. Approve + execute the GitHub force-push (§8) — or delegate it.
2. Create the private art repo + push `AetherRift-PrivateAssets`.
3. Download Elf Mage (free Sketchfab account) to `licensed/` +
   file license text; confirm the CC0 badge at download time.
4. Optional: publisher-permission request for RFA (template filed).
5. Decide `master`/`unity-client` remote rewrite (same treatment).

## 19. D10 recommendation

After (18.3): run the import runbook (Mixamo rig → validate → both
clients → GPU lookdev), then Shadow per the same pipeline; enforce
the hygiene gate on every PR; schedule the public-beta legal pass.
