import { SPECS } from './specs.js';
import { clamp, lerp, smooth } from './noise.js';

// One vehicle's physics on top of a Rapier rigid body. Rapier handles the hull
// hitting things; everything through the wheels is here: spring + damper +
// bump stop + anti-roll bar per wheel, a brush tyre (a bristle that stretches,
// slides, and renews as the wheel rolls, so it grips from standstill to top
// speed), soft ground that the tyre sinks into, engine, gearbox, low range,
// lockable diffs, winch, and the rider's balance on the bike. No three.js in
// here, so the same code runs headless in tools/sim.mjs.

export const GROUPS = { terrain: 1, solid: 2, car: 4 };
export const groups = (member, mask) => ((member << 16) | mask) >>> 0;
const G = 9.81;
const MU = [0.92, 0.6, 1.05, 0.66, 0.8], STIFF = [0.75, 0.42, 1, 0.45, 0.72], ROLL = [0.014, 0.075, 0.012, 0.07, 0.03];
const cross = (ax, ay, az, bx, by, bz, o) => { o[0] = ay * bz - az * by; o[1] = az * bx - ax * bz; o[2] = ax * by - ay * bx; return o; };

export class Vehicle {
  constructor(R, world, ground, id, spec) {
    this.R = R; this.world = world; this.ground = ground; this.id = id;
    const S = (this.spec = spec || SPECS[id]), m = S.mass;
    const [w, hgt, l] = S.size;
    const bd = R.RigidBodyDesc.dynamic().setCanSleep(false).setLinearDamping(0).setAngularDamping(0.04).setCcdEnabled(true);
    this.body = world.createRigidBody(bd);
    const hh = hgt * 0.62, k = m / 12;
    this.I = { x: k * (hh * hh + l * l) * 0.82, y: k * (w * w + l * l) * 0.82, z: k * (w * w + hh * hh) * (S.bike ? 2 : 0.95) };
    this.com = S.com;
    this.body.setAdditionalMassProperties(m, { x: S.com[0], y: S.com[1], z: S.com[2] }, this.I, { x: 0, y: 0, z: 0, w: 1 }, true);
    for (const [hx, hy, hz, x, y, z] of S.hull) {
      const rr = Math.min(hx, hy, hz) * 0.35;
      world.createCollider(R.ColliderDesc.roundCuboid(hx - rr, hy - rr, hz - rr, rr).setTranslation(x, y, z).setDensity(0).setFriction(0.35).setRestitution(0.08)
        .setCollisionGroups(groups(GROUPS.car, GROUPS.terrain | GROUPS.solid | GROUPS.car)), this.body);
    }
    this.wheels = [];
    S.axles.forEach((a, ai) => {
      const sides = a.track ? [1, -1] : [0], mw = (m * a.share) / sides.length, k = (mw * G) / (a.travel * a.sag), c = 2 * Math.sqrt(k * mw);
      for (const s of sides) this.wheels.push({
        a, ai, s, x: (s * a.track) / 2, z: a.z, r: a.r, k, cb: c * 0.3, cr: c * 0.46, mw, y0: a.r - a.travel * a.sag, travel: a.travel,
        I: (0.75 + a.r * a.r * 60 * a.w * 6) * a.r * a.r * 2.2, w: 0, ang: 0, c: a.travel * a.sag, cv: 0, c0: a.travel * a.sag, steer: 0, N: mw * G, grounded: false, slip: 0, slipLat: 0, dig: 0, sink: 0, fresh: 0, wall: 0, soft: false,
        bx: 0, by: 0, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0, surf: 4, mud: 0, fx: 0, fy: 0, wet: 0, pow: 0, hard: 0, tar: 0, mix: [0, 0, 0, 0, 1],
      });
    });
    // most sideways grip the body can take before it would tip: past this the tyres slide instead
    this.tip = S.bike ? 9 : (0.36 * Math.min(...S.axles.map((a) => a.track))) / S.com[1];
    this.auto = true; this.drive(true);
    this.brakeT = m * G * 0.95;
    this.gear = 1; this.rpm = S.engine.idle; this.shiftT = 0; this.thr = 0; this.brk = 0; this.st = 0; this.low = false; this.lock = false;
    this.speed = 0; this.vf = 0; this.ctl = { throttle: 0, steer: 0, hand: 0, pitch: 0 };
    this.winch = null; this.right180 = null; this.up = [0, 1, 0]; this.fwd = [0, 0, 1]; this.right = [1, 0, 0]; this.air = 0; this.water = 0; this.impact = 0; this.lean = 0;
    this.pos = { x: 0, y: 0, z: 0 }; this.rot = { x: 0, y: 0, z: 0, w: 1 }; this.ppos = { ...this.pos }; this.prot = { ...this.rot };
    this.vel = { x: 0, y: 0, z: 0 }; this.avel = { x: 0, y: 0, z: 0 };
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.mask = groups(0xffff, GROUPS.solid | GROUPS.car); this.solids = true;
    this._n = { x: 0, y: 1, z: 0 }; this._t = [0, 0, 0];
  }

