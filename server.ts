import express from 'express';
import { createServer } from 'http';
import { Server, Socket } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { performance } from 'node:perf_hooks';
import { randomBytes } from 'node:crypto';
import { GameEngine } from './game/engine';
import { heroSkins } from './game/heroData';
import { filterSnapshotFor } from './game/netfilter';
import { openRankedDb } from './ranked/db';
import { RankedStore } from './ranked/store';
import { Matchmaker, QueuedPlayer, PendingMatch } from './ranked/matchmaking';
import { RANKED, RATED_LOBBY_MODES, TEAM_MIN_PLAYERS, SERVER_REGION } from './ranked/config';
import type { Team } from './game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const TICKRATE = 128;
// Protocol v1 handshake (contracts/v1/protocol.schema.json). Clients must
// send `hello` before any stateful action; mismatched versions get
// `incompatible` instead of failing opaquely mid-flow.
const PROTOCOL_VERSION = 1;
const TICK_MS = 1000 / TICKRATE;
const SNAPSHOT_RATE = 30;
const SNAPSHOT_MS = 1000 / SNAPSHOT_RATE;
const MAX_CATCHUP_TICKS = 8;
const MAX_PLAYERS = 10;

interface Player {
  id: string;
  name: string;
  heroId: string | null;
  role: string | null;
  skinId: string | null;
  isReady: boolean;
  team: 'BLUE' | 'RED' | null;
}

const VALID_ROLES = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'];

