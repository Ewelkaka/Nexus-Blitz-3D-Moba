# Stage D5 Report — full end-to-end match validation (2026-12-12)

Live matches on `main`: Unity + Web vs the shared authoritative backend,
each ending in a real Nexus destruction by game mechanics (no flag flips).
Run 3 ran Unity + a real Chrome opponent in the same lobby; both clients
received the same result and the web end screen matched the server summary
number-for-number (screenshot-verified).

## Live matches (all executed, production backend + build)

| Run | Foe | Winner | Match | Bot (Unity) | Foe |
|---|---|---|---|---|---|
| 1 | raw socket | RED | 668 s | valkyrie/RED, 0/2, lv 2 | idle ignis/BLUE, 15 deaths |
| 2 | raw socket | RED | 428 s | valkyrie/RED, 4/1, lv 2 | idle ignis/BLUE, 10 deaths |
| 3 | **real Chrome** | RED | 743 s | valkyrie/RED, 3/5, lv 2 | idle ignis/BLUE, 12 deaths, web showed **DEFEAT** |
| suite | raw socket | **BLUE** | 587 s | valkyrie/BLUE, 26/1, lv 8, 8320 g | idle ignis/RED, 32 deaths |

- Run 1 still had the practice bot in the roster (3 champions); runs 2–3
  and the suite run are true 1v1s after the roster-guard fix.
- First live BLUE victory observed (suite run): both win directions now
  proven; the winner-agnostic FullMatch asserts held either way. Match
  outcome follows the pushing bot's side; no systemic team bias found
  (structures/spawns verified symmetric in code).
- Web DEFEAT screen (run 3): duration 12:22, K/D/A 0/12/4, team kills
  0–3, towers 0/1, Ignis lv 2, 1100 g — every figure equals the server
  `game_over` summary. PLAY AGAIN / MAIN MENU present.
- Nexus gating proven live twice (runs 1, 3): enemy nexus pinned at
  3000/3000 while its inhibitor fell 192 → 2 → dead, then dropped.
- Post-over bogus rejoin rejected inside every FullMatch run; shop buys,
  skill-point spend, and 5 s snapshot sampling ran all match.

## Delivered (this stage)

- `game/engine.ts`: practice-bot roster guard — `enemy-champ` (always
  RED) spawned in every match including multiplayer, as an idle extra
  body (its AI updates are skipped when a roster exists). Now spawns only
  when no players roster is given (practice/draft intact). Keyed on the
  roster, not the `multiplayer` flag, so headless practice inits keep it.
- `game/engine.ts` + `game/systems/CombatManager.ts` (prior D5 session,
  verified here): centralized `isNexusShielded` across melee (Combat
  Manager), projectile, and AoE paths; Nexus immune while any same-team
  tower/inhibitor stands.
- `Assets/AetherNet/GameClient.cs` (prior D5 session): teams arrive in
  `game_start`, not `lobby_updated` — `MyTeam` now parsed there.
- `Assets/Tests/PlayMode/FullMatchD5Tests.cs`: winner-agnostic end
  asserts (named winner, loser nexus dead, winner nexus alive); self
  cleaning coordination files incl. the browser-ready flag (a stale flag
  wedged one suite rerun at Draft — the only suite failure met).
- `tests/aether-rostersym-test.mts` (new, auto-registered): practice keeps
  player + RED bot with AI; multiplayer 1v1 is exactly the two sockets,
  one per team, with both nexuses/towers/inhibitors.
- `tests/aether-matchend-test.mts`: gating + dead-structure coverage;
  TS2367 narrowing casts so `lint` is clean.

## Verification (all executed)

- Web: lint 0 errors, `vite build` green, **28/28 suites** (incl. new
  rostersym). One mid-stage red (9 suites) while the bot guard keyed on
  the flag; roster-keyed guard returned all green with no suite edits.
- Unity: EditMode **48/48**, PlayMode **28/28** (full suite, live
  backend; FullMatchD5 inside it passed in 770 s).
- Unity CLI is absent here; runs used the Hub Editor binary batchmode
  (`-runTests -testPlatform`). The shell returns while Unity keeps
  running detached — completion was read from the results XML.
- Browser harness (TEMP scratch, not committed): raw CDP over the repo's
  `ws` — boot → menu → lobby-code join → Ignis → ready → idle → end
  screen + screenshots. Two harness self-bugs fixed along the way (wrong
  CDP unwrap vs the probe's contract; missing boot click).

## Notes / residual risks

- Real-GPU pixel sign-off stays user-side (GT 520 below threshold);
  headless Chrome (SwiftShader) proved flow + data, not visuals.
- Web VICTORY screen not yet observed live (browser was the idle loser
  in run 3); its renderer is the same `MatchEndScreen` as DEFEAT with the
  verified `winner === mine` rule.
- `src/` is a dead legacy duplicate of the root client (nothing imports
  it; live entry is `main.tsx` → `App.tsx`); `src/game/engine.ts` lacks
  the shield/roster fixes. Recommend removal in a later cleanup.
- Cosmetic: structure HP overkills slightly negative on the killing blow
  (e.g. `-8/2000`); no gameplay effect.
- Coords log uses locale decimals (`t:184,9`) — diagnostic only.
