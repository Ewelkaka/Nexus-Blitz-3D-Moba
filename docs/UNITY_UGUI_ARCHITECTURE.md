# Unity uGUI architecture (Stage D1)

Production HUD for the native client, built 100% in code (no scene
or prefab edits — the Slice.unity file is untouched). IMGUI
(`SliceUI.cs`) stays in the tree as fallback and self-gates off
whenever the uGUI manager is active.

## Layout

```text
UIManager (bootstrap, no scene edit)
└── Canvas (ScreenSpaceOverlay, sorter 100)
    ├── Start      StartPanelController (title/host/connect/status/quality)
    ├── Draft      DraftPanelController (code/heroes/picked/ready)
    ├── HUD        HudController
    │   ├── TopBar score + status
    │   ├── HeroPlate portrait/line + HealthBar + ManaBar
    │   ├── Abilities AbilityBarController (Q/W/E/R radial sweep)
    │   ├── Feed KillFeedController (pooled, 8s fade)
    │   ├── Veil respawn overlay
    │   └── End victory/defeat + play again
    ├── Minimap   MinimapController (pooled dots)
    ├── Scoreboard ScoreboardController (TAB)
    └── Pause      PauseMenuController (resume/quality/exit)
```

Shared: `UiTheme` (palette `#040e22/#081327/#c8aa6e/#f0e6d2/#00e5ff/
#0ac8b9/#e84057`, widget factories), `UiFormat` (pure numbers, tested),
`BarController` + `HealthBarController`/`ManaBarController`,
`DeviceTierUIController` (reused in Start + Pause).

## Data flow (read-only + existing actions)

Panels read `GameClient` state (Phase, Status, Entities, Feed,
LastCastAt, MatchWinner/Result) and call existing methods only
(`Connect`, `PickHero`, `ToggleReady`, scene reload for replay/exit).
No new network code, no sim writes, no contract changes.

- Refresh triggers: `SnapshotsUpdated` event + per-frame cooldown
  sweep/feed fade (cached strings, no per-frame allocation).
- Responsive: `CanvasScaler` 1920×1080, match 0.5; all panels use
  anchors (corners/edges/center), no absolute screen rects except
  through the scaler.
- Perf: pooled minimap dots (80) and feed rows (6); text updates
  only on value change; one Canvas, no layout rebuilds per frame.

## Deliberately NOT in D1 (blocked, not skipped)

- Shop / gold / XP bar / wards: `EntityDto`/`GameClient` expose no
  gold, xp, items or ward APIs — UI would have nothing to call.
  Needs a client-capability stage first (DTO + emit + server roundtrip
  proof) before any `ShopController` ships.
- Custom fonts (EB Garamond/Manrope/Space Grotesk): no licensed TTFs
  in repo; uGUI uses the built-in font with the specified palette
  and type scale. Drop-in point: `UiTheme.DefaultFont()`.
- Ability level-up buttons: no client spend-points mechanism exists
  (IMGUI never had them either); SP is displayed, not spent.
- Pause does not freeze time: the authoritative match continues;
  the overlay is view-only (documented on the panel itself).
