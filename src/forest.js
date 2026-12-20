import * as THREE from 'three';
import { HALF, N } from './worldgen.js';
import { RUT } from './terrain.js';
import { rng, smooth } from './noise.js';
import { rockShape } from './solids.js';
import { Kit, canvasTex } from './kit.js';
import { AVE, CITIES, CW, CD } from './city.js';

// Trees, bushes, grass and stones. Near trees are real models, far ones a
// picture of the same model; grass is one draw call that wraps round the camera.

const uTime = { value: 0 }, CS = 32, cellsOf = (A, step, pick) => { const M = new Map(); for (let i = 0; i < A.length; i += step) { if (pick && !pick(i)) continue; const k = (((A[i] + HALF) / CS) | 0) * 256 + (((A[i + 2] + HALF) / CS) | 0); let c = M.get(k); if (!c) M.set(k, (c = [])); c.push(i); } return M; };
const about = (M, x, z, R, fn) => { const a = Math.max(0, ((x - R + HALF) / CS) | 0), b = ((x + R + HALF) / CS) | 0, c = Math.max(0, ((z - R + HALF) / CS) | 0), d = ((z + R + HALF) / CS) | 0; for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const L = M.get(i * 256 + j); if (L) for (const n of L) fn(n); } };
// Leaves lose coverage in small mip levels and trees look bald from afar; this
// sharpens the cut-out as the texture shrinks.
const ALPHA = 'diffuseColor.a=(diffuseColor.a-.42)/max(fwidth(diffuseColor.a),.0001)+.5; if(diffuseColor.a<.5) discard; diffuseColor.a=1.;';
const sway = (v, k) => v.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { vec3 ip=instanceMatrix[3].xyz; float a=uT*1.2+ip.x*.13+ip.z*.17; float h=max(position.y-1.,0.)*${k.toFixed(4)};
    transformed.x+=(sin(a)+.4*sin(a*2.7+position.x*2.))*h; transformed.z+=(cos(a*.8)+.3*sin(a*3.1+position.z*2.))*h; }
  #endif`);
// light leaves by the crown's shape on both faces, and let the sun glow through
const LEAF_N = '#include <normal_fragment_begin>\nnormal=normalize(vNormal);';
const GLOW = `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS>0
  reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*pow(max(dot(normalize(-vViewPosition),-directionalLights[0].direction),0.),3.)*.16;
  #endif`;
