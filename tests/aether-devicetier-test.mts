// DeviceTier (web): detection scoring, monitor hysteresis, store
// semantics, and a logic microbenchmark (real timings, no simulation).
// Run: npm test (tests/run.mjs, CWD=tests).
import { detectTier, TierMonitor, DEFAULT_MONITOR, type WebCaps } from '../game/deviceTier';
import {
  PROFILES, TIER_ORDER, setDetectedTier, applyManualTier, setQualitySelection,
  getQualityState, getEffectiveProfile, scaledPoolCap, resetQuality,
} from '../game/qualityProfiles';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

const caps = (over: Partial<WebCaps>): WebCaps => ({
  renderer: '', maxTextureSize: 0, softwareGL: false, ...over,
});

// 1. Detection: software GL always LOW.
check('swiftshader -> LOW', detectTier(caps({ renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device)', softwareGL: true })) === 'LOW');
check('llvmpipe name -> LOW', detectTier(caps({ renderer: 'llvmpipe (LLVM 15)', maxTextureSize: 16384, deviceMemory: 16, hardwareConcurrency: 16 })) === 'LOW');

// 2. Ancient hardware capped at LOW (GT 520 included).
check('GT 520 2GB -> LOW', detectTier(caps({ renderer: 'GeForce GT 520', maxTextureSize: 8192, deviceMemory: 2, hardwareConcurrency: 4 })) === 'LOW');
check('HD 5450 8GB -> LOW', detectTier(caps({ renderer: 'ATI Radeon HD 5450', maxTextureSize: 8192, deviceMemory: 8, hardwareConcurrency: 4 })) === 'LOW');

// 3. Modern hardware scales up; unknown degrades to MEDIUM.
check('RTX class -> ULTRA', detectTier(caps({ renderer: 'NVIDIA GeForce RTX 4070', maxTextureSize: 16384, deviceMemory: 16, hardwareConcurrency: 12 })) === 'ULTRA');
check('mid laptop -> HIGH', detectTier(caps({ renderer: 'Intel Iris Xe', maxTextureSize: 8192, deviceMemory: 8, hardwareConcurrency: 8 })) === 'HIGH');
check('unknown -> MEDIUM', detectTier(caps({})) === 'MEDIUM');
check('weak cores+mem -> LOW', detectTier(caps({ renderer: 'Mali-G52', maxTextureSize: 4096, deviceMemory: 2, hardwareConcurrency: 4 })) === 'LOW');

// 4. Profile table sanity (ids shared with Unity).
check('4 tiers ordered', TIER_ORDER.join(',') === 'LOW,MEDIUM,HIGH,ULTRA');
check('LOW cheapest', PROFILES.LOW.shadowMapSize === 0 && PROFILES.LOW.grass === 0 && !PROFILES.LOW.postprocessing);
check('HIGH matches shipping look', PROFILES.HIGH.shadowMapSize === 2048 && PROFILES.HIGH.grass === 700 && PROFILES.HIGH.fxDensity === 1);
check('ULTRA densest', PROFILES.ULTRA.grass > PROFILES.HIGH.grass && PROFILES.ULTRA.pixelRatioCap > PROFILES.HIGH.pixelRatioCap);
check('pool caps scale', scaledPoolCap(12) >= 1 && scaledPoolCap(12) <= 12);

// 5. Monitor: fast downgrade, slow upgrade, cooldown, ceiling.
{
  const m = new TierMonitor('HIGH', 'LOW', { ...DEFAULT_MONITOR, windowFrames: 10, cooldownMs: 1000 });
  let suggestion: string | null = null;
  for (let i = 0; i < 10; i++) suggestion = m.push(50, 5000 + i, 'HIGH'); // 20fps
  check('sustained 20fps downgrades', suggestion === 'MEDIUM', `${suggestion}`);
  // Cooldown blocks an immediate second step.
  let second: string | null = null;
  for (let i = 10; i < 20; i++) second = m.push(50, 5000 + i, 'MEDIUM');
  check('cooldown blocks cascade', second === null);
  // Good frames upgrade slowly (3 windows) and never above ceiling.
  const m2 = new TierMonitor('HIGH', 'LOW', { ...DEFAULT_MONITOR, windowFrames: 10, cooldownMs: 0 });
  let up: string | null = null;
  for (let i = 0; i < 30; i++) up = m2.push(10, 10000 + i, 'MEDIUM'); // 100fps
  check('sustained 100fps upgrades', up === 'HIGH', `${up}`);
  let over: string | null = null;
  for (let i = 0; i < 30; i++) over = m2.push(10, 20000 + i, 'HIGH');
  check('never above ceiling', over === null);
  // Mid-range resets; tab gaps ignored.
  const m3 = new TierMonitor('HIGH');
  check('tab gap ignored', m3.push(5000, 0, 'HIGH') === null);

  // Anti-flap stress: fast downgrade fires once, then cooldown holds
  // through oscillation; recovery needs 3 consecutive good windows.
  const m4 = new TierMonitor('HIGH', 'LOW', { ...DEFAULT_MONITOR, windowFrames: 10, cooldownMs: 5000 });
  let t = 10000;
  let cur: 'MEDIUM' | 'LOW' = 'MEDIUM';
  let switches = 0;
  for (let w = 0; w < 8; w++) {
    const dt = w % 2 === 0 ? 50 : 10; // alternate 20fps / 100fps
    for (let i = 0; i < 10; i++) {
      const s = m4.push(dt, t + i * 100, cur);
      if (s !== null) { switches++; cur = s as 'MEDIUM' | 'LOW'; }
    }
    t += 1000;
  }
  check('oscillation switches at most once', switches <= 1, `${switches}`);
  // From LOW: 2 good windows stay silent, the 3rd steps up.
  const m5 = new TierMonitor('HIGH', 'LOW', { ...DEFAULT_MONITOR, windowFrames: 10, cooldownMs: 0 });
  let silent: string | null = null;
  for (let i = 0; i < 20; i++) silent = m5.push(10, i, 'LOW');
  check('recovery needs 3 windows', silent === null);
  let up2: string | null = null;
  for (let i = 0; i < 10; i++) up2 = m5.push(10, 100 + i, 'LOW');
  check('3rd good window steps up', up2 === 'MEDIUM', `${up2}`);
}

// 6. Store: manual wins, AUTO follows detection, reset restores AUTO.
{
  applyManualTier('LOW');
  setDetectedTier('ULTRA');
  check('manual beats detection', getQualityState().effective === 'LOW');
  setQualitySelection('AUTO');
  setDetectedTier('ULTRA');
  check('AUTO follows detection', getQualityState().effective === 'ULTRA');
  check('profile matches effective', getEffectiveProfile().tier === 'ULTRA');
  resetQuality();
  check('reset restores AUTO', getQualityState().selection === 'AUTO');
  applyManualTier('HIGH'); // leave a sane default for other suites
}

// 7. Microbenchmark: 10k detections + 10k monitor pushes (real time).
{
  const sample = caps({ renderer: 'NVIDIA GeForce RTX 4070', maxTextureSize: 16384, deviceMemory: 16, hardwareConcurrency: 12 });
  const t0 = performance.now();
  for (let i = 0; i < 10000; i++) detectTier(sample);
  const m = new TierMonitor('ULTRA');
  for (let i = 0; i < 10000; i++) m.push(16.7, i, 'HIGH');
  const ms = performance.now() - t0;
  console.log(`BENCH  20k tier ops: ${ms.toFixed(1)}ms`);
  check('tier logic under 1s/20k ops', ms < 1000, `${ms.toFixed(1)}ms`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
