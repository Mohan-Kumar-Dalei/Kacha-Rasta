import { rng } from './noise.js';
import { HOUSE } from './homes.data.js';

// The three cities, as plain data: streets, plots, what stands on them, and the
// places work goes to and from. They lie kilometres apart, joined only by long
// dirt roads. Pure code, shared by the world generator, the physics, the models
// and the room server, so all of them agree.

export const CITIES = [
  { i: 0, name: 'Old Quarter', cls: 'Poor', x: -1300, z: 640, price: 0 },
  { i: 1, name: 'New Colony', cls: 'Middle class', x: 1380, z: 400, price: 8000 },
  { i: 2, name: 'Palm Heights', cls: 'Rich', x: 200, z: -1420, price: 120000 },
];
export const WARDS = CITIES;
export const PASS = 75000; // what the guards of Palm Heights ask for a pass
export const CS = 1.3; // the plan below is drawn small; streets, plots and houses are all built this much larger
export const CW = 255, CD = 354; // half width (x) and half depth (z); every city has the same street plan
const up = (L) => L.map((r) => r.map((v) => v * CS)), NS0 = [[-192, 7], [-96, 7], [0, 9], [96, 7], [192, 7]], EW0 = [[-268, 7], [-206, 7], [-124, 7], [-82, 7], [0, 11], [62, 7], [124, 7], [206, 7], [268, 7]], KIND = [3, 1, 0, 1, 2, 3, 1, 3]; // KIND: what sort of block each row holds
export const NS = up(NS0), EW = up(EW0); // centre line and width, measured from the city's middle
export const AVE = { c: 2, w: 22, l: 180 }; // Palm Heights has a long formal drive outside its south gate: half width and length
const inAve = (x, z, m) => { const c = CITIES[AVE.c]; return Math.abs(x - c.x) < AVE.w + m && z - c.z > 0 && z - c.z < CD + AVE.l + m; };
export const wardAt = (x, z, m = 0) => { for (const c of CITIES) if (Math.abs(x - c.x) < CW + m && Math.abs(z - c.z) < CD + m) return c.i; return inAve(x, z, m) ? AVE.c : -1; };
export const inCity = (x, z, m = 0) => wardAt(x, z, m) >= 0;
export function paved(X, Z, m = 0) { // m: metres of pavement to add on each side
  const i = wardAt(X, Z); if (i < 0) return false; const x = X - CITIES[i].x, z = Z - CITIES[i].z;
  for (const [c, w] of NS) if (Math.abs(x - c) < w / 2 + m) return true;
  for (const [c, w] of EW) if (Math.abs(z - c) < w / 2 + m) return true;
  return false;
}
// where the country roads come in: city, place on its edge, heading, half the gateway's width
export const GATES = [[0, CW, 0, Math.PI / 2, 9.4], [0, 0, -CD, 0, 8.2], [0, 0, CD, 0, 8.2], [1, -CW, 0, Math.PI / 2, 9.4], [1, 0, -CD, 0, 8.2], [1, 0, CD, 0, 8.2], [2, 0, CD + AVE.l - 10, 0, 8.6, true], [2, -CW, 0, Math.PI / 2, 9.4], [2, CW, 0, Math.PI / 2, 9.4]].map(([c, x, z, yaw, w, grand]) => ({ c, x: CITIES[c].x + x, z: CITIES[c].z + z, yaw, w, grand }));

