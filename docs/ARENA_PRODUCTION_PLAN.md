# Arena Production Plan (target MOBA map)

## 1. Source of truth: existing geometry

- Web map 3000×2000 (`GAME_CONFIG`), 3 lanes as waypoint polylines
  (`game/MapGenerator.ts`, `engine.lanes`), painted ground texture +
  height/normal/rough maps generated FROM those lanes (`Arena.tsx`).
- Bases at x≈200 (BLUE) / x≈2800 (RED); towers/nexus/inhibitors placed
  by the engine (`engine.ts` init), not by art.
- Unity slice mirrors bounds (3000×2000) with placeholder dressing.

Rule: art follows the sim. Lane/position data always wins over visuals.

## 2. Target arena contents

| Element | Web (now → target) | Unity (now → target) |
|---|---|---|
| Ground | Painted canvas → keep, raise res + detail pass | Plane → painted texture port (bake from same lane data) |
| Lanes (3) | Painted ribbons → keep + edge geometry | None → ribbons + curbs |
| Bases (2) | Painted pads → keep + 3D pads | Color discs → pads + gates |
| Towers/nexus/inhib | Procedural → final models | Primitives → final models (shared set) |
| Jungle camps | Markers → camps + foliage | Nothing → camp markers + foliage |
| Bushes/vision | Painted + 26 meshes → keep | Nothing → bush meshes + vision rules mirror |
| River | Painted → keep | Nothing → painted strip |
| Boss pit | Painted mark → 3D pit | Nothing → pit marker |
| Rocks/trees | Procedural → keep style, more variety | Nothing → shared low-poly set |
| Map borders | Dark plane → keep | Walls → cliffs/void |

## 3. Production order

1. Shared low-poly dressing set (rock/tree/bush/camp marker) usable in
   both clients (FBX + GLB from one source, validated like ValkyrieV2).
2. Final tower/nexus/inhibitor models (one set, both clients).
3. Ground texture port Unity (bake script from lane data, same seed).
4. Boss pit + jungle dressing + lane curbs.
5. Lighting pass per client (keep isometric readability: no dark corners
   on lanes, units always contrasted vs ground).

## 4. Acceptance per element

- Matches sim positions within 5 units.
- Readable at 850-unit isometric distance (silhouette test).
- No new runtime errors; perf within `PERFORMANCE_BUDGET.md`.
