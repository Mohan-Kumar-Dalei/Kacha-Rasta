import * as THREE from 'three';
import { SPECS } from './specs.js';
import { seatOf, bodyOf } from './cars.js';
import { reach } from './people.js';
import { Avatar } from './avatar.js';

// Getting in: you walk to the driver's door, open it, sit down and pull it shut.
const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const turn = (a, b, t) => { let d = (b - a) % 6.28318; if (d > Math.PI) d -= 6.28318; if (d < -Math.PI) d += 6.28318; return a + d * t; };
const NO = ['bike', 'cycle'], CUT = {};

// The door in side view: front edge (with the hinges), back edge, bottom, top, and how far in it reaches
function outline(id) {
  const S = SPECS[id], h = seatOf(id), s = Math.sign(h[0]) || 1, big = S.mass > 5000, W = S.size[0] / 2, H = S.size[1], low = big ? h[1] - 0.75 : Math.max(0.3, h[1] - 0.3);
  return { s, zf: h[2] + (big ? 0.62 : 0.78), zr: h[2] - (big ? 0.42 : 0.4), y0: low, y1: Math.min(h[1] + (big ? 1.0 : 0.74), H - 0.1), x: W * (big ? 0.8 : 0.5), waist: h[1] + 0.3, rake: big ? 0.1 : 0.75 };
}
// Splits a body along the outline: what stays, the crumbs along the edge, and the door itself
function split(g, o) {
  const P = g.attributes.position, I = g.index.array, names = Object.keys(g.attributes), stay = [], door = {}, crumb = {}; for (const n of names) { door[n] = []; crumb[n] = []; }
  const read = (i) => Object.fromEntries(names.map((n) => { const a = g.attributes[n], v = []; for (let k = 0; k < a.itemSize; k++) v.push(a.getComponent(i, k)); return [n, v]; }));
  // each plane: positive inside the door
  const planes = [(p) => o.zf - p[2] - Math.max(0, p[1] - o.waist) * o.rake, (p) => p[2] - o.zr, (p) => p[1] - o.y0, (p) => o.y1 - p[1], (p) => p[0] * o.s - o.x], q = [0, 0, 0];
  const put = (to, poly) => { for (let i = 1; i < poly.length - 1; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) for (const n of names) to[n].push(...v[n]); };
  for (let t = 0; t < I.length; t += 3) {
    let out = false, whole = true; for (const f of planes) { let c = 0; for (let k = 0; k < 3; k++) { const i = I[t + k]; q[0] = P.getX(i); q[1] = P.getY(i); q[2] = P.getZ(i); if (f(q) > 0) c++; } if (!c) { out = true; break; } if (c < 3) whole = false; }
    if (out) { stay.push(I[t], I[t + 1], I[t + 2]); continue; }
    let poly = [read(I[t]), read(I[t + 1]), read(I[t + 2])]; if (whole) { put(door, poly); continue; }
    for (const f of planes) {
      const a = [], b = []; for (let i = 0; i < poly.length; i++) { const u = poly[i], v = poly[(i + 1) % poly.length], du = f(u.position), dv = f(v.position); (du > 0 ? a : b).push(u); if (du > 0 !== dv > 0) { const k = du / (du - dv), m = Object.fromEntries(names.map((n) => [n, u[n].map((x, j) => x + (v[n][j] - x) * k)])); a.push(m); b.push(m); } }
      if (b.length > 2) put(crumb, b); poly = a; if (poly.length < 3) break;
    }
    if (poly.length > 2) put(door, poly);
  }
  const make = (d) => { const r = new THREE.BufferGeometry(); for (const n of names) r.setAttribute(n, new THREE.BufferAttribute(new Float32Array(d[n]), g.attributes[n].itemSize)); r.computeBoundingSphere(); return r; }, rest = new THREE.BufferGeometry();
  for (const n of names) rest.setAttribute(n, g.attributes[n]); rest.setIndex(new THREE.BufferAttribute(new I.constructor(stay), 1)); rest.boundingSphere = g.boundingSphere; rest.boundingBox = g.boundingBox;
  return { rest, crumb: make(crumb), door: make(door) };
}
const cutOf = (id) => (CUT[id] ||= (() => { const t = bodyOf(id), o = outline(id); return { o, parts: [0, 1].map((n) => Object.fromEntries(['body', 'glass'].filter((k) => t.lods[n][k]).map((k) => [k, split(t.lods[n][k], o)]))) }; })());

