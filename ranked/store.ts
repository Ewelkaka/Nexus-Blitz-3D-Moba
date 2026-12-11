import type { DatabaseSync } from 'node:sqlite';
import { RANKED } from './config';
import { freshRating, settlePlayer, softResetMmr, rankLabel, RatingState, SettleEvents } from './rating';

export interface ProfileRating extends RatingState {
  seasonId: string;
  mode: string;
  label: string;
}

export interface HistoryEntry {
  matchId: string;
  playedAt: number;
  mode: string;
  winner: string;
  durationMs: number;
  team: string;
  won: boolean;
  heroId: string | null;
  role: string | null;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  mmrBefore: number | null;
  mmrAfter: number | null;
  lpBefore: number | null;
  lpAfter: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  playerKey: string;
  name: string;
  tier: string;
  division: number;
  label: string;
  mmr: number;
  lp: number;
  wins: number;
  losses: number;
  winRate: number;
  games: number;
}

export interface ParticipantInput {
  playerKey: string;
  team: string;
  heroId?: string;
  role?: string;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  left?: boolean;
}

export interface SettleResult {
  settled: boolean; // false = duplicate (already settled), no changes
  matchId: string;
  updates: { playerKey: string; events: SettleEvents; rating: ProfileRating }[];
}

const MODE = 'RANKED_SOLO';

export class RankedStore {
  constructor(private db: DatabaseSync) {}

