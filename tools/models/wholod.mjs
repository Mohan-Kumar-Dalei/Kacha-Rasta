// Lighter versions of the dressed people for crowds: shorter triangle lists over the same points.
// node tools/models/wholod.mjs   (after tools/pack-people) writes public/people/who/<id>.lod and adds "lod" to index.json
import fs from 'fs'; import { MeshoptSimplifier as MS } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
await MS.ready; const D = 'public/people/who/', ix = JSON.parse(fs.readFileSync(D + 'index.json'));
for (const [id, w] of Object.entries(ix.who)) {
  const b = fs.readFileSync(D + id + '.bin'), P = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + w.n * 12)), U = new Float32Array(b.buffer.slice(b.byteOffset + w.n * 12, b.byteOffset + w.n * 20)), I = new Uint16Array(b.buffer.slice(b.byteOffset + w.n * 20, b.byteOffset + w.n * 20 + w.i * 2)), out = []; let at = 0; w.lod = [];
  for (const want of [2000, 560]) { const g = []; for (const [from, count, name] of w.g) { if (name === 'opacity') continue; const J = Uint32Array.from(I.subarray(from, from + count)), share = { body: 0.62, head: 0.3 }[name] ?? 0.12, t = Math.max(60, Math.min(count / 3, Math.round(want * share))) * 3, [r] = MS.simplifyWithAttributes(J, P, 3, U, 2, [0.3, 0.3], null, t, 0.2, ['Permissive']); g.push([at, r.length, name]); out.push(Uint16Array.from(r)); at += r.length; } w.lod.push(g); }
  fs.writeFileSync(D + id + '.lod', Buffer.concat(out.map((a) => Buffer.from(a.buffer)))); console.log(id, w.i / 3, w.lod.map((g) => g.reduce((s, q) => s + q[1] / 3, 0)).join(' / '));
}
fs.writeFileSync(D + 'index.json', JSON.stringify(ix));
