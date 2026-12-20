import * as THREE from 'three';
import { rng } from './noise.js';
import { PROPS } from './props.js';
import { Kit, canvasTex } from './kit.js';

// The camp, the huts, the log bridge and the painted boards, merged into a
// handful of meshes. Positions come from solids.js so they match the colliders.
export function buildProps(scene, ground) {
  const K = new Kit(), WOOD = 0x7a5a3c, WOOD2 = 0x5d432d, TIN = 0x8d9294, RUST = 0x8a4a2a, WALL = 0xd8c39a, BLUE = 0x2f6f93, r = rng(21), FONT = 'px "Bahnschrift","Arial Narrow",sans-serif';
  const mats = {
    s: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, envMapIntensity: 0.7 }),
    m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.45, side: THREE.DoubleSide }),
  };
  // all boards share one painted atlas
  const boards = [], AW = 4, AH = 8;
  const board = (w, h, x, y, z, ry, text, bg, fg, sub) => {
    K.box('s', w + 0.1, h + 0.1, 0.06, x, y, z, WOOD2, 0.01, 0, ry);
    let i = boards.findIndex((q) => q[0] === text && q[3] === sub && q[1] === bg); const isNew = i < 0; if (isNew) i = boards.length; const a = h / w, u0 = (i % AW) / AW, v0 = Math.floor(i / AW) / AH; if (isNew) boards.push([text, bg, fg, sub, a]);
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let k = 0; k < 4; k++) uv.setXY(k, u0 + (uv.getX(k) * 0.98 + 0.01) / AW, 1 - v0 - (1 - uv.getY(k)) * 0.98 / AH - 0.01 / AH);
    K.push(x + Math.sin(ry) * 0.045, y, z + Math.cos(ry) * 0.045, 0, ry, 0); K.add('sign', g, 0xffffff, true); K.pop();
  };
  const tin = (w, d, x, y, z, rx, c = TIN) => { const n = Math.round(w / 0.11) + 1; K.push(x, y, z, rx, 0, 0); K.grid('m', [0, 1].map((j) => [...Array(n)].map((_, i) => [(i / (n - 1) - 0.5) * w, Math.sin(i * 1.571) * 0.028, (j - 0.5) * d])), c); K.pop(); };
  const tyre = (x, y, z, rx = Math.PI / 2, s = 1) => { K.push(x, y, z, rx, 0, 0, s); K.add('s', new THREE.TorusGeometry(0.36, 0.14, 8, 18), 0x1b1b1c); K.pop(); };

  const T = {
    garage() {
      K.box('s', 14.6, 0.12, 10.6, 0, 0.04, 0, 0x8d8578);
      for (const s of [-7, 7]) { K.box('s', 0.3, 4.8, 10, s, 2.4, 0, WALL, 0.02); K.box('s', 0.32, 1.1, 10.02, s, 0.55, 0, BLUE, 0.02); }
      K.box('s', 14, 4.8, 0.3, 0, 2.4, -5, WALL, 0.02); K.box('s', 14, 1.1, 0.34, 0, 0.55, -4.99, BLUE, 0.02);
      for (const x of [-7, 7]) K.box('m', 0.16, 4.8, 0.16, x, 2.4, 4.95, 0x6b3325, 0.01);
      K.box('m', 14.4, 0.3, 0.16, 0, 4.75, 4.95, 0x6b3325, 0.01); tin(15.4, 6, 0, 5.5, 2.75, 0.2); tin(15.4, 6, 0, 5.5, -2.75, -0.2, RUST);
      board(8, 1.3, 0, 5.15, 5.2, 0, 'MASTER GARAGE', '#f2b705', '#1b1b18', 'springs  •  dampers  •  tyres  •  paint');
      K.box('s', 4.4, 0.1, 1.1, -3.6, 1.0, -4.1, WOOD); for (const x of [-5.6, -1.6]) K.box('s', 0.12, 1, 1, x, 0.5, -4.1, WOOD2);
      K.box('m', 1.1, 1.2, 0.6, 1.6, 0.6, -4.4, 0xb3261c, 0.03); for (let i = 0; i < 4; i++) K.box('m', 1.0, 0.03, 0.03, 1.6, 0.25 + i * 0.26, -4.08, 0xc9c9c4, 0);
      for (let i = 0; i < 4; i++) tyre(4.6, 0.16 + i * 0.28, -3.8); K.cyl('m', 0.29, 0.29, 0.88, 6, 0.5, -3.6, 0x27608a, 16); K.cyl('m', 0.29, 0.29, 0.88, 6.1, 0.5, -2.8, 0xb3261c, 16);
      for (const x of [-4.5, 0, 4.5]) { K.cyl('m', 0.02, 0.02, 0.6, x, 4.6, 0, 0x333333, 5); K.cyl('m', 0.3, 0.1, 0.2, x, 4.25, 0, 0x2d5a3a, 12); }
    },
    dhaba() {
      K.box('s', 9.6, 0.14, 7.4, 0, 0.05, 0.6, 0x9a7a58); K.box('s', 8, 3.4, 0.3, 0, 1.7, -3, 0xc9603a, 0.02); for (const s of [-4, 4]) K.box('s', 0.3, 3.4, 3, s, 1.7, -1.5, 0xc9603a, 0.02);
      K.box('s', 8.04, 0.8, 0.34, 0, 0.4, -2.99, 0x2f7d74, 0.02); tin(10, 4.2, 0, 3.5, -1.4, -0.08); tin(9.4, 3.6, 0, 3.1, 2.3, 0.14, RUST);
      for (const x of [-4.4, 0, 4.4]) K.bar('s', [x, 0, 3.8], [x, 2.85, 3.8], 0.06, WOOD2, 7);
      K.box('s', 4.8, 1, 0.7, 0.4, 0.5, 0.4, 0xe8dcc0, 0.03); K.box('s', 5, 0.07, 0.85, 0.4, 1.03, 0.4, WOOD); for (let i = 0; i < 5; i++) K.cyl('m', 0.14, 0.2, 0.26, -1.4 + i * 0.75, 1.2, 0.35, i % 2 ? 0xb9bcbd : 0xa9782f, 14);
      board(7, 1.05, 0, 3.5, 4.15, 0, 'HILLSIDE DINER', '#a8201a', '#ffe9a8', 'tea  •  flatbread  •  noodles');
      for (const [x, z, a] of [[-2.6, 2.7, 0.1], [2.4, 2.9, -0.15]]) { // charpai
        K.push(x, 0, z, 0, a, 0); for (const i of [-0.95, 0.95]) for (const j of [-0.42, 0.42]) K.cyl('s', 0.04, 0.035, 0.5, i, 0.25, j, WOOD2, 7);
        for (const j of [-0.42, 0.42]) K.bar('s', [-1, 0.44, j], [1, 0.44, j], 0.03, WOOD, 6); for (const i of [-0.95, 0.95]) K.bar('s', [i, 0.44, -0.45], [i, 0.44, 0.45], 0.03, WOOD, 6); K.box('s', 1.84, 0.03, 0.8, 0, 0.45, 0, 0xd9c79c, 0); K.pop();
      }
    },
    tower() {
      for (const x of [-1.4, 1.4]) for (const z of [-1.4, 1.4]) K.bar('m', [x, 0, z], [x * 0.8, 6, z * 0.8], 0.07, 0x77797a, 8);
      for (const y of [1.6, 3.6]) { const k = 1.4 - (y / 6) * 0.28; for (const s of [-1, 1]) { K.bar('m', [-k, y, s * k], [k, y + 1.4, s * k], 0.03, 0x77797a, 6); K.bar('m', [s * k, y, k], [s * k, y + 1.4, -k], 0.03, 0x77797a, 6); } }
      K.box('s', 2.8, 0.1, 2.8, 0, 6.05, 0, WOOD); K.cyl('s', 1.15, 1.15, 1.7, 0, 6.95, 0, 0x151618, 24); for (let i = 0; i < 5; i++) K.cyl('s', 1.19, 1.19, 0.05, 0, 6.3 + i * 0.32, 0, 0x151618, 24); K.cyl('s', 1.15, 0.3, 0.35, 0, 7.97, 0, 0x151618, 24);
    },
    hut() {
      const c = [0xc9a77a, 0xd9b98a, 0xb98f66][(r() * 3) | 0];
      K.box('s', 6.6, 0.5, 5.2, 0, -0.1, 0, 0x8b7358, 0.04); K.box('s', 6, 2.7, 4.6, 0, 1.35, 0, c, 0.05); K.box('s', 6.04, 0.6, 4.64, 0, 0.35, 0, 0x8f4a30, 0.05);
      K.box('s', 1, 2, 0.08, -0.9, 1.05, 2.32, 0x2f6f78, 0.01); K.box('s', 1, 0.9, 0.08, 1.6, 1.55, 2.32, 0x2f6f78, 0.01); K.box('s', 0.8, 0.7, 0.1, 1.6, 1.55, 2.32, 0x16181a, 0); for (let i = -1; i < 2; i++) K.box('m', 0.03, 0.7, 0.12, 1.6 + i * 0.2, 1.55, 2.33, 0x555555, 0);
      for (const s of [-1, 1]) { K.push(0, 3.42, s * 1.42, s * 0.52, 0, 0); for (let i = 0; i < 9; i++) K.box('s', 7, 0.06, 0.48, 0, i % 2 ? 0.02 : 0.05, (i - 4) * 0.4, [0x9b4a30, 0xa85437, 0x8c4029][i % 3], 0.01); K.pop(); }
      K.bar('s', [-3.5, 4.32, 0], [3.5, 4.32, 0], 0.11, 0x8c4029, 7);
      for (const s of [-3, 3]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([s, 2.65, -2.3, s, 2.65, 2.3, s, 4.2, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([Math.sign(s), 0, 0, Math.sign(s), 0, 0, Math.sign(s), 0, 0], 3)); K.add('s', g, c); }
    },
    container(v) {
      const c = v ? 0xb5532a : 0x2b5f86; K.box('m', 2.36, 2.5, 5.9, 0, 1.33, 0, c, 0.01);
      for (const s of [-1, 1]) for (let i = 0; i < 22; i++) K.box('m', 0.05, 2.3, 0.14, s * 1.19, 1.33, -2.75 + i * 0.262, c, 0.015);
      for (const x of [-1.19, 1.19]) for (const z of [-2.98, 2.98]) K.box('m', 0.14, 2.62, 0.14, x, 1.31, z, c, 0.01);
      for (const x of [-0.5, 0.5]) { K.box('m', 1.05, 2.3, 0.05, x * 1.1, 1.33, 2.98, c, 0.01); K.bar('m', [x * 0.6, 0.3, 3.05], [x * 0.6, 2.4, 3.05], 0.025, 0xaaaaaa, 6); }
    },
    pump() {
      K.box('s', 3, 0.2, 1.6, 0, 0.08, 0, 0xb9b2a2, 0.03);
      for (const x of [-0.5, 0.5]) { K.box('m', 0.75, 1.65, 0.6, x, 1.0, 0, 0xd8d5ca, 0.03); K.box('m', 0.77, 0.4, 0.62, x, 1.5, 0, 0xc8371f, 0.03); K.box('m', 0.5, 0.22, 0.64, x, 1.5, 0, 0x121416, 0); K.pipe('s', [[x + 0.38, 1.3, 0], [x + 0.6, 0.7, 0.1], [x + 0.5, 0.35, 0.25], [x + 0.4, 0.95, 0.2]], 0.022, 0x111111); }
      board(1.6, 0.6, 0, 2.5, 0, 0, 'DIESEL', '#efe9d8', '#b3261c'); K.bar('m', [0, 0, -0.05], [0, 2.3, -0.05], 0.05, 0x888888);
    },
    tyres(v) { for (let i = 0; i < 4; i++) tyre((r() - 0.5) * 0.06, 0.15 + i * 0.27, (r() - 0.5) * 0.06, Math.PI / 2, 1.1); for (let i = 0; i < 3; i++) tyre(1.05 + (r() - 0.5) * 0.06, 0.15 + i * 0.27, 0.1); if (v) tyre(0.5, 0.45, 0.7, 0.35, 1.1); },
    stone() { // the yellow-topped milestone
      const b = (y, w) => [...Array(13)].map((_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a) * w, y, Math.sin(a) * w * 0.6]; });
      K.grid('s', [b(-0.3, 0.34), b(0.72, 0.33)], 0xeeeade, true); const cap = [b(0.72, 0.33)]; for (let i = 1; i < 6; i++) { const a = (i / 5) * 1.57; cap.push(b(0.72 + Math.sin(a) * 0.34, 0.33 * Math.cos(a) + 0.001)); } K.grid('s', cap, 0xf2b705, true);
      board(0.44, 0.4, 0, 0.45, 0.2, 0, 'CAMP', '#eeeade', '#1b1b18', `${1 + ((r() * 6) | 0)} km`);
    },
    barrels(v) { const C = [0x27608a, 0xb3261c, 0x3c6b3a, 0xd0a020]; for (const [x, z, i] of [[-0.33, 0, 0], [0.33, 0.05, 1], [0, 0.55, 2]]) { const c = C[(i + v * 2) % 4]; K.cyl('m', 0.29, 0.29, 0.88, x, 0.45, z, c, 18); for (const y of [0.16, 0.45, 0.74]) K.cyl('m', 0.305, 0.305, 0.03, x, y, z, c, 18); } },
    logs() { for (const [z, y] of [[-0.5, 0.25], [0, 0.25], [0.5, 0.25], [-0.25, 0.68], [0.25, 0.68]]) { K.bar('s', [-2.4, y, z], [2.4, y, z], 0.24, 0x6b5138, 10); for (const s of [-2.41, 2.41]) K.cyl('s', 0.2, 0.2, 0.02, s, y, z, 0xc9a06a, 10, 0, 0, Math.PI / 2); } },
    hay() { K.ball('s', 1.35, 0, 0.75, 0, 0xc9a24e, 1, 1.1, 1, 16); K.cyl('s', 1.15, 0.06, 1.3, 0, 2.0, 0, 0xb8913f, 14); K.bar('s', [0, 2, 0], [0, 3, 0], 0.04, WOOD2); },
  };
  for (const [t, x, z, yaw, v = 0] of PROPS) { K.push(x, ground.height(x, z), z, 0, yaw, 0); T[t](v); K.pop(); }

  // the log bridge
  const { a, b } = ground.bridge, l = Math.hypot(b.x - a.x, b.z - a.z); K.push((a.x + b.x) / 2, a.y, (a.z + b.z) / 2, 0, Math.atan2(b.x - a.x, b.z - a.z), 0);
  for (let i = 0, n = Math.round((l + 3) / 0.34); i < n; i++) K.box('s', 5.1 + r() * 0.2, 0.1, 0.31, (r() - 0.5) * 0.1, 0.01 + (r() - 0.5) * 0.015, (i - n / 2 + 0.5) * 0.34, [0x7d6043, 0x6c5138, 0x8a6c4c, 0x75593c][(r() * 4) | 0], 0.015, 0, (r() - 0.5) * 0.02);
  for (const x of [-1.9, -0.6, 0.6, 1.9]) K.bar('s', [x, -0.25, -l / 2 - 1.5], [x, -0.25, l / 2 + 1.5], 0.2, WOOD2, 9);
  for (const s of [-2.55, 2.55]) { for (let i = 0; i < 9; i++) { const z = (i / 8 - 0.5) * l; K.bar('s', [s, -0.2, z], [s, 1.05, z], 0.07, WOOD2, 7); } for (const y of [0.55, 1.0]) K.bar('s', [s, y, -l / 2 - 0.3], [s, y, l / 2 + 0.3], 0.055, WOOD, 7); }
  for (const z of [-l / 4, l / 4]) for (const s of [-1.9, 1.9]) K.bar('s', [s * 1.15, -6, z], [s, -0.3, z], 0.17, WOOD2, 9);
  K.pop();

  // boards along the trails
  const post = (x, z, ry, w, ...t) => { const y = ground.height(x, z); for (const s of [-w / 2 + 0.2, w / 2 - 0.2]) { const px = x + Math.cos(ry) * s, pz = z - Math.sin(ry) * s; K.bar('s', [px, y - 0.4, pz], [px, y + 2.5, pz], 0.06, WOOD2, 7); } board(w, 0.9, x, y + 2.0, z, ry, ...t); }, A = ground.artic;
  post(A.x + 6, A.z + 8.5, 1.45, 3.4, 'SUSPENSION TEST', '#f2b705', '#1b1b18', 'drive slowly, feel every bump');
  post(-40, 296, 0.2 + Math.PI, 3, 'MUD BOG', '#4a2d1a', '#f5e6c8', 'use low range and diff lock'); post(-128, 250, 1.57, 2.6, 'SAND DUNES', '#d9b36a', '#3a2408', 'straight ahead'); post(299, -178, -1.2, 3, 'THE SUMMIT', '#2c5a3c', '#f5f0dc', 'one at a time');
  post(-84, -294, 0.5, 2.8, 'ROCK TRAIL', '#6e6a64', '#fff4da', 'for the brave'); post(92, 60, 2.6, 2.6, 'RIVER FORD', '#1f5d7a', '#f5f0dc', 'it is shallow');
  post(-596, 402, -0.6, 3.2, 'OLD QUARTER', '#6b3a24', '#ffe9c4', '320 m'); post(304, 470, 2.4, 3.2, 'NEW COLONY', '#14315f', '#ffffff', '900 m, round the lake'); post(258, -50, -0.9, 3.2, 'NEW COLONY', '#14315f', '#ffffff', '950 m, over the hills'); post(34, -408, 0.5, 3.2, 'PALM HEIGHTS', '#1f3f34', '#e8d9a8', '600 m');
  { // a flag for whoever makes it to the top
    const P = ground.peak; K.push(P.x + 4, ground.height(P.x + 4, P.z), P.z, 0, 0.6, 0); K.bar('m', [0, -0.3, 0], [0, 6, 0], 0.05, 0xcccccc);
    K.grid('s', [0, 1].map((j) => [...Array(10)].map((_, i) => [i * 0.2, 5.9 - j * 1.1 - i * 0.012, Math.sin(i * 0.9) * 0.1 * (i / 10)])), 0xf2b705); K.pop();
  }
  const W = 2048, H = 1536, cw = W / AW, ch = H / AH;
  mats.sign = new THREE.MeshStandardMaterial({ roughness: 0.72, map: canvasTex(W, H, (g) => boards.forEach(([text, bg, fg, sub], i) => {
    g.save(); g.translate((i % AW) * cw, Math.floor(i / AW) * ch); g.beginPath(); g.rect(0, 0, cw, ch); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, cw, ch); g.strokeStyle = fg; g.lineWidth = 7; g.strokeRect(14, 14, cw - 28, ch - 28);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; const fit = (t, s, y, w) => { do g.font = `${w} ${s}${FONT}`; while (g.measureText(t).width > cw - 70 && (s -= 2) > 10); g.fillText(t, cw / 2, y); };
    fit(text, sub ? 118 : 150, sub ? ch * 0.42 : ch * 0.53, 900); if (sub) fit(sub, 46, ch * 0.76, 600);
    g.globalAlpha = 0.13; g.fillStyle = '#3a2a18'; for (let k = 0; k < 260; k++) g.fillRect(r() * cw, r() * ch, r() * 18, r() * 3); g.restore();
  })) });
  const G = K.build(mats); scene.add(G); return G;
}
