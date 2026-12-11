// Stage-B2 shared structures: octa helper, determinism, GLB validity,
// tri budgets (tower <=8k, nexus <=12k, inhib <=6k), 1:1 scale vs web
// structure heights (tower ~146, nexus beam ~350, inhib ~138).
// Run: npm test (tests/run.mjs, CWD=tests).
// @ts-ignore tsx resolves .mjs siblings fine
import { buildTower, buildNexus, buildInhibitor, flattenPart, emitGlb, emitObj, octa } from '../tools/spark/dressing-gen.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import { validateAsset } from '../tools/spark/validate.mjs';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const top = (model: any) => Math.max(...model.parts.flatMap((p: any) =>
  flattenPart(p).positions.map((v: number[]) => v[1])));

// 1. Octahedron: 8 tris, top faces point up, bottom faces down.
{
  const flat = flattenPart({ geos: [octa(10)], mat: 0 } as any);
  check('octa 8 tris', flat.tris.length === 8, `${flat.tris.length}`);
  const up = flat.normals.filter((n: number[]) => n[1] > 0.5).length;
  const down = flat.normals.filter((n: number[]) => n[1] < -0.5).length;
  check('octa up/down faces', up === 12 && down === 12, `up=${up} down=${down}`);
}

// 2. Determinism + budgets + validation per structure.
const CASES = [
  ['structure-tower', buildTower, 8000],
  ['structure-nexus', buildNexus, 12000],
  ['structure-inhibitor', buildInhibitor, 6000],
] as const;
for (const [id, build, budget] of CASES) {
  const a = emitGlb((build as any)(), id);
  const b = emitGlb((build as any)(), id);
  check(`${id} deterministic`, Buffer.from(a).equals(Buffer.from(b)), `${a.length} bytes`);
  const tris = (build as any)().parts.reduce((n: number, p: any) => n + flattenPart(p).tris.length, 0);
  check(`${id} tri budget`, tris <= (budget as number), `${tris}`);
  const v = validateAsset(Buffer.from(a), `${id}.glb`, 'structures');
  check(`${id} validated`, v.status === 'validated', v.status);
  check(`${id} 4 materials`, v.materials === 4, `${v.materials}`);
  const obj = emitObj((build as any)(), `${id}.mtl`) as unknown as string;
  check(`${id} OBJ trim+crystal slots`, obj.includes('usemtl trim') && obj.includes('usemtl crystal'));
}

// 3. Scale contract (1:1 world units, web structure heights).
{
  check('tower height ~146', (() => { const h = top(buildTower()); return h > 130 && h < 160; })(), `${top(buildTower()).toFixed(1)}`);
  check('nexus beam ~350', (() => { const h = top(buildNexus()); return h > 330 && h < 370; })(), `${top(buildNexus()).toFixed(1)}`);
  check('inhibitor height ~138', (() => { const h = top(buildInhibitor()); return h > 120 && h < 155; })(), `${top(buildInhibitor()).toFixed(1)}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
