// Environment Generator V2 (D27.1) — extends dressing-gen.mjs, never replaces it.
// Emits, from the SAME builders + sim lane data as the shipped clients:
//   models/*.obj|mtl|glb   the 11 shared models WITH UVs (dressing-gen opts.uv)
//   heightmap.png          analytic height field (seeded, lane-flattened)
//   splat.png / splat-moss.png  5-layer terrain weights (RGBA + moss gray)
//   scatter.json           deterministic procedural placement (both clients)
//   environment.manifest.json  versioned shared format (aether-environment/1)
// Usage: node tools/spark/environment-gen.mjs [--out=out/environment-v2]
//        (--out is resolved relative to tools/spark/, like dressing-gen.)
// Conventions: world 3000x2000, x east, z south in data files (image row 0 =
// max z, matching ground-bake/Unity bake UVs). No timestamps in outputs:
// same seed => byte-identical files (sha256 pinned in the manifest).

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import {
  buildAllModels, buildEnvironmentAssets, flattenPart, assignUvs, emitObj, emitMtl, emitGlb, mulberry32,
} from './dressing-gen.mjs';
import { LANES, MAP_W, MAP_H } from './ground-bake.mjs';

export const ENV_FORMAT = 'aether-environment';
export const ENV_FORMAT_VERSION = 1;
export const ENV_SEED = 2701;
export const HEIGHT_GRID = { width: 768, height: 512, min: -4, max: 4 };
export const SPLAT_LAYERS = ['grass', 'dirt', 'rock', 'sand', 'moss'];
export const CAMPS = [
  { x: 800, y: 400 }, { x: 2200, y: 400 }, { x: 1500, y: 300 },
  { x: 800, y: 1600 }, { x: 2200, y: 1600 }, { x: 1500, y: 1700 },
  { x: 1500, y: 1000 },
];
export const BASES = [{ x: 200, y: 1000 }, { x: 2800, y: 1000 }];
export const PIT = { x: 1500, y: 1000, rInner: 150, rOuter: 172 };

// ---------------------------------------------------------------- helpers

export function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distToLane(x, z) {
  let best = Infinity;
  for (const lane of Object.values(LANES)) {
    for (let i = 0; i + 1 < lane.length; i++) {
      const d = distToSeg(x, z, lane[i].x, lane[i].y, lane[i + 1].x, lane[i + 1].y);
      if (d < best) best = d;
    }
  }
  return best;
}

export function riverCenterX(z) {
  return MAP_W / 2 + Math.sin((z / MAP_H) * Math.PI * 1.6) * 120;
}
export function distToRiver(x, z) {
  return Math.abs(x - riverCenterX(z));
}

// Deterministic value noise (hash lattice + smooth interpolation).
function hash2(ix, iy) {
  const h = Math.sin(ix * 127.1 + iy * 311.7 + ENV_SEED * 0.017) * 43758.5453;
  return h - Math.floor(h);
}
function valueNoise(x, z, scale) {
  const gx = x / scale; const gz = z / scale;
  const ix = Math.floor(gx); const iz = Math.floor(gz);
  const tx = smoothstep(0, 1, gx - ix); const tz = smoothstep(0, 1, gz - iz);
  const a = hash2(ix, iz); const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1); const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
export function fbm(x, z) {
  return (
    valueNoise(x, z, 150) * 0.55 +
    valueNoise(x, z, 430) * 0.3 +
    valueNoise(x, z, 1200) * 0.15
  );
}

// ---------------------------------------------------------------- height

