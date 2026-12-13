// Ability behavior-contract suite (D14 SSOT enforcer): every hero/slot is
// CAST headless and its DECLARED effects are observed — pos moved, shield
// set, projectile spawned, AoE damage, CC/buff applied. Catches
// data-vs-behavior drift mechanically. Deterministic sim clock (Date.now
// stub; own process, no cross-suite pollution).
import { GameEngine } from '../game/engine';
import { Team, EntityType, StatusEffectType, BuffType, AbilityType } from '../game/types';
import { getHeroAbilities } from '../game/heroData';
import { allCanonicalAbilities, validateAbilityDefs, ABILITY_CONTRACT_VERSION } from '../game/abilityDefs';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// ---- deterministic clock ----
let fakeNow = 1700000000000;
const realNow = Date.now;
Date.now = () => fakeNow;
const tick = (engine: GameEngine, n: number, dtMs = 1000 / 128) => {
  for (let i = 0; i < n; i++) { fakeNow += dtMs; engine.update(); }
};

const HEROES = ['valkyrie', 'ignis', 'shadow', 'titan', 'hawk'] as const;

// ---- 1. schema: all 20 AbilityData carry the contracted shape ----
{
  const req = ['id', 'slot', 'type', 'castTime', 'cooldown', 'manaCost', 'range', 'baseValue', 'valuePerLevel', 'name', 'description'];
  let bad = 0;
  for (const h of HEROES) {
    const abs = getHeroAbilities(h) as any;
    for (const slot of ['q', 'w', 'e', 'r']) {
      const a = abs[slot];
      const missing = req.filter((k) => a[k] === undefined);
      if (missing.length > 0) { bad++; console.log(`FAIL  schema ${h}.${slot} missing ${missing.join(',')}`); failures++; }
      if (a.cooldown < 0 || a.manaCost < 0 || a.range < 0) { bad++; console.log(`FAIL  schema ${h}.${slot} negative value`); failures++; }
    }
  }
  check('ability schema holds (20 defs)', bad === 0);
}

// ---- 2. behavior contracts (observed, not assumed) ----
type Ctx = { engine: GameEngine; me: any; foe: any };
function setup(hero: string): Ctx {
  const engine = new GameEngine();
  engine.multiplayer = false;
  engine.playerID = 'player-1';
  engine.init(hero);
  const me = engine.entities.get('player-1')!;
  const foe = engine.entities.get('enemy-champ')!;
  me.level = 18; me.skillPoints = 99; me.mana = me.maxMana;
  const abs = getHeroAbilities(hero);
  for (const slot of ['q', 'w', 'e', 'r'] as const) {
    const times = slot === 'r' ? 3 : 1;
    for (let i = 0; i < times; i++) engine.upgradeAbilityFor(me, (abs[slot] as any).id);
  }
  me.pos = { x: 1500, y: 1000 };
  foe.pos = { x: 1600, y: 1000 };
  foe.health = foe.maxHealth;
  // Deterministic dummy: freeze foe AI (it wanders/casts otherwise),
  // over-toughen it (corpses skip CC, and max-HP varies by random foe
  // hero — damage stays observable via health < max), and clear the
  // randomly-placed jungle (trees/monsters wander onto corridors).
  engine.aiControllers.delete('enemy-champ');
  foe.maxHealth = 99999;
  foe.health = 99999;
  for (const [id, e] of engine.entities) {
    if (e.type === EntityType.TERRAIN || e.type === EntityType.MONSTER || e.type === EntityType.BOSS) engine.entities.delete(id);
  }
  return { engine, me, foe };
}

// Terrain immunity (D14 product fix): decor trees take no projectile or
// AoE damage, matching the targeting/acquisition/click exclusions.
function plantTree(engine: GameEngine, x: number, y: number): any {
  const tree: any = {
    id: 'test-tree', type: EntityType.TERRAIN, team: Team.NEUTRAL,
    pos: { x, y }, radius: 40, health: 1000, maxHealth: 1000,
    isDead: false, isVisible: true,
  };
  engine.entities.set(tree.id, tree);
  return tree;
}
const moved = (before: any, after: any) => Math.hypot(after.x - before.x, after.y - before.y) > 1;
const hasCC = (e: any, t: StatusEffectType) => (e.activeStatusEffects || []).some((s: any) => s.type === t);
const hasBuff = (e: any, t: BuffType) => (e.activeBuffs || []).some((b: any) => b.type === t);

