import * as THREE from 'three';

// The houses people live in: real models (see public/homes/LICENSE.txt), drawn as
// instances. All their pictures sit in two stacks, so a house is one draw call
// however many materials it has, and a far one is a few hundred triangles.
let LIB = null;
export async function loadHomes(q, base = '/homes/') {
  const [ix, buf] = await Promise.all([fetch(base + 'index.json').then((r) => r.json()), fetch(base + 'homes.bin').then((r) => r.arrayBuffer())]), U = { night: { value: 0 } }, mats = {};
  await Promise.all([['a', 1024], ['b', 512], ['c', 512], ['d', 1024], ['e', 512]].map(async ([k, full]) => {
    const im = new Image(); im.src = `${base}${k}.webp`; await im.decode(); const s = k === 'c' || k === 'e' ? full : q.low ? full / 4 : q.homes || full, n = ix.layers[k], data = new Uint8Array(s * s * 4 * n), c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    for (let i = 0; i < n; i++) { g.clearRect(0, 0, s, s); g.drawImage(im, (i % 4) * full, Math.floor(i / 4) * full, full, full, 0, 0, s, s); data.set(g.getImageData(0, 0, s, s).data, i * s * s * 4); }
    const t = new THREE.DataArrayTexture(data, s, s, n); t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = q.aniso; t.needsUpdate = true;
    const m = (mats[k] = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 1, envMapIntensity: 0.9 })); m.onBeforeCompile = (S) => {
      S.uniforms.uPic = { value: t }; S.uniforms.uNight = U.night; S.vertexShader = S.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux,tint; varying vec4 vAux; varying vec3 vTint,vAt; varying vec2 vPic; flat varying float vHs;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux*255.; vTint=pow(tint.rgb,vec3(2.2)); vPic=uv; vAt=position; vHs=0.;\n#ifdef USE_INSTANCING\nvHs=fract(instanceMatrix[3].x*.37+instanceMatrix[3].z*.71);\n#endif');
      S.fragmentShader = S.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray uPic; uniform float uNight; varying vec4 vAux; varying vec3 vTint,vAt; varying vec2 vPic; flat varying float vHs; float hK=0.,hLit=0.;')
        .replace('#include <map_fragment>', `hK=floor(vAux.y+.5); vec3 hc=vTint; if(vAux.x<254.5){ vec4 px=texture(uPic,vec3(vPic,floor(vAux.x+.5))); if(hK>1.5&&hK<2.5&&px.a<.45) discard; hc*=px.rgb; }
          hc*=.9+.2*vHs; float low=smoothstep(1.3,0.,vAt.y); hc*=1.-.22*low; vec3 fn=normalize(cross(dFdx(vAt),dFdy(vAt))), cell=floor(vAt*vec3(.45,.35,.45)*step(abs(fn),vec3(.7))+.137)+floor(fn*1.4+.5)*3.; float lamp=fract(sin(dot(cell+vHs,vec3(12.9,78.2,37.7)))*43758.5); hLit=hK>.5&&hK<1.5?step(.45,lamp):0.;
          if(hK>3.5){ float lm=dot(hc,vec3(.3,.59,.11)); hLit=.8*step(abs(fn.y),.3)*smoothstep(.06,.03,lm)*step(.5,lamp); } diffuseColor.rgb=hc;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vAux.z/255.;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vAux.w/255.;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=uNight*(hLit*vec3(1.1,.68,.3)+(hK>2.5&&hK<3.5?vec3(2.2,1.6,.9):vec3(0.)));');
    };
  }));
  const homes = {}; for (const [id, h] of Object.entries(ix.homes)) homes[id] = { mat: [mats[h.set], mats[h.far || 'c']], size: h.size, lods: h.lods.map(([at, n, m]) => { const g = new THREE.BufferGeometry(); let o = at; const take = (A, k, c, norm) => { const a = new A(buf, o, k); o += k * A.BYTES_PER_ELEMENT; return new THREE.BufferAttribute(a, c, norm); }; g.setAttribute('position', take(Float32Array, n * 3, 3)); g.setAttribute('uv', take(Float32Array, n * 2, 2)); g.setIndex(take(Uint32Array, m, 1)); const N = new Int8Array(buf, o, n * 4), f = new Float32Array(n * 3); o += n * 4; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) f[i * 3 + c] = N[i * 4 + c] / 127; g.setAttribute('normal', new THREE.BufferAttribute(f, 3)); g.setAttribute('aux', take(Uint8Array, n * 4, 4, true)); g.setAttribute('tint', take(Uint8Array, n * 4, 4, true)); g.computeBoundingSphere(); return g; }) };
  return (LIB = { homes, U });
}
const _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _s = new THREE.Sphere(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3();

export class Homes {
  // lots: [{ m (model), s (size), x, z, yaw }]
  constructor(scene, ground, lots, q) {
    this.sets = []; this.near = q.low ? 26 : q.parts > 600 ? 68 : 44; this.far = q.low ? 340 : 720; if (!LIB) return; const by = {}; for (const b of lots) if (b.m && LIB.homes[b.m]) (by[b.m] ||= []).push(b);
    for (const [id, L] of Object.entries(by)) { const H = LIB.homes[id], r = Math.hypot(...H.size) / 2, set = { r, all: L.map((b) => { const s = b.s || 1; return { x: b.x, y: ground.height(b.x, b.z) - 0.06, z: b.z, s, m: new THREE.Matrix4().compose(new THREE.Vector3(b.x, ground.height(b.x, b.z) - 0.06, b.z), _q.setFromAxisAngle(UP, b.yaw), ONE.setScalar(s)) }; }), im: H.lods.map((g, i) => { const m = new THREE.InstancedMesh(g, H.mat[i], L.length); m.frustumCulled = false; m.count = 0; m.castShadow = i === 0 || !q.low; m.receiveShadow = true; scene.add(m); return m; }), key: ['', ''] }; this.sets.push(set); }
  }
  night(on) { if (LIB) LIB.U.night.value = on ? 1 : 0; }
  update(cam) {
    _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const c = cam.position; for (const S of this.sets) {
      const L = [[], []]; S.all.forEach((h, i) => { const d = Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z) - S.r; if (d > this.far) return; _s.center.set(h.x, h.y + S.r * 0.4, h.z); _s.radius = S.r * 1.1 * h.s; if (d > 55 && !_f.intersectsSphere(_s)) return; const k = d < this.near * (S.im[0].count && h.was ? 1.08 : 1) ? 0 : 1; h.was = !k; L[k].push(i); });
      for (const k of [0, 1]) { const key = L[k].join(); if (key === S.key[k]) continue; S.key[k] = key; const im = S.im[k]; L[k].forEach((i, n) => im.setMatrixAt(n, S.all[i].m)); im.count = L[k].length; im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; }
    }
  }
}
