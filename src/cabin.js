import * as THREE from 'three';
import { Kit, canvasTex } from './kit.js';
import { LUX, luxBody } from './lux.js';

// The inside of the 4x4: dashboard, dials that work, a steering wheel that
// turns, seats, doors and roof lining. Right-hand drive (driver at -x).
// EYE: where the driver's eyes are in each vehicle, how far down they look,
// and (bike) how near things are drawn, so the rider's own chin is not in view.
// HELM: its steering wheel, as centre, radius, how far the top
// leans away, and how far it is drawn out towards the driver.
export const EYE = {
  suv: [-0.37, 1.635, -0.19, -0.23], hatch: [0.36, 1.21, -0.06, -0.2], car: [0.325, 1.12, -0.06, -0.2], truck: [0.348, 2.25, 0.74, -0.3], bus: [0.67, 2.1, 3.06, -0.28], bike: [0, 1.72, -0.05, -0.46, 0.36],
  rancher: [0.42, 1.53, 0.5, -0.2], nomad: [0.455, 1.58, 0.3, -0.22], regent: [0.36, 1.54, 0, -0.2], hyper: [0.36, 1.02, -0.02, -0.16], metro: [0.7, 2.14, 4.98, -0.26], hauler: [0.62, 2.55, 1.85, -0.26],
};
export const HELM = {
  suv: { c: [-0.37, 1.262, 0.085], r: 0.188, a: 0.42 }, hatch: { c: [0.3587, 0.9947, 0.5058], r: 0.175, a: 0.349, out: 0.14 }, car: { c: [0.3224, 0.8662, 0.5066], r: 0.186, a: 0.5585, out: 0.18 }, truck: { c: [0.3465, 1.7847, 1.1417], r: 0.211, a: 0.5585, out: 0.05 }, bus: { c: [0.67, 1.6864, 3.5362], r: 0.302, a: 1.239, out: 0 },
  nomad: { c: [0.455, 1.31, 0.706], r: 0.165, a: 0.45, out: 0.05 }, rancher: { c: [0.42, 1.2, 0.86], r: 0.185, a: 0.45, own: 1 }, regent: { c: [0.36, 1.2, 0.34], r: 0.18, a: 0.42, own: 1 }, hyper: { c: [0.36, 0.72, 0.4], r: 0.165, a: 0.36, own: 1 }, metro: { c: [0.7, 1.74, 5.36], r: 0.24, a: 0.95, own: 1 }, hauler: { c: [0.62, 2.16, 2.24], r: 0.22, a: 0.8, own: 1 },
};
// how far below and ahead of the hips the driver's feet rest
const FLOOR = { hatch: [-0.17, 0.74], car: [-0.1, 0.78], hyper: [-0.04, 0.8], suv: [-0.3, 0.66], regent: [-0.28, 0.68], rancher: [-0.28, 0.68], nomad: [-0.28, 0.66], truck: [-0.36, 0.58], bus: [-0.42, 0.5], metro: [-0.42, 0.5], hauler: [-0.4, 0.52] };
const DASH = { rancher: [0.78, 1.2, 1.06], regent: [0.7, 1.2, 0.54], hyper: [0.72, 0.76, 0.62], metro: [1.1, 1.62, 5.62], hauler: [1.05, 2.1, 2.52] };
for (const id of LUX) { const B = luxBody(id); EYE[id] = B.eye; HELM[id] = B.helm; FLOOR[id] = B.floor; if (B.dash) DASH[id] = B.dash; }
export const LEGS = (id) => FLOOR[id];
// takes the wheel out of a scanned body, so that it can turn by itself
export function splitHelm(g, h) {
  const P = g.attributes.position.array, I = g.index.array, A = [], B = [], s = Math.sin(h.a), c = Math.cos(h.a);
  const on = (i) => { const x = P[i * 3] - h.c[0], y = P[i * 3 + 1] - h.c[1], z = P[i * 3 + 2] - h.c[2], d = z * c - y * s, q = Math.hypot(x, y * c + z * s); return q < h.r + 0.02 && Math.abs(d) < (q > h.r * 0.7 ? 0.04 : 0.075); };
  for (let i = 0; i < I.length; i += 3) (on(I[i]) && on(I[i + 1]) && on(I[i + 2]) ? B : A).push(I[i], I[i + 1], I[i + 2]);
  const w = new THREE.BufferGeometry(); for (const k in g.attributes) w.setAttribute(k, g.attributes[k]); w.setIndex(new THREE.BufferAttribute(new I.constructor(B), 1)); g.setIndex(new THREE.BufferAttribute(new I.constructor(A), 1)); w.computeBoundingSphere(); return w;
}
// the wheel on its axis: turn .spin about z
export function helmOn(h, mesh) { const hold = new THREE.Group(), spin = new THREE.Group(); hold.position.fromArray(h.c); hold.rotation.x = h.a; hold.updateMatrix(); hold.add(spin); spin.position.z = -(h.out || 0); if (mesh) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(hold.matrix).invert(); spin.add(mesh); } hold.userData.spin = spin; return hold; }
const BLACK = 0x17181a, D = 0x34353a, D2 = 0x434549, G = 0x5a5e62, LEA = 0x3b342e, LEA2 = 0x50463c, CARPET = 0x35312d, LINE = 0xa29c90, SIL = 0x9a9ea2, W = -0.37;

