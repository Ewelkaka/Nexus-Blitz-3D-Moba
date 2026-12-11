// Control settings: single live object + localStorage persistence.
// GameScene reads `controls` directly (no per-frame JSON parsing).

export type ControlScheme = 'MOBA' | 'WASD';
export type CameraMode = 'locked' | 'semi' | 'free';

export interface ControlSettings {
  scheme: ControlScheme;
  cameraMode: CameraMode; // default mode at match start
  edgeScroll: boolean;
  edgeSpeed: number; // world units per second
  edgeMargin: number; // px from screen edge
  clickMove: boolean;
  attackMoveKey: string; // single lowercase char
  stopKey: string; // single lowercase char (MOBA scheme)
}

export const DEFAULT_CONTROLS: ControlSettings = {
  scheme: 'MOBA',
  cameraMode: 'locked',
  edgeScroll: true,
  edgeSpeed: 900,
  edgeMargin: 20,
  clickMove: true,
  attackMoveKey: 'a',
  stopKey: 's',
};

const KEY = 'aether.controls.v1';

// Reserved by other systems (abilities, items, UI).
const RESERVED = new Set(['q', 'w', 'e', 'r', 'p', 'g', 'v', 'm', 'tab', ' ', '1', '2', '3', '4', '5', '6']);

export function keyConflict(key: string, scheme: ControlScheme): string | null {
  const k = key.toLowerCase();
  if (RESERVED.has(k)) return `'${k.toUpperCase()}' is reserved by another system`;
  if (scheme === 'WASD' && ['w', 'a', 's', 'd'].includes(k)) {
    return `'${k.toUpperCase()}' steers movement in the WASD scheme`;
  }
  if (!/^[a-z]$/.test(k)) return 'Use a single letter key';
  return null;
}

function load(): ControlSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_CONTROLS };
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_CONTROLS };
    const p = JSON.parse(raw) as Partial<ControlSettings>;
    const out: ControlSettings = { ...DEFAULT_CONTROLS };
    if (p.scheme === 'MOBA' || p.scheme === 'WASD') out.scheme = p.scheme;
    if (p.cameraMode === 'locked' || p.cameraMode === 'semi' || p.cameraMode === 'free') out.cameraMode = p.cameraMode;
    if (typeof p.edgeScroll === 'boolean') out.edgeScroll = p.edgeScroll;
    if (typeof p.edgeSpeed === 'number') out.edgeSpeed = Math.max(200, Math.min(2500, p.edgeSpeed));
    if (typeof p.edgeMargin === 'number') out.edgeMargin = Math.max(4, Math.min(80, p.edgeMargin));
    if (typeof p.clickMove === 'boolean') out.clickMove = p.clickMove;
    if (typeof p.attackMoveKey === 'string' && /^[a-z]$/i.test(p.attackMoveKey)) out.attackMoveKey = p.attackMoveKey.toLowerCase();
    if (typeof p.stopKey === 'string' && /^[a-z]$/i.test(p.stopKey)) out.stopKey = p.stopKey.toLowerCase();
    return out;
  } catch {
    return { ...DEFAULT_CONTROLS };
  }
}

function save() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(controls));
  } catch {
    /* storage unavailable */
  }
}

/** Live settings object (mutated in place by the settings panel). */
export const controls: ControlSettings = load();

export function updateControls(patch: Partial<ControlSettings>) {
  Object.assign(controls, patch);
  save();
}

export function resetControls() {
  Object.assign(controls, DEFAULT_CONTROLS);
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
