// Hero asset acceptance check (Stage D10): validates a hero GLB against the
// CharacterRig import contract + manifest entry. Reusable for every hero.
// Usage: node tools/spark/check-hero.mjs <heroId> <glbPath>
// Exit 0 = PASS, 1 = FAIL. Tested against valkyrie-v2 (PASS baseline).
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const CLIPS = ['Idle', 'Walk', 'Run', 'Attack', 'Hit', 'Death', 'Victory'];
let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
};

const [heroId, glbPath] = process.argv.slice(2);
if (!heroId || !glbPath) {
  console.error('usage: node tools/spark/check-hero.mjs <heroId> <glbPath>');
  process.exit(2);
}
if (!existsSync(glbPath)) {
  console.log(`FAIL  file present [missing: ${glbPath}]`);
  process.exit(1);
}

// 1. Official validator (check-only: never writes).
try {
  execSync(`node tools/spark/validate.mjs "${glbPath}" --category=characters --id=${heroId}-v1 --check-only`, { stdio: 'pipe' });
  check('validate.mjs check-only', true);
} catch (e) {
  check('validate.mjs check-only', false, 'see validator output');
}

// 2. Structural contract from GLB JSON.
const buf = readFileSync(glbPath);
const fail = (why) => { check('GLB container', false, why); };
if (buf.readUInt32LE(0) !== 0x46546c67) { fail('not a GLB'); }
else {
  check('GLB container', true);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
  const acc = json.accessors || [];
  let tris = 0;
  for (const m of json.meshes || []) {
    for (const p of m.primitives) {
      tris += p.indices !== undefined ? (acc[p.indices].count || 0) / 3 : (acc[p.attributes.POSITION].count || 0) / 3;
    }
  }
  tris = Math.round(tris);
  check('mesh present', (json.meshes || []).length > 0);
  check('tri budget 5k-120k', tris >= 5000 && tris <= 120000, `${tris} tris`);
  const joints = new Set();
  for (const s of json.skins || []) for (const j of s.joints || []) joints.add(json.nodes[j]?.name);
  check('skinned (30+ joints)', joints.size >= 30, `${joints.size} joints`);
  const clips = (json.animations || []).map((a) => a.name || '');
  for (const c of CLIPS) check(`clip ~${c}`, clips.some((n) => n.toLowerCase().includes(c.toLowerCase())));
  const mats = json.materials || [];
  check('materials present', mats.length > 0, `${mats.length} mats`);
  const hasMap = (m) => {
    const p = m.pbrMetallicRoughness || {};
    return !!(p.baseColorTexture || p.metallicRoughnessTexture || m.normalTexture || m.occlusionTexture || m.emissiveTexture);
  };
  const mapped = mats.filter(hasMap).length;
  check('PBR maps present', mapped > 0, `${mapped}/${mats.length} mapped`);
}

// 3. Manifest entry (informational: warns, never fails — import order varies).
try {
  const man = JSON.parse(readFileSync('public/assets/spark/manifest/manifest.json', 'utf8'));
  const hit = (man.assets || []).find((a) => a.id.startsWith(`${heroId}-`) && a.category === 'characters');
  console.log(hit ? `INFO  manifest entry: ${hit.id} [${hit.status}]` : `INFO  no manifest entry yet for ${heroId}-* (add on import)`);
} catch {
  console.log('INFO  manifest unreadable (unexpected)');
}

console.log(failures === 0 ? 'HERO CHECK PASSED' : `${failures} HERO CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
