// Every sound is made here, nothing is loaded.
import { SPECS } from './specs.js';
import { LUX } from './lux.js';
const HORN = { hatch: [[440, 554]], car: [[392, 494]], suv: [[330, 415]], bike: [[620, 780]], truck: [[311, 392], [392, 494], [466, 587], [392, 494], [311, 392]], bus: [[262, 330, 392], [349, 440, 523], [262, 330, 392]] };
// Engines are recorded, in a way: each one is worked out cylinder by cylinder
// into short loops at several speeds, on and off the throttle, and the game
// fades between them. fire: crank angles of each bang (degrees of 720), pipe:
// exhaust resonances [Hz, ring, level], clat: diesel knock, intake: induction roar.
const VOICE = {
  hatch: { fire: [0, 180, 360, 540], odd: [1, 0.93, 1.05, 0.97], bank: 800, rpm: [850, 1700, 3000, 4600, 6400], pipe: [[118, 5, 1], [290, 5, 0.7], [640, 4, 0.35], [1500, 3, 0.14]], dec: 9, g: 0.62, intake: 0.35 },
  car: { fire: [0, 172, 360, 532], odd: [1, 0.8, 1.1, 0.85], rpm: [900, 1900, 3200, 4900, 6800], pipe: [[96, 5, 1], [235, 5, 0.9], [520, 5, 0.6], [1250, 3, 0.3], [2600, 2, 0.12]], dec: 7, g: 0.8, intake: 0.5, turbo: 1, crackle: 1 },
  suv: { fire: [0, 180, 360, 540], odd: [1, 0.95, 1.04, 0.98], rpm: [720, 1400, 2300, 3300, 4500], pipe: [[74, 5, 1], [180, 5, 0.75], [430, 4, 0.3]], dec: 8, g: 0.85, clat: 0.75, intake: 0.22, turbo: 0.7 },
  bike: { fire: [0], odd: [1], rpm: [1500, 2900, 4700, 6900, 9600], pipe: [[132, 4, 1], [330, 5, 0.95], [790, 4, 0.6], [1750, 3, 0.35], [3400, 2, 0.12]], dec: 6, g: 0.8, intake: 0.4, crackle: 1 },
  truck: { fire: [0, 120, 240, 360, 480, 600], odd: [1, 0.94, 1.05, 0.97, 1.03, 0.95], rpm: [560, 1000, 1500, 2100, 2700], pipe: [[52, 5, 1], [128, 5, 0.85], [310, 4, 0.4]], dec: 8, g: 1.05, clat: 1, intake: 0.25, turbo: 1 },
  bus: { fire: [0, 120, 240, 360, 480, 600], odd: [1, 0.96, 1.03, 0.98, 1.02, 0.97], rpm: [580, 1050, 1600, 2200, 2800], pipe: [[48, 5, 1], [112, 5, 0.9], [270, 4, 0.35]], dec: 9, g: 1.0, clat: 0.85, intake: 0.28, turbo: 0.8 },
};
for (const [id, like] of [['cycle', 'bike'], ['rancher', 'suv'], ['nomad', 'suv'], ['regent', 'car'], ['hyper', 'car'], ['metro', 'bus'], ['hauler', 'truck']]) { VOICE[id] = VOICE[like]; HORN[id] = HORN[like]; }
// The road cars: the firing order follows the cylinders, the pitch follows the rev limit.
const V8 = [[0, 90, 180, 270, 360, 450, 540, 630], [1, 0.74, 1.08, 0.9, 0.78, 1.06, 0.86, 0.96]], even = (n) => [Array.from({ length: n }, (_, i) => (720 / n) * i), Array.from({ length: n }, (_, i) => 1 - 0.1 * ((i * 7) % 3) / 2)], MADE = {};
for (const id of LUX) {
  if (VOICE[id]) continue; const { cyl, red, turbo, idle } = SPECS[id].engine, k = `${cyl},${red > 7600 ? 1 : 0},${turbo}`; HORN[id] = HORN.car;
  if (cyl < 5) { VOICE[id] = VOICE.car; continue; }
  const [fire, odd] = cyl === 8 && red < 7600 ? V8 : even(cyl), low = cyl === 8 && red < 7600, top = red > 7600 ? 8200 : 6400;
  VOICE[id] = MADE[k] ||= { fire, odd, rpm: [idle, 1800, 3200, 5000, top], pipe: low ? [[62, 5, 1], [155, 5, 0.9], [370, 4, 0.5], [900, 3, 0.18]] : [[105, 5, 0.9], [260, 5, 1], [610, 5, 0.75], [1450, 3, 0.4], [2900, 2, 0.14]], dec: low ? 7 : 6, g: 0.85, intake: 0.45, turbo: turbo ? 0.8 : 0, crackle: low ? 0.6 : 1 };
}

