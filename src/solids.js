import { Noise, rng } from './noise.js';
import { groups, GROUPS } from './vehicle.js';
import { LOTS, lotBoxes, GATES } from './city.js';
import { SIZE } from './worldgen.js';
import { PROPS } from './props.js';

// Everything hard that stands on the ground: one list, used for both the
// colliders here and the models in scenery.js.

// cuboids per type: half sizes, then centre (local)
export const BOXES = {
  garage: [[0.15, 2.4, 5, -7, 2.4, 0], [0.15, 2.4, 5, 7, 2.4, 0], [7, 2.4, 0.15, 0, 2.4, -5]],
  dhaba: [[4, 1.7, 0.15, 0, 1.7, -3], [0.15, 1.7, 1.5, -4, 1.7, -1.5], [0.15, 1.7, 1.5, 4, 1.7, -1.5], [2.4, 0.5, 0.35, 0.4, 0.5, 0.4]],
  tower: [[1.5, 3, 1.5, 0, 3, 0]], hut: [[3.1, 1.5, 2.4, 0, 1.5, 0]], container: [[1.22, 1.3, 3.03, 0, 1.3, 0]], pump: [[0.8, 0.9, 0.45, 0, 0.9, 0]],
  tyres: [[0.5, 0.55, 0.5, 0, 0.55, 0], [0.5, 0.4, 0.5, 1.05, 0.4, 0.1]], stone: [[0.32, 0.55, 0.2, 0, 0.55, 0]], barrels: [[0.6, 0.45, 0.6, 0, 0.45, 0]], logs: [[2.4, 0.55, 0.8, 0, 0.5, 0]], hay: [[1.3, 1.1, 1.3, 0, 1.0, 0]],
};

// three rock shapes: an icosphere pushed about by noise, with flat-ish facets
export function rockShape(v, detail) {
  const t = (1 + Math.sqrt(5)) / 2, P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((q) => q / l); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) {
    const m = new Map(), mid = (a, b) => { const k = a < b ? a * 1e5 + b : b * 1e5 + a; if (!m.has(k)) { const q = P[a].map((c, i) => c + P[b][i]), l = Math.hypot(...q); P.push(q.map((c) => c / l)); m.set(k, P.length - 1); } return m.get(k); };
    F = F.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; });
  }
  const n = new Noise(31 + v * 7), r = rng(v * 53 + 11), cuts = [...Array(7)].map(() => { const a = r() * 6.28, y = r() * 1.5 - 0.5, q = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y))); return [Math.cos(a) * q, y, Math.sin(a) * q, 0.62 + r() * 0.28]; });
  const out = P.map(([x, y, z]) => {
    let k = 1 + 0.2 * n.g(x * 1.4 + z, y * 1.4 + v) + 0.06 * n.g(x * 4 + y, z * 4);
    for (const c of cuts) { const d = x * c[0] + y * c[1] + z * c[2]; if (d > 0.01) k = Math.min(k, c[3] / d + 0.03); } // planed faces
    return [x * k, y * k, z * k];
  });
  return { P: out, F };
}

export function deckAt(bridge) {
  const { a, b } = bridge, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
  return (x, z) => { const u = ((x - a.x) * dx + (z - a.z) * dz) / l, s = ((x - a.x) * -dz + (z - a.z) * dx) / l; return u > -1.5 && u < l + 1.5 && Math.abs(s) < 2.6 ? a.y + 0.06 : -1e9; };
}

