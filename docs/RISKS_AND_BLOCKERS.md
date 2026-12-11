# Risks and Blockers

Severity: **CRITICAL** (blocks the strategy) / **HIGH** (blocks a phase)
 / **MEDIUM** (must be scheduled) / **LOW** (watch).

## CRITICAL

- **R1 — No Unity game client exists.** `AetherRiftAssetWorkshop` is
  asset-only (`m_Scenes: []`, no netcode). "Unity primary" is a
  greenfield build (see `MIGRATION_ROADMAP.md` Phase 2), not a migration.
- **R2 — No production identity.** Ranked identity is a client-chosen
  random key; impersonation is trivial. Blocks any public multiplayer.

## HIGH

- **R3 — Reconnection (DONE for IN_GAME).** Token rejoin implemented +
  tested; remaining: accept-phase rejoin, cross-process sessions
  (tokens are in-memory), rejoin UI banner.
- **R4 — Protocol versioning (DONE v1).** `hello`/`welcome`/
  `incompatible` handshake + gates implemented and tested.
- **R5 — No CI, no committed tests.** All suites live in TEMP probes;
  regressions are invisible. Phase 0 must fix this before parallel
  client work.
- **R6 — iOS needs macOS.** No Apple toolchain on this machine; iOS is
  unschedulable until a builder exists.

## MEDIUM

- **R7 — Interest management (DONE v1).** Per-viewer filtering live
  (`game/netfilter.ts`); delta snapshots remain a future optimization.
- **R8 — Input validation (DONE).** MOVE/ATTACK_MOVE/ABILITY/DODGE/WARD
  now reject malformed input, clamp to map/ability range
  (`tests/aether-input-test.mts`). Positions are server-simulated, so
  teleport injection is structurally impossible.
- **R9 — 15.6 MB hero GLB.** Fine on PC; mobile memory/battery budgets
  unproven. Texture/mesh LOD policy missing.
- **R10 — Graft offsets per model.** Equipment offsets were authored for
  shipped proportions; every new model needs a visual pass.
- **R11 — `collab-proxy` self-reinstalls.** Removed 2.1.0 reappeared as
  2.15.0 via automation; pin or remove policy needed to avoid surprise
  6.7 compile breaks.

## LOW

- **R12 — Specular→metalness look shift** on skin/hair in exports.
- **R13 — No deploy config.** Production hosting target undeclared.
- **R14 — Single backup copy** (`Aether-Rift-Backups/pre-stitch` only);
  no off-machine backup observed.

## Open questions for the user

1. Production host + region plan for the authoritative backend?
2. Real auth provider (platform login, OAuth, custom)?
3. Monetization/cosmetics scope (affects ranked rewards + asset store)?
4. iOS builder availability and timeline?
5. Touch scheme: twin-stick, tap-to-move, or hybrid?
