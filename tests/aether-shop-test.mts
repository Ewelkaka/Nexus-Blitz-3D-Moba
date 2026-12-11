// Headless shop/economy probe: buy, sell, recipes, uniques, actives,
// stat wiring, single-payout gold, inventory reset.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-shop-test.ts
// from ..
import { GameEngine } from '../game/engine';
import { Team, EntityType, DamageType } from '../game/types';
import { ITEMS } from '../game/items';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const engine = new GameEngine();
engine.multiplayer = true;
engine.init('valkyrie');
const P = () => engine.entities.get('player-1')!;
// Player spawns inside the blue shop zone (200, mid).

// 1. DB sanity
check('27 items in DB', ITEMS.length === 27, `count=${ITEMS.length}`);
check('7 categories covered', new Set(ITEMS.map(i => i.category)).size === 7);
check('recipes resolve', ITEMS.every(i => (i.buildsFrom ?? []).every(c => ITEMS.some(x => x.id === c))));

// 2. Basic buy: gold deducted, stats applied
const ad0 = P().attackDamage;
const g0 = P().gold;
check('buy long_sword', engine.buyItem('long_sword') === true);
check('gold deducted 350', P().gold === g0 - 350, `gold=${P().gold}`);
check('AD +10 applied', P().attackDamage === ad0 + 10);

// 3. Insufficient gold blocked
P().gold = 10;
check('poor buy rejected', engine.buyItem('bf_sword') === false);
check('gold untouched', P().gold === 10);
check('no item added', !P().items.some(i => i.id === 'bf_sword'));
P().gold = 10000;

// 4. Sell: 70% back, stats removed
const hp0 = P().maxHealth;
engine.buyItem('ruby_crystal');
check('sell returns 70%', (() => {
  const before = P().gold;
  const idx = P().items.findIndex(i => i.id === 'ruby_crystal');
  const ok = engine.sellItem(idx);
  return ok && P().gold === before + Math.floor(400 * 0.7);
})());
check('health bonus removed', P().maxHealth === hp0);
check('sell empty slot rejected', engine.sellItem(99) === false);

// 5. Six-slot limit
engine.init('valkyrie');
P().gold = 100000;
for (const id of ['long_sword', 'ruby_crystal', 'boots', 'dagger', 'cloth_armor', 'amplifying_tome']) engine.buyItem(id);
check('6 items equipped', P().items.length === 6);
check('7th buy rejected', engine.buyItem('sapphire_crystal') === false);

// 6. Recipe: zeal from dagger + brawlers_glove, discounted combine
engine.init('valkyrie');
P().gold = 10000;
engine.buyItem('dagger');
engine.buyItem('brawlers_glove');
const beforeZeal = P().gold;
check('recipe buy ok', engine.buyItem('zeal') === true);
check('combine price = 1100-300-400', P().gold === beforeZeal - 400, `paid=${beforeZeal - P().gold}`);
check('components consumed', !P().items.some(i => i.id === 'dagger') && !P().items.some(i => i.id === 'brawlers_glove'));
check('zeal equipped + stats', P().items.some(i => i.id === 'zeal') && Math.abs((P().critChance || 0) - 0.15) < 1e-9);
// Missing components blocked
engine.init('valkyrie');
P().gold = 10000;
check('recipe w/o components rejected', engine.buyItem('infinity_edge') === false);

// 7. Uniques: item + group
engine.init('valkyrie');
P().gold = 100000;
engine.buyItem('bf_sword'); engine.buyItem('brawlers_glove');
check('IE built', engine.buyItem('infinity_edge') === true);
P().gold = 100000;
engine.buyItem('bf_sword'); engine.buyItem('brawlers_glove');
check('2nd unique IE rejected', engine.buyItem('infinity_edge') === false);
engine.init('valkyrie');
P().gold = 10000;
engine.buyItem('boots');
check('2nd boots rejected', engine.buyItem('swift_boots') === false || P().items.filter(i => i.uniqueGroup === 'BOOTS').length <= 1);
// swift_boots consumes boots -> allowed, still one BOOTS item
check('boots upgrade path', P().items.some(i => i.id === 'swift_boots') && P().items.filter(i => i.uniqueGroup === 'BOOTS').length === 1);

// 8. Shop zone rule
engine.init('valkyrie');
P().gold = 10000;
P().pos = { x: 1500, y: 1000 }; // mid map, out of zone
check('out-of-zone buy rejected', engine.buyItem('long_sword') === false);
P().pos = { x: 200, y: 1000 };
check('in-zone buy ok', engine.buyItem('long_sword') === true);

// 9. Stats in combat: AD scales basic damage, armor mitigates, AP scales AoE
engine.init('valkyrie');
P().gold = 100000;
const foe = () => engine.entities.get('enemy-champ')!;
engine.buyItem('bf_sword'); // +40 AD
const dmgDealt: number[] = [];
engine.on('damage', (d: any) => { if (d.sourceId === 'player-1') dmgDealt.push(d.amount); });
foe().health = foe().maxHealth;
foe().pos = { x: P().pos.x + 30, y: P().pos.y };
P().pos = { x: 200, y: 1000 };
engine.projectiles.push({
  id: 't-ad', pos: { ...P().pos }, angle: 0, speed: 30, damage: P().attackDamage,
  team: Team.BLUE, sourceId: 'player-1', range: 500, distanceTravelled: 0,
});
for (let i = 0; i < 10; i++) engine.update();
check('AD flows into damage', dmgDealt.length > 0 && dmgDealt[0] === P().attackDamage, `dmg=${dmgDealt[0]}, ad=${P().attackDamage}`);
// Armor mitigation: 100 armor => ~50%
foe().armor = 100;
foe().health = foe().maxHealth;
dmgDealt.length = 0;
engine.projectiles.push({
  id: 't-armor', pos: { ...P().pos }, angle: 0, speed: 30, damage: 200,
  team: Team.BLUE, sourceId: 'player-1', range: 500, distanceTravelled: 0,
});
for (let i = 0; i < 10; i++) engine.update();
check('armor halves damage', dmgDealt.length > 0 && Math.abs(dmgDealt[0] - 100) < 1e-6, `dmg=${dmgDealt[0]}`);
foe().armor = 0;
// AP scales AoE
P().abilityPower = 100;
foe().health = foe().maxHealth;
(engine as any).dealAoEDamage(P(), foe().pos, 500, 100);
check('AP scales AoE (100 + 60)', Math.abs(foe().maxHealth - foe().health - 160) < 1e-6,
  `dealt=${foe().maxHealth - foe().health}`);
