// Unity Spark integration: validated-asset resolver (no auto-replace).
// A Spark model reaches the game only when ALL hold:
//   1. manifest entry exists with status 'validated',
//   2. the player opted in (localStorage 'aether.spark' === '1'),
//   3. the base hero is GLB-backed (same CharacterRig + graft contract).
// Otherwise the shipped model renders, unchanged.

export interface SparkManifestEntry {
  id: string;
  name: string;
  category: string;
  path: string;
  format: string;
  status: 'validated' | 'partial' | 'invalid' | 'unverified';
}

export interface SparkManifest {
  version: number;
  assets: SparkManifestEntry[];
}

const FLAG_KEY = 'aether.spark';
let cache: SparkManifest | Promise<SparkManifest | null> | null = null;

export function isSparkEnabled(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSparkEnabled(on: boolean): void {
  try {
    if (on) localStorage.setItem(FLAG_KEY, '1');
    else localStorage.removeItem(FLAG_KEY);
  } catch {
    /* ignore */
  }
}

export async function loadSparkManifest(): Promise<SparkManifest | null> {
  if (cache && !(cache instanceof Promise)) return cache;
  if (cache instanceof Promise) return cache;
  const job = (async (): Promise<SparkManifest | null> => {
    try {
      const res = await fetch('/assets/spark/manifest/manifest.json', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as SparkManifest;
      if (!data || !Array.isArray(data.assets)) return null;
      cache = data;
      return data;
    } catch {
      return null;
    }
  })();
  cache = job;
  const result = await job;
  if (result === null) cache = null; // allow retry later
  return result;
}

/** Validated character override for a hero id, or null (convention: `<heroId>-*`). */
export function sparkModelFor(heroId: string | undefined, manifest: SparkManifest | null): string | null {
  if (!heroId || !manifest) return null;
  const hit = manifest.assets.find(
    (a) => a.category === 'characters' && a.status === 'validated' && a.id.startsWith(`${heroId}-`)
  );
  return hit ? `/${hit.path}` : null;
}

// ---------------------------------------------------------------- D28.2 appearance pipeline
// Hero + Race = Character Appearance. Pure resolver over the appearances
// manifest (public/assets/spark/manifest/appearances.json): a validated
// (heroId, raceId) slot wins; anything else falls back to the hero's human
// appearance, then to no override (shipped fallback model). Race never
// changes heroId, abilities, stats or hitboxes — it only selects a GLB.

export type RaceId = 'human' | 'elf' | 'dwarf' | 'orc' | 'astral';
export const RACE_IDS: RaceId[] = ['human', 'elf', 'dwarf', 'orc', 'astral'];

export interface AppearanceEntry {
  appearanceId: string;
  heroId: string;
  raceId: string;
  status: 'validated' | 'partial' | 'planned' | 'invalid' | 'unverified';
  glb: string | null;
  rigId: string;
  animationSetId: string;
  materialSetId: string;
  requiredTextures: number;
  checksum: string | null;
}

export interface AppearanceManifest {
  schemaVersion: number;
  format: string;
  races: string[];
  appearances: AppearanceEntry[];
}

export function normalizeRace(raceId: string | null | undefined): RaceId {
  return raceId && (RACE_IDS as string[]).includes(raceId) ? (raceId as RaceId) : 'human';
}

export function resolveAppearance(
  heroId: string | undefined,
  raceId: string | null | undefined,
  manifest: AppearanceManifest | null,
): AppearanceEntry | null {
  if (!heroId || !manifest || !Array.isArray(manifest.appearances)) return null;
  const race = normalizeRace(raceId);
  const exact = manifest.appearances.find(
    (a) => a.heroId === heroId && a.raceId === race && a.status === 'validated' && a.glb,
  );
  if (exact) return exact;
  return (
    manifest.appearances.find(
      (a) => a.heroId === heroId && a.raceId === 'human' && a.status === 'validated' && a.glb,
    ) ?? null
  );
}

export function sparkModelForRace(
  heroId: string | undefined,
  raceId: string | null | undefined,
  appearances: AppearanceManifest | null,
  sparkManifest: SparkManifest | null,
): string | null {
  if (!isSparkEnabled()) return null;
  const app = resolveAppearance(heroId, raceId, appearances);
  if (app?.glb) return `/${app.glb}`;
  return sparkModelFor(heroId, sparkManifest);
}

let appearancesCache: AppearanceManifest | Promise<AppearanceManifest | null> | null = null;

export function loadAppearanceManifest(): Promise<AppearanceManifest | null> {
  if (appearancesCache && !(appearancesCache instanceof Promise)) return Promise.resolve(appearancesCache);
  if (appearancesCache instanceof Promise) return appearancesCache;
  const job = (async (): Promise<AppearanceManifest | null> => {
    try {
      const res = await fetch('/assets/spark/manifest/appearances.json', { cache: 'no-cache' });
      if (!res.ok) return null;
      const data = (await res.json()) as AppearanceManifest;
      if (!data || !Array.isArray(data.appearances)) return null;
      appearancesCache = data;
      return data;
    } catch {
      return null;
    }
  })();
  appearancesCache = job;
  return job.then((v) => { if (v === null) appearancesCache = null; return v; });
}
