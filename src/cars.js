import * as THREE from 'three';
import { SPECS, PAINTS } from './specs.js';
import { Kit, canvasTex } from './kit.js';
import { wheel, Rig } from './wheels.js';
import { LUX, luxBody } from './lux.js';
import { driver, rider, looks, charLook } from './people.js';
import { cabin, cluster, GRIPS, LEGS, HELM, splitHelm, helmOn } from './cabin.js';

// The six vehicles you see: real models (public/cars/LICENSE.txt) prepared by
// tools/cars, standing on the game's own off-road tyres, axles and springs.

const RED = 0xb3261c, YEL = 0xe0a011, STEEL = 0x8d9296, BLK = 0x17181a;
// base: how bright the original paint is, so a new colour keeps its dirt and shading. hip: the driver's seat.
// head/tail lamps and plates are given as [x, y, size]; how far forward they sit is found on the body.
const V = {
  suv: { paint: 'smoothstep(.12,.4,texture2D(roughnessMap,vRoughnessMapUv).r)', hollow: 1, base: 0.5, coat: 1, rough: 0.34, wheel: { rim: 0.54, style: 'steel', rimC: 0x2c2e30, holes: 8, nuts: 6, knob: 0.024, rows: 4, pitch: 0.105 }, hip: [-0.37, 0.955, -0.33], live: { tube: 0.052, diff: 0.15, dx: 0.14, coil: [0.36, 0.98], coilR: 0.075, wire: 0.013, colour: YEL, arm: 0.85, armY: 0.6 }, head: [[0.56, 1.0, 0.085]], tail: [[0.87, 0.97, 0.05]], plates: [[0, 0.74, 1], [0, 0.98, -1]] },
  hatch: { paint: '(1.-smoothstep(.08,.2,st))*smoothstep(.2,.5,hi)', base: 0.78, coat: 1, rough: 0.3, wheel: { rim: 0.62, style: 'steel', rimC: 0xd8d5ca, holes: 10, knob: 0.011, rows: 3, hubC: 0xc9cdcf }, arms: { in: 0.3, y: 0.3, top: 0.82, tx: 0.56 }, hip: [0.36, 0.56, -0.07], head: [[0.6, 0.76, 0.06]], tail: [[0.62, 0.95, 0.05]], plates: [[0, 0.42, 1], [0, 0.86, -1]] },
  car: { paint: '(1.-smoothstep(.06,.16,st))*smoothstep(.06,.2,hi)', base: 0.5, coat: 1, rough: 0.3, wheel: { rim: 0.64, style: 'spoke', spokes: 7, rimC: 0xe6e2d6, knob: 0.012, rows: 4, pitch: 0.07 }, arms: { in: 0.3, y: 0.3, top: 0.84, tx: 0.54 }, hip: [0.325, 0.47, -0.13], head: [[0.59, 0.72, 0.06], [0.43, 0.72, 0.05]], tail: [[0.62, 0.76, 0.06]], plates: [[0, 0.46, 1], [0, 0.81, -1]] },
  truck: { paint: 'smoothstep(-.01,.03,c.g-c.b)*smoothstep(-.035,-.005,c.g-c.r)*smoothstep(.012,.05,hi)', base: 0.2, coat: 0.12, rough: 0.6, wheel: { rim: 0.52, style: 'steel', rimC: 0x4d5640, holes: 8, nuts: 10, knob: 0.03, rows: 4, pitch: 0.15, hubC: 0x3a4032 }, live: { tube: 0.085, diff: 0.25, dx: 0, leaf: 0.95, leafY: 0.86, in: 0.5 }, hip: [0.348, 1.52, 0.68], head: [[0.52, 1.42, 0.09]], tail: [[0.95, 1.05, 0.05]], plates: [[0, 0.98, 1], [0, 1.18, -1]] },
  bus: { paint: 'smoothstep(.3,.5,(c.r-max(c.g,c.b))/max(c.r,.02))*smoothstep(.02,.1,c.r)', base: 0.14, coat: 0.6, rough: 0.45, wheel: { rim: 0.56, style: 'steel', rimC: 0xd8d5ca, holes: 8, nuts: 10, knob: 0.02, rows: 4, pitch: 0.12, hubC: RED }, rear: { rim: 0.56, style: 'steel', rimC: 0xd8d5ca, holes: 8, nuts: 10, knob: 0.02, rows: 3, pitch: 0.12, dual: true, hubC: RED }, live: { tube: 0.08, diff: 0.22, dx: 0, leaf: 0.85, leafY: 0.82, in: 0.45 }, hip: [0.67, 1.36, 3.0], head: [[0.8, 0.98, 0.1]], tail: [[1.02, 1.2, 0.06]], plates: [[0, 0.5, 1], [0, 0.66, -1]] },
  bike: { paint: '1.', base: 0, coat: 0.7, rough: 0.4, wheel: { rim: 0.74, style: 'wire', rimC: 0x26282b, knob: 0.022, rows: 3, pitch: 0.06 }, rear: { rim: 0.68, style: 'wire', rimC: 0x26282b, knob: 0.024, rows: 3, pitch: 0.07 }, hip: [0, 1.06, -0.24], head: [[0, 1.08, 0.05]], tail: [[0, 1.0, 0.03]], plates: [[0, 1.12, 1]] },
};
const ROAD = { rim: 0.64, style: 'spoke', knob: 0.01, rows: 4, pitch: 0.08 }, ARMS = (h, t) => ({ in: 0.32, y: h, top: h + 0.45, tx: t });
Object.assign(V, {
  rancher: { paint: '1.', hollow: 1, base: 0, coat: 1, rough: 0.28, wheel: { ...ROAD, spokes: 5, rimC: 0xc9cdcf, knob: 0.018 }, arms: ARMS(0.4, 0.5), hip: [0.42, 0.86, 0.42], head: [[0.72, 0.92, 0.07]], tail: [[0.86, 1.0, 0.06]], plates: [[0, 0.56, 1], [0, 0.6, -1]] },
  nomad: { paint: 'smoothstep(.05,.2,c.r)', base: 0, coat: 1, rough: 0.3, wheel: { rim: 0.58, style: 'spoke', spokes: 6, rimC: 0x2c2e30, knob: 0.022, rows: 4, pitch: 0.1 }, arms: ARMS(0.42, 0.5), hip: [0.455, 0.9, 0.22], head: [[0.62, 1.02, 0.08]], tail: [[0.75, 1.02, 0.05]], plates: [[0, 0.68, 1], [0, 0.62, -1]] },
  regent: { paint: '1.', hollow: 1, base: 0, coat: 1, rough: 0.2, wheel: { ...ROAD, spokes: 5, rimC: 0xb9bdc0, rim: 0.7 }, arms: ARMS(0.36, 0.5), hip: [0.36, 0.86, -0.1], head: [[0.58, 0.83, 0.08]], tail: [[0.68, 0.72, 0.05]], plates: [[0, 0.55, 1], [0.1, 0.5, -1]] },
  hyper: { paint: '1.', hollow: 1, base: 0, coat: 1, rough: 0.16, wheel: { ...ROAD, spokes: 10, rimC: 0x2a2c2f, rim: 0.76, knob: 0.004, pitch: 0.06 }, arms: ARMS(0.3, 0.6), hip: [0.36, 0.36, -0.06], head: [[0.8, 0.62, 0.05], [0.68, 0.62, 0.04]], tail: [[0.7, 0.66, 0.05], [0.4, 0.66, 0.04]], plates: [[0, 0.5, -1]] },
  metro: { paint: '1.', hollow: 1, base: 0, coat: 0.6, rough: 0.35, wheel: { ...V.bus.wheel, hubC: 0x8f9498 }, rear: { ...V.bus.rear, hubC: 0x8f9498 }, live: { ...V.bus.live }, hip: [0.7, 1.4, 4.85], head: [[0.9, 0.86, 0.09]], tail: [[1.0, 1.0, 0.06]], plates: [[0, 0.7, 1], [0, 0.8, -1]] },
  hauler: { hollow: 1, paint: 'smoothstep(.12,.3,hi)*smoothstep(.1,.25,st)', base: 0.3, coat: 0.7, rough: 0.35, wheel: { ...V.truck.wheel, rimC: 0xc9cdcf, knob: 0.014, rim: 0.58 }, rear: { ...V.bus.rear, rimC: 0xc9cdcf, hubC: 0x55595c }, live: { ...V.truck.live }, hip: [0.62, 1.8, 1.75], head: [[0.95, 0.78, 0.09]], tail: [[0.85, 0.85, 0.05]], plates: [[0, 0.62, 1], [0, 0.75, -1]] },
});
for (const id of LUX) V[id] = { wheel: V[id]?.wheel, ...luxBody(id, { in: 0.32, y: 0.26, top: 0.66, tx: 0.5 }).v };
V.suv.live = { tube: 0.05, diff: 0.135, dx: 0.12, coil: [0.33, 0.86], coilR: 0.07, wire: 0.013, colour: YEL, arm: 0.8, armY: 0.52 }; // solid axles on coil springs, with links you can see working
export const seatOf = (id) => V[id].hip, bodyOf = (id) => T[id];
V.cycle = { wheel: { rim: 0.9, style: 'wire', rimC: 0xb9bdc0, knob: 0.002, rows: 2, pitch: 0.06 }, hip: [0, 0.98, -0.24], head: [], tail: [] };
// an ordinary roadster bicycle: frame, bars, saddle, carrier, guards and cranks
function bicycle() {
  const K = new Kit(), F = 0x1d3a2a, P = (a, b, r = 0.016, c = F) => K.bar('a', a, b, r, c, 8), s0 = [0, 0.86, -0.2], bb = [0, 0.3, -0.06], h1 = [0, 0.88, 0.36], h0 = [0, 0.7, 0.42], R = [0, 0.34, -0.5], A = [0, 0.34, 0.54];
  P(s0, bb); P(s0, h1); P(bb, h0); P(h1, h0, 0.02); for (const s of [1, -1]) { const x = s * 0.045; P([x, ...R.slice(1)], [s * 0.02, 0.8, -0.19], 0.009); P([x, ...R.slice(1)], [s * 0.03, 0.3, -0.06], 0.01); P([x, ...A.slice(1)], [s * 0.02, 0.72, 0.42], 0.011, STEEL); P([0, 1.0, 0.35], [s * 0.25, 1.06, 0.3], 0.011, STEEL); P([s * 0.25, 1.06, 0.3], [s * 0.28, 1.02, 0.12], 0.011, STEEL); P([s * 0.28, 1.02, 0.16], [s * 0.28, 1.02, 0.05], 0.018, BLK); P([s * 0.07, 0.34, -0.5], [s * 0.07, 0.74, -0.56], 0.006, STEEL); P([s * 0.07, 0.75, -0.3], [s * 0.07, 0.75, -0.74], 0.008, STEEL); P([s * 0.07, 0.3, -0.06], [s * 0.07, 0.3 - s * 0.15, 0.0], 0.01, STEEL); K.box('a', 0.09, 0.022, 0.07, s * 0.12, 0.3 - s * 0.15, 0.01, BLK, 0.006); }
  P(s0, [0, 0.94, -0.23], 0.013, STEEL); P(h1, [0, 1.0, 0.35], 0.013, STEEL); K.box('a', 0.17, 0.06, 0.26, 0, 0.965, -0.25, 0x3a2a1c, 0.028); for (const z of [-0.34, -0.5, -0.68]) K.box('a', 0.15, 0.008, 0.02, 0, 0.755, z, STEEL, 0); K.cyl('a', 0.09, 0.09, 0.006, 0.05, 0.3, -0.06, STEEL, 20, 0, 0, Math.PI / 2); K.box('a', 0.014, 0.1, 0.42, 0.05, 0.33, -0.28, F, 0.006); K.box('a', 0.07, 0.07, 0.05, 0, 0.9, 0.42, STEEL, 0.02);
  for (const [y, z, a0, a1] of [[0.34, 0.54, 0.4, 2.6], [0.34, -0.5, 0.2, 2.9]]) { let p = null; for (let i = 0; i <= 9; i++) { const a = a0 + ((a1 - a0) * i) / 9, q = [0, y + Math.sin(a) * 0.375, z + Math.cos(a) * 0.375]; if (p) P(p, q, 0.02, F); p = q; } }
  return K.geo('a');
}
const T = {};
// Vehicles leave the factory on road tyres. The blocks come with the garage's off-road
// tyres, coarser at every stage. Only those built for mud wear them from the start.
const MUD = ['truck', 'bike', 'cycle'], shod = (id, d, n = 0) => (!d || MUD.includes(id) ? d : n ? { ...d, knob: Math.max(d.knob, 0.015 + 0.005 * n), rows: 4, pitch: Math.max(d.pitch || 0, 0.095) } : { ...d, knob: Math.min(d.knob, 0.006), rows: 5, pitch: 0.055 });

