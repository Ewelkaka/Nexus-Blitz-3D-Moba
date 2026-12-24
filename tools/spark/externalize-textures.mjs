// D28.3.1: externalize embedded GLB textures into shared files.
// Reads a GLB, extracts every embedded image to a shared folder under a
// content-hash name (deduplicated across variants), and rewrites the GLB
// to reference them by relative URI. Geometry, rigs, animations and
// materials are preserved byte-for-byte except bufferView offsets.
// The input file is never modified unless --in and --out are the same path
// (callers are expected to back up first).
//
// Usage: node tools/spark/externalize-textures.mjs
//          --in=<glb> --out=<glb> --texdir=<abs-or-rel-dir> --uri-prefix=textures/valkyrie

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (!invoked) process.exit(0);

const args = process.argv.slice(2);
const get = (name) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : null;
};
const inPath = get('in');
const outPath = get('out') || inPath;
const texDir = get('texdir') || 'public/assets/spark/imported/textures/valkyrie';
const uriPrefix = (get('uri-prefix') || 'textures/valkyrie').replace(/\\/g, '/');
if (!inPath) { console.error('usage: --in=<glb> [--out=<glb>] [--texdir=<dir>] [--uri-prefix=<uri>]'); process.exit(2); }

const buf = readFileSync(inPath);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
const binStart = 20 + jsonLen + 8;
const bin = buf.subarray(binStart);

// Extract images (dedupe by content hash).
mkdirSync(texDir, { recursive: true });
const hashToFile = new Map();
const imageViewIdx = new Set((json.images || []).map((im) => im.bufferView).filter((v) => v !== undefined));
for (const img of json.images || []) {
  if (img.uri || img.bufferView === undefined) continue;
  const view = json.bufferViews[img.bufferView];
  const bytes = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const hash = createHash('sha256').update(bytes).digest('hex');
  let file = hashToFile.get(hash);
  if (!file) {
    const ext = (img.mimeType || 'image/png').includes('png') ? 'png' : 'jpg';
    file = `valkyrie-tex-${hash.slice(0, 12)}.${ext}`;
    const dest = join(texDir, file);
    if (!existsSync(dest)) writeFileSync(dest, bytes);
    hashToFile.set(hash, file);
  }
  img.uri = `${uriPrefix}/${file}`;
  delete img.bufferView;
}

// Rebuild BIN without image bufferViews, remapping accessor view indices.
const viewRemap = new Map();
const newViews = [];
const chunks = [];
let offset = 0;
json.bufferViews.forEach((view, vi) => {
  if (view.buffer !== 0) throw new Error(`bufferView ${vi}: unsupported buffer ${view.buffer}`);
  const isImageView = imageViewIdx.has(vi);
  if (isImageView) { viewRemap.set(vi, -1); return; }
  const data = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  const nv = { buffer: 0, byteOffset: offset, byteLength: view.byteLength };
  if (view.byteStride) nv.byteStride = view.byteStride;
  if (view.target !== undefined) nv.target = view.target;
  if (view.name) nv.name = view.name;
  chunks.push(Buffer.from(data));
  viewRemap.set(vi, newViews.length);
  newViews.push(nv);
  offset += view.byteLength;
});
for (const acc of json.accessors || []) {
  if (acc.bufferView === undefined) continue;
  const nv = viewRemap.get(acc.bufferView);
  if (nv === undefined || nv < 0) throw new Error(`accessor references removed/external view ${acc.bufferView}`);
  acc.bufferView = nv;
}
json.bufferViews = newViews;
const newBin = Buffer.concat(chunks);
json.buffers = [{ byteLength: newBin.length }];

// Serialize GLB.
const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
const total = 12 + 8 + jsonBuf.length + jsonPad + 8 + newBin.length;
const out = Buffer.alloc(total);
out.write('glTF', 0, 'ascii');
out.writeUInt32LE(2, 4);
out.writeUInt32LE(total, 8);
out.writeUInt32LE(jsonBuf.length + jsonPad, 12);
out.writeUInt32LE(0x4e4f534a, 16);
jsonBuf.copy(out, 20);
for (let i = 0; i < jsonPad; i++) out[20 + jsonBuf.length + i] = 0x20;
const binOff = 20 + jsonBuf.length + jsonPad;
out.writeUInt32LE(newBin.length, binOff);
out.writeUInt32LE(0x004e4942, binOff + 4);
newBin.copy(out, binOff + 8);
writeFileSync(outPath, out);
console.log(`EXTERNALIZED ${basename(inPath)}: ${(buf.length / 1048576).toFixed(2)} MB -> ${(out.length / 1048576).toFixed(2)} MB, ${hashToFile.size} unique textures in ${texDir}`);
