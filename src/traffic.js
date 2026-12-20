import { CITIES, NS, EW, LOTS, CW, CD, GATES } from './city.js';
import { boxesOf } from './solids.js';
import { rng, clamp } from './noise.js';
import { WHO } from './people.js';
import { SPECS } from './specs.js';

// Life in the streets. Every vehicle and passer-by follows a fixed round by the
// shared clock, so all players see the same ones; each player's own machine only
// lets them wait, step aside or run. Vehicles keep left and go round a block with
// the block on their left, buses round the whole city the other way on the outer
// lane, so no two rounds ever cross.

const PAINT = { hatch: [0xd8d5ca, 0x8c1d18, 0x2b4a78, 0x9a9da0, 0xc9a227, 0x35583f], suv: [0x2c3034, 0xe9e7e0, 0x4a2a22, 0x2b3646, 0x6d7276], car: [0xb3261c, 0xf2f0ea, 0x1b2b4a, 0x2a2c30], bus: [0xb3261c, 0x2f6d9b, 0xe0a52c], truck: [0x4d5640, 0xb5651d, 0x2f5fa8], cycle: [0xffffff], bike: [0x15171a, 0x8c1d18, 0x2b4a78], rancher: [0x2b4a78, 0x7a2018, 0xb9b4a6, 0x3d4a3a], nomad: [0x6b6f52, 0xb8a888, 0x2c3034, 0x8c3b1d], regent: [0x0c0d0f, 0xe9e7e0, 0x1c2430, 0x3a0d12], hyper: [0x0b1a4a, 0xb3110c, 0xe8e8ea, 0x101114, 0xd98a00], metro: [0x2f6d9b, 0x2f7a4d, 0xd9d6cc], hauler: [0xb3261c, 0x1f4f8f, 0xe9e6dc] };
const RIDE = [['cycle', 'bike', 'cycle', 'cycle', 'bike', 'cycle'], ['hatch', 'bike', 'suv', 'rancher', 'nomad', 'hatch'], ['regent', 'hyper', 'nomad', 'regent', 'car', 'hyper']], KEEP = { low: 0.45, med: 0.75, high: 1 }, PACE = { stroll: 1.2, walk: 1.68, run: 3.91, sprint: 7.09 };

// points walked at speeds p[2]: smooth the speeds, then note when each is reached
function timed(P) {
  const n = P.length, far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 0; i < n * 2; i++) { const a = P[i % n], b = P[(i + 1) % n]; b[2] = Math.min(b[2], Math.sqrt(a[2] ** 2 + 3 * far(a, b))); }
  for (let i = n * 2; i > 0; i--) { const a = P[i % n], b = P[(i - 1) % n]; b[2] = Math.min(b[2], Math.sqrt(a[2] ** 2 + 3.5 * far(a, b))); }
  let t = 0, s = 0; const T = [], D = []; for (let i = 0; i < n; i++) { T.push(t); D.push(s); const b = P[(i + 1) % n], d = far(P[i], b); s += d; t += (2 * d) / (P[i][2] + b[2]); } return { P, T, D, time: t, len: s };
}
// a rounded rectangle from its -x side towards +z, as points about a metre apart
function round(x0, x1, z0, z1, r, v, vc, flip) {
  const P = [], H = Math.PI / 2, arc = (cx, cz, a0, a1) => { const n = Math.max(3, Math.round((Math.abs(a1 - a0) * r) / 0.8)); for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; P.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, vc]); } };
  const line = (ax, az, bx, bz) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az))); for (let i = 1; i < n; i++) P.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, v]); };
  line(x0, z0 + r, x0, z1 - r); arc(x0 + r, z1 - r, 2 * H, H); line(x0 + r, z1, x1 - r, z1); arc(x1 - r, z1 - r, H, 0); line(x1, z1 - r, x1, z0 + r); arc(x1 - r, z0 + r, 0, -H); line(x1 - r, z0, x0 + r, z0); arc(x0 + r, z0 + r, -H, -2 * H); if (flip) P.reverse(); return P;
}
// place on a round at time t: x, z, heading, speed, and the turn ahead
function along(L, t, o) {
  const N = L.T.length; t = ((t % L.time) + L.time) % L.time; let a = 0, b = N - 1; while (a < b) { const m = (a + b + 1) >> 1; if (L.T[m] <= t) a = m; else b = m - 1; }
  const p = L.P[a], q = L.P[(a + 1) % N], u = L.P[(a + 2) % N], w = L.P[(a + N - 1) % N], t1 = a + 1 < N ? L.T[a + 1] : L.time, k = clamp((t - L.T[a]) / (t1 - L.T[a] || 1), 0, 1); o.x = p[0] + (q[0] - p[0]) * k; o.z = p[1] + (q[1] - p[1]) * k; o.v = p[2] + (q[2] - p[2]) * k;
  const h0 = Math.atan2(q[0] - w[0], q[1] - w[1]), h1 = Math.atan2(u[0] - p[0], u[1] - p[1]), dh = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); o.yaw = h0 + dh * k; o.bend = dh; return o;
}

