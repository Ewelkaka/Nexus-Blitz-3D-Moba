// Headless jungle probe: camps, elites, buffs, leash, boss phases, wards.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-jungle-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { Team, EntityType, BuffType } from '../game/types';
import { JUNGLE } from '../game/jungle';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

function slay(engine: GameEngine, victimId: string, killerId: string) {
  const victim = engine.entities.get(victimId)!;
  const killer = engine.entities.get(killerId)!;
  // Clear randomly-placed terrain around the slay spot (rocks block shots).
  for (const [id, e] of engine.entities) {
    if (e.type === 'TERRAIN' && Math.hypot(e.pos.x - 1500, e.pos.y - 700) < 150) {
      engine.entities.delete(id);
    }
  }
  victim.pos = { x: 1500, y: 700 }; // empty spot (boss pit is at y=1000)
  victim.health = 1;
  engine.projectiles.push({
    id: `t-${Math.random()}`, pos: { x: 1500, y: 700 }, angle: 0,
    speed: 1, damage: 99999, team: killer.team, sourceId: killer.id, range: 500, distanceTravelled: 0,
  });
  for (let i = 0; i < 10; i++) engine.update();
}

const engine = new GameEngine();
engine.multiplayer = true;
engine.init('valkyrie');
const P = () => engine.entities.get('player-1')!;
const F = () => engine.entities.get('enemy-champ')!;
P().pos = { x: 1500, y: 700 };

// 1. Camp layout: 7 camps, symmetric, elite buffs assigned
{
  const camps = engine.monsterCamps;
  check('7 camps', camps.length === 7, camps.map(c => `${c.type}`).join(','));
  check('4 small / 2 elite / 1 boss',
    camps.filter(c => c.type === 'SMALL').length === 4 &&
    camps.filter(c => c.type === 'ELITE').length === 2 &&
    camps.filter(c => c.type === 'BOSS').length === 1);
  const elites = camps.filter(c => c.type === 'ELITE');
  check('elite buffs RED+BLUE', elites.some(c => c.buff === 'RED') && elites.some(c => c.buff === 'BLUE'));
  const mirror = camps.every(c => camps.some(o => o.type === c.type && Math.abs((3000 - c.pos.x) - o.pos.x) < 1 && Math.abs(c.pos.y - o.pos.y) < 1));
  check('left-right symmetric', mirror);
}

// 2. Elite camp spawns 1 elite + 2 guards
{
  const camp = engine.monsterCamps.find(c => c.type === 'ELITE')!;
  check('elite camp has 3 monsters', camp.monsterIds.length === 3);
  const elite = camp.monsterIds.map(id => engine.entities.get(id)!).find(e => e.grantsBuff);
  check('elite stats (1500hp/60dmg)', elite !== undefined && elite.maxHealth === 1500 && elite.attackDamage === 60,
    elite ? `${elite.maxHealth}hp/${elite.attackDamage}dmg/${elite.grantsBuff}` : 'none');
}

// 3. Elite kill grants RED to killer + message, AD +12%
{
  const msgs: any[] = [];
  engine.on('message', (d: any) => msgs.push(d));
  const elite = [...engine.entities.values()].find(e => e.grantsBuff === 'RED' && !e.isDead)!;
  const ad0 = P().attackDamage;
  slay(engine, elite.id, 'player-1');
  check('red buff granted', engine.hasBuff(P(), BuffType.RED_BUFF));
  check('red AD +12%', Math.abs(P().attackDamage - ad0 * 1.12) < 1e-6, `ad=${P().attackDamage}`);
  check('red message to killer', msgs.some(m => /RED FURY/.test(m.text) && m.targetId === 'player-1'));
  // Refresh, never stack
  engine.applyBuff(P(), BuffType.RED_BUFF, JUNGLE.BUFFS.DURATION_MS);
  const reds = P().activeBuffs.filter(b => b.type === BuffType.RED_BUFF);
  check('buff refresh (1 entry, same AD)', reds.length === 1 && Math.abs(P().attackDamage - ad0 * 1.12) < 1e-6);
  // Expiry removes the exact snapshot
  reds[0].endTime = Date.now() - 1;
  engine.deriveBuffs(P(), Date.now(), 0.016);
  check('buff expiry removes bonus', Math.abs(P().attackDamage - ad0) < 1e-6 && !engine.hasBuff(P(), BuffType.RED_BUFF));
}

