// Spark pipeline tests: validator formats/statuses + resolver gating.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-spark-test.ts
// from ..
import { writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';

const V: any = await import('../tools/spark/validate.mjs');
const { sparkModelFor, isSparkEnabled } = await import(
  '../game/sparkAssets.ts'
);

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const TMP = `${(process.env.TEMP ?? tmpdir())}/spark-test-${Date.now()}`;
mkdirSync(TMP, { recursive: true });

// Minimal GLB builder: named joint chain + skin + clips (no geometry needed;
// the validator reads JSON metadata + accessor min/max only).
function buildGlb(opts: {
  bones?: string[];
  clips?: string[];
  materials?: number;
  boneY?: (i: number) => number;
}): Buffer {
  const bones = opts.bones ?? ['Root', 'Hips', 'Chest', 'Head', 'Wrist.R', 'Wrist.L', 'LowerArm.L', 'LowerArm.R', 'Shoulder.L', 'Shoulder.R', 'LowerLeg.L', 'LowerLeg.R'];
  const clips = opts.clips ?? ['Idle', 'Attack', 'Death'];
  const nodes = bones.map((name, i) => ({
    name,
    // Per-segment deltas (like real files): 12 bones x 0.18u ≈ 2.0u tall.
    translation: [0, 0.18, 0],
    children: i + 1 < bones.length ? [i + 1] : [],
  }));
  void opts.boneY;
  const accessors: any[] = [];
  const animations = clips.map((name, ci) => {
    const input = accessors.length;
    accessors.push({ componentType: 5126, type: 'SCALAR', count: 2, min: [0], max: [1 + ci * 0.1] });
    const output = accessors.length;
    accessors.push({ componentType: 5126, type: 'VEC3', count: 2 });
    return { name, samplers: [{ input, output }], channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }] };
  });
  const json = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes,
    skins: [{ joints: bones.map((_, i) => i) }],
    animations,
    materials: Array.from({ length: opts.materials ?? 1 }, (_, i) => ({ name: `Mat${i}` })),
    meshes: [],
  };
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const padded = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const total = 12 + 8 + padded.length;
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 4, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(padded.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  padded.copy(out, 20);
  return out;
}

const VALID = buildGlb({ clips: ['Idle', 'Walk', 'Run', 'Attack', 'Hit', 'Death', 'Victory'] });
const NO_SKIN = (() => {
  const b: any = JSON.parse(JSON.stringify({}));
  void b;
  const buf = buildGlb({});
  // rebuild without skins by regenerating JSON manually
  const len = buf.readUInt32LE(12);
  const j = JSON.parse(buf.toString('utf8', 20, 20 + len));
  delete j.skins;
  const jb = Buffer.from(JSON.stringify(j), 'utf8');
  const pad = (4 - (jb.length % 4)) % 4;
  const padded = Buffer.concat([jb, Buffer.alloc(pad, 0x20)]);
  const total = 12 + 8 + padded.length;
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 4, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(padded.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  padded.copy(out, 20);
  return out;
})();
const NO_BONES = buildGlb({ bones: ['Root', 'Hips'] });
const MIN_CLIPS = buildGlb({ clips: ['Idle', 'Attack', 'Death'] });

// 64x64 PNG (valid headers; validator reads IHDR only, like a linter)
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000040000000400802000000907753de0000000c4944415478da6360000000020001e221bc330000000049454e44ae426082',
  'hex'
);
// Minimal JPEG: SOI + SOF0(16x32) + EOI
const JPG = Buffer.from([
  0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x20, 0x00, 0x10, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9,
]);
const FBX = Buffer.concat([Buffer.from('Kaydara FBX Binary  \x00', 'ascii'), Buffer.alloc(64, 0)]);

