import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Trees and grass built in code. Leaves are alpha-tested cards that use a
// leaf-cluster texture painted on a canvas, with normals bent outward from
// the canopy centre so the crown shades like a soft volume.

function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Atlas: top-left 32x32 = solid bark, rest = leaf clusters.
export function leafTexture() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const r = rng(7);
  g.clearRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const x = 40 + r() * (S - 80), y = 40 + r() * (S - 80);
    if (x < 70 && y < 70) continue;
    const dx = x - S / 2, dy = y - S / 2;
    if (Math.hypot(dx, dy) > S * 0.47 * (0.8 + r() * 0.25)) continue;
    const len = 14 + r() * 16, wid = len * (0.38 + r() * 0.15);
    const hue = 82 + r() * 38, sat = 38 + r() * 25, lit = 20 + r() * 22;
    g.save();
    g.translate(x, y);
    g.rotate(r() * Math.PI * 2);
    g.fillStyle = `hsl(${hue},${sat}%,${lit}%)`;
    g.beginPath();
    g.ellipse(0, 0, len / 2, wid / 2, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = `hsla(${hue},${sat}%,${lit + 14}%,0.6)`;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke();
    g.restore();
  }
  // twigs
  g.strokeStyle = 'rgba(60,40,25,0.9)';
  for (let i = 0; i < 14; i++) {
    g.lineWidth = 2 + r() * 2;
    g.beginPath();
    g.moveTo(S / 2, S / 2);
    const a = r() * Math.PI * 2;
    g.lineTo(S / 2 + Math.cos(a) * S * 0.38, S / 2 + Math.sin(a) * S * 0.38);
    g.stroke();
  }
  g.fillStyle = '#4a3828';
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function grassTexture() {
  const W = 256, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const r = rng(11);
  for (let i = 0; i < 160; i++) {
    const x = 8 + r() * (W - 16);
    const h = H * (0.45 + r() * 0.55);
    const bend = (r() - 0.5) * 40;
    const w = 3 + r() * 4;
    const hue = 70 + r() * 40, lit = 22 + r() * 22;
    const grad = g.createLinearGradient(0, H, 0, H - h);
    grad.addColorStop(0, `hsl(${hue},40%,${lit * 0.5}%)`);
    grad.addColorStop(1, `hsl(${hue + 8},45%,${lit + 10}%)`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - w / 2, H);
    g.quadraticCurveTo(x + bend * 0.3, H - h * 0.6, x + bend, H - h);
    g.quadraticCurveTo(x + bend * 0.3 + w * 0.3, H - h * 0.6, x + w / 2, H);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function colorize(geo, rgb) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set(typeof rgb === 'function' ? rgb(i, geo) : rgb, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function barkUV(geo) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.03, 0.97);
  return geo;
}

// kind 0: round street tree (plane/linden), 1: tall park tree, 2: bush
export function treeGeometry(kind, seed) {
  const r = rng(seed);
  const parts = [];
  const H = kind === 2 ? 0.4 : kind === 1 ? 4.2 + r() : 2.8 + r() * 0.6;
  const crownR = kind === 2 ? 1.1 : kind === 1 ? 3.4 : 2.6;
  const crownY = kind === 2 ? 0.9 : H + crownR * 0.75;
  if (kind !== 2) {
    const trunk = new THREE.CylinderGeometry(0.11, 0.2, H + crownR * 0.6, 7, 3);
    trunk.translate(0, (H + crownR * 0.6) / 2, 0);
    // slight lean / bend
    const p = trunk.attributes.position;
    const lean = (r() - 0.5) * 0.3;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + lean * (p.getY(i) / H) ** 2);
    parts.push(colorize(barkUV(trunk), [1, 1, 1]));
    // main branches
    for (let b = 0; b < 4; b++) {
      const len = crownR * (0.7 + r() * 0.4);
      const br = new THREE.CylinderGeometry(0.04, 0.09, len, 5);
      br.translate(0, len / 2, 0);
      br.rotateZ(0.6 + r() * 0.4);
      br.rotateY(b * 1.6 + r());
      br.translate(lean * 0.5, H * (0.85 + r() * 0.25), 0);
      parts.push(colorize(barkUV(br), [1, 1, 1]));
    }
  }
  // leaf cards scattered through an ellipsoid crown
  const cards = kind === 2 ? 14 : kind === 1 ? 46 : 36;
  const center = new THREE.Vector3(0, crownY, 0);
  for (let i = 0; i < cards; i++) {
    const u = r() * 2 - 1, th = r() * Math.PI * 2;
    const rad = Math.cbrt(0.25 + r() * 0.75);
    const dir = new THREE.Vector3(Math.sqrt(1 - u * u) * Math.cos(th), u * 0.8, Math.sqrt(1 - u * u) * Math.sin(th));
    const pos = center.clone().addScaledVector(dir, crownR * rad * 0.85);
    const size = crownR * (0.75 + r() * 0.45);
    const q = new THREE.PlaneGeometry(size, size);
    q.rotateX(r() * Math.PI);
    q.rotateY(r() * Math.PI);
    q.rotateZ(r() * Math.PI);
    q.translate(pos.x, pos.y, pos.z);
    // map UVs into the leaf part of the atlas (avoid the bark corner)
    const uv = q.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.1 + uv.getX(k) * 0.85, 0.05 + uv.getY(k) * 0.85);
    // bent normals: outward from the crown centre
    const p = q.attributes.position, n = q.attributes.normal;
    const tmp = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      tmp.set(p.getX(k), p.getY(k), p.getZ(k)).sub(center).normalize();
      n.setXYZ(k, tmp.x, tmp.y, tmp.z);
    }
    // darker inside / underneath (cheap ambient occlusion)
    const ao = 0.55 + 0.45 * rad * (0.6 + 0.4 * (dir.y * 0.5 + 0.5));
    parts.push(colorize(q, [ao, ao, ao]));
  }
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

export function grassGeometry() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const q = new THREE.PlaneGeometry(1.1, 0.55);
    q.translate(0, 0.27, 0);
    q.rotateY((i / 3) * Math.PI);
    const n = q.attributes.normal;
    for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
    parts.push(colorize(q, (k, geo) => {
      const y = geo.attributes.position.getY(k);
      const v = 0.55 + y * 0.8;
      return [v, v, v];
    }));
  }
  return mergeGeometries(parts);
}
