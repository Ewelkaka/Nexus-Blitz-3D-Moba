// Headless combat probe: basics, resolveHit order, CC, knockback, dodge,
// block, combos, silence, structure immunity.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-combat-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { Team, EntityType, DamageType, StatusEffectType } from '../game/types';
import { COMBAT } from '../game/combat';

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
// Isolate duelists away from structures/camps. Clear random terrain on the
// duel lane too (rocks legitimately block shots, which flakes the test).
P().pos = { x: 1500, y: 700 };
F().pos = { x: 1560, y: 700 };
F().health = F().maxHealth;
for (const [id, e] of engine.entities) {
  if (e.type === 'TERRAIN' && e.pos.x > 1300 && e.pos.x < 1800 && e.pos.y > 500 && e.pos.y < 900) {
    engine.entities.delete(id);
  }
}

// 1. Basic attack loop: in-range target takes stat-based damage on cooldown
P().target = 'enemy-champ';
P().lastAttackTime = 0;
const fh0 = F().health;
for (let i = 0; i < 15; i++) engine.update();
check('basic attack damages in range', F().health < fh0, `-${(fh0 - F().health).toFixed(0)}`);
// Out-of-range target: champion moves toward it instead
F().pos = { x: 2500, y: 700 };
F().health = F().maxHealth;
const px0 = P().pos.x;
P().lastAttackTime = Date.now();
for (let i = 0; i < 5; i++) engine.update();
check('out-of-range moves closer', P().pos.x > px0);
F().pos = { x: 1560, y: 700 };

// 2. resolveHit order: 1000 -> armor100 (500) -> block50% (250) -> shield (125)
{
  const t = F();
  t.armor = 100; t.blockUntil = Date.now() + 5000; t.blockAmount = 0.5;
  t.shieldEndTime = Date.now() + 5000;
  const r = engine.resolveHit(P(), t, 1000, DamageType.PHYSICAL, false, false);
  check('damage order armor->block->shield', Math.abs(r.damage - 125) < 1e-6 && r.blocked === true, `dmg=${r.damage}`);
  t.armor = 0; t.blockUntil = undefined; t.blockAmount = undefined; t.shieldEndTime = undefined;
}

// 3. Crits: x2 base, +bonus from stat
{
  P().critChance = 1;
  const r1 = engine.resolveHit(P(), F(), 100, DamageType.PHYSICAL, false, false);
  const r2 = engine.resolveHit(P(), F(), 100, DamageType.PHYSICAL, true, false);
  check('no-crit when disallowed', r1.damage === 100 && !r1.crit);
  check('crit x2', r2.damage === 200 && r2.crit === true);
  P().critDamage = 0.5;
  const r3 = engine.resolveHit(P(), F(), 100, DamageType.PHYSICAL, true, false);
  check('crit x2.5 with bonus', r3.damage === 250, `dmg=${r3.damage}`);
  P().critChance = 0; P().critDamage = 0;
}

// 4. TRUE damage ignores armor
{
  F().armor = 100;
  const r = engine.resolveHit(P(), F(), 100, DamageType.TRUE, false, false);
  check('true damage pierces', r.damage === 100, `dmg=${r.damage}`);
  F().armor = 0;
}

// 5. Stun blocks champion actions; root blocks move only; slow halves speed
{
  P().target = 'enemy-champ';
  P().lastAttackTime = 0;
  engine.applyCC(P(), StatusEffectType.STUN, 5000);
  const mine = () => engine.projectiles.filter(p => p.sourceId === 'player-1').length;
  const n0 = mine();
  for (let i = 0; i < 5; i++) engine.update();
  check('stun blocks attacks', mine() === n0);
  check('stun flag derived', P().isStunned === true);
  engine.clearCC(P());
  engine.applyCC(P(), StatusEffectType.ROOT, 5000);
  const rx = P().pos.x;
  P().targetPosition = { x: 2500, y: 700 };
  P().target = undefined;
  for (let i = 0; i < 5; i++) engine.update();
  check('root blocks movement', P().pos.x === rx);
  // ...but rooted champions still attack
  P().target = 'enemy-champ';
  P().lastAttackTime = 0;
  F().pos = { x: P().pos.x + 30, y: P().pos.y };
  F().health = F().maxHealth;
  for (let i = 0; i < 8; i++) engine.update();
  check('root still attacks', F().health < F().maxHealth, `foe hp=${F().health.toFixed(0)}`);
  engine.clearCC(P());
  engine.applyCC(P(), StatusEffectType.SLOW, 5000, 0.5);
  F().pos = { x: P().pos.x + 500, y: P().pos.y }; // no separation overlap
  P().target = undefined;
  P().targetPosition = { x: P().pos.x + 1000, y: P().pos.y };
  const sx = P().pos.x;
  engine.moveEntity(P(), P().targetPosition);
  const moved = P().pos.x - sx;
  check('slow halves speed', Math.abs(moved - P().speed * 0.5) < 1, `moved=${moved.toFixed(1)}`);
  check('base speed untouched', P().speed === 4.5);
  engine.clearCC(P());
}