// valkyrie: Q dash+damage, W shield, E blink-only, R self-knockup
{
  const { engine, me, foe } = setup('valkyrie');
  const p0 = { ...me.pos }; const h0 = foe.health;
  engine.castAbility(me, 'q', { x: 2000, y: 1000 });
  check('valk Q dashes', moved(p0, me.pos));
  tick(engine, 4);
  check('valk Q damages near landing', foe.health < h0, `hp=${Math.round(foe.health)}/${Math.round(h0)}`);
}
{
  const { engine, me } = setup('valkyrie');
  engine.castAbility(me, 'w', { x: 1500, y: 1000 });
  check('valk W shields', (me.shield || 0) > 0, `shield=${Math.round(me.shield || 0)}`);
}
{
  const { engine, me, foe } = setup('valkyrie');
  const p0 = { ...me.pos }; const h0 = foe.health;
  engine.castAbility(me, 'e', { x: 2000, y: 1000 });
  check('valk E blinks without damage', moved(p0, me.pos) && foe.health === h0);
}
{
  const { engine, me, foe } = setup('valkyrie');
  foe.pos = { x: 1560, y: 1000 }; const h0 = foe.health;
  engine.castAbility(me, 'r', { x: 2000, y: 1000 });
  tick(engine, 4);
  check('valk R self-AoE + airborne', foe.health < h0 && hasCC(foe, StatusEffectType.AIRBORNE));
}
// ignis: Q projectile, W self-shield, E blink, R AoE+slow
{
  const { engine, me } = setup('ignis');
  const n0 = engine.projectiles.length;
  engine.castAbility(me, 'q', { x: 2500, y: 1000 });
  check('ignis Q spawns projectile', engine.projectiles.length === n0 + 1);
}
{
  const { engine, me } = setup('ignis');
  engine.castAbility(me, 'w', { x: 1500, y: 1000 });
  check('ignis W shields (no pillar)', (me.shield || 0) > 0 && engine.projectiles.length === 0);
}
{
  const { engine, me } = setup('ignis');
  const p0 = { ...me.pos };
  engine.castAbility(me, 'e', { x: 2500, y: 1000 });
  check('ignis E blinks 300', Math.abs(Math.hypot(me.pos.x - p0.x, me.pos.y - p0.y) - 300) < 5);
}
{
  const { engine, me, foe } = setup('ignis');
  foe.pos = { x: 1700, y: 1000 }; const h0 = foe.health;
  engine.castAbility(me, 'r', { x: 1700, y: 1000 });
  tick(engine, 4);
  check('ignis R AoE + slow', foe.health < h0 && hasCC(foe, StatusEffectType.SLOW));
}
// shadow: Q projectile+slow, W blue-buff, E dash, R blink+silence
{
  const { engine, me, foe } = setup('shadow');
  // Off-lane duel: the opening wave marches mid (y=1000) and body-blocks
  // skillshots — intended MOBA mechanic, but this check wants clean flight.
  me.pos = { x: 1500, y: 500 };
  foe.pos = { x: 1900, y: 500 };
  engine.castAbility(me, 'q', { x: 2500, y: 500 });
  tick(engine, 60);
  check('shadow Q projectile slows on hit', hasCC(foe, StatusEffectType.SLOW), `hp=${Math.round(foe.health)}`);
}
{
  const { engine, me } = setup('shadow');
  engine.castAbility(me, 'w', { x: 1500, y: 1000 });
  check('shadow W grants haste-buff, no stealth flag', hasBuff(me, BuffType.BLUE_BUFF) && (me as any).isInvisible !== true);
}
{
  const { engine, me, foe } = setup('shadow');
  const p0 = { ...me.pos }; const h0 = foe.health;
  engine.castAbility(me, 'e', { x: 2500, y: 1000 });
  check('shadow E dashes without damage', moved(p0, me.pos) && foe.health === h0);
}
{
  const { engine, me, foe } = setup('shadow');
  foe.pos = { x: 1900, y: 1000 }; const h0 = foe.health; const p0 = { ...me.pos };
  engine.castAbility(me, 'r', { x: 1900, y: 1000 });
  tick(engine, 4);
  check('shadow R blinks + silences', moved(p0, me.pos) && foe.health < h0 && hasCC(foe, StatusEffectType.SILENCE));
}
// titan: Q self-AoE+slow, W shield, E charge+root, R self-stun
{
  const { engine, me, foe } = setup('titan');
  foe.pos = { x: 1560, y: 1000 }; const h0 = foe.health;
  engine.castAbility(me, 'q', { x: 2500, y: 1000 });
  tick(engine, 4);
  check('titan Q self-AoE + slow', foe.health < h0 && hasCC(foe, StatusEffectType.SLOW));
}
{
  const { engine, me } = setup('titan');
  engine.castAbility(me, 'w', { x: 1500, y: 1000 });
  check('titan W shields', (me.shield || 0) > 0);
}
{
  const { engine, me, foe } = setup('titan');
  foe.pos = { x: 1750, y: 1000 }; const h0 = foe.health;
  engine.castAbility(me, 'e', { x: 2500, y: 1000 });
  tick(engine, 4);
  check('titan E charges + roots', moved({ x: 1500, y: 1000 }, me.pos) && foe.health < h0 && hasCC(foe, StatusEffectType.ROOT));
}
{
  const { engine, me, foe } = setup('titan');
  foe.pos = { x: 1600, y: 1000 }; const h0 = foe.health;
  engine.castAbility(me, 'r', { x: 1500, y: 1000 });
  tick(engine, 4);
  check('titan R quake + stun', foe.health < h0 && hasCC(foe, StatusEffectType.STUN));
}
// hawk: Q projectile, W boss-buff, E backdash, R AoE+slow
{
  const { engine, me } = setup('hawk');
  const n0 = engine.projectiles.length;
  engine.castAbility(me, 'q', { x: 2500, y: 1000 });
  check('hawk Q spawns projectile', engine.projectiles.length === n0 + 1);
}
{
  const { engine, me } = setup('hawk');
  engine.castAbility(me, 'w', { x: 1500, y: 1000 });
  check('hawk W grants attack buff', hasBuff(me, BuffType.BOSS_BUFF));
}
{
  const { engine, me } = setup('hawk');
  const p0 = { ...me.pos };
  engine.castAbility(me, 'e', { x: 2500, y: 1000 });
  check('hawk E vaults backwards', me.pos.x < p0.x - 100 && Math.abs(me.pos.x - (p0.x - 200)) < 5);
}
{
  const { engine, me, foe } = setup('hawk');
  foe.pos = { x: 1900, y: 1000 }; const h0 = foe.health;
  engine.castAbility(me, 'r', { x: 1900, y: 1000 });
  tick(engine, 4);
  check('hawk R rains + slows', foe.health < h0 && hasCC(foe, StatusEffectType.SLOW));
}

