// Bogged down in the middle of the deepest mud: who drives out, and how soon. node tools/stuck.mjs [ids]
import RAPIER from '@dimforge/rapier3d-compat';
import { generate, Ground, BOGS } from '../src/worldgen.js';
import { Vehicle } from '../src/vehicle.js';
import { Mud } from '../src/mud.js';
import { addSolids } from '../src/solids.js';
import { SPECS } from '../src/specs.js';
await RAPIER.init(); const w = generate(7), g = new Ground(w), h = 1 / 120, ids = process.argv.length > 2 ? process.argv.slice(2) : ['suv', 'brougham', 'rancher', 'nomad', 'hatch', 'hyper', 'tempesta', 'truck', 'bus'];
for (const id of ids) { let o = id.padEnd(9); for (const B of BOGS) for (const [n, awd, lock, low] of [['2wd', 0, 0, 0], ['4wd', 1, 0, 0], ['all', 1, 1, 1]]) {
  g.mud = new Mud(g); const W = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); W.timestep = h; const near = addSolids(RAPIER, W, g), v = new Vehicle(RAPIER, W, g, id); near(B.x, B.z); v.place(B.x, B.z, 0.6); let t = 0, sink = 0, d = 0;
  const go = (f) => { v.ctl.throttle = f; v.step(h); near(v.pos.x, v.pos.z); W.step(); if (((t / h) | 0) % 2 === 0) for (const q of v.wheels) if (q.grounded && q.soft) { sink = Math.max(sink, q.sink); g.mud.press(q.px, q.pz, Math.atan2(v.fwd[0], v.fwd[2]) + q.steer, q.a.w / 2, 0.14, q.sink, Math.abs(q.slip)); } t += h; d = Math.hypot(v.pos.x - B.x, v.pos.z - B.z); };
  v.drive(false); v.ctl.hand = 1; while (t < 5) go(1); v.ctl.hand = 0; v.drive(!!awd); v.lock = !!lock; v.low = !!low; t = 0; while (t < 30 && d < B.r * 0.95) go(1); o += ` | ${n} ${d >= B.r * 0.95 ? t.toFixed(0) + 's' : 'stuck ' + d.toFixed(0) + 'm'}`; W.free(); } console.log(o); }
