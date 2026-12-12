// Shop catalog parity: committed Unity JSON must equal game/items.ts.
// Re-export via tools/shop/export-catalog.mts after catalog edits.
// Run: npm test (tests/run.mjs, CWD=tests).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ITEMS } from '../game/items';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const path = join('..', 'Assets', 'Resources', 'Shop', 'catalog.json');
check('catalog JSON exists', existsSync(path), path);
if (existsSync(path)) {
  const catalog = JSON.parse(readFileSync(path, 'utf8'));
  check('count matches', catalog.count === ITEMS.length && catalog.items.length === ITEMS.length, `${catalog.items?.length}`);
  const byId = new Map(catalog.items.map((i: any) => [i.id, i]));
  let mismatches: string[] = [];
  for (const item of ITEMS) {
    const c = byId.get(item.id) as any;
    if (!c) { mismatches.push(`${item.id}: missing`); continue; }
    if (c.cost !== item.cost || c.name !== item.name || c.category !== item.category || c.tier !== item.tier) {
      mismatches.push(`${item.id}: fields differ`);
    }
  }
  check('all items match (id/name/cost/category/tier)', mismatches.length === 0, mismatches.slice(0, 3).join('; '));
  const dagger = byId.get('dagger') as any;
  check('dagger costs 300 (live-test anchor)', dagger?.cost === 300, `${dagger?.cost}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