export class Traffic {
  constructor(ground, R, world, groups, level, fleets, crowd) {
    Object.assign(this, { ground, R, world, fleets, crowd, cars: [], folk: [], parked: [], was: true }); const keep = KEEP[level] ?? 1; this.reach = { low: 130, med: 220 }[level] || 320; this.folkReach = { low: 70, med: 130 }[level] || 200; for (const C of CITIES) this.fill(C, keep);
    this.pool = [...Array(6)].map(() => { const b = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -800, 0)), c = world.createCollider(R.ColliderDesc.cuboid(0.9, 0.6, 2).setCollisionGroups(groups).setFriction(0.4), b); return { b, c, car: null }; });
  }
  fill(C, keep) {
    const r = rng(500 + C.i * 17), g0 = this.ground.height(C.x, C.z), near = boxesOf(this.ground).filter((b) => Math.abs(b.x - C.x) < CW + 8 && Math.abs(b.z - C.z) < CD + 190 && b.y - b.hy < g0 + 1.6 && b.y + b.hy > g0 + 0.42), grid = new Map(); for (const b of near) { const e = Math.hypot(b.hx, b.hz) + 1; for (let i = Math.floor((b.x - e) / 12); i <= (b.x + e) / 12; i++) for (let j = Math.floor((b.z - e) / 12); j <= (b.z + e) / 12; j++) { const k = i * 4096 + j; let q = grid.get(k); if (!q) grid.set(k, (q = [])); q.push(b); } } const hit = (x, z, m) => (grid.get(Math.floor(x / 12) * 4096 + Math.floor(z / 12)) || []).some((b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.hx + m && Math.abs(dx * s + dz * c) < b.hz + m; });
    (this.hits ||= [])[C.i] = hit; const car = (kind, L, at) => this.cars.push({ kind, L, at, paint: PAINT[kind][(r() * PAINT[kind].length) | 0], lag: 0, side: 0, want: 0, hold: 0, go: 1, pass: 0, panic: 0, spin: 0, honk: 0, o: {}, c: C.i, hx: SPECS[kind].size[0] / 2, hz: SPECS[kind].size[2] / 2 });
    let n = 0; for (let a = 0; a < NS.length - 1; a++) for (let k = 0; k < EW.length - 1; k++) {
      const [c0, w0] = NS[a], [c1, w1] = NS[a + 1], [e0, u0] = EW[k], [e1, u1] = EW[k + 1], L = timed(round(C.x + c0 + w0 / 4, C.x + c1 - w1 / 4, C.z + e0 + u0 / 4, C.z + e1 - u1 / 4, 4.6, C.i === 0 ? 5.5 : 8, 3.4)), m = Math.max(1, Math.round((1 + ((a + k) % 2) + (L.len > 300 ? 1 : 0)) * keep)), p0 = r(); for (let i = 0; i < m; i++) car(RIDE[C.i][n++ % 6], L, ((i + p0) / m) * L.time);
      // people on the pavement round the same block, both ways, stepping round whatever stands there
      const off = C.i === 0 ? -0.65 : 1.6, X0 = C.x + c0 + w0 / 2 + off, X1 = C.x + c1 - w1 / 2 - off, Z0 = C.z + e0 + u0 / 2 + off, Z1 = C.z + e1 - u1 / 2 - off, mx = (X0 + X1) / 2, mz = (Z0 + Z1) / 2;
      for (const flip of [0, 1]) {
        const g = flip * 0.75 - 0.2, P = round(X0 + g, X1 - g, Z0 + g, Z1 - g, 1.2, 1.2, 1.2, flip), N = P.length;
        const sh = P.map(([x, z], i) => { const q = P[(i + 1) % N], l = Math.hypot(q[0] - x, q[1] - z) || 1; let nx = (q[1] - z) / l, nz = -(q[0] - x) / l; if (nx * (mx - x) + nz * (mz - z) < 0) { nx = -nx; nz = -nz; } for (const e of [0, 0.35, -0.35, 0.7, -0.7, -1.1, -1.5, 1.1, -2, -2.5]) if (!hit(x + nx * e, z + nz * e, 0.42)) return [nx * e, nz * e]; return [0, 0]; });
        const W = timed(P.map((p, i) => { let a2 = 0, b2 = 0; for (let j = -2; j <= 2; j++) { const s = sh[(i + j + N) % N]; a2 += s[0] / 5; b2 += s[1] / 5; } return [p[0] + a2, p[1] + b2, 1.2]; })), m2 = Math.max(1, Math.round((C.i === 2 ? 2 : 4) * keep)); for (let i = 0; i < m2; i++) this.person(C, r, { L: W, at: ((i + r()) / m2) * W.time });
      }
    }
    const O = timed(round(C.x + NS[0][0] - NS[0][1] / 4, C.x + NS.at(-1)[0] + NS.at(-1)[1] / 4, C.z + EW[0][0] - EW[0][1] / 4, C.z + EW.at(-1)[0] + EW.at(-1)[1] / 4, 7, 8, 4.2, true)), big = C.i === 2 ? ['metro', 'regent', 'hyper'] : C.i === 1 ? ['metro', 'hauler', 'bus']   : ['bike', 'cycle', 'cycle'], m = Math.max(2, Math.round(8 * keep)); for (let i = 0; i < m; i++) car(big[i % 3], O, (i / m) * O.time);
    // people standing: at shop fronts, round the fountains, by the water pump, at the bus stand
    const stand = (x, z, yaw, pose) => { if (!hit(x, z, 0.3) && r() < keep + 0.1) this.person(C, r, { x, z, yaw, pose }); }, pair = (x, z, a) => { if (hit(x, z, 0.75)) return; stand(x + Math.sin(a) * 0.48, z + Math.cos(a) * 0.48, a + Math.PI, 'talk'); stand(x - Math.sin(a) * 0.48, z - Math.cos(a) * 0.48, a, r() < 0.5 ? 'talk' : 'fold'); };
    for (const b of LOTS) {
      if (b.c !== C.i) continue; const s = Math.sin(b.yaw), c = Math.cos(b.yaw), at = (u, w) => [b.x + u * c + w * s, b.z - u * s + w * c];
      if (b.t === 'dukaan' || b.t === 'rozgar') { const q = r(); if (q < 0.3) pair(...at((r() - 0.5) * 4, b.d / 2 + 1.5), r() * 6.28); else if (q < 0.62) stand(...at(-1.4 + r(), b.d / 2 + 0.75), b.yaw + Math.PI, 'idle'); else if (q < 0.75) stand(...at(b.w / 2 - 0.8, b.d / 2 + 1.1), b.yaw + r(), 'phone'); }
      else if (b.t === 'fuhara') { const a = r() * 6.28, R = Math.max(b.w || 0, b.d || 0) / 2 + 1.6; if (r() < 0.8) pair(b.x + Math.sin(a) * R, b.z + Math.cos(a) * R, r() * 6.28); }
      else if (b.t === 'nal') { stand(b.x + 1.2, b.z + 0.7, -2, 'idle'); pair(b.x - 1.7, b.z - 1.2, 0.6); } else if (b.t === 'adda') for (const u of [-5, -1.5, 3, 5.5]) stand(...at(u, b.d / 2 - 0.2), b.yaw + (r() - 0.5), r() < 0.4 ? 'phone' : 'idle');
      else if (b.t === 'sachiv') { pair(...at(-9, 16), 1); pair(...at(8, 17), 2.4); stand(...at(2.6, 13.9), b.yaw, 'fold'); stand(...at(-2.6, 13.9), b.yaw, 'fold'); }
    }
    for (const b of LOTS) if (b.c === C.i && (b.t === 'ahata' || (C.i === 1 && b.t === 'makaan' && r() < 0.35))) for (const u of b.t === 'ahata' ? [-1.5, 1.5] : [0]) {
      if (b.t === 'ahata' && r() > 0.72 * keep + 0.15) continue; const s = Math.sin(b.yaw), c = Math.cos(b.yaw), w = b.t === 'ahata' ? b.d / 2 - 5 - r() * 3 : b.d / 2 + 3.2, side = b.t === 'ahata' ? 0 : Math.PI / 2, x = b.x + u * c + w * s, z = b.z - u * s + w * c, yaw = b.yaw + side + (r() < 0.3 ? Math.PI : 0), kind = RIDE[C.i][(r() * 6) | 0]; if (hit(x, z, 1.1)) continue;
      const h = SPECS[kind].size, fx = Math.sin(yaw), fz = Math.cos(yaw), e = h[2] * 0.3, y0 = this.ground.height(x + fx * e, z + fz * e), y1 = this.ground.height(x - fx * e, z - fz * e); this.parked.push({ kind, c: C.i, x, z, y: (y0 + y1) / 2, yaw, fx, fz, pitch: Math.atan2(y1 - y0, e * 2), hx: h[0] / 2, hz: h[2] / 2, paint: PAINT[kind][(r() * PAINT[kind].length) | 0] });
    }
    if (C.i === 2) for (const g of GATES) if (g.c === 2) for (const s of [-1, 1]) { const u = s * (g.w - 1.5), sn = Math.sin(g.yaw), cn = Math.cos(g.yaw), o = g.grand ? 1 : Math.sign((g.x - C.x) * sn + (g.z - C.z) * cn) || 1; this.person(C, r, { x: g.x + u * cn + o * 1.6 * sn, z: g.z - u * sn + o * 1.6 * cn, yaw: g.yaw + (o > 0 ? 0 : Math.PI), pose: 'fold', guard: 1, who: 'business_male_05' }); } // every gate of the rich city has its keepers
  }
  person(C, r, o) { const W = WHO[C.i]; let k = (r() * W.length) | 0; if (k === this.lastK) k = (k + 1) % W.length; this.lastK = k; this.folk.push({ who: W[k], c: C.i, seed: r() * 50, tint: r(), size: 0.95 + r() * 0.09, lag: 0, px: 0, pz: 0, run: 0, hp: o.guard ? 260 : 100, max: o.guard ? 260 : 100, down: 0, cross: 0, shot: 0, dist: r() * 50, st: {}, o: {}, gait: r() < 0.25 ? 'walk' : 'stroll', ...o }); }
  // something loud at p: people within r metres run, drivers hurry away
  scare(p, r) { for (const f of this.folk) if (f.cx !== undefined) { const d = Math.hypot(f.cx - p.x, f.cz - p.z); if (f.guard) { if (d < r) { f.ax = p.x; f.az = p.z; f.watch = 8; } } else if (d < r && f.hp > 0) { f.run = 5 + (f.seed % 4); f.ax = p.x; f.az = p.z + 0.01; } } for (const c of this.cars) if (c.x !== undefined && Math.hypot(c.x - p.x, c.z - p.z) < r) c.panic = 6; }
  // the nearest person along a ray; `head` when it meets the head
  ray(o, d, far) {
    let best = null; for (const f of this.folk) { if (f.cx === undefined || f.hp <= 0) continue; const x = f.cx - o.x, z = f.cz - o.z, along = x * d.x + z * d.z; if (along < -2 || x * x + z * z > (far + 3) ** 2) continue; const y0 = f.cy - o.y;
      for (const [y, r] of [[0.35, 0.24], [0.8, 0.27], [1.2, 0.29], [1.63, 0.17]]) { const h = y0 + y * f.size, a = x * d.x + h * d.y + z * d.z, m = Math.hypot(x - d.x * a, h - d.y * a, z - d.z * a); if (a > 0 && a < far && m < r && (!best || a < best.d)) best = { d: a, f, head: y > 1.5 }; } } return best;
  }
  // someone is hit from (x, z); true when that was the end of them
  hurt(f, n, x, z, mine) {
    if (f.hp <= 0) return false; f.hp = Math.max(0, f.hp - n); f.seen = 6; const l = Math.hypot(f.cx - x, f.cz - z) || 1; f.flinch = 0.25; if (f.guard) { if (mine) { f.cross = 25; f.shot = 0.6; } for (const g of this.folk) if (g.guard && g.hp > 0 && g.cx !== undefined && mine && Math.hypot(g.cx - f.cx, g.cz - f.cz) < 30) g.cross = 25; } else { f.run = 6; f.px += ((f.cx - x) / l) * 0.12; f.pz += ((f.cz - z) / l) * 0.12; } f.ax = x; f.az = z + 0.01;
    if (f.hp > 0) return false; f.down = 40; f.tip = 0; f.run = f.cross = 0; f.lie = [f.cx, f.cz, Math.atan2(x - f.cx, z - f.cz)]; return true;
  }
  close(x, z, r) { let b = null, e = r; for (const f of this.folk) if (f.cx !== undefined && f.hp > 0) { const d = Math.hypot(f.cx - x, f.cz - z); if (d < e) { e = d; b = f; } } return b; }
  // now: shared clock in seconds; me: what can be bumped into, as circles { x, z, r, v }
  update(dt, now, eye, me, night, sound) {
    const C = CITIES.find((c) => Math.abs(eye.x - c.x) < CW + this.reach && Math.abs(eye.z - c.z) < CD + (c.i === 2 ? 180 : 0) + this.reach), F = this.fleets, K = this.crowd;
    if (!C && !this.was) return; for (const k in F) F[k].begin(); K?.begin(); if (!C) { this.was = false; for (const k in F) F[k].end(); K?.end(); for (const p of this.pool) this.free(p); sound?.hum([]); return; } this.was = true;
    const on = [], loose = []; for (const c of this.cars) { // where each would be, less the time it has waited
      if (c.up && c.c === C.i) { if (this.tossed(c, dt, eye)) loose.push(c); continue; }
      if (c.c !== C.i) { c.x = undefined; continue; } const o = along(c.L, now + c.at - c.lag, c.o), d = Math.hypot(o.x - eye.x, o.z - eye.z); c.d = d; if (d > this.reach) { c.lag = c.side = c.want = c.hold = 0; c.go = 1; c.x = undefined; continue; }
      c.fx = Math.sin(o.yaw); c.fz = Math.cos(o.yaw); c.x = o.x + c.fz * c.side; c.z = o.z - c.fx * c.side; c.yaw = o.yaw + clamp((c.want - c.side) * 0.14, -0.35, 0.35); on.push(c);
    }
    for (const c of this.parked) if (c.up && c.c === C.i && this.tossed(c, dt, eye)) loose.push(c); for (const c of loose) if (!c.up.held && c.y < c.up.g + 1.5) me.push({ x: c.x, z: c.z, r: c.hx + 0.6, v: 0.2 });
    for (const c of on) this.drive(c, on, me, dt, night, sound); const still = []; for (const c of this.parked) if (c.c === C.i && !c.up) { c.d = Math.hypot(c.x - eye.x, c.z - eye.z); if (c.d < this.reach * 0.7) { still.push(c); F[c.kind]?.put(c.x, c.y, c.z, c.yaw, c.pitch, 0, 0, c.paint, c.d, false); } } for (const k in F) F[k].end(); this.solid(on.concat(still, loose.filter((c) => c.up.rest > 0.2)), me); sound?.hum(on);
    for (const f of this.folk) if (f.c === C.i) this.stroll(f, dt, now, eye, me); else f.cx = undefined; K?.end();
  }
  drive(c, on, me, dt, night, sound) {
    c.panic = Math.max(0, c.panic - dt); const v = c.o.v * c.go, look = c.hz + 2.2 + v * 0.9 + (v * v) / 9; let block = null, beside = false;
    const see = (x, z, r, still) => { const dx = x - c.o.x, dz = z - c.o.z, f = dx * c.fx + dz * c.fz - r; if (f < -c.hz - 2 * r - 1 || f > look) return; const s = dx * c.fz - dz * c.fx, w = c.hx + r + 0.25; if (f <= c.hz * 0.6) { if (Math.abs(s) < w + 0.3) beside = true; return; } if ((Math.abs(s - c.side) < w || Math.abs(s - c.want) < w) && (!block || f < block.f)) block = { f, s, still, r }; };
    for (const m of me) see(m.x, m.z, m.r, m.v < 0.6); for (const f of this.folk) if (f.run > 0 && f.cx !== undefined) see(f.cx, f.cz, 0.3, false);
    for (const o of on) if (o !== c && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 34 && (o.L === c.L || o.go < 0.5 || o.side < -0.4)) for (const e of [-0.6, 0.6]) see(o.x + o.fx * o.hz * e, o.z + o.fz * o.hz * e, o.hx, o.go < 0.05 && o.hold > 1.5);
    const stop = block && block.f < c.hz + 1.6 + v * 0.35 + (v * v) / 9; c.hold = block && c.go < 0.15 ? c.hold + dt : Math.max(0, c.hold - dt * 2);
    // what will not move is passed slowly on the right
    if (block?.still && c.hold > 1.2) c.want = clamp(block.s - (c.hx + block.r + 0.5), -4.6, 0); if (block || beside) c.pass = 0; else if (c.want && (c.pass += dt) > 0.5) { c.want = 0; c.pass = 0; }
    const free = c.want < -0.1 && (!block || Math.abs(block.s - c.want) > c.hx + block.r + 0.15), over = Math.abs(c.side - c.want), goal = stop && !free ? 0 : free ? (block && over > 0.3 ? 0.1 : 0.45) : c.panic > 0 ? 1.35 : 1; c.go += clamp(goal - c.go, -3.2 * dt, 0.55 * dt); if (c.go < 0.02 && !goal) c.go = 0; c.lag += (1 - c.go) * dt; c.side += clamp(c.want - c.side, -1.5 * dt, 1.5 * dt) * Math.min(1, c.go * 3 + (free ? 0.5 : 0));
    c.spin = (c.spin + (v * dt) / SPECS[c.kind].axles[0].r) % 6.2832; if (block && c.hold > 2 && c.d < 60 && (c.honk -= dt) <= 0) { c.honk = 4 + (c.at % 3); sound?.horn(c); }
    const h = c.hz * 0.6, y0 = this.ground.height(c.x + c.fx * h, c.z + c.fz * h), y1 = this.ground.height(c.x - c.fx * h, c.z - c.fz * h); c.y = (y0 + y1) / 2; c.v = v; this.fleets[c.kind]?.put(c.x, c.y, c.z, c.yaw, Math.atan2(y1 - y0, h * 2), c.spin, clamp(c.o.bend * 3.2, -0.5, 0.5), c.paint, c.d, night);
  }
  // lifted, thrown or struck: not on its way any more. It tumbles, bounces off walls and lies there until nobody is looking
  launch(c, at, v, spin) { const h = SPECS[c.kind].size[1] / 2, home = c.up?.home || [c.x, c.y, c.z, c.yaw, c.pitch || 0]; c.up = { home, x: at.x, y: at.y + h, z: at.z, v: [...v], w: spin * (0.7 + Math.random() * 0.6), a: c.up?.a || 0, rest: 0, g: this.ground.height(at.x, at.z), burnt: c.up?.burnt, hit: new Set() }; c.yaw = at.yaw ?? c.yaw; if (Math.hypot(v[0], v[2]) > 8) c.yaw = Math.atan2(v[0], v[2]); }
  tossed(c, dt, eye) {
    const u = c.up, S = SPECS[c.kind].size, h = S[1] / 2; c.d = Math.hypot(c.x - eye.x, c.z - eye.z); c.fx = Math.sin(c.yaw); c.fz = Math.cos(c.yaw);
    if (!u.held) {
      const v = u.v, fast = Math.hypot(...v); if (u.rest <= 0) {
        v[1] -= 15 * dt; u.x += v[0] * dt; u.y += v[1] * dt; u.z += v[2] * dt; u.a += u.w * dt; u.g = this.ground.height(u.x, u.z); const lie = Math.abs(Math.cos(u.a)) * h + Math.abs(Math.sin(u.a)) * S[2] * 0.42;
        if (this.hits[c.c](u.x, u.z, 0.6) && u.y < u.g + 7) { u.x -= v[0] * dt * 1.5; u.z -= v[2] * dt * 1.5; v[0] *= -0.3; v[2] *= -0.3; if (fast > 5) this.crash?.(c, fast); }
        if (u.y < u.g + lie) { u.y = u.g + lie; if (v[1] < -5) { this.crash?.(c, fast); v[1] *= -0.32; u.w *= 0.6; } else v[1] = 0; const k = Math.exp(-2.2 * dt); v[0] *= k; v[2] *= k; const to = Math.round(u.a / Math.PI) * Math.PI; if (Math.abs(v[1]) < 1) { u.w *= Math.exp(-5 * dt); u.a += (to - u.a) * Math.min(1, 4 * dt); } if (fast < 0.9 && Math.abs(to - u.a) < 0.04) { u.a = to; u.rest = 0.01; } }
        if (fast > 7) for (const f of this.folk) if (f.cx !== undefined && f.hp > 0 && !f.up && !u.hit.has(f) && Math.hypot(f.cx - u.x, f.cz - u.z) < c.hz * 0.8 && u.y - f.cy < 2.6) { u.hit.add(f); this.struck?.(f, 200); }
      } else if ((u.rest += dt) > 12 && (c.d > 70 || u.rest > 45)) { [c.x, c.y, c.z, c.yaw, c.pitch] = u.home; c.up = null; c.lag = c.side = c.want = 0; return false; }
      const n = Math.cos(u.a), s = Math.sin(u.a); c.x = u.x - s * h * c.fx; c.z = u.z - s * h * c.fz; c.y = u.y - n * h; if (u.burnt && c.d < 120 && Math.random() < dt * 14) this.smoke?.(u.x, u.y + 0.5, u.z);
    }
    if (c.d < this.reach) this.fleets[c.kind]?.put(c.x, c.y, c.z, c.yaw, u.held ? 0 : u.a, c.spin || 0, 0, c.paint, c.d, false); return c.d < this.reach;
  }
  launchFolk(f, at, v) { f.up = { x: at.x, y: at.y, z: at.z, yaw: at.yaw, v: [...v] }; }
  stroll(f, dt, now, eye, me) {
    if (f.up) { // in somebody's hands, or thrown
      const u = f.up, d = Math.hypot(u.x - eye.x, u.z - eye.z); if (!u.held) { u.v[1] -= 15 * dt; u.x += u.v[0] * dt; u.y += u.v[1] * dt; u.z += u.v[2] * dt; if (this.hits[f.c](u.x, u.z, 0.3)) { u.x -= u.v[0] * dt * 1.5; u.z -= u.v[2] * dt * 1.5; u.v[0] *= -0.2; u.v[2] *= -0.2; } const g = this.ground.height(u.x, u.z); if (u.y <= g) { f.up = null; f.cx = u.x; f.cy = g; f.cz = u.z; const hard = u.v[1] < -6 || Math.hypot(u.v[0], u.v[2]) > 6; if (hard && f.hp > 0) this.struck?.(f, 500); if (f.hp <= 0) { f.lie = [u.x, u.z, u.yaw]; f.tip = 1; } else if (f.L) { const o = along(f.L, now + f.at - f.lag, f.o); f.px = u.x - o.x; f.pz = u.z - o.z; f.run = 4; f.ax = eye.x; f.az = eye.z; } else { f.px = u.x - f.x; f.pz = u.z - f.z; f.run = 4; f.ax = eye.x; f.az = eye.z; } return; } }
      f.cx = u.x; f.cy = u.y; f.cz = u.z; this.crowd?.put(f.who, u.x, u.y, u.z, u.yaw, 'dead', 0, d, f.tint, f.st, dt, f.size, 1); return;
    }
    f.seen = Math.max(0, (f.seen || 0) - dt); f.flinch = Math.max(0, (f.flinch || 0) - dt); f.cross = Math.max(0, f.cross - dt); f.watch = Math.max(0, (f.watch || 0) - dt);
    if (f.hp <= 0) { // lying where they fell, for a while
      const [a, b, w] = f.lie, d = Math.hypot(a - eye.x, b - eye.z); f.down -= dt; f.tip = Math.min(1, f.tip + dt * 2.2); if (f.down <= 0 || d > this.folkReach) { f.hp = f.max; f.px = f.pz = f.run = 0; f.cx = undefined; return; }
      f.cx = a; f.cz = b; f.cy = this.ground.height(a, b); const k = f.tip * f.tip; this.crowd?.put(f.who, a, f.cy, b, w, 'dead', 0, d, f.tint, f.st, dt * 2, f.size, k); return;
    }
    let x = f.x, z = f.z, yaw = f.yaw, sp = 0; if (f.L) { along(f.L, now + f.at - f.lag, f.o); x = f.o.x; z = f.o.z; yaw = f.o.yaw; sp = 1.2; }
    const d = Math.hypot(x + f.px - eye.x, z + f.pz - eye.z); if (d > this.folkReach) { f.cx = undefined; f.lag = f.px = f.pz = f.run = 0; return; } const X = x + f.px, Z = z + f.pz;
    if (f.run > 0) { // away from whatever it was: along the pavement, or a few steps back
      f.run -= dt; const l = Math.hypot(X - f.ax, Z - f.az) || 1, ax = (X - f.ax) / l, az = (Z - f.az) / l;
      if (f.L) { const s = ax * Math.sin(yaw) + az * Math.cos(yaw) > 0 ? 1 : -1; f.lag -= (s * 5 - 1) * dt; if (s < 0) yaw += Math.PI; sp = 6; }
      else { f.px += ax * 5 * dt; f.pz += az * 5 * dt; const q = Math.hypot(f.px, f.pz); if (q > 6) { f.px *= 6 / q; f.pz *= 6 / q; yaw = Math.atan2(-ax, -az); } else { sp = 5; yaw = Math.atan2(ax, az); } }
    }
    if (f.run > 0 && !f.L && this.hits[f.c](x + f.px, z + f.pz, 0.35)) { f.px = X - x; f.pz = Z - z; sp = 0; yaw = Math.atan2(f.ax - X, f.az - Z); } // a wall behind them: stand and look
    if (f.guard && (f.cross || f.watch)) yaw = Math.atan2(f.ax - X, f.az - Z); let push = 0; if (!f.guard) for (const m of me) {
      const dx = X - m.x, dz = Z - m.z, l = Math.hypot(dx, dz) || 1, room = m.r + 0.45 + Math.min(4, (m.v || 0) * 0.35); if (l >= room) continue; const a = (room - l) * (m.v > 4 ? 7 : 3.2) * dt + Math.max(0, m.r + 0.35 - l); f.px += (dx / l) * a; f.pz += (dz / l) * a; push = 1; if (m.v > 6 && f.run <= 0) { f.run = 2.5; f.ax = m.x; f.az = m.z; }
    }
    if (!push && f.run <= 0) { const q = Math.hypot(f.px, f.pz); if (q > 0.02) { const s = Math.min(q, 1.2 * dt); f.px -= (f.px / q) * s; f.pz -= (f.pz / q) * s; if (!f.L) { sp = 1.2; yaw = Math.atan2(-f.px, -f.pz); } } }
    f.cx = x + f.px; f.cz = z + f.pz; f.face ??= yaw; f.face += Math.atan2(Math.sin(yaw - f.face), Math.cos(yaw - f.face)) * Math.min(1, 9 * dt); f.dist += sp * dt; const c = sp > 5.5 ? 'sprint' : sp > 2 ? 'run' : sp > 0.2 ? f.gait : f.px * f.px + f.pz * f.pz > 0.3 || f.cross || f.watch ? 'idle' : f.pose || 'idle'; f.cy = this.ground.height(f.cx, f.cz);
    this.crowd?.put(f.who, f.cx, f.cy, f.cz, f.face, c, sp > 0.2 ? f.dist / PACE[c] : now % 1000 + f.seed, d, f.tint, f.st, dt, f.size, f.flinch * 0.5);
  }
  // part k of the way from where the solid ones stood to where they are drawn now
  step(k) { for (const p of this.pool) if (p.car) { const a = p.from, b = p.to; p.b.setNextKinematicTranslation({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }); p.b.setNextKinematicRotation(p.turn); } }
  free(p) { if (p.car) { p.car = null; p.b.setTranslation({ x: 0, y: -800, z: 0 }, true); } }
  // only the few vehicles nearest to you are solid
  solid(on, me) {
    const m = me[0]; if (!m) return; const far = (c) => Math.hypot(c.x - m.x, c.z - m.z), P = me.mid || m, inside = (c) => { const dx = P.x - c.x, dz = P.z - c.z; return Math.abs(dx * c.fx + dz * c.fz) < c.hz + 0.8 && Math.abs(dx * c.fz - dz * c.fx) < c.hx + 0.5; }, L = on.filter((c) => far(c) < 45 && !inside(c)).sort((a, b) => far(a) - far(b)).slice(0, this.pool.length); for (const p of this.pool) if (p.car && !L.includes(p.car)) this.free(p);
    for (const c of L) {
      const H = SPECS[c.kind].size[1], at = { x: c.x, y: c.y + H / 2 + 0.12, z: c.z }, turn = { x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) }; let p = this.pool.find((q) => q.car === c);
      if (!p) { p = this.pool.find((q) => !q.car); if (!p) continue; p.car = c; p.c.setHalfExtents({ x: c.hx * 0.94, y: H / 2 - 0.12, z: c.hz * 0.97 }); p.b.setTranslation(at, true); p.b.setRotation(turn, true); p.to = at; } p.from = p.to; p.to = at; p.turn = turn;
    }
  }
}
