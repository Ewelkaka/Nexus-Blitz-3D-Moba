# Built-in → URP Audit (READ-ONLY, no conversion performed)

## 1. Current state (verified in files)

- Render pipeline: Built-in. Proof: no `render-pipelines.*` package in
  `AetherRiftAssetWorkshop/Packages/manifest.json`; RFA
  `Default Render/Materials/*.mat` use the built-in Standard shader
  (`fileID: 45`, specular workflow:
  `_METALLICSPECGLOSSMAP _NORMALMAP _OCCLUSIONMAP _SPECGLOSSMAP`).
- Lighting: no Unity game scene exists, so no Unity lights, lightmaps,
  or reflection probes to migrate (RFA demo scenes carry their own
  `LightingData.asset` but are not game content).
- Post-processing: none in the Unity project (no postfx packages, no
  volume assets). (Browser-side Bloom/Noise in `GameCanvas.tsx` is a
  separate stack and stays.)
- Custom rendering code: none (only `SparkExporter/Editor/SparkExport.cs`
  + UnityGLTF 2.25.1, both pipeline-agnostic C#).
- Character rendering: skinned FBX + Standard materials; UnityGLTF
  supports Built-in and URP export (HDRP not maintained — avoid).
- Platforms: PC/Android/iOS all support URP in Unity 6.7.

## 2. Migration leverage (verified)

The RFA pack ships ready-made URP variants: `RFA/URP/Materials/*.mat`
(Lit shaders, `_SPECULAR_SETUP`), `RFA/URP/Models/`, `RFA/URP/Prefabs/`.
ValkyrieV2 migration = re-point export prefab at URP materials + new
URP asset + renderer feature parity check. No re-authoring of geometry.

## 3. Risks

- RFA URP materials were authored for older URP; reimport under 6.7 URP
  and diff lighting response before approval.
- Specular→metalness look shift on skin/hair (also affects GLB export).
- URP renderer features (if any get used) must stay mobile-safe.
- `com.unity.collab-proxy` reappeared in the manifest at 2.15.0 after
  the 2.1.0 removal (added by Hub/CLI automation, not by hand) — watch
  for 6.7 compile regressions on every Unity-side change.

## 4. Proposal (separate branch + test copy, NOT executed)

1. User-side: `git branch builtin-to-urp-audit` + copy the workshop to
   `AetherRiftAssetWorkshop-URP`.
2. Install URP package + create URP asset in the COPY only.
3. Repoint ONE export prefab to URP materials; export GLB; diff against
   the Built-in GLB (validator + headless visual).
4. Android smoke build before any iOS work.
5. Merge only after sign-off; active project stays Built-in until then.

Note: branch creation was not performed in this read-only audit (git is
also unreachable from the sandbox: dubious-ownership guard).
