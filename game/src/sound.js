// Procedural sound, no assets: brush noise while sweeping, a low rumble
// under a sliding stone, granite clack on contact, and a crowd murmur that
// swells on big moments. Starts only after a user gesture (autoplay rules),
// M mutes, and every entry point is failure-safe for headless runs.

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
      this.master.gain.value = this.muted ? 0 : 0.9;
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
      this.crowdGain.gain.value = 0.035;
    } catch {
      this.ctx = null; // silent game is fine
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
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
      gain.gain.setValueAtTime(0.5 * strength + 0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(filter).connect(gain).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.16);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(310 + strength * 120, t);
      osc.frequency.exponentialRampToValueAtTime(150, t + 0.1);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.22 * strength, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(og).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.13);
      this.crowdSwell = Math.min(1, this.crowdSwell + strength * 0.8);
    } catch { /* ignore */ }
  }

  /** Per-frame: follow the world (brush, sliding stone, queued events). */
  update(world, dt) {
    if (world.sfx.length) {
      for (const ev of world.sfx.splice(0)) {
        if (ev.type === 'clack') this.clack(ev.strength);
        else if (ev.type === 'end') this.crowdSwell = Math.min(1, this.crowdSwell + ev.strength);
        else if (ev.type === 'throw') this.crowdSwell = Math.min(1, this.crowdSwell + 0.15);
      }
    }
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const sweeping = world.brush.active;
    this.sweepGain.gain.setTargetAtTime(sweeping ? 0.16 : 0, t, 0.05);
    let slide = 0;
    if (world.moving) {
      const speed = Math.hypot(world.moving.vx || 0, world.moving.vy || 0);
      slide = Math.min(0.2, speed * 0.045);
    }
    this.slideGain.gain.setTargetAtTime(slide, t, 0.08);
    this.crowdSwell = Math.max(0, this.crowdSwell - dt * 0.35);
    this.crowdGain.gain.setTargetAtTime(0.035 + this.crowdSwell * 0.11, t, 0.25);
  }
}
