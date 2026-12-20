import * as THREE from 'three';
import { N, SIZE, HALF } from './worldgen.js';
import { TS } from './textures.js';
import { AVE, CITIES, CW, CD, NS, EW } from './city.js';
import { Mud, CELL, WIN, SPAN } from './mud.js';

const v2 = (L) => `vec2[${L.length}](${L.map(([a, b]) => `vec2(${a.toFixed(1)},${b.toFixed(1)})`).join(',')})`;

const CH = 96, BIG = 384, CN = SIZE / BIG; // far land in 384 m sheets; near sheets split into 4 x 4 chunks
export const RUT = 102.4;       // metres covered by the wheel-track map round the camera

// Wheel tracks: a texture that wraps round the camera. Tyres stamp into it, the
// ground shader reads it back as pressed, shiny, darker earth with raised lips.
export class Ruts {
  constructor(renderer, res) {
    this.r = renderer; this.res = res;
    this.rt = new THREE.WebGLRenderTarget(res, res, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.max = 512; this.n = 0;
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4);
    this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('a', this.a); this.geo.setAttribute('b', this.b);
    const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 a,b; varying vec2 v; varying vec3 k; void main(){ v=position.xy; k=b.yzw; vec2 d=vec2(sin(a.z),cos(a.z)), s=vec2(d.y,-d.x); vec2 w=a.xy+d*position.y*a.w+s*position.x*b.x*1.7; gl_Position=vec4(w/${RUT.toFixed(1)}*2.-1.,0.,1.); }`,
      fragmentShader: `varying vec2 v; varying vec3 k; void main(){ float x=abs(v.x)*1.7, e=smoothstep(1.,.6,abs(v.y)); float d=smoothstep(1.05,.78,x), lip=smoothstep(.95,1.15,x)*smoothstep(1.7,1.25,x); gl_FragColor=vec4(d*k.x*e, lip*k.y*e, d*k.z*e, 1.); }` });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
    this.cx = null; this.center = new THREE.Vector2(1e6, 1e6);
  }
  // one press of a tyre: x, z, heading, half length, half width, depth, lip, wetness
  stamp(x, z, yaw, hl, hw, d, lip, wet) {
    if (Math.abs(x - this.center.x) > 48 || Math.abs(z - this.center.y) > 48) return;
    const m = (v) => ((v % RUT) + RUT) % RUT, X = m(x), Z = m(z);
    // repeat across the wrap line
    for (const ox of X < 1.5 ? [0, RUT] : X > RUT - 1.5 ? [0, -RUT] : [0]) for (const oz of Z < 1.5 ? [0, RUT] : Z > RUT - 1.5 ? [0, -RUT] : [0]) {
      if (this.n >= this.max) return;
      this.a.setXYZW(this.n, X + ox, Z + oz, yaw, hl); this.b.setXYZW(this.n, hw, d, lip, wet); this.n++;
    }
  }
  update(x, z) {
    const r = this.r, old = r.getRenderTarget(), ac = r.autoClear, t = 1.6; // clear strips as the window moves on
    const cx = Math.round(x / t) * t, cz = Math.round(z / t) * t; r.autoClear = false;
    const clear = (a, b, axis) => { // world strip [a,b] along an axis
      const m = (((a % RUT) + RUT) % RUT) / RUT * this.res, w = ((b - a) / RUT) * this.res;
      for (const s of [m, m - this.res]) { const p = Math.max(0, Math.floor(s)), q = Math.min(this.res, Math.ceil(s + w)); if (q <= p) continue; if (axis) this.rt.scissor.set(0, p, this.res, q - p); else this.rt.scissor.set(p, 0, q - p, this.res); this.rt.scissorTest = true; r.setRenderTarget(this.rt); r.clear(true, false, false); }
    };
    if (this.cx === null || Math.abs(cx - this.cx) > 40 || Math.abs(cz - this.cz) > 40) { this.rt.scissorTest = false; r.setClearColor(0, 0); r.setRenderTarget(this.rt); r.clear(true, false, false); }
    else { r.setClearColor(0, 0); const h = RUT / 2; if (cx > this.cx) clear(this.cx + h, cx + h, 0); if (cx < this.cx) clear(cx - h, this.cx - h, 0); if (cz > this.cz) clear(this.cz + h, cz + h, 1); if (cz < this.cz) clear(cz - h, this.cz - h, 1); }
    this.cx = cx; this.cz = cz; this.center.set(cx, cz);
    if (this.n) { this.rt.scissorTest = false; this.geo.instanceCount = this.n; this.a.needsUpdate = this.b.needsUpdate = true; r.setRenderTarget(this.rt); r.render(this.scene, this.cam); this.n = 0; }
    r.setRenderTarget(old); r.autoClear = ac;
  }
}

export class Terrain {
  constructor(scene, ground, tex, renderer, q) {
    this.g = ground; this.H = ground.H; this.q = q;
    const arr = (d, srgb) => { const t = new THREE.DataArrayTexture(d, TS, TS, 5); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = q.aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    this.splat = new THREE.DataTexture(ground.S, N, N, THREE.RGBAFormat); Object.assign(this.splat, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
    this.heightTex = new THREE.DataTexture(ground.hf, N, N, THREE.RedFormat, THREE.HalfFloatType); Object.assign(this.heightTex, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
    this.ruts = new Ruts(renderer, q.ruts);
    this.uni = { tA: { value: arr(tex.A, true) }, tB: { value: arr(tex.B, false) }, tS: { value: this.splat }, tR: { value: this.ruts.rt.texture }, uRc: { value: this.ruts.center } };
    // soft ground near the player is drawn by a finer sheet that really dips into the ruts
    this.mud = ground.mud = new Mud(ground); const half = (this.half = new Uint16Array(WIN * WIN * 2)); this.mudTex = new THREE.DataTexture(half, WIN, WIN, THREE.RGFormat, THREE.HalfFloatType); Object.assign(this.mudTex, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, needsUpdate: true });
    this.fine = new THREE.DataTexture(this.H, N, N, THREE.RedFormat, THREE.FloatType); this.fine.needsUpdate = true;
    Object.assign(this.uni, { tM: { value: this.mudTex }, uMo: { value: new THREE.Vector2(1e6, 1e6) }, tF: { value: this.fine } });
    const make = (kind) => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.55 }); if (kind) m.defines = { ...m.defines, [kind]: 1 }; m.customProgramCacheKey = () => 'ground' + kind; m.onBeforeCompile = shade; return m; };
    const shade = (s) => {
      Object.assign(s.uniforms, this.uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vW; varying vec3 vWN;
        #ifdef PATCH
          precision highp sampler2D; uniform sampler2D tF, tM, tS; uniform vec2 uMo; vec3 gP, gNn;
          float hg(ivec2 p){ return texelFetch(tF,clamp(p,ivec2(0),ivec2(${N - 1})),0).r; }
          void sheet(){ vec2 w=(uMo+position.xz*${WIN.toFixed(1)})*${CELL}, g=w+${HALF.toFixed(1)}; ivec2 i=ivec2(floor(g)); vec2 f=fract(g); float a=hg(i),b=hg(i+ivec2(1,0)),c=hg(i+ivec2(0,1)),d=hg(i+ivec2(1,1));
            float h=f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y); // the same two triangles the coarse ground uses
            vec4 s=texture2D(tS,(w+${HALF.toFixed(1)}+.5)/${N.toFixed(1)}); float soft=clamp(s.g*1.15+s.a*.45,0.,1.); vec2 e=abs(position.xz-.5)*2.; float k=smoothstep(.03,.3,soft)*(1.-smoothstep(.86,.97,max(e.x,e.y)));
            h+=texture2D(tM,w/${SPAN.toFixed(3)}+${(0.5 / WIN).toFixed(6)}).r*k; gP=vec3(w.x,h,w.y); vec2 n=vec2(hg(i-ivec2(1,0))-hg(i+ivec2(2,0))+hg(i+ivec2(-1,1))-hg(i+ivec2(2,1)),hg(i-ivec2(0,1))-hg(i+ivec2(0,2))+hg(i+ivec2(1,-1))-hg(i+ivec2(1,2)))/6.; gNn=normalize(vec3(n.x,1.,n.y)); }
        #endif`).replace('#include <beginnormal_vertex>', '#ifdef PATCH\n sheet(); vec3 objectNormal=gNn;\n#else\n#include <beginnormal_vertex>\n#endif').replace('#include <begin_vertex>', '#ifdef PATCH\n vec3 transformed=gP; vW=gP; vWN=gNn;\n#else\n#include <begin_vertex>\nvW = position; vWN = normal;\n#endif');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray tA, tB; uniform sampler2D tS, tR; uniform vec2 uRc; varying vec3 vW; varying vec3 vWN; uniform sampler2D tM; uniform vec2 uMo; float gRough; vec3 gN; float gAO, hardTop=0.;
        float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
        const vec2 cC[3]=${v2(CITIES.map((c) => [c.x, c.z]))}; const vec2 cNS[${NS.length}]=${v2(NS)}; const vec2 cEW[${EW.length}]=${v2(EW)};
        // city streets, drawn from the same numbers the buildings use
        float cbx(float a,float lo,float hi,float f){ return clamp((a-lo)/f+.5,0.,1.)*clamp((hi-a)/f+.5,0.,1.); }
        float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 wuv=(vW.xz+${HALF.toFixed(1)}+.5)/${N.toFixed(1)}; vec3 Ng=normalize(vWN);
        float n1=vn(vW.xz*.045), n2=vn(vW.xz*.31+7.);
        vec4 sp=texture2D(tS, wuv+(vec2(vn(vW.xz*1.7),vn(vW.xz*1.7+31.))-.5)*.0011); float wet=smoothstep(.55,.0,vW.y)*.9;
        #if defined(PATCH) || defined(HOLE)
          { vec4 s0=texture2D(tS,wuv); float soft=clamp(s0.g*1.15+s0.a*.45,0.,1.); vec2 mi=vW.xz/${CELL}-uMo; bool sheet=soft>.05&&mi.x>.5&&mi.y>.5&&mi.x<${(WIN - 1.5).toFixed(1)}&&mi.y<${(WIN - 1.5).toFixed(1)};
          #ifdef PATCH
            if(!sheet) discard;
          #else
            if(sheet) discard;
          #endif
          }
        #endif
        float W[5]; W[0]=sp.r; W[1]=sp.g; W[2]=sp.b; W[3]=sp.a; W[4]=max(0.,1.-sp.r-sp.g-sp.b-sp.a);
        vec2 uv=vW.xz/2.7; vec2 dx=dFdx(uv), dy=dFdy(uv); vec2 uvS= abs(Ng.x)>abs(Ng.z)?vW.zy/6.:vW.xy/6.; vec2 sdx=dFdx(uvS), sdy=dFdy(uvS); if(dot(sdx,sdx)>1.||dot(sdy,sdy)>1.){sdx=dx;sdy=dy;}
        float steep=smoothstep(.74,.58,Ng.y); float dist=length(vViewPosition), far=smoothstep(40.,160.,dist);
        vec3 col=vec3(0.); vec4 nb=vec4(0.); float tot=0., top=0.; vec4 ca[5]; vec4 cb[5];
        for(int i=0;i<5;i++){ ca[i]=vec4(0.); cb[i]=vec4(.5,.5,.9,1.); if(W[i]>.02){ float L=float(i);
            if(i==2&&steep>.5){ ca[i]=textureGrad(tA,vec3(uvS,L),sdx,sdy); cb[i]=textureGrad(tB,vec3(uvS,L),sdx,sdy); }
            else { ca[i]=textureGrad(tA,vec3(uv,L),dx,dy); cb[i]=textureGrad(tB,vec3(uv,L),dx,dy); if(far>.01){ vec2 u2=mat2(.8,.6,-.6,.8)*uv*.23; ca[i]=mix(ca[i],textureGrad(tA,vec3(u2,L),dx*.23,dy*.23),far*.65);} }
            if(i==4){ float lu=dot(ca[i].rgb,vec3(.3,.6,.1))/.115; ca[i].rgb=mix(vec3(.05,.085,.014),vec3(.125,.18,.036),smoothstep(6.,75.,dist))*clamp(lu,.35,1.9); }
            else ca[i].rgb=mix(ca[i].rgb,textureLod(tA,vec3(uv,L),8.).rgb,smoothstep(60.,300.,dist)*.85);
            top=max(top,W[i]+ca[i].a*.45*step(.02,W[i])); } }
        for(int i=0;i<5;i++){ float w=W[i]>.02?max(0.,W[i]+ca[i].a*.45-top+.22):0.; col+=ca[i].rgb*w; nb+=cb[i]*w; tot+=w; }
        col/=tot; nb/=tot;
        // sun-bleached and lush patches so no two hillsides match
        col*=mix(vec3(.82,.86,.8),vec3(1.16,1.1,.98),n1)*(.88+.24*n2); col=mix(col,col*vec3(1.22,1.02,.72),W[4]*smoothstep(.5,.85,n1)*.75);
        vec2 tn=(nb.xy*2.-1.)*(1.-far*.5); gRough=mix(max(nb.z,.36),max(nb.z,.84),smoothstep(6.,48.,dist)); gAO=nb.w;
        // tarmac, pavements and road paint
        vec2 cp=vec2(0.); int ward=-1; for(int i=0;i<3;i++){ vec2 a=vW.xz-cC[i]; if(abs(a.x)<${(CW + 1).toFixed(1)}&&abs(a.y)<${(CD + 1).toFixed(1)}||i==${AVE.c}&&abs(a.x)<${AVE.w.toFixed(1)}&&a.y>0.&&a.y<${(CD + AVE.l).toFixed(1)}){ cp=a; ward=i; } }
        if(ward>=0){
          float dN=99., dE=99., aN=99., aE=99., wN=1., wE=1.; for(int i=0;i<${NS.length};i++){ float a=abs(cp.x-cNS[i].x)-cNS[i].y*.5; if(a<dN){ dN=a; aN=cp.x-cNS[i].x; wN=cNS[i].y; } } for(int i=0;i<${EW.length};i++){ float a=abs(cp.y-cEW[i].x)-cEW[i].y*.5; if(a<dE){ dE=a; aE=cp.y-cEW[i].x; wE=cEW[i].y; } }
          float px=clamp(dist*.0016,.006,1.), poor=ward==0?1.:0., rich=ward==2?1.:0., d=min(dN,dE), gf=smoothstep(26.,5.,dist); vec2 gq=mod(vW.xz,32.); float gr=mix(.5,vn(mat2(.8,.6,-.6,.8)*gq*41.+3.)*.5+vn(mat2(.28,.96,-.96,.28)*gq*19.)*.5,gf), wob=(vn(vW.xz*1.3)-.5)*1.1*poor, rd2=smoothstep(px+.02,-px-.02,d+wob+.25*poor);
          float hole=poor*smoothstep(.56,.64,vn(vW.xz*.34+3.)*.7+vn(vW.xz*1.6)*.3); vec3 tar=mix(vec3(.052,.052,.055),vec3(.09,.087,.083),vn(vW.xz*.23))*(.78+.44*gr); tar=mix(tar,tar*vec3(1.5,1.28,1.02)+vec3(.012,.008,.003),poor*.75); tar*=1.-.3*smoothstep(.06,.0,abs(vn(vW.xz*.8)-.5))*(.4+.6*poor);
          bool ns=dN<dE; float al=ns?cp.y:cp.x, ac=ns?aN:aE, wd=ns?wN:wE, cr=ns?dE:dN; // along, across, width, distance to the crossing street
          float ink=0., on=(1.-poor)*smoothstep(.1,.5,vn(vW.xz*6.)+.6*rich+.12); if(cr>4.2) ink=max(cbx(abs(ac),-1.,.07,px)*cbx(fract(al/6.)*6.,0.,3.,px), cbx(abs(ac),wd*.5-.34,wd*.5-.22,px)); else if(cr>.7&&cr<3.4) ink=cbx(fract(ac/1.1)*1.1,.28,.83,px)*step(abs(ac),wd*.5-.4); tar=mix(tar,vec3(.62,.6,.55)*(.8+.2*gr),ink*on*step(d,0.)*.9);
          if(rich*step(abs(cp.x),9.)*step(7.2,cp.y)>.5&&ns){ // the avenue is laid with dressed stone: setts, a pale band down the middle and along the kerbs
            float band=max(cbx(abs(ac),-1.,.45,px),cbx(abs(ac),wd*.5-.75,wd*.5-.3,px)); vec2 st=vec2(ac/.32,al/.2); st.x+=.5*mod(floor(st.y),2.); float jn=1.-min(cbx(fract(st.x),.06,.94,px/.32),cbx(fract(st.y),.08,.92,px/.2)); vec3 se=mix(vec3(.15,.14,.135),vec3(.215,.195,.175),h21(floor(st)))*(.85+.3*gr); se*=1.-.5*jn*clamp(1.-px*9.,0.,1.); vec2 bs=vec2(ac/.45,al/.9); float bj=1.-min(cbx(fract(bs.x),.03,.97,px/.45),cbx(fract(bs.y),.02,.98,px/.9)); tar=mix(se,vec3(.43,.4,.35)*(.88+.18*h21(floor(bs)))*(.92+.16*gr)*(1.-.4*bj*clamp(1.-px*5.,0.,1.)),band); }
          float pw=(1.-poor)*cbx(d,0.,2.3,px); vec2 tl=vW.xz/.6; float jt=1.-min(cbx(fract(tl.x),.04,.96,px/.6),cbx(fract(tl.y),.04,.96,px/.6)); vec3 pv=mix(vec3(.3,.285,.26),vec3(.42,.4,.37),rich)*(.84+.3*h21(floor(tl)))*(.9+.2*gr); pv*=1.-.45*jt*clamp(1.-px*3.,0.,1.); float kb=cbx(d,0.,.17,px); pv=mix(pv,rich>.5?vec3(.5,.47,.41)*(.9+.2*h21(vec2(floor(al/.9),3.)))*(1.-.4*(1.-cbx(fract(al/.9),.03,.97,px))):mod(floor(al/.9),2.)<1.?vec3(.5,.5,.47):vec3(.5,.35,.02),kb);
          float road=rd2*(1.-hole); col=mix(col,pv,pw); col=mix(col,tar,road); float hard=max(road,pw); tn=mix(tn,vec2(gr-.5,vn(mat2(.6,.8,-.8,.6)*gq*41.+9.)-.5)*.16*(1.-far),hard); gRough=mix(gRough,mix(.82,.62,rich*road),hard); gAO=mix(gAO,1.-.35*kb,hard); hardTop=hard; }
        // wheel tracks
        vec2 rd=abs(vW.xz-uRc); float inR=(1.-smoothstep(44.,50.,max(rd.x,rd.y)))*(1.-hardTop*.75);
        if(inR>0.){ vec2 ru=vW.xz/${RUT.toFixed(1)}; float e=1.4/${q.ruts.toFixed(1)}; vec4 r0=texture2D(tR,ru);
          if(r0.r+r0.g+texture2D(tR,ru+vec2(e*3.,0.)).r+texture2D(tR,ru-vec2(e*3.,0.)).r>.002){
            vec4 a=texture2D(tR,ru+vec2(e,0.)), b=texture2D(tR,ru-vec2(e,0.)), c=texture2D(tR,ru+vec2(0.,e)), d=texture2D(tR,ru-vec2(0.,e));
            vec2 gr=vec2((a.g-a.r)-(b.g-b.r),(c.g-c.r)-(d.g-d.r)); tn-=gr*1.15*inR; float dp=r0.r*inR;
            col=mix(col,mix(col*.62,vec3(.075,.045,.026),r0.b*.75),dp*.9); gRough=mix(gRough,.28,r0.b*dp*.8); gAO*=1.-dp*.3; } }
        // mud: dark and slick, lumpy where it has been churned, with water standing in the low places
        { float mu=smoothstep(.25,.75,sp.g)*(1.-far); if(mu>.01){ vec2 mt=vec2(0.); float dp=0.,ch=0.; vec2 tl=vec2(0.);
          #ifdef PATCH
            vec2 uvm=vW.xz/${SPAN.toFixed(3)}+${(0.5 / WIN).toFixed(6)}; vec2 m0=texture2D(tM,uvm).rg; float q=${(1 / WIN).toFixed(6)}; vec2 g0=vec2(texture2D(tM,uvm+vec2(q,0.)).r-texture2D(tM,uvm-vec2(q,0.)).r,texture2D(tM,uvm+vec2(0.,q)).r-texture2D(tM,uvm-vec2(0.,q)).r)/${(CELL * 2).toFixed(2)}; dp=m0.r; ch=m0.g; tl=-g0;
          #endif
          float l1=vn(vW.xz*7.), l2=vn(vW.xz*19.+3.), l3=vn(vW.xz*48.+9.), lump=l1*.5+l2*.33+l3*.17; float e=.02; vec2 ln=vec2(vn((vW.xz+vec2(e,0.))*19.+3.)-l2,vn((vW.xz+vec2(0.,e))*19.+3.)-l2)/e*.02+vec2(vn((vW.xz+vec2(e,0.))*7.)-l1,vn((vW.xz+vec2(0.,e))*7.)-l1)/e*.03;
          tn=mix(tn,tn*.6+tl-ln*(.35+1.5*ch),mu); col=mix(col,mix(vec3(.105,.068,.038),vec3(.052,.032,.018),clamp(ch*.6-dp*1.6+lump*.35,0.,1.))*(.75+.5*lump),mu*.85); gRough=mix(gRough,mix(.62,.3,clamp(ch+lump*.3,0.,1.)),mu);
          float low=dp+(lump-.5)*.07+(vn(vW.xz*.6+21.)-.5)*.12, pool=smoothstep(-.085,-.125,low)*mu; col=mix(col,vec3(.06,.041,.024),pool*.9); gRough=mix(gRough,.04,pool); tn=mix(tn,-Ng.xz/max(Ng.y,.2)*.9,pool); gAO*=1.-clamp(-dp*1.1,0.,.4)*(1.-pool)*mu; } }
        col*=1.-wet*.45; gRough=mix(gRough,.3,wet*.8);
        gN=normalize(vec3(Ng.x+tn.x*Ng.y, Ng.y, Ng.z+tn.y*Ng.y)); gAO=mix(gAO,1.,far*.6);
        diffuseColor.rgb=col*mix(.55,1.,gAO);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);');
    };
    const m = (this.mat = make('')); this.hole = make('HOLE'); this.group = new THREE.Group(); scene.add(this.group);
    { const n = q.low ? 128 : WIN, g = new THREE.BufferGeometry(), p = new Float32Array((n + 1) * (n + 1) * 3), ix = new Uint32Array(n * n * 6); let k = 0; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++, k += 3) { p[k] = i / n; p[k + 2] = j / n; } k = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, k += 6) { const a = j * (n + 1) + i; ix.set([a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2], k); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length), 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); this.patch = new THREE.Mesh(g, make('PATCH')); this.patch.frustumCulled = false; this.patch.receiveShadow = true; this.patch.matrixAutoUpdate = false; scene.add(this.patch); }
    this.index = {}; this.chunks = []; this.sheets = [];
    for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) {
      const c = { x0: i * BIG, z0: j * BIG, size: BIG, x: (i + 0.5) * BIG - HALF, z: (j + 0.5) * BIG - HALF, geo: {}, kids: null, split: false };
      c.mesh = new THREE.Mesh(this.build(c, 8), m); c.mesh.receiveShadow = true; c.mesh.matrixAutoUpdate = false; this.group.add(c.mesh); this.sheets.push(c);
    }
  }
  split(b) {
    if (!b.kids) { b.kids = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const c = { x0: b.x0 + i * CH, z0: b.z0 + j * CH, size: CH, x: b.x0 + (i + 0.5) * CH - HALF, z: b.z0 + (j + 0.5) * CH - HALF, geo: {}, lod: 8 }; c.mesh = new THREE.Mesh(this.build(c, 8), this.mat); c.mesh.receiveShadow = true; c.mesh.matrixAutoUpdate = false; this.group.add(c.mesh); b.kids.push(c); } }
    b.split = true; b.mesh.visible = false; for (const c of b.kids) { c.mesh.visible = true; this.chunks.push(c); }
  }
  join(b) { b.split = false; b.mesh.visible = true; for (const c of b.kids) { c.mesh.visible = false; for (const k of [1, 2]) if (c.geo[k] && c.lod !== k) { c.geo[k].dispose(); c.geo[k] = null; } } this.chunks = this.chunks.filter((c) => !b.kids.includes(c)); }
  build(c, st) {
    if (c.geo[st]) return c.geo[st];
    const H = this.H, n = c.size / st, w = n + 3, pos = new Float32Array(w * w * 3), nor = new Int8Array(w * w * 4); // one ring of skirt
    const x0 = c.x0, z0 = c.z0; let k = 0, lo = 1e9, hi = -1e9;
    for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++, k++) {
      const sk = i < 0 || j < 0 || i > n || j > n, xi = x0 + Math.min(Math.max(i, 0), n) * st, zi = z0 + Math.min(Math.max(j, 0), n) * st, o = zi * N + xi, h = H[o];
      pos[k * 3] = xi - HALF; pos[k * 3 + 1] = h - (sk ? st * 1.2 : 0); pos[k * 3 + 2] = zi - HALF; if (h < lo) lo = h; if (h > hi) hi = h;
      const a = H[o - (xi > 0 ? 1 : 0)] - H[o + (xi < SIZE ? 1 : 0)], b = H[o - (zi > 0 ? N : 0)] - H[o + (zi < SIZE ? N : 0)], l = 127 / Math.hypot(a, 2, b);
      nor[k * 4] = a * l; nor[k * 4 + 1] = 2 * l; nor[k * 4 + 2] = b * l;
    }
    if (!this.index[n]) { const ix = new Uint16Array((w - 1) * (w - 1) * 6); let q = 0; for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; ix.set([a, a + w, a + 1, a + 1, a + w, a + w + 1], q); q += 6; } this.index[n] = new THREE.BufferAttribute(ix, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setIndex(this.index[n]);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x, (lo + hi) / 2, c.z), Math.hypot(c.size * 0.71, (hi - lo) / 2 + 4));
    return (c.geo[st] = g);
  }
  // fx, fz: where the vehicle is; the fine sheet of soft ground follows it
  soften(fx, fz) {
    const M = this.mud; M.follow(fx, fz); this.uni.uMo.value.set(M.ox, M.oz); if (M.dirty) { M.dirty = false; const h = THREE.DataUtils.toHalfFloat, a = M.tex, b = this.half, o = (this.old ||= new Float32Array(a.length)); for (let i = 0; i < a.length; i++) if (a[i] !== o[i]) { o[i] = a[i]; b[i] = h(a[i]); } this.mudTex.needsUpdate = true; }
    this.patch.visible = M.near; const R = SPAN / 2 + CH / 2 + 3; for (const c of this.chunks) { const w = M.near && Math.abs(c.x - fx) < R && Math.abs(c.z - fz) < R ? this.hole : this.mat; if (c.mesh.material !== w) c.mesh.material = w; }
  }
  update(x, z, all) {
    const s = this.q.lod; let left = all ? 999 : 2, cut = all ? 99 : 1;
    for (const b of this.sheets) { const d = Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) - BIG / 2; if (!b.split && d < 400 * s && cut) { this.split(b); cut--; } else if (b.split && d > 470 * s) this.join(b); }
    for (const c of this.chunks) {
      const d = Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) - CH / 2, want = d < 62 * s ? 1 : d < 170 * s ? 2 : d < 420 * s ? 4 : 8;
      if (want === c.lod) continue;
      if (!c.geo[want]) { if (!left) continue; left--; }
      c.mesh.geometry = this.build(c, want); c.lod = want;
      if (want > 2 && c.geo[1]) { c.geo[1].dispose(); c.geo[1] = null; }
    }
  }
}