const NOISE = `float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;

function leafTex(kind) {
  return canvasTex(256, 256, (g) => {
    const r = rng(kind * 9 + 4);
    if (kind === 1) { // pine spray: stems with needles both sides
      for (let k = 0; k < 11; k++) {
        const a0 = (k / 10 - 0.5) * 2.3, L = 236 * (1 - Math.abs(a0) * 0.3);
        g.save(); g.translate(128, 250); g.rotate(a0 * 0.78); g.strokeStyle = '#3a2b1c'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke(); g.lineWidth = 2.5;
        for (let i = 8; i < L; i += 3.4) for (const s of [-1, 1]) {
          const l = (25 + r() * 10) * (1 - (i / L) * 0.55); g.strokeStyle = `hsl(${88 + r() * 30},${17 + r() * 14}%,${17 + r() * 17 + (i / L) * 9}%)`;
          g.beginPath(); g.moveTo(0, -i); g.lineTo(s * l, -i - l * 0.75); g.stroke();
        }
        g.restore();
      }
    } else { // sprays of broad leaves on twigs, ragged at the edge with sky showing through
      const hue = kind === 2 ? 88 : 76, leafy = (x, y, a, s, l) => {
        g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `hsl(${hue + r() * 26},${24 + r() * 17}%,${l}%)`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(s * 0.5, -s * 0.55, s * 1.4, -s * 0.4, s * 2, 0); g.bezierCurveTo(s * 1.4, s * 0.4, s * 0.5, s * 0.55, 0, 0); g.fill();
        g.strokeStyle = `hsla(${hue},34%,${l + 13}%,.55)`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 1.9, 0); g.stroke(); g.restore();
      };
      for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 19; k++) {
        const a0 = (k / 19) * 6.28 + r() * 0.5, L = (62 + r() * 58) * (pass ? 0.82 : 1); let x = 128, y = 128, a = a0; g.strokeStyle = '#4b3a26'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y);
        const P = []; for (let i = 0; i < L; i += 5) { a += (r() - 0.5) * 0.3; x += Math.cos(a) * 5; y += Math.sin(a) * 5; g.lineTo(x, y); P.push([x, y, a, i / L]); } g.stroke();
        for (const [px, py, pa, u] of P) for (const s of [-1, 1]) if (r() < 0.9) leafy(px, py, pa + s * (0.5 + r() * 0.7), (kind === 2 ? 7 : 5.4) + r() * 3.4, 13 + pass * 8 + r() * 13 + u * 8);
      }
    }
    // bleed colour outwards so mips don't pull in black
    const im = g.getImageData(0, 0, 256, 256), d = im.data; let R = 0, G = 0, B = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 30) { d[i] = R / n; d[i + 1] = G / n; d[i + 2] = B / n; d[i + 3] = 2; }
    g.putImageData(im, 0, 0);
  });
}

function cards(list) { // [centre, axisX, axisY, normal origin, shade]
  const p = [], n = [], u = [], c = [], U = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const [o, X, Y, no, sh] of list) {
    const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => o.map((v, i) => v + X[i] * a + Y[i] * b));
    for (const k of [0, 1, 2, 0, 2, 3]) { const v = P[k].map((t, i) => t - no[i]), l = Math.hypot(...v) || 1; p.push(...P[k]); n.push(v[0] / l, v[1] / l, v[2] / l); u.push(...U[k]); c.push(sh, sh, sh); }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a, s] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2], ['color', c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  return g;
}

function treeGeo(kind) {
  const r = rng(kind * 31 + 12), K = new Kit(), L = [];
  if (kind === 1) {
    K.cyl('b', 0.22, 0.03, 9.6, 0, 4.8, 0, 0x4d3a2a, 7);
    for (let k = 0; k < 17; k++) {
      const y = 1.4 + k * 0.5, R = 2.4 * (1 - k / 18.5) ** 1.15 + 0.12, m = k > 13 ? 4 : 6;
      for (let i = 0; i < m; i++) {
        const a = (i / m) * 6.28 + k * 1.13 + r() * 0.5, c = Math.cos(a), s = Math.sin(a), dr = -0.42 - r() * 0.3 + k * 0.012, h = R * 0.54;
        L.push([[c * h, y + dr * h * 0.9 + 0.15, s * h], [-s * R * 0.5, 0, c * R * 0.5], [c * h, dr * h, s * h], [0, y - 1.3, 0], 0.55 + (k / 17) * 0.45]);
      }
    }
    for (const X of [[0.2, 0, 0], [0, 0, 0.2]]) L.push([[0, 9.65, 0], X, [0, 0.6, 0], [0, 8, 0], 1]);
  } else if (kind === 2) { // tall forest tree: straight pale trunk, crown high up, some vines
    K.pipe('b', [[0, -0.4, 0], [0.06, 3, 0.04], [-0.05, 6, 0.06], [0.1, 9.2, 0]], 0.17, 0x8a7a64, false, 7, 7); K.cyl('b', 0.4, 0.17, 1.1, 0, 0.2, 0, 0x7d6d58, 7);
    const heads = [[[0.1, 10.4, 0], 1.3], [[0, 9.2, 0.2], 1.35]];
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + r() * 0.5, y = 5.2 + i * 0.52, R = (1.1 + r() * 0.7) * (1.15 - Math.abs(i - 4) * 0.08), e = [Math.cos(a) * R, y + 0.5, Math.sin(a) * R]; K.bar('b', [0.02, y - 0.5, 0.03], e, 0.06, 0x75654f, 5, 0.025); heads.push([e, 1.0 + r() * 0.3]); }
    for (const [e, R] of heads) for (let i = 0; i < 6; i++) {
      const a = r() * 6.28, t = r() * 1.8 - 0.7, q = Math.sqrt(Math.max(0.1, 1 - Math.min(1, t * t))), o = [e[0] + Math.cos(a) * q * R * 0.55, e[1] + t * 0.5 * R, e[2] + Math.sin(a) * q * R * 0.55], b = r() * 6.28, S = 0.85 + r() * 0.35, tl = (r() - 0.5) * 1.3;
      L.push([o, [Math.cos(b) * S, (r() - 0.5) * 0.6 * S, Math.sin(b) * S], [-Math.sin(b) * S * tl, S * 0.85, Math.cos(b) * S * tl], [0, 7.2, 0], 0.42 + 0.6 * smooth(4.6, 10.6, o[1]) * (0.7 + 0.3 * Math.min(1, Math.hypot(o[0], o[2]) / 1.7))]);
    }
  } else {
    K.pipe('b', [[0, -0.3, 0], [0.08, 1.2, 0.03], [0.02, 2.3, -0.05], [0.25, 3.3, 0.1]], 0.17, 0x5a4a38, false, 7, 6); K.cyl('b', 0.32, 0.17, 0.7, 0, 0.1, 0, 0x5a4a38, 7);
    const heads = [[[0.1, 6.7, 0], 1.35], [[-0.2, 5.4, 0.2], 1.5], [[0.4, 4.6, -0.3], 1.4]];
    for (let i = 0; i < 8; i++) { const a = i * 2.4 + r() * 0.6, R = 1.35 + r() * 0.95, e = [Math.cos(a) * R, 3.1 + r() * 2.7, Math.sin(a) * R]; K.bar('b', [0.1, 1.9 + r() * 1.2, 0], e, 0.085, 0x5a4a38, 5, 0.03); heads.push([e, 0.95 + r() * 0.5]); }
    for (const [e, R] of heads) for (let i = 0; i < 7; i++) {
      const a = r() * 6.28, t = r() * 2 - 0.9, q = Math.sqrt(Math.max(0.1, 1 - Math.min(1, t * t))), o = [e[0] + Math.cos(a) * q * R * 0.6, e[1] + t * 0.6 * R, e[2] + Math.sin(a) * q * R * 0.6], b = r() * 6.28, S = 0.85 + r() * 0.45, tl = (r() - 0.5) * 1.4;
      L.push([o, [Math.cos(b) * S, (r() - 0.5) * S * 0.8, Math.sin(b) * S], [-Math.sin(b) * S * tl, S * 0.85, Math.cos(b) * S * tl], [0, 3.8, 0], 0.4 + 0.62 * smooth(2.2, 7.2, o[1]) * (0.7 + 0.3 * Math.min(1, Math.hypot(o[0], o[2]) / 2))]);
    }
  }
  return { bark: K.geo('b'), leaf: cards(L) };
}

export class Forest {
  constructor(scene, ground, terrain, renderer, q) {
    this.q = q; this.T = ground.trees; this.B = ground.bushes; this.last = new THREE.Vector3(1e6, 0, 0); this.blocks = []; this.seen = q.low ? 800 : 1500; this.near = []; this.D = q.trees;
    const bark = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const kind of [0, 1, 2]) {
      const tex = leafTex(kind), g = treeGeo(kind);
      const leaf = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5 });
      leaf.onBeforeCompile = (s) => { s.uniforms.uT = uTime; s.vertexShader = sway(s.vertexShader, 0.018); s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', ALPHA).replace('#include <normal_fragment_begin>', LEAF_N).replace('#include <lights_fragment_end>', GLOW); };
      const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.45, side: THREE.DoubleSide });
      dep.onBeforeCompile = (s) => { s.uniforms.uT = uTime; s.vertexShader = sway(s.vertexShader, 0.018); };
      const a = new THREE.InstancedMesh(g.bark, bark, q.treeCap), b = new THREE.InstancedMesh(g.leaf, leaf, q.treeCap); b.customDepthMaterial = dep;
      b.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(q.treeCap * 3).fill(1), 3); for (const m of [a, b]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); }
      const ids = []; for (let i = 0; i < this.T.length; i += 6) if (this.T[i + 5] === kind) ids.push(i); ids.sort((a, b) => ((a * 7919) % 1009) - ((b * 7919) % 1009));
      this.near.push({ a, b, cells: cellsOf(this.T, 6, (i) => this.T[i + 5] === kind) }); this.impostor(scene, kind, ids, g, tex, renderer);
    }
    this.bushCells = cellsOf(this.B, 5); const r = rng(3), L = [];
    for (let i = 0; i < 9; i++) { const a = r() * 6.28, b = r() * 6.28, R = 0.35 * r(); L.push([[Math.cos(a) * R, 0.42 + r() * 0.2, Math.sin(a) * R], [Math.cos(b) * 0.62, 0.1, Math.sin(b) * 0.62], [0, 0.55, 0], [0, -0.4, 0], 0.8 + r() * 0.2]); }
    const bm = new THREE.MeshLambertMaterial({ map: leafTex(0), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, color: 0xd8d6a8 });
    bm.onBeforeCompile = (s) => { s.uniforms.uT = uTime; s.vertexShader = sway(s.vertexShader, 0.03); s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', ALPHA).replace('#include <normal_fragment_begin>', LEAF_N); };
    this.bushCap = q.bush; this.bushR = q.low ? 48 : 90; this.bush = new THREE.InstancedMesh(cards(L), bm, this.bushCap); this.bush.frustumCulled = false; this.bush.receiveShadow = true; this.bush.count = 0; scene.add(this.bush);
    this.makeGrass(scene, terrain, q);
    this.makeRocks(scene, ground);
  }

  // far trees: one picture of the real model on a card that turns to the camera
  impostor(scene, kind, ids, g, tex, renderer) {
    const W = kind === 1 ? 5.6 : 6.4, H = [8.6, 10.6, 12][kind], T = this.T, D = this.D, rt = new THREE.WebGLRenderTarget(256, 448, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, 0.1, 40); cam.position.z = 20;
    const vs = 'attribute vec3 color; varying vec2 u; varying vec3 c; varying vec3 n; void main(){ u=uv; c=color; n=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
    const fs = (t) => `uniform sampler2D m; varying vec2 u; varying vec3 c; varying vec3 n; void main(){ vec4 t=${t}; if(t.a<.45) discard; gl_FragColor=vec4(sqrt(t.rgb*c*(.62+.38*n.y)),1.); }`;
    sc.add(new THREE.Mesh(g.bark, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs('vec4(1.)') })), new THREE.Mesh(g.leaf, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { m: { value: tex } }, vertexShader: vs, fragmentShader: fs('texture2D(m,u)') })));
    const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color(...(kind === 1 ? [0.32, 0.42, 0.22] : [0.44, 0.54, 0.24])), 0); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(old);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-W / 2, 0, 0, W / 2, 0, 0, W / 2, H, 0, -W / 2, H, 0], 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.MeshLambertMaterial({ map: rt.texture, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 t; varying float vT,vK;')
        .replace('#include <beginnormal_vertex>', 'vec2 toC=normalize(cameraPosition.xz-t.xz); vec3 objectNormal=normalize(vec3(toC.x*.55+position.x*.16*toC.y,.75,toC.y*.55-position.x*.16*toC.x));')
        .replace('#include <begin_vertex>', `float dc=distance(cameraPosition.xz,t.xz); vK=mix(.4,.16,smoothstep(120.,520.,dc)); vT=.66+.62*fract(t.x*.37+t.z*.71); vec3 transformed=t.xyz+vec3(toC.y*position.x,position.y,-toC.x*position.x)*t.w*step(${(D - 3).toFixed(1)},dc);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT,vK;').replace('#include <map_fragment>', 'vec4 tx=texture2D(map,vMapUv); if(tx.a<vK) discard; diffuseColor=vec4(tx.rgb*tx.rgb*mix(vec3(1.,1.02,.8),vec3(1.2,1.,.72),fract(vT*7.3))*vT*mix(.6,1.15,vMapUv.y),1.);').replace('#include <normal_fragment_begin>', LEAF_N);
    };
    // one mesh per block of the map, so what is behind you or lost in the haze costs nothing
    const BK = new Map(); for (const i of ids) { const k = (((T[i] + HALF) / 256) | 0) * 64 + (((T[i + 2] + HALF) / 256) | 0); let b = BK.get(k); if (!b) BK.set(k, (b = [])); b.push(i); }
    for (const [k, L] of BK) {
      const g2 = new THREE.InstancedBufferGeometry(), t = new Float32Array(L.length * 4), x = (((k / 64) | 0) + 0.5) * 256 - HALF, z = ((k % 64) + 0.5) * 256 - HALF; let lo = 1e9, hi = -1e9; g2.index = geo.index; for (const a of ['position', 'normal', 'uv']) g2.setAttribute(a, geo.attributes[a]);
      L.forEach((i, n) => { t.set([T[i], T[i + 1], T[i + 2], T[i + 3]], n * 4); lo = Math.min(lo, T[i + 1]); hi = Math.max(hi, T[i + 1] + 22); }); g2.setAttribute('t', new THREE.InstancedBufferAttribute(t, 4)); g2.instanceCount = this.q.low ? L.length >> 1 : L.length; g2.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, (lo + hi) / 2, z), Math.hypot(184, (hi - lo) / 2));
      const mesh = new THREE.Mesh(g2, m); mesh.matrixAutoUpdate = false; scene.add(mesh); this.blocks.push({ mesh, x, z });
    }
  }

  // Meadow and jungle floor. Single blades in clumps, each a tapered strip that
  // turns to the eye, dark olive at the root and bright at the tip, leaning
  // with slow gusts. Every layer is one draw call whose clumps wrap round a
  // window placed ahead of the camera; far layers use fewer, wider blades.
  makeGrass(scene, terrain, q) {
    this.gu = { uC: { value: new THREE.Vector2() }, uE: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector2(0, 1) } }; this.grass = [];
    const city = `(${CITIES.map((c) => `step(abs(w.x-${c.x.toFixed(1)}),${CW.toFixed(1)})*step(abs(w.y-${c.z.toFixed(1)}),${CD.toFixed(1)})`.replace('--', '+')).map((e) => e.replaceAll('--', '+')).join('+')}+step(abs(w.x-${CITIES[AVE.c].x.toFixed(1)}),${AVE.w.toFixed(1)})*step(abs(w.y-(${(CITIES[AVE.c].z + CD + AVE.l / 2).toFixed(1)})),${(AVE.l / 2).toFixed(1)}))`;
    for (const [count, R, seg, wide, from = 0, broad] of q.grass) {
      const g = new THREE.InstancedBufferGeometry(), p = [], a = [], ix = [], r = rng(8 + seg + (broad ? 40 : 0)), n = broad ? 7 : seg > 2 ? 5 : 4; let v = 0;
      for (let b = 0; b < n; b++) {
        const t = r() * 6.28, d = broad ? 0.04 : (0.06 + r() * 0.2) * (seg > 2 ? 1 : 2.4), x = Math.cos(t) * d, z = Math.sin(t) * d, s = r(), ang = (b / n) * 6.28 + r() * 0.6;
        for (let i = 0; i < seg; i++) for (const e of [-1, 1]) { p.push(x, i / seg, z); a.push(e, s, ang); }
        p.push(x, 1, z); a.push(0, s, ang);
        for (let i = 0; i < seg - 1; i++) ix.push(v + i * 2, v + i * 2 + 1, v + i * 2 + 2, v + i * 2 + 1, v + i * 2 + 3, v + i * 2 + 2);
        ix.push(v + seg * 2 - 2, v + seg * 2 - 1, v + seg * 2); v += seg * 2 + 1;
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('b', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length), 3)); g.setIndex(ix);
      const o = new Float32Array(count * 3); for (let i = 0; i < count; i++) o.set([r() * R * 2, r() * R * 2, r()], i * 3);
      g.setAttribute('o', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = count;
      const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.customProgramCacheKey = () => ['grass', R, seg, wide, from, broad].join(); // each layer has its own shader
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.gu, { uT: uTime, tH: { value: terrain.heightTex }, tS: terrain.uni.tS, tR: terrain.uni.tR, uRc: terrain.uni.uRc });
        const shape = broad ? `float L=(.75+.7*r2)*k, u=v*(1.25-.1*r1); vec2 dir=vec2(cos(yaw),sin(yaw)); float out1=L*(.95*u-.12*u*u), up=L*(1.25*u-1.05*u*u*(.75+.35*r3)); float fl=sin(uT*1.4+w.x*.5+r1*6.)*.05*v*v;
            vec2 sd=vec2(-dir.y,dir.x)*b.x*L*.085*sin(3.1416*min(1.,v*.82+.16)); q=vec3(dir.x*out1+sd.x+fl,up,dir.y*out1+sd.y+fl);`
          : `float gust=.55+.45*sin(uT*.45-w.x*.25-w.y*.12), sway=sin(uT*2.07+r1*6.28+w.x*.3+sin(w.y))*.09, swz=sin(uT*.94+r2*6.28+w.y*.1+cos(w.x)*1.3)*.09, ef=1.-cos(1.5708*v);
            float lean=(r2-.5)*.75+gust*(.22+.2*sin(uT*1.3+w.x*.8+r3*3.)), len=${from > 40 ? '.95' : '.62'}*(.7+.6*r1)*k; vec2 bend=vec2(lean*.62+sway*1.6,(r3-.5)*.8+swz*1.8)*len*ef;
            vec2 tc=normalize(uE.xz-w), sd=vec2(tc.y,-tc.x)*b.x*mix(.0125,.0028,v)*${wide.toFixed(2)}*(.75+.5*r2)*(1.+d*.022); q=vec3(bend.x+sd.x,len*v*(1.-.28*abs(lean)*v),bend.y+sd.y);`;
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 o,b; uniform vec2 uC,uF; uniform vec3 uE; uniform float uT; uniform sampler2D tH,tS,tR; uniform vec2 uRc; varying vec3 gc; varying float gv;\n${NOISE}`)
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
          .replace('#include <begin_vertex>', `const float R=${R.toFixed(1)}; vec2 w=uC+mod(o.xy-uC+R,2.*R)-R; vec3 transformed=vec3(0.,-999.,0.); gc=vec3(0.); gv=0.; float d=distance(w,uE.xz);
            if(dot(w-uE.xz,uF)>-1.5&&d<${(R * 1.3).toFixed(1)}){
              float a=o.z*6.28, ca=cos(a), sa=sin(a); w+=mat2(ca,sa,-sa,ca)*position.xz; vec2 u=(w+${HALF.toFixed(1)}+.5)/${N.toFixed(1)};
              vec4 sp=textureLod(tS,u,0.); float gr=1.-sp.r-sp.g-sp.b-sp.a, y=textureLod(tH,u,0.).r, r1=fract(o.z*91.7+b.y*7.3), r2=fract(o.z*37.1+b.y*17.9), r3=fract(o.z*131.3+b.y*3.7), v=position.y, n1=vn(w*.045), n2=vn(w*.21+9.), yaw=b.z+a;
              float k=smoothstep(.28,1.,gr+r1*.22-.08)*smoothstep(0.,${(R * 0.22).toFixed(1)},mix(${(R * 0.55).toFixed(1)},${(R * 1.3).toFixed(1)},fract(o.z*57.31))-d)*step(.7,y)*mix(1.,.34,${city});
              ${from ? `k*=smoothstep(0.,${(from * 0.3).toFixed(1)},d-mix(${(from * 0.45).toFixed(1)},${(from * 1.1).toFixed(1)},fract(o.z*23.7)));` : 'k*=smoothstep(.5,1.6,distance(vec3(w.x,y+.4,w.y),uE));'}
              k*=${broad ? `step(.42,n2+r1*.25)*step(.75,gr)*(.7+.6*n1)*(1.-${city})` : '(.62+.75*n2+.5*smoothstep(.5,.9,n1))'};
              float fl0=0.; if(max(abs(w.x-uRc.x),abs(w.y-uRc.y))<48.){ vec4 ru=textureLod(tR,w/${RUT.toFixed(1)},0.); fl0=max(ru.r,ru.g); } k*=1.-.82*fl0;
              if(k>.07){ vec3 q; ${shape} transformed=vec3(w.x,y-.03,w.y)+q;
                objectNormal=normalize(vec3(q.x*.5,1.,q.z*.5)); gv=v;
                float band=sin(dot(w,vec2(.21,.1))-uT*1.1+n2*4.)*.5+.5;
                ${broad ? 'gc=mix(vec3(.012,.05,.006),vec3(.10,.26,.03),v*.75+.25*abs(b.x)*0.+.2*r2)*(.75+.5*r3);'
                  : 'gc=mix(vec3(.028,.062,.006),mix(vec3(.25,.44,.045),vec3(.42,.43,.09),smoothstep(.55,.95,n1)*.75+r3*.2),v*(.55+.45*v))*(.78+.34*band*v+(r3-.5)*.3);'}
              } }`);
        s.vertexShader = s.vertexShader.replace('#include <defaultnormal_vertex>', '').replace('#include <normal_vertex>', '').replace('#include <project_vertex>', 'vec3 transformedNormal=normalMatrix*objectNormal; vNormal=normalize(transformedNormal);\n#include <project_vertex>');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 gc; varying float gv;').replace('#include <color_fragment>', 'diffuseColor.rgb=gc;').replace('#include <normal_fragment_begin>', LEAF_N).replace('#include <lights_fragment_end>', GLOW.replace('*.16;', '*.55*gv;'));
      };
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.R = R; scene.add(mesh); this.grass.push(mesh);
    }
    // each layer's window sits ahead of the eye by half its own reach
    for (const m of this.grass) m.onBeforeRender = () => { const u = this.gu; u.uC.value.set(u.uE.value.x + u.uF.value.x * m.userData.R * 0.5, u.uE.value.z + u.uF.value.y * m.userData.R * 0.5); m.material.uniformsNeedUpdate = true; };
  }
  thin() { let t = 0; for (const m of this.grass) { const g = m.geometry; if (g.instanceCount > 2500) { g.instanceCount = (g.instanceCount * 0.65) | 0; t = 1; } } return t; }

  makeRocks(scene, ground) {
    const K = ground.rocks, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), r = rng(2), col = new THREE.Color();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.6 });
    mat.onBeforeCompile = (s) => { // stone grain in world space, moss on the top faces
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=(instanceMatrix*vec4(position,1.)).xyz; vNw=normalize(mat3(instanceMatrix)*normal);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; varying vec3 vNw; float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float n3(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float ra=n3(vP*1.7),rb=n3(vP*6.),rc=n3(vP*23.); diffuseColor.rgb*=.5+.45*ra+.3*rb+.25*rc; diffuseColor.rgb*=1.-.35*smoothstep(.62,.5,abs(n3(vP*vec3(2.,5.,2.))-.5)*2.+.45);
          float ms=smoothstep(.55,.9,vNw.y+rb*.35-.1); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.17,.07)*(.6+rb*.8),ms*smoothstep(.4,.65,ra)*.75);`)
        .replace('#include <normal_fragment_maps>', '{ vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition); float q=rb*.05+rc*.022; vec3 r1=cross(py,normal), r2=cross(normal,px); float det=dot(px,r1); normal=normalize(abs(det)*normal-sign(det)*(dFdx(q)*r1+dFdy(q)*r2)); }');
    };
    // close stones have every facet, those further off a sixteenth of them
    const R0 = this.q.low ? 26 : this.q.parts > 600 ? 60 : 40; this.rocks = []; for (let v = 0; v < 3; v++) {
      const geo = (d) => { const { P, F } = rockShape(v, d), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setIndex(F.flat()); g.computeVertexNormals(); return g; }, mesh = (g, n) => { const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = m.receiveShadow = true; m.setColorAt(0, col); scene.add(m); return m; };
      const bl = {}, far = geo(this.q.low ? 1 : 2), near = mesh(geo(3), 260); near.frustumCulled = false; near.count = 0;
      for (let i = 0; i < K.length; i += 8) if (K[i + 7] === v) (bl[(((K[i] + HALF) / 384) | 0) + ',' + (((K[i + 2] + HALF) / 384) | 0)] ||= []).push(i); // map blocks, so off-screen stones are skipped
      const blocks = Object.values(bl).map((L) => { const m = mesh(far, L.length), S = L.map((i, n) => { M.compose(new THREE.Vector3(K[i], K[i + 1], K[i + 2]), Q.setFromAxisAngle(up, K[i + 6]), new THREE.Vector3(K[i + 3], K[i + 4], K[i + 5])); m.setMatrixAt(n, M); m.setColorAt(n, col.setHSL(0.08 + r() * 0.04, 0.06 + r() * 0.08, 0.3 + r() * 0.14)); return { x: K[i], z: K[i + 2], r: R0 + 14 * Math.max(K[i + 3], K[i + 4], K[i + 5]), m: M.clone(), c: col.clone() }; }); m.computeBoundingSphere(); const b = m.boundingSphere; return { m, S, x: b.center.x, z: b.center.z, r: b.radius + Math.max(...S.map((q) => q.r)), split: false }; });
      this.rocks.push({ near, blocks });
    }
  }
  splitRocks(cam) {
    for (const { near, blocks } of this.rocks) {
      let n = 0; for (const b of blocks) {
        const close = Math.hypot(b.x - cam.x, b.z - cam.z) < b.r; if (!close && !b.split) continue; b.split = close; let c = 0;
        for (const s of b.S) if (n < 260 && (s.x - cam.x) ** 2 + (s.z - cam.z) ** 2 < s.r * s.r) { near.setMatrixAt(n, s.m); near.setColorAt(n++, s.c); } else { b.m.setMatrixAt(c, s.m); b.m.setColorAt(c++, s.c); } b.m.count = c; b.m.instanceMatrix.needsUpdate = b.m.instanceColor.needsUpdate = true;
      } near.count = n; near.instanceMatrix.needsUpdate = near.instanceColor.needsUpdate = true;
    }
  }

  update(cam, t, dir) {
    uTime.value = t; this.gu.uE.value.copy(cam); if (dir) { const l = Math.hypot(dir.x, dir.z) || 1; this.gu.uF.value.set(dir.x / l, dir.z / l); }
    if (Math.hypot(cam.x - this.last.x, cam.z - this.last.z) < 2.5) return;
    this.last.copy(cam); this.splitRocks(cam);
    const M = new THREE.Matrix4(), T = this.T, D2 = this.D ** 2;
    const set = (A, i) => { const s = A[i + 3], a = A[i + 4], c = Math.cos(a) * s, n = Math.sin(a) * s; return M.set(c, 0, n, A[i], 0, s, 0, A[i + 1], -n, 0, c, A[i + 2], 0, 0, 0, 1); };
    for (const n of this.near) {
      let c = 0;
      about(n.cells, cam.x, cam.z, this.D, (i) => { const dx = T[i] - cam.x, dz = T[i + 2] - cam.z; if (dx * dx + dz * dz > D2 || c >= this.q.treeCap) return; set(T, i); n.a.setMatrixAt(c, M); n.b.setMatrixAt(c, M); const h = (((T[i] * 0.37 + T[i + 2] * 0.71) % 1) + 1) % 1, v = 0.66 + 0.62 * h, w = (v * 7.3) % 1; n.b.instanceColor.setXYZ(c, v * (1 + 0.2 * w), v * (1.02 - 0.02 * w), v * (0.8 - 0.08 * w)); c++; });
      n.a.count = n.b.count = c; n.a.instanceMatrix.needsUpdate = n.b.instanceMatrix.needsUpdate = n.b.instanceColor.needsUpdate = true;
    }
    let c = 0; const B = this.B;
    about(this.bushCells, cam.x, cam.z, this.bushR, (i) => { const dx = B[i] - cam.x, dz = B[i + 2] - cam.z; if (c >= this.bushCap || dx * dx + dz * dz > this.bushR ** 2) return; this.bush.setMatrixAt(c++, set(B, i)); });
    for (const b of this.blocks) b.mesh.visible = Math.hypot(b.x - cam.x, b.z - cam.z) < this.seen;
    this.bush.count = c; this.bush.instanceMatrix.needsUpdate = true;
  }
}