// Analytic height field. Base relief ports the web client's terrainHeight
// (Arena.tsx) so both clients can share one relief; lane/pad/pit/river
// masks flatten or carve gameplay areas. Visual only — sim stays 2D.
export function sampleHeight(x, z) {
  const ridge = Math.sin(x * 0.0041 + Math.sin(z * 0.0022) * 1.7)
    + Math.sin(z * 0.0093 + x * 0.0014) * 0.45;
  const basin = Math.cos((x - MAP_W * 0.5) * 0.0024)
    * Math.sin((z - MAP_H * 0.5) * 0.0031);
  const edge = Math.min(1, Math.min(x, MAP_W - x, z, MAP_H - z) / 260);
  let h = (ridge * 1.35 + basin * 1.1) * Math.max(0.35, edge);

  const laneD = distToLane(x, z);
  const jungleMask = smoothstep(170, 420, laneD);
  h += (fbm(x + 900, z + 300) - 0.5) * 2.4 * jungleMask * Math.max(0.35, edge);

  // Flatten gameplay surfaces (smooth transitions, no cliffs at lane edges).
  const padD = Math.min(...BASES.map((b) => Math.hypot(x - b.x, z - b.y)));
  const pitD = Math.hypot(x - PIT.x, z - PIT.y);
  const flat = smoothstep(70, 175, laneD)
    * smoothstep(185, 290, padD)
    * smoothstep(170, 265, pitD);
  h *= flat;

  // River channel carve (visual strip near x=1500, matches web stream path).
  const riverD = distToRiver(x, z);
  const riverK = smoothstep(30, 90, riverD);
  h = -1.15 * (1 - riverK) * flat + h * riverK + h * (1 - riverK) * 0.15;

  return Math.min(HEIGHT_GRID.max, Math.max(HEIGHT_GRID.min, h));
}

export function heightGradient(x, z) {
  const e = 12;
  const dx = (sampleHeight(x + e, z) - sampleHeight(x - e, z)) / (2 * e);
  const dz = (sampleHeight(x, z + e) - sampleHeight(x, z - e)) / (2 * e);
  return Math.hypot(dx, dz);
}

// ---------------------------------------------------------------- splat

// Weights [grass, dirt, rock, sand, moss], normalized to sum 1.
export function splatWeights(x, z, slope) {
  const laneD = distToLane(x, z);
  const riverD = distToRiver(x, z);
  const padD = Math.min(...BASES.map((b) => Math.hypot(x - b.x, z - b.y)));
  const pitD = Math.hypot(x - PIT.x, z - PIT.y);
  const jungle = smoothstep(150, 420, laneD);

  let grass = 0.35 + 0.65 * fbm(x, z);
  let dirt = 1.7 * smoothstep(95, 52, laneD) + 1.1 * smoothstep(205, 150, padD);
  let rock = 1.9 * smoothstep(0.16, 0.5, slope)
    + 0.9 * smoothstep(0.6, 0.82, fbm(x + 5000, z + 5000)) * jungle
    + 0.7 * smoothstep(60, 0, Math.abs(pitD - 162));
  let sand = 1.9 * smoothstep(72, 26, riverD) + 0.45 * smoothstep(125, 68, riverD);
  let moss = 1.15 * jungle * smoothstep(0.52, 0.8, fbm(x + 9100, z + 9100))
    * (1 - 0.4 * smoothstep(0.16, 0.5, slope));

  grass *= 1 - 0.55 * smoothstep(60, 20, riverD);
  const sum = grass + dirt + rock + sand + moss;
  if (!(sum > 0)) return [1, 0, 0, 0, 0];
  return [grass / sum, dirt / sum, rock / sum, sand / sum, moss / sum];
}

// ---------------------------------------------------------------- PNG

function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  // CRC32
  let crc = 0xffffffff;
  const table = pngChunk._t || (pngChunk._t = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })());
  for (const b of Buffer.concat([Buffer.from(type, 'ascii'), data])) {
    crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  }
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}

function encodePng(w, h, colorType, px, channels) {
  const raw = Buffer.alloc(h * (1 + w * channels));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * channels)] = 0; // filter: none (validator-friendly)
    px.copy(raw, y * (1 + w * channels) + 1, y * w * channels, (y + 1) * w * channels);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = colorType;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
export const encodePngRGBA = (w, h, rgba) => encodePng(w, h, 6, rgba, 4);
export const encodePngRGB = (w, h, rgb) => encodePng(w, h, 2, rgb, 3);

// ---------------------------------------------------------------- scatter

