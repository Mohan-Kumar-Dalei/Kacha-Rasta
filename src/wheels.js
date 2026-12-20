import * as THREE from 'three';
import { Kit } from './kit.js';
const lerp = (a, b, t) => a + (b - a) * t;

// ---- wheels; axle along x, outer face at +x ----
export function wheel(r, w, o = {}) {
  const K = new Kit(), { rim = 0.62, style = 'spoke', rimC = 0x8f9498, knob = 0.014, rows = 3, pitch = 0.085, spokes = 6, dual = false, tyreC = 0x1a1a1b } = o, R = r * rim;
  const lathe = (pts, slot, c, seg = 30) => { const g = new THREE.LatheGeometry(pts.map(([x, q]) => new THREE.Vector2(q, x)), seg); g.rotateZ(-Math.PI / 2); K.add(slot, g, c); };
  const one = (cx, tw) => {
    const h = tw / 2, t = r - knob;
    lathe([[-h * 0.78, R], [-h * 0.98, R + (t - R) * 0.22], [-h, R + (t - R) * 0.6], [-h * 0.93, t - 0.02], [-h * 0.78, t], [0, t + 0.004], [h * 0.78, t], [h * 0.93, t - 0.02], [h, R + (t - R) * 0.6], [h * 0.98, R + (t - R) * 0.22], [h * 0.78, R]].map(([x, q]) => [x + cx, q]), 'rubber', tyreC);
    const n = Math.round((2 * Math.PI * r) / pitch), bl = (n && knob > 0) ? rows : 0;
    for (let i = 0; i < n * (bl ? 1 : 0); i++) for (let j = 0; j < bl; j++) {
      const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2, x = bl === 1 ? 0 : lerp(-h * 0.76, h * 0.76, j / (bl - 1)), edge = j === 0 || j === bl - 1;
      K.push(cx + x, Math.cos(a) * (t + knob * 0.35), Math.sin(a) * (t + knob * 0.35), a, 0, 0); K.add('rubber', new THREE.BoxGeometry((tw / bl) * (edge ? 0.82 : 0.7), knob * 1.5, pitch * 0.6), 0x202021); K.pop();
    }
    if (!o.bare) lathe([[h * 0.8, R + 0.012], [h * 0.86, R - 0.004], [h * 0.62, R - 0.02], [-h * 0.6, R - 0.03], [-h * 0.8, R + 0.01]].map(([x, q]) => [x + cx, q]), 'metal', rimC);
  };
  if (dual) { one(w * 0.26, w * 0.46); one(-w * 0.26, w * 0.46); } else one(0, w);
  if (o.bare) return K; // only the tyre
  const f = w * 0.18;
  if (style === 'wire') {
    K.cyl('metal', 0.035, 0.035, w * 1.3, 0, 0, 0, 0x777b7e, 12, 0, 0, Math.PI / 2);
    for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283, b = a + (i % 2 ? 0.5 : -0.5), s = i % 4 < 2 ? 1 : -1; K.bar('metal', [s * w * 0.45, Math.cos(b) * 0.034, Math.sin(b) * 0.034], [0, Math.cos(a) * R, Math.sin(a) * R], 0.0022, 0xb5b9bb, 4); }
    lathe([[-w * 0.72, R * 0.48], [-w * 0.76, R * 0.48], [-w * 0.76, R * 0.34], [-w * 0.72, R * 0.34]], 'metal', 0x9b9fa1, 24);
  } else if (style === 'spoke') {
    for (let i = 0; i < spokes; i++) { const a = (i / spokes) * 6.283; K.push(0, 0, 0, a, 0, 0); for (const q of [-0.16, 0.16]) K.box('metal', 0.03, R * 0.86, R * 0.15, f, R * 0.52, q * R * 0.75, rimC, 0.006, q * 0.36); K.pop(); }
    K.cyl('metal', R * 0.24, R * 0.2, 0.05, f + 0.005, 0, 0, rimC, 16, 0, 0, -Math.PI / 2); K.cyl('metal', R * 0.62, R * 0.62, 0.02, f - 0.07, 0, 0, 0x55585a, 24, 0, 0, Math.PI / 2); K.box('trim', 0.05, R * 0.28, R * 0.42, f - 0.06, R * 0.5, 0, 0xb3261c, 0.01);
  } else { // pressed steel with round windows, nuts and a hub
    lathe([[f * 0.2, R - 0.015], [f * 0.5, R * 0.86], [f * 1.5, R * 0.6], [f * 1.5, R * 0.4], [f * 1.9, R * 0.36], [f * 1.9, 0]], 'metal', rimC, 28);
    const n = o.holes || 8; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; K.push(f * 1.02, Math.cos(a) * R * 0.74, Math.sin(a) * R * 0.74, 0, 0, 0); K.cyl('trim', R * 0.095, R * 0.095, 0.02, 0, 0, 0, 0x0b0b0c, 10, 0, 0, Math.PI / 2 - 0.02); K.pop(); }
    for (let i = 0; i < (o.nuts || 5); i++) { const a = (i / (o.nuts || 5)) * 6.283 + 0.3; K.cyl('metal', R * 0.045, R * 0.04, 0.03, f * 1.5 + 0.012, Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, 0xc2c6c8, 6, 0, 0, -Math.PI / 2); }
    K.cyl('metal', R * 0.2, R * 0.16, w * 0.22, f * 1.9 + w * 0.08, 0, 0, o.hubC ?? 0x2a2c2e, 14, 0, 0, -Math.PI / 2);
  }
  return K;
}

