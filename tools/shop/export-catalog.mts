// Shop catalog export (tsx): dumps game/items.ts ITEMS to the Unity
// Resources JSON the C# shop reads. Single source of truth stays in
// TS; re-run after catalog edits. Parity guarded by tests/.
// Usage: node node_modules/tsx/dist/cli.mjs tools/shop/export-catalog.mts
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ITEMS } from '../../game/items';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', 'Assets', 'Resources', 'Shop', 'catalog.json');
mkdirSync(dirname(OUT), { recursive: true });
const catalog = {
  version: 1,
  count: ITEMS.length,
  generatedAt: new Date().toISOString(),
  items: ITEMS.map((i) => ({
    id: i.id,
    name: i.name,
    description: i.description,
    icon: i.icon,
    cost: i.cost,
    category: i.category,
    tier: i.tier,
    stats: i.stats,
    buildsFrom: i.buildsFrom ?? [],
    unique: !!i.unique,
    active: i.active ?? null,
  })),
};
writeFileSync(OUT, `${JSON.stringify(catalog, null, 1)}\n`);
console.log(`CATALOG ${ITEMS.length} items -> ${OUT}`);
