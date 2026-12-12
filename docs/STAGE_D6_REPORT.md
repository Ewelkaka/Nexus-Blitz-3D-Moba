# Stage D6 Report — production audit, stabilization, beta readiness (2026-12-12)

## 1. Summary

Full audit of `main` after D5. Headline results: hostile-client probe
24/24 green live; web VICTORY observed live with number-level server
agreement (the D5 gap); one LOW bug found and fixed (rejoin roster dup);
five phantom dependencies removed (30 → 21 audit findings, one critical
gone); `src/` proven 100% dead (removal proposed, awaits approval);
InitTestScene artifacts moved to reversible backup; all regression gates
green (web 28/28, EditMode 48/48, PlayMode 28/28, lint 0, build green).

Verdict: **CONDITIONAL GO for closed beta** (controlled testers, no
public exposure). No critical blockers. Details in §17.

## 2. Commits

- Start: `f71f70e` (D5, pushed).
- End: this commit (see `git log`; no push per D6 rules).
- Branch: `main`. Tree was clean at start except untracked
  `InitTestScene*` (moved to `%TEMP%\d6\backup\`, reversible).

## 3. Architecture map (verified against code)

- **Backend** (`server.ts`, ~850 lines): Express + Socket.IO on :3000,
  authoritative `GameEngine` per lobby at 128 Hz sim / 30 Hz snapshots.
  Entry: `npm run dev` (`tsx server.ts`); production serves `dist/`.
  Subsystems: hello handshake + protocol v1, lobby/draft, shuffled
  casual teams / MMR-balanced ranked teams, server-side `game_input`
  validation, rejoin tokens, ranked SQLite store (`data/ranked.db`;
  tests isolate via `RANKED_DB`), `/api/server-health`.
- **Web** (root tree; entry `index.html` → `main.tsx` → `App.tsx`):
  React 19 + Three.js + R3F. States boot → menu → hero-select/lobby/
  ranked → playing → victory/defeat. `GameCanvas` renders snapshots
  (stays mounted behind end screens as frozen backdrop — by design).
  Engine copy at `game/` shared with server source (same files).
- **Unity** (`Assets/`, single scene `Scenes/Slice.unity`, 6000.7.0f1,
  Built-in RP): `AetherNet` (EngineIO + Socket.IO + GameClient +
  Protocol v1 DTOs), `AetherGame` (uGUI controllers, EntityViews,
  DeviceTier, Playables-driven Valkyrie).
- **Contracts** (`contracts/v1/`): 6 JSON schemas + 5 golden-vector
  files; Unity `Protocol.cs` mirrors them; parity enforced by
  `ContractParityTests` (EditMode, green).
- Docs match implementation; no phantom features found in this pass.

## 4. Backend security audit

Live hostile probe (`%TEMP%\d6\d6-hostile.cjs`, raw socket.io, 24
checks, 4/4 runs green) plus static review of every `game_input` type
and lobby handler:

| Check | Result | Evidence |
|---|---|---|
| Buy over budget / bogus id | REJECTED | probe: gold 503→503/153, items empty |
| Sell bad index / use empty slot | REJECTED | probe: gold/items unchanged, alive |
| Upgrade without points / bogus id | REJECTED | probe: level pinned, points 0 |
| Ability at level 0 | REJECTED | probe: mana 200→200; legit cast drained |
| OOB move (99999,-5) | CLAMPED | probe: pos 2888,297 in-bounds |
| Garbage payloads (null/NaN/huge/unknown) | NO CRASH | probe: snapshots continue (try/catch) |
| Forged `game_over` | IGNORED | probe: 0 game_over in 4 s (no listener) |
| 300-input burst | SURVIVED | probe: snapshots resume < 3 s |
| Mid-match select_hero | IGNORED | probe: heroId unchanged (WAITING gate) |
| Bogus lobby join | REJECTED | probe: `lobby_error` received |
| Rejoin wrong match | REJECTED | probe: `Match not found` |
| Rejoin while connected | DUP BUG → FIXED | was 3 roster rows, now 2 (see §14) |
| Far enemy in snapshot | FILTERED | probe: absent (netfilter) |
| Enemy wards in snapshot | HIDDEN | probe: leaked=0 |
| Ping burst 20 | THROTTLED | probe: got 1/20 (800 ms limit) |
| Bogus hero select | FALLBACK | probe: hero=valkyrie, match starts |

Static-only (no live exploit path built): client cannot set HP/MP/gold/
XP/cooldown (no such input types); Nexus kill requires defenses down
(engine rule, D5-proven); entity binding is server-side
(`entityForSocket`, unspoofable); lobby membership enforced
(`getOwnedLobby`); names sliced (40/24), gold whitelist, role/skin
validated, ranked key regexed. Classifications in §13.

## 5. Contracts audit

- Protocol v1 = 1 on server, Unity (`Protocol.Version`), web; both
  clients handle `incompatible`. Live in every D5/D6 match.
- Hero ids: server 5 (`valkyrie/ignis/shadow/titan/hawk`) == Unity
  draft lists (2 copies — minor duplication debt) == web `HEROES`.
- Shop: TS `ITEMS` is the source; Unity JSON regenerated and
  diffed — identical except timestamp (27 items, FRESH).
- Golden vectors: damage/progression/abilities/draft/formation parity
  tests green on both sides (EditMode 48/48 incl. parity).
- Snapshots: per-viewer netfilter; Unity `EntityDto`/`GameOverData`
  parse live payloads (D5 run 3, D6 victory match).
- No duplicate/conflicting contract found. Gaps: hero-id whitelist
  missing server-side (see §13); wards/match-summary have no schema
  files (covered by live tests instead).

## 6. Unity audit

- One scene in build (`Slice.unity`); version pinned 6000.7.0f1.
- Net: EngineIO handshake + Socket.IO events + rejoin/session restore;
  team learned at `game_start` (D5 fix, live-proven).
- uGUI keeps IMGUI fallback; DeviceTier LOW–ULTRA intact.
- Hero rendering: only local valkyrie gets the full `HeroView`; other
  heroes/minions use shared/procedural views (matches web limitation).
- Tests: EditMode 48/48, PlayMode 28/28 this stage (FullMatch inside,
  ~16 min, live backend).

## 7. Web audit

- Live flows proven: boot → menu → lobby → draft-pick → ready → match
  → VICTORY (D6) and DEFEAT (D5), all with real Chrome + screenshots.
- Death/respawn live (12 deaths + respawns, D5 run 3); ward place live
  (probe); shop/buy/sell/upgrade/ability live (probe + D4/D5).
- End screens: `MatchEndScreen` is presentational (no timers/listeners);
  canvas stays mounted as frozen backdrop by design; server stops all
  timers at over (`stopLobbyTimers`); client music/ambient stopped.
- NOT covered live: practice `HeroSelect` flow, pause menu, web ShopUI
  panel opening, scoreboard Tab (logic suites green; flows unobserved).
- TS strictness OFF (`strict` absent); 7 `as any` in live code;
  0 TODO/FIXME. Recommend gradual stricten (D7+, not a beta blocker).

## 8. Backend audit

- Authoritative on all gameplay mutations; validation matrix in §4.
- Loop guards: tick catch-up cap, per-section try/catch, lobby cleanup
  on empty, init-failure rollback to WAITING.
- Rejoin: token→session→roster→IN_GAME→bind; fixed dup detailed §14.
- Ranked: SQLite, idempotent settlement, rated-modes-only.
- Observability: 19 stdout log points, no levels/files/rotation;
  `/api/server-health` exposes lobbies/TPS. Beta gap (see §17).
- No `trust proxy`, no helmet, socket.io CORS `*` (anonymous sockets
  only — no session to hijack cross-site; origin allowlist before
  public).

## 9. Victory/Defeat audit (web VICTORY live)

Setup (fully disclosed): 5-player NORMAL lobby — idle Chrome Ignis +
4 raw bots; teams shuffled; browser-side bots pushed via validated
`ATTACK_MOVE`, foes idled. Lobby `10F6EA`, match 314 s, server
WINNER=BLUE (valkyrie 11/1, hawk 5/5, ignis 0/0 vs shadow 0/5,
titan 0/2). Browser (BLUE) showed **VICTORY**: duration 05:14
(= 314120 ms server), K/D/A 0/0/0 (= server), team kills 16–0
(= 11+5 server), towers 1/0, Ignis lv 1, PLAY AGAIN + MAIN MENU —
every figure equals the server summary (screenshot
`%TEMP%\d6\victory-end.png`). Both end directions now proven live on
web. No re-entry: post-over state is terminal server-side (rejoin
requires IN_GAME).

## 10. Dead code and duplicates

- `src/` (40 files): PROVEN DEAD — excluded from `tsconfig`, unbundled
  by vite (entry is root `main.tsx`), zero imports repo-wide (code,
  tests, tools, docs, CI), predates D3–D5 fixes. Real maintenance
  hazard (D5 briefly edited the wrong tree). **Recommend REMOVE** in
  one dedicated commit (git history preserves it) — **awaiting owner
  approval; NOT deleted in D6.**
- `Assets/InitTestScene*.unity[.meta]`: untracked, default-boilerplate
  content, zero references (Assets/ProjectSettings/Packages/build).
  Origin NOT proven (did not regenerate during this stage's PlayMode
  run). Moved to `%TEMP%\d6\backup\` (reversible), kept out of git.
  Recommend: leave out; revisit if something recreates it.
- Minor: hero-id list duplicated in 2 Unity UI files; Unity IMGUI +
  uGUI coexist (fallback by design, keep).

## 11. Assets audit

- Manifest `public/assets/spark/manifest/manifest.json`: 12/12
  `validated`, 1:1 with `imported/` (11 generated GLBs + 15.6 MB
  `valkyrie-v2.glb`). `validate.mjs --check-only` on valkyrie: pass
  (`missingClips: []`, `minCombatOk: true`). SOURCES.md + SPEC present.
- Unity `Assets/Resources/Env/`: full OBJ mirror set (11 units/
  structures + ground). No missing-file or license gaps found.
- Coverage (both clients): only valkyrie has a real model; other 4
  heroes use procedural fallbacks. Beta-acceptable, content roadmap
  item — not a defect.

## 12. Tests

- Web: lint 0 errors, `vite build` green, **28/28 suites** (2
  consecutive clean full runs; one transient single-suite failure under
  parallel Unity load, known pattern, unreproduced alone).
- Unity: EditMode **48/48**, PlayMode **28/28** (live backend, incl.
  ~16 min FullMatch).
- Security probe: 24/24, 4/4 runs. Rejoin suite extended (+3 checks).
- Asset validator: valkyrie pass. Catalog regen diff: clean.
- CI gates (`ci.yml`: lint, test, build) all satisfied locally.

## 13. Findings (classified)

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | LOW | Rejoin while connected duplicated roster row | FIXED + regression (§14) |
| 2 | LOW | `select_hero` accepts any/duplicate id (benign fallback) | OPEN, recommend whitelist (D7) |
| 3 | LOW | No `game_input` rate limit (ping has one; 300-burst survived) | OPEN, recommend throttle (D7) |
| 4 | LOW | Chat has no length cap (static review only) | OPEN (D7) |
| 5 | LOW | TS `strict` off; 7 `as any` | OPEN, gradual (D7+) |
| 6 | INFORMATIONAL | Enemy team gold + camps broadcast globally | Design note |
| 7 | INFORMATIONAL | Dead entities always visible (kill-confirm by design) | Design note |
| 8 | INFORMATIONAL | Unfiltered snapshot if viewer missing (unreachable in practice) | Suggest fail-closed (D7) |
| 9 | INFORMATIONAL | Socket.io CORS `*` (anonymous only; no sessions to steal) | Origin allowlist pre-public |
| 10 | INFORMATIONAL | Deps 30→21 findings; 2 criticals non-exploitable here | Updates pre-public |

No CRITICAL/HIGH findings. Valid-token rejoin to ENDED match: same
`IN_GAME` branch as the D5-proven bogus-token case — NOT separately
exercised live.

## 14. Fixes + evidence

1. **Rejoin roster dup** (`server.ts`): rejoin now drops the old
   socket's player row and detaches it (`socketLobby.delete` + room
   `leave`); no-op after a real disconnect (disconnect already
   removed both). Live: `lobbyPlayers` 3 → 2. Regression:
   `aether-rejoin-test.mts` +3 checks (accepted, no dup row, original
   entity kept) — suite green.
2. **Phantom deps removed** (`package.json`): `@google/genai`,
   `dotenv`, `uuid`, `clsx`, `tailwind-merge` — zero imports
   repo-wide (`clsx`/`tailwind-merge` only in dead `src/`). Lock
   −866 lines. Audit 30 → 21 (killed the protobufjs critical via
   genai). Full regression green after.
3. **InitTestScene artifacts** moved to `%TEMP%\d6\backup\`
   (reversible, kept out of git).

## 15. Unresolved

- §13 items 2–5 (all LOW), 8–10 (hardening pre-public).
- `src/` removal awaits owner approval.
- Practice HeroSelect flow, pause, web ShopUI panel, scoreboard Tab:
  logic-tested, live flow unobserved.
- Valid-token → ENDED-match rejoin not separately exercised live.

## 16. Environment limits

- GT 520 below Unity 6 thresholds: no real-GPU pixel sign-off (user
  side); headless Chrome proves flow/data only.
- Unity runs via Hub Editor binary batchmode (no `unity` CLI on PATH);
  the shell returns while Unity runs detached — completion read from
  results XML.
- Heavy parallel load (Unity + suites) can flake one web suite;
  reruns alone are green (known pattern).

## 17. Beta-readiness verdict

| Area | Verdict | Basis |
|---|---|---|
| Backend stability | PASS | 5+ live matches, 128 Hz steady, guarded loops |
| Multiplayer | PASS | Unity+Web+raws, shuffle teams, reconnect |
| Unity | PASS | 48/48 + 28/28, live matches |
| Web | PASS | 28/28, live VICTORY + DEFEAT |
| Gameplay | PASS | real Nexus kills both directions, gating live |
| UI | CONDITIONAL | end screens live; practice/shop/pause flows unobserved live |
| Security | CONDITIONAL | 24/24 hostile green; LOWs open (whitelist, throttle, chat cap) |
| Sync | PASS | number-level VICTORY + DEFEAT agreement |
| Assets | CONDITIONAL | validated + licensed; 1/5 heroes modeled |
| Install/run | PASS | `npm ci/dev`, Unity Hub version pinned |
| Diagnostics | CONDITIONAL | stdout logs + health endpoint; no levels/rotation |
| Recovery | PASS | rejoin + rollback paths tested |

**Closed beta: CONDITIONAL GO.** Blockers before inviting testers:
none critical. Accept for beta 1: §13 LOWs, stdout logging, 1/5 hero
models, unobserved minor flows. Require stronger hardware for any
graphics validation. Do NOT expose publicly yet (origin allowlist,
throttles, dep updates first).

## 18. D7 recommendation

Safe next steps: hero-id whitelist + dup rule; `game_input` throttle
(same pattern as ping); chat length cap; socket.io origin allowlist;
fail-closed netfilter; `npm audit fix` pass with regression; `src/`
removal (after approval); log levels; practice/shop/pause live flows;
hero models 2–5. No architecture changes needed.