// The road cars are fetched when somebody first picks one: have(id), then await fetchCar(id).
let sharp = 4, root = '/cars/'; const got = {};
export const have = (id) => !!T[id];
export const fetchCar = (id) => (got[id] ||= load(id).catch((e) => { delete got[id]; throw e; }));
export async function loadCars(aniso = 4, base = '/cars/', also = []) { sharp = aniso; root = base; await Promise.all(Object.keys(V).filter((id) => id !== 'cycle' && (!V[id].lux || id === 'suv' || also.includes(id))).map(fetchCar)); }
async function load(id) {
  const tl = new THREE.TextureLoader(), tex = async (u, srgb) => { const t = await tl.loadAsync(root + u); t.flipY = false; t.anisotropy = sharp; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const [buf, map, normalMap, orm] = await Promise.all([fetch(`${root}${id}.bin`).then((r) => r.arrayBuffer()).then((b) => (new Uint8Array(b, 0, 2)[0] === 0x1f ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b)), tex(id + '_c.webp', true), tex(id + '_n.webp'), tex(id + '_m.webp')]);
    const n = new DataView(buf).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)).trim()), o = 4 + n, lods = J.lods.map((L) => Object.fromEntries(Object.entries(L).map(([k, p]) => {
      const g = new THREE.BufferGeometry(), q = new Float32Array(p.v * 3), s = new Int16Array(buf, o + p.p, p.v * 4); for (let i = 0; i < p.v; i++) for (let c = 0; c < 3; c++) q[i * 3 + c] = s[i * 4 + c] * J.k;
      g.setAttribute('position', new THREE.BufferAttribute(q, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, o + p.n, p.v * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, o + p.u, p.v * 2), 2, true)); g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(buf, o + p.c, p.v * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(p.v > 65535 ? new Uint32Array(buf, o + p.x, p.i) : new Uint16Array(buf, o + p.x, p.i), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return [k, g];
    })));
    if (HELM[id] && !HELM[id].own) lods[0].helm = splitHelm(lods[0].body, HELM[id]);
    const probe = new THREE.Group(), mm = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); for (const k in lods[1]) probe.add(new THREE.Mesh(lods[1][k], mm)); probe.updateMatrixWorld(true); const ray = new THREE.Raycaster(), hit = (a, d) => { ray.set(new THREE.Vector3(...a), new THREE.Vector3(...d)); return ray.intersectObject(probe, true)[0]?.point; }, S = SPECS[id];
    T[id] = { lods, map, normalMap, orm, top: (x, z) => hit([x, 9, z], [0, -1, 0])?.y ?? S.size[1], side: (s, y, z) => hit([s * 9, y, z], [-s, 0, 0])?.x ?? (s * S.size[0]) / 2, nose: (x, y, d = 1) => hit([x, y, d * 12], [0, 0, -d])?.z ?? (d * S.size[2]) / 2 };
}