P().abilityPower = 0;

// 10. Crit: 100% crit chance doubles (base x2)
engine.init('valkyrie');
P().critChance = 1;
const crits: number[] = [];
const offC = engine.on('damage', (d: any) => { if (d.sourceId === 'player-1') crits.push(d.amount); });
foe().health = foe().maxHealth;
engine.projectiles.push({
  id: 't-crit', pos: { x: foe().pos.x, y: foe().pos.y }, angle: 0, speed: 1, damage: 50,
  team: Team.BLUE, sourceId: 'player-1', range: 500, distanceTravelled: 0,
});
for (let i = 0; i < 5; i++) engine.update();
offC();
check('crit x2 applied', crits.length > 0 && crits[0] === 100, `dmg=${crits[0]}`);

// 11. Single-payout gold: champion kill pays exactly 300 (x1 mult)
engine.init('valkyrie');
(engine.economySystem as any).lastPassiveGoldTime = Date.now(); // freeze passive ticks
const k0 = P().gold, t0 = P().totalGoldEarned;
foe().health = 1;
engine.projectiles.push({
  id: 't-gold', pos: { x: foe().pos.x, y: foe().pos.y }, angle: 0, speed: 1, damage: 99999,
  team: Team.BLUE, sourceId: 'player-1', range: 500, distanceTravelled: 0,
});
for (let i = 0; i < 10; i++) engine.update();
check('champion kill pays 300 once', P().gold === k0 + 300, `+${P().gold - k0}`);
check('lifetime gold matches', P().totalGoldEarned === t0 + 300, `+${P().totalGoldEarned - t0}`);

// 12. Actives: shield + cooldown gate
engine.init('valkyrie');
P().gold = 100000;
P().items.push(ITEMS.find(i => i.id === 'guardian_angel')!);
engine.shopSystem.applyItemStats(P(), P().items[0]);
check('GA active fires', engine.useItem(0) === true);
check('shield applied', P().shield === 400 && (P().shieldEndTime || 0) > Date.now());
check('active on cooldown blocked', engine.useItem(0) === false);
// Cleanse clears stun/root
P().itemCooldowns = [];
P().items.push(ITEMS.find(i => i.id === 'quicksilver')!);
P().stunEndTime = Date.now() + 5000;
P().activeStatusEffects = [{ type: 'SLOW' as any, duration: 5, endTime: Date.now() + 5000, intensity: 0.5 }];
check('cleanse fires', engine.useItem(1) === true);
check('cc cleared', P().stunEndTime === undefined && P().activeStatusEffects.length === 0);
// Heal + haste
P().health = 100;
P().items.push(ITEMS.find(i => i.id === 'redemption')!);
check('heal fires', engine.useItem(2) === true);
check('healed 400', P().health === 500, `hp=${P().health}`);
P().items.push(ITEMS.find(i => i.id === 'shurelyas')!);
const sp0 = P().speed;
check('haste fires', engine.useItem(3) === true);
P().targetPosition = { x: P().pos.x + 500, y: P().pos.y };
const x0 = P().pos.x;
engine.moveEntity(P(), P().targetPosition);
check('haste speeds movement', P().pos.x - x0 > sp0, `moved=${(P().pos.x - x0).toFixed(1)} vs speed=${sp0}`);
// Damage active hurts enemies
const foe2 = foe();
foe2.health = foe2.maxHealth;
foe2.pos = { x: P().pos.x + 50, y: P().pos.y };
P().items.push(ITEMS.find(i => i.id === 'hextech_gunblade')!);
check('damage active fires', engine.useItem(4) === true);
check('burst dealt 250', Math.abs(foe2.maxHealth - foe2.health - 250) < 1e-6, `dealt=${foe2.maxHealth - foe2.health}`);

// 13. Shop messages emitted (HUD feed)
const msgs: any[] = [];
engine.on('message', (d: any) => msgs.push(d));
engine.init('valkyrie');
P().gold = 10000;
engine.buyItem('long_sword');
engine.sellItem(0);
check('buy+sell messages', msgs.some(m => /Purchased Long Sword/.test(m.text)) && msgs.some(m => /Sold Long Sword/.test(m.text)),
  msgs.map(m => m.text).join(' | '));

// 14. Inventory + stats reset on new match
engine.init('valkyrie');
P().gold = 100000;
engine.buyItem('bf_sword');
engine.init('valkyrie');
const fresh = P();
check('items cleared', fresh.items.length === 0);
check('bonus AD gone', fresh.attackDamage < 100); // base hero AD, no +40
check('new-match buy works', (() => { fresh.gold = 10000; return engine.buyItem('long_sword'); })());

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