// ---- 3. terrain immunity: planted tree on the corridor changes nothing ----
{
  const { engine, me, foe } = setup('shadow');
  me.pos = { x: 1500, y: 500 };
  foe.pos = { x: 1900, y: 500 };
  const tree = plantTree(engine, 1700, 500);
  engine.castAbility(me, 'q', { x: 2500, y: 500 });
  tick(engine, 60);
  check('skillshot flies through trees', foe.health < foe.maxHealth && tree.health === 1000,
    `foe=${Math.round(foe.health)} tree=${tree.health}`);
}
{
  const { engine, me, foe } = setup('ignis');
  me.pos = { x: 1500, y: 500 };
  foe.pos = { x: 1700, y: 500 };
  const tree = plantTree(engine, 1700, 500);
  engine.castAbility(me, 'r', { x: 1700, y: 500 });
  tick(engine, 4);
  check('AoE ignores trees', foe.health < foe.maxHealth && tree.health === 1000,
    `foe=${Math.round(foe.health)} tree=${tree.health}`);
}

// ---- 4. SSOT layer: 20 canonical defs, valid, derived from heroData ----
{
  const all = allCanonicalAbilities();
  check('20 canonical abilities', all.length === 20);
  const errs = validateAbilityDefs();
  check('canonical validation clean', errs.length === 0, errs.slice(0, 3).join('; '));
  check('contract version pinned', all.every((a) => a.contractVersion === ABILITY_CONTRACT_VERSION));
  let synced = 0;
  for (const h of ['valkyrie', 'ignis', 'shadow', 'titan', 'hawk']) {
    const abs = getHeroAbilities(h) as any;
    for (const s of ['q', 'w', 'e', 'r']) {
      const c = all.find((a) => a.heroId === h && a.slot === s)!;
      if (c.cooldownMs === abs[s].cooldown && c.manaCost === abs[s].manaCost && c.range === abs[s].range &&
          c.baseValue === abs[s].baseValue && c.valuePerLevel === abs[s].valuePerLevel) synced++;
    }
  }
  check('canonical numbers mirror heroData (20/20)', synced === 20, `${synced}/20`);
}

