import * as THREE from 'three';
import { HALF, N } from './worldgen.js';

export const TIMES = { cycle: { name: 'Day and night' }, subah: { name: 'Morning', hour: 7.4 }, din: { name: 'Noon', hour: 12 }, shaam: { name: 'Evening', hour: 17.5 }, raat: { name: 'Night', hour: 23 } };

// the colours of the sky through the day: hour, zenith, middle, horizon, the glow
// around the sun at the horizon, the light, its strength, fill light, exposure
const KEYS = [
  [0, 0x040916, 0x0a1633, 0x15243f, 0x1c2c48, 0x9fb8ff, 0.95, 0.6, 1.6],
  [4.9, 0x050b1a, 0x0e1b3b, 0x1d2c4a, 0x33344f, 0x9fb8ff, 0.8, 0.55, 1.5],
  [6.1, 0x1c3f7c, 0x6b82ad, 0xc99a86, 0xff8c3e, 0xff9e5c, 2.0, 0.6, 1.12],
  [7.6, 0x0d4396, 0x4c8fd2, 0xb9c6cf, 0xffb65e, 0xffd096, 3.5, 0.78, 1.0],
  [12, 0x0a419c, 0x4a97e0, 0xb2d0e4, 0xffe6bd, 0xfff0d8, 3.8, 0.85, 0.94],
  [16, 0x0b3f94, 0x4690d6, 0xbccbd2, 0xffcd86, 0xffdca8, 3.7, 0.8, 0.98],
  [17.6, 0x0b3a88, 0x4488c8, 0xd2b49c, 0xffa149, 0xffbe7e, 3.4, 0.68, 1.06],
  [18.7, 0x142c66, 0x735f8c, 0xd98c66, 0xff7a30, 0xff8a4a, 1.9, 0.5, 1.2],
  [19.7, 0x060d22, 0x101d42, 0x24304f, 0x3a3550, 0x9fb8ff, 0.8, 0.55, 1.5],
  [24, 0x040916, 0x0a1633, 0x15243f, 0x1c2c48, 0x9fb8ff, 0.95, 0.6, 1.6],
];

// ---- one colour grade for everything, done where tone mapping is done ----
const sat = 1.2, SH = [0.9, 0.99, 1.1], HI = [1.05, 1.0, 0.92], clamp1 = (x) => Math.min(1, Math.max(0, x)), sst = (x, a, b) => { x = clamp1((x - a) / (b - a)); return x * x * (3 - 2 * x); };
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 c ) {
  c*=toneMappingExposure*.62; c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.); float l=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),mix(vec3(l),c,${sat.toFixed(2)})); c=mix(c,c*c*(3.-2.*c),.34);
  return clamp(c*mix(vec3(${SH.join()}),vec3(${HI.map((x) => x.toFixed(2)).join()}),smoothstep(0.,.5,l)),0.,1.); }`.replace('vec3(0.9,0.99,1.1)', 'vec3(.9,.99,1.1)'));
// the same sum in plain numbers: what a sky colour looks like on the screen (for the haze)
const shown = (c, e) => { let a = [c.r, c.g, c.b].map((x) => { x *= e * 0.62; return clamp1((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); }); const l = a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722, k = sst(l, 0, 0.5); return a.map((x, i) => { x = Math.max(0, l + (x - l) * sat); x = x + (x * x * (3 - 2 * x) - x) * 0.34; x = clamp1(x * (SH[i] + (HI[i] - SH[i]) * k)); return x < 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055; }); };

// ---- haze: bluish with distance, golden towards the sun, and lying in the low ground ----
const FS = new Float32Array(4), FW = new Float32Array(4); // direction of the sun and how much mist; colour of the glow
THREE.UniformsLib.fog.fogSun = { value: FS }; THREE.UniformsLib.fog.fogWarm = { value: FW }; for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u?.fogColor) { u.fogSun = { value: FS }; u.fogWarm = { value: FW }; } }
const C3 = THREE.ShaderChunk; C3.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth; varying vec3 vFogW;\n#endif'; C3.fog_vertex = '#ifdef USE_FOG\nvFogDepth=-mvPosition.z; vFogW=mvPosition.xyz*mat3(viewMatrix);\n#endif';
C3.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor; uniform vec4 fogSun,fogWarm; varying float vFogDepth; varying vec3 vFogW; uniform float fogDensity;\n#endif';
C3.fog_fragment = `#ifdef USE_FOG
 { float fd=length(vFogW); vec3 fv=vFogW/max(fd,1e-3); float fs=max(0.,dot(fv,fogSun.xyz)), y0=max(cameraPosition.y,0.), y1=max(cameraPosition.y+vFogW.y,0.), low=exp(-min(y0,y1)*.045);
   float fa=1.-exp(-fd*fogDensity-pow(fd*fogDensity*.55,2.)); fa=max(fa,(1.-exp(-max(0.,fd-18.)*fogSun.w*low))*.82);
   gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,fogWarm.rgb,(fs*fs*.45+pow(fs,12.)*.4)*fogWarm.w),fa); }
