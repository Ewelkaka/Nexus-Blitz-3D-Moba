// Live ranked integration: real server + 2 socket clients through
// identify -> queue -> match found -> accept -> ranked lobby assignment.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-ranked-live-test.ts
// from ..
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { io } = require('socket.io-client') as typeof import('socket.io-client');
type Socket = ReturnType<typeof io>;

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

async function hello(sock: Socket): Promise<void> {
  sock.emit('hello', { protocol: 1, client: 'web', build: 'test' });
  await once(sock, 'welcome');
}

function once(sock: Socket, ev: string, timeoutMs = 20000): Promise<any> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), timeoutMs);
    sock.once(ev, (d: any) => {
      clearTimeout(t);
      resolve(d);
    });
  });
}

async function main() {
  // Boot the real server in-process (listens on :3000, own SQLite file).
  await import('../server.ts');
  await new Promise((r) => setTimeout(r, 2500));

  const a = io('http://localhost:3000');
  const b = io('http://localhost:3000');
  await Promise.all([once(a, 'connect'), once(b, 'connect')]);
  check('clients connect', true);
  await Promise.all([hello(a), hello(b)]);

  a.emit('ranked_identify', { playerKey: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'LiveA' });
  b.emit('ranked_identify', { playerKey: 'aaaaaaaa-0000-4000-8000-000000000002', name: 'LiveB' });
  const [pa, pb] = await Promise.all([once(a, 'ranked_profile'), once(b, 'ranked_profile')]);
  check('profiles served', pa.rating && pb.rating && pa.season === 'S1');

  a.emit('ranked_queue_join');
  b.emit('ranked_queue_join');
  const [fa, fb] = await Promise.all([once(a, 'ranked_match_found'), once(b, 'ranked_match_found')]);
  check('match found for both', fa.matchId && fa.matchId === fb.matchId, fa.matchId);
  check('roster listed', fa.players.length === 2);

  a.emit('ranked_accept', { matchId: fa.matchId });
  b.emit('ranked_accept', { matchId: fa.matchId });
  const [aa, ab] = await Promise.all([once(a, 'ranked_assigned'), once(b, 'ranked_assigned')]);
  check('ranked lobby assigned', aa.lobbyId && aa.lobbyId === ab.lobbyId, aa.lobbyId);

  a.emit('request_lobby');
  const lobby: any = await once(a, 'lobby_updated');
  check('lobby is RANKED', lobby.mode === 'RANKED' && lobby.players.length === 2, `${lobby.mode}/${lobby.players.length}`);

  // Manual join into ranked lobbies is refused (anti win-trading).
  const c = io('http://localhost:3000');
  await once(c, 'connect');
  await hello(c);
  c.emit('join_lobby', { lobbyId: aa.lobbyId, playerName: 'Sniper' });
  const err: any = await once(c, 'lobby_error');
  check('ranked join refused', /matchmaking/.test(err.message), err.message);

  // Ranked Team premade: create + join by code, mode + options visible.
  const d = io('http://localhost:3000');
  const e = io('http://localhost:3000');
  await Promise.all([once(d, 'connect'), once(e, 'connect')]);
  await Promise.all([hello(d), hello(e)]);
  d.emit('ranked_team_create', { playerName: 'Cap' });
  const teamLobby: any = await once(d, 'lobby_created');
  check('team lobby created', teamLobby.mode === 'RANKED_TEAM', `${teamLobby.mode}/${teamLobby.id}`);
  e.emit('join_lobby', { lobbyId: teamLobby.id, playerName: 'Mate' });
  const teamState: any = await once(e, 'lobby_updated');
  check('team join works', teamState.players.length === 2 && teamState.mode === 'RANKED_TEAM');

  // Custom lobby with starting gold option (unrated).
  const f = io('http://localhost:3000');
  await once(f, 'connect');
  await hello(f);
  f.emit('create_lobby', { playerName: 'Custom', mode: 'CUSTOM', startingGold: 2000 });
  const custom: any = await once(f, 'lobby_created');
  check('custom lobby + gold', custom.mode === 'CUSTOM' && custom.options?.startingGold === 2000,
    `${custom.mode}/${custom.options?.startingGold}`);

  // Board scopes served live.
  a.emit('ranked_board', { scope: 'global' });
  const gb: any = await once(a, 'ranked_board');
  check('global board live', gb.scope === 'global' && Array.isArray(gb.board));
  a.emit('ranked_board', { scope: 'regional' });
  const rb: any = await once(a, 'ranked_board');
  check('regional board live', rb.scope === 'regional' && typeof rb.region === 'string', rb.region);

  a.disconnect();
  b.disconnect();
  c.disconnect();
  d.disconnect();
  e.disconnect();
  f.disconnect();
  console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