export const SCATTER_CATEGORIES = {
  tree:   { target: 112, asset: 'env-tree',   variants: ['env-tree-broadleaf-a', 'env-tree-broadleaf-b', 'env-tree-conifer', 'env-tree-aether'], minDist: 95, laneClear: 135, slopeMax: 0.5,  scale: [0.8, 1.35] },
  rock:   { target: 70,  asset: 'env-rock',   variants: ['env-rock-formation', 'env-rock-mossy'], minDist: 70, laneClear: 130, slopeMax: 1.2,  scale: [0.55, 1.6] },
  bush:   { target: 140, asset: null, card: 'bush-card',   variants: ['env-bush-a', 'env-bush-b'], minDist: 45, laneClear: 115, slopeMax: 0.6,  scale: [0.7, 1.4] },
  grass:  { target: 900, asset: null, card: 'grass-tuft-card', variants: ['env-grass-tuft'], minDist: 12, laneClear: 95,  slopeMax: 0.7,  scale: [0.8, 1.3] },
  flower: { target: 120, asset: null, card: 'flower-card', variants: ['env-flower-a', 'env-flower-b'], minDist: 35, laneClear: 110, slopeMax: 0.45, scale: [0.8, 1.2] },
  fern:   { target: 90,  asset: null, card: 'fern-card',   variants: ['env-fern'], minDist: 40, laneClear: 115, slopeMax: 0.55, scale: [0.8, 1.3] },
  root:   { target: 0,   asset: null, card: 'root-card',   variants: ['env-roots'], minDist: 0,  laneClear: 0,   slopeMax: 99,  scale: [0.7, 1.2] },
};

// Deterministic variant choice: same position => same asset on every run
// and in both clients (positions themselves are never changed).
function pickVariant(cfg, x, z) {
  const list = cfg.variants;
  if (!list || list.length === 0) return cfg.asset || cfg.card;
  const h = hash2(Math.floor(x * 7.31), Math.floor(z * 3.17));
  return list[Math.min(list.length - 1, Math.floor(h * list.length))];
}

const round3 = (v) => Math.round(v * 1000) / 1000;

