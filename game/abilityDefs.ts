// Canonical ability definitions (D15 SSOT layer).
//
// Numbers + UI text derive from heroData (THE maintenance point — never
// copied here). This module adds the OBSERVED semantic layer the audit
// established: mechanic tags, input target types, VFX/animation profiles,
// and declared-vs-enforced flags for trap fields (castTime,
// projectileSpeed are declaration-only; see D14 report).
//
// Rule: heroData answers "what numbers/text", executors answer "what
// happens", THIS answers "what it means". The behavior suite
// (aether-abilitycontract-test) enforces all three stay consistent.
import { getHeroAbilities } from './heroData';

export const ABILITY_CONTRACT_VERSION = 1;

// Observed executor mechanics (audited D14, re-verified D15).
export type Mechanic =
  | 'DASH_STRIKE' | 'SHIELD_SELF' | 'BLINK' | 'SELF_KNOCKUP'
  | 'PROJECTILE' | 'PROJECTILE_SLOW' | 'TARGETED_AOE' | 'TARGETED_AOE_SLOW'
  | 'SELF_AOE_SLOW' | 'SELF_AOE_STUN' | 'BUFF_SELF' | 'DASH'
  | 'BLINK_STRIKE' | 'CHARGE_ROOT' | 'BACKDASH';

// Observed input shape (what the client must send).
export type TargetType = 'self' | 'point';

// Observed AbilityFX output only (see root CombatFX.tsx AbilityFX):
// valk Q = slash+trail, valk E = burst, valk R = rune+beam+wave,
// any shield 0->gain = shield-ring pulse (all heroes, all paths),
// non-valk q/e/r = generic burst in hero color. Non-shield W of
// shadow/hawk renders NOTHING (no burst slot, no shield transition).
export type VisualProfile =
  | 'valk-slash' | 'valk-burst' | 'valk-rune'
  | 'shield-ring' | 'generic-burst' | 'none';

export interface CanonicalAbility {
  heroId: string;
  abilityId: string;
  slot: 'q' | 'w' | 'e' | 'r';
  displayName: string;
  description: string;
  mechanic: Mechanic;
  targetType: TargetType;
  range: number; // world units (validation clamp; 0 = unclamped SELF legacy)
  cooldownMs: number;
  manaCost: number;
  baseValue: number;
  valuePerLevel: number;
  castTimeMs: { declared: number; enforced: boolean };
  projectileSpeed: { declared: number | null; enforced: boolean };
  // D16: heroData.radius is declaration-only — zero reads of ability-data
  // radius anywhere; executors hardcode radii at dealAoEDamage call sites.
  radius: { declared: number | null; enforced: boolean };
  visualProfile: VisualProfile;
  animationProfile: 'unwired'; // CAST clip path exists but nothing sets isCasting (D15 finding)
  contractVersion: number;
}

type Slot = 'q' | 'w' | 'e' | 'r';
const MECHANICS: Record<string, Record<Slot, Mechanic>> = {
  valkyrie: { q: 'DASH_STRIKE', w: 'SHIELD_SELF', e: 'BLINK', r: 'SELF_KNOCKUP' },
  ignis: { q: 'PROJECTILE', w: 'SHIELD_SELF', e: 'BLINK', r: 'TARGETED_AOE_SLOW' },
  shadow: { q: 'PROJECTILE_SLOW', w: 'BUFF_SELF', e: 'DASH', r: 'BLINK_STRIKE' },
  titan: { q: 'SELF_AOE_SLOW', w: 'SHIELD_SELF', e: 'CHARGE_ROOT', r: 'SELF_AOE_STUN' },
  hawk: { q: 'PROJECTILE', w: 'BUFF_SELF', e: 'BACKDASH', r: 'TARGETED_AOE_SLOW' },
};
const TARGETS: Record<string, Record<Slot, TargetType>> = {
  valkyrie: { q: 'point', w: 'self', e: 'point', r: 'self' },
  ignis: { q: 'point', w: 'self', e: 'point', r: 'point' },
  shadow: { q: 'point', w: 'self', e: 'point', r: 'point' },
  titan: { q: 'self', w: 'self', e: 'point', r: 'self' },
  hawk: { q: 'point', w: 'self', e: 'point', r: 'point' },
};
const VISUALS: Record<string, Record<Slot, VisualProfile>> = {
  valkyrie: { q: 'valk-slash', w: 'shield-ring', e: 'valk-burst', r: 'valk-rune' },
  ignis: { q: 'generic-burst', w: 'shield-ring', e: 'generic-burst', r: 'generic-burst' },
  shadow: { q: 'generic-burst', w: 'none', e: 'generic-burst', r: 'generic-burst' },
  titan: { q: 'generic-burst', w: 'shield-ring', e: 'generic-burst', r: 'generic-burst' },
  hawk: { q: 'generic-burst', w: 'none', e: 'generic-burst', r: 'generic-burst' },
};

export const HERO_IDS = ['valkyrie', 'ignis', 'shadow', 'titan', 'hawk'] as const;

export function canonicalAbility(heroId: string, slot: Slot): CanonicalAbility {
  const data: any = (getHeroAbilities(heroId) as any)[slot];
  return {
    heroId,
    abilityId: data.id,
    slot,
    displayName: data.name,
    description: data.description,
    mechanic: MECHANICS[heroId][slot],
    targetType: TARGETS[heroId][slot],
    range: data.range,
    cooldownMs: data.cooldown,
    manaCost: data.manaCost,
    baseValue: data.baseValue,
    valuePerLevel: data.valuePerLevel,
    castTimeMs: { declared: data.castTime, enforced: false },
    projectileSpeed: { declared: data.projectileSpeed ?? null, enforced: false },
    radius: { declared: data.radius ?? null, enforced: false },
    visualProfile: VISUALS[heroId][slot],
    animationProfile: 'unwired',
    contractVersion: ABILITY_CONTRACT_VERSION,
  };
}

export function allCanonicalAbilities(): CanonicalAbility[] {
  const out: CanonicalAbility[] = [];
  for (const h of HERO_IDS) for (const s of ['q', 'w', 'e', 'r'] as Slot[]) out.push(canonicalAbility(h, s));
  return out;
}

// Structural validation (presence/types/ranges). Behavior lives in the
// behavior-contract suite; numbers live in heroData. Returns error list.
export function validateAbilityDefs(): string[] {
  const errs: string[] = [];
  for (const a of allCanonicalAbilities()) {
    if (!a.abilityId || !a.displayName || !a.description) errs.push(`${a.heroId}.${a.slot}: text missing`);
    if (a.cooldownMs < 0 || a.manaCost < 0 || a.range < 0) errs.push(`${a.heroId}.${a.slot}: negative value`);
    if (a.contractVersion !== ABILITY_CONTRACT_VERSION) errs.push(`${a.heroId}.${a.slot}: contract version`);
    if (!MECHANICS[a.heroId]?.[a.slot]) errs.push(`${a.heroId}.${a.slot}: no mechanic tag`);
    if (!TARGETS[a.heroId]?.[a.slot]) errs.push(`${a.heroId}.${a.slot}: no target type`);
    if (!VISUALS[a.heroId]?.[a.slot]) errs.push(`${a.heroId}.${a.slot}: no visual profile`);
  }
  return errs;
}
