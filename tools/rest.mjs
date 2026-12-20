// How still does a parked vehicle stand? node tools/rest.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { generate, Ground, N, SIZE } from '../src/worldgen.js';
import { Vehicle } from '../src/vehicle.js';
import { addSolids } from '../src/solids.js';
import { SPECS } from '../src/specs.js';
await RAPIER.init(); const g = new Ground(generate(7)), h = 1 / 120;
const W = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); W.timestep = h; const H = new Float32Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) H[x * N + z] = g.H[z * N + x]; const near = addSolids(RAPIER, W, g);
for (const id in SPECS) for (const [n, x, z] of [['camp', -68, 237], ['slope', 200, -200], ['mud', 30, 420], ['city', 346, 20], ['trail', 150, 0]]) {
  near(x, z); const v = new Vehicle(RAPIER, W, g, id); v.place(x, z, 0.7); v.ctl.throttle = 1; for (let i = 0; i < 240; i++) { v.step(h); W.step(); } v.ctl.throttle = -0.6; for (let i = 0; i < 600 && v.vf > 0.2; i++) { v.step(h); W.step(); } v.ctl.throttle = 0;
  const out = []; for (let s = 0; s < 4; s++) { let a = 0, b = 0, lo = [1e9, 1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < 240; i++) { v.step(h); W.step(); a = Math.max(a, v.speed); b = Math.max(b, Math.hypot(v.avel.x, v.avel.y, v.avel.z)); [v.pos.x, v.pos.y, v.pos.z, v.up[0]].forEach((q, k) => { lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }); } out.push(`${(a * 1000).toFixed(1)}mm/s ${(b * 1000).toFixed(1)}mrad/s moved ${[0, 1, 2].map((k) => ((hi[k] - lo[k]) * 1000).toFixed(1)).join(',')}mm`); }
  console.log(id.padEnd(5), n.padEnd(5), 'up', v.up[1].toFixed(2), 'contacts', v.contacts, '|', out[1], '|', out[3]); W.removeRigidBody(v.body);
}