// ---- plots ----
// { t, c (city), x, z, yaw, w, d, h, f (floors), v (variation), m (model, see homes.js), s (its scale), k (how much larger than drawn) }; the front looks along +z turned by yaw
export const LOTS = (() => {
  const L = [], r = rng(77); let C = CITIES[0]; const add = (t, x, z, yaw, w, d, h, o = {}) => L.push({ t, c: C.i, x: C.x + x, z: C.z + z, yaw, w, d, h, v: (r() * 1e4) | 0, ...o });
  const house = (t, m, x, z, yaw, s = 1) => add(t, x, z, yaw, HOUSE[m].w * s, HOUSE[m].d * s, HOUSE[m].h * s, { m, s });
  const span = (i) => [EW0[i][0] + EW0[i][1] / 2, EW0[i + 1][0] - EW0[i + 1][1] / 2], COLS = [-192, -96, 0, 96], mid = (c0, R) => c0 > -100 && c0 < 50 && R > 1 && R < 6, has = (t) => L.some((q) => q.t === t && q.c === C.i);
  const shops = (x0, x1, z, yaw) => { for (let x = x0; x < x1;) { const w = 8.5 + r() * 1.5; if (x + w > x1) break; add(has('rozgar') || x < x0 + 5 ? 'dukaan' : 'rozgar', x + w / 2, z, yaw, w, 9, 6.8, { f: 2 }); x += w + 0.4; } };
  for (const c0 of COLS) { // the old quarter: tight rows of small houses with lanes between, and a bazaar on the main road
    for (let R = 0; R < 8; R++) {
      const k = KIND[R], M = mid(c0, R), [a, b] = span(R), n = Math.max(2, Math.floor((b - a) / 11.5)), big = [];
      for (let i = 0; i < n; i++) {
        const z = a + ((i + 0.5) * (b - a)) / n, face = i % 2 ? 0 : Math.PI;
        if ((c0 === 0 || c0 === 96) && ((k === 2 && i === 0) || (k === 1 && i === n - 1))) { shops(c0 + 8, c0 + 89, k === 2 ? a + 8 : b - 8, k === 2 ? Math.PI : 0); continue; }
        for (let x = c0 + 6; x < c0 + 88;) {
          const took = big.find((q) => q.i === i && x > q.x0 - 9 && x < q.x1); if (took) { x = took.x1; continue; }
          const q = M ? r() : 0.18 + r() * 0.82, m = q < 0.3 ? null : ['slumA', 'slumB', 'slumC', 'slumD', 'slumE', 'shanty', 'slumC', 'slumA'][((q - 0.3) / 0.7) * 8 | 0], s0 = 0.92 + r() * 0.12;
          if (i % 2 === 0 && i + 1 < n && !big.length && x > c0 + 10 && x < c0 + 30 && !(c0 >= 0 && (k === 1 || k === 2)) && !(c0 === -96 && k === 2 && i === 0)) { const W = HOUSE.manor.w; house('jhuggi', 'manor', x + W / 2, z + (b - a) / n / 2, 0); big.push({ i: i + 1, x0: x - 0.6, x1: x + W + 1 }); x += W + 1; continue; } // one big patched-together house over two rows
          const w = m ? HOUSE[m].w * s0 : 5 + r() * 2.6, d = m ? HOUSE[m].d * s0 : 5 + r() * 1.6, cx = x + w / 2; x += w + 0.5 + r() * 1.3;
          if (Math.abs(cx - c0 - 47) < w / 2 + 2.6 || cx + w / 2 > c0 + 90 || r() < 0.07) continue; // the lane down the middle, and gaps
          if (c0 === -96 && k === 2 && i === 0 && cx < -66) continue; // bus stand
          if (m) { house('jhuggi', m, cx, z + (r() - 0.5) * 0.6, face + (r() - 0.5) * 0.05, s0); continue; }
          add('jhuggi', cx, z + (r() - 0.5) * 0.8, face + (r() - 0.5) * 0.07, w, d, 2.5 + r() * 0.7, { f: r() < 0.2 ? 2 : 1 });
        }
      }
    }
    for (const z of [-236, -165, -44, 32, 92, 165, 236]) add('nal', c0 + 47, z, z, 1, 1, 1.2);
  }
  add('adda', -79, 12, Math.PI, 16, 5, 3.6);
  C = CITIES[1]; // the colony: blocks of flats, shops on the main road, and the city hall
  for (const c0 of COLS) for (let R = 0; R < 8; R++) {
    const k = KIND[R], M = mid(c0, R), [a, b] = span(R); if (c0 === -96 && R === 3) continue; // the city hall's square
    if (k === 1 && !M) for (const x of [24, 70]) { const f = 7 + ((r() * 4) | 0); add('makaan', c0 + x, (a + b) / 2, r() < 0.5 ? 0 : Math.PI, 19, 13, f * 3.1 + 0.6, { f }); } // high blocks stand in the middle of the new quarters
    for (const s of [0, 1]) {
      if (k === 2 && s === 0) { shops(c0 + 7, c0 + 89, a + 8.7, Math.PI); continue; }
      for (let x = c0 + 7; x < c0 + 86;) {
        const pick = M ? r() : 0.2 + r() * 0.8, m = pick < 0.34 ? null : ['brick', 'kyoto', (b - a) / 2 > 21 ? 'duplex' : 'brick', 0, 0, 0, 0][((pick - 0.34) / 0.66) * 7 | 0] || `family${1 + (r() * 6 | 0)}${'AB'[r() * 2 | 0]}`; // family houses with a strip of garden between the flats
        if (m) { const { w, d } = HOUSE[m]; if (x + w > c0 + 90) break; house('makaan', m, x + w / 2, s ? b - 3 - d / 2 : a + 3 + d / 2, s ? 0 : Math.PI); x += w + 2.4 + r() * 2.6; continue; }
        const w = 11 + r() * 4, d = 10 + r() * 1.5, f = 3 + ((r() * 4) | 0); if (x + w > c0 + 90) break;
        const cx = x + w / 2, cz = s ? b - 3 - d / 2 : a + 3 + d / 2; x += w + 2 + r() * 3; add('makaan', cx, cz, s ? 0 : Math.PI, w, d, f * 3.1 + 0.6, { f });
      }
    }
  }
  add('sachiv', -48, -47, 0, 46, 22, 11);
  add('jhanda', -48, -24, 0, 2, 2, 12); add('fuhara', -68, -26, 0, 7, 7, 1.6); add('fuhara', -28, -26, 0, 7, 7, 1.6); add('fuhara', 48, -41, 0, 7, 7, 1.6);
  C = CITIES[2]; // the rich city: villas in walled gardens, two glass towers
  const villa = (x0, x1, z0, z1, south) => { const D = z1 - z0, q = r(), m = D > 44 ? (q < 0.6 ? 'villa' : 'casa') : q < 0.62 ? 'casa' : null, w = m ? HOUSE[m].w : 17 + r() * 3, d = m ? HOUSE[m].d : 12 + r() * 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; add('bangla', cx - (x1 - x0) * 0.08, cz + (south ? -1 : 1) * ((z1 - z0) / 2 - d / 2 - (D > 44 ? 7 : 3.5)), south ? 0 : Math.PI, w, d, m ? HOUSE[m].h : 7.2, m ? { m, s: 1 } : { f: 2 }); add('ahata', cx, cz, south ? 0 : Math.PI, x1 - x0, z1 - z0, 2.1); };
  const high = (x, z, f, yaw = Math.PI, w = 22) => add('tower', x, z, yaw, w, 22, f * 3.45, { f });
  for (const c0 of COLS) for (let R = 0; R < 8; R++) {
    const k = KIND[R], M = mid(c0, R), [a0, b0] = span(R), a = a0 + 2, b = b0 - 2, m = c0 + 48, X = [[c0 + 7, m - 1], [m + 1, c0 + 89]];
    if (k === 1 && !M) { const t = (c0 + 192) / 96 % 2 ? 1 : 0, [p, q] = X[t], cx = (X[1 - t][0] + X[1 - t][1]) / 2; villa(p, q, a, (a + b) / 2 - 1, false); villa(p, q, (a + b) / 2 + 1, b, true); high(cx, a + 18, 13 + ((r() * 8) | 0)); high(cx, b - 18, 16 + ((r() * 9) | 0), 0); } // towers rise on the far sides of the city
    else if (k === 1) for (const [p, q] of X) { villa(p, q, a, (a + b) / 2 - 1, false); villa(p, q, (a + b) / 2 + 1, b, true); }
    else if (k === 2) { const t = c0 < 0; high(t ? c0 + 26 : c0 + 70, (a + b) / 2 + 2, c0 === -96 ? 17 : c0 === 0 ? 12 : 20); villa(...X[t ? 1 : 0], a, b, false); }
    else for (const [p, q] of X) villa(p, q, a, b, k !== 0);
  }
  // the way in: palms in pairs from the great gate to the middle of the city, fountains and lawns outside
  const palm = (x, z) => add('palm', x, z, r() * 6.28, 0.5, 0.5, 8.5 + r() * 1.6, { s: 0.92 + r() * 0.2 });
  for (let z = CD / CS + 6; z < (CD + AVE.l - 14) / CS; z += 8) for (const s of [-1, 1]) { palm(s * 7.9, z); palm(s * 14.2, z + 4); }
  for (let z = 12; z < CD / CS - 5; z += 10) if (!EW0.some(([e]) => Math.abs(z - e) < 6)) for (const s of [-1, 1]) palm(s * 5.95, z);
  for (const s of [-1, 1]) for (let z = CD + 26; z < CD + AVE.l - 20; z += 34) add('fuhara', (s * 14.5) / CS, z / CS, 0, 7, 7, 1.6, { s: 0.8 });
  for (const s of [-1, 1]) add('hedge', (s * (AVE.w - 0.3)) / CS, (CD + AVE.l / 2 - 4) / CS, 0, 0.8, (AVE.l - 14) / CS, 1.7);
  for (const b of L) { const o = CITIES[b.c]; b.x = o.x + (b.x - o.x) * CS; b.z = o.z + (b.z - o.z) * CS; b.w *= CS; b.d *= CS; b.h *= CS; b.k = CS; if (b.m) b.s *= CS; } // w, d, h and s are real sizes from here on
  return L;
})();

