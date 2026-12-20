# The body of "BlenRig4 Zepam" (jpbouza, CC BY-SA 3.0), always clothed, for this game's people:
# python -I tools/people/body.py <repo folder> <folder of the download>
# Writes two bodies on its own joints: "zepam" (T-shirt, the trousers and shoes of male_adult_12,
# bare arms and head) and "power" (one closed suit from the soles to the top of the mask).
import sys, json, numpy as np; R, D = sys.argv[1:3]; sys.path.insert(0, R+'/tools/blendswap')
from blend import Blend, scene; from PIL import Image, ImageFilter, ImageDraw
W = R+'/public/people/who/'; ix = json.load(open(W+'index.json')); BN = ix['bones']; NB = len(BN); bi = {n: i for i, n in enumerate(BN)}; SC = .965
G = lambda V: np.stack([V[..., 0], V[..., 2], -V[..., 1]], -1)*SC
B = Blend(D+'/blenrig_4_zepam.blend'); parts = {p[0]: p for p in scene(B, 0, 1)}; _, Z, CO, UV, TR = parts['zepam_mesh'][:5]; Z = G(Z); lift = -Z[:, 1].min(); Z[:, 1] += lift
# ---- joints ----
RB = {}
def walk(lb):
    for q in B.items(lb): RB[q.name] = G(np.array([q.arm_head, q.arm_tail]))+[0, lift, 0]; walk(q.childbase)
walk(B.all('AR')[0].bonebase)
h = lambda n: RB[n][0]; t = lambda n: RB[n][1]; J = {}
J['pelvis'] = np.array([0, h('thigh.L')[1]-.0, -.012+h('thigh.L')[2]*0+.03]); J['Head'] = h('head')+[0, -.005, .0]; J['neck_01'] = h('neck_1'); J['spine_01'] = h('spine_1')+[0, -.02, 0]; J['spine_02'] = h('spine_2')-[0, .03, 0]; J['spine_03'] = h('spine_3')-[0, .01, 0]
up = h('arm.L'); J['clavicle_l'] = np.array([up[0]*.16, up[1]-.012, t('clavi.L')[2]*.5]); J['upperarm_l'] = up; J['lowerarm_l'] = h('forearm.L'); J['hand_l'] = h('hand_fk.L'); J['thigh_l'] = h('thigh.L'); J['calf_l'] = t('thigh.L'); J['foot_l'] = h('foot.L'); J['ball_l'] = h('toe_big_1.L')*[1, 0, 1]+[0, .018, .03]
for a, b, o in (('thumb', 'thumb', 1), ('index', 'ind', 2), ('middle', 'mid', 2), ('ring', 'ring', 2), ('pinky', 'lit', 2)):
    for k in (1, 2, 3): J[f'{a}_0{k}_l'] = h(f'fing_{b}_{k+o-1}.L')
for k in list(J):
    if k.endswith('_l'): J[k[:-1]+'r'] = J[k]*[-1, 1, 1]
assert set(J) == set(BN), set(BN) ^ set(J); JP = np.array([J[n] for n in BN])
# ---- how the skin follows the bones, learned from the game's athletic body, which stands the same way ----
g = json.load(open(R+'/public/people/body.gltf')); raw = open(R+'/public/people/body.bin', 'rb').read(); CT = {5126: 'f4', 5123: 'u2', 5121: 'u1', 5125: 'u4', 5122: 'i2', 5120: 'i1'}; CN = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'VEC2': 2, 'MAT4': 16}
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; c = CN[a['type']]; d = np.dtype(CT[a['componentType']]); st = v.get('byteStride', d.itemsize*c); o = v.get('byteOffset', 0)+a.get('byteOffset', 0); n = a['count']
    x = np.lib.stride_tricks.as_strided(np.frombuffer(raw, np.uint8)[o:], (n, d.itemsize*c), (st, 1)).copy().view(d).reshape(n, c); return x/np.iinfo(d).max if a.get('normalized') else x
pr = g['meshes'][2]['primitives'][0]['attributes']; AP = acc(pr['POSITION']).astype(float); AJ, AW = acc(pr['JOINTS_0']).astype(int), acc(pr['WEIGHTS_0']).astype(float); sk = g['skins'][0]; IM = acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); up_ = {}
for i, n in enumerate(g['nodes']):
    for c in n.get('children', []): up_[c] = i
