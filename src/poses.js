// Body poses for the powers, as joint angles in radians: swinging, leaping,
// falling, flying, landing. Walking and running are captured motion instead.
// x turns forward and back (a limb forward is negative, a knee bends positive),
// Z turns out to the side. Poses are written for a busy side (w: the hand on the
// line, the leading leg) and a free side (f), then put on left and right.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const P = (o) => ({ sx: 0, sy: 0, sz: 0, nx: 0, ny: 0, wH: 0, wZ: 0.04, wK: 0.1, wA: 0.5, fH: 0, fZ: 0.04, fK: 0.1, fA: 0.5, wS: -2.9, wSz: 0.1, wE: -0.1, fS: 0, fSz: 0.4, fE: -0.4, ...o });

// key poses along the arc: -1 behind the hold, 0 under it, +1 at the far top
const SWING = [
  [ // one hand, legs trail and then kick through
    [-1.0, P({ sx: -0.30, sy: 0.30, sz: 0.12, nx: -0.30, wH: 0.42, wK: 0.55, fH: 0.62, fK: 1.05, fS: 0.55, fSz: 0.75, fE: -0.45, wE: -0.12 })],
    [-0.5, P({ sx: -0.20, sy: 0.22, sz: 0.10, nx: -0.28, wH: 0.22, wK: 0.30, fH: 0.42, fK: 0.70, fS: 0.60, fSz: 0.55, fE: -0.30, wE: -0.04 })],
    [0.0, P({ sx: 0.10, sy: 0.10, sz: 0.04, nx: -0.18, wH: -0.35, wK: 0.22, fH: -0.05, fK: 0.50, fS: 0.15, fSz: 0.60, fE: -0.35, wE: -0.03 })],
    [0.5, P({ sx: 0.28, sy: -0.12, sz: 0.06, nx: -0.12, wH: -1.20, wK: 0.40, fH: -0.70, fK: 1.15, fS: -0.75, fSz: 0.75, fE: -0.55, wE: -0.45 })],
    [1.0, P({ sx: 0.22, sy: -0.30, sz: 0.02, nx: -0.25, wH: -1.50, wK: 1.75, fH: -0.45, fK: 1.35, fS: -1.80, fSz: 0.50, fE: -0.50, wE: -1.10 })],
  ],
  [ // scissor: one leg folded behind, the other stretched ahead
    [-1.0, P({ sx: -0.25, sy: 0.45, sz: 0.18, nx: -0.25, ny: -0.2, wH: 0.55, wK: 1.30, fH: 0.15, fK: 0.25, fS: 0.35, fSz: 1.15, fE: -0.25 })],
    [-0.4, P({ sx: -0.15, sy: 0.40, sz: 0.16, nx: -0.22, ny: -0.2, wH: 0.50, wK: 1.45, fH: -0.10, fK: 0.15, fS: 0.30, fSz: 1.05, fE: -0.20, wE: -0.04 })],
    [0.1, P({ sx: 0.02, sy: 0.30, sz: 0.12, nx: -0.15, ny: -0.1, wH: 0.25, wK: 1.50, fH: -0.75, fK: 0.12, fS: 0.10, fSz: 0.90, fE: -0.25, wE: -0.03 })],
    [0.6, P({ sx: 0.20, sy: 0.05, sz: 0.06, nx: -0.15, wH: -0.50, wK: 1.60, fH: -1.35, fK: 0.25, fS: -0.50, fSz: 0.95, fE: -0.30, wE: -0.50 })],
    [1.0, P({ sx: 0.25, sy: -0.25, nx: -0.25, wH: -1.30, wK: 1.80, fH: -1.10, fK: 0.80, fS: -1.60, fSz: 0.60, fE: -0.45, wE: -1.00 })],
  ],
  [ // both hands on the line, legs together in a long pike
    [-1.0, P({ sx: -0.38, nx: -0.30, wH: 0.55, wK: 0.80, fH: 0.48, fK: 0.75, fE: -0.15, fS: -2.9, fSz: 0.1 })],
    [-0.5, P({ sx: -0.28, nx: -0.30, wH: 0.38, wK: 0.40, fH: 0.32, fK: 0.35, fE: -0.06, wE: -0.05, fS: -2.9, fSz: 0.1 })],
    [0.0, P({ sx: 0.05, nx: -0.15, wH: -0.40, wK: 0.12, fH: -0.34, fK: 0.16, fE: -0.05, wE: -0.04, fS: -2.9, fSz: 0.1 })],
    [0.5, P({ sx: 0.35, nx: -0.10, wH: -1.45, wK: 0.18, fH: -1.35, fK: 0.28, fE: -0.60, wE: -0.55, fS: -2.9, fSz: 0.1 })],
    [1.0, P({ sx: 0.45, nx: -0.20, wH: -1.95, wK: 2.00, fH: -1.85, fK: 1.95, fE: -1.20, wE: -1.15, fS: -2.7, fSz: 0.1 })],
  ],
];
const blend = {};
function along(keys, t) { // a smooth curve through the key poses
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const a = keys[Math.max(0, i - 1)][1], b = keys[i][1], c = keys[i + 1][1], d = keys[Math.min(keys.length - 1, i + 2)][1], k = clamp((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), 0, 1), k2 = k * k, k3 = k2 * k;
  for (const n in b) blend[n] = 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k2 + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k3); return blend;
}
// rising out of a swing or a jump
const LEAP = [
  P({ sx: 0.12, sy: -0.2, nx: -0.15, wH: -1.45, wK: 1.55, fH: 0.35, fK: 0.75, wS: -1.0, wSz: 0.75, wE: -0.6, fS: 0.45, fSz: 0.85, fE: -0.5 }),
  P({ sx: -0.32, nx: -0.15, wH: 0.45, wK: 1.35, fH: 0.30, fK: 1.15, wS: 0.35, wSz: 0.62, wE: -0.55, fS: 0.30, fSz: 0.68, fE: -0.50 }),
  P({ sx: 0.10, sy: 0.35, sz: 0.15, nx: -0.1, wH: -1.10, wZ: 0.35, wK: 0.35, fH: 0.50, fZ: 0.15, fK: 1.30, wS: -0.4, wSz: 0.8, wE: -0.4, fS: -0.7, fSz: 0.6, fE: -0.7 }),
];
export const TRICKS = [
  { name: 'Front tuck', axis: 'x', turns: 1, time: 0.62, pose: P({ sx: 0.6, nx: 0.35, wH: -2.1, wK: 2.3, fH: -2.0, fK: 2.25, wS: -1.1, wSz: 0.25, wE: -1.5, fS: -1.1, fSz: 0.25, fE: -1.5 }) },
  { name: 'Corkscrew', axis: 'y', turns: 2, time: 0.75, pose: P({ sx: -0.1, wH: 0.05, wK: 0.08, fH: 0.15, fK: 0.25, wA: 0.9, fA: 0.9, wS: -0.5, wSz: 0.15, wE: -1.9, fS: -0.5, fSz: 0.15, fE: -1.9 }) },
  { name: 'Layout backflip', axis: 'x', turns: -1, time: 0.78, pose: P({ sx: -0.42, nx: -0.45, wH: 0.35, wK: 0.2, fH: 0.28, fK: 0.35, wA: 0.9, fA: 0.9, wS: -0.2, wSz: 1.45, wE: -0.1, fS: -0.2, fSz: 1.45, fE: -0.1 }) },
  { name: 'Side flip', axis: 'z', turns: 1, time: 0.7, pose: P({ sx: 0.35, wH: -1.0, wZ: 0.75, wK: 0.5, fH: -1.2, fZ: 0.6, fK: 1.2, wS: -0.9, wSz: 1.0, wE: -0.5, fS: -0.9, fSz: 0.5, fE: -1.2 }) },
  { name: 'Double tuck', axis: 'x', turns: 2, time: 0.95, pose: P({ sx: 0.75, nx: 0.4, wH: -2.3, wK: 2.45, fH: -2.25, fK: 2.4, wS: -1.25, wSz: 0.2, wE: -1.6, fS: -1.25, fSz: 0.2, fE: -1.6 }) },
];
export const spin = (t) => { const e = t * t * t * (t * (6 * t - 15) + 10); return e * 0.75 + t * 0.25; };
// the great leap: split stride, one knee driven up, a tuck, then arms wide coming down
const BIG = [
  P({ sx: 0.25, nx: -0.2, wH: -1.25, wK: 0.35, wA: 0.3, fH: 0.55, fK: 1.05, fA: 0.6, wS: 0.8, wSz: 0.25, wE: -0.6, fS: -1.2, fSz: 0.25, fE: -0.9 }),
  P({ sx: 0.05, nx: -0.35, wH: -1.65, wK: 2.0, fH: 0.15, fK: 0.35, fA: 0.8, wS: -2.4, wSz: 0.6, wE: -0.3, fS: -0.4, fSz: 1.1, fE: -0.4 }),
  P({ sx: 0.35, nx: -0.45, wH: -1.7, wK: 2.15, wA: 0.4, fH: -1.55, fK: 2.1, fA: 0.4, wS: -0.9, wSz: 0.95, wE: -0.45, fS: -0.9, fSz: 0.95, fE: -0.45 }),
  P({ sx: 0.15, nx: -0.35, wH: -0.95, wK: 1.15, wA: 0.4, fH: 0.35, fK: 0.65, fA: 0.6, wS: -0.35, wSz: 0.75, wE: -0.5, fS: 0.25, fSz: 0.7, fE: -0.5 }),
];

