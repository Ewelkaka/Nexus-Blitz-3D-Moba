// Unity Spark asset validator + manifest writer (Node, no dependencies).
// Usage:
//   node tools/spark/validate.mjs <file> --category=characters --id=valkyrie-v2 [--check-only]
// Exit 0 prints JSON { status, entry } / { status, issues }.
// Statuses: validated | partial | invalid | unverified (FBX: magic only).
// Only `validated` entries are eligible for in-game override (behind a flag).

import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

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

// CLI
const invoked = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invoked) {
  const args = process.argv.slice(2);
  const get = (name) => {
    const a = args.find((x) => x.startsWith(`--${name}=`));
    return a ? a.slice(name.length + 3) : undefined;
  };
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
