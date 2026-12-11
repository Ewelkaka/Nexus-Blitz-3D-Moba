// Ranked part 2: team mode, custom gating, starting gold, rewards, boards.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-ranked2-test.ts
// from ..
import { tmpdir } from 'node:os';
import { GameEngine } from '../game/engine';
import { openRankedDb } from '../ranked/db';
import { RankedStore } from '../ranked/store';
import { RATED_LOBBY_MODES } from '../ranked/config';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// 1. Mode gating map
check('solo+team rated, normal+custom not',
  RATED_LOBBY_MODES.RANKED === 'RANKED_SOLO' &&
  RATED_LOBBY_MODES.RANKED_TEAM === 'RANKED_TEAM' &&
  !('NORMAL' in RATED_LOBBY_MODES) && !('CUSTOM' in RATED_LOBBY_MODES));

// 2. Team settlement is separate from solo
{
  const db = openRankedDb(`${(process.env.TEMP ?? tmpdir())}/aether-ranked2-${Date.now()}-${Math.floor(Math.random() * 1e6)}.db`);
  const store = new RankedStore(db);
  store.identify('t1', 'T1');
  store.identify('t2', 'T2');
  const parts = (w: string) => ([
    { playerKey: 't1', team: 'BLUE', kills: 3, deaths: 0, assists: 0, gold: 1000 },
    { playerKey: 't2', team: 'RED', kills: 0, deaths: 3, assists: 0, gold: 500 },
  ]);
  const r = store.settleMatch('tm1', 'RANKED_TEAM', 'BLUE', 600000, parts('BLUE'));
  check('team settle ok', r.settled && r.updates.length === 2);
  check('team rating moved, solo untouched',
    store.getRating('t1', undefined, 'RANKED_TEAM').mmr > 1000 &&
    store.getRating('t1', undefined, 'RANKED_SOLO').mmr === 1000);
  check('history mode filter',
    store.history('t1', 25, 'RANKED_TEAM').length === 1 &&
    store.history('t1', 25, 'RANKED_SOLO').length === 0 &&
    store.history('t1').length === 1);
  for (const m of ['CUSTOM', 'NORMAL', 'PRACTICE', 'RANKED']) {
    let threw = false;
    try {
      store.settleMatch(`mx-${m}`, m, 'BLUE', 1, []);
    } catch { threw = true; }
    if (!threw) check(`mode ${m} refused`, false);
  }
  check('casual modes refused', true);

  // 3. Rewards granted on rotation, only to placed players
  for (let i = 0; i < 9; i++) {
    store.settleMatch(`tm2-${i}`, 'RANKED_TEAM', 'BLUE', 600000, parts('BLUE'));
  }
  check('team placed after 10', store.getRating('t1', undefined, 'RANKED_TEAM').placed);
  store.rotateSeason('S9', 'Season 9');
  const rw = store.rewards('t1');
  check('reward granted for team tier', rw.length === 1 && rw[0].seasonId === 'S1' && rw[0].mode === 'RANKED_TEAM' && !!rw[0].tier,
    JSON.stringify(rw.map((x) => `${x.seasonId}/${x.mode}/${x.tier}`)));

  // 4. Global board: peak across seasons
  const g = store.globalBoard('RANKED_TEAM');
  check('global board peak', g.length === 2 && g[0].playerKey === 't1' && g[0].mmr >= 1000,
    g.map((x) => `${x.name}:${Math.round(x.mmr)}`).join(','));

  // 5. Friends board filters by keys (S1 team ladder, where games happened)
  const f = store.friendsBoard(['t2'], 'S1', 'RANKED_TEAM');
  check('friends board', f.length === 1 && f[0].playerKey === 't2');
  check('friends empty', store.friendsBoard([]).length === 0);
  db.close();
}

// 6. Starting gold flows into fresh champions
{
  const engine = new GameEngine();
  engine.multiplayer = true;
  engine.init('valkyrie', undefined, undefined, { startingGold: 2000 });
  const p = engine.entities.get('player-1')!;
  check('custom gold 2000', p.gold === 2000 && p.totalGoldEarned === 2000, `gold=${p.gold}`);
  engine.init('valkyrie');
  check('default gold 500', engine.entities.get('player-1')!.gold === 500);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