// ---- 5. description honesty audit: text must name the observed kit ----
{
  const NEEDLES: Array<[string, 'q' | 'w' | 'e' | 'r', string[]]> = [
    ['valkyrie', 'q', ['dash']], ['valkyrie', 'w', ['shield']], ['valkyrie', 'e', ['blink']],
    ['valkyrie', 'r', ['knockback', 'airborne']],
    ['ignis', 'q', ['fireball']], ['ignis', 'w', ['shield']], ['ignis', 'e', ['teleport']],
    ['ignis', 'r', ['area', 'slow']],
    ['shadow', 'q', ['shuriken', 'slow']], ['shadow', 'w', ['mana', 'cooldown']],
    ['shadow', 'e', ['dash']], ['shadow', 'r', ['blink', 'silen']],
    ['titan', 'q', ['slam']], ['titan', 'w', ['shield']], ['titan', 'e', ['charge', 'root']],
    ['titan', 'r', ['stun']],
    ['hawk', 'q', ['arrow']], ['hawk', 'w', ['attack']], ['hawk', 'e', ['dash']],
    ['hawk', 'r', ['arrows', 'slow']],
  ];
  let bad = 0;
  for (const [h, s, words] of NEEDLES) {
    const t = ((getHeroAbilities(h)[s].name || '') + ' ' + (getHeroAbilities(h)[s].description || '')).toLowerCase();
    const miss = words.filter((w) => !t.includes(w));
    if (miss.length > 0) { bad++; console.log(`FAIL  desc ${h}.${s} misses [${miss.join(',')}]`); failures++; }
  }
  check(`descriptions name observed kits (${NEEDLES.length} slots)`, bad === 0);
}

// ---- 6. server authority: rejections emit nothing, cost nothing ----
{
  const { engine, me } = setup('ignis');
  let casts = 0;
  engine.on('ability_cast', () => casts++);
  me.mana = 0;
  engine.castAbility(me, 'q', { x: 2500, y: 1000 });
  check('broke cast rejected silently', casts === 0 && me.mana === 0);
}
{
  const { engine, me } = setup('ignis');
  let casts = 0;
  engine.on('ability_cast', () => casts++);
  engine.castAbility(me, 'q', { x: 2500, y: 1000 });
  engine.castAbility(me, 'q', { x: 2500, y: 1000 });
  check('double-cast pays once', casts === 1 && me.mana === me.maxMana - 40, `mana=${me.mana}`);
}
{
  const { engine, me } = setup('ignis');
  const p0 = { ...me.pos };
  engine.castAbility(me, 'e', { x: 99999, y: -99999 });
  const d = Math.hypot(me.pos.x - p0.x, me.pos.y - p0.y);
  check('blink capped at 300 regardless of target', d <= 300.01, `moved=${d.toFixed(0)}`);
}

// ---- 7. D16 decision lock: Ignis variant A (mechanic kept, text adapted) ----
{
  const abs = getHeroAbilities('ignis') as any;
  check('ignis A-locked: W Flame Shield', abs.w.name === 'Flame Shield' && /shield for 4 seconds/.test(abs.w.description));
  check('ignis A-locked: E Blink', abs.e.name === 'Blink' && /Teleport/.test(abs.e.description));
  check('ignis A-locked: R Inferno', abs.r.name === 'Inferno' && /Detonate/.test(abs.r.description));
  const text = JSON.stringify(abs);
  check('ignis pre-D14 names absent', !['Flame Pillar', 'Blaze Shield', 'Meteor'].some((b) => text.includes(b)));
}

// ---- 8. D16: dead radius registry mirrored, never enforced ----
{
  const all = allCanonicalAbilities();
  const declared = all.filter((a) => a.radius.declared !== null).length;
  check('radius declared on 6 slots, enforced nowhere',
    declared === 6 && all.every((a) => a.radius.enforced === false), `declared=${declared}`);
}

// ---- 9. D17: heroData.type agrees with observed target shape (20/20) ----
{
  const all = allCanonicalAbilities();
  let bad = 0;
  for (const h of HEROES) {
    const abs = getHeroAbilities(h) as any;
    for (const s of ['q', 'w', 'e', 'r']) {
      const t = abs[s].type as AbilityType;
      const want = t === AbilityType.SELF ? 'self' : 'point';
      const got = all.find((a) => a.heroId === h && a.slot === s)!.targetType;
      if (want !== got) { bad++; console.log(`FAIL  type-shape ${h}.${s} type=${AbilityType[t]} target=${got}`); failures++; }
    }
  }
  check('type-shape agreement (20 slots)', bad === 0);
}

