// D27.1 Environment Generator V2: UVs on all 11 shared models, classic
// output compatibility, heightfield flattening, splat sums, deterministic
// scatter, and full-bundle validation of a fresh temp build.
// Run: npm test (tests/run.mjs, CWD=tests).
// @ts-ignore tsx resolves .mjs siblings fine
import { buildAllModels, flattenPart, assignUvs, emitObj, emitGlb } from '../tools/spark/dressing-gen.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import { analyzeObj, validateEnvironmentDir } from '../tools/spark/validate.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import {
  ENV_SEED, sampleHeight, splatWeights, distToLane, generateScatter,
  SCATTER_CATEGORIES, buildEnvironment,
} from '../tools/spark/environment-gen.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const models = buildAllModels();
const ids = Object.keys(models);

// 1. UVs: present, aligned, finite, in [0,1], no degenerate UV triangles, deterministic.
{
  check('11 models registered', ids.length === 11, ids.join(','));
  for (const id of ids) {
    let ok = true; let detail = '';
    for (const part of (models as any)[id].parts) {
      const flat = flattenPart(part);
      const uvs = assignUvs(flat);
      const uvs2 = assignUvs(flat);
      if (JSON.stringify(uvs) !== JSON.stringify(uvs2)) { ok = false; detail = 'non-deterministic'; break; }
      if (uvs.length !== flat.positions.length) { ok = false; detail = 'count mismatch'; break; }
      for (const [u, v] of uvs) {
        if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) { ok = false; detail = `uv out of range ${u},${v}`; break; }
      }
      if (!ok) break;
      for (const [a, b, c] of flat.tris) {
        const [u1, v1] = uvs[a]; const [u2, v2] = uvs[b]; const [u3, v3] = uvs[c];
        const area2 = Math.abs((u2 - u1) * (v3 - v1) - (u3 - u1) * (v2 - v1));
        if (!(area2 > 1e-12)) { ok = false; detail = 'degenerate UV tri'; break; }
      }
      if (!ok) break;
    }
    check(`${id} UVs valid`, ok, detail);
  }
}

// 2. Classic output unchanged (opt-in UV): no vt lines / no TEXCOORD_0 by default.
{
  const obj = emitObj((models as any)['env-tree'], 'env-tree.mtl');
  check('classic OBJ has no vt', !obj.split('\n').some((l: string) => l.startsWith('vt ')));
  const glb: any = Buffer.from(emitGlb((models as any)['env-tree'], 'env-tree'));
  const jlen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.toString('utf8', 20, 20 + jlen));
  check('classic GLB has no TEXCOORD_0', json.meshes.every((m: any) => m.primitives.every((p: any) => p.attributes.TEXCOORD_0 === undefined)));
}

// 3. UV output: OBJ parses clean, GLB carries TEXCOORD_0 aligned with POSITION.
{
  const obj = emitObj((models as any)['env-rock'], 'env-rock.mtl', { uv: true });
  const a = analyzeObj(obj);
  check('UV OBJ analyzes clean', a.uvCount === a.verts && a.badIndex === 0 && a.badUv === 0 && a.missingUvFace === 0 && a.degenerateUvTris === 0,
    `vt=${a.uvCount} v=${a.verts} tris=${a.tris}`);
  const glb: any = Buffer.from(emitGlb((models as any)['env-tree'], 'env-tree', { uv: true }));
  const jlen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.toString('utf8', 20, 20 + jlen));
  let ok = true;
  for (const m of json.meshes) for (const p of m.primitives) {
    const pos = json.accessors[p.attributes.POSITION];
    const uv = p.attributes.TEXCOORD_0 !== undefined ? json.accessors[p.attributes.TEXCOORD_0] : null;
    if (!uv || uv.type !== 'VEC2' || uv.count !== pos.count) ok = false;
  }
  check('UV GLB TEXCOORD_0 aligned', ok);
}

// 4. Heightfield: deterministic, bounded, flattened on gameplay surfaces.
{
  check('height deterministic', sampleHeight(777, 1234) === sampleHeight(777, 1234));
  check('height flat at boss/mid', Math.abs(sampleHeight(1500, 1000)) < 1e-9, `${sampleHeight(1500, 1000)}`);
  check('height flat at blue base', Math.abs(sampleHeight(200, 1000)) < 1e-9, `${sampleHeight(200, 1000)}`);
  check('height flat on mid lane', Math.abs(sampleHeight(900, 1000)) < 1e-9, `${sampleHeight(900, 1000)}`);
  let bounded = true; let relief = 0;
  for (let x = 0; x <= 3000; x += 200) for (let z = 0; z <= 2000; z += 200) {
    const h = sampleHeight(x, z);
    if (!(h >= -4 && h <= 4)) bounded = false;
    relief = Math.max(relief, Math.abs(h));
  }
  check('height bounded + relief exists off-lane', bounded && relief > 0.5, `maxAbs=${relief.toFixed(2)}`);
}

// 5. Splat weights: normalized per texel across all 5 layers.
{
  let ok = true;
  for (let x = 100; x <= 2900; x += 173) for (let z = 100; z <= 1900; z += 149) {
    const w = splatWeights(x, z, 0.25);
    const sum = w.reduce((s: number, v: number) => s + v, 0);
    if (Math.abs(sum - 1) > 1e-9 || w.some((v: number) => v < 0 || v > 1)) ok = false;
  }
  check('splat weights sum to 1', ok);
}

// 6. Scatter: deterministic, bounded, lane-clear, all categories populated.
{
  const s1 = generateScatter(ENV_SEED);
  const s2 = generateScatter(ENV_SEED);
  check('scatter deterministic', JSON.stringify(s1) === JSON.stringify(s2), `${s1.items.length} items`);
  let ok = true;
  for (const it of s1.items) {
    if (!(it.x >= 0 && it.x <= 3000 && it.z >= 0 && it.z <= 2000)) ok = false;
    const need = (SCATTER_CATEGORIES as any)[it.c]?.laneClear || 0;
    if (need > 0 && distToLane(it.x, it.z) < need - 1e-9) ok = false;
  }
  check('scatter bounds + lane clearance', ok);
  for (const cat of Object.keys(SCATTER_CATEGORIES)) {
    const target = (SCATTER_CATEGORIES as any)[cat].target;
    if (target > 0) check(`scatter ${cat} populated`, s1.categories[cat].placed > 0, `${s1.categories[cat].placed}/${target}`);
  }
}

// 7. Fresh bundle build validates PASS end-to-end.
{
  const dir = mkdtempSync(join(tmpdir(), 'aether-envgen-'));
  try {
    buildEnvironment(dir);
    const res = validateEnvironmentDir(dir);
    const failed = res.checks.filter((c: any) => c.status === 'FAIL');
    check('fresh bundle validates PASS', res.status === 'PASS', `${res.status}, ${res.checks.length} checks` +
      (failed.length ? `; failing: ${failed.map((c: any) => c.name).join(' | ')}` : ''));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
