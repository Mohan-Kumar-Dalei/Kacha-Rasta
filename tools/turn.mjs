// Full lock at speed, the way a keyboard does it: does anything roll over? node tools/turn.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { generate, Ground, N, SIZE } from '../src/worldgen.js';
import { Vehicle } from '../src/vehicle.js';
import { addSolids } from '../src/solids.js';
import { SPECS } from '../src/specs.js';
await RAPIER.init(); const g = new Ground(generate(7)), h = 1 / 120;
// flat grounds of one kind each, then the real dirt around the camp
const flat = (c) => { const S = new Uint8Array(N * N * 4); if (c < 4) for (let i = c; i < S.length; i += 4) S[i] = 255; return new Ground({ ...g, H: new Float32Array(N * N).fill(5), S, trees: new Float32Array(0), rocks: new Float32Array(0), bridge: g.bridge, lines: {} }); };
const run = (gr, id, v0, pat, x, z, yaw) => {
  const W = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); W.timestep = h; const H = new Float32Array(N * N); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) H[j * N + i] = gr.H[i * N + j]; W.createCollider(RAPIER.ColliderDesc.heightfield(SIZE, SIZE, H, { x: SIZE, y: 1, z: SIZE }).setCollisionGroups(0x0001ffff)); W.step();
  const v = new Vehicle(RAPIER, W, gr, id); v.solids = false; v.place(x, z, yaw); let up = 1, s = 0, yr = 0, n = 0; for (let t = 0; t < 60 && v.vf < v0; t += h) { v.ctl.throttle = 1; v.step(h); W.step(); if (t > 40) break; } const got = v.vf;
  for (let t = 0; t < 7; t += h) { const want = pat(t); s += Math.max(-(want ? 3.4 : 6) * h, Math.min((want ? 3.4 : 6) * h, want - s)); v.ctl.steer = s; v.ctl.throttle = v.vf < v0 ? 0.7 : 0; v.step(h); W.step(); up = Math.min(up, v.up[1]); if (t > 2) { yr += Math.abs(v.avel.y); n++; } } W.free(); return [got, up, yr / n];
};
const only = process.argv[2], K = [['dirt', 0], ['rock/tar', 2], ['grass', 9]];
for (const id in SPECS) { if (only && id !== only) continue; for (const [nm, c] of K) { const gr = flat(c); let o = `${id.padEnd(5)} ${nm.padEnd(8)}`; for (const kmh of [30, 50, 75]) { const a = run(gr, id, kmh / 3.6, () => 1, 0, -700, 0), b = run(gr, id, kmh / 3.6, (t) => (Math.floor(t / 1.1) % 2 ? -1 : 1), 0, -700, 0); o += ` | ${(a[0] * 3.6).toFixed(0)}km/h hold ${a[1].toFixed(2)}${a[1] < 0.5 ? ' ROLLED' : ''} zigzag ${b[1].toFixed(2)}${b[1] < 0.5 ? ' ROLLED' : ''} yaw ${a[2].toFixed(2)}`; } console.log(o); } }
