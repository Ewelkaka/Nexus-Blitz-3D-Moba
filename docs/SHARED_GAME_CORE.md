# Shared Game Core (cross-client contracts)

Single source of semantics for the Unity client and the browser client.
Authoritative values live in `pre-stitch/game/` today; the PROPOSED
`contracts/v1/*.schema.json` mirrors them for code generation.

## 1. Sources of truth (IMPLEMENTED, verified)

| Domain | File | Contents |
|---|---|---|
| Heroes | `game/types.ts` (Hero, HEROES) | 5 heroes: `valkyrie`, `ignis`, `shadow`, `titan`, `hawk`; stats health/mana/speed/attackRange/attackDamage/attackSpeed/resistance |
| Abilities | `game/types.ts` (AbilityData), `game/heroData.ts` | Q/W/E/R slots, type, castTime, cooldown, manaCost, range, radius, baseValue, valuePerLevel |
| Items | `game/types.ts` (Item), `game/items.ts` | id/cost/category/tier/stats/buildsFrom/unique/actives |
| Combat rules | `game/combat.ts` (COMBAT) | damage order, crit, dodge, CC timings |
| Progression | `game/progression.ts` | XP curve, level cap 18, skill points, rank gates (R at 6/11/16) |
| Map | `game/types.ts` GAME_CONFIG | MAP 3000×2000, lanes, jungle (see `game/jungle.ts`) |
| Entities | `game/engine.ts`, `game/types.ts` | champion/minion/tower/nexus/inhibitor/monster/boss/projectile/ward |

## 2. Rules both clients must implement identically

- Damage pipeline order (armor → block → shield), crit rolls,
  true-damage piercing — server computes, clients render.
- Cooldown/mana validation server-side; clients predict optimistically
  and accept server correction.
- Movement: click/WASD intents → server waypoints → client interpolation
  toward `serverPos` (pattern already in `App.tsx`).
- Match lifecycle: WAITING → IN_GAME → VICTORY/DEFEAT, one-shot
  `finishMatch` (`game/engine.ts`).

## 3. Proposed schema set (PROPOSED)

`contracts/v1/`: `hero.schema.json`, `ability.schema.json`,
`item.schema.json`, `entity.schema.json`, `match.schema.json`,
`protocol.schema.json`. Each schema carries `version: 1` and a
changelog. TypeScript types stay hand-written but are validated against
schemas in CI; C# types are generated (or hand-mirrored and validated).

## 4. Test vectors (PROPOSED)

`contracts/v1/vectors/`: golden JSON for damage calc, XP/level,
cooldown gating, draft order, minion spawn formation. Both clients and
the server must pass the same vectors. No vectors exist today.

## 5. Non-goals

- Sharing TS runtime code with Unity (rejected: semantics + schemas only).
- Bit-identical simulation across languages (server is the tiebreaker).
