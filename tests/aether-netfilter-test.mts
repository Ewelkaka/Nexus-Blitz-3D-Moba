// Interest management: per-viewer snapshot filtering (game/netfilter).
// Pure function tests with synthetic entities.
// Run: npm test (tests/run.mjs, CWD=tests).
import { viewerRange, entityVisibleTo, filterSnapshotFor } from '../game/netfilter';
import { EntityType } from '../game/types';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const mk = (over: any) => ({
  id: over.id ?? 'e', type: over.type ?? EntityType.MINION, team: over.team ?? 'BLUE',
  pos: over.pos ?? { x: 0, y: 0 }, health: 10, maxHealth: 10, isDead: false, ...over,
}) as any;
const viewer = mk({ id: 'me', type: EntityType.CHAMPION, pos: { x: 1500, y: 1000 }, visionRange: 800 });

check('range floor 1000+', viewerRange(viewer) >= 1000, `${viewerRange(viewer)}`);
check('range default without viewer', viewerRange(undefined) >= 1000);
check('self always visible', entityVisibleTo(viewer, viewer));
check('dead always visible', entityVisibleTo(mk({ id: 'd', isDead: true, pos: { x: 0, y: 0 } }), viewer));
for (const t of [EntityType.TOWER, EntityType.NEXUS, EntityType.INHIBITOR, EntityType.TERRAIN]) {
  check(`structure visible: ${t}`, entityVisibleTo(mk({ id: `s-${t}`, type: t, pos: { x: 0, y: 0 } }), viewer));
}
check('near enemy visible', entityVisibleTo(mk({ id: 'n', type: EntityType.CHAMPION, team: 'RED', pos: { x: 1600, y: 1000 } }), viewer));
check('far enemy hidden', !entityVisibleTo(mk({ id: 'f', type: EntityType.CHAMPION, team: 'RED', pos: { x: 100, y: 100 } }), viewer));
check('missing viewer sees all', entityVisibleTo(mk({ id: 'x', pos: { x: 0, y: 0 } }), undefined));

{
  const ents = [
    viewer,
    mk({ id: 'near', type: EntityType.CHAMPION, team: 'RED', pos: { x: 1600, y: 1000 } }),
    mk({ id: 'far', type: EntityType.CHAMPION, team: 'RED', pos: { x: 100, y: 100 } }),
    mk({ id: 'tower', type: EntityType.TOWER, team: 'RED', pos: { x: 100, y: 100 } }),
  ];
  const projs: any[] = [
    { id: 'p-near', pos: { x: 1550, y: 1000 } },
    { id: 'p-far', pos: { x: 100, y: 100 } },
  ];
  const wards: any[] = [
    { id: 'w-own', x: 1500, y: 1000, team: 'BLUE' },
    { id: 'w-foe', x: 1500, y: 1000, team: 'RED' },
  ];
  const v = filterSnapshotFor(ents, projs, wards, viewer);
  const ids = (a: any[]) => a.map((e) => e.id).sort().join(',');
  check('snapshot entities filtered', ids(v.entities) === 'me,near,tower', ids(v.entities));
  check('snapshot projectiles filtered', ids(v.projectiles) === 'p-near', ids(v.projectiles));
  check('enemy wards hidden', ids(v.wards) === 'w-own', ids(v.wards));
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