const dialTex = () => canvasTex(512, 256, (g, w, h) => {
  g.fillStyle = '#060708'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
  const dial = (cx, cy, r, n, step, big, lab, red) => {
    g.strokeStyle = '#3c4146'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r + 4, 0, 7); g.stroke();
    for (let i = 0; i <= n; i++) { const a = (-225 + (270 * i) / n) * Math.PI / 180, M = i % big === 0, hot = red && i >= red; g.strokeStyle = hot ? '#ff4a30' : '#f2f2ec'; g.lineWidth = M ? 3.5 : 1.5; g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * (r - (M ? 14 : 8)), cy + Math.sin(a) * (r - (M ? 14 : 8))); g.stroke(); if (M) { g.fillStyle = hot ? '#ff6a50' : '#f2f2ec'; g.font = `600 ${r > 60 ? 17 : 12}px "Bahnschrift",sans-serif`; g.fillText(i * step, cx + Math.cos(a) * (r - 28), cy + Math.sin(a) * (r - 28)); } }
    g.fillStyle = '#b9bdc0'; g.font = `500 ${r > 60 ? 13 : 10}px "Bahnschrift",sans-serif`; g.fillText(lab, cx, cy + r * 0.5);
  };
  dial(128, 128, 104, 16, 10, 2, 'km/h'); dial(384, 128, 104, 20, 0.25, 4, 'x1000 rpm', 18);
  g.font = '600 13px "Bahnschrift",sans-serif'; [['4WD', '#3ddc6a', 60], ['H', '#f2b01e', 90], ['L', '#f2b01e', 108]].forEach(([s, c, y]) => { g.fillStyle = c; g.globalAlpha = 0.75; g.fillText(s, 256, y); }); g.globalAlpha = 1; g.fillStyle = '#cfd3d6'; g.font = '500 12px "Bahnschrift",sans-serif'; g.fillText('E', 238, 190); g.fillText('F', 274, 190); g.strokeStyle = '#cfd3d6'; g.lineWidth = 2; g.beginPath(); g.arc(256, 196, 18, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
});
const radioTex = () => canvasTex(256, 96, (g, w, h) => {
  g.fillStyle = '#0c0d0e'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b2226'; g.fillRect(62, 14, 132, 40); g.fillStyle = '#7fe9e0'; g.font = '600 24px "Bahnschrift",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FM 98.3', 128, 35);
  for (let i = 0; i < 6; i++) { g.fillStyle = '#2b2e31'; g.fillRect(62 + i * 22.4, 64, 19, 17); g.fillStyle = '#c9cdd0'; g.font = '500 12px sans-serif'; g.fillText(i + 1, 71.5 + i * 22.4, 73); }
  for (const x of [31, 225]) { g.fillStyle = '#2b2e31'; g.beginPath(); g.arc(x, 46, 19, 0, 7); g.fill(); g.strokeStyle = '#8b9094'; g.lineWidth = 2; g.stroke(); }
});

