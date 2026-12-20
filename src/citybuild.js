import * as THREE from 'three';
import { rng } from './noise.js';
import { Kit, canvasTex } from './kit.js';
import { AVE, CD, CW, CS, drawn, CITIES, LOTS, NS, EW, GATES, poolAt } from './city.js';

// The city's buildings. Every plot in city.js gets a model here: brick and tin
// in the old quarter, flats and shops in the colony, villas and a glass tower on
// the rich side. Geometry is merged per 64 m block, small clutter separately so
// it can be dropped with distance.

const FONT = 'px "Bahnschrift","Arial Narrow",sans-serif', AW = 4, AH = 8;
const SHOPS = [['BOMBAY SWEETS', 'fresh every morning', '#8c1d18', '#ffd98a'], ['CITY PHARMACY', 'open day and night', '#f4f2ea', '#1c7a4a'], ['RAJ ELECTRONICS', 'sales  •  repair', '#14315f', '#ffe14d'], ['NEW STAR TAILORS', 'suits  •  alterations', '#3b1f4f', '#f3e6c8'], ['GREEN GROCERS', 'fruit  •  vegetables', '#1f5f34', '#fff3c4'], ['COLONY CAFE', 'tea  •  snacks', '#c65a1e', '#fff6df'], ['SHARMA BOOKS', 'school  •  office', '#f2b705', '#191917'], ['MOBILE POINT', 'phones  •  recharge', '#b3261c', '#ffffff'], ['HARDWARE HOUSE', 'paint  •  pipes  •  tools', '#23404a', '#f7c948']];
const PAINT1 = [0xe9d9b4, 0xd8a98a, 0xa9c4b8, 0xb8c3d6, 0xe6c27a, 0xcfd0c4, 0xd79a8f], PAINT0 = [0x6fa19c, 0xc98f86, 0xd0a95f, 0x7f97b5, 0xb9ad94, 0x8fa67a];

// plaster and brick with rain streaks and a muddy foot, heavier on the poor side
function wallShader(m, brick, Y) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW,vCN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCW=position; vCN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCW,vCN; float vLeaf; vec3 leafN; float ch(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float cn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(ch(i),ch(i+vec2(1,0)),f.x),mix(ch(i+vec2(0,1)),ch(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float u=abs(vCN.x)>abs(vCN.z)?vCW.z:vCW.x, up=abs(vCN.y), gh=vCW.y-(vCW.x<-400.?${Y[0].toFixed(2)}:vCW.x>640.?${Y[1].toFixed(2)}:${Y[2].toFixed(2)}), poor=vCW.x<-400.?1.:vCW.x>640.?.45:.22;
        ${brick ? `vec2 b=vec2(u*4.2,gh*12.5); b.x+=.5*mod(floor(b.y),2.); vec2 f=fract(b); float fw=clamp(1.5-fwidth(b.y)*1.4,0.,1.), j=max(smoothstep(.1,.04,min(f.y,1.-f.y)),smoothstep(.05,.02,min(f.x,1.-f.x)))*(1.-up); diffuseColor.rgb*=mix(1.,.72+.5*ch(floor(b)),fw); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.3,.26),j*fw);` : ''}
        float st=cn2(vec2(u*2.3,vCW.y*.32))*.6+cn2(vec2(u*7.,vCW.y*.9))*.4, bl=cn2(vec2(u,vCW.y+vCW.z*up)*.55);
        diffuseColor.rgb*=1.-poor*(.42*smoothstep(.45,.85,st)*(1.-up)+.16*bl); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.14,.085),(1.-up)*smoothstep(1.1,.0,gh+st*.5)*.6*poor); diffuseColor.rgb*=.94+.12*cn2(vCW.xz*9.+vCW.y*7.); }
        // anything painted leaf green is foliage: small leaves, each catching the light its own way
        vLeaf=0.; if(vColor.g>vColor.r*1.9&&vColor.b<vColor.r){ vec3 an=abs(vCN); vec2 q=(an.y>.6?vCW.xz:an.x>an.z?vCW.zy:vCW.xy); q=mod(q,64.)*38.+vec2(cn2(q*9.),cn2(q.yx*9.+4.))*1.4; vec2 i=floor(q), f=fract(q); float a=9., b=9.; vec2 id=i; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 o=vec2(float(x),float(y)), h=vec2(ch(mod(i+o,97.)+1.3),ch(mod(i+o,97.)+7.7)), e=o+h-f; float t=h.x*6.28; e=vec2(e.x*cos(t)-e.y*sin(t),e.x*sin(t)+e.y*cos(t))*vec2(1.5,.8); float l=dot(e,e); if(l<a){ b=a; a=l; id=i+o; } else if(l<b) b=l; } float px=clamp(1.25-max(fwidth(q.x),fwidth(q.y))*.8,0.,1.), h=ch(mod(id,97.)+3.1), gap=smoothstep(.0,.22,sqrt(b)-sqrt(a)); vLeaf=px; leafN=(vec3(h,ch(mod(id,97.)+5.2),ch(mod(id,97.)+9.4))-.5)*1.9*px; diffuseColor.rgb=mix(diffuseColor.rgb,vColor.rgb*mix(vec3(.75,.85,.7),vec3(1.7,1.45,1.2),h*h)*(.5+.5*gap)*(1.3-1.1*a)*(.55+.75*cn2(q*.13)),px); }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(vLeaf>0.) normal=normalize(normal+leafN);');
  }; m.customProgramCacheKey = () => 'wall' + brick; return m;
}

