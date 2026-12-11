// Stage-A ground bake (Node, no dependencies): paints the Unity ground
// texture FROM sim data. Lane polylines mirror MapGenerator.ts exactly;
// tests/aether-stageA-test.mts asserts parity so drift fails loudly.
//
// Mapping: pixel (px,py), py=0 at TOP of the PNG. World (x,y) maps to
// px = x/3000*W, py = (1 - y/2000)*H. Unity imports PNG top-row as
// v=1, so SliceArena assigns uv=(x/3000, y/2000) and pads land on the
// correct side. The art is symmetric except base pads; a flip would
// swap BLUE/RED pads (user-side pixel check catches it).
//
// Usage: node tools/spark/ground-bake.mjs [--out=tools/spark/out/ground-stageA.png]

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { mulberry32 } from './dressing-gen.mjs';

export const MAP_W = 3000;
export const MAP_H = 2000;

// MUST equal MapGenerator.generateLanes() (W=3000, H=2000, pad=150).
export const LANES = {
  top: [
    { x: 100, y: 1000 }, { x: 100, y: 150 },
    { x: 2900, y: 150 }, { x: 2900, y: 1000 },
  ],
  mid: [{ x: 100, y: 1000 }, { x: 2900, y: 1000 }],
  bottom: [
    { x: 100, y: 1000 }, { x: 100, y: 1850 },
    { x: 2900, y: 1850 }, { x: 2900, y: 1000 },
  ],
};

// POT dimensions: Unity Built-in upscales NPOT textures per-axis
// ("ToLarger"), which would distort the bake. 2048x1024 for 3000x2000.
const TEX_W = 2048;
const TEX_H = 1024;

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distToLanes(x, y) {
  let best = Infinity;
  for (const lane of Object.values(LANES)) {
    for (let i = 0; i + 1 < lane.length; i++) {
      best = Math.min(best, distToSeg(x, y, lane[i].x, lane[i].y, lane[i + 1].x, lane[i + 1].y));
    }
  }
  return best;
}

export function bakeGround() {
  const px = Buffer.alloc(TEX_W * TEX_H * 3);
  const rnd = mulberry32(777);
  // Precomputed grain tile (cheap noise without per-pixel RNG cost).
  const grain = new Float32Array(256 * 256);
  for (let i = 0; i < grain.length; i++) grain[i] = (rnd() * 2 - 1) * 7;
  for (let py = 0; py < TEX_H; py++) {
    const wy = (1 - (py + 0.5) / TEX_H) * MAP_H;
    for (let pxx = 0; pxx < TEX_W; pxx++) {
      const wx = ((pxx + 0.5) / TEX_W) * MAP_W;
      // Base: dark slate with grain + vignette.
      const nx = wx / MAP_W - 0.5; const ny = wy / MAP_H - 0.5;
      const vig = Math.max(0, 1 - (nx * nx + ny * ny) * 1.1);
      let r = 22 + grain[(py % 256) * 256 + (pxx % 256)];
      let g = 27 + grain[(py % 256) * 256 + (pxx % 256)];
      let b = 40 + grain[(py % 256) * 256 + (pxx % 256)] * 1.2;
      // Lane ribbon.
      const dl = distToLanes(wx, wy);
      if (dl < 62) {
        const k = 1 - dl / 62;
        r += (52 - r) * k * 0.85; g += (62 - g) * k * 0.85; b += (98 - b) * k * 0.85;
      } else if (dl < 78) {
        const k = 1 - (dl - 62) / 16;
        r += (70 - r) * k * 0.5; g += (82 - g) * k * 0.5; b += (130 - b) * k * 0.5;
      }
      // Base pads.
      const dBlue = Math.hypot(wx - 200, wy - 1000);
      const dRed = Math.hypot(wx - 2800, wy - 1000);
      if (dBlue < 170) {
        const k = (1 - dBlue / 170) * 0.75;
        r += (37 - r) * k; g += (92 - g) * k; b += (216 - b) * k;
      }
      if (dRed < 170) {
        const k = (1 - dRed / 170) * 0.75;
        r += (185 - r) * k; g += (28 - g) * k; b += (28 - b) * k;
      }
      // Boss pit ring.
      const dPit = Math.hypot(wx - 1500, wy - 1000);
      if (dPit > 150 && dPit < 172) {
        const k = 0.45;
        r += (150 - r) * k; g += (110 - g) * k; b += (60 - b) * k;
      }
      const o = (py * TEX_W + pxx) * 3;
      px[o] = Math.max(0, Math.min(255, Math.round(r * (0.55 + 0.45 * vig))));
      px[o + 1] = Math.max(0, Math.min(255, Math.round(g * (0.55 + 0.45 * vig))));
      px[o + 2] = Math.max(0, Math.min(255, Math.round(b * (0.55 + 0.45 * vig))));
    }
  }
  return { w: TEX_W, h: TEX_H, px };
}

// Minimal PNG encoder: 8-bit truecolor, no ancillary chunks.
export function encodePng(w, h, px) {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    px.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  const crcTable = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolor
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invoked) {
  const args = process.argv.slice(2);
  const get = (name, def) => {
    const a = args.find((x) => x.startsWith(`--${name}=`));
    return a ? a.slice(name.length + 3) : def;
  };
  const HERE = dirname(fileURLToPath(import.meta.url));
  const out = join(HERE, get('out', 'out/ground-stageA.png'));
  mkdirSync(dirname(out), { recursive: true });
  const { w, h, px } = bakeGround();
  const png = encodePng(w, h, px);
  writeFileSync(out, png);
  console.log(`BAKE ground: ${w}x${h}, ${png.length} bytes -> ${out}`);
}
