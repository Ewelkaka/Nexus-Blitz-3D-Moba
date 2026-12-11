# Phase 5 production plan (post-merge)

Working branch: `main` only. `master` / `unity-client` are preserved
lines (tags `premerge-*` mark the merge base).

## Stage B2 — structures (IN PROGRESS)

Towers, nexuses, inhibitors for Unity via the shared generator
(1:1 world units, team trim + emissive crystal). Web keeps its
detailed procedurals. Deliverables: 3 GLBs validated + manifest,
3 OBJs in `Assets/Resources/Env/`, `StructureArt.cs`, EntityViews
branches, web suite + EditMode/PlayMode tests. Acceptance: 23+
web suites, 21+ EditMode, 4 PlayMode green; live match unaffected.

## Stage B3 — boss + jungle monsters (NEXT)

Engine shapes exist (SMALL/LARGE/ELITE/BOSS radii 20/35/-/60);
Unity renders spheres. Author 3–4 monster meshes + boss; camp
markers; boss HP bar hookup (feed exists). Same pipeline + tests.

## Stage C — second hero (QUEUED)

New hero needs: source model + license, Unity import + Playables
states, web GLB + grafts, contract entries, parity vectors. Gated
on asset sourcing (no unlicensed models).

## Stage D — Unity uGUI (QUEUED)

Panel-by-panel per `UNITY_UI_PRODUCTION_PLAN.md`, IMGUI retired
per panel with tests. Independent of B-stages; can interleave.

## Stage E/F — Unity VFX/audio (QUEUED)

Port `CombatFX` architecture event-by-event; 4-group AudioMixer;
licensed stems required before music ships.

## Standing rules

- Shared rules stay shared: new mechanics ship with golden vectors
  (web + C#) or they don't ship.
- One authored asset source, two emitters, validator-gated.
- Every stage ends: lint + suites + build + EditMode + PlayMode
  (live backend) green, report doc, local commit, no push without
  owner order.
