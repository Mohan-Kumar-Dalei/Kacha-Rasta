// Turns the Rocketbox people (MIT, Microsoft) into small binaries on this game's
// own bone names: node tools/pack-people.mjs <folder of fbx folders>
import fs from 'fs';
import * as THREE from 'three';
globalThis.self = globalThis; globalThis.window = globalThis; globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {}, style: {} }) };
const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
const SRC = process.argv[2], OUT = 'public/people/who/'; fs.mkdirSync(OUT, { recursive: true });
const WHO = ['Male_Adult_15', 'Delivery_Male_01', 'Construction_Male_01', 'Male_Adult_12', 'Male_Adult_17', 'Male_Adult_16', 'Business_Male_04', 'Business_Male_05'];
const NAME = { Pelvis: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'Head' };
for (const [a, s] of [['L', 'l'], ['R', 'r']]) { Object.assign(NAME, { [a + '_Clavicle']: 'clavicle_' + s, [a + '_UpperArm']: 'upperarm_' + s, [a + '_Forearm']: 'lowerarm_' + s, [a + '_Hand']: 'hand_' + s, [a + '_Thigh']: 'thigh_' + s, [a + '_Calf']: 'calf_' + s, [a + '_Foot']: 'foot_' + s, [a + '_Toe0']: 'ball_' + s }); ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach((f, i) => ['', '1', '2'].forEach((k, j) => { NAME[`${a}_Finger${i}${k}`] = `${f}_0${j + 1}_${s}`; })); }
const names = [...new Set(Object.values(NAME))], strip = (n) => n.replace(/^Bip\d+[_ ]?/, '').replace(/ /g, '_'), index = {};
for (const w of WHO) {
  const b = fs.readFileSync(`${SRC}/${w}/${w}.fbx`), g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); g.updateMatrixWorld(true); let m; g.traverse((o) => { if (o.isSkinnedMesh && (!m || o.geometry.attributes.position.count > m.geometry.attributes.position.count)) m = o; });
  const J = {}, v = new THREE.Vector3(); g.traverse((o) => { const n = NAME[strip(o.name)]; if (o.isBone && n) J[n] = o.getWorldPosition(v).toArray().map((x) => +(x / 100).toFixed(4)); });
  const bone = m.skeleton.bones.map((o) => { let p = o; while (p && !NAME[strip(p.name)]) p = p.parent; return p?.isBone ? names.indexOf(NAME[strip(p.name)]) : 0; });
  const A = m.geometry.attributes, mats = [].concat(m.material).map((x) => x.name.replace(/^m\d+_?|^f\d+_?/, '')), groups = m.geometry.groups.length ? m.geometry.groups : [{ start: 0, count: A.position.count, materialIndex: 0 }]; const key = new Map(), V = [], I = [], G = [], nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
  for (let k = 0; k < mats.length; k++) { const from = I.length; for (const q of groups) if (q.materialIndex === k) for (let i = q.start; i < q.start + q.count; i++) {
    v.fromBufferAttribute(A.position, i).applyMatrix4(m.matrixWorld).multiplyScalar(0.01); const p = v.toArray(); v.fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize(); const n = v.toArray(), uv = [A.uv.getX(i), A.uv.getY(i)], W = new Map(); for (let c = 0; c < 4; c++) { const w0 = A.skinWeight.getComponent(i, c); if (w0 > 0.004) { const t = bone[A.skinIndex.getComponent(i, c)]; W.set(t, (W.get(t) || 0) + w0); } }
    const L = [...W].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = L.reduce((x, y) => x + y[1], 0) || 1; while (L.length < 4) L.push([0, 0]); const id = [...p.map((x) => x.toFixed(4)), ...n.map((x) => x.toFixed(2)), ...uv.map((x) => x.toFixed(4)), k].join(); let o = key.get(id); if (o === undefined) { o = V.length; key.set(id, o); V.push([p, n, uv, L.map((x) => x[0]), L.map((x) => Math.round((x[1] / sum) * 255))]); } I.push(o);
  } if (I.length > from) G.push([from, I.length - from, mats[k]]); }
  const N = V.length, buf = Buffer.alloc(N * (12 + 3 + 1 + 8 + 4 + 4) + I.length * 2); let o = 0; for (const q of V) for (const x of q[0]) { buf.writeFloatLE(x, o); o += 4; } for (const q of V) for (const x of q[2]) { buf.writeFloatLE(x, o); o += 4; } for (const i of I) { buf.writeUInt16LE(i, o); o += 2; } for (const q of V) { for (const x of q[1]) buf.writeInt8(Math.round(x * 127), o++); o++; } for (const q of V) for (const x of q[3]) buf.writeUInt8(x, o++); for (const q of V) for (const x of q[4]) buf.writeUInt8(x, o++);
  const id = w.toLowerCase(); fs.writeFileSync(`${OUT}${id}.bin`, buf); index[id] = { n: N, i: I.length, g: G, j: J }; console.log(id, N, 'vertices', I.length / 3, 'triangles', JSON.stringify(G), Object.keys(J).length, 'joints', (buf.length / 1024) | 0, 'KB', 'hip', J.thigh_l[1]);
}
fs.writeFileSync(OUT + 'index.json', JSON.stringify({ bones: names, who: index }));
