// reads a GLB into plain triangles: [{ p:[9], n:[9], u:[6], m: material, node }]
import fs from 'fs'; import * as THREE from 'three';
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, TY = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] };
export function load(file) {
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString()), B = b.subarray(28 + jl), acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = N[a.type], [T, d] = TY[a.componentType], st = v.byteStride || n * T.BYTES_PER_ELEMENT, o = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * n), dv = new DataView(B.buffer, B.byteOffset); const g = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType]; for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[g](o + k * st + c * T.BYTES_PER_ELEMENT, true) / (a.normalized ? d : 1); return out; };
  const tris = [], cache = {}, walk = (i, M, path) => {
    const q = j.nodes[i], L = new THREE.Matrix4(); if (q.matrix) L.fromArray(q.matrix); else L.compose(new THREE.Vector3(...(q.translation || [0, 0, 0])), new THREE.Quaternion(...(q.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(q.scale || [1, 1, 1]))); const W = M.clone().multiply(L), p2 = path + '/' + (q.name || i);
    if (q.mesh !== undefined) for (const [pi, pr] of j.meshes[q.mesh].primitives.entries()) { if ((pr.mode ?? 4) !== 4) continue;
      const D = (cache[q.mesh + '.' + pi] ||= { p: acc(pr.attributes.POSITION), n: pr.attributes.NORMAL !== undefined && acc(pr.attributes.NORMAL), u: pr.attributes.TEXCOORD_0 !== undefined && acc(pr.attributes.TEXCOORD_0), i: pr.indices !== undefined ? acc(pr.indices) : null }), nm = new THREE.Matrix3().getNormalMatrix(W), v = new THREE.Vector3(), c = D.i ? D.i.length : D.p.length / 3, flip = W.determinant() < 0;
      for (let t = 0; t < c; t += 3) { const T = { p: [], n: [], u: [], m: pr.material, node: p2, id: i }; for (const e of flip ? [0, 2, 1] : [0, 1, 2]) { const k = D.i ? D.i[t + e] : t + e; v.set(D.p[k * 3], D.p[k * 3 + 1], D.p[k * 3 + 2]).applyMatrix4(W); T.p.push(v.x, v.y, v.z); if (D.n) v.set(D.n[k * 3], D.n[k * 3 + 1], D.n[k * 3 + 2]).applyMatrix3(nm).normalize(); T.n.push(v.x, v.y, v.z); T.u.push(D.u ? D.u[k * 2] : 0, D.u ? D.u[k * 2 + 1] : 0); } tris.push(T); }
    }
    for (const k of q.children || []) walk(k, W, p2);
  };
  for (const r of j.scenes[j.scene || 0].nodes) walk(r, new THREE.Matrix4(), '');
  const image = (m) => { const M = j.materials[m], t = M.pbrMetallicRoughness?.baseColorTexture || M.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture; if (!t) return null; const v = j.bufferViews[j.images[j.textures[t.index].source].bufferView]; return B.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  return { j, tris, image };
}
export const box = (T) => { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const t of T) for (let i = 0; i < 9; i++) { a[i % 3] = Math.min(a[i % 3], t.p[i]); b[i % 3] = Math.max(b[i % 3], t.p[i]); } return [a, b]; };
