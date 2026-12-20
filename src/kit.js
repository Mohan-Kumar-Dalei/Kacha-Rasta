import * as THREE from 'three';

// A small modelling kit: parts are added to named slots (one material each) and
// merged into one mesh per slot. Every vertex carries a colour.
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

export class Kit {
  constructor() { this.s = {}; this.stack = [new THREE.Matrix4()]; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    this.stack.push(this.top.clone().multiply(_m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(s, s, s))));
    return this;
  }
  pop() { this.stack.pop(); return this; }
  get top() { return this.stack[this.stack.length - 1]; }
  add(slot, g, color = 0xffffff, uv = false) {
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(this.top);
    const S = (this.s[slot] ||= { p: [], n: [], c: [], u: [] }), p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv?.array;
    _c.set(color);
    for (let i = 0; i < p.length; i++) { S.p.push(p[i]); S.n.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) { S.c.push(_c.r, _c.g, _c.b); S.u.push(uv && u ? u[i * 2] : 0, uv && u ? u[i * 2 + 1] : 0); }
    return this;
  }
  // box with bevelled edges (b = bevel size)
  box(slot, w, h, d, x = 0, y = 0, z = 0, color, b = 0.012, rx = 0, ry = 0, rz = 0) {
    this.push(x, y, z, rx, ry, rz);
    this.add(slot, b ? bevelBox(w, h, d, Math.min(b, w / 2.2, h / 2.2, d / 2.2)) : new THREE.BoxGeometry(w, h, d), color);
    return this.pop();
  }
  cyl(slot, r0, r1, h, x, y, z, color, seg = 12, rx = 0, ry = 0, rz = 0, open = false) {
    this.push(x, y, z, rx, ry, rz); this.add(slot, new THREE.CylinderGeometry(r1, r0, h, seg, 1, open), color); return this.pop();
  }
  // round bar between two points
  bar(slot, a, b, r, color, seg = 8, r1 = r) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), g = new THREE.CylinderGeometry(r1, r, l, seg, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l)));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(slot, g, color);
  }
  pipe(slot, pts, r, color, closed = false, seg = 8, n = pts.length * 5) {
    return this.add(slot, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.3), n, r, seg, closed), color);
  }
  ball(slot, r, x, y, z, color, sx = 1, sy = 1, sz = 1, seg = 14) {
    const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)); g.scale(sx, sy, sz); g.computeVertexNormals(); g.translate(x, y, z);
    return this.add(slot, g, color);
  }
  // rows of points -> one smooth surface; flip turns it inside out
  grid(slot, rows, color, flip = false, uv = false, skip) {
    const R = rows.length, C = rows[0].length, p = new Float32Array(R * C * 3), t = new Float32Array(R * C * 2), ix = [];
    rows.forEach((r, j) => r.forEach((q, i) => { p.set(q, (j * C + i) * 3); t.set([i / (C - 1), j / (R - 1)], (j * C + i) * 2); }));
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) {
      if (skip?.(j, i)) continue; const a = j * C + i, b = a + 1, c = a + C, d = c + 1;
      if (flip) ix.push(a, c, b, b, c, d); else ix.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals();
    return this.add(slot, g, color, uv);
  }
  quad(slot, w, h, x, y, z, color, rx = 0, ry = 0, rz = 0) { this.push(x, y, z, rx, ry, rz); this.add(slot, new THREE.PlaneGeometry(w, h), color, true); return this.pop(); }
  geo(slot) {
    const S = this.s[slot], g = new THREE.BufferGeometry();
    for (const [n, k, s] of [['position', 'p', 3], ['normal', 'n', 3], ['color', 'c', 3], ['uv', 'u', 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(S[k], s));
    return g;
  }
  build(mats, shadow = true) {
    const G = new THREE.Group();
    for (const k in this.s) { const m = new THREE.Mesh(this.geo(k), mats[k]); m.castShadow = shadow && !mats[k].transparent; m.receiveShadow = true; m.name = k; G.add(m); }
    return G;
  }
}

function bevelBox(w, h, d, b) {
  const X = w / 2, Y = h / 2, Z = d / 2, P = [], N = [], x = X - b, y = Y - b, z = Z - b;
  const tri = (A, B, C, na, nb, nc) => {
    // wind it so the face looks the way its normals do
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const s = (u[1] * v[2] - u[2] * v[1]) * (na[0] + nb[0] + nc[0]) + (u[2] * v[0] - u[0] * v[2]) * (na[1] + nb[1] + nc[1]) + (u[0] * v[1] - u[1] * v[0]) * (na[2] + nb[2] + nc[2]);
    if (s > 0) { P.push(...A, ...B, ...C); N.push(...na, ...nb, ...nc); } else { P.push(...A, ...C, ...B); N.push(...na, ...nc, ...nb); }
  };
  const quad = (a, b2, c, e, n1, n2, n3, n4) => { tri(a, b2, c, n1, n2, n3); tri(a, c, e, n1, n3, n4); };
  for (const s of [-1, 1]) {
    const nx = [s, 0, 0], ny = [0, s, 0], nz = [0, 0, s];
    quad([s * X, -y, -z], [s * X, y, -z], [s * X, y, z], [s * X, -y, z], nx, nx, nx, nx);
    quad([-x, s * Y, -z], [x, s * Y, -z], [x, s * Y, z], [-x, s * Y, z], ny, ny, ny, ny);
    quad([-x, -y, s * Z], [x, -y, s * Z], [x, y, s * Z], [-x, y, s * Z], nz, nz, nz, nz);
    for (const t of [-1, 1]) {
      const ty = [0, t, 0], tz = [0, 0, t];
      quad([s * X, t * y, -z], [s * X, t * y, z], [s * x, t * Y, z], [s * x, t * Y, -z], nx, nx, ty, ty);
      quad([s * X, -y, t * z], [s * X, y, t * z], [s * x, y, t * Z], [s * x, -y, t * Z], nx, nx, tz, tz);
      quad([-x, s * Y, t * z], [x, s * Y, t * z], [x, s * y, t * Z], [-x, s * y, t * Z], ny, ny, tz, tz);
      for (const u of [-1, 1]) tri([s * X, t * y, u * z], [s * x, t * Y, u * z], [s * x, t * y, u * Z], nx, ty, [0, 0, u]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return g;
}

export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
