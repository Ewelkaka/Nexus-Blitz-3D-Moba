import { AbilityData, AbilitySlot, AbilityType, HeroClass, Hero, HEROES } from './types';

// ---- Draft data: roles, hero meta, skins (UI reads; never duplicates) ----

export type LaneRole = 'Top' | 'Jungle' | 'Mid' | 'ADC' | 'Support';

export interface RoleInfo {
  id: LaneRole;
  icon: string; // lucide icon key used by the draft UI
  short: string;
  description: string;
}

export const ROLES: RoleInfo[] = [
  { id: 'Top', icon: 'Shield', short: 'TOP', description: 'Durable laner who holds the top side alone.' },
  { id: 'Jungle', icon: 'Ghost', short: 'JGL', description: 'Roams between lanes, secures monsters and ganks.' },
  { id: 'Mid', icon: 'Zap', short: 'MID', description: 'Burst damage core in the middle lane.' },
  { id: 'ADC', icon: 'Target', short: 'ADC', description: 'Ranged sustained damage, protected by the team.' },
  { id: 'Support', icon: 'Heart', short: 'SUP', description: 'Protects allies with shields and control.' },
];

export interface HeroMeta {
  difficulty: 1 | 2 | 3;
  lore: string;
  preferredRole: LaneRole;
}

export const HERO_META: Record<string, HeroMeta> = {
  valkyrie: {
    difficulty: 1,
    lore: 'A shield-sworn warrior of the Rift vanguard. Valkyrie leads every charge and never leaves an ally behind.',
    preferredRole: 'Top',
  },
  ignis: {
    difficulty: 2,
    lore: 'A flame weaver who bargained with the Rift itself. Her fire answers only to her — and it always answers.',
    preferredRole: 'Mid',
  },
  shadow: {
    difficulty: 3,
    lore: 'No one has seen Shadow and lived to describe them. The silent blade strikes from nowhere.',
    preferredRole: 'Jungle',
  },
  titan: {
    difficulty: 1,
    lore: 'A living fortress grown from Rift stone. Titans do not dodge — the mountain simply endures.',
    preferredRole: 'Support',
  },
  hawk: {
    difficulty: 2,
    lore: 'The swift eye of the southern wastes. Hawk sees the battle three moves before it happens.',
    preferredRole: 'ADC',
  },
};

export interface HeroSkin {
  id: string;
  name: string;
  // Runtime recolor tint (RGB multiplier); null = original colors.
  // Real visual variants without extra GLB files; modelUrl stays reserved
  // for future full-model skins.
  tint: [number, number, number] | null;
  modelUrl?: string;
  description: string;
}

const SKIN_SETS: Record<string, HeroSkin[]> = {
  valkyrie: [
    { id: 'default', name: 'Rift Vanguard', tint: null, description: 'Original armor of the vanguard.' },
    { id: 'crimson', name: 'Crimson Oath', tint: [1.12, 0.82, 0.82], description: 'Battle-worn crimson plate.' },
    { id: 'frost', name: 'Frostbound', tint: [0.82, 0.94, 1.14], description: 'Blessed by the frozen Rift.' },
  ],
  ignis: [
    { id: 'default', name: 'Flame Weaver', tint: null, description: 'Original ember robes.' },
    { id: 'inferno', name: 'Inferno', tint: [1.15, 0.85, 0.75], description: 'Burning white-hot.' },
    { id: 'abyss', name: 'Abyssal', tint: [0.75, 0.8, 1.2], description: 'Blue fire from the deep Rift.' },
  ],
  shadow: [
    { id: 'default', name: 'Silent Blade', tint: null, description: 'Original shadow garb.' },
    { id: 'bloodmoon', name: 'Blood Moon', tint: [1.15, 0.78, 0.85], description: 'Stained by the red moon.' },
    { id: 'spectre', name: 'Spectre', tint: [0.85, 0.9, 1.1], description: 'Half ghost, half rumor.' },
  ],
  titan: [
    { id: 'default', name: 'Living Fortress', tint: null, description: 'Original Rift stone.' },
    { id: 'obsidian', name: 'Obsidian', tint: [0.8, 0.8, 0.9], description: 'Volcanic glass hide.' },
    { id: 'mossy', name: 'Elder Stone', tint: [0.85, 1.05, 0.85], description: 'Ancient moss-covered rock.' },
  ],
  hawk: [
    { id: 'default', name: 'Swift Eye', tint: null, description: 'Original scout leathers.' },
    { id: 'desert', name: 'Desert Wind', tint: [1.1, 0.95, 0.78], description: 'Colors of the wastes.' },
    { id: 'storm', name: 'Stormcaller', tint: [0.8, 0.9, 1.15], description: 'Crackling with lightning.' },
  ],
};

export const heroSkins = (heroId: string): HeroSkin[] =>
  SKIN_SETS[heroId] ?? [{ id: 'default', name: 'Default', tint: null, description: 'Original look.' }];

export const heroSkinById = (heroId: string, skinId: string | undefined): HeroSkin => {
  const skins = heroSkins(heroId);
  return skins.find((s) => s.id === skinId) ?? skins[0];
};