  // four-wheel drive on or off: off sends everything to the front (hatchback) or the rear
  drive(on) { this.awd = on; for (const q of this.wheels) q.drv = q.a.drive && (on || !!q.a.steer === !!this.spec.fwd) ? 1 : 0; if (!this.wheels.some((q) => q.drv)) for (const q of this.wheels) q.drv = q.a.drive; this.nd = this.wheels.filter((q) => q.drv).length; }
  // the player's own gear change: -1 reverse, 0 neutral. False when the engine or the box would not take it
  shift(d) {
    const S = this.spec, g = clamp(this.gear + d, -1, S.gears.length); if (this.auto) { this.auto = false; } if (g === this.gear) return true; if (g < 0 && this.vf > 2) return false; if (g > 0 && this.gear <= 0 && this.vf < -2) return false;
    if (g > 0 && d < 0 && (Math.abs(this.vf) / this.wheels[this.wheels.length - 1].r) * S.final * (this.low ? S.low : 1) * S.gears[g - 1] * 9.549 > S.engine.red * 1.08) return false;
    this.gear = g; this.shiftT = S.engine.diesel ? 0.26 : 0.14; return true;
  }
  automatic(on) { this.auto = on; if (on && this.gear === 0) this.gear = 1; }

  place(x, z, yaw, lift = 0.35) {
    const y = Math.max(this.ground.height(x, z), this.deck ? this.deck(x, z) : -1e9, -0.4) + lift;
    const n = this.ground.normal(x, z, {}, 1.6);
    // yaw about the up axis, then tilt onto the slope
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), tx = n.z, tz = -n.x, l = Math.hypot(tx, tz), a = Math.acos(clamp(n.y, -1, 1)) / 2, s = l > 1e-5 ? Math.sin(a) / l : 0, w = Math.cos(a);
    const X = tx * s, Z = tz * s;
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation({ x: X * cy - Z * sy, y: w * sy, z: Z * cy + X * sy, w: w * cy }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const q of this.wheels) { q.w = q.bx = q.by = q.dig = q.sink = 0; q.c = q.c0; }
    this.winch = null; this.right180 = null; this.hold(false); this.gear = 1; this.st = 0; this.thr = 0; this.brk = 1;
    this.read(); this.ppos = { ...this.pos }; this.prot = { ...this.rot };
  }

  hold(on) { if (this.held !== on) this.body.setGravityScale(on ? 0 : 1, true); this.held = on; this.still = 0; }

  read() {
    const b = this.body, p = b.translation(), q = b.rotation(), v = b.linvel(), o = b.angvel();
    Object.assign(this.pos, p); Object.assign(this.rot, q); Object.assign(this.vel, v); Object.assign(this.avel, o);
    const { x, y, z, w } = q, U = this.up, F = this.fwd, L = this.right; // `right` is the +x axis (the driver's left hand)
    L[0] = 1 - 2 * (y * y + z * z); L[1] = 2 * (x * y + w * z); L[2] = 2 * (x * z - w * y);
    U[0] = 2 * (x * y - w * z); U[1] = 1 - 2 * (x * x + z * z); U[2] = 2 * (y * z + w * x);
    F[0] = 2 * (x * z + w * y); F[1] = 2 * (y * z - w * x); F[2] = 1 - 2 * (x * x + y * y);
    this.vf = v.x * F[0] + v.y * F[1] + v.z * F[2]; this.speed = Math.hypot(v.x, v.y, v.z);
  }

  torqueAt(rpm) {
    const e = this.spec.engine;
    if (rpm > e.red) return 0;
    const u = rpm < e.peak ? (e.peak - rpm) / (e.peak - e.idle * 0.5) : (rpm - e.peak) / (e.red * 1.25 - e.peak);
    return e.torque * (1 - (rpm < e.peak ? 0.42 : 0.72) * u * u);
  }

  step(h) {
    Object.assign(this.ppos, this.pos); Object.assign(this.prot, this.rot);
    this.read();
    const S = this.spec, C = this.ctl, gr = this.ground, U = this.up, F = this.fwd, L = this.right, P = this.pos, V = this.vel, O = this.avel, W = this.wheels, m = S.mass;
    const cx = P.x + L[0] * S.com[0] + U[0] * S.com[1] + F[0] * S.com[2], cy = P.y + L[1] * S.com[0] + U[1] * S.com[1] + F[1] * S.com[2], cz = P.z + L[2] * S.com[0] + U[2] * S.com[1] + F[2] * S.com[2];
    // ---- standing still means still: once settled the vehicle is held until something asks it to move ----
    const idle = (Math.abs(C.throttle) < 0.02 || (!this.auto && this.gear === 0) || (!this.auto && C.throttle < 0)) && !this.winch && !this.right180 && U[1] > 0.6, av = Math.hypot(O.x, O.y, O.z);
    if (this.held) {
      if (idle && this.speed < 0.35 && av < 0.35 && Math.abs(C.steer - this.heldSt) < 0.9) {
        this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        const lim = Math.min(S.steerMax, 1), want = C.steer * lim; this.st += clamp(want - this.st, -2 * h, 2 * h); for (const q of W) { q.w = 0; q.slip = q.slipLat = 0; q.steer = q.a.steer * this.st; } this.rpm += (S.engine.idle - this.rpm) * Math.min(1, 6 * h); this.thr = 0; this.brk = 0; if (this.auto) this.gear = 1; return;
      }
      this.hold(false);
    } else if (idle && this.contacts >= W.length - 1 && this.speed < 0.17 && av < 0.5) { if ((this.still = (this.still || 0) + h) > 0.45) { this.hold(true); this.heldSt = C.steer; } } else this.still = 0;
    let Jx = 0, Jy = 0, Jz = 0, Tx = 0, Ty = 0, Tz = 0;
    const t = this._t, push = (fx, fy, fz, px, py, pz) => { Jx += fx; Jy += fy; Jz += fz; cross(px - cx, py - cy, pz - cz, fx, fy, fz, t); Tx += t[0]; Ty += t[1]; Tz += t[2]; };

    // ---- pedals and gearbox ----
    const stick = C.throttle, rev = this.gear < 0, vf = this.vf;
    let thr = 0, brk = 0;
    if (!this.auto) { thr = Math.max(0, stick); brk = Math.max(0, -stick); if (Math.abs(stick) < 0.02 && Math.abs(vf) < 0.7) brk = 0.5; }
    else if (stick > 0.02) { if (rev && vf < -0.8) brk = stick; else { thr = stick; if (rev) { this.gear = 1; this.shiftT = 0.12; } } }
    else if (stick < -0.02) { if (!rev && vf > 1.0) brk = -stick; else { thr = -stick; if (!rev) { this.gear = -1; this.shiftT = 0.16; } } }
    else if (Math.abs(vf) < 0.7) brk = 0.5; // hold it on a slope
    this.thr += clamp(thr - this.thr, -8 * h, 5 * h); this.brk += clamp(brk - this.brk, -10 * h, 6 * h);
    const e = S.engine, lowK = this.low ? S.low : 1, ratio = this.gear === 0 ? 0 : S.final * lowK * (this.gear < 0 ? S.gears[0] * 0.92 : S.gears[this.gear - 1]);
    let wd = 0; for (const q of W) if (q.drv) wd += q.w; wd /= this.nd;
    const coupled = Math.abs(wd) * ratio * 9.549, stall = e.idle + this.thr * (e.peak - e.idle) * 0.62;
    const rpmT = this.gear === 0 ? e.idle + this.thr * (e.red * 0.97 - e.idle) : Math.max(coupled, stall, e.idle);
    this.rpm += (Math.min(rpmT, e.red * 1.02) - this.rpm) * Math.min(1, 14 * h);
    if (this.shiftT > 0) this.shiftT -= h;
    else if (this.auto && this.gear > 0) {
      const top = S.gears.length, upAt = lerp(0.52, 0.9, this.thr) * e.red, r2 = this.gear > 1 ? S.gears[this.gear - 2] / S.gears[this.gear - 1] : 1;
      const roll = Math.abs(vf) / W[W.length - 1].r * ratio * 9.549; // road speed, so wheelspin doesn't shift up
      if (coupled > upAt && roll > upAt * 0.72 && this.gear < top) { this.gear++; this.shiftT = e.diesel ? 0.3 : 0.16; }
      else if (this.gear > 1 && coupled * r2 < lerp(0.42, 0.74, this.thr) * e.red) { this.gear--; this.shiftT = e.diesel ? 0.24 : 0.12; }
    }
    const inWater = clamp((-0.05 - (P.y + S.wade * U[1])) * 4, 0, 1); // water above the intake chokes it
    let Te = this.shiftT > 0 ? 0 : (this.torqueAt(this.rpm) * this.thr * (1 - 0.9 * inWater) - (coupled > e.idle * 1.15 ? (1 - this.thr) * e.torque * 0.16 : 0));
    if (coupled > e.red) Te = -e.torque * 0.3;
    if (S.bike && F[1] > 0.42 && this.thr > 0) Te *= clamp(1 - (F[1] - 0.42) * 4, 0, 1); // the rider eases off before looping out
    const Tw = (Te * ratio * 0.88 * (this.gear < 0 ? -1 : 1)) / this.nd, Iref = this.shiftT > 0 ? 0 : (e.inertia * ratio * ratio) / this.nd;

    // ---- steering: less lock with speed, quicker to straighten ----
    const grip = 0.62, wb = S.axles[0].z - S.axles[S.axles.length - 1].z, vv = Math.max(vf * vf, 1);
    const lim = Math.min(S.steerMax, Math.atan((wb * G * (S.bike ? 0.78 : Math.min(grip * 1.55, this.tip * 1.08))) / vv) + (S.bike ? 0.01 : 0.05));
    const want = C.steer * lim, rate = (S.bike ? 3.2 : m > 5000 ? 1.5 : 2.4) * (Math.abs(want) < Math.abs(this.st) ? 1.7 : 1);
    this.st += clamp(want - this.st, -rate * h, rate * h);

    // ---- wheels: find the ground ----
    let contacts = 0, hit = 0;
    const gm = 0.6, MF = gr.mud, pull = !S.bike && this.awd && this.nd > 2 ? 0.84 + (this.lock ? 0.08 : 0) + (this.low ? 0.08 : 0) : 0, mudK = Math.max(S.mudK, pull * 1.45), belly = S.hull[0][4] - S.hull[0][1]; // all wheels pulling: it claws its way out of mud that holds two wheels fast
    for (const q of W) {
      const st = q.a.steer * this.st; q.steer = st;
      const cs = Math.cos(st), sn = Math.sin(st);
      const fx = F[0] * cs + L[0] * sn, fy = F[1] * cs + L[1] * sn, fz = F[2] * cs + L[2] * sn;
      const hx = P.x + L[0] * q.x + U[0] * q.y0 + F[0] * q.z, hy = P.y + L[1] * q.x + U[1] * q.y0 + F[1] * q.z, hz = P.z + L[2] * q.x + U[2] * q.y0 + F[2] * q.z; // hub at full droop
      let best = -1, bx = 0, by = 0, bz = 0, nx = 0, ny = 1, nz = 0, solid = false;
      // the tyre is a disc: five points round its lower half touch the ground
      if (U[1] > 0.12) for (let i = -2; i <= 2; i++) {
        const s = Math.sin(i * 0.46), c = Math.cos(i * 0.46), px = hx + q.r * (s * fx - c * U[0]), py = hy + q.r * (s * fy - c * U[1]), pz = hz + q.r * (s * fz - c * U[2]);
        const n = gr.normal(px, pz, this._n, gm), dn = n.x * U[0] + n.y * U[1] + n.z * U[2];
        if (dn < 0.25) continue;
        let gy = gr.height(px, pz); if (q.soft) { const e = MF.at(px, pz); gy += e > 0 ? e * 0.5 - q.sink : -Math.max(-e, q.sink); } // down in the rut
        const d = ((gy - py) * n.y) / dn;
        if (d > best) { best = d; bx = px; bz = pz; by = py; nx = n.x; ny = n.y; nz = n.z; }
      }
      const mix = gr.surface(bx || hx, bz || hz);
      // solid things: rocks, bridge, ramps, other vehicles
      if (this.solids) for (let i = -1; i <= 1; i++) {
        const s = i * 0.62 * q.r, dr = q.r * (i ? 0.785 : 1), lift = q.travel + 0.25, ray = this.ray;
        ray.origin.x = hx + fx * s + U[0] * lift; ray.origin.y = hy + fy * s + U[1] * lift; ray.origin.z = hz + fz * s + U[2] * lift;
        ray.dir.x = -U[0]; ray.dir.y = -U[1]; ray.dir.z = -U[2];
        const c = this.world.castRayAndGetNormal(ray, lift + dr, true, undefined, this.mask, undefined, this.body);
        if (!c || c.timeOfImpact < 1e-3) continue;
        const d = lift + dr - c.timeOfImpact, n = c.normal, dn = n.x * U[0] + n.y * U[1] + n.z * U[2];
        if (d > best && dn > 0.2) { best = d; solid = true; nx = n.x; ny = n.y; nz = n.z; bx = ray.origin.x - U[0] * c.timeOfImpact; by = ray.origin.y - U[1] * c.timeOfImpact; bz = ray.origin.z - U[2] * c.timeOfImpact; }
      }
      let mu = 0, stiff = 0, roll = 0, sink = 0;
      if (solid) { q.soft = false; q.wall = 0; q.fresh = 0; mu = 1.0; stiff = 1; roll = 0.012; q.mud = 0; q.surf = 2; q.hard = 1; q.tar = 0; q.mix.fill(0); q.mix[2] = 1; }
      else {
        let top = 0; q.surf = 4;
        for (let i = 0; i < 5; i++) { mu += MU[i] * mix[i] * (i === 1 ? mudK : 1); stiff += STIFF[i] * mix[i]; roll += ROLL[i] * mix[i]; if (mix[i] > top) { top = mix[i]; q.surf = i; } }
        if (mix.tar) { mu = lerp(mu, 1.06, mix.tar); stiff = lerp(stiff, 1, mix.tar); roll = lerp(roll, 0.011, mix.tar); if (mix.tar > 0.7) q.surf = 2; }
        best += gr.grit(bx, bz, mix) * (1 - 0.85 * mix.tar);
        // soft ground gives way under load; a spinning wheel digs itself in
        const load = clamp(q.N / (q.r * q.a.w * 62000), 0.3, 1.7);
        q.mud = mix[1]; q.hard = Math.max(mix[2], mix.tar > 0.7 ? 1 : 0); for (let i = 0; i < 5; i++) q.mix[i] = mix[i]; q.tar = mix.tar;
        const dp = mix[1] > 0.3 && gr.deep ? gr.deep(bx, bz) * mix[1] : 0; q.deep = dp; q.dig = clamp(q.dig + (mix[1] * 0.05 * (1 + 1.6 * dp) * (1 - 0.8 * pull) / mudK + mix[3] * 0.028) * clamp(Math.abs(q.slip) - 0.8, 0, 6) * h - q.dig * Math.abs(vf) * 0.5 * h, 0, Math.max(q.dig - h * 0.25, q.r * (MF ? (0.6 + 0.45 * dp) * (1 - 0.7 * pull) : 0.42)));
        sink = ((mix[1] * (MF ? 0.15 + 0.27 * dp * (1 - 0.35 * pull) : 0.12)) / mudK + mix[3] * 0.045) * load + q.dig;
        if (pull && mix[1] > 0.3) sink = Math.min(sink, Math.max(0.05, belly * 0.45)); // and stays up off its belly
        q.sink += (sink - q.sink) * Math.min(1, 9 * h); q.fresh = q.sink;
        if (q.soft) { q.fresh = clamp(q.sink + MF.at(bx, bz), 0, q.sink); const w = q.a.w * 0.5 + 0.14; q.wall = clamp((MF.at(bx - L[0] * w, bz - L[2] * w) - MF.at(bx + L[0] * w, bz + L[2] * w)) * 1.3, -0.35, 0.35); } else { best -= q.sink; q.wall = 0; }
        q.soft = !!MF && (mix[1] > 0.12 || mix[3] > 0.3) && mix.tar < 0.5;
      }
      mu *= S.tyre * (1 - 0.46 * (1 - 0.9 * pull) * (solid ? 0 : q.deep || 0)); // nothing to hold on to in the deep mud
      const lastC = q.c;
      q.grounded = best > 0;
      q.mu = mu; q.stiff = stiff; q.roll = roll + (q.fresh * (0.5 + 0.9 * (solid ? 0 : q.deep || 0)) + q.sink * (0.1 + 0.72 * (solid ? 0 : q.deep || 0))) * (1 - 0.6 * pull); 
      q.fxd = [fx, fy, fz];
      if (!q.grounded) { q.N = 0; q.c += (0 - q.c) * Math.min(1, 12 * h); q.slip *= 0.9; q.slipLat *= 0.9; q.bx = q.by = 0; q.px = hx - U[0] * q.r; q.py = hy - U[1] * q.r; q.pz = hz - U[2] * q.r; continue; }
      contacts++;
      q.c = Math.min(best, q.travel * 1.12);
      q.cv = (q.c - lastC) / h;
      q.px = bx + U[0] * best; q.py = by + U[1] * best; q.pz = bz + U[2] * best;
      if (solid) { q.px = bx; q.py = by; q.pz = bz; }
      const nl = Math.hypot(nx, ny, nz) || 1; q.nx = nx / nl; q.ny = ny / nl; q.nz = nz / nl;
      q.over = best;
      if (q.c > q.travel * 0.97 && q.cv > 1.2) hit = Math.max(hit, q.cv);
    }

    // ---- wheels: springs ----
    for (let i = 0; i < W.length; i++) {
      const q = W[i];
      if (!q.grounded) continue;
      // closing speed of the hull on the contact, along the ground normal
      const rx = q.px - cx, ry = q.py - cy, rz = q.pz - cz;
      const vx = V.x + O.y * rz - O.z * ry, vy = V.y + O.z * rx - O.x * rz, vz = V.z + O.x * ry - O.y * rx;
      const vn = -(vx * q.nx + vy * q.ny + vz * q.nz);
      let f = q.k * q.c + vn * (vn > 0 ? q.cb : q.cr);
      const stop = q.over - q.travel * 0.82;
      if (stop > 0) f += q.k * (6 * stop * Math.min(1, stop / (0.1 * q.travel)) + Math.max(0, q.over - q.travel) * 16) + Math.max(0, vn) * q.cb * 1.6;
      if (q.s) { const o = W[q.s > 0 ? i + 1 : i - 1]; f += q.k * q.a.bar * (q.c - (o.grounded ? o.c : 0)); }
      q.N = clamp(f, 0, q.mw * G * 9);
      const j = q.N * h; push(q.nx * j, q.ny * j, q.nz * j, q.px, q.py, q.pz);
      q.vx = vx; q.vy = vy; q.vz = vz;
    }

    // ---- wheels: tyres and driveline, in finer steps ----
    const sub = 4, hs = h / sub, lockT = this.lock ? 1 : S.bike ? 1 : pull && W.some((q) => q.mud > 0.3) ? 0.6 : 0.16;
    const hand = C.hand, brakeT = (this.brk * this.brakeT) / W.length;
    for (const q of W) {
      q.ax = q.ay = 0;
      if (!q.grounded) { q.F = null; continue; }
      const [fx, fy, fz] = q.fxd, d = fx * q.nx + fy * q.ny + fz * q.nz;
      let ax = fx - q.nx * d, ay = fy - q.ny * d, az = fz - q.nz * d; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
      const s = cross(q.nx, q.ny, q.nz, ax, ay, az, [0, 0, 0]);
      q.F = [ax, ay, az, s[0], s[1], s[2]];
      q.vl = q.vx * ax + q.vy * ay + q.vz * az; q.vs = q.vx * s[0] + q.vy * s[1] + q.vz * s[2];
    }
    for (let n = 0; n < sub; n++) {
      wd = 0; for (const q of W) if (q.drv) wd += q.w; wd /= this.nd;
      for (const q of W) {
        const I = q.I + (q.drv ? Iref : 0);
        let T = 0;
        if (q.drv) { T += Tw; const K = (0.35 * q.I) / hs, cap = lockT * (Math.abs(Tw) * 2 + q.mw * G * q.r * 0.9); T += clamp((wd - q.w) * K, -cap, cap); }
        if (q.grounded) {
          const K = (13 * q.stiff * q.N) / 0.38 + 1, rollv = Math.abs(q.w * q.r) * 0.5 + Math.abs(q.vl) * 0.5, ren = Math.min(1, (rollv / 0.38) * hs);
          const sl = q.w * q.r - q.vl, ss = -q.vs;
          q.bx += sl * hs - q.bx * ren; q.by += ss * hs - q.by * ren;
          const slide = Math.hypot(sl, ss), max = q.mu * q.N * (1 - 0.16 * smooth(0.6, 6, slide));
          const damp = q.N * 0.05, dl = q.N * (0.05 + 0.55 * Math.exp(-rollv / 1.4)); // a slow tyre barely rings
          let fl = K * q.bx + damp * sl, fs = K * q.by + dl * ss;
          const f = Math.hypot(fl, fs);
          if (f > max) { const g = max / f; fl *= g; fs *= g; q.bx = (q.bx * g); q.by = (q.by * g); }
          const side = this.tip * q.N; if (Math.abs(fs) > side) { q.by *= side / Math.abs(fs); fs = Math.sign(fs) * side; }
          q.ax += fl / sub; q.ay += fs / sub;
          T -= fl * q.r;
          q.slip = sl; q.slipLat = ss;
        }
        q.w += (T / I) * hs;
        // brakes and rolling drag can stop the wheel but never turn it backwards
        const b = ((brakeT * q.a.brake + (hand && !q.a.steer ? hand * this.brakeT * 0.5 : 0)) * q.r + (q.grounded ? q.roll * q.N * q.r : 0) + 1.5) / I * hs;
        q.w = Math.abs(q.w) <= b ? 0 : q.w - Math.sign(q.w) * b;
      }
    }
    for (const q of W) {
      q.ang = (q.ang + q.w * h) % (Math.PI * 2);
      if (!q.F) { q.fx = q.fy = 0; continue; }
      const f = q.F; let fl = q.ax, fs = q.ay;
      q.fx = fl; q.fy = fs; fs += (q.wall || 0) * q.N; // the side of a rut steers the wheel
      fl -= (q.fresh * 0.75 + q.sink * 0.15) * q.N * clamp(q.vl / 0.8, -1, 1); // pushing soft ground out of the way
      // on the bike the tyre line runs through the hull's balance, so lift the side force
      const up = S.bike ? 0.55 : 0;
      push(f[0] * fl * h, f[1] * fl * h, f[2] * fl * h, q.px, q.py, q.pz);
      push(f[3] * fs * h, f[4] * fs * h, f[5] * fs * h, q.px + U[0] * up, q.py + U[1] * up, q.pz + U[2] * up);
    }
    this.air = contacts ? 0 : this.air + h; this.contacts = contacts; if (hit) this.impact = Math.max(this.impact, hit);

    // ---- air and water ----
    const dr = 0.6 * S.cda * this.speed * h; Jx -= V.x * dr; Jy -= V.y * dr; Jz -= V.z * dr;
    let wet = 0;
    const [sw, sh, sl] = S.size;
    if (P.y < 1) for (let i = 0; i < 4; i++) {
      const a = (i & 1 ? 0.42 : -0.42) * sw, c = (i & 2 ? 0.42 : -0.42) * sl, px = P.x + L[0] * a + F[0] * c + U[0] * 0.3, py = P.y + L[1] * a + F[1] * c + U[1] * 0.3, pz = P.z + L[2] * a + F[2] * c + U[2] * 0.3;
      const d = clamp(-py / (sh * 0.75), 0, 1); if (!d) continue; wet += d / 4;
      const f = m * G * 0.24 * d * h, k = m * 0.5 * d * h; push(-V.x * k * 0.5, f - V.y * k, -V.z * k * 0.5, px, py + 0.3, pz);
    }
    this.water = wet;

    // ---- winch ----
    if (this.winch) {
      const w = this.winch, hz = sl * 0.48, px = P.x + F[0] * hz + U[0] * 0.6, py = P.y + F[1] * hz + U[1] * 0.6, pz = P.z + F[2] * hz + U[2] * 0.6;
      const dx = w.x - px, dy = w.y - py, dz = w.z - pz, d = Math.hypot(dx, dy, dz) || 1;
      if (w.pull) w.len = Math.max(1.5, Math.min(w.len, d + 0.1) - 1.5 * h);
      const f = clamp((d - w.len) * m * 60, 0, m * G * 1.15) * h; w.load = f / h / (m * G);
      push((dx / d) * f, (dy / d) * f, (dz / d) * f, px, py, pz);
      if (d < 2.2 || d > 45) this.winch = null;
    }

    // ---- balance ----
    const ow = O.x * F[0] + O.y * F[1] + O.z * F[2], op = O.x * L[0] + O.y * L[1] + O.z * L[2];
    if (S.bike) {
      // lean into the turn so the pull of the turn and gravity line up through the tyres
      const yr = (vf * Math.tan(this.st)) / wb, lean = clamp(Math.atan((vf * yr) / G), -0.74, 0.74);
      this.lean += (lean - this.lean) * Math.min(1, 6 * h);
      const fh = Math.hypot(F[0], F[2]) || 1, lx = F[2] / fh, lz = -F[0] / fh; // level left
      const c = Math.cos(this.lean), s = Math.sin(this.lean), dx = lx * s, dy = c, dz = lz * s;
      cross(U[0], U[1], U[2], dx, dy, dz, t);
      const err = t[0] * F[0] + t[1] * F[1] + t[2] * F[2] + (U[1] < 0 ? 1 : 0), k = contacts ? 170 : 60;
      const a = this.I.z * (k * err - 2 * 0.95 * Math.sqrt(k) * ow) * h;
      Tx += F[0] * a; Ty += F[1] * a; Tz += F[2] * a;
      const pt = contacts ? -op * this.I.x * 1.2 * h : this.I.x * (C.pitch * 6 - op * 2.2) * h;
      Tx += L[0] * pt; Ty += L[1] * pt; Tz += L[2] * pt;
      const oy = O.x * U[0] + O.y * U[1] + O.z * U[2], yt = contacts ? this.I.y * (yr * 0.98 - oy) * 7 * h : 0; Tx += U[0] * yt; Ty += U[1] * yt; Tz += U[2] * yt;
    } else if (contacts && U[1] > 0.45 && !this.right180) { // stability control: catches a tip before it becomes a roll
      const n = gr.normal(cx, cz, this._n, 1.4), r = L[0] * n.x + L[1] * n.y + L[2] * n.z, over = Math.abs(r) - 0.07; // r: how far the body leans against the ground
      if (over > 0 && this.speed > 1.5) { const a = this.I.z * clamp(-Math.sign(r) * over * 90 - ow * 5, -26, 26) * h; Tx += F[0] * a; Ty += F[1] * a; Tz += F[2] * a; }
    } else if (!contacts) {
      const a = this.I.x * (C.pitch * 1.1 - op * 0.5) * h, b = -this.I.z * (C.steer * 1.1 + ow * 0.5) * h * 0.8;
      Tx += L[0] * a + F[0] * b; Ty += L[1] * a + F[1] * b; Tz += L[2] * a + F[2] * b;
    } else if (U[1] < 0.35 && !this.right180) { // on its side: rocking the stick helps it back onto its wheels
      const b = -this.I.z * C.steer * 7 * h; Tx += F[0] * b; Ty += F[1] * b; Tz += F[2] * b;
    }
    // ---- the recovery winch rolls an overturned vehicle back onto its wheels ----
    if (this.right180) {
      const r = this.right180; r.t += h;
      let [ax, , az] = cross(U[0], U[1], U[2], 0, 1, 0, [0, 0, 0]); const s0 = Math.hypot(ax, az);
      if (s0 < 0.35 && U[1] < 0) { ax += F[0] * r.side; az += F[2] * r.side; }
      const l = Math.hypot(ax, az) || 1, ang = Math.acos(clamp(U[1], -1, 1)), w = Math.min(1.25, r.t * 1.6, 0.25 + ang * 1.5) * (U[1] > 0.995 ? 0 : 1); ax = (ax / l) * w; az = (az / l) * w;
      const ex = ax - O.x, ey = -O.y * 0.5, ez = az - O.z, ef = ex * F[0] + ey * F[1] + ez * F[2], g = Math.min(0.5, 14 * h), a = this.I.z * ef * g, b = this.I.x * g;
      Tx += F[0] * a + (ex - F[0] * ef) * b; Ty += F[1] * a + (ey - F[1] * ef) * b; Tz += F[2] * a + (ez - F[2] * ef) * b;
      if (U[1] < 0.8) { Jy += m * G * 0.92 * h - Math.max(0, V.y - 0.5) * m * 4 * h; Jx -= V.x * m * 2.2 * h; Jz -= V.z * m * 2.2 * h; }
      if (U[1] > 0.93 && (contacts >= W.length / 2 || r.t > 6)) this.right180 = null; else if (r.t > 8) { this.right180 = null; r.fail = true; }
    }
    this.body.applyImpulse({ x: Jx, y: Jy, z: Jz }, true);
    this.body.applyTorqueImpulse({ x: Tx, y: Ty, z: Tz }, true);
  }
}
