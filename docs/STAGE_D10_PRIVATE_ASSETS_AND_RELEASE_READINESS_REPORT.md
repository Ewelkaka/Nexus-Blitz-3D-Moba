# Stage D10 Private Assets & Release Readiness Report (2026-12-13)

## 1. Git state (verified, nothing pushed)

- Branch `main` @ `162285d`, tree clean. `origin/main` @ `6c9f9a6`:
  local ahead 33 / behind 29 (rewritten + D9 commits vs old remote).
- `master` @ `3f46592` (ahead 4 / behind 4 vs origin/master);
  `local-unity-b1` local-only; remote `origin/unity-client` untouched.
- 4 tags present (rewritten). Only remote: `origin` (GitHub).
- Local branches + tags: ZERO RFA traces. `origin/*` still dirty
  (expected — publication pending approval).

## 2. History audit

- Rewritten refs verified: 33 commits preserved with identical
  messages; path scan clean; 3 sampled RFA blobs absent; fsck clean;
  0 unreachable blobs; tree = original minus exactly the 90 licensed
  paths (88 files + 2 orphan folder metas), 0 other diffs.
- Remote-side composition (to be replaced): 29 commits through D7;
  full subject lists archived in session evidence (paired 1:1 with
  rewritten subjects).
- `unity-client` remote carries 87 RFA files; cleaned ref prepared
  at scratch hash `5c8f3bc` (reproducible on demand, §11).

## 3. Backups (all verified this stage)

- `d9-backup-20261212/repo-mirror.git` (HEAD `9fc0206`) and
  `repo-mirror-postC.git` (HEAD `21f9257`): fsck clean.
- `rfa-files/`: 90/90 SHA-256 verified, 142 MB + metas.
- Restore: copy files over a checkout, or clone a mirror.

## 4. 88-file validation

- Private manifest `rfa-install.json`: 88 entries; `install.ps1
  -CheckOnly`: `INSTALL-CHECK OK: 88 files verified`.
- Install battery on a clean clone: happy path (88 files, exit 0),
  idempotent re-run, bad target (clean error, exit 1), divergent
  dest (timestamped `.bak` + completes), tampered source (HASH
  MISMATCH, exit 1), missing source (MISSING, exit 1).
- Post-install: `--ci-private` OK, `--ci-public` OK (untracked),
  rig suite runs the v2 section green (no SKIP).
- Secret scan of the private source: no tokens/credentials.
- Private repo: 2 local commits (`6818d5e`, `0782ae8`), NO remote.

## 5. Public integration

- Missing-art behavior: web falls back to v1 (screenshot-proven,
  no error panel); Unity renders capsules; suites SKIP/Ignore loudly
  (never silent); validator reports counts + setup pointer.
- Hygiene gate: `LICENSE-HYGIENE OK` on the cleaned tree; CI runs it
  before lint.
- Resolver/manifest unchanged and compatible (v2 entry stays as a
  documented pointer; loader verifies before swapping).

## 6. Ignis status: BLOCKED (unchanged, honestly)

- License re-verified as advertised (Sketchfab CC0 badge + page text).
- File NOT acquired: author mirror HTTP 402, Sketchfab download
  needs login, no local copy found. No circumvention attempted.
- Ready on delivery: `tools/spark/check-hero.mjs` (PASS-baselined on
  v2: 14/14; clean FAIL on missing file; honest partial-FAIL on v1),
  resolver proven (`ignis-v1` → URL), runbook + Unity target path.

## 7. Tests (this stage, cleaned tree)

- Hygiene gate: PASS. Web lint: 0 errors. Web build: green.
- Web suite: **28/28** (v2 section SKIP, loud).
- Unity EditMode: **47 passed, 0 failed, 1 skipped** (RFA test).
- Unity PlayMode: **27 passed, 0 failed, 1 skipped** (HeroView RFA
  test Ignored; live backend, incl. FullMatch, 623 s).
- Installer battery: 6/6 scenarios as designed. Hero-check tool:
  3/3 scenarios as designed.
- SKIP accounting: rig v2 section (file absent by design),
  `Valkyrie_ModelClipsAndGraph`, `HeroView_StateTransitions`
  (licensed art absent) — each loud, each green-with-art proven.

## 8. Risks and issues

1. Remote still hosts RFA until the approved push (the point of §11).
2. `origin/unity-client` + `origin/master` need the same treatment
   (master: 1 blob; unity-client: 87) — prepared, not executed.
3. Open PRs unknown from here — check GitHub UI before pushing.
4. GT 520: no real-GPU validation, as before.
5. `validate.mjs` rejects even Quaternius v1 (strict bar) —
   grandfathered; fine for new-import use.

## 9. Publication (APPROVAL REQUIRED — NOT EXECUTED)

Preconditions: §1–8 green (done), private repo pushed (owner),
collaborators warned (§10), CI expected green (hygiene passes).

```powershell
# From a clean live checkout on main (verified above):
git push --force-with-lease origin main
git push --force-with-lease origin master
# unity-client: reproduce the cleaned ref, then:
#   git checkout -b unity-client origin/unity-client   (scratch clone!)
#   <same 5-path filter-repo> && git push --force-with-lease origin unity-client
git push --force origin refs/tags/pre-ugui-d refs/tags/premerge-main refs/tags/premerge-master refs/tags/premerge-unity
git fetch --prune origin
```

Why force (no softer alternative achieves a purge): any
non-force path (new branch + default flip) leaves old refs — and
blobs — reachable. `--force-with-lease` guards against racing
pushes; tags need plain `--force` (no leases for tags).
Post-push: GitHub caches/PR blobs may linger briefly; Actions
re-runs CI on the new history (expected green); delete nothing
else. Then `git reflog expire --expire=now --all && git gc
--prune=now` locally to drop pre-images (mirrors keep them).

## 10. Stale-clone instruction

> Main/master history was rewritten to remove licensed files.
> Save your work, then: `git fetch origin && git checkout main &&
> git reset --hard origin/main && git clean -fd`. Re-fetch other
> branches the same way. NEVER merge pre-purge branches back.
> RFA users reinstall from the private source afterward.

## 11. Rollback

- Pre-push: everything is reversible (mirrors + file backup).
- Post-push problem: force-push the mirror back
  (`git push --force origin main` from a mirror clone — owner
  approval again), then regroup. Tags likewise.

## 12. Decisions for the owner

1. Approve the §9 push (exact commands above) — or delegate it.
2. Create + push the private art repo (procedure in its README).
3. Scope: push `main` only, or `main` + `master` (+ `unity-client`)?
4. Download Elf Mage (free Sketchfab account) → `licensed/`.
5. Confirm the repo stays public post-purge.
