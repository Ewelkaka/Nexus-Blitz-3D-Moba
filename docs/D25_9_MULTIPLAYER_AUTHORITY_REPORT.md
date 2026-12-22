# D25.9 — Multiplayer Authority Verification

**Result: PARTIAL — multiplayer match creation and server snapshots work with two independent Edge clients; automatic reconnect does not restore the player, and full scene rendering was not confirmed in the two-client run.**  
Date: 2026-12-22  
Repository: `C:\Users\eweli\Aether-Rift-Backups\pre-stitch`  
Branch: `main`

## Scope and repository protection

- Audited the Node/TypeScript + Socket.IO backend, the web client network flow and the shared `GameEngine`.
- Ran a two-client test against the existing local server on `127.0.0.1:3000`. The port was occupied by the dev server left running from D25.8, so no second server was started.
- No production/game/network source was changed in D25.9. Only this report, the reproducible Playwright probe and screenshots were added.
- Existing dirty and untracked work was preserved. No reset, clean, stash, checkout, commit or push was run. D26 was not started.

## Backend architecture found in code

`server.ts` creates a `GameEngine` per lobby after all lobby members are ready. A server timer advances that engine toward 128 ticks per second and sends individualized `game_state_update` snapshots at 30 Hz. In the web client, `engine.multiplayer` is enabled after `game_start`; the local game loop does not advance gameplay. The client merges server snapshots and interpolates positions for rendering.

The server stores `socketLobby` and derives the controlled entity from the authenticated Socket.IO connection ID. `game_input` does not accept a player/entity ID from its payload. The server routes accepted input to that socket's entity. Snapshot filtering intentionally withholds units outside the viewer's vision range; two opponents at their initial spawns should not see each other's positions until they approach.

### Lobby and synchronization behavior

- `hello` requires protocol version 1 and client type `web` or `unity` before create/join and identity actions.
- `create_lobby` limits the mode to `NORMAL`/`CUSTOM`, caps names at 40 characters and accepts starting gold only from 500, 1000 or 2000.
- `join_lobby` requires a waiting lobby, rejects already-lobbied sockets, enforces the ten-player cap and prevents manual filling of solo-ranked lobbies.
- Hero selection currently checks only that `heroId` is a nonempty string; it does not whitelist `HEROES` in the handler. `GameEngine.init` falls back to the first hero for an unknown ID. Roles and skins have stronger allowlist checks.
- Normal teams are assigned server-side when the roster is ready. `game_start` is emitted after server-side `GameEngine` initialization.
- In-game snapshots are room-scoped, but filtered per viewer. Structures and terrain are globally included; wards are team-only.
- Disconnect removes the socket from the active lobby roster but leaves the match engine and frozen roster alive for a possible rejoin.

## Two independent Edge clients

The persistent test script creates two isolated browser contexts, each with its own local storage and Socket.IO client. Both used the application's visible start, Ranked Hub identification, Multiplayer lobby, join, hero selection and Ready Up flows.

| Check | Result | Evidence |
| --- | --- | --- |
| Client A and B connect | PASS | Separate Socket.IO IDs and separate Edge contexts. |
| Both join one room | PASS | Both received a two-player `lobby_updated` roster for the same lobby ID. |
| Server identifies both players | PASS | The server roster and `game_start` contained distinct socket IDs, names and selected heroes. |
| Client A state reaches B | PASS for lobby state | B received A's Valkyrie selection in a server `lobby_updated` event. |
| Client B state reaches A | PASS for lobby state | A received B's Hawk selection in a server `lobby_updated` event. |
| Both receive match state | PASS | Both received `game_start` and repeated `IN_GAME` snapshots. 46–47 entities were common in the captured snapshots; viewer filtering applies to the rest. |
| Server processes A and B movement | PASS, owner snapshots | Each browser emitted the existing `game_input/MOVE` contract through its lobby socket. The respective player's own server snapshots showed the requested `targetPosition`. Remote enemy positions were not used as a sync assertion because fog filtering hides out-of-range opponents. |
| Non-player-settable state probes | PASS for tested probes | Attempts to send `SET_HEALTH`, `SET_COOLDOWN` and `SET_WINNER` did not set the forged value or end the match. The malformed `MOVE` payload (`data: null`) was ignored. The game continued sending snapshots. |
| Repeated messages | PASS for stability, rate control absent | 40 `STOP` inputs did not crash the match. The `game_input` handler has no rate limiter. |
| Disconnect observation | PASS | B received a one-player roster after A disconnected. |
| Transport reconnect | PASS | A's Socket.IO connection came back. |
| Rejoin and state resume | **FAIL** | A's stored session contained a token but an empty `matchId`; `rejoinSession()` therefore returned `null`, so the client emitted no `rejoin`. A received no resumed snapshots and B retained only one active roster entry. |
| Browser console | PARTIAL | No R3F/Three.js runtime exception was recorded. Three 404 resource errors were observed across the two contexts. |
| Full 3D scene in two clients | **NOT VERIFIED** | The screenshots show the LIVE HUD, sky/ground and minimap, but not the full arena or champion models. The client wasn't in the explicit “3D graphics unavailable” fallback. |

