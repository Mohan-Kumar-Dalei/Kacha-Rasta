// Bakes motion-capture and library clips onto TOOFAN's skeleton.
//   node tools/bake-anims.mjs <sources dir> [list.json] [out name]
// Sources (all free to use): Quaternius Universal Animation Library 1 + 2 (CC0)
// and the CMU Graphics Lab motion capture database (BVH port by B. Hahne).
// Output: public/anim/<out>.json + .bin  (22 bones + hips position, 30 fps)
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { readGltf, readBvh } from './rig.mjs';

const [, , SRC, LIST = 'tools/clips.json', OUT = 'moves'] = process.argv;
const FPS = 30;
const BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
const NEXT = { upperarm: 'lowerarm', lowerarm: 'hand', thigh: 'calf', calf: 'foot' };

const UAL1 = { pelvis: 'DEF-hips', spine_01: 'DEF-spine.001', spine_02: 'DEF-spine.002', spine_03: 'DEF-spine.003', neck_01: 'DEF-neck', Head: 'DEF-head' };
for (const [s, S] of [['l', 'L'], ['r', 'R']]) Object.assign(UAL1, {
  [`clavicle_${s}`]: `DEF-shoulder.${S}`, [`upperarm_${s}`]: `DEF-upper_arm.${S}`, [`lowerarm_${s}`]: `DEF-forearm.${S}`, [`hand_${s}`]: `DEF-hand.${S}`,
  [`thigh_${s}`]: `DEF-thigh.${S}`, [`calf_${s}`]: `DEF-shin.${S}`, [`foot_${s}`]: `DEF-foot.${S}`, [`ball_${s}`]: `DEF-toe.${S}` });
const UAL2 = Object.fromEntries(BONES.map((b) => [b, b]));
const CMU = { pelvis: 'Hips', spine_01: 'LowerBack', spine_02: 'Spine', spine_03: 'Spine1', neck_01: 'Neck1', Head: 'Head' };
for (const [s, S] of [['l', 'Left'], ['r', 'Right']]) Object.assign(CMU, {
  [`clavicle_${s}`]: `${S}Shoulder`, [`upperarm_${s}`]: `${S}Arm`, [`lowerarm_${s}`]: `${S}ForeArm`, [`hand_${s}`]: `${S}Hand`,
  [`thigh_${s}`]: `${S}UpLeg`, [`calf_${s}`]: `${S}Leg`, [`foot_${s}`]: `${S}Foot`, [`ball_${s}`]: `${S}ToeBase` });

const Q = () => new THREE.Quaternion(), V = () => new THREE.Vector3();
const wq = (b) => b.getWorldQuaternion(Q()), wp = (b) => b.getWorldPosition(V());

const hero = readGltf('public/models/toofan/toofan_body.gltf');
const H = {};
for (const b of BONES) H[b] = { q: wq(hero.bones[b]), p: wp(hero.bones[b]), parent: hero.bones[b].parent.name };
const rootQ = wq(hero.bones.root), rootP = wp(hero.bones.root);
const heroHip = H.thigh_l.p.y;

function source(map, B) {
  const T = {};
  for (const b of BONES) T[b] = { b: B[map[b]], iq: wq(B[map[b]]).invert(), p: wp(B[map[b]]) };
  // line the hero's limbs up with the source's T-pose
  for (const s of ['l', 'r']) for (const [a, n] of Object.entries(NEXT)) {
    const A = `${a}_${s}`, N = `${n}_${s}`;
    const hd = H[N].p.clone().sub(H[A].p).normalize(), sd = T[N].p.clone().sub(T[A].p).normalize();
    T[A].align = Q().setFromUnitVectors(hd, sd);
  }
  const floor = Math.min(T.ball_l.p.y, T.ball_r.p.y) - 0.0;
  T.scale = (heroHip - H.ball_l.p.y) / (T.thigh_l.p.y - floor);
  T.floor = floor;
  T.hip0 = T.pelvis.p.clone();
  return T;
}
function grab(T) { // current source pose -> hero-space world rotations and hips position
  const W = {};
  for (const b of BONES) {
    const t = T[b];
    W[b] = wq(t.b).multiply(t.iq);
    if (t.align) W[b].multiply(t.align);
    W[b].multiply(H[b].q);
  }
  const p = wp(T.pelvis.b).sub(T.hip0).multiplyScalar(T.scale).add(H.pelvis.p);
  return { W, p };
}

