# Platform Compatibility

## 1. Matrix (verified 2026-12-11)

| Platform | State | Evidence / notes |
|---|---|---|
| Browser (PC) | IMPLEMENTED | `npm run dev` :3000 (200), `vite build` green; WebGL2 via SwiftShader proven headless |
| Unity client (editor slice) | IMPLEMENTED (slice) | `AetherRiftClient/`: transport proven vs live server, C# compiles vs 6000.7 assemblies, bootstrap scene, **EditMode 11/11 + PlayMode 2/2 green in real Unity 6000.7 (NUnit)** |
| Unity PC build | PROPOSED | Scene in build list; no build modules installed yet, no build script |
| Unity Android | PROPOSED | No Android module, no keystore, no player settings |
| Unity iOS | PROPOSED | No iOS module; macOS/Xcode required (not on this machine) |
| Browser mobile/touch | PARTIAL | Layout responsive; touch controls not implemented |

Unity editor facts: 6000.7.0f1, zero build-support modules (proven
sufficient for asset export; player builds will need them),
`productName: AetherRiftAssetWorkshop`.

## 2. Per-platform requirements (PROPOSED)

- PC: Windows module (Mono for iteration, IL2CPP for release), 16:9/16:10
  handling, keyboard+mouse (port `controlSettings.ts` bindings).
- Android: module + SDK/NDK via Hub, ARM64, touch input scheme (new —
  design with browser touch together), perf budget (graft-heavy heroes).
- iOS: macOS builder + Xcode, signing, Metal validation, App Store rules.
- All Unity targets: Socket.IO client library for C# (transport parity
  with `NETWORK_CONTRACTS.md`), protocol v1 handshake.

## 3. Headless verification limits (proven 2026-12-11)

- `@react-three/postprocessing` EffectComposer throws at mount under
  SwiftShader (`setRenderer` reads `.alpha` of null) — library bug,
  pre-existing, unrelated to game code. Match 3D cannot render
  headless with postfx on.
- With postfx temporarily disabled, the match scene renders (arena,
  HUD, LIVE) but the software renderer wedges under full-scene load
  (shipped models and ValkyrieV2 alike). ValkyrieV2 alone renders
  correctly (7 calls, 59k tris, lit pixels verified).
- Consequence: in-match 3D visuals require a real GPU browser
  (user-side). Protocol, snapshots, input, interest and asset loading
  are all verified headless (see §8 report turns).

## 4. Performance risks

- 15.6 MB hero GLB ×N units: fine on PC, watch mobile memory/battery.
- Full-state snapshots scale with entity count on all clients.
- RFA specular-workflow materials convert approximately to
  metalness-roughness; verify skin/hair look per platform.