  private atomic<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const out = fn();
      this.db.exec('COMMIT;');
      return out;
    } catch (e) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        /* already rolled back */
      }
      throw e;
    }
  }

  activeSeason(): string {
    const row = this.db.prepare('SELECT season_id AS id FROM seasons WHERE active = 1 LIMIT 1').get() as { id: string } | undefined;
    if (!row) throw new Error('No active ranked season');
    return row.id;
  }

  identify(playerKey: string, name: string): void {
    const now = Date.now();
    const clean = name.slice(0, 24) || 'Riftwalker';
    this.db.prepare(
      `INSERT INTO players (player_key, name, created_at, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(player_key) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`
    ).run(playerKey, clean, now, now);
  }

  getName(playerKey: string): string {
    const row = this.db.prepare('SELECT name FROM players WHERE player_key = ?').get(playerKey) as { name: string } | undefined;
    return row?.name ?? 'Riftwalker';
  }

  getRating(playerKey: string, seasonId?: string, mode: string = MODE): ProfileRating {
    const season = seasonId ?? this.activeSeason();
    const row = this.db
      .prepare('SELECT * FROM ratings WHERE player_key = ? AND season_id = ? AND mode = ?')
      .get(playerKey, season, mode) as Record<string, number | string> | undefined;
    if (!row) {
      const fresh = freshRating();
      return { ...fresh, seasonId: season, mode, label: rankLabel('', -1) };
    }
    return {
      mmr: row.mmr as number,
      lp: row.lp as number,
      tier: row.tier as string,
      division: row.division as number,
      wins: row.wins as number,
      losses: row.losses as number,
      placementsDone: row.placements_done as number,
      placed: (row.placed as number) === 1,
      streak: row.streak as number,
      seasonId: season,
      mode,
      label: (row.placed as number) === 1 ? rankLabel(row.tier as string, row.division as number) : 'Unranked',
    };
  }

  private saveRating(playerKey: string, r: ProfileRating): void {
    this.db
      .prepare(
        `INSERT INTO ratings (player_key, season_id, mode, mmr, lp, tier, division, wins, losses, placements_done, placed, streak)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(player_key, season_id, mode) DO UPDATE SET
           mmr = excluded.mmr, lp = excluded.lp, tier = excluded.tier, division = excluded.division,
           wins = excluded.wins, losses = excluded.losses,
           placements_done = excluded.placements_done, placed = excluded.placed, streak = excluded.streak`
      )
      .run(
        playerKey, r.seasonId, r.mode, r.mmr, r.lp, r.tier, r.division,
        r.wins, r.losses, r.placementsDone, r.placed ? 1 : 0, r.streak,
      );
  }

  /**
   * Settles one ranked match. Idempotent: the same match_id settles at most
   * once (UNIQUE match + settled flag inside a transaction).
   */
  settleMatch(
    matchId: string,
    mode: string,
    winner: string,
    durationMs: number,
    participants: ParticipantInput[],
  ): SettleResult {
    if (mode !== 'RANKED_SOLO' && mode !== 'RANKED_TEAM') {
      throw new Error(`Refusing to rate non-ranked mode: ${mode}`);
    }
    const season = this.activeSeason();
    const now = Date.now();
    const updates: SettleResult['updates'] = [];

    const settled = this.atomic(() => {
      const existing = this.db.prepare('SELECT settled FROM matches WHERE match_id = ?').get(matchId) as
        | { settled: number }
        | undefined;
      if (existing?.settled === 1) return false;
      if (!existing) {
        this.db
          .prepare('INSERT INTO matches (match_id, season_id, mode, winner, duration_ms, played_at, settled) VALUES (?, ?, ?, ?, ?, ?, 0)')
          .run(matchId, season, mode, winner, durationMs, now);
      }
      // Team-average MMRs from pre-match ratings.
      const avg = (team: string): number => {
        const members = participants.filter((p) => p.team === team);
        if (members.length === 0) return RANKED.START_MMR;
        return members.reduce((s, p) => s + this.getRating(p.playerKey, season, mode).mmr, 0) / members.length;
      };
      const blueAvg = avg('BLUE');
      const redAvg = avg('RED');

      for (const p of participants) {
        const before = this.getRating(p.playerKey, season, mode);
        const oppAvg = p.team === 'BLUE' ? redAvg : blueAvg;
        const won = p.team === winner;
        const { next, events } = settlePlayer(before, oppAvg, won);
        const rated: ProfileRating = {
          ...next,
          seasonId: season,
          mode,
          label: next.placed ? rankLabel(next.tier, next.division) : 'Unranked',
        };
        this.saveRating(p.playerKey, rated);
        this.db
          .prepare(
            `INSERT INTO match_players
             (match_id, player_key, team, hero_id, role, kills, deaths, assists, gold, left, mmr_before, mmr_after, lp_before, lp_after)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(match_id, player_key) DO NOTHING`
          )
          .run(
            matchId, p.playerKey, p.team, p.heroId ?? null, p.role ?? null,
            p.kills, p.deaths, p.assists, p.gold, p.left ? 1 : 0,
            before.mmr, rated.mmr, before.lp, rated.lp,
          );
        updates.push({ playerKey: p.playerKey, events, rating: rated });
      }
      this.db.prepare('UPDATE matches SET settled = 1 WHERE match_id = ?').run(matchId);
      return true;
    });

    return { settled, matchId, updates: settled ? updates : [] };
  }

  history(playerKey: string, limit = 25, mode?: string): HistoryEntry[] {
    const rows = (mode
      ? this.db
          .prepare(
            `SELECT mp.*, m.winner, m.duration_ms AS durationMs, m.played_at AS playedAt, m.mode
             FROM match_players mp JOIN matches m ON m.match_id = mp.match_id
             WHERE mp.player_key = ? AND m.mode = ? ORDER BY m.played_at DESC LIMIT ?`
          )
          .all(playerKey, mode, limit)
      : this.db
          .prepare(
            `SELECT mp.*, m.winner, m.duration_ms AS durationMs, m.played_at AS playedAt, m.mode
             FROM match_players mp JOIN matches m ON m.match_id = mp.match_id
             WHERE mp.player_key = ? ORDER BY m.played_at DESC LIMIT ?`
          )
          .all(playerKey, limit)) as Record<string, number | string | null>[];
    return rows.map((r) => ({
      matchId: r.match_id as string,
      playedAt: r.playedAt as number,
      mode: r.mode as string,
      winner: r.winner as string,
      durationMs: r.durationMs as number,
      team: r.team as string,
      won: r.team === r.winner,
      heroId: r.hero_id as string | null,
      role: r.role as string | null,
      kills: r.kills as number,
      deaths: r.deaths as number,
      assists: r.assists as number,
      gold: r.gold as number,
      mmrBefore: r.mmr_before as number | null,
      mmrAfter: r.mmr_after as number | null,
      lpBefore: r.lp_before as number | null,
      lpAfter: r.lp_after as number | null,
    }));
  }

  leaderboard(seasonId?: string, mode: string = MODE, limit = 50): LeaderboardEntry[] {
    const season = seasonId ?? this.activeSeason();
    const rows = this.db
      .prepare(
        `SELECT r.*, p.name FROM ratings r JOIN players p ON p.player_key = r.player_key
         WHERE r.season_id = ? AND r.mode = ? AND r.placed = 1
         ORDER BY r.mmr DESC LIMIT ?`
      )
      .all(season, mode, limit) as Record<string, number | string>[];
    return rows.map((r, i) => {
      const wins = r.wins as number;
      const losses = r.losses as number;
      const games = wins + losses;
      return {
        rank: i + 1,
        playerKey: r.player_key as string,
        name: r.name as string,
        tier: r.tier as string,
        division: r.division as number,
        label: rankLabel(r.tier as string, r.division as number),
        mmr: r.mmr as number,
        lp: r.lp as number,
        wins,
        losses,
        winRate: games > 0 ? wins / games : 0,
        games,
      };
    });
  }

  /** Career board: peak MMR across all seasons + lifetime totals. */
  globalBoard(mode: string = MODE, limit = 50): LeaderboardEntry[] {
    const rows = this.db
      .prepare(
        `SELECT r.player_key, p.name, MAX(r.mmr) AS peak,
                SUM(r.wins) AS wins, SUM(r.losses) AS losses
         FROM ratings r JOIN players p ON p.player_key = r.player_key
         WHERE r.mode = ? AND r.placed = 1
         GROUP BY r.player_key ORDER BY peak DESC LIMIT ?`
      )
      .all(mode, limit) as Record<string, number | string>[];
    const season = this.activeSeason();
    return rows.map((r, i) => {
      const wins = (r.wins as number) ?? 0;
      const losses = (r.losses as number) ?? 0;
      const games = wins + losses;
      const current = this.getRating(r.player_key as string, season, mode);
      return {
        rank: i + 1,
        playerKey: r.player_key as string,
        name: r.name as string,
        tier: current.tier,
        division: current.division,
        label: current.label,
        mmr: r.peak as number,
        lp: current.lp,
        wins,
        losses,
        winRate: games > 0 ? wins / games : 0,
        games,
      };
    });
  }

  /** Friends board: seasonal standings filtered to the given keys. */
  friendsBoard(keys: string[], seasonId?: string, mode: string = MODE): LeaderboardEntry[] {
    if (keys.length === 0) return [];
    const season = seasonId ?? this.activeSeason();
    const placeholders = keys.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT r.*, p.name FROM ratings r JOIN players p ON p.player_key = r.player_key
         WHERE r.season_id = ? AND r.mode = ? AND r.placed = 1 AND r.player_key IN (${placeholders})
         ORDER BY r.mmr DESC`
      )
      .all(season, mode, ...keys) as Record<string, number | string>[];
    return rows.map((r, i) => {
      const wins = r.wins as number;
      const losses = r.losses as number;
      const games = wins + losses;
      return {
        rank: i + 1,
        playerKey: r.player_key as string,
        name: r.name as string,
        tier: r.tier as string,
        division: r.division as number,
        label: rankLabel(r.tier as string, r.division as number),
        mmr: r.mmr as number,
        lp: r.lp as number,
        wins,
        losses,
        winRate: games > 0 ? wins / games : 0,
        games,
      };
    });
  }

  rewards(playerKey: string): { seasonId: string; mode: string; tier: string; division: number; label: string; grantedAt: number }[] {
    const rows = this.db
      .prepare('SELECT * FROM rewards WHERE player_key = ? ORDER BY granted_at DESC')
      .all(playerKey) as Record<string, number | string>[];
    return rows.map((r) => ({
      seasonId: r.season_id as string,
      mode: r.mode as string,
      tier: r.tier as string,
      division: r.division as number,
      label: rankLabel(r.tier as string, r.division as number),
      grantedAt: r.granted_at as number,
    }));
  }

  /** Closes the active season, grants tier rewards, opens a new soft-reset season. */
  rotateSeason(newSeasonId: string, name: string): void {
    this.atomic(() => {
      const current = this.activeSeason();
      const now = Date.now();
      this.db.prepare('UPDATE seasons SET active = 0, ends_at = ? WHERE season_id = ?').run(now, current);
      this.db.prepare('INSERT INTO seasons (season_id, name, starts_at, ends_at, active) VALUES (?, ?, ?, ?, 1)').run(
        newSeasonId, name, now, null,
      );
      const rows = this.db.prepare('SELECT player_key, mode, mmr, tier, division, placed FROM ratings WHERE season_id = ?').all(current) as {
        player_key: string;
        mode: string;
        mmr: number;
        tier: string;
        division: number;
        placed: number;
      }[];
      const grant = this.db.prepare(
        'INSERT OR IGNORE INTO rewards (season_id, player_key, mode, tier, division, granted_at) VALUES (?, ?, ?, ?, ?, ?)'
      );
      for (const r of rows) {
        if (r.placed === 1 && r.tier) {
          grant.run(current, r.player_key, r.mode, r.tier, r.division, now);
        }
        const fresh = freshRating();
        fresh.mmr = softResetMmr(r.mmr);
        this.saveRating(r.player_key, { ...fresh, seasonId: newSeasonId, mode: r.mode, label: 'Unranked' });
      }
    });
  }
}
