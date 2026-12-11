import { io } from 'socket.io-client';

// Connect to the same host that serves the page
export const socket = io();

// Protocol v1 handshake (contracts/v1/protocol.schema.json): the server
// ignores stateful actions until it sees a valid hello.
export const PROTOCOL_VERSION = 1;
let incompatibleMin: number | null = null;
socket.on('connect', () => {
  incompatibleMin = null;
  socket.emit('hello', { protocol: PROTOCOL_VERSION, client: 'web', build: 'pre-stitch' });
});
socket.on('incompatible', (data: { minProtocol?: unknown }) => {
  incompatibleMin = typeof data?.minProtocol === 'number' ? data.minProtocol : -1;
  console.error(`[net] server requires protocol ${incompatibleMin}; this client speaks ${PROTOCOL_VERSION}`);
});
/** Non-null when the server rejected our protocol version. */
export function protocolMismatch(): number | null {
  return incompatibleMin;
}

// ---- Rejoin session (Phase 1) ----
// Token arrives via ranked_profile; match id via lobby events. Both persist
// so a fresh socket after a disconnect can rejoin the live match.
export interface RejoinSession {
  token: string;
  matchId: string;
}
const SESSION_KEY = 'aether.session.v1';
function readSession(): RejoinSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (typeof s?.token === 'string' && typeof s?.matchId === 'string') return s;
    return null;
  } catch {
    return null;
  }
}
function writeSession(s: RejoinSession | null) {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable (private mode): rejoin disabled */
  }
}
socket.on('ranked_profile', (data: { token?: unknown }) => {
  if (typeof data?.token === 'string') {
    const cur = readSession();
    writeSession({ token: data.token, matchId: cur?.matchId ?? '' });
  }
});
for (const ev of ['ranked_assigned', 'lobby_created', 'lobby_updated'] as const) {
  socket.on(ev, (data: { lobbyId?: unknown; id?: unknown }) => {
    const id = data?.lobbyId ?? data?.id;
    if (typeof id !== 'string') return;
    const cur = readSession();
    if (cur) writeSession({ ...cur, matchId: id });
  });
}
socket.on('game_over', () => writeSession(null));
/** Stored rejoin credentials, if a match was joined before. */
export function rejoinSession(): RejoinSession | null {
  const s = readSession();
  return s && s.token && s.matchId ? s : null;
}
export function clearRejoinSession() {
  writeSession(null);
}
