// Rig asset tests: every clip and graft bone the code references must exist
// in the real GLB files. Guards the exact bug class fixed in Stage 16
// (grafts pointing at non-existent bones, clips that files lack).
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-rig-test.ts
// from ..
import { existsSync, readFileSync } from 'node:fs';

const DIR = '../public/models';
const SRC = '../UnitModels.tsx';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

function glbJson(file: string, dir: string = DIR): any {
  const buf = readFileSync(`${dir}/${file}`);
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + len));
}

function jointsOf(json: any): Set<string> {
  const out = new Set<string>();
  for (const skin of json.skins || []) {
    for (const j of skin.joints) out.add(json.nodes[j]?.name);
  }
  return out;
}

function clipNames(json: any): string[] {
  return (json.animations || []).map((a: any) => a.name as string);
}

// Same substring rule as CharacterRig's pickClip.
function hasClip(json: any, pref: string): boolean {
  return clipNames(json).some((n) => n.toLowerCase().includes(pref.toLowerCase()));
}

const valk = glbJson('valkyrie.glb');
const melee = glbJson('melee.glb');
const ranged = glbJson('ranged.glb');
const boss = glbJson('boss.glb');
const V2DIR = '../public/assets/spark/imported';
const V2URL = '/assets/spark/imported/valkyrie-v2.glb';
// Licensed RFA derivative: absent on public-only checkouts (Stage D9).
// Skip loudly (never silently green) when the private install is missing.
const V2_PRESENT = existsSync(`${V2DIR}/valkyrie-v2.glb`);
if (!V2_PRESENT) console.log('SKIP  v2 checks (licensed valkyrie-v2.glb not installed; see docs/PRIVATE_ART_SETUP.md)');
const v2 = V2_PRESENT ? glbJson('valkyrie-v2.glb', V2DIR) : null;

// 1. Valkyrie champion slots (UnitModels ValkyrieModel)
for (const pref of ['Idle_Sword', 'Walk', 'Run', 'Sword_Slash', 'Death', 'Interact', 'HitRecieve', 'Roll', 'Wave']) {
  check(`valkyrie clip '${pref}'`, hasClip(valk, pref));
}

// 2. Minion slots
for (const pref of ['Idle_Sword', 'Idle', 'Walk', 'Sword_Slash', 'Death', 'HitRecieve']) {
  check(`melee clip '${pref}'`, hasClip(melee, pref));
}
for (const pref of ['Attacking_Idle', 'Idle', 'Walk', 'Dagger_Attack', 'Death', 'RecieveHit']) {
  check(`ranged clip '${pref}'`, hasClip(ranged, pref));
}

// 3. Boss slots
for (const pref of ['ZombieIdle', 'ZombieWalk', 'ZombieBite']) {
  check(`boss clip '${pref}'`, hasClip(boss, pref));
}

// 3b. Valkyrie V2 slots (spark opt-in model; D5-verified set)
if (v2) {
  for (const pref of ['Idle_Sword', 'Walk', 'Run', 'Attack_Sword_Slash', 'Death', 'HitRecieve', 'Victory_Wave']) {
    check(`v2 clip '${pref}'`, hasClip(v2, pref));
  }
  check('v2 is skinned + textured', (v2.skins?.length ?? 0) > 0 && (v2.images?.length ?? 0) > 0,
    `${v2.skins?.length ?? 0} skins, ${v2.images?.length ?? 0} images`);
}

