// Roster symmetry probe (D5): the practice sparring bot must never leak
// into multiplayer matches. Run: npx tsx tests/aether-rostersym-test.mts
import { GameEngine } from '../game/engine';
import { Team, EntityType } from '../game/types';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const champs = (engine: GameEngine) =>
  [...engine.entities.values()].filter((e) => e.type === EntityType.CHAMPION);

// 1. Practice keeps its sparring bot (single-player init, no roster).
{
  const engine = new GameEngine();
  engine.multiplayer = false;
  engine.playerID = 'player-1';
  engine.init('valkyrie');
  const c = champs(engine);
  check('practice has player + bot', c.length === 2, `count=${c.length}`);
  check('practice bot present', engine.entities.has('enemy-champ'));
  check('practice bot is RED', engine.entities.get('enemy-champ')?.team === Team.RED);
  check('practice bot has AI', engine.aiControllers.has('enemy-champ'));
}

// 2. Multiplayer 1v1 is a true 1v1 (mirror of server.ts match start).
{
  const engine = new GameEngine();
  engine.multiplayer = true;
  engine.init('', [
    { id: 'sock-blue', heroId: 'valkyrie', team: Team.BLUE },
    { id: 'sock-red', heroId: 'ignis', team: Team.RED },
  ], undefined, { startingGold: 500 });
  const c = champs(engine);
  check('multiplayer has exactly 2 champions', c.length === 2, `count=${c.length}`);
  check('no practice bot in multiplayer', !engine.entities.has('enemy-champ'));
  check('no bot AI controller', engine.aiControllers.size === 0, `ai=${engine.aiControllers.size}`);
  const ids = new Set(c.map((e) => e.id));
  check('rosters are the two sockets', ids.has('sock-blue') && ids.has('sock-red'));
  const byTeam = (t: Team) => c.filter((e) => e.team === t).length;
  check('one champion per team', byTeam(Team.BLUE) === 1 && byTeam(Team.RED) === 1);
  // Shared structures still spawn for both sides.
  const types = (t: Team, ty: EntityType) =>
    [...engine.entities.values()].filter((e) => e.team === t && e.type === ty && !e.isDead).length;
  check('both nexuses spawn', types(Team.BLUE, EntityType.NEXUS) === 1 && types(Team.RED, EntityType.NEXUS) === 1);
  check('both towers spawn', types(Team.BLUE, EntityType.TOWER) === 1 && types(Team.RED, EntityType.TOWER) === 1);
  check('both inhibitors spawn', types(Team.BLUE, EntityType.INHIBITOR) === 1 && types(Team.RED, EntityType.INHIBITOR) === 1);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
