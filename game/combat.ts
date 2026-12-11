import { StatusEffectType } from './types';

// Central combat tuning: crits, dodge, combos. Cooldowns, ranges and base
// damage stay in hero/item data; this file only holds the shared rules.

export const COMBAT = {
  CRIT_BASE_MULT: 2,

  DODGE: {
    DISTANCE: 250,
    COOLDOWN_MS: 6000,
    EVADE_MS: 300, // projectiles phase through (AoE still hits)
  },
};

export type ComboAction = 'BASIC' | 'Q' | 'W' | 'E' | 'R';

export interface ComboDef {
  id: string;
  heroId: string;
  name: string;
  sequence: ComboAction[];
  windowMs: number;
  bonusDamage: number; // true damage to the combo target
}

// One signature combo per hero, built from their real kits.
export const COMBOS: ComboDef[] = [
  { id: 'valk_riftbreaker', heroId: 'valkyrie', name: 'Riftbreaker', sequence: ['Q', 'BASIC', 'BASIC'], windowMs: 5000, bonusDamage: 120 },
  { id: 'ignis_firearmor', heroId: 'ignis', name: 'Fire Armor', sequence: ['W', 'Q', 'BASIC'], windowMs: 6000, bonusDamage: 100 },
  { id: 'shadow_dance', heroId: 'shadow', name: 'Shadow Dance', sequence: ['E', 'BASIC', 'Q'], windowMs: 5000, bonusDamage: 110 },
  { id: 'titan_sunder', heroId: 'titan', name: 'Sunder', sequence: ['Q', 'W', 'BASIC'], windowMs: 6000, bonusDamage: 100 },
  { id: 'hawk_weave', heroId: 'hawk', name: 'Volley Weave', sequence: ['BASIC', 'Q', 'BASIC'], windowMs: 5000, bonusDamage: 90 },
];

export const comboForHero = (heroId: string | undefined): ComboDef | undefined =>
  COMBOS.find((c) => c.heroId === heroId);

export interface CCApplication {
  type: StatusEffectType;
  duration: number; // ms
  intensity: number; // slow strength 0-1; unused by hard CC
}
