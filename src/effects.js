import * as THREE from 'three';
import { canvasTex } from './kit.js';

// Dust, mud clods, water spray and smoke: one pool, one draw call.
const mudC = () => { const k = 0.5 + Math.random() * 0.6; return [0.05 * k, 0.034 * k, 0.022 * k]; };
export class Effects {
  constructor(scene, n) {
    this.n = n; this.i = 0; this.top = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.q = new Float32Array(n * 8); // life, max, size, grow, gravity, drag, alpha, hard
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (k, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.o = at('o', 4); this.c = at('c', 4); this.r = at('r', 2);
    const tex = canvasTex(128, 128, (x) => { // a soft lumpy puff
      for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 4 + (i / 26) * 30, r = 34 - (i / 26) * 14, X = 64 + Math.cos(a) * d, Y = 64 + Math.sin(a) * d, q = x.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 128, 128); }
    }, false);
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: null }, sun: { value: new THREE.Color(1, 1, 1) } }]),
      vertexShader: `attribute vec4 o,c; attribute vec2 r; varying vec4 vC; varying vec2 vU; varying float vH;
        #include <fog_pars_vertex>
        void main(){ vC=c; vC.a*=smoothstep(.6,4.5,-(viewMatrix*vec4(o.xyz,1.)).z); vU=position.xy; vH=r.y; float s=sin(r.x),k=cos(r.x); vec2 q=mat2(k,s,-s,k)*position.xy*o.w; vec4 mvPosition=viewMatrix*vec4(o.xyz,1.); mvPosition.xy+=q; gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D t; uniform vec3 sun; varying vec4 vC; varying vec2 vU; varying float vH;
        #include <fog_pars_fragment>
        void main(){ float a=vH>.5?smoothstep(1.,.8,length(vU)*(1.2+.16*sin(atan(vU.y,vU.x)*3.+vC.r*90.)+.1*sin(atan(vU.y,vU.x)*7.+vC.g*170.))):texture2D(t,vU*.5+.5).a; a*=vC.a; if(a<.01) discard; gl_FragColor=vec4(vC.rgb*sun*(vH>.5?1.:.92+.2*vU.y),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        }` });
    this.m.uniforms.t.value = tex; this.g = g; g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, this.m); mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh);
  }
  light(sky) { this.m.uniforms.sun.value.copy(sky.sun.color).multiplyScalar(0.72 * sky.sun.intensity * 0.36 + 0.3); }
  add(x, y, z, vx, vy, vz, life, size, grow, grav, drag, r, g, b, a, hard = 0) {
    const i = this.i; this.i = (i + 1) % this.n; this.top = Math.max(this.top, i + 1);
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.q.set([life, life, size, grow, grav, drag, a, hard], i * 8); this.c.setXYZW(i, r, g, b, 0); this.r.setXY(i, Math.random() * 6.28, hard);
  }
  update(dt, ground) {
    const { p, v, q, o, c } = this; let live = 0;
    for (let i = 0; i < this.top; i++) {
      const j = i * 8, k = i * 3; if (q[j] <= 0) { o.setW(i, 0); continue; } live++;
      q[j] -= dt; const u = 1 - Math.max(0, q[j]) / q[j + 1], d = Math.exp(-q[j + 5] * dt);
      v[k] = v[k] * d; v[k + 1] = v[k + 1] * d - q[j + 4] * dt; v[k + 2] *= d; p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt;
      if (q[j + 7] && p[k + 1] < ground.height(p[k], p[k + 2])) q[j] = 0;
      o.setXYZW(i, p[k], p[k + 1], p[k + 2], q[j + 2] + q[j + 3] * Math.sqrt(u)); c.setW(i, q[j + 6] * Math.min(1, u * 12) * (q[j + 7] ? 1 : (1 - u) ** 1.4));
    }
    this.g.instanceCount = live ? this.top : 0; if (!live) this.top = this.i = 0;
    o.needsUpdate = c.needsUpdate = this.r.needsUpdate = true;
  }
  // what one wheel throws up this frame. w: { x,y,z contact, surf, mud, slip, speed, fx,fz heading, sink, r, w, water }
  wheel(w, dt) {
    const R = Math.random, spin = Math.abs(w.slip), sp = w.speed, ch = (rate) => R() < rate * dt;
    if (w.y < -0.04) { // in water
      if (sp > 1.2) for (let i = 0; i < 2; i++) if (ch(sp * 9)) { const s = R() < 0.5 ? 1 : -1, k = Math.min(1, sp / 9); this.add(w.x + s * w.fz * 0.2, 0.05, w.z - s * w.fx * 0.2, s * w.fz * (1 + R() * 3) * k + w.fx * sp * 0.35, 1 + R() * 3.4 * k, -s * w.fx * (1 + R() * 3) * k + w.fz * sp * 0.35, 0.5 + R() * 0.4, 0.07 + R() * 0.1, 0.5 * k + 0.1, 7, 0.8, 0.62, 0.64, 0.58, 0.55); }
      return;
    }
    const back = Math.sign(w.slip || 1);
    if (w.mud > 0.35) {
      // clods off the tread, strings of slop to the sides, and a fine brown spray when it is really spinning
      const side = () => (R() < 0.5 ? 1 : -1), k = Math.min(10, spin * 0.85 + sp * 0.35);
      if (spin > 1 || sp > 3) for (let i = 0; i < 4; i++) if (ch(Math.min(70, spin * 15 + sp * 4))) { const s = (R() - 0.5) * 2; this.add(w.x - w.fx * w.r * 0.8 * back + s * w.fz * w.w * 0.5, w.y + 0.1, w.z - w.fz * w.r * 0.8 * back - s * w.fx * w.w * 0.5, -w.fx * k * back * (0.25 + R() * 0.55) + s * w.fz * 1.3, 1.2 + R() * k * 0.7, -w.fz * k * back * (0.25 + R() * 0.55) - s * w.fx * 1.3, 1.6, 0.012 + R() ** 4 * 0.1, 0, 9.8, 0.12, ...mudC(), 1, 1); }
      if (sp > 2 && ch(sp * 7)) { const s = side(); this.add(w.x + s * w.fz * w.w * 0.6, w.y + 0.05, w.z - s * w.fx * w.w * 0.6, s * w.fz * (1 + R() * sp * 0.3) + w.fx * sp * 0.4, 0.7 + R() * sp * 0.22, -s * w.fx * (1 + R() * sp * 0.3) + w.fz * sp * 0.4, 1.2, 0.015 + R() ** 2 * 0.05, 0, 9.8, 0.1, ...mudC(), 1, 1); }
      if (k > 3 && ch(k * 4)) this.add(w.x - w.fx * 0.3 * back, w.y + 0.25, w.z - w.fz * 0.3 * back, -w.fx * back * k * 0.3 + (R() - 0.5) * 2, 1 + R() * k * 0.3, -w.fz * back * k * 0.3 + (R() - 0.5) * 2, 0.5 + R() * 0.4, 0.12 + R() * 0.15, 0.7, 5, 1.2, 0.09, 0.062, 0.04, 0.4);
      return;
    }
    const dusty = [1, 0, 0.25, 1.15, 0.3][w.surf]; if (!dusty) return;
    const amt = Math.max(0, sp - 2.5) * 1.5 + Math.max(0, spin - 0.8) * 5;
    if (ch(Math.min(34, amt * dusty))) { const c = w.surf === 3 ? [0.62, 0.48, 0.31] : w.surf === 2 ? [0.42, 0.39, 0.34] : [0.45, 0.33, 0.21], k = Math.min(1, amt / 22); this.add(w.x - w.fx * 0.3, w.y + 0.12, w.z - w.fz * 0.3, (R() - 0.5) * 1.6 + w.fx * sp * 0.14 - w.fx * Math.min(6, spin) * 0.35 * back, 0.5 + R() * 0.9, (R() - 0.5) * 1.6 + w.fz * sp * 0.14 - w.fz * Math.min(6, spin) * 0.35 * back, 1.3 + R() * 1.7, 0.3 + R() * 0.2, 1.4 + 2.4 * k, -0.12, 1.1, ...c, (0.08 + 0.17 * k) * Math.min(1, dusty + 0.2)); }
    if (spin > 2 && ch(spin * 4)) this.add(w.x - w.fx * w.r * 0.8 * back, w.y + 0.1, w.z - w.fz * w.r * 0.8 * back, -w.fx * back * spin * 0.45 * R() + (R() - 0.5), 1 + R() * 2.4, -w.fz * back * spin * 0.45 * R() + (R() - 0.5), 1, 0.012 + R() * 0.03, 0, 9.8, 0.1, ...mudC().map((x) => x * 1.7), 1, 1);
  }
  smoke(x, y, z, vx, vy, vz, dark) { const c = dark ? 0.06 : 0.35; this.add(x, y, z, vx + (Math.random() - 0.5) * 0.4, vy, vz + (Math.random() - 0.5) * 0.4, 1.1 + Math.random() * 0.8, 0.09, 0.95, -0.6, 1.2, c, c, c * 1.05, dark ? 0.4 : 0.12); }
  splash(x, z, k) { for (let i = 0; i < 26 * k; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 4 * k; this.add(x + Math.cos(a) * 0.8, 0.05, z + Math.sin(a) * 0.8, Math.cos(a) * s, 2 + Math.random() * 4 * k, Math.sin(a) * s, 0.9, 0.1 + Math.random() * 0.12, 0.6, 8, 0.6, 0.66, 0.68, 0.62, 0.6); } }
}
