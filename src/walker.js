import { groups, GROUPS } from './vehicle.js';
import { boxesOf } from './solids.js';
import { CITIES, NS, EW, wardAt } from './city.js';
import { HALF } from './worldgen.js';
import { clamp, lerp } from './noise.js';
import { TRICKS } from './poses.js';

// A person on foot: walking, running, jumping, swimming, and what the three
// powers add. THREADLINE (0) swings from a line, runs along and up walls, zips to
// a ledge; SKYWARD (1) flies, makes great leaps, dashes and glides; VOLT (2) runs
// like lightning. Feet at `pos`, metres, y up. No three.js in here.
//
// The swing is a real pendulum with a few kind lies: the line is drawn to the
// building but pivots almost over the line of travel, falling speed turns into
// swing speed when the line goes tight, climbing costs less than it should, and
// the line shortens by itself when the street gets close.
const G = 16, R0 = 0.3, HH = 0.56, MID = R0 + HH, C0 = 0.95, MASK = groups(GROUPS.car, GROUPS.terrain | GROUPS.solid | GROUPS.car), WALL = groups(GROUPS.car, GROUPS.solid);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, DEG = Math.PI / 180;
export const ANIMS = ['idle', 'walk', 'run', 'sprint', 'jump', 'air', 'land', 'swim', 'punch', 'climb', 'wallup', 'wallside', 'swingL0', 'swingR0', 'swingL1', 'swingR1', 'swingL2', 'swingR2', 'leapL0', 'leapR0', 'leapL1', 'leapR1', 'leapL2', 'leapR2', 'fall', 'dive', 'burst', 'zip', 'perch', 'cling', 'trick0', 'trick1', 'trick2', 'trick3', 'trick4', 'roll', 'slide', 'skid', 'charge', 'heroland', 'wide', 'bigleap', 'dash', 'glide', 'slam', 'fly', 'talk', 'phone', 'stroll', 'fold', 'wave', 'sit'];

const STEP = { ground: 'sGround', air: 'sAir', swing: 'sSwing', wall: 'sWall', zip: 'sZip', perch: 'sPerch', fly: 'sFly' };