const L1 = 0.4, L2 = 0.395, HIP = 0.895;
// p: { u (what the state sends: phase, progress or push), v (speed), vy, c (clock), hand (+1 left, -1 right) }
// returns [joint angles, how quickly to take them up, feet on the ground?]
export function pose(name, p) {
  const g = {}, s = /^(swing|leap)R/.test(name) ? -1 : 1, c = p.c, v = p.v, u = p.u, wind = smooth(8, 40, v), f1 = Math.sin(c * 9.5), f2 = Math.sin(c * 7.3 + 1.1), f3 = Math.sin(c * 11.7 + 2.3), L = (k) => (n, x) => { g[n] = lerp(g[n] || 0, x, k); };
  const use = (q, k = 1) => { const w = s > 0 ? 'l' : 'r', f = s > 0 ? 'r' : 'l', put = L(k); put('spineX', q.sx); put('spineY', q.sy * s); put('spineZ', -q.sz * s); put('neckX', q.nx); put('neckY', q.ny * s); for (const [a, b, d] of [[w, 'w', s], [f, 'f', -s]]) { put(a + 'Hip', q[b + 'H']); put(a + 'HipZ', q[b + 'Z'] * d); put(a + 'Kn', q[b + 'K']); put(a + 'An', q[b + 'A']); put(a + 'Sh', q[b + 'S']); put(a + 'ShZ', q[b + 'Sz'] * d); put(a + 'El', q[b + 'E']); } };
  const set = (o, k = 1) => { const put = L(k); for (const n in o) put(n, o[n]); };
  const stand = (H, zl, zr, hl = 0, hr = 0) => { for (const [k, z, h] of [['l', zl, hl], ['r', zr, hr]]) { const y = H - 0.1 - h * 0.1, D = Math.min(L1 + L2 - 0.002, Math.hypot(y, z)), kn = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1)), hp = -(Math.atan2(z, y) + Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1))); g[k + 'Hip'] = hp; g[k + 'Kn'] = kn; g[k + 'An'] = -(hp + kn) + h; g[k + 'Toe'] = -h * 0.8; } g.bodyY = H - HIP; };
  if (name.startsWith('swing')) {
    const q = along(SWING[+name[6]], clamp(u, -1, 1)), w = 0.05 * smooth(14, 36, v); use(q); g.lKn += w * Math.sin(c * 10.3); g.rKn += w * Math.sin(c * 8.7 + 2); g.lHip += w * 0.6 * Math.sin(c * 7.9 + 1); g.rHip += w * 0.6 * Math.sin(c * 9.1); return [g, 10];
  }
  if (name.startsWith('leap')) { // rising, then reaching up for the next hold
    use(LEAP[+name[5]]); const r = smooth(0.1, 0.6, u), w = s > 0 ? 'l' : 'r'; if (r) { const k = L(r); k(w + 'Sh', -2.5); k(w + 'ShZ', 0.3 * s); k(w + 'El', -0.5); } return [g, 9];
  }
  if (name.startsWith('trick')) { use(TRICKS[+name[5]].pose); const o = smooth(0.72, 1, u); if (o) use(LEAP[1], o * 0.8); return [g, 16]; }
  switch (name) {
    case 'fall': // belly down on the wind, arms and legs spread
      set({ spineX: -0.34, neckX: -0.5, lHip: 0.28 + 0.06 * f1 * wind, lKn: 0.85 + 0.14 * f2 * wind, lHipZ: 0.12, lAn: 0.6, rHip: 0.34 + 0.06 * f3 * wind, rKn: 1.1 + 0.14 * f1 * wind, rHipZ: -0.12, rAn: 0.6, lSh: -0.75 + 0.08 * f3 * wind, lShZ: 0.82 + 0.07 * f1 * wind, lEl: -0.95 + 0.1 * f2 * wind, rSh: -0.75 + 0.08 * f2 * wind, rShZ: -0.82 - 0.07 * f3 * wind, rEl: -0.95 + 0.1 * f1 * wind }); return [g, 6];
    case 'dive': { const q = 0.025 * wind; set({ spineX: -0.08, spineZ: 0.02 * f1, neckX: -0.55, lHip: 0.06 + q * f1, lKn: 0.08 + q * f2, lHipZ: 0.015, lAn: 1, rHip: 0.02 + q * f3, rKn: 0.28 + q * f1, rHipZ: -0.015, rAn: 1, lSh: 0.42 + q * f2, lShZ: 0.3, lEl: -0.12, rSh: 0.42 + q * f3, rShZ: -0.3, rEl: -0.12 }); return [g, 8]; }
    case 'burst': case 'zip': { // both lines out, then the body is hauled through between the arms
      const k = name === 'zip' ? smooth(0.05, 0.25, u) : smooth(0.1, 0.34, u); set({ spineX: lerp(0.3, -0.22, k), neckX: -0.35, lHip: lerp(-0.8, 0.35, k), lKn: lerp(1.3, 0.3, k), rHip: lerp(-0.5, 0.5, k), rKn: lerp(1.1, 0.7, k), lAn: 0.8, rAn: 0.8, lHipZ: 0.05, rHipZ: -0.05, lSh: lerp(-1.7, -0.3, name === 'zip' ? k * 0.5 : k), rSh: lerp(-1.7, -0.3, name === 'zip' ? k * 0.5 : k), lShZ: 0.2, rShZ: -0.2, lEl: lerp(-0.1, -1.2, k), rEl: lerp(-0.1, -1.2, k) }); return [g, 15]; }
    case 'cling': set({ lSh: -2.5, rSh: -1.9, lShZ: 0.45, rShZ: -0.6, lEl: -0.7, rEl: -1, lHip: -1.45, rHip: -0.75, lKn: 1.9, rKn: 1.45, lHipZ: 0.5, rHipZ: -0.4, lAn: 0.1, rAn: 0.2, spineX: 0.15 + 0.02 * Math.sin(c * 1.6), neckX: -0.35, neckY: 0.5 * Math.sin(c * 0.6) }); return [g, 12];
    case 'perch': { const b = Math.sin(c * 1.6); stand(0.4 + 0.008 * b, 0.2, 0.1, 0.35, 0.5); set({ lHipZ: 0.5, rHipZ: -0.55, spineX: 0.7 + 0.015 * b, neckX: -0.55, neckY: 0.18 * Math.sin(c * 0.5), lSh: -0.75, lShZ: 0.28, lEl: -0.75, rSh: -1, rShZ: -0.12, rEl: -0.12 }); return [g, 12, 1]; }
    case 'roll': use(TRICKS[0].pose); return [g, 22];
    case 'slide': { const k = smooth(0, 0.18, u); stand(0.88, 0.16, -0.02); set({ bodyY: -0.6, spineX: -0.55, neckX: 0.45, lHip: -1.35, lKn: 0.12, lAn: 0.3, rHip: -0.55, rKn: 1.7, rAn: 0.2, lSh: -0.9, lShZ: 0.55, lEl: -0.6, rSh: 0.55, rShZ: -0.65, rEl: -0.15 }, k); return [g, 16, 1]; }
    case 'skid': stand(0.66, 0.5, 0.12, -0.1, 0.25); set({ lHipZ: 0.12, rHipZ: -0.2, pelvisY: -0.35, spineY: 0.1, spineX: 0.3, neckX: -0.05, neckY: 0.25, lSh: -0.5, lShZ: 0.7, lEl: -0.6, rSh: 0.7, rShZ: -0.75, rEl: -0.4 }); return [g, 14, 1];
    case 'charge': stand(0.86 - 0.34 * u, 0.2, -0.1, 0, 0.25 * u); set({ lHipZ: 0.1 + 0.15 * u, rHipZ: -0.1 - 0.15 * u, spineX: 0.1 + 0.55 * u, neckX: -0.05 - 0.45 * u, lSh: 0.1 + 0.8 * u, rSh: 0.1 + 0.8 * u, lShZ: 0.25 + 0.25 * u, rShZ: -0.25 - 0.25 * u, lEl: -0.35, rEl: -0.35 }); return [g, 14, 1];
    case 'heroland': stand(0.46, 0.3, -0.28, 0, 1); set({ lHipZ: 0.22, rHipZ: -0.18, spineX: 0.72, spineY: 0.2, neckX: -0.5 + 0.35 * (1 - smooth(0.25, 0.5, u)), rSh: -0.95, rShZ: 0.08, rEl: -0.08, lSh: 0.85, lShZ: 1, lEl: -0.2 }); return [g, 22, 1];
    case 'wide': { const k = smooth(0.15, 0.6, u), z = 0.6; stand(lerp(0.66, 0.8, k) / Math.cos(z) * 0.86, 0.12, 0.02, 0.1, 0.15); set({ bodyY: lerp(0.6, 0.72, k) - HIP, lHipZ: z, rHipZ: -z, spineX: 0.3 - 0.1 * k, neckX: -0.42 + 0.1 * k, lSh: 0.25, rSh: 0.25, lShZ: 0.6, rShZ: -0.6, lShY: -0.2, rShY: 0.2, lEl: -0.35, rEl: -0.35, lWr: 0.3, rWr: 0.3 }); return [g, 20, 1]; }
    case 'bigleap': { const a = u < 0.3 ? [0, 1, smooth(0, 0.3, u)] : [1, 2, smooth(0.3, 0.75, u)], q = {}, r = smooth(1, 9, -p.vy); for (const n in BIG[0]) q[n] = lerp(lerp(BIG[a[0]][n], BIG[a[1]][n], a[2]), BIG[3][n], r); use(q); g.rKn += 0.04 * Math.sin(c * 4.5); return [g, 11]; }
    case 'dash': set({ spineX: 0.2, neckX: -0.35, lHip: -1.45, lKn: 1.7, rHip: 0.5, rKn: 0.55, lAn: 0.5, rAn: 0.6, lSh: 0.45, rSh: 0.45, lShZ: 1.1, rShZ: -1.1, lEl: -0.3, rEl: -0.3, lHipZ: 0.08, rHipZ: -0.08 }); return [g, 14];
    case 'glide': { const f = Math.sin(c * 3.1) * 0.05; set({ spineX: -0.12, spineZ: f, neckX: -0.35, lHip: 0.14, rHip: 0.04, lKn: 0.42 + f, rKn: 0.14, lHipZ: 0.05, rHipZ: -0.05, lAn: 0.95, rAn: 1, lSh: 0.42 + f, rSh: 0.42 - f, lShZ: 0.5, rShZ: -0.5, lEl: -0.22, rEl: -0.22 }); g.neckX -= clamp(p.lean * 0.6, 0, 0.8); return [g, 7]; }
    case 'slam': set({ spineX: 0.35, spineY: 0.25, neckX: 0.1, lHip: -1.1, lKn: 1.7, rHip: -0.2, rKn: 1.1, lAn: 0.5, rAn: 0.6, rSh: -0.5, rShZ: 0.1, rEl: -0.1, lSh: 0.9, lShZ: 0.9, lEl: -0.5 }); return [g, 14];
    case 'wave': { // one arm is drawn far back, then thrown forward: the push that sends the wave. The other stays by the side
      const b = smooth(0, 0.2, u) * (1 - smooth(0.26, 0.42, u)), f = smooth(0.26, 0.42, u) * (1 - smooth(0.68, 0.95, u)); Object.assign(g, pose('fly', { ...p, u: Math.min(1, v / 50) })[0]);
      set({ rSh: 1.15, rShZ: -0.42, rEl: -0.35, rWr: 0.4, spineX: -0.2, spineY: -0.4, neckX: -0.25, lHip: 0.1, lKn: 0.5, rHip: 0.02, rKn: 0.3 }, b); set({ lSh: 0.35, lShZ: 0.14, lEl: -0.2, rSh: -2.6, rShZ: -0.1, rEl: -0.06, rWr: -0.3, spineX: 0.06, spineY: 0.3, neckX: -0.45, lHip: 0.08, lKn: 0.1, rHip: 0.06, rKn: 0.06, lAn: 1, rAn: 1 }, f); return [g, 22]; }
    case 'fly': { // standing on the air; leaning into it with speed, arms out and back; swept straight when fast
      const go = smooth(3, 22, v), bst = clamp(u, 0, 1), cl = clamp(p.vy / 14, -1, 1), rise = Math.max(0, cl), sink = Math.max(0, -cl), q = 0.035 * smooth(15, 65, v), a = Math.sin(c * 8.3), b1 = Math.sin(c * 6.1 + 1.3), d = Math.sin(c * 10.7 + 2.1), b = Math.sin(c * 1.9), b2 = Math.sin(c * 1.3 + 0.7);
      set({ spineX: 0.04 + 0.02 * b, spineZ: 0.02 * b2, neckX: -0.05, lHip: -0.42 + 0.06 * b, lKn: 0.78 + 0.08 * b, lAn: 0.65, lHipZ: 0.07, rHip: -0.06 - 0.04 * b, rKn: 0.24, rAn: 0.75, rHipZ: -0.05, lSh: 0.08 + 0.04 * b2, lShZ: 0.26 + 0.04 * b, lEl: -0.45, rSh: 0.12 - 0.04 * b2, rShZ: -0.26 - 0.04 * b, rEl: -0.5, lWr: 0.25, rWr: 0.25 });
      set({ spineX: -0.05, lHip: 0.14 + q * a, lKn: 0.45 + q * b1, lAn: 0.95, lHipZ: 0.05, rHip: 0.03 + q * d, rKn: 0.12 + q * a, rAn: 1, rHipZ: -0.04, lSh: 0.38 + q * b1, lShZ: 0.4, lEl: -0.26, rSh: 0.38 + q * d, rShZ: -0.4, rEl: -0.3 }, go); const k = bst * go, w = 1.6 * q; set({ spineX: -0.1, lHip: 0.06 + w * a, lKn: 0.14 + w * b1, rHip: 0.04 + w * d, rKn: 0.06 + w * a, lHipZ: 0.02, rHipZ: -0.02, lSh: 0.45 + w * d, lShZ: 0.24, lEl: -0.12, rSh: 0.45 + w * b1, rShZ: -0.24, rEl: -0.12 }, k);
      set({ lHip: 0.04, lKn: 0.12, rHip: 0.02, rKn: 0.06, lAn: 1, rAn: 1, lSh: 0.2, lShZ: 0.3, lEl: -0.15, rSh: 0.2, rShZ: -0.3, rEl: -0.15, neckX: -0.3 }, rise * (1 - 0.5 * go)); set({ lHip: -0.8, lKn: 1.15, rHip: -0.55, rKn: 0.95, lHipZ: 0.14, rHipZ: -0.12, lSh: 0.1, lShZ: 0.5, lEl: -0.5, rSh: 0.14, rShZ: -0.5, rEl: -0.5, neckX: 0.18 }, sink * (1 - 0.6 * go)); g.neckX -= clamp(p.lean * 0.78, 0, 1); return [g, 8]; }
  }
  return null;
}
