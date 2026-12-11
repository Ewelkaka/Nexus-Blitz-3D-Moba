import { Howl, Howler } from 'howler';
import { GenerativeMusic, AmbientBed, MusicMood } from './music';

// Central audio: sample SFX (Howler) + procedural score/ambient (Web Audio).
// Single AudioContext (Howler's), single manager instance, buses with
// persisted settings, autoplay-safe unlock on first user gesture.

// Using placeholder sound URLs from a free sound library (Mixkit/Pixabay)
// In a real production app, these would be local assets in the public folder
const SOUND_URLS = {
  attack: 'https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3', // Laser shot
  hit: 'https://assets.mixkit.co/active_storage/sfx/2570/2570-preview.mp3', // Impact
  minionSpawn: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3', // Sci-fi spawn
  abilityQ: 'https://assets.mixkit.co/active_storage/sfx/2572/2572-preview.mp3', // Energy burst
  abilityW: 'https://assets.mixkit.co/active_storage/sfx/2573/2573-preview.mp3', // Shield activate
  abilityE: 'https://assets.mixkit.co/active_storage/sfx/2574/2574-preview.mp3', // Dash/Whoosh
  abilityR: 'https://assets.mixkit.co/active_storage/sfx/2575/2575-preview.mp3', // Ultimate explosion
  death: 'https://assets.mixkit.co/active_storage/sfx/2576/2576-preview.mp3', // Retro death
  respawn: 'https://assets.mixkit.co/active_storage/sfx/2577/2577-preview.mp3', // Power up
  victory: 'https://assets.mixkit.co/active_storage/sfx/2578/2578-preview.mp3', // Win jingle
  defeat: 'https://assets.mixkit.co/active_storage/sfx/2579/2579-preview.mp3', // Lose jingle
  levelUp: 'https://assets.mixkit.co/active_storage/sfx/2580/2580-preview.mp3', // Level up
  buy: 'https://assets.mixkit.co/active_storage/sfx/2581/2581-preview.mp3', // Coin
  sell: 'https://assets.mixkit.co/active_storage/sfx/2582/2582-preview.mp3', // Coin
};

export type AudioBus = 'sfx' | 'music' | 'ambient' | 'voice';

export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
  ambient: number;
  voice: number;
  muted: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 0.8,
  music: 0.7,
  sfx: 0.8,
  ambient: 0.6,
  voice: 0.9,
  muted: false,
};

const SETTINGS_KEY = 'aether.audio.v1';

// Per-hero ability voice: same licensed samples, distinct pitch/level per
// kit so every hero reads differently without new files.
const HERO_ABILITY_VOICE: Record<string, Partial<Record<'q' | 'w' | 'e' | 'r', { rate: number; vol: number }>>> = {
  valkyrie: { q: { rate: 0.9, vol: 1 }, w: { rate: 0.85, vol: 1 }, e: { rate: 1.0, vol: 0.9 }, r: { rate: 0.8, vol: 1.1 } },
  ignis: { q: { rate: 1.1, vol: 1 }, w: { rate: 1.0, vol: 0.9 }, e: { rate: 1.2, vol: 0.9 }, r: { rate: 0.9, vol: 1.1 } },
  shadow: { q: { rate: 1.25, vol: 0.85 }, w: { rate: 1.15, vol: 0.8 }, e: { rate: 1.3, vol: 0.9 }, r: { rate: 1.0, vol: 1 } },
  titan: { q: { rate: 0.7, vol: 1.1 }, w: { rate: 0.65, vol: 1.1 }, e: { rate: 0.8, vol: 1 }, r: { rate: 0.6, vol: 1.2 } },
  hawk: { q: { rate: 1.15, vol: 0.95 }, w: { rate: 1.05, vol: 0.9 }, e: { rate: 1.2, vol: 0.85 }, r: { rate: 1.0, vol: 1 } },
};

// Pure helpers (unit-testable without audio hardware).
export function abilityVoice(heroId: string | undefined, slot: 'q' | 'w' | 'e' | 'r'): { rate: number; vol: number } {
  return (heroId && HERO_ABILITY_VOICE[heroId]?.[slot]) ?? { rate: 1, vol: 1 };
}

export function busVolume(settings: AudioSettings, bus: AudioBus, base: number): number {
  if (settings.muted) return 0;
  const v = base * settings.master * settings[bus];
  return Math.max(0, Math.min(1, v));
}

/** Distance falloff + stereo pan from a world position vs the camera center. */
export function spatialMix(
  x: number, y: number, cx: number, cy: number,
  fullRange = 400, maxRange = 1600, panRange = 800,
): { gain: number; pan: number } {
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);
  const gain = dist <= fullRange ? 1 : dist >= maxRange ? 0 : 1 - (dist - fullRange) / (maxRange - fullRange);
  const pan = Math.max(-1, Math.min(1, dx / panRange));
  return { gain, pan };
}

class SoundManager {
  private sounds: { [key: string]: Howl } = {};
  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private lastPlayAt: Map<string, number> = new Map();
  private unlocked = false;
  readonly music = new GenerativeMusic();
  readonly ambient = new AmbientBed();

