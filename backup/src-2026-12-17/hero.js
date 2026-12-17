import * as THREE from 'three';
import { HERO } from './config.js';

// TOOFAN — a smooth, human-proportioned body (~1.76 m) built from lathed
// muscle profiles, animated procedurally:
//  - run/walk cycles follow classic key poses (contact, down, passing, up):
//    pelvis bobs twice per cycle, shoulders counter-rotate against the hips,
//    the knee flexes most at "passing", feet stay flat through stance;
//  - the swinging arm is solved with IK so the hand really points up the
//    line; legs trail, drive through the bottom and tuck before release.
// The model origin is the physics capsule centre (0.85 m above the feet).

const C = HERO.colors;
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const TAU = Math.PI * 2;

// Lathe from [radius, y] pairs listed top → bottom.
function lathe(profile, mat, sx = 1, sz = 1) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y)).reverse();
  const g = new THREE.LatheGeometry(pts, 18);
  g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

function sphere(r, mat, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
  m.scale.set(sx, sy, sz);
  return m;
}

// thin glowing seam running down a limb, `len` long, offset sideways
function seam(len, x, z, mat, y0 = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 5), mat);
  m.position.set(x, y0 - len / 2, z);
  return m;
}

// Tech-fabric bump map: fine diagonal weave with raised hex cells, so the
// suit reads as real cloth/armour under light instead of smooth plastic.
function fabricBump() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
  for (let i = -S; i < S * 2; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  for (let i = -S; i < S * 2; i += 4) { g.beginPath(); g.moveTo(i + 2, 0); g.lineTo(i + 2 - S, S); g.stroke(); }
  const r = 16, h = r * Math.sqrt(3);
  g.strokeStyle = 'rgba(20,20,20,0.9)'; g.lineWidth = 2;
  for (let y = 0; y < S + h; y += h) {
    for (let x = 0, k = 0; x < S + r * 3; x += r * 1.5, k++) {
      const cy = y + (k % 2 ? h / 2 : 0);
      g.beginPath();
      for (let a = 0; a <= 6; a++) g.lineTo(x + r * Math.cos((a * Math.PI) / 3), cy + r * Math.sin((a * Math.PI) / 3));
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 3);
  return t;
}

// add a muscle bulge (scaled sphere) to a joint group
function muscle(parent, mat, r, x, y, z, sx, sy, sz, rx = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.rotation.set(rx, 0, rz);
  parent.add(m);
  return m;
}

// ---- gait data ----------------------------------------------------------
// Joint curves over one stride (u = 0 at right-foot contact), in degrees,
// shaped after published running / walking kinematics:
//   hip: + = flexion (thigh forward)     knee: + = flexion
//   foot: pitch of the foot vs the ground (+ toes up, - heel up)
const D = Math.PI / 180;
const GAIT = {
  walk: {
    hip: [[0, 22], [0.15, 14], [0.3, 2], [0.5, -12], [0.62, -6], [0.75, 16], [0.88, 25], [1, 22]],
    knee: [[0, 4], [0.12, 16], [0.25, 10], [0.42, 6], [0.6, 38], [0.72, 60], [0.86, 25], [1, 4]],
    foot: [[0, 18], [0.08, 0], [0.45, -4], [0.6, -34], [0.7, -18], [0.86, 6], [1, 18]],
  },
  run: {
    hip: [[0, 30], [0.12, 17], [0.3, -6], [0.42, -16], [0.55, 6], [0.72, 46], [0.86, 47], [1, 30]],
    knee: [[0, 20], [0.12, 40], [0.28, 26], [0.4, 22], [0.55, 88], [0.68, 115], [0.84, 52], [1, 20]],
    foot: [[0, 6], [0.1, 0], [0.26, -10], [0.4, -42], [0.55, -30], [0.75, -8], [0.92, 6], [1, 6]],
  },
  sprint: {
    hip: [[0, 36], [0.1, 20], [0.28, -8], [0.38, -20], [0.52, 10], [0.68, 58], [0.82, 62], [1, 36]],
    knee: [[0, 26], [0.1, 44], [0.26, 24], [0.36, 26], [0.5, 100], [0.64, 125], [0.8, 70], [1, 26]],
    foot: [[0, 0], [0.08, -4], [0.24, -18], [0.36, -50], [0.5, -40], [0.72, -10], [0.9, 2], [1, 0]],
  },
};
// periodic Catmull-Rom through the keys
function curve(keys, u) {
  u = ((u % 1) + 1) % 1;
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const n = keys.length - 1; // last key == first key (wrap)
  const k = (j) => keys[((j % n) + n) % n];
  const p0 = k(i - 1), p1 = keys[i], p2 = keys[i + 1], p3 = k(i + 2);
  const t = (u - p1[0]) / (p2[0] - p1[0] || 1);
  const t2 = t * t, t3 = t2 * t;
  const v = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return v * D;
}
function gait(joint, u, wRun, wSprint) {
  const w = curve(GAIT.walk[joint], u), r = curve(GAIT.run[joint], u), sp = curve(GAIT.sprint[joint], u);
  return (w * (1 - wRun) + r * wRun) * (1 - wSprint) + sp * wSprint;
}

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

export class Hero {
  constructor(scene) {
    const bump = fabricBump();
    const suit = new THREE.MeshStandardMaterial({ color: C.suit, roughness: 0.55, metalness: 0.05, bumpMap: bump, bumpScale: 1.2 });
    const panel = new THREE.MeshStandardMaterial({ color: C.panel, roughness: 0.3, metalness: 0.35, bumpMap: bump, bumpScale: 0.4 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.glow).multiplyScalar(2.4) });
    const visor = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.visor).multiplyScalar(2.6) });
    this.mats = { suit, panel, glow, visor };

    this.root = new THREE.Group();
    this.body = new THREE.Group(); // receives bob + flips
    this.root.add(this.body);
    scene.add(this.root);
    const J = (this.j = {});

    // ---- pelvis ----
    J.pelvis = new THREE.Group();
    J.pelvis.position.y = 0.09;
    this.body.add(J.pelvis);
    J.pelvis.add(lathe([[0, 0.13], [0.128, 0.12], [0.14, 0.04], [0.135, -0.02], [0.1, -0.07], [0, -0.085]], suit, 1.12, 0.78));
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.012, 6, 28), glow);
    belt.rotation.x = Math.PI / 2; belt.scale.set(1.12, 0.78, 1); belt.position.y = 0.07;
    J.pelvis.add(belt);
    const buckle = sphere(0.026, panel, 1.3, 1, 0.5); buckle.position.set(0, 0.07, 0.112); J.pelvis.add(buckle);
    for (const s of [1, -1]) muscle(J.pelvis, suit, 0.075, 0.062 * s, -0.005, -0.06, 1, 1, 0.9); // glutes

    // ---- spine + torso ----
    J.spine = new THREE.Group();
    J.spine.position.y = 0.12;
    J.pelvis.add(J.spine);
    J.spine.add(lathe([[0, 0.47], [0.05, 0.465], [0.11, 0.43], [0.15, 0.39], [0.165, 0.32], [0.158, 0.24], [0.135, 0.14], [0.122, 0.04], [0.128, -0.03], [0, -0.04]], suit, 1.18, 0.7));
    // chest plate + storm emblem
    const plate = lathe([[0, 0.42], [0.1, 0.41], [0.16, 0.36], [0.17, 0.3], [0.16, 0.22], [0, 0.2]], panel, 1.2, 0.74);
    J.spine.add(plate);
    const bolt = new THREE.Shape();
    bolt.moveTo(0.015, 0.06); bolt.lineTo(-0.04, -0.005); bolt.lineTo(-0.002, -0.005); bolt.lineTo(-0.018, -0.065);
    bolt.lineTo(0.042, 0.01); bolt.lineTo(0.004, 0.01); bolt.lineTo(0.03, 0.06); bolt.closePath();
    const emblem = new THREE.Mesh(new THREE.ShapeGeometry(bolt), glow);
    emblem.position.set(0, 0.31, 0.127);
    J.spine.add(emblem);
    // back pack: the storm-line spool
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 14), panel);
    pack.rotation.z = Math.PI / 2; pack.position.set(0, 0.3, -0.12);
    J.spine.add(pack);
    const packRing = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.008, 6, 20), glow);
    packRing.rotation.y = Math.PI / 2; packRing.position.set(0, 0.3, -0.12);
    J.spine.add(packRing);
    J.spine.add(seam(0.3, 0.17, 0, glow, 0.36));
    J.spine.add(seam(0.3, -0.17, 0, glow, 0.36));
    for (const s of [1, -1]) {
      muscle(J.spine, panel, 0.08, 0.072 * s, 0.33, 0.07, 1.05, 0.7, 0.45, 0, -0.15 * s);   // pecs
      muscle(J.spine, suit, 0.06, 0.085 * s, 0.415, -0.015, 1.25, 0.55, 0.85, 0, 0.35 * s); // trapezius
      muscle(J.spine, suit, 0.07, 0.125 * s, 0.25, -0.03, 0.55, 1.45, 0.85, 0, 0.18 * s);  // lats
      muscle(J.spine, suit, 0.05, 0.11 * s, 0.13, 0.04, 0.6, 1.2, 0.7, 0, 0.1 * s);         // obliques
      for (let i = 0; i < 3; i++) muscle(J.spine, suit, 0.03, 0.032 * s, 0.235 - i * 0.055, 0.082 - i * 0.002, 1.1, 0.85, 0.45); // abs
    }

    // ---- neck + head ----
    J.neck = new THREE.Group();
    J.neck.position.y = 0.44;
    J.spine.add(J.neck);
    J.neck.add(lathe([[0.042, 0.09], [0.046, 0.04], [0.055, 0]], suit));
    J.head = new THREE.Group();
    J.head.position.y = 0.075;
    J.neck.add(J.head);
    J.head.add(sphere(0.104, suit, 0.92, 1.12, 1.02).translateY(0.06));
    // jaw/mask
    const jaw = sphere(0.085, panel, 0.95, 0.75, 1.05); jaw.position.set(0, 0.01, 0.022); J.head.add(jaw);
    // visor: a band of a slightly larger sphere across the eyes
    // brow ridge, cheekbones, chin: give the mask a real skull underneath
    muscle(J.head, suit, 0.07, 0, 0.1, 0.06, 1.3, 0.45, 0.8);
    for (const s of [1, -1]) {
      muscle(J.head, suit, 0.03, 0.055 * s, 0.035, 0.07, 1, 0.8, 0.9);
      // angular goggle lens set into the mask
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 10), visor);
      lens.scale.set(1.35, 0.62, 0.42);
      lens.position.set(0.04 * s, 0.072, 0.093);
      lens.rotation.set(0, 0.35 * s, -0.28 * s);
      J.head.add(lens);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 5, 18), panel);
      rim.scale.set(1.4, 0.68, 1);
      rim.position.set(0.04 * s, 0.072, 0.09);
      rim.rotation.set(0, 0.35 * s, -0.28 * s);
      J.head.add(rim);
    }
    muscle(J.head, panel, 0.03, 0, -0.035, 0.085, 1, 0.8, 0.7); // chin
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.17), glow);
    fin.position.set(0, 0.175, -0.01); J.head.add(fin);
    for (const s of [1, -1]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 14), panel);
      ear.rotation.z = Math.PI / 2; ear.position.set(0.096 * s, 0.06, 0); J.head.add(ear);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 5, 16), glow);
      ring.rotation.y = Math.PI / 2; ring.position.set(0.107 * s, 0.06, 0); J.head.add(ring);
    }

    // ---- arms ----
    const arm = (s) => {
      const sh = new THREE.Group();
      sh.position.set(0.19 * s, 0.39, 0);
      J.spine.add(sh);
      sh.add(sphere(0.064, panel, 1.1, 1, 1)); // deltoid guard
      sh.add(lathe([[0.056, 0], [0.062, -0.08], [0.052, -0.2], [0.045, -0.28], [0.042, -0.3]], suit));
      sh.add(seam(0.26, 0.055 * s, 0, glow, -0.03));
      muscle(sh, suit, 0.042, 0, -0.13, 0.024, 0.95, 1.65, 0.9);   // biceps
      muscle(sh, suit, 0.046, 0, -0.12, -0.022, 1, 1.7, 0.9);      // triceps
      const el = new THREE.Group();
      el.position.y = -0.3;
      sh.add(el);
      el.add(sphere(0.044, suit));
      el.add(lathe([[0.046, 0], [0.051, -0.06], [0.042, -0.17], [0.034, -0.27]], suit));
      // launcher gauntlet
      el.add(lathe([[0.05, -0.12], [0.052, -0.16], [0.047, -0.25], [0.04, -0.262]], panel));
      const gr = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.007, 6, 20), glow);
      gr.rotation.x = Math.PI / 2; gr.position.y = -0.2; el.add(gr);
      const wr = new THREE.Group();
      wr.position.y = -0.27;
      el.add(wr);
      const palm = sphere(0.042, panel, 0.75, 1.3, 0.5); palm.position.y = -0.05; wr.add(palm);
      const thumb = sphere(0.016, panel, 1, 2, 1); thumb.position.set(-0.03 * s, -0.035, 0.02); thumb.rotation.z = 0.5 * s; wr.add(thumb);
      for (let f = 0; f < 4; f++) {
        const fing = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.045, 3, 6), panel);
        fing.position.set((f - 1.5) * 0.017, -0.1, 0.004);
        fing.rotation.x = 0.35;
        wr.add(fing);
      }
      const hand = new THREE.Object3D(); hand.position.y = -0.08; wr.add(hand);
      return { sh, el, wr, hand };
    };
    J.armL = arm(1);
    J.armR = arm(-1);

    // ---- legs ----
    const leg = (s) => {
      const hip = new THREE.Group();
      hip.position.set(0.095 * s, -0.01, 0);
      J.pelvis.add(hip);
      hip.add(lathe([[0.085, 0.02], [0.092, -0.1], [0.078, -0.28], [0.062, -0.4], [0.056, -0.44]], suit));
      hip.add(seam(0.38, 0.088 * s, 0, glow, -0.04));
      muscle(hip, suit, 0.07, 0.005 * s, -0.17, 0.03, 0.95, 1.9, 0.85);  // quadriceps
      muscle(hip, suit, 0.06, -0.01 * s, -0.19, -0.03, 0.95, 1.9, 0.85); // hamstrings
      const kn = new THREE.Group();
      kn.position.y = -0.44;
      hip.add(kn);
      const cap = sphere(0.05, panel, 1, 1, 0.9); cap.position.z = 0.025; kn.add(cap);
      muscle(kn, suit, 0.05, 0, -0.12, -0.028, 0.9, 1.75, 0.9); // calf
      kn.add(lathe([[0.056, 0.01], [0.062, -0.12], [0.046, -0.3], [0.038, -0.41], [0.04, -0.43]], suit));
      // boots
      kn.add(lathe([[0.06, -0.22], [0.06, -0.3], [0.052, -0.42], [0.05, -0.44]], panel));
      const br = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.007, 6, 20), glow);
      br.rotation.x = Math.PI / 2; br.position.y = -0.22; kn.add(br);
      const an = new THREE.Group();
      an.position.y = -0.43;
      kn.add(an);
      const foot = sphere(0.05, panel, 0.95, 0.75, 2.4); foot.position.set(0, -0.035, 0.065); an.add(foot);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.014, 0.25), panel);
      sole.position.set(0, -0.07, 0.065); an.add(sole);
      return { hip, kn, an };
    };
    J.legL = leg(1);
    J.legR = leg(-1);

    this.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });

    // ---- scarf (verlet ribbon in world space) ----
    this.scarfN = 9;
    this.scarfPts = [];
    this.scarfPrev = [];
    for (let i = 0; i < this.scarfN; i++) { this.scarfPts.push(new THREE.Vector3()); this.scarfPrev.push(new THREE.Vector3()); }
    const sg = new THREE.BufferGeometry();
    this.scarfPos = new Float32Array(this.scarfN * 2 * 3);
    sg.setAttribute('position', new THREE.BufferAttribute(this.scarfPos, 3));
    const idx = [];
    for (let i = 0; i < this.scarfN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    sg.setIndex(idx);
    this.scarf = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: new THREE.Color(C.scarf).multiplyScalar(1.3), side: THREE.DoubleSide }));
    this.scarf.frustumCulled = false;
    scene.add(this.scarf);
    this._scarfInit = false;

    // blob shadow
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);

    this.phase = 0;
    this.quat = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
    this._x = new THREE.Vector3();
    this._y = new THREE.Vector3();
    this._z = new THREE.Vector3();
    this._tq = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._lastS = 1;
  }

  // Orient the model: `up` = head direction, `fwd` = chest direction.
  orient(up, fwd, rate, dt) {
    const y = this._y.copy(up).normalize();
    const z = this._z.copy(fwd).addScaledVector(y, -fwd.dot(y));
    if (z.lengthSq() < 1e-4) return;
    z.normalize();
    const x = this._x.crossVectors(y, z);
    this._m.makeBasis(x, y, z);
    this._tq.setFromRotationMatrix(this._m);
    this.quat.slerp(this._tq, 1 - Math.exp(-rate * dt));
    this.root.quaternion.copy(this.quat);
  }

  handWorld(side, out) {
    if (this.skin && this.skin.ready) return this.skin.handWorld(side, out);
    const h = side > 0 ? this.j.armL.hand : this.j.armR.hand;
    return h.getWorldPosition(out);
  }

  // Aim an arm straight at a world point (two-bone IK collapsed to a
  // straight arm, which is what a hand holding a taut line looks like).
  _aimArm(a, target, rate, dt) {
    a.sh.parent.updateWorldMatrix(true, false);
    const from = a.sh.getWorldPosition(this._v);
    const dir = this._w.subVectors(target, from).normalize();
    const parentQ = a.sh.parent.getWorldQuaternion(this._q2).invert();
    dir.applyQuaternion(parentQ);
    this._tq.setFromUnitVectors(DOWN, dir);
    a.sh.quaternion.slerp(this._tq, 1 - Math.exp(-rate * dt));
    a.el.rotation.x = damp(a.el.rotation.x, -0.08, rate, dt);
    a.el.rotation.z = 0;
    a.wr.rotation.x = damp(a.wr.rotation.x, 0, rate, dt);
  }

  /**
   * p: { name, speed, vy, t, hand, variant, swingPhase, ikTarget, accel }
   */
  animate(dt, p) {
    const J = this.j;
    this.root.updateMatrixWorld();
    const g = {
      spine: 0.04, spineY: 0, spineZ: 0, pelvisY: 0, pelvisZ: 0, neck: 0, neckY: 0,
      lSh: 0.05, lShZ: 0.1, lShY: 0, lEl: -0.2, lWr: 0, rSh: 0.05, rShZ: -0.1, rShY: 0, rEl: -0.2, rWr: 0, bodyX: 0,
      lHip: 0, lHipZ: 0.02, lKn: 0.08, lAn: -0.05, rHip: 0, rHipZ: -0.02, rKn: 0.08, rAn: -0.05,
      bodyY: 0, bodyZ: 0,
    };
    let rate = 14;
    let ikL = false, ikR = false;
    p.step = false;

    switch (p.name) {
      case 'idle': {
        this.phase += dt * 1.6;
        const b = Math.sin(this.phase);
        g.spine = 0.03 + b * 0.015; g.neck = -0.02;
        g.lShZ = 0.12 + b * 0.02; g.rShZ = -0.12 - b * 0.02;
        g.lEl = -0.25; g.rEl = -0.25;
        g.lHip = -0.05; g.rHip = 0.04; g.rKn = 0.12; g.pelvisZ = 0.03;
        g.bodyY = -0.01 + b * 0.004;
        break;
      }
      case 'run':
      case 'wall-run': {
        const v = p.speed;
        const run = smooth(2.2, 5.0, v);            // 0 = walk, 1 = run
        const sprint = smooth(10, 16, v);
        // super-human: at speed the stride grows into long bounding leaps instead of a faster patter
        const stepLen = 0.62 + v * 0.095 + sprint * (v - 10) * 0.06;
        const prevPhase = this.phase;
        this.phase = (this.phase + (TAU * v * dt) / (2 * stepLen)) % TAU;
        // a little life: every stride is slightly different (amplitude drifts stride to stride)
        if (this.phase < prevPhase) this._strideVar = 0.88 + Math.random() * 0.24;
        const sv = this._strideVar || 1;
        const u = this.phase / TAU;                 // right-foot cycle
        const uL = u + 0.5;
        const leg = (uu) => {
          const hip = gait('hip', uu, run, sprint), kn = gait('knee', uu, run, sprint), ft = gait('foot', uu, run, sprint);
          const hipRot = -hip, knRot = kn;
          return { hip: hipRot, kn: knRot, an: -(hipRot + knRot) - ft };
        };
        const R = leg(u), L = leg(uL);
        R.hip *= sv; L.hip *= 2 - sv;
        // toes bend at push-off (foot curve goes strongly negative as the heel peels up)
        const toe = (uu) => Math.max(0, -gait('foot', uu, run, sprint) - 0.18) * 1.1;
        this.toe = { r: toe(u), l: toe(uL) };
        // hero stance: run a little low, knees soft all the way round (athletic, not upright)
        const low = 0.7 * run + 0.3 * sprint;
        const hf = 0.28 * low, kf = 0.56 * low;
        g.rHip = R.hip - hf; g.rKn = R.kn + kf; g.rAn = R.an - (kf - hf);
        g.lHip = L.hip - hf; g.lKn = L.kn + kf; g.lAn = L.an - (kf - hf);
        this._sprint = sprint; this._run = run;
        // legs track slightly under the body (narrow base when running)
        g.lHipZ = 0.03 - 0.03 * run; g.rHipZ = -0.03 + 0.03 * run;
        // pelvis: yaws with the forward leg, drops on the swing side
        // +1 when the right leg is fully forward (and the left arm too)
        const lFwd = Math.cos(TAU * (u - 0.85));
        g.pelvisY = 0.11 * lFwd * (0.6 + 0.4 * run);
        g.pelvisZ = 0.035 * Math.sin(TAU * u) * (1 - 0.3 * run);
        // shoulders counter-rotate against the pelvis (spine is parented to it), head stays steady
        g.spineY = -g.pelvisY - 0.12 * lFwd * (0.5 + 0.5 * run);
        // chest driven forward like a sprinter coming out of the blocks; head up, eyes ahead
        g.spine = 0.1 + 0.24 * run + 0.3 * sprint + (p.accel || 0) * 0.025 + 0.025 * Math.cos(TAU * u * 2);
        g.neck = -g.spine * 0.9;
        g.neckY = -(g.spineY + g.pelvisY);
        // arms: opposite the legs; elbows ~90° when running, pump harder in a sprint,
        // the forward hand comes up toward the chest and slightly across the body
        const armRange = (0.35 + 0.55 * run + 0.45 * sprint) * (0.92 + 0.08 * sv);
        // the arm leads the leg a touch (it is lighter) and swings further back than forward
        const aF = Math.cos(TAU * (u - 0.82));
        g.lSh = -armRange * (aF > 0 ? aF : aF * 1.25) - 0.05;
        g.rSh = armRange * (aF > 0 ? aF * 1.25 : aF) - 0.05;
        // elbow closes as the hand drives forward, opens as it sweeps back past the hip
        const elbBase = 0.25 + 1.0 * run + 0.25 * sprint;
        g.lEl = -(elbBase + 0.45 * run * Math.max(0, aF) - 0.35 * run * Math.max(0, -aF));
        g.rEl = -(elbBase + 0.45 * run * Math.max(0, -aF) - 0.35 * run * Math.max(0, aF));
        g.lShZ = 0.1 + 0.08 * run; g.rShZ = -0.1 - 0.08 * run;
        g.lShY = -0.25 * run * Math.max(0, lFwd); g.rShY = 0.25 * run * Math.max(0, -lFwd);
        g.lWr = -0.15; g.rWr = -0.15;
        // vertical bob: walking peaks at mid-stance, running dips there and floats in flight
        const c2 = Math.cos(TAU * (u - 0.15) * 2);
        // bigger float in the flight phase when bounding
        g.bodyY = run * (-(0.04 + 0.035 * sprint) * c2 - 0.03) + (1 - run) * (0.022 * c2 - 0.012) - 0.04 * low;
        g.bodyX = (1 - run) * 0.02 * Math.sin(TAU * u - 0.6);
        rate = 45;
        const sgn = Math.sign(Math.sin(TAU * u * 2));
        if (sgn !== this._lastS) { if (sgn > 0) p.step = true; this._lastS = sgn; }
        if (p.name === 'wall-run') {
          // running on a wall: bigger knee lift, arms out for balance, wall-side arm brushing the wall
          g.lHip -= 0.15; g.rHip -= 0.15;
          g.lShZ += 0.35; g.rShZ -= 0.35;
          const ws = p.wallSide || 0; // +1 wall on the hero's left, -1 on the right
          if (ws > 0) { g.lShZ = 1.3; g.lSh = -0.3; g.lEl = -0.3; }
          if (ws < 0) { g.rShZ = -1.3; g.rSh = -0.3; g.rEl = -0.3; }
          g.spine += 0.08;
        }
        break;
      }
      case 'air': {
        const fall = p.fall !== undefined ? p.fall : smooth(-2, -18, p.vy);
        const rise = 1 - fall;
        const w = Math.sin((p.t || 0) * 5.5), w2 = Math.sin((p.t || 0) * 4.1 + 1);
        // rising out of a swing: knees drive up, one arm still reaching where the line was
        // falling: arched skydive — chest down, arms wide and bent, one knee bent, limbs fighting the wind
        g.spine = 0.2 * rise - 0.35 * fall;
        g.neck = -0.1 * rise - 0.55 * fall;
        g.lHip = -1.0 * rise + (0.15 + 0.12 * w) * fall; g.lKn = 1.4 * rise + (0.35 + 0.25 * w) * fall;
        g.rHip = -0.3 * rise + (0.35 - 0.12 * w) * fall; g.rKn = 0.9 * rise + (1.1 - 0.25 * w) * fall;
        g.lHipZ = 0.05 + 0.22 * fall; g.rHipZ = -0.05 - 0.22 * fall;
        // rising: arms drive forward then open out for balance (no arm left hanging overhead)
        const open = smooth(0, 0.35, p.t || 0);
        const aL = -0.9 + 0.5 * open, aR = -0.7 + 0.4 * open;
        g.lSh = aL * rise - (0.7 + 0.15 * w2) * fall; g.lShZ = (0.25 + 0.5 * open) * rise + 1.35 * fall; g.lEl = -0.6 * rise - (0.75 + 0.2 * w2) * fall;
        g.rSh = aR * rise - (0.7 - 0.15 * w2) * fall; g.rShZ = -(0.25 + 0.5 * open) * rise - 1.35 * fall; g.rEl = -0.7 * rise - (0.75 - 0.2 * w2) * fall;
        g.lAn = 0.5; g.rAn = 0.4;
        rate = 7;
        break;
      }
      case 'swing': {
        // swingPhase: -1 behind the anchor (falling in), 0 bottom, +1 ahead (rising)
        const sp = THREE.MathUtils.clamp(p.swingPhase || 0, -1, 1);
        const back = Math.max(0, -sp), bottom = 1 - Math.abs(sp), front = Math.max(0, sp);
        if (p.ikTarget) { if (p.hand > 0) ikL = true; else ikR = true; }
        // through the bottom of the arc the free hand also grabs the line, just below the first
        // free arm reaches out for balance
        const free = p.hand > 0 ? 'r' : 'l';
        const fs = free === 'l' ? 1 : -1;
        g[free + 'Sh'] = 0.4 * back - 0.9 * front;
        g[free + 'ShZ'] = fs * (0.9 + 0.3 * bottom);
        g[free + 'El'] = -0.5;
        // legs: trail behind → drive through the bottom → tuck before release
        g.lHip = 0.35 * back - 0.75 * bottom - 1.5 * front; g.lKn = 0.5 * back + 0.35 * bottom + 1.7 * front;
        g.rHip = 0.55 * back - 0.45 * bottom - 1.25 * front; g.rKn = 0.9 * back + 0.6 * bottom + 1.5 * front;
        g.lAn = 0.35; g.rAn = 0.45;
        g.spine = -0.12 * back + 0.05 * bottom + 0.35 * front;
        g.neck = -0.25 * back - 0.15 * front;
        rate = 10;
        break;
      }
      case 'wall-cling': {
        g.lSh = -2.6; g.rSh = -2.2; g.lShZ = 0.35; g.rShZ = -0.35; g.lEl = -0.7; g.rEl = -0.9;
        g.lHip = -1.25; g.rHip = -0.85; g.lKn = 1.75; g.rKn = 1.45; g.lAn = 0.3; g.rAn = 0.3;
        g.spine = 0.25; g.neck = -0.6;
        break;
      }
      case 'zip': {
        ikL = ikR = !!p.ikTarget;
        g.lHip = 0.25; g.rHip = 0.45; g.lKn = 0.35; g.rKn = 0.75; g.spine = 0.1; g.lAn = 0.5; g.rAn = 0.5;
        rate = 18;
        break;
      }
      case 'roll':
      case 'trick': {
        g.spine = 0.65; g.neck = 0.35;
        g.lHip = -2.1; g.rHip = -2.0; g.lKn = 2.35; g.rKn = 2.3;
        g.lSh = -1.1; g.rSh = -1.1; g.lEl = -1.6; g.rEl = -1.6; g.lShZ = 0.3; g.rShZ = -0.3;
        if (p.name === 'trick' && p.variant === 1) { // layout corkscrew
          g.spine = -0.1; g.neck = 0; g.lHip = 0; g.rHip = 0.1; g.lKn = 0.1; g.rKn = 0.2;
          g.lSh = 0; g.rSh = 0; g.lShZ = 0.25; g.rShZ = -0.25; g.lEl = -1.5; g.rEl = -1.5;
        }
        if (p.name === 'roll') g.bodyY = -0.38;
        rate = 24;
        break;
      }
      case 'heroland': {
        g.spine = 0.75; g.neck = -0.55;
        g.lHip = -1.75; g.lKn = 2.1; g.lAn = 0.4;     // front knee up
        g.rHip = 0.25; g.rKn = 2.2; g.rAn = 0.8;      // back knee down
        g.rSh = -0.45; g.rEl = -0.15; g.rShZ = -0.15; // fist to the ground
        g.lSh = 0.7; g.lShZ = 1.25; g.lEl = -0.25;   // other arm swept back
        g.bodyY = -0.47;
        rate = 26;
        break;
      }
    }

    // ---- apply ----
    J.pelvis.rotation.y = damp(J.pelvis.rotation.y, g.pelvisY, rate, dt);
    J.pelvis.rotation.z = damp(J.pelvis.rotation.z, g.pelvisZ, rate, dt);
    J.spine.rotation.x = damp(J.spine.rotation.x, g.spine, rate, dt);
    J.spine.rotation.y = damp(J.spine.rotation.y, g.spineY, rate, dt);
    J.neck.rotation.x = damp(J.neck.rotation.x, g.neck, rate, dt);
    J.neck.rotation.y = damp(J.neck.rotation.y, g.neckY, rate, dt);
    const armFK = (a, sx, sz, el, wr, sy = 0) => {
      a.sh.rotation.x = damp(a.sh.rotation.x, sx, rate, dt);
      a.sh.rotation.y = damp(a.sh.rotation.y, sy, rate, dt);
      a.sh.rotation.z = damp(a.sh.rotation.z, sz, rate, dt);
      a.el.rotation.x = damp(a.el.rotation.x, el, rate, dt);
      a.wr.rotation.x = damp(a.wr.rotation.x, wr, rate, dt);
    };
    if (p.name === 'swing' && p.ikTarget && p.handPos && (1 - Math.abs(THREE.MathUtils.clamp(p.swingPhase || 0, -1, 1))) > 0.45) {
      // second hand: aim a little below the gripping hand along the line
      const grip = this._g2 || (this._g2 = new THREE.Vector3());
      grip.copy(p.ikTarget).sub(p.handPos).normalize().multiplyScalar(-0.12).add(p.handPos);
      if (ikL) ikR = 'grip'; else ikL = 'grip';
      this._grip = grip;
    }
    const tgt = (k) => (k === 'grip' ? this._grip : p.ikTarget);
    if (ikL) this._aimArm(J.armL, tgt(ikL), 18, dt); else armFK(J.armL, g.lSh, g.lShZ, g.lEl, g.lWr, g.lShY);
    if (ikR) this._aimArm(J.armR, tgt(ikR), 18, dt); else armFK(J.armR, g.rSh, g.rShZ, g.rEl, g.rWr, g.rShY);
    const legApply = (l, hip, hz, kn, an) => {
      l.hip.rotation.x = damp(l.hip.rotation.x, hip, rate, dt);
      l.hip.rotation.z = damp(l.hip.rotation.z, hz, rate, dt);
      l.kn.rotation.x = damp(l.kn.rotation.x, kn, rate, dt);
      l.an.rotation.x = damp(l.an.rotation.x, an, rate, dt);
    };
    legApply(J.legL, g.lHip, g.lHipZ, g.lKn, g.lAn);
    legApply(J.legR, g.rHip, g.rHipZ, g.rKn, g.rAn);
    this.body.position.y = damp(this.body.position.y, g.bodyY, rate > 30 ? 40 : 20, dt);
    this.body.position.x = damp(this.body.position.x, g.bodyX, 20, dt);

    // flips: roll / front-tuck spin around the hip axis, layout spins around the body axis
    const spin = p.t * TAU;
    if (p.name === 'roll' || (p.name === 'trick' && p.variant !== 1)) this.body.rotation.set(spin, 0, 0);
    else if (p.name === 'trick') this.body.rotation.set(0, spin, 0);
    else {
      this.body.rotation.x = damp(this.body.rotation.x % TAU, 0, 20, dt);
      this.body.rotation.y = damp(this.body.rotation.y % TAU, 0, 20, dt);
    }
    if (this.skin && this.skin.ready) {
      // shoulder blades follow the arms: forward with a forward arm, up when the arm goes overhead
      const sa = J.armL.sh.rotation.x, sb = J.armR.sh.rotation.x;
      const sk = this.skin;
      const fw = (x) => THREE.MathUtils.clamp(-x * 0.16, -0.12, 0.22);
      const upA = (x, z) => THREE.MathUtils.clamp((-x - 1.1) * 0.3, 0, 0.35) + THREE.MathUtils.clamp((Math.abs(z) - 0.9) * 0.25, 0, 0.2);
      sk.shrug.lF = damp(sk.shrug.lF, ikL ? 0.1 : fw(sa), 20, dt); sk.shrug.rF = damp(sk.shrug.rF, ikR ? 0.1 : fw(sb), 20, dt);
      sk.shrug.lU = damp(sk.shrug.lU, ikL ? 0.32 : upA(sa, J.armL.sh.rotation.z), 20, dt);
      sk.shrug.rU = damp(sk.shrug.rU, ikR ? 0.32 : upA(sb, J.armR.sh.rotation.z), 20, dt);
      const running = p.name === 'run' || p.name === 'wall-run';
      sk.toe.l = damp(sk.toe.l, running && this.toe ? this.toe.l : 0, 30, dt);
      sk.toe.r = damp(sk.toe.r, running && this.toe ? this.toe.r : 0, 30, dt);
      // hands: a fist round the line, loose fists when running, relaxed otherwise
      // running: loose fists; full sprint: flat 'blade' hands cutting the air
      const relax = p.name === 'run' || p.name === 'wall-run' ? 0.7 - 0.6 * (this._sprint || 0) : p.name === 'air' || p.name === 'trick' ? 0.45 : 0.3;
      this.skin.grip.l = damp(this.skin.grip.l, ikL ? 1.05 : relax, 14, dt);
      this.skin.grip.r = damp(this.skin.grip.r, ikR ? 1.05 : relax, 14, dt);
      this.skin.update();
    }
  }

  updateScarf(dt) {
    const anchor = this.skin && this.skin.ready
      ? this.skin.neckAnchor(this._v).addScaledVector(this._z.set(0, 0, 1).applyQuaternion(this.root.quaternion), -0.07)
      : this.j.neck.localToWorld(this._v.set(0, 0.03, -0.075));
    const pts = this.scarfPts, prev = this.scarfPrev, n = this.scarfN;
    if (!this._scarfInit) {
      for (let i = 0; i < n; i++) { pts[i].copy(anchor); pts[i].y -= i * 0.12; prev[i].copy(pts[i]); }
      this._scarfInit = true;
    }
    const seg = 0.12;
    const tmp = this._w;
    pts[0].copy(anchor);
    prev[0].copy(anchor);
    const dt2 = dt * dt;
    const t = performance.now() * 0.02;
    for (let i = 1; i < n; i++) {
      tmp.copy(pts[i]);
      const fl = Math.sin(t + i * 0.9) * 0.8;
      pts[i].x += (pts[i].x - prev[i].x) * 0.9 + fl * dt2;
      pts[i].y += (pts[i].y - prev[i].y) * 0.9 - 9 * dt2;
      pts[i].z += (pts[i].z - prev[i].z) * 0.9 - fl * dt2;
      prev[i].copy(tmp);
    }
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < n; i++) {
        const a = pts[i - 1], b = pts[i];
        tmp.subVectors(b, a);
        const d = tmp.length() || 1e-5;
        b.copy(a).addScaledVector(tmp, seg / d);
      }
    }
    const right = this._x.set(1, 0, 0).applyQuaternion(this.root.quaternion);
    for (let i = 0; i < n; i++) {
      const w = 0.075 * (1 - (i / n) * 0.55);
      const o = i * 6;
      this.scarfPos[o] = pts[i].x + right.x * w; this.scarfPos[o + 1] = pts[i].y + right.y * w; this.scarfPos[o + 2] = pts[i].z + right.z * w;
      this.scarfPos[o + 3] = pts[i].x - right.x * w; this.scarfPos[o + 4] = pts[i].y - right.y * w; this.scarfPos[o + 5] = pts[i].z - right.z * w;
    }
    this.scarf.geometry.attributes.position.needsUpdate = true;
  }

  resetScarf() { this._scarfInit = false; }

  setShadow(groundY, heroY) {
    const h = heroY - groundY;
    this.shadow.visible = h < 25;
    this.shadow.position.set(this.root.position.x, groundY + 0.03, this.root.position.z);
    const s = THREE.MathUtils.clamp(1 - h / 25, 0.2, 1);
    this.shadow.scale.setScalar(s);
    this.shadow.material.opacity = 0.45 * s;
  }
}
