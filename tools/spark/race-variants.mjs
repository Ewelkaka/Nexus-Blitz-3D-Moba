// D28.3 Valkyrie race variants: derives four new GLBs from valkyrie-v2.glb
// (the original is never modified) by deforming bind-space vertices per
// race silhouette and attaching skinned anatomical additions (ears, beard,
// tusks, crystals). Rig hierarchy, joint names, skin indices and animation
// samplers/channels are preserved exactly, so the shared ClipSet (idle/
// walk/run/attack/death/hit/victory) retargets 1:1 on every variant.
// Materials keep their maps; per-race finishes adjust baseColorFactor /
// roughness / emissive only. Human variant = the original file reference
// (no copy is generated for it).
//
// Usage: node tools/spark/race-variants.mjs [--in=public/assets/spark/imported/valkyrie-v2.glb]
//        [--out=tools/spark/out/race-variants]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// ---------------------------------------------------------------- math helpers

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Piecewise-smooth factor from [t, v] stops.
function stopsFactor(stops, t) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 0; i + 1 < stops.length; i++) {
    const [t0, v0] = stops[i]; const [t1, v1] = stops[i + 1];
    if (t <= t1) return v0 + (v1 - v0) * smoothstep(t0, t1, t);
  }
  return stops[stops.length - 1][1];
}

// NOTE: the adjugate implementation above operates on row-major indexing of
// the flat array; glTF matrices are column-major. To avoid transposition
// bugs we instead invert via explicit column-major cofactors below.
function mat4InvertCM(m) {
  // m column-major: element[row + 4*col]
  const e = (r, c) => m[r + 4 * c];
  const minor = (rows, cols) => {
    const [a, b, c] = cols; const [r0, r1, r2] = rows;
    return (
      e(r0, a) * (e(r1, b) * e(r2, c) - e(r2, b) * e(r1, c))
      - e(r0, b) * (e(r1, a) * e(r2, c) - e(r2, a) * e(r1, c))
      + e(r0, c) * (e(r1, a) * e(r2, b) - e(r2, a) * e(r1, b))
    );
  };
  const cof = [];
  for (let r = 0; r < 4; r++) {
    cof[r] = [];
    const rows = [0, 1, 2, 3].filter((x) => x !== r);
    for (let c = 0; c < 4; c++) {
      const cols = [0, 1, 2, 3].filter((x) => x !== c);
      cof[r][c] = ((r + c) % 2 === 0 ? 1 : -1) * minor(rows, cols);
    }
  }
  let det = 0;
  for (let c = 0; c < 4; c++) det += e(0, c) * cof[0][c];
  if (!det) throw new Error('singular matrix');
  const inv = new Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) inv[r + 4 * c] = (cof[c][r] / det) + 0;
  return inv;
}

// ---------------------------------------------------------------- GLB I/O

function readGlb(path) {
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binStart = 20 + jsonLen + 8;
  return { json, bin: buf.subarray(binStart), binStart };
}

function accessorView(json, bin, accIdx) {
  const acc = json.accessors[accIdx];
  const view = json.bufferViews[acc.bufferView];
  const compSize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[acc.componentType];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const stride = view.byteStride || compSize * comps;
  const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
  return { acc, compSize, comps, stride, base, bin };
}

function readVec3s(json, bin, accIdx) {
  const { base, stride } = accessorView(json, bin, accIdx);
  const acc = json.accessors[accIdx];
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const o = base + i * stride;
    out.push([bin.readFloatLE(o), bin.readFloatLE(o + 4), bin.readFloatLE(o + 8)]);
  }
  return out;
}

function readMat4s(json, bin, accIdx) {
  const { base } = accessorView(json, bin, accIdx);
  const acc = json.accessors[accIdx];
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const m = [];
    for (let k = 0; k < 16; k++) m.push(bin.readFloatLE(base + i * 64 + k * 4));
    out.push(m);
  }
  return out;
}