export class Sound {
  constructor() { this.on = true; this.ctx = null; this.eng = new Map(); }
  start() {
    if (this.ctx) return void this.ctx.resume();
    const c = (this.ctx = new (window.AudioContext || window.webkitAudioContext)()), comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.75 : 0; this.out.connect(comp).connect(c.destination);
    const n = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    this.wet = this.hiss('lowpass', 900, 0.6); this.wind = this.hiss('lowpass', 420, 0.4); this.skid = this.hiss('bandpass', 1300, 1.2); this.birdT = 2;
  }
  toggle() { this.on = !this.on; if (this.out) this.out.gain.setTargetAtTime(this.on ? 0.75 : 0, this.ctx.currentTime, 0.05); return this.on; }
  hiss(type, f, q, dst = this.out) { const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; s.start(0, Math.random() * 2); b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(dst); return { s, b, g }; }
  // One engine speed, worked out sample by sample: every bang pushes a pulse of
  // gas (different each time) into a pipe that rings, with knock, valve tick and
  // breath on top. The loop holds whole engine cycles, so it repeats cleanly.
  bake(V, rpm, on) {
    const sr = this.ctx.sampleRate, cyc = 120 / rpm, n = Math.max(6, Math.round(1.15 / cyc)), N = Math.round(n * cyc * sr), x = new Float32Array(N), hf = new Float32Array(N), R = Math.random, k1 = V.fire.length, add = (d, i, v) => { d[((i % N) + N) % N] += v; };
    for (let c = 0; c < n; c++) V.fire.forEach((deg, q) => {
      const t0 = (c + deg / 720) * cyc * sr + (R() - 0.5) * sr * 0.0006, amp = V.odd[q] * (1 + (R() - 0.5) * (on ? 0.16 : 0.5)) * (on ? 1 : 0.42), len = Math.min(cyc * sr / k1 * 1.5, sr * 0.03), rise = sr * (on ? 0.0007 : 0.0016), fall = sr * 0.0042 * (1400 / (1400 + rpm * 0.35)) * (on ? 1 : 1.3); let lp = 0;
      for (let i = 0; i < len; i++) { const e = (1 - Math.exp(-i / rise)) * Math.exp(-i / fall); lp += (R() * 2 - 1 - lp) * 0.35; add(x, (t0 + i) | 0, amp * (e * (1 + lp * 0.5) - 0.32 * Math.exp(-((i - fall * 3.4) ** 2) / (2 * (fall * 1.3) ** 2)))); }
      if (V.clat) { const f = 1500 + R() * 1900, a = V.clat * (0.2 + 0.16 * R()) * (on ? 1.15 : 0.8), L = sr * 0.006; for (let i = 0; i < L; i++) add(hf, (t0 + i) | 0, a * Math.exp(-i / (sr * 0.0011)) * (Math.sin((6.283 * f * i) / sr) * 0.6 + (R() * 2 - 1) * 0.7)); }
      for (const o of [0.31, 0.64]) { const L = sr * 0.002, s0 = t0 + o * cyc * sr, a = 0.035 * (0.6 + R()); for (let i = 0; i < L; i++) add(hf, (s0 + i) | 0, a * Math.exp(-i / (sr * 0.0004)) * (R() * 2 - 1)); }
    });
    // pipe: resonators run round the loop twice so its ends meet
    const y = new Float32Array(N); for (const [f, Q, g] of V.pipe) { const w = (6.283 * f) / sr, r = Math.exp(-w / (2 * Q * 0.55)), b1 = 2 * r * Math.cos(w), b2 = -r * r; let p = 0, q = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) { const s = x[i] * (1 - r) * 2.2 + b1 * p + b2 * q; q = p; p = s; if (pass) y[i] += s * g; } }
    let br = 0, b2 = 0, dc = 0; const rate = (6.283 * V.fire.length) / (cyc * sr); for (let i = 0; i < N; i++) { br += (R() * 2 - 1 - br) * 0.16; b2 += (br - b2) * 0.05; const br2 = (br - b2) * (V.intake || 0.2) * (on ? 0.85 : 0.22) * (0.55 + 0.45 * Math.sin(i * rate)); y[i] = Math.tanh((y[i] + x[i] * 0.3) * 1.5) + hf[i] * 0.8 + br2; dc += y[i]; }
    dc /= N; let m = 0; for (let i = 0; i < N; i++) { y[i] -= dc; m += y[i] * y[i]; } m = (on ? 0.2 : 0.13) / Math.sqrt(m / N); for (let i = 0; i < N; i++) y[i] = Math.tanh(y[i] * m * 1.5) / 1.5; const B = this.ctx.createBuffer(1, N, sr); B.copyToChannel(y, 0); return B;
  }
  bank(id) { this.banks ||= {}; return (this.banks[id] ||= VOICE[id].rpm.map((r) => [this.bake(VOICE[id], r, true), this.bake(VOICE[id], r, false)])); }
  engine(key, id) {
    const c = this.ctx, V = VOICE[id], B = this.bank(id), e = { id, V, n: [], last: 0, load: 0 }; e.out = c.createGain(); e.out.gain.value = 0; e.pan = c.createStereoPanner(); e.lp = c.createBiquadFilter(); e.lp.type = 'lowpass'; e.lp.frequency.value = 6000; e.mix = c.createGain(); e.mix.connect(e.lp).connect(e.out).connect(e.pan).connect(this.out);
    V.rpm.forEach((r, i) => B[i].forEach((b, off) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(e.mix); s.start(0, Math.random() * b.duration); e.n.push({ s, g, r, i, off }); }));
    if (V.turbo) { e.tu = c.createOscillator(); e.tg = c.createGain(); e.tu.type = 'sine'; e.tg.gain.value = 0; e.tu.connect(e.tg).connect(e.mix); e.tu.start(); } this.eng.set(key, e); return e;
  }
  drop(key) { const e = this.eng.get(key); if (!e) return; for (const o of e.n) o.s.stop(); e.tu?.stop(); e.out.disconnect(); this.eng.delete(key); }
  drive(key, id, cyl, rpm, thr, gain, pan, tune = 0) {
    if (!this.ctx) return; let e = this.eng.get(key); if (e && e.id !== id) { this.drop(key); e = null; } if (!e) { if (gain < 0.01) return; e = this.engine(key, id); }
    const t = this.ctx.currentTime, V = e.V, A = V.rpm, s = (p, v, k = 0.045) => p.setTargetAtTime(v, t, k), idle = rpm < A[0] * 1.15, r = rpm * (1 + (idle ? 0.012 * Math.sin(t * 5.1) + 0.009 * Math.sin(t * 8.7) : 0.002 * Math.sin(t * 13)));
    let i = 0; while (i < A.length - 2 && r > A[i + 1]) i++; const u = Math.min(1, Math.max(0, (Math.log(r) - Math.log(A[i])) / (Math.log(A[i + 1]) - Math.log(A[i])))); e.load += (Math.max(thr, idle ? 0.35 : 0) - e.load) * 0.2; const ld = Math.min(1, e.load * 1.25);
    for (const n of e.n) { const w = n.i === i ? Math.cos(u * 1.571) : n.i === i + 1 ? Math.sin(u * 1.571) : 0, k = n.off ? Math.cos(ld * 1.571) * 0.8 : Math.sin(ld * 1.571); s(n.g.gain, w * k); if (w > 0) s(n.s.playbackRate, r / n.r, 0.03); }
    s(e.lp.frequency, 900 + 5200 * (0.25 + 0.75 * ld) * (0.45 + 0.55 * Math.min(1, gain * 1.2)) + tune * 1400, 0.06); s(e.out.gain, gain * V.g * (0.36 + 0.5 * ld + 0.14 * (r / A[A.length - 1])) * (1 + tune * 0.12), 0.06); s(e.pan.pan, pan, 0.08);
    if (e.tu) { e.sp = (e.sp || 0) + (thr * (rpm / A[A.length - 1]) - (e.sp || 0)) * 0.03; s(e.tu.frequency, 2400 + e.sp * 6800, 0.1); s(e.tg.gain, V.turbo * e.sp * e.sp * 0.028, 0.1); }
    if (V.crackle && e.last > 0.6 && thr < 0.15 && rpm > A[A.length - 1] * 0.5 && gain > 0.2) e.pops = 5; e.last = thr; if (e.pops > 0 && Math.random() < 0.16) { e.pops--; this.pop(0.1 + Math.random() * 0.16, e.out); }
  }
  pop(g0, dst) { const c = this.ctx, t = c.currentTime, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; b.type = 'lowpass'; b.frequency.value = 1400; g.gain.setValueAtTime(g0 * 4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); n.connect(b).connect(g).connect(dst); n.start(t, Math.random() * 2, 0.07); }
  // A loop made of thousands of tiny hits: stones popping, earth crumbling, mud
  // sucking. Played back faster as the wheels turn faster.
  grains(n, f0, f1, ms0, ms1, o = {}) {
    const c = this.ctx, sr = c.sampleRate, N = (sr * 3.7) | 0, B = c.createBuffer(1, N, sr), d = B.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const at = (Math.random() * N) | 0, f = f0 * (f1 / f0) ** Math.random(), len = ((ms0 + (ms1 - ms0) * Math.random()) / 1000) * sr, A = Math.random() ** (o.pow || 3) * (0.4 + 0.6 * Math.random()), ph = Math.random() * 6.28, nz = o.noise ?? 0.5; let lp = 0;
      for (let k = 0; k < len; k++) { const u = k / len, e = Math.min(1, k / (o.att || 6)) * (1 - u) ** 3; lp += (Math.random() * 2 - 1 - lp) * Math.min(1, (f * 7) / sr); d[(at + k) % N] += A * e * (Math.sin(ph + (6.283 * f * k * (1 + (o.bend || 0) * u)) / sr) * (1 - nz) + lp * nz * 1.6); }
    }
    let m = 0; for (let i = 0; i < N; i++) m += d[i] * d[i]; m = 0.16 / Math.sqrt(m / N); for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * m * 2.2) / 2.2; return B;
  }
  // wet earth under a tyre: a thick continuous squelch, suction letting go, and slaps of slop. All noise, no tones.
  slop() {
    const c = this.ctx, sr = c.sampleRate, N = (sr * 4.3) | 0, B = c.createBuffer(1, N, sr), d = B.getChannelData(0), R = Math.random, hit = (at, len, f0, f1, A, att) => { let l1 = 0, l2 = 0, h = 0; for (let k = 0; k < len; k++) { const u = k / len, f = f0 + (f1 - f0) * u, a = Math.min(1, (6.283 * f) / sr); l1 += (R() * 2 - 1 - l1) * a; l2 += (l1 - l2) * a; h += (l2 - h) * 0.012; d[(at + k) % N] += (l2 - h) * A * Math.min(1, u / att) * (1 - u) ** 1.6 * (f1 > f0 ? 1 : 1.2); } };
    let x = 0; for (let i = 0; i < N; i++) { x += (R() * 2 - 1 - x) * 0.045; d[i] = x * 0.55; } // the body of it
    for (let i = 0; i < 170; i++) hit((R() * N) | 0, sr * (0.05 + R() * 0.12), 1500 + R() * 900, 260 + R() * 200, 0.9 + R() ** 2 * 1.6, 0.25); // squelch, falling away
    for (let i = 0; i < 260; i++) hit((R() * N) | 0, sr * (0.012 + R() * 0.03), 2600 + R() * 2600, 900, 0.5 + R() ** 3 * 2.2, 0.06); // slaps and drips of slop
    for (let i = 0; i < 46; i++) hit((R() * N) | 0, sr * (0.1 + R() * 0.16), 420, 150, 2.2 + R() * 2, 0.45); // the pull of suction
    let m = 0; for (let i = 0; i < N; i++) m += d[i] * d[i]; m = 0.17 / Math.sqrt(m / N); for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * m * 2) / 2; return B;
  }
  loop2(B, dst) { const c = this.ctx, g = c.createGain(), S = [0, 1].map((i) => { const s = c.createBufferSource(), q = c.createGain(), p = c.createStereoPanner(); s.buffer = B; s.loop = true; s.start(0, Math.random() * 3); p.pan.value = i ? 0.45 : -0.45; q.gain.value = 0.8; s.connect(q).connect(p).connect(g); return s; }); g.gain.value = 0; g.connect(dst || this.out); return { g, S }; }
  tyres() {
    this.ty = { gravel: this.loop2(this.grains(5200, 900, 5200, 2, 11, { noise: 0.65 })), earth: this.loop2(this.grains(2600, 120, 900, 8, 38, { noise: 0.8, att: 40 })), mud: this.loop2(this.slop()), sand: this.loop2(this.grains(9000, 1600, 6000, 4, 16, { noise: 1, att: 60, pow: 1.2 })), grass: this.loop2(this.grains(900, 1400, 4600, 20, 70, { noise: 1, att: 500, pow: 1.5 })) };
    this.hum = this.hiss('bandpass', 760, 0.8); this.rum = this.hiss('lowpass', 130, 0.9); const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = 10; g.gain.value = 0; o.connect(g).connect(this.rum.g.gain); o.start(); this.lug = { o, g };
  }
  // the player's own tyres: what each surface adds, by its share under the wheels
  surface(sp, mix, tar, slip, water, air, big) {
    if (!this.ctx) return; if (!this.ty) this.tyres(); const t = this.ctx.currentTime, s = (p, v, k = 0.07) => p.setTargetAtTime(v, t, k), k = Math.min(1, sp / 20), on = air ? 0 : 1, roll = on * Math.min(1, sp / 1.2) * (0.16 + 0.84 * k ** 0.8), sl = on * Math.min(1, Math.max(0, slip - 0.7) / 5), off = 1 - tar, Y = this.ty;
    const L = { gravel: (roll * (mix[0] * 0.85 + mix[2] * 0.45) + sl * (mix[0] + mix[2] * 0.4)) * off + roll * tar * 0.05, earth: (roll * (mix[0] * 0.8 + mix[4] * 0.6 + mix[2] * 0.5) + sl * 0.7) * off, mud: (roll * 1.2 + sl) * mix[1], sand: (roll * 0.8 + sl) * mix[3], grass: roll * mix[4] * 0.6 };
    const rate = (0.42 + k * 0.95 + sl * 0.35) * (big ? 0.78 : 1); for (const n in Y) { s(Y[n].g.gain, Math.min(1.1, L[n]) * 0.8); Y[n].S.forEach((q, i) => s(q.playbackRate, rate * (i ? 1.09 : 0.93))); }
    s(this.rum.g.gain, roll * (0.3 + mix[2] * 0.3) * (big ? 1.5 : 1) * (1 - tar * 0.4)); s(this.rum.b.frequency, 85 + k * 110); s(this.lug.o.frequency, 4 + sp * (big ? 3.2 : 5)); s(this.lug.g.gain, roll * 0.13);
    s(this.hum.g.gain, roll * tar * 0.22 * k); s(this.hum.b.frequency, 480 + k * 520); s(this.skid.g.gain, sl * tar * 0.3); s(this.skid.b.frequency, 900 + sp * 12);
    s(this.wet.g.gain, Math.min(0.5, (water + mix[1] * 0.15) * k * 1.1)); s(this.wind.g.gain, 0.02 + k * k * 0.15);
    // a stone thrown up against the floor now and then
    if (on && sp > 5 && Math.random() < 0.0016 * sp * (mix[0] + mix[2] * 0.6) * off) this.ping(0.05 + Math.random() * 0.13 * k);
  }
  ping(g0) { const c = this.ctx, t = c.currentTime, g = c.createGain(), p = c.createStereoPanner(); p.pan.value = Math.random() * 1.4 - 0.7; g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.09); for (const f of [1, 2.71]) { const o = c.createOscillator(); o.frequency.value = (700 + Math.random() * 1500) * f; o.connect(g); o.start(t); o.stop(t + 0.1); } g.connect(p).connect(this.out); }
  // electric winch: a whining motor with gear rattle
  winch(on, load = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; if (!this.wi) { if (!on) return; const a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); a.type = b.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.4; g.gain.value = 0; a.connect(f); b.connect(f); f.connect(g).connect(this.out); a.start(); b.start(); this.wi = { a, b, f, g }; }
    const W = this.wi, f = 310 - 90 * Math.min(1, load); W.a.frequency.setTargetAtTime(f, t, 0.08); W.b.frequency.setTargetAtTime(f * 2.02, t, 0.08); W.g.gain.setTargetAtTime(on ? 0.05 + 0.05 * load : 0, t, 0.06);
  }
  thud(k, metal) {
    if (!this.ctx || k < 0.05) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.16); g.gain.setValueAtTime(Math.min(0.8, k), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.26);
    const n = c.createBufferSource(), b = c.createBiquadFilter(), h = c.createGain(); n.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = metal ? 1900 : 420; b.Q.value = metal ? 3 : 0.8; h.gain.setValueAtTime(Math.min(0.45, k * 0.6), t); h.gain.exponentialRampToValueAtTime(0.001, t + (metal ? 0.3 : 0.12)); n.connect(b).connect(h).connect(this.out); n.start(t, Math.random() * 2, 0.35);
  }
  horn(id, gain = 1, pan = 0) {
    if (!this.ctx) return; const c = this.ctx, T = HORN[id], L = T.length > 1 ? 0.17 : 0.45, p = c.createStereoPanner(), lp = c.createBiquadFilter(); p.pan.value = pan; lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(p).connect(this.out);
    T.forEach((ch, i) => ch.forEach((f) => { const t = c.currentTime + i * L, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13 * gain, t + 0.015); g.gain.setValueAtTime(0.13 * gain, t + L * 0.85); g.gain.linearRampToValueAtTime(0, t + L); o.connect(g).connect(lp); o.start(t); o.stop(t + L + 0.02); }));
  }
  // a burst of filtered noise: [filter, start Hz, end Hz, Q, loudness, seconds]
  puff(type, f0, f1, Q, g0, d, pan = 0) { if (!this.ctx || g0 < 0.003) return; const c = this.ctx, t = c.currentTime, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); n.buffer = this.noise; b.type = type; b.Q.value = Q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.0006, t + d); p.pan.value = pan; n.connect(b).connect(g).connect(p).connect(this.out); n.start(t, Math.random() * 1.5, d + 0.05); }
  // a shot is a sharp crack, the body of the blast, and its roll coming back off the hills
  shot(k, pan, kind) { const [cr, bo, bf, bd, ta, td] = { pistol: [0.45, 0.85, 2400, 0.16, 0.16, 0.7], smg: [0.16, 0.5, 1500, 0.11, 0.07, 0.35], shotgun: [0.5, 1.5, 1300, 0.36, 0.4, 1.3], rifle: [0.6, 1.1, 2300, 0.2, 0.24, 1], sniper: [0.9, 1.6, 1700, 0.4, 0.5, 2] }[kind] || [0.5, 1, 2400, 0.2, 0.2, 0.9]; this.puff('highpass', 2400, 900, 0.5, cr * k, 0.045, pan); this.puff('lowpass', bf, 120, 0.8, bo * k, bd, pan); this.puff('lowpass', 650, 90, 0.4, ta * k, td, pan); }
  click(n = 1) { for (let i = 0; i < n; i++) setTimeout(() => this.puff('bandpass', 2600 - i * 500, 1500, 3, 0.16, 0.035), i * 160); }
  foot(k, hard) { this.puff('bandpass', hard ? 1500 : 620, hard ? 700 : 260, 0.9, 0.16 * k, hard ? 0.05 : 0.09, Math.random() * 0.2 - 0.1); }
  zip(k = 1, pan = 0) { this.puff('bandpass', 900, 5200, 3.5, 0.24 * k, 0.16, pan); this.puff('highpass', 5200, 2400, 1, 0.07 * k, 0.1, pan); }
  boom(k, pan = 0) { this.puff('lowpass', 900, 50, 0.7, 1.3 * k, 0.9, pan); this.thud(Math.min(1, k)); }
  gust(sp) { if (!this.ctx) return; if (!this.wd) { if (sp < 4) return; this.wd = this.hiss('bandpass', 500, 0.6); } const w = this.wd, t = this.ctx.currentTime, k = Math.max(0, Math.min(1, (sp - 6) / 50)); (w.g?.gain || w.gain).setTargetAtTime(k * 0.3, t, 0.12); (w.b || w.f)?.frequency.setTargetAtTime(380 + k * 900, t, 0.12); }
  beep(f, d = 0.12, g0 = 0.16) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(this.out); o.start(t); o.stop(t + d + 0.02); }
  // water, always there: the fall and the surf, as loud as they are near (0 to 1 each)
  flow(fall, surf) { const c = this.ctx; if (!c || (!this.waters && fall + surf < 0.01)) return; if (!this.waters) { const n = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.waters = [[520, 0.5], [900, 0.4]].map(([f, Q]) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = n; s.loop = true; b.type = 'lowpass'; b.frequency.value = f; b.Q.value = Q; g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random() * 2); return g.gain; }); } const t = c.currentTime; this.waters[0].setTargetAtTime(fall * 0.5, t, 0.3); this.waters[1].setTargetAtTime(surf * (0.1 + 0.09 * Math.sin(t * 0.75) + 0.05 * Math.sin(t * 0.31)), t, 0.3); }
  ambient(dt) { if (!this.ctx || (this.birdT -= dt) > 0) return; this.birdT = 1.5 + Math.random() * 6; const f = 2200 + Math.random() * 2200, n = 2 + ((Math.random() * 4) | 0), c = this.ctx, p = c.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(this.out); for (let i = 0; i < n; i++) { const t = c.currentTime + i * 0.13, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (1.15 + Math.random() * 0.3), t + 0.05); o.frequency.exponentialRampToValueAtTime(f * 0.9, t + 0.1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012, t + 0.02); g.gain.linearRampToValueAtTime(0, t + 0.1); o.connect(g).connect(p); o.start(t); o.stop(t + 0.12); } }
}
