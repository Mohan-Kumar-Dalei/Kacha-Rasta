import * as THREE from 'three';
import { BONES, IX } from './clips.js';

// Works on a pose (see clips.js) in body space: +x is the hero's left, +y up,
// +z ahead, the floor at 0 when standing. Forward kinematics, turning single
// bones, and two-bone IK with a say over where the elbow or knee points.

const V = THREE.Vector3, Q = THREE.Quaternion;
const _a = new V(), _b = new V(), _c = new V(), _d = new V(), _e = new V(), _n = new V(), _x = new V(), _y = new V(), _z = new V();
const _q = new Q(), _q2 = new Q(), _q3 = new Q(), _m = new THREE.Matrix4();
const N = BONES.length;

const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
export const ARM = { l: [IX.upperarm_l, IX.lowerarm_l, IX.hand_l], r: [IX.upperarm_r, IX.lowerarm_r, IX.hand_r] };
export const LEG = { l: [IX.thigh_l, IX.calf_l, IX.foot_l], r: [IX.thigh_r, IX.calf_r, IX.foot_r] };

// rotation whose x axis is `dir` and whose y axis leans toward `side`
function basis(dir, side, out) {
  _x.copy(dir).normalize();
  _y.copy(side).addScaledVector(_x, -side.dot(_x)).normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export class Rig {
  // bones: name -> THREE.Bone, measured in `space` while in the bind pose
  constructor(bones) {
    this.bindQ = BONES.map((b) => bones[b].getWorldQuaternion(new Q()));
    this.bindP = BONES.map((b) => bones[b].getWorldPosition(new V()));
    this.rootQ = bones.pelvis.parent.getWorldQuaternion(new Q());
    this.rootQi = this.rootQ.clone().invert();
    this.off = BONES.map((b, i) => (i ? this.bindP[i].clone().sub(this.bindP[PARENT[i]]).applyQuaternion(this.bindQ[PARENT[i]].clone().invert()) : new V()));
    this.bindQi = this.bindQ.map((q) => q.clone().invert());
    this.W = BONES.map(() => new Q());
    this.P = BONES.map(() => new V());
    // how each limb bone sits against its own direction and hinge, so IK never twists it
    const ref = (i, next, hinge) => basis(_a.copy(this.bindP[next]).sub(this.bindP[i]), hinge, new Q()).invert().multiply(this.bindQ[i]);
    this.ref = [];
    const mid = { l: bones.middle_01_l, r: bones.middle_01_r };
    this.fingers = {};
    for (const s of ['l', 'r']) {
      const el = _e.set(0, s === 'l' ? -1 : 1, 0).clone(), kn = new V(1, 0, 0);
      const [u, f, h] = ARM[s], [t, c, o] = LEG[s];
      this.ref[u] = ref(u, f, el); this.ref[f] = ref(f, h, el);
      this.ref[t] = ref(t, c, kn); this.ref[c] = ref(c, o, kn);
      // hands: x along the fingers, y out of the back of the hand
      this.ref[h] = basis(_a.copy(mid[s].getWorldPosition(new V())).sub(this.bindP[h]), _b.set(0, 1, 0), new Q()).invert().multiply(this.bindQ[h]);
      this.fingers[s] = mid[s].getWorldPosition(new V()).distanceTo(this.bindP[h]);
      // feet: x along the toes, y up out of the instep
      this.ref[o] = basis(_a.set(0, 0, 1), _b.set(0, 1, 0), new Q()).invert().multiply(this.bindQ[o]);
    }
    this.len = {};
    for (const [k, A] of [['arm', ARM.l], ['leg', LEG.l]]) this.len[k] = [this.off[A[1]].length(), this.off[A[2]].length()];
    this.ankle = this.bindP[IX.foot_l].y;
  }

  fk(p, from = 0) {
    const { W, P, off } = this;
    for (let i = from; i < N; i++) {
      const o = i * 4;
      _q.set(p[o], p[o + 1], p[o + 2], p[o + 3]);
      if (i === 0) {
        W[0].copy(this.rootQ).multiply(_q);
        P[0].set(p[N * 4], p[N * 4 + 1], p[N * 4 + 2]).applyQuaternion(this.rootQ).add(this.bindP[0]);
      } else {
        const a = PARENT[i];
        W[i].copy(W[a]).multiply(_q);
        P[i].copy(off[i]).applyQuaternion(W[a]).add(P[a]);
      }
    }
    return this;
  }

  hips(p, x, y, z) { // place the hips (body space)
    _a.set(x, y, z).sub(this.bindP[0]).applyQuaternion(this.rootQi);
    p[N * 4] = _a.x; p[N * 4 + 1] = _a.y; p[N * 4 + 2] = _a.z;
  }

  moveHips(p, x, y, z) {
    _a.set(x, y, z).applyQuaternion(this.rootQi);
    p[N * 4] += _a.x; p[N * 4 + 1] += _a.y; p[N * 4 + 2] += _a.z;
  }

  set(p, i, q, refresh = true) { // give a bone this body-space rotation
    const par = i ? this.W[PARENT[i]] : this.rootQ;
    _q2.copy(par).invert().multiply(q).normalize().toArray(p, i * 4);
    if (refresh) this.fk(p, i);
  }

  // turn a bone, and all it carries, about body-space axes
  turn(p, i, x, y = 0, z = 0) {
    _q3.setFromEuler(_eu.set(x, y, z)).multiply(this.W[i]);
    this.set(p, i, _q3);
  }

  // how far a bone is turned away from the bind pose: body-space direction of a bind-space axis
  axis(i, v, out) { return out.copy(v).applyQuaternion(_q.copy(this.W[i]).multiply(this.bindQi[i])); }

  // Reach `target` with the end of a limb; the joint between points toward `pole`.
  limb(p, kind, s, target, pole, w = 1, stretch = 0.995) {
    if (w <= 0.001) return;
    const [a, b, c] = (kind === 'arm' ? ARM : LEG)[s], [l1, l2] = this.len[kind];
    const A = this.P[a];
    const d = _a.copy(target).sub(A);
    const len = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * stretch);
    d.normalize();
    const side = _b.copy(pole).addScaledVector(d, -pole.dot(d));
    if (side.lengthSq() < 1e-5) side.set(0, 0, kind === 'arm' ? -1 : 1);
    side.normalize();
    const cs = THREE.MathUtils.clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), sn = Math.sqrt(1 - cs * cs);
    const u = _c.copy(d).multiplyScalar(cs).addScaledVector(side, sn); // upper bone
    const f = _d.copy(d).multiplyScalar(len).addScaledVector(u, -l1).normalize();
    const n = _n.crossVectors(side, d).normalize(); // hinge
    const keep = _keep.copy(this.W[c]);
    basis(u, n, _q3).multiply(this.ref[a]);
    if (w < 1) _q3.copy(_q2.copy(this.W[a]).slerp(_q3, w));
    const qf = basis(f, n, _qf).multiply(this.ref[b]);
    const wf = w < 1 ? _qg.copy(this.W[b]).slerp(qf, w) : qf;
    this.set(p, a, _q3);
    this.set(p, b, wf);
    this.set(p, c, keep); // the hand or foot keeps its own angle
  }

  // lay a hand or foot flat: where the fingers/toes point, and which way its back faces
  flat(p, kind, s, dir, up, w = 1) {
    if (w <= 0.001) return;
    const i = (kind === 'arm' ? ARM : LEG)[s][2];
    basis(dir, up, _q3).multiply(this.ref[i]);
    if (w < 1) _q3.copy(_qg.copy(this.W[i]).slerp(_q3, w));
    this.set(p, i, _q3);
  }

  // point the whole arm: upper and forearm directions
  aim(p, s, up, fore, w = 1) {
    const [a, b, c] = ARM[s];
    const u = _a.copy(up).normalize(), f = _b.copy(fore).normalize();
    const n = _n.crossVectors(u, f);
    if (n.lengthSq() < 0.003) n.crossVectors(_c.set(0, 0, -1), u);
    n.normalize();
    basis(u, n, _q3).multiply(this.ref[a]);
    const qf = basis(f, n, _qf).multiply(this.ref[b]);
    const rel = _keep.copy(this.W[b]).invert().multiply(this.W[c]);
    if (w < 1) { _q3.copy(_qg.copy(this.W[a]).slerp(_q3, w)); qf.copy(_qg.copy(this.W[b]).slerp(qf, w)); }
    this.set(p, a, _q3); this.set(p, b, qf);
    this.set(p, c, _qg.copy(this.W[b]).multiply(rel));
  }

  // turn neck and head toward a body-space direction, no further than `max` from the chest
  look(p, dir, w = 1, max = 1.25) {
    const hd = IX.Head, nk = IX.neck_01, ch = IX.spine_03;
    const chest = this.axis(ch, FWD, _a), want = _b.copy(dir).normalize();
    const ang = chest.angleTo(want);
    if (ang > max) { _q.setFromAxisAngle(_c.crossVectors(chest, want).normalize(), max); want.copy(chest).applyQuaternion(_q); }
    for (const [i, k] of [[nk, 0.45], [hd, 1]]) {
      const cur = this.axis(hd, FWD, _c);
      const q = _qf.setFromUnitVectors(cur, want);
      _q3.identity().slerp(q, k * w).multiply(this.W[i]);
      this.set(p, i, _q3);
    }
    // keep the head level: take out some of the roll
    const up = this.axis(hd, UPV, _c), f = this.axis(hd, FWD, _d);
    const lev = _e.copy(this.levelUp || UPV); lev.addScaledVector(f, -lev.dot(f));
    if (lev.lengthSq() > 0.05) {
      lev.normalize();
      let roll = Math.atan2(_n.crossVectors(up, lev).dot(f), up.dot(lev));
      roll = THREE.MathUtils.clamp(roll, -0.6, 0.6) * 0.7 * w;
      _q3.setFromAxisAngle(f, roll).multiply(this.W[hd]);
      this.set(p, hd, _q3);
    }
  }
}
const FWD = new V(0, 0, 1), UPV = new V(0, 1, 0);
const _eu = new THREE.Euler(), _keep = new Q(), _qf = new Q(), _qg = new Q();
