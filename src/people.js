import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

// People. Scanned-looking men in real clothes (Microsoft Rocketbox, MIT) and one
// athletic body (CC0) for the skin-tight power suit; see public/people. All of
// them hang on the same bones, so the same captured motion clips move them all.

export const BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
const NB = BONES.length, Q4 = NB * 4, newPose = () => { const p = new Float32Array(Q4 + 3); for (let i = 0; i < NB; i++) p[i * 4 + 3] = 1; return p; };
function mixPose(a, b, k) {
  for (let o = 0; o < Q4; o += 4) {
    const d = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3], s = d < 0 ? -k : k, r = 1 - k, x = a[o] * r + b[o] * s, y = a[o + 1] * r + b[o + 1] * s, z = a[o + 2] * r + b[o + 2] * s, w = a[o + 3] * r + b[o + 3] * s, l = 1 / (Math.hypot(x, y, z, w) || 1);
    a[o] = x * l; a[o + 1] = y * l; a[o + 2] = z * l; a[o + 3] = w * l;
  }
  for (let c = Q4; c < Q4 + 3; c++) a[c] += (b[c] - a[c]) * k; return a;
}
// the same quaternion product order as three.js, on a flat pose: turn bone i by q in its own space
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler();

let T = null; const W = {}; // the athletic body, and the dressed people by name
export const ready = () => !!T;
export async function loadPeople(base = '/people/') {
  const [g, meta, buf] = await Promise.all([new GLTFLoader().loadAsync(base + 'body.gltf'), fetch(base + 'clips.json').then((r) => r.json()), fetch(base + 'clips.bin').then((r) => r.arrayBuffer())]);
  const root = g.scene; root.updateMatrixWorld(true); const bones = {}; let body, eyes, brows; root.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) { if (o.geometry.attributes.position.count > 3000) body = o; else if (/eyebrow/i.test(o.name) || /eyebrow/i.test(o.parent.name)) brows = o; else eyes = o; } });
  const P = (n) => bones[n].getWorldPosition(new THREE.Vector3()), dims = { ankle: P('foot_l').y, wrist: Math.abs(P('hand_l').x), pelvis: P('pelvis').y, neck: P('neck_01').y, head: P('Head').y };
  // how each finger joint curls (the palm faces down in the bind pose)
  const curl = []; for (const s of ['l', 'r']) for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) for (let k = 1; k <= 3; k++) {
    const b = bones[`${f}_0${k}_${s}`], c = bones[`${f}_0${k + 1}_${s}`] || bones[`${f}_0${k + 1}_leaf_${s}`]; if (!b || !c) continue;
    const ax = P(c.name).sub(P(b.name)).normalize().cross(new THREE.Vector3(0, -1, 0)).normalize().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()); curl.push([b.name, ax, (f === 'thumb' ? [0.25, 0.55, 0.45] : [1, 1.25, 0.8])[k - 1], b.quaternion.clone()]);
  }
  eyes.geometry.computeBoundingBox(); dims.eye = (eyes.geometry.boundingBox.min.y + eyes.geometry.boundingBox.max.y) / 2; const ex = eyes.geometry.boundingBox.max.x;
  const sk = body.skeleton; T = { root, dims, curl, suit: body.geometry, bind: body.bindMatrix.clone(), bones: sk.bones.map((b) => b.name), inv: sk.boneInverses.map((m) => m.clone()), up: Object.fromEntries(sk.bones.map((b) => [b.name, b.parent?.name])), normal: body.material.normalMap, body: body.name, eyes: eyes.name, brows: brows?.name, meta, data: new Int16Array(buf), pelvis0: bones.pelvis.position.clone(), rootQ: bones.pelvis.parent.getWorldQuaternion(new THREE.Quaternion()), ex, hip: P('thigh_l').y };
  for (const c of Object.values(meta.clips)) c.dur = (c.n - 1) / meta.fps; neutral(T); await loadWho(base + 'who/').catch((e) => console.warn('who', e)); return T;
}
// ---- dressed people ----
// Their bodies come in another rest pose and size. Each gets its own skeleton with
// our bone names, turned limb by limb so that our clips fit it as they are.
const LIMB = { upperarm: 'lowerarm', lowerarm: 'hand', hand: 'middle_01', thigh: 'calf', calf: 'foot' };
const after = (n) => { const m = /^(.*)_([lr])$/.exec(n); if (!m) return null; const [, b, s] = m; if (LIMB[b]) return `${LIMB[b]}_${s}`; const f = /^(index|middle|ring|pinky|thumb)_0([12])$/.exec(b); return f ? `${f[1]}_0${+f[2] + 1}_${s}` : null; };
async function loadWho(base) {
  const ix = await (await fetch(base + 'index.json')).json(), V = THREE.Vector3, Q = THREE.Quaternion, tl = new THREE.TextureLoader(), mine = {}; T.root.updateMatrixWorld(true); T.root.traverse((o) => { if (o.isBone) mine[o.name] = { p: o.getWorldPosition(new V()), q: o.getWorldQuaternion(new Q()), up: o.parent?.isBone ? o.parent.name : null }; });
  const tex = (f, srgb) => { const t = tl.load(base + f); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  await Promise.all(Object.entries(ix.who).map(async ([id, w]) => {
    const buf = await (await fetch(`${base}${id}.bin`)).arrayBuffer(), { n, i: ni } = w, g = new THREE.BufferGeometry(); let o = 0; const take = (A, k, c, norm) => { const a = new A(buf.slice(o, o + k * A.BYTES_PER_ELEMENT)); o += k * A.BYTES_PER_ELEMENT; return new THREE.BufferAttribute(a, c, norm); };
    g.setAttribute('position', take(Float32Array, n * 3, 3)); g.setAttribute('uv', take(Float32Array, n * 2, 2)); g.setIndex(take(Uint16Array, ni, 1)); g.setAttribute('normal', take(Int8Array, n * 4, 4, true)); const N3 = new Float32Array(n * 3), nn = g.attributes.normal; for (let i = 0; i < n; i++) N3.set([nn.getX(i), nn.getY(i), nn.getZ(i)], i * 3); g.setAttribute('normal', new THREE.BufferAttribute(N3, 3)); g.setAttribute('skinIndex', take(Uint8Array, n * 4, 4)); g.setAttribute('skinWeight', take(Uint8Array, n * 4, 4, true));
    const root = new THREE.Group(), rig = new THREE.Bone(); rig.name = 'root'; rig.quaternion.copy(T.rootQ); root.add(rig); const J = {}, B = {}; for (const k in w.j) J[k] = new V(...w.j[k]);
    const order = []; { const left = new Set(ix.bones); while (left.size) { let moved = 0; for (const k of left) { const u = mine[k].up; if (k === 'pelvis' || !left.has(u)) { order.push(k); left.delete(k); moved = 1; } } if (!moved) break; } }
    for (const k of order) {
      const b = (B[k] = new THREE.Bone()); b.name = k; const D = new Q(), nx = after(k); if (nx && J[nx]) { const a = mine[nx].p.clone().sub(mine[k].p).normalize(), c = J[nx].clone().sub(J[k]).normalize(); D.setFromUnitVectors(a, c); } else if (/^thumb_03|^(index|middle|ring|pinky)_03/.test(k)) D.copy(B[mine[k].up].D); else if (/^(foot|ball)_/.test(k)) { const s = k.slice(-1), a = mine['ball_' + s].p.clone().sub(mine['foot_' + s].p), c = J['ball_' + s].clone().sub(J['foot_' + s]); D.setFromAxisAngle(new V(0, 1, 0), Math.atan2(c.x, c.z) - Math.atan2(a.x, a.z)); }
      b.D = D; b.W = D.clone().multiply(mine[k].q); const up = k === 'pelvis' ? null : B[mine[k].up], uq = (up ? up.W : T.rootQ).clone().invert(); b.quaternion.copy(uq).multiply(b.W); b.position.copy(J[k]).sub(up ? J[mine[k].up] : new V()).applyQuaternion(uq); (up || rig).add(b);
    }
    g.clearGroups(); const mats = w.g.map(([from, count, name], i) => { g.addGroup(from, count, i); const see = name === 'opacity'; return new THREE.MeshStandardMaterial({ name, map: tex(`${id}_${name}.jpg`, true), normalMap: see ? null : tex(`${id}_${name}_n.jpg`), roughness: name === 'head' ? 0.62 : name === 'helmet' ? 0.35 : 0.86, envMapIntensity: 0.7, side: see ? THREE.DoubleSide : THREE.FrontSide, opacity: see ? 0.35 : 1, transparent: see }); });
    const mesh = new THREE.SkinnedMesh(g, mats); mesh.name = 'body'; root.add(mesh); root.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(ix.bones.map((k) => B[k])), new THREE.Matrix4()); for (const k of order) { delete B[k].D; delete B[k].W; }
    W[id] = { id, root, mats, body: 'body', eyes: '', brows: '', curl: T.curl, rootQ: T.rootQ, pelvis0: B.pelvis.position.clone(), hip: J.thigh_l.y, dims: T.dims }; neutral(W[id]);
  }));
}
// where every bone points when standing to attention, arms straight down: poses written in angles start here
function neutral(t) {
  const b = {}, V = THREE.Vector3, down = new V(0, -1, 0); t.root.updateMatrixWorld(true); t.root.traverse((o) => { if (o.isBone) b[o.name] = o; }); const at = (n) => b[n].getWorldPosition(new V()), N = (t.N = {});
  for (const n of BONES) { const q = b[n].getWorldQuaternion(new THREE.Quaternion()), m = /^(upperarm|lowerarm|hand|thigh|calf)_([lr])$/.exec(n); if (m) { const d = at(after(n)).sub(at(n)).normalize(); q.premultiply(new THREE.Quaternion().setFromUnitVectors(d, down)); } N[n] = q; }
}
// a body pose from joint angles in radians (x bends forward and back, z out to the side), as bone turns
const _wq = {}, _eu = new THREE.Euler(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(); for (const n of BONES) _wq[n] = new THREE.Quaternion();
const UPB = { pelvis: null, spine_01: 'pelvis', spine_02: 'spine_01', spine_03: 'spine_02', neck_01: 'spine_03', Head: 'neck_01' }; for (const s of ['l', 'r']) Object.assign(UPB, { ['clavicle_' + s]: 'spine_03', ['upperarm_' + s]: 'clavicle_' + s, ['lowerarm_' + s]: 'upperarm_' + s, ['hand_' + s]: 'lowerarm_' + s, ['thigh_' + s]: 'pelvis', ['calf_' + s]: 'thigh_' + s, ['foot_' + s]: 'calf_' + s, ['ball_' + s]: 'foot_' + s });
export function posed(t, g, out) {
  const v = (k) => g[k] || 0, A = { pelvis: [v('pelvisX'), v('pelvisY'), v('pelvisZ')], neck_01: [v('neckX') * 0.5, v('neckY') * 0.5, v('neckZ') * 0.5], Head: [v('neckX') * 0.5, v('neckY') * 0.5, v('neckZ') * 0.5] }; for (const n of ['spine_01', 'spine_02', 'spine_03']) A[n] = [v('spineX') / 3, v('spineY') / 3, v('spineZ') / 3];
  for (const s of ['l', 'r']) { const k = s === 'l' ? 1 : -1, hi = Math.max(0, -Math.cos(v(s + 'Sh')) * Math.cos(v(s + 'ShZ')) + 0.15); Object.assign(A, { ['clavicle_' + s]: [0, 0, k * hi * 0.35], ['upperarm_' + s]: [v(s + 'Sh'), v(s + 'ShY'), v(s + 'ShZ') - k * hi * 0.35], ['lowerarm_' + s]: [v(s + 'El'), 0, 0], ['hand_' + s]: [v(s + 'Wr'), 0, 0], ['thigh_' + s]: [v(s + 'Hip'), 0, v(s + 'HipZ')], ['calf_' + s]: [Math.max(0, v(s + 'Kn')), 0, 0], ['foot_' + s]: [v(s + 'An'), 0, 0], ['ball_' + s]: [v(s + 'Toe'), 0, 0] }); }
  BONES.forEach((n, i) => { const u = UPB[n]; _wq[n].setFromEuler(_eu.set(...(A[n] || [0, 0, 0]))); if (u) _wq[n].premultiply(_wq[u]); _qa.copy(_wq[n]).multiply(t.N[n]); if (u) _qb.copy(_wq[u]).multiply(t.N[u]); else _qb.copy(t.rootQ); _qb.invert().multiply(_qa).normalize().toArray(out, i * 4); });
  _v.set(v('bodyX'), v('bodyY'), 0).applyQuaternion(_qb.copy(t.rootQ).invert()); out[Q4] = _v.x; out[Q4 + 1] = _v.y; out[Q4 + 2] = _v.z; return out;
}
export const clip = (n) => T.meta.clips[n];
function sample(name, t, out) {
  const c = T.meta.clips[name], st = T.meta.stride, D = T.data, last = c.n - 1; let f = t * T.meta.fps; f = c.loop ? ((f % last) + last) % last : Math.min(Math.max(f, 0), last);
  const i = Math.min(Math.floor(f), last - 1), k = f - i, a = (c.at + i) * st, b = a + st;
  for (let o = 0; o < Q4; o += 4) { const x = D[a + o] + (D[b + o] - D[a + o]) * k, y = D[a + o + 1] + (D[b + o + 1] - D[a + o + 1]) * k, z = D[a + o + 2] + (D[b + o + 2] - D[a + o + 2]) * k, w = D[a + o + 3] + (D[b + o + 3] - D[a + o + 3]) * k, l = 1 / (Math.hypot(x, y, z, w) || 1); out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l; }
  for (let o = Q4; o < Q4 + 3; o++) out[o] = (D[a + o] + (D[b + o] - D[a + o]) * k) / 8000; return out;
}

// ---- clothes ----
// look: { skin, hair, top, under, pants, shoe, kind } kind: 0 T-shirt, 1 shirt with rolled sleeves,
// 2 suit and tie, 3 long kurta, 4 power suit (top/under are its two colours, mark 0..2)
const C3 = (h) => new THREE.Color(h);
// the ring of the athletic neck just below the jaw: middle (z), half width, half depth
function ring() {
  if (T.ring) return T.ring; const a = T.suit.attributes.position, y0 = T.dims.neck; let x = 0, z0 = 9, z1 = -9; for (let i = 0; i < a.count; i++) { const y = a.getY(i) - y0; if (y < 0.082 || y > 0.112 || Math.abs(a.getX(i)) > 0.1) continue; const z = a.getZ(i); x = Math.max(x, Math.abs(a.getX(i))); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x = Math.min(0.076, Math.max(0.066, x)); const c = z0 + x * 1.04; return (T.ring = new THREE.Vector3(c, x, x * 1.04));
}
function dress(look, baked) {
  const d = T.dims, power = look.kind === 4, m = new THREE.MeshStandardMaterial({ roughness: 0.8, normalMap: T.normal, normalScale: new THREE.Vector2(power ? 1 : 0.35, power ? 1 : 0.35), envMapIntensity: 0.8 });
  m.defines = { ...(baked ? { BAKED: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uD: { value: new THREE.Vector4(d.ankle, d.wrist, d.pelvis, d.neck) }, uH: { value: new THREE.Vector2(d.head, d.eye) }, uSkin: { value: C3(look.skin) }, uHair: { value: C3(look.hair) }, uTop: { value: C3(look.top) }, uUnder: { value: C3(look.under ?? 0xf0ece0) }, uPants: { value: C3(look.pants) }, uShoe: { value: C3(look.shoe) }, uKind: { value: look.kind }, uMark: { value: look.mark || 0 }, uRing: { value: power ? ring() : new THREE.Vector3(0, 1, 1) } });
    const regions = `float ax=abs(p.x), ankle=uD.x, wrist=uD.y, pelvis=uD.z, neck=uD.w; float arm=step(.215,ax)*step(neck-.34,p.y), leg=(1.-arm)*step(p.y,pelvis-.02), head=step(neck+.03,p.y)*(1.-arm), torso=(1.-arm)*(1.-leg)*(1.-head);
      float slv=uKind<.5?.43:uKind<1.1?.56:uKind>3.5?9.:wrist-.015; float sleeve=arm*step(ax,slv); float scalp=head*max(smoothstep(uH.y+.052,uH.y+.07,p.y+min(0.,p.z-.06)*-.35),step(uH.y-.045,p.y)*smoothstep(.0,-.02,p.z-(p.y-uH.y)*.2)); float sole=step(p.y,.02), boot=leg*step(p.y,ankle+(uKind>3.5?.26:.02));`;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vBP,vBN; uniform vec4 uD; uniform vec2 uH; uniform float uKind; uniform vec3 uRing;
      #ifdef BAKED
      attribute vec3 bp,bn;
      #endif
      float hsh(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef BAKED
      vec3 p=bp; vBN=bn;
      #else
      vec3 p=position; vBN=normal;
      #endif
      vBP=p; ${regions}
      if(uKind<3.5){ float lo=step(pelvis-(uKind>2.5?.42:uKind>1.5?.14:.07),p.y); float shirt=max(max(torso,sleeve),leg*lo*step(.0,1.-head)); float out1=shirt*(uKind>1.5?.017:.011)+leg*(1.-boot)*(.011+.014*smoothstep(pelvis-.2,ankle,p.y)); out1+=shirt*leg*lo*(uKind>2.5?.035*smoothstep(pelvis,pelvis-.42,p.y):.008);
        out1+=.003*sin(p.y*70.+p.x*30.)*(shirt+leg)*.5; transformed+=normal*out1; transformed+=normal*scalp*(.016+.012*hsh(floor(p*90.))*step(uH.y+.05,p.y)); transformed+=normal*boot*.008; }
      else { transformed+=normal*boot*.009; vec2 q=vec2(p.x,p.z-uRing.x)/uRing.yz; float l=length(q); if(l>1.) transformed.xz-=(q-q/l)*uRing.yz*smoothstep(neck+.012,neck+.058,p.y)*step(ax,.2); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBP,vBN; uniform vec4 uD; uniform vec2 uH; uniform float uKind,uMark; uniform vec3 uSkin,uHair,uTop,uUnder,uPants,uShoe; float gR=.8,gGlow=0.; float fr0(float z){ return step(0.,z); }
      float bd(float x,float w){ return 1.-smoothstep(w*.6,w,abs(x)); }
      float nh(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); } float nn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(nh(i),nh(i+vec3(1,0,0)),f.x),mix(nh(i+vec3(0,1,0)),nh(i+vec3(1,1,0)),f.x),f.y),mix(mix(nh(i+vec3(0,0,1)),nh(i+vec3(1,0,1)),f.x),mix(nh(i+vec3(0,1,1)),nh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 p=vBP, c=uSkin; ${regions} float rim=neck+.092-.03*smoothstep(-.02,.06,p.z); if(uKind>3.5&&ax<.2&&p.y>rim) discard; float fr=step(0.,p.z), wv=.9+.2*nn(p*vec3(26.,9.,26.)), weave=.94+.12*step(.5,fract(p.y*260.));
      c*=1.-.22*bd(p.y-(uH.y-.075),.008)*fr*step(ax,.026)*head; c=mix(c,c*vec3(1.12,.82,.8),bd(p.y-(uH.y-.078),.014)*fr*step(ax,.024)*head); gR=.55;
      if(uKind<3.5){
        float drop=uKind>2.5?.42:uKind>1.5?.14:.07, shirt=max(max(torso,sleeve),leg*step(pelvis-drop,p.y)); vec3 pc=uPants*wv*weave; c=mix(c,pc,leg*(1.-step(pelvis-drop,p.y))); gR=mix(gR,.92,max(leg,shirt));
        vec3 t=uTop*wv*weave; float vn1=fr*(1.-arm);
        if(uKind>1.5&&uKind<2.5){ float v=vn1*step(ax,.012+max(0.,p.y-(pelvis+.17))*.23)*step(pelvis+.17,p.y); t=mix(t,uUnder,v); t=mix(t,vec3(.3,.03,.04),v*step(ax,.014+.012*smoothstep(neck-.05,pelvis+.1,p.y))); t=mix(t,uTop*.5,bd(ax-(.012+max(0.,p.y-(pelvis+.17))*.23),.007)*vn1*step(pelvis+.17,p.y)); t=mix(t,uTop*.35,vn1*bd(p.x-.004,.004)*step(p.y,pelvis+.17)); t=mix(t,uUnder,arm*step(wrist-.03,ax)); gR=mix(gR,.7,shirt); }
        else { t=mix(t,uUnder*.9,uKind<.5?0.:vn1*bd(ax,.011)*step(uKind>2.5?pelvis+.12:0.,p.y)*.5); t=mix(t,uTop*.6,vn1*bd(ax,.0035)*step(.5,uKind)); t=mix(t,uTop*.7,bd(p.y-(neck+.012),.018)*(1.-arm)); t=mix(t,uTop*.72,arm*bd(ax-slv,.02)); }
        c=mix(c,t,shirt); c=mix(c,vec3(.04,.03,.025),(1.-arm)*bd(p.y-(pelvis-.0),.016)*step(uKind,1.5)*0.);
        c=mix(c,uShoe,boot); c=mix(c,vec3(.75),boot*sole*step(uKind,.9)); gR=mix(gR,.6,boot);
        vec3 hr=uHair*(.6+.8*nn(p*vec3(160.,40.,160.))); c=mix(c,hr,scalp); gR=mix(gR,.62,scalp); c*=1.-.18*(1.-scalp)*head*smoothstep(uH.y-.05,uH.y-.12,p.y)*fr*step(.4,uMark);
      } else { // power suits: two tones, piping, a face covering and an own mark
        float body=(1.-arm)*(1.-head), seat=uMark<.5?.035+max(0.,p.y-pelvis)*.16:uMark<1.5?.098-.05*smoothstep(pelvis+.1,neck-.1,p.y):.03+abs(fract(p.y*3.1)-.5)*.14; float side=smoothstep(.0,.004,ax-seat-.045);
        vec3 t=mix(uTop,uUnder,body*side*(uMark>1.5?1.:step(p.y,neck-.1))); t=mix(t,uUnder,arm*max(step(wrist-.13,ax),step(ax,wrist-.2)*step(wrist-.3,ax)*step(1.5,uMark))); t=mix(t,uUnder,boot); if(uMark<.5) t=mix(t,uUnder,smoothstep(.0,.004,p.y-(neck-.075+ax*.28))*(1.-head*.0)*(1.-arm*step(.3,ax)));
        // cloth: a fine hexagon weave on the panels, ribs where the body bends, a soft sheen at the edges
        vec2 hq=vec2(atan(p.z,ax)*.14+ax*arm,p.y*(1.-arm)+p.z*arm)*210.; vec2 hs=vec2(1.,1.7320508), ha=mod(hq,hs)-hs*.5, hb=mod(hq-hs*.5,hs)-hs*.5, hg=dot(ha,ha)<dot(hb,hb)?ha:hb; hg=abs(hg); float hx=.5-max(dot(hg,hs*.5),hg.x), hexe=smoothstep(.02,.1,hx), fine=smoothstep(3.,.9,length(vViewPosition));
        float rib=leg*bd(p.y-(pelvis-.43),.055)*step(0.,p.z)+arm*bd(ax-.47,.04)+body*(1.-leg)*step(.1,ax)*bd(p.y-(pelvis+.2),.09); t*=mix(1.,.72+.36*hexe,fine*.8); t*=1.-.35*min(1.,rib)*step(.5,fract((arm>.5?ax:p.y)*95.));
        float armour=boot*step(ankle+.05,p.y)*step(.0,p.z)*step(ax,.2)*.8+arm*step(wrist-.115,ax)*step(ax,wrist-.02); // shin guards and gauntlets
        float pec=fr0(p.z)*body*(bd(p.y-(neck-.285+.35*max(0.,ax-.03)),.0035)*step(ax,.15)*step(.02,ax)+bd(ax,.002)*step(pelvis+.1,p.y)*step(p.y,neck-.25)+bd(p.y-(pelvis+.2),.0025)*step(ax,.07)+bd(p.y-(pelvis+.29),.0025)*step(ax,.075)); t*=1.-.6*min(1.,pec);
        float belt=body*bd(p.y-(pelvis+.065-.03*step(0.,p.z)*(1.-min(1.,ax*9.))),.02), buckle=belt*fr0(p.z)*step(ax,.034);
        float pipe=body*bd(ax-seat-.047,.0042)*step(p.y,neck-.1)*step(pelvis+.09,p.y)+arm*(bd(ax-(wrist-.132),.005)+bd(ax-(wrist-.015),.004))+leg*bd(p.y-(ankle+.262-.04*step(0.,p.z)*smoothstep(.16,.09,ax)),.005)+leg*bd(p.z+.004,.0035)*step(.06,ax)*step(ankle+.27,p.y)*step(uMark,1.5);
        pipe=max(pipe,bd(p.y-rim+.005,.0035)*step(ax,.2)); c=t; c=mix(c,uUnder*.6,belt); gR=mix(.5,.62,hexe); gR=mix(gR,.3,armour); c=mix(c,mix(uUnder*1.8+.02,vec3(.5,.31,.06),step(.5,uMark)*step(uMark,1.5)),armour*.75); gR=mix(gR,.42,belt);
        vec2 e=vec2(p.x,p.y-(neck-.175)); float mk=0.; if(uMark<.5) mk=max(bd(length(e)-.036,.0045),max(bd(e.x,.0035),max(bd(e.x*.5+e.y*.866,.0035),bd(e.x*.5-e.y*.866,.0035)))*step(length(e),.058)); else if(uMark<1.5) mk=max(step(abs(e.y-(.03-abs(e.x)*.5)),.013*(1.-abs(e.x)*7.))*step(abs(e.x),.125),step(abs(e.y+.004-(.03-abs(e.x)*.9)),.008*(1.-abs(e.x)*13.))*step(abs(e.x),.07)); else { float z1=e.x+e.y*.35; mk=step(abs(z1-(e.y>0.?-.012:.012)),.016*(1.-abs(e.y)*11.))*step(abs(e.y),.085); }
        mk*=fr0(p.z)*body*(1.-leg); float shine=max(max(pipe,mk),buckle); gGlow=max(pipe*.8,mk*1.1); c=mix(c,uMark<.5?vec3(.42,.95,.85):uMark<1.5?vec3(.95,.6,.12):vec3(1.,.38,.05),shine); gR=mix(gR,.25,shine);
      }
      diffuseColor.rgb=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*gGlow*.4; if(uKind>3.5){ float rim=pow(1.-max(dot(normalize(vViewPosition),normal),0.),3.); totalEmissiveRadiance+=uTop*rim*.12; }');
  };
  m.customProgramCacheKey = () => 'person' + (baked ? 'b' : ''); return m;
}
let eyeM, browM;
function smallParts(root, look) {
  eyeM ||= (() => { const m = new THREE.MeshStandardMaterial({ roughness: 0.18 }); m.onBeforeCompile = (s) => { s.uniforms.uX = { value: T.ex }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvN0=normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vN0;').replace('#include <color_fragment>', 'float q=normalize(vN0).z; diffuseColor.rgb=mix(vec3(.72,.69,.66),vec3(.13,.06,.025),smoothstep(.87,.89,q)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.004),smoothstep(.955,.965,q));'); }; return m; })(); browM ||= new THREE.MeshStandardMaterial({ color: 0x0d0907, roughness: 0.9 });
  root.traverse((o) => { if (!o.isSkinnedMesh || o.name === T.body) return; if (o.name === T.eyes) { o.material = eyeM; o.visible = look.kind !== 4; } else { o.material = browM; o.visible = look.kind !== 4 || look.mark !== 0; } });
}

// ---- looks ----
// who: one of the dressed people; pw: the power whose suit they wear (it goes on the same person)
const CLASS = [['male_adult_15', 'delivery_male_01', 'construction_male_01'], ['male_adult_12', 'male_adult_17', 'male_adult_16'], ['business_male_05', 'business_male_04']];
const pick = (a, n) => a[((n % a.length) + a.length) % a.length];
export const looks = (cls, n) => ({ who: pick(CLASS[cls] || CLASS[1], n), n });
export const WHO = CLASS;
export const dressed = (id) => W[id]; // a dressed person's own skeleton, body and cloth (for crowds)
// the people a player can be
export const CHARS = [['Arjun', 'zepam'], ['Kabir', 'male_adult_17'], ['Veer', 'male_adult_16'], ['Rohan', 'male_adult_15'], ['Vikram', 'business_male_05'], ['Dev', 'business_male_04'], ['Sameer', 'delivery_male_01'], ['Bala', 'construction_male_01']].map(([name, who]) => ({ name, who }));
export const charLook = (ch, pw = -1) => ({ who: (CHARS[ch] || CHARS[0]).who, pw });
// THREADLINE: deep teal and carbon; SKYWARD: black and gold, with a cape; VOLT: pearl and burnt orange
const SUIT = [{ top: 0x0b6f66, under: 0x101318 }, { top: 0x0e1015, under: 0x262a33 }, { top: 0xd5dae0, under: 0x16181d }], NONE = new THREE.MeshBasicMaterial({ visible: false });
const suitLook = (pw) => ({ kind: 4, mark: pw, skin: 0x875638, hair: 0x0b0806, pants: 0x101318, shoe: 0x101318, ...SUIT[pw] });
// The suit is the athletic body, hung on this person's own bones and cut off at
// the collar; their own head stays, so it is plainly still them.
const BACK = 0.04, DOWN = 0.008;
// their own head sits a little further back and lower, in the middle of the collar
function settle(mesh) {
  const k = mesh.skeleton, n = {}, v = (x) => new THREE.Vector3().setFromMatrixPosition(k.boneInverses[n[x]].clone().invert()); k.bones.forEach((b, i) => (n[b.name] = i)); if (n.Head === undefined || n.upperarm_l === undefined) return;
  const H = v('Head'), P = v('pelvis'), up = H.clone().sub(P), s = up.length() / (T.dims.head - T.dims.pelvis), left = v('upperarm_l').sub(v('upperarm_r')), f = left.cross(up).normalize(); up.normalize(); const d = f.multiplyScalar(-BACK * s).addScaledVector(up, -DOWN * s), M = new THREE.Matrix4().makeTranslation(d.x, d.y, d.z);
  mesh.bind(new THREE.Skeleton(k.bones, k.boneInverses.map((m, i) => (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/.test(k.bones[i].name) ? m : m.clone().multiply(M)))), mesh.bindMatrix);
}
// under a suit the skin below the jaw is left out: that collar is higher than the one on the jacket
function collar(t, g) {
  if (t.high) return t.high; const I = g.index.array, P = g.attributes.position, q = (t.high = new THREE.BufferGeometry()), out = [];
  for (const k in g.attributes) q.setAttribute(k, g.attributes[k]);
  for (const { start, count, materialIndex } of g.groups) { const n = out.length; for (let i = start; i < start + count; i += 3) if (Math.min(P.getY(I[i]), P.getY(I[i + 1]), P.getY(I[i + 2])) > 1.55 || !materialIndex) out.push(I[i], I[i + 1], I[i + 2]); q.addGroup(n, out.length - n, materialIndex); }
  q.setIndex(out); q.boundingSphere = g.boundingSphere; return q;
}
function wear(root, pw, baked) {
  const b = {}; root.traverse((o) => { if (o.isBone) b[o.name] = o; }); const find = (n) => { while (n && !b[n]) n = T.up[n]; return b[n] || b.pelvis; }, m = new THREE.SkinnedMesh(T.suit, dress(suitLook(pw), baked)); m.name = 'suit'; root.add(m); m.bind(new THREE.Skeleton(T.bones.map(find), T.inv), T.bind); return m;
}
// a cape hung from the shoulders: a small cloth that trails behind whatever the body does
const CW = 7, CL = 9;
class Cape {
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1, CW - 1, CL - 1); this.p = []; for (let i = 0; i < CW * CL; i++) this.p.push({ p: new THREE.Vector3(), o: new THREE.Vector3() }); this.m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x15110c, roughness: 0.62, side: THREE.DoubleSide, envMapIntensity: 0.9 })); this.m.material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;').replace('#include <color_fragment>', 'float ed=step(min(min(vC.x,1.-vC.x),vC.y),.028); diffuseColor.rgb=mix(gl_FrontFacing?vec3(.55,.3,.035):vec3(.012,.013,.018),vec3(.8,.5,.08),ed); diffuseColor.rgb*=.85+.3*fract(vC.x*90.);'); }; this.m.frustumCulled = false; this.m.castShadow = true; this.fresh = 1;
  }
  update(P, dt, wind) {
    const L = P.bone('upperarm_l', _a), R = P.bone('upperarm_r', _b), N = P.bone('neck_01', _c), C = P.bone('spine_03', _d); const side = _ca.subVectors(L, R).normalize(), up = _cb.subVectors(N, C).normalize(), back = _cc.crossVectors(up, side).normalize(); // away from the chest
    const at = (i, j, o) => { const u = i / (CW - 1) - 0.5, v = j / (CL - 1), w = 0.36 + v * 0.5; return o.copy(N).addScaledVector(up, 0.0 - Math.abs(u) * 0.1 - v * 1.16).addScaledVector(side, u * w).addScaledVector(back, 0.125 + (0.25 - u * u) * 0.12 + v * 0.1); };
    if (this.fresh || this.p[0].p.distanceToSquared(N) > 9) { this.was = null; this.fresh = 0; for (let j = 0; j < CL; j++) for (let i = 0; i < CW; i++) { const q = this.p[j * CW + i]; at(i, j, q.p); q.o.copy(q.p); } }
    if (this.was) { _ce.subVectors(N, this.was).multiplyScalar(0.86); for (const q of this.p) { q.p.add(_ce); q.o.add(_ce); } } (this.was ||= new THREE.Vector3()).copy(N);
    const n = Math.min(3, Math.max(1, Math.round(dt / 0.012))), h = Math.min(dt, 0.05) / n, t = performance.now() / 1000; for (let s = 0; s < n; s++) {
      for (let j = 1; j < CL; j++) for (let i = 0; i < CW; i++) { const q = this.p[j * CW + i]; _ce.subVectors(q.p, q.o).multiplyScalar(0.965); q.o.copy(q.p); q.p.add(_ce); const f = Math.sin(t * 5.3 + i * 0.9 + j * 0.6) * (0.6 + wind * 0.16); q.p.y -= 8.5 * h * h; q.p.addScaledVector(back, (1.4 + f) * h * h); q.p.addScaledVector(side, f * 0.5 * h * h); }
      for (let i = 0; i < CW; i++) at(i, 0, this.p[i].p);
      for (let k = 0; k < 6; k++) { for (let j = 0; j < CL; j++) for (let i = 0; i < CW; i++) { const A = this.p[j * CW + i]; if (i < CW - 1) this.tie(A, this.p[j * CW + i + 1], (0.36 + (j / (CL - 1)) * 0.5) / (CW - 1), j === 0); if (j < CL - 1) this.tie(A, this.p[(j + 1) * CW + i], 1.16 / (CL - 1), j === 0, true); } for (let j = 1; j < CL; j++) for (let i = 0; i < CW; i++) { const q = this.p[j * CW + i].p, d = _ce.subVectors(q, N).dot(back), w = 0.15 + (j < 5 ? 0.02 : 0.05); if (d < w) q.addScaledVector(back, w - d); } }
    }
    const a = this.m.geometry.attributes.position; for (let i = 0; i < CW * CL; i++) a.setXYZ(i, this.p[i].p.x, this.p[i].p.y, this.p[i].p.z); a.needsUpdate = true; this.m.geometry.computeVertexNormals();
  }
  tie(A, B, l, pinA) { _ce.subVectors(B.p, A.p); const d = _ce.length() || 1e-5, k = (d - l) / d; if (pinA) B.p.addScaledVector(_ce, -k); else { A.p.addScaledVector(_ce, k * 0.5); B.p.addScaledVector(_ce, -k * 0.5); } }
}
const _ca = new THREE.Vector3(), _cb = new THREE.Vector3(), _cc = new THREE.Vector3(), _ce = new THREE.Vector3();

export class Person {
  constructor(look) {
    this.group = new THREE.Group(); this.lean = new THREE.Group(); this.group.add(this.lean); this.T = look.who && W[look.who] ? W[look.who] : T; this.root = clone(this.T.root); this.lean.add(this.root); this.b = {}; this.pose = newPose(); this.from = newPose(); this.tmp = newPose(); this.name = 'idle'; this.t = Math.random() * 3; this.fade = 1; this.grip = 0.3; this.gripNow = -1;
    this.root.traverse((o) => { if (o.isBone) this.b[o.name] = o; if (o.isSkinnedMesh) { o.frustumCulled = false; if (o.name === this.T.body) { this.mesh = o; o.castShadow = true; o.receiveShadow = true; } } }); this.core = BONES.map((n) => this.b[n]); this.look(look); this.update(0);
  }
  look(l) { this.l = l; if (this.T !== T) { if (l.pw >= 0) { this.mesh.material = this.T.mats.map((m) => (m.name === 'body' || m.name === 'helmet' ? NONE : m)); settle(this.mesh); if (this.T.id === 'zepam') this.mesh.geometry = collar(this.T, this.mesh.geometry); this.suit = wear(this.root, l.pw); this.suit.frustumCulled = false; this.suit.castShadow = this.suit.receiveShadow = true; if (l.pw === 1) this.cape = new Cape(); } return; } this.mesh.material = dress(l.who ? { kind: 1, skin: 0x875638, hair: 0x0b0806, top: 0x4f7ea3, under: 0xffffff, pants: 0x2b3546, shoe: 0x2a1d14 } : l); smallParts(this.root, l); }
  play(name, rate = 1, blend = 0.18, restart) { this.rate = rate; if (name === this.name && !restart && !this.held) return; this.held = false; this.from.set(this.pose); this.fade = 0; this.blend = blend; const a = clip(this.name), b = clip(name); this.t = a?.speed && b.speed ? (this.t / a.dur) % 1 * b.dur : 0; this.name = name; }
  // a pose given as joint angles, eased into at `rate`
  hold(dt, g, rate) { posed(this.T, g, this.tmp); mixPose(this.pose, this.tmp, 1 - Math.exp(-rate * dt)); this.name = 'idle'; this.from.set(this.pose); this.fade = 0; this.blend = 0.22; this.held = true; this.apply(this.pose); }
  // adj: extra turns { bone: [x, y, z] } in body axes, applied after the clip
  update(dt, adj) {
    this.t += dt * (this.rate ?? 1); sample(this.name, this.t, this.tmp); if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.blend); const k = this.fade * this.fade * (3 - 2 * this.fade); this.pose.set(this.from); mixPose(this.pose, this.tmp, k); } else this.pose.set(this.tmp); this.apply(this.pose, adj);
  }
  apply(p, adj) {
    for (let i = 0; i < NB; i++) this.core[i].quaternion.fromArray(p, i * 4);
    _v.set(p[Q4], p[Q4 + 1], p[Q4 + 2]).applyQuaternion(T.rootQ); _v.x = _v.z = 0; _v.y *= this.T.hip / T.hip; _v.applyQuaternion(_q.copy(T.rootQ).invert()); this.b.pelvis.position.copy(this.T.pelvis0).add(_v);
    if (adj) for (const n in adj) { // body-space turn of a bone: R * parentWorld * local
      const b = this.b[n]; _q2.identity(); for (let o = b.parent; o && o !== this.root; o = o.parent) _q2.premultiply(o.quaternion); _q.copy(_q2).invert().multiply(new THREE.Quaternion().setFromEuler(_e.set(...adj[n]))).multiply(_q2); b.quaternion.premultiply(_q);
    }
    if (Math.abs(this.grip - this.gripNow) > 0.02) { this.gripNow = this.grip; for (const [n, ax, a, q0] of T.curl) this.b[n].quaternion.copy(q0).multiply(_q.setFromAxisAngle(ax, a * (Array.isArray(this.grip) ? 0 : this.grip))); }
  }
  bone(n, out) { return this.b[n].getWorldPosition(out); }
  dispose() { this.group.removeFromParent(); if (this.T === T) this.mesh.material.dispose(); else if (this.suit) this.suit.material.dispose(); if (this.cape) { this.cape.m.removeFromParent(); this.cape.m.geometry.dispose(); this.cape.m.material.dispose(); } this.root.traverse((o) => o.skeleton?.dispose?.()); }
}

