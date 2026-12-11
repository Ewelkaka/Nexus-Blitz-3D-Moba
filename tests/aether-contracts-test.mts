// Contract enforcement: JSON schemas (contracts/v1) validated against REAL
// game data, plus golden vectors executed against REAL game code.
// Run: npm test (tests/run.mjs, CWD=tests).
import { readFileSync } from 'node:fs';
import { GameEngine } from '../game/engine';
import { EntityType, DamageType, MinionType, HEROES, AbilitySlot } from '../game/types';
import { getHeroAbilities } from '../game/heroData';
import { ITEMS } from '../game/items';
import { PROGRESSION, growthFor, xpForKill, upgradeCheck, abilityValue, abilityNextValue } from '../game/progression';
import { PRACTICE_DRAFT, createDraft, setPendingHero, lockPending, autoPick, isComplete, isHeroAvailable } from '../game/draft';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// Minimal JSON-Schema subset: type (incl. unions + null), required,
// properties, items, enum, minimum/maximum, additionalProperties.
function typeMatches(t: string, value: any): boolean {
  return t === 'object' ? (value !== null && typeof value === 'object' && !Array.isArray(value)) :
    t === 'array' ? Array.isArray(value) :
    t === 'string' ? typeof value === 'string' :
    t === 'number' ? typeof value === 'number' :
    t === 'integer' ? Number.isInteger(value) :
    t === 'boolean' ? typeof value === 'boolean' :
    t === 'null' ? value === null : true;
}
function validateSchema(schema: any, value: any, path: string, errors: string[]): void {
  if (!schema || typeof schema !== 'object') return;
  const t = schema.type;
  if (t) {
    const types = Array.isArray(t) ? t : [t];
    if (!types.some((x) => typeMatches(x, value))) { errors.push(`${path}: expected ${JSON.stringify(t)}`); return; }
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: not in enum`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: below minimum`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: above maximum`);
  }
  if (typeMatches('object', value) && (t === undefined || (Array.isArray(t) ? t : [t]).includes('object'))) {
    for (const k of schema.required || []) {
      if (!(k in value)) errors.push(`${path}.${k}: missing required`);
    }
    for (const [k, sub] of Object.entries(schema.properties || {})) {
      if (k in value) validateSchema(sub, (value as any)[k], `${path}.${k}`, errors);
    }
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
      for (const k of Object.keys(value)) {
        if (!(schema.properties || {})[k]) validateSchema(schema.additionalProperties, (value as any)[k], `${path}.${k}`, errors);
      }
    }
  }
  if (typeMatches('array', value) && schema.items && (t === undefined || (Array.isArray(t) ? t : [t]).includes('array'))) {
    value.forEach((v: any, i: number) => validateSchema(schema.items, v, `${path}[${i}]`, errors));
  }
}

function loadJson(p: string): any {
  return JSON.parse(readFileSync(p, 'utf8'));
}

// 1. Real game data conforms to schemas.
{
  const heroSchema = loadJson('../contracts/v1/hero.schema.json');
  for (const h of HEROES) {
    const errs: string[] = [];
    validateSchema(heroSchema, JSON.parse(JSON.stringify(h)), 'hero', errs);
    check(`hero schema: ${h.id}`, errs.length === 0, errs.slice(0, 2).join('; '));
  }
  const abSchema = loadJson('../contracts/v1/ability.schema.json');
  const abs: any = getHeroAbilities('valkyrie');
  for (const k of ['q', 'w', 'e', 'r']) {
    const errs: string[] = [];
    validateSchema(abSchema, JSON.parse(JSON.stringify(abs[k])), `ability.${k}`, errs);
    check(`ability schema: valkyrie.${k}`, errs.length === 0, errs.slice(0, 2).join('; '));
  }
  const itemSchema = loadJson('../contracts/v1/item.schema.json');
  const items: any[] = Array.isArray(ITEMS) ? ITEMS : Object.values(ITEMS);
  let itemFails = 0;
  for (const it of items.slice(0, 25)) {
    const errs: string[] = [];
    validateSchema(itemSchema, JSON.parse(JSON.stringify(it)), 'item', errs);
    if (errs.length) itemFails++;
  }
  check(`item schema: ${Math.min(items.length, 25)} sampled`, itemFails === 0, `${itemFails} bad`);
  const engine = new GameEngine();
  engine.init('valkyrie');
  const entSchema = loadJson('../contracts/v1/entity.schema.json');
  {
    const errs: string[] = [];
    const p1 = JSON.parse(JSON.stringify(engine.entities.get('player-1')));
    validateSchema(entSchema, p1, 'entity', errs);
    check('entity schema: live player-1', errs.length === 0, errs.slice(0, 2).join('; '));
  }
  const matchSchema = loadJson('../contracts/v1/match.schema.json');
  {
    const errs: string[] = [];
    validateSchema(matchSchema, JSON.parse(JSON.stringify(engine.getMatchSummary())), 'match', errs);
    check('match schema: live summary', errs.length === 0, errs.slice(0, 2).join('; '));
  }
  const protoSchema = loadJson('../contracts/v1/protocol.schema.json');
  {
    const errs: string[] = [];
    validateSchema(protoSchema, {
      hello: { protocol: 1, client: 'web', build: 'test' },
      welcome: { protocol: 1 },
      incompatible: { minProtocol: 1 },
      rejoin: { token: 'rt_test', matchId: 'ABC123' },
      rejoinOk: { lobbyId: 'ABC123' },
      rejoinFailed: { reason: 'Match not found' },
      gameInput: { type: 'ABILITY', data: { key: 'q', x: 1, y: 2 } },
      snapshot: { entities: [], projectiles: [], gameState: 'IN_GAME' },
    }, 'protocol', errs);
    check('protocol schema: v1 envelopes', errs.length === 0, errs.slice(0, 2).join('; '));
  }
}

// 2. Damage vectors.
{
  const v = loadJson('../contracts/v1/vectors/damage.json');
  const engine = new GameEngine();
  engine.init('valkyrie');
  const now: number = v.timeBase;
  const dtype = (s: string) =>
    s === 'PHYSICAL' ? DamageType.PHYSICAL : s === 'MAGICAL' ? DamageType.MAGICAL : DamageType.TRUE;
  for (const c of v.cases) {
    const t: any = { ...(c.target || {}) };
    if (t.blockUntilOffset !== undefined) { t.blockUntil = now + t.blockUntilOffset; delete t.blockUntilOffset; }
    if (t.shieldEndOffset !== undefined) { t.shieldEndTime = now + t.shieldEndOffset; delete t.shieldEndOffset; }
    if (t.dodgeEvadeOffset !== undefined) { t.dodgeEvadeUntil = now + t.dodgeEvadeOffset; delete t.dodgeEvadeOffset; }
    const r = engine.resolveHit({} as any, t as any, c.base, dtype(c.dtype), c.allowCrit, c.evadable, now);
    const e = c.expect;
    check(`damage: ${c.name}`,
      Math.abs(r.damage - e.damage) < 1e-9 && r.crit === e.crit && r.blocked === e.blocked && r.dodged === e.dodged,
      `got=${r.damage}`);
  }
}

// 3. Progression vectors.
{
  const v = loadJson('../contracts/v1/vectors/progression.json');
  check('progression: max level', PROGRESSION.MAX_LEVEL === v.maxLevel);
  for (const e of v.xpForNextLevel) {
    check(`progression: xp ${e.level}->${e.level + 1}`, PROGRESSION.xpForNextLevel(e.level) === e.xp);
  }
  check('progression: ult levels', JSON.stringify(PROGRESSION.ULT_LEVELS) === JSON.stringify(v.ultLevels));
  check('progression: xp table', JSON.stringify(PROGRESSION.XP) === JSON.stringify(v.xpTable));
  for (const g of v.growth) {
    const { class: cls, ...rest } = g;
    check(`progression: growth ${cls}`, JSON.stringify(growthFor(cls)) === JSON.stringify(rest));
  }
  const byType: Record<string, EntityType> = { CHAMPION: EntityType.CHAMPION, TOWER: EntityType.TOWER, MINION: EntityType.MINION };
  for (const [t, xp] of Object.entries(v.xpForKill)) {
    check(`progression: kill xp ${t}`, xpForKill({ type: byType[t] } as any) === xp);
  }
}

// 4. Ability value + upgrade vectors.
{
  const v = loadJson('../contracts/v1/vectors/abilities.json');
  for (const c of v.valueCases) {
    const ab: any = { level: c.level, data: { baseValue: c.base, valuePerLevel: c.perLevel } };
    check(`abilities: value L${c.level}`, abilityValue(ab) === c.value && abilityNextValue(ab) === c.next);
  }
  const slotOf: Record<string, AbilitySlot> = { Q: AbilitySlot.Q, W: AbilitySlot.W, E: AbilitySlot.E, R: AbilitySlot.R };
  for (const c of v.upgradeCases) {
    const ab: any = { level: c.level, maxLevel: c.maxLevel, data: { slot: slotOf[c.slot] } };
    const ent: any = { skillPoints: c.skillPoints, level: c.heroLevel };
    const r = upgradeCheck(ent, ab);
    check(`abilities: ${c.name}`, r.ok === c.ok && (c.ok || r.reason === c.reason), r.reason ?? 'ok');
  }
}

// 5. Draft vectors.
{
  const v = loadJson('../contracts/v1/vectors/draft.json');
  let s = createDraft(PRACTICE_DRAFT);
  for (const op of v.ops) {
    if (op.op === 'pending') s = setPendingHero(s, op.heroId);
    else if (op.op === 'lock') s = lockPending(s);
    else if (op.op === 'autoPick') s = autoPick(s, () => op.rng ?? 0);
  }
  check('draft: locks match',
    JSON.stringify(s.locks.map((l) => ({ heroId: l.heroId, team: l.team, owner: l.owner, slotIndex: l.slotIndex }))) ===
    JSON.stringify(v.expectLocks));
  check('draft: complete', isComplete(s) === v.expectComplete);
  let m = createDraft(PRACTICE_DRAFT);
  m = setPendingHero(m, 'valkyrie');
  m = lockPending(m);
  check('draft: mirror repick rejected', !isHeroAvailable(m, 'valkyrie') && setPendingHero(m, 'valkyrie') === m);
}

// 6. Formation vectors.
{
  const v = loadJson('../contracts/v1/vectors/formation.json');
  const engine = new GameEngine();
  engine.init('valkyrie');
  let exact = true;
  let minDist = Infinity;
  for (const lane of v.lanes) {
    for (const team of v.teams) {
      const pts: Array<{ x: number; y: number }> = [];
      const wps: Array<{ x: number; y: number }> = (engine as any).lanes[lane];
      const start = team === 'BLUE' ? wps[0] : wps[wps.length - 1];
      const next = team === 'BLUE' ? wps[1] : wps[wps.length - 2];
      const len = Math.hypot(next.x - start.x, next.y - start.y) || 1;
      const fx = (next.x - start.x) / len;
      const fy = (next.y - start.y) / len;
      for (const s of v.slots) {
        (engine as any).createMinion(team, lane, s.slot === 3 ? MinionType.RANGED : MinionType.MELEE, s.slot);
        const m = [...engine.entities.values()].filter((x: any) =>
          x.type === EntityType.MINION && x.team === team && (x as any).minionData?.laneId === lane).pop();
        const ox = (m as any).pos.x - start.x;
        const oy = (m as any).pos.y - start.y;
        const lateral = ox * -fy + oy * fx;
        const back = -(ox * fx + oy * fy);
        if (Math.abs(lateral - s.lateral) > 1e-6 || Math.abs(back - s.back) > 1e-6) exact = false;
        pts.push({ x: (m as any).pos.x, y: (m as any).pos.y });
      }
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          minDist = Math.min(minDist, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y));
        }
      }
    }
  }
  check('formation: slot offsets exact', exact);
  check('formation: no overlap', minDist >= v.minionDiameter - 1e-6, `min=${minDist.toFixed(1)}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
