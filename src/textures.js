import { Noise, rng, clamp, lerp, smooth } from './noise.js';
// Five tileable ground textures made in code: dirt, mud, rock, sand, grass.
// rgb + height in one array, normal.xy + roughness + occlusion in the other.
export const TS = 512;
export function groundTextures(onStep = () => {}) {
  const S = TS, L = 5, A = new Uint8Array(S * S * 4 * L), B = new Uint8Array(S * S * 4 * L), nz = new Noise(77), c3 = [0, 0, 0];
  const H = new Float32Array(S * S), T = new Float32Array(S * S), Q = new Float32Array(S * S);
  const splat = (n, r, shape) => { for (let i = 0; i < n; i++) shape(r() * S, r() * S, r); };
  const put = (x, y, fn) => { const k = (((y % S) + S) % S) * S + (((x % S) + S) % S); fn(k); };
  // rounded stones pressed into the surface
  const stones = (n, r, a, b, hgt, sunk) => splat(n, r, (x, y) => {
    const R = a + r() ** 3 * (b - a), q = 0.65 + r() * 0.5, an = r() * 3.14, c = Math.cos(an), s = Math.sin(an), tone = r() - 0.5, e = Math.ceil(R * 1.5);
    for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) { const u = (i * c + j * s) / R, v = (-i * s + j * c) / (R * q), d = u * u + v * v; if (d < 1) put((x + i) | 0, (y + j) | 0, (k) => { const h = Math.sqrt(1 - d) * hgt * (R / b) - sunk; if (h > 0) { H[k] += h; T[k] = tone; Q[k] = 1; } }); }
  });
  const layers = [
    { k: 6, rough: 0.93, make(r) { // dirt
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S; H[y * S + x] = 0.42 + nz.fbm(u * 4, v * 4, 5, 4) * 0.28 + nz.g(u * 64, v * 64, 64) * 0.05; }
      stones(1500, r, 2, 5, 0.22, 0.02); stones(60, r, 5, 11, 0.42, 0.1);
    }, col(h, t, q, u, v) { const a = clamp(h * 1.25 + nz.g(u * 7, v * 7, 7) * 0.2, 0, 1); return q ? [134 + t * 46 + h * 18, 110 + t * 42 + h * 16, 84 + t * 36 + h * 14] : [lerp(108, 184, a), lerp(80, 143, a), lerp(57, 103, a)]; } },
    { k: 7, rough: 0.5, make(r) { // mud: wet lumps and smooth hollows
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, a = nz.fbm(u * 5, v * 5, 5, 5), b = 1 - Math.abs(nz.fbm(u * 8 + 3, v * 8, 3, 8)); H[y * S + x] = 0.35 + a * 0.4 + b * b * 0.22; }
      stones(260, r, 3, 9, 0.25, 0.06);
    }, col(h) { const a = smooth(0.2, 0.8, h); return [lerp(44, 98, a), lerp(30, 68, a), lerp(20, 46, a)]; }, r(h) { return lerp(0.22, 0.85, smooth(0.28, 0.62, h)); } },
    { k: 9, rough: 0.86, make() { // rock: cracked slabs with layers
      const o = [0, 0, 0];
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S, wx = nz.fbm(u * 4, v * 4, 4, 4) * 1.3, wy = nz.fbm(u * 4 + 2, v * 4, 4, 4) * 1.3, f = nz.fbm(u * 6, v * 6, 6, 6);
        nz.cell(u * 4 + wx, v * 4 + wy, 4, o); const cr = smooth(0, 0.07, o[1] - o[0]), id = o[2];
        const led = Math.abs(nz.fbm(u * 3 + 1, v * 8, 4, 8)); // broken ledges
        H[y * S + x] = 0.3 + f * 0.55 + (cr - 1) * 0.16 * smooth(-0.1, 0.3, f + id - 0.4) + id * 0.12 + smooth(0, 0.12, led) * 0.14 + nz.g(u * 80, v * 80, 80) * 0.05; T[y * S + x] = id - 0.5;
      }
    }, col(h, t, q, u, v) { const a = clamp(h * 1.1, 0, 1), s = nz.g(u * 3, v * 9, 3) * 8; return [lerp(66, 158, a) + t * 20 + s, lerp(62, 150, a) + t * 17 + s * 0.8, lerp(56, 138, a) + t * 13]; } },
    { k: 4, rough: 0.95, make() { // sand: wind ripples
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, p = u * 10 * 6.2832 + nz.fbm(u * 3, v * 3, 3, 3) * 9 + v * 6.2832 * 2; H[y * S + x] = 0.45 + (Math.sin(p) * 0.5 + Math.sin(p * 2 + 1) * 0.12) * 0.26 + nz.g(u * 90, v * 90, 90) * 0.07 + nz.fbm(u * 4, v * 4, 3, 4) * 0.12; }
    }, col(h, t, q, u, v) { const a = clamp(h, 0, 1), s = nz.g(u * 128, v * 128, 128) * 9; return [lerp(176, 224, a) + s, lerp(140, 186, a) + s, lerp(92, 130, a) + s]; } },
    { k: 5, rough: 0.92, make(r) { // grass seen from above: thousands of blades over soil
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S; H[y * S + x] = 0.2 + nz.fbm(u * 6, v * 6, 4, 6) * 0.2; Q[y * S + x] = 0; }
      splat(15000, r, (x, y) => { const a = r() * 6.28, l = 8 + r() * 20, dx = Math.cos(a), dy = Math.sin(a), b = (r() - 0.5) * 0.06, tone = r(), w = r() < 0.4 ? 2 : 1; let px = x, py = y, aa = a; const base = 0.25 + r() * 0.35; for (let i = 0; i < l; i++) { aa += b; px += Math.cos(aa); py += Math.sin(aa); const h = base + (i / l) * 0.3; for (let q = 0; q < w; q++) put((px - dy * q) | 0, (py + dx * q) | 0, (k) => { if (h > H[k] - 0.12) { H[k] = h; T[k] = tone - 0.5; Q[k] = 0.35 + 0.65 * (i / l); } }); } });
    }, col(h, t, q, u, v) { const dry = smooth(0.05, 0.5, nz.g(u * 4, v * 4, 4) + t * 0.5); return q ? [lerp(58, 100, q) + t * 22 + dry * 34, lerp(80, 126, q) + t * 26 + dry * 12, lerp(34, 52, q) + t * 10 + dry * 10] : [84 + h * 60, 68 + h * 50, 44 + h * 36]; } },
  ];
  layers.forEach((Y, li) => {
    T.fill(0); Q.fill(0); Y.make(rng(li * 17 + 5));
    const o = li * S * S * 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = y * S + x, h = clamp(H[k], 0, 1), at = (i, j) => H[((y + j + S) % S) * S + ((x + i + S) % S)];
      const c = Y.col(h, T[k], Q[k], x / S, y / S), nx = (at(-1, 0) - at(1, 0)) * Y.k, ny = (at(0, -1) - at(0, 1)) * Y.k, l = 1 / Math.hypot(nx, ny, 1);
      const ao = clamp(1 - ((at(-4, 0) + at(4, 0) + at(0, -4) + at(0, 4)) / 4 - H[k]) * 2.4, 0.35, 1), i = o + k * 4;
      A[i] = clamp(c[0], 0, 255); A[i + 1] = clamp(c[1], 0, 255); A[i + 2] = clamp(c[2], 0, 255); A[i + 3] = h * 255;
      B[i] = (nx * l * 0.5 + 0.5) * 255; B[i + 1] = (ny * l * 0.5 + 0.5) * 255; B[i + 2] = (Y.r ? Y.r(h) : Y.rough) * 255; B[i + 3] = ao * 255;
    }
    onStep((li + 1) / L);
  });
  return { A, B };
}
