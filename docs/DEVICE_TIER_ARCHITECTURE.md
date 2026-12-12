# DeviceTier architecture

Experiment: both clients pick a graphics quality tier from real
hardware signals, with manual override and a sustained-performance
governor. Tier ids are shared (`LOW/MEDIUM/HIGH/ULTRA`); each engine
implements detection + application natively. No server involvement,
no protocol changes, no sim impact (render settings only).

## Shared contract

| | LOW | MEDIUM | HIGH | ULTRA |
|---|---|---|---|---|
| Web shadows | off | 1024 | 2048 | 2048 |
| Web DPR cap | 1 | 1.25 | 2 | 2.5 |
| Web grass | 0 | 300 | 700 | 1100 |
| Web FX pools | 35% | 65% | 100% | 100% |
| Web post (Bloom+Noise) | off | off | on | on |
| Web MSAA | off | off | on | on |
| Unity quality level | 1 (Low) | 2 (Medium) | 3 (High) | 5 (Ultra) |
| Audio (both) | full | full | full | full |

HIGH reproduces the previous shipping look. Audio is intentionally
unscaled (no honest quality lever; muting content per-tier would be a
gameplay change, not an optimization).

## Web (`game/deviceTier.ts`, `game/qualityProfiles.ts`)

- `PROFILES` + `TIER_ORDER` + external store (`subscribeQuality`,
  `getEffectiveProfile`) with localStorage persistence (`AUTO` default).
- `detectTier(caps)`: base 40 + texture size + deviceMemory + cores −
  4K viewport; short-circuits: software GL → LOW, 2010-era GPU → ≤LOW,
  iGPU → ≤HIGH, mobile GPU → ≤MEDIUM. Unknown hardware → MEDIUM.
- `TierMonitor`: 240-frame windows; <25fps sustained → step down
  (1 window); >55fps sustained → step up (3 windows, never above the
  detected ceiling); 30s cooldown; tab-gap samples ignored.
- Integration (`GameCanvas.tsx`, `Arena.tsx`, `CombatFX.tsx`):
  detection in Canvas `onCreated`; `QualityGovernor` feeds rAF deltas;
  shadows/DPR/post/grass-count apply live; MSAA applies on next mount
  (GL context limit, noted in UI); pooled FX remount via keyed group
  (in-flight one-shots ≤1.2s are view-only and safe to drop).
- UI: `components/QualitySettings.tsx` modal (Auto/Low/Med/High/Ultra
  + active profile readout), opened from the pause menu next to Audio/
  Control settings (`App.tsx`).

## Unity (`Assets/AetherGame/Device*.cs`, `QualityProfile.cs`)

- `DeviceCapabilities.Assess(...)`: same scoring as web (base 40,
  VRAM/RAM/cores, same caps), pure + injectable (EditMode-safe);
  `AssessLive()` feeds `SystemInfo`.
- `QualityProfile.For/Apply`: tier → built-in level (1/2/3/5) via
  `QualitySettings.SetQualityLevel`. No custom levels, no asset edits.
- `DeviceTierManager`: scene-file-free bootstrap
  (`RuntimeInitializeOnLoadMethod`), AUTO detect + PlayerPrefs
  persistence (`AetherQuality`, -1 = AUTO), same governor windows as
  web (240 frames, 25/55fps, 30s cooldown, ceiling = detected tier).
- UI: one selector row in the pre-connect `SliceUI` panel
  (Auto + 4 tiers + active readout). No HUD rebuild.

## What it does NOT do

- No benchmark run at startup (a 2s hitch for a number is worse UX
  than scored detection + live governor; method documented for
  user-side runs in `DEVICE_TIER_BENCHMARK.md`).
- No per-effect toggles, no resolution scaler, no dynamic DPR (kept
  for a follow-up if profiles prove insufficient).
- No backend sync of quality (deliberately local per client).
