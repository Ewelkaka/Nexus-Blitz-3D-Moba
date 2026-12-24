// D27.2 web loader for the Environment Generator v2 bundle
// (aether-environment/1 in public/environment/). Same source data as the
// Unity client (Assets/Resources/Env/*): manifest, heightmap, splat+moss,
// layer albedos, scatter. Rendering differs per engine by design; the data
// (geometry positions/heights) must not. Any load failure resolves to null
// and callers fall back to the pre-D27.2 procedural terrain/dressing.
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeGridSampler } from './Materials';

export interface EnvScatterItem {
  id: string; c: string; x: number; z: number; y: number; r: number; s: number; asset: string;
}

export interface EnvironmentData {
  manifest: any;
  sampleHeight: (x: number, z: number) => number;
  heightImage: HTMLImageElement;
  splatImage: HTMLImageElement;
  mossImage: HTMLImageElement;
  layerImages: Record<string, HTMLImageElement>;
  scatter: EnvScatterItem[] | null;
}

const BASE = 'environment';
let cache: Promise<EnvironmentData | null> | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${src}`));
    img.src = src;
  });
}

function decodeHeightGrid(img: HTMLImageElement, min: number, max: number): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const out = new Float32Array(canvas.width * canvas.height);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4] / 255;
  void min; void max;
  return out;
}

export function getEnvironmentData(): Promise<EnvironmentData | null> {
  if (!cache) {
    cache = (async () => {
      try {
        const res = await fetch(`${BASE}/environment.manifest.json`);
        if (!res.ok) return null;
        const manifest = await res.json();
        if (manifest?.format !== 'aether-environment' || manifest?.formatVersion !== 1) return null;
        const layers: Record<string, HTMLImageElement> = {};
        const [heightImage, splatImage, mossImage] = await Promise.all([
          loadImage(`${BASE}/heightmap.png`),
          loadImage(`${BASE}/splat.png`),
          loadImage(`${BASE}/splat-moss.png`),
        ]);
        for (const lt of manifest.layerTextures || []) {
          layers[lt.name] = await loadImage(`${BASE}/${lt.path}`);
        }
        let scatter: EnvScatterItem[] | null = null;
        try {
          const sres = await fetch(`${BASE}/scatter.json`);
          if (sres.ok) {
            const sj = await sres.json();
            scatter = sj?.items ?? null;
          }
        } catch { /* scatter optional: terrain still integrates */ }
        const enc = manifest.heightmap.encoding;
        const grid = decodeHeightGrid(heightImage, enc.min, enc.max);
        const sampleHeight = makeGridSampler(
          grid,
          manifest.heightmap.width,
          manifest.heightmap.height,
          enc.min,
          enc.max,
          manifest.world.width,
          manifest.world.height,
        );
        return { manifest, sampleHeight, heightImage, splatImage, mossImage, layerImages: layers, scatter };
      } catch (e) {
        console.warn('[environment] bundle load failed, procedural fallback:', e);
        cache = null; // do not cache failures: next mount retries
        return null;
      }
    })();
  }
  return cache;
}

export function useEnvironmentData(): EnvironmentData | null {
  const [data, setData] = useState<EnvironmentData | null>(null);
  useEffect(() => {
    let live = true;
    getEnvironmentData().then((v) => { if (live) setData(v); });
    return () => { live = false; };
  }, []);
  return data;
}

export interface EnvTextures {
  splat: THREE.Texture;
  moss: THREE.Texture;
  layers: Record<string, THREE.Texture>;
}

export function makeEnvTextures(env: EnvironmentData): EnvTextures {
  const dataTex = (img: HTMLImageElement) => {
    const t = new THREE.Texture(img);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.NoColorSpace; // weights are data, not color
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const layers: Record<string, THREE.Texture> = {};
  for (const [name, img] of Object.entries(env.layerImages)) {
    const t = new THREE.Texture(img);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    layers[name] = t;
  }
  return { splat: dataTex(env.splatImage), moss: dataTex(env.mossImage), layers };
}

// Terrain-normal alignment quaternion from a height sampler (finite diff,
// same step as Unity's EnvironmentData.SampleNormal).
export function envNormalQuat(
  sampleHeight: (x: number, z: number) => number,
  x: number,
  z: number,
  yaw: number,
): THREE.Quaternion {
  const e = 14;
  const dx = sampleHeight(x + e, z) - sampleHeight(x - e, z);
  const dz = sampleHeight(x, z + e) - sampleHeight(x, z - e);
  const n = new THREE.Vector3(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  const align = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  return align.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
}

// ---------------------------------------------------------------- D27.3 scatter assets
// Imperative GLB loader with a module-level cache (same pattern as the
// environment bundle: load once, share across components, retry on error).
const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, Promise<any>>();

export function loadScatterGltf(id: string): Promise<any> {
  if (!gltfCache.has(id)) {
    gltfCache.set(id, gltfLoader.loadAsync(`assets/spark/imported/${id}.glb`).catch((e) => {
      console.warn(`[environment] scatter asset failed to load: ${id}`, e);
      gltfCache.delete(id); // do not cache failures
      throw e;
    }));
  }
  return gltfCache.get(id)!;
}

// ---------------------------------------------------------------- D27.4 model materials
// Family materials (bark/leaf/stone/moss) with generator-painted albedo,
// normal and roughness maps, shared across every instanced dressing part.
const texLoader = new THREE.TextureLoader();
const matTexCache = new Map<string, THREE.Texture>();
const familyMatCache = new Map<string, THREE.Material>();

export function modelFamilyMaterial(name: string | undefined): THREE.Material | null {
  if (!name) return null;
  const fam = name.startsWith('bark') ? 'bark'
    : name.startsWith('leaf') ? 'leaf'
    : name.startsWith('stone') ? 'stone'
    : name.startsWith('moss') ? 'moss' : null;
  if (!fam) return null;
  if (familyMatCache.has(fam)) return familyMatCache.get(fam)!;
  const tex = (kind: 'albedo' | 'normal' | 'rough') => {
    const key = `${fam}-${kind}`;
    if (!matTexCache.has(key)) {
      const t = texLoader.load(`environment/textures/mat-${key}.png`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      matTexCache.set(key, t);
    }
    return matTexCache.get(key)!;
  };
  const m = new THREE.MeshStandardMaterial({
    map: tex('albedo'),
    normalMap: tex('normal'),
    roughnessMap: tex('rough'),
    roughness: 1,
    metalness: 0,
  });
  familyMatCache.set(fam, m);
  return m;
}