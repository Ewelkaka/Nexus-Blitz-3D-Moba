// Shared quality tiers + profiles (web side). Tier ids match Unity
// QualityTier exactly (LOW/MEDIUM/HIGH/ULTRA). The store is a tiny
// external store (useSyncExternalStore) so Canvas props, grass and FX
// pools react to changes without prop drilling.

export type QualityTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA';
export type QualitySelection = QualityTier | 'AUTO';

export interface QualityProfile {
  tier: QualityTier;
  /** 0 = shadows off, else shadow map size. */
  shadowMapSize: 0 | 1024 | 2048;
  /** Renderer pixel-ratio cap. */
  pixelRatioCap: number;
  /** MSAA on the GL context (applies on next mount). */
  antialias: boolean;
  /** Instanced grass tufts (Arena rebuilds on change). */
  grass: number;
  /** FX pool fraction 0..1 (FX subtree remounts on change). */
  fxDensity: number;
  /** EffectComposer Bloom+Noise. */
  postprocessing: boolean;
}

export const PROFILES: Record<QualityTier, QualityProfile> = {
  LOW:    { tier: 'LOW', shadowMapSize: 0, pixelRatioCap: 1, antialias: false, grass: 0, fxDensity: 0.35, postprocessing: false },
  MEDIUM: { tier: 'MEDIUM', shadowMapSize: 1024, pixelRatioCap: 1.25, antialias: false, grass: 300, fxDensity: 0.65, postprocessing: false },
  HIGH:   { tier: 'HIGH', shadowMapSize: 2048, pixelRatioCap: 2, antialias: true, grass: 700, fxDensity: 1, postprocessing: true },
  ULTRA:  { tier: 'ULTRA', shadowMapSize: 2048, pixelRatioCap: 2.5, antialias: true, grass: 1100, fxDensity: 1, postprocessing: true },
};

export const TIER_ORDER: QualityTier[] = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];

const STORAGE_KEY = 'aether-quality';

function loadSelection(): QualitySelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'AUTO' || raw === 'LOW' || raw === 'MEDIUM' || raw === 'HIGH' || raw === 'ULTRA') return raw;
  } catch { /* private mode: fall through to AUTO */ }
  return 'AUTO';
}

interface QualityState {
  selection: QualitySelection;
  /** Effective tier after auto-detection (selection unless AUTO). */
  effective: QualityTier;
}

let state: QualityState = { selection: 'AUTO', effective: 'HIGH' };
try {
  state = { selection: loadSelection(), effective: 'HIGH' };
} catch { /* SSR-safe default */ }

const listeners = new Set<() => void>();
function emit() {
  for (const l of listeners) l();
}

export function getQualityState(): QualityState {
  return state;
}

export function getEffectiveProfile(): QualityProfile {
  return PROFILES[state.effective];
}

export function subscribeQuality(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Manual selection (AUTO re-runs detection via setDetectedTier). */
export function setQualitySelection(sel: QualitySelection): void {
  state = { ...state, selection: sel };
  try {
    localStorage.setItem(STORAGE_KEY, sel);
  } catch { /* ignore */ }
  emit();
}

/** Detection/monitor result. Applies only when selection is AUTO. */
export function setDetectedTier(tier: QualityTier): void {
  if (state.selection !== 'AUTO') return;
  if (state.effective === tier) return;
  state = { ...state, effective: tier };
  emit();
}

/** Manual tier applies immediately (also used to preview AUTO result). */
export function applyManualTier(tier: QualityTier): void {
  state = { selection: tier, effective: tier };
  try {
    localStorage.setItem(STORAGE_KEY, tier);
  } catch { /* ignore */ }
  emit();
}

export function resetQuality(): void {
  state = { selection: 'AUTO', effective: state.effective };
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch { /* ignore */ }
  emit();
}

/** Pool cap for a FULL-size pool under the effective profile. */
export function scaledPoolCap(full: number): number {
  return Math.max(1, Math.round(full * getEffectiveProfile().fxDensity));
}
