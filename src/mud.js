// Soft ground that keeps its shape. A fine grid of "how far the surface has been
// pushed from where it lay": tyres press it down, the mud they displace wells up
// beside and behind them, and the ruts stay for as long as the game runs. Both
// the physics (the wheels really sit down there) and the picture read it.
// No three.js in here.
export const CELL = 0.16, TILE = 32, WIN = 256, SPAN = CELL * WIN; // the drawn window: 41 m across

export class Mud {
  constructor(ground) { this.g = ground; this.t = new Map(); this.last = null; this.lk = 0; this.tex = new Float32Array(WIN * WIN * 2); this.ox = this.oz = null; this.dirty = false; this.near = false; this.n = 0; }
  key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  tile(i, j, make) {
    const k = this.key(i, j); if (k === this.lk) return this.last; let T = this.t.get(k); if (!T && !make) return null;
    if (!T) { if (this.t.size > 1500) this.t.delete(this.t.keys().next().value); T = new Float32Array(TILE * TILE * 2); this.t.set(k, T); } // height change, churn
    this.lk = k; this.last = T; return T;
  }
  get(x, z) { const T = this.tile(x >> 5, z >> 5); return T ? T[((z & 31) * TILE + (x & 31)) * 2] : 0; }
  // height change at a point in metres
  at(x, z) {
    if (!this.t.size) return 0; const a = x / CELL, b = z / CELL, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
    return (this.get(i, j) * (1 - u) + this.get(i + 1, j) * u) * (1 - v) + (this.get(i, j + 1) * (1 - u) + this.get(i + 1, j + 1) * u) * v;
  }
  soft(x, z) { const m = this.g.surface(x, z); return m.tar > 0.5 ? 0 : Math.min(1, m[1] * 1.15 + m[3] * 0.45); }
  put(i, j, T, o) { // copy a cell into the drawn window if it is inside
    if (this.ox === null || i < this.ox || j < this.oz || i >= this.ox + WIN || j >= this.oz + WIN) return; const k = ((j & 255) * WIN + (i & 255)) * 2; this.tex[k] = T[o]; this.tex[k + 1] = T[o + 1]; this.dirty = true;
  }
  // a tyre at x, z heading yaw: half width, half length, depth it has sunk to, and how hard it is spinning
  press(x, z, yaw, hw, hl, depth, spin) {
    const s = Math.sin(yaw), c = Math.cos(yaw), W = hw + 0.14, L = hl + 0.12, R = Math.hypot(W + 0.5, L + 0.35), i0 = Math.floor((x - R) / CELL), i1 = Math.ceil((x + R) / CELL), j0 = Math.floor((z - R) / CELL), j1 = Math.ceil((z + R) / CELL), rim = []; let vol = 0;
    const fall = (v, a, b) => { const t = Math.min(1, Math.max(0, (b - v) / (b - a))); return t * t * (3 - 2 * t); }; // 1 inside a, 0 past b
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * CELL - x, dz = j * CELL - z, a = Math.abs(dx * s + dz * c), b = Math.abs(dx * c - dz * s); if (a > L + 0.3 || b > W + 0.45) continue;
      const T = this.tile(i >> 5, j >> 5, true), o = ((j & 31) * TILE + (i & 31)) * 2, n = this.noise(i, j), k = fall(b, hw * 0.55, W + 0.06) * fall(a, hl * 0.5, L + 0.06);
      if (k > 0.02) { const want = -depth * k * (0.88 + 0.24 * n); if (want < T[o]) { const d = (T[o] - want) * 0.6; T[o] -= d; vol += d; } T[o + 1] = Math.min(1, T[o + 1] + 0.22 * k); this.put(i, j, T, o); }
      if (b > W - 0.1 && a < L + 0.25) rim.push(i, j, fall(b, W, W + 0.45) * (1 - fall(b, W - 0.1, W + 0.08))); else if (b <= W && a > L) rim.push(i, j, 0.2 + Math.min(0.7, spin * 0.14));
    }
    if (vol > 1e-4) { let sum = 1e-3; for (let k = 2; k < rim.length; k += 3) sum += rim[k];
      for (let k = 0; k < rim.length; k += 3) { const i = rim[k], j = rim[k + 1], T = this.tile(i >> 5, j >> 5, true), o = ((j & 31) * TILE + (i & 31)) * 2, n = this.noise(i, j); T[o] = Math.min(0.13, T[o] + ((vol * 0.6 * rim[k + 2]) / sum) * (0.5 + n)); T[o + 1] = Math.min(1, T[o + 1] + 0.1 * n); this.put(i, j, T, o); } }
    // wet earth cannot hold a wall: steep edges slide down into the rut
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const T = this.tile(i >> 5, j >> 5); if (!T) continue; const o = ((j & 31) * TILE + (i & 31)) * 2, h = T[o], d = (this.get(i - 1, j) + this.get(i + 1, j) + this.get(i, j - 1) + this.get(i, j + 1)) / 4 - h; if (Math.abs(d) < 0.012) continue; const U = this.tile(i >> 5, j >> 5); U[o] = h + d * 0.22; this.put(i, j, U, o);
    }
  }
  rnd(i, j) { const q = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return q - Math.floor(q); }
  noise(i, j) { const a = i / 3.3, b = j / 3.3, x = Math.floor(a), y = Math.floor(b); let u = a - x, v = b - y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (this.rnd(x, y) * (1 - u) + this.rnd(x + 1, y) * u) * (1 - v) + (this.rnd(x, y + 1) * (1 - u) + this.rnd(x + 1, y + 1) * u) * v; } // lumps half a metre across
  // keep the window about the vehicle; refill the strips that came into view
  follow(x, z) {
    const ox = Math.floor(x / CELL / 16) * 16 - WIN / 2, oz = Math.floor(z / CELL / 16) * 16 - WIN / 2; if (ox === this.ox && oz === this.oz) return; const px = this.ox, pz = this.oz; this.ox = ox; this.oz = oz;
    for (let j = oz; j < oz + WIN; j++) { const inZ = pz !== null && j >= pz && j < pz + WIN; for (let i = ox; i < ox + WIN; i++) { if (inZ && i >= px && i < px + WIN) { i = Math.min(ox + WIN, px + WIN) - 1; continue; } const k = ((j & 255) * WIN + (i & 255)) * 2, T = this.t.size ? this.tile(i >> 5, j >> 5) : null; if (T) { const o = ((j & 31) * TILE + (i & 31)) * 2; this.tex[k] = T[o]; this.tex[k + 1] = T[o + 1]; } else this.tex[k] = this.tex[k + 1] = 0; } }
    this.dirty = true; this.near = false; for (let a = -19; a <= 19 && !this.near; a += 2) for (let b = -19; b <= 19; b += 2) if (this.soft(x + a, z + b) > 0.1) { this.near = true; break; }
  }
}