const cache = {};
function open(src) {
  if (cache[src]) return cache[src];
  let r;
  if (src === 'ual1' || src === 'ual2') {
    const f = { ual1: 'ual1/x/Animation Library[Standard]/Godot/AnimationLibrary_Godot_Standard.glb', ual2: 'ual2/x/Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb' }[src];
    const g = readGltf(path.join(SRC, f));
    g.resetPose();
    const T = source(src === 'ual1' ? UAL1 : UAL2, g.bones);
    r = { len: (c) => g.clips[c].dur, at: (c, t) => { g.pose(c, t); return grab(T); }, names: Object.keys(g.clips) };
  } else {
    const b = readBvh(path.join(SRC, 'cmu', src + '.bvh'));
    b.pose(0);
    const T = source(CMU, b.bones);
    r = { len: () => (b.frames - 1) * b.dt, at: (c, t) => { b.pose(t / b.dt); return grab(T); } };
  }
  return (cache[src] = r);
}

const MIRROR = (n) => n.endsWith('_l') ? n.slice(0, -1) + 'r' : n.endsWith('_r') ? n.slice(0, -1) + 'l' : n;
function mirror(f) { // reflect in x, swapping sides
  const W = {};
  for (const b of BONES) {
    // delta from bind, reflected, applied to the other side's bind
    const d = f.W[b].clone().multiply(H[b].q.clone().invert());
    d.y *= -1; d.z *= -1;
    W[MIRROR(b)] = d.multiply(H[MIRROR(b)].q);
  }
  return { W, p: V().set(2 * H.pelvis.p.x - f.p.x, f.p.y, f.p.z) };
}
const yawQ = (a) => Q().setFromAxisAngle(V().set(0, 1, 0), a);
function facing(f) { // heading of the hips
  const d = f.W.pelvis.clone().multiply(H.pelvis.q.clone().invert());
  const z = V().set(0, 0, 1).applyQuaternion(d);
  return Math.atan2(z.x, z.z);
}


// ---- helpers for loops ----
const local = (f) => { // world rotations -> bone space
  const L = {};
  for (const b of BONES) L[b] = (H[b].parent === 'root' ? rootQ : f.W[H[b].parent]).clone().invert().multiply(f.W[b]);
  return L;
};
const toWorld = (L) => { const W = {}; for (const b of BONES) W[b] = (H[b].parent === 'root' ? rootQ : W[H[b].parent]).clone().multiply(L[b]); return W; };
function fk(f) { // joint positions in hero space
  const P = { pelvis: f.p.clone() };
  for (const b of BONES) if (b !== 'pelvis') {
    const par = H[b].parent;
    P[b] = H[b].p.clone().sub(H[par].p).applyQuaternion(H[par].q.clone().invert()).applyQuaternion(f.W[par]).add(P[par]);
  }
  return P;
}
const poseDist = (a, b) => { let d = 0; for (const k of BONES) d += 1 - Math.abs(a.W[k].dot(b.W[k])); return d; };
// spread the gap between the last and first frame over the whole loop
function closeLoop(fr) {
  const n = fr.length, a = local(fr[0]), z = local(fr[n - 1]);
  const fix = {};
  for (const b of BONES) { const d = a[b].clone().multiply(z[b].clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); fix[b] = d; }
  const dy = fr[0].p.y - fr[n - 1].p.y;
  return fr.map((f, i) => {
    const L = local(f), k = i / (n - 1);
    for (const b of BONES) L[b].premultiply(Q().slerp(fix[b], k));
    return { W: toWorld(L), p: f.p.clone().setY(f.p.y + dy * k) };
  });
}
// gait facts the game needs: which frames carry weight, and how far a loop travels
function gait(fr) {
  const P = fr.map(fk), n = fr.length, dt = 1 / FPS;
  const low = (s) => Math.min(...P.map((p) => Math.min(p[`ball_${s}`].y, p[`foot_${s}`].y - 0.06)));
  const on = { l: [], r: [] };
  for (const s of ['l', 'r']) { const m = low(s); for (const p of P) on[s].push(Math.min(p[`ball_${s}`].y, p[`foot_${s}`].y - 0.06) < m + 0.035); }
  let dist = 0, cnt = 0;
  for (let i = 1; i < n; i++) for (const s of ['l', 'r']) if (on[s][i] && on[s][i - 1]) { dist += ((P[i - 1][`ball_${s}`].z - fr[i - 1].p.z) - (P[i][`ball_${s}`].z - fr[i].p.z)) / dt; cnt++; }
  return { on, v: dist / Math.max(1, cnt), P };
}

