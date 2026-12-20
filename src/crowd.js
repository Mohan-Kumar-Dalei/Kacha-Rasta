import * as THREE from 'three';
import { Person, dressed, clip } from './people.js';

// A street full of people for the price of a few draw calls. Every person's
// captured motions are written once into a picture of bone positions; the graphics
// card then poses each passer-by from it. Three levels of detail share one body.
const FPS = 15, CLIPS = ['stroll', 'walk', 'run', 'sprint', 'idle', 'talk', 'phone', 'fold', 'dead'];
// flat on the back, arms and one knee fallen outwards
const DEAD = { lSh: 0.1, lShZ: 1.0, lEl: -0.5, rSh: -0.2, rShZ: -1.35, rEl: -0.25, lHip: -0.35, lHipZ: 0.3, lKn: 0.8, rHip: 0.02, rHipZ: -0.14, rKn: 0.1, lAn: 0.6, rAn: 0.6, neckY: 0.6, neckX: 0.1 };
const GET = `uniform sampler2D uB; attribute vec4 jI, jW, aAn; varying float vTi, vUp;
  mat4 bAt(float r,float j){ int x=int(j+.5)*3, y=int(r+.5); vec4 a=texelFetch(uB,ivec2(x,y),0), b=texelFetch(uB,ivec2(x+1,y),0), c=texelFetch(uB,ivec2(x+2,y),0); return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.); }
  mat4 pAt(float r){ return bAt(r,jI.x)*jW.x+bAt(r,jI.y)*jW.y+bAt(r,jI.z)*jW.z+(jW.w>.02?bAt(r,jI.w)*jW.w:mat4(0.)); }
  mat4 pose(){ mat4 m=pAt(aAn.x)*(1.-aAn.z)+(aAn.z>.004?pAt(aAn.y)*aAn.z:mat4(0.)); return m/max(m[3][3],.001); }`;

