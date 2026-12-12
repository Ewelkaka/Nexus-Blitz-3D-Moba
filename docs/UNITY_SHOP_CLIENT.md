# Unity gameplay UI integration (Stage D3)

Shop, level-up, gold, XP, wards and active items through the
existing authoritative backend. Zero backend changes: the server
already accepted every action below; Unity just never sent them.

## Protocol audit (backend is truth)

| Action | Channel | Payload | Server rule |
|---|---|---|---|
| Upgrade | `game_input` `UPGRADE_ABILITY` | `{ key: data.id }` | SP>0, level<max, R needs hero level |
| Buy | `game_input` `BUY_ITEM` | `{ itemId }` | gold ≥ cost, slots ≤6, unique |
| Sell | `game_input` `SELL_ITEM` | `{ itemIndex }` | 0.7 sellback (`ShopSystem.SELL_RATE`) |
| Use | `game_input` `USE_ITEM` | `{ slot }` | active exists, cooldown elapsed |
| Ward | `game_input` `WARD` | `{ x, y, isWorld }` | 900 range, 45s cooldown, 3/team max |

Key catch (found by the live test): upgrades match by ability
**data id** (`valk_q`, …), never by slot letter — web sends
`ability.data.id` (`HUD.tsx`). First Unity attempt sent `"q"` and
the server correctly ignored it.

Snapshots already carried `gold`, `xp`, `items[]`,
`itemCooldowns[]`, `wardReadyAt` and `wards[]`; Unity DTOs just
didn't parse them. Wards are cooldown-gated (45s), NOT counted —
no ward inventory exists, so the UI shows cooldown only (honest).

## Client additions (no transport changes)

- `Protocol.cs`: `ItemStatsDto`, `ItemActiveDto`, `ItemDto`,
  `WardDto`; `EntityDto.gold/xp/items/itemCooldowns/wardReadyAt`;
  `SnapshotData.wards`; `InputPayload.itemId/itemIndex/slot`;
  `AbilityDataDto.id`.
- `GameClient`: `Wards` list (parsed per snapshot);
  `SendUpgradeAbility/SendBuyItem/SendSellItem/SendUseItem/SendWard`;
  500ms per-target debounce for shop/ward/use only (movement,
  abilities and upgrades stay unthrottled; server validates all).
- `ShopCatalog.cs`: reads `Assets/Resources/Shop/catalog.json`
  (27 items), exported from `game/items.ts` by
  `tools/shop/export-catalog.mts`; parity guarded by
  `aether-shopcat-test.mts`.

## UI

- `ShopController` (P + HUD button): gold, 8 category tabs, 27-row
  scroll list, detail (stats/buildsFrom/UNIQUE/ACTIVE), BUY, 6-slot
  inventory with SELL/USE + cooldowns, feedback line. Transactions
  are pending until a snapshot confirms them (item ± gold move),
  else "Rejected by server." after 2s — never assumed.
- Ability `+` buttons (SP>0, level<max, id present) → upgrade;
  XP bar (`280+level*100`, golden-vector curve) + gold label on the
  hero plate; `WardController` (button + V, aim mode, LMB place,
  RMB/Esc cancel, cooldown sweep); wards as teal minimap dots.

## Tests (all executed)

- EditMode **48/48** (`ShopClientTests`: snapshot parse, XP curve
  vs golden vectors, intent payload shapes, item detail).
- Web **27/27** (new `aether-shopcat` parity incl. dagger=300 anchor;
  `aether-controls` flaked twice across runs — known random-terrain
  flake, green on rerun, engine untouched by this stage).
- PlayMode **24/24**: 7 synthetic UI flows (catalog/filter, buy
  confirm/reject-timeout, level-up visibility, ward cooldown/arm,
  minimap wards, debounce) + live roundtrip vs real backend: buy
  dagger (~300 net), bad-buy ignored, sell (~210 net), upgrade q
  with banked SP (q+1/SP-1), ward placed (list grows, team correct).
- Regression: full live 2-player match still green with all UI active.
- Fixed en route: DontDestroyOnLoad test-client leaks poisoned the
  singleton across tests (live test now try/finally cleans up).

## D4 validation round (2026-12-12)

- `GameClient.startingGold` (default 500): CUSTOM lobbies accept
  500/1000/2000 — a shipped server feature Unity never exposed.
- Live active item (`ActiveItem_CombineUseAndCooldown`, CUSTOM 2000g):
  buy mantle + dagger, combine quicksilver (components consumed,
  exactly 1 item), USE slot 0 → `itemCooldowns[0]` ≈ +75s, immediate
  reuse rejected (stamp unchanged). All green.
- Live cast (`AbilityCast_ConsumesManaLive`): upgrade q, cast at mid,
  mana drops by the 50 cost (regen-bounded assertion).
- Live death/respawn (`DeathRespawn_ObservedLive`, 2/2 stable):
  attack-move into the boss pit → `isDead` → respawned ~10s later.
  (First attempt via enemy base never died in 150s — hero farmed the
  lane instead; boss pit is deterministic.)
- Cooldown-unit bug found by validation: server cooldowns are
  MILLISECONDS; the Unity sweep (inherited from IMGUI) treated them
  as seconds and never visibly moved. Fixed in `UiFormat` (web
  divides by 1000 the same way); EditMode pins ms semantics.
- Full match to Nexus NOT staged live (minutes of gameplay, flaky by
  nature): engine-covered (`aether-matchend-test`), Over-phase UI
  covered synthetically (`ShowEnd` test). User-side check.
- Final: EditMode 48/48, PlayMode 27/27 (incl. 2-player live match),
  web lint 0, 27/27 suites, build OK.