// two dials on one face, `w` wide, with needles that follow the speed and the engine
function dials(w) {
  const t = dialTex(), k = w / 0.33, face = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.44), new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 }));
  const needles = [1, -1].map((s) => { const p = new THREE.Group(), n = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.058, 0.002).translate(0, 0.021, 0), new THREE.MeshBasicMaterial({ color: 0xff5a2a })), c = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.006, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.4 })); p.position.set(-s * 0.0825 * k, 0, 0.005); p.scale.setScalar(k); p.add(n, c); face.add(p); return p; });
  const at = (n, u) => { n.rotation.z = (135 - 270 * Math.min(1, Math.max(0, u))) * Math.PI / 180; };
  return { face, own: [t, face.material, ...needles.flatMap((n) => n.children.map((c) => c.material))], set(kmh, rpm) { at(needles[0], Math.abs(kmh) / 160); at(needles[1], rpm / 5000); }, night(on) { face.material.emissiveIntensity = on ? 1.1 : 0.35; } };
}
// the same dials let into the dashboards of the two cars: middle, width, tilt
const FACE = { car: [0.3224, 0.925, 0.598, 0.27, -0.12], hatch: [0.3587, 1.07, 0.665, 0.25, -0.2] };
export function cluster(id, mat) {
  const f = FACE[id]; if (HELM[id]?.own) return dash(id, mat); if (!f) return null; const G = new THREE.Group(), d = dials(f[3]), K = new Kit(), h = f[3] * 0.44; G.position.set(f[0], f[1], f[2]); G.rotation.set(f[4], 0, 0);
  d.face.rotation.y = Math.PI; d.face.position.z = -0.002; G.add(d.face); if (id === 'car') { K.box('trim', f[3] + 0.03, h + 0.03, 0.05, 0, 0, 0.026, D, 0.01); K.box('trim', f[3] + 0.04, 0.012, 0.07, 0, h / 2 + 0.013, -0.01, D, 0.005); G.add(K.build(mat, false)); }
  return { group: G, own: d.own, set(steer, kmh, rpm) { d.set(kmh, rpm); }, night: d.night };
}

// a plain dashboard for models that came without one: half width, top, how far ahead
function dash(id, mat) {
  const [w, y, z] = DASH[id], H = HELM[id], x = H.c[0], G = new THREE.Group(), K = new Kit(), d = dials(0.28), lux = id === 'regent' || id === 'hyper' || LUX.includes(id), c = lux ? LEA2 : D;
  K.box('cloth', w * 2, 0.06, 0.34, 0, y, z + 0.06, D, 0.028, 0.06); K.box('cloth', w * 2, 0.2, 0.2, 0, y - 0.12, z + 0.06, c, 0.05); K.box('trim', w * 2 - 0.1, 0.02, 0.02, 0, y - 0.05, z - 0.045, lux ? 0xc9a24e : SIL, 0.006); K.box('cloth', w * 2, 0.34, 0.06, 0, y - 0.32, z + 0.14, D, 0.02);
  K.box('trim', 0.32, 0.17, 0.14, x, y + 0.08, z + 0.04, D, 0.03); K.box('trim', 0.32, 0.016, 0.16, x, y + 0.16, z - 0.01, D, 0.007); // hood over the dials
  K.box('trim', 0.28, 0.17, 0.04, 0, y + 0.02, z - 0.05, 0x0b0c0d, 0.012, 0.12); K.box('trim', 0.25, 0.14, 0.004, 0, y + 0.02, z - 0.073, 0x1d3f52, 0.002, 0.12); for (const s of [-1, 1]) vent(K, s * 0.21, y - 0.1, z - 0.05, 0.1, 0.06); vent(K, x + 0.27 * Math.sign(x), y - 0.04, z - 0.05, 0.1, 0.06); vent(K, -x * 1.4, y - 0.04, z - 0.05, 0.12, 0.06);
  K.box('cloth', 0.2, 0.2, 0.62, 0, y - 0.42, z - 0.3, c, 0.04); K.bar('metal', [0, y - 0.33, z - 0.3], [0, y - 0.2, z - 0.33], 0.01, SIL, 8); K.ball('trim', 0.028, 0, y - 0.18, z - 0.335, BLACK, 1, 1.1, 1, 12);
  G.add(K.build(mat, false)); d.face.rotation.y = Math.PI; d.face.position.set(x, y + 0.085, z - 0.036); G.add(d.face);
  const R = new Kit(), r = H.r; R.add('trim', new THREE.TorusGeometry(r, 0.016, 10, 36), BLACK); R.ball('trim', 0.055, 0, 0, 0.012, D, 1, 1, 0.45, 16); for (const a of [0, Math.PI, -Math.PI / 2]) R.bar('trim', [Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.008], [Math.cos(a) * r, Math.sin(a) * r, 0], 0.013, D2, 8); const hold = helmOn({ ...H, out: 0 }, null); hold.userData.spin.add(R.build(mat, false)); G.add(hold); const C = new Kit(); C.bar('trim', H.c, [x, y - 0.1, z], 0.03, D, 10); G.add(C.build(mat, false));
  return { group: G, own: d.own, set(steer, kmh, rpm) { d.set(kmh, rpm); hold.userData.spin.rotation.z = -steer * 6.5; }, night: d.night };
}

