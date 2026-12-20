# The Family House Collection (BlendSwap 21776, CC0) -> one GLB with every house in brick and in stone.
# python -I tools/blendswap/homes.py <tools folder> <houses_blendswap.blend> <out.glb> ; then ADD=1 node tools/models/homes.mjs <folder of the GLB> <folder for loose pictures>
import sys, json, struct; sys.path[:0] = [sys.argv[1]+'/blendswap', sys.argv[1]+'/cars']
from blend import Blend, scene; import numpy as np
B = Blend(sys.argv[2]); pics = []
for want in ('house_a_bake.png', 'house_b_bake.png'):
    for im in B.all('IM') or B.all(b'IM'):
        if im.id.name[2:] == want: pf = B.at(im.packedfile); q = B.by.get(pf.data); pics.append(B.b[q[1]:q[1]+pf.size])
def normals(W, t, k=.8):
    f = np.cross(W[t[:, 1]]-W[t[:, 0]], W[t[:, 2]]-W[t[:, 0]]); return np.repeat(f/np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12), 3, 0)
bin_, views, acc, meshes, nodes = b'', [], [], [], []
def view(d):
    global bin_
    while len(bin_) % 4: bin_ += b'\0'
    views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(d)}); bin_ += d; return len(views)-1
def add(a, t): acc.append({'bufferView': view(a.astype('<f4').tobytes()), 'componentType': 5126, 'count': len(a), 'type': t}); return len(acc)-1
for n, W, co, U, T, mn, sl, _ in scene(B, 1):
    if not n.endswith('_baked'): continue
    P = np.stack([W[:, 0], W[:, 2], -W[:, 1]], 1); c = co[T]; tri = np.arange(c.size).reshape(-1, 3); Q = P[c].reshape(-1, 3); u = U[T].reshape(-1, 2)
    m = u.reshape(-1, 3, 2).mean(1); door = np.repeat((m[:, 0] > .59) & (m[:, 0] < .75) & (m[:, 1] > .66), 3); ys = Q[door]; print(n, 'size', np.ptp(Q, 0).round(2), 'door', np.ptp(ys[:, 1]).round(2) if len(ys) else None, 'door z', ys[:, 2].mean().round(2) if len(ys) else None, 'x', ys[:, 0].mean().round(2) if len(ys) else None, 'mid', ((Q.min(0)+Q.max(0))/2).round(2))
    at = {'POSITION': add(Q, 'VEC3'), 'NORMAL': add(normals(Q, tri), 'VEC3'), 'TEXCOORD_0': add(np.stack([u[:, 0], 1-u[:, 1]], 1), 'VEC2')}
    for k in (0, 1): meshes.append({'primitives': [{'attributes': at, 'material': k}]}); nodes.append({'mesh': len(meshes)-1, 'name': n.replace('_baked', '')+'AB'[k]})
im = [{'bufferView': view(p), 'mimeType': 'image/png'} for p in pics]
J = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'images': im, 'textures': [{'source': 0}, {'source': 1}], 'materials': [{'name': 'family'+k, 'pbrMetallicRoughness': {'baseColorTexture': {'index': i}}} for i, k in enumerate('AB')], 'buffers': [{'byteLength': len(bin_)}]}
j = json.dumps(J).encode(); j += b' '*(-len(j) % 4); bin_ += b'\0'*(-len(bin_) % 4)
open(sys.argv[3], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28+len(j)+len(bin_))+struct.pack('<II', len(j), 0x4E4F534A)+j+struct.pack('<II', len(bin_), 0x004E4942)+bin_)
