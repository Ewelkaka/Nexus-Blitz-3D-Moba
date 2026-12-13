// Combat polish tests: respawn events + target validation (Stage 15).
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-polish-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { EntityType } from '../game/types';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const engine = new GameEngine();
engine.multiplayer = true;
engine.init('valkyrie');
const P = () => engine.entities.get('player-1')!;
const F = () => engine.entities.get('enemy-champ')!;

// 1. Respawn via deathTime path emits exactly one event with position
{
  const events: any[] = [];
  engine.on('respawn', (d: any) => events.push(d));
  P().isDead = true;
  P().deathTime = Date.now() - 60000;
  P().respawnTimer = undefined;
  engine.update();
  check('deathTime respawn revives', !P().isDead);
  check('respawn event once + position',
    events.length === 1 && events[0].entityId === 'player-1' &&
    Number.isFinite(events[0].position?.x) && Number.isFinite(events[0].position?.y),
    JSON.stringify(events[0]?.position));
}

// 2. Respawn via respawnTimer path emits too
{
  const events: any[] = [];
  engine.on('respawn', (d: any) => events.push(d));
  P().isDead = true;
  P().deathTime = undefined;
  P().respawnTimer = Date.now() - 1;
  engine.update();
  check('timer respawn revives + emits', !P().isDead && events.length === 1);
}

// 3. Ally target is dropped, never attacked
{
  P().pos = { x: 1500, y: 700 };
  const ally = [...engine.entities.values()].find(e => e.team === P().team && e.type === EntityType.MINION && !e.isDead)!;
  ally.pos = { x: 1520, y: 700 };
  P().target = ally.id;
  P().lastAttackTime = 0;
  const n0 = engine.projectiles.filter(p => p.sourceId === 'player-1').length;
  for (let i = 0; i < 5; i++) engine.update();
  const n1 = engine.projectiles.filter(p => p.sourceId === 'player-1').length;
  check('ally target cleared', P().target === undefined);
  check('no attack on ally', n1 === n0);
}

// 4. Terrain target is dropped
{
  const rock = [...engine.entities.values()].find(e => e.type === EntityType.TERRAIN)!;
  P().target = rock.id;
  engine.update();
  check('terrain target cleared', P().target === undefined);
}

// 5. Dead target is dropped (existing behavior kept)
{
  F().pos = { x: P().pos.x + 30, y: P().pos.y };
  F().isDead = true;
  P().target = 'enemy-champ';
  P().lastAttackTime = 0;
  const n0 = engine.projectiles.filter(p => p.sourceId === 'player-1').length;
  for (let i = 0; i < 5; i++) engine.update();
  check('dead target cleared', P().target === undefined);
  check('no attack on corpse', engine.projectiles.filter(p => p.sourceId === 'player-1').length === n0);
  F().isDead = false;
  F().health = F().maxHealth;
}

// 6. Valid enemy target still attacked (no over-filtering)
{
  // Deterministic duel: sterile field (stray jungle aggro/CC), fresh foe
  // (earlier blocks may have damaged it), god-moded attacker (tower RNG
  // can't kill mid-check). The attack itself is untouched.
  for (const [id, e] of engine.entities) {
    if (e.type === EntityType.TERRAIN || e.type === EntityType.MONSTER || e.type === EntityType.BOSS) engine.entities.delete(id);
  }
  engine.clearCC(P());
  P().maxHealth = 99999;
  P().health = 99999;
  F().isDead = false;
  F().maxHealth = 99999;
  F().health = 99999;
  F().pos = { x: P().pos.x + 30, y: P().pos.y };
  P().target = 'enemy-champ';
  P().lastAttackTime = 0;
  const fh = F().health;
  for (let i = 0; i < 12; i++) engine.update();
  check('valid target kept + damaged', P().target === 'enemy-champ' && F().health < fh);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
