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
// the weapon seen from its side, as one flat shape for the corner of the screen
export function gunShape(id, c) {
  const g = G[id]?.got; if (!g) { if (!G[id]) loadGuns(id); return false; } const o = g.geo[0], p = o.attributes.position, ix = o.index, x = c.getContext('2d'); o.computeBoundingBox(); const b = o.boundingBox, w = b.max.z - b.min.z, h = b.max.y - b.min.y, k = Math.min((c.width - 4) / w, (c.height - 4) / h), X = (i) => 2 + (p.getZ(i) - b.min.z) * k, Y = (i) => c.height / 2 + (b.min.y + h / 2 - p.getY(i)) * k;
  x.clearRect(0, 0, c.width, c.height); x.fillStyle = x.strokeStyle = '#f3f0e6'; x.lineWidth = 0.7; x.beginPath(); for (let i = 0; i < ix.count; i += 3) { const [q, r, s] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)], turn = (X(r) - X(q)) * (Y(s) - Y(q)) - (X(s) - X(q)) * (Y(r) - Y(q)), [m, n] = turn > 0 ? [r, s] : [s, r]; x.moveTo(X(q), Y(q)); x.lineTo(X(m), Y(m)); x.lineTo(X(n), Y(n)); x.closePath(); } x.fill(); x.stroke(); return true;
}
export { ARMS };