// each villa's pool: centre and half size of the water, local to the plot; its rim is a real wall
export const poolAt = (b) => ({ x: (b.v % 2 ? 1 : -1) * b.w * 0.36, z: b.d / 2 + 5, hw: 2.9, hd: 1.8 });
// half sizes, then centre, local to the plot
export const drawn = (b) => ({ ...b, w: b.w / b.k, d: b.d / b.k, h: b.h / b.k, s: (b.s ?? 1) / (b.m ? b.k : 1) }); // the plot in the small units its pieces are drawn in
export const lotBoxes = (b) => walls(drawn(b)).map((q) => q.map((v) => v * b.k));
function walls(b) {
  const { t, w, d, h } = b, B = b.m ? HOUSE[b.m].b.map((q) => q.map((v) => v * b.s)) : [[w / 2, h / 2 + 0.6, d / 2, 0, h / 2 - 0.6, 0]];
  const slab = (W, D, top, z = 0, x = 0) => [W / 2, top / 2 + 0.3, D / 2, x, top / 2 - 0.3, z]; // a low step you can drive or walk up on
  if (t === 'ahata') { const W = w / 2, D = d / 2, H = 1.05, g = 2.9; return [[W, H, 0.14, 0, H, -D], [0.14, H, D, -W, H, 0], [0.14, H, D, W, H, 0], [(W - g) / 2, H, 0.14, -(W + g) / 2, H, D], [(W - g) / 2, H, 0.14, (W + g) / 2, H, D]]; }
  if (t === 'adda') return [[w / 2, 1.2, 0.12, 0, 1.2, -d / 2], slab(w + 2, d + 2, 0.13)];
  if (t === 'nal') return [[0.25, 0.6, 0.25, 0, 0.6, 0]];
  if (t === 'jhanda') return [[1, 0.5, 1, 0, 0.5, 0]];
  if (t === 'palm') return [[0.2, h / 2 + 0.2, 0.2, 0, h / 2, 0]];
  if (t === 'hedge') return [[w / 2, 1.1, d / 2, 0, 0.6, 0]];
  if (t === 'fuhara') return [[2.9, 0.35, 2.9, 0, 0.35, 0]];
  if (t === 'sachiv') return [[23, 5.6, 9, 0, 5, -2], [9, 5.6, 2.2, 0, 5, 8.6], slab(48, 24, 0.55, 0.5)];
  if (t === 'dukaan' || t === 'rozgar') return [[w / 2, h / 2 + 0.6, d / 2 - 0.6, 0, h / 2 - 0.6, -0.6], slab(w + 0.1, d + 1.4, 0.2, 0.2)];
  if (b.m && t !== 'bangla') return B;
  if (t === 'jhuggi') return [...B, slab(w + 0.4, d + 0.4, 0.2)];
  if (t === 'makaan') return [...B, slab(w + 0.7, d + 0.7, 0.3)];
  if (t === 'tower') { const top = ((h - 5) / (b.f - 1)) * 4, y = h - top + 0.37; return [[w / 2, y / 2, d / 2, 0, y / 2, 0], [w * 0.41, top / 2, d * 0.41, 0, y + top / 2, 0], [4.4, 0.2, 4.4, 0, h + 0.4, 0], slab(w + 6, d + 8, 0.3)]; }
  if (t === 'bangla') { const p = poolAt(b); return [...B, ...(b.m ? [] : [slab(w + 4, d + 4, 0.225)]), ...[-1, 1].map((s) => [p.hw + 0.2, 0.45, 0.2, p.x, 0.15, p.z + s * (p.hd + 0.2)]), ...[-1, 1].map((s) => [0.2, 0.45, p.hd, p.x + s * (p.hw + 0.2), 0.15, p.z])]; }
  return B;
}
// trees the cities planted themselves: avenues and gardens [x, z, size, kind]
export const CITY_TREES = (() => {
  const T = [], r = rng(5), [A, B, C] = CITIES, free = (x, z, m) => !paved(x, z) && LOTS.every((b) => b.t === 'ahata' || Math.abs(x - b.x) > (Math.abs(Math.cos(b.yaw)) > 0.5 ? b.w : b.d) / 2 + m || Math.abs(z - b.z) > (Math.abs(Math.cos(b.yaw)) > 0.5 ? b.d : b.w) / 2 + m);
  for (let x = -CW + 12; x < CW - 8; x += 14) for (const [z, w] of EW) for (const s of [-1, 1]) { const q = z + s * (w / 2 + 4.4); if (Math.abs(q) < CD - 6 && NS.every(([n]) => Math.abs(x - n) > 9) && free(C.x + x, C.z + q, 1.4)) T.push([C.x + x, C.z + q, 0.66 + r() * 0.2, 0]); }
  for (const o of [B]) for (let x = -CW + 16; x < CW - 8; x += 19) for (const [z, w] of EW) for (const s of [-1, 1]) { const q = z + s * (w / 2 + 3.4); if (Math.abs(q) < CD - 6 && NS.every(([n]) => Math.abs(x - n) > 9) && r() < 0.6 && free(o.x + x, o.z + q, 1.2)) T.push([o.x + x, o.z + q, 0.55 + r() * 0.2, 0]); }
  for (const b of LOTS) if (b.t === 'ahata') for (let i = 0; i < 9; i++) { const x = b.x + (r() - 0.5) * (b.w - 4), z = b.z + (r() - 0.5) * (b.d - 4); if (Math.abs(x - b.x) > 4 && free(x, z, 2.4)) T.push([x, z, 0.5 + r() * 0.3, r() < 0.25 ? 1 : 0]); }
  for (const [x, z] of [[-84, -70], [-76, -70], [-20, -70], [-12, -70], [-84, -14], [-76, -14], [-20, -14], [-12, -14], [34, -48], [62, -48], [34, -34], [62, -34]]) if (free(B.x + x * CS, B.z + z * CS, 1.5)) T.push([B.x + x * CS, B.z + z * CS, 0.9, 0]);
  for (const c of [-192, -96, 0, 96]) for (const z of [-250, -190, -102, 40, 104, 175, 245]) T.push([A.x + (c + 48.8) * CS, A.z + z * CS, 1, 0]);
  return T;
})();

