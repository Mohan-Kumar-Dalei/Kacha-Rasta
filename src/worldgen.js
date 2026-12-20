import { Noise, rng, clamp, lerp, smooth } from './noise.js';
import { AVE, CITIES, CW, CD, CITY_TREES, inCity, paved, wardAt } from './city.js';
import { PROPS } from './props.js';

// The valley, generated from one seed so every player has exactly the same
// ground. Pure code: runs in a worker in the browser and in node for tests.
// Heights are a 1 m grid; y = 0 is the water level.

export const SIZE = 3840, HALF = SIZE / 2, N = SIZE + 1;
export const CAMP = { x: -60, z: 235, r: 48 };
export const BOG = { x: 34, z: 408, r: 46 };
// every deep bog: the old one by the camp and two on the new trails
export const BOGS = [BOG, { x: -228, z: 772, r: 40 }, { x: -548, z: 742, r: 36 }];
export const FALL = { x: 486, z: 296, h: 29, w: 7 }; // the waterfall, over a cliff into the lake
export const shoreAt = (nz, x) => 1362 + nz.g(x / 260, 31) * 42 + nz.g(x / 80, 77) * 11; // the sea lies south of this line
export const DUNES = { x: -410, z: 400, r: 190 };
export const PEAK = { x: 392, z: -372 };
export const ARTIC = { x: -190, z: 262, dx: -1, dz: 0.12, len: 60 }; // suspension test lane

const RIVER = [[-1915, -560], [-1720, -520], [-1530, -470], [-1380, -380], [-1230, -400], [-1080, -300], [-930, -330], [-780, -270], [-640, -262], [-540, -190], [-430, -132], [-330, -62], [-230, -82], [-130, -108], [-30, -62], [40, 8], [78, 62], [130, 130], [220, 168], [320, 200], [400, 290], [462, 392]];
const LAKE = { x: 478, z: 410, r: 108 };

export const TRAILS = [
  { name: 'loop', w: 4.6, closed: true, grade: 0.2, pts: [[-60, 188], [50, 236], [185, 322], [296, 452], [214, 560], [30, 520], [-140, 588], [-322, 560], [-505, 520], [-590, 380], [-565, 180], [-490, 20], [-448, -92], [-412, -172], [-372, -280], [-250, -370], [-95, -305], [45, -390], [205, -335], [292, -190], [246, -62], [152, -2], [78, 60], [12, 122], [-36, 158]], bridge: [12, 13] },
  { name: 'summit', w: 3.6, grade: 0.34, pts: [[292, -190], [386, -168], [482, -232], [520, -352], [470, -462], [366, -478], [300, -410], [326, -330], [400, -316], [428, -372], [392, -384]] },
  { name: 'rocks', w: 4.4, grade: 0.4, rock: true, pts: [[-95, -305], [-140, -232], [-82, -172], [4, -200], [10, -290], [45, -390]] },
  { name: 'bog', w: 5.5, grade: 0.2, pts: [[30, 520], [70, 462], [34, 408], [-4, 356], [-42, 300], [-52, 262]] },
  { name: 'river', w: 3.6, grade: 0.3, pts: [[-490, 20], [-380, 22], [-262, -18], [-150, -42], [-70, 10], [-28, 80], [12, 122]] },
  { name: 'dunes', w: 4.2, grade: 0.25, pts: [[-120, 262], [-210, 300], [-330, 330], [-420, 400], [-440, 470], [-322, 560]] },
  // the long roads between the cities
  { name: 'west', w: 5.4, grade: 0.17, far: true, pts: [[-590, 380], [-650, 440], [-730, 450], [-800, 520], [-860, 600], [-930, 650], [-1000, 642], [-1043, 640]] },
  { name: 'east', w: 5.4, grade: 0.17, far: true, pts: [[296, 452], [352, 548], [462, 590], [600, 545], [690, 440], [800, 424], [880, 380], [960, 396], [1050, 400], [1123, 400]] },
  { name: 'east2', w: 4.6, grade: 0.2, far: true, pts: [[246, -62], [372, -52], [500, 44], [622, 130], [740, 92], [846, 190], [872, 290], [930, 372], [958, 395]] },
  { name: 'north', w: 5, grade: 0.19, far: true, pts: [[45, -390], [-10, -480], [86, -570], [30, -690], [130, -780], [190, -832], [200, -884]] },
  { name: 'northwest', w: 5.4, grade: 0.18, far: true, ford: true, pts: [[-1300, 288], [-1312, 170], [-1200, 60], [-1060, -30], [-930, -130], [-950, -240], [-945, -345], [-870, -480], [-950, -640], [-790, -770], [-610, -710], [-420, -842], [-240, -810], [-100, -960], [-240, -1080], [-270, -1240], [-205, -1370], [-120, -1415], [-57, -1420]] },
  { name: 'northeast', w: 5.4, grade: 0.18, far: true, pts: [[457, -1420], [560, -1395], [650, -1270], [600, -1120], [580, -1000], [690, -950], [800, -810], [750, -650], [886, -520], [862, -365], [950, -220], [1050, -130], [1180, -145], [1290, -90], [1372, -30], [1380, 44]] },
  { name: 'south', w: 5.4, grade: 0.18, far: true, pts: [[1380, 756], [1365, 880], [1210, 905], [1060, 800], [910, 745], [770, 850], [590, 810], [420, 960], [220, 890], [40, 1020], [-160, 930], [-340, 1020], [-520, 930], [-660, 955], [-775, 860], [-900, 900], [-1000, 1050], [-1150, 1115], [-1285, 1080], [-1300, 996]] },
  // down to the sea and along the beach, and links between the long roads
  { name: 'coast', w: 5.4, grade: 0.18, far: true, pts: [[220, 890], [270, 1000], [190, 1120], [236, 1226], [120, 1288], [-60, 1284], [-240, 1290], [-420, 1276], [-560, 1190], [-610, 1070], [-660, 955]] },
  { name: 'coast2', w: 5, grade: 0.18, far: true, pts: [[236, 1226], [330, 1276], [480, 1290], [680, 1284], [880, 1240], [960, 1110], [990, 930], [910, 745]] },
  { name: 'mire', w: 5, grade: 0.2, far: true, pts: [[-322, 560], [-300, 650], [-228, 730], [-228, 815], [-160, 930]] },
  { name: 'jungle', w: 4.6, grade: 0.2, far: true, pts: [[-505, 520], [-590, 610], [-550, 700], [-548, 785], [-490, 860], [-520, 930]] },
  { name: 'ridge', w: 4.8, grade: 0.2, far: true, pts: [[500, 44], [610, -50], [580, -190], [670, -320], [630, -460], [720, -560], [750, -650]] },
  { name: 'backwoods', w: 4.8, grade: 0.2, far: true, pts: [[-250, -370], [-340, -460], [-270, -570], [-370, -690], [-420, -842]] },
  { name: 'lowland', w: 4.8, grade: 0.2, far: true, pts: [[-448, -92], [-570, -60], [-690, -120], [-780, -10], [-910, 30], [-1060, -30]] },
];

