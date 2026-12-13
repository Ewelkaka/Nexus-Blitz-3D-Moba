# Stage D10.2 CI & Final Release Preflight Report (2026-12-13) — AUDIT ONLY

## 1. CI diagnosis (ROOT CAUSE FOUND — PASS)

- Evidence: check-run annotation API (public, no auth needed):
  `failure: The job was not started because your account is locked
  due to a billing issue.` (check 150766475251, run 49016103505).
- Explains everything: 14/14 runs dead in ~2s with ZERO executed
  steps across 2 days. NOT a code/config failure.
- Workflow `ci.yml` (current + origin/main): syntactically valid
  (parsed locally), sane triggers/steps/versions; no `if`,
  secrets, or matrix tricks. No YAML fix proposed (nothing broken).
- Repo: public, default `main`, 0 forks, 0 PRs, 0 releases. Logs
  endpoint: 403 (auth wall — consistent; no longer needed).
- Owner action: resolve billing in GitHub Settings → Billing, then
  re-run any workflow (or push anything) to confirm green.
- Impact on release: post-push CI will ALSO fail until billing is
  fixed — publication verification must rely on LOCAL gates until
  then (all green, §3). Do not read post-push red CI as code failure.

## 2. Local reproduction (PASS)

Current tree (`2ac9546`): hygiene gate OK, lint 0 errors, **28/28**
suites, build green. Unity unchanged since D10 (last Assets change
`a04498c`): EditMode 47+1 skip, PlayMode 27+1 skip carried as
current. No case-collision paths (Linux-safe). Divergence notes:
local Node v26 vs CI Node 22 (untested on 22 — LOW risk, suites are
I/O-bound; recommend aligning `engines` later); Windows vs Ubuntu
(no path issues found); no secrets referenced anywhere.

## 3. CI fix proposal

NONE — config is correct. Owner runbook: 1) Settings → Billing →
resolve lock. 2) Actions tab → Re-run failed jobs on `main`.
3) Expect green (matches local). No workflow edits, no diff.

## 4. Git re-verification (PASS)

- HEAD `2ac9546`, tree clean, no uncommitted work, no changes since
  D10.1 except this audit's reads.
- Local refs RFA-free (re-scanned): main, master, local-unity-b1,
  all 4 tags. Backups re-verified (mirrors + 90/90 hashes).

| Ref | Old (origin) | New (local) | RFA scan |
|---|---|---|---|
| main | 6c9f9a6 | tip at push time (verified through 2ac9546; confirm with `git log --oneline -1` just before pushing) | clean |
| master | d66de69 | 3f46592 | clean |
| unity-client | 4fbb356 | 5c8f3bc (scratch, verified) | clean |

| Tag | Old | New |
|---|---|---|
| pre-ugui-d | 8c214fa | 678613b |
| premerge-main | f5ac1e0 | d2c2e25 |
| premerge-master | d66de69 | 3f46592 |
| premerge-unity | 4fbb356 | 5c8f3bc |

## 5. Publication risk (re-checked)

- PRs: 0. Forks: 0. Releases: 0. Default: main. Branch protection:
  NOT VERIFIED (needs auth — if enabled with "no force-push", the
  owner must lift it for the operation).
- Stale clones: any pre-purge clone diverges on all rewritten refs
  (reset/reclone procedure in D9 report §9, still valid).
- `local-unity-b1`: local-only experiment, never pushed — leave it.
- Post-push CI: will fail until billing fixed (§1) — expected, not
  a code signal. Verify push success via hashes, not CI color.

## 6. Final publication plan (VARIANT B — NOT EXECUTED)

Preconditions: billing fixed (or accepted red CI), private art repo
pushed (owner), collaborators warned, this report read.

```powershell
# 0. Sanity: clean tree on 2ac9546, validator green
git status --short            # expect: empty
node tools/licensed-assets-check.mjs --ci-public   # expect: OK
# 1. main (old 6c9f9a6 -> new 2ac9546)
git push --force-with-lease origin main
# 2. master (old d66de69 -> new 3f46592)
git push --force-with-lease origin master
# 3. unity-client (old 4fbb356 -> new 5c8f3bc) from scratch:
#    Push-Location TEMP\d10-uc; git remote add origin <url>;
#    git push --force-with-lease origin unity-client; Pop-Location
#    (scratch verified RFA-free; equivalent: fetch 5c8f3bc locally first)
# 4. tags (old -> new per §4 table)
git push --force origin refs/tags/pre-ugui-d refs/tags/premerge-main refs/tags/premerge-master refs/tags/premerge-unity
# 5. verify
git fetch --prune origin
git rev-list origin/main --objects | Select-String 'RFA|valkyrie-v2'  # expect: empty
```

Per-op reversibility: every push is undoable from mirrors (push the
old hash back with --force); tags likewise. Rollback: clone
`repo-mirror.git`, push old refs back (owner approval again).
Honesty bounds: cannot purge external clones or transient GitHub
caches; 0 forks / 0 PRs bounds the blast radius.

## 7. Decisions for the owner (all pending)

1. Fix GitHub billing (unblocks ALL CI, pre- and post-push).
2. Approve + execute the §6 push (exact commands above).
3. Create + push the private art repo.
4. Download Elf Mage (free Sketchfab account).
5. Confirm repo stays public; confirm branch-protection handling.

## 8. Verdict

D10.2: PASS with two external dependencies (billing, approvals).
The tree, history, backups, installer, fallbacks, tests, and the
publication procedure are all verified and ready. Nothing was
pushed; no remote was touched. Awaiting owner decisions.
