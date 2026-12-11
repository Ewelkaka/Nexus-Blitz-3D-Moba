# Aether Rift — AAA Architecture (Unity 6.7 Primary + Three.js Browser Client)

Status legend used across all docs: **IMPLEMENTED** (exists, verified) /
**PARTIAL** (exists with gaps) / **PROPOSED** (designed, not built).

## 1. Strategic direction (approved)

- **Primary native client:** Unity 6.7 (PC, Android, iOS) — PROPOSED.
  No Unity game client exists today (see §3).
- **Secondary browser client:** React + TypeScript + Three.js + R3F —
  IMPLEMENTED (`Aether-Rift-Backups/pre-stitch`).
- **Backend:** Node.js + TypeScript + Socket.IO — IMPLEMENTED, PARTIAL
  authority hardening (see `NETWORK_CONTRACTS.md`).
- Both clients share versioned game contracts and server-authoritative
  rules. No TypeScript runtime code is shared with Unity; the common
  ground is JSON schemas + semantics + test vectors.

## 2. Target topology

```
+-----------------+                    +------------------+
| Unity 6.7 client|                    | Browser client     |
| PC/Android/iOS  |                    | React+Three/R3F    |
| PROPOSED        |                    | IMPLEMENTED      |
+--------+--------+                    +--------+---------+
         | Socket.IO (v1 protocol)              |
         +---------------+----------------------+
                         |
              +----------+-----------+
              | Node.js backend      |
              | Socket.IO + sim ticks|
              | IMPLEMENTED/PARTIAL  |
              +----------+-----------+
                         |
              +----------+-----------+
              | Shared contracts     |
              | JSON schemas v1      |
              | PROPOSED             |
              +----------------------+
```

## 3. Repository evidence (verified 2026-12-11)

| Area | Path | State |
|---|---|---|
| Browser game | `Aether-Rift-Backups/pre-stitch/` | IMPLEMENTED |
| Entry | `pre-stitch/main.tsx`, `App.tsx`, `GameCanvas.tsx` | IMPLEMENTED |
| Sim + data | `pre-stitch/game/` (engine, types, combat, items, progression, heroData…) | IMPLEMENTED |
| Backend | `pre-stitch/server.ts` (port 3000), `pre-stitch/ranked/` | IMPLEMENTED |
| ValkyrieV2 | `pre-stitch/public/assets/spark/imported/valkyrie-v2.glb`, `CharacterRig.tsx` | IMPLEMENTED |
| Asset pipeline | `pre-stitch/tools/spark/`, `pre-stitch/unity/` | IMPLEMENTED |
| Unity project | `AetherRiftAssetWorkshop/` (6000.7.0f1, Built-in, `m_Scenes: []`) | Asset-only |
| Unity game client | — | DOES NOT EXIST |
| CI / deploy config | — | DOES NOT EXIST |
| Committed tests | — (probes live in TEMP only) | MISSING |

Key Unity facts (`AetherRiftAssetWorkshop/`):
`ProjectSettings/ProjectVersion.txt` = 6000.7.0f1;
`EditorBuildSettings.asset` has an empty scene list; no game code, no
netcode, no player build configuration. RFA pack ships Built-in + URP +
HDRP material variants.

## 4. What must be built (sequenced)

1. Versioned contract schemas + test vectors (unblocks both clients).
2. Backend hardening: auth, reconnection, protocol versioning.
3. Unity client vertical slice (connect → draft → move → attack → win).
4. Parity + platform builds (PC → Android → iOS).
5. URP migration only after the separate audit approval.

Details: `MIGRATION_ROADMAP.md`. Risks: `RISKS_AND_BLOCKERS.md`.