export const heroMeta = (heroId: string): HeroMeta =>
  HERO_META[heroId] ?? { difficulty: 2, lore: '', preferredRole: 'Mid' };

export const getHeroAbilities = (heroId: string): { [key in 'q' | 'w' | 'e' | 'r']: AbilityData } => {
  switch (heroId) {
    case 'valkyrie':
      return {
        q: {
          id: 'valk_q',
          slot: AbilitySlot.Q,
          type: AbilityType.SKILLSHOT,
          castTime: 100,
          cooldown: 8000,
          manaCost: 50,
          range: 150, // D19: honest executor cap (was 300; dash identical — moveTowards 150)
          projectileSpeed: 15,
          baseValue: 100,
          valuePerLevel: 40,
          name: 'Shield Dash',
          description: 'Dash forward, dealing damage to enemies hit.',
          icon: 'Sword'
        },
        w: {
          id: 'valk_w',
          slot: AbilitySlot.W,
          type: AbilityType.SELF,
          castTime: 0,
          cooldown: 12000,
          manaCost: 60,
          range: 0,
          baseValue: 200,
          valuePerLevel: 50,
          name: 'Iron Will',
          description: 'Gain a shield for 3 seconds and briefly shrug off damage.',
          icon: 'Shield'
        },
        e: {
          id: 'valk_e',
          slot: AbilitySlot.E,
          type: AbilityType.SKILLSHOT, // D17: blink takes a point (was SELF + client carve-out)
          castTime: 200,
          cooldown: 10000,
          manaCost: 70,
          range: 250, // D18: honest executor cap (was 200; landing identical — moveTowards 250)
          radius: 200,
          baseValue: 70,
          valuePerLevel: 35,
          name: 'Rift Step',
          description: 'Blink to a nearby location.',
          icon: 'Zap'
        },
        r: {
          id: 'valk_r',
          slot: AbilitySlot.R,
          type: AbilityType.SELF, // D17: self-AoE at caster (was SKILLSHOT, forced aim click)
          castTime: 500,
          cooldown: 80000,
          manaCost: 100,
          range: 600,
          radius: 250,
          baseValue: 300,
          valuePerLevel: 150,
          name: "Valkyrie's Wrath",
          description: 'Slam the ground: damage, knockback and airborne around you.',
          icon: 'Target'
        }
      };
    // D16 DECISION LOCK (variant A): names/descriptions below describe the
    // ACTUAL executed mechanics (shield/blink/instant-AoE). Pillar/Blaze/
    // Meteor are future-feature proposals (D15 §5), not this spec.
    // Guarded by §7 of tests/aether-abilitycontract-test.mts.
    case 'ignis':
      return {
        q: {
          id: 'ignis_q',
          slot: AbilitySlot.Q,
          type: AbilityType.SKILLSHOT,
          castTime: 250,
          cooldown: 4000,
          manaCost: 40,
          range: 800,
          projectileSpeed: 20,
          baseValue: 120,
          valuePerLevel: 45,
          name: 'Fireball',
          description: 'Launch a fireball at an enemy.',
          icon: 'Flame'
        },
        w: {
          id: 'ignis_w',
          slot: AbilitySlot.W,
          type: AbilityType.SELF, // D17: self shield (was SKILLSHOT, forced aim click)
          castTime: 400,
          cooldown: 10000,
          manaCost: 80,
          range: 700,
          radius: 150,
          baseValue: 120,
          valuePerLevel: 60,
          name: 'Flame Shield',
          description: 'Surround yourself with fire, gaining a shield for 4 seconds.',
          icon: 'Flame'
        },
        e: {
          id: 'ignis_e',
          slot: AbilitySlot.E,
          type: AbilityType.SKILLSHOT, // D17: blink takes a point (was SELF + client carve-out)
          castTime: 0,
          cooldown: 15000,
          manaCost: 70,
          range: 300, // D18: honest executor cap (was 0; landing identical — moveTowards 300)
          baseValue: 150,
          valuePerLevel: 40,
          name: 'Blink',
          description: 'Teleport a short distance toward the target.',
          icon: 'Shield'
        },
        r: {
          id: 'ignis_r',
          slot: AbilitySlot.R,
          type: AbilityType.SKILLSHOT,
          castTime: 1000,
          cooldown: 100000,
          manaCost: 150,
          range: 1000,
          radius: 400,
          baseValue: 400,
          valuePerLevel: 200,
          name: 'Inferno',
          description: 'Detonate the target area, damaging and slowing enemies.',
          icon: 'Flame'
        }
      };
    case 'shadow':
      return {
        q: {
          id: 'shadow_q',
          slot: AbilitySlot.Q,
          type: AbilityType.SKILLSHOT,
          castTime: 100,
          cooldown: 6000,
          manaCost: 50,
          range: 700, // D19: honest projectile range (was 400; flight identical — internal 700)
          baseValue: 80,
          valuePerLevel: 30,
          name: 'Shuriken Throw',
          description: 'Throw a shuriken that slows the first enemy hit.',
          icon: 'Wind'
        },
        w: {
          id: 'shadow_w',
          slot: AbilitySlot.W,
          type: AbilityType.SELF,
          castTime: 0,
          cooldown: 18000,
          manaCost: 60,
          range: 0,
          baseValue: 0,
          valuePerLevel: 0,
          name: 'Shadow Focus',
          description: 'Draw on shadow to restore mana and hasten cooldowns for 2 seconds.',
          icon: 'Ghost'
        },
        e: {
          id: 'shadow_e',
          slot: AbilitySlot.E,
          type: AbilityType.SKILLSHOT,
          castTime: 100,
          cooldown: 8000,
          manaCost: 40,
          range: 200, // D19: honest executor cap (was 500; dash identical — moveTowards 200)
          projectileSpeed: 25,
          baseValue: 50,
          valuePerLevel: 25,
          name: 'Shadow Dash',
          description: 'Dash a short distance toward the target.',
          icon: 'Sword'
        },
        r: {
          id: 'shadow_r',
          slot: AbilitySlot.R,
          type: AbilityType.TARGETED,
          castTime: 200,
          cooldown: 90000,
          manaCost: 100,
          range: 400, // D19: honest executor cap (was 500; blink identical — moveTowards 400)
          baseValue: 500,
          valuePerLevel: 100,
          name: 'Assassinate',
          description: 'Blink to a target, damaging and silencing nearby enemies.',
          icon: 'Target'
        }
      };
    case 'titan':
      return {
        q: {
          id: 'titan_q',
          slot: AbilitySlot.Q,
          type: AbilityType.SELF, // D17: self-AoE at caster (was SKILLSHOT, forced aim click)
          castTime: 300,
          cooldown: 14000,
          manaCost: 70,
          range: 900,
          projectileSpeed: 18,
          baseValue: 100,
          valuePerLevel: 40,
          name: 'Ground Slam',
          description: 'Slam the ground, damaging nearby enemies.',
          icon: 'Sword'
        },
        w: {
          id: 'titan_w',
          slot: AbilitySlot.W,
          type: AbilityType.SELF,
          castTime: 200,
          cooldown: 10000,
          manaCost: 60,
          range: 300,
          radius: 300,
          baseValue: 400,
          valuePerLevel: 50,
          name: 'Iron Skin',
          description: 'Harden your skin, gaining a shield for 5 seconds and briefly shrugging off damage.',
          icon: 'Shield'
        },
        e: {
          id: 'titan_e',
          slot: AbilitySlot.E,
          type: AbilityType.SKILLSHOT, // D17: charge takes a point (was SELF + client carve-out)
          castTime: 0,
          cooldown: 16000,
          manaCost: 50,
          range: 200, // D18: honest executor cap (was 0; landing identical — moveTowards 200)
          baseValue: 50,
          valuePerLevel: 25,
          name: 'Charge',
          description: 'Charge forward, damaging and rooting nearby enemies.',
          icon: 'ArrowUp'
        },
        r: {
          id: 'titan_r',
          slot: AbilitySlot.R,
          type: AbilityType.SELF,
          castTime: 500,
          cooldown: 110000,
          manaCost: 100,
          range: 500,
          radius: 500,
          baseValue: 250,
          valuePerLevel: 100,
          name: 'Earthquake',
          description: 'Create a massive shockwave that stuns all nearby enemies.',
          icon: 'Zap'
        }
      };
    case 'hawk':
      return {
        q: {
          id: 'hawk_q',
          slot: AbilitySlot.Q,
          type: AbilityType.SKILLSHOT,
          castTime: 500,
          cooldown: 6000,
          manaCost: 50,
          range: 1000, // D19: honest projectile range (was 1200; flight identical — internal 1000)
          projectileSpeed: 30,
          baseValue: 150,
          valuePerLevel: 50,
          name: 'Longshot',
          description: 'Fire a long-range arrow at an enemy.',
          icon: 'Target'
        },
        w: {
          id: 'hawk_w',
          slot: AbilitySlot.W,
          type: AbilityType.SELF,
          castTime: 0,
          cooldown: 14000,
          manaCost: 60,
          range: 0,
          baseValue: 0.3,
          valuePerLevel: 0.1,
          name: 'Eagle Eye',
          description: 'Heighten your senses, empowering attacks for 5 seconds.',
          icon: 'Zap'
        },
        e: {
          id: 'hawk_e',
          slot: AbilitySlot.E,
          type: AbilityType.SKILLSHOT,
          castTime: 100,
          cooldown: 12000,
          manaCost: 50,
          range: 300,
          baseValue: 0,
          valuePerLevel: 0,
          name: 'Vault',
          description: 'Dash in the opposite direction of the target.',
          icon: 'ArrowUp'
        },
        r: {
          id: 'hawk_r',
          slot: AbilitySlot.R,
          type: AbilityType.SKILLSHOT,
          castTime: 400,
          cooldown: 90000,
          manaCost: 100,
          range: 800,
          projectileSpeed: 20,
          baseValue: 300,
          valuePerLevel: 25,
          name: 'Rain of Arrows',
          description: 'Rain arrows on an area, damaging and slowing enemies.',
          icon: 'Target'
        }
      };
    default:
      return getHeroAbilities('valkyrie');
  }
};
