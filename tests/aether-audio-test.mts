// Headless audio probe: buses, spatial math, voices, settings, queue shape,
// music engine safety without hardware, boss-intro gating.
// Run: npx tsx C:\Users\eweli\AppData\Local\Temp\aether-audio-test.ts
// from ..
import { GameEngine } from '../game/engine';
import {
  soundManager, busVolume, spatialMix, abilityVoice, DEFAULT_AUDIO_SETTINGS,
} from '../game/SoundManager';
import { GenerativeMusic, AmbientBed } from '../game/music';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
  if (!cond) failures++;
}

// 1. Bus math
{
  const s = { ...DEFAULT_AUDIO_SETTINGS, master: 0.8, sfx: 0.5, muted: false };
  check('bus multiplies', busVolume(s, 'sfx', 0.5) === 0.2, `v=${busVolume(s, 'sfx', 0.5)}`);
  check('mute silences', busVolume({ ...s, muted: true }, 'sfx', 1) === 0);
  check('clamped to 1', busVolume({ ...DEFAULT_AUDIO_SETTINGS }, 'music', 5) === 1);
}

// 2. Spatial mix
{
  const c = spatialMix(100, 100, 100, 100);
  check('center full gain', c.gain === 1 && c.pan === 0);
  const far = spatialMix(5000, 5000, 100, 100);
  check('far silent', far.gain === 0);
  const left = spatialMix(-700, 100, 100, 100);
  const right = spatialMix(900, 100, 100, 100);
  check('pan L/R', left.pan < 0 && right.pan > 0, `${left.pan.toFixed(2)}/${right.pan.toFixed(2)}`);
  const mid = spatialMix(1000, 100, 100, 100);
  check('falloff partial', mid.gain > 0 && mid.gain < 1, `g=${mid.gain.toFixed(2)}`);
}

// 3. Ability voices differ per hero, safe fallback
{
  const v = abilityVoice('valkyrie', 'r');
  const t = abilityVoice('titan', 'r');
  const s = abilityVoice('shadow', 'q');
  check('titan lower than valk', t.rate < v.rate, `${t.rate}/${v.rate}`);
  check('shadow higher', s.rate > 1);
  check('unknown hero fallback', JSON.stringify(abilityVoice('nope', 'q')) === JSON.stringify({ rate: 1, vol: 1 }));
}

// 4. Settings apply/persist without crashing headless
{
  soundManager.setSettings({ master: 0.5, muted: true });
  const g = soundManager.getSettings();
  check('settings round-trip', g.master === 0.5 && g.muted === true);
  soundManager.resetSettings();
  const d = soundManager.getSettings();
  check('settings reset', d.master === DEFAULT_AUDIO_SETTINGS.master && d.muted === false);
  soundManager.toggleMute();
  check('mute toggles', soundManager.getSettings().muted === true);
  soundManager.toggleMute();
}

// 5. Playback safe without hardware/window
{
  soundManager.play('attack', 0.5);
  soundManager.play('nonexistent-key', 1);
  soundManager.playAbility('ignis', 'q');
  soundManager.unlock();
  soundManager.playMusic('game');
  soundManager.playMotif('victory');
  soundManager.startAmbient();
  soundManager.stopAll();
  check('headless playback silent-safe', true);
}

// 6. Music engine state machine without context
{
  const m = new GenerativeMusic();
  m.play('boss');
  check('no-ctx play stays none', m.current === 'none');
  m.stop();
  m.motif('defeat');
  const a = new AmbientBed();
  a.start();
  check('no-ctx ambient inactive', a.active === false);
  a.stop();
  check('music safe without ctx', true);
}

// 7. Server sound queue carries bus + coords + rate
{
  const engine = new GameEngine();
  engine.multiplayer = true; // + no window => server mode
  engine.init('valkyrie');
  const P = engine.entities.get('player-1')!;
  engine.soundQueue = [];
  engine.playSoundAt('death', 100, 200, 0.3);
  const q = engine.soundQueue[0] as any;
  check('queue positional entry', q && q.sound === 'death' && q.x === 100 && q.y === 200 && q.bus === 'sfx');
  engine.soundQueue = [];
  engine.playAbilityVoice(P, 'q');
  const q2 = engine.soundQueue[0] as any;
  check('queue voice entry (rate+coords)', q2 && typeof q2.rate === 'number' && typeof q2.x === 'number',
    JSON.stringify(q2));
  engine.soundQueue = [];
  engine.playSound('buy', 0.5);
  check('queue plain entry', (engine.soundQueue[0] as any).bus === 'sfx');
}

// 8. Boss intro fires once per match
{
  const engine = new GameEngine();
  engine.multiplayer = true;
  engine.init('valkyrie');
  let intros = 0;
  engine.on('boss_intro', () => intros++);
  const boss = [...engine.entities.values()].find(e => e.type === 'BOSS' as any)!;
  boss.target = 'player-1';
  (engine as any).onBossAggro(boss, Date.now());
  (engine as any).onBossAggro(boss, Date.now());
  check('boss_intro once', intros === 1, `count=${intros}`);
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
