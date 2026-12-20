import * as THREE from 'three';
import { AVE, CD, CITIES, CW, EW, NS } from './city.js';

// The way along the roads to a place marked on the map, and the line on the
// ground that shows it. Roads and streets are one web of points, 8 m apart.
const STEP = 8, AHEAD = 260;
export class Route {
  constructor(scene, ground, deck) {
    this.ground = ground; this.deck = deck; this.path = null; this.goal = null; this.t = 0;
    const n = 160, g = new THREE.BufferGeometry(); this.n = n; this.pos = new Float32Array(n * 6); const uv = new Float32Array(n * 4), ix = []; for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); this.uv = uv;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); this.u = { t: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform float t; void main(){ float x=abs(v.x*2.-1.), c=fract(v.y*.22+x*.28-t*.9), arrow=smoothstep(0.,.06,c)*smoothstep(.5,.42,c), a=smoothstep(1.,.86,x)*(.5+.45*arrow); a*=smoothstep(1.5,7.,v.y)*smoothstep(250.,150.,v.y); gl_FragColor=vec4(mix(vec3(.02,.38,.95),vec3(.75,.95,1.),arrow*.8),a); }' }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3; scene.add(this.mesh);
  }
  web() {
    if (this.P) return; const P = (this.P = []), N = (this.N = []), line = (L) => { let last = -1; for (const p of L) { P.push(p); N.push([]); const i = P.length - 1; if (last >= 0) this.tie(i, last); last = i; } return last; };
    for (const k in this.ground.lines) { const L = this.ground.lines[k], o = []; for (let i = 0; i < L.length; i += 4) if (i + 4 >= L.length || !o.length || Math.hypot(L[i] - o.at(-1)[0], L[i + 2] - o.at(-1)[1]) >= STEP - 1) o.push([L[i], L[i + 2], k]); line(o); }
    const street = (x0, z0, x1, z1, k) => { const l = Math.hypot(x1 - x0, z1 - z0), m = Math.ceil(l / STEP), o = []; for (let i = 0; i <= m; i++) o.push([x0 + ((x1 - x0) * i) / m, z0 + ((z1 - z0) * i) / m, k]); line(o); };
    for (const C of CITIES) { NS.forEach(([n], i) => street(C.x + n, C.z - CD, C.x + n, C.z + CD, 'n' + C.i + i)); EW.forEach(([e], i) => street(C.x - CW, C.z + e, C.x + CW, C.z + e, 'e' + C.i + i)); } const A = CITIES[AVE.c]; street(A.x, A.z + CD, A.x, A.z + CD + AVE.l, 'ave');
    const H = (this.H = new Map()), key = (x, z) => Math.floor(x / 20) * 4096 + Math.floor(z / 20); P.forEach((p, i) => { const k = key(p[0], p[1]); let q = H.get(k); if (!q) H.set(k, (q = [])); q.push(i); }); // roads that touch are joined
    P.forEach((p, i) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of H.get(key(p[0] + a * 20, p[1] + b * 20)) || []) if (j > i && P[j][2] !== p[2] && Math.hypot(P[j][0] - p[0], P[j][1] - p[1]) < 17) this.tie(i, j); });
  }
  tie(i, j) { const d = Math.hypot(this.P[i][0] - this.P[j][0], this.P[i][1] - this.P[j][1]); this.N[i].push(j, d); this.N[j].push(i, d); }
  near(x, z) { let b = 1e9, k = 0; this.P.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < b) { b = d; k = i; } }); return k; }
  find(x0, z0, x1, z1) {
    this.web(); const { P, N } = this, a = this.near(x0, z0), b = this.near(x1, z1), G = new Map([[a, 0]]), from = new Map(), heap = [[0, a]], shut = new Set(), est = (i) => Math.hypot(P[i][0] - P[b][0], P[i][1] - P[b][1]);
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return t; };
    while (heap.length) { const [, i] = pop(); if (i === b) break; if (shut.has(i)) continue; shut.add(i); const g = G.get(i); for (let k = 0; k < N[i].length; k += 2) { const j = N[i][k], e = g + N[i][k + 1]; if (e < (G.get(j) ?? 1e9)) { G.set(j, e); from.set(j, i); push([e + est(j), j]); } } }
    const road = []; if (G.has(b)) for (let i = b; i !== undefined; i = from.get(i)) road.unshift([P[i][0], P[i][1]]); const all = Math.hypot(x1 - x0, z1 - z0), off = road.length ? Math.hypot(road[0][0] - x0, road[0][1] - z0) + Math.hypot(road.at(-1)[0] - x1, road.at(-1)[1] - z1) : 1e9; // straight there when the roads are no help
    const L = [[x0, z0], ...(off < all ? road : []), [x1, z1]], out = [L[0]]; for (let i = 1; i < L.length; i++) { const [x, z] = L[i - 1], l = Math.hypot(L[i][0] - x, L[i][1] - z), m = Math.max(1, Math.ceil(l / STEP)); for (let k = 1; k <= m; k++) out.push([x + ((L[i][0] - x) * k) / m, z + ((L[i][1] - z) * k) / m]); }
    for (let k = 0; k < 2; k++) for (let i = 1; i < out.length - 1; i++) out[i] = [(out[i - 1][0] + out[i][0] * 2 + out[i + 1][0]) / 4, (out[i - 1][1] + out[i][1] * 2 + out[i + 1][1]) / 4]; return out;
  }
  // g: where to, or null; p: where you are. `left` is how far it still is along the road
  update(dt, g, p, up) {
    this.u.t.value += dt; this.t -= dt; if (!g) { this.path = this.goal = null; this.mesh.visible = false; return; } if (this.t > 0) return; this.t = 0.12;
    const k = `${g.x},${g.z}`; if (k !== this.goal) { this.goal = k; this.path = this.find(p.x, p.z, g.x, g.z); this.i = 0; this.wait = 0; }
    let L = this.path, b = 1e9, at = this.i; for (let i = Math.max(0, this.i - 12); i < Math.min(L.length, this.i + 60); i++) { const d = Math.hypot(L[i][0] - p.x, L[i][1] - p.z); if (d < b) { b = d; at = i; } } this.i = at; this.wait -= 0.12;
    if (b > 42 && this.wait <= 0) { L = this.path = this.find(p.x, p.z, g.x, g.z); this.i = at = 0; this.wait = 2.5; } this.left = (L.length - at) * STEP;
    this.mesh.visible = !up && b < 60; if (!this.mesh.visible) return; const Q = this.pos, pts = []; let s = 0, x = p.x, z = p.z, j = Math.min(L.length - 1, at + 1); while (j < L.length - 1 && Math.hypot(L[j][0] - x, L[j][1] - z) < 5) j++; pts.push([x, z, 0]);
    while (j < L.length && s < AHEAD && pts.length < this.n) { const dx = L[j][0] - x, dz = L[j][1] - z, l = Math.hypot(dx, dz); if (l < 2.2) { j++; continue; } const m = Math.min(l, s < 60 ? 2 : 4); x += (dx / l) * m; z += (dz / l) * m; s += m; pts.push([x, z, s]); }
    for (let i = 0; i < this.n; i++) { const c = pts[Math.min(i, pts.length - 1)], e = pts[Math.min(i + 1, pts.length - 1)], d = pts[Math.max(0, Math.min(i, pts.length - 1) - 1)], dx = e[0] - d[0], dz = e[1] - d[1], l = Math.hypot(dx, dz) || 1, w = 0.75 + Math.min(1, c[2] / 120); for (const q of [0, 1]) { const u = q ? -w : w, X = c[0] + (dz / l) * u, Z = c[1] - (dx / l) * u, o = i * 6 + q * 3; Q[o] = X; Q[o + 1] = Math.max(this.ground.height(X, Z), this.deck(X, Z), 0) + 0.14 + c[2] * 0.0016; Q[o + 2] = Z; this.uv[i * 4 + q * 2] = q; this.uv[i * 4 + q * 2 + 1] = c[2]; } }
    const G = this.mesh.geometry; G.attributes.position.needsUpdate = G.attributes.uv.needsUpdate = true;
  }
}
