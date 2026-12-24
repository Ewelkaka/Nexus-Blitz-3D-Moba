// D28.2 light tests: appearance resolver (web, pure), manifest validation,
// and Valkyrie V2 rig/animation compatibility read straight from the GLB.
// No rendering, no heavy loads.
// Run: npm test (tests/run.mjs, CWD=tests).
// @ts-ignore tsx resolves .mjs siblings fine
import { normalizeRace, resolveAppearance, sparkModelForRace, RACE_IDS } from '../game/sparkAssets';
// @ts-ignore tsx resolves .mjs siblings fine
import { validateAppearances, REQUIRED_MOUNT_BONES } from '../tools/spark/validate.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const appearances = JSON.parse(readFileSync(join(ROOT, 'public/assets/spark/manifest/appearances.json'), 'utf8'));
const sparkManifest = JSON.parse(readFileSync(join(ROOT, 'public/assets/spark/manifest/manifest.json'), 'utf8'));

// 1. Race normalization: unknown/missing -> human, known pass through.
check('normalizeRace unknown -> human', normalizeRace('bogus') === 'human' && normalizeRace(null) === 'human' && normalizeRace(undefined) === 'human');
check('normalizeRace known', RACE_IDS.every((r) => normalizeRace(r) === r), RACE_IDS.join(','));

// 2. Resolver: every race now has its own validated slot (D28.3); unknown hero -> null.
{
  const human = resolveAppearance('valkyrie', 'human', appearances);
  check('valkyrie+human resolves validated', human?.appearanceId === 'valkyrie-human' && human.status === 'validated' && !!human.glb, human?.glb ?? 'null');
  for (const race of ['elf', 'dwarf', 'orc', 'astral'] as const) {
    const r = resolveAppearance('valkyrie', race, appearances);
    check(`valkyrie+${race} resolves own validated variant`, r?.appearanceId === `valkyrie-${race}` && r.status === 'validated' && r.glb === `assets/spark/imported/valkyrie-${race}.glb`, r?.appearanceId ?? 'null');
  }
  check('unknown hero -> null', resolveAppearance('ignis', 'elf', appearances) === null);
  check('null manifest -> null', resolveAppearance('valkyrie', 'human', null) === null);
}

// 3. sparkModelForRace respects the opt-in flag (off by default in node: no localStorage).
{
  const url = sparkModelForRace('valkyrie', 'elf', appearances, sparkManifest);
  check('spark opt-in off -> null (shipped fallback kept)', url === null, String(url));
}

// 4. Manifest validation through the production validator.
{
  const res = validateAppearances(join(ROOT, 'public/assets/spark/manifest/appearances.json'));
  check('appearances manifest validates PASS', res.status === 'PASS', `${res.status}, ${res.checks.length} checks`);
}

// 5. Valkyrie V2 rig/animation compatibility read directly from the GLB binary.
{
  const buf = readFileSync(join(ROOT, 'public/assets/spark/imported/valkyrie-v2.glb'));
  const jlen = buf.readUInt32LE(12);
  const j = JSON.parse(buf.toString('utf8', 20, 20 + jlen));
  const joints = new Set<string>();
  for (const s of j.skins || []) for (const ji of s.joints || []) joints.add(j.nodes[ji]?.name);
  const missing = REQUIRED_MOUNT_BONES.filter((b: string) => !joints.has(b));
  check('valkyrie-v2 mount bones complete', missing.length === 0, `${joints.size} distinct joints`);
  const clipNames = (j.animations || []).map((a: any) => a.name);
  check('valkyrie-v2 clips = expected 7', JSON.stringify([...clipNames].sort()) === JSON.stringify(['Attack_Sword_Slash', 'Death', 'HitRecieve', 'Idle_Sword', 'Run', 'Victory_Wave', 'Walk']), clipNames.join(','));
  // Every animation channel targets a node that exists (shared-rig requirement).
  const nodeNames = new Set((j.nodes || []).map((n: any) => n.name).filter(Boolean));
  let missingTargets = 0;
  for (const a of j.animations || []) for (const ch of a.channels || []) {
    const nm = j.nodes[ch.target.node]?.name;
    if (!nm || !nodeNames.has(nm)) missingTargets++;
  }
  check('valkyrie-v2 animation targets exist', missingTargets === 0, `channels checked`);
  check('valkyrie-v2 textures present', (j.textures || []).length === 18, `${(j.textures || []).length} textures`);
}

// 6. Externalized variant textures (D28.3.1): every image uri resolves to a
// real file under public/assets/spark/imported/ and its name carries the
// sha256 prefix of its bytes; no variant embeds image data anymore.
{
  const { createHash } = await import('node:crypto');
  for (const race of ['elf', 'dwarf', 'orc', 'astral'] as const) {
    const buf = readFileSync(join(ROOT, `public/assets/spark/imported/valkyrie-${race}.glb`));
    const jlen = buf.readUInt32LE(12);
    const j = JSON.parse(buf.toString('utf8', 20, 20 + jlen));
    let ok = (j.images || []).length === 18;
    for (const im of j.images || []) {
      if (im.bufferView !== undefined || !im.uri) { ok = false; break; }
      const p = join(ROOT, 'public/assets/spark/imported', im.uri);
      if (!existsSync(p)) { ok = false; break; }
      const h = createHash('sha256').update(readFileSync(p)).digest('hex');
      if (!im.uri.includes(h.slice(0, 12))) { ok = false; break; }
    }
    check(`valkyrie-${race} external textures resolve`, ok, `${(j.images || []).length} images`);
  }
}

// 6. D28.3 variants: same rig/animations, different proportions (not recolors).
{
  const sizeOf = (file: string) => {
    const buf = readFileSync(join(ROOT, file));
    const jlen = buf.readUInt32LE(12);
    const j = JSON.parse(buf.toString('utf8', 20, 20 + jlen));
    const mn = [Infinity, Infinity, Infinity]; const mx = [-Infinity, -Infinity, -Infinity];
    for (const m of j.meshes) for (const p of m.primitives) {
      const a = j.accessors[p.attributes.POSITION];
      for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], a.min[k]); mx[k] = Math.max(mx[k], a.max[k]); }
    }
    return {
      size: mx.map((v, i) => +(v - mn[i]).toFixed(2)),
      anims: (j.animations || []).map((a: any) => a.name).sort(),
      meshes: j.meshes.length,
    };
  };
  const base = sizeOf('public/assets/spark/imported/valkyrie-v2.glb');
  const expectedAnims = ['Attack_Sword_Slash', 'Death', 'HitRecieve', 'Idle_Sword', 'Run', 'Victory_Wave', 'Walk'];
  for (const race of ['elf', 'dwarf', 'orc', 'astral'] as const) {
    const v = sizeOf(`public/assets/spark/imported/valkyrie-${race}.glb`);
    const differs = v.size.some((s, i) => Math.abs(s - base.size[i]) > 0.05);
    check(`valkyrie-${race} proportions differ`, differs, `size=${v.size.join('x')} vs base ${base.size.join('x')}`);
    check(`valkyrie-${race} shares animation set`, JSON.stringify(v.anims) === JSON.stringify(expectedAnims) && v.meshes === base.meshes + 1,
      `${v.anims.length} anims, ${v.meshes} meshes`);
  }
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
