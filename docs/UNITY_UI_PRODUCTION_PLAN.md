# Unity UI Production Plan (IMGUI → uGUI)

## 1. Current state

`Assets/AetherGame/HUD.cs` (IMGUI, ~250 lines): hero panel w/ portrait
placeholder, HP/MP bars, 2 skill buttons + QWER level-up strip w/
radial sweep, enemy HP plate, match score + objective feed (camps,
bosses, death/victory), respawn overlay, minimap window w/ live dots,
kill announcements + victory/defeat. Styled (`AetherUIStyle`), all
driven by real adapter state. Keep until uGUI equivalents ship + pass.

## 2. Target uGUI set (mirror web HUD)

Bottom hero panel, Q/W/E/R + cooldown sweeps + level pips, scoreboard
(Tab), 2D live minimap, objective/announcement feed, shop window,
inventory strip, death screen, victory/defeat screen, ping markers.

## 3. Migration rules

- One panel at a time; IMGUI and uGUI may coexist per-panel during
  migration, never duplicated for the same element.
- Shared layout constants between Unity + web (colors, fonts scale,
  spacing) — document in `docs/`, don't eyeball twice.
- Each panel needs an EditMode test (state→display mapping) before its
  IMGUI version is removed; PlayMode smoke for show/hide.

## 4. Order

Hero panel → skills → score/feed → minimap → death/end screens →
shop/inventory → pings.
