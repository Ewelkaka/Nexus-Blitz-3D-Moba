import { HEROES } from './types';
import { LaneRole, heroMeta, heroSkinById } from './heroData';
import { normalizeRace } from './sparkAssets';

// Pure draft state machine for Champion Select (no React, fully testable).
// One lock never freezes the draft: every transition returns a new state,
// locks form an explicit set (duplicates enforced by config), and undo pops
// the most recent lock while the draft is still open.

export type DraftOwner = 'player' | 'ai';
export type DraftTeam = 'BLUE' | 'RED';

export interface DraftSlot {
  owner: DraftOwner;
  team: DraftTeam;
  label: string;
}

export interface DraftConfig {
  slots: DraftSlot[];
  /** When false, a locked hero cannot be picked again. */
  allowMirror: boolean;
}

export interface PendingPick {
  heroId: string;
  role: LaneRole;
  skinId: string;
  /** D28.2 pilot: visual race variant only; never gameplay. Default 'human'. */
  raceId: string;
}

export interface LockedPick extends PendingPick {
  slotIndex: number;
  owner: DraftOwner;
  team: DraftTeam;
  label: string;
}

export interface DraftState {
  config: DraftConfig;
  locks: LockedPick[];
  pending: PendingPick;
}

export const PRACTICE_DRAFT: DraftConfig = {
  allowMirror: false,
  slots: [
    { owner: 'player', team: 'BLUE', label: 'YOU' },
    { owner: 'ai', team: 'RED', label: 'ENEMY AI' },
  ],
};

export function defaultPending(heroId?: string): PendingPick {
  const id = heroId && HEROES.some((h) => h.id === heroId) ? heroId : HEROES[0].id;
  return { heroId: id, role: heroMeta(id).preferredRole, skinId: 'default', raceId: 'human' };
}

export function createDraft(config: DraftConfig): DraftState {
  return { config, locks: [], pending: defaultPending() };
}

/** Index of the slot being drafted, or -1 when the draft is complete. */
export function currentSlotIndex(state: DraftState): number {
  return state.locks.length < state.config.slots.length ? state.locks.length : -1;
}

export function isComplete(state: DraftState): boolean {
  return state.locks.length >= state.config.slots.length;
}

export function lockedHeroIds(state: DraftState): Set<string> {
  return new Set(state.locks.map((l) => l.heroId));
}

export function isHeroAvailable(state: DraftState, heroId: string): boolean {
  if (!HEROES.some((h) => h.id === heroId)) return false;
  if (state.config.allowMirror) return true;
  return !lockedHeroIds(state).has(heroId);
}

export function availableHeroes(state: DraftState): string[] {
  return HEROES.map((h) => h.id).filter((id) => isHeroAvailable(state, id));
}

// ---- Pending-pick edits (never touch locks or turn order) ----

export function setPendingHero(state: DraftState, heroId: string): DraftState {
  if (isComplete(state) || !isHeroAvailable(state, heroId)) return state;
  return {
    ...state,
    pending: { heroId, role: heroMeta(heroId).preferredRole, skinId: 'default', raceId: 'human' },
  };
}

export function setPendingRole(state: DraftState, role: LaneRole): DraftState {
  if (isComplete(state)) return state;
  return { ...state, pending: { ...state.pending, role } };
}

export function setPendingSkin(state: DraftState, skinId: string): DraftState {
  if (isComplete(state)) return state;
  const skin = heroSkinById(state.pending.heroId, skinId);
  return { ...state, pending: { ...state.pending, skinId: skin.id } };
}

/** D28.2: visual race variant only (appearance); normalized, no gameplay effect. */
export function setPendingRace(state: DraftState, raceId: string): DraftState {
  if (isComplete(state)) return state;
  return { ...state, pending: { ...state.pending, raceId: normalizeRace(raceId) } };
}

export function randomPendingHero(
  state: DraftState,
  rng: () => number = Math.random,
): DraftState {
  if (isComplete(state)) return state;
  const pool = availableHeroes(state).filter((id) => id !== state.pending.heroId);
  const source = pool.length > 0 ? pool : availableHeroes(state);
  if (source.length === 0) return state;
  const heroId = source[Math.floor(rng() * source.length)];
  return setPendingHero(state, heroId);
}

// ---- Lock / undo / AI ----

export function canLock(state: DraftState): boolean {
  if (isComplete(state)) return false;
  const slot = state.config.slots[currentSlotIndex(state)];
  if (!slot || slot.owner !== 'player') return false;
  return isHeroAvailable(state, state.pending.heroId);
}

/** Locks the pending pick into the current slot and advances the turn. */
export function lockPending(state: DraftState): DraftState {
  if (!canLock(state)) return state;
  const idx = currentSlotIndex(state);
  const slot = state.config.slots[idx];
  const lock: LockedPick = {
    ...state.pending,
    slotIndex: idx,
    owner: slot.owner,
    team: slot.team,
    label: slot.label,
  };
  const next: DraftState = { ...state, locks: [...state.locks, lock] };
  // Fresh pending selection for a possible next player turn.
  const avail = availableHeroes(next);
  next.pending = defaultPending(avail[0]);
  return next;
}

/** AI instantly drafts the current slot (used when the turn belongs to AI). */
export function autoPick(
  state: DraftState,
  rng: () => number = Math.random,
): DraftState {
  if (isComplete(state)) return state;
  const idx = currentSlotIndex(state);
  const slot = state.config.slots[idx];
  if (!slot || slot.owner !== 'ai') return state;
  const avail = availableHeroes(state);
  if (avail.length === 0) return state;
  const heroId = avail[Math.floor(rng() * avail.length)];
  const lock: LockedPick = {
    heroId,
    role: heroMeta(heroId).preferredRole,
    skinId: 'default',
    raceId: 'human',
    slotIndex: idx,
    owner: 'ai',
    team: slot.team,
    label: slot.label,
  };
  const next: DraftState = { ...state, locks: [...state.locks, lock] };
  const rest = availableHeroes(next);
  next.pending = defaultPending(rest[0]);
  return next;
}

export function canUndo(state: DraftState): boolean {
  return !isComplete(state) && state.locks.length > 0;
}

/** Pops the most recent lock and returns the turn to its owner. */
export function undoLastLock(state: DraftState): DraftState {
  if (!canUndo(state)) return state;
  const locks = state.locks.slice(0, -1);
  const next: DraftState = { ...state, locks };
  const avail = availableHeroes(next);
  next.pending = defaultPending(avail[0]);
  return next;
}

// ---- Result mapping (practice flow) ----

export interface DraftResult {
  heroId: string;
  role: LaneRole;
  skinId: string;
  raceId: string;
  enemyHeroId: string;
}

export function toPracticeResult(state: DraftState): DraftResult | null {
  if (!isComplete(state)) return null;
  const mine = state.locks.find((l) => l.owner === 'player');
  const foe = state.locks.find((l) => l.owner === 'ai');
  if (!mine || !foe) return null;
  return { heroId: mine.heroId, role: mine.role, skinId: mine.skinId, raceId: mine.raceId || 'human', enemyHeroId: foe.heroId };
}