// 4. Every graft bone literal in UnitModels exists in its model's skeleton.
const src = readFileSync(SRC, 'utf8');
const modelOfBone = (index: number): string => {
  // Attribute by nearest preceding model URL in source order.
  const urls = ['melee.glb', 'ranged.glb', 'valkyrie.glb', 'boss.glb'];
  let best = 'valkyrie.glb';
  let bestPos = -1;
  for (const u of urls) {
    const p = src.lastIndexOf(u, index);
    if (p > bestPos) {
      bestPos = p;
      best = u;
    }
  }
  return best;
};
// MinionModel picks the URL dynamically; resolve melee-vs-ranged grafts by
// their section: grafts before the "// Valkyrie grafts" marker belong to
// minions (melee uses LowerArm/Head, ranged uses Torso/Head).
const jsons: Record<string, any> = {
  'valkyrie.glb': valk,
  'melee.glb': melee,
  'ranged.glb': ranged,
  'boss.glb': boss,
};
const jointsCache: Record<string, Set<string>> = {};
const jointsFor = (f: string) => (jointsCache[f] ??= jointsOf(jsons[f]));
const valkMarker = src.indexOf('// Valkyrie grafts');
let graftTotal = 0;
let graftOk = 0;
const missing: string[] = [];
for (const m of src.matchAll(/bone: '([^']+)'/g)) {
  graftTotal++;
  const bone = m[1];
  const idx = m.index ?? 0;
  let candidates: string[];
  if (idx < valkMarker) {
    // MinionModel section: melee grafts vs ranged grafts by bone family.
    candidates = bone === 'Torso' || (bone === 'Head' && src.lastIndexOf('rgCloak', idx) > src.lastIndexOf('mmShield', idx))
      ? ['ranged.glb']
      : ['melee.glb'];
    if (bone === 'Head') candidates = ['melee.glb', 'ranged.glb'];
  } else {
    candidates = [modelOfBone(idx)];
  }
  const ok = candidates.some((f) => jointsFor(f).has(bone));
  if (ok) graftOk++;
  else missing.push(`${bone} (expected in ${candidates.join('/')})`);
}
check(`all ${graftTotal} graft bones exist`, missing.length === 0, missing.join('; '));

// 5. Skeletons are skinned and non-trivial
for (const [name, json] of Object.entries(jsons)) {
  check(`${name} has skin + joints`, (json.skins?.length ?? 0) > 0 && jointsFor(name).size >= 30,
    `${jointsFor(name).size} joints`);
}

// 6. Every real material maps to an intentional PBR finish (no silent default,
// no plastic look left behind). Boss uses the textured branch (mapped=true).
import { glbFinish } from '../game/materials';
{
  const DEFAULT = JSON.stringify({ roughness: 0.7, metalness: 0.05, envMapIntensity: 0.8 });
  const files: Record<string, string> = {
    'valkyrie.glb': '/models/valkyrie.glb',
    'melee.glb': '/models/melee.glb',
    'ranged.glb': '/models/ranged.glb',
    'boss.glb': '/models/boss.glb',
  };
  const MAPPED = new Set(['boss.glb', 'valkyrie-v2.glb']);
  let total = 0;
  const fallen: string[] = [];
  const finishOf = (file: string, url: string, json: any) => {
    for (const m of json.materials || []) {
      total++;
      const fin = glbFinish(m.name, MAPPED.has(file), url);
      const sane =
        fin.roughness >= 0 && fin.roughness <= 1 && fin.metalness >= 0 && fin.metalness <= 1;
      if (!sane || JSON.stringify(fin) === DEFAULT) fallen.push(`${file}:${m.name}`);
    }
  };
  for (const [file, url] of Object.entries(files)) finishOf(file, url, jsons[file]);
  if (v2) finishOf('valkyrie-v2.glb', V2URL, v2);
  check(`all ${total} materials intentionally finished`, fallen.length === 0, fallen.join('; '));
  check('gold is mirror metal', glbFinish('Gold', false, '/models/melee.glb').metalness === 1.0);
  check('pupil is glossy', glbFinish('Pupil', false, '/models/ranged.glb').roughness === 0.2);
  check('valkyrie eyes differ from leather', glbFinish('Brown', false, '/models/valkyrie.glb').roughness !== 0.68);
  check('melee brown stays leather', glbFinish('Brown', false, '/models/melee.glb').roughness === 0.68);
  check('v2 armour is metal', glbFinish('Armour', true, V2URL).metalness === 0.9);
  check('v2 weapon is metal', glbFinish('Weapon', true, V2URL).metalness === 0.9);
  check('v2 head is skin (not metal)', glbFinish('Head', true, V2URL).metalness === 0);
  check('v2 hair is matte', glbFinish('Hair', true, V2URL).metalness === 0);
  check('v2 clothes are cloth', glbFinish('Clothes', true, V2URL).roughness === 0.9);
  check('boss keeps neutral finish', JSON.stringify(glbFinish('Material', true, '/models/boss.glb')) === JSON.stringify({ roughness: 0.85, metalness: 0.05, envMapIntensity: 0.8 }));
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
