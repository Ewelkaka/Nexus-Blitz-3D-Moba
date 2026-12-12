# Unity uGUI implementation (Stage D1)

## Files

New (`Assets/AetherGame/UI/`): `UiTheme.cs`, `UiFormat.cs`,
`BarController.cs` (+Health/Mana), `AbilityBarController.cs`,
`KillFeedController.cs`, `MinimapController.cs`,
`ScoreboardController.cs`, `HudController.cs`,
`StartPanelController.cs`, `DraftPanelController.cs`,
`PauseMenuController.cs`, `DeviceTierUIController.cs`,
`UIManager.cs`.
Tests: `Assets/Tests/UiFormatTests.cs`,
`Assets/Tests/PlayMode/UiPanelTests.cs`.
Touched: `Assets/AetherGame/SliceUI.cs` (one-line IMGUI gate),
3 `.csproj` (Unity-regenerated file lists).

Untouched: scenes, prefabs, transport, GameClient, contracts,
DeviceTier, combat, heroes, Built-in RP, all web/backend files.

## Panels (all states covered)

| ClientPhase | Visible uGUI |
|---|---|
| Disconnected/Connecting | Start (title/host/connect/status/quality) |
| Lobby/Draft | Draft (code/5 heroes/picked/ready) |
| InGame | HUD (score/status/hero/HP/MP/abilities/feed) + minimap + veil when dead |
| Over | End overlay (VICTORY gold / DEFEAT red + detail + PLAY AGAIN) |
| InGame + Esc | Pause (resume/quality/exit-to-menu) |
| InGame + Tab | Scoreboard (champions only) |

## Behavior notes

- Numbers mirror IMGUI exactly (score sums, cooldown sweep from
  `LastCastAt`, mana/level gates, minimap projection mirrored for
  uGUI y-up — caught and fixed by test).
- Ability slots: key label, `lv x/y`, radial sweep + seconds,
  mana cost, dimmed when unusable. No level-up buttons (no client API).
- Minimap colors: white = self, cyan = BLUE, red = RED, gray =
  neutral; sizes 7/3/5 like IMGUI.
- Cooldown text uses invariant culture (pl-PL printed `3,0s`).
- Quality row delegates to `DeviceTierManager` (SetTier/SetAuto);
  no second quality system.
- Play Again / Exit to Menu: destroy client + reload scene (same as
  IMGUI behavior).

## Responsiveness

`CanvasScaler` Scale-With-Screen-Size 1920×1080, match 0.5; corner/
edge/center anchors throughout. Covers 16:9 and 16:10 from 1280×720
up; small screens scale down proportionally (no overlap by design:
top-center score, bottom-left hero, bottom-center abilities,
bottom-right minimap, left feed).