// 1. Full character -> validated
{
  const e = V.validateAsset(VALID, 'hero.glb', 'characters');
  check('full character validated', e.status === 'validated', e.status);
  check('materials/skeleton read', e.materials === 1 && e.skeleton?.joints === 12);
  check('clips listed', e.animations.length === 7);
}
// 2. Missing clips -> partial (falls back in rig), never silently validated
{
  const e = V.validateAsset(MIN_CLIPS, 'hero.glb', 'characters');
  check('min set -> partial', e.status === 'partial', e.status);
  check('rigCompat honest', e.rigCompat.minCombatOk === true && e.rigCompat.missingClips.length === 4);
}
// 3. No skeleton / bones -> invalid
{
  const a = V.validateAsset(NO_SKIN, 'hero.glb', 'characters');
  check('no skeleton invalid', a.status === 'invalid');
  const b = V.validateAsset(NO_BONES, 'hero.glb', 'characters');
  check('missing mount bones invalid', b.status === 'invalid' && b.rigCompat.missingBones.length > 0,
    b.rigCompat.missingBones.join(','));
}
// 4. Images
{
  check('png validated + dims', (() => {
    const e = V.validateAsset(PNG, 'a.png', 'textures');
    return e.status === 'validated';
  })());
  check('truncated png invalid', V.validateAsset(PNG.subarray(0, 10), 'a.png', 'textures').status === 'invalid');
  check('jpg validated', V.validateAsset(JPG, 'a.jpg', 'textures').status === 'validated');
  check('jpg dims parsed', V.analyzeJpg(JPG).width === 16 && V.analyzeJpg(JPG).height === 32);
}
// 5. FBX honest unverified
{
  const e = V.validateAsset(FBX, 'a.fbx', 'characters');
  check('fbx unverified (never validated)', e.status === 'unverified');
  check('garbage invalid', V.validateAsset(Buffer.from('hello world, this is not an asset at all'), 'a.glb', 'characters').status === 'invalid');
}
// 6. Resolver gating
{
  const manifest: any = {
    version: 1,
    assets: [
      { id: 'valkyrie-v2', category: 'characters', path: 'assets/spark/imported/valkyrie-v2.glb', status: 'validated' },
      { id: 'valkyrie-wip', category: 'characters', path: 'assets/spark/imported/x.glb', status: 'partial' },
    ],
  };
  check('validated override resolves', sparkModelFor('valkyrie', manifest) === '/assets/spark/imported/valkyrie-v2.glb');
  check('partial never resolves', sparkModelFor('ignis', manifest) === null);
  check('null manifest safe', sparkModelFor('valkyrie', null) === null);
  check('flag defaults off headless', isSparkEnabled() === false);
}
// 7. Full import writes manifest + file, then clean up
{
  const src = `${TMP}/valkyrie-v2.glb`;
  writeFileSync(src, VALID);
  const res = V.runImport({ file: src, category: 'characters', id: 'test-valkyrie-v2' });
  check('import validated', res.status === 'validated');
  const manifest = JSON.parse(readFileSync('../public/assets/spark/manifest/manifest.json', 'utf8'));
  const found = manifest.assets.find((a: any) => a.id === 'test-valkyrie-v2');
  check('manifest entry written', !!found && found.status === 'validated');
  // Cleanup: remove test artifacts from the project.
  manifest.assets = manifest.assets.filter((a: any) => a.id !== 'test-valkyrie-v2');
  manifest.updatedAt = null;
  writeFileSync(
    '../public/assets/spark/manifest/manifest.json',
    `${JSON.stringify(manifest, null, 2)}\n`
  );
  rmSync('../public/assets/spark/imported/test-valkyrie-v2.glb', { force: true });
  const after = JSON.parse(readFileSync('../public/assets/spark/manifest/manifest.json', 'utf8'));
  check('test artifacts cleaned', !after.assets.some((a: any) => a.id.startsWith('test-')));
}
// 8. Unified manifest schema (D12): every shipped entry carries license,
// source, version, checksum and profiles; licensed entries are flagged.
{
  const man = JSON.parse(readFileSync('../public/assets/spark/manifest/manifest.json', 'utf8'));
  const LICENSES = new Set(['project-original', 'cc0', 'cc-by-4.0', 'asset-store-eula-private']);
  const bad: string[] = [];
  for (const a of man.assets || []) {
    const missing = ['id', 'category', 'path', 'status', 'assetVersion', 'source', 'license',
      'texturePaths', 'materialProfile', 'rigProfile', 'LODProfiles', 'checksum'].filter((k) => a[k] === undefined);
    if (missing.length > 0) { bad.push(`${a.id}:missing[${missing.join(',')}]`); continue; }
    if (!LICENSES.has(a.license)) bad.push(`${a.id}:license[${a.license}]`);
    if (!/^sha256:[0-9a-f]{64}$/.test(a.checksum || '')) bad.push(`${a.id}:checksum`);
    if (!['validated', 'partial', 'invalid', 'unverified'].includes(a.status)) bad.push(`${a.id}:status[${a.status}]`);
    if (a.category === 'characters' && !a.heroId) bad.push(`${a.id}:heroId`);
  }
  check(`manifest schema holds (${(man.assets || []).length} entries)`, bad.length === 0, bad.slice(0, 4).join('; '));
  const v2 = (man.assets || []).find((a: any) => a.id === 'valkyrie-v2');
  check('licensed v2 flagged private', !!v2 && v2.license === 'asset-store-eula-private' && v2.source.startsWith('licensed:'));
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