#endif`;

// The clouds are marched through, like the ones on the leave tracker's page: a slab
// of noise, sixteen steps along the ray and three towards the sun at each of them.
const skyFrag = (steps) => `varying vec3 d; uniform vec3 sun,moon,sunC,top,mid,low,warm,litC,shadeC; uniform float cover,t,night;
float hash(float n){ return fract(sin(n)*43758.5453); }
float noise(vec3 x){ vec3 p=floor(x),f=fract(x); f=f*f*(3.-2.*f); float n=p.x+p.y*57.+p.z*113.; return mix(mix(mix(hash(n),hash(n+1.),f.x),mix(hash(n+57.),hash(n+58.),f.x),f.y),mix(mix(hash(n+113.),hash(n+114.),f.x),mix(hash(n+170.),hash(n+171.),f.x),f.y),f.z); }
const mat3 M=mat3(0.,.8,.6,-.8,.36,-.48,-.6,-.48,.64);
float fbm(vec3 p){ float f=.5*noise(p); p=M*p*2.02; f+=.25*noise(p); p=M*p*2.03; f+=.125*noise(p); p=M*p*2.01; f+=.0625*noise(p); return f/.9375; }
float thick(vec3 p){ vec3 q=p*vec3(1.12,2.2,1.6)+vec3(t*.045,0.,t*.012); float l=smoothstep(.3,.52,p.y)*(1.-smoothstep(.95,1.35,p.y)); return l<=0.?0.:clamp((fbm(q)+(noise(q*9.+4.)-.5)*.075-(1.-cover))*7.6*l,0.,1.); }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){ vec3 v=normalize(d); float y=max(v.y,0.), s=max(dot(v,sun),0.), az=max(0.,dot(normalize(v.xz+1e-5),normalize(sun.xz+1e-5)));
 vec3 c=mix(low,mid,smoothstep(0.,.2,y)); c=mix(c,top,smoothstep(.08,.62,y)); float g=(1.-smoothstep(0.,.34,y))*(.12+.88*az*az*az); c=mix(c,warm,g*.8*(1.-night)); c+=sunC*(pow(s,7.)*.13+pow(s,90.)*.35+pow(s,900.)*.8)*(1.-night);
 if(night>.02&&v.y>0.){ vec3 w=v*130.; vec3 ip=floor(w), fp=fract(w)-.5; float r=hash(ip.x+ip.y*57.+ip.z*113.); if(r>.985) c+=vec3(.75,.85,1.)*smoothstep(.34,.0,length(fp))*(r-.985)*130.*night*smoothstep(0.,.3,v.y); float m=dot(v,moon); c+=vec3(.75,.82,1.)*(smoothstep(.99955,.9997,m)*(1.3-.5*noise(v*95.))+pow(max(m,0.),220.)*.16)*night; }
 if(v.y>.035){
  // long thin streaks, high up
  vec2 q=v.xz/(v.y+.16); float a=fbm(vec3(q.x*.55+q.y*.35+t*.01,q.y*2.6-q.x*.9,3.)), b=fbm(vec3(q*vec2(1.4,6.),9.)); float k=smoothstep(.46,.82,a*.72+b*.34)*smoothstep(.035,.2,v.y)*.75; vec3 hi=mix(litC,warm,.25*az*(1.-night)); c=mix(c,hi,k*.7);
  // and the thick ones below them
  const float JIT=${steps > 24 ? '.22' : '.4'}; float t0=.3/v.y, dt=(1.05/v.y)/${steps.toFixed(1)}, jit=.5+JIT*(h2(gl_FragCoord.xy+v.xz*71.)-.5); vec3 L=night>.6?moon:sun; vec4 o=vec4(0.); float thin=min(1.,.22/(v.y*dt)*1.5);
  for(int i=0;i<${steps};i++){ if(o.a>.97) break; vec3 p=v*(t0+dt*(float(i)+jit)); p.xz+=vec2(3.7,1.9); float e=thick(p); if(e<.01) continue; float bl=0.; for(int j=1;j<4;j++) bl+=thick(p+L*.1*float(j)); float li=exp(-bl*1.25)*(1.-exp(-e*6.))*1.35; vec3 cc=mix(shadeC,litC,clamp(li,0.,1.2)); float al=clamp(e*.6*${(16 / steps).toFixed(2)},0.,1.); o.rgb+=(1.-o.a)*al*cc; o.a+=(1.-o.a)*al; }
  float far=smoothstep(.09,.3,v.y); vec3 cl=o.rgb/max(o.a,1e-3)+sunC*pow(s,9.)*.55*(1.-o.a)*(1.-night); cl=mix(mix(mid,warm,az*.6),cl,.35+.65*far); c=mix(c,cl,o.a*far*.94);
 }
 c+=sunC*smoothstep(.9998,.99992,s)*24.*(1.-night); if(v.y<0.) c=mix(mix(low,warm,(.1+.6*az*az*az)*(1.-night)),vec3(.62,.47,.31)*dot(mid,vec3(.3,.5,.2))*.75,min(1.,-v.y*5.)); /* below the horizon: earth, for what metal and glass reflect */ gl_FragColor=vec4(c,1.); }`;