function spline(pts, closed, step) {
  const out = [], n = pts.length, segs = closed ? n : n - 1;
  const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[clamp(i, 0, n - 1)]);
  for (let s = 0; s < segs; s++) {
    const a = at(s - 1), b = at(s), c = at(s + 1), d = at(s + 2);
    const m = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let i = 0; i < m; i++) {
      const t = i / m, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
      out.push({ x: f(0), z: f(1), y: 0, s });
    }
  }
  if (!closed) out.push({ x: pts[n - 1][0], z: pts[n - 1][1], y: 0, s: segs - 1 });
  return out;
}

// distance field of a polyline, written into `dist` (and a value along it into `val`)
function stampLine(line, R, dist, val, get) {
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    if (a.gap) continue;
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
    const x0 = clamp(Math.floor(Math.min(a.x, b.x) - R + HALF), 0, N - 1), x1 = clamp(Math.ceil(Math.max(a.x, b.x) + R + HALF), 0, N - 1);
    const z0 = clamp(Math.floor(Math.min(a.z, b.z) - R + HALF), 0, N - 1), z1 = clamp(Math.ceil(Math.max(a.z, b.z) + R + HALF), 0, N - 1);
    const va = get ? get(a) : 0, vb = get ? get(b) : 0;
    for (let zi = z0; zi <= z1; zi++) for (let xi = x0; xi <= x1; xi++) {
      const px = xi - HALF - a.x, pz = zi - HALF - a.z;
      const t = clamp((px * dx + pz * dz) / L2, 0, 1);
      const ex = px - dx * t, ez = pz - dz * t, d = Math.sqrt(ex * ex + ez * ez), k = zi * N + xi;
      if (d < dist[k]) { dist[k] = d; if (val) val[k] = va + (vb - va) * t; }
    }
  }
}

// 32-bit to 16-bit floats, for the graphics card
function half(a, out) {
  const b = new Uint32Array(a.buffer, a.byteOffset, a.length);
  for (let i = 0; i < b.length; i++) { const x = b[i], e = ((x >> 23) & 255) - 112; out[i] = e <= 0 ? (x >> 16) & 0x8000 : ((x >> 16) & 0x8000) | ((e << 10) + ((x & 0x7fffff) >> 13) + ((x >> 12) & 1)); }
}

