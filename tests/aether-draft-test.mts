// Headless draft probe: hero data integrity, skins/roles, engine propagation.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-draft-test.ts
// from C:\Users\eweli\Aether-Rift-Backups/pre-stitch
import { GameEngine } from '../game/engine';
import { HEROES, Team } from '../game/types';
import { getHeroAbilities, ROLES, heroMeta, heroSkins, heroSkinById } from '../game/heroData';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// 1. Roster integrity: 5 heroes, unique ids, abilities, meta, skins
check('5 heroes', HEROES.length === 5, HEROES.map(h => h.id).join(','));
check('unique hero ids', new Set(HEROES.map(h => h.id)).size === HEROES.length);
for (const h of HEROES) {
  const ab = getHeroAbilities(h.id);
  const ok = ab.q && ab.w && ab.e && ab.r && [ab.q, ab.w, ab.e, ab.r].every(a => a.name && a.cooldown > 0 && a.manaCost >= 0);
  check(`abilities ${h.id}`, !!ok);
  const m = heroMeta(h.id);
  check(`meta ${h.id}`, m.difficulty >= 1 && m.difficulty <= 3 && m.lore.length > 0 && ROLES.some(r => r.id === m.preferredRole));
  const skins = heroSkins(h.id);
  check(`skins ${h.id} (3, default first)`, skins.length === 3 && skins[0].id === 'default' && skins[0].tint === null,
    skins.map(s => s.id).join(','));
}
check('5 roles', ROLES.length === 5);

// 2. Skin lookup fallbacks (never undefined -> renderer never breaks)
check('unknown skin falls back to default', heroSkinById('valkyrie', 'nope').id === 'default');
check('undefined skin falls back', heroSkinById('ignis', undefined).id === 'default');
check('unknown hero gets default skin', heroSkinById('ghost', 'x').id === 'default');

// 3. Engine: pre-rolled enemy hero honored
const engine = new GameEngine();
engine.multiplayer = true;
engine.init('valkyrie', undefined, 'hawk');
check('enemy hero pre-rolled', engine.entities.get('enemy-champ')?.heroId === 'hawk',
  engine.entities.get('enemy-champ')?.heroId);
engine.init('valkyrie');
check('enemy hero random fallback', HEROES.some(h => h.id === engine.entities.get('enemy-champ')?.heroId));
engine.init('valkyrie', undefined, 'nonexistent');
check('bad enemy hero falls back', HEROES.some(h => h.id === engine.entities.get('enemy-champ')?.heroId));

// 4. MP players: skin + role propagate to entities
engine.init('', [
  { id: 'a', heroId: 'shadow', team: Team.BLUE, skinId: 'spectre', laneRole: 'Jungle' },
  { id: 'b', heroId: 'titan', team: Team.RED },
]);
check('skin propagates', engine.entities.get('a')?.skinId === 'spectre');
check('role propagates', engine.entities.get('a')?.laneRole === 'Jungle');
check('missing skin stays undefined', engine.entities.get('b')?.skinId === undefined);

// 5. Draft write path (mirrors App onSelect): skin/role set post-init
engine.init('ignis', undefined, 'titan');
const p = engine.entities.get('player-1')!;
p.skinId = 'abyss';
p.laneRole = 'Mid';
check('draft skin stored', engine.entities.get('player-1')?.skinId === 'abyss');
check('draft role stored', engine.entities.get('player-1')?.laneRole === 'Mid');
check('draft enemy stored', engine.entities.get('enemy-champ')?.heroId === 'titan');

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