const cA = new THREE.Color(), cB = new THREE.Color();
export class Sky {
  constructor(scene, renderer, q) {
    this.scene = scene; this.r = renderer; this.q = q; renderer.toneMapping = THREE.CustomToneMapping;
    const U = {}; for (const k of ['sun', 'moon']) U[k] = { value: new THREE.Vector3(0, 1, 0) }; for (const k of ['sunC', 'top', 'mid', 'low', 'warm', 'litC', 'shadeC']) U[k] = { value: new THREE.Color() }; for (const k of ['cover', 't', 'night']) U[k] = { value: 0 };
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, fragmentShader: skyFrag(q.low ? 16 : q.sky < 700 ? 28 : 40), vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', uniforms: U });
    const mk = () => new THREE.WebGLCubeRenderTarget(q.sky, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.rt = mk(); this.next = mk(); this.old = mk(); this.cut = q.low ? 2 : 3; this.fade = 1;
    // the sky behind everything: each new one melts into the last, so the clouds never jump
    this.back = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position.z=gl_Position.w; }', fragmentShader: 'uniform samplerCube a,b; uniform float k; varying vec3 d; void main(){ vec3 c=textureCube(b,d).rgb; if(k<1.) c=mix(textureCube(a,d).rgb,c,k); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.back.frustumCulled = false; this.back.renderOrder = -1000; scene.add(this.back);
    this.dome = new THREE.Scene(); this.dome.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), this.mat)); this.pm = new THREE.PMREMGenerator(renderer);
    this.cc = new THREE.CubeCamera(0.1, 50, this.rt); this.cc.coordinateSystem = renderer.coordinateSystem; this.cc.updateCoordinateSystem(); this.cc.updateMatrixWorld(true); this.face = -1; this.wait = 0;
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = q.shadow > 0;
    if (q.shadow) { this.sun.shadow.mapSize.set(q.shadow, q.shadow); const c = this.sun.shadow.camera, e = q.shadowR; c.left = c.bottom = -e; c.right = c.top = e; c.near = 10; c.far = 320; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.06; this.sun.shadow.intensity = 0.95; }
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x6a5a40, 0.5);
    scene.add(this.sun, this.sun.target, this.hemi); scene.fog = new THREE.FogExp2(0xffffff, 0.002);
    this.dir = new THREE.Vector3(); this.real = new THREE.Vector3(); this.night = 0; this.low = 0;
  }
  // h: the hour, 0 to 24. Lights move every call; the sky itself is drawn one side a frame.
  time(h, now) {
    if (!now && this.hour !== undefined && Math.abs(h - this.hour) < 0.004 && this.still) return false; this.still = this.hour !== undefined && Math.abs(h - this.hour) < 1e-6; this.hour = h;
    const a = ((h - 6) / 12.7) * Math.PI, u = this.mat.uniforms, S = this.real.set(Math.cos(a) * 0.92, Math.sin(a) * 0.82, 0.42 * Math.max(0.35, Math.sin(a))).normalize(), up = S.y; this.night = sst(up, 0.08, -0.12); this.morn = sst(h, 4.6, 6) * (1 - sst(h, 8.6, 11)); this.low = sst(up, 0.5, 0.06) * (1 - this.night);
    const mo = u.moon.value.set(-Math.cos(a) * 0.7, Math.max(0.3, -Math.sin(a)), 0.5).normalize(); u.sun.value.copy(S); u.night.value = this.night; u.t.value = (performance.now() / 1000) * 0.55;
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++; const A = KEYS[i], B = KEYS[i + 1], k = clamp1((h - A[0]) / (B[0] - A[0])), num = (n) => A[n] + (B[n] - A[n]) * k; ['top', 'mid', 'low', 'warm', 'sunC'].forEach((n, q) => u[n].value.copy(cA.setHex(A[q + 1])).lerp(cB.setHex(B[q + 1]), k));
    const N = this.night; u.litC.value.setHex(0xffffff).lerp(cA.copy(u.warm.value), 0.22 + 0.34 * this.low).multiplyScalar(1.15).lerp(cA.setHex(0x7a87b3).multiplyScalar(0.22), N); u.shadeC.value.setHex(0xa3b3c9).multiplyScalar(0.72).lerp(cA.copy(u.mid.value), 0.35).lerp(cA.setHex(0x252c49).multiplyScalar(0.35), N); u.cover.value = 0.45 + 0.04 * Math.sin(h * 1.7);
    const day = sst(up, -0.03, 0.12), moonUp = sst(up, -0.05, -0.2), lit = day > 0.001; this.dir.copy(lit ? S : mo); if (this.dir.y < 0.12) { this.dir.y = 0.12; this.dir.normalize(); } this.sun.color.copy(u.sunC.value); if (!lit) this.sun.color.setHex(0x9fb8ff); this.sun.intensity = num(6) * (lit ? day : moonUp);
    const amb = num(7); this.scene.environmentIntensity = amb * 0.75; this.hemi.color.copy(u.mid.value).lerp(cA.setHex(0xffffff), 0.15); this.hemi.intensity = 1.25 * amb; const ex = num(8); this.r.toneMappingExposure = ex;
    cA.copy(u.low.value).lerp(u.mid.value, 0.42); const f = shown(cA, ex), w = shown(cB.copy(u.warm.value).lerp(u.low.value, 0.2), ex); this.scene.fog.color.setRGB(...f, THREE.SRGBColorSpace); this.scene.fog.density = 0.00085 + 0.0005 * this.low + 0.0004 * N; FS.set([S.x, S.y, S.z, 0.0016 + 0.0052 * this.low + 0.0028 * N + 0.0034 * this.morn]); FW.set([...w, 1 - N]);
    if (now) { this.face = -1; while (!this.side()); this.fade = this.back.material.uniforms.k.value = 1; this.wait = 4; } return true;
  }
  side() { // one tile of one side of the next sky; true when a whole new sky is up
    const n = this.cut, i = ++this.face, f = (i / (n * n)) | 0, j = i % (n * n), T = this.next, w = Math.ceil(T.width / n); T.scissorTest = true; T.scissor.set((j % n) * w, ((j / n) | 0) * w, w, w); const was = this.r.getRenderTarget(), tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; T.texture.generateMipmaps = i === 6 * n * n - 1; this.r.setRenderTarget(T, f); this.r.render(this.dome, this.cc.children[f]); this.r.setRenderTarget(was); this.r.toneMapping = tm; if (i < 6 * n * n - 1) return false;
    this.face = -1; T.texture.needsPMREMUpdate = false; this.next = this.old; this.old = this.rt; this.rt = T; const B = this.back.material.uniforms; B.a.value = this.old.texture; B.b.value = T.texture; this.fade = B.k.value = 0; this.env = this.pm.fromCubemap(T.texture, this.env || null); this.scene.environment = this.env.texture; return true;
  }
  tick(dt) { if (this.fade < 1) this.back.material.uniforms.k.value = this.fade = Math.min(1, this.fade + dt / 2.8); if (this.still && this.face < 0 && (this.wait -= dt * 0.35) > 0) return; if (this.face < 0 && (this.wait -= dt) > 0) return; if (this.side()) this.wait = 3.2; }
  // keep the shadow box on the player, moved in whole texels so edges don't crawl
  follow(p) {
    const d = this.dir, st = (this.q.shadowR * 2) / (this.q.shadow || 1024), s = this.sun; s.position.copy(p).addScaledVector(d, 160); s.target.position.copy(p);
    s.updateMatrixWorld(); s.target.updateMatrixWorld(); const c = s.shadow.camera; c.position.copy(s.position); c.lookAt(s.target.position); c.updateMatrixWorld();
    const v = new THREE.Vector3(0, 0, 0).applyMatrix4(c.matrixWorldInverse.copy(c.matrixWorld).invert()), fx = v.x - Math.round(v.x / st) * st, fy = v.y - Math.round(v.y / st) * st;
    const ax = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0).multiplyScalar(fx).addScaledVector(new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1), fy);
    s.position.add(ax); s.target.position.add(ax);
  }
}

