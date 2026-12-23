import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Procedural PBR material lab: canvas-baked albedo / roughness / normal maps
// plus shared vertex-colored materials. No external assets, no new packages.

// ---------- seeded RNG ----------
// Bilinear sampler over a generator height grid (D27.2). Data layout:
// row 0 = max z (image top), sample (i,j) center at world
// ((i+0.5)/width*worldW, (1-(j+0.5)/height)*worldH) — same convention in
// Unity (EnvironmentData.SampleHeight) and the parity tests.
export function makeGridSampler(
  data: ArrayLike<number>,
  width: number,
  height: number,
  min: number,
  max: number,
  worldW = 3000,
  worldH = 2000,
): (x: number, z: number) => number {
  const at = (gx: number, gy: number) => data[gy * width + gx];
  return (x, z) => {
    const fx = Math.min(width - 1.001, Math.max(0, (x / worldW) * width - 0.5));
    const fy = Math.min(height - 1.001, Math.max(0, (1 - z / worldH) * height - 0.5));
    const x0 = Math.floor(fx); const y0 = Math.floor(fy);
    const tx = fx - x0; const ty = fy - y0;
    const v00 = at(x0, y0); const v10 = at(x0 + 1, y0);
    const v01 = at(x0, y0 + 1); const v11 = at(x0 + 1, y0 + 1);
    const raw = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
    return min + raw * (max - min);
  };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- canvas helpers ----------
export function makeCanvas(size: number, h?: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = h ?? size;
  return [c, c.getContext('2d')!];
}

export function canvasTex(
  canvas: HTMLCanvasElement,
  opts: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.MirroredRepeatWrapping;
  }
  tex.anisotropy = opts.aniso ?? 4;
  return tex;
}

