import * as THREE from 'three';
import { SPECS } from './specs.js';
import { clamp, lerp } from './noise.js';

// What the hands and eyes of the three powers do: lift a vehicle or a person
// over your head and throw it, strike so hard that vehicles fly, and, for
// SKYWARD, burn with the eyes. THREADLINE takes hold from far away, on a line.
const V = THREE.Vector3, UP = new V(0, 1, 0), a = new V(), b = new V(), d = new V(), wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
export class Might {
  // g: what the game lends: scene, traffic(), me(), foot(), look, ground, fx, signs, snd, pan, note, net(), others, wound, slam, aimPoint, free(own vehicle)
  constructor(g) {
    this.g = g; this.held = null; this.heat = new Map(); this.told = 0; this.beams = [];
    for (const [r, c, o] of [[0.012, 0xffffff, 1], [0.045, 0xff2a12, 0.55]]) for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.visible = false; m.frustumCulled = false; g.scene.add(m); this.beams.push([m, s]); }
  }
  // everything that can be moved within reach, nearest to where you look first
  near(R, wide) {
    const { g } = this, p = g.foot().w.pos, fx = Math.sin(g.look.yaw), fz = Math.cos(g.look.yaw); let best = null, e = 1e9; const all = [], test = (o, x, y, z, r) => { const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz), q = l - r; if (q > R || Math.abs(y - p.y) > R + 3) return; const c = (dx * fx + dz * fz) / (l || 1); if (c < wide && q > 0.6) return; all.push(o); const s = Math.max(0, q) * (2 - c); if (s < e) { e = s; best = o; } };
    const T = g.traffic(); for (const c of [...T.cars, ...T.parked]) if (c.x !== undefined && !c.up?.held) test({ c }, c.x, c.y, c.z, Math.max(c.hx, c.hz * 0.8)); for (const f of T.folk) if (f.cx !== undefined && f.hp > 0 && !f.up) test({ f }, f.cx, f.cy, f.cz, 0.3);
    const v = g.me().v; test({ own: v }, v.pos.x, v.pos.y, v.pos.z, v.spec.size[2] * 0.42); return { best, all };
  }
  grab() {
    const { g } = this, F = g.foot(), pw = F.w.pw; if (this.held) return this.toss(0); if (pw < 0) return g.note('Only someone with a power can lift that. Press P and choose Powers.', 3);
    const { best: o } = this.near(pw === 0 ? 32 : 5.5, pw === 0 ? 0.9 : 0.35); if (!o) return g.note(pw === 0 ? 'Look at a vehicle or a person to pull it to you' : 'Nothing to lift here', 2);
    const from = o.own ? g.me().v.pos : o.c ? o.c : { x: o.f.cx, y: o.f.cy, z: o.f.cz }; this.held = o; o.t = 0; o.x = from.x; o.y = from.y; o.z = from.z; o.yaw = o.own ? Math.atan2(o.own.fwd[0], o.own.fwd[2]) : o.c ? o.c.yaw : o.f.face || 0;
    if (o.own) { g.free(); o.own.body.setEnabled(false); } else if (o.c) { const c = o.c; c.up = { ...(c.up || { home: [c.x, c.y, c.z, c.yaw, c.pitch || 0] }), held: true, pitch: 0 }; } else o.f.up = { held: true };
    if (pw === 0) { g.snd.zip(); } g.snd.thud(0.7); g.traffic().scare(F.w.pos, 30); g.note('Click to throw it, G to put it down', 3);
  }
  // k: 0 puts it down in front, 1 throws it where you look
  toss(k) {
    const { g } = this, o = this.held, F = g.foot(); if (!o) return; this.held = null; const cp = Math.cos(g.look.pit), s = k ? [0, 34, 46, 38][F.w.pw + 1] : 0, v = [Math.sin(g.look.yaw) * cp * s, k ? Math.sin(g.look.pit) * s + 7 : 0, Math.cos(g.look.yaw) * cp * s];
    if (!k) { o.x += Math.sin(g.look.yaw) * 2.6; o.z += Math.cos(g.look.yaw) * 2.6; o.y = Math.max(g.ground.height(o.x, o.z) + 0.3, o.y - 2); } else { F.fist = 0.45; g.snd.boom(0.35); g.signs.ring(F.w.pos.x, F.w.pos.y + 1, F.w.pos.z, 5); }
    for (let i = 0; i < 3; i++) v[i] += [F.w.vel.x, F.w.vel.y, F.w.vel.z][i] * 0.6;
    if (o.own) { const B = o.own.body; B.setEnabled(true); this.lay(o); B.setLinvel({ x: v[0], y: v[1], z: v[2] }, true); B.setAngvel({ x: k * v[2] * 0.06, y: 0, z: -k * v[0] * 0.06 }, true); } else if (o.c) g.traffic().launch(o.c, o, v, k * 5); else g.traffic().launchFolk(o.f, o, v);
  }
  lay(o) { const B = o.own.body, h = o.yaw / 2; B.setTranslation({ x: o.x, y: o.y, z: o.z }, true); B.setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }, true); o.own.read(); const m = this.g.me(), q = o.own.rot; m.p.set(o.x, o.y, o.z); m.q.set(q.x, q.y, q.z, q.w); o.own.ppos = { ...o.own.pos }; o.own.prot = { ...q }; }
  // an open hand or a fist that moves more than the air: true when it took over the plain punch
  strike() {
    const { g } = this, F = g.foot(), w = F.w; if (w.pw < 0) return false; if (this.held) { this.toss(1); return true; } if (F.fist > 0 || !/ground|air|fly/.test(w.state)) return true;
    F.fist = 0.5; w.yaw = g.look.yaw; g.snd.puff('bandpass', 700, 200, 0.8, 0.35, 0.2); setTimeout(() => {
      if (!g.foot()) return; const K = [26, 40, 32][w.pw], cp = Math.cos(g.look.pit), dir = [Math.sin(g.look.yaw) * cp, Math.max(0.25, Math.sin(g.look.pit) + 0.25), Math.cos(g.look.yaw) * cp], { all } = this.near(2.6, 0.4), p = w.pos; let hit = false;
      for (const o of all) { hit = true; if (o.own) { g.free(); const m = o.own.spec.mass; o.own.body.applyImpulse({ x: dir[0] * K * 0.6 * m, y: dir[1] * K * 0.4 * m, z: dir[2] * K * 0.6 * m }, true); o.own.body.applyTorqueImpulse({ x: dir[2] * m * 4, y: 0, z: -dir[0] * m * 4 }, true); } else if (o.c) g.traffic().launch(o.c, o.c, [dir[0] * K, dir[1] * K * 0.6, dir[2] * K], 6); else { g.wound(o.f, 400, 1.3); g.traffic().launchFolk(o.f, { x: o.f.lie?.[0] ?? o.f.cx, y: o.f.cy + 0.8, z: o.f.lie?.[1] ?? o.f.cz, yaw: g.look.yaw }, [dir[0] * K * 0.7, 6, dir[2] * K * 0.7]); } }
      for (const o of g.others.values()) if (o.seen && Math.hypot(o.pos.x - p.x - dir[0] * 2, o.pos.z - p.z - dir[2] * 2) < 4) { hit = true; g.net().send({ t: 'hit', id: o.id, w: w.pw > 0 ? 'slam' : 'fist' }); }
      const x = p.x + dir[0] * 1.6, y = p.y + 1.2, z = p.z + dir[2] * 1.6; g.signs.ring(x, y, z, hit ? 9 : 4); if (hit) { g.snd.boom(0.7); g.net().send({ t: 'slam', p: [x, p.y, z] }); } for (let i = 0; i < (hit ? 26 : 8); i++) g.fx.add(x, y, z, dir[0] * 14 + (Math.random() - 0.5) * 10, (Math.random() - 0.2) * 6, dir[2] * 14 + (Math.random() - 0.5) * 10, 0.5, 0.08, 1.6, 1, 3, 0.7, 0.66, 0.6, 0.3);
    }, 130); return true;
  }
  // held down: burn where you look
  burn(dt, on) {
    const { g } = this, F = g.foot(); if (!on || !F) { for (const [m] of this.beams) m.visible = false; this.hum = 0; return; } const head = F.av.P.b.Head, { h, c } = g.aimPoint(160); if (F.w.state === 'ground') F.w.yaw += wrap(g.look.yaw - F.w.yaw) * Math.min(1, 12 * dt);
    F.av.g.updateMatrixWorld(true); head.getWorldPosition(a); const sx = Math.sin(F.w.yaw), cx = Math.cos(F.w.yaw); a.y += 0.075; a.x += sx * 0.1; a.z += cx * 0.1; const T = g.traffic(), P = g.hit; let car = null; // the first vehicle in the way
    for (const q of [...T.cars, ...T.parked]) if (q.x !== undefined && !q.up?.held) { b.set(q.x, q.y + SPECS[q.kind].size[1] * 0.5, q.z); d.subVectors(P, a); const l = d.length(); d.divideScalar(l || 1); b.sub(a); const t = b.dot(d); if (t > 0 && t < l + 2 && b.addScaledVector(d, -t).length() < Math.max(1, q.hz * 0.6) && (!car || t < car.t)) car = { q, t }; }
    for (const [m, s] of this.beams) { b.set(a.x + cx * s * 0.033, a.y, a.z - sx * s * 0.033); d.subVectors(P, b); const l = d.length(); m.visible = l > 0.3; m.position.copy(b).addScaledVector(d, 0.5); m.scale.set(0.8 + Math.random() * 0.5, l, 0.8 + Math.random() * 0.5); m.quaternion.setFromUnitVectors(UP, d.divideScalar(l || 1)); }
    for (let i = 0; i < 2; i++) g.fx.add(P.x, P.y, P.z, (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5, 0.4, 0.05, 0.02, 6, 1, 4, 1.2, 0.2, 1, 1); if (Math.random() < 0.4) g.fx.smoke(P.x, P.y + 0.1, P.z, 0, 0.8, 0, true);
    if ((this.hum = (this.hum || 0) - dt) <= 0) { this.hum = 0.12; g.snd.puff('bandpass', 1900, 1500, 5, 0.22, 0.16); g.snd.puff('lowpass', 240, 180, 1, 0.2, 0.16); g.net().send({ t: 'beam', p: [a.x, a.y, a.z, P.x, P.y, P.z] }); if (c) g.wound(c.f, 45, 1.2); if (h) g.net().send({ t: 'hit', id: h.o.id, w: 'beam' }); T.scare(P, 25); }
    if (car && !c && !h) { const q = car.q, n = (this.heat.get(q) || 0) + dt; this.heat.set(q, n); if (n > 0.9) { this.heat.delete(q); this.blast(q); } }
  }
  blast(q) { const { g } = this; g.traffic().launch(q, q, [(Math.random() - 0.5) * 6, 11, (Math.random() - 0.5) * 6], 5); q.up.burnt = true; g.snd.boom(1); g.signs.ring(q.x, q.y, q.z, 12); for (let i = 0; i < 46; i++) { const u = Math.random() * 6.28, s = 3 + Math.random() * 9; g.fx.add(q.x, q.y + 0.8, q.z, Math.cos(u) * s, 2 + Math.random() * 7, Math.sin(u) * s, 0.7 + Math.random() * 0.6, 0.5, 2.4, -1, 2, 3.2, 1.1 + Math.random() * 0.5, 0.15, 0.6); } for (const f of g.traffic().folk) if (f.cx !== undefined && f.hp > 0 && Math.hypot(f.cx - q.x, f.cz - q.z) < 5) g.wound(f, 80, 1); }
  update(dt, laser) {
    const { g } = this, F = g.foot(); this.burn(dt, laser); const o = this.held; if (!o || !F) return; o.t += dt; const w = F.w, size = o.own ? o.own.spec.size : o.c ? SPECS[o.c.kind].size : null, k = 1 - Math.pow(1 - clamp(o.t / (w.pw === 0 ? 0.6 : 0.4), 0, 1), 3), tx = w.pos.x + Math.sin(w.yaw) * 0.12, ty = w.pos.y + (size ? 2.0 : 2.12), tz = w.pos.z + Math.cos(w.yaw) * 0.12;
    if (o.t < 0.6 && k < 1) { const q = 1 - Math.exp(-9 * dt * (1 + k * 3)); o.x = lerp(o.x, tx, q); o.y = lerp(o.y, ty + (w.pw === 0 ? 1.5 * (1 - k) : 0), q); o.z = lerp(o.z, tz, q); } else { o.x = tx; o.y = ty; o.z = tz; }
    o.yaw += wrap(w.yaw + Math.PI / 2 - o.yaw) * Math.min(1, 6 * dt); if (w.pw === 0 && k < 0.95) { F.av.P.b.hand_r.getWorldPosition(a); g.signs.trace(a, b.set(o.x, o.y + 0.5, o.z)); }
    if (o.own) this.lay(o); else if (o.c) Object.assign(o.c, { x: o.x, y: o.y, z: o.z, yaw: o.yaw }); else Object.assign(o.f.up, { x: o.x, y: o.y, z: o.z, yaw: o.yaw });
  }
}
