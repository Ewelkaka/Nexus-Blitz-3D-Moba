// Central jungle/objectives tuning: camp respawns, elite stats, buffs, wards.

export const JUNGLE = {
  // Per-camp respawn timers (ms).
  RESPAWN_MS: {
    SMALL: 90000,
    LARGE: 90000,
    ELITE: 120000,
    BOSS: 180000,
  } as Record<string, number>,

  // Monster leash: aggro range around home + max chase distance.
  LEASH_AGGRO: 400,
  LEASH_MAX: 600,

  ELITE: {
    health: 1500,
    damage: 60,
    gold: 150,
    xp: 250,
    radius: 45,
    attackRange: 110,
    attackSpeed: 1,
    guards: 2, // small monsters spawned alongside
  },

  BOSS: {
    SLAM_RADIUS: 350,
    SLAM_DAMAGE: 150,
    SLAM_CD_P2: 8000,
    SLAM_CD_P3: 5000,
    ENRAGE_AS_MULT: 1.5,
    AGGRO_WARN_MS: 30000, // "boss under attack" throttle
  },

  BUFFS: {
    DURATION_MS: 90000,
    BOSS_DURATION_MS: 60000,
    RED_AD_PCT: 0.12,
    RED_SLOW: 0.15,
    RED_SLOW_MS: 1500,
    BLUE_MANA: 150,
    BLUE_MANA_REGEN: 3, // per second while active
    BLUE_CDR: 0.15,
    BOSS_AD_PCT: 0.15,
    BOSS_AS_PCT: 0.1,
  },

  WARD: {
    DURATION_MS: 120000,
    COOLDOWN_MS: 45000,
    RANGE: 900, // max placement distance from the placer
    VISION: 500,
    MAX_PER_TEAM: 3,
  },
};

export type CampBuff = 'RED' | 'BLUE' | null;
