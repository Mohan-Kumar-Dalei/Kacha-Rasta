import * as THREE from 'three';
import { HALF, N } from './worldgen.js';
import { CITIES, CW, CD } from './city.js';
import { rng } from './noise.js';

// What moves in the air: mist among the trees, birds, and rays of sun.

// Is this point of the air in the sun? Asked of the same shadow map the ground uses.
const LIT = `uniform highp sampler2DShadow tS; uniform mat4 mS; float lit(vec3 p){ vec4 s=mS*vec4(p,1.); vec2 e=abs(s.xy-.5); if(max(e.x,e.y)>.495||s.z>1.) return 1.; return texture(tS,vec3(s.xy,s.z-.0008)); }`;

// Beams: sheets of air across the view, bright only where the sun gets through the leaves.
export class Beams {
  constructor(scene, n) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('k', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => (i + 0.5) / n), 1)); g.instanceCount = n;
    this.u = { tS: { value: null }, mS: { value: new THREE.Matrix4() }, uS: { value: new THREE.Vector3() }, uK: { value: new THREE.Color() }, uT: { value: 0 }, uV: { value: new THREE.Vector2() } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, uniforms: this.u, defines: { NS: n },
      vertexShader: `attribute float k; uniform vec2 uV; varying vec3 w; varying float z; void main(){ z=2.5+58.*pow(k,1.35); vec4 q=vec4(position.xy*uV*z,-z,1.); w=(inverse(viewMatrix)*q).xyz; gl_Position=projectionMatrix*q; }`,
      fragmentShader: `${LIT} uniform vec3 uS,uK; uniform float uT; varying vec3 w; varying float z; float h(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); } float n(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){ vec3 r=w-cameraPosition, v=normalize(r); float s=dot(v,uS), ph=.1+.9*pow(max(s*.5+.5,0.),5.); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5; vec3 p=w+r/z*j*58./float(NS)*1.2; float l=lit(p); if(l<.02) discard;
        float a=l*ph*(.55+.9*n(p*.22+vec3(uT*.12,-uT*.03,uT*.07)))*smoothstep(62.,40.,z)*smoothstep(1.5,7.,z)/float(NS); gl_FragColor=vec4(uK*a,1.); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false; scene.add(this.mesh);
  }
  update(t, cam, sky) {
    const s = sky.sun.shadow, u = this.u, k = Math.min(1, (0.3 + 0.75 * sky.low + 0.35 * sky.morn)) * (1 - sky.night); this.mesh.visible = k > 0.02 && !!s.map?.depthTexture?.compareFunction; if (!this.mesh.visible) return;
    u.tS.value = s.map.depthTexture; u.mS.value = s.matrix; u.uS.value.copy(sky.dir); u.uT.value = t; const h = Math.tan((cam.fov * Math.PI) / 360); u.uV.value.set(h * cam.aspect * 1.02, h * 1.02); sky.sun.color.getRGB(u.uK.value, THREE.SRGBColorSpace); const m = Math.max(u.uK.value.r, u.uK.value.g, u.uK.value.b, 0.01); u.uK.value.multiplyScalar((1.5 * k) / m);
  }
}

const city = CITIES.map((c) => `step(abs(w.x-(${c.x.toFixed(1)})),${(CW + 20).toFixed(1)})*step(abs(w.y-(${c.z.toFixed(1)})),${(CD + 20).toFixed(1)})`).join('+');
const W1 = new THREE.Color(1, 1, 1);
export class Mist {
  constructor(scene, terrain, n) {
    const g = new THREE.InstancedBufferGeometry(), r = rng(91), o = new Float32Array(n * 4); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (let i = 0; i < n * 4; i++) o[i] = r(); g.setAttribute('o', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = n;
    this.u = { uT: { value: 0 }, uC: { value: new THREE.Vector2() }, tH: { value: terrain.heightTex }, uA: { value: 0 }, uM: { value: 0 }, uK: { value: new THREE.Color() }, uW: { value: new THREE.Color() }, uS: { value: new THREE.Vector3(0, 1, 0) }, tS: { value: null }, mS: { value: new THREE.Matrix4() } }; this.m0 = null;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: `attribute vec4 o; uniform float uT,uA,uM; uniform vec2 uC; uniform sampler2D tH; varying vec2 vU; varying float vA,vS,vG; varying vec3 vW;
      void main(){ const float R=130.; float life=fract(uT*.035*(.6+o.w)+o.z); vec2 w=uC+mod(o.xy*2.*R+vec2(uT*.5,uT*.2)-uC+R,2.*R)-R; float y=textureLod(tH,(w+${HALF.toFixed(1)}+.5)/${N.toFixed(1)},0.).r, d=distance(w,cameraPosition.xz), rise=step(.72-.3*uM,o.w);
        float s=mix(11.+o.z*9.,3.2+life*5.,rise); vec3 p=vec3(w.x,max(y,0.)+mix(s*.22,life*(8.+7.*o.x)+.6,rise),w.y); p.xz+=rise*vec2(sin(uT*.21+o.x*40.),cos(uT*.17+o.y*40.))*life*2.2; vA=uA*(1.+rise*uM*.5)*smoothstep(R,R*.6,d)*smoothstep(3.,mix(22.,13.,rise),d)*sin(life*3.1416)*step(-.6,y)*(1.-min(1.,${city})); vU=position.xy; vS=o.z*31.; vec4 q=viewMatrix*vec4(p,1.); vec2 e=position.xy*vec2(s*mix(1.7,.75,rise),s*mix(.55,.9,rise)); q.xy+=e; vW=(inverse(viewMatrix)*q).xyz; vG=y; gl_Position=vA<.004?vec4(2.,2.,2.,1.):projectionMatrix*q; }`,
      fragmentShader: `${LIT} uniform float uT; uniform vec3 uK,uW,uS; varying vec2 vU; varying float vA,vS,vG; varying vec3 vW; float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ float l=length(vU), k0=n(vU*1.3+vS+vec2(uT*.06,-uT*.1)), k=n(vU*1.9+vS+k0*1.4+vec2(uT*.08,-uT*.12))*.5+n(vU*4.1+vS*2.+k0*1.8-vec2(0.,uT*.2))*.32+n(vU*8.7+vS*3.-vec2(0.,uT*.3))*.18, a=smoothstep(1.,.15,l+(.5-k)*.5)*smoothstep(-1.,-.35,vU.y)*smoothstep(.25,.7,k)*.8*vA*smoothstep(-.1,1.4,vW.y-vG); if(a<.003) discard; vec3 v=normalize(vW-cameraPosition); float g=pow(max(dot(v,uS),0.),4.); gl_FragColor=vec4(mix(uK*.86,uW,lit(vW)*(.22+.6*g)),a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }
  update(t, cam, sky) { const u = this.u; u.uT.value = t; u.uC.value.set(cam.x, cam.z); u.uM.value = sky.morn; u.uA.value = 0.2 + 0.28 * sky.low + 0.1 * sky.night + 0.42 * sky.morn; u.uS.value.copy(sky.dir); sky.sun.color.getRGB(u.uW.value, THREE.SRGBColorSpace).lerp(W1, 0.35).multiplyScalar(1 - 0.85 * sky.night); const sh = sky.sun.shadow, D = sh.map?.depthTexture; u.tS.value = D?.compareFunction ? D : null; u.mS.value = sh.matrix; const f = sky.scene.fog.color; f.getRGB(u.uK.value, THREE.SRGBColorSpace); this.mesh.visible = cam.y < 160; }
}

