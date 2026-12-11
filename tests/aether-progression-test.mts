// Headless progression probe: XP sources, level-ups, growth, ability ranks,
// R gating, scaling, death/new-match behavior.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-progression-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { Team, EntityType } from '../game/types';
import { PROGRESSION } from '../game/progression';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

function slay(engine: GameEngine, victimId: string, killerId: string) {
  const victim = engine.entities.get(victimId)!;
  const killer = engine.entities.get(killerId)!;
  // Isolate the victim at an empty map point (spawns overlap structure
  // radii, mid-map is the boss pit: the projectile hits the first entity
  // in iteration order, so the spot must be truly empty).
  // Also clear randomly-placed terrain nearby (rocks block shots).
  for (const [id, e] of engine.entities) {
    if (e.type === 'TERRAIN' && Math.hypot(e.pos.x - 1500, e.pos.y - 700) < 150) {
      engine.entities.delete(id);
    }
  }
  victim.pos = { x: 1500, y: 700 };
  victim.health = 1;
  engine.projectiles.push({
    id: `t-${Math.random()}`, pos: { x: victim.pos.x, y: victim.pos.y }, angle: 0,
    speed: 1, damage: 99999, team: killer.team, sourceId: killer.id, range: 500, distanceTravelled: 0,
  });
  for (let i = 0; i < 10; i++) engine.update();
}

const engine = new GameEngine();
engine.multiplayer = true;

// 3-champion setup for assist + team-share tests (2 blue, 1 red).
engine.init('', [
  { id: 'a', heroId: 'valkyrie', team: Team.BLUE },
  { id: 'b', heroId: 'titan', team: Team.BLUE },
  { id: 'c', heroId: 'hawk', team: Team.RED },
]);
engine.playerID = 'a';
const A = () => engine.entities.get('a')!;
const B = () => engine.entities.get('b')!;
const C = () => engine.entities.get('c')!;

// 1. Minion XP (melee 50 / ranged 60 via entity rewards)
const melee = [...engine.entities.values()].find(e => e.type === EntityType.MINION && e.team === Team.RED && e.minionType === 'MELEE' && !e.isDead)!;
const x0 = A().xp;
slay(engine, melee.id, 'a');
check('melee minion XP 50', A().xp === x0 + 50, `+${A().xp - x0}`);
const ranged = [...engine.entities.values()].find(e => e.type === EntityType.MINION && e.team === Team.RED && e.minionType === 'RANGED' && !e.isDead)!;
const x1 = A().xp;
slay(engine, ranged.id, 'a');
check('ranged minion XP 60', A().xp === x1 + 60, `+${A().xp - x1}`);

// 2. Champion kill 200 + assist 100 (B assisted: C attacked B before dying)
B().lastAttackerId = 'c';
const ax = A().xp, bx = B().xp;
slay(engine, 'c', 'a');
check('champion kill XP 200', A().xp - ax >= 200, `+${A().xp - ax}`); // >= : level-up consumes
check('assist XP 100', B().xp === bx + 100 && B().assists === 1, `+${B().xp - bx}, assists=${B().assists}`);

// 3. Tower: killer 300 + surviving teammate 100
C().isDead = false; C().health = C().maxHealth;
C().pos = { x: 2800, y: 1000 }; // away from the slay spot
const tower = [...engine.entities.values()].find(e => e.type === EntityType.TOWER && e.team === Team.RED)!;
const ax2 = A().xp, bx2 = B().xp;
slay(engine, tower.id, 'a');
// A: 310 + 300 = 610 -> level 2 (380), remainder 230
check('tower killer XP 300 (levels to 2)', A().level === 2 && A().xp === 230, `lvl=${A().level} xp=${A().xp}`);
check('tower team XP 100', B().xp === bx2 + 100, `+${B().xp - bx2}`);

// 4. Level-up: warrior growth (hp+100, ad+4), point, event, message
engine.playerID = 'player-1';
engine.init('valkyrie');
const P = () => engine.entities.get('player-1')!;
let lvlEvents = 0;
const msgs: any[] = [];
engine.on('level_up', () => lvlEvents++);
engine.on('message', (d: any) => msgs.push(d));
const hp0 = P().maxHealth, ad0 = P().attackDamage, sp0 = P().skillPoints;
engine.economySystem.grantXP(P(), PROGRESSION.xpForNextLevel(1));
check('level 2 reached', P().level === 2, `lvl=${P().level}`);
check('warrior hp +100', P().maxHealth === hp0 + 100);
check('warrior ad +4', P().attackDamage === ad0 + 4);
check('skill point +1', P().skillPoints === sp0 + 1);
check('level_up event fired', lvlEvents === 1);
check('LEVEL UP message to owner', msgs.some(m => /LEVEL UP! Level 2/.test(m.text) && m.targetId === 'player-1'));