// ---- hand-built sequences out of captured poses ----
const SIDE = { armL: ['clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l'], armR: ['clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r'], legL: ['thigh_l', 'calf_l', 'foot_l', 'ball_l'], legR: ['thigh_r', 'calf_r', 'foot_r', 'ball_r'], spine: ['spine_01', 'spine_02', 'spine_03'], head: ['neck_01', 'Head'] };
function still([src, clip, t]) {
  const f = open(src).at(clip, t);
  const r = yawQ(-facing(f));
  for (const k of BONES) f.W[k].premultiply(r);
  f.p.copy(H.pelvis.p);
  return f;
}
// point an arm: directions of the upper arm and the forearm in hero space
function aimArm(L, side, up, fore) {
  const sg = side === 'l' ? 1 : -1, W = toWorld(L);
  const u = V().fromArray(up).normalize(), f = V().fromArray(fore).normalize();
  let n = V().crossVectors(u, f); if (n.length() < 0.05) n.crossVectors(V().set(0, 0, -1), u); n.normalize();
  const basis = (d, h) => { const z = V().crossVectors(d, h).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, h.clone().addScaledVector(d, -h.dot(d)).normalize(), z)); };
  const bindDir = V().set(sg, 0, 0), bindHinge = V().set(0, -sg, 0);
  const ref = basis(bindDir, bindHinge).invert();
  // shoulder blade back to rest, carried a little by the arm
  const cl = `clavicle_${side}`, ua = `upperarm_${side}`, fa = `lowerarm_${side}`, ha = `hand_${side}`;
  const restClav = H.spine_03.q.clone().invert().multiply(H[cl].q);
  W[cl] = W.spine_03.clone().multiply(restClav);
  W[ua] = basis(u, n).multiply(ref).multiply(H[ua].q);
  W[fa] = basis(f, n).multiply(ref).multiply(H[fa].q);
  W[ha] = W[fa].clone().multiply(H[fa].q.clone().invert().multiply(H[ha].q));
  const L2 = local({ W });
  for (const b of [cl, ua, fa, ha]) L[b] = L2[b];
}
function compose(c) {
  const keys = c.keys.map((k) => {
    const f = still(k.base);
    let L = local(f);
    for (const o of k.over || []) {
      const g = still(o.from), G = local(o.mirror ? mirror(g) : g);
      for (const part of o.parts) for (const b of SIDE[part] || [part]) L[b] = o.k ? L[b].clone().slerp(G[b], o.k) : G[b];
    }
    let W = toWorld(L);
    for (const [bone, rx, ry, rz] of k.adj || []) { // turn a bone (and all it carries) about hero-space axes
      const r = Q().setFromEuler(new THREE.Euler(rx, ry || 0, rz || 0));
      const L2 = local({ W }); W[bone].premultiply(r);
      const par = H[bone].parent;
      L2[bone] = (par === 'root' ? rootQ : W[par]).clone().invert().multiply(W[bone]);
      W = toWorld(L2);
    }
    const Lf = local({ W });
    for (const [side, u, f] of k.aim || []) aimArm(Lf, side, u, f);
    W = toWorld(Lf);
    return { at: k.at, L: local({ W }), p: H.pelvis.p.clone().add(V().fromArray(k.move || [0, 0, 0])) };
  });
  const n = Math.round(c.dur * FPS) + 1, out = [];
  const val = (q) => [q.x, q.y, q.z, q.w];
  for (const b of BONES) for (let i = 1; i < keys.length; i++) if (keys[i].L[b].dot(keys[i - 1].L[b]) < 0) { const q = keys[i].L[b]; q.set(-q.x, -q.y, -q.z, -q.w); }
  for (let f = 0; f < n; f++) {
    const u = f / (n - 1);
    let i = 0;
    while (i < keys.length - 2 && u > keys[i + 1].at) i++;
    const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(keys.length - 1, i + 2)];
    const h = k2.at - k1.at, x = THREE.MathUtils.clamp((u - k1.at) / h, 0, 1), x2 = x * x, x3 = x2 * x;
    const her = (a0, a1, a2, a3) => {
      const m1 = k0 === k1 ? 0 : ((a2 - a0) / (k2.at - k0.at)) * h, m2 = k3 === k2 ? 0 : ((a3 - a1) / (k3.at - k1.at)) * h;
      return (2 * x3 - 3 * x2 + 1) * a1 + (x3 - 2 * x2 + x) * m1 + (-2 * x3 + 3 * x2) * a2 + (x3 - x2) * m2;
    };
    const L = {};
    for (const b of BONES) { const a = val(k0.L[b]), bb = val(k1.L[b]), cc = val(k2.L[b]), d = val(k3.L[b]); L[b] = new THREE.Quaternion(...a.map((_, j) => her(a[j], bb[j], cc[j], d[j]))).normalize(); }
    const p = V().set(...['x', 'y', 'z'].map((a) => her(k0.p[a], k1.p[a], k2.p[a], k3.p[a])));
    out.push({ W: toWorld(L), p });
  }
  return out;
}

