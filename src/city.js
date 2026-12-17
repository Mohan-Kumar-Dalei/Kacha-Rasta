import * as THREE from 'three';
import { CITY } from './config.js';
import * as S from './shaders.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { leafTexture, grassTexture, treeGeometry, grassGeometry } from './nature.js';

// Procedural night city ("Neon Bay"). Everything is instanced and grouped
// into chunks: buildings always draw (frustum-culled per chunk), small props
// only draw when their chunk is near the camera (cheap LOD).

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// concrete, limestone, sandstone, brick, dark stone, painted render
const PALETTE = ['#8d8a84', '#a29d92', '#b3a48a', '#7c5143', '#6c4436', '#5d5f64', '#b9b6ae', '#6f7883', '#8a7a68', '#4f5258'];
const NEON = ['#ff2f9a', '#21e6ff', '#b14bff', '#ffb020', '#5dff7a', '#ff4b2b'];
const CAR = ['#c7c9d1', '#1c1f2a', '#8a1d2a', '#e0b13a', '#2d5d8a', '#3b3d42', '#f2f2f2'];

// Side profiles (z = along the car, y = up), extruded across the width.
const CAR_TYPES = [
  { // sedan / taxi
    len: 4.4, width: 1.78, lightH: 0.72, taxi: true,
    body: [[-2.2, 0.32], [-2.2, 0.82], [-1.95, 0.96], [-1.35, 1.0], [-0.75, 1.42], [0.45, 1.42], [1.15, 1.02], [2.0, 0.9], [2.2, 0.7], [2.2, 0.32]],
    glass: [[-1.45, 1.0], [-0.78, 1.4], [0.5, 1.4], [1.3, 1.0]],
  },
  { // SUV
    len: 4.7, width: 1.9, lightH: 0.88, taxi: false,
    body: [[-2.35, 0.42], [-2.35, 1.1], [-2.2, 1.78], [0.75, 1.78], [1.45, 1.15], [2.25, 1.05], [2.35, 0.8], [2.35, 0.42]],
    glass: [[-2.45, 1.15], [-2.3, 1.76], [0.8, 1.76], [1.6, 1.15]],
  },
  { // delivery van
    len: 5.2, width: 1.95, lightH: 0.85, taxi: false,
    body: [[-2.6, 0.4], [-2.6, 2.25], [1.3, 2.25], [2.25, 1.35], [2.6, 1.1], [2.6, 0.4]],
    glass: [[1.35, 1.35], [1.35, 2.2], [2.42, 1.35]],
  },
];

function carGeometry(spec) {
  const parts = [];
  const shape = (pts) => { const s = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y))); s.closePath(); return s; };
  const extrude = (pts, width, bevel) => {
    const g = new THREE.ExtrudeGeometry(shape(pts), { depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 1 });
    g.translate(0, 0, -width / 2);
    g.rotateY(-Math.PI / 2); // shape x → world +z (front), extrusion → world x
    return g;
  };
  const tint = (g, v) => {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(v), 3));
    return g;
  };
  parts.push(tint(extrude(spec.body, spec.width - 0.16, 0.08), 1));
  parts.push(tint(extrude(spec.glass, spec.width + 0.02, 0), 0.05));
  const wz = spec.len / 2 - 0.85;
  for (const z of [-wz, wz]) {
    for (const x of [-1, 1]) {
      const w = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14);
      w.rotateZ(Math.PI / 2);
      w.translate(x * (spec.width / 2 - 0.12), 0.36, z);
      parts.push(tint(w, 0.04));
    }
  }
  if (spec.taxi) {
    const sign = new THREE.BoxGeometry(0.7, 0.22, 0.28);
    sign.translate(0, 1.55, -0.15);
    parts.push(tint(sign, 1.6));
  }
  return mergeGeometries(parts);
}

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cone: new THREE.ConeGeometry(0.5, 1, 7),
  plane: new THREE.PlaneGeometry(1, 1),
  sphere: new THREE.SphereGeometry(0.5, 8, 6),
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

