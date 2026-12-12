# Unity uGUI test report (executed 2026-12-12, main)

## Automated (all executed, no GPU needed)

- EditMode **43/43** (new `UiFormatTests`, 5 tests: fractions,
  labels, cooldown sweep, team score, minimap projection, dots).
- PlayMode **14/14** (new `UiPanelTests`, 6 tests):
  - manager boots Canvas + IMGUI gate active;
  - phase switching shows Start/Draft/HUD/Minimap correctly;
  - HUD refresh shows hero line, portrait letter, end overlay;
  - minimap pools 3 dots by team; scoreboard lists 2 champions;
  - pause toggles; quality row persists via DeviceTierManager.
- Live 2-player match (`Slice_LiveMatch_TwoPlayers`) passes WITH
  uGUI active — multiplayer, snapshots, input, reconnect unaffected.
- Web suites not re-run: zero web/backend files touched (verified
  via `git status`).

## Bugs found by tests during implementation

- Minimap Y flip (IMGUI y-down vs uGUI y-up) — fixed in `UiFormat`.
- Locale decimal comma in cooldown text — invariant culture now.
- `UiTheme.Panel` name collision (field vs factory) — factory is
  `MakePanel` now.

## Not tested (declared)

- Visual look on a real screen: headless here (GT 520 below Unity
  6.7 threshold). Hierarchy/values/switching are proven; pixels,
  font rendering and feel are user-side checks.
- All listed resolutions render through the same scaler math (no
  per-resolution code paths to test); 1280×720 and small screens
  visually unconfirmed.
- Shop/XP/gold/wards UI: intentionally absent (no client APIs).