The values `healthBefore: 488` and `healthAfter: 308` occurred during normal server simulation while the test was running. The injected `-999999` value was not applied; health changed through the game simulation and remained finite. This probe does not replace a dedicated damage/cooldown integration test.

### Screenshots

- [Client A lobby](</C:/Users/eweli/Aether-Rift-Backups/pre-stitch/docs/D25_9_Screenshots/edge-client-a-lobby.png>)
- [Client B lobby](</C:/Users/eweli/Aether-Rift-Backups/pre-stitch/docs/D25_9_Screenshots/edge-client-b-lobby.png>)
- [Client A active match](</C:/Users/eweli/Aether-Rift-Backups/pre-stitch/docs/D25_9_Screenshots/edge-client-a-match.png>)
- [Client B active match](</C:/Users/eweli/Aether-Rift-Backups/pre-stitch/docs/D25_9_Screenshots/edge-client-b-match.png>)

The active-match captures show both clients at `LIVE` with their own HUDs. They do **not** prove complete 3D scene rendering: the main views show sky/ground rather than the expected full battlefield.

## Authority matrix

| Element | Status | Evidence / limit |
| --- | --- | --- |
| Player position and movement | **AUTORYTATYWNY SERWER** | Server owns the `GameEngine`, ticks it, and publishes position snapshots. Both clients' MOVE orders were reflected in the respective server snapshots. Remote enemies outside vision are intentionally filtered. |
| Damage | **PARTIALLY AUTHORITATIVE** | Damage is calculated in the server `GameEngine`; clients send ability/attack intents and cannot send a damage amount through a supported input type. The forged `SET_HEALTH` probe was ignored. A live valid player-to-player damage event was not isolated and verified in this run. |
| Cooldowns | **PARTIALLY AUTHORITATIVE** | `GameEngine.handleInput` checks server-side `lastUsed`, cooldown and mana before ability execution. A forged `SET_COOLDOWN` input was ignored. A valid ability/cooldown cycle was not tested over the live two-client transport. |
| Death and respawn | **PARTIALLY AUTHORITATIVE** | Server engine owns health/death/respawn state and snapshots. No controlled live kill/respawn test was run. |
| Ability levels/state | **PARTIALLY AUTHORITATIVE** | Upgrade and cast requests run through the server engine; ability state is in snapshots. Valid upgrade/cast was not exercised in this test. |
| Minions | **PARTIALLY AUTHORITATIVE** | AI update is executed by the server engine and entities are snapshotted. No controlled minion interaction was isolated. |
| Towers | **PARTIALLY AUTHORITATIVE** | Tower AI and combat are in the server engine. No controlled live tower combat was run. |
| Map objectives | **PARTIALLY AUTHORITATIVE** | Objective state and Nexus-death evaluation reside in the server engine. Objective destruction was not exercised live. |
| Match result | **NIEZWERYFIKOWANY** | Server code emits `game_over` when the authoritative engine reaches victory/defeat, but a full match end was not run. A forged `SET_WINNER` event did not end the live match. |
| Lobby roster and hero selection | **AUTORYTATYWNY SERWER** | Both independent clients observed each other's server-broadcast roster and hero changes. |
| Reconnect and player continuity | **KLIENTOWY / NIEKOMPLETNY** | The server has a token-based rebind path, but the web client stored an empty match ID and never called it. The player was not restored. |

“Partially authoritative” means the server owns the simulation path in inspected code, but the corresponding valid gameplay action was not demonstrated end-to-end in this run.

## Security and stability review

### Protections observed