// a padded surface: a rounded slab, softer than a box
function pad(K, slot, w, h, d, x, y, z, c, r = 0.04, rx = 0, ry = 0, rz = 0) {
  const s = new THREE.Shape(), X = w / 2 - r, Y = d / 2 - r; s.absarc(X, Y, r, 0, Math.PI / 2); s.absarc(-X, Y, r, Math.PI / 2, Math.PI); s.absarc(-X, -Y, r, Math.PI, Math.PI * 1.5); s.absarc(X, -Y, r, Math.PI * 1.5, Math.PI * 2);
  const b = Math.min(h * 0.45, r), g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.9, bevelOffset: -b * 0.9, bevelSegments: 4, curveSegments: 5 }); g.translate(0, 0, -(h - b * 2) / 2); g.rotateX(-Math.PI / 2);
  K.push(x, y, z, rx, ry, rz); K.add(slot, g, c); return K.pop();
}
function seat(K, x, z, y = 0.84) {
  pad(K, 'cloth', 0.50, 0.15, 0.52, x, y, z, LEA, 0.07, -0.10); for (const s of [1, -1]) pad(K, 'cloth', 0.10, 0.19, 0.50, x + s * 0.215, y + 0.025, z, LEA2, 0.045, -0.10); for (const q of [-0.1, 0.02, 0.14]) pad(K, 'cloth', 0.31, 0.035, 0.105, x, y + 0.080 + q * 0.10, z + q, LEA2, 0.03, -0.10);
  K.push(x, y + 0.05, z - 0.25, -0.22); pad(K, 'cloth', 0.50, 0.14, 0.62, 0, 0.30, 0, LEA, 0.08, Math.PI / 2); for (const s of [1, -1]) pad(K, 'cloth', 0.10, 0.19, 0.50, s * 0.21, 0.27, 0.03, LEA2, 0.045, Math.PI / 2); for (const q of [0.12, 0.25, 0.38, 0.50]) pad(K, 'cloth', 0.30, 0.035, 0.115, 0, q, 0.074, LEA2, 0.03, Math.PI / 2);
  for (const s of [1, -1]) K.cyl('metal', 0.007, 0.007, 0.10, s * 0.07, 0.64, -0.005, SIL, 8); pad(K, 'cloth', 0.27, 0.10, 0.17, 0, 0.74, 0.0, LEA, 0.05, Math.PI / 2); K.pop();
  K.box('trim', 0.42, 0.14, 0.40, x, y - 0.14, z, D, 0.02);
}
function vent(K, x, y, z, w = 0.12, h = 0.065) { K.push(x, y, z, 0.12); K.box('trim', w + 0.016, h + 0.016, 0.02, 0, 0, -0.004, D2, 0.006); K.box('trim', w, h, 0.01, 0, 0, -0.012, 0x050505, 0.002); for (let i = 0; i < 4; i++) K.box('trim', w - 0.006, 0.004, 0.016, 0, ((i + 0.5) / 4 - 0.5) * h, -0.014, G, 0.001, 0.5); K.box('trim', 0.006, h, 0.014, 0, 0, -0.017, G, 0.001); K.pop(); }

