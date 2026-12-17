import * as THREE from 'three';
import { HERO } from './config.js';
import { Motion } from './motion.js';

// TOOFAN — a smooth, human-proportioned body (~1.76 m) built from lathed
// muscle profiles. It only holds the joints; motion.js does the posing.
// The model origin is the physics capsule centre (0.85 m above the feet).

const C = HERO.colors;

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

    this.motion = new Motion(this);
    this.quat = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
    this._x = new THREE.Vector3();
    this._y = new THREE.Vector3();
    this._z = new THREE.Vector3();
    this._tq = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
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

  // All the posing lives in motion.js.
  animate(dt, p) {
    this.root.updateMatrixWorld();
    this.motion.update(dt, p);
  }

  impact(v) { this.motion.impact(v); }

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