function writeGlb(json, binChunks) {
  const bin = Buffer.concat(binChunks.map((c) => {
    const pad = (4 - (c.length % 4)) % 4;
    return pad ? Buffer.concat([c, Buffer.alloc(pad)]) : c;
  }));
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const total = 12 + 8 + jsonBuf.length + jsonPad + 8 + bin.length;
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length + jsonPad, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBuf.length + i] = 0x20;
  const binOff = 20 + jsonBuf.length + jsonPad;
  out.writeUInt32LE(bin.length, binOff);
  out.writeUInt32LE(0x004e4942, binOff + 4);
  bin.copy(out, binOff + 8);
  return out;
}

// ---------------------------------------------------------------- geometry helpers

function coneTris(baseCenter, dir, length, radius, segs = 7) {
  const d = norm(dir);
  const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = norm(cross(up, d));
  const v = norm(cross(d, u));
  const apex = add(baseCenter, mul(d, length));
  const verts = [apex];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const off = add(mul(u, Math.cos(a) * radius), mul(v, Math.sin(a) * radius));
    verts.push(add(baseCenter, off));
  }
  const tris = [];
  for (let i = 0; i < segs; i++) {
    tris.push([0, 1 + i, 1 + ((i + 1) % segs)]);
    tris.push([1 + ((i + 1) % segs), 1 + i, 0]); // underside (double-sided look via normals recompute)
  }
  return { verts, tris };
}

function octaTris(center, sx, sy, sz, tiltDir) {
  const t = norm(tiltDir);
  const top = add(center, mul(t, sy));
  const bot = add(center, mul(t, -sy));
  const ring = [];
  const axes = [[sx, 0, 0], [0, 0, sz], [-sx, 0, 0], [0, 0, -sz]];
  for (const a of axes) ring.push(add(center, a));
  const verts = [top, bot, ...ring];
  const tris = [];
  for (let i = 0; i < 4; i++) {
    tris.push([0, 2 + i, 2 + ((i + 1) % 4)]);
    tris.push([1, 2 + ((i + 1) % 4), 2 + i]);
  }
  return { verts, tris };
}

function faceNormals(verts, tris) {
  const normals = verts.map(() => [0, 0, 0]);
  for (const [a, b, c] of tris) {
    const n = cross(sub(verts[b], verts[a]), sub(verts[c], verts[a]));
    for (const i of [a, b, c]) { normals[i][0] += n[0]; normals[i][1] += n[1]; normals[i][2] += n[2]; }
  }
  return normals.map(norm);
}

// ---------------------------------------------------------------- race definitions

const RACES = {
  elf: {
    deform: (t) => ({
      sy: stopsFactor([[0, 1.0], [0.45, 1.03], [0.8, 1.07], [1, 1.05]], t),
      sxz: stopsFactor([[0, 0.94], [0.45, 0.88], [0.8, 0.9], [1, 0.96]], t),
    }),
    additions: 'ears',
    materials: {},
  },
  dwarf: {
    deform: (t) => ({
      sy: stopsFactor([[0, 0.84], [0.5, 0.84], [1, 0.82]], t),
      sxz: stopsFactor([[0, 1.12], [0.45, 1.3], [0.78, 1.28], [0.88, 1.18], [1, 1.08]], t),
    }),
    additions: 'beard',
    materials: { Armour: { roughnessFactor: 0.85 }, Hair: { baseColorFactor: [0.5, 0.38, 0.3, 1] } },
  },
  orc: {
    deform: (t) => ({
      sy: stopsFactor([[0, 1.02], [0.5, 1.05], [1, 1.04]], t),
      sxz: stopsFactor([[0, 1.08], [0.45, 1.24], [0.8, 1.2], [0.9, 1.26], [1, 1.12]], t),
    }),
    additions: 'tusks',
    materials: { Armour: { roughnessFactor: 0.8 }, Head: { baseColorFactor: [0.82, 1.02, 0.78, 1] } },
  },
  astral: {
    deform: (t) => ({
      sy: stopsFactor([[0, 1.03], [1, 1.05]], t),
      sxz: stopsFactor([[0, 0.97], [1, 0.97]], t),
    }),
    additions: 'crystals',
    materials: {
      Armour: { baseColorFactor: [0.62, 0.72, 0.95, 1], emissive: [0.0, 0.5, 0.6] },
      Clothes: { baseColorFactor: [0.8, 0.9, 1.05, 1] },
    },
  },
};