// 4. BLUE: mana pool + CDR helper
{
  const m0 = P().maxMana!;
  engine.applyBuff(P(), BuffType.BLUE_BUFF, JUNGLE.BUFFS.DURATION_MS);
  check('blue mana +150', P().maxMana === m0 + 150);
  check('blue CDR 15%', engine.cooldownOf(P(), 10000) === 8500, `cd=${engine.cooldownOf(P(), 10000)}`);
  const b = P().activeBuffs.find(x => x.type === BuffType.BLUE_BUFF)!;
  b.endTime = Date.now() - 1;
  engine.deriveBuffs(P(), Date.now(), 0.016);
  check('blue expiry restores pool', P().maxMana === m0);
}

// 5. Boss kill: team buff + message
{
  const msgs: any[] = [];
  engine.on('message', (d: any) => msgs.push(d));
  const boss = [...engine.entities.values()].find(e => e.type === EntityType.BOSS)!;
  slay(engine, boss.id, 'player-1');
  check('boss team buff', engine.hasBuff(P(), BuffType.BOSS_BUFF));
  check('boss slain message', msgs.some(m => /RIFT BOSS SLAIN/.test(m.text)));
  const camp = engine.monsterCamps.find(c => c.type === 'BOSS')!;
  check('boss respawn 180s', camp.isDead && camp.respawnTime - Date.now() > 170000 && camp.respawnTime - Date.now() <= 180000);
}

// 6. Leash: dragged monster returns home and resets
{
  engine.init('valkyrie');
  const m = [...engine.entities.values()].find(e => e.type === EntityType.MONSTER && !e.isDead)!;
  const home = { ...m.homePos! };
  m.pos = { x: home.x + 610, y: home.y };
  m.health = 10;
  for (let i = 0; i < 40; i++) engine.updateMonsterAI(m, Date.now());
  const back = Math.hypot(m.pos.x - home.x, m.pos.y - home.y);
  check('leashed monster returns', back < 600, `dist=${back.toFixed(0)}`);
  m.pos = { x: home.x + 30, y: home.y };
  m.health = 10;
  for (let i = 0; i < 3; i++) engine.updateMonsterAI(m, Date.now());
  check('arrival heals + clears', m.health === m.maxHealth && m.target === undefined, `hp=${m.health}`);
}

// 7. Aggro measured from home (kiting out drops combat)
{
  const m = [...engine.entities.values()].find(e => e.type === EntityType.MONSTER && !e.isDead)!;
  const home = { ...m.homePos! };
  m.pos = { x: home.x + 300, y: home.y }; // dragged, within leash
  m.aiNextScan = 0;
  P().pos = { x: home.x + 600, y: home.y }; // in monster vision, beyond home aggro
  engine.updateMonsterAI(m, Date.now());
  check('no aggro beyond home range', m.target === undefined);
  P().pos = { x: home.x + 200, y: home.y };
  m.aiNextScan = 0;
  engine.updateMonsterAI(m, Date.now());
  check('aggro inside home range', m.target === 'player-1');
}

// 8. Boss phases: P2 slam, P3 enrage + messages
{
  const boss = [...engine.entities.values()].find(e => e.type === EntityType.BOSS)!;
  const msgs: any[] = [];
  engine.on('message', (d: any) => msgs.push(d));
  boss.target = 'player-1';
  P().pos = { x: boss.pos.x + 100, y: boss.pos.y };
  P().health = P().maxHealth;
  boss.health = boss.maxHealth * 0.5;
  (engine as any).updateBossFight(boss, Date.now());
  check('phase 2 entered', boss.bossPhase === 2);
  check('phase-2 slam hits', P().health === P().maxHealth - 150, `hp=${P().health}`);
  check('phase message', msgs.some(m => /phase 2/.test(m.text)));
  const as0 = boss.attackSpeed;
  boss.health = boss.maxHealth * 0.2;
  (engine as any).updateBossFight(boss, Date.now());
  check('phase 3 enrage x1.5 AS', boss.bossPhase === 3 && Math.abs(boss.attackSpeed - as0 * 1.5) < 1e-9);
  check('enrage message', msgs.some(m => /ENRAGED/.test(m.text)));
  // Boss aggro warn (throttled)
  msgs.length = 0;
  boss.target = undefined;
  boss.aiNextScan = 0;
  P().pos = { x: boss.pos.x + 100, y: boss.pos.y };
  engine.updateMonsterAI(boss, Date.now());
  check('boss aggro warning', msgs.some(m => /engaged the Rift Titan/.test(m.text)));
}

