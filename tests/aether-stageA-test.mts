// Stage-A shared dressing: generator determinism, GLB validity, OBJ
// integrity, and ground-bake lane parity vs MapGenerator (sim truth).
// Run: npm test (tests/run.mjs, CWD=tests).
// @ts-ignore tsx resolves .mjs siblings fine
import { buildTree, buildRock, flattenPart, emitGlb, emitObj } from '../tools/spark/dressing-gen.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import { validateAsset } from '../tools/spark/validate.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import { LANES } from '../tools/spark/ground-bake.mjs';
import { MapGenerator } from '../game/MapGenerator';
import { GAME_CONFIG } from '../game/types';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// 1. Determinism: identical bytes across runs (seeded RNG).
{
  const a = emitGlb(buildTree(), 'env-tree');
  const b = emitGlb(buildTree(), 'env-tree');
  check('tree GLB deterministic', Buffer.from(a).equals(Buffer.from(b)), `${a.length} bytes`);
  const c = emitObj(buildRock(), 'env-rock.mtl');
  const d = emitObj(buildRock(), 'env-rock.mtl');
  check('rock OBJ deterministic', c === d, `${c.length} chars`);
}

// 2. Budgets (UNITS_AND_STRUCTURES: minions <=2k; dressing far below).
{
  const treeTris = buildTree().parts.reduce((n: number, p: any) => n + flattenPart(p).tris.length, 0);
  const rockTris = buildRock().parts.reduce((n: number, p: any) => n + flattenPart(p).tris.length, 0);
  check('tree tri budget', treeTris <= 2000, `${treeTris}`);
  check('rock tri budget', rockTris <= 2000, `${rockTris}`);
}

// 3. GLB validity through the production validator.
{
  const t = validateAsset(Buffer.from(emitGlb(buildTree(), 'env-tree')), 'env-tree.glb', 'environments');
  const r = validateAsset(Buffer.from(emitGlb(buildRock(), 'env-rock')), 'env-rock.glb', 'environments');
  check('tree GLB validated', t.status === 'validated', t.status);
  check('rock GLB validated', r.status === 'validated', r.status);
  check('tree materials', t.materials === 3, `${t.materials}`);
  check('rock materials', r.materials === 3, `${r.materials}`);
}

// 4. OBJ integrity: faces reference emitted vertices only.
{
  for (const [id, model] of [['tree', buildTree()], ['rock', buildRock()]] as const) {
    const obj = emitObj(model as any, `${id}.mtl`) as unknown as string;
    let verts = 0;
    let bad = 0;
    for (const line of obj.split('\n')) {
      if (line.startsWith('v ')) verts++;
      else if (line.startsWith('f ')) {
        for (const tok of line.slice(2).split(' ')) {
          const vi = parseInt(tok.split('/')[0], 10);
          if (!(vi >= 1 && vi <= verts)) bad++;
        }
      }
    }
    check(`${id} OBJ faces in range`, bad === 0 && verts > 0, `${verts} verts`);
  }
}

// 5. Scale contract: tree authored 1:1 (~84 tall), rock at radius ~1.
{
  const top = Math.max(...buildTree().parts.flatMap((p: any) =>
    flattenPart(p).positions.map((v: number[]) => v[1])));
  const rockR = Math.max(...buildRock().parts.flatMap((p: any) =>
    flattenPart(p).positions.map((v: number[]) => Math.hypot(v[0], v[2]))));
  check('tree height ~84', top > 80 && top < 90, `${top.toFixed(1)}`);
  check('rock radius ~1', rockR > 0.9 && rockR < 1.6, `${rockR.toFixed(2)}`);
}

// 6. Ground-bake lanes MUST equal MapGenerator.generateLanes().
{
  const sim = MapGenerator.generateLanes();
  const same = (a: any[], b: any[]) =>
    a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y);
  check('bake top == sim top', same(LANES.top, sim.top));
  check('bake mid == sim mid', same(LANES.mid, sim.mid));
  check('bake bottom == sim bottom', same(LANES.bottom, sim.bottom));
  check('map size 3000x2000', GAME_CONFIG.MAP_WIDTH === 3000 && GAME_CONFIG.MAP_HEIGHT === 2000);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
