// Unity Spark asset validator + manifest writer (Node, no dependencies).
// Usage:
//   node tools/spark/validate.mjs <file> --category=characters --id=valkyrie-v2 [--check-only]
// Exit 0 prints JSON { status, entry } / { status, issues }.
// Statuses: validated | partial | invalid | unverified (FBX: magic only).
// Only `validated` entries are eligible for in-game override (behind a flag).

import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPARK = join(ROOT, 'public', 'assets', 'spark');
export const MANIFEST_PATH = join(SPARK, 'manifest', 'manifest.json');

export const REQUIRED_MOUNT_BONES = [
  'Wrist.R', 'Wrist.L', 'LowerArm.L', 'LowerArm.R',
  'Shoulder.L', 'Shoulder.R', 'LowerLeg.L', 'LowerLeg.R',
  'Chest', 'Head',
];
export const MIN_COMBAT_CLIPS = ['idle', 'attack', 'death'];
export const FULL_CLIP_SET = ['idle', 'walk', 'run', 'attack', 'hit', 'death', 'victory'];

export const LIMITS = {
  maxGlbBytes: 100 * 1024 * 1024,
  warnGlbBytes: 15 * 1024 * 1024,
  maxTexturePx: 4096,
  charHeightMin: 1.0,
  charHeightMax: 3.2,
};

export function detectFormat(buf, fileName = '') {
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'glTF') return 'glb';
  if (buf.length >= 21 && buf.subarray(0, 21).toString('ascii') === 'Kaydara FBX Binary  \x00') return 'fbx';
  if (buf.length >= 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  const trimmed = buf.subarray(0, Math.min(buf.length, 2048)).toString('utf8').trimStart();
  if (trimmed.startsWith('{') && trimmed.includes('"asset"')) return 'gltf';
  const ext = extname(fileName).toLowerCase();
  if (['.glb', '.gltf', '.fbx', '.png', '.jpg', '.jpeg'].includes(ext)) return `unknown(${ext})`;
  return 'unknown';
}

function readGlbJson(buf) {
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + len));
}

function jointWorldY(json) {
  // Accumulated bind-pose translations per named node (sufficient for
  // height-span heuristics; full rotation chains unnecessary here).
  const world = new Map();
  const translations = new Map();
  const visit = (idx, acc) => {
    const n = json.nodes[idx] || {};
    const t = n.translation || [0, 0, 0];
    const cur = [acc[0] + t[0], acc[1] + t[1], acc[2] + t[2]];
    if (n.name) translations.set(n.name, cur);
    for (const c of n.children || []) visit(c, cur);
  };
  for (const scene of json.scenes || [{ nodes: [] }]) {
    for (const r of scene.nodes || []) visit(r, [0, 0, 0]);
  }
  return { translations };
}

export function analyzePng(buf) {
  // IHDR: width/height at bytes 16..24.
  if (buf.length < 24) throw new Error('Truncated PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export function analyzeJpg(buf) {
  // Scan markers for the first SOF (baseline) segment.
  let i = 2;
  while (i + 8 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8) {
      return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) break;
    i += 2 + len;
  }
  throw new Error('No SOF marker (unsupported JPEG?)');
}

const includesClip = (clips, pref) =>
  clips.some((c) => c.name.toLowerCase().includes(pref.toLowerCase()));

