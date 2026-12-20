import * as THREE from 'three';
import { ARMS } from './arms.js';

// The weapons people carry: real models (see public/guns/LICENSE.txt), fetched the
// first time somebody holds one. Metres, barrel along +z, trigger hand at 0,0,0.
let IX = null; const G = {};
export async function loadGuns(...ids) {
  IX ||= fetch('/guns/index.json').then((r) => r.json()); const ix = await IX;
  await Promise.all(ids.map((id) => (G[id] ||= (async () => {
    const buf = await fetch(`/guns/${id}.bin`).then((r) => r.arrayBuffer()), pic = async (k, srgb) => { const im = new Image(); im.src = `/guns/${id}_${k}.webp`; await im.decode(); const t = new THREE.Texture(im); t.flipY = false; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }, [c, n, r] = await Promise.all([pic('c', 1), pic('n'), pic('r')]);
    const mat = new THREE.MeshStandardMaterial({ map: c, normalMap: n, roughnessMap: r, metalnessMap: r, roughness: 1, metalness: 1, side: THREE.DoubleSide, envMapIntensity: 1.2 }), geo = ix[id].lods.map(([o, n, m]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, o, n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf, o + n * 12, n * 2), 2)); const N = new Int8Array(buf, o + n * 20, n * 4), f = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) f[i * 3 + k] = N[i * 4 + k] / 127; g.setAttribute('normal', new THREE.BufferAttribute(f, 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o + n * 24, m), 1)); g.computeBoundingSphere(); return g; }); return (G[id].got = { mat, geo });
  })())));
}
// null until it has arrived
export function gunMesh(id, lod = 0) { const g = G[id]?.got; if (!g) { if (!G[id]) loadGuns(id); return null; } const m = new THREE.Mesh(g.geo[lod], g.mat); m.castShadow = lod === 0; m.name = id; return m; }
export const gunLod = (m, lod) => { const g = G[m.name]?.got; if (g && m.geometry !== g.geo[lod]) m.geometry = g.geo[lod]; };
export { ARMS };