export function generateScatter(seed = ENV_SEED) {
  const rnd = mulberry32(seed);
  const items = [];
  const placed = []; // {x,z} all items for root anchoring (trees only below)
  const trees = [];

  const clearOfGameplay = (x, z, laneClear) => {
    if (x < 130 || x > MAP_W - 130 || z < 130 || z > MAP_H - 130) return false;
    if (distToLane(x, z) < laneClear) return false;
    for (const b of BASES) if (Math.hypot(x - b.x, z - b.y) < 235) return false;
    if (Math.hypot(x - PIT.x, z - PIT.y) < 255) return false;
    for (const c of CAMPS) if (Math.hypot(x - c.x, z - c.y) < 115) return false;
    if (Math.abs(x - 1500) < 100) return false; // river strip (approx center)
    return true;
  };

  for (const [cat, cfg] of Object.entries(SCATTER_CATEGORIES)) {
    if (cfg.target <= 0) continue;
    const mine = [];
    const cell = Math.max(8, cfg.minDist);
    const grid = new Map();
    const key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    const tooClose = (x, z) => {
      for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
        const bucket = grid.get(`${Math.floor(x / cell) + gx},${Math.floor(z / cell) + gz}`);
        if (!bucket) continue;
        for (const p of bucket) if (Math.hypot(p.x - x, p.z - z) < cfg.minDist) return true;
      }
      return false;
    };
    let attempts = 0;
    while (mine.length < cfg.target && attempts < cfg.target * 220) {
      attempts++;
      const x = 130 + rnd() * (MAP_W - 260);
      const z = 130 + rnd() * (MAP_H - 260);
      if (!clearOfGameplay(x, z, cfg.laneClear)) continue;
      if (tooClose(x, z)) continue;
      if (heightGradient(x, z) > cfg.slopeMax) continue;
      const item = {
        id: `${cat}-${String(mine.length).padStart(3, '0')}`,
        c: cat,
        x: round3(x), z: round3(z), y: round3(sampleHeight(x, z)),
        r: round3(rnd() * Math.PI * 2),
        s: round3(cfg.scale[0] + rnd() * (cfg.scale[1] - cfg.scale[0])),
        asset: pickVariant(cfg, x, z),
      };
      mine.push(item); items.push(item);
      const k = key(x, z);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push({ x, z });
      if (cat === 'tree') trees.push(item);
    }
    placed.push(...mine);
  }

  // Roots anchor to accepted trees (deterministic ring offset).
  let rootIdx = 0;
  for (const t of trees) {
    if (rnd() < 0.25) continue;
    const ang = rnd() * Math.PI * 2;
    const dist = 16 + rnd() * 16;
    const x = t.x + Math.cos(ang) * dist;
    const z = t.z + Math.sin(ang) * dist;
    if (x < 60 || x > MAP_W - 60 || z < 60 || z > MAP_H - 60) continue;
    items.push({
      id: `root-${String(rootIdx++).padStart(3, '0')}`,
      c: 'root', x: round3(x), z: round3(z), y: round3(sampleHeight(x, z)),
      r: round3(rnd() * Math.PI * 2), s: round3(0.7 + rnd() * 0.5), asset: 'env-roots',
    });
  }

  return {
    format: `${ENV_FORMAT}/scatter`,
    formatVersion: ENV_FORMAT_VERSION,
    seed,
    world: { width: MAP_W, height: MAP_H },
    categories: Object.fromEntries(Object.entries(SCATTER_CATEGORIES).map(([k, v]) => [k, {
      target: v.target, asset: v.asset, card: v.card || null, variants: v.variants || null,
      minDist: v.minDist, laneClear: v.laneClear, slopeMax: v.slopeMax, scale: v.scale,
      placed: items.filter((i) => i.c === k).length,
    }])),
    exclusions: {
      lanes: LANES,
      bases: BASES,
      pit: PIT,
      camps: CAMPS,
      margin: 130,
    },
    items,
  };
}

// ---------------------------------------------------------------- layer textures (D27.2)
// Five tileable 256x256 albedo tiles, one per splat layer. Painted with
// wrap-around value noise in texture space (lattice indices modulo the
// octave frequency), so edges tile seamlessly in both engines. Deterministic
// (hash-based; no RNG sequence). sRGB albedo — normal/roughness maps are a
// later art step; D27.2 blends these albedos by the splat weights only.

function hashCell(ix, iy, salt) {
  const h = Math.sin(ix * 127.1 + iy * 311.7 + salt * 74.7 + ENV_SEED * 0.013) * 43758.5453;
  return h - Math.floor(h);
}