// 6. Silence blocks casts, not basics
{
  engine.applyCC(P(), StatusEffectType.SILENCE, 5000);
  P().abilities!.q.level = 1;
  P().mana = 999;
  P().abilities!.q.lastUsed = 0;
  const n0 = engine.projectiles.length;
  engine.castAbility(P(), 'q', { x: P().pos.x + 50, y: P().pos.y });
  check('silence blocks cast', engine.projectiles.length === n0 && P().mana === 999);
  engine.clearCC(P());
}

// 7. Structures immune to CC
{
  const tower = [...engine.entities.values()].find(e => e.type === EntityType.TOWER)!;
  engine.applyCC(tower, StatusEffectType.STUN, 5000);
  check('tower CC immune', tower.isStunned === false && tower.activeStatusEffects.length === 0);
}

// 8. Refresh, never stack
{
  engine.applyCC(F(), StatusEffectType.SLOW, 1000, 0.2);
  engine.applyCC(F(), StatusEffectType.SLOW, 1000, 0.4);
  const slows = F().activeStatusEffects.filter(e => e.type === StatusEffectType.SLOW);
  check('slow refreshes (1 entry, max intensity)', slows.length === 1 && slows[0].intensity === 0.4);
  engine.clearCC(F());
}

// 9. Knockback displaces away from source
{
  F().pos = { x: 1600, y: 700 };
  engine.applyKnockback(F(), 1500, 700, 150);
  check('knockback pushes', Math.abs(F().pos.x - 1750) < 1e-6, `x=${F().pos.x}`);
}

// 10. Dodge: dash 250, cooldown, projectile phase, AoE still hits, root blocks
{
  P().pos = { x: 1500, y: 700 };
  engine.mousePos = { x: 2500, y: 700 };
  check('dodge fires', engine.dodge() === true);
  check('dodge dashed 250', Math.abs(P().pos.x - 1750) < 1e-6, `x=${P().pos.x}`);
  check('dodge cooldown gate', engine.dodge() === false);
  // Projectile phases through during evade window
  P().health = P().maxHealth;
  P().dodgeEvadeUntil = Date.now() + 5000;
  engine.projectiles.push({
    id: 't-dodge', pos: { x: P().pos.x, y: P().pos.y }, angle: 0, speed: 1,
    damage: 500, team: Team.RED, sourceId: 'enemy-champ', range: 500, distanceTravelled: 0,
  });
  for (let i = 0; i < 3; i++) engine.update();
  check('dodge phases projectiles', P().health === P().maxHealth);
  // ...but AoE still lands
  (engine as any).dealAoEDamage(F(), P().pos, 300, 100);
  check('dodge does not evade AoE', P().health < P().maxHealth);
  P().dodgeEvadeUntil = undefined;
  P().health = P().maxHealth;
  // Rooted dodge blocked
  P().dodgeReadyAt = 0;
  engine.applyCC(P(), StatusEffectType.ROOT, 5000);
  check('rooted dodge blocked', engine.dodge() === false);
  engine.clearCC(P());
}

// 11. Block via Titan W reduces damage
{
  engine.init('titan');
  const T = () => engine.entities.get('player-1')!;
  T().abilities!.w.level = 1;
  T().mana = 999;
  T().abilities!.w.lastUsed = 0;
  engine.castAbility(T(), 'w', { x: T().pos.x, y: T().pos.y });
  check('iron skin sets block', (T().blockUntil || 0) > Date.now() && T().blockAmount === 0.5);
  const r = engine.resolveHit(F(), T(), 1000, DamageType.PHYSICAL, false, false);
  check('block + shield stack (1000->250)', Math.abs(r.damage - 250) < 1e-6, `dmg=${r.damage}`);
}

