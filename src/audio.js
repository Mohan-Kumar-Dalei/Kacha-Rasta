// All sound is synthesised with WebAudio: no audio files to load.

export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.7 : 0;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    // 2 s of white noise, reused by every noisy sound
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // wind: looping noise through a band-pass whose pitch and level follow speed
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise; wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 400; this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    // city: low rumble + a slow synth pad
    const hum = ctx.createBufferSource();
    hum.buffer = this.noise; hum.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140;
    const hg = ctx.createGain(); hg.gain.value = 0.12;
    hum.connect(lp).connect(hg).connect(this.master);
    hum.start();
    this._padStep = 0;
    this._padTimer = setInterval(() => this._pad(), 4000);
    this._pad();
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.05);
  }

  _env(node, t, a, peak, d) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  _noise(t, dur, type, f0, f1, peak, q = 1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); this._env(g, t, 0.005, peak, dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  _tone(t, dur, type, f0, f1, peak) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); this._env(g, t, 0.004, peak, dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _pad() {
    if (!this.ctx) return;
    const chords = [[146.8, 220, 277.2], [130.8, 196, 261.6], [110, 164.8, 220], [123.5, 185, 246.9]];
    const ch = chords[this._padStep++ % chords.length];
    const t = this.ctx.currentTime;
    for (const f of ch) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 12;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.018, t + 1.5);
      g.gain.linearRampToValueAtTime(0.0001, t + 4.2);
      o.connect(lp).connect(g).connect(this.master);
      o.start(t); o.stop(t + 4.3);
    }
  }

  rain(amount) {
    if (!this.ctx) return;
    if (!this.rainGain) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.4;
      const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 7000;
      this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
      src.connect(f).connect(f2).connect(this.rainGain).connect(this.master);
      src.start();
    }
    this.rainGain.gain.setTargetAtTime(amount * 0.22, this.ctx.currentTime, 0.5);
  }

  thunder(delay = 1, loud = 0.6) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    const peak = 0.25 + 0.45 * loud;
    this._noise(t, 0.35, 'lowpass', 2400, 400, peak * 0.6);
    this._noise(t + 0.1, 3.2, 'lowpass', 300, 40, peak, 0.7);
    this._noise(t + 0.6, 2.4, 'lowpass', 180, 50, peak * 0.7, 0.7);
  }

  wind(speed, airborne) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const k = Math.min(1, speed / 50);
    this.windGain.gain.setTargetAtTime((airborne ? 0.05 : 0.01) + k * k * 0.5, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(300 + k * 1500, t, 0.2);
  }

  play(name, v = 0) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'attach': // web shot: a sharp fibrous flick, then the strand snapping taut
        this._noise(t, 0.05, 'highpass', 7000, 3500, 0.32, 0.7);
        this._noise(t + 0.005, 0.11, 'bandpass', 3200, 900, 0.3, 2.2);
        this._tone(t + 0.004, 0.07, 'triangle', 1500, 420, 0.07);
        this._noise(t + 0.09, 0.06, 'bandpass', 1600, 700, 0.16, 4);
        break;
      case 'release': // the line letting go with a soft swish
        this._noise(t, 0.08, 'highpass', 5000, 2500, 0.12, 0.7);
        this._noise(t + 0.02, 0.3, 'bandpass', 700, 1600, 0.12, 0.8);
        break;
      case 'jump': this._noise(t, 0.12, 'lowpass', 900, 300, 0.15); break;
      case 'step': this._noise(t, 0.05, 'lowpass', 1400, 400, 0.05); break;
      case 'land': this._tone(t, 0.18, 'sine', 140, 45, Math.min(0.5, 0.1 + v * 0.02)); this._noise(t, 0.1, 'lowpass', 700, 200, 0.12); break;
      case 'heroland': this._tone(t, 0.5, 'sine', 110, 30, 0.8); this._noise(t, 0.4, 'lowpass', 900, 120, 0.5); break;
      case 'slide': this._noise(t, 0.7, 'bandpass', 1400, 350, 0.2, 0.9); this._noise(t, 0.25, 'lowpass', 600, 200, 0.15); break;
      case 'roll': this._noise(t, 0.35, 'lowpass', 500, 150, 0.25); break;
      case 'wall': this._noise(t, 0.06, 'lowpass', 1800, 600, 0.12); break;
      case 'trick': this._noise(t, 0.5, 'bandpass', 400, 2400, 0.22, 1.5); break;
      case 'zip': this.play('attach'); this._noise(t + 0.08, 0.4, 'bandpass', 500, 2600, 0.2, 1.2); break;
      case 'webzip': this.play('attach'); this._noise(t + 0.06, 0.45, 'bandpass', 700, 3200, 0.26, 1.1); break;
      case 'shot': // a short wet "thwip"
        this._noise(t, 0.04, 'highpass', 8000, 4200, 0.26, 0.7);
        this._noise(t + 0.004, 0.07, 'bandpass', 4200, 1300, 0.26, 2.6);
        break;
      case 'splat': this._noise(t, 0.07, 'lowpass', 1500, 350, 0.2); this._tone(t, 0.06, 'sine', 260, 120, 0.08); break;
      case 'down': this._tone(t, 0.5, 'sawtooth', 520, 60, 0.12); this._noise(t, 0.25, 'bandpass', 2400, 400, 0.2, 2); break;
      case 'perfect': this._tone(t, 0.16, 'triangle', 988, 988, 0.09); this._tone(t + 0.05, 0.22, 'triangle', 1480, 1480, 0.08); break;
      case 'superjump': this._tone(t, 0.3, 'sine', 90, 220, 0.4); this._noise(t, 0.45, 'bandpass', 300, 2200, 0.28, 1); break;
      case 'miss': this._tone(t, 0.1, 'triangle', 300, 200, 0.06); break;
      case 'ring': this._tone(t, 0.25, 'sine', 880, 880, 0.18); this._tone(t + 0.08, 0.35, 'sine', 1320, 1320, 0.15); break;
      case 'combo':
        [523, 659, 784, 1047].forEach((f, i) => this._tone(t + i * 0.07, 0.25, 'triangle', f, f, 0.12));
        break;
      case 'start': [392, 523, 784].forEach((f, i) => this._tone(t + i * 0.12, 0.3, 'square', f, f, 0.06)); break;
      case 'fail': [392, 330, 262].forEach((f, i) => this._tone(t + i * 0.15, 0.35, 'square', f, f * 0.98, 0.06)); break;
      case 'win': [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(t + i * 0.09, 0.4, 'triangle', f, f, 0.14)); break;
    }
  }
}
