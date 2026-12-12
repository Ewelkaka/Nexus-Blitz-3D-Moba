// Headless match-flow probe for Aether Rift (engine-level, no DOM).
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-matchend-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { GameState, Team, EntityType } from '../game/types';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const engine = new GameEngine();
engine.multiplayer = true; // headless: sounds go to queue instead of howler
engine.init('valkyrie');

// 1. Nexus kill -> exactly one game_over, winner BLUE, state VICTORY
let gameOverCount = 0;
let lastPayload: any = null;
engine.on('game_over', (d: any) => { gameOverCount++; lastPayload = d; });

const redNexus = engine.entities.get('red-nexus')!;
redNexus.health = 1;
const killer = engine.entities.get('player-1')!;
// Legal preconditions: shield drops only with defenses down (D5 fix).
for (const e of engine.entities.values()) {
  if (e.team === Team.RED && (e.type === EntityType.TOWER || e.type === EntityType.INHIBITOR)) e.isDead = true;
}
// Point-blank projectile: starts inside the target's radius so the real
// projectile-collision path (not a direct flag flip) registers the kill.
engine.projectiles.push({
  id: 'test-proj-1',
  pos: { x: redNexus.pos.x + 5, y: redNexus.pos.y },
  angle: Math.PI,
  speed: 10,
  damage: 99999,
  team: killer.team,
  sourceId: killer.id,
  range: 500,
  distanceTravelled: 0,
});
for (let i = 0; i < 30; i++) engine.update();
check('victory on red nexus death', engine.gameState === GameState.VICTORY, engine.gameState);
check('winner is BLUE', engine.winningTeam === Team.BLUE, String(engine.winningTeam));
check('game_over fired exactly once', gameOverCount === 1, `count=${gameOverCount}`);
// One-shot: further ticks must not re-fire
for (let i = 0; i < 30; i++) engine.update();
check('no repeated game_over', gameOverCount === 1, `count=${gameOverCount}`);

// 2. Frozen sim: no spawns, no AI movement, no projectile motion, no respawns
const countAfter = engine.entities.size;
const minion = [...engine.entities.values()].find(e => e.type === EntityType.MINION && !e.isDead);
const mpos = minion ? { ...minion.pos } : null;
const projCount = engine.projectiles.length;
const projPos = engine.projectiles.map(p => ({ ...p.pos }));
for (let i = 0; i < 60; i++) engine.update();
check('no new entities after game over', engine.entities.size === countAfter, `${countAfter} -> ${engine.entities.size}`);
check('minion AI frozen', !minion || (minion.pos.x === mpos!.x && minion.pos.y === mpos!.y));
check('projectiles frozen', engine.projectiles.length === projCount &&
  engine.projectiles.every((p, i) => p.pos.x === projPos[i].x && p.pos.y === projPos[i].y),
  `projectiles=${projCount}`);

// Response: input blocked after game over (both move and attack orders ignored)
{
  const p: any = engine.entities.get('player-1');
  const before = JSON.stringify({ t: p.target, tp: p.targetPosition });
  engine.handleInput('MOVE', { x: 1500, y: 1000, isWorld: true });
  const after = JSON.stringify({ t: p.target, tp: p.targetPosition });
  check('input blocked after game over', before === after, after);
}

// 3. Summary contents
const s: any = lastPayload?.summary;
check('summary present', !!s);
check('summary duration > 0', (s?.durationMs ?? 0) > 0, `durationMs=${s?.durationMs}`);
check('summary winner BLUE', s?.winner === Team.BLUE, String(s?.winner));
check('summary has team stats', typeof s?.blueKills === 'number' && typeof s?.redDeaths === 'number' &&
  typeof s?.blueAssists === 'number' && typeof s?.redTowersLost === 'number');
check('summary champions listed', Array.isArray(s?.champions) && s.champions.length >= 2,
  `champions=${s?.champions?.length}`);

// 4. Tower stat counted exactly once (fresh match)
engine.init('valkyrie');
let towerKills = 0;
const towerId = [...engine.entities.values()].find(e => e.type === EntityType.TOWER && e.team === Team.RED)!.id;
engine.on('kill', (d: any) => { if (d.targetId === towerId) towerKills++; });
const tower = engine.entities.get(towerId)!;
engine.projectiles.push({
  id: 'test-proj-2',
  pos: { x: tower.pos.x + 5, y: tower.pos.y },
  angle: Math.PI,
  speed: 10,
  damage: 99999,
  team: Team.BLUE,
  sourceId: 'player-1',
  range: 500,
  distanceTravelled: 0,
});
for (let i = 0; i < 30; i++) engine.update();
check('tower destroyed counted once', engine.towersDestroyed[Team.RED] === 1,
  `redTowersLost=${engine.towersDestroyed[Team.RED]}`);
check('tower kill emitted once', towerKills === 1, `count=${towerKills}`);
for (let i = 0; i < 30; i++) engine.update();
check('tower count stable', engine.towersDestroyed[Team.RED] === 1);