// Flocks circle over the country around you: white egrets low over the trees, dark
// kites turning slowly high up, parakeets crossing fast. Wings beat in the shader.
export class Birds {
  constructor(scene, ground, n) {
    this.ground = ground; const P = [0, 0, 0.42, -0.07, 0, 0, 0.07, 0, 0, 0, 0, -0.5, -0.07, 0, 0.2, -0.07, 0, -0.16, -0.5, 0, 0.1, -0.5, 0, -0.14, -1, 0, -0.2, 0.07, 0, 0.2, 0.07, 0, -0.16, 0.5, 0, 0.1, 0.5, 0, -0.14, 1, 0, -0.2, -0.12, 0, -0.62, 0.12, 0, -0.62], I = [0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6, 6, 7, 8, 9, 11, 10, 10, 11, 12, 11, 13, 12, 3, 14, 15];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); for (const x of [this.a, this.b]) x.setUsage(THREE.DynamicDrawUsage); this.col = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('a', this.a); g.setAttribute('b', this.b); g.setAttribute('c', this.col); g.instanceCount = n;
    this.u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uL: { value: new THREE.Color(1, 1, 1) } }]);
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, fog: true, uniforms: this.u, vertexShader: `attribute vec4 a,b; attribute vec3 c; varying vec3 vC;
      #include <fog_pars_vertex>
      void main(){ vec3 p=position; float w=abs(p.x), f=sin(b.x)*b.y+.12; p.y+=w*f+max(0.,w-.5)*(sin(b.x-.7)*b.y-f*.2); p.x*=1.-.18*abs(f); p*=b.z; float r=b.w, cr=cos(r), sr=sin(r); p.xy=mat2(cr,sr,-sr,cr)*p.xy; float y=a.w, cy=cos(y), sy=sin(y); p=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy); vC=c*(.75+.35*position.z+.1*w); vec4 mvPosition=viewMatrix*vec4(a.xyz+p,1.); gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`, fragmentShader: `uniform vec3 uL; varying vec3 vC;
      #include <fog_pars_fragment>
      void main(){ gl_FragColor=vec4(vC*uL,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; scene.add(this.mesh); const r = rng(17), KIND = [[0.75, 0xe8e6dc, 11, 1], [0.95, 0x1c1510, 8, 0.25], [0.32, 0x2f8a24, 17, 1.5], [0.42, 0x17181c, 12, 1.2]], T = new THREE.Color(); this.f = []; let i = 0;
    while (i < n) { const k = this.f.length % 4, q = Math.min(n - i, [9, 3, 8, 10][k]), F = { k: KIND[k], i, q, x: 0, z: 0, y: 30, yaw: r() * 6.28, set: 0, turn: 0.2, t: r() * 50 }; T.setHex(KIND[k][1]); for (let j = 0; j < q; j++, i++) this.col.setXYZ(i, T.r, T.g, T.b); this.f.push(F); }
  }
  update(dt, t, cam, sky) {
    this.u.uL.value.copy(sky.sun.color).multiplyScalar(0.25 + sky.sun.intensity * 0.28); for (const F of this.f) {
      const K = F.k, dx = cam.x - F.x, dz = cam.z - F.z, d = Math.hypot(dx, dz); if (!F.set || d > 420) { const a = Math.random() * 6.28, R = F.set ? 330 : 60 + Math.random() * 160; F.x = cam.x + Math.cos(a) * R; F.z = cam.z + Math.sin(a) * R; F.set = 1; F.yaw = Math.atan2(cam.x - F.x, cam.z - F.z) + (Math.random() - 0.5); F.y = Math.max(0, this.ground.height(F.x, F.z)) + 26; }
      F.t += dt; const want = Math.atan2(dx, dz), e = Math.atan2(Math.sin(want - F.yaw), Math.cos(want - F.yaw)); F.turn += ((K[3] < 0.5 ? 0.22 : 0.1 * Math.sin(F.t * 0.21 + F.i)) + (d > 190 ? Math.sign(e) * 0.3 : 0) - F.turn) * Math.min(1, dt * 0.6); F.yaw += F.turn * dt; F.x += Math.sin(F.yaw) * K[2] * dt; F.z += Math.cos(F.yaw) * K[2] * dt; const gy = Math.max(0, this.ground.height(F.x, F.z)) + (K[3] < 0.5 ? 62 : K[3] > 1.3 ? 19 : 27) + 5 * Math.sin(F.t * 0.17); F.y += (gy - F.y) * Math.min(1, dt * 0.35);
      const s = Math.sin(F.yaw), c = Math.cos(F.yaw); for (let j = 0; j < F.q; j++) { const i = F.i + j, sd = (j & 1 ? 1 : -1) * ((j + 1) >> 1), v = K[3] < 0.5, ox = sd * (v ? 9 : 1.5) + Math.sin(F.t * 0.9 + j * 2.1) * 0.5, oz = -Math.abs(sd) * (v ? 7 : 1.2) + Math.sin(F.t * 0.7 + j * 1.3) * 0.6, ph = F.t * (v ? 2.6 : K[3] * 11) + j * 1.7, glide = v ? (Math.sin(F.t * 0.4 + j) > 0.75 ? 0.4 : 0.05) : 0.55 * (0.6 + 0.4 * Math.sin(F.t * 0.8 + j)); this.a.setXYZW(i, F.x + ox * c + oz * s, F.y + Math.sin(F.t * 1.1 + j * 1.9) * 0.6 + (v ? j * 4 : 0), F.z - ox * s + oz * c, F.yaw); this.b.setXYZW(i, ph, glide, K[0], -F.turn * 1.4); }
    }
    this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.visible = sky.night < 0.8;
  }
}

// Rays: the finished picture is copied, what is bright near the sun is smeared away
// from it on a small canvas, and that is laid back over the picture.
export class Rays {
  constructor(r) {
    this.r = r; this.size = new THREE.Vector2(); this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const V = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', geo = new THREE.PlaneGeometry(2, 2), mk = (o) => { const s = new THREE.Scene(), m = new THREE.ShaderMaterial({ vertexShader: V, depthTest: false, depthWrite: false, toneMapped: false, ...o }); const q = new THREE.Mesh(geo, m); q.frustumCulled = false; s.add(q); return { s, m }; };
    this.A = mk({ uniforms: { t: { value: null }, p: { value: new THREE.Vector2() }, k: { value: 1 }, a: { value: 1 } }, fragmentShader: `uniform sampler2D t; uniform vec2 p; uniform float a; varying vec2 u; void main(){ vec2 s=(p-u)*.028; vec2 q=u+s*fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5); float w=1.; vec3 o=vec3(0.); for(int i=0;i<32;i++){ vec3 c=texture2D(t,clamp(q,0.,1.)).rgb; float l=dot(c,vec3(.3,.6,.1)), n=length((q-p)*vec2(a,1.)); o+=c*smoothstep(.36,.78,l)*smoothstep(.6,.0,n)*w; w*=.955; q+=s; } gl_FragColor=vec4(o/18.,1.); }` });
    this.B = mk({ transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, uniforms: { t: { value: this.rt.texture }, c: { value: new THREE.Color() } }, fragmentShader: 'uniform sampler2D t; uniform vec3 c; varying vec2 u; void main(){ gl_FragColor=vec4(texture2D(t,u).rgb*c,1.); }' }); this.v = new THREE.Vector3(); this.f = new THREE.Vector3();
  }
  draw(cam, sky) {
    const v = this.v.copy(sky.real), front = cam.getWorldDirection(this.f).dot(v); if (front < 0.15 || sky.night > 0.5) return; v.multiplyScalar(1000).add(cam.position).project(cam); if (Math.abs(v.x) > 1.7 || Math.abs(v.y) > 1.7) return;
    const r = this.r, S = r.getDrawingBufferSize(this.size); if (!this.tex || this.tex.image.width !== S.x || this.tex.image.height !== S.y) { this.tex?.dispose(); this.tex = new THREE.FramebufferTexture(S.x, S.y); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.rt.setSize(S.x >> 2, S.y >> 2); }
    r.copyFramebufferToTexture(this.tex); const a = this.A.m.uniforms; a.t.value = this.tex; a.p.value.set(v.x / 2 + 0.5, v.y / 2 + 0.5); a.a.value = S.x / S.y; const k = Math.min(1, (front - 0.15) * 2) * Math.min(1, (1.7 - Math.max(Math.abs(v.x), Math.abs(v.y))) * 1.6) * (0.5 + 0.5 * sky.low); sky.sun.color.getRGB(this.B.m.uniforms.c.value, THREE.SRGBColorSpace).multiplyScalar(k);
    const ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.render(this.A.s, this.cam); r.setRenderTarget(null); r.render(this.B.s, this.cam); r.autoClear = ac; r.shadowMap.autoUpdate = sh;
  }
}
