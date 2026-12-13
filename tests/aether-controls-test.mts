// Headless controls probe: attack-move, stop, raw steering, path travel,
// settings validation.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-controls-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { EntityType, StatusEffectType } from '../game/types';
import {
  controls, updateControls, resetControls, keyConflict, DEFAULT_CONTROLS,
} from '../game/controlSettings';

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
P().pos = { x: 1500, y: 700 };

// 1. ATTACK_MOVE ground: travel order + seek flag
engine.handleInput('ATTACK_MOVE', { x: 2500, y: 700, isWorld: true }, 'player-1');
check('attack-move sets travel', !!P().targetPosition && P().seekEnemies === true);

// 2. Acquisition prefers champions over closer minions
{
  const minion = [...engine.entities.values()].find(e => e.type === EntityType.MINION && e.team !== P().team && !e.isDead)!;
  minion.pos = { x: P().pos.x + 100, y: P().pos.y };
  F().pos = { x: P().pos.x + 300, y: P().pos.y };
  F().health = F().maxHealth;
  P().target = undefined;
  engine.update();
  check('champion priority', P().target === F().id, `target=${P().target}`);
  // Without champions nearby: nearest other
  F().pos = { x: 2800, y: 1000 };
  P().target = undefined;
  engine.update();
  check('minion fallback', P().target === minion.id, `target=${P().target}`);
}

// 3. Arrival ends attack-move
{
  // Clear the area so acquisition can't grab a target mid-check.
  for (const e of engine.entities.values()) {
    if (e.team !== P().team && !e.isDead && e.type !== EntityType.TERRAIN) e.pos = { x: 2900, y: 1900 };
  }
  F().pos = { x: 2900, y: 1900 };
  P().pos = { x: 1500, y: 700 };
  P().target = undefined;
  P().targetPosition = { x: P().pos.x + 3, y: P().pos.y };
  P().seekEnemies = true;
  engine.update();
  check('arrival clears order', P().targetPosition === undefined && P().seekEnemies === false);
}

// 4. ATTACK_MOVE on enemy = focused attack
{
  F().pos = { x: P().pos.x + 200, y: P().pos.y };
  engine.handleInput('ATTACK_MOVE', { x: F().pos.x, y: F().pos.y, isWorld: true }, 'player-1');
  check('direct enemy focus', P().target === F().id && P().seekEnemies === false);
}

// 5. STOP clears everything
{
  P().target = 'enemy-champ';
  P().targetPosition = { x: 1, y: 1 };
  P().seekEnemies = true;
  engine.handleInput('STOP', {}, 'player-1');
  check('stop clears', !P().target && !P().targetPosition && P().seekEnemies === false && P().isMoving === false);
}

// 6. Raw MOVE skips enemy detection
{
  F().pos = { x: P().pos.x + 200, y: P().pos.y };
  engine.handleInput('MOVE', { x: F().pos.x, y: F().pos.y, isWorld: true, raw: true }, 'player-1');
  check('raw steering ignores enemy', !P().target && !!P().targetPosition);
  engine.handleInput('MOVE', { x: F().pos.x, y: F().pos.y, isWorld: true }, 'player-1');
  check('normal click still targets', P().target === F().id);
}

// 7. New MOVE cancels attack-move travel
{
  P().seekEnemies = true;
  P().targetPosition = { x: 1, y: 1 };
  P().target = undefined;
  engine.handleInput('MOVE', { x: 500, y: 500, isWorld: true }, 'player-1');
  check('move cancels seek', P().seekEnemies === false);
}

// 8. Path travel across the map arrives (no stuck on terrain)
{
  // Deterministic crossing: god-mode (tower crits/RNG can't kill the
  // traveler) + sterile field (random trees reshape A*; monsters leash).
  // Movement itself is per-tick; only the arena is made deterministic.
  P().maxHealth = 99999;
  P().health = 99999;
  for (const [id, e] of engine.entities) {
    if (e.type === EntityType.TERRAIN || e.type === EntityType.MONSTER || e.type === EntityType.BOSS) engine.entities.delete(id);
  }
  P().pos = { x: 200, y: 1000 };
  P().health = P().maxHealth;
  P().target = undefined;
  engine.handleInput('MOVE', { x: 2800, y: 1500, isWorld: true }, 'player-1');
  let ticks = 0;
  while (P().targetPosition && ticks < 4000 && !P().isDead) {
    engine.update();
    ticks++;
  }
  const d = Math.hypot(P().pos.x - 2800, P().pos.y - 1500);
  check('cross-map arrival', !P().targetPosition && d < 60, `ticks=${ticks} dist=${d.toFixed(0)}`);
}

// 9. Stun pins steering orders too
{
  P().pos = { x: 1500, y: 700 };
  engine.applyCC(P(), StatusEffectType.STUN, 5000);
  engine.handleInput('MOVE', { x: 2500, y: 700, isWorld: true }, 'player-1');
  const x0 = P().pos.x;
  for (let i = 0; i < 5; i++) engine.update();
  check('stun pins travel', P().pos.x === x0);
  engine.clearCC(P());
}

// 10. Settings validation + persistence round-trip
{
  check('reserved key rejected', keyConflict('q', 'MOBA') !== null);
  check('wasd conflict flagged', keyConflict('a', 'WASD') !== null);
  check('free key ok', keyConflict('t', 'WASD') === null);
  updateControls({ scheme: 'WASD', edgeSpeed: 1200 });
  check('settings update', controls.scheme === 'WASD' && controls.edgeSpeed === 1200);
  updateControls({ edgeSpeed: 99999 });
  check('update raw (UI clamps)', controls.edgeSpeed === 99999);
  resetControls();
  check('settings reset', controls.scheme === DEFAULT_CONTROLS.scheme && controls.edgeSpeed === DEFAULT_CONTROLS.edgeSpeed);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
