// Headless ranked tests: Elo math, placements, LP ladder, store, matchmaking.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-ranked-test.ts
// from ..
import {
  expectedScore, settlePlayer, freshRating, tierIndexForMmr, rankLabel, softResetMmr,
} from '../ranked/rating';
import { tmpdir } from 'node:os';
import { openRankedDb } from '../ranked/db';
import { RankedStore } from '../ranked/store';
import { Matchmaker } from '../ranked/matchmaking';
import { RANKED } from '../ranked/config';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// 1. Elo basics
check('even matchup 50%', Math.abs(expectedScore(1000, 1000) - 0.5) < 1e-9);
check('underdog <50%', expectedScore(1000, 1400) < 0.2);
{
  const w = settlePlayer(freshRating(), 1000, true);
  const l = settlePlayer(freshRating(), 1000, false);
  check('even win +30 MMR (K=60 place)', Math.abs(w.next.mmr - 1030) < 1e-9, `mmr=${w.next.mmr}`);
  check('even loss -30 MMR', Math.abs(l.next.mmr - 970) < 1e-9);
}

// 2. Placements: 10 games, then placed with tier
{
  let r = freshRating();
  for (let i = 0; i < 9; i++) r = settlePlayer(r, 1000, true).next;
  check('unranked after 9', !r.placed && r.tier === '');
  const last = settlePlayer(r, 1000, true);
  check('placed after 10', last.next.placed && last.events.placedNow);
  check('placed tier from MMR', last.next.tier === 'gold', `${last.next.tier} ${last.next.division}`);
  check('placement LP 50', last.next.lp === 50);
}

// 3. LP ladder: promotion carries, demotion resets
{
  let r = { ...freshRating(), placed: true, tier: 'silver', division: 0, lp: 90, mmr: 960 };
  const p = settlePlayer(r, 960, true); // +16ish -> 100+
  check('promotion to III', p.next.division === 1 && p.events.promoted && p.next.lp < 100, `lp=${p.next.lp}`);
  let d = { ...freshRating(), placed: true, tier: 'silver', division: 0, lp: 5, mmr: 960 };
  // Force sub-zero: repeated losses
  let cur = d;
  let demoted = false;
  for (let i = 0; i < 6 && !demoted; i++) {
    const s = settlePlayer(cur, 1600, false);
    cur = s.next;
    demoted = s.events.demoted;
  }
  check('demotion to Bronze I @50', demoted && cur.tier === 'bronze' && cur.division === 3 && cur.lp === 50,
    `${cur.tier} ${cur.division} lp=${cur.lp}`);
}

// 4. Tier/division mapping + labels
{
  check('tier thresholds', tierIndexForMmr(799) === 0 && tierIndexForMmr(800) === 1 && tierIndexForMmr(2200) === 9);
  check('label unranked/division/apex',
    rankLabel('', -1) === 'Unranked' && rankLabel('gold', 0) === 'Gold IV' && rankLabel('master', -1) === 'Master');
  check('soft reset halves gap', softResetMmr(1400) === 1200);
}

// 5. Store: identify, settle idempotent, history, leaderboard
{
  const db = openRankedDb(`${(process.env.TEMP ?? tmpdir())}/aether-ranked-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}.db`);
  const store = new RankedStore(db);
  store.identify('p1', 'Alice');
  store.identify('p2', 'Bob');
  const mk = (winner: string) => store.settleMatch(`m-${Math.random()}`, 'RANKED_SOLO', winner, 600000, [
    { playerKey: 'p1', team: 'BLUE', heroId: 'valkyrie', kills: 5, deaths: 1, assists: 2, gold: 3000 },
    { playerKey: 'p2', team: 'RED', heroId: 'hawk', kills: 1, deaths: 5, assists: 0, gold: 1500 },
  ]);
  const r1 = mk('BLUE');
  check('settle ok', r1.settled && r1.updates.length === 2);
  check('winner gains, loser loses',
    (r1.updates.find(u => u.playerKey === 'p1')!.rating.mmr > 1000) &&
    (r1.updates.find(u => u.playerKey === 'p2')!.rating.mmr < 1000));
  const dup = store.settleMatch(r1.matchId, 'RANKED_SOLO', 'BLUE', 600000, [
    { playerKey: 'p1', team: 'BLUE', kills: 0, deaths: 0, assists: 0, gold: 0 },
    { playerKey: 'p2', team: 'RED', kills: 0, deaths: 0, assists: 0, gold: 0 },
  ]);
  check('double settle blocked', dup.settled === false && dup.updates.length === 0);
  let threw = false;
  try {
    store.settleMatch('mx', 'NORMAL', 'BLUE', 1, []);
  } catch { threw = true; }
  check('non-ranked mode refused', threw);
  const hist = store.history('p1');
  check('history recorded', hist.length === 1 && hist[0].won && hist[0].heroId === 'valkyrie');
  // 10 placements -> leaderboard shows placed only
  for (let i = 0; i < 9; i++) mk('BLUE');
  const board = store.leaderboard();
  check('leaderboard placed-only', board.length === 2 && board[0].playerKey === 'p1');
  check('profile aggregates', (() => {
    const p = store.getRating('p1');
    return p.wins === 10 && p.losses === 0 && p.placed && p.streak === 10;
  })());
  // Season rotation preserves history, resets ratings
  store.rotateSeason('S2', 'Season 2');
  check('season reset unplaces', !store.getRating('p1').placed && store.getRating('p1').mmr !== 1000);
  check('history preserved', store.history('p1').length === 10);
  check('old board intact', store.leaderboard('S1').length === 2);
  db.close();
}

