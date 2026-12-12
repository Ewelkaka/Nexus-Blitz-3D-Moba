// Web device capabilities → quality tier (pure, tested). No single
// signal decides: renderer blacklist, texture limits, memory, cores
// and viewport combine into a score. Unknown hardware degrades to
// MEDIUM (one step below the current shipping look, never a crash).

import type { QualityTier } from './qualityProfiles';
import { TIER_ORDER } from './qualityProfiles';

export interface WebCaps {
  /** WEBGL_debug_renderer_info string, or '' when unavailable. */
  renderer: string;
  maxTextureSize: number;
  /** navigator.deviceMemory (GB), when exposed. */
  deviceMemory?: number;
  /** navigator.hardwareConcurrency, when exposed. */
  hardwareConcurrency?: number;
  /** CSS viewport width (4K screens cost fill-rate). */
  viewportWidth?: number;
  /** Detected software rasterizer (SwiftShader/llvmpipe/...). */
  softwareGL: boolean;
}

const SOFTWARE_PATTERNS = [
  'swiftshader', 'llvmpipe', 'softpipe', 'basic render driver',
  'software', 'angle (google, vulkan',
];

const ANCIENT_PATTERNS = [
  'gt 5', 'gtx 5', 'gt 4', 'gtx 4', 'geforce 8', 'geforce 9',
  'radeon hd 4', 'radeon hd 5', 'radeon hd 6',
  'intel(r) hd graphics 2000', 'intel(r) hd graphics 3000',
  'intel gma', 'mali-4', 'adreno 2', 'adreno 3',
];

// Integrated GPUs share RAM/bandwidth: never above HIGH.
const INTEGRATED_PATTERNS = [
  'intel iris', 'intel uhd', 'intel hd', 'vega 8', 'vega 11',
];

// Phone/tablet GPUs (thermal + bandwidth): never above MEDIUM.
const MOBILE_PATTERNS = ['mali', 'adreno', 'powervr'];

function matchesAny(haystack: string, patterns: string[]): boolean {
  const h = haystack.toLowerCase();
  return patterns.some((p) => h.includes(p));
}

export function detectTier(caps: WebCaps): QualityTier {
  if (caps.softwareGL || matchesAny(caps.renderer, SOFTWARE_PATTERNS)) return 'LOW';

  // Score from independent signals (missing data scores neutral).
  let score = 40;
  if (caps.maxTextureSize >= 16384) score += 20;
  else if (caps.maxTextureSize >= 8192) score += 10;
  else if (caps.maxTextureSize > 0 && caps.maxTextureSize < 4096) score -= 20;

  if (caps.deviceMemory !== undefined) {
    if (caps.deviceMemory >= 8) score += 15;
    else if (caps.deviceMemory >= 4) score += 5;
    else score -= 15;
  }
  if (caps.hardwareConcurrency !== undefined) {
    if (caps.hardwareConcurrency >= 8) score += 10;
    else if (caps.hardwareConcurrency >= 4) score += 0;
    else score -= 10;
  }
  if (caps.viewportWidth !== undefined && caps.viewportWidth >= 3000) score -= 5;

  // 2010-era GPUs never qualify above LOW, whatever the RAM says.
  if (matchesAny(caps.renderer, ANCIENT_PATTERNS)) score = Math.min(score, 31);
  if (matchesAny(caps.renderer, INTEGRATED_PATTERNS)) score = Math.min(score, 74);
  if (matchesAny(caps.renderer, MOBILE_PATTERNS)) score = Math.min(score, 54);

  if (score >= 75) return 'ULTRA';
  if (score >= 55) return 'HIGH';
  if (score >= 32) return 'MEDIUM';
  return 'LOW';
}

/** Collect caps from a live GL context + navigator (best effort). */
export function collectCaps(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  nav: { deviceMemory?: number; hardwareConcurrency?: number } = {},
  viewportWidth = 0
): WebCaps {
  let renderer = '';
  let softwareGL = false;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '');
      softwareGL = matchesAny(renderer, SOFTWARE_PATTERNS);
    }
  } catch { /* unavailable: renderer stays '' */ }
  let maxTextureSize = 0;
  try {
    maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  } catch { /* unavailable */ }
  return {
    renderer,
    maxTextureSize,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    viewportWidth: viewportWidth || undefined,
    softwareGL,
  };
}

// ---------------------------------------------------------------- monitor
// Hysteresis: downgrade fast (sustained <25fps), upgrade slowly
// (sustained >55fps), never above the detected ceiling, 30s cooldown
// between any two changes. Pure sample logic (tested); the React side
// feeds rAF deltas and calls setDetectedTier on suggestion.

export interface MonitorConfig {
  windowFrames: number;
  downFps: number;
  upFps: number;
  downWindows: number;
  upWindows: number;
  cooldownMs: number;
}

export const DEFAULT_MONITOR: MonitorConfig = {
  windowFrames: 240,
  downFps: 25,
  upFps: 55,
  downWindows: 1,
  upWindows: 3,
  cooldownMs: 30000,
};

export class TierMonitor {
  private acc = 0;
  private frames = 0;
  private badWindows = 0;
  private goodWindows = 0;
  private lastChange = 0;

  constructor(
    private ceiling: QualityTier,
    private floor: QualityTier = 'LOW',
    private cfg: MonitorConfig = DEFAULT_MONITOR
  ) {}

  /** Feed one frame delta (ms). Returns a suggested tier, or null. */
  push(dtMs: number, nowMs: number, current: QualityTier): QualityTier | null {
    if (!(dtMs > 0) || !(dtMs < 1000)) return null; // ignore tab-switch gaps
    this.acc += dtMs;
    this.frames++;
    if (this.frames < this.cfg.windowFrames) return null;
    const avgFps = 1000 / (this.acc / this.frames);
    this.acc = 0;
    this.frames = 0;

    const idx = TIER_ORDER.indexOf(current);
    const ceilIdx = TIER_ORDER.indexOf(this.ceiling);
    const floorIdx = TIER_ORDER.indexOf(this.floor);
    if (avgFps < this.cfg.downFps) {
      this.goodWindows = 0;
      this.badWindows++;
      if (this.badWindows >= this.cfg.downWindows && idx > floorIdx && nowMs - this.lastChange >= this.cfg.cooldownMs) {
        this.badWindows = 0;
        this.lastChange = nowMs;
        return TIER_ORDER[idx - 1];
      }
    } else if (avgFps > this.cfg.upFps) {
      this.badWindows = 0;
      this.goodWindows++;
      if (this.goodWindows >= this.cfg.upWindows && idx < ceilIdx && nowMs - this.lastChange >= this.cfg.cooldownMs) {
        this.goodWindows = 0;
        this.lastChange = nowMs;
        return TIER_ORDER[idx + 1];
      }
    } else {
      this.badWindows = 0;
      this.goodWindows = 0;
    }
    return null;
  }
}
