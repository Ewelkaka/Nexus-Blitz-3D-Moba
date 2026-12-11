// Ranked configuration: tiers, K-factors, placements, LP, queue tuning.
// Single source — balance changes happen here, nowhere else.

export interface TierDef {
  id: string;
  name: string;
  minMmr: number;
  color: string; // original Aether Rift palette (no borrowed assets)
  glow: string;
  description: string;
}

export const TIERS: TierDef[] = [
  { id: 'iron', name: 'Iron', minMmr: 0, color: '#9aa3b2', glow: 'rgba(154,163,178,0.35)', description: 'Where every riftwalker begins.' },
  { id: 'bronze', name: 'Bronze', minMmr: 800, color: '#c98a4b', glow: 'rgba(201,138,75,0.35)', description: 'Foundations of the Rift.' },
  { id: 'silver', name: 'Silver', minMmr: 950, color: '#cbd5e1', glow: 'rgba(203,213,225,0.35)', description: 'Steady hands, sharp eyes.' },
  { id: 'gold', name: 'Gold', minMmr: 1100, color: '#fbbf24', glow: 'rgba(251,191,36,0.4)', description: 'Proven in battle.' },
  { id: 'platinum', name: 'Platinum', minMmr: 1250, color: '#5eead4', glow: 'rgba(94,234,212,0.4)', description: 'The Rift takes notice.' },
  { id: 'emerald', name: 'Emerald', minMmr: 1400, color: '#34d399', glow: 'rgba(52,211,153,0.4)', description: 'Green fire of the deep Rift.' },
  { id: 'diamond', name: 'Diamond', minMmr: 1550, color: '#7dd3fc', glow: 'rgba(125,211,252,0.45)', description: 'Pressure made perfect.' },
  { id: 'master', name: 'Master', minMmr: 1750, color: '#c084fc', glow: 'rgba(192,132,252,0.5)', description: 'Commanders of the Rift.' },
  { id: 'grandmaster', name: 'Grandmaster', minMmr: 1900, color: '#f472b6', glow: 'rgba(244,114,182,0.5)', description: 'Legends in the making.' },
  { id: 'challenger', name: 'Challenger', minMmr: 2100, color: '#fef08a', glow: 'rgba(254,240,138,0.55)', description: 'The peak of Aether Rift.' },
];

export const DIVISION_NAMES = ['IV', 'III', 'II', 'I'] as const; // index 0 = lowest
export const APEX_TIERS = ['master', 'grandmaster', 'challenger'];

export const RANKED = {
  START_MMR: 1000,
  PLACEMENT_GAMES: 10,
  PLACEMENT_LP: 50, // LP granted when placements complete
  K_PLACEMENT: 60,
  K_RANKED: 32,
  K_APEX: 24,
  LP_MIN_DELTA: -30,
  LP_MAX_DELTA: 30,
  LP_PROMOTE_AT: 100,
  LP_AFTER_DEMOTE: 50,
  // Matchmaking
  QUEUE_MIN_PLAYERS: 2,
  QUEUE_BASE_RANGE: 150, // MMR
  QUEUE_RANGE_PER_10S: 50,
  QUEUE_RANGE_MAX: 500,
  QUEUE_TICK_MS: 2000,
  ACCEPT_WINDOW_MS: 15000,
  // Seasons
  SOFT_RESET_ANCHOR: 1000,
  SOFT_RESET_KEEP: 0.5, // new = anchor + (old - anchor) * keep
} as const;

export type RankedMode = 'RANKED_SOLO' | 'RANKED_TEAM';
export type LobbyMode = 'NORMAL' | 'CUSTOM' | 'RANKED' | 'RANKED_TEAM';

/** Lobby modes that change ratings (everything else is unrated). */
export const RATED_LOBBY_MODES: Record<string, RankedMode> = {
  RANKED: 'RANKED_SOLO',
  RANKED_TEAM: 'RANKED_TEAM',
};

export const TEAM_MIN_PLAYERS = 4; // even rosters only, MMR-balanced split
export const SERVER_REGION = 'rift-eu-1';

export interface CustomOptions {
  startingGold: number;
}

export const CUSTOM_GOLD_CHOICES = [500, 1000, 2000] as const;
export const DEFAULT_CUSTOM_OPTIONS: CustomOptions = { startingGold: 500 };
