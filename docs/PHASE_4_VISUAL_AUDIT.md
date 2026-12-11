# Phase 4 — Visual Audit (2026-12-11)

Scope: web client (`Aether-Rift-Backups/pre-stitch`) + Unity client
(`AetherRiftClient` @13bed4b). Every verdict below comes from inspected
code/assets or executed tests — never from filenames alone.

Scale: Gotowy / Częściowo / Placeholder / Brakujący / Do poprawy.

## 1. Web client (Three.js/R3F)

| Element | Verdict | Evidence |
|---|---|---|
| Arena ground | Gotowy | `Arena.tsx`: painted canvas PBR (albedo+normal+roughness), lane ribbons, base pads, boss pit |
| Grass/foliage | Gotowy | Instanced 700 tufts, 26 seeded bushes, braziers |
| Lighting/shadows | Gotowy | Hemi+ambient+dir 2048 shadowmap, nexus point lights (`GameCanvas.tsx`, `Arena.tsx`) |
| Towers/nexus/inhibitors | Częściowo | Procedural `StructureModels.tsx` — readable, stylized, not final art |
| Trees/rocks | Częściowo | Procedural, flat-shaded, cohesive |
| Champions | Gotowy | GLB + rig + grafts + 7-9 clips (`UnitModels.tsx`, `CharacterRig.tsx`) |
| ValkyrieV2 | Gotowy | Validated GLB, 7 clips, 10/10 grafts proven headless |
| Minions | Częściowo | Procedural `MinionModel`, no GLB |
| Boss | Częściowo | `boss.glb` shipped; jungle monsters procedural |
| Combat VFX | Gotowy | `CombatFX.tsx` (777 lines): sparks, rings, slash, cast, boss tells, level-up |
| Damage numbers | Gotowy | `DamageNumbers.tsx` |
| Camera | Gotowy | Follow/zoom/modes/clamps, first-frame snap |
| HUD | Gotowy | Full MOBA HUD, shop, scoreboard, pings (602-line `HUD.tsx` + panels) |
| Minimap | Gotowy | Live 2D map (`Minimap.tsx`) |
| Audio | Gotowy | Howler SFX + generative score + ambient (`SoundManager.ts`, `music.ts`) |
| Particles (GPU) | Do poprawy | Mesh-based FX only; no GPU particle system |
| Post-processing | Do poprawy | Bloom+Noise crashes headless SwiftShader (pre-existing lib issue) |

## 2. Unity client (6.7, Built-in)

| Element | Verdict | Evidence |
|---|---|---|
| Slice scene | Placeholder | Camera + light + empty runners (`Slice.unity`) |
| Valkyrie model/rig | Częściowo | RFA FBX + Generic + 19 takes import clean; render logic proven, pixels unverified (no GPU) |
| Valkyrie animations | Częściowo | 6 Playables states incl. Victory; transitions tested headless |
| Materials/textures | Gotowy (import) | 5 Standard mats, 18 TGAs linked; 13 dangling GUIDs are vendor-side dead refs |
| Equipment | Częściowo | Weapon mesh part of model; no shield mesh (web-only procedural) |
| Minions/towers/nexus/boss | Placeholder | Colored primitives (`EntityViews.cs`) |
| Arena | Placeholder | Ground plane, mid line, walls, base discs (`SliceArena.cs`) |
| Vegetation | Brakujący | — |
| Camera | Gotowy (logika) | Follow + zoom + bounds clamp, tested |
| HUD (IMGUI) | Częściowo | HP/MP, QWER + levels + sweep, score, feed; temp styling |
| Minimap | Częściowo | IMGUI dots, team colors |
| Ability VFX | Brakujący | — |
| Audio | Brakujący | — |
| uGUI | Brakujący | IMGUI in place until equivalents ship |

## 3. Evidence screenshots (prior verified runs, TEMP)

`vk-menu.png` (boot), `vk-menu3.png` (main menu), `vk-2p-match.png`
(live match arena + HUD). New in-match captures are blocked by the
SwiftShader wedge (see `PLATFORM_COMPATIBILITY.md` §3).