// 5. PLAY AGAIN path: full reset via init()
engine.init('valkyrie');
const bn = engine.entities.get('blue-nexus')!;
const rn = engine.entities.get('red-nexus')!;
const p1 = engine.entities.get('player-1')!;
check('re-init state IN_GAME', engine.gameState === GameState.IN_GAME);
check('re-init nexus HP full', bn.health === bn.maxHealth && rn.health === rn.maxHealth && !bn.isDead && !rn.isDead);
check('re-init stats zeroed', p1.kills === 0 && p1.deaths === 0 && p1.assists === 0);
check('re-init towers reset', engine.towersDestroyed[Team.BLUE] === 0 && engine.towersDestroyed[Team.RED] === 0);
check('re-init winner cleared', engine.winningTeam === null && engine.gameOverAt === 0);
check('re-init minions spawned', [...engine.entities.values()].some(e => e.type === EntityType.MINION));

// 6. DEFEAT path: blue nexus dies -> DEFEAT, winner RED
let over2: any = null;
let over2Count = 0;
engine.on('game_over', (d: any) => { over2Count++; over2 = d; });
const blueNexus = engine.entities.get('blue-nexus')!;
blueNexus.health = 1;
for (const e of engine.entities.values()) {
  if (e.team === Team.BLUE && (e.type === EntityType.TOWER || e.type === EntityType.INHIBITOR)) e.isDead = true;
}
engine.projectiles.push({
  id: 'test-proj-3',
  pos: { x: blueNexus.pos.x - 5, y: blueNexus.pos.y },
  angle: 0,
  speed: 10,
  damage: 99999,
  team: Team.RED,
  sourceId: 'enemy-champ',
  range: 500,
  distanceTravelled: 0,
});
for (let i = 0; i < 30; i++) engine.update();
check('defeat on blue nexus death', engine.gameState === GameState.DEFEAT, engine.gameState);
check('winner is RED', engine.winningTeam === Team.RED, String(engine.winningTeam));
check('defeat game_over once', over2Count === 1, `count=${over2Count}`);
check('defeat summary winner RED', over2?.summary?.winner === Team.RED);

// 7. MAIN MENU path: exit parks sim so stray ticks are no-ops
engine.entities.clear();
engine.projectiles = [];
engine.aiControllers.clear();
engine.gameState = GameState.MAIN_MENU;
engine.winningTeam = null;
engine.gameOverAt = 0;
for (let i = 0; i < 10; i++) engine.update(); // must not throw, must not spawn
check('menu exit stable (no entities, no crash)', engine.entities.size === 0);

// 8. Nexus gating: invulnerable while any same-team tower/inhibitor
// lives; damageable once all are down; dead nexus takes no more.
engine.init('valkyrie');
engine.multiplayer = true;
const gated = engine.entities.get('red-nexus')!;
const gatedHp = gated.health;
let gatedOver = 0;
engine.on('game_over', () => { gatedOver++; });
const mkProj = (id: string) => ({
  id,
  pos: { x: gated.pos.x + 5, y: gated.pos.y },
  angle: Math.PI,
  speed: 10,
  damage: 99999,
  team: Team.BLUE,
  sourceId: 'player-1',
  range: 500,
  distanceTravelled: 0,
});
engine.projectiles.push(mkProj('test-proj-g1') as any);
for (let i = 0; i < 30; i++) engine.update();
check('nexus immune with defenses up', gated.health === gatedHp && !gated.isDead, `hp=${gated.health}`);
check('no game_over while gated', gatedOver === 0 && (engine.gameState as GameState) === GameState.IN_GAME);
// Knock out every RED tower/inhibitor (state setup), then strike again.
for (const e of engine.entities.values()) {
  if (e.team === Team.RED && (e.type === EntityType.TOWER || e.type === EntityType.INHIBITOR)) e.isDead = true;
}
engine.projectiles.push(mkProj('test-proj-g2') as any);
for (let i = 0; i < 30; i++) engine.update();
check('nexus falls with defenses down', gated.isDead && (engine.gameState as GameState) === GameState.VICTORY);
check('game_over fired once', gatedOver === 1, `count=${gatedOver}`);
// Dead-structure guard while IN_GAME (fresh sim): a corpse takes no
// damage and is never double-counted, via the real projectile path.
engine.init('valkyrie');
engine.multiplayer = true;
const corpse = [...engine.entities.values()].find(e => e.type === EntityType.TOWER && e.team === Team.RED)!;
corpse.isDead = true;
const corpseHp = corpse.health;
const corpseCount = engine.towersDestroyed[Team.RED];
engine.projectiles.push({
  id: 'test-proj-g3',
  pos: { x: corpse.pos.x + 5, y: corpse.pos.y },
  angle: Math.PI,
  speed: 10,
  damage: 99999,
  team: Team.BLUE,
  sourceId: 'player-1',
  range: 500,
  distanceTravelled: 0,
} as any);
for (let i = 0; i < 30; i++) engine.update();
check('dead tower takes no more damage', corpse.health === corpseHp, `hp=${corpse.health}`);
check('dead tower not recounted', engine.towersDestroyed[Team.RED] === corpseCount);
check('still IN_GAME', (engine.gameState as GameState) === GameState.IN_GAME);

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
