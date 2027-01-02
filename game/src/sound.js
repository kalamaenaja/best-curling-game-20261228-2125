// Procedural sound, no assets: brush noise while sweeping, a low rumble
// under a sliding stone, granite clack on contact, and a crowd murmur that
// swells on big moments. Starts only after a user gesture (autoplay rules),
// M mutes, and every entry point is failure-safe for headless runs.
// Gain budget (conservative, peak well under 1.0 at master 0.8): crowd
// murmur 0.028 base / +0.09 swell, brush 0.11, granite rumble <=0.14,
// clack burst <=0.46 decaying in 0.14 s, cues (end/unlock/swap) <=0.16,
// audit/duel/theft/adapt cues <=0.11 — named moments, never louder
// than the granite.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crowdGain = null;
    this.sweepGain = null;
    this.slideGain = null;
    this.crowdSwell = 0;
  }

  /** Call from a pointer/key handler. Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(ctx.destination);

      // One shared noise buffer for brush / slide / crowd.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02; // brown-ish
        data[i] = last * 3.2;
      }
      this.noiseBuffer = buffer;
      const loop = (type, freq, q) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        filter.Q.value = q;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(filter).connect(gain).connect(this.master);
        src.start();
        return gain;
      };
      this.crowdGain = loop('bandpass', 520, 0.55); // murmur
      this.sweepGain = loop('highpass', 2400, 0.7); // brush on ice
      this.slideGain = loop('lowpass', 190, 0.8); // granite rumble
      this.crowdGain.gain.value = 0.028;
    } catch {
      this.ctx = null; // silent game is fine
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  }

  clack(strength = 0.5) {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      // Short filtered noise burst + a granite knock tone.
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1700 + strength * 900;
      filter.Q.value = 2.2;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.38 * strength + 0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(filter).connect(gain).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.16);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(310 + strength * 120, t);
      osc.frequency.exponentialRampToValueAtTime(150, t + 0.1);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.16 * strength, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(og).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.13);
      this.crowdSwell = Math.min(1, this.crowdSwell + strength * 0.8);
    } catch { /* ignore */ }
  }

  /** Short cue tone: end-score chime, cup-unlock arpeggio, stone swap click. */
  tone(freq, at, dur, gainPeak, type = 'sine') {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, at);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(gainPeak, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(g).connect(this.master);
      osc.start(at);
      osc.stop(at + dur + 0.05);
    } catch { /* ignore */ }
  }

  cue(type, strength = 0.5) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (type === 'end') {
      // Two notes: rising when you scored, level when they did.
      this.tone(392, t, 0.28, 0.1);
      this.tone(strength > 0.6 ? 587 : 440, t + 0.16, 0.4, 0.12);
    } else if (type === 'unlock') {
      [523, 659, 784].forEach((f, i) => this.tone(f, t + i * 0.14, 0.45, 0.13, 'triangle'));
    } else if (type === 'swap') {
      this.tone(880, t, 0.09, 0.07, 'triangle');
      this.tone(660, t + 0.07, 0.11, 0.07, 'triangle');
    } else if (type === 'audit') {
      // The miss-audit tick: two soft notes, rising when the stone ran
      // long of its forecast, falling when it stopped short. A bigger
      // miss ticks a touch louder, never above the clack.
      const base = 520 + strength * 160;
      this.tone(base, t, 0.1, 0.05 + strength * 0.04, 'triangle');
      this.tone(this._auditLong ? base * 1.25 : base * 0.8,
        t + 0.09, 0.14, 0.05 + strength * 0.04, 'triangle');
    } else if (type === 'duel') {
      // Duel change: a low drum under a held note — the end has a name now.
      this.tone(196, t, 0.34, 0.11, 'sine');
      this.tone(294, t + 0.05, 0.3, 0.06, 'triangle');
    } else if (type === 'theft') {
      // Road theft: a quick rising steal, brighter when it is done to you.
      this.tone(659, t, 0.1, 0.06 + strength * 0.03, 'triangle');
      this.tone(988, t + 0.08, 0.16, 0.06 + strength * 0.03, 'triangle');
      this.crowdSwell = Math.min(1, this.crowdSwell + 0.35);
    } else if (type === 'adapt') {
      // Adaptation callout: one short horn-like blip under the banner.
      this.tone(440, t, 0.16, 0.07, 'sawtooth');
      this.tone(440, t, 0.16, 0.04, 'triangle');
    }
  }

  /** Per-frame: follow the world (brush, sliding stone, queued events). */
  update(world, dt) {
    if (world.sfx.length) {
      for (const ev of world.sfx.splice(0)) {
        if (ev.type === 'clack') this.clack(ev.strength);
        else if (ev.type === 'end') {
          this.crowdSwell = Math.min(1, this.crowdSwell + ev.strength);
          this.cue('end', ev.strength);
        } else if (ev.type === 'unlock' || ev.type === 'swap'
          || ev.type === 'duel' || ev.type === 'theft' || ev.type === 'adapt') {
          this.cue(ev.type, ev.strength);
        } else if (ev.type === 'audit') {
          this._auditLong = !!ev.long;
          this.cue('audit', ev.strength);
        }
        else if (ev.type === 'throw') this.crowdSwell = Math.min(1, this.crowdSwell + 0.15);
        else if (ev.type === 'crowd') this.crowdSwell = Math.min(1, this.crowdSwell + ev.strength * 0.9);
      }
    }
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const sweeping = world.brush.active;
    this.sweepGain.gain.setTargetAtTime(sweeping ? 0.11 : 0, t, 0.05);
    let slide = 0;
    if (world.moving) {
      const speed = Math.hypot(world.moving.vx || 0, world.moving.vy || 0);
      slide = Math.min(0.14, speed * 0.035);
    }
    this.slideGain.gain.setTargetAtTime(slide, t, 0.08);
    this.crowdSwell = Math.max(0, this.crowdSwell - dt * 0.35);
    this.crowdGain.gain.setTargetAtTime(0.028 + this.crowdSwell * 0.09, t, 0.25);
  }
}