export function validateAsset(buf, fileName, category) {
  const issues = [];
  const warnings = [];
  const format = detectFormat(buf, fileName);
  const entry = {
    category,
    format,
    bytes: buf.length,
    materials: 0,
    skeleton: null,
    animations: [],
    textures: 0,
    status: 'invalid',
    issues,
    rigCompat: { mountBonesOk: false, missingBones: [], missingClips: [], minCombatOk: false },
  };

  if (format === 'fbx') {
    // Binary FBX needs a dedicated parser (not vendored): integrity + size only.
    if (buf.length < 64) issues.push('File too small to be a valid FBX');
    entry.status = issues.length ? 'invalid' : 'unverified';
    if (!issues.length) {
      warnings.push('FBX contents not inspected (no parser vendored) — export GLB for full validation');
      entry.issues.push(...warnings);
    }
    return entry;
  }
  if (format === 'png' || format === 'jpg') {
    try {
      const dims = format === 'png' ? analyzePng(buf) : analyzeJpg(buf);
      entry.textures = 1;
      entry.materials = 0;
      if (dims.width > LIMITS.maxTexturePx || dims.height > LIMITS.maxTexturePx) {
        issues.push(`Texture ${dims.width}x${dims.height} exceeds ${LIMITS.maxTexturePx}px cap`);
      }
      if (dims.width < 4 || dims.height < 4) issues.push('Texture suspiciously small');
      entry.status = issues.length ? 'invalid' : 'validated';
      entry.dimensions = dims;
    } catch (e) {
      issues.push(`Image parse failed: ${e.message}`);
    }
    return entry;
  }
  if (format !== 'glb' && format !== 'gltf') {
    issues.push(`Unsupported format: ${format}`);
    return entry;
  }
  if (format === 'glb' && buf.length >= 12 && buf.readUInt32LE(4) !== 2) {
    issues.push(`GLB version ${buf.readUInt32LE(4)} unsupported (export glTF 2.0 binary)`);
    return entry;
  }
  let json;
  try {
    json = format === 'glb' ? readGlbJson(buf) : JSON.parse(buf.toString('utf8'));
  } catch (e) {
    issues.push(`JSON parse failed: ${e.message}`);
    return entry;
  }
  if (buf.length > LIMITS.maxGlbBytes) issues.push(`File exceeds ${LIMITS.maxGlbBytes} bytes`);
  if (buf.length > LIMITS.warnGlbBytes) warnings.push('Large file (>15MB) — check mobile budget');

  const fake = { json };
  void fake;
  const skins = json.skins || [];
  const joints = new Set();
  for (const s of skins) for (const j of s.joints) joints.add(json.nodes[j]?.name);
  const clips = [];
  for (const anim of json.animations || []) {
    let dur = 0;
    for (const smp of anim.samplers || []) {
      const acc = (json.accessors || [])[smp.input];
      if (acc?.max) dur = Math.max(dur, acc.max[0]);
    }
    clips.push({ name: anim.name, duration: Number(dur.toFixed(3)) });
  }
  entry.materials = (json.materials || []).length;
  entry.textures = (json.textures || []).length;
  entry.animations = clips.map((c) => c.name);
  if (skins.length > 0) {
    entry.skeleton = { joints: joints.size };
  } else if (category === 'characters') {
    issues.push('Character has no skin/skeleton');
  }

  // Mount bones (characters only; weapons/armor attach in code, not here).
  if (category === 'characters' && skins.length > 0) {
    const missing = REQUIRED_MOUNT_BONES.filter((b) => !joints.has(b));
    entry.rigCompat.missingBones = missing;
    entry.rigCompat.mountBonesOk = missing.length === 0;
    if (missing.length) issues.push(`Missing mount bones: ${missing.join(', ')}`);
  } else {
    entry.rigCompat.mountBonesOk = true;
  }

  // Clip coverage (characters: min combat set required, full set desired).
  if (category === 'characters') {
    const missingMin = MIN_COMBAT_CLIPS.filter((p) => !includesClip(clips, p));
    const missingFull = FULL_CLIP_SET.filter((p) => !includesClip(clips, p));
    entry.rigCompat.missingClips = missingFull;
    entry.rigCompat.minCombatOk = missingMin.length === 0;
    if (missingMin.length) issues.push(`Missing combat clips: ${missingMin.join(', ')}`);
    if (missingFull.length) warnings.push(`Missing nice-to-have clips: ${missingFull.join(', ')} (rig falls back)`);
  }

  // Scale heuristic (joint Y span for characters).
  if (category === 'characters' && joints.size > 0) {
    const { translations } = jointWorldY(json);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of translations.values()) {
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    const h = maxY - minY;
    entry.heightApprox = Number(h.toFixed(2));
    if (!(h >= LIMITS.charHeightMin && h <= LIMITS.charHeightMax)) {
      warnings.push(`Height ${h.toFixed(2)}u outside typical 1.0–3.2u (rig normalizes; verify in preview)`);
    }
  }

  if (entry.materials === 0 && (json.meshes || []).length > 0) {
    warnings.push('Meshes without materials (will render default gray)');
  }

  entry.issues.push(...warnings);
  // Hard issues (anything not from the warnings list) decide invalid.
  const hard = entry.issues.filter((m) => !warnings.includes(m));
  entry.status = hard.length > 0 ? 'invalid' : warnings.length > 0 ? 'partial' : 'validated';
  return entry;
}

