// Rejoin: identify -> match -> disconnect -> rejoin with token restores play.
// Boots the real server in-process on :3000 (isolated RANKED_DB via env).
// Run: npm test (tests/run.mjs, CWD=tests).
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

function once(sock: Socket, ev: string, timeoutMs = 25000): Promise<any> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), timeoutMs);
    sock.once(ev, (d: any) => {
      clearTimeout(t);
      resolve(d);
    });
  });
}

async function hello(sock: Socket): Promise<void> {
  sock.emit('hello', { protocol: 1, client: 'web', build: 'test' });
  await once(sock, 'welcome');
}

async function main() {
  await import('../server.ts');
  await new Promise((r) => setTimeout(r, 2500));

  const a = io('http://localhost:3000');
  const b = io('http://localhost:3000');
  await Promise.all([once(a, 'connect'), once(b, 'connect')]);
  await Promise.all([hello(a), hello(b)]);
  const oldId: string = a.id!;
  a.emit('ranked_identify', { playerKey: 'bbbbbbbb-0000-4000-8000-000000000001', name: 'ReA' });
  b.emit('ranked_identify', { playerKey: 'bbbbbbbb-0000-4000-8000-000000000002', name: 'ReB' });
  const [pa, pb] = await Promise.all([once(a, 'ranked_profile'), once(b, 'ranked_profile')]);
  check('token issued', typeof pa.token === 'string' && pa.token.startsWith('rt_'));

  a.emit('create_lobby', { playerName: 'ReA', mode: 'NORMAL' });
  const created: any = await once(a, 'lobby_created');
  b.emit('join_lobby', { lobbyId: created.id, playerName: 'ReB' });
  await once(b, 'lobby_updated');
  a.emit('select_hero', { lobbyId: created.id, heroId: 'valkyrie' });
  b.emit('select_hero', { lobbyId: created.id, heroId: 'ignis' });
  a.emit('toggle_ready', { lobbyId: created.id });
  b.emit('toggle_ready', { lobbyId: created.id });
  await once(a, 'match_starting');
  await once(a, 'game_start', 30000);
  check('match started', true);

  // Drop transport; the engine entity (old socket id) must survive.
  a.disconnect();
  await new Promise((r) => setTimeout(r, 1200));

  const a2 = io('http://localhost:3000');
  await once(a2, 'connect');
  await hello(a2);
  a2.emit('rejoin', { token: 'rt_bogus', matchId: created.id });
  const bad: any = await once(a2, 'rejoin_failed');
  check('bad token rejected', typeof bad.reason === 'string', bad.reason);
  a2.emit('rejoin', { token: pa.token, matchId: created.id });
  const ok: any = await once(a2, 'rejoin_ok');
  check('rejoin accepted', ok.lobbyId === created.id, ok.lobbyId);
  void pb;

  // Snapshots resume and still carry the ORIGINAL entity id.
  const snap: any = await once(a2, 'game_state_update');
  const me = (snap.entities as any[]).find((e) => e.id === oldId);
  check('original entity in snapshot', !!me, oldId.slice(0, 8));

  // Post-rejoin input drives the original entity (skip one snapshot: it
  // may have been emitted before the input was processed).
  a2.emit('game_input', { type: 'ATTACK_MOVE', data: { x: 1500, y: 1000, isWorld: true } });
  await once(a2, 'game_state_update');
  const snap2: any = await once(a2, 'game_state_update');
  const me2 = (snap2.entities as any[]).find((e) => e.id === oldId);
  check('post-rejoin input applies',
    !!me2?.targetPosition || !!me2?.target,
    `move=${JSON.stringify(me2?.targetPosition)} attack=${me2?.target}`);

  a2.disconnect();
  b.disconnect();
  console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