jn = [g['nodes'][j]['name'] for j in sk['joints']]; AJP = {n: np.linalg.inv(IM[k])[:3, 3] for k, n in enumerate(jn)}; print('bind', {n: AJP[n].round(3).tolist() for n in ('pelvis', 'upperarm_l', 'hand_l', 'thigh_l', 'foot_l', 'Head')})
def own(j):
    j = sk['joints'][j]
    while g['nodes'][j]['name'] not in bi: j = up_.get(j); \
        assert_ = None if j is not None else None; j = j if j is not None else sk['joints'][jn.index('pelvis')]
    return bi[g['nodes'][j]['name']]
OW = np.array([own(k) for k in range(len(jn))]); FW = np.zeros((len(AP), NB)); np.add.at(FW, (np.arange(len(AP))[:, None], OW[AJ]), AW); FW /= FW.sum(1, keepdims=True)
NX = {'upperarm': 'lowerarm', 'lowerarm': 'hand', 'hand': 'middle_01', 'thigh': 'calf', 'calf': 'foot', 'foot': 'ball', 'clavicle': 'upperarm', 'pelvis': 'spine_01', 'spine_01': 'spine_02', 'spine_02': 'spine_03', 'spine_03': 'neck_01', 'neck_01': 'Head'}
for f in ('thumb', 'index', 'middle', 'ring', 'pinky'): NX[f+'_01'] = f+'_02'; NX[f+'_02'] = f+'_03'
def child(n): b, s = (n[:-2], n[-2:]) if n[-2:] in ('_l', '_r') else (n, ''); c = NX.get(b); return c and c+s
def rot(a, b):
    a, b = a/np.linalg.norm(a), b/np.linalg.norm(b); v = np.cross(a, b); c = a@b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3)+K+K@K/(1+c)
def warp(P, Wt, A, B2):
    """carries points from a body with joints A to one with joints B2"""
    out = np.zeros_like(P)
    for i, n in enumerate(BN):
        w = Wt[:, i]
        if not w.any(): continue
        c = child(n) or n; base = n if child(n) else {'_0': n[:-3]+'2'+n[-2:]}.get(n[-5:-3], n)
        if c != n: a, b = A[c]-A[n], B2[c]-B2[n]; M = rot(a, b); k = np.linalg.norm(b)/np.linalg.norm(a); u = a/np.linalg.norm(a); M = M@(np.eye(3)+(k-1)*np.outer(u, u))
        else: M = np.eye(3)
        out += w[:, None]*((P-A[n])@M.T+B2[n])
    return out
AZ = warp(AP, FW, AJP, J)
def near(A_, B_, k=6):
    I_, D_ = [], []
    for i in range(0, len(A_), 300): d = ((A_[i:i+300, None]-B_[None])**2).sum(2); q = np.argpartition(d, k, 1)[:, :k]; I_.append(q); D_.append(np.take_along_axis(d, q, 1))
    return np.concatenate(I_), np.concatenate(D_)
def weigh(P, edges=None, rounds=3, src=None, sw=None):
    q, d = near(P, AZ if src is None else src); w = 1/(d+1e-6); w /= w.sum(1, keepdims=True); X = ((FW if sw is None else sw)[q]*w[..., None]).sum(1)
    if edges is not None:
        a, b = edges.T; n = np.bincount(a, minlength=len(P))+np.bincount(b, minlength=len(P)); n = np.maximum(n, 1)[:, None]
        for _ in range(rounds): S_ = np.zeros_like(X); np.add.at(S_, a, X[b]); np.add.at(S_, b, X[a]); X = X*.5+S_/n*.5
    return X
