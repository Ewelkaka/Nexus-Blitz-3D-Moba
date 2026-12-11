import { TIERS, APEX_TIERS, DIVISION_NAMES, RANKED } from './config';

// Elo-based rating (documented variant):
//   expected = 1 / (1 + 10^((opp - you) / 400))
//   mmr += K * (score - expected)
// LP mirrors the MMR delta, clamped. Tiers below Master move only through
// LP promotion/demotion; apex tiers track MMR directly.

export function expectedScore(youMmr: number, oppMmr: number): number {
  return 1 / (1 + Math.pow(10, (oppMmr - youMmr) / 400));
}

export function kFactor(isPlacement: boolean, isApex: boolean): number {
  if (isPlacement) return RANKED.K_PLACEMENT;
  if (isApex) return RANKED.K_APEX;
  return RANKED.K_RANKED;
}

export function tierIndexForMmr(mmr: number): number {
  let idx = 0;
  for (let i = 0; i < TIERS.length; i++) {
    if (mmr >= TIERS[i].minMmr) idx = i;
  }
  return idx;
}

/** Division index (0..3, IV lowest) from MMR position inside a tier band. */
export function divisionForMmr(mmr: number, tierIdx: number): number {
  const lo = TIERS[tierIdx].minMmr;
  const hi = tierIdx + 1 < TIERS.length ? TIERS[tierIdx + 1].minMmr : lo + 400;
  const frac = Math.max(0, Math.min(0.9999, (mmr - lo) / Math.max(1, hi - lo)));
  return Math.min(3, Math.floor(frac * 4));
}

export function isApexTier(tierId: string): boolean {
  return APEX_TIERS.includes(tierId);
}

export interface RatingState {
  mmr: number;
  lp: number;
  tier: string; // tier id, '' when unplaced
  division: number; // 0..3 (IV..I), -1 for apex/unplaced
  wins: number;
  losses: number;
  placementsDone: number;
  placed: boolean;
  streak: number; // +win / -loss run
}

export function freshRating(): RatingState {
  return {
    mmr: RANKED.START_MMR,
    lp: 0,
    tier: '',
    division: -1,
    wins: 0,
    losses: 0,
    placementsDone: 0,
    placed: false,
    streak: 0,
  };
}

export interface SettleEvents {
  promoted: boolean;
  demoted: boolean;
  placedNow: boolean;
  lpDelta: number;
  mmrBefore: number;
  mmrAfter: number;
  lpBefore: number;
  lpAfter: number;
}

export function settlePlayer(prev: RatingState, oppAvgMmr: number, won: boolean): { next: RatingState; events: SettleEvents } {
  const next: RatingState = { ...prev };
  const mmrBefore = prev.mmr;
  const lpBefore = prev.lp;
  const events: SettleEvents = {
    promoted: false,
    demoted: false,
    placedNow: false,
    lpDelta: 0,
    mmrBefore,
    mmrAfter: mmrBefore,
    lpBefore,
    lpAfter: lpBefore,
  };

  const score = won ? 1 : 0;
  const k = kFactor(!prev.placed, isApexTier(prev.tier));
  const mmrAfter = mmrBefore + k * (score - expectedScore(mmrBefore, oppAvgMmr));
  next.mmr = Math.round(mmrAfter * 10) / 10;
  events.mmrAfter = next.mmr;

  if (won) {
    next.wins++;
    next.streak = prev.streak >= 0 ? prev.streak + 1 : 1;
  } else {
    next.losses++;
    next.streak = prev.streak <= 0 ? prev.streak - 1 : -1;
  }

  // Placements: MMR only, no LP movement.
  if (!prev.placed) {
    next.placementsDone = prev.placementsDone + 1;
    if (next.placementsDone >= RANKED.PLACEMENT_GAMES) {
      next.placed = true;
      const ti = tierIndexForMmr(next.mmr);
      next.tier = TIERS[ti].id;
      next.division = isApexTier(next.tier) ? -1 : divisionForMmr(next.mmr, ti);
      next.lp = RANKED.PLACEMENT_LP;
      events.placedNow = true;
    }
    events.lpAfter = next.lp;
    return { next, events };
  }

  // Apex: LP floats, tier tracks MMR.
  if (isApexTier(prev.tier)) {
    const delta = Math.max(RANKED.LP_MIN_DELTA, Math.min(RANKED.LP_MAX_DELTA, Math.round(next.mmr - mmrBefore)));
    next.lp = Math.max(0, prev.lp + delta);
    events.lpDelta = next.lp - prev.lp;
    const ti = tierIndexForMmr(next.mmr);
    next.tier = TIERS[ti].id;
    next.division = isApexTier(next.tier) ? -1 : divisionForMmr(next.mmr, ti);
    events.promoted = ti > TIERS.findIndex((t) => t.id === prev.tier);
    events.demoted = ti < TIERS.findIndex((t) => t.id === prev.tier);
    events.lpAfter = next.lp;
    return { next, events };
  }

  // Division ladder: LP gates promotion/demotion.
  const delta = Math.max(RANKED.LP_MIN_DELTA, Math.min(RANKED.LP_MAX_DELTA, Math.round(next.mmr - mmrBefore)));
  let lp = prev.lp + delta;
  let tierIdx = TIERS.findIndex((t) => t.id === prev.tier);
  if (tierIdx < 0) tierIdx = tierIndexForMmr(next.mmr);
  let div = prev.division;

  if (lp >= RANKED.LP_PROMOTE_AT) {
    events.promoted = true;
    lp -= RANKED.LP_PROMOTE_AT;
    if (div >= 3) {
      tierIdx = Math.min(tierIdx + 1, TIERS.length - 1);
      div = isApexTier(TIERS[tierIdx].id) ? -1 : 0;
    } else {
      div += 1;
    }
  } else if (lp < 0) {
    events.demoted = true;
    if (div <= 0) {
      tierIdx = Math.max(tierIdx - 1, 0);
      div = isApexTier(TIERS[tierIdx].id) ? -1 : 3;
    } else {
      div -= 1;
    }
    lp = RANKED.LP_AFTER_DEMOTE;
  }
  next.tier = TIERS[tierIdx].id;
  next.division = div;
  next.lp = lp;
  events.lpDelta = lp - prev.lp;
  events.lpAfter = lp;
  return { next, events };
}

export function rankLabel(tier: string, division: number): string {
  if (!tier) return 'Unranked';
  if (division < 0) return TIERS.find((t) => t.id === tier)?.name ?? tier;
  const name = TIERS.find((t) => t.id === tier)?.name ?? tier;
  return `${name} ${DIVISION_NAMES[division]}`;
}

export function softResetMmr(mmr: number): number {
  const v = RANKED.SOFT_RESET_ANCHOR + (mmr - RANKED.SOFT_RESET_ANCHOR) * RANKED.SOFT_RESET_KEEP;
  return Math.round(v * 10) / 10;
}