// 5. Mage gains AP on level
engine.init('ignis');
const M = () => engine.entities.get('player-1')!;
engine.economySystem.grantXP(M(), PROGRESSION.xpForNextLevel(1));
check('mage ap +5', (M().abilityPower || 0) === 5, `ap=${M().abilityPower}`);

// 6. Q/W/E ranks to 5, then blocked; no-points blocked
engine.init('valkyrie');
const Q = () => engine.entities.get('player-1')!;
Q().skillPoints = 10;
const qid = Q().abilities!.q.data.id;
for (let i = 0; i < 5; i++) engine.upgradeAbility(qid);
check('Q reaches rank 5', Q().abilities!.q.level === 5);
check('Q rank 6 blocked', engine.upgradeAbility(qid) === false);
Q().skillPoints = 0;
check('no-points upgrade blocked', engine.upgradeAbility(Q().abilities!.w.data.id) === false);

// 7. R gating 6/11/16
const R = () => engine.entities.get('player-1')!;
R().skillPoints = 10;
const rid = R().abilities!.r.data.id;
R().level = 5;
check('R blocked at 5', engine.upgradeAbility(rid) === false && R().abilities!.r.level === 0);
R().level = 6;
check('R1 at 6', engine.upgradeAbility(rid) === true && R().abilities!.r.level === 1);
check('R2 blocked at 10', (R().level = 10, engine.upgradeAbility(rid) === false));
R().level = 11;
check('R2 at 11', engine.upgradeAbility(rid) === true && R().abilities!.r.level === 2);
check('R3 blocked at 15', (R().level = 15, engine.upgradeAbility(rid) === false));
R().level = 16;
check('R3 at 16', engine.upgradeAbility(rid) === true && R().abilities!.r.level === 3);
check('R4 blocked (max)', engine.upgradeAbility(rid) === false);

// 8. Ability scaling: ignis fireball rank1 vs rank3
engine.init('ignis');
const F = () => engine.entities.get('player-1')!;
F().abilities!.q.level = 1;
F().mana = 9999;
F().abilities!.q.lastUsed = 0;
engine.castAbility(F(), 'q', { x: F().pos.x + 100, y: F().pos.y });
const d1 = engine.projectiles[engine.projectiles.length - 1].damage;
F().abilities!.q.level = 3;
F().abilities!.q.lastUsed = 0;
engine.castAbility(F(), 'q', { x: F().pos.x + 100, y: F().pos.y });
const d3 = engine.projectiles[engine.projectiles.length - 1].damage;
check('rank1 fireball 120', d1 === 120, `dmg=${d1}`);
check('rank3 fireball 210', d3 === 210, `dmg=${d3}`);
// Level-0 cast blocked
F().abilities!.w.level = 0;
const n0 = engine.projectiles.length;
engine.castAbility(F(), 'w', { x: F().pos.x, y: F().pos.y });
check('rank-0 cast blocked', engine.projectiles.length === n0);

// 9. Death preserves progression
engine.init('valkyrie');
const D = () => engine.entities.get('player-1')!;
engine.economySystem.grantXP(D(), PROGRESSION.xpForNextLevel(1));
D().skillPoints = 5;
engine.upgradeAbility(D().abilities!.q.data.id);
const dlvl = D().level, dxp = D().xp, dq = D().abilities!.q.level, dsp = D().skillPoints;
slay(engine, 'player-1', 'enemy-champ');
check('death keeps level/xp', D().level === dlvl && D().xp === dxp);
check('death keeps ranks/points', D().abilities!.q.level === dq && D().skillPoints === dsp);
D().isDead = false; D().health = D().maxHealth;
check('respawn keeps progression', D().level === dlvl && D().abilities!.q.level === dq);

// 10. Level cap 18 + new-match reset
engine.economySystem.grantXP(D(), 1e9);
check('capped at 18', D().level === 18, `lvl=${D().level}`);
engine.init('valkyrie');
const N = engine.entities.get('player-1')!;
check('reset level/xp/points', N.level === 1 && N.xp === 0 && N.skillPoints === 1);
check('reset ability ranks', N.abilities!.q.level === 0 && N.abilities!.r.level === 0);

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
