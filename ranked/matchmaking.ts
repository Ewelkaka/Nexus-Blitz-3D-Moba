import { RANKED } from './config';

// Socket-agnostic ranked queue: the server drives tick()/accept()/decline()
// and reacts through callbacks. No fake players — matches form only from
// real queued entries.

export interface QueuedPlayer {
  socketId: string;
  playerKey: string;
  name: string;
  mmr: number;
  joinedAt: number;
}

export interface PendingMatch {
  id: string;
  players: QueuedPlayer[];
  deadline: number;
  accepts: Set<string>; // socketIds
}

export interface MatchmakerEvents {
  onMatchFound: (match: PendingMatch) => void;
  onMatchAccepted: (match: PendingMatch) => void;
  onMatchFailed: (match: PendingMatch, reason: 'declined' | 'timeout', offenderSocketId: string | null) => void;
}

let matchCounter = 0;

export class Matchmaker {
  private queue: QueuedPlayer[] = [];
  private pending = new Map<string, PendingMatch>();

  constructor(private events: MatchmakerEvents) {}

  get size(): number {
    return this.queue.length;
  }

  positionOf(socketId: string): number {
    return this.queue.findIndex((q) => q.socketId === socketId);
  }

  inQueue(socketId: string): boolean {
    return this.positionOf(socketId) >= 0;
  }

  inPending(socketId: string): PendingMatch | null {
    for (const m of this.pending.values()) {
      if (m.players.some((p) => p.socketId === socketId)) return m;
    }
    return null;
  }

  join(p: QueuedPlayer): { ok: boolean; reason?: string } {
    if (this.inQueue(p.socketId)) return { ok: false, reason: 'Already in queue' };
    if (this.inPending(p.socketId)) return { ok: false, reason: 'Match found — accept or decline' };
    this.queue.push({ ...p });
    return { ok: true };
  }

  leave(socketId: string): boolean {
    const i = this.positionOf(socketId);
    if (i < 0) return false;
    this.queue.splice(i, 1);
    return true;
  }

  /** A disconnecting socket leaves the queue (pending handled by timeout). */
  disconnect(socketId: string): void {
    this.leave(socketId);
  }

  rangeFor(waitedMs: number): number {
    const steps = Math.floor(Math.max(0, waitedMs) / 10000);
    return Math.min(RANKED.QUEUE_RANGE_MAX, RANKED.QUEUE_BASE_RANGE + steps * RANKED.QUEUE_RANGE_PER_10S);
  }

  /** Try to form matches; call every QUEUE_TICK_MS. */
  tick(now: number): void {
    // Expire pending matches first.
    for (const m of [...this.pending.values()]) {
      if (now < m.deadline) continue;
      this.pending.delete(m.id);
      const offender = m.players.find((p) => !m.accepts.has(p.socketId))?.socketId ?? null;
      this.requeue(m, offender);
      this.events.onMatchFailed(m, 'timeout', offender);
    }
    if (this.queue.length < RANKED.QUEUE_MIN_PLAYERS) return;

    const sorted = [...this.queue].sort((a, b) => a.mmr - b.mmr);
    const used = new Set<string>();
    // Greedy: anchor on the longest-waiting player, fill with closest MMR
    // inside the widened range.
    const byWait = [...this.queue].sort((a, b) => a.joinedAt - b.joinedAt);
    for (const anchor of byWait) {
      if (used.has(anchor.socketId)) continue;
      const range = this.rangeFor(now - anchor.joinedAt);
      const group: QueuedPlayer[] = [anchor];
      for (const cand of sorted) {
        if (cand.socketId === anchor.socketId || used.has(cand.socketId)) continue;
        if (Math.abs(cand.mmr - anchor.mmr) <= range) group.push(cand);
        if (group.length >= RANKED.QUEUE_MIN_PLAYERS) break;
      }
      if (group.length >= RANKED.QUEUE_MIN_PLAYERS) {
        for (const g of group) used.add(g.socketId);
        this.queue = this.queue.filter((q) => !used.has(q.socketId));
        const match: PendingMatch = {
          id: `rm-${Date.now().toString(36)}-${matchCounter++}`,
          players: group,
          deadline: now + RANKED.ACCEPT_WINDOW_MS,
          accepts: new Set(),
        };
        this.pending.set(match.id, match);
        this.events.onMatchFound(match);
      }
    }
  }

  accept(matchId: string, socketId: string, now: number): { ok: boolean; reason?: string } {
    const m = this.pending.get(matchId);
    if (!m) return { ok: false, reason: 'Match expired' };
    if (!m.players.some((p) => p.socketId === socketId)) return { ok: false, reason: 'Not in this match' };
    if (now >= m.deadline) return { ok: false, reason: 'Match expired' };
    m.accepts.add(socketId);
    if (m.accepts.size >= m.players.length) {
      this.pending.delete(m.id);
      this.events.onMatchAccepted(m);
    }
    return { ok: true };
  }

  decline(matchId: string, socketId: string): { ok: boolean; reason?: string } {
    const m = this.pending.get(matchId);
    if (!m) return { ok: false, reason: 'Match expired' };
    if (!m.players.some((p) => p.socketId === socketId)) return { ok: false, reason: 'Not in this match' };
    this.pending.delete(m.id);
    this.requeue(m, socketId);
    this.events.onMatchFailed(m, 'declined', socketId);
    return { ok: true };
  }

  /** Everyone except the offender returns to the queue with fresh timestamps. */
  private requeue(m: PendingMatch, offenderSocketId: string | null): void {
    const now = Date.now();
    for (const p of m.players) {
      if (p.socketId === offenderSocketId) continue;
      if (!this.inQueue(p.socketId) && !this.inPending(p.socketId)) {
        this.queue.push({ ...p, joinedAt: now });
      }
    }
  }

  /** Split a matched group into two balanced teams (snake draft by MMR). */
  static makeTeams(players: QueuedPlayer[]): { BLUE: QueuedPlayer[]; RED: QueuedPlayer[] } {
    const sorted = [...players].sort((a, b) => b.mmr - a.mmr);
    const BLUE: QueuedPlayer[] = [];
    const RED: QueuedPlayer[] = [];
    sorted.forEach((p, i) => {
      // Snake: 0B 1R 2R 3B 4B 5R ... keeps sums close for any size.
      const pickBlue = Math.floor(i / 2) % 2 === 0 ? i % 2 === 0 : i % 2 === 1;
      (pickBlue ? BLUE : RED).push(p);
    });
    // Never ship an empty side: steal one when the group is tiny.
    if (BLUE.length === 0 && RED.length > 1) BLUE.push(RED.pop()!);
    if (RED.length === 0 && BLUE.length > 1) RED.push(BLUE.pop()!);
    return { BLUE, RED };
  }
}