  constructor() {
    this.loadSettings();
    this.init();
  }

  init() {
    if (typeof window === 'undefined') return;
    // Preload sounds
    Object.entries(SOUND_URLS).forEach(([key, url]) => {
      this.sounds[key] = new Howl({
        src: [url],
        volume: 0.5,
        preload: true,
        html5: true // Force HTML5 Audio to avoid CORS issues with some CDNs
      });
    });
    this.applyVolumes();
  }

  // ---- Autoplay unlock (call from real user gestures) ----

  unlock() {
    if (typeof window === 'undefined') return;
    this.unlocked = true;
    try {
      const ctx = Howler.ctx as AudioContext | null;
      if (ctx && ctx.state === 'suspended') void ctx.resume();
      this.music.attach(ctx);
      this.ambient.attach(ctx);
      this.applyVolumes();
    } catch {
      /* audio unavailable; game stays silent but playable */
    }
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  // ---- Settings (persisted, applied immediately) ----

  private loadSettings() {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      for (const k of ['master', 'music', 'sfx', 'ambient', 'voice'] as const) {
        if (typeof parsed[k] === 'number') {
          this.settings[k] = Math.max(0, Math.min(1, parsed[k] as number));
        }
      }
      if (typeof parsed.muted === 'boolean') this.settings.muted = parsed.muted;
    } catch {
      /* corrupted settings: keep defaults */
    }
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  setSettings(patch: Partial<AudioSettings>) {
    Object.assign(this.settings, patch);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
      }
    } catch {
      /* storage unavailable */
    }
    this.applyVolumes();
  }

  resetSettings() {
    this.settings = { ...DEFAULT_AUDIO_SETTINGS };
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(SETTINGS_KEY);
    } catch {
      /* ignore */
    }
    this.applyVolumes();
  }

  toggleMute(): boolean {
    this.setSettings({ muted: !this.settings.muted });
    return this.settings.muted;
  }

  private applyVolumes() {
    if (typeof window === 'undefined') return;
    try {
      Howler.volume(this.settings.muted ? 0 : this.settings.master);
      Howler.mute(this.settings.muted);
    } catch {
      /* ignore */
    }
    this.music.setVolume(this.settings.muted ? 0 : this.settings.music);
    this.ambient.setVolume(this.settings.muted ? 0 : this.settings.ambient * 0.8);
  }

  // ---- Sample playback ----

  play(
    sound: keyof typeof SOUND_URLS | string,
    volume: number = 0.5,
    opts?: { bus?: AudioBus; pan?: number; rate?: number },
  ) {
    if (typeof window === 'undefined') return;
    if (this.settings.muted) return;

    // Dedup: same key within 50ms is one audible event.
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const last = this.lastPlayAt.get(sound) ?? -1000;
    if (now - last < 50) return;
    this.lastPlayAt.set(sound, now);

    const s = this.sounds[sound];
    if (!s) return;
    const vol = busVolume(this.settings, opts?.bus ?? 'sfx', volume);
    if (vol <= 0) return;
    try {
      const id = s.play();
      s.volume(vol, id);
      if (opts?.pan !== undefined) s.stereo(Math.max(-1, Math.min(1, opts.pan)), id);
      if (opts?.rate !== undefined) s.rate(opts.rate, id);
    } catch {
      /* missing/blocked sample: stay silent */
    }
  }

  /** Per-hero ability voice (distinct pitch/level per kit). */
  playAbility(heroId: string | undefined, slot: 'q' | 'w' | 'e' | 'r', volume = 0.6, pan?: number) {
    const key = `ability${slot.toUpperCase()}` as keyof typeof SOUND_URLS;
    const voice = abilityVoice(heroId, slot);
    this.play(key, volume * voice.vol, { bus: 'sfx', rate: voice.rate, pan });
  }

  // ---- Procedural score ----

  playMusic(mood: MusicMood) {
    if (typeof window === 'undefined') return;
    if (!this.unlocked) return;
    this.music.attach(Howler.ctx as AudioContext | null);
    if (mood === 'none') {
      this.music.stop();
      return;
    }
    this.music.play(mood);
  }

  get musicMood(): MusicMood {
    return this.music.current;
  }

  playMotif(kind: 'victory' | 'defeat') {
    if (typeof window === 'undefined' || !this.unlocked) return;
    this.music.attach(Howler.ctx as AudioContext | null);
    this.music.motif(kind);
  }

  startAmbient() {
    if (typeof window === 'undefined' || !this.unlocked) return;
    this.ambient.attach(Howler.ctx as AudioContext | null);
    this.ambient.start();
  }

  stopAmbient() {
    this.ambient.stop();
  }

  /** Full silence for scene teardown (menu return, match end). */
  stopAll() {
    try {
      for (const s of Object.values(this.sounds)) s.stop();
    } catch {
      /* ignore */
    }
    this.music.stop(400);
    this.ambient.stop();
  }
}

export const soundManager = new SoundManager();