export function cabin(mat) {
  const K = new Kit(), top = new THREE.Group(), tex = [radioTex()];
  // dashboard: one long shape from door to door, seen in profile as [y, z]
  const prof = [[1.40, 0.62], [1.405, 0.44], [1.395, 0.345], [1.365, 0.312], [1.32, 0.306], [1.275, 0.318], [1.255, 0.322], [1.245, 0.305], [1.20, 0.300], [1.12, 0.322], [1.02, 0.375], [0.95, 0.46]], xs = [-0.735, -0.70, -0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6, 0.70, 0.735];
  K.grid('trim', prof.map(([y, z]) => xs.map((x) => { const e = Math.abs(x) > 0.71 ? 0.02 : 0; return [x, y - e, z + e + 0.05 * Math.max(0, Math.abs(x) - 0.45)]; })), D); K.box('trim', 1.44, 0.022, 0.016, 0, 1.262, 0.315, SIL, 0.006);
  // hood over the dials
  const hood = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * (i / 14), x = W + Math.cos(a) * 0.195, y = 1.365 + Math.pow(Math.sin(a), 0.6) * 0.128; hood.push([[x, y, 0.52], [x, y + 0.004, 0.34], [x, y, 0.262], [W + Math.cos(a) * 0.178, 1.365 + Math.pow(Math.sin(a), 0.6) * 0.114, 0.262], [W + Math.cos(a) * 0.172, 1.365 + Math.pow(Math.sin(a), 0.6) * 0.110, 0.335]]); } K.grid('trim', hood, D2, true); K.grid('trim', hood, D2);
  pad(K, 'trim', 0.39, 0.10, 0.10, W, 1.325, 0.305, D2, 0.03);
  const D4 = dials(0.33); D4.face.position.set(W, 1.392, 0.318); D4.face.rotation.set(0, Math.PI, 0); D4.face.rotateX(-0.14); top.add(D4.face);
  // centre stack and tunnel
  pad(K, 'trim', 0.30, 0.09, 0.44, 0, 1.17, 0.325, D2, 0.03, -Math.PI / 2 + 0.16); vent(K, -0.068, 1.322, 0.296); vent(K, 0.068, 1.322, 0.296); vent(K, 0.63, 1.325, 0.315); vent(K, -0.64, 1.325, 0.315, 0.10);
  const radio = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.072), new THREE.MeshStandardMaterial({ map: tex[0], roughness: 0.4, emissive: 0xffffff, emissiveMap: tex[0], emissiveIntensity: 0.45 })); radio.position.set(0, 1.212, 0.2705); radio.rotation.set(0, Math.PI, 0); radio.rotateX(0.16); top.add(radio);
  for (const x of [-0.075, 0, 0.075]) { K.push(x, 1.125, 0.284, 0.16); K.cyl('trim', 0.024, 0.021, 0.026, 0, 0, -0.012, G, 18, Math.PI / 2); K.box('trim', 0.004, 0.018, 0.004, 0, 0.008, -0.026, 0xffffff, 0.001); K.pop(); } for (let i = 0; i < 5; i++) K.box('trim', 0.032, 0.018, 0.012, -0.08 + i * 0.04, 1.072, 0.297, i === 1 ? 0x8a1f14 : G, 0.004, 0.16);
  pad(K, 'trim', 0.30, 0.10, 0.92, 0, 0.885, 0.02, D2, 0.05); pad(K, 'cloth', 0.23, 0.15, 0.36, 0, 1.01, -0.42, LEA, 0.05);
  for (const [x, z, h, tilt, c] of [[-0.055, 0.16, 0.20, -0.10, D], [0.065, 0.12, 0.15, 0.06, D]]) { K.push(x, 0.935, z, tilt, 0, x < 0 ? 0.04 : -0.05); K.cyl('cloth', 0.052, 0.018, 0.075, 0, 0.03, 0, 0x151515, 14); K.cyl('metal', 0.007, 0.007, h, 0, h / 2, 0, SIL, 10); K.ball('trim', 0.027, 0, h + 0.012, 0, c, 1, 1.15, 1, 16); K.cyl('metal', 0.018, 0.018, 0.003, 0, h + 0.041, 0, SIL, 14); K.pop(); }
  K.bar('trim', [-0.11, 0.94, -0.22], [-0.11, 1.045, 0.0], 0.013, D, 10); K.bar('trim', [-0.11, 0.999, -0.1], [-0.11, 1.06, 0.03], 0.018, 0x0e0e0f, 10);
  // glove box, grab handle
  pad(K, 'trim', 0.44, 0.03, 0.15, 0.40, 1.16, 0.302, D2, 0.02, -Math.PI / 2 + 0.22); K.box('metal', 0.07, 0.012, 0.012, 0.40, 1.215, 0.277, SIL, 0.004); K.pipe('trim', [[0.28, 1.345, 0.31], [0.30, 1.352, 0.268], [0.40, 1.354, 0.258], [0.50, 1.352, 0.268], [0.52, 1.345, 0.31]], 0.012, 0x0e0e0f, false, 8);
  // pedals, floor, bulkhead
  for (const [x, w, c] of [[-0.50, 0.055, D], [-0.385, 0.075, D], [-0.27, 0.085, D]]) { K.bar('metal', [x, 1.0, 0.56], [x, 0.86, 0.45], 0.008, G, 6); K.box('rubber', w, 0.075, 0.016, x, 0.85, 0.44, 0x0c0c0d, 0.006, -0.5); K.box('metal', w * 0.8, 0.005, 0.018, x, 0.86, 0.434, SIL, 0.001, -0.5); }
  K.box('cloth', 1.50, 0.03, 2.75, 0, 0.772, -0.76, CARPET, 0.01); K.box('cloth', 1.48, 0.66, 0.03, 0, 0.98, 0.66, CARPET, 0.01, 0.12); K.box('cloth', 1.48, 0.20, 0.80, 0, 0.75, -1.68, CARPET, 0.04); for (const x of [W, -W]) K.box('rubber', 0.46, 0.012, 0.50, x, 0.794, 0.18, 0x0f0f10, 0.005);
  // seats: two in front, a bench behind
  seat(K, W, -0.30); seat(K, -W, -0.30); pad(K, 'cloth', 1.34, 0.16, 0.50, 0, 0.98, -1.10, LEA, 0.07, -0.08); for (const x of [-0.45, 0, 0.45]) { pad(K, 'cloth', 0.38, 0.04, 0.40, x, 1.065, -1.10, LEA2, 0.05, -0.08); K.push(x, 1.02, -1.36, -0.22); pad(K, 'cloth', 0.40, 0.04, 0.44, 0, 0.28, 0.085, LEA2, 0.05, Math.PI / 2); pad(K, 'cloth', 0.25, 0.09, 0.14, 0, 0.64, 0.01, LEA, 0.045, Math.PI / 2); for (const s of [1, -1]) K.cyl('metal', 0.006, 0.006, 0.08, s * 0.06, 0.57, 0.0, SIL, 6); K.pop(); } K.push(0, 1.02, -1.36, -0.22); pad(K, 'cloth', 1.34, 0.15, 0.56, 0, 0.27, 0.01, LEA, 0.07, Math.PI / 2); K.pop();
  // doors
  for (const s of [1, -1]) {
    for (const [z0, z1] of [[0.60, -0.27], [-0.33, -1.14]]) { const m = (z0 + z1) / 2, l = z0 - z1; K.box('trim', 0.035, 0.62, l - 0.02, s * 0.765, 1.0, m, D, 0.012); pad(K, 'cloth', 0.17, 0.02, l * 0.72, s * 0.745, 1.17, m - 0.02, LEA2, 0.04, 0, 0, Math.PI / 2); K.push(s * 0.715, 1.045, m - 0.04); pad(K, 'trim', 0.075, 0.055, l * 0.5, 0, 0, 0, D2, 0.03); K.pop(); K.box('metal', 0.012, 0.016, 0.09, s * 0.738, 1.235, m + l * 0.26, SIL, 0.005); K.box('trim', 0.015, 0.10, l * 0.6, s * 0.742, 0.80, m, D2, 0.006); K.cyl('trim', 0.065, 0.065, 0.012, s * 0.745, 0.86, m + l * 0.30, G, 20, 0, 0, Math.PI / 2); K.cyl('trim', 0.014, 0.014, 0.05, s * 0.76, 1.325, m - l * 0.36, D, 8); }
    K.box('trim', 0.085, 0.04, 0.70, s * 0.752, 1.300, 0.08, D2, 0.014); K.box('trim', 0.085, 0.04, 0.80, s * 0.752, 1.305, -0.735, D2, 0.014);
    K.box('trim', 0.05, 0.70, 1.0, s * 0.74, 1.02, -1.70, D, 0.02); K.pipe('trim', [[s * 0.60, 1.79, -0.02], [s * 0.585, 1.755, -0.05], [s * 0.585, 1.755, -0.20], [s * 0.60, 1.79, -0.23]], 0.010, 0x77736a, false, 8); // grab handle
    K.push(s * 0.28, 1.775, 0.10, 1.25); pad(K, 'cloth', 0.38, 0.018, 0.14, 0, 0, 0, LINE, 0.03, Math.PI / 2); K.pop(); // sun visor
    K.bar('rubber', [s * 0.735, 1.70, -0.36], [s * 0.60, 1.0, -0.42], 0.004, 0x111111, 4); K.box('cloth', 0.006, 0.76, 0.045, s * 0.735, 1.32, -0.36, 0x101010, 0.002);
  }
  for (const s of [1, -1]) for (const [a, b, w] of [[[0.700, 1.33, 0.47], [0.600, 1.775, 0.065], 0.030], [[0.735, 1.28, -0.355], [0.645, 1.80, -0.345], 0.030], [[0.745, 1.30, -1.17], [0.65, 1.80, -1.165], 0.030]]) { K.bar('cloth', [s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]], w, LINE, 12); } K.box('cloth', 1.14, 0.04, 0.05, 0, 1.790, 0.095, LINE, 0.015, 0.5);
  // roof lining
  K.grid('cloth', [0.10, -0.2, -0.6, -1.0, -1.4, -1.8, -2.10].map((z) => [-0.70, -0.6, -0.45, -0.2, 0, 0.2, 0.45, 0.6, 0.70].map((x) => [x, 1.862 - 0.035 * Math.pow(Math.abs(x) / 0.66, 4) - (z > 0 ? 0.035 : 0) - (z < -2 ? 0.02 : 0), z])), LINE, true); K.box('bulbin', 0.12, 0.012, 0.06, 0, 1.845, -0.12, 0xe8e4d8, 0.004);
  // mirror on the windscreen
  K.bar('trim', [0, 1.80, 0.11], [0, 1.755, 0.075], 0.008, D, 8); pad(K, 'trim', 0.235, 0.03, 0.065, -0.005, 1.735, 0.07, D, 0.02, Math.PI / 2 - 0.05, 0.2); K.push(-0.005, 1.735, 0.07, -0.05, 0.2); K.box('mirror', 0.215, 0.048, 0.002, 0, 0, -0.016, 0xffffff, 0); K.pop();
  // column, stalks
  K.push(W, 1.235, 0.16, -0.42); pad(K, 'trim', 0.085, 0.085, 0.22, 0, 0, 0.06, D2, 0.03); for (const s of [1, -1]) { K.bar('trim', [s * 0.03, 0.01, 0.0], [s * 0.145, 0.03, 0.0], 0.006, D, 8); K.ball('trim', 0.009, s * 0.148, 0.03, 0, D, 1.6, 1, 1, 8); } K.pop();
  top.add(K.build(mat, false));
  // steering wheel
  const R = new Kit(), hold = helmOn(HELM.suv), wheel = hold.userData.spin; R.add('cloth', new THREE.TorusGeometry(0.188, 0.0155, 12, 56), 0x141414); R.add('cloth', new THREE.TorusGeometry(0.188, 0.0172, 10, 10, 0.7).rotateZ(-0.35), LEA2); R.add('cloth', new THREE.TorusGeometry(0.188, 0.0172, 10, 10, 0.7).rotateZ(Math.PI - 0.35), LEA2);
  for (const a of [0, Math.PI, -Math.PI / 2]) { const c = Math.cos(a), s = Math.sin(a); R.bar('metal', [c * 0.05, s * 0.05, 0.028], [c * 0.183, s * 0.183, 0.0], 0.0105, G, 10, 0.009); } pad(R, 'trim', 0.15, 0.045, 0.115, 0, -0.006, 0.026, D2, 0.045, Math.PI / 2); R.cyl('metal', 0.019, 0.019, 0.006, 0, -0.002, 0.0, SIL, 20, Math.PI / 2);
  for (const s of [1, -1]) R.box('trim', 0.02, 0.012, 0.006, s * 0.05, 0.016, 0.002, G, 0.002);
  wheel.add(R.build(mat, false)); top.add(hold);
  const own = [...tex, radio.material, ...D4.own];
  return {
    group: top, own,
    // kmh, revs (0 to 1 of 5000), steer: road-wheel angle; looking forward from the seat
    set(steer, kmh, rpm) { wheel.rotation.z = -steer * 6.5; D4.set(kmh, rpm); },
    night(on) { D4.night(on); radio.material.emissiveIntensity = on ? 1.2 : 0.45; },
  };
}
// the rim at ten to two, seen from the driver's hips
export const GRIPS = (id, hip, k) => { const h = HELM[id]; return h && [1, -1].map((s) => { const v = new THREE.Vector3(s * h.r * Math.cos(0.28), h.r * Math.sin(0.28), -(h.out || 0)).applyAxisAngle(new THREE.Vector3(1, 0, 0), h.a); return [(h.c[0] + v.x - hip[0]) / k, (h.c[1] + v.y - hip[1]) / k, (h.c[2] + v.z - hip[2]) / k]; }); };