export class Crowd {
  static async load(scene, q, base = '/people/who/') {
    const ix = await (await fetch(base + 'index.json')).json(), C = new Crowd(scene, q);
    await Promise.all(Object.keys(ix.who).map(async (id) => { const w = dressed(id); if (w && ix.who[id].lod) C.add(id, w, ix.who[id].lod, new Uint16Array(await (await fetch(`${base}${id}.lod`)).arrayBuffer())); })); return C;
  }
  constructor(scene, q) { this.scene = scene; this.q = q; this.sets = {}; this.max = q.low ? 24 : 60; this.near = q.low ? 6 : q.parts > 600 ? 14 : 10; this.mid = q.low ? 22 : 45; }
  add(id, w, lod, list) {
    const at = {}; let rows = 0; for (const c of CLIPS) { const n = c === 'dead' ? 2 : Math.max(2, Math.round(clip(c).dur * FPS)); at[c] = [rows, n]; rows += n; }
    const P = new Person({ who: id }); P.grip = 0.35; const mesh = P.mesh, B = mesh.skeleton.bones, inv = mesh.skeleton.boneInverses, nb = B.length, D = new Float32Array(rows * nb * 12), m = new THREE.Matrix4(), still = { idle: 1, phone: 1, talk: 1, fold: 1 };
    for (const c of CLIPS) {
      const [r0, n] = at[c], dead = c === 'dead', dur = dead ? 1 : clip(c).dur; P.name = dead ? 'idle' : c; P.fade = 1; P.rate = 0;
      for (let i = 0; i < n; i++) { P.t = (i / n) * dur; if (dead) P.hold(1, DEAD, 90); else P.update(0, still[c] ? { thigh_l: [0, 0, -0.1], thigh_r: [0, 0, 0.1], foot_l: [0, 0, 0.1], foot_r: [0, 0, -0.1] } : null); P.group.updateMatrixWorld(true); for (let b = 0; b < nb; b++) { const e = m.multiplyMatrices(B[b].matrixWorld, inv[b]).elements, o = ((r0 + i) * nb + b) * 12; for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) D[o + r * 4 + k] = e[k * 4 + r]; } }
    }
    const tex = new THREE.DataTexture(D, nb * 3, rows, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; const g0 = mesh.geometry, U = { value: tex };
    const mats = w.mats.map((s) => {
      const c = s.clone(); c.onBeforeCompile = (S) => {
        S.uniforms.uB = U; S.vertexShader = S.vertexShader.replace('#include <common>', '#include <common>\n' + GET).replace('#include <beginnormal_vertex>', 'mat4 PM=pose(); vTi=aAn.w; vUp=position.y; vec3 objectNormal=mat3(PM)*normal;').replace('#include <begin_vertex>', 'vec3 transformed=(PM*vec4(position,1.)).xyz;');
        if (s.name === 'body') S.fragmentShader = S.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTi, vUp;').replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 q=diffuseColor.rgb; float l=dot(q,vec3(.3,.59,.11)), skin=smoothstep(1.25,1.6,q.r/(q.b+.004))*smoothstep(.015,.05,q.r)*(1.-smoothstep(.68,.86,abs(q.r-q.g)/(q.r+.01))), k=fract(vTi*37.); vec3 c=k<.34?q:k<.55?q.bgr:k<.75?q.grb:mix(vec3(l),q,.3); c=mix(mix(vec3(l),q,.6+k*.4),c,step(.95,vUp)); diffuseColor.rgb=mix(c*(.62+.6*fract(vTi*11.)),q,skin); }');
      }; c.customProgramCacheKey = () => 'crowd' + (s.name === 'body'); return c;
    });
    const depth = new THREE.MeshDepthMaterial(); depth.onBeforeCompile = (S) => { S.uniforms.uB = U; S.vertexShader = S.vertexShader.replace('#include <common>', '#include <common>\n' + GET).replace('#include <begin_vertex>', 'vTi=0.; vec3 transformed=(pose()*vec4(position,1.)).xyz;'); }; depth.customProgramCacheKey = () => 'crowdDepth';
    const names = w.mats.map((s) => s.name), lods = [null, ...lod].map((L) => {
      const g = new THREE.BufferGeometry(), an = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, g0.attributes[k]); g.setAttribute('jI', g0.attributes.skinIndex); g.setAttribute('jW', g0.attributes.skinWeight); g.setAttribute('aAn', an);
      if (!L) { g.setIndex(g0.index); for (const a of g0.groups) if (names[a.materialIndex] !== 'opacity') g.addGroup(a.start, a.count, a.materialIndex); } else { g.setIndex(new THREE.BufferAttribute(list, 1)); for (const [from, n, name] of L) g.addGroup(from, n, names.indexOf(name)); }
      const im = new THREE.InstancedMesh(g, mats, this.max); im.frustumCulled = false; im.count = 0; im.visible = false; im.castShadow = !this.q.low || !L; im.receiveShadow = true; im.customDepthMaterial = depth; this.scene.add(im); return { im, an, n: 0 };
    }); P.dispose(); this.sets[id] = { at, lods };
  }
  begin() { for (const k in this.sets) for (const L of this.sets[k].lods) L.n = 0; }
  // who, place, heading, motion, seconds into it, distance from the eye, brightness; `o` remembers the last pose so one motion runs into the next
  // tip: how far over backwards they have fallen, 0 to 1
  put(id, x, y, z, yaw, c, t, d, tint, o, dt, s = 1, tip = 0) {
    const S = this.sets[id]; if (!S || d < 0.9) return; const L = S.lods[d < this.near ? 0 : d < this.mid ? 1 : 2]; if (L.n >= this.max) return;
    const [r0, n] = S.at[c], f = (((t * FPS) % n) + n) % n, i = Math.min(n - 1, Math.floor(f)); let a = r0 + i, b = r0 + ((i + 1) % n), k = f - i;
    if (o.c !== c) { o.from = o.row ?? a; o.mix = o.c ? 0 : 1; o.c = c; } if (o.mix < 1) { o.mix = Math.min(1, o.mix + dt * 4); if (o.mix < 1) { b = a; k = o.mix * o.mix * (3 - 2 * o.mix); a = o.from; } } if (o.mix >= 1) o.row = r0 + i;
    const e = L.im.instanceMatrix.array, j = L.n * 16, cs = Math.cos(yaw) * s, sn = Math.sin(yaw) * s; e[j] = cs; e[j + 1] = 0; e[j + 2] = -sn; e[j + 3] = 0; const ca = Math.cos(tip * 1.5), sa = -Math.sin(tip * 1.5); e[j + 4] = sn * sa; e[j + 5] = s * ca; e[j + 6] = cs * sa; e[j + 7] = 0; e[j + 8] = sn * ca; e[j + 9] = -sa * s; e[j + 10] = cs * ca; e[j + 11] = 0; e[j + 12] = x; e[j + 13] = y + tip * 0.13; e[j + 14] = z; e[j + 15] = 1; L.an.setXYZW(L.n, a, b, k, tint); L.n++;
  }
  end() { for (const k in this.sets) for (const L of this.sets[k].lods) { L.im.count = L.n; L.im.visible = L.n > 0; if (L.n) { L.im.instanceMatrix.needsUpdate = true; L.an.needsUpdate = true; } } }
}