const len = (a, b) => Math.sqrt(a * a + b * b); // much quicker than Math.hypot
export function generate(seed = 7, progress = () => {}) {
  const nz = new Noise(seed), r = rng(seed + 99);
  const H = new Float32Array(N * N), S = new Uint8Array(N * N * 4);

  // ---- big shapes on a 4 m grid, upsampled smoothly ----
  const C = SIZE / 4 + 3, G = new Float32Array(C * C), D = new Float32Array(C * C);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const x = (i - 1) * 4 - HALF, z = (j - 1) * 4 - HALF;
    const wx = x + nz.g(x / 180, z / 180) * 34, wz = z + nz.g(x / 180 + 40, z / 180) * 34;
    const rad = len(x, z) / HALF;
    let h = 11 + nz.fbm(wx / 330, wz / 330, 3) * 22 + nz.fbm(wx / 96 + 9, wz / 96, 3) * 5.5;
    const rim = smooth(0.8, 1.16, rad + nz.g(x / 220, z / 220 + 7) * 0.07);
    const south = smooth(880, 1240, z); // no mountains in the south: the land runs down to the sea
    h += rim * (1 - south) * (70 + 85 * nz.ridge(wx / 230, wz / 230, 4));
    const pd = len(wx - PEAK.x, wz - PEAK.z);
    h += 84 * Math.exp(-(pd * pd) / (2 * 98 * 98)) * (0.78 + 0.34 * nz.ridge(wx / 120, wz / 120, 4));
    h += 46 * smooth(640, 900, len(x, z)) * smooth(0.02, 0.6, nz.fbm(x / 250 + 21, z / 250, 2)); // wilder hills out where the long roads run
    h = Math.max(h, 2.6 + (h - 2.6) * 0.25);
    const du = smooth(1, 0.55, len(x - DUNES.x, z - DUNES.z) / DUNES.r + nz.g(x / 60, z / 60) * 0.14);
    const dune = Math.pow(1 - Math.abs(nz.g(wx / 44 + wz / 90, wz / 60 + 3)), 2) * 7.5 + nz.g(x / 20, z / 20) * 0.5;
    h = lerp(h, 8 + dune, du);
    if (z > 1080) { const s = z - shoreAt(nz, x); h = lerp(h, s < 0 ? Math.min(h, 0.15 - s * 0.034 + Math.max(0, -s - 70) * 0.05) : -Math.min(7.5, s * 0.052), smooth(-230, -60, s)); }
    G[j * C + i] = h; D[j * C + i] = du;
  }
  progress(0.15);
  const BW = [0, 0.25, 0.5, 0.75].map((t) => [(1 - t) ** 3 / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6]);
  const cub = (A, x, z) => { // bicubic B-spline: soft, no grid creases
    const X = x + HALF, Z = z + HALF, xi = (X >> 2) + 1, zi = (Z >> 2) + 1, a = BW[X & 3], b = BW[Z & 3]; let s = 0; // only ever asked at whole metres
    for (let j = 0; j < 4; j++) { const o = (zi + j - 1) * C + xi - 1; s += b[j] * (a[0] * A[o] + a[1] * A[o + 1] + a[2] * A[o + 2] + a[3] * A[o + 3]); }
    return s;
  };
  for (let zi = 0; zi < N; zi++) {
    const z = zi - HALF;
    for (let xi = 0; xi < N; xi++) {
      const x = xi - HALF, h = cub(G, x, z);
      const calm = z > 1200 ? lerp(1, 0.16, smooth(1200, 1290, z)) : 1; H[zi * N + xi] = h + (nz.g(x / 19, z / 19) * 0.55 + nz.g(x / 7.3, z / 7.3) * 0.13) * calm + (h > 34 ? nz.ridge(x / 26, z / 26, 3) * 4.5 * smooth(34, 70, h) : 0);
    }
  }
  progress(0.5);

  // ---- river and lake ----
  const rd = new Float32Array(N * N).fill(1e3);
  const river = spline(RIVER, false, 4);
  stampLine(river, 62, rd, null, null);
  for (let zi = 0; zi < N; zi++) for (let xi = 0; xi < N; xi++) {
    const x = xi - HALF, z = zi - HALF, k = zi * N + xi; if (rd[k] > 70 && (Math.abs(x - LAKE.x) > 200 || Math.abs(z - LAKE.z) > 200)) { rd[k] = 99; continue; }
    const ld = len(x - LAKE.x, z - LAKE.z) - LAKE.r + nz.g(x / 46, z / 46) * 20;
    const w = 7.5 + nz.g(x / 70, z / 70 + 50) * 3.2;
    const d = Math.min(rd[k] - w, ld); rd[k] = d;
    if (d > 54) continue;
    const bed = -1.9 + nz.g(x / 14, z / 14) * 0.5 - smooth(-8, -70, d) * 4.5;
    const bank = 0.6 + nz.g(x / 30, z / 30) * 0.5;
    const t = H[k];
    if (d < 0) H[k] = lerp(bank, bed, smooth(0, -6.5, d));
    else H[k] = lerp(bank, t, Math.pow(smooth(0, 54, d), 0.9));
  }

  // ---- the waterfall: a cliff at the south shore of the lake, and a deep pool under it ----
  for (let z = FALL.z - 110; z <= FALL.z + 52; z++) for (let x = FALL.x - 84; x <= FALL.x + 84; x++) {
    const k = (z + HALF) * N + x + HALF, dx = x - FALL.x, n = nz.g(x / 9, z / 9), edge = FALL.z + (Math.abs(dx) > 5 ? n * 5 + Math.abs(dx) * 0.05 : 0), m = smooth(74, 40, Math.abs(dx) + n * 7) * smooth(FALL.z - 106, FALL.z - 48, z) * (1 - smooth(edge - 0.6, edge + 2.4, z)), y = FALL.h + nz.g(x / 22, z / 22) * 2.4 + n * 0.7;
    let h = H[k]; if (m > 0) { h = lerp(h, Math.max(h, y), m); const st = smooth(5.2, 3.2, Math.abs(dx)) * smooth(FALL.z - 60, FALL.z - 46, z); h = lerp(h, FALL.h - 0.9, st * m); rd[k] = Math.max(rd[k], 8); } const q = smooth(30, 17, Math.abs(dx)) * smooth(FALL.z + 1.5, FALL.z + 5, z) * smooth(FALL.z + 52, FALL.z + 30, z); H[k] = lerp(h, Math.min(h, -2.8), q);
  }

  // ---- camp: a level yard ----
  const at = (x, z) => H[clamp(Math.round(z + HALF), 0, N - 1) * N + clamp(Math.round(x + HALF), 0, N - 1)];
  CAMP.y = Math.max(4, at(CAMP.x, CAMP.z));
  const flat = (cx, cz, R, soft, y, fn) => {
    for (let zi = Math.floor(cz - R - soft + HALF); zi <= cz + R + soft + HALF; zi++) for (let xi = Math.floor(cx - R - soft + HALF); xi <= cx + R + soft + HALF; xi++) {
      const x = xi - HALF, z = zi - HALF, d = len(x - cx, z - cz), k = zi * N + xi, w = 1 - smooth(R, R + soft, d);
      if (w > 0) H[k] = lerp(H[k], y + (fn ? fn(x, z, d) : 0), w);
    }
  };
  flat(CAMP.x, CAMP.z, CAMP.r, 40, CAMP.y, (x, z) => nz.g(x / 16, z / 16) * 0.08);
  // each city stands on its own level shelf in the hills
  for (const c of CITIES) {
    let s = 0, n = 0; for (let z = -CD; z <= CD; z += 16) for (let x = -CW; x <= CW; x += 16) { s += at(c.x + x, c.z + z); n++; } const y = clamp(s / n, 8, 46), M = 96;
    for (let zi = c.z - CD - M + HALF; zi <= Math.min(N - 1, c.z + CD + (c.i === AVE.c ? AVE.l : 0) + M + HALF); zi++) for (let xi = c.x - CW - M + HALF; xi <= c.x + CW + M + HALF; xi++) {
      const x = xi - HALF, z = zi - HALF, d = Math.min(Math.hypot(Math.max(Math.abs(x - c.x) - CW - 4, 0), Math.max(Math.abs(z - c.z) - CD - 4, 0)), c.i === AVE.c ? Math.hypot(Math.max(Math.abs(x - c.x) - AVE.w - 4, 0), Math.max(Math.abs(z - c.z - CD) - AVE.l - 4, 0)) : 1e9), k = zi * N + xi;
      H[k] = lerp(H[k], y + (d > 0 || c.i === 0 ? nz.g(x / 9, z / 9) * 0.05 : 0), (1 - smooth(0, M - 6, d)) * (d > 6 ? smooth(1, 14, rd[k]) : 1));
    }
  }
  for (const [t, x, z] of PROPS) if (t === 'garage' && x !== -97) flat(x, z, 17, 26, at(x, z)); // level yards for the garages outside the cities
  BOG.y = Math.max(1.6, at(BOG.x, BOG.z) - 2);

  // ---- trails: smooth the height along the path, then press it into the land ----
  const road = new Float32Array(N * N).fill(1e3), rockT = new Float32Array(N * N).fill(1e3);
  const lines = {}, di = new Float32Array(N * N).fill(1e3), v = new Float32Array(N * N);
  let bridge = null;
  for (const T of TRAILS) {
    const L = spline(T.pts, T.closed, 2), n = L.length, g = (i) => (T.closed ? L[((i % n) + n) % n] : L[clamp(i, 0, n - 1)]);
    for (const p of L) p.raw = Math.max(at(p.x, p.z), -0.42);
    const R = T.rock ? 4 : T.far ? 18 : 11;
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = -R; j <= R; j++) { const w = R + 1 - Math.abs(j); s += g(i + j).raw * w; c += w; } L[i].y = s / c; }
    const wet = L.map((p) => !T.ford && (!T.bridge || p.s < 20) ? false : rd[Math.round(p.z + HALF) * N + Math.round(p.x + HALF)] < -0.5); // the ford
    for (let i = 0; i < n; i++) if (wet[i]) L[i].y = -0.5;
    if (T.far) { // long roads: the middle of the tightest lines above and below the land that never climb faster than the grade
      const st = (i) => T.grade * 1.1 * len(L[i].x - L[i - 1].x, L[i].z - L[i - 1].z), hi = L.map((p) => p.y), lo = L.map((p) => p.y), cap = L.map((p, i) => (wet[i] || i === 0 || i === n - 1 ? (wet[i] ? -0.5 : p.raw) : 1e9)), floor = cap.map((c) => (c === 1e9 ? -1e9 : c));
      for (let i = 1; i < n; i++) { hi[i] = Math.min(hi[i], hi[i - 1] + st(i)); lo[i] = Math.max(lo[i], lo[i - 1] - st(i)); cap[i] = Math.min(cap[i], cap[i - 1] + st(i)); floor[i] = Math.max(floor[i], floor[i - 1] - st(i)); }
      for (let i = n - 2; i >= 0; i--) { const m = st(i + 1); hi[i] = Math.min(hi[i], hi[i + 1] + m); lo[i] = Math.max(lo[i], lo[i + 1] - m); cap[i] = Math.min(cap[i], cap[i + 1] + m); floor[i] = Math.max(floor[i], floor[i + 1] - m); }
      for (let i = 0; i < n; i++) L[i].y = clamp(lerp(lo[i], hi[i], 0.6), floor[i], Math.max(floor[i], cap[i]));
      for (let k = 0; k < 3; k++) { const y = L.map((p) => p.y); for (let i = 1; i < n - 1; i++) if (!wet[i]) { let s = 0, c = 0; for (let j = -4; j <= 4; j++) if (y[i + j] !== undefined) { s += y[i + j]; c++; } L[i].y = s / c; } } // round the crests off
    } else for (let pass = 0; pass < 60; pass++) for (let i = 0; i < (T.closed ? n : n - 1); i++) { // limit the climb
      const a = g(i), b = g(i + 1), m = T.grade * len(b.x - a.x, b.z - a.z), dy = b.y - a.y;
      if (Math.abs(dy) > m) { const f = (Math.abs(dy) - m) * Math.sign(dy), wa = wet[i], wb = wet[(i + 1) % n]; if (wa && wb) continue; a.y += f * (wa ? 0 : wb ? 1 : 0.5); b.y -= f * (wb ? 0 : wa ? 1 : 0.5); }
    }
    if (!T.closed && !T.far) for (let i = 0; i < n; i++) { const e = Math.min(i, n - 1 - i); L[i].y = lerp(L[i].raw, L[i].y, smooth(2, 14, e)); }
    for (const p of L) p.y = Math.max(p.y, -0.5);
    if (T.bridge) {
      // the river is spanned here: level both ends and leave the gap to the deck
      const seg = L.map((p, i) => [p, i]).filter(([p]) => p.s >= T.bridge[0] - 1 && p.s <= T.bridge[1]);
      let lo = 1e9, hi = -1;
      for (const [p, i] of seg) { const k = Math.round(p.z + HALF) * N + Math.round(p.x + HALF); if (rd[k] < 7) { lo = Math.min(lo, i); hi = Math.max(hi, i); } }
      const y = Math.max(3.4, L[lo].raw, L[hi].raw);
      for (let i = lo - 22; i <= hi + 22; i++) { const e = i < lo ? lo - i : i > hi ? i - hi : 0; L[i].y = lerp(y, L[i].y, smooth(2, 22, e)); }
      for (let i = lo; i < hi; i++) L[i].gap = true;
      bridge = { a: { x: L[lo].x, y, z: L[lo].z }, b: { x: L[hi].x, y, z: L[hi].z }, mx: (L[lo].x + L[hi].x) / 2, mz: (L[lo].z + L[hi].z) / 2 };
    }
    if (T.closed) L.push({ ...L[0] });
    lines[T.name] = L;
    const sh = T.far ? 17 : 13, m = T.w + sh + 2; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of L) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    x0 = clamp(Math.floor(x0 - m) + HALF, 0, N - 1); x1 = clamp(Math.ceil(x1 + m) + HALF, 0, N - 1); z0 = clamp(Math.floor(z0 - m) + HALF, 0, N - 1); z1 = clamp(Math.ceil(z1 + m) + HALF, 0, N - 1);
    stampLine(L, T.w + sh, di, v, (p) => p.y);
    for (let zi = z0; zi <= z1; zi++) for (let k = zi * N + x0, e = zi * N + x1; k <= e; k++) {
      const d = di[k]; di[k] = 1e3;
      if (d > T.w + sh) continue;
      const x = (k % N) - HALF, z = zi - HALF;
      if (inCity(x, z, 1)) continue;
      let w = 1 - smooth(T.w * 0.75, T.w + sh, d);
      if (road[k] < 1e3) w *= smooth(2, 9, road[k]);
      if (bridge && T.bridge && len(x - bridge.mx, z - bridge.mz) < 45) w *= smooth(2.5, 6.5, rd[k]);
      // two worn wheel tracks and a raised middle
      const rut = -0.07 * Math.exp(-(((d - 1.0) / 0.42) ** 2)) + 0.03 * Math.exp(-((d / 0.5) ** 2));
      const rough = T.rock ? nz.g(x / 3.1, z / 3.1) * 0.34 + nz.ridge(x / 6, z / 6, 2) * 0.55 : nz.g(x / 5.2, z / 5.2) * 0.05 + nz.g(x / 13, z / 13) * 0.1;
      H[k] = lerp(H[k], v[k] + rut + rough, w);
      if (T.rock) rockT[k] = Math.min(rockT[k], d);
      road[k] = Math.min(road[k], Math.max(0, d - (T.w - 4)));
    }
  }
  progress(0.72);

  // ---- mud bog: churned, rutted low ground ----
  for (const o of BOGS) flat(o.x, o.z, o.r * 0.8, 24, at(o.x, o.z) - 0.25, (x, z) => nz.g(x / 5, z / 9) * 0.32 + nz.g(x / 2.6, z / 4) * 0.12 + 0.2 * Math.sin((x * 0.92 + z * 0.4) * 1.1) * smooth(-0.2, 0.4, nz.g(x / 17, z / 17)));

  // ---- suspension lane by the camp: left/right humps, then a washboard, then two jumps ----
  const al = len(ARTIC.dx, ARTIC.dz), ax = ARTIC.dx / al, az = ARTIC.dz / al, ay = at(ARTIC.x, ARTIC.z);
  ARTIC.y = ay;
  for (let zi = Math.floor(ARTIC.z - 70 + HALF); zi < ARTIC.z + 70 + HALF; zi++) for (let xi = Math.floor(ARTIC.x - 150 + HALF); xi < ARTIC.x + 40 + HALF; xi++) {
    const x = xi - HALF - ARTIC.x, z = zi - HALF - ARTIC.z, u = x * ax + z * az, s = x * -az + z * ax, k = zi * N + xi;
    const w = smooth(-30, -6, u) * (1 - smooth(120, 144, u)) * (1 - smooth(8, 24, Math.abs(s)));
    if (w <= 0) continue;
    let h = 0;
    if (u > 2 && u < 34) { const i = Math.floor((u - 2) / 4), sd = i % 2 ? 1 : -1; h = 0.52 * Math.sin(Math.PI * (((u - 2) / 4) % 1)) ** 2 * smooth(0.2, -0.4, s * sd) ** 1; }
    if (u > 40 && u < 58) h = 0.16 * (0.5 - 0.5 * Math.cos((u - 40) * Math.PI * 2 / 3));
    for (const j of [74, 102]) { const e = u - j; if (e > -9 && e < 9) h = Math.max(h, 1.75 * (e < 0 ? smooth(-9, 0.5, e) : 1 - smooth(1.5, 9, e))); }
    H[k] = lerp(H[k], ay + h * smooth(6, 3.6, Math.abs(s)), w);
    if (u > -8 && u < 124) road[k] = Math.min(road[k], Math.max(0, Math.abs(s) - 1.5));
  }

  // ---- what the ground is made of ----
  for (let zi = 0, cityRow; cityRow = CITIES.some((c) => Math.abs(zi - HALF - c.z) < CD + (c.i === AVE.c ? AVE.l : 0) + 4), zi < N; zi++) for (let xi = 0; xi < N; xi++) {
    const x = xi - HALF, z = zi - HALF, k = zi * N + xi, h = H[k];
    const xm = Math.max(xi - 1, 0), xp = Math.min(xi + 1, N - 1), zm = Math.max(zi - 1, 0), zp = Math.min(zi + 1, N - 1);
    const sx = (H[zi * N + xp] - H[zi * N + xm]) / (xp - xm), sz = (H[zp * N + xi] - H[zm * N + xi]) / (zp - zm), slope = len(sx, sz);
    const n1 = nz.g(x / 23, z / 23), n2 = nz.g(x / 5.5, z / 5.5);
    let dirt = 1 - smooth(2.2, 5.4, road[k] + n2 * 1.5);
    const cd = len(x - CAMP.x, z - CAMP.z);
    dirt = Math.max(dirt, 1 - smooth(CAMP.r * 0.7, CAMP.r, cd + n1 * 9 + n2 * 4));
    dirt = Math.max(dirt, smooth(0.42, 0.7, n1 + n2 * 0.4) * 0.8);
    let rock = smooth(0.62, 0.95, slope + n2 * 0.12) + smooth(58, 92, h + n1 * 14) * 0.85;
    rock = Math.max(rock, (1 - smooth(3.4, 7.5, rockT[k] + n2 * 1.6)) * (0.62 + n2 * 0.5));
    const du = len(x - DUNES.x, z - DUNES.z) < DUNES.r * 1.25 ? cub(D, x, z) : 0;
    let sand = Math.max(smooth(0.35, 0.7, du + n2 * 0.08), (1 - smooth(0.5, 1.7, h + n2 * 0.5)) * 0.95);
    const bd = len(x - BOG.x, z - BOG.z);
    let mud = 1 - smooth(BOG.r * 0.72, BOG.r * 1.05, bd + n1 * 7 + n2 * 3); for (let i = 1; i < 3; i++) { const o = BOGS[i]; if (Math.abs(x - o.x) < 60 && Math.abs(z - o.z) < 60) mud = Math.max(mud, 1 - smooth(o.r * 0.72, o.r * 1.05, len(x - o.x, z - o.z) + n1 * 7 + n2 * 3)); } const beach = z > 1180 ? smooth(1180, 1240, z) : 0;
    // wet patches in the hollows of the trails, and the river's edge
    if (dirt > 0.02) mud = Math.max(mud, dirt * smooth(0.12, 0.42, nz.g(x / 70 + 5, z / 70) + n2 * 0.25) * smooth(26, 14, h) * (cd < 70 || du > 0.3 ? 0 : 1) * (1 - smooth(0.1, 0.22, slope)));
    mud = Math.max(mud, dirt * (1 - smooth(0.6, 2.4, h)) * 0.9) * (1 - beach); if (beach) { sand = Math.max(sand, beach * (1 - smooth(3, 4.6, h + n2 * 0.7 + n1 * 0.8))); dirt *= 1 - beach * 0.55 * sand; }
    if (ARTIC.x - x > -10 && ARTIC.x - x < 130 && Math.abs(z - ARTIC.z) < 24) mud = 0;
    if (cityRow && inCity(x, z, 3)) { // swept earth, then paving and verge, then lawn; streets are drawn by the shader
      const q = wardAt(x, z), g = q === 2 ? 0 : q === 1 ? 0.42 + n2 * 0.5 : 0.9 + n2 * 0.25; rock = sand = 0; mud = q === 0 ? smooth(0.5, 0.8, n2 + n1 * 0.4) * 0.5 : 0; const pv = paved(x, z, q > 0 ? 2.4 : 0); dirt = pv ? 1 : g; if (pv) mud = 0;
    }
    rock = clamp(rock, 0, 1); sand = clamp(sand, 0, 1) * (1 - rock); mud = clamp(mud, 0, 1) * (1 - rock); sand *= 1 - mud; dirt = clamp(dirt, 0, 1) * (1 - Math.min(1, rock + sand + mud));
    S[k * 4] = dirt * 255; S[k * 4 + 1] = mud * 255; S[k * 4 + 2] = rock * 255; S[k * 4 + 3] = sand * 255;
  }
  for (const [t, x, z] of PROPS) if (t === 'garage' || t === 'dhaba' || t === 'pump') for (let a = -20; a <= 20; a++) for (let b = -20; b <= 20; b++) { // beaten earth where people stop
    const k = (z + b + HALF) * N + x + a + HALF, e = (1 - smooth(9, 17, Math.sqrt(a * a + b * b) + nz.g((x + a) / 4, (z + b) / 4) * 4)) * 255; if (e > S[k * 4] && !inCity(x + a, z + b, 3)) { S[k * 4] = e; for (const c of [1, 2, 3]) S[k * 4 + c] = Math.min(S[k * 4 + c], 255 - e); }
  }
  progress(0.88);

  // ---- things standing on it ----
  const slopeAt = (x, z) => Math.hypot(at(x + 1, z) - at(x - 1, z), at(x, z + 1) - at(x, z - 1)) / 2;
  const idx = (x, z) => Math.round(z + HALF) * N + Math.round(x + HALF);
  const trees = [], rocks = [], bushes = [], held = new Uint8Array(N * N >> 4), hk = (x, z) => ((z + HALF) >> 2) * ((SIZE >> 2) + 1) + ((x + HALF) >> 2);
  for (const [t, x, z] of PROPS) { const R = t === 'garage' ? 14 : t === 'dhaba' ? 10 : t === 'hut' || t === 'container' ? 7 : 5; for (let a = -R; a <= R; a += 2) for (let b = -R; b <= R; b += 2) held[hk(x + a, z + b)] = 1; }
  for (let z = -HALF + 14; z < HALF - 14; z += 6.4) for (let x = -HALF + 14; x < HALF - 14; x += 6.4) {
    const px = x + (r() - 0.5) * 6, pz = z + (r() - 0.5) * 6, dens = nz.fbm(px / 130 + 3, pz / 130, 2) + 0.12, roll = r(), sc = r(), ro = r() * 6.28, b2 = r();
    const k = idx(px, pz), h = H[k];
    if (h < 1.3 || h > 100 || road[k] < 5 || held[hk(px, pz)] || slopeAt(px, pz) > 0.66 || inCity(px, pz, 9)) continue;
    if (S[k * 4 + 3] > 70 || S[k * 4 + 1] > 70 || S[k * 4 + 2] > 170) continue;
    if (Math.hypot(px - CAMP.x, pz - CAMP.z) < CAMP.r + 8 || BOGS.some((o) => Math.hypot(px - o.x, pz - o.z) < o.r + 4) || (Math.abs(px - FALL.x) < 34 && pz > FALL.z - 62 && pz < FALL.z + 30)) continue;
    if (Math.abs(pz - ARTIC.z) < 18 && px < ARTIC.x + 30 && px > ARTIC.x - 150) continue;
    // deep forest nearly everywhere, with a few clearings; undergrowth fills the edges
    if (road[k] < 7.5 || roll > 0.4 + smooth(-0.35, 0.25, dens) * 0.5) { if (b2 < 0.72) bushes.push(px, at(px, pz) - 0.05, pz, 0.7 + sc * 0.9, ro); continue; }
    const pine = smooth(14, 34, h + nz.g(px / 60, pz / 60) * 16) > b2 ? 1 : nz.g(px / 48 + 11, pz / 48) + sc * 0.5 > 0.2 ? 2 : 0;
    trees.push(px, h - 0.15, pz, [0.82, 0.8, 0.85][pine] + sc * sc * [0.75, 0.95, 0.55][pine], ro, pine);
  }
  // shrubs and saplings crowd the floor between the trunks
  for (let z = -HALF + 14; z < HALF - 14; z += 3.9) for (let x = -HALF + 14; x < HALF - 14; x += 3.9) {
    const px = x + (r() - 0.5) * 3.8, pz = z + (r() - 0.5) * 3.8, b = r(), ro = r() * 6.28, k = idx(px, pz), h = H[k];
    if (h < 0.9 || h > 90 || road[k] < 4.2 || held[hk(px, pz)] || inCity(px, pz, 7) || S[k * 4] + S[k * 4 + 1] + S[k * 4 + 2] + S[k * 4 + 3] > 90) continue;
    if (Math.hypot(px - CAMP.x, pz - CAMP.z) < CAMP.r + 3 || b > 0.66 + nz.g(px / 31, pz / 31) * 0.6 || slopeAt(px, pz) > 0.8) continue;
    bushes.push(px, at(px, pz) - 0.06, pz, 0.65 + (b * 7.7 % 1) ** 2 * 1.5, ro);
  }
  for (const [x, z, s, kind] of CITY_TREES) trees.push(x, at(x, z) - 0.1, z, s, r() * 6.28, kind);
  const rock = (x, z, s, big) => {
    const k = idx(x, z), q = 0.7 + r() * 0.6;
    rocks.push(x, at(x, z) + s * (big ? 0.12 : -0.05), z, s * q, s * (0.55 + r() * 0.35), s * (1.5 - q * 0.6), r() * 6.28, (r() * 3) | 0);
  };
  for (let i = 0; i < 13000; i++) {
    const x = (r() - 0.5) * (SIZE - 60), z = (r() - 0.5) * (SIZE - 60), k = idx(x, z), s = 0.35 + r() ** 3 * 2.6;
    if (inCity(x, z, 8) || held[hk(x, z)] || road[k] < 4.5 + s || Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.r || BOGS.some((o) => Math.hypot(x - o.x, z - o.z) < o.r) || S[k * 4 + 3] > 200) { r(); r(); continue; }
    if (S[k * 4 + 2] < 60 && r() > 0.32) continue;
    rock(x, z, s, true);
  }
  for (let i = 0; i < 44; i++) { const s = i % 2 ? 1 : -1, u = 4.6 + r() ** 1.6 * 26, q = 0.8 + r() * 2.4; rock(FALL.x + s * (u + q * 0.5), FALL.z + (i % 3 ? 5.5 + r() * 5 : -2 - r() * 5), q, true); } // round the waterfall
  // boulders across the rock-crawl trail
  const RL = lines.rocks;
  for (let i = 18; i < RL.length - 16; i++) for (let j = 0; j < 2; j++) {
    const a = RL[i], b = RL[i + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, o = (r() - 0.5) * 11, s = 0.28 + r() * (Math.abs(o) < 2.6 ? 0.34 : 0.85);
    rock(a.x - (dz / l) * o, a.z + (dx / l) * o, s, false);
  }
  progress(0.95);

  // ---- races: gates along the trails ----
  const gates = (name, from, to, every) => {
    const L = lines[name], out = []; let acc = every;
    const near = (q) => { if (!q.length) return Math.round(q * (L.length - 1)); let m = 1e9, k = 0; L.forEach((p, i) => { const d = Math.hypot(p.x - q[0], p.z - q[1]); if (d < m) { m = d; k = i; } }); return k; };
    const a = near(from), b = near(to), dir = b >= a ? 1 : -1;
    for (let i = a; i !== b; i += dir) { const p = L[i], q = L[i + dir]; acc += Math.hypot(q.x - p.x, q.z - p.z); if (acc >= every) { acc = 0; out.push([p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z)]); } }
    return out;
  };
  const races = [
    { id: 'loop', name: 'Jungle Loop', info: 'The full circuit: bridge, hill road and river crossing', gates: gates('loop', 0.005, 0.985, 105) },
    { id: 'mud', name: 'Mud Sprint', info: 'Over the dunes, then through deep mud', gates: [...gates('dunes', 0.02, 0.97, 85), ...gates('loop', [-300, 566], [36, 520], 85), ...gates('bog', 0.06, 0.97, 60)] },
    { id: 'summit', name: 'Summit Climb', info: 'From the valley to the top, slow and careful', gates: gates('summit', 0.02, 0.99, 75) },
    { id: 'rally', name: 'Three Cities Rally', info: 'Old Quarter to Palm Heights to New Colony, five kilometres of wild road', gates: [...gates('northwest', 0.012, 0.985, 170), ...gates('northeast', 0.015, 0.985, 170)] },
  ];
  for (const R of races) for (const g of R.gates) g.push(at(g[0], g[1]));

  const pack = {}; for (const k in lines) pack[k] = Float32Array.from(lines[k].flatMap((p) => [p.x, p.y, p.z, p.gap ? 1 : 0]));
  progress(1);
  const hf = new Uint16Array(N * N); half(H, hf);
  return { seed, H, S, hf, trees: Float32Array.from(trees), bushes: Float32Array.from(bushes), rocks: Float32Array.from(rocks), lines: pack, bridge, races, camp: { ...CAMP }, bog: { ...BOG, y: at(BOG.x, BOG.z) }, artic: { ...ARTIC, ax, az }, peak: { ...PEAK, y: at(PEAK.x, PEAK.z) } };
}