interface Lobby {
  id: string;
  mode: 'NORMAL' | 'CUSTOM' | 'RANKED' | 'RANKED_TEAM';
  options: { startingGold: number };
  players: Player[];
  // Frozen at match start (settlement + leaver tracking).
  roster: { socketId: string; playerKey: string | null; name: string; team: 'BLUE' | 'RED' | null; heroId: string | null }[];
  status: 'WAITING' | 'STARTING' | 'IN_GAME' | 'ENDED';
  engine?: GameEngine;
  startTimer?: NodeJS.Timeout;
  loopTimer?: NodeJS.Timeout;
  tickCount: number;
  measuredTPS: number;
  lastMeasureTime: number;
  lastMeasureTicks: number;
  lastSnapshotTime: number;
  lastLoopTime: number;
  accumulator: number;
}

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  const lobbies = new Map<string, Lobby>();
  const socketLobby = new Map<string, string>();
  const lastPingAt = new Map<string, number>();
  const socketPlayer = new Map<string, { playerKey: string; name: string }>();
  const socketProtocol = new Map<string, number>();
  // Opaque session tokens (Phase 1 auth): minted at identify, consumed by
  // rejoin. One active token per playerKey; tokens never leave this process
  // except to their owner. socketEntity rebinds a fresh socket to the
  // engine entity that keeps the OLD socket id after a reconnect.
  const socketTokens = new Map<string, { playerKey: string; name: string }>();
  const socketEntity = new Map<string, string>();
  const entityForSocket = (socketId: string): string =>
    socketEntity.get(socketId) ?? socketId;

  // Ranked persistence (SQLite file; same-process writer).
  const rankedStore = new RankedStore(openRankedDb(process.env.RANKED_DB || path.join(__dirname, 'data', 'ranked.db')));

  const emitRankedProfile = (socket: Socket) => {
    const ident = socketPlayer.get(socket.id);
    if (!ident) return;
    let token: string | undefined;
    for (const [t, s] of socketTokens) {
      if (s.playerKey === ident.playerKey) { token = t; break; }
    }
    try {
      socket.emit('ranked_profile', {
        playerKey: ident.playerKey,
        token,
        name: rankedStore.getName(ident.playerKey),
        season: rankedStore.activeSeason(),
        region: SERVER_REGION,
        rating: rankedStore.getRating(ident.playerKey),
        ratingTeam: rankedStore.getRating(ident.playerKey, undefined, 'RANKED_TEAM'),
        rewards: rankedStore.rewards(ident.playerKey),
        history: rankedStore.history(ident.playerKey),
        board: rankedStore.leaderboard(),
        placementGames: RANKED.PLACEMENT_GAMES,
      });
    } catch (error) {
      console.error('[ranked] profile failed:', error);
    }
  };

  const publicLobby = (lobby: Lobby) => ({
    id: lobby.id,
    mode: lobby.mode,
    options: lobby.options,
    players: lobby.players,
    status: lobby.status,
  });

  const emitLobby = (lobby: Lobby) => {
    io.to(lobby.id).emit('lobby_updated', publicLobby(lobby));
  };

  const stopLobbyTimers = (lobby: Lobby) => {
    if (lobby.startTimer) clearTimeout(lobby.startTimer);
    if (lobby.loopTimer) clearInterval(lobby.loopTimer);
    lobby.startTimer = undefined;
    lobby.loopTimer = undefined;
  };

  const deleteLobby = (lobby: Lobby) => {
    stopLobbyTimers(lobby);
    for (const player of lobby.players) socketLobby.delete(player.id);
    lobbies.delete(lobby.id);
  };

  const generateLobbyId = () => {
    let id: string;
    do {
      id = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
    } while (lobbies.has(id));
    return id;
  };

  const getOwnedLobby = (socket: Socket, lobbyId: unknown): Lobby | undefined => {
    if (typeof lobbyId !== 'string') return undefined;
    if (socketLobby.get(socket.id) !== lobbyId) return undefined;
    return lobbies.get(lobbyId);
  };

  const settleRankedLobby = (lobby: Lobby) => {
    const engine = lobby.engine;
    if (!engine || !engine.winningTeam) return;
    const summary = engine.getMatchSummary() as {
      durationMs: number;
      champions: { id: string; heroId?: string; team: string; kills: number; deaths: number; assists: number; gold: number }[];
    };
    const byId = new Map(summary.champions.map((c) => [c.id, c]));
    const liveIds = new Set(lobby.players.map((p) => p.id));
    const participants = lobby.roster
      .filter((r) => r.playerKey && r.team)
      .map((r) => {
        const c = byId.get(r.socketId);
        const lobbyPlayer = lobby.players.find((p) => p.id === r.socketId);
        return {
          playerKey: r.playerKey as string,
          team: r.team as string,
          heroId: c?.heroId ?? r.heroId ?? undefined,
          role: lobbyPlayer?.role ?? undefined,
          kills: c?.kills ?? 0,
          deaths: c?.deaths ?? 0,
          assists: c?.assists ?? 0,
          gold: c?.gold ?? 0,
          left: !liveIds.has(r.socketId),
        };
      });
    if (participants.length === 0) {
      console.warn(`[${lobby.id}] Ranked settle skipped: no identified participants`);
      return;
    }
    const ratingMode = RATED_LOBBY_MODES[lobby.mode];
    if (!ratingMode) return;
    const result = rankedStore.settleMatch(lobby.id, ratingMode, engine.winningTeam as string, summary.durationMs, participants);
    if (!result.settled) {
      console.warn(`[${lobby.id}] Duplicate ranked settlement blocked`);
      return;
    }
    for (const u of result.updates) {
      const entry = lobby.roster.find((r) => r.playerKey === u.playerKey);
      if (entry) io.to(entry.socketId).emit('ranked_update', { matchId: lobby.id, ...u });
    }
  };

  const broadcastQueueStatus = () => {
    for (const [, sock] of io.sockets.sockets) {
      const pos = matchmaker.positionOf(sock.id);
      if (pos >= 0) sock.emit('ranked_queue_update', { position: pos + 1, size: matchmaker.size });
    }
  };

  // Matchmaker -> ranked lobby pipeline (the only way RANKED lobbies form).
  const matchmaker = new Matchmaker({
    onMatchFound: (match) => {
      for (const p of match.players) {
        io.to(p.socketId).emit('ranked_match_found', {
          matchId: match.id,
          deadline: match.deadline,
          players: match.players.map((q) => ({ name: q.name })),
        });
      }
    },
    onMatchAccepted: (match) => {
      const teams = Matchmaker.makeTeams(match.players);
      const lobbyId = generateLobbyId();
      const lobby: Lobby = {
        id: lobbyId,
        mode: 'RANKED',
        options: { startingGold: 500 },
        players: [],
        roster: [],
        status: 'WAITING',
        tickCount: 0,
        measuredTPS: 0,
        lastMeasureTime: 0,
        lastMeasureTicks: 0,
        lastSnapshotTime: 0,
        lastLoopTime: 0,
        accumulator: 0,
      };
      const addSide = (side: QueuedPlayer[], team: 'BLUE' | 'RED') => {
        for (const q of side) {
          lobby.players.push({ id: q.socketId, name: q.name, heroId: null, role: null, skinId: null, isReady: false, team });
          socketLobby.set(q.socketId, lobbyId);
          io.sockets.sockets.get(q.socketId)?.join(lobbyId);
        }
      };
      addSide(teams.BLUE, 'BLUE');
      addSide(teams.RED, 'RED');
      lobbies.set(lobbyId, lobby);
      for (const p of match.players) {
        io.to(p.socketId).emit('ranked_assigned', { lobbyId });
      }
      emitLobby(lobby);
    },
    onMatchFailed: (match, reason, offender) => {
      for (const p of match.players) {
        const s = io.sockets.sockets.get(p.socketId);
        if (!s) continue;
        if (p.socketId === offender) {
          s.emit('ranked_match_failed', { reason, message: reason === 'declined' ? 'You declined the match.' : 'You did not accept in time.' });
        } else {
          s.emit('ranked_match_failed', { reason, message: 'Match cancelled — back in queue.', requeued: true });
        }
      }
      broadcastQueueStatus();
    },
  });

  const matchmakerTimer = setInterval(() => {
    try {
      matchmaker.tick(Date.now());
      broadcastQueueStatus();
    } catch (error) {
      console.error('[ranked] matchmaker tick failed:', error);
    }
  }, RANKED.QUEUE_TICK_MS);

  const broadcastGameState = (lobby: Lobby) => {
    const engine = lobby.engine;
    if (!engine) return;
    const entities = Array.from(engine.entities.values());
    // Per-viewer interest filtering (game/netfilter): each socket sees its
    // own slice. Sounds stay global (clients mix by camera distance).
    for (const p of lobby.players) {
      const viewer = engine.entities.get(entityForSocket(p.id));
      const view = filterSnapshotFor(entities, engine.projectiles, engine.wards, viewer);
      io.to(p.id).emit('game_state_update', {
        entities: view.entities,
        projectiles: view.projectiles,
        camps: engine.monsterCamps,
        wards: view.wards,
        gold: engine.gold,
        gameState: engine.gameState,
        activeEvent: engine.activeEvent,
        activeEventEndTime: engine.activeEventEndTime,
        sounds: engine.soundQueue,
      });
    }
    engine.soundQueue = [];
  };

  const startGameLoop = (lobby: Lobby) => {
    lobby.lastLoopTime = performance.now();
    lobby.lastMeasureTime = lobby.lastLoopTime;
    lobby.lastSnapshotTime = lobby.lastLoopTime;
    lobby.accumulator = 0;
    lobby.tickCount = 0;
    lobby.lastMeasureTicks = 0;
    lobby.measuredTPS = 0;

    // The timer is a wake-up mechanism, not a promise of OS-level 128 Hz scheduling.
    lobby.loopTimer = setInterval(() => {
      if (!lobbies.has(lobby.id) || !lobby.engine) {
        stopLobbyTimers(lobby);
        return;
      }
      const now = performance.now();
      const elapsed = Math.min(now - lobby.lastLoopTime, 250);
      lobby.lastLoopTime = now;
      lobby.accumulator += elapsed;

      let steps = 0;
      try {
        while (lobby.accumulator >= TICK_MS && steps < MAX_CATCHUP_TICKS) {
          lobby.engine.update();
          lobby.accumulator -= TICK_MS;
          lobby.tickCount++;
          steps++;
        }
      } catch (error) {
        console.error(`[${lobby.id}] Engine update failed:`, error);
        io.to(lobby.id).emit('lobby_error', { message: 'Game engine error' });
        stopLobbyTimers(lobby);
        return;
      }

      if (steps === MAX_CATCHUP_TICKS && lobby.accumulator >= TICK_MS) {
        // Drop excessive backlog instead of locking up the event loop.
        lobby.accumulator %= TICK_MS;
      }

      // Authoritative match end: the engine flips state exactly once on
      // Nexus death. Broadcast the result to everyone, then stop the sim —
      // clients must not declare victory themselves in multiplayer.
      if (lobby.engine && (lobby.engine.gameState === 'VICTORY' || lobby.engine.gameState === 'DEFEAT')) {
        lobby.status = 'ENDED';
        try {
          broadcastGameState(lobby);
          io.to(lobby.id).emit('game_over', {
            winner: lobby.engine.winningTeam,
            gameState: lobby.engine.gameState,
            summary: lobby.engine.getMatchSummary(),
          });
        } catch (error) {
          console.error(`[${lobby.id}] Game-over broadcast failed:`, error);
        }
        // Ranked settlement: server-computed, idempotent, rated modes only.
        if (RATED_LOBBY_MODES[lobby.mode]) {
          try {
            settleRankedLobby(lobby);
          } catch (error) {
            console.error(`[${lobby.id}] Ranked settlement failed:`, error);
          }
        }
        stopLobbyTimers(lobby);
        return;
      }

      if (now - lobby.lastSnapshotTime >= SNAPSHOT_MS) {
        try {
          broadcastGameState(lobby);
        } catch (error) {
          console.error(`[${lobby.id}] Snapshot failed:`, error);
        }
        lobby.lastSnapshotTime = now;
      }

      if (now - lobby.lastMeasureTime >= 1000) {
        const seconds = (now - lobby.lastMeasureTime) / 1000;
        lobby.measuredTPS = (lobby.tickCount - lobby.lastMeasureTicks) / seconds;
        lobby.lastMeasureTicks = lobby.tickCount;
        lobby.lastMeasureTime = now;
        console.log(`[${lobby.id}] TPS ${lobby.measuredTPS.toFixed(1)} / ${TICKRATE}`);
      }
    }, 1);
  };

  io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    socket.on('hello', (data: { protocol?: unknown; client?: unknown; build?: unknown } | undefined) => {
      if (typeof data?.protocol !== 'number' || data.protocol !== PROTOCOL_VERSION) {
        socket.emit('incompatible', { minProtocol: PROTOCOL_VERSION });
        return;
      }
      if (data.client !== 'unity' && data.client !== 'web') {
        socket.emit('incompatible', { minProtocol: PROTOCOL_VERSION });
        return;
      }
      socketProtocol.set(socket.id, data.protocol);
      socket.emit('welcome', { protocol: PROTOCOL_VERSION });
    });
    const requireHello = (): boolean => {
      if (socketProtocol.get(socket.id) === PROTOCOL_VERSION) return true;
      socket.emit('lobby_error', { message: 'Handshake required: send hello first' });
      return false;
    };

    socket.on('chat_message', (msg: unknown) => {
      if (!msg || typeof msg !== 'object') return;
      const data = msg as { user?: unknown; text?: unknown };
      if (typeof data.text !== 'string' || !data.text.trim()) return;
      io.emit('chat_message', {
        id: `${Date.now()}-${randomBytes(4).toString('hex')}`,
        user: typeof data.user === 'string' ? data.user.slice(0, 40) : 'Anonymous',
        text: data.text.slice(0, 1000),
        timestamp: new Date().toISOString(),
      });
    });

    socket.on('create_lobby', (data: { playerName?: string; mode?: string; startingGold?: number } | undefined) => {
      if (!requireHello()) return;
      if (socketLobby.has(socket.id)) {
        socket.emit('lobby_error', { message: 'Already in a lobby' });
        return;
      }
      // Manual creation allows casual modes only; rated lobbies form via
      // matchmaking (solo) or the ranked-team flow below.
      const mode = data?.mode === 'CUSTOM' ? 'CUSTOM' : 'NORMAL';
      const startingGold = [500, 1000, 2000].includes(data?.startingGold as number)
        ? (data?.startingGold as number)
        : 500;
      const lobbyId = generateLobbyId();
      const lobby: Lobby = {
        id: lobbyId,
        mode,
        options: { startingGold },
        players: [{
          id: socket.id,
          name: typeof data?.playerName === 'string' ? data.playerName.slice(0, 40) : 'Player',
          heroId: null,
          role: null,
          skinId: null,
          isReady: false,
          team: null,
        }],
        roster: [],
        status: 'WAITING',
        tickCount: 0,
        measuredTPS: 0,
        lastMeasureTime: 0,
        lastMeasureTicks: 0,
        lastSnapshotTime: 0,
        lastLoopTime: 0,
        accumulator: 0,
      };
      lobbies.set(lobbyId, lobby);
      socketLobby.set(socket.id, lobbyId);
      socket.join(lobbyId);
      socket.emit('lobby_created', publicLobby(lobby));
    });

    socket.on('join_lobby', (data: { lobbyId?: string; playerName?: string } | undefined) => {
      if (!requireHello()) return;
      const lobby = typeof data?.lobbyId === 'string' ? lobbies.get(data.lobbyId.toUpperCase()) : undefined;
      if (socketLobby.has(socket.id) || !lobby || lobby.status !== 'WAITING' || lobby.players.length >= MAX_PLAYERS) {
        socket.emit('lobby_error', { message: 'Lobby not found, full, or player already in lobby' });
        return;
      }
      if (lobby.mode === 'RANKED') {
        // Solo-ranked lobbies fill only through the matchmaker (anti win-trading).
        socket.emit('lobby_error', { message: 'Ranked lobbies fill through matchmaking only' });
        return;
      }
      lobby.players.push({
        id: socket.id,
        name: typeof data?.playerName === 'string' ? data.playerName.slice(0, 40) : 'Player',
        heroId: null,
        role: null,
        skinId: null,
        isReady: false,
        team: null,
      });
      socketLobby.set(socket.id, lobby.id);
      socket.join(lobby.id);
      emitLobby(lobby);
    });

    socket.on('select_hero', (data: { lobbyId?: string; heroId?: string } | undefined) => {
      const lobby = getOwnedLobby(socket, data?.lobbyId);
      if (!lobby || lobby.status !== 'WAITING' || typeof data?.heroId !== 'string' || !data.heroId) return;
      const player = lobby.players.find((p) => p.id === socket.id);
      if (!player) return;
      player.heroId = data.heroId;
      player.skinId = null; // skin must be re-picked for the new hero
      player.isReady = false;
      emitLobby(lobby);
    });

    socket.on('select_role', (data: { lobbyId?: string; role?: string } | undefined) => {
      const lobby = getOwnedLobby(socket, data?.lobbyId);
      if (!lobby || lobby.status !== 'WAITING' || typeof data?.role !== 'string') return;
      if (!VALID_ROLES.includes(data.role)) return;
      const player = lobby.players.find((p) => p.id === socket.id);
      if (!player || !player.heroId) return;
      player.role = data.role;
      player.isReady = false;
      emitLobby(lobby);
    });

    socket.on('select_skin', (data: { lobbyId?: string; skinId?: string } | undefined) => {
      const lobby = getOwnedLobby(socket, data?.lobbyId);
      if (!lobby || lobby.status !== 'WAITING' || typeof data?.skinId !== 'string') return;
      const player = lobby.players.find((p) => p.id === socket.id);
      if (!player?.heroId) return;
      if (!heroSkins(player.heroId).some((s) => s.id === data.skinId)) return;
      player.skinId = data.skinId;
      player.isReady = false;
      emitLobby(lobby);
    });

    socket.on('toggle_ready', (data: { lobbyId?: string } | undefined) => {
      const lobby = getOwnedLobby(socket, data?.lobbyId);
      if (!lobby || lobby.status !== 'WAITING') return;
      const player = lobby.players.find((p) => p.id === socket.id);
      if (!player?.heroId) return;
      player.isReady = !player.isReady;
      emitLobby(lobby);
      if (lobby.players.length < 2 || !lobby.players.every((p) => p.isReady)) return;

      if (lobby.mode === 'RANKED_TEAM') {
        // Premade integrity: even rosters of 4+, split by solo MMR (snake).
        if (lobby.players.length < TEAM_MIN_PLAYERS || lobby.players.length % 2 !== 0) {
          socket.emit('lobby_error', { message: `Ranked Team needs an even roster of ${TEAM_MIN_PLAYERS}+ players` });
          return;
        }
        const entries: QueuedPlayer[] = lobby.players.map((p) => {
          let mmr = RANKED.START_MMR as number;
          try {
            const key = socketPlayer.get(p.id)?.playerKey;
            if (key) mmr = rankedStore.getRating(key).mmr;
          } catch { /* fallback MMR */ }
          return { socketId: p.id, playerKey: '', name: p.name, mmr, joinedAt: 0 };
        });
        const split = Matchmaker.makeTeams(entries);
        for (const q of split.BLUE) lobby.players.find((p) => p.id === q.socketId)!.team = 'BLUE';
        for (const q of split.RED) lobby.players.find((p) => p.id === q.socketId)!.team = 'RED';
      } else if (lobby.mode === 'NORMAL' || lobby.mode === 'CUSTOM') {
        // Casual lobbies shuffle; solo-ranked keeps matchmaker-balanced teams.
        const shuffled = [...lobby.players];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        shuffled.forEach((p, i) => { p.team = (i % 2 === 0 ? 'BLUE' : 'RED'); });
      }
      lobby.roster = lobby.players.map((p) => ({
        socketId: p.id,
        playerKey: socketPlayer.get(p.id)?.playerKey ?? null,
        name: p.name,
        team: p.team,
        heroId: p.heroId,
      }));
      lobby.status = 'STARTING';
      io.to(lobby.id).emit('match_starting', publicLobby(lobby));

      lobby.startTimer = setTimeout(() => {
        lobby.startTimer = undefined;
        if (!lobbies.has(lobby.id) || lobby.players.length === 0) return;
        try {
          const engine = new GameEngine();
          engine.multiplayer = true;
          const enginePlayers = lobby.players.map((p) => ({
            id: p.id,
            heroId: p.heroId!,
            team: p.team as Team,
            skinId: p.skinId ?? undefined,
            laneRole: p.role ?? undefined,
          }));
          engine.init('', enginePlayers, undefined, { startingGold: lobby.options?.startingGold ?? 500 });
          lobby.engine = engine;
          // Forward HUD feed events to every client (single source of truth
          // stays the server engine; clients only re-emit them locally).
          engine.on('kill', (data) => {
            io.to(lobby.id).emit('kill_feed', data);
          });
          engine.on('announce', (data) => {
            io.to(lobby.id).emit('announce', data);
          });
          engine.on('message', (data) => {
            io.to(lobby.id).emit('shop_message', data);
          });
          engine.on('level_up', (data) => {
            io.to(lobby.id).emit('level_up', data);
          });
          engine.on('boss_intro', (data) => {
            io.to(lobby.id).emit('boss_intro', data);
          });
          lobby.status = 'IN_GAME';
          io.to(lobby.id).emit('game_start', publicLobby(lobby));
          startGameLoop(lobby);
        } catch (error) {
          console.error(`[${lobby.id}] Game initialization failed:`, error);
          lobby.status = 'WAITING';
          lobby.engine = undefined;
          lobby.players.forEach((p) => { p.isReady = false; p.team = null; });
          io.to(lobby.id).emit('lobby_error', { message: 'Game initialization failed' });
          emitLobby(lobby);
        }
      }, 3000);
    });

    socket.on('game_input', (data: { type?: string; data?: unknown } | undefined) => {
      if (socketProtocol.get(socket.id) !== PROTOCOL_VERSION) return;
      const lobbyId = socketLobby.get(socket.id);
      const lobby = lobbyId ? lobbies.get(lobbyId) : undefined;
      if (!lobby?.engine || lobby.status !== 'IN_GAME' || typeof data?.type !== 'string') return;
      try {
        lobby.engine.handleInput(data.type, data.data, entityForSocket(socket.id));
      } catch (error) {
        console.error(`[${lobby.id}] Input failed:`, error);
      }
    });

    socket.on('rejoin', (data: { token?: unknown; matchId?: unknown } | undefined) => {
      if (socketProtocol.get(socket.id) !== PROTOCOL_VERSION) {
        socket.emit('rejoin_failed', { reason: 'Handshake required' });
        return;
      }
      const fail = (reason: string) => socket.emit('rejoin_failed', { reason });
      if (typeof data?.token !== 'string' || typeof data?.matchId !== 'string') {
        fail('Bad rejoin payload');
        return;
      }
      const session = socketTokens.get(data.token);
      const lobby = lobbies.get(data.matchId.toUpperCase());
      if (!session || !lobby?.engine || lobby.status !== 'IN_GAME') {
        fail('Match not found');
        return;
      }
      const slot = lobby.roster.find((r) => r.playerKey === session.playerKey);
      if (!slot) {
        fail('Not a participant');
        return;
      }
      const oldSocketId = slot.socketId;
      if (socketEntity.get(socket.id)) {
        fail('Already bound');
        return;
      }
      // Session moves to the new socket: drop the old socket's roster row
      // too (D6: rejoining while still connected duplicated the entry) and
      // detach it so it stops driving/receiving. No-op after a real
      // disconnect (disconnect already removed both).
      lobby.players = lobby.players.filter((p) => p.id !== socket.id && p.id !== oldSocketId);
      socketLobby.delete(oldSocketId);
      try { io.sockets.sockets.get(oldSocketId)?.leave(lobby.id); } catch { /* already gone */ }
      lobby.players.push({
        id: socket.id,
        name: session.name,
        heroId: slot.heroId,
        role: null,
        skinId: null,
        isReady: true,
        team: slot.team,
      });
      socketEntity.set(socket.id, oldSocketId);
      socketPlayer.set(socket.id, { playerKey: session.playerKey, name: session.name });
      socketLobby.set(socket.id, lobby.id);
      socket.join(lobby.id);
      socket.emit('rejoin_ok', { lobbyId: lobby.id });
      emitLobby(lobby);
    });

    socket.on('ping', (data: { x?: unknown; y?: unknown; type?: unknown } | undefined) => {
      const lobbyId = socketLobby.get(socket.id);
      const lobby = lobbyId ? lobbies.get(lobbyId) : undefined;
      if (!lobby?.engine || lobby.status !== 'IN_GAME' || !data) return;
      const { x, y, type } = data;
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < 0 || x > 3000 || y < 0 || y > 2000) return;
      if (type !== 'ATTACK' && type !== 'DEFEND' && type !== 'DANGER' && type !== 'ON_MY_WAY') return;
      const now = Date.now();
      const last = lastPingAt.get(socket.id) ?? 0;
      if (now - last < 800) return; // rate limit: one ping per 800ms per player
      lastPingAt.set(socket.id, now);
      io.to(lobby.id).emit('ping', { x, y, type, fromId: socket.id, at: now });
    });

    socket.on('ranked_identify', (data: { playerKey?: string; name?: string } | undefined) => {
      if (!requireHello()) return;
      const key = typeof data?.playerKey === 'string' ? data.playerKey.slice(0, 64) : '';
      if (!/^[0-9a-fA-F-]{8,64}$/.test(key)) {
        socket.emit('lobby_error', { message: 'Invalid player identity' });
        return;
      }
      const name = typeof data?.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 24) : 'Riftwalker';
      try {
        rankedStore.identify(key, name);
      } catch (error) {
        console.error('[ranked] identify failed:', error);
        return;
      }
      socketPlayer.set(socket.id, { playerKey: key, name });
      for (const [t, s] of socketTokens) {
        if (s.playerKey === key) socketTokens.delete(t);
      }
      socketTokens.set(`rt_${randomBytes(24).toString('hex')}`, { playerKey: key, name });
      emitRankedProfile(socket);
    });

    socket.on('ranked_profile', () => {
      emitRankedProfile(socket);
    });

    socket.on('ranked_queue_join', () => {
      if (!requireHello()) return;
      const ident = socketPlayer.get(socket.id);
      if (!ident) {
        socket.emit('lobby_error', { message: 'Identify first' });
        return;
      }
      if (socketLobby.has(socket.id)) {
        socket.emit('lobby_error', { message: 'Already in a lobby' });
        return;
      }
      let mmr = RANKED.START_MMR as number;
      try {
        mmr = rankedStore.getRating(ident.playerKey).mmr;
      } catch (error) {
        console.error('[ranked] rating read failed:', error);
      }
      const res = matchmaker.join({ socketId: socket.id, playerKey: ident.playerKey, name: ident.name, mmr, joinedAt: Date.now() });
      if (!res.ok) {
        socket.emit('lobby_error', { message: res.reason ?? 'Queue join failed' });
        return;
      }
      socket.emit('ranked_queue_update', { position: matchmaker.positionOf(socket.id) + 1, size: matchmaker.size });
    });

    socket.on('ranked_queue_leave', () => {
      matchmaker.leave(socket.id);
      socket.emit('ranked_queue_update', { position: 0, size: matchmaker.size });
    });

    socket.on('ranked_accept', (data: { matchId?: string } | undefined) => {
      if (typeof data?.matchId !== 'string') return;
      const res = matchmaker.accept(data.matchId, socket.id, Date.now());
      if (!res.ok) socket.emit('lobby_error', { message: res.reason ?? 'Accept failed' });
    });

    socket.on('ranked_decline', (data: { matchId?: string } | undefined) => {
      if (typeof data?.matchId !== 'string') return;
      matchmaker.decline(data.matchId, socket.id);
    });

    socket.on('request_lobby', () => {
      const lobbyId = socketLobby.get(socket.id);
      const lobby = lobbyId ? lobbies.get(lobbyId) : undefined;
      if (lobby) socket.emit('lobby_updated', publicLobby(lobby));
    });

    // Ranked Team: premade lobby by invite code (rated separately from solo).
    socket.on('ranked_team_create', (data: { playerName?: string } | undefined) => {
      if (!requireHello()) return;
      if (socketLobby.has(socket.id)) {
        socket.emit('lobby_error', { message: 'Already in a lobby' });
        return;
      }
      const lobbyId = generateLobbyId();
      const lobby: Lobby = {
        id: lobbyId,
        mode: 'RANKED_TEAM',
        options: { startingGold: 500 },
        players: [{
          id: socket.id,
          name: typeof data?.playerName === 'string' ? data.playerName.slice(0, 40) : 'Player',
          heroId: null,
          role: null,
          skinId: null,
          isReady: false,
          team: null,
        }],
        roster: [],
        status: 'WAITING',
        tickCount: 0,
        measuredTPS: 0,
        lastMeasureTime: 0,
        lastMeasureTicks: 0,
        lastSnapshotTime: 0,
        lastLoopTime: 0,
        accumulator: 0,
      };
      lobbies.set(lobbyId, lobby);
      socketLobby.set(socket.id, lobbyId);
      socket.join(lobbyId);
      socket.emit('lobby_created', publicLobby(lobby));
    });

    socket.on('ranked_board', (data: { scope?: string; keys?: string[] } | undefined) => {
      try {
        const scope = data?.scope ?? 'seasonal';
        if (scope === 'global') {
          socket.emit('ranked_board', { scope, board: rankedStore.globalBoard() });
        } else if (scope === 'regional') {
          // Single-server deployment: this server IS the region.
          socket.emit('ranked_board', { scope, region: SERVER_REGION, board: rankedStore.leaderboard() });
        } else if (scope === 'friends') {
          const keys = Array.isArray(data?.keys) ? data.keys.filter((k): k is string => typeof k === 'string').slice(0, 50) : [];
          socket.emit('ranked_board', { scope, board: rankedStore.friendsBoard(keys) });
        } else {
          socket.emit('ranked_board', { scope: 'seasonal', board: rankedStore.leaderboard() });
        }
      } catch (error) {
        console.error('[ranked] board failed:', error);
      }
    });

    socket.on('disconnect', () => {
      console.log('User disconnected:', socket.id);
      const pending = matchmaker.inPending(socket.id);
      if (pending) matchmaker.decline(pending.id, socket.id);
      matchmaker.disconnect(socket.id);
      socketPlayer.delete(socket.id);
      socketProtocol.delete(socket.id);
      socketEntity.delete(socket.id);
      const lobbyId = socketLobby.get(socket.id);
      socketLobby.delete(socket.id);
      lastPingAt.delete(socket.id);
      if (!lobbyId) return;
      const lobby = lobbies.get(lobbyId);
      if (!lobby) return;
      lobby.players = lobby.players.filter((p) => p.id !== socket.id);
      if (lobby.players.length === 0) {
        deleteLobby(lobby);
      } else {
        emitLobby(lobby);
      }
    });
  });

  app.get('/api/server-health', (_req, res) => {
    res.json({
      status: 'online',
      targetTickrate: TICKRATE,
      snapshotRate: SNAPSHOT_RATE,
      lobbies: lobbies.size,
      matches: [...lobbies.values()].filter((l) => l.status === 'IN_GAME').map((l) => ({
        id: l.id,
        players: l.players.length,
        measuredTPS: Math.round(l.measuredTPS * 10) / 10,
      })),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    // Missing assets must 404 instead of serving the SPA shell: clients
    // probe licensed-model URLs before swapping (Stage D9), and a 200
    // with HTML would parse-fail inside GLTFLoader.
    app.use('/assets', (_req, res) => {
      res.sendStatus(404);
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Aether Rift server: http://localhost:${PORT}`);
    console.log(`Simulation target: ${TICKRATE} Hz | snapshots: ${SNAPSHOT_RATE} Hz`);
  });

  const shutdown = () => {
    clearInterval(matchmakerTimer);
    for (const lobby of lobbies.values()) stopLobbyTimers(lobby);
    io.close();
    httpServer.close(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer().catch((error) => {
  console.error('Server startup failed:', error);
  process.exit(1);
});
