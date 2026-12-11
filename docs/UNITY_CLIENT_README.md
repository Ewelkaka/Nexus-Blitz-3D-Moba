# AetherRiftClient ÔÇö Unity 6.7 slice client (Phase 2)

Native client for Aether Rift. Phase-2 vertical slice: connect to the
Node.js server (`npm run dev` in `pre-stitch`, port 3000), draft with a
second player, move / attack / cast, win or lose the match.

## Open

1. Unity Hub Ôæå Open Ôæå this folder (`AetherRiftClient`). Editor 6000.7.0f1.
2. First open resolves packages (needs network): Built-in modules +
   `com.unity.test-framework` (ships with the editor, see BuiltInPackages).
3. Open scene `Assets/Scenes/Slice.unity`, press Play.

## Play the slice (needs 2 players)

1. Start the backend: `npm run dev` in `pre-stitch`.
2. Play the Unity scene Ôæå Connect (IMGUI panel, top-left).
3. Join the shown lobby code from the BROWSER client as player 2.
4. Both pick heroes Ôæå Ready Ôæå match starts.
5. Controls: RMB attack-move, Q/W/E/R abilities, Shift dodge, S stop,
   wheel zoom. Local Valkyrie uses the real RFA model; other units are
   programmer-art primitives (documented placeholder, not final art).

## Parity tests

Unity Ôæå Window Ôæå General Ôæå Test Runner Ôæå EditMode Ôæå Run All.
`Assets/Tests/ContractParityTests.cs` executes the same golden vectors
as `pre-stitch/contracts/v1/vectors` (copied to `Assets/Tests/Vectors`).

## Layout

- `Assets/AetherNet/` ÔÇö protocol DTOs, Engine.IO/Socket.IO transport,
  `GameClient` state machine (connect/hello/identify/lobby/draft/match,
  snapshots, input, rejoin).
- `Assets/AetherGame/` ÔÇö entity views, `HeroView` (RFA + Playables),
  camera (follow + bounds + zoom), input, arena (borders, bases),
  IMGUI slice UI (HP/MP, QWER + cooldown sweep, score, minimap, feed),
  `NetRules` parity mirrors.

## Bone mounts (Unity-side, future equipment)

The RFA rig uses UE naming (`hand_r`, `lowerarm_r`, `upperarm_r`,
`calf_r`, `spine_03`, `head`, `_l` mirrors). The sword/axe is part of
the model (Weapon mesh + material). A shield model does NOT ship with
the pack ÔÇö browser grafts it procedurally; Unity has no shield mesh yet.

## Asset gaps (honest list)

Present: Valkyrie body + 19 clips, 5 PBR materials, 18 textures.
Missing: minion/tower/nexus/inhibitor/boss models (primitives used),
lane meshes, foliage, arena dressing (RFA demo OBJs are untextured
ProBuilder cubes ÔÇö deliberately not imported), uGUI art, audio.
- `Assets/Resources/Heroes/Valkyrie/` ÔÇö RFA model + clips + materials
  (Asset Store #184801, FREE, Standard EULA).
- `Assets/Scenes/Slice.unity` ÔÇö bootstrap scene (in build list).

## Not in the slice (later phases)

Final UI (uGUI), HUD bars, shop/inventory UI, audio, touch input,
player builds, URP. See `pre-stitch/docs/MIGRATION_ROADMAP.md`.