// 12. Combo: valkyrie Q -> BASIC -> BASIC triggers Riftbreaker bonus
{
  engine.init('valkyrie');
  const V = () => engine.entities.get('player-1')!;
  const E = () => engine.entities.get('enemy-champ')!;
  V().pos = { x: 1500, y: 700 };
  E().pos = { x: 1560, y: 700 };
  V().abilities!.q.level = 1;
  V().mana = 999;
  V().abilities!.q.lastUsed = 0;
  const msgs: any[] = [];
  engine.on('message', (d: any) => msgs.push(d));
  engine.castAbility(V(), 'q', { x: 1560, y: 700 });
  engine.fireProjectile(V(), E());
  engine.fireProjectile(V(), E());
  const bonus = engine.projectiles.find(p => p.damageType === DamageType.TRUE && p.damage === 120);
  check('combo bonus projectile (120 true)', !!bonus);
  check('combo message', msgs.some(m => /COMBO: Riftbreaker/.test(m.text) && m.targetId === V().id),
    msgs.map(m => m.text).join(' | '));
  // Target switch breaks the chain
  msgs.length = 0;
  const minion = [...engine.entities.values()].find(e => e.type === EntityType.MINION && !e.isDead)!;
  V().abilities!.q.lastUsed = 0;
  engine.castAbility(V(), 'q', { x: 1560, y: 700 });
  engine.fireProjectile(V(), E());
  engine.fireProjectile(V(), minion);
  check('target switch breaks combo', !msgs.some(m => /COMBO/.test(m.text)));
}

// 13. Titan E roots + damages; shuriken slows on hit
{
  engine.init('titan');
  const T = () => engine.entities.get('player-1')!;
  const E = () => engine.entities.get('enemy-champ')!;
  for (const [id, e] of engine.entities) {
    if (e.type === 'TERRAIN' && e.pos.x > 1300 && e.pos.x < 1800 && e.pos.y > 500 && e.pos.y < 900) {
      engine.entities.delete(id);
    }
  }
  T().pos = { x: 1500, y: 700 };
  E().pos = { x: 1600, y: 700 };
  E().health = E().maxHealth;
  T().abilities!.e.level = 1;
  T().mana = 999;
  T().abilities!.e.lastUsed = 0;
  engine.castAbility(T(), 'e', { x: 1600, y: 700 });
  check('charge roots', E().isRooted === true);
  check('charge damages', E().health < E().maxHealth);
  engine.init('shadow');
  const S = () => engine.entities.get('player-1')!;
  const E2 = () => engine.entities.get('enemy-champ')!;
  for (const [id, e] of engine.entities) {
    if (e.type === 'TERRAIN' && e.pos.x > 1300 && e.pos.x < 1800 && e.pos.y > 500 && e.pos.y < 900) {
      engine.entities.delete(id);
    }
  }
  S().pos = { x: 1500, y: 700 };
  E2().pos = { x: 1600, y: 700 };
  S().abilities!.q.level = 1;
  S().mana = 999;
  S().abilities!.q.lastUsed = 0;
  engine.castAbility(S(), 'q', { x: 1600, y: 700 });
  for (let i = 0; i < 10; i++) engine.update();
  check('shuriken slows', E2().activeStatusEffects.some(e => e.type === StatusEffectType.SLOW));
}

// 14. Minion AI obeys stun; structures never CC'd by AoE riders
{
  const m = [...engine.entities.values()].find(e => e.type === EntityType.MINION && e.team === Team.RED && !e.isDead)!;
  const pm = [...engine.entities.values()].find(e => e.type === EntityType.MINION && e.team === Team.BLUE && !e.isDead)!;
  m.pos = { x: 1500, y: 700 };
  pm.pos = { x: 1520, y: 700 };
  m.target = pm.id;
  m.lastAttackTime = 0;
  engine.applyCC(m, StatusEffectType.STUN, 5000);
  const n0 = engine.projectiles.length;
  engine.updateMinionAI(m, Date.now());
  check('stunned minion holds fire', engine.projectiles.length === n0);
  engine.clearCC(m);
  engine.updateMinionAI(m, Date.now());
  check('unstunned minion fires', engine.projectiles.length > n0);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
