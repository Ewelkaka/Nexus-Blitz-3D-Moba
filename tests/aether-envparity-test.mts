// D27.2 client parity: the web sampler (Materials.makeGridSampler, the one
// Arena.tsx uses) must reproduce the generator's analytic heights from the
// shipped public/environment/heightmap.png, scatter y values must match,
// and the Unity EditMode control values (EnvironmentDataTests.cs) must
// agree — geometry/data parity, not shader identity.
// Run: npm test (tests/run.mjs, CWD=tests).
// @ts-ignore tsx resolves .mjs siblings fine
import { decodePng8 } from '../tools/spark/validate.mjs';
// @ts-ignore tsx resolves .mjs siblings fine
import { sampleHeight as analyticHeight } from '../tools/spark/environment-gen.mjs';
import { makeGridSampler } from '../Materials';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUB = join(ROOT, 'public', 'environment');
const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

const manifest = JSON.parse(readFileSync(join(PUB, 'environment.manifest.json'), 'utf8'));
check('public manifest is aether-environment/1', manifest.format === 'aether-environment' && manifest.formatVersion === 1);
check('public manifest world 3000x2000', manifest.world.width === 3000 && manifest.world.height === 2000);

// Shipped public copies must be byte-identical to the generated bundle (hashes in manifest).
{
  let ok = true; let bad = '';
  for (const rel of ['heightmap.png', 'splat.png', 'splat-moss.png', 'scatter.json',
    'textures/layer-grass.png', 'textures/layer-dirt.png', 'textures/layer-rock.png',
    'textures/layer-sand.png', 'textures/layer-moss.png']) {
    const info = manifest.files[rel];
    if (!info) { ok = false; bad = `missing manifest entry ${rel}`; break; }
    const buf = readFileSync(join(PUB, rel));
    if (buf.length !== info.bytes || sha(buf) !== info.sha256) { ok = false; bad = `hash mismatch ${rel}`; break; }
  }
  check('public bundle hashes match manifest', ok, bad);
}

// Web sampler vs analytic generator heights at shared control points.
const hm = decodePng8(readFileSync(join(PUB, 'heightmap.png')));
const enc = manifest.heightmap.encoding;
const grid = new Float32Array(hm.width * hm.height);
for (let i = 0; i < grid.length; i++) grid[i] = hm.data[i * hm.channels] / 255;
const webSample = makeGridSampler(grid, hm.width, hm.height, enc.min, enc.max, manifest.world.width, manifest.world.height);

const CONTROL: Array<[number, number, number]> = [
  // x, z, Unity EditMode expected (EnvironmentDataTests.cs)
  [800, 400, -1.867],
  [2200, 400, -0.706],
  [1500, 700, 0.993],
  [1620, 600, -1.02],
];
for (const [x, z, expected] of CONTROL) {
  check(`parity height (${x},${z})`, Math.abs(webSample(x, z) - expected) <= 0.2 && Math.abs(webSample(x, z) - analyticHeight(x, z)) <= 0.35,
    `web=${webSample(x, z).toFixed(3)} analytic=${analyticHeight(x, z).toFixed(3)} unity=${expected}`);
}
for (const [x, z] of [[1500, 1000], [200, 1000], [2800, 1000], [900, 1000]] as const) {
  check(`parity flat lane (${x},${z})`, Math.abs(webSample(x, z)) <= 0.1, `${webSample(x, z).toFixed(3)}`);
}

// Scatter shipped to web: same items, y agrees with the sampler Unity uses.
{
  const scatter = JSON.parse(readFileSync(join(PUB, 'scatter.json'), 'utf8'));
  let worst = 0;
  for (const it of scatter.items) worst = Math.max(worst, Math.abs(webSample(it.x, it.z) - it.y));
  check('scatter items agree with height sampler', scatter.items.length === 1521 && worst <= 0.35,
    `${scatter.items.length} items, worst |dy|=${worst.toFixed(3)}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