function readManifest() {
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    return { version: 1, updatedAt: null, assets: [] };
  }
}

function writeManifest(manifest) {
  mkdirSync(dirname(MANIFEST_PATH), { recursive: true });
  manifest.updatedAt = new Date().toISOString();
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

export function runImport({ file, category, id, checkOnly = false }) {
  const buf = readFileSync(file);
  const entry = validateAsset(buf, basename(file), category);
  const record = {
    id,
    name: id,
    category,
    path: `assets/spark/imported/${id}${extname(file).toLowerCase()}`,
    format: entry.format,
    bytes: entry.bytes,
    materials: entry.materials,
    skeleton: entry.skeleton,
    animations: entry.animations,
    textures: entry.textures,
    status: entry.status,
    issues: entry.issues,
    rigCompat: entry.rigCompat,
    importedAt: new Date().toISOString(),
  };
  if (!checkOnly && (entry.status === 'validated' || entry.status === 'partial')) {
    mkdirSync(join(SPARK, 'imported'), { recursive: true });
    copyFileSync(file, join(ROOT, 'public', record.path));
    const manifest = readManifest();
    manifest.assets = manifest.assets.filter((a) => a.id !== id);
    manifest.assets.push(record);
    writeManifest(manifest);
  }
  return { status: entry.status, entry: record };
}

// ---------------------------------------------------------------- D27.1 environment validation
// validateEnvironmentDir(dir): checks an aether-environment/1 bundle emitted
// by environment-gen.mjs — manifest format/version, file hashes, OBJ UVs,
// GLB TEXCOORD_0 + indices + normals, heightmap stats/slope, splat weight
// sums, scatter bounds/spacing/lane-clearance/height agreement.
// Returns { status: 'PASS'|'FAIL'|'WARNING', checks: [{name,status,detail}] }.
// Legacy per-file validation above is unchanged (back-compat for Stage tests).

const sha256buf = (buf) => createHash('sha256').update(buf).digest('hex');
const binStartOf = (buf) => 20 + buf.readUInt32LE(12) + 8;

export function analyzeObj(text) {
  const positions = []; const uvs = []; const normals = [];
  const faces = []; const materialsUsed = new Set();
  let mtllib = null; let badIndex = 0; let badUv = 0; let missingUvFace = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('mtllib ')) mtllib = line.slice(7).trim();
    else if (line.startsWith('usemtl ')) materialsUsed.add(line.slice(7).trim());
    else if (line.startsWith('v ')) positions.push(line.slice(2).trim().split(/\s+/).map(Number));
    else if (line.startsWith('vt ')) uvs.push(line.slice(3).trim().split(/\s+/).map(Number));
    else if (line.startsWith('vn ')) normals.push(line.slice(3).trim().split(/\s+/).map(Number));
    else if (line.startsWith('f ')) {
      const toks = line.slice(2).trim().split(/\s+/);
      const face = toks.map((tok) => {
        const parts = tok.split('/');
        const vi = Number(parts[0]); const ti = parts.length > 1 && parts[1] !== '' ? Number(parts[1]) : null;
        const ni = parts.length > 2 && parts[2] !== '' ? Number(parts[2]) : null;
        if (ti === null) missingUvFace++;
        if (!(vi >= 1 && vi <= positions.length)) badIndex++;
        if (ti !== null && !(ti >= 1 && ti <= uvs.length)) badIndex++;
        if (ni !== null && !(ni >= 1 && ni <= normals.length)) badIndex++;
        return [vi - 1, ti === null ? -1 : ti - 1];
      });
      if (face.length === 3) faces.push(face);
    }
  }
  let uvMinU = Infinity; let uvMaxU = -Infinity; let uvMinV = Infinity; let uvMaxV = -Infinity;
  for (const [u, v] of uvs) {
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < -1e-4 || u > 1 + 1e-4 || v < -1e-4 || v > 1 + 1e-4) badUv++;
    uvMinU = Math.min(uvMinU, u); uvMaxU = Math.max(uvMaxU, u);
    uvMinV = Math.min(uvMinV, v); uvMaxV = Math.max(uvMaxV, v);
  }
  let degenerateUvTris = 0; let degenerateGeomTris = 0;
  for (const [[a, ta], [b, tb], [c, tc]] of faces) {
    if (ta >= 0 && tb >= 0 && tc >= 0) {
      const [u1, v1] = uvs[ta]; const [u2, v2] = uvs[tb]; const [u3, v3] = uvs[tc];
      const area2 = Math.abs((u2 - u1) * (v3 - v1) - (u3 - u1) * (v2 - v1));
      if (!(area2 > 1e-12)) degenerateUvTris++;
    }
    const A = positions[a]; const B = positions[b]; const C = positions[c];
    if (A && B && C) {
      const ux = B[0] - A[0]; const uy = B[1] - A[1]; const uz = B[2] - A[2];
      const vx = C[0] - A[0]; const vy = C[1] - A[1]; const vz = C[2] - A[2];
      const cx = uy * vz - uz * vy; const cy = uz * vx - ux * vz; const cz = ux * vy - uy * vx;
      if (Math.hypot(cx, cy, cz) < 1e-12) degenerateGeomTris++;
    }
  }
  const finitePos = positions.every((p) => p.length === 3 && p.every(Number.isFinite));
  return {
    verts: positions.length, uvCount: uvs.length, normalCount: normals.length,
    tris: faces.length, materialsUsed: [...materialsUsed], mtllib,
    badIndex, badUv, missingUvFace, degenerateUvTris, degenerateGeomTris, finitePos,
    uvRange: uvs.length ? { minU: uvMinU, maxU: uvMaxU, minV: uvMinV, maxV: uvMaxV } : null,
  };
}