export class Walker {
  constructor(R, world, ground, deck) {
    this.R = R; this.world = world; this.ground = ground; this.deck = deck; this.pos = { x: 0, y: 0, z: 0 }; this.vel = { x: 0, y: 0, z: 0 }; this.yaw = 0; this.lean = [0, 0]; this.pw = -1; this.anim = 'idle'; this.rate = 1; this.fwd = [0, 0, 1]; this.hit = 0; this.events = [];
    this.hand = 1; this.sway = 0; this.style = 0; this.leapN = 0; this.flow = 0; this.reset();
    this.col = world.createCollider(R.ColliderDesc.capsule(HH, R0).setCollisionGroups(0).setTranslation(0, -900, 0)); this.ctl = world.createCharacterController(0.02); this.ctl.enableAutostep(0.5, 0.15, true); this.ctl.enableSnapToGround(0.45); this.ctl.setMaxSlopeClimbAngle(0.98); this.ctl.setMinSlopeSlideAngle(1.05);
  }
  reset() { this.state = 'ground'; this.T = 0; this.airT = 0; this.landT = -1; this.landK = ''; this.line = null; this.retry = 0; this.buf = 0; this.bursts = 0; this.burstT = -1; this.diving = 0; this.trickT = -1; this.slideT = -1; this.charge = -1; this.vault = 0; this.big = false; this.leapT = -1; this.dashes = 0; this.dashT = -1; this.glide = 0; this.slamming = false; this.boost = 0; this.bank = 0; this.skid = false; this.lines2 = null; }
  free() { this.world.removeCollider(this.col, false); this.world.removeCharacterController(this.ctl); }
  place(x, z, yaw, y) { this.pos = { x, y: y ?? this.floor(x, z), z }; this.vel = { x: 0, y: 0, z: 0 }; this.yaw = yaw; this.reset(); this.col.setTranslation({ x, y: this.pos.y + MID, z }); }
  say(e) { this.events.push(e); }
  to(s) { if (s !== 'wall') this.wallT = 0; if (s !== 'swing') this.line = null; if (s === 'air') { this.airT = 0; this.leapN = (this.leapN + 1) % 3; } else { this.burstT = this.dashT = this.trickT = this.leapT = -1; this.glide = 0; this.dashes = 0; } if (s === 'ground' || s === 'swing' || s === 'wall' || s === 'perch') this.bursts = 0; if (s !== 'ground') { this.charge = -1; this.slideT = -1; this.skid = false; } this.state = s; this.T = 0; }
  floor(x, z) { return Math.max(this.ground.height(x, z), this.deck(x, z)); }
  // what a foot at (x, z) would stand on: a roof or a step as well as the ground
  foot(x, z) { const y = this.pos.y, h = this.world.castRay(new this.R.Ray({ x, y: y + 0.55, z }, { x: 0, y: -1, z: 0 }), 1.1, true, undefined, MASK), f = this.floor(x, z); if (h) return Math.max(f > y + 0.55 ? -1e9 : f, y + 0.55 - h.timeOfImpact); return Math.abs(f - y) < 0.55 ? f : y; }
  ray(x, y, z, dx, dy, dz, far, mask = WALL) { const h = this.world.castRayAndGetNormal(new this.R.Ray({ x, y, z }, { x: dx, y: dy, z: dz }), far, true, undefined, mask); return h && { d: h.timeOfImpact, n: h.normal }; }
  // the same against the list of all walls, however far from the player
  far(o, d, max) {
    let best = null, t0 = max; for (const b of boxesOf(this.ground)) {
      const rx = b.x - o.x, rz = b.z - o.z, rr = b.hx + b.hz + max; if (b.hy < 1 || Math.abs(rx) > rr || Math.abs(rz) > rr) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), L = (x, z) => [x * c - z * s, x * s + z * c], [ox, oz] = L(-rx, -rz), [dx, dz] = L(d.x, d.z), O = [ox, o.y - b.y, oz], D = [dx, d.y, dz], H = [b.hx, b.hy, b.hz]; let a = 0, e = t0, ax = -1;
      for (let k = 0; k < 3 && a <= e; k++) { if (Math.abs(D[k]) < 1e-7) { if (Math.abs(O[k]) > H[k]) a = 1e9; continue; } let q = (-H[k] - O[k]) / D[k], w = (H[k] - O[k]) / D[k]; if (q > w) [q, w] = [w, q]; if (q > a) { a = q; ax = k; } e = Math.min(e, w); }
      if (a <= e && ax >= 0 && a < t0) { t0 = a; const sg = -Math.sign(D[ax]); best = { d: a, b, n: ax === 1 ? { x: 0, y: sg, z: 0 } : ax === 0 ? { x: c * sg, y: 0, z: -s * sg } : { x: s * sg, y: 0, z: c * sg } }; }
    }
    if (best) best.p = { x: o.x + d.x * best.d, y: o.y + d.y * best.d, z: o.z + d.z * best.d }; return best;
  }
  under(x, y, z) { const h = this.far({ x, y, z }, { x: 0, y: -1, z: 0 }, 60), f = this.floor(x, z); return h ? Math.max(f, h.p.y) : f; }

  // ---- speed helpers ----
  steer(wx, wz, rate, dt) { const v = this.vel, h = Math.hypot(v.x, v.z); if (h < 0.5) return; const a = Math.atan2(v.x, v.z), d = wrap(Math.atan2(wx, wz) - a); if (Math.abs(d) > 2.6) return; const b = a + clamp(d, -rate * dt, rate * dt); v.x = Math.sin(b) * h; v.z = Math.cos(b) * h; }
  brake(a, dt) { const v = this.vel, h = Math.hypot(v.x, v.z), k = h > 0 ? Math.max(0, h - a * dt) / h : 0; v.x *= k; v.z *= k; }
  cap(c, dt) { const v = this.vel, s = Math.hypot(v.x, v.y, v.z); if (s > c) { const k = 1 - Math.min(0.5, ((s - c) / s) * 2.2 * dt); v.x *= k; v.y *= k; v.z *= k; } }
  slideOff(n) { const v = this.vel, d = v.x * n.x + v.z * n.z; if (d < 0) { v.x -= n.x * d; v.z -= n.z * d; } return Math.max(0, -d); }
  get top() { return 31 + this.flow * 8; }

  // where a line would hold: roof edges, faces of tall buildings and the crowns of trees ahead
  anchor(hx, hz) {
    const p = this.pos, v = this.vel, sp = Math.hypot(v.x, v.y, v.z), want = clamp(13 + sp * 0.6, 15, 36), ax = p.x + hx * want * 0.75, az = p.z + hz * want * 0.75; let best = -1e9, out = null;
    const test = (x, y, z) => { const dx = x - p.x, dz = z - p.z, up = y - p.y - C0, d = Math.hypot(dx, up, dz), f = dx * hx + dz * hz; if (up < 3.6 || d > 62 || f < 2.5 || d / up > 3.4) return; const side = -dx * hz + dz * hx; const s = -Math.abs(d - want) + f * 0.3 + (side * this.hand < 0 ? 3 : 0) + Math.min(up, 30) * 0.55 - Math.max(0, d / up - 1.7) * 9 - Math.max(0, Math.abs(side) / f - 0.9) * 7; if (s > best) { best = s; out = { x, y, z }; } };
    for (const b of boxesOf(this.ground)) { if (b.hy < 1.6 || Math.abs(b.x - p.x) > 80 || Math.abs(b.z - p.z) > 80) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), ox = ax - b.x, oz = az - b.z, lx = clamp(ox * c - oz * s, -b.hx, b.hx), lz = clamp(ox * s + oz * c, -b.hz, b.hz), x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c, top = b.y + b.hy; test(x, top, z); if (top > p.y + 30) test(x, p.y + 24, z); }
    const T = this.ground.trees; for (let i = 0; i < T.length; i += 6) if (Math.abs(T[i] - ax) < 34 && Math.abs(T[i + 2] - az) < 34) test(T[i], T[i + 1] + 10 * T[i + 3], T[i + 2]);
    return out;
  }
  attach(i, wx, wz, mag) {
    const p = this.pos, v = this.vel, sp = Math.hypot(v.x, v.z), fx = Math.sin(i.yaw), fz = Math.cos(i.yaw); let hx, hz; if (mag > 0.2) { hx = wx; hz = wz; } else if (sp > 3) { hx = v.x / sp; hz = v.z / sp; } else { hx = fx; hz = fz; } hx = hx * 0.65 + fx * 0.35; hz = hz * 0.65 + fz * 0.35; let l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    // over a street, swing along it instead of into a house front
    const w = wardAt(p.x, p.z); let axis = null, mid = 0; if (w >= 0) { const C = CITIES[w], lx = p.x - C.x, lz = p.z - C.z, a = NS.find(([c, q]) => Math.abs(lx - c) < q / 2 + 3), b = EW.find(([c, q]) => Math.abs(lz - c) < q / 2 + 3); if (a && Math.abs(hz) > 0.8) { hx = 0; hz = Math.sign(hz); axis = 'x'; mid = C.x + a[0]; } else if (b && Math.abs(hx) > 0.8) { hz = 0; hx = Math.sign(hx); axis = 'z'; mid = C.z + b[0]; } }
    const A = this.anchor(hx, hz); if (!A) return false; const rx = A.x - p.x, rz = A.z - p.z, f = rx * hx + rz * hz, ox = rx - hx * f, oz = rz - hz * f; this.hand = rx * hz - rz * hx > 0 ? 1 : -1; // left of the heading takes the left hand
    this.line = A; this.pivot = { x: A.x - ox * 0.88, y: A.y, z: A.z - oz * 0.88 }; if (axis) this.pivot[axis] = lerp(this.pivot[axis], mid, 0.55); this.head = { x: hx, z: hz }; const d = Math.hypot(this.pivot.x - p.x, this.pivot.y - p.y - C0, this.pivot.z - p.z); this.len = d; this.goal = clamp(Math.min(d * 0.93, A.y - this.ahead(A.y) - 2.6), 3, 44); if (v.x * hx + v.z * hz < 22) { v.x += hx * 4; v.z += hz * 4; }
    const keep = this.line; this.to('swing'); this.line = keep; this.sway = -1; this.count = (this.count || 0) + 1; this.style = Math.hypot(v.x, v.y, v.z) > 25 && this.count % 3 === 2 ? 2 : this.count % 2; this.diving = 0; this.big = false; this.say('line'); return true;
  }
  ahead(top) { const p = this.pos, h = this.head; let f = -1e9; for (const d of [0, 8, 18]) f = Math.max(f, this.under(p.x + h.x * d, Math.min(p.y + 1.4, top), p.z + h.z * d)); return f; }

  // ---- moving through the world ----
  move(x, y, z) {
    const p = this.pos, C = this.ctl; if (this.state === 'ground' && y <= 0) C.enableSnapToGround(0.45); else C.disableSnapToGround(); C.computeColliderMovement(this.col, { x, y, z }, undefined, MASK); const m = C.computedMovement(); this.on = C.computedGrounded(); p.x += m.x; p.y += m.y; p.z += m.z; const f = this.floor(p.x, p.z); if (p.y < f) { p.y = f; this.on = true; } const lim = HALF - 14; p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim); this.col.setTranslation({ x: p.x, y: p.y + MID, z: p.z });
    this.wallHit = null; let best = 1e9; for (let k = 0; k < C.numComputedCollisions(); k++) { const c = C.computedCollision(k), n = c?.normal1; if (!n) continue; if (Math.abs(n.y) < 0.45) { const h = Math.hypot(n.x, n.z) || 1, s = (n.x * x + n.z * z) / h; if (s < best) { best = s; this.wallHit = { x: n.x / h, z: n.z / h }; } } else if (n.y < -0.6 && this.vel.y > 0) this.vel.y = 0; } return m;
  }
  // up a step that is too sharp for the sweep: a plinth, a terrace, a kerb
  stepUp(dx, dz) {
    const p = this.pos, q = 0.5, h = this.ray(p.x + dx * q, p.y + 0.75, p.z + dz * q, 0, -1, 0, 0.74); if (!h || h.n.y < 0.8) return false; const up = 0.75 - h.d; if (up < 0.04 || up > 0.62 || this.ray(p.x, p.y + up + 0.25, p.z, dx, 0, dz, q + 0.2) || this.ray(p.x, p.y + up + 1.4, p.z, dx, 0, dz, q + 0.2)) return false; p.x += dx * 0.28; p.z += dz * 0.28; p.y += up + 0.01; this.col.setTranslation({ x: p.x, y: p.y + MID, z: p.z }); return true;
  }
  hard(n) { const p = this.pos; return !!n && !!this.ray(p.x, p.y + C0, p.z, -n.x, 0, -n.z, 1.1); } // a real wall, not a bank of earth or a vehicle

  // i: { f, s (-1..1), run, jump, up, down, downP, power, powerP, zip, trick, yaw, pitch, aim, eye }
  step(dt, i) {
    dt = Math.min(dt, 0.04); const p = this.pos, v = this.vel, pw = this.pw, fx = Math.sin(i.yaw), fz = Math.cos(i.yaw), l = Math.hypot(i.f, i.s) || 1, mag = Math.min(1, Math.hypot(i.f, i.s)), wx = (fx * i.f + fz * i.s) / l, wz = (fz * i.f - fx * i.s) / l; // i.s: + is left
    this.T += dt; this.waveT = (this.waveT || 0) - dt; if (this.state !== 'air' && this.state !== 'fly') this.twice = 0; if (this.surgeT >= 0 && (this.surgeT += dt) > 0.95) this.surgeT = -1; this.retry -= dt; this.vault -= dt; if (this.landT >= 0 && (this.landT += dt) > (this.landK === 'roll' ? 0.5 : this.landK === 'land' ? 0.2 : 0.62)) this.landT = -1; this.flow = Math.max(0, this.flow - dt * (this.state === 'ground' ? 0.35 : 0.03)); this.deep = p.y < -0.9 && this.ground.height(p.x, p.z) < -1.1;
    const W = { wx, wz, mag, fx, fz }; this[STEP[this.state]](dt, i, W); this.look(dt, i, W);
  }

  sGround(dt, i, { wx, wz, mag, fx, fz }) {
    const v = this.vel, pw = this.pw, deep = this.deep, hs = Math.hypot(v.x, v.z), lock = this.landT >= 0 && (this.landK === 'heroland' || this.landK === 'wide'), push = mag > 0.05 && !lock; this.airT = 0; this.skid = false;
    if (this.slideT >= 0) return this.slide(dt, i, wx, wz, mag);
    if (pw >= 0 && i.downP && hs > 7 && !deep) { const k = Math.min(hs + 2.5, 17) / hs; v.x *= k; v.z *= k; this.slideT = 0; this.say('slide'); return this.slide(dt, i, wx, wz, mag); }
    const top = deep ? (i.run ? 2.6 : 1.5) : pw === 2 && i.run ? 34 : pw >= 0 ? (this.charge >= 0 && pw !== 2 ? 4 : i.run ? 13.5 : 5) : i.run ? 6.9 : 3.8;
    if (push && pw >= 0 && hs > 5 && (v.x * wx + v.z * wz) / hs < -0.4) { this.brake(26, dt); this.skid = hs > 7; } // turning back at speed: slide to a stop first
    else if (push && pw === 0 && hs > top + 0.5) { this.steer(wx, wz, 5, dt); this.brake(7, dt); } // landing speed runs out slowly
    else if (lock) this.brake(80, dt); else if (this.landT >= 0 && this.landK === 'roll') this.brake(4, dt); else { const acc = pw === 2 && i.run ? 3.2 : pw >= 0 ? 5.5 : push ? 8 : 10, k = 1 - Math.exp(-acc * dt); v.x += (wx * top * mag - v.x) * k; v.z += (wz * top * mag - v.z) * k; }
    v.y = Math.max(v.y - G * 1.25 * dt, -3); if (deep) v.y += (clamp((-1.28 - this.pos.y) * 5, -2, 2.5) - v.y) * Math.min(1, 6 * dt) + G * dt;
    if (pw >= 0) { // a tap hops, holding Space winds up a great leap
      if (i.jump && !lock && !deep) this.charge = 0; if (this.charge >= 0) { this.charge = Math.min(1, this.charge + dt / 0.85); if (!i.up) { const k = this.charge; this.charge = -1; if (k < 0.18) return this.hop(pw === 1 ? 10 : 9, push ? 3 : 0, wx, wz); if (pw !== 1) { this.hop(lerp(12, 31, k), push ? k * 12 : 0, wx, wz); this.say(k > 0.5 ? 'bigleap' : 'leap'); this.leapT = 0; return; } const a = clamp(i.pitch, -0.2, 0.9), up = lerp(14, 34, k) * (0.75 + 0.35 * Math.max(0, a)), go = lerp(4, 24, k) * (1 - 0.6 * Math.max(0, a)); v.x = fx * go + v.x * 0.3; v.z = fz * go + v.z * 0.3; this.hop(up, 0); this.big = k > 0.5; this.leapT = 0; this.say(this.big ? 'bigleap' : 'leap'); return; } }
    } else if (i.jump && !lock) return this.hop(deep ? 4 : 5.6, 0);
    if (pw === 0 && i.power && this.retry <= 0) { this.retry = 0.25; if (this.attach(i, wx, wz, mag)) { v.y = Math.max(v.y, 8); return; } if (i.powerP) this.say('miss'); }
    if (pw === 0 && i.zip && this.zipTo(i)) return;
    const fall = v.y, m = this.move(v.x * dt, Math.min(v.y * dt, deep ? v.y * dt : -0.02), v.z * dt); void m; void fall;
    if (this.wallHit && push && !deep && this.stepUp(wx, wz)) { v.y = 0; return; }
    if (this.wallHit) { if (pw === 0 && push && -(wx * this.wallHit.x + wz * this.wallHit.z) > 0.5 && this.hard(this.wallHit)) return this.enter(this.wallHit, i); this.slideOff(this.wallHit); }
    if (this.on || deep) { this.off = 0; if (v.y < -1.5) v.y = -1.5; } else if ((this.off = (this.off || 0) + dt) > 0.12) { this.off = 0; v.y = Math.max(v.y, -1.5); this.to('air'); }
  }
  hop(up, go, wx = 0, wz = 0) { const v = this.vel; v.y = up; v.x += wx * go; v.z += wz * go; this.to('air'); this.leap = true; this.say('jump'); this.move(v.x / 60, v.y / 60, v.z / 60); }
  slide(dt, i, wx, wz, mag) { const v = this.vel; this.slideT += dt; if (mag > 0.05) this.steer(wx, wz, 1.4, dt); this.brake(6.5, dt); v.y = -2; const h = Math.hypot(v.x, v.z); if (i.jump) { this.slideT = -1; return this.hop(9, 4, v.x / (h || 1), v.z / (h || 1)); } if (this.slideT > 1.15 || h < 3.5 || (this.slideT > 0.35 && !i.down)) this.slideT = -1; this.move(v.x * dt, v.y * dt, v.z * dt); if (this.wallHit) this.slideOff(this.wallHit); if (!this.on && (this.off = (this.off || 0) + dt) > 0.12) { this.off = 0; v.y = 0; this.to('air'); } else if (this.on) this.off = 0; }

  sAir(dt, i, { wx, wz, mag, fx, fz }) {
    const v = this.vel, p = this.pos, pw = this.pw, push = mag > 0.05; this.airT += dt; if (this.leapT >= 0) this.leapT += dt; if (this.burstT >= 0 && (this.burstT += dt) > 0.42) { this.burstT = -1; this.lines2 = null; } if (this.dashT >= 0 && (this.dashT += dt) > 0.35) this.dashT = -1; if (this.trickT >= 0 && (this.trickT += dt) > TRICKS[this.trickN].time) this.trickT = -1;
    this.diving += ((pw === 0 && i.down && v.y < 8 ? 1 : 0) - this.diving) * (1 - Math.exp(-7 * dt)); const gl = pw === 1 && i.run && !this.slamming && v.y < 3 && this.airT > 0.15; this.glide += ((gl ? 1 : 0) - this.glide) * (1 - Math.exp(-6 * dt));
    let g = pw < 0 || pw === 2 ? (v.y < 0 ? G * 1.25 : G) : v.y > 4 ? 21 : v.y > -5 ? 14 : 27; if (this.slamming) g = 74; else if (this.diving > 0.3) g = 44; else if (this.burstT >= 0 || this.dashT >= 0) g *= 0.35; g = lerp(g, 5, this.glide); v.y -= g * dt; const term = lerp(this.slamming ? 70 : 46, 68, this.diving); if (v.y < -term) v.y += (-term - v.y) * Math.min(1, 3 * dt);
    if (this.glide > 0.05) { if (v.y < -4.5) v.y += (-4.5 - v.y) * Math.min(1, 4 * this.glide * dt); const h = Math.hypot(v.x, v.z); if (h < 22) { const k = (22 - h) * 1.2 * this.glide * dt; v.x += (push ? wx : this.fwd[0]) * k; v.z += (push ? wz : this.fwd[2]) * k; } }
    if (this.deep) { v.y *= Math.exp(-5 * dt); if (p.y < -1.1) { this.land(v.y * 0.3); return; } }
    if (push) { if (pw >= 0) this.steer(wx, wz, 1.7, dt); const al = v.x * wx + v.z * wz, lim = pw === 0 ? 15 : pw === 1 ? 14 : pw === 2 ? 30 : i.run ? 6.9 : 3.8; if (al < lim) { const k = (pw < 0 ? 7 : 14) * dt; v.x += wx * k; v.z += wz * k; } }
    const high = p.y - this.floor(p.x, p.z);
    if (i.trick && pw >= 0 && this.trickT < 0 && high > 4) this.trick(i.s ? 3 : i.f < 0 ? 2 : i.f > 0 ? (high > 22 && this.trickN === 0 ? 4 : 0) : ((this.trickN || 0) + 1) % 5);
    if (pw === 0) {
      if (i.zip && this.zipTo(i)) return; if (i.jump && this.airT > 0.12) this.burst(i, wx, wz, mag);
      if (i.powerP) this.buf = 0.3; else if (!i.power && this.buf > 0) { this.buf = 0; this.say('miss'); } const auto = i.power && this.retry <= 0 && this.airT > 0.22 && v.y < 1; if (i.powerP || auto || (this.buf > 0 && this.retry <= 0)) { if (this.attach(i, wx, wz, mag)) { this.buf = 0; return; } this.retry = 0.08; } if (this.buf > 0 && (this.buf -= dt) <= 0) this.say('miss');
    } else if (pw === 1) {
      if (i.jump && this.airT > 0.1 && !this.slamming) { if (!this.twice) this.second(i, wx, wz, mag); else { this.to('fly'); this.big = false; this.boost = this.bank = 0; return this.surge(i, fx, fz); } }
      if (i.zip && !this.slamming && high > 2.5) { this.slamming = true; this.trickT = -1; v.x *= 0.25; v.z *= 0.25; v.y = Math.min(v.y, -44); this.say('slamstart'); }
    } else if (pw === 2 && i.jump && this.airT > 0.12 && !this.twice) this.second(i, wx, wz, mag);
    this.cap(this.top + 16, dt); const fall = v.y; this.move(v.x * dt, v.y * dt, v.z * dt);
    if (this.wallHit && this.vault <= 0) { const n = this.wallHit, into = -(v.x * n.x + v.z * n.z), want = -(wx * n.x + wz * n.z) * mag, s = Math.hypot(v.x, v.y, v.z), tx = v.x + n.x * into, tz = v.z + n.z * into, tg = Math.hypot(tx, tz); if (pw === 0 && !this.slamming && high > 1 && (want > 0.3 || into > 0.55 * s || (tg > 7 && mag > 0.2 && (wx * tx + wz * tz) / tg > 0.5)) && this.hard(n)) return this.enter(n, i); this.slideOff(n); }
    if (this.on && v.y <= 0.5) this.land(fall);
  }
  trick(n) { this.trickN = n; this.trickT = 0; this.say('trick'); }
  land(vy) {
    const hit = -vy, v = this.vel, hs = Math.hypot(v.x, v.z), pw = this.pw; this.hit = Math.max(this.hit, hit); const slam = this.slamming, big = this.big; this.to('ground'); this.slamming = this.big = false; this.diving = 0; v.y = 0; let k = '';
    if (slam || (pw === 1 && hit > 33)) { k = 'heroland'; v.x = v.z = 0; this.say('slam'); } else if (big && hit > 8 && hs < 24) { k = 'wide'; v.x = v.z = 0; this.say('landed'); } else if (pw >= 0 && hit > 27 && hs < 13) { k = 'heroland'; v.x = v.z = 0; this.say('landed'); } else if (pw >= 0 && hit > 16) k = 'roll'; else if (hit > 5) k = hit > 10 && pw < 0 ? 'land' : 'land'; if (k) { this.landK = k; this.landT = 0; }
  }
  // a quick pull forward in mid air: one line from each wrist
  burst(i, wx, wz, mag) {
    if (this.bursts >= 2) return; const v = this.vel, p = this.pos, fx = mag > 0.2 ? wx : Math.sin(i.yaw), fz = mag > 0.2 ? wz : Math.cos(i.yaw), o = { x: p.x, y: p.y + 1.4, z: p.z }, hit = []; for (const s of [1, -1]) { let h = null; for (const [y, e] of [[16, 6], [28, 10], [9, 2], [42, 14], [4, 0], [60, 4]]) { const a = Math.atan2(fx, fz) + y * DEG * s, ce = Math.cos(e * DEG); h = this.far(o, { x: Math.sin(a) * ce, y: Math.sin(e * DEG), z: Math.cos(a) * ce }, 80); if (h && h.d > 7) break; h = null; } if (!h) { const a = Math.atan2(fx, fz) + 0.4 * s; const A = this.anchor(Math.sin(a), Math.cos(a)); if (A) h = { p: A }; } hit.push(h); } if (!hit[0] && !hit[1]) return this.say('miss'); const L = hit[0] || hit[1], R = hit[1] || hit[0]; this.lines2 = [L.p, R.p];
    const al = Math.max(0, v.x * fx + v.z * fz), s = Math.min(Math.max(al + 7, 26), this.top + 6); v.x = fx * s; v.z = fz * s; v.y = Math.max(v.y * 0.25, 2.5); this.bursts++; this.burstT = 0; this.trickT = -1; this.diving = 0; this.retry = 0.25; this.say('burst');
  }

  sSwing(dt, i, { wx, wz, mag }) {
    const v = this.vel, p = this.pos, A = this.pivot, H = this.head; if (i.jump) return this.let(true); if (!i.power) return this.let(false); if (i.zip && this.zipTo(i)) return; const up0 = p.y - this.floor(p.x, p.z), high = ease(up0, 35, 70);
    v.y -= (v.y < 0 ? 31 : lerp(19, 33, high)) * dt; // falling gains a little more than climbing gives back
    if (mag > 0.2) { const a = Math.atan2(v.x, v.z); this.steer(wx, wz, 1.35, dt); const t = wrap(Math.atan2(v.x, v.z) - a); if (Math.abs(t) > 1e-5) { const ax = A.x - p.x, az = A.z - p.z, c = Math.cos(t), s = Math.sin(t); A.x = p.x + ax * c + az * s; A.z = p.z - ax * s + az * c; const hx = H.x * c + H.z * s; H.z = -H.x * s + H.z * c; H.x = hx; } if (wx * H.x + wz * H.z < -0.5) { const k = 1 - 0.5 * dt; v.x *= k; v.y *= k; v.z *= k; } }
    const want = Math.min(this.goal, Math.max(2.4, A.y - this.ahead(A.y) - 2.2)); if (this.len > want) this.len = Math.max(want, this.len - Math.min((this.len - want) * 3, 16) * dt);
    let rx = p.x - A.x, ry = p.y + C0 - A.y, rz = p.z - A.z, d = Math.hypot(rx, ry, rz) || 1; rx /= d; ry /= d; rz /= d; let out = v.x * rx + v.y * ry + v.z * rz; const tx = v.x - rx * out, ty = v.y - ry * out, tz = v.z - rz * out, tl = Math.hypot(tx, ty, tz);
    if (tl > 1) { const b = clamp(-ry, 0, 1), k = (15 * b * b * (mag > 0.2 ? 1 : 0.6) * clamp((lerp(this.top, 22, high) - tl) / 10, 0, 1) * dt) / tl; v.x += tx * k; v.y += ty * k; v.z += tz * k; } this.cap(this.top, dt);
    if (Math.abs(wx * -H.z + wz * H.x) * mag < 0.3) { const s = v.x * -H.z + v.z * H.x, k = s * (1 - Math.exp(-2.5 * dt)); v.x -= -H.z * k; v.z -= H.x * k; }
    out = v.x * rx + v.y * ry + v.z * rz; if (d >= this.len - 0.05 && out > 0) { const keep = out * Math.exp(-15 * dt); let ax = v.x - rx * out, ay = v.y - ry * out, az = v.z - rz * out, al = Math.hypot(ax, ay, az); if (al < 2) { const q = H.x * rx + H.z * rz; ax = H.x - rx * q; ay = -ry * q; az = H.z - rz * q; al = Math.hypot(ax, ay, az) || 1; ax *= 0.01 / al; ay *= 0.01 / al; az *= 0.01 / al; al = 0.01; } const e = Math.sqrt(al * al + 0.85 * (out * out - keep * keep)) / al; v.x = ax * e + rx * keep; v.y = ay * e + ry * keep; v.z = az * e + rz * keep; this.len += keep * dt; } // the line gives like silk: the fall turns into speed along the arc
    let qx = p.x + v.x * dt - A.x, qy = p.y + C0 + v.y * dt - A.y, qz = p.z + v.z * dt - A.z; const ql = Math.hypot(qx, qy, qz); if (ql > this.len) { const k = this.len / ql; qx *= k; qy *= k; qz *= k; } const fall = v.y; this.move(qx + A.x - p.x, qy + A.y - C0 - p.y, qz + A.z - p.z);
    if (this.wallHit) { const n = this.wallHit, into = -(v.x * n.x + v.z * n.z), s = Math.hypot(v.x, v.y, v.z); if (into > 0.5 * s && this.hard(n)) { this.say('let'); return this.enter(n, i); } this.slideOff(n); v.x += n.x * 3; v.z += n.z * 3; A.x += n.x * 4 * dt; A.z += n.z * 4 * dt; }
    if (this.on && v.y <= 0 && this.T > 0.25) { this.say('let'); return this.land(Math.max(fall, -10)); }
    const hs = Math.hypot(v.x, v.z) || 1, ah = ((p.x - A.x) * v.x + (p.z - A.z) * v.z) / hs; this.sway += (clamp(ah / (this.len * 0.8), -1, 1) - this.sway) * (1 - Math.exp(-14 * dt)); if ((v.y > 0 && ah > this.len * lerp(0.8, 0.6, high) && this.T > 0.35) || (this.T > 0.6 && v.y > 0 && Math.hypot(v.x, v.y, v.z) < 6) || this.T > 6) this.let(false, true);
  }
  // letting go: low on the arc is flat and fast, the middle is the sweet spot, high gives height
  let(jump, auto) {
    const v = this.vel, hs = Math.hypot(v.x, v.z), fx = v.x / (hs || 1), fz = v.z / (hs || 1), a = Math.atan2(v.y, hs) / DEG; if (v.y > -3 && this.T > 0.25) { if (auto) v.y += 3; else if (a >= 24 && a <= 46) { v.y += 5; v.x += fx * 5; v.z += fz * 5; this.flow = Math.min(1, this.flow + 0.22); this.say('sweet'); } else if (a < 24) { v.y += 1.5; v.x += fx * 5; v.z += fz * 5; } else { v.y += 5; v.x += fx; v.z += fz; } if (jump) v.y += 6; } this.to('air'); this.retry = 0.16; this.hand = -this.hand; const s = Math.hypot(v.x, v.y, v.z); if (s > 18 && v.y > 8 && Math.random() < (jump ? 0.8 : 0.3)) this.trick([0, 2, 3, 1][Math.floor(Math.random() * 4)]); this.say('let');
  }

  // ---- walls ----
  enter(n, i) {
    const v = this.vel, into = this.slideOff(n), tx = n.z, tz = -n.x, al = v.x * tx + v.z * tz; this.to('wall'); this.n = { x: n.x, z: n.z }; this.mode = Math.abs(al) > 5.5 && Math.abs(al) > into * 0.8 ? 'side' : 'up'; if (this.mode === 'side') { this.dir = Math.sign(al); this.ws = clamp(Math.hypot(al, into * 0.5), 10, 30); this.wy = clamp(v.y * 0.5, 2.5, 8); } else this.ws = clamp(Math.max(v.y, 0) + into * 0.7, i.run ? 9 : 4, 24); this.say('wall');
  }
  off2(x, y, z) { const v = this.vel; v.x = x; v.y = y; v.z = z; this.to('air'); }
  sWall(dt, i, W) {
    const v = this.vel, p = this.pos, n = this.n, { wx, wz, mag } = W; if (this.mode === 'side') return this.wallSide(dt, i, W); const h = this.ray(p.x, p.y + C0, p.z, -n.x, 0, -n.z, 1) || this.ray(p.x, p.y + 0.25, p.z, -n.x, 0, -n.z, 1), tx = n.z, tz = -n.x;
    if (!h) { if (v.y > 1) { const up = clamp(v.y * 0.55, 6, 11), go = Math.max(6, v.y * 0.5); this.off2(-n.x * go, up, -n.z * go); this.vault = 0.35; this.say('vault'); } else this.to('air'); return; } if (Math.abs(h.n.y) < 0.45) { const q = Math.hypot(h.n.x, h.n.z) || 1; n.x = h.n.x / q; n.z = h.n.z / q; }
    if (i.jump || i.powerP) { const al = v.x * tx + v.z * tz; this.off2(n.x * 9 + tx * al * 0.6, 9.5, n.z * 9 + tz * al * 0.6); this.say('jump'); if (i.powerP) this.attach(i, wx, wz, mag); else if (Math.random() < 0.6) this.trick(2); return; } if (i.zip && this.zipTo(i)) return;
    const into = -(wx * n.x + wz * n.z) * mag, side = (wx * tx + wz * tz) * mag; let gx = 0, gy = -0.5, gz = 0; if (mag > 0.05 && into > -0.3) { this.ws += ((i.run ? 13.5 : 4.2) - this.ws) * (1 - Math.exp(-(i.run ? 1.1 : 3) * dt)); const s = side * (i.run ? 9 : 3); gx = tx * s; gz = tz * s; gy = Math.max(into, 0) * this.ws; } else if (mag > 0.05) { if (i.down || this.on) { this.off2(n.x * 4, 2, n.z * 4); return; } gy = -4.5; this.ws = 4; } else this.ws = i.run ? 8 : 4;
    const k = 1 - Math.exp(-(this.T < 0.3 ? 14 : 7) * dt); v.x += (gx - v.x) * k; v.y += (gy - v.y) * k; v.z += (gz - v.z) * k; this.slideOff(n); this.move(v.x * dt - n.x * 0.05, v.y * dt, v.z * dt - n.z * 0.05); if (this.on && v.y <= 0.5 && this.T > 0.2) { this.to('ground'); }
  }
  wallSide(dt, i, { wx, wz, mag }) { // running along the wall; outside corners are rounded, inside corners turned onto
    const v = this.vel, p = this.pos, n = this.n, rx = n.z * this.dir, rz = -n.x * this.dir; const h = this.ray(p.x, p.y + C0, p.z, -n.x, 0, -n.z, this.T < 0.2 ? 1.8 : 1.3);
    if (!h || Math.abs(h.n.y) > 0.45) { const c = this.ray(p.x - n.x * 1.4 + rx * 0.4, p.y + C0, p.z - n.z * 1.4 + rz * 0.4, -rx, 0, -rz, 2.6); if (c && Math.abs(c.n.y) < 0.45 && c.n.x * rx + c.n.z * rz > 0.7 && (wx * n.x + wz * n.z) * mag < 0.5) { const ox = n.x, oz = n.z; this.n = { x: c.n.x, z: c.n.z }; this.dir = Math.sign(-ox * this.n.z + oz * this.n.x) || 1; this.move(-ox * 1.3 + rx * 0.5, 0, -oz * 1.3 + rz * 0.5); this.T = 0.05; return; } this.off2(rx * this.ws - n.x * (this.wy > 1 ? 4 : 0), this.wy + (this.wy > 1 ? 5 : 0), rz * this.ws - n.z * (this.wy > 1 ? 4 : 0)); this.vault = 0.35; return; }
    { const q = Math.hypot(h.n.x, h.n.z) || 1; n.x = h.n.x / q; n.z = h.n.z / q; } if (i.jump || i.powerP) { this.off2(rx * this.ws * 1.05 + n.x * 9, 10, rz * this.ws * 1.05 + n.z * 9); this.say('jump'); if (i.powerP) this.attach(i, wx, wz, mag); return; } if (i.zip && this.zipTo(i)) return;
    const al = (wx * rx + wz * rz) * mag, into = -(wx * n.x + wz * n.z) * mag; if (into > 0.75 && al < 0.25 && this.T > 0.25) { this.mode = 'up'; this.ws = Math.max(this.ws * 0.8, 8); v.x = v.z = 0; v.y = this.ws; return; } if (mag > 0.2 && al < -0.5) { this.off2(rx * this.ws * 0.4 + n.x * 5, 2, rz * this.ws * 0.4 + n.z * 5); return; }
    const keep = mag > 0.2; this.ws += ((keep ? (i.run ? 18 : 12) : 4) - this.ws) * (1 - Math.exp(-(keep ? 0.9 : 2.5) * dt)); this.wy = Math.max(this.wy - 27 * Math.min(1, this.T < 1.8 ? 0.2 : 0.2 + (this.T - 1.8) * 0.9) * dt, -14); v.x = rx * this.ws; v.y = this.wy; v.z = rz * this.ws; this.move(v.x * dt - n.x * 0.05, v.y * dt, v.z * dt - n.z * 0.05);
    const q = this.wallHit; if (q && q.x * rx + q.z * rz < -0.6 && q.x * n.x + q.z * n.z < 0.5 && this.hard(q)) { const ox = n.x, oz = n.z; this.n = q; this.dir = Math.sign(ox * q.z - oz * q.x) || 1; } if (this.T > 3.2 && this.wy < -10) { v.x += n.x * 3; v.z += n.z * 3; this.to('air'); } else if (this.on && this.wy <= 0.5 && this.T > 0.15) this.to('ground');
  }

  // ---- zip to the ledge you look at, and launch off it ----
  zipTo(i) {
    const e = i.eye, p = this.pos; if (!e) return false; const back = Math.hypot(e.x - p.x, e.y - p.y - 1.4, e.z - p.z); let best = null, bs = -1e9; const D = (a, b) => { const c = Math.cos(b); return { x: Math.sin(a) * c, y: Math.sin(b), z: Math.cos(a) * c }; }, aim = D(i.yaw, i.pitch);
    for (const [a, b] of [[0, 0], [0, 0.07], [0, -0.07], [0.08, 0], [-0.08, 0], [0.08, 0.08], [-0.08, 0.08], [0, 0.15], [0.17, 0.05], [-0.17, 0.05]]) { const h = this.far(e, D(i.yaw + a, i.pitch + b), 70 + back); if (!h || h.d < back + 4) continue; const s = { ...h.p, n: h.n, kind: 'wall' }, top = h.b.y + h.b.hy; if (h.n.y > 0.7) s.kind = 'roof'; else if (top - h.p.y < 12) { s.kind = 'edge'; s.y = top; } if (s.y < p.y + 0.5 && s.kind !== 'roof') continue; const q = { x: s.x - e.x, y: s.y - e.y, z: s.z - e.z }, l = Math.hypot(q.x, q.y, q.z), sc = ((q.x * aim.x + q.y * aim.y + q.z * aim.z) / l) * 60 + (s.kind === 'edge' ? 1.1 : s.kind === 'roof' ? 0.3 : 0); if (sc > bs) { bs = sc; best = s; } }
    if (!best) { this.say('miss'); return false; } this.to('zip'); this.z = best; this.zv = 12; this.go = -1; this.lines2 = [best, best]; const n = best.n; this.zt = best.kind === 'edge' ? { x: best.x + n.x * 0.6, y: best.y + 0.25, z: best.z + n.z * 0.6 } : best.kind === 'roof' ? { x: best.x, y: best.y + 0.2, z: best.z } : { x: best.x + n.x * 0.5, y: best.y - 0.9, z: best.z + n.z * 0.5 }; this.say('line'); return true;
  }
  sZip(dt, i) {
    const p = this.pos, v = this.vel, t = this.zt, dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z, d = Math.hypot(dx, dy, dz) || 1; if (i.jump) this.go = this.T; if (d < (this.z.kind === 'wall' ? 0.3 : 1.2) || this.T > 3) return this.arrive(); if (this.T > 0.1) this.zv = Math.min(52, this.zv + 140 * dt); const s = Math.min(d / dt, this.T > 0.1 ? this.zv : 3); v.x = (dx / d) * s; v.y = (dy / d) * s; v.z = (dz / d) * s; this.move(v.x * dt, v.y * dt, v.z * dt);
    if (this.wallHit && this.T > 0.15) { if (d < 4) this.arrive(); else if (-(this.wallHit.x * dx + this.wallHit.z * dz) / d > 0.4 && this.hard(this.wallHit)) { this.lines2 = null; this.enter(this.wallHit, i); } }
  }
  arrive() {
    const z = this.z, v = this.vel, n = z.n; this.lines2 = null; if (z.kind === 'wall') { v.x = v.y = v.z = 0; this.enter(n, { run: 0 }); return; } if (this.go >= 0) return this.launch(this.T - this.go < 0.22); if (z.kind === 'roof') { v.x *= 0.25; v.z *= 0.25; v.y = -2; this.to('air'); return; } v.x = v.y = v.z = 0; this.to('perch'); this.pn = { x: n.x, z: n.z }; this.pp = { x: z.x - n.x * 0.22, y: z.y, z: z.z - n.z * 0.22 }; this.say('landed');
  }
  sPerch(dt, i, { wx, wz, mag }) {
    const p = this.pos, v = this.vel, k = 1 - Math.exp(-18 * dt), q = this.pp; p.x += (q.x - p.x) * k; p.y += (q.y - p.y) * k; p.z += (q.z - p.z) * k; this.col.setTranslation({ x: p.x, y: p.y + MID, z: p.z }); v.x = v.y = v.z = 0; if (i.jump) return this.launch(this.T < 0.22, wx, wz, mag); if (i.powerP) { this.launch(false, wx, wz, mag, 0.6); this.attach(i, wx, wz, mag); return; } if (i.zip && this.zipTo(i)) return; if (this.T > 0.25 && mag > 0.3) { const o = wx * this.pn.x + wz * this.pn.z; if (o > 0.3 || i.down) this.off2(this.pn.x * 6, 4, this.pn.z * 6); else { this.to('ground'); this.move(-this.pn.x * 0.35, 0.02, -this.pn.z * 0.35); } }
  }
  launch(perfect, wx = 0, wz = 0, mag = 0, k = 1) { let x = wx, z = wz; if (mag < 0.2) { x = this.state === 'zip' ? this.vel.x : this.pn.x; z = this.state === 'zip' ? this.vel.z : this.pn.z; } const l = Math.hypot(x, z) || 1, m = k * (perfect ? 1.4 : 1); this.off2((x / l) * 17 * m, 14 * (perfect ? 1.12 : 1) * k, (z / l) * 17 * m); this.say('jump'); if (perfect && k === 1) { this.flow = Math.min(1, this.flow + 0.2); this.trick(Math.random() < 0.5 ? 0 : 1); } }

  // ---- flight ----
  toggleFly() { const v = this.vel; if (this.state === 'fly') { this.to('air'); this.big = true; this.leapT = 0.8; this.say('drop'); return; } const g = this.state === 'ground'; this.to('fly'); this.slamming = this.big = false; this.boost = this.bank = 0; v.y = Math.max(v.y, g ? 10 : 2); this.say('fly'); }
  // every press of Space is a wave: onward where you look, and stronger the faster they follow each other
  surge(i, fx, fz) { const v = this.vel, k = (this.waves = this.waveT > 0 ? Math.min(8, this.waves + 1) : 1), cp = Math.cos(i.pitch), go = 16 + 6 * k; v.x += fx * cp * go; v.y += Math.sin(i.pitch) * go; v.z += fz * cp * go; this.boost = Math.min(1, this.boost + 0.3); this.waveT = 1.5; this.surgeT = 0; this.sd = [fx * cp, Math.sin(i.pitch), fz * cp]; this.say('surge'); }
  // Space again in the middle of a leap: a wave off the hands and up to the highest point of all
  second(i, wx, wz, mag) { const v = this.vel; this.twice = 1; this.waves = 5; this.surgeT = 0; this.sd = [0, 1, 0]; v.y = 46; v.x += wx * mag * 8; v.z += wz * mag * 8; this.big = true; this.leapT = 0; this.trickT = -1; this.glide = 0; this.say('surge'); }
  sFly(dt, i, { fx, fz }) {
    if (i.jump && this.T > 0.05) this.surge(i, fx, fz);
    const v = this.vel, p = this.pos, go = i.run && i.f > 0.2; if (go && this.boost < 0.15 && Math.hypot(v.x, v.y, v.z) > 10 && !this.bo) { this.bo = 1; this.say('boom'); } if (!go) this.bo = 0; this.boost += ((go ? 1 : 0) - this.boost) * (1 - Math.exp(-(go ? 2.2 : 3.5) * dt)); const sp = lerp(22, 64, this.boost) * (this.waveT > 0 ? 1 + 0.12 * this.waves : 1), cp = Math.cos(i.pitch); let x = 0, y = 0, z = 0; if (i.f > 0) { x = fx * cp * sp; y = Math.sin(i.pitch) * sp; z = fz * cp * sp; } else if (i.f < 0) { x = -fx * 10; z = -fz * 10; } const side = i.s * 22 * (0.55 + 0.3 * this.boost); x += fz * side; z -= fx * side; y -= i.down ? 14 : 0; const idle = Math.hypot(x, y, z) < 0.1; if (idle) y = Math.sin(this.T * 1.9) * 0.35;
    const r = lerp(2.4, 1.5, this.boost) * (idle ? 1.3 : 1), vs = Math.hypot(v.x, v.y, v.z), ws = Math.hypot(x, y, z); let turned = false;
    if (vs > 4 && ws > 4) { const ax = v.x / vs, ay = v.y / vs, az = v.z / vs, bx = x / ws, by = y / ws, bz = z / ws, a = Math.acos(clamp(ax * bx + ay * by + az * bz, -1, 1)); if (a < 2.4) { const t = Math.min(1, (lerp(2.6, 1.5, this.boost) * dt) / Math.max(a, 1e-4)), s = Math.sin(a) || 1, k0 = a > 1e-3 ? Math.sin((1 - t) * a) / s : 1 - t, k1 = a > 1e-3 ? Math.sin(t * a) / s : t, m = vs + (ws - vs) * (1 - Math.exp(-r * dt)), q = 1 - Math.exp(-r * 0.35 * dt); v.x = (ax * k0 + bx * k1) * m; v.y = (ay * k0 + by * k1) * m; v.z = (az * k0 + bz * k1) * m; v.x += (x - v.x) * q; v.y += (y - v.y) * q; v.z += (z - v.z) * q; turned = true; } } // the path bends, the speed stays
    if (!turned) { const k = 1 - Math.exp(-r * dt); v.x += (x - v.x) * k; v.y += (y - v.y) * k; v.z += (z - v.z) * k; } const alt = p.y - this.ground.height(p.x, p.z); if (alt > 420 && v.y > 0) v.y *= Math.exp(-5 * dt);
    if (i.zip && alt > 2.5) { this.to('air'); this.slamming = true; v.x *= 0.25; v.z *= 0.25; v.y = -44; this.say('slamstart'); return; } const fall = v.y; this.move(v.x * dt, v.y * dt, v.z * dt); if (this.wallHit) this.slideOff(this.wallHit); const hs = Math.hypot(v.x, v.z); if (this.on) { if (v.y < 0.5 && hs < 9 && !i.up && this.T > 0.3) { this.big = fall < -8; this.say('drop'); return this.land(fall); } if (v.y < 0) v.y = 0; } if (p.y < 0.2 && this.ground.height(p.x, p.z) < 0) { p.y = 0.2; v.y = Math.max(0, v.y); }
  }

  // ---- how it looks: which motion, where it is in it, and how the body is tipped ----
  look(dt, i, { mag }) {
    const v = this.vel, p = this.pos, S = this.state, pw = this.pw, sp = Math.hypot(v.x, v.z), all = Math.hypot(v.x, v.y, v.z), H = this.hand > 0 ? 'L' : 'R'; let tw = sp > 0.6 ? Math.atan2(v.x, v.z) : this.yaw, rate = 9, A = 'idle', r = 1, tilt = 0, roll = 0, q = 8; this.speed = all;
    if (S === 'ground') {
      if (i.aim) { tw = i.yaw; rate = 18; } const was = this.yaw; if (this.deep) { A = 'swim'; r = 0.6 + sp * 0.35; tilt = sp > 0.5 ? 1.1 : 0.25; } else if (this.landT >= 0 && this.landK !== 'land') { A = this.landK; r = A === 'roll' ? this.landT / 0.5 : this.landT; q = 20; } else if (this.slideT >= 0) { A = 'slide'; r = this.slideT; } else if (this.charge > 0.18 && sp < 4.5) { A = 'charge'; r = this.charge; } else if (this.skid) A = 'skid'; else if (this.landT >= 0 && sp < 3) A = 'land'; else if (sp > 5.2) { A = 'sprint'; r = Math.min(2.1, sp / 7.086); tilt = clamp((sp - 8) / 40, 0, 0.35); } else if (sp > 2.4) { A = 'run'; r = sp / 3.91; } else if (sp > 0.25) { A = 'walk'; r = sp / 1.68; }
      if (sp > 1 && !i.aim && !this.deep) { const turn = wrap(tw - was) * Math.min(1, rate * dt); this.bk = lerp(this.bk || 0, clamp((turn / dt) * sp * 0.014, -0.3, 0.3), 1 - Math.exp(-7 * dt)); const a = clamp((sp - (this.ls ?? sp)) / dt, -30, 30); this.ac = lerp(this.ac || 0, a, 1 - Math.exp(-6 * dt)); tilt += clamp(this.ac * 0.012, -0.14, 0.16); roll = -this.bk; } else this.bk = this.ac = 0; this.ls = sp; // leaning into turns, into a start, back against a stop
    } else if (S === 'air') {
      const down = Math.atan2(-v.y, Math.max(sp, 0.5)), fall = pw < 0 ? 0 : ease(-v.y, 10, 30), k = 'leap' + H + this.leapN; if (this.trickT >= 0) { A = 'trick' + this.trickN; r = this.trickT / TRICKS[this.trickN].time; } else if (this.burstT >= 0) { A = 'burst'; r = this.burstT; tilt = 0.95; q = 12; } else if (this.slamming) { A = 'slam'; tilt = -0.15; } else if (this.dashT >= 0) { A = 'dash'; tilt = 0.3; } else if (this.glide > 0.4) { A = 'glide'; tilt = lerp(0.55, 1.2, ease(sp, 8, 22)); q = 5; } else if (this.diving > 0.4) { A = 'dive'; tilt = Math.min(2.85, Math.PI / 2 + down) * this.diving; q = 6; } else if (this.big) { A = 'bigleap'; r = Math.min(3, this.leapT); tilt = 0.14; } else if (pw < 0 || pw === 2) { A = v.y > 1 ? 'jump' : 'air'; } else if (fall > 0.35) { A = 'fall'; tilt = lerp(0.2, 1.05, fall); q = 5; } else { A = k; r = v.y < 6 && this.airT > 0.25 ? Math.min(1, this.airT - 0.25) : 0; tilt = v.y > 0 ? -0.1 : 0.2; q = 5.5; }
    } else if (S === 'swing') { // hanging from the line we can see
      A = 'swing' + H + this.style; r = this.sway; const L = this.line, a = [L.x - p.x, L.y - p.y - C0, L.z - p.z], b = [this.pivot.x - p.x, this.pivot.y - p.y - C0, this.pivot.z - p.z], la = Math.hypot(...a) || 1, lb = Math.hypot(...b) || 1, u = a.map((x, k) => (x / la) * 0.5 + (b[k] / lb) * 0.5), ul = Math.hypot(...u) || 1, fy = this.yaw, uf = (u[0] * Math.sin(fy) + u[2] * Math.cos(fy)) / ul, us = (u[0] * Math.cos(fy) - u[2] * Math.sin(fy)) / ul; tilt = Math.atan2(uf, u[1] / ul); roll = -Math.asin(clamp(us, -1, 1)); q = lerp(6, 11, ease(this.T, 0, 0.35)); rate = 7;
    } else if (S === 'wall') {
      const n = this.n; if (this.mode === 'side') { A = 'wallside'; r = Math.min(2.1, this.ws / 7.086); const hx = n.z * this.dir, hz = -n.x * this.dir; tw = Math.atan2(hx, hz); roll = -Math.asin(clamp((n.x * Math.cos(tw) - n.z * Math.sin(tw)) * 0.87, -1, 1)); tilt = 0.05; q = 12; rate = 14; } else { tw = Math.atan2(-n.x, -n.z); rate = 14; q = 10; if (v.y > 5.2) { A = 'wallup'; r = Math.min(2, v.y / 6); tilt = -0.95; } else if (all > 0.7) { A = 'climb'; r = clamp(Math.abs(v.y) > 0.5 ? v.y / 4.2 : 0.6, -0.95, 2); } else A = 'cling'; }
    } else if (S === 'zip') { A = 'zip'; r = this.T; const e = Math.atan2(v.y, sp); tilt = (Math.PI / 2 - e) * 0.8 * ease(Math.hypot(this.zt.x - p.x, this.zt.y - p.y, this.zt.z - p.z), 3, 12); q = 12; rate = 14; } else if (S === 'perch') { A = 'perch'; tw = Math.atan2(this.pn.x, this.pn.z); rate = 14; }
    else if (S === 'fly') { A = 'fly'; r = this.boost; const a = Math.atan2(sp, v.y >= 0 ? v.y : -v.y * 0.5); tilt = Math.min(a, lerp(0.9, 1.28, this.boost)) * ease(all, 2, 14); if (!(i.f > 0.2 && sp > 3)) tw = i.yaw; rate = lerp(5, 3, this.boost); q = 4; const d = wrap(tw - this.yaw) * rate, side = v.x * Math.cos(i.yaw) - v.z * Math.sin(i.yaw); this.bank += (clamp(d * Math.min(sp, 40) * 0.016 + side * 0.018, -0.75, 0.75) - this.bank) * (1 - Math.exp(-4 * dt)); roll = -this.bank; }
    if (this.surgeT >= 0 && (S === 'fly' || S === 'air')) { A = 'wave'; r = this.surgeT; }
    void mag; this.yaw += wrap(tw - this.yaw) * Math.min(1, rate * dt); this.fwd = [Math.sin(this.yaw), 0, Math.cos(this.yaw)]; this.anim = A; this.rate = r; const k = 1 - Math.exp(-q * dt); this.lean[0] += (tilt - this.lean[0]) * k; this.lean[1] += (roll - this.lean[1]) * k;
  }
}