// 6. Matchmaking: pairing, expansion, accept/decline/timeout
{
  const found: any[] = [];
  const accepted: any[] = [];
  const failed: any[] = [];
  const mm = new Matchmaker({
    onMatchFound: (m) => found.push(m),
    onMatchAccepted: (m) => accepted.push(m),
    onMatchFailed: (m, reason, off) => failed.push({ m, reason, off }),
  });
  const t0 = Date.now();
  mm.join({ socketId: 's1', playerKey: 'p1', name: 'A', mmr: 1000, joinedAt: t0 });
  mm.join({ socketId: 's2', playerKey: 'p2', name: 'B', mmr: 1400, joinedAt: t0 });
  mm.tick(t0); // gap 400 > range 150
  check('no premature match', found.length === 0 && mm.size === 2);
  mm.tick(t0 + 60000); // range 150+300=450 > 400
  check('expansion matches', found.length === 1 && found[0].players.length === 2);
  check('accept window set', found[0].deadline === t0 + 60000 + RANKED.ACCEPT_WINDOW_MS);
  mm.accept(found[0].id, 's1', t0 + 61000);
  check('partial accept waits', accepted.length === 0);
  mm.accept(found[0].id, 's2', t0 + 62000);
  check('full accept fires', accepted.length === 1);
  // Decline path: offender out, other requeued
  mm.join({ socketId: 's3', playerKey: 'p3', name: 'C', mmr: 1000, joinedAt: t0 });
  mm.join({ socketId: 's4', playerKey: 'p4', name: 'D', mmr: 1010, joinedAt: t0 });
  mm.tick(t0 + 1000);
  const m2 = found[found.length - 1];
  mm.decline(m2.id, 's3');
  check('decline fails match', failed.length === 1 && failed[0].reason === 'declined' && failed[0].off === 's3');
  check('accepter requeued', mm.inQueue('s4') && !mm.inQueue('s3'));
  // Timeout path
  mm.join({ socketId: 's5', playerKey: 'p5', name: 'E', mmr: 1005, joinedAt: t0 });
  mm.tick(t0 + 2000);
  const m3 = found[found.length - 1];
  mm.tick(m3.deadline + 1);
  check('timeout fails + requeues innocent',
    failed.length === 2 && failed[1].reason === 'timeout' && mm.size === 1 &&
    !mm.inQueue(failed[1].off));
  // Snake teams balanced
  const teams = Matchmaker.makeTeams([
    { socketId: 'a', playerKey: 'a', name: 'a', mmr: 1600, joinedAt: 0 },
    { socketId: 'b', playerKey: 'b', name: 'b', mmr: 1400, joinedAt: 0 },
    { socketId: 'c', playerKey: 'c', name: 'c', mmr: 1200, joinedAt: 0 },
    { socketId: 'd', playerKey: 'd', name: 'd', mmr: 1000, joinedAt: 0 },
  ]);
  const sum = (l: any[]) => l.reduce((s, p) => s + p.mmr, 0);
  check('snake split balanced', Math.abs(sum(teams.BLUE) - sum(teams.RED)) <= 200,
    `${sum(teams.BLUE)}v${sum(teams.RED)}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