// People frozen in one pose as plain meshes: drivers behind the wheel, riders on a bike.
const baked = {}, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Quaternion(), _w = new THREE.Quaternion();
export const turn = (b, R) => { b.parent.getWorldQuaternion(_w); b.quaternion.premultiply(_w.clone().invert().multiply(R).multiply(_w)); b.updateMatrixWorld(true); };
// bend two bones so the far end lands on a point; pole: which way the elbow or knee goes
export function reach(P, up, low, end, to, pole) {
  const U = P.b[up], L = P.b[low], E = P.b[end]; U.getWorldPosition(_a); L.getWorldPosition(_b); E.getWorldPosition(_c); const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c); _d.subVectors(to, _a); const d = Math.min(_d.length(), (l1 + l2) * 0.998), x = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); _d.normalize(); const side = pole.clone().addScaledVector(_d, -pole.dot(_d)).normalize(), knee = _a.clone().addScaledVector(_d, x).addScaledVector(side, h);
  turn(U, _r.setFromUnitVectors(_b.sub(_a).normalize(), knee.clone().sub(_a).normalize())); L.getWorldPosition(_b); E.getWorldPosition(_c); turn(L, _r.setFromUnitVectors(_c.sub(_b).normalize(), to.clone().sub(_b).normalize()));
}
function bake(key, look, pose) {
  if (!T) return null; const t = (look.who && W[look.who]) || T; key += (t.id || '') + (look.pw ?? '');
  if (!baked[key]) {
    const P = new Person(look), G = (baked[key] = { parts: [] }), v = new THREE.Vector3(); pose(P); P.group.updateMatrixWorld(true); const hip = P.bone('pelvis', new THREE.Vector3()); G.head = P.bone('Head', new THREE.Vector3()).sub(hip); t.root.updateMatrixWorld(true); G.headQ = P.b.Head.getWorldQuaternion(new THREE.Quaternion()).multiply(t.root.getObjectByName('Head').getWorldQuaternion(new THREE.Quaternion()).invert());
    P.root.traverse((o) => { if (!o.isSkinnedMesh || (t !== T && o.name !== t.body && o.name !== 'suit')) return; const own = t === T || o.name === 'suit'; const g0 = o.geometry, n = g0.attributes.position.count, p = new Float32Array(n * 3); o.skeleton.update(); for (let i = 0; i < n; i++) { v.fromBufferAttribute(g0.attributes.position, i); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld).sub(hip); p.set([v.x, v.y, v.z], i * 3); }
      const g = new THREE.BufferGeometry(); g.setIndex(g0.index); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', g0.attributes.uv); if (own) { g.setAttribute('bp', g0.attributes.position); g.setAttribute('bn', g0.attributes.normal); } for (const q of g0.groups) g.addGroup(q.start, q.count, q.materialIndex); if (own) g.computeVertexNormals(); else { const N = new Float32Array(n * 3), u = new THREE.Vector3(), A = g0.attributes; for (let i = 0; i < n; i++) { u.fromBufferAttribute(A.normal, i).multiplyScalar(0.01); v.fromBufferAttribute(A.position, i).add(u); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld).sub(hip); N.set([(v.x - p[i * 3]) * 100, (v.y - p[i * 3 + 1]) * 100, (v.z - p[i * 3 + 2]) * 100], i * 3); } g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); } g.computeBoundingSphere(); G[o.name] = g; }); P.dispose();
  }
  const G = baked[key], m = new THREE.Mesh(G[t.body], t === T ? dress(look, true) : G.suit ? t.mats.map((q) => (q.name === 'body' || q.name === 'helmet' ? NONE : q)) : t.mats); if (G.suit) { const s = new THREE.Mesh(G.suit, dress(suitLook(look.pw), true)); s.castShadow = true; s.userData.keep = true; m.add(s); } m.userData.keep = t === T; m.userData.shared = t !== T; m.castShadow = true; m.userData.head = G.head; m.userData.headQ = G.headQ; if (t === T) for (const [k, M] of [[T.eyes, eyeM], [T.brows, browM]]) if (G[k]) { const e = new THREE.Mesh(G[k], M); e.userData.shared = true; m.add(e); } return m;
}
// feet: how far below and ahead of the hips the soles may reach, so that nothing pokes through the floor
export const driver = (look, grips, feet) => bake('drive' + (grips ? grips[0].map((x) => x.toFixed(2)) : '') + (feet || ''), look, (P) => { P.name = 'drive'; P.t = 0.4; P.grip = 0.85; P.update(0, { spine_01: [-0.1, 0, 0], thigh_l: [-0.12, 0.08, 0], thigh_r: [-0.12, -0.08, 0], calf_l: [-0.5, 0, 0], calf_r: [-0.42, 0, 0], foot_l: [0.2, 0, 0], foot_r: [0.2, 0, 0] });
  if (feet) { P.group.updateMatrixWorld(true); const h = P.bone('pelvis', new THREE.Vector3()); for (const [k, s] of [['l', 1], ['r', -1]]) { reach(P, 'thigh_' + k, 'calf_' + k, 'foot_' + k, new THREE.Vector3(h.x + s * 0.11, h.y + feet[0], h.z + feet[1] - (k === 'l' ? 0.05 : 0)), new THREE.Vector3(s * 0.12, 1, 0.1)); const f = P.b['foot_' + k], a = f.getWorldPosition(new THREE.Vector3()), b = P.b['ball_' + k].getWorldPosition(new THREE.Vector3()).sub(a).normalize(); turn(f, new THREE.Quaternion().setFromUnitVectors(b, new THREE.Vector3(s * 0.08, 0.45, 0.85).normalize())); } }
  if (grips) { // hands on the rim, palms inwards
    P.group.updateMatrixWorld(true); const hip = P.bone('pelvis', new THREE.Vector3()); grips.forEach((g, i) => { const k = i ? 'r' : 'l', s = i ? -1 : 1, to = new THREE.Vector3(...g).add(hip), h = P.b['hand_' + k], f = new THREE.Vector3(), o = new THREE.Vector3(); reach(P, 'upperarm_' + k, 'lowerarm_' + k, 'hand_' + k, to.clone().add(new THREE.Vector3(s * 0.035, -0.035, -0.075)), new THREE.Vector3(s * 0.5, -1, -0.1)); h.getWorldPosition(o); P.bone('middle_01_' + k, f).sub(o).normalize(); turn(h, new THREE.Quaternion().setFromUnitVectors(f, to.clone().sub(o).normalize())); });
  } });
// grip, peg: where the left hand and foot go, measured from the hips
export const rider = (look, grip, peg) => bake('ride', look, (P) => {
  P.name = 'idle'; P.t = 0; P.grip = 0.95; P.update(0, { pelvis: [0.34, 0, 0], spine_01: [0.14, 0, 0], spine_02: [0.12, 0, 0], neck_01: [-0.28, 0, 0], Head: [-0.24, 0, 0] }); P.group.updateMatrixWorld(true); const hip = P.bone('pelvis', new THREE.Vector3()), V = (s, [x, y, z]) => new THREE.Vector3(s * x, y, z).add(hip);
  for (const [k, s] of [['l', 1], ['r', -1]]) { reach(P, 'thigh_' + k, 'calf_' + k, 'foot_' + k, V(s, peg), new THREE.Vector3(s * 0.42, 0.35, 1)); reach(P, 'upperarm_' + k, 'lowerarm_' + k, 'hand_' + k, V(s, grip), new THREE.Vector3(s * 1, 0.25, -0.25)); }
});
