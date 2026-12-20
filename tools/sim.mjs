// Headless checks of the vehicle physics: node tools/sim.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { generate, Ground, HALF, N, SIZE } from '../src/worldgen.js';
import { Vehicle, groups, GROUPS } from '../src/vehicle.js';
import { addSolids, deckAt } from '../src/solids.js';
import { SPECS } from '../src/specs.js';
await RAPIER.init();
const w = generate(7), g = new Ground(w), h = 1 / 120;
const flat = new Ground({ H: new Float32Array(N * N).fill(5), S: (() => { const s = new Uint8Array(N * N * 4); for (let i = 0; i < s.length; i += 4) s[i] = 255; return s; })() });
const mk = (gr) => { const W = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); W.timestep = h; const H = new Float32Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) H[x * N + z] = gr.H[z * N + x]; if (gr.trees) W.near = addSolids(RAPIER, W, gr); else W.createCollider(RAPIER.ColliderDesc.heightfield(SIZE, SIZE, H, { x: SIZE, y: 1, z: SIZE }).setCollisionGroups(groups(GROUPS.terrain, 0xffff))); W.step(); return W; };
const f = (v, n = 2) => (+v).toFixed(n);
{ // the heightfield must match our own sampling
  const W = mk(g); let e = 0; for (let i = 0; i < 300; i++) { const x = Math.random() * 2900 - 1450, z = Math.random() * 2900 - 1450; W.near(x, z); W.step(); const r = W.castRay(new RAPIER.Ray({ x, y: 300, z }, { x: 0, y: -1, z: 0 }), 600, true, undefined, groups(0xffff, GROUPS.terrain)); e = Math.max(e, Math.abs(300 - r.timeOfImpact - g.height(x, z))); } console.log('heightfield vs sampler, worst', f(e, 3)); W.free();
}
for (const id in SPECS) {
  const W = mk(flat), v = new Vehicle(RAPIER, W, flat, id); v.place(0, -700, 0);
  const run = (s, fn) => { for (let i = 0; i < s / h; i++) { fn?.(i * h); v.step(h); W.step(); } v.read(); };
  run(3); const rest = v.wheels.map((q) => f(q.c / q.travel)).join(' '), y = v.pos.y - 5, drift = Math.hypot(v.pos.x, v.pos.z + 700);
  let t50 = 0, top = 0; v.ctl.throttle = 1; run(26, (t) => { if (!t50 && v.vf > 13.9) t50 = t; top = Math.max(top, v.vf); });
  const x0 = v.pos.x, gear = v.gear, rpm = v.rpm; const z0 = v.pos.z, v0 = v.vf; v.ctl.throttle = -1; let tb = 0; run(8, (t) => { if (!tb && v.vf < 0.6) { tb = t; v.ctl.throttle = 0; } }); const bd = v.pos.z - z0;
  v.ctl.throttle = 0.45; v.ctl.steer = 1; run(9); const up = v.up[1], yr = v.avel.y, sp = v.vf;
  console.log(id.padEnd(6), 'sag', rest, 'y', f(y), 'creep', f(drift), '| 0-50', f(t50, 1), 'top', f(top * 3.6, 0), 'gear', gear, 'rpm', f(rpm, 0), 'veer', f(x0, 1), '| stop from', f(v0 * 3.6, 0), 'in', f(bd, 0), 'm | turn R', f(sp / Math.abs(yr), 1), 'at', f(sp * 3.6, 0), 'up', f(up), v.avel.y > 0 ? 'left' : 'right');
  W.free();
}
// up the summit trail and through the bog, steering along the line
const follow = (id, line, from, opt = {}) => {
  const W = mk(g), v = new Vehicle(RAPIER, W, g, id), L = w.lines[line]; let i = from; const P = (k) => [L[k * 4], L[k * 4 + 2]], n = L.length / 4;
  const a = P(i), b = P(i + 2); v.place(a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1])); v.low = !!opt.low; v.lock = !!opt.lock;
  let where = '', t = 0, minUp = 1, maxAir = 0, flips = 0, stuck = 0;
  for (; t < (opt.time || 240) && i < n - 3; t += h) {
    while (i < n - 3 && Math.hypot(P(i)[0] - v.pos.x, P(i)[1] - v.pos.z) < 5 + Math.abs(v.vf) * 0.45) i++;
    const dx = P(i)[0] - v.pos.x, dz = P(i)[1] - v.pos.z, lx = v.right[0] * dx + v.right[2] * dz, lz = v.fwd[0] * dx + v.fwd[2] * dz;
    v.ctl.steer = Math.max(-1, Math.min(1, Math.atan2(lx, lz) * 2.2)); v.ctl.throttle = v.vf > (opt.v || 9) ? 0 : 1;
    v.step(h); W.near(v.pos.x, v.pos.z); W.step(); minUp = Math.min(minUp, v.up[1]); maxAir = Math.max(maxAir, v.air); if (v.up[1] < 0.2) flips++; if (v.up[1] < 0.7 && !where) where = v.pos.x.toFixed(0) + ',' + v.pos.z.toFixed(0); if (Math.abs(v.vf) < 0.3) stuck += h;
  }
  console.log(line.padEnd(7), id.padEnd(6), i >= n - 3 ? 'finished' : `stopped at ${(i / n * 100) | 0}%`, 'in', f(t, 0), 's  minUp', f(minUp), 'air', f(maxAir), 'stuck', f(stuck, 1), 'flipped', f(flips * h, 1), where, 'end', v.pos.x.toFixed(0), v.pos.z.toFixed(0)); W.free();
};
const only = process.argv[2];
if (!only || only === 'bog') for (const id in SPECS) follow(id, 'bog', 2, { low: true, lock: true, time: 90 });
if (!only || only === 'summit') for (const id in SPECS) follow(id, 'summit', 4, { low: id === 'truck' || id === 'bus' || id === 'suv', lock: true, time: 200, v: 8 });
if (!only || only === 'rocks') for (const id in SPECS) follow(id, 'rocks', 4, { low: true, lock: true, time: 120, v: 3.2 });
if (!only || only === 'loop') for (const id in SPECS) follow(id, 'loop', 2, { time: 420, v: 12 });
if (!only || only === 'far') for (const l of process.argv[3] ? [process.argv[3]] : ['west', 'east', 'east2', 'north', 'northwest', 'northeast', 'south']) for (const id in SPECS) follow(id, l, 2, { time: 500, v: 14 });
{ const W = mk(g), v = new Vehicle(RAPIER, W, g, 'truck'); v.place(0, 0, 0); W.near(0, 0); const t = performance.now(); for (let i = 0; i < 1200; i++) { v.step(h); W.step(); } console.log('ms per step', f((performance.now() - t) / 1200, 3)); }
// laid on its roof or side, the recovery winch must put every vehicle back on its wheels
if (!only || only === 'flip') for (const id in SPECS) { let out = id.padEnd(6); for (const [x, z] of [[0, 235], [246, -62], [392, -330], [30, 420]]) for (const a of [Math.PI, 1.6, -1.6]) {
  const W = mk(g), v = new Vehicle(RAPIER, W, g, id); W.near(x, z); v.place(x, z, 0.4, a > 3 ? SPECS[id].size[1] + 0.4 : SPECS[id].size[0] / 2 + 0.4); const q = v.body.rotation(), s = Math.sin(a / 2), c = Math.cos(a / 2); v.body.setRotation({ x: q.x * c + q.y * s, y: q.y * c - q.x * s, z: q.z * c + q.w * s, w: q.w * c - q.z * s }, true);
  for (let i = 0; i < 360; i++) { v.step(h); W.step(); } v.read(); const u0 = v.up[1], r = (v.right180 = { t: 0, side: v.right[1] > 0 ? -1 : 1 }); let t = 0, ms = 0, my = 0; const x0 = v.pos.x, z0 = v.pos.z; while (v.right180 && t < 10) { v.step(h); W.step(); t += h; ms = Math.max(ms, v.speed); my = Math.max(my, v.pos.y - g.height(v.pos.x, v.pos.z)); }
  for (let i = 0; i < 180; i++) { v.step(h); W.step(); } v.read(); out += `  ${f(u0, 1)}>${f(v.up[1], 1)} ${f(t, 1)}s${r.fail ? ' FAIL' : ''} h${f(my, 1)} v${f(ms, 1)}`; W.free();
} console.log(out); }