const list = JSON.parse(fs.readFileSync(LIST, 'utf8')).filter((c) => c.name).flatMap((c) => (c.both ? [{ ...c, name: c.name + '_l' }, { ...c, name: c.name + '_r', mirror: !c.mirror }] : [c]));
const out = { fps: FPS, bones: BONES, stride: BONES.length * 4 + 3, clips: {} };
const data = [];
let at = 0;
for (const c of list) {
  let n, fr = [], info = null;
  if (c.keys) { fr = compose(c); n = fr.length; c.face = false; }
  else {
    const s = open(c.src);
    let a = c.from ?? 0, b = c.to ?? s.len(c.clip);
    if (c.period) { // find the best matching pair of frames one stride apart
      let best = Infinity, A = a, B = b;
      for (let t = a; t < Math.min(b - c.period[0], a + c.period[1]); t += 1 / 60) {
        const f0 = s.at(c.clip, t);
        for (let d = c.period[0]; d <= c.period[1] && t + d <= b; d += 1 / 60) { const e = poseDist(f0, s.at(c.clip, t + d)); if (e < best) { best = e; A = t; B = t + d; } }
      }
      a = A; b = B;
      console.log(c.name, 'loop', a.toFixed(2), b.toFixed(2), 'gap', best.toFixed(4));
    }
    n = Math.max(2, Math.round(((b - a) / (c.rate || 1)) * FPS) + 1);
    for (let i = 0; i < n; i++) fr.push(s.at(c.clip, a + ((b - a) * i) / (n - 1)));
  }
  if (c.mirror) fr = fr.map(mirror);
  // turn the clip to face +z and strip the travel
  if (c.face !== false) {
    const y0 = c.face === 'all' ? null : facing(fr[0]);
    const first = fr[0].p.clone();
    for (const f of fr) {
      const r = yawQ(-(y0 ?? facing(f)) + (c.turn || 0));
      for (const k of BONES) f.W[k].premultiply(r);
      f.p.sub(first).applyQuaternion(r).add(V().set(H.pelvis.p.x, first.y, H.pelvis.p.z));
    }
  }
  if (c.unturn) { // the performer ends facing elsewhere: spread that turn over the clip
    let d = facing(fr[n - 1]) - facing(fr[0]);
    d = Math.atan2(Math.sin(d), Math.cos(d)) + (c.unturn === true ? 0 : c.unturn);
    fr.forEach((f, i) => { const r = yawQ((-d * i) / (n - 1)); for (const k of BONES) f.W[k].premultiply(r); });
  }
  const travel = fr[n - 1].p.clone().sub(fr[0].p);
  const root = [];
  fr.forEach((f, i) => {
    root.push([f.p.x - H.pelvis.p.x, f.p.z - H.pelvis.p.z]);
    if (c.inPlace === 'lin') { f.p.x -= (travel.x * i) / (n - 1); f.p.z -= (travel.z * i) / (n - 1); }
    else if (c.inPlace) { f.p.x = H.pelvis.p.x; f.p.z = H.pelvis.p.z; if (c.inPlace === 'all') f.p.y = H.pelvis.p.y; }
    if (c.lift) f.p.y += c.lift;
  });
  if (c.gait) {
    // start the stride where the left foot reaches furthest ahead
    fr = closeLoop(fr);
    const tr = Math.hypot(travel.x, travel.z);
    let g = gait(fr), k = 0, far = -Infinity;
    for (let i = 0; i < n - 1; i++) { const z = g.P[i].ball_l.z - fr[i].p.z; if (z > far) { far = z; k = i; } }
    const body = fr.slice(0, n - 1);
    fr = [...body.slice(k), ...body.slice(0, k)];
    fr.push({ W: Object.fromEntries(BONES.map((b) => [b, fr[0].W[b].clone()])), p: fr[0].p.clone() });
    g = gait(fr);
    const floor = Math.min(...g.P.map((p) => Math.min(p.ball_l.y, p.ball_r.y)));
    for (const f of fr) f.p.y += H.ball_l.p.y - floor;
    const v = tr > 0.3 ? tr / ((n - 1) / FPS) : g.v;
    info = { speed: +v.toFixed(3), on: g.on.l.map((x, i) => (x ? 1 : 0) | (g.on.r[i] ? 2 : 0)) };
    console.log(c.name, 'speed', v.toFixed(2), 'foot', g.v.toFixed(2), 'contact', info.on.join(''));
  } else if (c.loop && c.seam) { // fade the last frames into the first so the loop closes
    const m = Math.round(c.seam * FPS);
    for (let i = 0; i < m; i++) {
      const f = fr[n - m + i], k = ((i + 1) / m), e = k * k * (3 - 2 * k), g = fr[0];
      for (const b2 of BONES) f.W[b2].slerp(g.W[b2], e * 1);
      f.p.lerp(g.p, e);
    }
  }
  const rec = new Float32Array(n * out.stride);
  fr.forEach((f, i) => {
    let o = i * out.stride;
    for (const b2 of BONES) {
      const par = H[b2].parent === 'root' ? rootQ : f.W[H[b2].parent];
      const q = par.clone().invert().multiply(f.W[b2]).normalize();
      if (i) { // keep neighbouring quaternions on the same side
        const p = (i - 1) * out.stride + (o % out.stride);
        if (q.x * rec[p] + q.y * rec[p + 1] + q.z * rec[p + 2] + q.w * rec[p + 3] < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      }
      q.toArray(rec, o); o += 4;
    }
    f.p.clone().sub(rootP).applyQuaternion(rootQ.clone().invert()).sub(hero.bones.pelvis.position).toArray(rec, o);
  });
  data.push(rec);
  out.clips[c.name] = { at, n, loop: !!c.loop, ...(c.meta || {}), ...(info || {}), src: c.keys ? 'composed' : c.src + (c.clip ? ':' + c.clip : '') };
  if (c.root) out.clips[c.name].root = root.map((r) => r.map((v) => +v.toFixed(3)));
  at += n;
}
const total = data.reduce((x, d) => x + d.length, 0);
const bin = new Int16Array(total);
let o = 0;
for (const d of data) for (let i = 0; i < d.length; i++, o++) bin[o] = Math.round(THREE.MathUtils.clamp(d[i] * (i % out.stride >= out.stride - 3 ? 8000 : 32767), -32767, 32767));
fs.mkdirSync('public/anim', { recursive: true });
fs.writeFileSync(`public/anim/${OUT}.bin`, Buffer.from(bin.buffer));
fs.writeFileSync(`public/anim/${OUT}.json`, JSON.stringify(out));
console.log(`${list.length} clips, ${at} frames, ${(bin.byteLength / 1024).toFixed(0)} KB`);
