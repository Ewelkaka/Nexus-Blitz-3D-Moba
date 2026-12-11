# Post-merge audit (main @98d2674, 2026-12-11)

Unified tree verified: 416 tracked files, web + backend + Unity at
root, legacy scaffold preserved (`src/`, `metadata.json`,
`test-import.ts`). Baseline on merged tree: web lint 0, 23/23 suites,
build OK; Unity EditMode 21/21, PlayMode 4/4 (live 2-player match).

## Unity (6.7, Built-in)

- Transport C# (Engine.IO v4 + Socket.IO), GameClient state machine,
  JsonUtility DTOs — proven live incl. reconnect/auto-rejoin.
- Valkyrie: RFA model + 19 takes, Playables (Idle/Run/Attack/Hit/
  Death/Victory); sword in-model, no shield mesh.
- Terrain (B1-prev: Stage A): shared tree/rock OBJs, baked ground quad;
  minions (B1): shared melee/ranged OBJs + team trim.
- Towers/nexus/inhibitors/boss/monsters: primitives (scale-wrong:
  2–5u vs sim radii 50–80) — Stage B2 target.
- Camera follow/zoom/bounds; IMGUI HUD + dot minimap + feed.
- No VFX, no audio, no uGUI, no shop UI.
- Console: no errors in test runs (Editor.log checked).

## Web (React + R3F)

- Full MOBA loop: menu → Champion Select 3D → draft → match →
  Victory/Defeat → ranked. 23 suites green.
- Painted PBR arena, instanced grass, procedural structures, GLB
  heroes/minions with grafts and clips, CombatFX, damage numbers.
- Full HUD: hero panel, Q/W/E/R, shop/inventory/recipes, TAB, live
  minimap, pings, announcements. Howler SFX + generative score.
- Known: EffectComposer crashes headless SwiftShader (pre-existing lib
  issue, not a game bug); GT 520 below practical threshold.

## Backend (Node + Socket.IO :3000)

- Authoritative tick sim (128 Hz, snapshots 30 Hz), interest
  filtering, input validation (move/attack/skills/shop/upgrades),
  lobbies, draft, match end, token rejoin, ranked (MMR/LP/seasons,
  node:sqlite). Two-client matches proven (Unity+browser).
- Merge fix (main-only): vite watcher ignores Unity generated dirs
  (locked `Temp/` crashed dev server with EBUSY mid-match).
- Interim identity: client random key (documented, R2 has real auth).

## Shared

- Contracts `contracts/v1` (JSON Schema + golden vectors); C# mirrors
  tested by parity suite (21 EditMode incl. mapping tests).
- No contract changes in Stage 5 so far.