// m: the built vehicle. Swaps the closed body for one with a door that swings
function hang(m) {
  if (NO.includes(m.id)) return null; const c = cutOf(m.id), o = c.o, swaps = [], group = new THREE.Group(), t = bodyOf(m.id), hx = o.s * (SPECS[m.id].size[0] / 2 - 0.06); group.position.set(hx, 0, o.zf); m.shell.add(group);
  const trim = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.8, side: THREE.DoubleSide }), own = [trim]; let hung = false;
  m.shell.traverse((q) => { if (!q.isMesh) return; for (const n of [0, 1]) for (const k of ['body', 'glass']) if (t.lods[n][k] && q.geometry === t.lods[n][k] && q.material.colorWrite !== false) swaps.push([q, n, k]); });
  const first = swaps.length ? Math.min(...swaps.map((s) => s[1])) : 0;
  for (const [q, n, k] of swaps) { const p = c.parts[n][k], e = new THREE.Mesh(p.crumb, q.material); e.userData.shared = true; e.renderOrder = q.renderOrder; q.add(e); swaps[swaps.findIndex((s) => s[0] === q)].push(q.geometry, e); q.geometry = p.rest; if (n === first) { const d = new THREE.Mesh(p.door, q.material); d.userData.shared = true; d.renderOrder = q.renderOrder; d.position.set(-hx, 0, -o.zf); d.castShadow = k === 'body'; group.add(d); hung = true; } }
  // the lining on its inner side
  const w = o.zf - o.zr - 0.08, h = Math.max(0.2, o.waist - o.y0 - 0.06), g = new THREE.BoxGeometry(0.05, h, w), l = new THREE.Mesh(g, trim); l.position.set(-o.s * 0.1, o.y0 + h / 2 + 0.03, -w / 2 - 0.04); group.add(l); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, w * 0.5), trim); arm.position.set(-o.s * 0.14, o.waist - 0.12, -w * 0.5); group.add(arm); own.push(g, arm.geometry);
  if (!hung) group.visible = false;
  return { o, handle: new V3(hx + o.s * 0.06, o.waist - 0.06, o.zr + 0.14), swing(a) { group.rotation.y = o.s * a * -1.1; }, off() { group.removeFromParent(); for (const [q, , , geo, e] of swaps) { q.geometry = geo; e.removeFromParent(); } for (const x of own) x.dispose(); } };
}