export function makeWater(scene, terrain, sky) {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, sun: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() } }]);
  u.sky = { value: null }; u.tH = { value: terrain.heightTex };
  const m = new THREE.ShaderMaterial({ uniforms: u, fog: true, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 w; #include <fog_pars_vertex>
      void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; vec4 mvPosition=viewMatrix*p; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex>
      }`.replace(/#include/g, '\n#include').replace(/pars_vertex>/, 'pars_vertex>\n'),
    fragmentShader: `uniform float t; uniform samplerCube sky; uniform sampler2D tH; uniform vec3 sun,sunC; varying vec3 w;
      #include <fog_pars_fragment>
      vec2 h2(vec2 p){ p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))); return -1.+2.*fract(sin(p)*43758.5453); }
      float gn(vec2 p){ vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f); return mix(mix(dot(h2(i),f),dot(h2(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(h2(i+vec2(0,1)),f-vec2(0,1)),dot(h2(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y); }
      float hh(vec2 p){ return gn(p*.55+vec2(t*.28,t*.16))*.6+gn(p*1.3-vec2(t*.4,-t*.22))*.3+gn(p*3.1+vec2(-t*.5,t*.7))*.13; }
      void main(){ float g=texture2D(tH,(w.xz+${HALF.toFixed(1)}+.5)/${N.toFixed(1)}).r, dep=max(0.,-g); if(dep<=0.||(w.z<1240.&&max(abs(w.x),abs(w.z))>1912.)) discard; float sea=smoothstep(1230.,1330.,w.z);
        vec3 V=normalize(cameraPosition-w); float dist=length(cameraPosition-w), e=.06+dist*.002, a=hh(w.xz); vec3 n=normalize(vec3((a-hh(w.xz+vec2(e,0.)))/e*.2,1.,(a-hh(w.xz+vec2(0.,e)))/e*.2)); n=normalize(mix(n,vec3(0,1,0),smoothstep(60.,400.,dist)*.8));
        float F=.03+.97*pow(1.-max(dot(n,V),0.),5.); vec3 R=reflect(-V,n); R.y=abs(R.y); vec3 rf=textureLod(sky,vec3(-R.x,R.yz),2.5).rgb; rf=min(rf,vec3(1.6));
        vec3 body=mix(mix(vec3(.16,.2,.13),vec3(.02,.07,.075),smoothstep(0.,2.2,dep)),mix(vec3(.12,.36,.33),vec3(.008,.085,.14),smoothstep(0.,4.5,dep)),sea)*(.55+sunC*.5*max(sun.y,.2)); vec3 c=mix(body,rf,F); c+=sunC*pow(max(dot(R,sun),0.),420.)*5.;
        float fo=smoothstep(.26,.02,dep)*smoothstep(.02,.22,a+.25*sin(t*1.3+g*30.)+.12); c=mix(c,vec3(.82,.86,.84)*(.4+.6*max(sun.y,.3)),fo*.7); float sf=sea*smoothstep(1.5,.05,dep)*smoothstep(.45,.95,sin(dep*7.+t*1.1+a*3.+sin(w.x*.05)*2.)); c=mix(c,vec3(.9,.94,.95)*(.35+.65*max(sun.y,.3)),sf*.8); fo=max(fo,sf);
        gl_FragColor=vec4(c,clamp(mix(smoothstep(0.,.9,dep)*.86+.1,1.,F)+fo*.3,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9000, HALF * 2 + 3000).rotateX(-Math.PI / 2), m); mesh.position.z = 1500; mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
  return { mesh, update(t) { u.t.value = t; u.sky.value = sky.rt.texture; u.sun.value.copy(sky.dir); u.sunC.value.copy(sky.sun.color); } };
}
