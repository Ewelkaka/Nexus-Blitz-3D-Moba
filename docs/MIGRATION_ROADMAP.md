# Migration Roadmap (to Unity-primary AAA structure)

Precondition: this audit is approved. Nothing below is implemented.

## Phase 0 — Foundations (1–2 weeks)

- [ ] Freeze `contracts/v1` JSON schemas from `game/` sources.
- [ ] Golden test vectors (`contracts/v1/vectors/`), server passes them.
- [ ] Commit the TEMP probe suites into the repo as `npm test`.
- [ ] Add CI: lint + build + vectors on every push.
- [ ] Backend: protocol handshake `{ protocol: 1 }`.

## Phase 1 — Backend hardening (2–3 weeks)

- [ ] Opaque auth tokens + sessions (replace raw playerKey trust).
- [ ] Reconnection: `rejoin { token, matchId }` + snapshot restore.
- [ ] Input validation parity (`MOVE` checks, speed/teleport guards).
- [ ] Interest management or delta snapshots (perf).

## Phase 2 — Unity client vertical slice (4–6 weeks)

- [x] New Unity game project (`AetherRiftClient/`) on Built-in, 6000.7 LTS.
- [x] Socket.IO C# transport (hand-rolled Engine.IO v4, no packages) + protocol v1 + token rejoin — proven live vs the real server.
- [x] Draft → spawn → move → attack → Nexus win flow implemented (IMGUI slice UI; needs 2nd player from browser).
- [x] ValkyrieV2 via the existing FBX path (RFA subset + runtime Animator, no conversion).
- [x] Interpolation (serverPos lerp) + C# parity tests on the same golden vectors.
- [x] Validation in real Unity: EditMode 11/11, PlayMode 2/2 (incl. live-match + Valkyrie transitions), transport vs live server.
- [ ] USER-SIDE: play slice end-to-end with real GPU (visual check only; logic proven).

## Phase 3 — Parity + PC release (4–8 weeks)

- [ ] Full hero/item/jungle/objective parity with the browser client.
- [ ] PC player build (Mono → IL2CPP), QA pass, crash reporting.
- [ ] Asset versioning (`assetVersion` + rollback).

## Phase 4 — Mobile (6–10 weeks, needs macOS for iOS)

- [ ] Android module, touch scheme (shared design with web touch).
- [ ] iOS module, signing, Metal validation, store compliance.
- [ ] Mobile perf budgets (memory, battery, snapshot rate).

## Phase 5 — URP (after audit approval only)

- [ ] Execute `BUILTIN_TO_URP_AUDIT.md` §4 in the test copy.
- [ ] Re-validate exports + rebuild all platform players.
- [ ] Merge on sign-off.

## Stop/ask gates

- End of every phase: demo + approval before the next.
- Any change to `CharacterRig.tsx`, Socket.IO wire format, or ranked
  settlement requires explicit sign-off with a migration note.