// dust low down, mud thrown up from the wheels; shared by every part of a vehicle.
// skin: the model's own surface with its tints and repaintable areas
function soil(m, dirt, hgt, skin, key) {
  const tinted = skin || key === 'glass';
  m.onBeforeCompile = (s) => {
    s.uniforms.uDirt = dirt; s.uniforms.uTop = { value: hgt }; if (skin) { s.uniforms.uPaint = skin.col; s.uniforms.uBase = { value: skin.base }; }
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vLP; ${tinted ? 'attribute vec4 aCol; varying vec4 vCol;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvLP=position; ${tinted ? 'vCol=aCol;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLP; uniform vec2 uDirt; uniform float uTop; float gDirt; ${skin ? 'uniform vec3 uPaint; uniform float uBase; float gPaint;' : ''} ${tinted ? 'varying vec4 vCol;' : ''}
      float dh(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float dn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${skin ? `{ diffuseColor.rgb*=pow(vCol.rgb*2.,vec3(2.2)); vec3 c=diffuseColor.rgb; float hi=max(c.r,max(c.g,c.b)), st=(hi-min(c.r,min(c.g,c.b)))/max(hi,.01), k=vCol.a*clamp(${skin.paint},0.,1.); gPaint=k; diffuseColor.rgb=mix(c,uPaint*${skin.base ? 'min(dot(c,vec3(.3,.59,.11))/uBase,1.6)' : '1.'},k); ${skin.hollow ? 'if(!gl_FrontFacing){ gPaint=0.; diffuseColor.rgb=vec3(.045,.045,.048); }' : ''} }` : ''}
        ${key === 'glass' ? 'diffuseColor.rgb*=vCol.rgb*2.; diffuseColor.a*=vCol.a;' : ''}
        { vec3 wp=vLP+vec3(dn(vLP*5.3+3.),dn(vLP*5.3+17.),dn(vLP*5.3+31.))*.34; float up=clamp(vLP.y/uTop,0.,1.), a=dn(wp*3.1+50.), b=dn(wp.zxy*11.+50.), c=dn(wp.yzx*37.+90.);
          float dust=uDirt.x*(.28+.72*smoothstep(.95,.1,up))*(.55+.6*a), mud=smoothstep(.0,.14,uDirt.y*(1.35-up*1.25)-(.32*a+.4*b+.34*c));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.25,.15),clamp(dust,0.,.82)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.064,.036)*(.7+.6*b),mud); gDirt=clamp(max(dust,mud),0.,1.); ${key === 'glass' ? 'diffuseColor.a=mix(diffuseColor.a,1.,max(mud,dust*.35));' : ''} }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${skin ? `roughnessFactor=mix(roughnessFactor,min(roughnessFactor,${skin.rough.toFixed(2)}),gPaint);` : ''} roughnessFactor=mix(roughnessFactor,.88,gDirt);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor*=(1.-gDirt)${skin ? '*(1.-gPaint)' : ''};`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${m.clearcoat && skin ? 'material.clearcoat*=(1.-gDirt)*gPaint;' : ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${key === 'glass' ? '{ vec3 rs=reflectedLight.directSpecular+reflectedLight.indirectSpecular; gl_FragColor.a=clamp(gl_FragColor.a+max(rs.r,max(rs.g,rs.b))*.8,0.,1.); }' : ''}`);
  };
  m.customProgramCacheKey = () => 'car' + key + (m.clearcoat ? 1 : 0); return m;
}
let glow = null; const glowTex = () => (glow ||= canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.75)'); r.addColorStop(0.5, 'rgba(255,255,255,.16)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }));
function plateTex(name) {
  return canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, w, h); g.strokeStyle = '#15171a'; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#1d4f9c'; g.fillRect(7, 7, 22, h - 14); g.fillStyle = '#15171a'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 42; do g.font = `800 ${s}px "Bahnschrift","Arial Narrow",sans-serif`; while (g.measureText(name).width > w - 48 && --s > 12); g.fillText(name, w / 2 + 11, h / 2 + 2); });
}
const both = (f) => { f(1); f(-1); }, unit = (f) => { const K = new Kit(); f(K); return K.geo('a'); };
function wheelInto(K, W) { for (const k in W.s) { const g = W.geo(k), S = (K.s[k] ||= { p: [], n: [], c: [], u: [] }); g.applyMatrix4(K.top); S.p.push(...g.attributes.position.array); S.n.push(...g.attributes.normal.array); S.c.push(...g.attributes.color.array); S.u.push(...g.attributes.uv.array); } }