// Only the bridge is always there. The ground, trees, rocks, huts and city walls
// are given colliders around the player: `stream(x, z)` keeps the 3 x 3 map
// cells about a point solid, so a map of nine square kilometres with 90,000
// trees costs no more than a bare yard.
export const CELL = 32;
const N = SIZE + 1, HALF = SIZE / 2;
export function addSolids(R, world, ground) {
  const G = groups(GROUPS.solid, GROUPS.car);
  const cells = new Map(), key = (x, z) => ((x + 2048) / CELL | 0) * 1000 + ((z + 2048) / CELL | 0), put = (x, z, r, f) => { for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const k = key(i * CELL + 1, j * CELL + 1); let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(f); } };
  const T = ground.trees, K = ground.rocks, yq = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }), shapes = [0, 1, 2].map((v) => rockShape(v, 1).P);
  for (let i = 0; i < T.length; i += 6) put(T[i], T[i + 2], 0, () => [R.ColliderDesc.cylinder(2.4, (T[i + 5] === 1 ? 0.2 : 0.24) * T[i + 3]).setTranslation(T[i], T[i + 1] + 2.2, T[i + 2]), 0.6]);
  for (let i = 0; i < K.length; i += 8) put(K[i], K[i + 2], Math.max(K[i + 3], K[i + 5]), () => {
    const sh = shapes[K[i + 7]], pts = new Float32Array(sh.length * 3), c = Math.cos(K[i + 6]), s = Math.sin(K[i + 6]);
    sh.forEach((p, j) => { const x = p[0] * K[i + 3], z = p[2] * K[i + 5]; pts[j * 3] = x * c + z * s; pts[j * 3 + 1] = p[1] * K[i + 4]; pts[j * 3 + 2] = -x * s + z * c; });
    const d = R.ColliderDesc.convexHull(pts); return d && [d.setTranslation(K[i], K[i + 1], K[i + 2]), 0.8];
  });
  for (const b of boxesOf(ground)) put(b.x, b.z, Math.hypot(b.hx, b.hz), () => [R.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setRotation(yq(b.yaw)), 0.5]);
  const { a, b } = ground.bridge, l = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, cd = (d, f) => world.createCollider(d.setFriction(f).setCollisionGroups(G));
  cd(R.ColliderDesc.cuboid(2.6, 0.25, l / 2 + 1.5).setTranslation(mx, a.y - 0.19, mz).setRotation(yq(yaw)), 1);
  for (const s of [-1, 1]) cd(R.ColliderDesc.cuboid(0.1, 0.5, l / 2).setTranslation(mx + s * 2.6 * Math.cos(yaw), a.y + 0.6, mz - s * 2.6 * Math.sin(yaw)).setRotation(yq(yaw)), 0.6);
  const TG = groups(GROUPS.terrain, GROUPS.car), M = CELL + 1, tile = (ci, cj) => { // one cell of the ground itself
    const x0 = ci * CELL + HALF, z0 = cj * CELL + HALF; if (x0 < 0 || z0 < 0 || x0 + CELL >= N || z0 + CELL >= N) return []; const h = new Float32Array(M * M); for (let x = 0; x < M; x++) for (let z = 0; z < M; z++) h[x * M + z] = ground.H[(z0 + z) * N + x0 + x];
    return [world.createCollider(R.ColliderDesc.heightfield(CELL, CELL, h, { x: CELL, y: 1, z: CELL }).setTranslation((ci + 0.5) * CELL, 0, (cj + 0.5) * CELL).setFriction(0.5).setCollisionGroups(TG))];
  };
  const live = new Map(); let last = '';
  return (x, z) => {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), now = ci + ',' + cj; if (now === last) return; last = now;
    const want = new Map(); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) want.set(key((ci + i) * CELL + 1, (cj + j) * CELL + 1), [ci + i, cj + j]);
    for (const [k, L] of live) if (!want.has(k)) { for (const c of L) world.removeCollider(c, false); live.delete(k); }
    for (const [k, [i, j]] of want) if (!live.has(k)) live.set(k, [...tile(i, j), ...(cells.get(k) || []).map((f) => f()).filter(Boolean).map(([d, f]) => cd(d, f))]);
  };
}
// every wall as a box: centre, half sizes, yaw (also used to keep people out of them)
let boxes = null;
export function boxesOf(ground) {
  if (boxes?.g === ground.H) return boxes.L; const L = [];
  const add = (x, z, yaw, B, y0) => { const c = Math.cos(yaw), s = Math.sin(yaw); for (const [hx, hy, hz, ox, oy, oz] of B) L.push({ x: x + ox * c + oz * s, y: y0 + oy, z: z - ox * s + oz * c, hx, hy, hz, yaw }); };
  for (const [t, x, z, yaw] of PROPS) add(x, z, yaw, BOXES[t], ground.height(x, z)); for (const b of LOTS) add(b.x, b.z, b.yaw, lotBoxes(b), ground.height(b.x, b.z)); for (const a of GATES) add(a.x, a.z, a.yaw, a.grand ? [-1, 1].flatMap((s) => [[0.9, 4.2, 0.9, s * a.w, 4, 0], [2.1, 3, 2.1, s * (a.w + 4), 2.6, 0], [2.1, 1.2, 0.25, s * (a.w + 8), 1, 0]]) : [-1, 1].map((s) => [0.6, 3.5, 0.6, s * a.w, 3.5, 0]), ground.height(a.x, a.z));
  boxes = { g: ground.H, L }; return L;
}