// Minimal 8-bit PNG decoder for environment-gen output (filter 0 rows).
export function decodePng8(buf) {
  if (buf.length < 33 || buf[0] !== 0x89) throw new Error('Not a PNG');
  const width = buf.readUInt32BE(16); const height = buf.readUInt32BE(20);
  const bitDepth = buf[24]; const colorType = buf[25];
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bit depth ${bitDepth}`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error(`Unsupported PNG color type ${colorType}`);
  const idat = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
    if (type === 'IEND') break;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter} on row ${y}`);
    raw.copy(data, y * stride, y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
  }
  return { width, height, colorType, channels, data };
}

function distToSegV(px, py, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function validateEnvironmentDir(dir) {
  const checks = [];
  const add = (name, ok, fail, detail) => {
    checks.push({ name, status: ok ? 'PASS' : fail ? 'FAIL' : 'WARNING', detail });
  };
  const done = () => {
    const status = checks.some((c) => c.status === 'FAIL') ? 'FAIL'
      : checks.some((c) => c.status === 'WARNING') ? 'WARNING' : 'PASS';
    return { status, checks };
  };

  const manifestPath = join(dir, 'environment.manifest.json');
  if (!existsSync(manifestPath)) { add('manifest present', false, true, manifestPath); return done(); }
  let manifest;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); }
  catch (e) { add('manifest parses', false, true, e.message); return done(); }
  add('manifest format', manifest.format === 'aether-environment', true, `format=${manifest.format}`);
  add('manifest version', manifest.formatVersion === 1, true, `formatVersion=${manifest.formatVersion}`);
  add('manifest world dims', manifest.world?.width === 3000 && manifest.world?.height === 2000, true,
    `${manifest.world?.width}x${manifest.world?.height}`);

  // File hashes.
  let hashFails = 0; let hashCount = 0;
  for (const [rel, info] of Object.entries(manifest.files || {})) {
    const p = join(dir, rel);
    if (!existsSync(p)) { hashFails++; continue; }
    hashCount++;
    const buf = readFileSync(p);
    if (buf.length !== info.bytes || sha256buf(buf) !== info.sha256) hashFails++;
  }
  add('manifest file hashes', hashFails === 0, true, `${hashCount} files hashed, ${hashFails} mismatches/missing`);

  // Models: OBJ UVs + GLB TEXCOORD/indices/normals.
  for (const m of manifest.models || []) {
    const objPath = join(dir, m.obj);
    if (!existsSync(objPath)) { add(`${m.id} OBJ present`, false, true, m.obj); continue; }
    const a = analyzeObj(readFileSync(objPath, 'utf8'));
    const uvOk = a.uvCount > 0 && a.uvCount === a.verts && a.badUv === 0 && a.missingUvFace === 0;
    add(`${m.id} OBJ UVs`, uvOk, true, `vt=${a.uvCount} v=${a.verts} tris=${a.tris} badUv=${a.badUv} facesMissingUv=${a.missingUvFace}`);
    add(`${m.id} OBJ indices`, a.badIndex === 0, true, `badIndex=${a.badIndex}`);
    add(`${m.id} OBJ UV degenerates`, a.degenerateUvTris === 0, true, `degenerateUvTris=${a.degenerateUvTris}`);
    add(`${m.id} OBJ geometry`, a.finitePos && a.tris > 0, true, `tris=${a.tris}` +
      (a.degenerateGeomTris ? ` (warning: ${a.degenerateGeomTris} zero-area tris)` : ''));
    if (a.degenerateGeomTris) checks[checks.length - 1].status = 'WARNING';

    const glbPath = join(dir, m.glb);
    if (!existsSync(glbPath)) { add(`${m.id} GLB present`, false, true, m.glb); continue; }
    const buf = readFileSync(glbPath);
    let json;
    try { json = readGlbJson(buf); } catch (e) { add(`${m.id} GLB parses`, false, true, e.message); continue; }
    const bin0 = binStartOf(buf);
    let uvMissing = 0; let countMismatch = 0; let badIdx = 0; let badNrm = 0;
    for (const mesh of json.meshes || []) {
      for (const prim of mesh.primitives || []) {
        const posAcc = (json.accessors || [])[prim.attributes.POSITION];
        const nrmAcc = (json.accessors || [])[prim.attributes.NORMAL];
        const uvAcc = prim.attributes.TEXCOORD_0 !== undefined ? (json.accessors || [])[prim.attributes.TEXCOORD_0] : null;
        if (!posAcc || !uvAcc) { uvMissing++; continue; }
        if (uvAcc.count !== posAcc.count || !nrmAcc || nrmAcc.count !== posAcc.count) countMismatch++;
        const idxAcc = (json.accessors || [])[prim.indices];
        if (idxAcc) {
          const view = (json.bufferViews || [])[idxAcc.bufferView];
          const step = idxAcc.componentType === 5125 ? 4 : 2;
          let maxI = -1;
          for (let i = 0; i < idxAcc.count; i++) {
            const v = step === 4 ? buf.readUInt32LE(bin0 + view.byteOffset + i * 4) : buf.readUInt16LE(bin0 + view.byteOffset + i * 2);
            if (v > maxI) maxI = v;
          }
          if (maxI >= posAcc.count) badIdx++;
        }
        if (nrmAcc) {
          const view = (json.bufferViews || [])[nrmAcc.bufferView];
          for (let i = 0; i < nrmAcc.count; i++) {
            const x = buf.readFloatLE(bin0 + view.byteOffset + i * 12);
            const y = buf.readFloatLE(bin0 + view.byteOffset + i * 12 + 4);
            const z = buf.readFloatLE(bin0 + view.byteOffset + i * 12 + 8);
            if (!Number.isFinite(x + y + z) || Math.hypot(x, y, z) < 0.9 || Math.hypot(x, y, z) > 1.1) { badNrm++; break; }
          }
        }
      }
    }
    add(`${m.id} GLB TEXCOORD_0`, uvMissing === 0, true, `missingUvPrimitives=${uvMissing}`);
    add(`${m.id} GLB attribute counts`, countMismatch === 0, true, `mismatches=${countMismatch}`);
    add(`${m.id} GLB indices in range`, badIdx === 0, true, `badPrimitives=${badIdx}`);
    add(`${m.id} GLB normals unit/finite`, badNrm === 0, true, `badPrimitives=${badNrm}`);
  }

  // Heightmap.
  let heightGrid = null;
  try {
    const hm = decodePng8(readFileSync(join(dir, manifest.heightmap.path)));
    heightGrid = hm;
    add('heightmap dims', hm.width === manifest.heightmap.width && hm.height === manifest.heightmap.height, true, `${hm.width}x${hm.height}`);
    const { min, max } = manifest.heightmap.encoding;
    const toM = (v) => min + (v / 255) * (max - min);
    let mn = Infinity; let mx = -Infinity; let sum = 0; let maxStep = 0;
    for (let i = 0; i < hm.width * hm.height; i++) {
      const v = toM(hm.data[i * hm.channels]);
      if (v < mn) mn = v; if (v > mx) mx = v; sum += v;
    }
    // Neighbor steps in meters (slope sanity).
    for (let y = 0; y < hm.height; y++) for (let x = 0; x < hm.width; x++) {
      const i = (y * hm.width + x) * hm.channels;
      if (x + 1 < hm.width) maxStep = Math.max(maxStep, Math.abs(toM(hm.data[i + hm.channels]) - toM(hm.data[i])));
      if (y + 1 < hm.height) maxStep = Math.max(maxStep, Math.abs(toM(hm.data[i + hm.width * hm.channels]) - toM(hm.data[i])));
    }
    const mean = sum / (hm.width * hm.height);
    add('heightmap relief present', mx - mn > 0.5, true, `min=${mn.toFixed(2)} max=${mx.toFixed(2)} mean=${mean.toFixed(2)}`);
    add('heightmap slope sane', maxStep <= 0.75, maxStep > 2, `max neighbor step=${maxStep.toFixed(3)}m`);
    const st = manifest.heightmap.stats;
    add('heightmap stats match manifest', Math.abs(st.min - mn) < 0.06 && Math.abs(st.max - mx) < 0.06 && Math.abs(st.mean - mean) < 0.06, false,
      `manifest min=${st.min} max=${st.max} mean=${st.mean}`);
  } catch (e) { add('heightmap decodes', false, true, e.message); }

  // Splat.
  try {
    const sp = decodePng8(readFileSync(join(dir, manifest.splat.path)));
    add('splat dims', sp.width === manifest.splat.width && sp.height === manifest.splat.height, true, `${sp.width}x${sp.height}`);
    const moss = decodePng8(readFileSync(join(dir, manifest.splat.mossPath)));
    add('splat moss dims', moss.width === sp.width && moss.height === sp.height, true, `${moss.width}x${moss.height}`);
    // Five weights live across two textures (RGBA + moss gray): combined sum must be 1.
    let maxDev = 0;
    for (let i = 0; i < sp.width * sp.height; i++) {
      const s = (sp.data[i * 4] + sp.data[i * 4 + 1] + sp.data[i * 4 + 2] + sp.data[i * 4 + 3] + moss.data[i * moss.channels]) / 255;
      maxDev = Math.max(maxDev, Math.abs(s - 1));
    }
    add('splat weights sum to 1 (RGBA+moss)', maxDev <= 0.03, true, `max |sum-1|=${maxDev.toFixed(4)}`);
  } catch (e) { add('splat decodes', false, true, e.message); }

  // Layer + model material textures (D27.2/D27.4).
  try {
    const layers = manifest.layerTextures || [];
    add('layer textures count', layers.length === 5, true, `count=${layers.length}`);
    for (const lt of layers) {
      const img = decodePng8(readFileSync(join(dir, lt.path)));
      let mn = Infinity; let mx = -Infinity;
      for (let i = 0; i < img.width * img.height; i++) {
        const v = img.data[i * img.channels];
        if (v < mn) mn = v; if (v > mx) mx = v;
      }
      add(`layer texture ${lt.name}`, img.width === lt.width && img.height === lt.height && mx > mn, true,
        `${img.width}x${img.height} range=${mn}..${mx}`);
    }
  } catch (e) { add('layer textures decode', false, true, e.message); }

  // Model material texture sets (D27.4): 4 families x albedo/normal/rough.
  try {
    const mats = manifest.materialTextures || [];
    add('material textures families', mats.length === 4, true, `count=${mats.length}`);
    for (const mt of mats) {
      for (const kind of ['albedo', 'normal', 'rough']) {
        const img = decodePng8(readFileSync(join(dir, mt[kind])));
        add(`material texture ${mt.family}-${kind}`, img.width === 256 && img.height === 256, true, `${img.width}x${img.height}`);
      }
    }
  } catch (e) { add('material textures decode', false, true, e.message); }

  // Scatter.
  try {
    const scatter = JSON.parse(readFileSync(join(dir, manifest.scatter.path), 'utf8'));
    add('scatter format/version', String(scatter.format || '').endsWith('/scatter') && scatter.formatVersion === 1, true,
      `${scatter.format} v${scatter.formatVersion}, seed=${scatter.seed}`);
    const items = scatter.items || [];
    let outOfBounds = 0; let nanItems = 0;
    for (const it of items) {
      if (!(it.x >= 0 && it.x <= 3000 && it.z >= 0 && it.z <= 2000)) outOfBounds++;
      if (![it.x, it.z, it.y, it.r, it.s].every(Number.isFinite)) nanItems++;
    }
    add('scatter items in bounds', outOfBounds === 0 && nanItems === 0, true, `${items.length} items, outOfBounds=${outOfBounds} nonFinite=${nanItems}`);

    // Lane clearance per category metadata.
    const lanes = manifest.lanes || scatter.exclusions?.lanes || {};
    const laneOf = (x, z) => {
      let best = Infinity;
      for (const lane of Object.values(lanes)) {
        for (let i = 0; i + 1 < lane.length; i++) best = Math.min(best, distToSegV(x, z, lane[i].x, lane[i].y, lane[i + 1].x, lane[i + 1].y));
      }
      return best;
    };
    let laneViolations = 0;
    for (const it of items) {
      const need = scatter.categories?.[it.c]?.laneClear || 0;
      if (need > 0 && laneOf(it.x, it.z) < need - 1e-6) laneViolations++;
    }
    add('scatter lane clearance', laneViolations === 0, true, `violations=${laneViolations}`);

    // Min spacing within category.
    let spacingViolations = 0;
    const byCat = new Map();
    for (const it of items) { if (!byCat.has(it.c)) byCat.set(it.c, []); byCat.get(it.c).push(it); }
    for (const [cat, list] of byCat) {
      const minD = scatter.categories?.[cat]?.minDist || 0;
      if (!minD) continue;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        if (Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z) < minD - 1e-6) spacingViolations++;
      }
    }
    add('scatter min spacing', spacingViolations === 0, true, `violations=${spacingViolations}`);

    // Height agreement with heightmap (nearest sample).
    if (heightGrid) {
      const { min, max } = manifest.heightmap.encoding;
      let worst = 0;
      for (const it of items) {
        const gx = Math.min(heightGrid.width - 1, Math.max(0, Math.round((it.x / 3000) * heightGrid.width - 0.5)));
        const gzRow = Math.min(heightGrid.height - 1, Math.max(0, Math.round((1 - it.z / 2000) * heightGrid.height - 0.5)));
        const enc = heightGrid.data[(gzRow * heightGrid.width + gx) * heightGrid.channels];
        const hv = min + (enc / 255) * (max - min);
        worst = Math.max(worst, Math.abs(hv - it.y));
      }
      add('scatter y matches heightmap', worst <= 0.25, worst > 0.5, `worst |Δy|=${worst.toFixed(3)}m`);
    }
  } catch (e) { add('scatter parses', false, true, e.message); }

  return done();
}