// ---- moving links: each joins two points, either on the body or on a hub ----
const coilGeo = (() => {
  const pts = [], T = 7; for (let i = 0; i <= T * 12; i++) { const a = (i / 12) * Math.PI * 2, u = i / (T * 12); pts.push(new THREE.Vector3(Math.cos(a), u - 0.5, Math.sin(a))); }
  return (R, wire) => { const p = pts.map((q) => new THREE.Vector3(q.x * R, q.y, q.z * R)), g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), T * 12, wire, 5); return g; };
})();
export class Rig {
  constructor(root, mats) { this.root = root; this.mats = mats; this.l = []; }
  link(slot, geo, color, a, b, o = {}) { // a,b: { w: wheel index or -1, p:[x,y,z] }
    const n = geo.attributes.position.count, c = new THREE.Color(color), C = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    const m = new THREE.Mesh(geo, this.mats[slot]); m.castShadow = !!o.shadow; this.root.add(m); this.l.push({ m, a, b, o }); return this;
  }
  coil(a, b, R, wire, color) { return this.link('metal', coilGeo(R, wire), color, a, b); }
  rod(a, b, r, color, slot = 'trim', o) { return this.link(slot, new THREE.CylinderGeometry(r, r, 1, 10), color, a, b, o); }
  // damper: a body hung from the top, a shiny rod coming out of it
  shock(a, b, r, color) { this.link('metal', new THREE.CylinderGeometry(r, r, 1, 12), color, b, a, { fix: -0.5 }); return this.link('metal', new THREE.CylinderGeometry(r * 0.42, r * 0.42, 1, 8), 0xd8dcdd, a, b); }
  update(hubs) {
    const A = Rig.A, B = Rig.B, D = Rig.D;
    for (const { m, a, b, o } of this.l) {
      A.fromArray(a.p); if (a.w >= 0) A.add(hubs[a.w]); B.fromArray(b.p); if (b.w >= 0) B.add(hubs[b.w]);
      D.subVectors(B, A); const l = D.length() || 1e-3; D.multiplyScalar(1 / l); if (o.fix < 0) o.fix *= -l; const s = o.fix || l; // a fixed part takes its length from the resting pose
      
      m.position.copy(A).addScaledVector(D, s / 2); m.quaternion.setFromUnitVectors(Rig.Y, D); m.scale.set(1, s, 1);
    }
  }
}
Rig.A = new THREE.Vector3(); Rig.B = new THREE.Vector3(); Rig.D = new THREE.Vector3(); Rig.Y = new THREE.Vector3(0, 1, 0);