function tileNoise(u, v, freq, salt) {
  const gx = u * freq; const gz = v * freq;
  const ix = Math.floor(gx); const iz = Math.floor(gz);
  const tx = smoothstep(0, 1, gx - ix); const tz = smoothstep(0, 1, gz - iz);
  const wrap = (k) => ((k % freq) + freq) % freq;
  const a = hashCell(wrap(ix), wrap(iz), salt);
  const b = hashCell(wrap(ix + 1), wrap(iz), salt);
  const c = hashCell(wrap(ix), wrap(iz + 1), salt);
  const d = hashCell(wrap(ix + 1), wrap(iz + 1), salt);
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

function tileFbm(u, v, baseFreq, salt) {
  return tileNoise(u, v, baseFreq, salt) * 0.55
    + tileNoise(u, v, baseFreq * 2, salt + 1) * 0.3
    + tileNoise(u, v, baseFreq * 4, salt + 2) * 0.15;
}

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const LAYER_TEXTURE_SIZE = 256;
export const LAYER_TEXTURES = ['grass', 'dirt', 'rock', 'sand', 'moss'];

export function buildLayerTexture(name) {
  const S = LAYER_TEXTURE_SIZE;
  const px = Buffer.alloc(S * S * 3);
  const put = (x, y, rgb) => {
    const i = (y * S + x) * 3;
    px[i] = Math.max(0, Math.min(255, Math.round(rgb[0])));
    px[i + 1] = Math.max(0, Math.min(255, Math.round(rgb[1])));
    px[i + 2] = Math.max(0, Math.min(255, Math.round(rgb[2])));
  };
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const rnd = hashCell(x, y, 77);
      let rgb;
      if (name === 'grass') {
        const n = tileFbm(u, v, 6, 11);
        rgb = mix3([52, 84, 42], [96, 132, 62], n);
        if (rnd > 0.93) rgb = mix3(rgb, [150, 190, 100], 0.6); // blade glints
        else if (rnd < 0.05) rgb = mix3(rgb, [34, 60, 30], 0.6);
      } else if (name === 'dirt') {
        const n = tileFbm(u, v, 8, 23);
        rgb = mix3([96, 72, 48], [138, 108, 74], n);
        if (rnd > 0.95) rgb = mix3(rgb, [168, 150, 128], 0.7); // pebbles
        else if (rnd < 0.06) rgb = mix3(rgb, [70, 52, 36], 0.7);
      } else if (name === 'rock') {
        const cellShade = hashCell(Math.floor(u * 8), Math.floor(v * 8), 31);
        const n = tileFbm(u, v, 10, 37);
        rgb = mix3([88, 92, 102], [128, 132, 142], 0.35 * cellShade + 0.65 * n);
        const crack = tileNoise(u, v, 5, 41);
        if (Math.abs(crack - 0.5) < 0.045) rgb = mix3(rgb, [52, 54, 62], 0.65);
        if (rnd > 0.96) rgb = mix3(rgb, [170, 174, 184], 0.5);
      } else if (name === 'sand') {
        const n = tileFbm(u, v, 14, 53);
        rgb = mix3([178, 158, 110], [216, 196, 146], n);
        if (rnd > 0.94) rgb = mix3(rgb, [146, 128, 92], 0.6);
      } else if (name === 'moss') {
        const n = tileFbm(u, v, 7, 67);
        rgb = mix3([76, 82, 52], [54, 96, 58], smoothstep(0.38, 0.68, n));
        if (rnd > 0.95) rgb = mix3(rgb, [120, 170, 110], 0.55);
      } else {
        throw new Error(`unknown layer texture ${name}`);
      }
      put(x, y, rgb);
    }
  }
  return encodePngRGB(S, S, px);
}

// ---------------------------------------------------------------- model material textures (D27.4)
// Four tileable material families shared by the dressing models:
// albedo + tangent-space normal (from a height field) + roughness.
// Same files feed Unity (Standard) and three.js (MeshStandardMaterial);
// family matching is by material-name prefix (bark*, leaf*, stone*, moss*).

export const MODEL_MATERIAL_FAMILIES = ['bark', 'leaf', 'stone', 'moss'];
const MAT_TEX_SIZE = 256;

