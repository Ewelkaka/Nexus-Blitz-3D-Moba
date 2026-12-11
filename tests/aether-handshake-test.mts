// Protocol v1 handshake: welcome / incompatible / gating of stateful actions.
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
  await import('../server.ts');
  await new Promise((r) => setTimeout(r, 2500));

  const a = io('http://localhost:3000');
  await once(a, 'connect');
  a.emit('hello', { protocol: 1, client: 'web', build: 'test' });
  const w: any = await once(a, 'welcome');
  check('hello v1 -> welcome', w.protocol === 1);

  const b = io('http://localhost:3000');
  await once(b, 'connect');
  b.emit('hello', { protocol: 0, client: 'web', build: 'test' });
  const inc: any = await once(b, 'incompatible');
  check('hello v0 -> incompatible', inc.minProtocol === 1);
  b.emit('create_lobby', { playerName: 'Old' });
  const gated: any = await once(b, 'lobby_error');
  check('stale client gated', /Handshake required/.test(gated.message), gated.message);

  const c = io('http://localhost:3000');
  await once(c, 'connect');
  c.emit('create_lobby', { playerName: 'Silent' });
  const gated2: any = await once(c, 'lobby_error');
  check('no-hello gated', /Handshake required/.test(gated2.message), gated2.message);

  const d = io('http://localhost:3000');
  await once(d, 'connect');
  d.emit('hello', { protocol: 1, client: 'toaster', build: 'test' });
  const inc2: any = await once(d, 'incompatible');
  check('bad client rejected', inc2.minProtocol === 1);

  const e = io('http://localhost:3000');
  await once(e, 'connect');
  e.emit('hello', { protocol: 1, client: 'unity', build: 'test' });
  await once(e, 'welcome');
  e.emit('create_lobby', { playerName: 'Uni', mode: 'NORMAL' });
  const created: any = await once(e, 'lobby_created');
  check('unity hello proceeds', created.mode === 'NORMAL' && created.players.length === 1);

  a.disconnect();
  b.disconnect();
  c.disconnect();
  d.disconnect();
  e.disconnect();
  console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
