import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.D25_9_ORIGIN ?? 'http://127.0.0.1:3000';
const browser = await chromium.launch({ channel: 'msedge', headless: false });
const sessions = new Map();
const errors = [];

function parseFrame(payload) {
  if (typeof payload !== 'string' || !payload.startsWith('42')) return null;
  try {
    const [event, data] = JSON.parse(payload.slice(2));
    return { event, data };
  } catch {
    return null;
  }
}

async function openClient(name) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const record = { name, context, page, sent: [], received: [], states: [], lobbies: [] };
  sessions.set(name, record);
  page.on('pageerror', (error) => errors.push(`${name}: ${error}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${name}: ${message.text()}`);
  });
  page.on('websocket', (websocket) => {
    websocket.on('framesent', ({ payload }) => {
      const frame = parseFrame(payload);
      if (frame) record.sent.push(frame);
    });
    websocket.on('framereceived', ({ payload }) => {
      const frame = parseFrame(payload);
      if (!frame) return;
      record.received.push(frame);
      if (frame.event === 'lobby_created' || frame.event === 'lobby_updated' || frame.event === 'game_start') {
        record.lobbies.push({ event: frame.event, id: frame.data?.id, status: frame.data?.status,
          players: (frame.data?.players ?? []).map(({ id, name, heroId, team }) => ({ id, name, heroId, team })) });
      }
      if (frame.event === 'game_state_update') {
        record.states.push({ at: Date.now(), gameState: frame.data?.gameState, gold: frame.data?.gold,
          entities: (frame.data?.entities ?? []).map((entity) => ({
            id: entity.id, pos: entity.pos, health: entity.health, maxHealth: entity.maxHealth,
            isMoving: entity.isMoving, targetPosition: entity.targetPosition, target: entity.target,
            abilities: entity.abilities,
          })) });
        if (record.states.length > 240) record.states.shift();
      }
    });
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Uruchom grę' }).click();
  await page.getByRole('button', { name: 'Ranked Solo' }).click();
  await page.waitForFunction(() => {
    try { return typeof JSON.parse(localStorage.getItem('aether.session.v1') ?? 'null')?.token === 'string'; }
    catch { return false; }
  }, undefined, { timeout: 15000 });
  await page.getByTitle('Back to menu').waitFor();
  await page.getByTitle('Back to menu').click();
  await page.getByRole('button', { name: 'Multiplayer' }).click();
  return record;
}

async function emitClientInput(record, event, data) {
  return record.page.evaluate(async ({ event, data }) => {
    const { socket } = await import('/socket.ts');
    if (!socket.connected) throw new Error('Socket.IO disconnected before input');
    socket.emit(event, data);
    return socket.id;
  }, { event, data });
}

async function waitFor(predicate, message, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${message}`);
}

function latestEntity(record, id) {
  for (let i = record.states.length - 1; i >= 0; i--) {
    const entity = record.states[i].entities.find((candidate) => candidate.id === id);
    if (entity) return entity;
  }
  return null;
}

try {
  const a = await openClient('A');
  const b = await openClient('B');

  await a.page.locator('input[type="text"]').first().fill('D25.9 Alpha');
  await a.page.getByRole('button', { name: 'Create New Lobby' }).click();
  await a.page.getByText(/Lobby:/).waitFor();
  const aLobbyText = await a.page.locator('body').innerText();
  const lobbyId = aLobbyText.match(/Lobby:\s*([A-Z0-9]{6})/)?.[1];
  assert.ok(lobbyId, `could not read lobby ID from client A: ${aLobbyText.slice(0, 500)}`);

  await b.page.locator('input[type="text"]').first().fill('D25.9 Bravo');
  await b.page.locator('input[type="text"]').nth(1).fill(lobbyId);
  await b.page.getByRole('button', { name: 'Join', exact: true }).click();
  await waitFor(() => a.lobbies.some((lobby) => lobby.event === 'lobby_updated' && lobby.players.length === 2),
    'client A did not receive the second player');
  await waitFor(() => b.lobbies.some((lobby) => lobby.event === 'lobby_updated' && lobby.players.length === 2),
    'client B did not receive the shared roster');
  await a.page.screenshot({ path: 'docs/D25_9_Screenshots/edge-client-a-lobby.png', fullPage: true });
  await b.page.screenshot({ path: 'docs/D25_9_Screenshots/edge-client-b-lobby.png', fullPage: true });

  await a.page.getByRole('button', { name: /Valkyrie/ }).first().click();
  await waitFor(() => b.lobbies.some((lobby) => lobby.players.some((player) =>
    player.name === 'D25.9 Alpha' && player.heroId === 'valkyrie')),
  'B did not receive A hero selection');
  await b.page.getByRole('button', { name: /Hawk/ }).first().click();
  await waitFor(() => a.lobbies.some((lobby) => lobby.players.some((player) =>
    player.name === 'D25.9 Bravo' && player.heroId === 'hawk')),
  'A did not receive B hero selection');
  await a.page.getByRole('button', { name: 'Ready Up' }).click();
  await b.page.getByRole('button', { name: 'Ready Up' }).click();
  await waitFor(() => a.lobbies.some((lobby) => lobby.event === 'game_start') &&
    b.lobbies.some((lobby) => lobby.event === 'game_start'), 'both clients did not receive game_start', 20000);
  await waitFor(() => a.states.length > 0 && b.states.length > 0, 'missing initial state snapshots', 15000);

  const roster = a.lobbies.findLast((lobby) => lobby.event === 'game_start')?.players ?? [];
  const playerA = roster.find((player) => player.name === 'D25.9 Alpha');
  const playerB = roster.find((player) => player.name === 'D25.9 Bravo');
  assert.ok(playerA?.id && playerB?.id && playerA.id !== playerB.id, 'server did not assign two distinct player IDs');
  assert.ok(a.states.at(-1).gameState === 'IN_GAME' && b.states.at(-1).gameState === 'IN_GAME',
    'clients did not receive the same active game state');

  await Promise.all([a.page.waitForTimeout(12000), b.page.waitForTimeout(12000)]);
  await a.page.screenshot({ path: 'docs/D25_9_Screenshots/edge-client-a-match.png', fullPage: true });
  await b.page.screenshot({ path: 'docs/D25_9_Screenshots/edge-client-b-match.png', fullPage: true });

  const sharedIds = a.states.at(-1).entities.map((entity) => entity.id)
    .filter((id) => b.states.at(-1).entities.some((entity) => entity.id === id));
  assert.ok(sharedIds.length > 0, 'snapshots had no shared visible entities');

  // Send the same MOVE contract used by GameCanvas. This emits an input over
  // each real browser client's Socket.IO connection; it does not edit client state.
  const [inputSocketA, inputSocketB] = await Promise.all([
    emitClientInput(a, 'game_input', { type: 'MOVE', data: { x: 1300, y: 1000, isWorld: true, raw: true } }),
    emitClientInput(b, 'game_input', { type: 'MOVE', data: { x: 1700, y: 1000, isWorld: true, raw: true } }),
  ]);
  assert.equal(inputSocketA, playerA.id, 'client A probe did not use its lobby socket');
  assert.equal(inputSocketB, playerB.id, 'client B probe did not use its lobby socket');
  await waitFor(() => latestEntity(a, playerA.id)?.targetPosition?.x === 1300 &&
    latestEntity(b, playerB.id)?.targetPosition?.x === 1700,
  'server snapshots did not reflect both accepted movement orders', 8000);

  const healthBefore = latestEntity(b, playerB.id)?.health;
  await emitClientInput(a, 'game_input', { type: 'SET_HEALTH', data: { targetId: playerB.id, health: -999999 } });
  await emitClientInput(a, 'game_input', { type: 'SET_COOLDOWN', data: { targetId: playerB.id, cooldown: 0 } });
  await emitClientInput(a, 'game_input', { type: 'SET_WINNER', data: { winner: 'BLUE' } });
  await emitClientInput(a, 'game_input', { type: 'MOVE', data: null });
  await Promise.all(Array.from({ length: 40 }, () => emitClientInput(a, 'game_input', { type: 'STOP', data: {} })));
  await waitFor(() => a.states.length > 5 && b.states.length > 5, 'server snapshots stopped after probe inputs', 5000);
  const healthAfter = latestEntity(b, playerB.id)?.health;
  assert.notEqual(healthAfter, -999999, 'unsupported health message applied its forged value');
  assert.ok(Number.isFinite(healthAfter), 'server sent non-finite health after unsupported input');
  assert.equal(a.states.at(-1).gameState, 'IN_GAME', 'unsupported winner message changed match state');

  const receivedBeforeReconnect = a.states.length;
  const sessionBeforeReconnect = await a.page.evaluate(() => {
    try {
      const session = JSON.parse(localStorage.getItem('aether.session.v1') ?? 'null');
      return { hasToken: typeof session?.token === 'string' && session.token.length > 0,
        matchId: typeof session?.matchId === 'string' ? session.matchId : null };
    } catch { return { hasToken: false, matchId: null }; }
  });
  const rejoinCredentialsMatch = sessionBeforeReconnect.hasToken && sessionBeforeReconnect.matchId === lobbyId;
  await a.page.evaluate(async () => { const { socket } = await import('/socket.ts'); socket.disconnect(); });
  await waitFor(() => b.lobbies.some((lobby) => lobby.players.length === 1), 'disconnect roster update not received by B');
  await a.page.evaluate(async () => { const { socket } = await import('/socket.ts'); socket.connect(); });
  if (rejoinCredentialsMatch) {
    await waitFor(() => a.received.some((frame) => frame.event === 'rejoin_ok'), 'A did not rejoin its server session', 20000);
    await waitFor(() => b.lobbies.some((lobby) => lobby.players.length === 2 &&
      lobby.players.filter((player) => player.name === 'D25.9 Alpha').length === 1),
    'rejoin duplicated or lost the player roster entry', 12000);
    await waitFor(() => a.states.length > receivedBeforeReconnect, 'A did not resume receiving authoritative snapshots', 8000);
    await a.page.screenshot({ path: 'docs/D25_9_Screenshots/edge-client-a-rejoined.png', fullPage: true });
    await b.page.screenshot({ path: 'docs/D25_9_Screenshots/edge-client-b-rejoin-observed.png', fullPage: true });
  } else {
    await a.page.waitForFunction(async () => {
      const { socket } = await import('/socket.ts');
      return socket.connected;
    }, undefined, { timeout: 8000 });
    await a.page.waitForTimeout(1000);
  }
  const health = await (await fetch(`${origin}/api/server-health`)).json();
  assert.equal(health.status, 'online');

  const summary = {
    lobbyId,
    clients: {
      A: { id: playerA.id, name: playerA.name, gameStart: a.lobbies.some((lobby) => lobby.event === 'game_start'),
        snapshots: a.states.length, socketInputs: a.sent.filter((frame) => frame.event === 'game_input').length },
      B: { id: playerB.id, name: playerB.name, gameStart: b.lobbies.some((lobby) => lobby.event === 'game_start'),
        snapshots: b.states.length, socketInputs: b.sent.filter((frame) => frame.event === 'game_input').length },
    },
    initialCommonSnapshotEntityCount: sharedIds.length,
    serverProcessedMoves: { A: latestEntity(a, playerA.id)?.targetPosition, B: latestEntity(b, playerB.id)?.targetPosition },
    bidirectionalLobbyState: { AHeroSelectionToB: true, BHeroSelectionToA: true },
    unsupportedStateMutation: { healthBefore, healthAfter, forgedValueApplied: healthAfter === -999999,
      matchState: a.states.at(-1).gameState },
    reconnect: { sessionBeforeReconnect, rejoinCredentialsMatch,
      rejoinOk: a.received.some((frame) => frame.event === 'rejoin_ok'),
      rejoinFailedReason: a.received.findLast((frame) => frame.event === 'rejoin_failed')?.data?.reason,
      AReceivedSnapshots: a.states.length > receivedBeforeReconnect,
      alphaRosterEntriesAfterReconnect: b.lobbies.at(-1)?.players.filter((player) => player.name === 'D25.9 Alpha').length,
      serverHealth: health.status },
    browserErrors: errors,
  };
  console.log(JSON.stringify(summary, null, 2));
} finally {
  for (const record of sessions.values()) await record.context.close().catch(() => {});
  await browser.close().catch(() => {});
}
