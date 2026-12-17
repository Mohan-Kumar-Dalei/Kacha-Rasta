// Tiny readers for the animation baker: glTF skeletons + clips, and BVH files.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { BVHLoader } from 'three/examples/jsm/loaders/BVHLoader.js';

const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGltf(file) {
  const raw = fs.readFileSync(file);
  let json, bins = [];
  if (raw.readUInt32LE(0) === 0x46546c67) {
    const n = raw.readUInt32LE(12);
    json = JSON.parse(raw.subarray(20, 20 + n).toString());
    bins = [raw.subarray(20 + n + 8)];
  } else {
    json = JSON.parse(raw.toString());
    bins = json.buffers.map((b) => fs.readFileSync(path.join(path.dirname(file), decodeURIComponent(b.uri))));
  }
  const acc = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = CT[a.componentType], nc = NC[a.type];
    const off = (v.byteOffset || 0) + (a.byteOffset || 0), b = bins[v.buffer];
    const out = new Float32Array(a.count * nc), size = T.BYTES_PER_ELEMENT, stride = v.byteStride || size * nc;
    const dv = new DataView(b.buffer, b.byteOffset + off);
    const get = { Int8Array: 'getInt8', Uint8Array: 'getUint8', Int16Array: 'getInt16', Uint16Array: 'getUint16', Uint32Array: 'getUint32', Float32Array: 'getFloat32' }[T.name];
    const norm = a.normalized ? { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[T.name] : 1;
    for (let e = 0; e < a.count; e++) for (let c = 0; c < nc; c++) out[e * nc + c] = dv[get](e * stride + c * size, true) / norm;
    return out;
  };
  const nodes = json.nodes.map((n) => {
    const o = new THREE.Object3D();
    o.name = n.name;
    if (n.matrix) new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  json.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const root = new THREE.Object3D();
  nodes.forEach((n) => { if (!n.parent) root.add(n); });
  root.updateMatrixWorld(true);
  const bones = {};
  for (const j of json.skins[0].joints) bones[nodes[j].name] = nodes[j];
  const rest = nodes.map((n) => [n.position.clone(), n.quaternion.clone(), n.scale.clone()]);
  const clips = {};
  for (const a of json.animations || []) {
    let dur = 0;
    const ch = a.channels.map((c) => {
      const s = a.samplers[c.sampler], t = acc(s.input), v = acc(s.output);
      dur = Math.max(dur, t[t.length - 1]);
      return { node: nodes[c.target.node], path: c.target.path, t, v, mode: s.interpolation || 'LINEAR' };
    });
    clips[a.name] = { dur, ch };
  }
  const resetPose = () => nodes.forEach((n, i) => { n.position.copy(rest[i][0]); n.quaternion.copy(rest[i][1]); n.scale.copy(rest[i][2]); });
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
  const pose = (name, time) => {
    resetPose();
    for (const { node, path: p, t, v, mode } of clips[name].ch) {
      let i = 0;
      while (i < t.length - 2 && time > t[i + 1]) i++;
      const j = Math.min(i + 1, t.length - 1), k = j === i ? 0 : THREE.MathUtils.clamp((time - t[i]) / (t[j] - t[i]), 0, 1);
      const step = mode === 'STEP' ? 0 : k;
      if (p === 'rotation') node.quaternion.copy(q0.fromArray(v, i * 4)).slerp(q1.fromArray(v, j * 4), step);
      else { const o = p === 'translation' ? node.position : node.scale; o.set(0, 1, 2).fromArray(v, i * 3); o.lerp(new THREE.Vector3().fromArray(v, j * 3), step); }
    }
    root.updateMatrixWorld(true);
  };
  return { json, root, bones, clips, pose, resetPose: () => { resetPose(); root.updateMatrixWorld(true); } };
}

export function readBvh(file) {
  const { skeleton, clip } = new BVHLoader().parse(fs.readFileSync(file, 'latin1'));
  const root = new THREE.Object3D();
  root.add(skeleton.bones[0]);
  const bones = {};
  for (const b of skeleton.bones) bones[b.name] = b;
  const tr = clip.tracks.map((t) => { const m = t.name.match(/^(.*)\.(position|quaternion)$/); return { b: bones[m[1]], q: m[2] === 'quaternion', v: t.values, t: t.times }; });
  const n = tr[0].t.length, dt = tr[0].t[1] - tr[0].t[0];
  const pose = (f) => {
    f = THREE.MathUtils.clamp(f, 0, n - 1);
    const i = Math.floor(f), j = Math.min(i + 1, n - 1), k = f - i;
    for (const { b, q, v } of tr) {
      if (q) b.quaternion.fromArray(v, i * 4).slerp(new THREE.Quaternion().fromArray(v, j * 4), k);
      else b.position.fromArray(v, i * 3).lerp(new THREE.Vector3().fromArray(v, j * 3), k);
    }
    root.updateMatrixWorld(true);
  };
  return { root, bones, frames: n, dt, pose };
}