function paintMaterialPixels(family) {
  const S = MAT_TEX_SIZE;
  const albedo = Buffer.alloc(S * S * 3);
  const height = new Float32Array(S * S);
  const rough = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const i = y * S + x;
      let rgb; let hgt; let rgh;
      if (family === 'bark') {
        const grain = tileNoise(u * 1.0, v * 1.0, 6, 11) * 0.5 + tileNoise(u, v, 18, 12) * 0.5;
        const streak = tileNoise(u * 1.0, v * 0.25, 10, 13); // stretched vertically
        rgb = mix3([58, 42, 30], [104, 78, 52], grain * 0.7 + streak * 0.3);
        hgt = 0.35 + 0.65 * (grain * 0.6 + streak * 0.4);
        rgh = 0.82 + 0.12 * grain;
      } else if (family === 'leaf') {
        const n = tileFbm(u, v, 7, 21);
        const vein = Math.abs(tileNoise(u, v, 9, 22) - 0.5);
        const veinK = 1 - smoothstep(0.0, 0.06, vein);
        rgb = mix3([36, 74, 44], [74, 118, 66], n);
        rgb = mix3(rgb, [110, 150, 96], veinK * 0.5);
        hgt = 0.4 + 0.4 * n + 0.2 * veinK;
        rgh = 0.66 + 0.14 * n;
      } else if (family === 'stone') {
        const n = tileFbm(u, v, 9, 31);
        const crack = Math.abs(tileNoise(u, v, 5, 32) - 0.5);
        const crackK = 1 - smoothstep(0.0, 0.05, crack);
        rgb = mix3([86, 91, 102], [128, 133, 143], n);
        rgb = mix3(rgb, [48, 50, 58], crackK * 0.8);
        hgt = 0.45 + 0.35 * n - 0.3 * crackK;
        rgh = 0.8 + 0.1 * n;
      } else {
        const n = tileFbm(u, v, 8, 41);
        rgb = mix3([40, 62, 36], [62, 96, 54], n);
        hgt = 0.35 + 0.65 * n;
        rgh = 0.9 + 0.08 * n;
      }
      albedo[i * 3] = Math.max(0, Math.min(255, Math.round(rgb[0])));
      albedo[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(rgb[1])));
      albedo[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(rgb[2])));
      height[i] = hgt;
      const r255 = Math.round(rgh * 255);
      rough[i * 3] = rough[i * 3 + 1] = rough[i * 3 + 2] = r255;
    }
  }
  return { albedo, height, rough };
}

