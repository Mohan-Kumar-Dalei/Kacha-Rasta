// Seeded noise, shared by the world generator (worker), textures and physics.
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Noise {
  constructor(seed) {
    const r = rng(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
    this.p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = p[i & 255];
    this.gx = new Float32Array(256); this.gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; this.gx[i] = Math.cos(a); this.gy[i] = Math.sin(a); }
  }
  // gradient noise, about -1..1; `per` wraps it every `per` cells (tileable textures)
  g(x, y, per = 0) {
    let xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi, p = this.p;
    let x1 = xi + 1, y1 = yi + 1;
    if (per) { xi = ((xi % per) + per) % per; x1 = ((x1 % per) + per) % per; yi = ((yi % per) + per) % per; y1 = ((y1 % per) + per) % per; }
    xi &= 255; x1 &= 255; yi &= 255; y1 &= 255;
    const a = p[p[xi] + yi], b = p[p[x1] + yi], c = p[p[xi] + y1], d = p[p[x1] + y1];
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const n0 = this.gx[a] * fx + this.gy[a] * fy, n1 = this.gx[b] * (fx - 1) + this.gy[b] * fy;
    const n2 = this.gx[c] * fx + this.gy[c] * (fy - 1), n3 = this.gx[d] * (fx - 1) + this.gy[d] * (fy - 1);
    return ((n0 + (n1 - n0) * u) * (1 - v) + (n2 + (n3 - n2) * u) * v) * 1.5;
  }
  fbm(x, y, oct, per = 0, gain = 0.5) {
    let s = 0, a = 1, n = 0, f = 1;
    for (let i = 0; i < oct; i++) { s += a * this.g(x * f + i * 17.3 * (per ? 0 : 1), y * f + i * 9.1 * (per ? 0 : 1), per * f); n += a; a *= gain; f *= 2; }
    return s / n;
  }
  ridge(x, y, oct) {
    let s = 0, a = 1, n = 0, f = 1, w = 1;
    for (let i = 0; i < oct; i++) { let v = 1 - Math.abs(this.g(x * f + i * 31.7, y * f + i * 11.9)); v *= v * w; w = clamp(v * 1.6, 0, 1); s += a * v; n += a; a *= 0.5; f *= 2.05; }
    return s / n;
  }
  // distance to the nearest and second nearest point of a jittered grid
  cell(x, y, per = 0, out = [0, 0, 0]) {
    const xi = Math.floor(x), yi = Math.floor(y), p = this.p;
    let d1 = 9, d2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      let cx = xi + i, cy = yi + j;
      if (per) { cx = ((cx % per) + per) % per; cy = ((cy % per) + per) % per; }
      const h = p[p[cx & 255] + (cy & 255)];
      const dx = xi + i + 0.5 + this.gx[h] * 0.42 - x, dy = yi + j + 0.5 + this.gy[h] * 0.42 - y;
      const d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; id = h; } else if (d < d2) d2 = d;
    }
    out[0] = Math.sqrt(d1); out[1] = Math.sqrt(d2); out[2] = id / 255;
    return out;
  }
}
