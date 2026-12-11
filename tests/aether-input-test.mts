// Input validation: malformed/hostile game_input must be ignored or clamped,
// never poison engine state. Direct engine.handleInput calls (same path the
// server uses for every client).
// Run: npm test (tests/run.mjs, CWD=tests).
import { GameEngine } from '../game/engine';
import { EntityType, GAME_CONFIG } from '../game/types';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const engine = new GameEngine();
engine.init('valkyrie');
const P = () => engine.entities.get('player-1')!;
const finitePos = () => Number.isFinite(P().pos.x) && Number.isFinite(P().pos.y);

// MOVE: NaN / strings / null data ignored, engine keeps ticking.
engine.handleInput('MOVE', { x: NaN, y: 0, isWorld: true });
check('move NaN ignored', P().targetPosition === undefined && finitePos());
engine.handleInput('MOVE', { x: '999', y: 0, isWorld: true });
check('move string ignored', P().targetPosition === undefined);
engine.handleInput('MOVE', null);
check('move null ignored', P().targetPosition === undefined && finitePos());
// MOVE: out-of-map clamped into the arena.
engine.handleInput('MOVE', { x: 99999, y: -500, isWorld: true });
{
  const t = P().targetPosition!;
  check('move clamped to map', t.x === GAME_CONFIG.MAP_WIDTH && t.y === 0, `${t.x},${t.y}`);
}
// ATTACK_MOVE: same rules.
engine.handleInput('ATTACK_MOVE', { x: NaN, y: NaN, isWorld: true });
check('attack-move NaN ignored', finitePos());
engine.handleInput('ATTACK_MOVE', { x: -100, y: 99999, isWorld: true });
{
  const t = P().targetPosition!;
  check('attack-move clamped', t.x === 0 && t.y === GAME_CONFIG.MAP_HEIGHT, `${t.x},${t.y}`);
}
// ABILITY: bad key / NaN leaves mana and cooldowns untouched.
{
  const m0 = P().mana;
  const lu0 = (P().abilities as any).q.lastUsed;
  engine.handleInput('ABILITY', { key: 'zzz', x: 1, y: 1, isWorld: true });
  engine.handleInput('ABILITY', { key: 'q', x: NaN, y: 0, isWorld: true });
  engine.handleInput('ABILITY', null);
  check('ability garbage ignored', P().mana === m0 && (P().abilities as any).q.lastUsed === lu0);
}
// ABILITY: target beyond range clamps to range (server mirrors client).
{
  (P().abilities as any).q.level = 1;
  P().mana = 999;
  (P().abilities as any).q.lastUsed = 0;
  P().pos = { x: 1500, y: 1000 };
  let cast: any = null;
  engine.on('ability_cast', (d: any) => { cast = d; });
  const range = (P().abilities as any).q.data.range;
  engine.handleInput('ABILITY', { key: 'q', x: 1500 + range + 500, y: 1000, isWorld: true });
  const d = cast ? Math.hypot(cast.x - 1500, cast.y - 1000) : Infinity;
  check('ability range clamped server-side', cast !== null && d <= range + 1e-6, `d=${d.toFixed(1)}/${range}`);
}
// DODGE/WARD: NaN rejected without state damage.
engine.handleInput('DODGE', { x: NaN, y: 0, isWorld: true });
engine.handleInput('WARD', { x: 0, y: NaN, isWorld: true });
check('dodge/ward NaN ignored', finitePos() && engine.wards.length === 0);
// Engine still simulates after the hostile batch.
engine.update();
check('sim alive after hostile inputs', finitePos());

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
