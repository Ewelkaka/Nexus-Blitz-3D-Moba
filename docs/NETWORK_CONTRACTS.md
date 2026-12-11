# Network Contracts (Socket.IO)

Transport: Socket.IO, same-origin (`socket.ts`: `io()`), server
`server.ts` on port 3000. Protocol v1 handshake IMPLEMENTED
(`hello`/`welcome`/`incompatible`, `tests/aether-handshake-test.mts`).
Auth tokens and `rejoin` remain PROPOSED.

## 1. Client → server (IMPLEMENTED, inventoried from `server.ts`)

| Event | Payload | Validation |
|---|---|---|
| `game_input` | `{ type, data }` | lobby IN_GAME; routed to `engine.handleInput(type, data, socket.id)` |
| `ping` | `{ x, y, type }` | finite numbers, map bounds, enum, 800 ms rate limit |
| `chat_message` | `{ msg }` | rebroadcast |
| `create_lobby` / `join_lobby` / `request_lobby` | ids, mode, gold | membership + capacity checks |
| `select_hero` / `select_role` / `select_skin` | ids | WAITING state, whitelist (skins) |
| `toggle_ready` | `{ lobbyId }` | membership |
| `ranked_identify` | `{ playerKey, name }` | key regex, name trim/slice |
| `ranked_profile` / `ranked_queue_join` / `ranked_queue_leave` | — | identify-first |
| `ranked_accept` / `ranked_decline` / `ranked_board` / `ranked_team_create` | ids | match/lobby checks |

`game_input` types (from `App.tsx` + `game/engine.ts`): `MOVE`,
`ATTACK_MOVE`, `STOP`, `ABILITY`, `UPGRADE_ABILITY`, `USE_ITEM`,
`DODGE`, `WARD`.

## 2. Server → client (IMPLEMENTED)

`game_state_update` (full snapshot @128 Hz sim), `game_start`,
`match_starting`, `game_over`, `kill_feed`, `announce`,
`shop_message`, `level_up`, `boss_intro`, `ping`, `chat_message`,
`lobby_created/updated/error`, `ranked_*` (profile/queue_update/
match_found/assigned/match_failed/update/board).

## 3. Authority audit (PARTIAL — gaps are explicit)

Proven:
- Per-lobby server `GameEngine`, fixed timestep (128 Hz,
  `MAX_CATCHUP_TICKS=8`), snapshots broadcast, clients interpolate to
  `serverPos`.
- Entity binding is sound: multiplayer entity ids ARE socket ids
  (`server.ts` enginePlayers), so `handleInput(..., socket.id)` cannot
  be impersonated via payload.
- Cooldown/mana/cost enforcement inside engine state, not client claims.

Gaps:
- Identity = client-chosen random key (`ranked_identify`); no production
  auth, no sessions.
- No reconnection: new socket.id = new identity; match state unrecoverable.
- `MOVE` branch lacks the type/bounds checks `ATTACK_MOVE` has.
- No speed/teleport/rate anomaly checks on inputs.
- Full-state broadcast every snapshot (no interest management / delta).
- No protocol version handshake; old clients fail opaquely.

## 4. Proposed v1 protocol (PROPOSED)

- `hello { protocol: 1, client: "unity"|"web", build }` →
  `welcome { protocol: 1 }` or `incompatible { minProtocol }`.
  IMPLEMENTED (`server.ts` + `socket.ts`); gates: create/join lobby,
  identify, queue/team, game_input.
- Auth token (opaque `rt_*`, server-issued at identify, one active per
  key, returned in `ranked_profile`). IMPLEMENTED. Note: identify still
  trusts the presented key (no passwords/OAuth) — tokens give session
  continuity, not impersonation resistance.
- `rejoin { token, matchId }` restoring entity binding + snapshot.
  IMPLEMENTED for IN_GAME lobbies (`rejoin_ok` / `rejoin_failed`,
  `tests/aether-rejoin-test.mts`); client auto-rejoins on reconnect
  (`socket.ts` session + `App.tsx` handlers). Accept-phase and
  cross-process rejoin remain PROPOSED.
- Interest filtering IMPLEMENTED (`game/netfilter.ts`): per-viewer
  entities/projectiles by range, own-team wards only; structures and
  dead units always visible. Camp timers still broadcast (known leak,
  revisit).
- Keep intent/event names above; version only the envelope + payload
  schemas under `contracts/v1/protocol.schema.json`.
