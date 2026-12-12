// Licensed-art presence check (Stage D9). RFA sources must never be tracked
// in the public tree; developers install them from the private source.
//   node tools/licensed-assets-check.mjs               -> report, exit 0
//   node tools/licensed-assets-check.mjs --ci-public   -> exit 1 if TRACKED
//   node tools/licensed-assets-check.mjs --ci-private  -> exit 1 if MISSING
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const ROOTS = [
  'Assets/Resources/Heroes/Valkyrie',
  'Assets/Resources/Heroes/Valkyrie.meta',
  'Assets/RFA.meta',
  'public/assets/spark/imported/valkyrie-v2.glb',
];
// On-disk presence uses sentinel FILES (an empty dir must not count).
const SENTINELS = [
  'Assets/Resources/Heroes/Valkyrie/RFA_Model.fbx',
  'public/assets/spark/imported/valkyrie-v2.glb',
];

const mode = process.argv.includes('--ci-public')
  ? 'public'
  : process.argv.includes('--ci-private')
    ? 'private'
    : 'report';

const tracked = (() => {
  try {
    const out = execSync('git ls-files ' + ROOTS.map((r) => `"${r}"`).join(' '), { encoding: 'utf8' });
    return out.split('\n').map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
})();

const onDisk = SENTINELS.filter((r) => existsSync(r));

if (mode === 'report') {
  console.log(`licensed-art: tracked=${tracked.length} on-disk=${onDisk.length}/${SENTINELS.length}`);
  if (tracked.length > 0) {
    console.log('TRACKED LICENSED PATHS (public-history violation if pushed):');
    tracked.slice(0, 8).forEach((t) => console.log(`  ${t}`));
    if (tracked.length > 8) console.log(`  ... +${tracked.length - 8} more`);
  }
  if (onDisk.length < SENTINELS.length) {
    console.log('MISSING on disk (game uses fallbacks; see docs/PRIVATE_ART_SETUP.md):');
    SENTINELS.filter((r) => !existsSync(r)).forEach((r) => console.log(`  ${r}`));
  }
  process.exit(0);
}

if (mode === 'public') {
  if (tracked.length > 0) {
    console.log(`LICENSE-HYGIENE FAIL: ${tracked.length} licensed files tracked.`);
    process.exit(1);
  }
  console.log('LICENSE-HYGIENE OK: no licensed files tracked.');
  process.exit(0);
}

// private
if (onDisk.length < SENTINELS.length) {
  console.log(`LICENSED-ART FAIL: missing ${SENTINELS.length - onDisk.length} sentinels. Run the private install first.`);
  process.exit(1);
}
console.log(`LICENSED-ART OK: all ${SENTINELS.length} sentinels present.`);
process.exit(0);
