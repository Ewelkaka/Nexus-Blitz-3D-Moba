// Procedural music + ambient for Aether Rift (original Web Audio synthesis).
// No audio files: every note is synthesized at runtime, so the score works
// offline and carries no third-party license. Runs on Howler's shared
// AudioContext (never creates its own) and stays silent until unlock().

export type MusicMood = 'none' | 'menu' | 'select' | 'game' | 'boss';

const NOTE = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

interface MoodConfig {
  bpm: number;
  root: number; // MIDI root of the pad progression
  minor: boolean;
  bassGain: number;
  padGain: number;
  pluckProb: number; // 16th-note melody density
  hatGain: number;
  stab: boolean; // boss dissonance hit each bar
}

const MOODS: Record<Exclude<MusicMood, 'none'>, MoodConfig> = {
  menu: { bpm: 60, root: 38, minor: true, bassGain: 0.10, padGain: 0.16, pluckProb: 0.18, hatGain: 0, stab: false },
  select: { bpm: 76, root: 40, minor: true, bassGain: 0.14, padGain: 0.15, pluckProb: 0.30, hatGain: 0.05, stab: false },
  game: { bpm: 96, root: 33, minor: true, bassGain: 0.20, padGain: 0.12, pluckProb: 0.42, hatGain: 0.09, stab: false },
  boss: { bpm: 112, root: 28, minor: true, bassGain: 0.26, padGain: 0.12, pluckProb: 0.30, hatGain: 0.12, stab: true },
};

// i - VI - III - VII in semitone offsets from root.
const PROG = [0, -4, 3, -2];

export class GenerativeMusic {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private mood: MusicMood = 'none';
  private step = 0;
  private nextTime = 0;
  private volume = 1;

  get current(): MusicMood {
    return this.mood;
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
    }
  }

  /** Binds to an unlocked AudioContext; safe to call repeatedly. */
  attach(ctx: AudioContext | null | undefined): boolean {
    if (!ctx) return false;
    if (this.ctx === ctx) return true;
    this.stop();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    return true;
  }

  play(mood: Exclude<MusicMood, 'none'>) {
    if (!this.ctx || !this.master) return;
    if (this.mood === mood && this.timer) return;
    this.stopLoop();
    this.mood = mood;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    // Fade the bed in under the new pattern.
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.8);
    this.timer = setInterval(() => this.schedule(), 100);
  }

  stop(fadeMs = 800) {
    if (!this.ctx || !this.master) {
      this.stopLoop();
      this.mood = 'none';
      return;
    }
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, fadeMs / 1000 / 3);
    const m = this.mood;
    this.mood = 'none';
    this.stopLoop();
    void m;
  }

  private stopLoop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  // One-shot motifs (victory/defeat stingers).
  motif(kind: 'victory' | 'defeat') {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + 0.05;
    const notes = kind === 'victory'
      ? [69, 72, 76, 81, 84, 81, 84]
      : [64, 62, 60, 57, 55];
    const stepDur = kind === 'victory' ? 0.16 : 0.3;
    notes.forEach((n, i) => {
      this.pluck(NOTE(n), t0 + i * stepDur, kind === 'victory' ? 0.5 : 0.7, 0.22);
    });
  }

  private schedule() {
    if (!this.ctx || this.mood === 'none') return;
    const cfg = MOODS[this.mood];
    const sixteenth = 60 / cfg.bpm / 4;
    while (this.nextTime < this.ctx.currentTime + 0.25) {
      this.playStep(this.step, this.nextTime, cfg, sixteenth);
      this.nextTime += sixteenth;
      this.step++;
    }
  }

  private playStep(step: number, t: number, cfg: MoodConfig, sixteenth: number) {
    const bar = Math.floor(step / 16);
    const s16 = step % 16;
    const root = cfg.root + PROG[bar % PROG.length];
    // Pad chord at each bar start.
    if (s16 === 0) {
      const third = root + (cfg.minor ? 3 : 4);
      [root, third, root + 7, root + 12].forEach((n) => this.pad(NOTE(n), t, sixteenth * 16, cfg.padGain));
    }
    // Driving bass on 8ths.
    if (s16 % 2 === 0) {
      this.bass(NOTE(root - 12), t, sixteenth * 1.8, cfg.bassGain);
    }
    // Off-beat hats (filtered noise ticks).
    if (cfg.hatGain > 0 && s16 % 4 === 2) {
      this.hat(t, cfg.hatGain);
    }
    // Boss dissonance stab on bar starts.
    if (cfg.stab && s16 === 0) {
      this.pluck(NOTE(root + 1), t, 0.6, 0.16);
      this.pluck(NOTE(root + 6), t + 0.02, 0.6, 0.14);
    }
    // Sparse pentatonic pluck melody.
    if (Math.random() < cfg.pluckProb && s16 % 2 === 1) {
      const penta = [0, 2, 3, 7, 9, 12];
      const n = root + 24 + penta[Math.floor(Math.random() * penta.length)];
      this.pluck(NOTE(n), t, sixteenth * 3, 0.10);
    }
  }

  private pad(freq: number, t: number, dur: number, gain: number) {
    if (!this.ctx || !this.master || gain <= 0) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 750;
    [ -6, 6 ].forEach((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = cents;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
    f.connect(g);
    g.connect(this.master);
  }

  private bass(freq: number, t: number, dur: number, gain: number) {
    if (!this.ctx || !this.master || gain <= 0) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private pluck(freq: number, t: number, dur: number, gain: number) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(400, t + dur);
    o.connect(f);
    f.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private hat(t: number, gain: number) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 0.05);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 6000;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
  }
}

// Wind/water bed: looped filtered noise with a slow breathing LFO.
export class AmbientBed {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private nodes: AudioNode[] = [];
  private running = false;
  private volume = 1;

  setVolume(v: number) {
    this.volume = v;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.2);
    }
  }

  attach(ctx: AudioContext | null | undefined): boolean {
    if (!ctx) return false;
    if (this.ctx === ctx) return true;
    this.stop();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    return true;
  }

  start() {
    if (!this.ctx || !this.master || this.running) return;
    const ctx = this.ctx;
    this.running = true;
    // 4s looped noise buffer, reused by both layers.
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // pinkish
      d[i] = last * 3;
    }
    const mkLayer = (freq: number, q: number, base: number, lfoRate: number, lfoDepth: number) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = base;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = lfoRate;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = lfoDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);
      src.connect(f);
      f.connect(g);
      g.connect(this.master!);
      src.start();
      lfo.start();
      this.nodes.push(src, lfo);
    };
    mkLayer(320, 0.6, 0.05, 0.07, 0.03); // wind bed
    mkLayer(1400, 2.5, 0.015, 0.13, 0.012); // leaves/water shimmer
    this.master.gain.setTargetAtTime(this.volume, ctx.currentTime, 1.5);
  }

  stop() {
    this.running = false;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    }
    const nodes = this.nodes;
    this.nodes = [];
    setTimeout(() => {
      for (const n of nodes) {
        try {
          (n as OscillatorNode).stop?.();
        } catch {
          /* already stopped */
        }
        try {
          n.disconnect();
        } catch {
          /* already disconnected */
        }
      }
    }, 1200);
  }

  get active(): boolean {
    return this.running;
  }
}
