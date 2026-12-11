import { Ability, AbilitySlot, Entity, EntityType, HeroClass } from './types';

// Central progression tuning: XP curve, rewards, level growth, ability
// limits. Systems and UI read from here — no scattered magic numbers.

export const PROGRESSION = {
  MAX_LEVEL: 18,

  // XP needed to go from `level` to `level + 1`.
  xpForNextLevel(level: number): number {
    return 280 + level * 100;
  },

  // Champion level required for each R rank (indexed by current R level).
  ULT_LEVELS: [6, 11, 16] as const,

  // XP rewards (single payout per event; minions/monsters/boss may carry
  // their own xpReward, which takes precedence when present).
  XP: {
    CHAMPION: 200,
    TOWER: 300,
    ASSIST: 100,
    TOWER_TEAM: 100,
    MINION: 50,
  },

  // Base per-level stat growth...
  GROWTH_BASE: { hp: 80, mana: 40, ad: 3, as: 0.02, armor: 2, mr: 2, ap: 0 },

  // ...with per-class overrides (merged over the base).
  GROWTH_CLASS: {
    Warrior: { hp: 100, ad: 4 },
    Mage: { mana: 60, ap: 5 },
    Assassin: { ad: 4, as: 0.03 },
    Tank: { hp: 140, armor: 4, mr: 3 },
    Ranger: { ad: 4, as: 0.03 },
  } as Record<string, Partial<{ hp: number; mana: number; ad: number; as: number; armor: number; mr: number; ap: number }>>,
};

export interface Growth {
  hp: number;
  mana: number;
  ad: number;
  as: number;
  armor: number;
  mr: number;
  ap: number;
}

export function growthFor(heroClass: HeroClass | string | undefined): Growth {
  const key = String(heroClass ?? '');
  const found = (Object.keys(PROGRESSION.GROWTH_CLASS) as string[]).find(
    (k) => k.toLowerCase() === key.toLowerCase()
  );
  return { ...PROGRESSION.GROWTH_BASE, ...(found ? PROGRESSION.GROWTH_CLASS[found] : {}) };
}

// XP value of a slain entity (entity reward wins, table is the fallback).
export function xpForKill(entity: Entity): number {
  if (typeof entity.xpReward === 'number') return entity.xpReward;
  switch (entity.type) {
    case EntityType.CHAMPION:
      return PROGRESSION.XP.CHAMPION;
    case EntityType.TOWER:
      return PROGRESSION.XP.TOWER;
    case EntityType.MINION:
      return PROGRESSION.XP.MINION;
    default:
      return 0;
  }
}

export interface UpgradeCheck {
  ok: boolean;
  reason?: string;
}

// Single rule set for spending skill points (engine + HUD share it).
export function upgradeCheck(entity: Entity, ability: Ability): UpgradeCheck {
  if (ability.level >= ability.maxLevel) return { ok: false, reason: 'Max level' };
  if (entity.skillPoints <= 0) return { ok: false, reason: 'No skill points' };
  if (ability.data.slot === AbilitySlot.R) {
    const req = PROGRESSION.ULT_LEVELS[Math.min(ability.level, PROGRESSION.ULT_LEVELS.length - 1)];
    if (entity.level < req) return { ok: false, reason: `Requires level ${req}` };
  }
  return { ok: true };
}

// Real effect value of an ability at its current level.
export function abilityValue(ability: Ability): number {
  if (ability.level <= 0) return 0;
  return ability.data.baseValue + ability.data.valuePerLevel * (ability.level - 1);
}

// Effect value after one more rank (for "next level" previews).
export function abilityNextValue(ability: Ability): number {
  return ability.data.baseValue + ability.data.valuePerLevel * ability.level;
}