export class Board {
  // g: { scene, me, ground, snd, who, pw, from: [x, y, z], yaw, cam, done }
  constructor(g) {
    Object.assign(this, g); this.t = 0; const m = g.me.m, hip = (this.hip = seatOf(m.id)), S = m.spec, s = (this.s = Math.sign(hip[0]) || 1); this.door = hang(m); this.av = new Avatar(g.scene, g.who, g.pw); m.crew(false);
    this.p0 = new V3(...g.from); this.c0 = g.cam.position.clone(); this.q0 = g.cam.quaternion.clone(); this.f0 = g.cam.fov; const bike = !this.door;
    this.side = this.world(new V3(s * (S.size[0] / 2 + (bike ? 0.3 : 0.52)), 0, hip[2] + (bike ? 0 : 0.02))); this.side.y = g.ground.height(this.side.x, this.side.z); // where you stand to open it
    this.eye = this.world(new V3(s * (S.size[0] / 2 + 2.9), 0, hip[2] - 2.6 - S.size[2] * 0.12)); this.eye.y = Math.max(g.ground.height(this.eye.x, this.eye.z) + 1.35, this.side.y + 1.5);
    // round the vehicle, not through it
    const a = this.world(new V3(), this.p0, true), L = S.size[2] / 2 + 0.5, way = [this.p0]; if (a.x * s < S.size[0] / 2 - 0.1) { const e = a.z > 0 ? 1 : -1; way.push(this.world(new V3(Math.sign(a.x || s) * (S.size[0] / 2 + 0.5), 0, e * L)), this.world(new V3(s * (S.size[0] / 2 + 0.5), 0, e * L))); } way.push(this.side); this.way = way; let d = 0; for (let i = 1; i < way.length; i++) d += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z); this.len = d;
    const walk = (this.walk = clamp(d / (d > 4 ? 3.2 : 1.7), 0.15, 3.4)); this.run = d > 4; this.open = [walk - 0.1, walk + 0.5]; this.sit = [walk + 0.45, walk + 1.35]; this.shut = [walk + 1.5, walk + 1.95]; this.end = walk + (bike ? 1.6 : 2.15); this.yawN = g.yaw; this.said = 0; this.pel = 0.95;
  }
  world(v, from, back) { const p = this.me.v.pos, r = this.me.v.right, f = this.me.v.fwd, u = this.me.v.up; if (back) { const x = from.x - p.x, y = from.y - p.y, z = from.z - p.z; return v.set(x * r[0] + y * r[1] + z * r[2], x * u[0] + y * u[1] + z * u[2], x * f[0] + y * f[1] + z * f[2]); } return new V3(p.x + r[0] * v.x + u[0] * v.y + f[0] * v.z, p.y + r[1] * v.x + u[1] * v.y + f[1] * v.z, p.z + r[2] * v.x + u[2] * v.y + f[2] * v.z); }
  along(d) { const w = this.way; for (let i = 1; i < w.length; i++) { const l = Math.hypot(w[i].x - w[i - 1].x, w[i].z - w[i - 1].z); if (d <= l || i === w.length - 1) { const k = clamp(d / (l || 1), 0, 1); return [mix(w[i - 1].x, w[i].x, k), mix(w[i - 1].z, w[i].z, k), Math.atan2(w[i].x - w[i - 1].x, w[i].z - w[i - 1].z)]; } d -= l; } }
  update(dt) {
    this.t += dt; const { t, door, me, snd } = this, v = me.v, yaw = Math.atan2(v.fwd[0], v.fwd[2]), inn = Math.atan2(-v.right[0] * this.s, -v.right[2] * this.s), o = { lean: [0, 0], rate: 1, v: 0, vy: 0, aim: null };
    if (t < this.walk) { const [x, z, a] = this.along((t / this.walk) * this.len); this.yawN = turn(this.yawN, t > this.walk - 0.18 ? inn : a, 1 - Math.exp(-12 * dt)); Object.assign(o, { x, z, y: this.ground.height(x, z), yaw: this.yawN, anim: this.run ? 'run' : 'walk', rate: this.run ? 0.9 : 1.15 }); }
    else if (t < this.sit[0]) { this.yawN = turn(this.yawN, inn + this.s * 0.35, 1 - Math.exp(-9 * dt)); Object.assign(o, { x: this.side.x, z: this.side.z, y: this.side.y, yaw: this.yawN, anim: 'idle' }); }
    else { // down into the seat: the hips go where the driver's hips are
      const k = ease((t - this.sit[0]) / (this.sit[1] - this.sit[0])), seat = this.world(new V3(...this.hip)), up = Math.sin(k * Math.PI) * (this.hip[1] > 1 ? 0.25 : 0.04), x = mix(this.side.x, seat.x, k), z = mix(this.side.z, seat.z, k), py = mix(this.side.y + 0.95, seat.y, k) + up; this.yawN = turn(this.yawN, yaw, 1 - Math.exp(-7 * dt)); Object.assign(o, { x, z, y: py - this.pel, yaw: this.yawN, anim: k > 0.12 ? 'sit' : 'idle' });
    }
    if (!this.in) { this.av.update(dt, o); const P = this.av.P, h = P.bone('pelvis', new V3()); this.pel = mix(this.pel, clamp(h.y - this.av.g.position.y, 0.2, 1.1), 0.5); if (door && t > this.open[0] && t < this.sit[0] + 0.2) reach(P, ...(this.s > 0 ? ['upperarm_r', 'lowerarm_r', 'hand_r'] : ['upperarm_l', 'lowerarm_l', 'hand_l']), this.world(door.handle.clone()), new V3(0, -1, 0)); }
    if (door) { const a = ease((t - this.open[0]) / (this.open[1] - this.open[0])) * (1 - ease((t - this.shut[0]) / (this.shut[1] - this.shut[0]))); door.swing(a); }
    const cue = (n, at, f) => { if (this.said === n && t > at) { this.said++; f(); } };
    cue(0, this.open[0], () => door && snd.click(1)); cue(1, this.sit[1], () => { this.in = true; this.av.dispose(); me.m.crew(true); }); cue(2, door ? this.shut[1] - 0.04 : this.sit[1], () => snd.thud(door ? 0.34 : 0.12, 1));
    if (t > this.end) { this.free(); this.done?.(); return false; } return true;
  }
  // the picture: from where it was to the driver's door, then behind the vehicle. Called after the normal camera
  view(cam) {
    const a = ease(this.t / Math.min(1.5, this.walk + 0.4)), b = ease((this.t - this.end + 0.95) / 0.95), p = cam.position.clone(), q = cam.quaternion.clone(), f = cam.fov, at = this.world(new V3(this.hip[0] * 0.6, this.hip[1] + 0.25, this.hip[2] + 0.2)); cam.position.copy(this.eye); cam.lookAt(at); const dq = cam.quaternion.clone();
    cam.position.lerpVectors(this.c0, this.eye, a); const gy = this.ground.height(cam.position.x, cam.position.z) + 0.5; if (cam.position.y < gy) cam.position.y = gy; cam.quaternion.slerpQuaternions(this.q0, dq, a); cam.position.lerp(p, b); cam.quaternion.slerp(q, b); cam.fov = mix(mix(this.f0, 46, a), f, b); cam.updateProjectionMatrix();
  }
  free() { this.door?.off(); this.door = null; if (!this.in) { this.av.dispose(); this.me.m.crew(true); this.in = true; } }
}