def four(X): o = np.argsort(-X, 1)[:, :4]; w = np.take_along_axis(X, o, 1); w /= w.sum(1, keepdims=True); k = np.floor(w*255).astype(int); k[:, 0] += 255-k.sum(1); return o.astype('u1'), k.astype('u1')
TV = CO[TR]
def edges(T): e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); return np.unique(e, axis=0)
ED = edges(TV)
def smooth(P, sel, n, E_=None, k=.6):
    a, b = (ED if E_ is None else E_).T; P = P.copy(); m = sel[a] | sel[b]; a, b = a[m], b[m]; c = np.maximum(np.bincount(a, minlength=len(P))+np.bincount(b, minlength=len(P)), 1)[:, None]
    for _ in range(n): S_ = np.zeros_like(P); np.add.at(S_, a, P[b]); np.add.at(S_, b, P[a]); P[sel] += (S_/c-P)[sel]*k
    return P
def normals(P, T): N = np.zeros_like(P); f = np.cross(P[T[:, 1]]-P[T[:, 0]], P[T[:, 2]]-P[T[:, 0]]); [np.add.at(N, T[:, k], f) for k in range(3)]; return N/np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
# cloth never shows what is under it: the lap becomes one smooth surface before anything else is made
cr = J['thigh_l'][1]-.09; lap = (np.abs(Z[:, 0]) < .085) & (Z[:, 1] > cr-.14) & (Z[:, 1] < cr+.17) & (Z[:, 2] > -.06); Z = smooth(Z, lap, 1500, k=.9); ZW = weigh(Z, ED, 4)
EYE = G(np.stack([parts['eye_left'][1], parts['eye_right'][1]]).mean(1))+[0, lift, 0]; print('joints ok, height', Z[:, 1].max().round(3), 'eyes', EYE.round(3).tolist())
# ---- helpers for closed shells ----
def shell(P, c, axis, rows, cols, lo, hi, side, blur):
    """what a tight cloth round points P looks like from inside: distances outward from a point"""
    raise NotImplementedError
def ball(P, T, c, nu, nv, v0, v1):
    """the outermost surface seen from c, as a grid of distances (v from v0 to v1, up is +pi/2)"""
    th = np.linspace(-np.pi, np.pi, nu, endpoint=False); ph = np.linspace(v0, v1, nv); dr = np.stack([np.cos(ph)[:, None]*np.sin(th)[None], np.repeat(np.sin(ph)[:, None], nu, 1), np.cos(ph)[:, None]*np.cos(th)[None]], -1).reshape(-1, 3); best = np.zeros(len(dr)); a = P[T[:, 0]]-c; e1 = P[T[:, 1]]-P[T[:, 0]]; e2 = P[T[:, 2]]-P[T[:, 0]]; tc = P[T].mean(1)-c; tl = np.linalg.norm(tc, axis=1); tn = tc/tl[:, None]
    for i, d in enumerate(dr):
        m = np.where(tn@d > .985)[0]; pv = np.cross(d, e2[m]); det = (e1[m]*pv).sum(1); ok = np.abs(det) > 1e-12; m, pv, det = m[ok], pv[ok], det[ok]; s = -a[m]; u = (s*pv).sum(1)/det; qv = np.cross(s, e1[m]); v = (qv@d)/det; tt = (e2[m]*qv).sum(1)/det; k = (u >= -1e-6) & (v >= -1e-6) & (u+v <= 1+1e-6) & (tt > 0)
        if k.any(): best[i] = tt[k].max()
    return dr.reshape(nv, nu, 3), best.reshape(nv, nu)
def blur(F, su, sv):
    from math import ceil
    for ax, s, md in ((1, su, 'wrap'), (0, sv, 'edge')):
        if s <= 0: continue
        r = ceil(s*3); x = np.arange(-r, r+1); k = np.exp(-x*x/(2*s*s)); k /= k.sum(); pad = [(0, 0), (0, 0)]; pad[ax] = (r, r); Q = np.pad(F, pad, mode=md); F = np.apply_along_axis(lambda q: np.convolve(q, k, 'valid'), ax, Q)
    return F
def grid(nv, nu, flip=False):
    i = np.arange(nv-1)[:, None]*nu+np.arange(nu)[None]; j = np.arange(nv-1)[:, None]*nu+(np.arange(nu)+1)[None] % nu; T = np.concatenate([np.stack([i, j, j+nu], -1).reshape(-1, 3), np.stack([i, j+nu, i+nu], -1).reshape(-1, 3)]); return T[:, ::-1] if flip else T
exec(open(R+'/tools/people/wear.py').read())