// ---- reading the ground (physics, props, sound) ----
export const DIRT = 0, MUD = 1, ROCK = 2, SAND = 3, GRASS = 4;
export class Ground {
  constructor(w) { Object.assign(this, w); this.bn = new Noise(5); this.mix = new Float32Array(5); }
  height(x, z) {
    const gx = clamp(x + HALF, 0, SIZE - 0.001), gz = clamp(z + HALF, 0, SIZE - 0.001), xi = gx | 0, zi = gz | 0, u = gx - xi, v = gz - zi, k = zi * N + xi, H = this.H;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v;
  }
  normal(x, z, out, e = 0.6) {
    const a = this.height(x - e, z) - this.height(x + e, z), b = this.height(x, z - e) - this.height(x, z + e), l = Math.hypot(a, 2 * e, b);
    out.x = a / l; out.y = (2 * e) / l; out.z = b / l; return out;
  }
  // share of dirt, mud, rock, sand, grass under a point
  surface(x, z) {
    const k = (clamp(Math.round(z + HALF), 0, N - 1) * N + clamp(Math.round(x + HALF), 0, N - 1)) * 4, S = this.S, m = this.mix;
    m.tar = paved(x, z) ? (wardAt(x, z) ? 1 : 0.55) : 0;
    m[0] = S[k] / 255; m[1] = S[k + 1] / 255; m[2] = S[k + 2] / 255; m[3] = S[k + 3] / 255; m[4] = Math.max(0, 1 - m[0] - m[1] - m[2] - m[3]);
    return m;
  }
  deep(x, z) { let d = 0; for (const o of BOGS) { const a = Math.abs(x - o.x), b = Math.abs(z - o.z); if (a < o.r && b < o.r) d = Math.max(d, smooth(o.r, o.r * 0.55, Math.sqrt(a * a + b * b))); } return d; } // 0 to 1: how bottomless the mud is
  // small stones and ripples below the grid's resolution: the tyres feel them
  grit(x, z, m) { return this.bn.g(x * 1.7, z * 1.7) * (0.012 + 0.05 * m[2] + 0.018 * m[0] + 0.02 * m[4]); }
}
