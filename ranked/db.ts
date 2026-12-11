import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// SQLite persistence for ranked play (WAL, single writer: the game server).
// Schema is created idempotently; all writes go through prepared statements.

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  player_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS seasons (
  season_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER,
  active INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ratings (
  player_key TEXT NOT NULL,
  season_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  mmr REAL NOT NULL,
  lp INTEGER NOT NULL,
  tier TEXT NOT NULL,
  division INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  losses INTEGER NOT NULL,
  placements_done INTEGER NOT NULL,
  placed INTEGER NOT NULL,
  streak INTEGER NOT NULL,
  PRIMARY KEY (player_key, season_id, mode)
);
CREATE TABLE IF NOT EXISTS matches (
  match_id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  winner TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  played_at INTEGER NOT NULL,
  settled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL,
  player_key TEXT NOT NULL,
  team TEXT NOT NULL,
  hero_id TEXT,
  role TEXT,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  gold INTEGER NOT NULL DEFAULT 0,
  left INTEGER NOT NULL DEFAULT 0,
  mmr_before REAL,
  mmr_after REAL,
  lp_before INTEGER,
  lp_after INTEGER,
  PRIMARY KEY (match_id, player_key)
);
CREATE INDEX IF NOT EXISTS idx_ratings_season_mode ON ratings (season_id, mode, mmr DESC);
CREATE INDEX IF NOT EXISTS idx_matches_played ON matches (played_at DESC);
CREATE INDEX IF NOT EXISTS idx_mp_player ON match_players (player_key);
CREATE TABLE IF NOT EXISTS rewards (
  season_id TEXT NOT NULL,
  player_key TEXT NOT NULL,
  mode TEXT NOT NULL,
  tier TEXT NOT NULL,
  division INTEGER NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, player_key, mode)
);
`;

export function openRankedDb(filePath: string): DatabaseSync {
  mkdirSync(dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  // Seed the first season exactly once.
  const row = db.prepare('SELECT COUNT(*) AS n FROM seasons').get() as { n: number };
  if (row.n === 0) {
    db.prepare('INSERT INTO seasons (season_id, name, starts_at, ends_at, active) VALUES (?, ?, ?, ?, 1)').run(
      'S1', 'Season 1: Riftfall', Date.now(), null,
    );
  }
  return db;
}
