# Stage D10.1 Release Approval Audit (2026-12-13) — AUDIT ONLY, NOTHING PUBLISHED

## 1. Git state (re-verified, PASS)

- Local `main` @ `8481919`, tree clean; `origin/main` @ `6c9f9a6`
  (fetch changed nothing — hashes identical pre/post).
- Divergence: main ahead 34 / behind 29; master ahead 4 / behind 4.
- Tags (4, rewritten): pre-ugui-d 678613b, premerge-main d2c2e25,
  premerge-master 3f46592, premerge-unity 5c8f3bc.
- Remote: only `origin` (GitHub). No stray remotes.
- Local branches + tags: ZERO RFA traces (re-scanned). Origin refs:
  still dirty (expected — publication pending).
- Backups re-verified: both mirrors (fsck clean), 90/90 file hashes.

| Element | Stan | Dowód |
|---|---|---|
| Lokalny main | PASS (clean, complete) | 8481919, status clean, RFA scan empty |
| origin/main | NOT VERIFIED (remote) / old | 6c9f9a6, still carries RFA (by design, pre-push) |
| master | PASS (rewritten locally) | 3f46592, RFA-free; remote still old |
| unity-client | CONDITIONAL | no local branch; cleaned ref staged in scratch @ 5c8f3bc |
| Tagi | PASS (rewritten) | 4 tags, RFA-free, 0 releases depend on them |
| Backup | PASS | mirrors + 90/90 hashes re-verified |
| RFA w historii | PASS local / FAIL remote | local scan empty; purge unpublished |

## 2. Pull requests (PASS — nothing to break)

- Public API: **0 PRs** (open or closed). No PR rework needed.
- Repo: public, default branch `main`, **0 forks**.
- Actions: 14/14 runs FAILED — every run since the workflow existed,
  each dying in ~2s with ZERO executed steps (infra-level, predates
  D9; code is green locally across 6 stages). Log download needs
  auth → root cause NOT VERIFIED. Post-push CI health cannot be
  assumed; recommend owner-side Actions diagnosis (likely account/
  runner config). This does NOT block the license purge.

## 3. Scope analysis

- **main**: rewritten history complete (33+1 commits, messages
  paired 1:1 with remote), RFA-free, tests green → READY.
- **master**: legacy line; remote carries 1 RFA blob (the GLB).
  Leaving it = incomplete purge. Rewritten locally, ready.
- **unity-client**: remote carries 87 RFA files; no local branch
  (untouched per standing rule). Cleaned ref prepared in scratch
  (`5c8f3bc`, verified RFA-free) — publishable on approval without
  touching any local content branch.
- **Tags**: plain markers (0 releases); rewritten; safe to move.

Variants: **A.** main only — INCOMPLETE (blobs survive on master/
unity-client). **B.** main + master + unity-client + tags —
COMPLETE purge. **C.** hold everything. **Recommended: B**, with
per-ref approvals in §7 (each ref independently reversible pre-push
via mirrors).

## 4. Private source (PASS)

- 2 local commits, clean tree, NO remote. 88 files, manifest verified
  (`INSTALL-CHECK OK`). Installer battery 6/6 (D10, reuses same
  script — no changes since). Secret scan (D10 + this audit): clean.
- Still TODO (owner): EULA text + receipt files, private repo
  creation + push. No action taken here (no account authority).

## 5. License/publicity (PASS with notes)

- Public tree: tracked=0, on-disk=0/2, fallbacks active (re-verified
  via validator).
- Public history (local): 0 RFA blobs/paths across branches+tags.
- Manifests: metadata only, no secrets, no private URLs.
- Docs: secret scan clean. CI fetches nothing private.
- Note: `validate.mjs` also rejects Quaternius v1 (strict bar) —
  grandfathered content, new-import tool unaffected.

## 6. Publication + rollback plan (NOT EXECUTED)

Preconditions: §1–5 green (done), private repo pushed (owner),
collaborators warned, CI caveat accepted (§2).

```powershell
# 1. Push rewritten main (+ master). Tags after.
git push --force-with-lease origin main
git push --force-with-lease origin master
# 2. unity-client from the prepared scratch (fresh shell there):
#    git remote add origin <url> && git push --force-with-lease origin unity-client
#    (equivalently: fetch 5c8f3bc here and push that ref)
git push --force origin refs/tags/pre-ugui-d refs/tags/premerge-main refs/tags/premerge-master refs/tags/premerge-unity
git fetch --prune origin
```

- `--force-with-lease` (vs `--force`): aborts if the remote moved
  since our fetch — same effect, race-safe. Tags need plain
  `--force` (no leases for tags).
- Why force is unavoidable: any non-force path (new branch + default
  flip) leaves old refs — and RFA blobs — reachable. Purge REQUIRES
  ref replacement.
- Verify after: `git rev-list origin/main --objects | grep RFA`
  empty; validator `--ci-public` on a fresh clone; Actions run link.
- Stale clones: save work → `git fetch origin` →
  `git reset --hard origin/main` (+ same per branch) → `git clean -fd`;
  never merge pre-purge branches back; reinstall RFA from private.
- Rollback (pre- AND post-push): mirrors restore everything —
  `git clone <mirror> && git push --force origin <refs>` (again
  owner-approved). Tags likewise.
- Honesty bounds: cannot purge forks (0 exist), external clones,
  or GitHub caches/PR blobs (0 PRs); brief cache linger possible.
- DRY-RUN PROOF (no remote change): `git push --dry-run
  --force-with-lease origin main` → `6c9f9a6...8481919 main ->
  main (forced update)`, auth works from an approved shell.

## 7. Decision matrix

| Decyzja | Rekomendacja | Ryzyko | Wymaga zgody |
|---|---|---|---|
| Publikacja nowego main | APPROVE | Low (verified, reversible via mirror) | Tak |
| Aktualizacja master | APPROVE | Low (4 commits, legacy) | Tak |
| Aktualizacja unity-client | APPROVE | Low (prepared ref, verified) | Tak |
| Aktualizacja tagów | APPROVE | Minimal (0 releases) | Tak |
| Prywatne repo assetów | CREATE (owner) | None (new, private) | Tak |
| Repo publiczne | KEEP PUBLIC | None post-purge | Tak |
| Pobranie Elf Mage | PROCEED (owner) | None (free account) | Tak |

## 8. Verdict

Local work is complete, verified, and safe to publish per §6.
Nothing was pushed, no remote was touched, no PRs exist to break,
CI's chronic failure is pre-existing infra (needs owner-side look).
**Awaiting owner approval on §7, then a publication run.**
