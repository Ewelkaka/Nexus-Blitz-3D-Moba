import { Entity, Team, Item, GAME_CONFIG } from '../types';
import { ITEMS, itemById } from '../items';

export interface PurchaseCheck {
  ok: boolean;
  reason?: string;
  price?: number; // gold actually charged (components discounted)
  missing?: string[]; // missing component ids for recipe items
}

export class ShopSystem {
  static readonly MAX_SLOTS = 6;
  static readonly SELL_RATE = 0.7;
  private readonly SHOP_ZONE_RADIUS = 500;
  private readonly SHOP_POSITIONS: { [key in Team]: { x: number, y: number } } = {
    [Team.BLUE]: { x: 200, y: GAME_CONFIG.MAP_HEIGHT / 2 },
    [Team.RED]: { x: GAME_CONFIG.MAP_WIDTH - 200, y: GAME_CONFIG.MAP_HEIGHT / 2 },
    [Team.NEUTRAL]: { x: 0, y: 0 } // No shop for neutral
  };

  constructor() {}

  isPlayerInShopZone(player: Entity): boolean {
    const shopPos = this.SHOP_POSITIONS[player.team];
    if (!shopPos) return false;

    const dx = player.pos.x - shopPos.x;
    const dy = player.pos.y - shopPos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    return dist <= this.SHOP_ZONE_RADIUS;
  }

  // Owned component instances matched 1:1 against the recipe (one inventory
  // slot per entry, so a component can never fund two recipes at once).
  private matchComponents(player: Entity, item: Item): { indexes: number[]; missing: string[] } {
    const indexes: number[] = [];
    const missing: string[] = [];
    const used = new Set<number>();
    for (const compId of item.buildsFrom ?? []) {
      const idx = player.items.findIndex((it, i) => it.id === compId && !used.has(i));
      if (idx >= 0) {
        used.add(idx);
        indexes.push(idx);
      } else {
        missing.push(compId);
      }
    }
    return { indexes, missing };
  }

  // Gold charged = full price minus owned components' value.
  priceFor(player: Entity, item: Item): number {
    const { indexes } = this.matchComponents(player, item);
    const ownedValue = indexes.reduce((s, i) => s + (itemById(player.items[i].id)?.cost ?? 0), 0);
    return Math.max(0, item.cost - ownedValue);
  }

  canBuy(player: Entity, itemId: string): PurchaseCheck {
    if (player.isDead) return { ok: false, reason: 'You are dead' };
    if (!this.isPlayerInShopZone(player)) return { ok: false, reason: 'Return to base to shop' };

    const item = ITEMS.find(i => i.id === itemId);
    if (!item) return { ok: false, reason: 'Unknown item' };

    if (item.unique && player.items.some(i => i.id === item.id)) {
      return { ok: false, reason: `${item.name} is unique (already owned)` };
    }

    const { indexes, missing } = this.matchComponents(player, item);
    if (missing.length > 0) {
      const names = missing.map(id => itemById(id)?.name ?? id);
      return { ok: false, reason: `Missing: ${names.join(', ')}`, missing };
    }

    // Group conflicts ignore consumed components (boots -> swift boots works).
    if (item.uniqueGroup && player.items.some((i, idx) => i.uniqueGroup === item.uniqueGroup && !indexes.includes(idx))) {
      return { ok: false, reason: `Only one ${item.uniqueGroup.toLowerCase()} item at a time` };
    }

    const price = this.priceFor(player, item);
    if (player.gold < price) {
      return { ok: false, reason: `Need ${price}g (have ${Math.floor(player.gold)}g)`, price };
    }

    // Result takes one slot; consumed components free theirs.
    if (player.items.length - indexes.length + 1 > ShopSystem.MAX_SLOTS) {
      return { ok: false, reason: 'Inventory full' };
    }

    return { ok: true, price };
  }

  buyItem(player: Entity, itemId: string): boolean {
    const check = this.canBuy(player, itemId);
    if (!check.ok) return false;

    const item = ITEMS.find(i => i.id === itemId)!;
    const { indexes } = this.matchComponents(player, item);

    player.gold -= check.price ?? item.cost;

    // Consume components (highest slot first so indexes stay valid).
    for (const idx of [...indexes].sort((a, b) => b - a)) {
      const comp = player.items[idx];
      this.removeItemStats(player, comp);
      player.items.splice(idx, 1);
      if (player.itemCooldowns) player.itemCooldowns.splice(idx, 1);
    }

    player.items.push(item);
    this.applyItemStats(player, item);

    return true;
  }

