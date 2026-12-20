// Through the bog with ground that keeps its ruts, several times over. node tools/bog.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { generate, Ground, N, SIZE } from '../src/worldgen.js';
import { Vehicle } from '../src/vehicle.js';
import { Mud } from '../src/mud.js';
import { addSolids } from '../src/solids.js';
import { SPECS } from '../src/specs.js';
await RAPIER.init(); const w = generate(7), g = new Ground(w), h = 1 / 120, H = new Float32Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) H[x * N + z] = g.H[z * N + x];
const L = w.lines.bog, n = L.length / 4, P = (k) => [L[k * 4], L[k * 4 + 2]];
for (const id in SPECS) for (const low of [true, false]) { g.mud = new Mud(g); let o = `${id.padEnd(5)} ${low ? 'low ' : 'high'}`;
  for (let pass = 0; pass < 3; pass++) { const W = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); W.timestep = h; const near = addSolids(RAPIER, W, g); const v = new Vehicle(RAPIER, W, g, id); let i = 2; const a = P(2), b = P(4); near(...a); v.place(a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1])); v.low = v.lock = low; let t = 0, up = 1, sink = 0, ms = 0;
    for (; t < 100 && i < n - 3; t += h) { while (i < n - 3 && Math.hypot(P(i)[0] - v.pos.x, P(i)[1] - v.pos.z) < 5 + Math.abs(v.vf) * 0.45) i++; const dx = P(i)[0] - v.pos.x, dz = P(i)[1] - v.pos.z; v.ctl.steer = Math.max(-1, Math.min(1, Math.atan2(v.right[0] * dx + v.right[2] * dz, v.fwd[0] * dx + v.fwd[2] * dz) * 2.2)); v.ctl.throttle = v.vf > 9 ? 0 : 1;
      v.step(h); near(v.pos.x, v.pos.z); W.step(); up = Math.min(up, v.up[1]); if ((t / h | 0) % 2 === 0) { const c = performance.now(); for (const q of v.wheels) if (q.grounded && q.soft) { sink = Math.max(sink, q.sink); g.mud.press(q.px, q.pz, Math.atan2(v.fwd[0], v.fwd[2]) + q.steer, q.a.w / 2, 0.14, q.sink, Math.abs(q.slip)); } ms += performance.now() - c; } }
    o += ` | ${i >= n - 3 ? 'through' : 'stuck ' + ((i / n) * 100 | 0) + '%'} ${t.toFixed(0)}s up ${up.toFixed(2)} sink ${sink.toFixed(2)} press ${(ms / (t * 60)).toFixed(3)}ms`; W.free(); } console.log(o); }