// Sobel height -> tangent-space normal map. Height canvas: white = high.
export function heightToNormal(height: HTMLCanvasElement, strength = 2): HTMLCanvasElement {
  const w = height.width;
  const h = height.height;
  const src = height.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [out, octx] = makeCanvas(w, h);
  const img = octx.createImageData(w, h);
  const lum = (x: number, y: number): number => {
    const ix = ((x + w) % w + y * w) * 4;
    return src[ix] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (lum(x - 1, y) - lum(x + 1, y)) * strength;
      const dy = (lum(x, y - 1) - lum(x, y + 1)) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (x + y * w) * 4;
      img.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = inv * 255;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, light: boolean, rnd: () => number): void {
  for (let i = 0; i < n; i++) {
    const a = alpha * (0.4 + rnd() * 0.6);
    ctx.fillStyle = light ? `rgba(235,240,250,${a})` : `rgba(5,8,16,${a})`;
    const s = 1 + rnd() * 3;
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

// ---------- geometry helpers ----------
export interface MergePart {
  geo: THREE.BufferGeometry;
  color: string;
  p?: [number, number, number];
  r?: [number, number, number];
  s?: [number, number, number];
}

const tmpColor = new THREE.Color();
const tmpMatrix = new THREE.Matrix4();
const tmpEuler = new THREE.Euler();
const tmpVec = new THREE.Vector3();
const tmpScale = new THREE.Vector3();

function paintAndPlace(part: MergePart): THREE.BufferGeometry {
  const g = part.geo.clone();
  if (part.p || part.r || part.s) {
    tmpEuler.set(part.r?.[0] ?? 0, part.r?.[1] ?? 0, part.r?.[2] ?? 0);
    tmpVec.set(part.p?.[0] ?? 0, part.p?.[1] ?? 0, part.p?.[2] ?? 0);
    tmpScale.set(part.s?.[0] ?? 1, part.s?.[1] ?? 1, part.s?.[2] ?? 1);
    tmpMatrix.compose(tmpVec, new THREE.Quaternion().setFromEuler(tmpEuler), tmpScale);
    g.applyMatrix4(tmpMatrix);
  }
  tmpColor.set(part.color);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const mergeCache = new Map<string, THREE.BufferGeometry>();
// Merge painted parts into ONE geometry (one draw call with a vertex-colored
// material). Cached by key: identical calls across units share the result.
export function merged(key: string, parts: MergePart[]): THREE.BufferGeometry {
  let g = mergeCache.get(key);
  if (!g) {
    // Normalize to non-indexed: mergeGeometries rejects mixed indexed
    // (box/sphere/cylinder/...) and non-indexed (octa/dodeca/icosa) sets.
    const list = parts.map((p) => {
      const painted = paintAndPlace(p);
      if (painted.index) {
        const flat = painted.toNonIndexed();
        painted.dispose();
        return flat;
      }
      return painted;
    });
    const out = mergeGeometries(list, false);
    list.forEach((x) => x.dispose());
    if (!out) throw new Error(`merge failed: ${key}`);
    mergeCache.set(key, out);
    g = out;
  }
  return g;
}

// Deterministic vertex jitter for natural rock/canopy shapes.
const displaceCache = new Map<string, THREE.BufferGeometry>();
export function displaced(key: string, base: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  let g = displaceCache.get(key);
  if (!g) {
    g = base.clone();
    const rnd = mulberry32(seed);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const k = 1 + (rnd() - 0.5) * amount;
      pos.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    g.computeVertexNormals();
    displaceCache.set(key, g);
  }
  return g;
}

// ---------- texture painters (all cached singletons) ----------
const texCache = new Map<string, THREE.CanvasTexture>();
function cachedTex(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (!t) {
    t = cachedTexBuilding(key, make);
  }
  return t;
}
function cachedTexBuilding(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const t = make();
  texCache.set(key, t);
  return t;
}

// Fine neutral grain multiplied over vertex colors (breaks flat shading).
export function detailNoiseTex(): THREE.CanvasTexture {
  return cachedTex('detail', () => {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 0, 256, 256);
    const rnd = mulberry32(77);
    speckle(ctx, 256, 256, 2600, 0.16, true, rnd);
    speckle(ctx, 256, 256, 2600, 0.16, false, rnd);
    return canvasTex(c, { repeat: true });
  });
}

// Cut-stone block courses + matching height canvas for normals.
const compositeCache = new Map<string, unknown>();
function cachedComposite<T>(key: string, make: () => T): T {
  let v = compositeCache.get(key) as T | undefined;
  if (!v) {
    v = make();
    compositeCache.set(key, v);
  }
  return v;
}

export function stoneBlockMaps(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  return cachedComposite('stone', buildStoneBlockMaps);
}

function buildStoneBlockMaps(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const S = 512;
  const rnd = mulberry32(9001);
  const [c, ctx] = makeCanvas(S);
  const [hc, hctx] = makeCanvas(S);
  const [rc, rctx] = makeCanvas(S);
  ctx.fillStyle = '#5b6478';
  ctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#909090';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#e8e8e8';
  rctx.fillRect(0, 0, S, S);
  const rows = 8;
  const bh = S / rows;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 === 0 ? 0 : S / 8;
    for (let x = -1; x < 5; x++) {
      const bx = x * (S / 4) + off;
      const tone = 0.82 + rnd() * 0.36;
      const base = Math.round(92 * tone);
      ctx.fillStyle = `rgb(${base - 6},${base},${base + 14})`;
      ctx.fillRect(bx + 3, r * bh + 3, S / 4 - 6, bh - 6);
      const hgt = Math.round(150 + rnd() * 60);
      hctx.fillStyle = `rgb(${hgt},${hgt},${hgt})`;
      hctx.fillRect(bx + 3, r * bh + 3, S / 4 - 6, bh - 6);
      // chipped corners
      for (let k = 0; k < 4; k++) {
        const cxp = bx + 3 + rnd() * (S / 4 - 6);
        const cyp = r * bh + 3 + rnd() * (bh - 6);
        ctx.fillStyle = 'rgba(10,14,24,0.35)';
        ctx.fillRect(cxp, cyp, 2 + rnd() * 5, 2 + rnd() * 4);
        hctx.fillStyle = 'rgba(40,40,40,0.8)';
        hctx.fillRect(cxp, cyp, 2 + rnd() * 5, 2 + rnd() * 4);
      }
    }
  }
  // mortar joints (dark + recessed)
  ctx.strokeStyle = 'rgba(12,16,28,0.9)';
  hctx.strokeStyle = 'rgb(18,18,18)';
  ctx.lineWidth = 5;
  hctx.lineWidth = 5;
  for (let r = 0; r <= rows; r++) {
    for (const g of [ctx, hctx]) {
      g.beginPath();
      g.moveTo(0, r * bh);
      g.lineTo(S, r * bh);
      g.stroke();
    }
  }
  speckle(ctx, S, S, 1500, 0.1, true, rnd);
  speckle(ctx, S, S, 1500, 0.12, false, rnd);
  return {
    map: canvasTex(c, { repeat: true, aniso: 8 }),
    normalMap: canvasTex(heightToNormal(hc, 3.0), { srgb: false, repeat: true, aniso: 8 }),
    roughnessMap: canvasTex(rc, { srgb: false, repeat: true }),
  };
}

// Brushed metal: light albedo + streaked roughness + worn metalness.
export function brushedMetalMaps(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; metalnessMap: THREE.CanvasTexture } {
  return cachedComposite('metal', buildBrushedMetalMaps);
}

function buildBrushedMetalMaps(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; metalnessMap: THREE.CanvasTexture } {
  const S = 256;
  const rnd = mulberry32(4242);
  const [c, ctx] = makeCanvas(S);
  const [rc, rctx] = makeCanvas(S);
  const [mc, mctx] = makeCanvas(S);
  ctx.fillStyle = '#c9d1e0';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#4d4d4d';
  rctx.fillRect(0, 0, S, S);
  mctx.fillStyle = '#f2f2f2';
  mctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 420; i++) {
    const y = rnd() * S;
    const light = rnd() > 0.5;
    ctx.strokeStyle = light ? `rgba(240,244,255,${0.1 + rnd() * 0.2})` : `rgba(70,80,105,${0.1 + rnd() * 0.2})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y + (rnd() - 0.5) * 6);
    ctx.stroke();
    const rv = Math.round(50 + rnd() * 60);
    rctx.strokeStyle = `rgb(${rv},${rv},${rv})`;
    rctx.beginPath();
    rctx.moveTo(0, y);
    rctx.lineTo(S, y);
    rctx.stroke();
  }
  // Worn patches read less metallic than polished streaks.
  const mrnd = mulberry32(4243);
  for (let i = 0; i < 130; i++) {
    const y = mrnd() * S;
    const mv = Math.round(185 + mrnd() * 55);
    mctx.strokeStyle = `rgb(${mv},${mv},${mv})`;
    mctx.lineWidth = 1 + mrnd() * 2;
    mctx.beginPath();
    mctx.moveTo(0, y);
    mctx.lineTo(S, y + (mrnd() - 0.5) * 8);
    mctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const x = mrnd() * S;
    const y = mrnd() * S;
    mctx.strokeStyle = 'rgba(140,140,140,0.8)';
    mctx.lineWidth = 1;
    mctx.beginPath();
    mctx.moveTo(x, y);
    mctx.lineTo(x + (mrnd() - 0.5) * 60, y + (mrnd() - 0.5) * 60);
    mctx.stroke();
  }
  return {
    map: canvasTex(c, { repeat: true }),
    roughnessMap: canvasTex(rc, { srgb: false, repeat: true }),
    metalnessMap: canvasTex(mc, { srgb: false, repeat: true }),
  };
}

// Neutral cloth weave (tinted by vertex colors), wood grain, skin, bark.
export function clothTex(): THREE.CanvasTexture {
  return cachedTex('cloth', () => {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#c4c4c4';
    ctx.fillRect(0, 0, 256, 256);
    const rnd = mulberry32(31);
    for (let y = 0; y < 256; y += 3) {
      for (let x = 0; x < 256; x += 3) {
        const v = 178 + ((x + y) % 2 === 0 ? 14 : -14) + Math.round((rnd() - 0.5) * 22);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 3, 3);
      }
    }
    speckle(ctx, 256, 256, 500, 0.08, false, rnd);
    return canvasTex(c, { repeat: true, aniso: 8 });
  });
}

export function woodTex(): THREE.CanvasTexture {
  return cachedTex('wood', () => {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#8a5a30';
    ctx.fillRect(0, 0, 256, 256);
    const rnd = mulberry32(55);
    for (let i = 0; i < 46; i++) {
      const x = rnd() * 256;
      ctx.strokeStyle = rnd() > 0.4 ? `rgba(60,32,12,${0.25 + rnd() * 0.3})` : `rgba(220,170,110,${0.15 + rnd() * 0.2})`;
      ctx.lineWidth = 1 + rnd() * 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (rnd() - 0.5) * 30, 85, x + (rnd() - 0.5) * 30, 170, x + (rnd() - 0.5) * 16, 256);
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const x = rnd() * 256;
      const y = rnd() * 256;
      ctx.strokeStyle = 'rgba(50,26,10,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, 4 + rnd() * 5, 8 + rnd() * 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    return canvasTex(c, { repeat: true });
  });
}

export function skinTex(): THREE.CanvasTexture {
  return cachedTex('skin', () => {
    const [c, ctx] = makeCanvas(128);
    ctx.fillStyle = '#d9b69b';
    ctx.fillRect(0, 0, 128, 128);
    const rnd = mulberry32(66);
    speckle(ctx, 128, 128, 700, 0.07, true, rnd);
    speckle(ctx, 128, 128, 700, 0.07, false, rnd);
    // faint warm blotches
    for (let i = 0; i < 12; i++) {
      const x = rnd() * 128;
      const y = rnd() * 128;
      const r = 8 + rnd() * 18;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(190,120,100,0.10)');
      g.addColorStop(1, 'rgba(190,120,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return canvasTex(c, { repeat: true });
  });
}

export function barkTex(): THREE.CanvasTexture {
  return cachedTex('bark', () => {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#4a3220';
    ctx.fillRect(0, 0, 256, 256);
    const rnd = mulberry32(88);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * 256;
      ctx.strokeStyle = rnd() > 0.35 ? `rgba(20,12,6,${0.35 + rnd() * 0.35})` : `rgba(150,115,80,${0.2 + rnd() * 0.25})`;
      ctx.lineWidth = 2 + rnd() * 5;
      ctx.beginPath();
      ctx.moveTo(x, -10);
      ctx.lineTo(x + (rnd() - 0.5) * 40, 266);
      ctx.stroke();
    }
    return canvasTex(c, { repeat: true });
  });
}

// Glowing rune circle (white on transparent; tinted by emissive color).
export function runeCircleTex(): THREE.CanvasTexture {
  return cachedTex('runes', () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const rnd = mulberry32(7);
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    const ring = (r: number, w: number, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    };
    ring(S * 0.46, 10, 0.95);
    ring(S * 0.40, 4, 0.7);
    ring(S * 0.22, 5, 0.8);
    // rune ticks between the rings
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + rnd() * 0.1;
      const r0 = S * 0.30;
      const r1 = S * (0.34 + rnd() * 0.04);
      ctx.globalAlpha = 0.55 + rnd() * 0.4;
      ctx.lineWidth = 3 + rnd() * 4;
      ctx.beginPath();
      ctx.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0);
      ctx.lineTo(S / 2 + Math.cos(a + 0.06) * ((r0 + r1) / 2), S / 2 + Math.sin(a + 0.06) * ((r0 + r1) / 2));
      ctx.lineTo(S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1);
      ctx.stroke();
      if (rnd() > 0.5) {
        ctx.beginPath();
        ctx.moveTo(S / 2 + Math.cos(a + 0.09) * r0, S / 2 + Math.sin(a + 0.09) * r0);
        ctx.lineTo(S / 2 + Math.cos(a + 0.02) * r1, S / 2 + Math.sin(a + 0.02) * r1);
        ctx.stroke();
      }
    }
    // inner tri-knot suggestion
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 6;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.13, (k * Math.PI * 2) / 3, ((k + 1.6) * Math.PI * 2) / 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return canvasTex(c, {});
  });
}

// Soft radial glow sprite (white core fading out; tinted by material color).
export function glowSpriteTex(): THREE.CanvasTexture {
  return cachedTex('glow', () => {
    const S = 128;
    const [c, ctx] = makeCanvas(S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return canvasTex(c, {});
  });
}

// Grass blades with alpha (alphaTest cutout, no sorting issues).
export function grassBladeTex(): THREE.CanvasTexture {
  return cachedTex('grass', () => {
    const S = 128;
    const [c, ctx] = makeCanvas(S);
    ctx.clearRect(0, 0, S, S);
    const rnd = mulberry32(99);
    for (let i = 0; i < 16; i++) {
      const x = 6 + rnd() * (S - 12);
      const wdt = 3 + rnd() * 4;
      const hgt = S * (0.55 + rnd() * 0.4);
      const lean = (rnd() - 0.5) * 26;
      const shade = 0.75 + rnd() * 0.5;
      const gr = ctx.createLinearGradient(0, S, 0, S - hgt);
      gr.addColorStop(0, `rgb(${Math.round(26 * shade)},${Math.round(84 * shade)},${Math.round(48 * shade)})`);
      gr.addColorStop(1, `rgb(${Math.round(64 * shade)},${Math.round(150 * shade)},${Math.round(88 * shade)})`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(x - wdt / 2, S);
      ctx.quadraticCurveTo(x - wdt / 2 + lean * 0.4, S - hgt * 0.6, x + lean, S - hgt);
      ctx.quadraticCurveTo(x + wdt / 2 + lean * 0.4, S - hgt * 0.6, x + wdt / 2, S);
      ctx.closePath();
      ctx.fill();
    }
    const t = canvasTex(c, {});
    return t;
  });
}

// ---------- shared PBR materials (singletons, never per-unit) ----------
// Vertex-colored workhorses: merged character geometry carries paint in the
// color attribute, maps add micro-surface. Roughness/metalness differ per
// finish: matte cloth/skin, reflective metal, unlit glow.
const matCache = new Map<string, THREE.Material>();
function cachedMat<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}

export function vcolMatte(): THREE.MeshStandardMaterial {
  return cachedMat('vcol-matte', () => new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailNoiseTex(),
    roughness: 0.85,
    metalness: 0.05,
    envMapIntensity: 0.8,
  }));
}

// NOTE: dielectric finishes (matte, stone, ground) keep scalar metalness;
// only the metal finish carries a metalness map (worn vs polished streaks).
export function vcolMetal(): THREE.MeshStandardMaterial {
  return cachedMat('vcol-metal', () => {
    const brushed = brushedMetalMaps();
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: brushed.map,
      roughnessMap: brushed.roughnessMap,
      metalnessMap: brushed.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.6,
    });
  });
}

export function skinHeroMat(): THREE.MeshStandardMaterial {
  return cachedMat('skin-hero', () => new THREE.MeshStandardMaterial({
    map: skinTex(),
    roughness: 0.5,
    metalness: 0,
    envMapIntensity: 1.0,
  }));
}

export function capeMat(): THREE.MeshStandardMaterial {
  return cachedMat('cape', () => new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: clothTex(),
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.7,
  }));
}

export function vcolGlow(): THREE.MeshBasicMaterial {
  return cachedMat('vcol-glow', () => new THREE.MeshBasicMaterial({ vertexColors: true }));
}

export function ringMat(color: string): THREE.MeshBasicMaterial {
  return cachedMat(`ring:${color}`, () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }));
}

export function shieldMat(): THREE.MeshStandardMaterial {
  return cachedMat('shield', () => new THREE.MeshStandardMaterial({
    color: '#60a5fa', transparent: true, opacity: 0.3,
    emissive: '#60a5fa', emissiveIntensity: 1, side: THREE.DoubleSide,
  }));
}

// Shared damage shell: units animate visibility/scale only, never opacity.
export function flashMat(): THREE.MeshBasicMaterial {
  return cachedMat('flash', () => new THREE.MeshBasicMaterial({
    color: '#ff2a2a', transparent: true, opacity: 0.42, depthWrite: false,
  }));
}

export function haloMat(color: string): THREE.MeshBasicMaterial {
  return cachedMat(`halo:${color}`, () => new THREE.MeshBasicMaterial({
    color, map: glowSpriteTex(), transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
}

export function stoneMat(): THREE.MeshStandardMaterial {
  return cachedMat('stone', () => {
    const blocks = stoneBlockMaps();
    return new THREE.MeshStandardMaterial({
      map: blocks.map, normalMap: blocks.normalMap, roughnessMap: blocks.roughnessMap,
      roughness: 1.0, metalness: 0.02, envMapIntensity: 0.8,
    });
  });
}

export function woodMat(): THREE.MeshStandardMaterial {
  return cachedMat('wood', () => new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.9, metalness: 0 }));
}

export function barkMat(): THREE.MeshStandardMaterial {
  return cachedMat('bark', () => new THREE.MeshStandardMaterial({ map: barkTex(), roughness: 0.95, metalness: 0 }));
}

/** Leaf finish shared by the instanced canopy. The detail map breaks up the
 * otherwise flat vertex colours without adding another texture asset. */
export function leafMat(): THREE.MeshStandardMaterial {
  return cachedMat('leaf', () => new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailNoiseTex(),
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.55,
  }));
}

/** Weathered rock finish shared by environment dressing. */
export function rockMat(): THREE.MeshStandardMaterial {
  return cachedMat('rock', () => {
    const blocks = stoneBlockMaps();
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: blocks.map,
      normalMap: blocks.normalMap,
      roughnessMap: blocks.roughnessMap,
      roughness: 0.96,
      metalness: 0.01,
      envMapIntensity: 0.5,
    });
  });
}

export function grassMat(): THREE.MeshStandardMaterial {
  return cachedMat('grass', () => new THREE.MeshStandardMaterial({
    map: grassBladeTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95, metalness: 0,
  }));
}

export function crystalMat(color: string): THREE.MeshStandardMaterial {
  return cachedMat(`crystal:${color}`, () => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.1,
    transparent: true, opacity: 0.92, envMapIntensity: 1.5,
  }));
}

export function runeMat(emissive: string): THREE.MeshStandardMaterial {
  return cachedMat(`rune:${emissive}`, () => new THREE.MeshStandardMaterial({
    color: '#0c1226', emissive, emissiveIntensity: 1.6,
    emissiveMap: runeCircleTex(), roughness: 0.6, metalness: 0.1,
  }));
}

export function spriteMat(color: string): THREE.SpriteMaterial {
  return cachedMat(`sprite:${color}`, () => new THREE.SpriteMaterial({
    color, map: glowSpriteTex(), transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
}

export function beamMat(color: string): THREE.MeshBasicMaterial {
  return cachedMat(`beam:${color}`, () => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.14,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
}

// ---------- shared geometry cache ----------
const geoCache = new Map<string, THREE.BufferGeometry>();
function cachedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

export const G = {
  box: (w: number, h: number, d: number) =>
    cachedGeo(`box:${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)),
  sph: (r: number, w = 12, h = 9) =>
    cachedGeo(`sph:${r}|${w}|${h}`, () => new THREE.SphereGeometry(r, w, h)),
  dome: (r: number) =>
    cachedGeo(`dome:${r}`, () => new THREE.SphereGeometry(r, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2)),
  cyl: (rt: number, rb: number, h: number, s = 12) =>
    cachedGeo(`cyl:${rt}|${rb}|${h}|${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s)),
  cone: (r: number, h: number, s = 10) =>
    cachedGeo(`cone:${r}|${h}|${s}`, () => new THREE.ConeGeometry(r, h, s)),
  ring: (a: number, b: number) =>
    cachedGeo(`ring:${a}|${b}`, () => new THREE.RingGeometry(a, b, 28)),
  circle: (r: number) =>
    cachedGeo(`circle:${r}`, () => new THREE.CircleGeometry(r, 28)),
  plane: (w: number, h: number) =>
    cachedGeo(`plane:${w}|${h}`, () => new THREE.PlaneGeometry(w, h)),
  octa: (r: number) => cachedGeo(`octa:${r}`, () => new THREE.OctahedronGeometry(r, 0)),
  dodeca: (r: number) => cachedGeo(`dodeca:${r}`, () => new THREE.DodecahedronGeometry(r, 0)),
  ico: (r: number, detail = 0) =>
    cachedGeo(`ico:${r}|${detail}`, () => new THREE.IcosahedronGeometry(r, detail)),
  torus: (r: number, t: number) =>
    cachedGeo(`torus:${r}|${t}`, () => new THREE.TorusGeometry(r, t, 10, 28)),
};

// ---------- team palettes ----------
export interface TeamPalette {
  main: string;
  dark: string;
  light: string;
  cloth: string;
}

export function teamPalette(team: string): TeamPalette {
  switch (team) {
    case 'BLUE':
      return { main: '#3b82f6', dark: '#1e3a8a', light: '#93c5fd', cloth: '#1d4ed8' };
    case 'RED':
      return { main: '#ef4444', dark: '#7f1d1d', light: '#fca5a5', cloth: '#b91c1c' };
    default:
      return { main: '#94a3b8', dark: '#475569', light: '#cbd5e1', cloth: '#64748b' };
  }
}

export const PAL = {
  SKIN: '#d9b69b',
  SKIN_DARK: '#b08a6e',
  STEEL: '#cbd5e1',
  STEEL_DARK: '#64748b',
  GOLD: '#e5c587',
  DARK: '#1e293b',
  WOOD: '#7c4a21',
  LEATHER: '#5b3a1e',
  BONE: '#e8e2d4',
  HAIR_PLAT: '#e8e4da',
};

// ---------- terse merge-part builders ----------
type V3 = [number, number, number];
export const B = (w: number, h: number, d: number, color: string, p?: V3, r?: V3, s?: V3): MergePart =>
  ({ geo: G.box(w, h, d), color, p, r, s });
export const S = (rad: number, color: string, p?: V3, s?: V3, w = 12, h = 9): MergePart =>
  ({ geo: G.sph(rad, w, h), color, p, s });
export const DM = (rad: number, color: string, p?: V3, r?: V3): MergePart =>
  ({ geo: G.dome(rad), color, p, r });
export const CY = (rt: number, rb: number, h: number, color: string, p?: V3, r?: V3, s = 12): MergePart =>
  ({ geo: G.cyl(rt, rb, h, s), color, p, r });
export const KN = (rad: number, h: number, color: string, p?: V3, r?: V3, s = 10): MergePart =>
  ({ geo: G.cone(rad, h, s), color, p, r });
export const TO = (rad: number, t: number, color: string, p?: V3, r?: V3): MergePart =>
  ({ geo: G.torus(rad, t), color, p, r });
export const OC = (rad: number, color: string, p?: V3, s?: V3): MergePart =>
  ({ geo: G.octa(rad), color, p, s });
export const PL = (w: number, h: number, color: string, p?: V3, r?: V3): MergePart =>
  ({ geo: G.plane(w, h), color, p, r });
export const RG = (a: number, b: number, color: string, p?: V3): MergePart =>
  ({ geo: G.ring(a, b), color, p, r: [-Math.PI / 2, 0, 0] });