// the 4x4's roof load: rack, spare wheel, jerry cans, a chest
function roofLoad(K, t, S, mods) {
  const y = 2.0, z0 = 0.02, z1 = -1.95, w = 0.6; for (const h of [0, 0.13]) { both((s) => K.bar('metal', [s * w, y + h, z0], [s * w, y + h, z1], 0.014, BLK, 8)); for (const z of [z0, z1]) K.bar('metal', [-w, y + h, z], [w, y + h, z], 0.014, BLK, 8); }
  for (let i = 0; i < 9; i++) K.box('metal', w * 2, 0.012, 0.05, 0, y - 0.004, z0 + ((i + 0.5) / 9) * (z1 - z0), 0x232527, 0.004); both((s) => { for (const z of [z0, -0.65, -1.3, z1]) { K.bar('metal', [s * w, y, z], [s * w, y + 0.13, z], 0.011, BLK, 6); K.bar('metal', [s * w, y, z], [s * (w + 0.03), y - 0.14, z], 0.013, BLK, 6); } });
  K.push(0.12, y + 0.17, -0.5, 0, 0, Math.PI / 2); wheelInto(K, wheel(S.axles[0].r, S.axles[0].w, shod('suv', V.suv.wheel, mods.tyres))); K.pop();
  for (const x of [-0.42, -0.24]) { K.box('coat', 0.15, 0.42, 0.32, x, y + 0.22, -1.2, RED, 0.03); K.box('coat', 0.155, 0.04, 0.2, x, y + 0.24, -1.2, 0x8d1d15, 0.01); K.cyl('trim', 0.026, 0.026, 0.05, x, y + 0.45, -1.1, BLK, 10); }
  K.box('coat', 0.62, 0.26, 0.5, 0.2, y + 0.14, -1.35, 0x43492f, 0.03); for (const x of [0, 0.4]) K.box('trim', 0.05, 0.275, 0.515, x, y + 0.142, -1.35, 0x1c1d1a, 0.006); K.box('cloth', 1.0, 0.2, 0.22, 0, y + 0.12, -1.78, 0x6b5a3c, 0.07);
}
// What is bolted on. mods: see UPGRADES in specs.js
function fitParts(K, t, S, id, mods) {
  const big = S.mass > 5000, L = S.size[2];
  if (mods.light && id !== 'bike') { const z = { truck: 1.25, bus: 3.6, suv: 0.1, hatch: 0.2, car: 0.15, rancher: 0.7, nomad: 0.5, regent: 0.2, hyper: 0.1, metro: 5, hauler: 2.4 }[id] ?? V[id].hip[2] + 0.1, y = t.top(0, z), w = S.size[0] * 0.6; K.box('trim', w, 0.09, 0.1, 0, y + 0.1, z, BLK, 0.02); for (let i = 0; i < 8; i++) K.box('bulb', w / 9, 0.06, 0.02, ((i + 0.5) / 8 - 0.5) * w * 0.96, y + 0.1, z + 0.055, 0xffffff, 0.008); for (const s of [-1, 1]) K.box('trim', 0.04, 0.1, 0.05, s * w * 0.45, y + 0.04, z, BLK, 0); }
  if (mods.armour && id !== 'bike') {
    const ty = S.like || id, y = { truck: 1.2, bus: 0.9, suv: 0.95, hatch: 0.62, car: 0.6 }[ty], z = t.nose(0, y) + 0.1, w = S.size[0] * 0.4, h = big ? 0.38 : 0.24; for (const s of [-1, 1]) { K.pipe('metal', [[s * w, y - h, z - 0.12], [s * w, y, z + 0.02], [s * w * 0.8, y + h, z]], 0.032, BLK, false, 8); K.bar('metal', [s * w * 0.35, y - h * 0.6, z + 0.02], [s * w * 0.35, y + h, z], 0.026, BLK, 8); } for (const q of [-0.6, 0.1, 1]) K.bar('metal', [-w * (q > 0.5 ? 0.8 : 1), y + h * q, z + 0.02], [w * (q > 0.5 ? 0.8 : 1), y + h * q, z + 0.02], 0.032, BLK, 8);
    if (mods.armour > 1) for (const s of [-1, 1]) { const py = { truck: 1.75, bus: 1.15, suv: 0.95, hatch: 0.7, car: 0.6 }[ty], n = big ? 4 : 2, l = L * (big ? 0.45 : 0.28), zc = id === 'truck' ? -1.3 : -0.05; for (let i = 0; i < n; i++) { const pz = zc + ((i + 0.5) / n - 0.5) * l, x = t.side(s, py, pz); K.box('metal', 0.03, big ? 0.5 : 0.36, (l / n) * 0.94, x + s * 0.03, py, pz, 0x4a4e50, 0.008); for (const a of [-1, 1]) for (const b of [-1, 1]) K.cyl('metal', 0.016, 0.016, 0.02, x + s * 0.05, py + a * (big ? 0.2 : 0.14), pz + b * (l / n) * 0.4, 0x8d9092, 6, 0, 0, Math.PI / 2); } }
  }
}
function helmet(K) { K.ball('coat', 0.145, 0, 0.12, 0.02, 0xffffff, 0.98, 1.14, 1.16, 24); K.ball('coat', 0.085, 0, 0.02, 0.125, 0xffffff, 1.2, 0.62, 0.95, 16); K.box('coat', 0.2, 0.014, 0.16, 0, 0.235, 0.2, RED, 0.006, -0.24); K.ball('trim', 0.146, 0, 0.115, 0.034, BLK, 0.92, 0.6, 1.14, 24); K.ball('glass', 0.146, 0, 0.12, 0.042, 0x7a4a18, 0.84, 0.42, 1.13, 24); }