// ---- where people live, work and find power ----
export const home = (ward, i) => { // a parking place on the street outside, and the way it faces
  const W = CITIES[ward], z = W.z + (ward === 0 ? -82 : 62) * CS, k = i % 24, east = k % 2 === 0; return [W.x - 110 + ((k / 2) | 0) * 17.5 + (k > 11 ? 14 : 0), z + (east ? 2.4 : -2.4), east ? Math.PI / 2 : -Math.PI / 2];
};
const jobs = LOTS.filter((b) => b.t === 'rozgar');
export const PLACES = [
  ['Old Quarter Square', 0, 0, -82], ['Bus Station', 0, -79, 2], ['Old Bazaar', 0, 44, 2], ['City Hall', 1, -48, -2.6], ['Colony Market', 1, 48, 3], ['Colony Gate', 1, 48, 62], ['Glass Tower', 2, -72, 3], ['Palm Gardens', 2, 48, 62], ['Sky Plaza', 2, 70, 3], ['Tin Lanes', 0, 144, 207], ['Pump Corner', 0, -144, -206], ['Lake Towers', 1, 144, -206], ['Colony Park', 1, -144, 124], ['Marble Row', 2, -144, -124], ['Skyline Square', 2, 144, 206],
  ['Master Garage', -60, 206], ['Sand Pit', -330, 330], ['Summit Station', 398, -380], ['Jungle Village', -590, 380], ['Hilltop Farm', 214, 560], ['Stone Quarry', 4, -200], ['North Woods', -250, -370],
  ['Ford Crossing', -925, -230], ['Hill Camp', -420, -826], ['Pine Pass', 866, -520], ['Lake View', 600, 556], ['South Farms', 420, 946], ['Red Ridge', -520, 936], ['Sunset Beach', -60, 1284], ['Fishing Bay', 680, 1284],
].map((p, i) => (p.length === 4 ? { i, name: p[0], city: true, c: p[1], x: CITIES[p[1]].x + p[2] * CS, z: CITIES[p[1]].z + p[3] * CS } : { i, name: p[0], city: false, c: -1, x: p[1], z: p[2] }));
export const CENTRES = jobs.map((b) => ({ c: b.c, x: b.x + Math.sin(b.yaw) * 7.5 * CS, z: b.z + Math.cos(b.yaw) * 7.5 * CS })); // the pavement outside each job centre
export const HALL = { x: CITIES[1].x - 48 * CS, z: CITIES[1].z - 14 * CS }; // the city hall's steps
export const GARAGES = [[-97, 226], [CITIES[0].x + CW + 34, CITIES[0].z - 24], [CITIES[1].x - CW - 35, CITIES[1].z - 24], [CITIES[2].x - 58, CITIES[2].z + CD + AVE.l - 34]].map(([x, z], i) => ({ i, x, z }));
export const KINDS = {
  dak: { name: 'Parcel run', rate: 0.5, veh: null }, tiffin: { name: 'Lunch delivery', rate: 0.62, veh: ['bike', 'hatch', 'rancher'] }, sawari: { name: 'Taxi ride', rate: 0.6, veh: ['car', 'hatch', 'suv', 'bus', 'nomad', 'regent', 'hyper', 'metro'] },
  maal: { name: 'Haul bricks and sand', rate: 1.05, veh: ['truck', 'rancher', 'hauler'] }, baarat: { name: 'Wedding party by bus', rate: 1.0, veh: ['bus', 'metro'] }, dawai: { name: 'Medicine to the hills', rate: 0.85, veh: ['suv', 'bike', 'truck', 'rancher', 'nomad', 'regent'] },
};
export const POWERS = [
  { name: 'THREADLINE', what: 'Swings on a line and climbs walls', x: 4, z: -206, hint: 'Near the Stone Quarry', jobs: 12, cost: 40000, color: 0x0f7a68, color2: 0x1b1e24, glow: 0x2fe0c0 },
  { name: 'SKYWARD', what: 'Flies in waves, burns with the eyes and lifts trucks', x: 398, z: -372, hint: 'On the summit', jobs: 25, cost: 90000, color: 0x15171c, color2: 0xe0a92c, glow: 0xffa53a },
  { name: 'VOLT', what: 'Runs like lightning and shakes the ground', x: -452, z: 352, hint: 'Out in the dunes', jobs: 18, cost: 60000, color: 0xcfd6dc, color2: 0xc9690f, glow: 0xffe640 },
];