function normalFromHeight(heights) {
  const S = MAT_TEX_SIZE;
  const out = Buffer.alloc(S * S * 3);
  const at = (x, y) => heights[((y + S) % S) * S + ((x + S) % S)];
  const strength = 2.4;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1) || 1;
      const i = (y * S + x) * 3;
      out[i] = Math.round((dx / len * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((dy / len * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

export function buildModelMaterialTextures() {
  const out = {};
  for (const family of MODEL_MATERIAL_FAMILIES) {
    const { albedo, height, rough } = paintMaterialPixels(family);
    out[`mat-${family}-albedo.png`] = encodePngRGB(MAT_TEX_SIZE, MAT_TEX_SIZE, albedo);
    out[`mat-${family}-normal.png`] = encodePngRGB(MAT_TEX_SIZE, MAT_TEX_SIZE, normalFromHeight(height));
    out[`mat-${family}-rough.png`] = encodePngRGB(MAT_TEX_SIZE, MAT_TEX_SIZE, rough);
  }
  return out;
}

// ---------------------------------------------------------------- build

function uvStatsForModel(model) {
  let tris = 0; let verts = 0; let degenerate = 0;
  let minU = Infinity; let maxU = -Infinity; let minV = Infinity; let maxV = -Infinity;
  for (const part of model.parts) {
    const flat = flattenPart(part);
    const uvs = assignUvs(flat);
    verts += flat.positions.length;
    tris += flat.tris.length;
    for (const [u, v] of uvs) {
      if (!Number.isFinite(u) || !Number.isFinite(v)) degenerate += 0; // counted below per-tri
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    for (const [a, b, c] of flat.tris) {
      const [u1, v1] = uvs[a]; const [u2, v2] = uvs[b]; const [u3, v3] = uvs[c];
      const area2 = Math.abs((u2 - u1) * (v3 - v1) - (u3 - u1) * (v2 - v1));
      if (!(area2 > 1e-12)) degenerate++;
    }
  }
  return {
    tris, verts, degenerateUvTris: degenerate,
    uvRange: { minU: round3(minU), maxU: round3(maxU), minV: round3(minV), maxV: round3(maxV) },
  };
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

export function buildEnvironment(outDir) {
  mkdirSync(join(outDir, 'models'), { recursive: true });
  const files = {}; // relPath -> {bytes, sha256}
  const register = (rel, buf) => {
    writeFileSync(join(outDir, rel), buf);
    files[rel] = { bytes: buf.length, sha256: sha256(buf) };
  };

  // Models (v2: same geometry/materials as classic, plus UVs).
  // Models: the 11 classic shared models plus the D27.3 dressing variants
  // (same emitters, same UV path, ids stable for the scatter manifest).
  const models = { ...buildAllModels(), ...buildEnvironmentAssets() };
  const modelInfos = [];
  for (const [id, model] of Object.entries(models)) {
    const obj = Buffer.from(emitObj(model, `${id}.mtl`, { uv: true }), 'utf8');
    const mtl = Buffer.from(emitMtl(model), 'utf8');
    const glb = Buffer.from(emitGlb(model, id, { uv: true }));
    register(`models/${id}.obj`, obj);
    register(`models/${id}.mtl`, mtl);
    register(`models/${id}.glb`, glb);
    const st = uvStatsForModel(model);
    modelInfos.push({
      id,
      obj: `models/${id}.obj`, mtl: `models/${id}.mtl`, glb: `models/${id}.glb`,
      tris: st.tris, verts: st.verts, degenerateUvTris: st.degenerateUvTris, uvRange: st.uvRange,
      uv: { present: true, method: 'per-triangle dominant-plane box projection (part bounds)', range: '[0,1]^2', glbVFlip: true },
      materials: model.materials.map((m) => ({ name: m.name, color: m.color, roughness: m.rough })),
      lod: { lod0Tris: st.tris, suggestedSplitWorldUnits: 1400, instancing: 'static-or-entity' },
    });
  }

  // Height + splat grids.
  const { width: GW, height: GH } = HEIGHT_GRID;
  const heights = new Float32Array(GW * GH);
  let hMin = Infinity; let hMax = -Infinity; let hSum = 0;
  for (let py = 0; py < GH; py++) {
    const wz = (1 - (py + 0.5) / GH) * MAP_H;
    for (let px = 0; px < GW; px++) {
      const wx = ((px + 0.5) / GW) * MAP_W;
      const h = sampleHeight(wx, wz);
      heights[py * GW + px] = h;
      if (h < hMin) hMin = h; if (h > hMax) hMax = h; hSum += h;
    }
  }
  const heightPx = Buffer.alloc(GW * GH * 3);
  const splatPx = Buffer.alloc(GW * GH * 4);
  const mossPx = Buffer.alloc(GW * GH * 3);
  const stepX = MAP_W / GW; const stepZ = MAP_H / GH;
  for (let py = 0; py < GH; py++) {
    const wz = (1 - (py + 0.5) / GH) * MAP_H;
    for (let px = 0; px < GW; px++) {
      const wx = ((px + 0.5) / GW) * MAP_W;
      const i = py * GW + px;
      const enc = Math.round(((heights[i] - HEIGHT_GRID.min) / (HEIGHT_GRID.max - HEIGHT_GRID.min)) * 255);
      heightPx[i * 3] = heightPx[i * 3 + 1] = heightPx[i * 3 + 2] = enc;
      const hx = heights[i] - heights[py * GW + Math.max(0, px - 1)];
      const hz = heights[i] - heights[Math.max(0, py - 1) * GW + px];
      const slope = Math.hypot(hx / stepX, hz / stepZ);
      const w = splatWeights(wx, wz, slope);
      splatPx[i * 4] = Math.round(w[0] * 255);
      splatPx[i * 4 + 1] = Math.round(w[1] * 255);
      splatPx[i * 4 + 2] = Math.round(w[2] * 255);
      splatPx[i * 4 + 3] = Math.round(w[3] * 255);
      const moss = Math.round(w[4] * 255);
      mossPx[i * 3] = mossPx[i * 3 + 1] = mossPx[i * 3 + 2] = moss;
    }
  }
  register('heightmap.png', encodePngRGB(GW, GH, heightPx));
  register('splat.png', encodePngRGBA(GW, GH, splatPx));
  register('splat-moss.png', encodePngRGB(GW, GH, mossPx));
  mkdirSync(join(outDir, 'textures'), { recursive: true });
  const layerTextureInfos = [];
  for (const name of LAYER_TEXTURES) {
    const rel = `textures/layer-${name}.png`;
    register(rel, buildLayerTexture(name));
    layerTextureInfos.push({ name, path: rel, width: LAYER_TEXTURE_SIZE, height: LAYER_TEXTURE_SIZE, colorSpace: 'sRGB albedo, tileable' });
  }
  const materialTextureInfos = [];
  const matTex = buildModelMaterialTextures();
  for (const family of MODEL_MATERIAL_FAMILIES) {
    const entry = { family };
    for (const kind of ['albedo', 'normal', 'rough']) {
      const file = `mat-${family}-${kind}.png`;
      const rel = `textures/${file}`;
      register(rel, matTex[file]);
      entry[kind] = rel;
    }
    materialTextureInfos.push(entry);
  }

  // Scatter.
  const scatter = generateScatter(ENV_SEED);
  register('scatter.json', Buffer.from(`${JSON.stringify(scatter, null, 2)}\n`, 'utf8'));

  const manifest = {
    format: ENV_FORMAT,
    formatVersion: ENV_FORMAT_VERSION,
    seed: ENV_SEED,
    generatedBy: 'tools/spark/environment-gen.mjs (extends dressing-gen.mjs)',
    world: {
      width: MAP_W, height: MAP_H, units: 'world units (1:1 with sim)',
      up: '+Y', groundPlane: 'XZ', origin: 'corner (0,0)',
      imageOrientation: 'PNG row 0 = max z (v=1 top), matching ground-bake/Unity bake convention',
    },
    heightmap: {
      path: 'heightmap.png', width: GW, height: GH,
      encoding: { min: HEIGHT_GRID.min, max: HEIGHT_GRID.max, channels: 'R=G=B normalized height' },
      stats: { min: round3(hMin), max: round3(hMax), mean: round3(hSum / heights.length) },
      usage: 'visual-only relief; gameplay/collision remain server 2D',
    },
    splat: {
      path: 'splat.png', mossPath: 'splat-moss.png', width: GW, height: GH,
      channels: { R: 'grass', G: 'dirt', B: 'rock', A: 'sand' },
      moss: 'separate grayscale (R=G=B) to keep the 4-channel engine texture standard',
      layers: SPLAT_LAYERS,
      usage: 'combined weights (RGBA + moss) must sum to 1 per texel (validator-enforced)',
    },
    layerTextures: layerTextureInfos,
    materialTextures: materialTextureInfos,
    models: modelInfos,
    scatter: {
      path: 'scatter.json',
      categories: Object.keys(SCATTER_CATEGORIES),
      counts: scatter.items.length,
      note: 'tree/rock reference shipped meshes; bush/grass/flower/fern/root are data-only cards until their meshes are authored (D27.4+)',
    },
    lanes: LANES,
    files,
  };
  register('environment.manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  return { manifest, scatter, outDir };
}

// ---------------------------------------------------------------- CLI

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invoked) {
  const args = process.argv.slice(2);
  const get = (name, def) => {
    const a = args.find((x) => x.startsWith(`--${name}=`));
    return a ? a.slice(name.length + 3) : def;
  };
  const HERE = dirname(fileURLToPath(import.meta.url));
  const outDir = join(HERE, get('out', 'out/environment-v2'));
  const t0 = Date.now();
  const { manifest, scatter } = buildEnvironment(outDir);
  console.log(`ENVGEN v${manifest.formatVersion}: ${manifest.models.length} models (UV), heightmap ${HEIGHT_GRID.width}x${HEIGHT_GRID.height}, scatter ${scatter.items.length} items, seed ${ENV_SEED}`);
  for (const m of manifest.models) {
    console.log(`  ${m.id}: ${m.tris} tris, degenerateUV=${m.degenerateUvTris}`);
  }
  console.log(`  heights min=${manifest.heightmap.stats.min} max=${manifest.heightmap.stats.max} mean=${manifest.heightmap.stats.mean}`);
  console.log(`ENVGEN done in ${Date.now() - t0}ms -> ${relative(process.cwd(), outDir) || outDir}`);
}