function trs(x, y, z, sx, sy, sz, ry = 0) {
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  _q.setFromEuler(_e.set(0, ry, 0));
  return _m.compose(_p, _q, _s).clone();
}

export class City {
  constructor(scene, physics, shared, quality) {
    this.scene = scene;
    this.physics = physics;
    this.shared = shared;
    this.rand = mulberry32(CITY.seed);
    this.buildings = [];   // every collider box
    this.roofs = [];       // top surface of each building stack
    this.mats = {
      building: S.buildingMaterial(shared),
      prop: S.propMaterial(shared),
      glow: S.glowMaterial(shared, { mode: 'night', intensity: 2.4 }),
      light: S.glowMaterial(shared, { intensity: 2.2 }),
      blink: S.glowMaterial(shared, { mode: 'blink', intensity: 3.0 }),
      neon: S.neonMaterial(shared),
    };
    this.quality = quality;
    const leaf = leafTexture(), grass = grassTexture();
    this.mats.foliage = S.foliageMaterial(shared, { map: leaf, from: 2, to: 10, amp: 0.2 });
    this.mats.grass = S.foliageMaterial(shared, { map: grass, from: 0, to: 0.6, amp: 0.16, roughness: 0.95 });
    const depth = (map) => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
    this.depthMats = { foliage: depth(leaf), grass: depth(grass) };
    if (!GEO.tree0) {
      for (let i = 0; i < 3; i++) GEO['tree' + i] = treeGeometry(0, 11 + i * 7);
      for (let i = 0; i < 2; i++) GEO['ptree' + i] = treeGeometry(1, 101 + i * 13);
      GEO.bush = treeGeometry(2, 333);
      GEO.grass = grassGeometry();
    }
    this.group = new THREE.Group();
    scene.add(this.group);
    this._makeChunks();
    this._generate();
    this._buildChunkMeshes();
    this._makeGround();
    this._makeCars(quality === 'low' ? 70 : quality === 'medium' ? 120 : 180);
    physics.refresh();
  }

