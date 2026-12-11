// Draft machine tests: full pick/lock/undo/complete cycle (PROMPT: fix).
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-draft-fix-test.ts
// from ..
import {
  PRACTICE_DRAFT, createDraft, currentSlotIndex, isComplete, isHeroAvailable,
  availableHeroes, setPendingHero, setPendingRole, setPendingSkin,
  randomPendingHero, canLock, lockPending, autoPick, canUndo, undoLastLock,
  toPracticeResult, DraftConfig,
} from '../game/draft';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// Deterministic rng helpers
const first = () => 0;
const last = () => 0.999999;

// 1. Fresh draft: turn 0, player to move, everything available
{
  const d = createDraft(PRACTICE_DRAFT);
  check('fresh turn 0 player', currentSlotIndex(d) === 0 && d.config.slots[0].owner === 'player');
  check('not complete', !isComplete(d));
  check('all heroes available', availableHeroes(d).length === 5);
  check('can lock initially', canLock(d));
}

// 2. Hero change before lock (+role reset to preferred, skin reset)
{
  let d = createDraft(PRACTICE_DRAFT);
  d = setPendingHero(d, 'ignis');
  check('hero change pre-lock', d.pending.heroId === 'ignis' && d.pending.role === 'Mid' && d.pending.skinId === 'default');
  check('no lock created', d.locks.length === 0);
}

// 3. Role change never resets draft progress
{
  let d = createDraft(PRACTICE_DRAFT);
  d = setPendingHero(d, 'hawk');
  d = setPendingRole(d, 'Support');
  d = lockPending(d);
  const before = JSON.stringify(d.locks);
  d = setPendingRole(d, 'Jungle');
  check('role edit keeps locks', JSON.stringify(d.locks) === before && d.pending.role === 'Jungle');
}

// 4. Random respects pool (excludes current + locked)
{
  let d = createDraft(PRACTICE_DRAFT);
  d = setPendingHero(d, 'valkyrie');
  d = lockPending(d); // AI turn next, but random works on pending regardless
  // Force back to a player turn via custom config for the random check below.
  const cfg: DraftConfig = {
    allowMirror: false,
    slots: [
      { owner: 'player', team: 'BLUE', label: 'P1' },
      { owner: 'player', team: 'BLUE', label: 'P2' },
    ],
  };
  let d2 = createDraft(cfg);
  d2 = setPendingHero(d2, 'valkyrie');
  d2 = lockPending(d2);
  d2 = randomPendingHero(d2, first);
  check('random skips locked hero', d2.pending.heroId !== 'valkyrie' && isHeroAvailable(d2, d2.pending.heroId),
    `picked=${d2.pending.heroId}`);
  void d;
}

// 5. Lock advances the turn; AI auto-picks; draft completes
{
  let d = createDraft(PRACTICE_DRAFT);
  d = setPendingHero(d, 'titan');
  d = setPendingRole(d, 'Top');
  d = lockPending(d);
  check('lock recorded with role', d.locks.length === 1 && d.locks[0].heroId === 'titan' && d.locks[0].role === 'Top');
  check('turn advanced to AI', currentSlotIndex(d) === 1 && d.config.slots[1].owner === 'ai');
  check('player cannot lock AI turn', !canLock(d));
  d = autoPick(d, last);
  check('AI pick completes draft', isComplete(d) && d.locks.length === 2);
  const res = toPracticeResult(d);
  check('result maps both sides', !!res && res.heroId === 'titan' && res.role === 'Top' && !!res.enemyHeroId,
    res ? `${res.heroId}/${res.enemyHeroId}` : 'null');
}

// 6. Subsequent picks follow the order (3-slot player/ai/player)
{
  const cfg: DraftConfig = {
    allowMirror: false,
    slots: [
      { owner: 'player', team: 'BLUE', label: 'P1' },
      { owner: 'ai', team: 'RED', label: 'E1' },
      { owner: 'player', team: 'BLUE', label: 'P2' },
    ],
  };
  let d = createDraft(cfg);
  d = setPendingHero(d, 'valkyrie');
  d = lockPending(d);
  d = autoPick(d, first);
  check('second player turn opens', currentSlotIndex(d) === 2 && canLock(d));
  d = setPendingHero(d, 'hawk');
  d = lockPending(d);
  check('third lock completes', isComplete(d) && d.locks[2].heroId === 'hawk');
}

// 7. Locked heroes cannot be re-picked (mirror forbidden)
{
  let d = createDraft(PRACTICE_DRAFT);
  d = setPendingHero(d, 'shadow');
  d = lockPending(d);
  check('locked hero unavailable', !isHeroAvailable(d, 'shadow'));
  const d2 = setPendingHero(d, 'shadow');
  check('re-pick rejected (state unchanged)', d2 === d);
  d = autoPick(d, first);
  check('AI avoids locked hero', d.locks[1].heroId !== 'shadow', `ai=${d.locks[1].heroId}`);
  check('unknown hero rejected', !isHeroAvailable(d, 'nope'));
}

// 8. Mirror config allows duplicates when rules permit
{
  const cfg: DraftConfig = { ...PRACTICE_DRAFT, allowMirror: true };
  let d = createDraft(cfg);
  d = setPendingHero(d, 'shadow');
  d = lockPending(d);
  check('mirror allowed by config', isHeroAvailable(d, 'shadow'));
}

// 9. Undo pops the last lock and returns the turn
{
  let d = createDraft(PRACTICE_DRAFT);
  d = setPendingHero(d, 'titan');
  d = lockPending(d);
  check('undo available mid-draft', canUndo(d));
  d = undoLastLock(d);
  check('undo reopens player turn', d.locks.length === 0 && currentSlotIndex(d) === 0 && canLock(d));
  check('undone hero available again', isHeroAvailable(d, 'titan'));
  check('undo on empty draft refused', undoLastLock(d) === d);
  // Undo refused once complete
  let c = createDraft(PRACTICE_DRAFT);
  c = lockPending(c);
  c = autoPick(c, first);
  check('undo refused when complete', !canUndo(c) && undoLastLock(c) === c);
}

// 10. Locks/edits are inert after completion; result needs completion
{
  let d = createDraft(PRACTICE_DRAFT);
  check('no result before completion', toPracticeResult(d) === null);
  d = lockPending(d);
  d = autoPick(d, first);
  check('lock after complete refused', lockPending(d) === d && !canLock(d));
  check('edits after complete refused',
    setPendingHero(d, 'hawk') === d && setPendingRole(d, 'Jungle') === d &&
    setPendingSkin(d, 'frost') === d && randomPendingHero(d) === d);
  const fresh = createDraft(PRACTICE_DRAFT);
  check('autoPick on player turn refused', autoPick(fresh) === fresh);
}

// 11. Skin validation falls back to default, never breaks
{
  let d = createDraft(PRACTICE_DRAFT);
  d = setPendingSkin(d, 'frost');
  check('skin set', d.pending.skinId === 'frost');
  d = setPendingSkin(d, 'does-not-exist');
  check('bad skin falls back', d.pending.skinId === 'default');
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
