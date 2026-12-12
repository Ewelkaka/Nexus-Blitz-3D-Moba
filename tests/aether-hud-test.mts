// Headless HUD-systems probe: announcements, streaks, pings, respawn query.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-hud-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { GameState, Team, EntityType, PingType, AnnounceEvent } from '../game/types';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

function slay(engine: GameEngine, victimId: string, killerId: string) {
  const victim = engine.entities.get(victimId)!;
  const killer = engine.entities.get(killerId)!;
  victim.health = 1;
  engine.projectiles.push({
    id: `t-${Math.random()}`, pos: { x: victim.pos.x + 2, y: victim.pos.y }, angle: Math.PI,
    speed: 10, damage: 99999, team: killer.team, sourceId: killer.id, range: 500, distanceTravelled: 0,
  });
  for (let i = 0; i < 10; i++) engine.update();
}

const engine = new GameEngine();
engine.multiplayer = true;
engine.init('valkyrie');
const announced: AnnounceEvent[] = [];
engine.on('announce', (d: AnnounceEvent) => announced.push(d));

// Need extra champions for multikill/spree tests (practice has 2).
// Simulate by reviving the victim between kills.
const p1 = engine.entities.get('player-1')!;
const foe = engine.entities.get('enemy-champ')!;

// 1. First blood on first champion kill
slay(engine, 'enemy-champ', 'player-1');
check('first blood announced', announced.some(a => a.kind === 'FIRST_BLOOD'), announced.map(a => a.kind).join(','));
check('first blood ids', announced.find(a => a.kind === 'FIRST_BLOOD')?.killerId === 'player-1');

// 2. Double kill within window
foe.isDead = false; foe.health = foe.maxHealth; foe.deathTime = undefined; foe.respawnTimer = undefined;
slay(engine, 'enemy-champ', 'player-1');
check('double kill announced', announced.some(a => a.kind === 'DOUBLE_KILL'));

// 3. Triple kill within window
foe.isDead = false; foe.health = foe.maxHealth; foe.deathTime = undefined; foe.respawnTimer = undefined;
slay(engine, 'enemy-champ', 'player-1');
check('triple kill announced', announced.some(a => a.kind === 'TRIPLE_KILL'));
check('first blood only once', announced.filter(a => a.kind === 'FIRST_BLOOD').length === 1);

// 4. Spree resets on death (victim spree cleared; killer spree continues)
const before = announced.length;
p1.isDead = false;
slay(engine, 'player-1', 'enemy-champ'); // foe kills p1 -> foe spree=1, p1 spree reset
check('no announce for spree of 1', announced.length === before,
  `new=${announced.slice(before).map(a => a.kind).join(',')}`);

// 5. Tower destroyed announcement (team-relative data)
const redTower = [...engine.entities.values()].find(e => e.type === EntityType.TOWER && e.team === Team.RED)!;
slay(engine, redTower.id, 'player-1');
const towerA = announced.find(a => a.kind === 'TOWER_DESTROYED');
check('tower destroyed announced', !!towerA);
check('tower announce carries team', towerA?.team === Team.RED, String(towerA?.team));

// 6. Nexus under attack warning (throttled)
// Legal preconditions (D5 shield fix): warning needs real damage,
// which needs defenses down first.
for (const e of engine.entities.values()) {
  if (e.team === Team.BLUE && (e.type === EntityType.TOWER || e.type === EntityType.INHIBITOR)) e.isDead = true;
}
const bn = engine.entities.get('blue-nexus')!;
bn.health = bn.maxHealth;
const foe2 = engine.entities.get('enemy-champ')!;
foe2.isDead = false; foe2.health = foe2.maxHealth;
engine.projectiles.push({
  id: 't-nexus', pos: { x: bn.pos.x - 2, y: bn.pos.y }, angle: 0,
  speed: 10, damage: 50, team: Team.RED, sourceId: 'enemy-champ', range: 500, distanceTravelled: 0,
});
for (let i = 0; i < 10; i++) engine.update();
const warns = announced.filter(a => a.kind === 'NEXUS_UNDER_ATTACK');
check('nexus warning announced', warns.length === 1 && warns[0].team === Team.BLUE, `count=${warns.length}`);
// Second hit within throttle window -> no new warning
engine.projectiles.push({
  id: 't-nexus2', pos: { x: bn.pos.x - 2, y: bn.pos.y }, angle: 0,
  speed: 10, damage: 50, team: Team.RED, sourceId: 'enemy-champ', range: 500, distanceTravelled: 0,
});
for (let i = 0; i < 10; i++) engine.update();
check('nexus warning throttled', announced.filter(a => a.kind === 'NEXUS_UNDER_ATTACK').length === 1);

// 7. Minion kills produce no announcements
const n0 = announced.length;
const minion = [...engine.entities.values()].find(e => e.type === EntityType.MINION && e.team === Team.RED && !e.isDead)!;
slay(engine, minion.id, 'player-1');
check('minion kill silent', announced.length === n0);

// 8. Pings: valid add, clamp, reject invalid
engine.addPing(1500, 1000, PingType.ATTACK, 'player-1');
check('ping stored', engine.pings.length === 1 && engine.pings[0].type === PingType.ATTACK);
let pingEvents = 0;
engine.on('ping', () => pingEvents++);
engine.addPing(1500, 1000, PingType.DANGER, 'player-1');
check('ping emits event', pingEvents === 1);
engine.addPing(-500, 99999, PingType.DEFEND, 'player-1');
const last = engine.pings[engine.pings.length - 1];
check('ping clamped to map', last.x === 0 && last.y === 2000, `${last.x},${last.y}`);
const pc = engine.pings.length;
engine.addPing(100, 100, 'NOPE' as PingType, 'player-1');
engine.addPing(NaN, 100, PingType.ATTACK, 'player-1');
check('invalid pings rejected', engine.pings.length === pc);

// 9. Respawn query: reflects projectile path (5s timer)
p1.isDead = false; p1.health = p1.maxHealth;
slay(engine, 'player-1', 'enemy-champ');
const rem = engine.getRespawnRemaining(engine.entities.get('player-1')!);
check('respawn remaining ~5s', rem > 3 && rem <= 5, `${rem.toFixed(1)}s`);
check('alive champ respawn 0', engine.getRespawnRemaining(foe2) === 0);

// 10. AoE kills now set death data (respawn fix)
engine.init('valkyrie');
const v = engine.entities.get('enemy-champ')!;
const atk = engine.entities.get('player-1')!;
(atk as any).pos = { ...v.pos };
(engine as any).dealAoEDamage(atk, v.pos, 500, 99999);
check('aoe kill sets deathTime', v.isDead && v.deathTime !== undefined);
check('aoe kill sets respawnTimer', v.respawnTimer !== undefined);
check('aoe first blood announced (2nd match)', announced.filter(a => a.kind === 'FIRST_BLOOD').length === 2,
  `total=${announced.filter(a => a.kind === 'FIRST_BLOOD').length}`);

// 11. Reset clears streaks/pings/firstblood
engine.init('valkyrie');
check('reset clears pings', engine.pings.length === 0);
check('reset clears firstblood', engine.firstBloodDone === false);

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
