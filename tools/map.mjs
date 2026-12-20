// Renders the generated world to a BMP map for a quick look: node tools/map.mjs out.bmp
import { generate, N, HALF, SIZE } from '../src/worldgen.js';
import { LOTS } from '../src/city.js';
import { writeFileSync } from 'node:fs';
const t = performance.now(), w = generate(7, (p) => console.log(p, Math.round(performance.now() - t))); console.log('gen ms', Math.round(performance.now() - t), 'trees', w.trees.length / 6, 'rocks', w.rocks.length / 8, 'bushes', w.bushes.length / 5);
const M = 1024, Z = SIZE / M, buf = Buffer.alloc(54 + M * M * 3); buf.write('BM'); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14); buf.writeInt32LE(M, 18); buf.writeInt32LE(-M, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28);
const px = (i, j, c) => { if (i < 0 || j < 0 || i >= M || j >= M) return; const o = 54 + (j * M + i) * 3; buf[o] = c[2]; buf[o + 1] = c[1]; buf[o + 2] = c[0]; };
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
  const k = j * Z * N + i * Z, h = w.H[k], s = w.S, d = w.H[k + 2] - w.H[k] + (w.H[k + 2 * N] - w.H[k]) || 0, l = Math.max(0.35, Math.min(1.5, 1 - d * 0.28));
  const m = [s[k * 4] / 255, s[k * 4 + 1] / 255, s[k * 4 + 2] / 255, s[k * 4 + 3] / 255], g = Math.max(0, 1 - m[0] - m[1] - m[2] - m[3]);
  const C = [[168, 128, 86], [84, 58, 38], [128, 126, 122], [218, 190, 130], [92, 122, 58]]; px(i, j, h < 0 ? [50, 110, 140] : [0, 1, 2].map((q) => Math.min(255, (C[0][q] * m[0] + C[1][q] * m[1] + C[2][q] * m[2] + C[3][q] * m[3] + C[4][q] * g) * l)));
}
const P = (v) => ((v + HALF) / Z) | 0;
for (let i = 0; i < w.trees.length; i += 18) px(P(w.trees[i]), P(w.trees[i + 2]), [40, 78, 30]);
for (const k in w.lines) { const L = w.lines[k]; for (let i = 0; i < L.length; i += 4) px(P(L[i]), P(L[i + 2]), [250, 230, 170]); }
for (const b of LOTS) if (b.t !== 'ahata') for (let a = -b.w / 2; a < b.w / 2; a += Z) for (let c = -b.d / 2; c < b.d / 2; c += Z) px(P(b.x + a), P(b.z + c), [230, 120, 90]);
for (const R of w.races) for (const g of R.gates) for (let a = -2; a < 3; a++) px(P(g[0]) + a, P(g[1]), [255, 40, 40]);
writeFileSync(process.argv[2], buf);
let mn = 1e9, mx = -1e9; for (const h of w.H) { if (h < mn) mn = h; if (h > mx) mx = h; } console.log('h', mn.toFixed(1), mx.toFixed(1), 'bridge', JSON.stringify(w.bridge), 'gates', w.races.map((r) => r.gates.length));
for (const k in w.lines) { const L = w.lines[k]; let len = 0, g = 0; for (let i = 4; i < L.length; i += 4) { const d = Math.hypot(L[i] - L[i - 4], L[i + 2] - L[i - 2]); len += d; g = Math.max(g, Math.abs(L[i + 1] - L[i - 3]) / d); } console.log(k.padEnd(10), Math.round(len) + ' m', 'steepest', g.toFixed(2)); }