// ---------------------------------------------------------------- build one variant

function buildVariant(base, raceId) {
  const cfg = RACES[raceId];
  const json = JSON.parse(JSON.stringify(base.json));
  const bin = Buffer.from(base.bin); // mutable copy; modified ranges rewritten in place
  const chunks = [bin]; // appended data becomes additional chunks
  let appendedOffset = bin.length;

  const appendBuffer = (buf) => {
    const aligned = (appendedOffset + 3) & ~3;
    const pad = aligned - appendedOffset;
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    chunks.push(buf);
    const viewIdx = json.bufferViews.length;
    json.bufferViews.push({ buffer: 0, byteOffset: aligned + (chunks.length ? 0 : 0), byteLength: buf.length });
    // byteOffset must be absolute in the final concatenated BIN:
    json.bufferViews[viewIdx].byteOffset = aligned;
    appendedOffset = aligned + buf.length;
    return viewIdx;
  };

  // Global bounds over all POSITION accessors.
  let mn = [Infinity, Infinity, Infinity]; let mx = [-Infinity, -Infinity, -Infinity];
  const meshPositions = new Map(); // meshIdx -> {primIdx -> verts}
  json.meshes.forEach((mesh, mi) => {
    meshPositions.set(mi, []);
    mesh.primitives.forEach((prim, pi) => {
      const verts = readVec3s(json, base.bin, prim.attributes.POSITION);
      meshPositions.get(mi).push(verts);
      for (const v of verts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); }
    });
  });
  const centerX = (mn[0] + mx[0]) / 2;
  const centerZ = (mn[2] + mx[2]) / 2;
  const y0 = mn[1]; const y1 = mx[1];
  const deform = (p) => {
    const t = (p[1] - y0) / Math.max(1e-6, y1 - y0);
    const { sy, sxz } = cfg.deform(t);
    return [centerX + (p[0] - centerX) * sxz, y0 + (p[1] - y0) * sy, centerZ + (p[2] - centerZ) * sxz];
  };

  // Deform + renormalize normals (indexed smooth accumulation), in place.
  json.meshes.forEach((mesh, mi) => {
    mesh.primitives.forEach((prim, pi) => {
      const verts = meshPositions.get(mi)[pi].map(deform);
      const idxAcc = json.accessors[prim.indices];
      const { base: idxBase } = accessorView(json, base.bin, prim.indices);
      const tris = [];
      for (let i = 0; i < idxAcc.count; i += 3) {
        const read = idxAcc.componentType === 5123
          ? base.bin.readUInt16LE(idxBase + i * 2)
          : base.bin.readUInt32LE(idxBase + i * 4);
        const nb = idxAcc.componentType === 5123 ? base.bin.readUInt16LE(idxBase + (i + 1) * 2) : base.bin.readUInt32LE(idxBase + (i + 1) * 4);
        const nc = idxAcc.componentType === 5123 ? base.bin.readUInt16LE(idxBase + (i + 2) * 2) : base.bin.readUInt32LE(idxBase + (i + 2) * 4);
        tris.push([read, nb, nc]);
      }
      const normals = faceNormals(verts, tris);
      const posInfo = accessorView(json, base.bin, prim.attributes.POSITION);
      const posAcc = json.accessors[prim.attributes.POSITION];
      verts.forEach((v, vi) => {
        const o = posInfo.base + vi * posInfo.stride;
        bin.writeFloatLE(v[0], o); bin.writeFloatLE(v[1], o + 4); bin.writeFloatLE(v[2], o + 8);
      });
      let nMn = [Infinity, Infinity, Infinity]; let nMx = [-Infinity, -Infinity, -Infinity];
      verts.forEach((v) => { for (let k = 0; k < 3; k++) { nMn[k] = Math.min(nMn[k], v[k]); nMx[k] = Math.max(nMx[k], v[k]); } });
      posAcc.min = nMn; posAcc.max = nMx;
      if (prim.attributes.NORMAL !== undefined) {
        const nInfo = accessorView(json, base.bin, prim.attributes.NORMAL);
        normals.forEach((n, vi) => {
          const o = nInfo.base + vi * nInfo.stride;
          bin.writeFloatLE(n[0], o); bin.writeFloatLE(n[1], o + 4); bin.writeFloatLE(n[2], o + 8);
        });
      }
      meshPositions.get(mi)[pi] = verts; // deformed, for landmark computation below
    });
  });

  // Landmarks from the deformed Head mesh (mesh index 4).
  const headVerts = meshPositions.get(4).flat();
  const hMn = [Infinity, Infinity, Infinity]; const hMx = [-Infinity, -Infinity, -Infinity];
  for (const v of headVerts) for (let k = 0; k < 3; k++) { hMn[k] = Math.min(hMn[k], v[k]); hMx[k] = Math.max(hMx[k], v[k]); }
  const headCenter = [(hMn[0] + hMx[0]) / 2, (hMn[1] + hMx[1]) / 2, (hMn[2] + hMx[2]) / 2];
  const headR = Math.max(hMx[0] - hMn[0], hMx[2] - hMn[2]) / 2;
  // Facing: centroid of front-half head verts vs head center (bind space).
  let fx = 0; let fz = 0; let fn = 0;
  for (const v of headVerts) { fx += v[0] - headCenter[0]; fz += v[2] - headCenter[2]; fn++; }
  const fwd = norm([fx / fn, 0, fz / fn]);
  const up = [0, 1, 0];

  // Joint bind positions (inverse IBMs) for the skin used by additions.
  const jointWorldPos = (skinIdx, jointNodeIdx) => {
    const skin = json.skins[skinIdx];
    const ji = skin.joints.indexOf(jointNodeIdx);
    const ibms = readMat4s(base.json, base.bin, skin.inverseBindMatrices);
    const inv = mat4InvertCM(ibms[ji]);
    return [inv[3], inv[7], inv[11]];
  };
  const findJoint = (name) => json.nodes.findIndex((n) => n.name === name && json.skins.some((s) => s.joints.includes(json.nodes.indexOf(n))));
  const headJointNode = json.nodes.findIndex((n, i) => n.name === 'Head' && json.skins.some((s) => s.joints.includes(i)));
  const chestJointNode = json.nodes.findIndex((n, i) => n.name === 'Chest' && json.skins.some((s) => s.joints.includes(i)));
  const headSkinIdx = json.skins.findIndex((s) => s.joints.length === 1 && s.joints[0] === headJointNode);
  const armorSkinIdx = json.skins.findIndex((s, si) => si === 0);
  const headWorld = jointWorldPos(headSkinIdx >= 0 ? headSkinIdx : 4, headJointNode);
  const chestWorld = jointWorldPos(armorSkinIdx, chestJointNode);

  // Build addition geometry in bind world space, skinned to one joint.
  let addition = null;
  if (cfg.additions === 'ears') {
    const parts = [];
    for (const sgn of [-1, 1]) {
      const base = add(headCenter, [sgn * headR * 0.92, headR * 0.32, -fwd[2] * headR * 0.15]);
      const dir = norm([sgn * 0.92, 0.55, -fwd[2] * 0.3]);
      parts.push(coneTris(base, dir, headR * 1.5, headR * 0.34, 7));
    }
    addition = { parts, skinIdx: headSkinIdx >= 0 ? headSkinIdx : 4, jointNode: headJointNode, material: json.materials.findIndex((m) => m.name === 'Head') };
  } else if (cfg.additions === 'beard') {
    const base = add(headCenter, add(mul(fwd, headR * 0.55), [0, -headR * 0.28, 0]));
    const dir = norm(add(mul(fwd, 0.45), [0, -1, 0]));
    addition = { parts: [coneTris(base, dir, headR * 1.9, headR * 0.62, 8)], skinIdx: headSkinIdx >= 0 ? headSkinIdx : 4, jointNode: headJointNode, material: json.materials.findIndex((m) => m.name === 'Hair') };
  } else if (cfg.additions === 'tusks') {
    const parts = [];
    for (const sgn of [-1, 1]) {
      const base = add(headCenter, add(mul(fwd, headR * 0.5), [sgn * headR * 0.42, -headR * 0.45, 0]));
      const dir = norm(add(mul(fwd, 0.35), [sgn * 0.15, 1, 0]));
      parts.push(coneTris(base, dir, headR * 0.62, headR * 0.13, 6));
    }
    addition = { parts, skinIdx: headSkinIdx >= 0 ? headSkinIdx : 4, jointNode: headJointNode, material: null };
  } else if (cfg.additions === 'crystals') {
    // D28.3.2 placement from deformed geometry landmarks (not joint binds):
    // one main shard tight behind the upper back, two small shards beside
    // the back of the head — visible in front/side silhouettes, never over
    // the face or weapon, and clear of the animation envelope.
    const back = mul(fwd, -1);
    const spineTopY = hMn[1] - (y1 - y0) * 0.04;
    const chestC = [centerX, spineTopY - (y1 - y0) * 0.17, centerZ];
    const c1 = add(chestC, add(mul(back, 0.15), [0, 0.05, 0]));
    const c2 = add(headCenter, add(mul(back, headR * 0.85), [-headR * 0.9, headR * 0.3, 0]));
    const c3 = add(headCenter, add(mul(back, headR * 0.85), [headR * 0.9, headR * 0.22, 0]));
    addition = {
      parts: [
        octaTris(c1, headR * 0.26, headR * 1.05, headR * 0.26, add(up, mul(back, 0.5))),
        octaTris(c2, headR * 0.17, headR * 0.62, headR * 0.17, add(up, mul(back, 0.7))),
        octaTris(c3, headR * 0.15, headR * 0.52, headR * 0.15, add(up, mul(back, 0.7))),
      ],
      skinIdx: armorSkinIdx, jointNode: chestJointNode, material: null,
    };
  }

  if (addition) {
    // Merge parts into one vertex pool.
    const verts = []; const tris = [];
    for (const part of addition.parts) {
      const off = verts.length;
      verts.push(...part.verts);
      for (const t of part.tris) tris.push([t[0] + off, t[1] + off, t[2] + off]);
    }
    const normals = faceNormals(verts, tris);
    const posBuf = Buffer.alloc(verts.length * 12);
    const nrmBuf = Buffer.alloc(verts.length * 12);
    const uvBuf = Buffer.alloc(verts.length * 8);
    const jBuf = Buffer.alloc(verts.length * 4);
    const wBuf = Buffer.alloc(verts.length * 16);
    for (let i = 0; i < verts.length; i++) wBuf.writeFloatLE(1, i * 16);
    verts.forEach((v, i) => {
      posBuf.writeFloatLE(v[0], i * 12); posBuf.writeFloatLE(v[1], i * 12 + 4); posBuf.writeFloatLE(v[2], i * 12 + 8);
      nrmBuf.writeFloatLE(normals[i][0], i * 12); nrmBuf.writeFloatLE(normals[i][1], i * 12 + 4); nrmBuf.writeFloatLE(normals[i][2], i * 12 + 8);
    });
    const srcSkin = json.skins[addition.skinIdx];
    const jointSlot = srcSkin.joints.indexOf(addition.jointNode);
    for (let i = 0; i < verts.length; i++) { jBuf[i * 4] = jointSlot; }
    const idxBuf = Buffer.alloc(tris.length * 3 * 2);
    tris.flat().forEach((ix, i) => idxBuf.writeUInt16LE(ix, i * 2));
    const addAcc = (buf, comp, type, count, min, max) => {
      const view = appendBuffer(buf);
      const acc = { bufferView: view, componentType: comp, count, type };
      if (min) { acc.min = min; acc.max = max; }
      json.accessors.push(acc);
      return json.accessors.length - 1;
    };
    let amin = [Infinity, Infinity, Infinity]; let amax = [-Infinity, -Infinity, -Infinity];
    for (const v of verts) for (let k = 0; k < 3; k++) { amin[k] = Math.min(amin[k], v[k]); amax[k] = Math.max(amax[k], v[k]); }
    const posAcc = addAcc(posBuf, 5126, 'VEC3', verts.length, amin, amax);
    const nrmAcc = addAcc(nrmBuf, 5126, 'VEC3', verts.length);
    const uvAcc = addAcc(uvBuf, 5126, 'VEC2', verts.length);
    const jAcc = addAcc(jBuf, 5121, 'VEC4', verts.length);
    const wAcc = addAcc(wBuf, 5126, 'VEC4', verts.length);
    const iAcc = addAcc(idxBuf, 5123, 'SCALAR', tris.length * 3);

    let matIdx = addition.material;
    if (matIdx === null || matIdx === undefined || matIdx < 0) {
      json.materials.push(raceId === 'astral'
        ? { name: 'AstralCrystal', pbrMetallicRoughness: { baseColorFactor: [0.05, 0.35, 0.45, 1], metallicFactor: 0.1, roughnessFactor: 0.2 }, emissiveFactor: [0, 0.75, 0.85] }
        : { name: 'RacialIvory', pbrMetallicRoughness: { baseColorFactor: [0.88, 0.84, 0.72, 1], metallicFactor: 0.0, roughnessFactor: 0.45 } });
      matIdx = json.materials.length - 1;
    }
    const meshIdx = json.meshes.length;
    json.meshes.push({ name: `Racial_${raceId}`, primitives: [{ attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc, JOINTS_0: jAcc, WEIGHTS_0: wAcc }, indices: iAcc, material: matIdx }] });
    const skinIdxNew = json.skins.length;
    json.skins.push({ name: `Racial_${raceId}Skin`, joints: [...srcSkin.joints], inverseBindMatrices: srcSkin.inverseBindMatrices, skeleton: srcSkin.skeleton });
    const nodeIdx = json.nodes.length;
    json.nodes.push({ name: `Racial_${raceId}`, mesh: meshIdx, skin: skinIdxNew });
    json.scenes[0].nodes.push(nodeIdx);
  }

  // Per-race material finishes.
  for (const [matName, patch] of Object.entries(cfg.materials || {})) {
    const mat = json.materials.find((m) => m.name === matName);
    if (!mat) continue;
    mat.pbrMetallicRoughness = mat.pbrMetallicRoughness || {};
    if (patch.baseColorFactor) mat.pbrMetallicRoughness.baseColorFactor = patch.baseColorFactor;
    if (patch.roughnessFactor !== undefined) mat.pbrMetallicRoughness.roughnessFactor = patch.roughnessFactor;
    if (patch.emissive) mat.emissiveFactor = patch.emissive;
  }

  json.asset.generator = 'Aether Rift race variants (D28.3) from valkyrie-v2';
  const out = writeGlb(json, chunks);
  return { glb: out, tris: json.meshes.reduce((n, m) => n + m.primitives.reduce((s, p) => s + Math.floor(json.accessors[p.indices].count / 3), 0), 0) };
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
  const ROOT = join(HERE, '..', '..');
  const inPath = join(ROOT, get('in', 'public/assets/spark/imported/valkyrie-v2.glb'));
  const outDir = join(HERE, get('out', 'out/race-variants'));
  const base = readGlb(inPath);
  mkdirSync(outDir, { recursive: true });
  const sums = {};
  for (const raceId of Object.keys(RACES)) {
    const { glb, tris } = buildVariant(base, raceId);
    const file = `valkyrie-${raceId}.glb`;
    writeFileSync(join(outDir, file), glb);
    const sha = 'sha256:' + createHash('sha256').update(glb).digest('hex');
    sums[raceId] = { file, bytes: glb.length, tris, sha256: sha };
    console.log(`RACEGEN valkyrie-${raceId}: ${(glb.length / 1048576).toFixed(2)} MB, ${tris} tris -> ${file}`);
  }
  writeFileSync(join(outDir, 'checksums.json'), JSON.stringify(sums, null, 2) + '\n');
}