// 9. Camp respawn timers + boss respawn message
{
  const small = engine.monsterCamps.find(c => c.type === 'SMALL')!;
  for (const id of [...small.monsterIds]) slay(engine, id, 'player-1');
  check('small camp dead, 90s timer', small.isDead && small.respawnTime - Date.now() > 80000);
  small.respawnTime = Date.now() - 1;
  engine.update();
  check('camp respawns alive', !small.isDead && small.monsterIds.every(id => {
    const m = engine.entities.get(id);
    return m && !m.isDead && m.health === m.maxHealth;
  }));
  const msgs: any[] = [];
  engine.on('message', (d: any) => msgs.push(d));
  const bossCamp = engine.monsterCamps.find(c => c.type === 'BOSS')!;
  for (const id of [...bossCamp.monsterIds]) {
    const m = engine.entities.get(id);
    if (m && !m.isDead) slay(engine, id, 'player-1');
  }
  bossCamp.respawnTime = Date.now() - 1;
  engine.update();
  check('boss respawn message', msgs.some(m => /AWAKENED/.test(m.text)));
}

// 10. Wards: place, cooldown, cap, range, vision, expiry, input path
{
  P().pos = { x: 1500, y: 700 };
  P().wardReadyAt = 0;
  check('ward placed', engine.placeWardFor(P(), 1600, 700) === true && engine.wards.length === 1);
  check('ward cooldown gate', engine.placeWardFor(P(), 1600, 700) === false);
  P().wardReadyAt = 0;
  check('ward range gate', engine.placeWardFor(P(), 0, 0) === false);
  P().wardReadyAt = 0;
  engine.placeWardFor(P(), 1700, 700);
  P().wardReadyAt = 0;
  engine.placeWardFor(P(), 1800, 700);
  const firstId = engine.wards[0].id;
  P().wardReadyAt = 0;
  engine.placeWardFor(P(), 1900, 700);
  check('ward cap 3, oldest fizzles', engine.wards.length === 3 && !engine.wards.some(w => w.id === firstId));
  // Vision: enemy revealed by ward
  F().pos = { x: 1900, y: 750 };
  F().isVisible = false;
  engine.updateVisibility();
  check('ward reveals enemy', F().isVisible === true);
  // Expiry prune
  for (const w of engine.wards) w.expiresAt = Date.now() - 1;
  engine.update();
  check('wards expire', engine.wards.length === 0);
  // Input path (shared local/MP validation)
  P().wardReadyAt = 0;
  engine.handleInput('WARD', { x: 1600, y: 700, isWorld: true }, 'player-1');
  check('WARD input works', engine.wards.length === 1);
}

// 11. New match resets jungle; match end freezes respawns
{
  engine.init('valkyrie');
  check('wards cleared', engine.wards.length === 0);
  check('camps fresh', engine.monsterCamps.every(c => !c.isDead && c.monsterIds.length > 0));
  const camp = engine.monsterCamps.find(c => c.type === 'SMALL')!;
  for (const id of [...camp.monsterIds]) slay(engine, id, 'player-1');
  const rn = engine.entities.get('red-nexus')!;
  rn.health = 1;
  // Legal preconditions (D5 shield fix): nexus kill needs defenses down.
  for (const e of engine.entities.values()) {
    if (e.team === Team.RED && (e.type === EntityType.TOWER || e.type === EntityType.INHIBITOR)) e.isDead = true;
  }
  engine.projectiles.push({
    id: 't-end', pos: { x: rn.pos.x, y: rn.pos.y }, angle: 0, speed: 1,
    damage: 99999, team: Team.BLUE, sourceId: 'player-1', range: 500, distanceTravelled: 0,
  });
  for (let i = 0; i < 10; i++) engine.update();
  camp.respawnTime = Date.now() - 1;
  for (let i = 0; i < 5; i++) engine.update();
  check('no respawn after game over', camp.isDead && camp.monsterIds.every(id => {
    const m = engine.entities.get(id);
    return !m || m.isDead;
  }));
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
