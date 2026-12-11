// Committed regression runner: executes every tests/*.mts sequentially with
// tsx (CWD=tests/, so relative ../ paths resolve). Live suites get an
// isolated ranked DB via RANKED_DB. Exit 0 iff all suites pass.
import { spawnSync } from 'node:child_process';
import { readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TSX = join(HERE, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');
const files = readdirSync(HERE).filter((f) => f.endsWith('.mts')).sort();
const env = {
  ...process.env,
  RANKED_DB: join(mkdtempSync(join(tmpdir(), 'aether-test-')), 'ranked.db'),
};
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [TSX, f], {
    cwd: HERE, env, encoding: 'utf8', timeout: 180000,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const ok = r.status === 0 && /ALL CHECKS PASSED/.test(out);
  console.log(`${ok ? 'SUITE-PASS' : 'SUITE-FAIL'}  ${f}`);
  if (!ok) {
    failed++;
    console.log(out.split('\n').filter((l) => /FAIL|FATAL|Error/.test(l)).slice(0, 20).join('\n'));
  }
}
console.log(failed === 0 ? `ALL ${files.length} SUITES PASSED` : `${failed}/${files.length} SUITES FAILED`);
process.exit(failed === 0 ? 0 : 1);
