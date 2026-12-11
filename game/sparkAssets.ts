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