export class City {
  constructor(scene, ground, q) {
    this.cells = []; this.r = rng(909); this.boards = []; const cells = new Map();
    const Y = CITIES.map((C) => ground.height(C.x, C.z)), mk = (b) => wallShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide, envMapIntensity: 0.6 }), b, Y);
    const M = (this.mats = {
      s: mk(0), b: mk(1), m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.5, side: THREE.DoubleSide }), g: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.07, metalness: 0.85, envMapIntensity: 1 }),
      lit: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.7, emissive: 0xffc477, emissiveIntensity: 0 }), w: new THREE.MeshStandardMaterial({ color: 0x2f7f93, roughness: 0.06, metalness: 0.3 }), lamp: new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.4, emissive: 0xffd9a0, emissiveIntensity: 0 }),
    });
    const at = (x, z) => { const i = Math.floor(x / 64), j = Math.floor(z / 64), k = i + ',' + j; let c = cells.get(k); if (!c) cells.set(k, (c = { K: new Kit(), D: new Kit(), x: (i + 0.5) * 64, z: (j + 0.5) * 64 })); return c; };
    for (const b of LOTS) { if (b.m && b.t !== 'bangla') continue; const c = at(b.x, b.z), y = ground.height(b.x, b.z); this.K = c.K; this.D = c.D; this.r = rng(b.v + 1); for (const k of [c.K, c.D]) k.push(b.x, y, b.z, 0, b.yaw, 0, b.k); this[b.t](drawn(b)); c.K.pop(); c.D.pop(); }
    this.street(at, ground); M.sign = new THREE.MeshStandardMaterial({ map: this.atlas(), roughness: 0.55 });
    this.plant(scene, ground, q); this.group = new THREE.Group(); scene.add(this.group);
    for (const c of cells.values()) { const G = c.K.build(M), D = c.D.build(M, false); for (const m of [...G.children, ...D.children]) { m.geometry.computeBoundingSphere(); m.matrixAutoUpdate = false; } this.group.add(G, D); this.cells.push({ x: c.x, z: c.z, D, G }); } this.far = q.low ? 70 : 150; this.show = q.low ? 330 : 900;
  }
  update(p) { const C = CITIES[AVE.c], a = Math.hypot(Math.max(0, Math.abs(p.x - C.x) - 30), Math.max(0, Math.abs(p.z - C.z - (CD + AVE.l) / 2) - (CD + AVE.l) / 2)) < this.show; for (const m of this.palmMesh || []) m.visible = a; for (const c of this.cells) { const d = Math.hypot(c.x - p.x, c.z - p.z); c.D.visible = d < this.far + 40; c.G.visible = d < this.show; } }
  night(on) { this.mats.lit.emissiveIntensity = on ? 0.9 : 0; this.mats.lamp.emissiveIntensity = on ? 4 : 0; }

  // ---- pieces ----
  pick(a) { return a[(this.r() * a.length) | 0]; }
  board(w, h, x, y, z, ry, t, K = this.K) { // t: [text, small text, background, ink]
    let i = this.boards.findIndex((b) => b[0] === t[0]); if (i < 0) { i = this.boards.length; this.boards.push(t); }
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let k = 0; k < 4; k++) uv.setXY(k, ((i % AW) + uv.getX(k) * 0.984 + 0.008) / AW, 1 - (Math.floor(i / AW) + 1 - uv.getY(k) * 0.96 - 0.02) / AH);
    K.box('s', w + 0.08, h + 0.08, 0.08, x, y, z, 0x2a2622, 0, 0, ry); K.push(x + Math.sin(ry) * 0.05, y, z + Math.cos(ry) * 0.05, 0, ry, 0); K.add('sign', g, 0xffffff, true); K.pop();
  }
  atlas() {
    return canvasTex(2048, 1024, (g) => this.boards.forEach(([t, sub, bg, ink], i) => {
      const w = 512, h = 128; g.save(); g.translate((i % AW) * w, Math.floor(i / AW) * h); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = sub ? 60 : 78; do g.font = '800 ' + s + FONT; while (g.measureText(t).width > w - 50 && --s > 20); g.fillText(t, w / 2, sub ? 50 : 68); if (sub) { g.font = '500 28' + FONT; g.fillText(sub, w / 2, 98); } g.restore();
    }));
  }
  // a window on a wall looking along ry: frame, pane, sill, sunshade, bars
  win(x, y, z, ry, w, h, o = {}) {
    const K = this.K, f = o.frame ?? 0xf0ebe0; K.push(x, y, z, 0, ry, 0); K.box('s', w + 0.14, h + 0.14, 0.06, 0, 0, 0.02, f, 0); K.quad(this.r() < 0.4 ? 'lit' : 'g', w, h, 0, 0, 0.056, 0x3c4a55); if (w > 0.9) K.box('s', 0.05, h, 0.03, 0, 0, 0.06, f, 0);
    if (o.shade !== false) K.box('s', w + 0.5, 0.07, 0.5, 0, h / 2 + 0.2, 0.25, o.shade ?? 0xb9b2a4, 0); K.box('s', w + 0.26, 0.06, 0.16, 0, -h / 2 - 0.1, 0.08, 0xa8a296, 0); K.pop();
    if (o.bars) { const D = this.D; D.push(x, y, z, 0, ry, 0); for (let i = 0; i < 6; i++) D.box('m', 0.02, h, 0.02, (i / 5 - 0.5) * w * 0.94, 0, 0.11, 0x3b3d3f, 0); D.pop(); }
  }
  rail(a, b, y, h, c) { // railing from a to b ([x, z]) at height y
    const K = this.D, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(l / 0.16)); K.bar('m', [a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.028, c, 5);
    for (let i = 0; i <= n; i++) K.box('m', 0.018, h, 0.018, a[0] + ((b[0] - a[0]) * i) / n, y + h / 2, a[1] + ((b[1] - a[1]) * i) / n, c, 0);
  }
  tin(w, d, x, y, z, rx, c) { const n = Math.round(w / 0.12) + 1; this.K.push(x, y, z, rx, 0, 0); this.K.grid('m', [0, 1].map((j) => [...Array(n)].map((_, i) => [(i / (n - 1) - 0.5) * w, Math.sin(i * 1.571) * 0.03, (j - 0.5) * d])), c); this.K.pop(); }
  wallTin(w, h, x, z, ry, c) { const n = Math.round(w / 0.12) + 1; this.K.push(x, h / 2, z, 0, ry, 0); this.K.grid('m', [0, 1].map((j) => [...Array(n)].map((_, i) => [(i / (n - 1) - 0.5) * w, (j - 0.5) * h, Math.sin(i * 1.571) * 0.028])), c); this.K.pop(); }
  tank(x, y, z, r = 0.55, c = 0x1b1c1e) { const K = this.K; K.cyl('s', r, r, 1.1, x, y + 0.95, z, c, 14); K.cyl('s', r, r * 0.45, 0.25, x, y + 1.62, z, c, 14); for (const a of [0.8, 2.4, 4, 5.5]) K.box('s', 0.1, 0.42, 0.1, x + Math.cos(a) * r * 0.7, y + 0.21, z + Math.sin(a) * r * 0.7, 0x8d877b, 0); }
  ac(x, y, z, ry) { const D = this.D; D.push(x, y, z, 0, ry, 0); D.box('s', 0.85, 0.6, 0.32, 0, 0, 0.22, 0xdad6cc, 0.02); D.cyl('m', 0.22, 0.22, 0.02, -0.14, 0, 0.385, 0x3c3e40, 14, Math.PI / 2); D.pop(); }

  // ---- old quarter ----
  jhuggi({ w, d, h: H, f }) {
    const { K, D, r } = this, t = r(), brick = t < 0.42, tin = t > 0.82, col = brick ? this.pick([0x8f4a30, 0x9c5638, 0x7f4230]) : this.pick(PAINT0), slot = brick ? 'b' : 's', Z = d / 2;
    K.box('s', w + 0.4, 0.3, d + 0.4, 0, 0.05, 0, 0x7d7264, 0);
    if (!tin) K.box(slot, w, H, d, 0, H / 2, 0, col, 0); else for (const s of [1, -1]) { this.wallTin(w, H, 0, Z * s, 0, r() < 0.5 ? 0x6f8fa6 : 0x8a8f90); this.wallTin(d, H, (w / 2) * s, 0, Math.PI / 2, 0x9a6a48); }
    if (!brick && !tin && r() < 0.6) K.box('s', w + 0.02, 0.9, d + 0.02, 0, 0.45, 0, this.pick([0x3f6f86, 0x6d4a6f, 0x3f7a63, 0x9b4b33]), 0);
    // door, step, windows
    const dx = (r() < 0.5 ? -1 : 1) * w * 0.22; K.box('s', 1.06, 2.06, 0.08, dx, 1.2, Z + 0.02, 0x3b2c20, 0); K.box(r() < 0.5 ? 'm' : 's', 0.92, 1.95, 0.05, dx, 1.16, Z + 0.06, this.pick([0x2f6f7f, 0x6b4327, 0x7c8c3d, 0x8a3328]), 0); K.box('s', 1.5, 0.2, 0.6, dx, 0.12, Z + 0.4, 0x8a8070, 0); D.ball('m', 0.03, dx + 0.36, 1.1, Z + 0.1, 0xc9a24e, 1, 1, 1, 6);
    this.win(-dx * 1.1, 1.55, Z, 0, 0.8, 0.8, { bars: true, frame: 0x4c3a2a, shade: r() < 0.5 ? 0x8f8674 : false }); this.win(0, 1.6, -Z, Math.PI, 0.7, 0.6, { bars: true, frame: 0x4c3a2a, shade: false });
    if (f === 2) { // a half-built upper room and a ladder
      const hh = 2.3, ww = w * 0.62, sx = -dx * 0.6; K.box('s', w + 0.3, 0.16, d + 0.3, 0, H + 0.06, 0, 0x9b9282, 0); K.box(brick ? 's' : 'b', ww, hh, d * 0.8, sx, H + 0.1 + hh / 2, -d * 0.08, brick ? this.pick(PAINT0) : 0x8f4a30, 0); this.tin(ww + 0.7, d * 0.8 + 0.8, sx, H + hh + 0.3, -d * 0.06, 0.1, 0x8d9294); this.win(sx, H + 1.3, d * 0.32, 0, 0.8, 0.9, { frame: 0x4c3a2a, shade: false });
      for (const s of [-0.22, 0.22]) D.bar('s', [dx + s, 0.2, Z + 1.1], [dx + s, H + 0.9, Z + 0.1], 0.035, 0x8a6a44, 5); for (let i = 0; i < 8; i++) D.bar('s', [dx - 0.22, 0.5 + i * 0.36, Z + 1.0 - i * 0.115], [dx + 0.22, 0.5 + i * 0.36, Z + 1.0 - i * 0.115], 0.02, 0x8a6a44, 4);
    } else if (r() < 0.62) { // sheet roof held down with stones and an old tyre
      const s = 0.09 + r() * 0.06, c = this.pick([0x8d9294, 0x8a4f30, 0x7d8688, 0x3f6f9a]); this.tin(w + 0.7, d + 1.0, 0, H + 0.22 + s * Z, 0.12, s, c); K.box(slot, w, s * d + 0.2, 0.1, 0, H + s * Z + 0.1, -Z + 0.05, col, 0);
      for (let i = 0; i < 5; i++) { const x = (r() - 0.5) * w, z = (r() - 0.5) * d; D.ball('s', 0.13 + r() * 0.07, x, H + 0.32 + s * Z - z * s, z, 0x77706a, 1.3, 0.7, 1, 7); } if (r() < 0.5) { D.push(w * 0.2, H + 0.4 + s * Z + d * 0.2 * s, -d * 0.2, Math.PI / 2 + s, 0, 0); D.add('s', new THREE.TorusGeometry(0.27, 0.1, 6, 14), 0x1a1a1b); D.pop(); }
      if (r() < 0.35) K.grid('s', [0, 1, 2, 3].map((j) => [...Array(7)].map((_, i) => [(i / 6 - 0.5) * w * 0.8, H + 0.34 + s * Z - (j / 3 - 0.5) * d * 0.7 * s + 0.05 * Math.sin(i * 2.1 + j), (j / 3 - 0.5) * d * 0.7])), 0x2a63a8);
    } else { // flat roof: parapet, tank and washing
      K.box('s', w + 0.3, 0.16, d + 0.3, 0, H + 0.06, 0, 0x9b9282, 0); for (const s of [1, -1]) { K.box(slot, w + 0.2, 0.5, 0.12, 0, H + 0.36, s * (Z + 0.05), col, 0); K.box(slot, 0.12, 0.5, d, s * (w / 2 + 0.05), H + 0.36, 0, col, 0); } this.tank(-w * 0.25, H + 0.1, -d * 0.2, 0.42, this.pick([0x1b1c1e, 0x2c5a86]));
      D.bar('s', [-w / 2, H + 1.7, d * 0.2], [w / 2, H + 1.7, d * 0.2], 0.008, 0xd9d2c0, 3); for (const s of [1, -1]) D.bar('s', [(s * w) / 2, H + 0.5, d * 0.2], [(s * w) / 2, H + 1.75, d * 0.2], 0.025, 0x6d5a40, 5);
      for (let i = 0; i < 6; i++) { const cw = 0.4 + r() * 0.35, ch = 0.5 + r() * 0.4; D.grid('s', [0, 1].map((j) => [0, 1, 2].map((q) => [-w / 2 + 0.7 + (i * (w - 1.2)) / 6 + (q / 2) * cw, H + 1.7 - j * ch, d * 0.2 + 0.04 * Math.sin(q * 2 + i) * j])), this.pick([0xc2412d, 0xe9e2d0, 0x2f6d9b, 0xe0a52c, 0x7a3f74, 0x4f8a5b])); }
    }
    // life by the door
    if (r() < 0.6) D.cyl('s', 0.3, 0.3, 0.9, dx + (dx > 0 ? -1.2 : 1.2), 0.5, Z + 0.5, this.pick([0x2c5a86, 0x27608a, 0x7a2f24]), 12); if (r() < 0.5) for (let i = 0; i < 3; i++) D.ball('s', 0.16, dx + 0.9 + i * 0.3, 0.3, Z + 0.35, 0x9a5a36, 1, 0.95, 1, 8);
    if (r() < 0.3) { D.push(-dx, 0, Z + 1.1, 0, r() * 0.4, 0); for (const i of [-0.9, 0.9]) for (const j of [-0.4, 0.4]) D.cyl('s', 0.035, 0.035, 0.48, i, 0.24, j, 0x5d432d, 5); D.box('s', 1.8, 0.05, 0.8, 0, 0.46, 0, 0xc9b98e, 0); D.pop(); }
    if (r() < 0.35) K.grid('s', [0, 1, 2].map((j) => [...Array(5)].map((_, i) => [(i / 4 - 0.5) * w * 0.8, H - 0.1 - j * 0.2, Z + j * 0.7 + 0.05])), this.pick([0x2a63a8, 0xb9762e, 0x8a8f90]));
  }
  adda({ w, d }) {
    const { K, D } = this; K.box('s', w + 2, 0.22, d + 2, 0, 0.02, 0, 0xa39b8c, 0); for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * (w - 1); K.bar('m', [x, 0, -d / 2 + 0.3], [x, 3.3, -d / 2 + 0.3], 0.09, 0x2f5f86, 8); K.bar('m', [x, 3.2, -d / 2 + 0.3], [x, 3.75, d / 2 + 0.6], 0.07, 0x2f5f86, 6); } this.tin(w + 1, d + 2, 0, 3.6, 0.1, -0.1, 0xc9ccc9); K.box('s', w, 1.1, 0.2, 0, 0.6, -d / 2, 0x3f6f86, 0);
    this.board(6, 1, 0, 4.4, d / 2 + 0.7, 0, ['BUS STATION', 'all routes', '#14315f', '#ffe14d']); for (const x of [-5, 0, 5]) { D.box('s', 3, 0.08, 0.5, x, 0.55, -d / 2 + 1, 0x6b4a30, 0); for (const s of [-1.2, 1.2]) D.box('m', 0.08, 0.5, 0.4, x + s, 0.3, -d / 2 + 1, 0x2b2d30, 0); }
  }
  nal() { const { K, D } = this; K.box('s', 2.4, 0.2, 2.4, 0, 0.06, 0, 0x9b948a, 0); K.cyl('m', 0.09, 0.08, 1.1, 0, 0.65, 0, 0x2f7a57, 12); K.box('m', 0.22, 0.2, 0.22, 0, 1.25, 0, 0x2f7a57, 0.03); K.bar('m', [0, 1.28, -0.05], [0, 1.02, -0.95], 0.025, 0x2f7a57, 6); K.bar('m', [0, 0.95, 0.05], [0, 0.85, 0.4], 0.035, 0x2f7a57, 8); D.cyl('m', 0.13, 0.17, 0.3, 0, 0.3, 0.42, 0xb9bcbd, 14); D.cyl('m', 0.13, 0.17, 0.3, 0.5, 0.3, 0.7, 0xa9782f, 14); }

  // ---- colony ----
  makaan({ w, d, f }) {
    const { K, D, r } = this, c = this.pick(PAINT1), trim = r() < 0.5 ? 0xf1ebdd : this.pick([0x9b4b33, 0x7a6a58, 0x5d7f86]), fh = 3.1, Z = d / 2, n = Math.max(2, Math.round(w / 3.6)), mid = n >> 1, bal = r() < 0.75;
    K.box('s', w + 0.7, 0.5, d + 0.7, 0, 0.05, 0, 0x8d877b, 0); K.box('s', w, f * fh + 0.4, d, 0, (f * fh + 0.4) / 2, 0, c, 0);
    for (let k = 0; k < f; k++) {
      const y = 0.4 + k * fh; K.box('s', w + 0.14, 0.18, d + 0.14, 0, y + fh - 0.05, 0, trim, 0);
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * w;
        if (k === 0 && i === mid) { K.box('s', 1.5, 2.4, 0.1, x, y + 1.2, Z + 0.02, 0x4a3524, 0); K.box('s', 1.2, 2.25, 0.08, x, y + 1.12, Z + 0.06, this.pick([0x6b4327, 0x2f4a3f]), 0.02); K.box('s', 2.4, 0.1, 1.3, x, y + 2.65, Z + 0.6, trim, 0); for (const s of [0, 1, 2]) K.box('s', 2, 0.14, 0.32, x, 0.36 - s * 0.13, Z + 0.3 + s * 0.3, 0xa09888, 0); }
        else if (bal && k > 0 && i % 2 === mid % 2) {
          K.box('s', 2.6, 0.14, 1.25, x, y, Z + 0.6, trim, 0); this.win(x, y + 1.15, Z, 0, 1.5, 2.1, { shade: false }); for (const s of [1, -1]) this.rail([x + s * 1.25, Z], [x + s * 1.25, Z + 1.18], y + 0.06, 0.95, 0x2b2d30); this.rail([x - 1.25, Z + 1.18], [x + 1.25, Z + 1.18], y + 0.06, 0.95, 0x2b2d30);
          if (r() < 0.6) { D.cyl('s', 0.14, 0.18, 0.28, x + 0.9, y + 0.25, Z + 0.95, 0x9a5a36, 10); D.ball('s', 0.28, x + 0.9, y + 0.6, Z + 0.95, 0x3f6b2c, 1, 1, 1, 8); }
        } else this.win(x, y + 1.5, Z, 0, 1.3, 1.3, { bars: k === 0 });
        this.win(x, y + 1.5, -Z, Math.PI, 1.1, 1.2, { bars: k === 0 }); if (r() < 0.25) this.ac(x + 1.15, y + 1.1, -Z, Math.PI);
      }
      for (const s of [1, -1]) for (const z of [-d * 0.25, d * 0.2]) if (r() < 0.8) this.win((s * w) / 2, y + 1.5, z, (s * Math.PI) / 2, 1.1, 1.2, { bars: k === 0 });
    }
    const y = f * fh + 0.4; for (const s of [1, -1]) { K.box('s', w + 0.1, 0.9, 0.16, 0, y + 0.45, s * (Z - 0.04), trim, 0); K.box('s', 0.16, 0.9, d, s * (w / 2 - 0.04), y + 0.45, 0, trim, 0); } K.box('s', 3, 2.4, 3.2, -w * 0.25, y + 1.2, -d * 0.2, c, 0); K.box('s', 3.4, 0.16, 3.6, -w * 0.25, y + 2.45, -d * 0.2, trim, 0); this.tank(w * 0.25, y, -d * 0.2); if (r() < 0.6) this.tank(w * 0.25 - 1.4, y, -d * 0.2);
    for (const s of [1, -1]) D.bar('m', [s * (w / 2 - 0.3), 0.2, -Z - 0.08], [s * (w / 2 - 0.3), y, -Z - 0.08], 0.05, 0x8f9092, 6); if (r() < 0.5) { D.bar('m', [w * 0.1, y, d * 0.2], [w * 0.1, y + 1.4, d * 0.2], 0.02, 0x8f9092, 5); D.push(w * 0.1, y + 1.4, d * 0.2, -0.7, 0.4, 0); D.add('m', new THREE.SphereGeometry(0.42, 14, 6, 0, 6.3, 0, 1.1), 0xc9ccc9); D.pop(); }
  }
  dukaan(b, sign) {
    const { K, D, r } = this, { w, d, h } = b, c = this.pick(PAINT1), t = sign || SHOPS[b.v % SHOPS.length], z = d / 2, cw = w - 0.2; K.box('s', w + 0.1, 0.4, d + 1.4, 0, 0, 0.2, 0xa39b8c, 0); K.box('s', w, h, d - 1.2, 0, h / 2, -0.6, c, 0); for (const s of [1, -1]) K.box('s', 0.3, 3.2, 1.3, s * (w / 2 - 0.15), 1.6, z - 0.6, c, 0); K.box('s', w, 0.35, 1.5, 0, 3.15, z - 0.5, c, 0);
    // open front: back wall, shelves of goods, counter
    K.box('s', w - 0.6, 2.9, 0.06, 0, 1.6, z - 1.16, 0xe8dcc0, 0); for (let k = 0; k < 4; k++) { K.box('s', w - 0.8, 0.05, 0.4, 0, 0.75 + k * 0.6, z - 0.95, 0x6b4a30, 0); for (let i = 0; i < 12; i++) D.box('s', 0.2 + r() * 0.2, 0.25 + r() * 0.2, 0.25, ((i + 0.5) / 12 - 0.5) * (w - 1), 0.92 + k * 0.6, z - 0.95, this.pick([0xb3261c, 0xe0a52c, 0x2f6d9b, 0x3f7a4f, 0xe9e2d0, 0x7a3f74, 0xc65a1e]), 0); }
    K.box('s', w * 0.55, 1.0, 0.5, -w * 0.15, 0.7, z - 0.3, 0x7a5a3c, 0.02); K.quad('g', w * 0.5, 0.6, -w * 0.15, 0.75, z - 0.04, 0x9fb3bd);
    if (r() < 0.8) { const A = this.pick([0xb3261c, 0x1f5f34, 0x14315f, 0xc65a1e]); for (let i = 0; i < 8; i++) { const X = (q) => ((i + q) / 8 - 0.5) * cw, C = i % 2 ? A : 0xf3ecdb; K.grid('s', [0, 1].map((j) => [0, 1].map((q) => [X(q), 3.0 - j * 0.55, z + 0.2 + j * 1.3])), C); K.grid('s', [0, 1].map((j) => [0, 1].map((q) => [X(q), 2.45 - j * 0.2, z + 1.5])), C); } }
    this.board(w - 0.5, (w - 0.5) / 4.6, 0, 3.35 + (w - 0.5) / 9.2, z + 0.32, 0, t); for (let i = 0; i < 3; i++) this.win(((i + 0.5) / 3 - 0.5) * w, 5.55, z - 1.2, 0, 1.3, 1.1, { shade: false }); for (let i = 0; i < 2; i++) this.win((i - 0.5) * w * 0.5, 5.0, -z, Math.PI, 1.1, 1.2); for (const s of [1, -1]) K.box('s', w, 0.7, 0.14, 0, h + 0.3, s > 0 ? z - 1.24 : -z + 0.06, c, 0); this.tank(w * 0.2, h, -d * 0.2);
    for (let i = 0; i < 3; i++) if (r() < 0.7) { const x = w * 0.18 + i * 0.8; D.box('s', 0.7, 0.5, 0.55, x, 0.45, z + 0.55, 0x8a6a44, 0.02); for (let k = 0; k < 7; k++) D.ball('s', 0.1, x + (r() - 0.5) * 0.5, 0.75, z + 0.55 + (r() - 0.5) * 0.35, this.pick([0xc2412d, 0xe08a1c, 0x5f8f2f, 0xd9c02e]), 1, 1, 1, 6); }
  }
  rozgar(b) { this.dukaan(b, ['JOB CENTRE', 'find work  •  hire people', '#14315f', '#ffffff']); }
  sachiv() {
    const { K, D } = this, S = 0xd9c6a0, R = 0xa8573c, W = 0xf1e8d4; K.box('s', 48, 0.9, 24, 0, 0.1, 0.5, 0xb9a98a, 0); K.box('s', 46, 9.6, 18, 0, 5.3, -2, S, 0); K.box('s', 46.5, 1.1, 18.5, 0, 1.0, -2, R, 0); for (const y of [5.4, 10.2]) K.box('s', 46.8, 0.35, 18.8, 0, y, -2, W, 0); for (const s of [1, -1]) { K.box('s', 46.4, 0.9, 0.25, 0, 10.8, -2 + s * 9, S, 0); K.box('s', 0.25, 0.9, 18, s * 23, 10.8, -2, S, 0); }
    for (let i = 0; i < 12; i++) { const x = -20.9 + i * 3.8; for (const y of [3.3, 7.8]) { if (Math.abs(x) > 9.5) this.win(x, y, 7, 0, 1.4, 2.3, { shade: W }); this.win(x, y, -11, Math.PI, 1.4, 2.2, { shade: W }); } } for (const s of [1, -1]) for (let i = 0; i < 4; i++) for (const y of [3.3, 7.8]) this.win(s * 23, y, -9 + i * 4.6, (s * Math.PI) / 2, 1.4, 2.2, { shade: W });
    // porch: columns, steps, pediment, doors
    K.box('s', 18, 1.0, 4.6, 0, 10.3, 8.8, W, 0); K.box('s', 18, 0.4, 4.6, 0, 0.5, 8.8, 0xcdbd9c, 0); for (let i = 0; i < 6; i++) { const x = -7.8 + i * 3.12; K.cyl('s', 0.5, 0.42, 8.6, x, 5.2, 10.4, W, 18); K.cyl('s', 0.68, 0.68, 0.35, x, 0.85, 10.4, W, 18); K.box('s', 1.2, 0.4, 1.2, x, 9.6, 10.4, W, 0.04); } for (let i = 0; i < 5; i++) K.box('s', 16, 0.16, 0.45, 0, 0.6 - i * 0.14, 11.3 + i * 0.42, 0xcdbd9c, 0);
    K.grid('s', [[[-9.2, 10.8, 11.1], [9.2, 10.8, 11.1]], [[0, 13.2, 11.1], [0, 13.2, 11.1]]], S); for (const s of [1, -1]) K.grid('s', [[[s * 9.3, 10.8, 11.2], [s * 9.3, 10.8, 4]], [[0, 13.3, 11.2], [0, 13.3, 4]]], R);
    K.box('s', 3, 4.4, 0.15, 0, 2.9, 7.05, 0x4a3022, 0); for (const s of [1, -1]) K.box('s', 1.35, 4.1, 0.1, s * 0.72, 2.8, 7.16, 0x6b4327, 0.03); for (const x of [-5, 5]) this.win(x, 3.2, 7, 0, 1.8, 2.8, { shade: false }); for (const x of [-5, 0, 5]) this.win(x, 7.8, 7, 0, 1.8, 2.2, { shade: false }); this.board(13, 1.0, 0, 10.3, 11.17, 0, ['CITY HALL', '', '#f1e8d4', '#5a2a1c']);
    // drum, dome and corner turrets
    K.cyl('s', 4.8, 4.8, 3.2, 0, 12.4, -2, S, 32); K.cyl('s', 5.2, 5.2, 0.4, 0, 14, -2, W, 32); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; K.push(Math.sin(a) * 4.8, 12.5, -2 + Math.cos(a) * 4.8, 0, a, 0); K.quad('lit', 0.9, 1.9, 0, 0, 0.03, 0x3c4a55); K.pop(); }
    const g = new THREE.SphereGeometry(4.6, 32, 14, 0, 6.2832, 0, Math.PI / 2); g.scale(1, 1.06, 1); g.translate(0, 14.1, -2); K.add('s', g, 0xd8cfb8); K.cyl('s', 0.7, 0.5, 1.4, 0, 19.5, -2, W, 14); K.ball('m', 0.45, 0, 20.5, -2, 0xd9a62c, 1, 1, 1, 12); K.bar('m', [0, 20.8, -2], [0, 22.4, -2], 0.05, 0xd9a62c, 6);
    for (const s of [1, -1]) { K.cyl('s', 1.6, 1.6, 2.2, s * 20, 11.6, 4, S, 18); const q = new THREE.SphereGeometry(1.6, 18, 8, 0, 6.2832, 0, Math.PI / 2); q.translate(s * 20, 12.7, 4); K.add('s', q, 0xd8cfb8); D.ball('s', 0.8, s * 11.5, 1.0, 11, 0x3f6b2c, 1, 1, 1, 10); }
  }
  jhanda() { const { K } = this; for (const [s, y] of [[2, 0.2], [1.5, 0.5], [1, 0.8]]) K.box('s', s, 0.32, s, 0, y, 0, 0xd9c6a0, 0); K.bar('m', [0, 0.9, 0], [0, 12, 0], 0.07, 0xd8dadb, 10, 0.04); K.ball('m', 0.12, 0, 12.1, 0, 0xd9a62c, 1, 1, 1, 10); for (const [j, c] of [[0, 0xf2b705], [1, 0xf3f0e6], [2, 0x1f6f5c]]) K.grid('s', [0, 1].map((q) => [...Array(9)].map((_, i) => [0.06 + i * 0.36, 11.8 - (j + q) * 0.65 - i * 0.02, Math.sin(i * 0.9) * 0.16])), c); }
  palm({ x, z, yaw, h, s }) { (this.palms ||= []).push([x, z, yaw, h, s]); }
  hedge({ w, d }) { // clipped box hedge between stone piers
    const { K } = this, n = Math.round(d / 9); K.box('s', w + 0.3, 0.5, d, 0, 0.15, 0, 0xd8d0c0, 0); K.box('s', w, 1.3, d, 0, 1.0, 0, 0x35602a, 0.12); for (let i = 0; i < d / 0.8; i++) K.ball('s', 0.42, (this.r() - 0.5) * 0.3, 1.5 + this.r() * 0.12, (i + 0.5) * 0.8 - d / 2, i % 3 ? 0x3c6a2c : 0x467832, 1.15, 0.6, 1.2, 8);
    for (let i = 0; i <= n; i++) { const z = (i / n - 0.5) * d; K.box('s', 1.1, 2.3, 1.1, 0, 1, z, 0xe6dfd0, 0.04); K.box('s', 1.4, 0.2, 1.4, 0, 2.2, z, 0xf3eee2, 0.04); K.ball('s', 0.42, 0, 2.75, z, 0x3a6a2d, 1, 1.15, 1, 10); }
  }
  fuhara({ s: k = 1 } = {}) {
    this.K.push(0, 0, 0, 0, 0, 0, k); this.basin(); this.K.pop();
  }
  basin() {
    const { K } = this, ring = (r0, h, y, c) => { const g = new THREE.LatheGeometry([[r0 + 0.3, 0], [r0 + 0.3, h], [r0, h], [r0, 0.2]].map(([a, b]) => new THREE.Vector2(a, b)), 32); g.translate(0, y, 0); K.add('s', g, c); }, disc = (r0, y) => { const w = new THREE.CircleGeometry(r0, 32); w.rotateX(-Math.PI / 2); w.translate(0, y, 0); K.add('w', w); };
    ring(2.9, 0.7, 0, 0xcdbd9c); disc(3, 0.5); K.cyl('s', 0.3, 0.2, 1.4, 0, 0.9, 0, 0xcdbd9c, 14); ring(0.9, 0.25, 1.5, 0xcdbd9c); disc(1, 1.7); K.cyl('s', 0.14, 0.05, 0.8, 0, 2, 0, 0xcdbd9c, 10);
  }

  // ---- rich quarter ----
  bangla(b) { if (!b.m) this.villa(b); this.pool(b); }
  villa({ w, d, v }) {
    const { K, D, r } = this, W = this.pick([0xf2efe8, 0xe8e2d6, 0xdcdad4]), wood = 0x8a5a36, dk = 0x2c2e31, m = v % 2 ? 1 : -1, Z = d / 2, P = (s, x, w2) => m * w * x + s * w2; K.box('s', w + 4, 0.35, d + 4, 0, 0.05, 0, 0xcfc9bd, 0);
    K.box('s', w, 3.3, d, 0, 1.75, 0, W, 0); K.box('s', w + 1.6, 0.3, d + 1.8, 0, 3.5, 0.3, 0xf7f5f0, 0.03); K.box('s', w * 0.68, 3.2, d * 0.86, P(0, 0.14, 0), 5.2, -d * 0.06, W, 0); K.box('s', w * 0.68 + 1.6, 0.28, d * 0.86 + 2, P(0, 0.14, 0), 6.95, 0.1, 0xf7f5f0, 0.03); K.box('s', w * 0.2, 3.1, 0.3, P(0, -0.36, 0), 1.8, Z + 0.1, wood, 0); for (let i = 0; i < 14; i++) D.box('s', 0.04, 3.1, 0.05, P(1, -0.36, (i / 13 - 0.5) * w * 0.2), 1.8, Z + 0.27, 0x6b4327, 0);
    const big = (x, y, z, ww, hh, ry) => { K.push(x, y, z, 0, ry, 0); K.box('s', ww + 0.16, hh + 0.16, 0.08, 0, 0, 0, dk, 0); K.quad(r() < 0.6 ? 'lit' : 'g', ww, hh, 0, 0, 0.06, 0x31414d); const n = Math.round(ww / 1.4); for (let i = 1; i < n; i++) K.box('s', 0.05, hh, 0.04, (i / n - 0.5) * ww, 0, 0.07, dk, 0); K.pop(); };
    big(P(0, 0.12, 0), 1.75, Z, w * 0.56, 2.7, 0); big(P(0, 0.14, 0), 5.1, d * 0.37, w * 0.56, 2.4, 0); for (const s of [1, -1]) big((s * w) / 2, 1.8, 0, d * 0.5, 2.2, (s * Math.PI) / 2); big(0, 1.9, -Z, w * 0.6, 1.8, Math.PI); big(P(0, 0.14, 0), 5.2, -d * 0.49, w * 0.45, 1.6, Math.PI);
    K.box('s', 1.3, 2.5, 0.12, P(0, -0.2, 0), 1.5, Z + 0.05, 0x5a3a22, 0.02); K.box('m', 0.05, 0.8, 0.08, P(1, -0.2, 0.45), 1.5, Z + 0.16, 0xc9cdcf, 0.01); K.quad('g', w * 0.66, 0.95, P(0, 0.12, 0), 4.15, Z + 1.05, 0x9fb9c4); K.bar('m', [P(-1, 0.12, w * 0.33), 4.64, Z + 1.05], [P(1, 0.12, w * 0.33), 4.64, Z + 1.05], 0.03, 0xc9cdcf, 6);
    for (const x of [-1, 1]) K.cyl('s', 0.16, 0.16, 3.3, x * (w / 2 + 0.5), 1.75, Z + 0.9, dk, 10); for (let i = 0; i < 4; i++) { const x = -w / 2 + 1 + (i * (w - 2)) / 3; D.box('s', 0.5, 0.5, 0.5, x, 0.45, Z + 1.6, 0x55585b, 0.02); D.ball('s', 0.42, x, 1.0, Z + 1.6, 0x3a6a2d, 1, 1, 1, 10); } for (let i = 0; i < 2; i++) K.box('m', 1.9, 0.05, 1.1, P(1, 0.14, -1.2 + i * 2.3), 7.35, -1, 0x16243f, 0, 0.35);
  }
  // pool and loungers, beside the drive
  pool({ w, d, v }) {
    const { K, D } = this, Z = d / 2, P0 = poolAt({ w, d, v }), px = P0.x; for (const s of [-1, 1]) { K.box('s', 2 * P0.hw + 0.8, 0.9, 0.4, px, 0.15, P0.z + s * (P0.hd + 0.2), 0xe6e0d4, 0.03); K.box('s', 0.4, 0.9, 2 * P0.hd, px + s * (P0.hw + 0.2), 0.15, P0.z, 0xe6e0d4, 0.03); K.box('s', 2 * P0.hw + 0.9, 0.07, 0.5, px, 0.62, P0.z + s * (P0.hd + 0.2), 0xf7f5f0, 0.02); K.box('s', 0.5, 0.07, 2 * P0.hd, px + s * (P0.hw + 0.2), 0.62, P0.z, 0xf7f5f0, 0.02); } K.quad('w', 2 * P0.hw, 2 * P0.hd, px, 0.46, P0.z, 0xffffff, -Math.PI / 2); // a raised pool with a rim you can bump into
    for (const s of [0, 1]) { const x = px - 2 + s * 1.2; D.box('s', 0.7, 0.1, 1.5, x, 0.45, Z + 8.4, 0xf3f0e6, 0.03); D.box('s', 0.7, 0.08, 0.6, x, 0.68, Z + 9.3, 0xf3f0e6, 0.03, 0.8); }
  }
  ahata({ w, d }) {
    const { K, D } = this, W = w / 2, Q = d / 2, g = 2.9, wall = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 1.1); K.push((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, Math.atan2(-(z1 - z0), x1 - x0), 0); K.box('s', l, 1.7, 0.26, 0, 0.75, 0, 0xe9e3d6, 0); K.box('s', l + 0.1, 0.12, 0.4, 0, 1.65, 0, 0xbdb5a5, 0); for (let i = 0; i < n; i++) K.ball('s', 0.6, ((i + 0.5) / n - 0.5) * l, 1.95, 0, i % 3 ? 0x3c6a2c : 0x467832, 1.1, 0.72, 0.6, 9); K.pop(); };
    wall(-W, -Q, W, -Q); wall(-W, -Q, -W, Q); wall(W, -Q, W, Q); wall(-W, Q, -g, Q); wall(g, Q, W, Q);
    for (const s of [1, -1]) { K.box('s', 0.6, 2.6, 0.6, s * g, 1.2, Q, 0x4a4d50, 0.03); K.box('lamp', 0.3, 0.35, 0.3, s * g, 2.7, Q, 0xffffff, 0.03); for (let i = 0; i < 10; i++) D.box('m', 0.04, 1.8, 0.04, s * (g - 0.05), 1.1, Q - 0.3 - i * 0.26, 0x1c1d1f, 0); D.box('m', 0.05, 0.07, 2.6, s * (g - 0.05), 2.0, Q - 1.5, 0xc9a24e, 0); D.box('m', 0.05, 0.07, 2.6, s * (g - 0.05), 0.35, Q - 1.5, 0x1c1d1f, 0); } // the gates stand open
    K.box('s', 4.6, 0.06, d * 0.42, 0, 0.03, Q - d * 0.21 + 0.5, 0xa9a294, 0);
  }
  tower({ w, d, h, f }) {
    const { K, D } = this, fh = (h - 5) / (f - 1), X = w / 2, Z = d / 2, top = 4, turn = (fn) => { for (let a = 0; a < 4; a++) { K.push(0, 0, 0, 0, (a * Math.PI) / 2, 0); fn(a); K.pop(); } };
    K.box('s', w + 6, 0.4, d + 8, 0, 0.1, 0, 0xc2bdb2, 0); K.box('s', w - 2, 5, d - 2, 0, 2.5, 0, 0x2c2f33, 0); turn(() => { K.quad('lit', w - 2.6, 4.2, 0, 2.4, Z - 0.97, 0x5b7482); for (let i = 0; i < 6; i++) K.cyl('s', 0.4, 0.4, 5, (i / 5 - 0.5) * (w - 1.2), 2.5, Z - 0.5, 0xe4e0d6, 14); }); K.box('s', w + 0.6, 0.6, d + 0.6, 0, 5.1, 0, 0xe4e0d6, 0);
    for (let k = 0; k < f - 1; k++) { const y = 5.3 + k * fh, c = k % 2 ? 0x4f7f98 : 0x46748c, s = k >= f - 1 - top ? 0.82 : 1; K.box('s', w * s - 0.1, fh, d * s - 0.1, 0, y + fh / 2, 0, 0x1f2a31, 0); turn(() => { for (let i = 0; i < 5; i++) K.quad(this.r() < 0.35 ? 'lit' : 'g', (w * s) / 5 - 0.08, fh - 0.35, ((i + 0.5) / 5 - 0.5) * w * s, y + fh / 2, Z * s, c); }); K.box('s', w * s + 0.2, 0.34, d * s + 0.2, 0, y + fh - 0.1, 0, 0xdfe3e4, 0); }
    const H = h - 5 - fh * top; turn(() => { for (let i = 1; i < 5; i++) K.box('m', 0.14, H, 0.2, (i / 5 - 0.5) * w, 5.2 + H / 2, Z + 0.05, 0xc9cdcf, 0); K.box('s', 0.7, H, 0.7, X - 0.2, 5.2 + H / 2, Z - 0.2, 0xe4e0d6, 0); });
    K.cyl('s', 5, 5, 0.3, 0, h + 0.4, 0, 0x55585b, 28); K.cyl('s', 4.4, 4.4, 0.02, 0, h + 0.555, 0, 0xf2b705, 28); K.cyl('s', 4.1, 4.1, 0.03, 0, h + 0.565, 0, 0x55585b, 28); for (const s of [-1, 1]) K.box('s', 0.5, 0.02, 3, s, h + 0.585, 0, 0xf3f0e6, 0); K.box('s', 2, 0.02, 0.5, 0, h + 0.585, 0, 0xf3f0e6, 0); K.bar('m', [X * 0.6, h, Z * 0.6], [X * 0.6, h + 9, Z * 0.6], 0.12, 0xc9cdcf, 8, 0.03);
    this.board(8, 1.5, 0, 6.5, Z + 0.4, 0, ['GLASS TOWER', 'offices  •  bank  •  sky deck', '#101a22', '#bfe4f2']); D.box('m', 3, 2.9, 0.1, 0, 1.6, Z - 0.85, 0xc9cdcf, 0);
  }

  // ---- streets ----
  street(at, ground) {
    const r = rng(31), Y = (x, z) => ground.height(x, z);
    const lampPost = (x, z, ry, rich) => {
      const { K, D } = at(x, z); K.push(x, Y(x, z), z, 0, ry, 0); D.push(x, Y(x, z), z, 0, ry, 0);
      if (rich) { K.cyl('m', 0.11, 0.06, 4.4, 0, 2.2, 0, 0x23272b, 10); K.cyl('m', 0.2, 0.16, 0.5, 0, 0.25, 0, 0x23272b, 10); K.ball('lamp', 0.24, 0, 4.6, 0, 0xffffff, 1, 1, 1, 10); D.cyl('m', 0.3, 0.1, 0.16, 0, 4.86, 0, 0x23272b, 10); }
      else { K.bar('m', [0, 0, 0], [0, 7, 0], 0.09, 0x9a9da0, 8, 0.06); K.pipe('m', [[0, 6.9, 0], [0, 7.5, 0.5], [0, 7.6, 1.6]], 0.05, 0x9a9da0, false, 6); K.box('s', 0.24, 0.12, 0.7, 0, 7.58, 1.8, 0x55585b, 0.02); K.box('lamp', 0.18, 0.03, 0.55, 0, 7.5, 1.8, 0xffffff, 0); } K.pop(); D.pop();
    };
    const [A, B, C] = CITIES;
    for (const o of [B, C]) {
      for (const [c, w] of EW) { if (Math.abs(c) > CD - 12) continue; for (let x = -CW + 18, k = 0; x < CW - 8; x += 30, k++) { if (NS.some(([n, q]) => Math.abs(x - n) < q)) continue; const s = k % 2 ? 1 : -1; lampPost(o.x + x, o.z + c + s * (w / 2 + 0.9), s > 0 ? Math.PI : 0, o === C); } }
      for (const [c, w] of NS) for (let z = -CD + 22; z < CD - 8; z += 34) { if (EW.some(([n, q]) => Math.abs(z - n) < q)) continue; const s = c < 0 ? -1 : 1; lampPost(o.x + c - s * (w / 2 + 0.9), o.z + z, (s * Math.PI) / 2, o === C); }
    }
    // power poles and slack wires in the old quarter
    const pole = (x, z) => { const { K } = at(x, z), y = Y(x, z); K.bar('s', [x, y - 0.3, z], [x, y + 7.2, z], 0.13, 0x8f897d, 7, 0.09); K.box('s', 0.1, 0.1, 1.5, x, y + 6.8, z, 0x6d5a40, 0); K.box('s', 1.5, 0.1, 0.1, x, y + 6.5, z, 0x6d5a40, 0); for (const s of [-0.6, 0, 0.6]) K.cyl('s', 0.05, 0.05, 0.16, x, y + 6.93, z + s, 0xdad6cc, 6); if (r() < 0.4) K.cyl('m', 0.28, 0.28, 0.8, x + 0.35, y + 5.4, z, 0x6f7a72, 12); return [x, y + 7, z]; };
    const wire = (a, b, n = 3) => { const { D } = at((a[0] + b[0]) / 2, (a[2] + b[2]) / 2), ew = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]); for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 0.55; D.pipe('s', [...Array(7)].map((_, k) => { const u = k / 6; return [a[0] + (b[0] - a[0]) * u + (ew ? 0 : o), a[1] + (b[1] - a[1]) * u - 4 * u * (1 - u) * (0.5 + i * 0.14), a[2] + (b[2] - a[2]) * u + (ew ? o : 0)]; }), 0.014, 0x141414, false, 3, 6); } };
    for (const [z0, off] of [[EW[1][0], 5.7], [EW[3][0], 5.7], [0, -8.3], [EW[5][0], 5.7], [EW[7][0], 5.7]]) { let p = null; const z = A.z + z0; for (let x = A.x - CW + 8; x < A.x + CW - 4; x += 25) { if (NS.some(([n]) => Math.abs(x - A.x - n) < 7)) continue; const q = pole(x, z + off); if (p) wire(p, q); p = q; for (const b of LOTS.filter((b) => b.t === 'jhuggi' && Math.hypot(b.x - x, b.z - z) < 20).slice(0, 3)) wire(q, [b.x, Y(b.x, b.z) + b.h + 0.5, b.z], 1); } }
    // benches and bins on the rich side
    for (let x = C.x - CW + 16; x < C.x + CW - 8; x += 24) for (const [c, w] of [EW[2], EW[4], EW[5], EW[6]]) { if (NS.some(([n]) => Math.abs(x - C.x - n) < 10)) continue; const z = C.z + c - w / 2 - 2.6, { D } = at(x, z), y = Y(x, z); D.box('s', 1.8, 0.07, 0.5, x, y + 0.48, z, 0x8a5a36, 0.02); D.box('s', 1.8, 0.5, 0.06, x, y + 0.8, z - 0.26, 0x8a5a36, 0.02, -0.15); for (const s of [-0.7, 0.7]) D.box('m', 0.06, 0.48, 0.45, x + s, y + 0.24, z, 0x23272b, 0); D.cyl('m', 0.24, 0.26, 0.7, x + 1.7, y + 0.4, z, 0x2f5a44, 12); }
    // a gateway over every road that comes in from the country
    const INK = [['#6b3a24', '#ffe9c4', 0xa8573c, 0xb9a284], ['#14315f', '#ffffff', 0x3d5f86, 0xd9c6a0], ['#1f3f34', '#e8d9a8', 0x2f5a44, 0xf1ece0]];
    this.avenue(at, ground, lampPost);
    for (const a of GATES) { if (a.grand) continue; const { K } = at(a.x, a.z), [bg, ink, beam, post] = INK[a.c], G = CITIES[a.c]; K.push(a.x, Y(a.x, a.z), a.z, 0, a.yaw, 0); for (const s of [-1, 1]) { K.box('s', 1.2, 10, 1.2, s * a.w, 1.9, 0, post, 0.05); K.box('s', 1.5, 0.4, 1.5, s * a.w, 7, 0, beam, 0.05); K.ball('s', 0.6, s * a.w, 7.6, 0, 0xd8cfb8, 1, 1, 1, 12); } K.box('s', a.w * 2 - 0.8, 1.3, 0.8, 0, 6.1, 0, beam, 0.04); for (const s of [0, Math.PI]) this.board(8.5, 1.1, 0, 6.1, s ? -0.43 : 0.43, s, [G.name.toUpperCase(), 'city limits', bg, ink], K); K.pop(); }
  }

  // the drive into Palm Heights: gatehouses and an arch, flower beds, lanterns with banners
  avenue(at, ground) {
    const C = CITIES[AVE.c], r = rng(404), S = 0xece5d6, T = 0xf7f3ea, G = 0xc9a24e, I = 0x1a1c1e, y0 = ground.height(C.x, C.z + CD + 30), put = (x, z, fn) => { const c = at(C.x + x, C.z + z); this.K = c.K; this.D = c.D; for (const k of [c.K, c.D]) k.push(C.x + x, ground.height(C.x + x, C.z + z), C.z + z); fn(c.K, c.D); c.K.pop(); c.D.pop(); };
    const FL = [0xd8456b, 0xf3ece0, 0xe8b62c, 0x9a4fb0, 0xe5703a];
    const lantern = (x, z, banner) => put(x, z, (K, D) => { const s = Math.sign(x); K.cyl('m', 0.3, 0.24, 0.5, 0, 0.25, 0, I, 12); K.cyl('m', 0.09, 0.06, 4.6, 0, 2.6, 0, I, 10); K.bar('m', [-0.55, 4.5, 0], [0.55, 4.5, 0], 0.035, I, 6); for (const a of [-0.55, 0.55]) { K.box('lamp', 0.24, 0.36, 0.24, a, 4.25, 0, 0xffffff, 0.03); K.cyl('m', 0.22, 0.03, 0.2, a, 4.54, 0, I, 4, 0, 0.785); } K.ball('m', 0.09, 0, 4.98, 0, G, 1, 1, 1, 8); if (banner) { K.bar('m', [0, 3.75, 0], [-s * 0.95, 3.75, 0], 0.025, I, 5); K.grid('s', [0, 1, 2].map((j) => [0, 1].map((i) => [-s * (0.14 + i * 0.75), 3.72 - j * 0.75 - (j === 2 && i ? 0.0 : j === 2 ? 0.25 : 0), 0.05 * Math.sin(j * 1.4 + i)])), 0x1f4a3a); K.box('s', 0.5, 0.06, 0.02, -s * 0.52, 3.3, 0.02, G, 0); K.box('s', 0.06, 0.9, 0.02, -s * 0.52, 2.9, 0.02, G, 0); } });
    const bed = (x, z, l) => put(x, z, (K, D) => { K.box('s', 1.5, 0.36, l, 0, 0.08, 0, 0xd8d0c0, 0.02); K.box('s', 1.24, 0.1, l - 0.26, 0, 0.26, 0, 0x2e2118, 0); for (const s of [-1, 1]) for (let i = 0; i < l / 0.5; i++) K.ball('s', 0.2, s * 0.48, 0.42, (i + 0.5) * 0.5 - l / 2, i % 2 ? 0x3c6a2c : 0x47793a, 1, 0.9, 1.4, 6); const c = FL[(r() * 5) | 0], c2 = FL[(r() * 5) | 0]; for (let i = 0; i < l * 3.2; i++) D.ball('s', 0.09 + r() * 0.05, (r() - 0.5) * 0.7, 0.42 + r() * 0.16, (r() - 0.5) * (l - 0.5), i % 4 === 0 ? 0x4a7d34 : i % 2 ? c : c2, 1.2, 0.8, 1.2, 5); });
    for (let z = CD + 8; z < CD + AVE.l - 16; z += 10.4) for (const s of [-1, 1]) { bed(s * 10.3, z + 5.2, 6.4); put(s * 18.5, z, (K) => { K.cyl('s', 0.42, 0.5, 0.55, 0, 0.3, 0, S, 12); K.cyl('s', 0.55, 0.03, 1.9, 0, 1.5, 0, 0x31592a, 10); }); }
    for (let z = CD + 8, i = 0; z < CD + AVE.l - 12; z += 15.6, i++) for (const s of [-1, 1]) lantern(s * 8, z + 2.2, i % 2 === 0); for (let z = 22, i = 0; z < CD - 8; z += 26, i++) if (!EW.some(([e]) => Math.abs(z - e) < 9)) for (const s of [-1, 1]) lantern(s * 7.7, z, i % 2 === 0);
    for (const s of [-1, 1]) for (let z = CD + 14; z < CD + AVE.l - 20; z += 17) put(s * 13.6, z + 2.5, (K, D) => { K.box('s', 2.2, 0.09, 0.55, 0, 0.5, 0, 0xe9e2d2, 0.03); for (const a of [-0.8, 0.8]) K.box('s', 0.25, 0.48, 0.5, a, 0.24, 0, 0xd0c8b8, 0.03); });
    // the gate itself
    const A = GATES.find((g) => g.grand); put(A.x - C.x, A.z - C.z, (K, D) => {
      for (const s of [-1, 1]) {
        const x = s * A.w; K.box('s', 2.2, 3.7, 2.2, x, -1.15, 0, 0xcfc6b4, 0.05); K.box('s', 1.8, 8, 1.8, x, 4.2, 0, S, 0.06); for (const [y, w] of [[0.95, 2.05], [6.0, 2.05], [8.2, 2.5], [8.5, 2.2]]) K.box('s', w, 0.26, w, x, y, 0, T, 0.05); for (const q of [-1, 1]) { K.box('s', 1.2, 4.2, 0.05, x, 3.4, q * 0.92, T, 0.03); K.box('lamp', 0.26, 0.5, 0.2, x, 4.6, q * 1.06, 0xffffff, 0.03); K.box('m', 0.34, 0.08, 0.28, x, 4.9, q * 1.06, I, 0.02); } K.cyl('s', 0.35, 0.6, 0.5, x, 8.9, 0, T, 14); K.ball('s', 0.6, x, 9.6, 0, T, 1, 1, 1, 14); K.ball('m', 0.16, x, 10.3, 0, G, 1, 1.4, 1, 8);
        // gatehouse
        const X = s * (A.w + 4); K.box('s', 4.8, 3.4, 4.8, X, -1.3, 0, 0xcfc6b4, 0.03); K.box('s', 4.2, 4.6, 4.2, X, 2.5, 0, S, 0.03); K.box('s', 4.8, 0.3, 4.8, X, 4.85, 0, T, 0.04); K.cyl('m', 3.5, 0.25, 2, X, 6, 0, 0x2f5a52, 4, 0, Math.PI / 4); K.ball('m', 0.2, X, 7.15, 0, G, 1, 1.5, 1, 8); for (const c of [-1, 1]) for (const q of [-1, 1]) K.box('s', 0.5, 4.5, 0.5, X + c * 1.95, 2.5, q * 1.95, T, 0.04);
        K.push(X, 0, 0); for (let a = 0; a < 4; a++) { K.push(0, 0, 0, 0, (a * Math.PI) / 2, 0); if (a === (s > 0 ? 3 : 1)) { K.box('s', 1.2, 2.4, 0.1, 0, 1.5, 2.12, 0x24423a, 0.02); K.ball('m', 0.05, 0.42, 1.5, 2.2, G, 1, 1, 1, 6); } else { K.box('s', 1.9, 2, 0.1, 0, 2.6, 2.1, T, 0.02); for (const q of [-0.45, 0.45]) K.quad('lit', 0.78, 1.7, q, 2.6, 2.16, 0x3c4a55); } K.pop(); } K.pop();
        // low wing wall with railings
        const W = s * (A.w + 8); K.box('s', 4.2, 3.6, 0.5, W, -0.8, 0, S, 0.03); K.box('s', 4.3, 0.14, 0.64, W, 1.06, 0, T, 0.02); for (let i = 0; i < 18; i++) { K.box('m', 0.04, 1.2, 0.04, W + (i / 17 - 0.5) * 4, 1.7, 0, I, 0); D.cyl('m', 0.04, 0.002, 0.14, W + (i / 17 - 0.5) * 4, 2.37, 0, G, 5); } K.box('m', 4.1, 0.05, 0.06, W, 2.2, 0, I, 0);
        // iron gate, standing open towards the city
        K.push(s * (A.w - 0.95), 0, -0.7, 0, s > 0 ? -1.45 - Math.PI / 2 + Math.PI : 1.45 + Math.PI / 2 - Math.PI, 0); for (let i = 0; i <= 16; i++) { const u = i / 16, t = s > 0 ? u * 4.6 : -u * 4.6, h = 2.6 + 0.9 * Math.sin(u * Math.PI * 0.5); K.box('m', 0.05, h, 0.05, t, h / 2 + 0.15, 0, I, 0); K.cyl('m', 0.05, 0.003, 0.2, t, h + 0.24, 0, G, 5); } for (const y of [0.3, 1.5, 2.6]) K.box('m', 4.6, 0.08, 0.07, s * 2.3, y, 0, y === 1.5 ? G : I, 0); for (let i = 0; i < 4; i++) { K.push(s * (0.6 + i * 1.12), 2.05, 0); K.add('m', new THREE.TorusGeometry(0.4, 0.03, 5, 18), G); K.pop(); } K.pop();
      }
      // arch
      const P = A.w - 0.9, arc = (y, rise) => [...Array(15)].map((_, i) => { const u = (i / 14) * 2 - 1; return [u * P, y + rise * Math.sqrt(Math.max(0, 1 - u * u)), 0]; }), lo = arc(5.6, 1.5), hi = lo.map(([x]) => [x, 8.6 + 0.75 * Math.cos((x / P) * 1.571), 0]);
      for (const q of [-0.55, 0.55]) K.grid('s', [lo, hi].map((R) => R.map(([x, y]) => [x, y, q])), S); K.grid('s', [-0.55, 0.55].map((q) => lo.map(([x, y]) => [x, y, q])), T); K.grid('s', [-0.75, 0.75].map((q) => hi.map(([x, y]) => [x, y + 0.2, q])), T); for (const q of [-0.75, 0.75]) K.grid('s', [0, 0.28].map((e) => hi.map(([x, y]) => [x, y - 0.08 + e, q])), T);
      for (const s of [0, Math.PI]) this.board(7.6, 0.95, 0, 8.05, s ? -0.62 : 0.62, s, ['PALM HEIGHTS', '', '#16392e', '#e9cf8a'], K); K.ball('m', 0.4, 0, 10, 0, G, 1, 1, 1, 12); K.cyl('s', 0.6, 0.35, 0.5, 0, 9.6, 0, T, 12); K.bar('m', [0, 7.1, 0], [0, 6.3, 0], 0.03, I, 5); K.box('lamp', 0.4, 0.6, 0.4, 0, 6, 0, 0xffffff, 0.04); K.cyl('m', 0.38, 0.05, 0.3, 0, 6.42, 0, I, 4, 0, 0.785);
    }); void y0;
  }
  // tall palms, one instanced mesh for the trunks and one for the crowns
  plant(scene, ground, q) {
    const L = this.palms || []; if (!L.length) return; const r = rng(8), K = new Kit(), H = 9; for (let i = 0; i < 12; i++) { const y = (i / 12) * H, a = 0.2 - 0.07 * Math.min(1, i / 5) + (i === 0 ? 0.1 : 0); K.cyl('t', a, a * 0.88, H / 12 + 0.02, 0.03 * Math.sin(i * 0.7), y + H / 24, 0.03 * Math.cos(i), i % 2 ? 0x8f8676 : 0x9c9484, 9); } K.cyl('t', 0.13, 0.17, 1.1, 0, H + 0.4, 0, 0x6f8f4a, 9);
    const tex = canvasTex(128, 512, (g) => { g.clearRect(0, 0, 128, 512); for (let i = 0; i < 74; i++) for (const s of [-1, 1]) { const y = 506 - i * 6.6, l = 62 * Math.sin(Math.min(1, (i + 6) / 22) * 1.571) * Math.pow(1 - i / 78, 0.42); g.strokeStyle = `hsl(${84 + r() * 18},${38 + r() * 14}%,${20 + r() * 14}%)`; g.lineWidth = 4.4; g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + s * l * 0.6, y - 16, 64 + s * l, y - 26 - r() * 6); g.stroke(); } g.strokeStyle = '#7d8a4c'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 512); g.lineTo(64, 20); g.stroke(); }), F = new Kit();
    for (let i = 0; i < 17; i++) { const a = i * 2.4 + r() * 0.3, up = 1.15 - (i / 17) * 1.5 + r() * 0.12, len = 3 + r() * 0.5, rows = []; let x = 0.1, y = 0, t = up; for (let k = 0; k <= 5; k++) { const w = 0.62 * (k ? 1 : 0.75), dr = 0.22 * (k / 5); rows.push([[x, y - dr - 0.12, -w], [x, y, 0], [x, y - dr - 0.12, w]]); x += Math.cos(t) * len / 5; y += Math.sin(t) * len / 5; t -= 0.34; } F.push(0, H + 0.95, 0, 0, a, 0); F.grid('f', rows, 0xffffff, false, true); F.pop(); }
    // the frond runs along v from its root, and leaves are lit from both sides
    const fg = F.geo('f'), uv = fg.attributes.uv; const fm = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, envMapIntensity: 0.7 }), tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i));
    const m4 = new THREE.Matrix4(), e = new THREE.Euler(), s3 = new THREE.Vector3(); this.palmMesh = [K.geo('t'), fg].map((g, i) => { const m = new THREE.InstancedMesh(g, i ? fm : tm, L.length); L.forEach(([x, z, yaw, h, s], n) => { m.setMatrixAt(n, m4.compose(new THREE.Vector3(x, ground.height(x, z) - 0.05, z), new THREE.Quaternion().setFromEuler(e.set(0.02 * Math.sin(yaw * 3), yaw, 0.02 * Math.cos(yaw * 5))), s3.set(s, (h / H) * 1, s))); }); m.castShadow = true; m.receiveShadow = !q.low; m.computeBoundingSphere(); scene.add(m); return m; });
  }
}