- Lobby actions are tied to the socket's current lobby via `socketLobby` and `getOwnedLobby`.
- `game_input` derives the entity from the sender socket; payloads cannot name a target player entity.
- `MOVE`/`ATTACK_MOVE` require finite numeric coordinates and clamp to map bounds.
- Ability cast validates slot, level, silence, cooldown and mana; range is clamped server-side.
- Ping validates coordinates, bounds and enum values and has an 800 ms per-socket rate limit.
- Unknown state-mutating input types do not have a handler and did not mutate the tested state.
- The server uses per-viewer interest filtering for units, projectiles and wards.

### Risks and gaps

1. **Reconnect is broken in the web client.** `socket.ts` stores a token after ranked identification, but the tested session had `matchId: ""` after normal lobby creation. `rejoinSession()` requires both values and suppresses the event when match ID is empty. Impact: reconnecting players drop out of the active broadcast roster and don't resume snapshots. See files `socket.ts`, `App.tsx`, `server.ts`. Proposed correction: persist the lobby ID reliably when `lobby_created` arrives (and keep the same session token), then test both transport and roster continuity. **BLOCKED — USER DECISION REQUIRED** before changing reconnect behavior.
2. **Identity is not authentication.** `game/identity.ts` generates a client-side player key; `ranked_identify` accepts a caller-selected key and mints a rejoin token. Anyone who knows a key can claim it and rotate its token. The code comment itself describes this as identification, not authentication. Production identity/account authority is not established by this local test.
3. **No `game_input` rate limit.** The handler routes every message with a valid protocol state to the engine. A 40-message local STOP burst did not fail, but this is not a sustained-load test. Repeated work could consume server CPU.
4. **Malformed payload handling is uneven.** `MOVE` with `null` data is ignored, but some branches in `GameEngine.handleInput` access fields such as `data.key` without first requiring an object. The server catches and logs the exception; repeated malformed inputs could generate log volume. This was found by code review, not by sending those particular payloads.
5. **CORS is wildcarded** in `server.ts` (`origin: '*'`). No origin allowlist or production auth layer was verified.
6. **Hero selection lacks a server allowlist.** `select_hero` only checks nonempty string; invalid IDs fall back during engine initialization. It does not let the client set stats directly, but should be schema-validated.
7. **Two-client graphics were incomplete.** Both contexts showed a LIVE HUD and active Canvas, but no full map or character model in screenshots. No visual success is claimed for multiplayer rendering.

No destructive or production tests were run. The malformed `MOVE`, unknown state-setter names and 40 STOPs were sent only to the local dev server.

## Regression checks

| Check | Result |
| --- | --- |
| `npm.cmd run lint` | PASS (`tsc --noEmit`) |
| `npm.cmd run build` | PASS; 2,215 modules transformed. Existing large-chunk advisory (main ~660 kB, UnitModels ~1,002 kB) and Node `module.register()` deprecation warning remain. |
| `npm.cmd test` while D25.8 dev server occupied port 3000 | 26/29 passed; handshake, ranked-live and rejoin suites failed with `EADDRINUSE`. This run was not counted as final. |
| `npm.cmd test` after stopping the dev server started in D25.8 | **29/29 PASS** |
| Drei dependency/import regression | PASS; package remains absent and no app-source import was found. |

## Commands used

```powershell
# D25.8 dev server was already running; no second instance was started.
Test-NetConnection 127.0.0.1 -Port 3000 -InformationLevel Quiet
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/server-health'

# Two isolated Microsoft Edge contexts; UI lobby flow, protocol input probes,
# socket disconnect/reconnect, server snapshots, and screenshots.
node docs/D25_9_Screenshots/verify-two-edge-clients.mjs

npm.cmd run lint
npm.cmd run build
npm.cmd test
```

The Edge script uses separate contexts rather than two browser profiles sharing storage. It never writes game state into the page; movement and protocol probes are sent as Socket.IO messages over the clients' sockets.

## D25.9 disposition

**PARTIAL — not PASS.** Two real web clients joined the same match; the server owned the simulation loop; lobby state synchronized both directions; both clients received server snapshots and server-processed their movement orders; unsupported state setter attempts did not apply. However, the web client's empty persisted `matchId` prevents automatic rejoin and state restoration. Full multiplayer 3D rendering also remains unverified in the two-context run.

**Proposed next work (not performed):** repair and retest client session match-ID persistence in `socket.ts`/`App.tsx`, then rerun the two-client reconnect test. Any changes are blocked pending the user's decision, as required by the D25.9 constraints.