// ---- 10. D17: server input path guards (death/silence/key) ----
{
  const { engine, me } = setup('ignis');
  me.isDead = true;
  const m0 = me.mana;
  engine.handleInput('ABILITY', { key: 'q', x: 2500, y: 1000, isWorld: true });
  check('dead cast rejected, mana kept', me.mana === m0, `mana=${me.mana}`);
}
{
  const { engine, me } = setup('ignis');
  me.isSilenced = true;
  const m0 = me.mana;
  engine.handleInput('ABILITY', { key: 'q', x: 2500, y: 1000, isWorld: true });
  check('silenced cast rejected, mana kept', me.mana === m0, `mana=${me.mana}`);
}
{
  const { engine, me } = setup('ignis');
  const m0 = me.mana;
  engine.handleInput('ABILITY', { key: 'x', x: 2500, y: 1000, isWorld: true } as any);
  engine.handleInput('ABILITY', { key: 'q', x: NaN, y: 1000, isWorld: true });
  check('bad key / NaN rejected, mana kept', me.mana === m0, `mana=${me.mana}`);
}

// ---- 11. D18: range-boundary + hostile-input battery (server path) ----
{
  const { engine, me } = setup('ignis');
  let cast: any = null;
  engine.on('ability_cast', (d: any) => { cast = d; });
  engine.handleInput('ABILITY', { key: 'r', x: 2500, y: 1000, isWorld: true }); // d=1000 exactly
  check('R at exact boundary lands unclamped', cast !== null && Math.abs(cast.x - 2500) < 1, `x=${cast?.x}`);
}
{
  const { engine, me } = setup('ignis');
  let cast: any = null;
  engine.on('ability_cast', (d: any) => { cast = d; });
  engine.handleInput('ABILITY', { key: 'r', x: 2501, y: 1000, isWorld: true }); // 1 past
  check('R past boundary clamped to 1000', cast !== null && Math.abs(cast.x - 2500) < 1, `x=${cast?.x}`);
}
{
  const { engine, me } = setup('ignis');
  const m0 = me.mana;
  let casts = 0;
  engine.on('ability_cast', () => casts++);
  engine.handleInput('ABILITY', { key: 'q', x: Infinity, y: 1000, isWorld: true });
  check('Infinity rejected, mana kept', casts === 0 && me.mana === m0);
}
{
  const { engine, me } = setup('ignis');
  let cast: any = null;
  engine.on('ability_cast', (d: any) => { cast = d; });
  engine.handleInput('ABILITY', { key: 'q', x: -50000, y: 1e9, isWorld: true });
  const d = cast ? Math.hypot(cast.x - 1500, cast.y - 1000) : Infinity;
  check('absurd coords clamped to 800, finite', cast !== null && Number.isFinite(cast.x) && d <= 800.01, `d=${d.toFixed(1)}`);
}
{
  const { engine, me } = setup('ignis');
  let cast: any = null;
  engine.on('ability_cast', (d: any) => { cast = d; });
  engine.handleInput('ABILITY', { key: 'r', x: 2000, y: 1000, isWorld: true, targetId: 'enemy-champ' } as any);
  check('fabricated targetId ignored, point rules', cast !== null && Math.abs(cast.x - 2000) < 1, `x=${cast?.x}`);
}
{
  const { engine, me } = setup('ignis');
  const p0 = { ...me.pos };
  engine.handleInput('ABILITY', { key: 'e', x: 99999, y: -99999, isWorld: true });
  const d = Math.hypot(me.pos.x - p0.x, me.pos.y - p0.y);
  check('server-path E blink capped at 300', d <= 300.01, `moved=${d.toFixed(0)}`);
}
{
  const a = setup('ignis');
  const b = setup('ignis');
  let xa = 0, xb = 0;
  a.engine.on('ability_cast', (d: any) => { xa = d.x; });
  b.engine.on('ability_cast', (d: any) => { xb = d.x; });
  a.engine.handleInput('ABILITY', { key: 'r', x: 7500, y: 1000, isWorld: true }); // raw client
  b.engine.handleInput('ABILITY', { key: 'r', x: 2500, y: 1000, isWorld: true }); // pre-clamped
  check('server ignores client pre-clamp (same landing)', Math.abs(xa - xb) < 1e-6, `${xa}/${xb}`);
}

