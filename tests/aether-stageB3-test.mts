// Stage-B3 shared beasts: determinism, GLB validity, tri budgets
// (small <=1500, large <=3000, elite <=3000, boss <=10000), 1:1 scale
// vs sim radii (small ~31, large ~54, elite ~52, boss ~183).
// Run: npm test (tests/run.mjs, CWD=tests).
// @ts-ignore tsx resolves .mjs siblings fine
import { buildMonsterSmall, buildMonsterLarge, buildMonsterElite, buildBoss, flattenPart, emitGlb, emitObj } from '../tools/spark/dressing-gen.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import { validateAsset } from '../tools/spark/validate.mjs';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const top = (model: any) => Math.max(...model.parts.flatMap((p: any) =>
  flattenPart(p).positions.map((v: number[]) => v[1])));

const CASES = [
  ['unit-monster-small', buildMonsterSmall, 1500, 24, 38],
  ['unit-monster-large', buildMonsterLarge, 3000, 45, 62],
  ['unit-monster-elite', buildMonsterElite, 3000, 44, 60],
  ['unit-boss', buildBoss, 10000, 170, 200],
] as const;
for (const [id, build, budget, hMin, hMax] of CASES) {
  const a = emitGlb((build as any)(), id);
  const b = emitGlb((build as any)(), id);
  check(`${id} deterministic`, Buffer.from(a).equals(Buffer.from(b)), `${a.length} bytes`);
  const tris = (build as any)().parts.reduce((n: number, p: any) => n + flattenPart(p).tris.length, 0);
  check(`${id} tri budget`, tris <= (budget as number), `${tris}`);
  const v = validateAsset(Buffer.from(a), `${id}.glb`, 'units');
  check(`${id} validated`, v.status === 'validated', v.status);
  check(`${id} 4 materials`, v.materials === 4, `${v.materials}`);
  const obj = emitObj((build as any)(), `${id}.mtl`) as unknown as string;
  check(`${id} OBJ glow slot`, obj.includes('usemtl glow'));
  const h = top((build as any)());
  check(`${id} height`, h > (hMin as number) && h < (hMax as number), `${h.toFixed(1)}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