// id, paint index, the name on the plate, and o.mods (what has been fitted)
export function buildVehicle(id, colour = 0, name = 'KR 07', o = {}) {
  const S = SPECS[id], t = T[id], v = V[id], dirt = { value: new THREE.Vector2(0.1, 0) }, mods = o.mods || {}, H = S.size[1], G = new THREE.Group(), own = [], col = { value: new THREE.Color(PAINTS[colour] ?? PAINTS[0]) }, fine = o.fine !== false, near = fine || o.mine, seed = name.length * 7 + colour;
  const skin = soil(new (fine ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, envMapIntensity: 1, side: THREE.DoubleSide, ...(fine ? { clearcoat: v.coat, clearcoatRoughness: 0.08 } : {}) }), dirt, H, { ...v, col }, 'skin' + (v.lux ? 'lux' : id));
  const glass = soil(new THREE.MeshStandardMaterial({ roughness: 0.04, metalness: 0, envMapIntensity: 1.5, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), dirt, H, null, 'glass');
  const std = (p) => soil(new THREE.MeshStandardMaterial({ vertexColors: true, ...p }), dirt, H, null, 'p'), mat = { trim: std({ roughness: 0.78 }), coat: std({ roughness: 0.36 }), cloth: std({ roughness: 0.95 }), metal: std({ roughness: 0.38, metalness: 0.7 }), rubber: std({ roughness: 0.93 }), glass: std({ roughness: 0.05, metalness: 0.3 }), bulb: new THREE.MeshStandardMaterial({ color: 0xfff4da, roughness: 0.3, emissive: 0xfff0cf, emissiveIntensity: 0 }) };
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); own.push(skin, glass, ghost, ...Object.values(mat));
  const shell = new THREE.Group(), keep = (m) => { m.userData.shared = true; return m; }; G.add(shell);
  // near, middle and far versions of the body; a lighter one throws the shadow
  let helm = null; const lod = (k, at) => {
    const L = new THREE.LOD(); (fine ? [[0, 0], [1, 14], [2, 60]] : [[1, 0], [2, 45]]).forEach(([n, d]) => { const q = new THREE.Group(), m = keep(new THREE.Mesh(t.lods[n][k], skin)); m.receiveShadow = true; q.add(m); if (k === 'body' && t.lods[n].glass) { const w = keep(new THREE.Mesh(t.lods[n].glass, glass)); w.renderOrder = 2; q.add(w); } if (k === 'body' && t.lods[n].helm) { const w = helmOn(HELM[id], keep(new THREE.Mesh(t.lods[n].helm, skin))); helm = w.userData.spin; const C = new Kit(), o = HELM[id].out; if (HELM[id].cap) { C.ball('trim', 0.052, 0, 0, -0.012, 0x1b1c1e, 1, 1, 0.42, 18); w.userData.spin.add(C.build(mat, false)); } if (o) { C.cyl('trim', 0.034, 0.045, o + 0.12, 0, 0, (o + 0.12) / 2 - o + 0.015, 0x1b1c1e, 18, Math.PI / 2); w.add(C.build(mat, false)); } q.add(w); } L.addLevel(q, d); });
    at.add(L); const c = keep(new THREE.Mesh(t.lods[fine ? 1 : 2][k], ghost)); c.castShadow = true; at.add(c);
  };
  lod('body', shell); let fork, nose; if (t.lods[0].fork) { const y = 1.15, z = 0.45, tilt = new THREE.Group(), back = new THREE.Group(); nose = new THREE.Group(); fork = new THREE.Group(); tilt.position.set(0, y, z); tilt.rotation.x = -0.44; shell.add(tilt); tilt.add(fork); fork.add(back); back.rotation.x = 0.44; nose.position.set(0, -y, -z); back.add(nose); lod('fork', nose); }

  const K = new Kit(); fitParts(K, t, S, id, mods); if (Object.keys(K.s).length) shell.add(K.build(mat));
  const crew = new THREE.Group(); let hat = null; shell.add(crew);
  if (id === 'bike') { const d = rider(o.who === undefined ? looks(1, seed) : charLook(o.who, o.pw), [0.36, 0.2, 0.5], [0.2, -0.6, 0.06]); if (d) { d.position.fromArray(v.hip); const h = new Kit(); helmet(h); const hm = h.build(mat); hm.position.copy(d.userData.head); hm.scale.setScalar(0.92); hm.quaternion.copy(d.userData.headQ); d.add(hm); hat = hm; crew.add(d); } }
  else if (v.hip) { const d = driver(o.who === undefined ? looks(1, seed) : charLook(o.who, o.pw), GRIPS(id, v.hip, 0.96), LEGS(id, v.hip)); if (d) { d.position.fromArray(v.hip); d.scale.setScalar(0.96); crew.add(d); } }

  let cab = null; if (id === 'suv' && near && !v.lux) { const P = (p) => new THREE.MeshStandardMaterial({ vertexColors: true, ...p }), im = { trim: P({ roughness: 0.78 }), cloth: P({ roughness: 0.95 }), metal: P({ roughness: 0.38, metalness: 0.7 }), rubber: P({ roughness: 0.93 }), mirror: P({ color: 0xdfe4e8, roughness: 0.03, metalness: 1 }), bulbin: P({ roughness: 0.5 }) }; own.push(...Object.values(im)); cab = cabin(im); /* no mud inside */ const L = new THREE.LOD(); L.addLevel(cab.group, 0); L.addLevel(new THREE.Group(), fine ? 22 : 4.5); shell.add(L); own.push(...cab.own); } else if (near && (cab = cluster(id, mat, near))) { const L = new THREE.LOD(); L.addLevel(cab.group, 0); L.addLevel(new THREE.Group(), fine ? 15 : 4.5); shell.add(L); own.push(...cab.own); }
  // plates and lamps
  const plate = plateTex(name), pm = new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 }); own.push(plate, pm);
  // a plate needs a flat place: look a little up and down for one, or leave it off
  const seat = (x, y, d, w) => { const z = (q) => [-0.45, -0.2, 0, 0.2, 0.45].flatMap((s) => [-0.045, 0.045].map((h) => d * t.nose(x + s * w, q + h, d))); if (!v.lux) return y; for (const o of [0, 0.04, -0.04, 0.08, -0.08, 0.12, 0.16, -0.12, 0.2]) { const Z = z(y + o); if (Math.max(...Z) - Math.min(...Z) < 0.07 && Math.max(...Z) < 11) return y + o; } return null; };
  for (const [x, y0, d] of v.plates) { const w = S.mass > 5000 ? 0.52 : id === 'bike' ? 0.2 : 0.42, y = seat(x, y0, d, w); if (y === null) continue; const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), pm); p.position.set(x, y, Math.max(...[-1.1, -0.5, 0, 0.5, 1.1].flatMap((s) => (v.lux || id === 'hatch' ? [-0.05, -0.02, 0, 0.02, 0.05] : [0]).map((h) => d * t.nose(x + s * w * (v.lux ? 0.45 : 0.4), y + h, d)))) * d + d * 0.015); if (d < 0) p.rotation.y = Math.PI; (nose || shell).add(p); }
  const glowM = (c) => { const q = new THREE.MeshBasicMaterial({ map: glowTex(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false, side: THREE.DoubleSide }); own.push(q); return q; }, hm = glowM(0xfff1cf), tm = glowM(0xff2a12), lamps = new THREE.Group(); shell.add(lamps); lamps.visible = false;
  for (const [list, q, k, d] of [[v.head, hm, 5, 1], [v.tail, tm, 4, -1]]) for (const [x, y, r] of list) for (const s of x ? [1, -1] : [1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(r * k, r * k), q); p.position.set(s * x, y, t.nose(s * x, y, d) + d * 0.05); p.renderOrder = 3; lamps.add(p); }

  // wheels, then the suspension you can watch working
  const lift = o.lift || 0, big = o.big || 1, hubs = [], wheels = [], rigs = new THREE.Group(), rig = new Rig(rigs, mat), L = v.live; G.add(rigs); shell.position.y = lift;
  const road = v.lux && ((ai) => { // the car's own rims, on its own tyres or on the garage's off-road ones
    const L = new THREE.LOD(), e = ai ? 'r' : '', a = S.axles[ai], part = (n, k) => t.lods[n][k + e] || t.lods[n][k]; (fine ? [[0, 0], [1, 9], [2, 34]] : near ? [[1, 0], [2, 16]] : [[1, 0], [2, 12]]).forEach(([n, d]) => { const q = new THREE.Group(); for (const k of mods.tyres ? ['rim'] : ['rim', 'tyre']) if (part(n, k)) { const m = keep(new THREE.Mesh(part(n, k), skin)); m.castShadow = k === 'tyre'; m.receiveShadow = true; q.add(m); } L.addLevel(q, d); });
    if (mods.tyres) { const in0 = part(0, 'rim')?.boundingBox.max.y || a.r * 0.7, K = wheel(a.r + 0.03, a.w + 0.02, { rim: Math.min(0.86, (in0 + 0.004) / (a.r + 0.03)), bare: 1, knob: 0.014 + 0.005 * mods.tyres, rows: 4, pitch: 0.095 }); for (const k in K.s) { const m = new THREE.Mesh(K.geo(k), mat[k]); m.castShadow = true; L.add(m); } } return L;
  });
  const geo = (a, d) => { const k = wheel(a.r, a.w, d); return Object.keys(k.s).map((s) => [s, k.geo(s)]); }, sets = []; if (!road) S.axles.forEach((a, i) => sets.push(i && !v.rear && a.w === S.axles[0].w ? sets[0] : i > 1 ? sets[1] : geo(a, shod(id, (i && v.rear) || v.wheel, mods.tyres))));
  S.axles.forEach((a, ai) => (a.track ? [1, -1] : [0]).forEach((s) => { const piv = new THREE.Group(), spin = new THREE.Group(); if (road) { const w = road(ai); if (s < 0) w.rotation.y = Math.PI; spin.add(w); } else for (const [k, g] of sets[ai]) { const m = new THREE.Mesh(g, mat[k]); m.castShadow = true; m.receiveShadow = k !== 'rubber'; if (s < 0) m.rotation.y = Math.PI; spin.add(m); } spin.scale.setScalar(big); piv.add(spin); G.add(piv); piv.position.set((s * a.track) / 2, a.r * big, a.z); hubs.push(piv.position); wheels.push({ piv, spin, a, s, y0: a.r * big - a.travel * a.sag }); }));
  let i = 0; const W = (w, x, y, z) => ({ w, p: [x, y, z] }), O = (x, y, z) => ({ w: -1, p: [x, y + lift, z] });
  for (const a of S.axles) {
    if (!a.track) { i++; continue; } const l = i, r = i + 1, x = a.track / 2; i += 2;
    if (L) {
      const tw = a.track; rig.link('trim', unit((k) => { k.cyl('a', L.tube, L.tube, 1, 0, 0, 0, 0, 12); k.ball('a', L.diff, 0, L.dx / tw, 0, 0, 1, 0.9 / tw, 1.1, 14); for (const s of [-0.43, 0.43]) k.cyl('a', L.tube * 1.7, L.tube * 1.7, (0.05 / tw) * 1.6, 0, s, 0, 0, 12); }), 0x232527, W(l, -0.08, 0, 0), W(r, 0.08, 0, 0), { shadow: true }); if (a.steer) rig.rod(W(l, -0.12, 0.02, 0.18 + L.tube), W(r, 0.12, 0.02, 0.18 + L.tube), L.tube * 0.36, STEEL, 'metal');
      for (const [w, s] of [[l, 1], [r, -1]]) {
        if (L.coil) { const q = x - L.coil[0], d = a.z > 0 ? -1 : 1; rig.coil(W(w, -s * L.coil[0], L.tube, 0), O(s * (q - 0.04), L.coil[1], a.z), L.coilR, L.wire, L.colour); rig.shock(O(s * (q - 0.02), L.coil[1] + 0.06, a.z - 0.22), W(w, -s * (L.coil[0] - 0.05), 0.02, -0.12), 0.032, RED); rig.rod(W(w, -s * (L.coil[0] - 0.02), -0.06, d * 0.06), O(s * 0.42, L.armY, a.z + d * L.arm), 0.026, 0x3a3d40, 'metal'); rig.rod(W(w, -s * (L.coil[0] + 0.14), 0.13, d * 0.02), O(s * 0.34, L.armY + 0.1, a.z + d * L.arm * 0.7), 0.02, 0x3a3d40, 'metal'); }
        else { const t0 = L.tube, leaf = () => unit((k) => { for (let n = 0; n < 4; n++) k.add('a', new THREE.BoxGeometry(0.1, 1 - n * 0.2, 0.018).translate(0, -n * 0.1, -n * 0.022)); }); for (const d of [1, -1]) rig.link('metal', leaf(), 0x46494c, W(w, -s * L.in, -t0 - 0.03, d * 0.05), O(s * (x - L.in), L.leafY, a.z + d * (S.axles.length > 2 && a.z < 0 ? 0.6 : L.leaf)), { shadow: true }); rig.shock(O(s * (x - L.in - 0.12), L.leafY + 0.22, a.z + 0.24), W(w, -s * (L.in + 0.1), 0, 0.12), 0.045, YEL); }
      }
      rig.rod(W(l, -x, 0.04, a.z > 0 ? -L.diff : L.diff), O(0, L.leafY || 0.66, a.z > 0 ? a.z - 0.9 : a.z + 0.9), L.tube * 0.5, STEEL, 'metal');
    } else { const q = v.arms, dy = a.r * 0.96, b = a.z > 0 ? -1 : 1, bx = x - 0.3; // the final drive, its shafts and the anti-roll bar
      rig.rod(O(-0.1, dy, a.z), O(0.1, dy, a.z), 0.095, 0x2a2c2f, 'metal'); rig.rod(O(0, dy, a.z + b * 0.2), O(0, dy, a.z), 0.06, 0x2a2c2f, 'metal'); if (a.z > 0) rig.rod(O(0, dy + 0.02, a.z - 0.2), O(0, dy + 0.02, S.axles[S.axles.length - 1].z + 0.2), 0.034, STEEL, 'metal'); rig.rod(O(-bx, dy + 0.03, a.z + b * 0.3), O(bx, dy + 0.03, a.z + b * 0.3), 0.013, YEL, 'metal');
      for (const [w, s] of [[l, 1], [r, -1]]) { rig.rod(O(s * 0.1, dy, a.z), W(w, -s * 0.06, 0, 0), 0.019, STEEL, 'metal'); rig.rod(O(s * bx, dy + 0.03, a.z + b * 0.3), W(w, -s * 0.16, -0.05, b * 0.05), 0.013, YEL, 'metal'); }
      for (const [w, s] of [[l, 1], [r, -1]]) { for (const d of [0.2, -0.2]) rig.rod(O(s * q.in, q.y, a.z + d), W(w, -s * 0.13, -0.09, 0), 0.02, 0x2b2d30, 'metal'); rig.rod(O(s * 0.2, q.y + 0.04, a.z), W(w, -s * 0.08, 0, 0), 0.018, STEEL, 'metal'); rig.coil(W(w, -s * 0.15, 0.13, 0), O(s * q.tx, q.top, a.z - 0.02), 0.058, 0.0085, YEL); rig.shock(O(s * q.tx, q.top, a.z - 0.02), W(w, -s * 0.13, -0.04, 0), 0.027, RED); } }
  }
  // c: spring compression per wheel, ang: spin per wheel, steer: road-wheel angle
  const update = (c, ang, steer) => {
    if (helm) helm.rotation.z = -steer * (S.mass > 5000 ? 8 : 6.5);
    wheels.forEach((w, n) => { w.piv.position.y = w.y0 + c[n]; w.piv.rotation.set(0, w.a.steer * steer, 0); w.spin.rotation.x = ang[n]; });
    if (L) for (let n = 0; n < wheels.length; n += 2) { const r = Math.atan2(wheels[n].piv.position.y - wheels[n + 1].piv.position.y, wheels[n].a.track); wheels[n].piv.rotation.z = wheels[n + 1].piv.rotation.z = r; }
    if (fork) { fork.rotation.y = steer; const d = wheels.map((w, n) => Math.max(-0.12, Math.min(0.14, (c[n] - w.a.travel * w.a.sag) * 0.6))), b = wheels[0].a.z - wheels[1].a.z; shell.position.y = lift + (d[0] + d[1]) / 2; shell.rotation.x = -(d[0] - d[1]) / b; } // the bike's body follows its wheels, so the fork stays on its axle
    if (rigs.visible && rig.l.length) rig.update(hubs);
  };
  update(wheels.map((w) => w.a.travel * w.a.sag), wheels.map(() => 0), 0);
  return {
    id, spec: S, group: G, rigs, wheels, dirt: dirt.value, update, cab, shell, glass,
    lights(on, brake) { lamps.visible = on || brake; hm.opacity = on ? 1 : 0; tm.opacity = brake ? 1 : on ? 0.45 : 0; mat.bulb.emissiveIntensity = on ? 7 : 0; cab?.night(on); },
    paint(n) { col.value.setHex(PAINTS[n]); }, crew(on) { crew.visible = on; }, inside(on) { if (hat) hat.visible = !on; glass.opacity = on ? 0.3 : 1; }, // from the seat the glass looks clearer
    dispose() { G.removeFromParent(); G.traverse((q) => { if (q.userData.keep) q.material.dispose(); else if (q.isMesh && !q.userData.shared) q.geometry.dispose(); }); for (const q of own) q.dispose(); },
  };
}

