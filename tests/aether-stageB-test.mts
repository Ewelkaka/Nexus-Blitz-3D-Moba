// Stage-B1 shared minions: generator determinism, GLB validity, tri
// budgets (<=2000), 1:1 scale vs web design heights (melee ~66).
// Run: npm test (tests/run.mjs, CWD=tests).
// @ts-ignore tsx resolves .mjs siblings fine
import { buildMinionMelee, buildMinionRanged, flattenPart, emitGlb, emitObj, box } from '../tools/spark/dressing-gen.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import { validateAsset } from '../tools/spark/validate.mjs';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const top = (model: any) => Math.max(...model.parts.flatMap((p: any) =>
  flattenPart(p).positions.map((v: number[]) => v[1])));

// 1. Box helper: 12 tris, closed, outward normals (up face normal +Y).
{
  const flat = flattenPart({ geos: [box(2, 4, 6)], mat: 0 } as any);
  check('box 12 tris', flat.tris.length === 12, `${flat.tris.length}`);
  const up = flat.normals.filter((n: number[]) => n[1] > 0.99).length;
  const down = flat.normals.filter((n: number[]) => n[1] < -0.99).length;
  check('box up/down faces', up === 6 && down === 6, `up=${up} down=${down}`);
}

// 2. Determinism + budgets + validation per minion.
for (const [id, build] of [['unit-minion-melee', buildMinionMelee], ['unit-minion-ranged', buildMinionRanged]] as const) {
  const a = emitGlb((build as any)(), id);
  const b = emitGlb((build as any)(), id);
  check(`${id} deterministic`, Buffer.from(a).equals(Buffer.from(b)), `${a.length} bytes`);
  const tris = (build as any)().parts.reduce((n: number, p: any) => n + flattenPart(p).tris.length, 0);
  check(`${id} tri budget`, tris <= 2000, `${tris}`);
  const v = validateAsset(Buffer.from(a), `${id}.glb`, 'units');
  check(`${id} validated`, v.status === 'validated', v.status);
  check(`${id} 4 materials`, v.materials === 4, `${v.materials}`);
  const obj = emitObj((build as any)(), `${id}.mtl`) as unknown as string;
  check(`${id} OBJ has trim slot`, obj.includes('usemtl trim'));
}

// 3. Scale contract: melee ~66, ranged ~52 (1:1 world units).
{
  const hM = top(buildMinionMelee());
  const hR = top(buildMinionRanged());
  check('melee height ~66', hM > 60 && hM < 72, `${hM.toFixed(1)}`);
  check('ranged height ~52', hR > 45 && hR < 58, `${hR.toFixed(1)}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