  _makeChunks() {
    const n = Math.ceil(CITY.blocks / CITY.chunkBlocks);
    this.chunkN = n;
    this.chunks = [];
    const size = CITY.chunkBlocks * CITY.pitch;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        this.chunks.push({
          center: new THREE.Vector3(-CITY.half + (i + 0.5) * size, 0, -CITY.half + (j + 0.5) * size),
          buildings: [],
          batches: {},
          detail: new THREE.Group(),
        });
      }
    }
  }

  _chunkAt(x, z) {
    const size = CITY.chunkBlocks * CITY.pitch;
    const i = THREE.MathUtils.clamp(Math.floor((x + CITY.half) / size), 0, this.chunkN - 1);
    const j = THREE.MathUtils.clamp(Math.floor((z + CITY.half) / size), 0, this.chunkN - 1);
    return this.chunks[i * this.chunkN + j];
  }

  _addProp(geo, mat, matrix, color) {
    const e = matrix.elements;
    const chunk = this._chunkAt(e[12], e[14]);
    const key = geo + '|' + mat;
    (chunk.batches[key] ||= []).push({ matrix, color: new THREE.Color(color) });
  }

  _addBox(x, y0, z, w, h, d, color) {
    const chunk = this._chunkAt(x, z);
    chunk.buildings.push({ matrix: trs(x, y0 + h / 2, z, w, h, d), color: new THREE.Color(color) });
    this.physics.addBox(x, y0 + h / 2, z, w / 2, h / 2, d / 2);
    const b = { x, z, w, d, y0, h, top: y0 + h };
    this.buildings.push(b);
    return b;
  }

  _buildingColor() {
    _c.set(PALETTE[Math.floor(this.rand() * PALETTE.length)]);
    return _c.clone().multiplyScalar(0.8 + this.rand() * 0.45);
  }

  _generate() {
    const { blocks, lot, pitch, half, street } = CITY;
    const hs = street / 2;
    const mid = blocks / 2;
    this.parkBlock = [mid, mid];
    this.towerBlock = [mid - 1, mid - 1];
    const r = this.rand;

    for (let bi = 0; bi < blocks; bi++) {
      for (let bj = 0; bj < blocks; bj++) {
        const x0 = -half + bi * pitch + hs;
        const z0 = -half + bj * pitch + hs;
        const cx = x0 + lot / 2;
        const cz = z0 + lot / 2;
        if (bi === this.parkBlock[0] && bj === this.parkBlock[1]) {
          this._makePark(x0, z0, lot);
          continue;
        }
        if (bi === this.towerBlock[0] && bj === this.towerBlock[1]) {
          this._makeTower(cx, cz);
          continue;
        }
        const centrality = Math.exp(-Math.hypot(cx, cz) / 230);
        const m = 2.0, gap = 2.0;
        const inner = lot - 2 * m;
        const lots = [];
        const t = r();
        if (t < 0.3) lots.push([x0 + m, z0 + m, inner, inner]);
        else if (t < 0.65) {
          const split = inner * (0.4 + r() * 0.2);
          if (r() < 0.5) {
            lots.push([x0 + m, z0 + m, split - gap / 2, inner]);
            lots.push([x0 + m + split + gap / 2, z0 + m, inner - split - gap / 2, inner]);
          } else {
            lots.push([x0 + m, z0 + m, inner, split - gap / 2]);
            lots.push([x0 + m, z0 + m + split + gap / 2, inner, inner - split - gap / 2]);
          }
        } else {
          const sx = inner * (0.4 + r() * 0.2), sz = inner * (0.4 + r() * 0.2);
          lots.push([x0 + m, z0 + m, sx - gap / 2, sz - gap / 2]);
          lots.push([x0 + m + sx + gap / 2, z0 + m, inner - sx - gap / 2, sz - gap / 2]);
          lots.push([x0 + m, z0 + m + sz + gap / 2, sx - gap / 2, inner - sz - gap / 2]);
          lots.push([x0 + m + sx + gap / 2, z0 + m + sz + gap / 2, inner - sx - gap / 2, inner - sz - gap / 2]);
        }
        for (const [lx, lz, w, d] of lots) {
          let h = 14 + centrality * 150 * (0.45 + r() * 0.8) + r() * 22;
          if (r() < 0.06) h *= 1.6;
          this._makeBuilding(lx + w / 2, lz + d / 2, w, d, Math.min(h, 230));
        }
      }
    }
    this._makeStreetLamps();
  }

  _makeBuilding(x, z, w, d, h) {
    const r = this.rand;
    const color = this._buildingColor();
    let top = this._addBox(x, 0, z, w, h, d, color);
    this._facadeSigns(top);
    if (h > 55 && r() < 0.55) {
      const w2 = w * (0.55 + r() * 0.25), d2 = d * (0.55 + r() * 0.25);
      const ox = (r() - 0.5) * (w - w2), oz = (r() - 0.5) * (d - d2);
      top = this._addBox(x + ox, h, z + oz, w2, h * (0.15 + r() * 0.2), d2, color.clone().multiplyScalar(0.9));
      if (top.top > 120 && r() < 0.5) {
        const w3 = top.w * 0.6, d3 = top.d * 0.6;
        top = this._addBox(top.x, top.top, top.z, w3, 10 + r() * 20, d3, color.clone().multiplyScalar(0.85));
      }
    }
    this.roofs.push(top);
    this._roofProps(top);
  }

  _roofProps(b) {
    const r = this.rand;
    const y = b.top;
    const rx = () => b.x + (r() - 0.5) * (b.w - 5);
    const rz = () => b.z + (r() - 0.5) * (b.d - 5);
    if (b.top > 80 && r() < 0.6) {
      const ah = 8 + r() * 18;
      const ax = rx(), az = rz();
      this._addProp('box', 'prop', trs(ax, y + ah / 2, az, 0.35, ah, 0.35), '#55565e');
      this._addProp('sphere', 'blink', trs(ax, y + ah, az, 0.9, 0.9, 0.9), '#ff2020');
    }
    if (r() < 0.55 && b.w > 10 && b.d > 10) {
      const tx = rx(), tz = rz();
      this._addProp('cyl', 'prop', trs(tx, y + 2.6, tz, 3.2, 3.4, 3.2), '#4a3a32');
      this._addProp('cone', 'prop', trs(tx, y + 4.9, tz, 3.4, 1.2, 3.4), '#3a2e28');
      this._addProp('box', 'prop', trs(tx, y + 0.5, tz, 2.6, 1, 2.6), '#2a2a2e');
    }
    const ac = Math.floor(r() * 4);
    for (let i = 0; i < ac; i++) {
      this._addProp('box', 'prop', trs(rx(), y + 0.7, rz(), 2 + r() * 2, 1.4, 1.6 + r()), '#5a5d66');
    }
    // rooftop billboard
    if (b.top < 90 && r() < 0.16 && b.w > 14) {
      const along = r() < 0.5;
      const bw = Math.min(16, (along ? b.w : b.d) - 4);
      const ry = along ? 0 : Math.PI / 2;
      this._addProp('plane', 'neon', trs(b.x, y + 6.5, b.z, bw, 5.5, 1, ry), NEON[Math.floor(r() * NEON.length)]);
      this._addProp('box', 'prop', trs(b.x, y + 2, b.z, along ? bw * 0.8 : 0.4, 4, along ? 0.4 : bw * 0.8), '#303036');
    }
  }

  _facadeSigns(b) {
    const r = this.rand;
    const faces = [
      [1, 0, b.d], [-1, 0, b.d], [0, 1, b.w], [0, -1, b.w],
    ];
    for (const [nx, nz, faceW] of faces) {
      if (r() > 0.42 || faceW < 8) continue;
      const fx = b.x + nx * (b.w / 2 + 0.25);
      const fz = b.z + nz * (b.d / 2 + 0.25);
      const ry = Math.atan2(nx, nz);
      const color = NEON[Math.floor(r() * NEON.length)];
      const off = (r() - 0.5) * (faceW - 6);
      // the tangent along the face
      const tx = nz, tz = -nx;
      if (r() < 0.5 && b.h > 18) {
        const sh = 6 + r() * 5;
        const y = 7 + r() * Math.min(10, b.h - sh - 8);
        this._addProp('plane', 'neon', trs(fx + tx * off + nx * 0.8, y + sh / 2, fz + tz * off + nz * 0.8, 2.2, sh, 1, ry + Math.PI / 2), color);
      } else {
        const sw = Math.min(faceW - 3, 6 + r() * 6);
        this._addProp('plane', 'neon', trs(fx + tx * off, 5.4, fz + tz * off, sw, 1.5, 1, ry), color);
      }
    }
  }

  _makeTower(cx, cz) {
    const tiers = [[42, 95], [32, 75], [22, 70], [12, 30]];
    let y = 0;
    const col = new THREE.Color('#5d6b7c');
    for (const [s, h] of tiers) {
      this._addBox(cx, y, cz, s, h, s, col);
      y += h;
    }
    const top = this.buildings[this.buildings.length - 1];
    this.roofs.push(top);
    this.towerTop = top;
    this._addProp('box', 'prop', trs(cx, y + 25, cz, 0.8, 50, 0.8), '#6a6b75');
    this._addProp('sphere', 'blink', trs(cx, y + 50, cz, 2, 2, 2), '#ff3030');
    // amber crown rings on every setback
    let yy = 0;
    for (const [s, h] of tiers) {
      yy += h;
      for (const [ox, oz, w, d] of [[0, s / 2, s, 0.5], [0, -s / 2, s, 0.5], [s / 2, 0, 0.5, s], [-s / 2, 0, 0.5, s]]) {
        this._addProp('box', 'light', trs(cx + ox, yy - 0.6, cz + oz, w + 0.6, 0.5, d + 0.6), '#ffa21f');
      }
    }
  }

  _makePark(x0, z0, lot) {
    const r = this.rand;
    this.park = { x0, z0, x1: x0 + lot, z1: z0 + lot, cx: x0 + lot / 2, cz: z0 + lot / 2 };
    const onPath = (x, z, pad) => {
      const dx = Math.abs(x - this.park.cx), dz = Math.abs(z - this.park.cz);
      return Math.min(dx, dz) < pad || Math.abs(Math.hypot(dx, dz) - 14) < pad || Math.hypot(dx, dz) < 6;
    };
    for (let i = 0; i < 46; i++) {
      const x = x0 + 3 + r() * (lot - 6), z = z0 + 3 + r() * (lot - 6);
      if (onPath(x, z, 4)) continue;
      const s = 0.85 + r() * 0.5;
      this._addProp('ptree' + (i % 2), 'foliage', trs(x, 0, z, s, s * (0.9 + r() * 0.25), s, r() * 6.28), this._leafColor());
    }
    for (let i = 0; i < 40; i++) {
      const x = x0 + 2 + r() * (lot - 4), z = z0 + 2 + r() * (lot - 4);
      if (onPath(x, z, 2.5)) continue;
      const s = 0.7 + r() * 0.7;
      this._addProp('bush', 'foliage', trs(x, 0, z, s, s * 0.8, s, r() * 6.28), this._leafColor());
    }
    const nGrass = this.quality === 'low' ? 0 : this.quality === 'medium' ? 1800 : 3600;
    for (let i = 0; i < nGrass; i++) {
      const x = x0 + 1 + r() * (lot - 2), z = z0 + 1 + r() * (lot - 2);
      if (onPath(x, z, 1.8)) continue;
      const s = 0.8 + r() * 0.9;
      _c.setHSL(0.2 + r() * 0.06, 0.25, 0.75 + r() * 0.25);
      this._addProp('grass', 'grass', trs(x, 0, z, s, s * (0.7 + r() * 0.7), s, r() * 6.28), _c.clone());
    }
    this._addProp('cyl', 'prop', trs(this.park.cx, 0.5, this.park.cz, 9, 1, 9), '#8a8880');
    this._addProp('cyl', 'prop', trs(this.park.cx, 1.02, this.park.cz, 8, 0.1, 8), '#1d3a4a');
  }

  _leafColor() {
    const r = this.rand();
    if (r < 0.06) return _c.set('#ffbf80').clone();   // early autumn
    if (r < 0.2) return _c.set('#f0f2c8').clone();
    return _c.setHSL(0.22 + this.rand() * 0.06, 0.3, 0.82 + this.rand() * 0.18).clone();
  }

  _makeStreetLamps() {
    const { blocks, pitch, half, street } = CITY;
    const hs = street / 2;
    for (let line = 0; line <= blocks; line++) {
      const s = -half + line * pitch;
      for (let i = 0; i < blocks; i++) {
        for (const a of [13, 39]) {
          const t = -half + i * pitch + hs + a;
          for (const side of [-1, 1]) {
            const o = s + side * (hs - 1);
            // street along X
            this._addProp('box', 'prop', trs(t, 3.5, o, 0.22, 7, 0.22), '#3c3d44');
            this._addProp('box', 'glow', trs(t, 7, o - side * 0.6, 0.6, 0.18, 1.4), '#ffc27a');
            // street along Z
            this._addProp('box', 'prop', trs(o, 3.5, t, 0.22, 7, 0.22), '#3c3d44');
            this._addProp('box', 'glow', trs(o - side * 0.6, 7, t, 1.4, 0.18, 0.6), '#ffc27a');
          }
        }
        // street trees between the lamps
        const spots = this.quality === 'high' ? [5, 26, 47] : this.quality === 'medium' ? [26] : [];
        for (const a of spots) {
          const t = -half + i * pitch + hs + a;
          for (const side of [-1, 1]) {
            const o = s + side * (hs - 1.6);
            const sc = 0.85 + this.rand() * 0.3;
            const v = 'tree' + Math.floor(this.rand() * 3);
            this._addProp(v, 'foliage', trs(t, 0, o, sc, sc, sc, this.rand() * 6.28), this._leafColor());
            this._addProp(v, 'foliage', trs(o, 0, t, sc, sc, sc, this.rand() * 6.28), this._leafColor());
            this._addProp('box', 'prop', trs(t, 0.04, o, 1.4, 0.08, 1.4), '#2a2420');
            this._addProp('box', 'prop', trs(o, 0.04, t, 1.4, 0.08, 1.4), '#2a2420');
          }
        }
      }
    }
  }

  _buildChunkMeshes() {
    for (const chunk of this.chunks) {
      if (chunk.buildings.length) {
        const mesh = new THREE.InstancedMesh(GEO.box, this.mats.building, chunk.buildings.length);
        chunk.buildings.forEach((b, i) => { mesh.setMatrixAt(i, b.matrix); mesh.setColorAt(i, b.color); });
        mesh.computeBoundingSphere();
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      for (const key in chunk.batches) {
        const [geo, mat] = key.split('|');
        const list = chunk.batches[key];
        const mesh = new THREE.InstancedMesh(GEO[geo], this.mats[mat], list.length);
        list.forEach((p, i) => { mesh.setMatrixAt(i, p.matrix); mesh.setColorAt(i, p.color); });
        mesh.computeBoundingSphere();
        mesh.castShadow = mat === 'prop' || mat === 'foliage';
        mesh.receiveShadow = mat === 'prop' || mat === 'foliage' || mat === 'grass';
        if (this.depthMats[mat]) mesh.customDepthMaterial = this.depthMats[mat];
        chunk.detail.add(mesh);
      }
      this.group.add(chunk.detail);
      chunk.buildings = null;
      chunk.batches = null;
    }
  }

  _makeGround() {
    const { half } = CITY;
    const size = half * 2 + 24;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), S.groundMaterial(this.shared, CITY, [this.park]));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.layers.set(1);
    this.scene.add(ground);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), S.waterMaterial(this.shared));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -2.5;
    water.layers.set(1);
    this.scene.add(water);
    // sea wall
    const wallMat = this.mats.prop;
    const e = half + 12;
    const seawall = new THREE.InstancedMesh(GEO.box, wallMat, 4);
    [[0, e, size, 1], [0, -e, size, 1], [e, 0, 1, size], [-e, 0, 1, size]].forEach(([x, z, w, d], i) => {
      seawall.setMatrixAt(i, trs(x, -1.5, z, w, 3, d));
      seawall.setColorAt(i, new THREE.Color('#34343c'));
    });
    this.scene.add(seawall);
    // physics: ground + invisible boundary walls
    // (tiled: one huge slab loses precision and lets the hero sink into it)
    for (let x = -700; x <= 700; x += 100) for (let z = -700; z <= 700; z += 100) this.physics.addBox(x, -10, z, 50.01, 10, 50.01);
    const b = half + 8;
    this.physics.addBox(b + 1, 300, 0, 1, 300, b + 2);
    this.physics.addBox(-b - 1, 300, 0, 1, 300, b + 2);
    this.physics.addBox(0, 300, b + 1, b + 2, 300, 1);
    this.physics.addBox(0, 300, -b - 1, b + 2, 300, 1);
    this.bound = b;
  }

  _makeCars(count) {
    const { blocks, pitch, half } = CITY;
    const r = this.rand;
    this.cars = [];
    const perType = CAR_TYPES.map(() => 0);
    for (let i = 0; i < count; i++) {
      const axis = r() < 0.5 ? 0 : 1;
      const line = Math.floor(r() * (blocks + 1));
      const lane = r() < 0.5 ? 2.0 : 5.0;
      const dir = r() < 0.5 ? 1 : -1;
      const tr = r();
      const type = tr < 0.55 ? 0 : tr < 0.85 ? 1 : 2;
      this.cars.push({
        axis, dir, type, slot: perType[type]++,
        o: -half + line * pitch + lane * dir,
        t: (r() * 2 - 1) * half,
        speed: 9 + r() * 8,
      });
    }
    const carMat = S.propMaterial(this.shared, { vertexColors: true, roughness: 0.28, metalness: 0.55 });
    this.carMeshes = CAR_TYPES.map((spec, k) => {
      const m = new THREE.InstancedMesh(carGeometry(spec), carMat, Math.max(1, perType[k]));
      m.count = perType[k];
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
      return m;
    });
    const mkLights = (mat) => {
      const m = new THREE.InstancedMesh(GEO.box, mat, count * 2);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    this.carHead = mkLights(this.mats.light);
    this.carTail = mkLights(this.mats.light);
    for (const c of this.cars) {
      const spec = CAR_TYPES[c.type];
      const col = spec.taxi && r() < 0.6 ? '#f2b705' : CAR[Math.floor(r() * CAR.length)];
      this.carMeshes[c.type].setColorAt(c.slot, _c.set(col));
    }
    for (let i = 0; i < count * 2; i++) {
      this.carHead.setColorAt(i, _c.set('#fff2c8'));
      this.carTail.setColorAt(i, _c.set('#ff1a1a'));
    }
  }

  _writeCar(arr, i, x, y, z, sx, sy, sz, cs, sn) {
    const o = i * 16;
    arr[o] = cs * sx; arr[o + 1] = 0; arr[o + 2] = -sn * sx; arr[o + 3] = 0;
    arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = sn * sz; arr[o + 9] = 0; arr[o + 10] = cs * sz; arr[o + 11] = 0;
    arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
  }

  update(dt, camPos, propDist) {
    // prop LOD
    for (const c of this.chunks) {
      const dx = c.center.x - camPos.x, dz = c.center.z - camPos.z;
      c.detail.visible = dx * dx + dz * dz < propDist * propDist;
    }
    // traffic
    const half = CITY.half;
    const H = this.carHead.instanceMatrix.array;
    const T = this.carTail.instanceMatrix.array;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      const spec = CAR_TYPES[c.type];
      c.t += c.dir * c.speed * dt;
      if (c.t > half) c.t -= 2 * half;
      if (c.t < -half) c.t += 2 * half;
      // forward (fx, fz) and right (rx, rz) in world; local +Z points forward
      const fx = c.axis === 0 ? c.dir : 0;
      const fz = c.axis === 0 ? 0 : c.dir;
      const rx = fz, rz = -fx;
      const x = c.axis === 0 ? c.t : c.o;
      const z = c.axis === 0 ? c.o : c.t;
      const sn = fx, cs = fz;
      this._writeCar(this.carMeshes[c.type].instanceMatrix.array, c.slot, x, 0, z, 1, 1, 1, cs, sn);
      const hl = spec.len / 2 + 0.02, w = spec.width * 0.34;
      for (const k of [0, 1]) {
        const sx = k ? w : -w;
        this._writeCar(H, i * 2 + k, x + fx * hl + rx * sx, spec.lightH, z + fz * hl + rz * sx, 0.42, 0.16, 0.06, cs, sn);
        this._writeCar(T, i * 2 + k, x - fx * hl + rx * sx, spec.lightH + 0.08, z - fz * hl + rz * sx, 0.38, 0.14, 0.06, cs, sn);
      }
    }
    for (const m of this.carMeshes) m.instanceMatrix.needsUpdate = true;
    this.carHead.instanceMatrix.needsUpdate = true;
    this.carTail.instanceMatrix.needsUpdate = true;
  }

  spawnPoint() {
    let best = null, bestD = Infinity;
    for (const b of this.roofs) {
      if (b === this.towerTop || b.top < 45 || b.top > 95 || b.w < 10 || b.d < 10) continue;
      const d = Math.hypot(b.x, b.z);
      if (d < bestD) { bestD = d; best = b; }
    }
    best ||= this.roofs[0];
    return new THREE.Vector3(best.x, best.top + 1.5, best.z);
  }
}
