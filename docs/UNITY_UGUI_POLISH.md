# Unity uGUI visual polish (Stage D2)

Follow-up to D1: same panels, higher finish. No gameplay, network
or contract changes. Palette unchanged
(`#040e22/#081327/#c8aa6e/#f0e6d2/#00e5ff/#0ac8b9/#e84057`).

## Applied polish (all in-repo, zero new assets)

- Gold hairline frames (`UiTheme.Border`, one Outline effect each):
  start/draft/pause/scoreboard cards, hero plate, ability cells,
  minimap, all buttons (factory-level, incl. hover/pressed/disabled
  states which were already wired).
- Fade-in transitions (`UiFader`, 0.18s, unscaled): auto-play on
  every panel show (Start/Draft/HUD/Minimap/Scoreboard/Pause).
- Text shadows on score line, hero line, end title (readability over
  the 3D scene).
- Scoreboard zebra rows (3% white alternate bands).
- HP/MP bar hairlines.
- Hierarchy cleanup: panel roots renamed `Root` (was `Start/Start`).

## Responsiveness (verified by test, not eyeballed)

`UiPanelTests.Layout_NoOverlapsAndInsideScreen` asserts on the live
layout: hero plate / abilities / minimap / feed pairwise disjoint,
plate + minimap centers on screen. CanvasScaler 1920×1080 match 0.5
makes this resolution-independent (1280×720 … 1920×1080, 16:9/16:10
scale proportionally; no per-resolution code paths). Pixels on real
screens remain a user-side check (headless here).

This test caught a real bug: panel container GOs used default
(degenerate) RectTransforms, collapsing children toward the wrong
origin. Fixed with explicit full-stretch containers
(`UIManager.StretchContainer`) — layout test green since.

## Blocked features → safe extension plan (D3, not started)

Audit result: the server ALREADY accepts `UPGRADE_ABILITY`,
`BUY_ITEM`, `SELL_ITEM`, `USE_ITEM`, `WARD` through the existing
`game_input` channel, and snapshots already carry `gold`, `xp`,
`items[]`. Zero backend changes required. Unity needs only:

1. `EntityDto`: `gold`, `xp`, `items` (ItemDto: id/name/cost/icon…
   mirror `game/types.ts`), `itemCooldowns`.
2. `GameClient`: `SendUpgradeAbility(key)`, `SendBuyItem(id)`,
   `SendSellItem(index)`, `SendUseItem(slot)`, `SendWard(x, y)`
   (same Emit pattern as `SendAbility`).
3. Item catalog for Unity: mirror list or JSON import (source:
   `game/items.ts` + contracts if versioned there).
4. UI: `ShopController` (browse/buy/sell), XP bar + level-up buttons
   on ability slots, ward button + placement, inventory strip.
5. Tests: EditMode (gold math guards are server-side; client maps
   inputs), PlayMode vs live backend (buy → snapshot shows item →
   gold decreases; upgrade → level increases).

## Required licensed assets (none downloaded, none assumed)

| Asset | Use | License needed |
|---|---|---|
| EB Garamond Regular/Bold TTF | Headings (drop-in: `UiTheme.DefaultFont()`) | OFL (verify file) |
| Manrope Regular/SemiBold TTF | Body/UI text | OFL (verify file) |
| Space Grotesk Medium/Bold TTF | Numbers/accents | OFL (verify file) |
| Ability icons Q/W/E/R × heroes | Ability slots (now: letter badges) | Original commission |
| Item icons (~shop catalog size) | Shop/inventory (D3) | Original commission |
| Hero portraits | Hero plate (now: initial letter) | Original commission |
| Faction/minimap glyphs | Minimap dots (now: colored squares) | Original commission |

Fonts are OFL in principle, but no files are vendored until a
verified copy (checksum + license text) lands in `Assets/Fonts/`.
Icons need original art; placeholders stay honest until then.