// The same vehicles for street traffic, drawn many at a time: one body, one set of
// wheels and one driver per kind, each vehicle with its own paint.
export function fleet(id, scene, max, q) {
  const cyc = id === 'cycle', S = SPECS[id], t = cyc ? { lods: [0, 1, 2].map(() => ({ body: T.cyc ||= bicycle() })), nose: () => 0 } : T[id], v = V[id], dirt = { value: new THREE.Vector2(0.22, 0.04) };
  const skin = cyc ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4 }) : soil(new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, side: THREE.DoubleSide }), dirt, S.size[1], { ...v, col: { value: new THREE.Color() } }, 'fleet' + id), was = skin.onBeforeCompile;
  if (!cyc) skin.onBeforeCompile = (s) => { was(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPaint; varying vec3 vPaint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint=aPaint;'); s.fragmentShader = s.fragmentShader.replace('uniform vec3 uPaint;', 'varying vec3 vPaint;').replaceAll('uPaint*', 'vPaint*'); };
  const glass = soil(new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0, envMapIntensity: 1.4, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), dirt, S.size[1], null, 'glass'), vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.15 });
  const add = (g, m, n = max, shade = true) => { const im = new THREE.InstancedMesh(g, m, n); im.frustumCulled = false; im.count = 0; im.visible = false; im.castShadow = shade; im.receiveShadow = shade; scene.add(im); return im; };
  // near and far bodies
  const L = [1, 2].map((n, lod) => { const o = t.lods[n], paint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3), list = []; for (const k of ['body', 'fork']) if (o[k]) { const g = new THREE.BufferGeometry(); g.index = o[k].index; for (const a in o[k].attributes) g.setAttribute(a, o[k].attributes[a]); g.setAttribute('aPaint', paint); list.push(add(g, skin, max, !lod || !q.low)); } if (o.glass) { const w = add(o.glass, glass, max, false); w.renderOrder = 2; list.push(w); } return { list, paint, n: 0 }; });
  // each wheel as one piece; a plain one for far away
  const flat = (a, d, far) => { const K = wheel(a.r, a.w, far ? { ...d, knob: 0, style: 'steel', holes: 0, nuts: 0 } : { ...d, rows: Math.min(2, d.rows || 2), pitch: Math.max(0.12, d.pitch || 0) }), O = new Kit(), A = (O.s.a = { p: [], n: [], c: [], u: [] }); for (const k in K.s) for (const c in A) for (const x of K.s[k][c]) A[c].push(x); return O.geo('a'); };
  const rear = v.rear && S.axles[1], hubs = S.axles.flatMap((a, i) => (a.track ? [1, -1] : [0]).map((s) => ({ x: (s * a.track) / 2, r: a.r, z: a.z, s, steer: a.steer, set: i && rear ? 1 : 0 }))), WH = [0, 1].map((lod) => [[S.axles[0], shod(id, v.wheel)], ...(rear ? [[rear, shod(id, v.rear)]] : [])].map(([a, d]) => ({ im: add(flat(a, d, lod), vc, max * hubs.length, !lod || !q.low), n: 0 })));
  const man = cyc ? rider({ ...looks(1, 9), kind: 1 }, [0.28, 0.12, 0.4], [0.12, -0.62, 0.22]) : id === 'bike' ? rider({ ...looks(1, 5), kind: 1 }, [0.36, 0.2, 0.5], [0.2, -0.6, 0.06]) : v.hip ? driver(looks(1, id.length), GRIPS(id, v.hip, 0.96), LEGS(id, v.hip)) : null, crew = man && add(man.geometry, man.material, max, id === 'bike' || cyc), seat = v.hip && new THREE.Matrix4().makeTranslation(...v.hip);
  const K = new Kit(); for (const [list, c, k, d] of [[v.head, 0xfff1cf, 5, 1], [v.tail, 0x8a1208, 4, -1]]) for (const [x, y, r] of list) for (const s of x ? [1, -1] : [1]) K.quad('g', r * k, r * k, s * x, y, t.nose(s * x, y, d) + d * 0.05, c);
  if (cyc) K.quad('g', 0.12, 0.12, 0, 0.8, 0.5, 0xfff1cf); const lamps = add(K.geo('g'), new THREE.MeshBasicMaterial({ map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), max, false); lamps.renderOrder = 3;
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), X = new THREE.Matrix4().makeRotationY(Math.PI), e = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color(), show = (m, n) => { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }; let nc = 0, ng = 0;
  return {
    begin() { for (const k of [0, 1]) { L[k].n = 0; for (const w of WH[k]) w.n = 0; } nc = ng = 0; },
    // one vehicle: place, heading, pitch, wheel angle, steering, paint, how far from the eye
    put(x, y, z, yaw, pitch, ang, steer, paint, d, night) {
      const k = d < (q.low ? 16 : 34) ? 0 : 1, A = L[k]; if (A.n >= max) return; M.compose(P.set(x, y, z), Q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')), one); for (const m of A.list) m.setMatrixAt(A.n, M); col.setHex(paint); A.paint.setXYZ(A.n++, col.r, col.g, col.b);
      for (const h of hubs) { W.compose(P.set(h.x, h.r, h.z), Q.setFromEuler(e.set(ang, h.steer * steer, 0, 'YXZ')), one); if (h.s < 0) W.multiply(X); const w = WH[k][h.set]; w.im.setMatrixAt(w.n++, W.premultiply(M)); }
      if (crew && d < (q.low ? 24 : 70)) crew.setMatrixAt(nc++, W.multiplyMatrices(M, seat)); if (night) lamps.setMatrixAt(ng++, M);
    },
    end() { for (const k of [0, 1]) { for (const m of L[k].list) show(m, L[k].n); L[k].paint.needsUpdate = true; for (const w of WH[k]) show(w.im, w.n); } if (crew) show(crew, nc); show(lamps, ng); },
  };
}
