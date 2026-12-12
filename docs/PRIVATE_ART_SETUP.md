# Private licensed art setup (Stage D9)

The public tree builds and runs WITHOUT licensed files (fallbacks below).
Install the private art for the full-quality models.

## Install

You need access to the private `AetherRift-PrivateAssets` source
(see `docs/ASSET_LICENSE_POLICY.md`; ask the owner for access).

```powershell
powershell -File <private-assets>/tools/install.ps1 -Target 'C:\path\to\pre-stitch'
```

Verifies 88 SHA-256 hashes. Files land back at their repo paths but
stay untracked (`.gitignore`) — never `git add` them.

## Check status

```powershell
node tools/licensed-assets-check.mjs              # report
node tools/licensed-assets-check.mjs --ci-public  # must pass on public CI
node tools/licensed-assets-check.mjs --ci-private # must pass on private CI
```

## Fallbacks without licensed art (all verified)

| Surface | With art | Without art |
|---|---|---|
| Web Valkyrie (default) | Quaternius v1 GLB (CC0, always present) | same (unaffected) |
| Web Valkyrie (spark flag) | RFA v2 GLB | v1 GLB + console warning (no crash) |
| Unity local Valkyrie | RFA HeroView | team-tinted capsule |
| Unity EditMode `Valkyrie_ModelClipsAndGraph` | runs | `Assert.Ignore` (inconclusive, loud) |
| Unity PlayMode `HeroView_StateTransitions` | runs | `Assert.Ignore` (inconclusive, loud) |
| Web `aether-rig-test` v2 section | runs | loud `SKIP` line |

Public CI stays green either way; private CI runs the full set.