// ---------------------------------------------------------------- D28.2 appearances validation
export const VALID_RACES = ['human', 'elf', 'dwarf', 'orc', 'astral'];
export const VALID_HERO_IDS = ['valkyrie', 'ignis', 'shadow', 'titan', 'hawk'];

export function validateAppearances(filePath) {
  const checks = [];
  const add = (name, ok, fail, detail) => checks.push({ name, status: ok ? 'PASS' : fail ? 'FAIL' : 'WARNING', detail });
  let manifest;
  try { manifest = JSON.parse(readFileSync(filePath, 'utf8')); }
  catch (e) { add('appearances manifest parses', false, true, e.message); return done(); }
  add('appearances format', manifest.format === 'aether-appearances', true, `format=${manifest.format}`);
  add('appearances schemaVersion', manifest.schemaVersion === 1, true, `schemaVersion=${manifest.schemaVersion}`);
  const races = manifest.races || [];
  add('races list complete', VALID_RACES.every((r) => races.includes(r)), true, races.join(','));
  const seen = new Set();
  let dup = 0; let badRace = 0; let badHero = 0; let validatedCount = 0; let plannedCount = 0;
  for (const a of manifest.appearances || []) {
    if (seen.has(a.appearanceId)) dup++;
    seen.add(a.appearanceId);
    if (!VALID_RACES.includes(a.raceId)) badRace++;
    if (!VALID_HERO_IDS.includes(a.heroId)) badHero++;
    if (a.status === 'validated') validatedCount++;
    if (a.status === 'planned') plannedCount++;
    if (a.status === 'validated') {
      const glbPath = join(ROOT, 'public', a.glb || '');
      if (!a.glb || !existsSync(glbPath)) { add(`${a.appearanceId} GLB exists`, false, true, a.glb || 'null'); continue; }
      const buf = readFileSync(glbPath);
      const sum = 'sha256:' + createHash('sha256').update(buf).digest('hex');
      add(`${a.appearanceId} checksum matches`, a.checksum === sum, true, String(a.checksum).slice(0, 23));
      try {
        const json = readGlbJson(buf);
        const joints = new Set();
        for (const s of json.skins || []) for (const ji of s.joints || []) joints.add(json.nodes[ji]?.name);
        const missing = REQUIRED_MOUNT_BONES.filter((b) => !joints.has(b));
        const clips = (json.animations || []).map((x) => x.name);
        add(`${a.appearanceId} mount bones`, missing.length === 0, true, missing.join(',') || `${joints.size} joints`);
        add(`${a.appearanceId} combat clips`, MIN_COMBAT_CLIPS.every((c) => clips.some((n) => n.toLowerCase().includes(c))), true, clips.join(','));
        add(`${a.appearanceId} textures count`, (json.textures || []).length >= (a.requiredTextures || 0), true, `textures=${(json.textures || []).length} required=${a.requiredTextures || 0}`);
      } catch (e) { add(`${a.appearanceId} GLB parses`, false, true, e.message); }
    }
  }
  add('appearance ids unique', dup === 0, true, `${seen.size} unique`);
  add('race ids valid', badRace === 0, true, `invalid=${badRace}`);
  add('hero ids valid', badHero === 0, true, `invalid=${badHero}`);
  add('at least one validated appearance', validatedCount > 0, false, `validated=${validatedCount} planned=${plannedCount}`);
  function done() {
    const status = checks.some((c) => c.status === 'FAIL') ? 'FAIL' : checks.some((c) => c.status === 'WARNING') ? 'WARNING' : 'PASS';
    return { status, checks };
  }
  return done();
}
// CLI
const invoked = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invoked) {
  const args = process.argv.slice(2);
  const get = (name) => {
    const a = args.find((x) => x.startsWith(`--${name}=`));
    return a ? a.slice(name.length + 3) : undefined;
  };
  const appFile = get('appearances');
  if (appFile) {
    if (!existsSync(appFile)) { console.error('Appearances manifest not found: ' + appFile); process.exit(2); }
    const res = validateAppearances(appFile);
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.status === 'FAIL' ? 1 : 0);
  }
  const envDir = get('environment-dir');
  if (envDir) {
    if (!existsSync(envDir)) { console.error(`Environment dir not found: ${envDir}`); process.exit(2); }
    const res = validateEnvironmentDir(envDir);
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.status === 'FAIL' ? 1 : 0);
  }
  const file = args.find((x) => !x.startsWith('--'));
  if (!file || !get('category') || !get('id')) {
    console.error('Usage: node tools/spark/validate.mjs <file> --category=<cat> --id=<id> [--check-only]');
    process.exit(2);
  }
  if (!existsSync(file)) {
    console.error(`File not found: ${file}`);
    process.exit(2);
  }
  const res = runImport({ file, category: get('category'), id: get('id'), checkOnly: args.includes('--check-only') });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.status === 'invalid' ? 1 : 0);
}
