import { Entity, EntityType, Team, HEROES } from '../types';
import { PROGRESSION, growthFor } from '../progression';

export class EconomySystem {
  private lastPassiveGoldTime: number = 0;
  private readonly PASSIVE_GOLD_INTERVAL = 5000; // 5 seconds
  private readonly PASSIVE_GOLD_AMOUNT = 3;

  // Fired once per level gained (engine wires messages, VFX and sound).
  onLevelUp: ((entity: Entity) => void) | null = null;

  constructor() {}

  update(entities: Map<string, Entity>, now: number) {
    // Passive Gold
    if (now - this.lastPassiveGoldTime >= this.PASSIVE_GOLD_INTERVAL) {
      this.lastPassiveGoldTime = now;
      for (const entity of entities.values()) {
        if (entity.type === EntityType.CHAMPION) {
          entity.gold += this.PASSIVE_GOLD_AMOUNT;
        }
      }
    }
  }

  // Single gateway for earned gold: spendable gold AND lifetime stats
  // move together, so no kill can ever pay out twice.
  grantGold(entity: Entity, amount: number) {
    entity.gold += amount;
    entity.totalGoldEarned += amount;
  }

  grantXP(entity: Entity, amount: number) {
    if (entity.level >= PROGRESSION.MAX_LEVEL || amount <= 0) return;

    entity.xp += amount;

    // Check for level up
    let xpNeeded = this.getXPForNextLevel(entity.level);
    while (entity.xp >= xpNeeded && entity.level < PROGRESSION.MAX_LEVEL) {
      entity.xp -= xpNeeded;
      this.levelUp(entity);
      xpNeeded = this.getXPForNextLevel(entity.level);
    }
  }

  getXPForNextLevel(level: number): number {
    return PROGRESSION.xpForNextLevel(level);
  }

  levelUp(entity: Entity) {
    entity.level++;
    entity.skillPoints++;

    // Per-class stat growth (stacks with item bonuses; never double-counts
    // since each level-up runs exactly once per threshold crossing).
    const hero = HEROES.find(h => h.id === entity.heroId);
    const g = growthFor(hero?.class);

    entity.maxHealth += g.hp;
    entity.health = Math.min(entity.maxHealth, entity.health + g.hp);

    if (entity.maxMana !== undefined) {
      entity.maxMana += g.mana;
      if (entity.mana !== undefined) entity.mana = Math.min(entity.maxMana, entity.mana + g.mana);
    }

    entity.attackDamage += g.ad;
    entity.attackSpeed += g.as;
    entity.armor = (entity.armor || 0) + g.armor;
    entity.magicResistance = (entity.magicResistance || 0) + g.mr;
    if (g.ap > 0) entity.abilityPower = (entity.abilityPower || 0) + g.ap;

    this.onLevelUp?.(entity);
  }
}