  canSell(player: Entity, itemIndex: number): PurchaseCheck {
    if (player.isDead) return { ok: false, reason: 'You are dead' };
    if (!this.isPlayerInShopZone(player)) return { ok: false, reason: 'Return to base to shop' };
    if (itemIndex < 0 || itemIndex >= player.items.length) return { ok: false, reason: 'Empty slot' };
    const item = player.items[itemIndex];
    if (!item) return { ok: false, reason: 'Empty slot' };
    return { ok: true, price: this.sellValue(item) };
  }

  sellValue(item: Item): number {
    return Math.floor(item.cost * ShopSystem.SELL_RATE);
  }

  sellItem(player: Entity, itemIndex: number): boolean {
    const check = this.canSell(player, itemIndex);
    if (!check.ok) return false;

    const item = player.items[itemIndex];
    player.gold += check.price ?? 0;

    // Remove stats
    this.removeItemStats(player, item);

    player.items.splice(itemIndex, 1);
    if (player.itemCooldowns) player.itemCooldowns.splice(itemIndex, 1);

    return true;
  }

  applyItemStats(player: Entity, item: Item) {
    const s = item.stats;
    if (s.damage) player.attackDamage += s.damage;
    if (s.health) {
      player.maxHealth += s.health;
      player.health += s.health;
    }
    if (s.maxMana) {
      player.maxMana = (player.maxMana || 0) + s.maxMana;
      player.mana = (player.mana || 0) + s.maxMana;
    }
    if (s.moveSpeed) player.speed += s.moveSpeed;
    if (s.attackSpeed) player.attackSpeed += s.attackSpeed;
    if (s.abilityPower) player.abilityPower = (player.abilityPower || 0) + s.abilityPower;
    if (s.armor) player.armor = (player.armor || 0) + s.armor;
    if (s.magicResistance) player.magicResistance = (player.magicResistance || 0) + s.magicResistance;
    if (s.critChance) player.critChance = Math.min(1, (player.critChance || 0) + s.critChance);
    if (s.critDamage) player.critDamage = (player.critDamage || 0) + s.critDamage;
    if (s.healthRegen) player.healthRegen = (player.healthRegen || 0) + s.healthRegen;
    if (s.manaRegen) player.manaRegen = (player.manaRegen || 0) + s.manaRegen;
    if (s.cooldownReduction) player.cooldownReduction = (player.cooldownReduction || 0) + s.cooldownReduction;
    // Cap CDR at 40%
    if (player.cooldownReduction && player.cooldownReduction > 0.4) player.cooldownReduction = 0.4;
  }

  removeItemStats(player: Entity, item: Item) {
    const s = item.stats;
    if (s.damage) player.attackDamage -= s.damage;
    if (s.health) {
      player.maxHealth -= s.health;
      if (player.health > player.maxHealth) player.health = player.maxHealth;
    }
    if (s.maxMana) {
      player.maxMana = Math.max(0, (player.maxMana || 0) - s.maxMana);
      if ((player.mana || 0) > (player.maxMana || 0)) player.mana = player.maxMana;
    }
    if (s.moveSpeed) player.speed -= s.moveSpeed;
    if (s.attackSpeed) player.attackSpeed -= s.attackSpeed;
    if (s.abilityPower) player.abilityPower = Math.max(0, (player.abilityPower || 0) - s.abilityPower);
    if (s.armor) player.armor = Math.max(0, (player.armor || 0) - s.armor);
    if (s.magicResistance) player.magicResistance = Math.max(0, (player.magicResistance || 0) - s.magicResistance);
    if (s.critChance) player.critChance = Math.max(0, (player.critChance || 0) - s.critChance);
    if (s.critDamage) player.critDamage = Math.max(0, (player.critDamage || 0) - s.critDamage);
    if (s.healthRegen) player.healthRegen = Math.max(0, (player.healthRegen || 0) - s.healthRegen);
    if (s.manaRegen) player.manaRegen = Math.max(0, (player.manaRegen || 0) - s.manaRegen);
    if (s.cooldownReduction) player.cooldownReduction = (player.cooldownReduction || 0) - s.cooldownReduction;
    if (player.cooldownReduction && player.cooldownReduction < 0) player.cooldownReduction = 0;
  }
}