// ---- 12. D19: declared range == observed executor cap (Q-deltas) ----
{
  const { engine, me } = setup('valkyrie');
  const p0 = { ...me.pos };
  engine.handleInput('ABILITY', { key: 'q', x: 99999, y: 1000, isWorld: true });
  const moved = Math.hypot(me.pos.x - p0.x, me.pos.y - p0.y);
  const declared = (getHeroAbilities('valkyrie') as any).q.range;
  check('valk Q declared == dash cap', declared === 150 && Math.abs(moved - 150) < 1, `${declared}/${moved.toFixed(0)}`);
}
{
  const { engine, me } = setup('shadow');
  const p0 = { ...me.pos };
  engine.handleInput('ABILITY', { key: 'e', x: 99999, y: 1000, isWorld: true });
  const moved = Math.hypot(me.pos.x - p0.x, me.pos.y - p0.y);
  const declared = (getHeroAbilities('shadow') as any).e.range;
  check('shadow E declared == dash cap', declared === 200 && Math.abs(moved - 200) < 1, `${declared}/${moved.toFixed(0)}`);
}
{
  const { engine, me } = setup('shadow');
  const p0 = { ...me.pos };
  engine.handleInput('ABILITY', { key: 'r', x: 99999, y: 1000, isWorld: true });
  const moved = Math.hypot(me.pos.x - p0.x, me.pos.y - p0.y);
  const declared = (getHeroAbilities('shadow') as any).r.range;
  check('shadow R declared == blink cap', declared === 400 && Math.abs(moved - 400) < 1, `${declared}/${moved.toFixed(0)}`);
}
{
  const { engine, me } = setup('shadow');
  engine.handleInput('ABILITY', { key: 'q', x: 99999, y: 1000, isWorld: true });
  const pr = engine.projectiles[engine.projectiles.length - 1]?.range;
  const declared = (getHeroAbilities('shadow') as any).q.range;
  check('shadow Q declared == projectile range', declared === 700 && pr === 700, `${declared}/${pr}`);
}
{
  const { engine, me } = setup('hawk');
  engine.handleInput('ABILITY', { key: 'q', x: 99999, y: 1000, isWorld: true });
  const pr = engine.projectiles[engine.projectiles.length - 1]?.range;
  const declared = (getHeroAbilities('hawk') as any).q.range;
  check('hawk Q declared == projectile range', declared === 1000 && pr === 1000, `${declared}/${pr}`);
}

// ---- 13. D20: UX-contract guards (HUD rule == server rule; kill shape) ----
{
  const { engine, me } = setup('ignis');
  const base = (getHeroAbilities('ignis') as any).q.cooldown;
  const plain = engine.cooldownOf(me, base);
  engine.applyBuff(me, BuffType.BLUE_BUFF, 60000);
  const reduced = engine.cooldownOf(me, base);
  check('cooldownOf honors Blue CDR', plain === base && reduced === base * 0.85, `${plain}/${reduced}`);
}
{
  const { engine, me } = setup('ignis');
  const base = (getHeroAbilities('ignis') as any).q.cooldown;
  engine.handleInput('ABILITY', { key: 'q', x: 2500, y: 1000, isWorld: true });
  engine.applyBuff(me, BuffType.BLUE_BUFF, 60000);
  fakeNow += base * 0.9; // past 0.85x reduced CD, inside raw base CD
  const ab = (me.abilities as any).q;
  const hudReady = fakeNow - ab.lastUsed >= engine.cooldownOf(me, base);
  const rawReady = fakeNow - ab.lastUsed >= base;
  const m0 = me.mana;
  engine.handleInput('ABILITY', { key: 'q', x: 2500, y: 1000, isWorld: true });
  check('HUD rule and server gate agree under CDR', hudReady && !rawReady && me.mana < m0, `mana=${me.mana}`);
}
{
  const { engine, me, foe } = setup('ignis');
  let kill: any = null;
  engine.on('kill', (d: any) => { kill = d; });
  foe.health = 1;
  engine.handleInput('ABILITY', { key: 'r', x: foe.pos.x, y: foe.pos.y, isWorld: true });
  check('kill emit carries targetId (aim-clear contract)', kill !== null && kill.targetId === foe.id, `target=${kill?.targetId}`);
}

Date.now = realNow;
console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
