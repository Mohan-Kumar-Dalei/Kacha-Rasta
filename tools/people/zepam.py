# Puts the head of "BlenRig4 Zepam" (jpbouza, CC BY-SA 3.0) on a clothed body of this game's people:
# python -I tools/people/zepam.py <repo folder> <folder of the download>
import sys, json, numpy as np; R, D = sys.argv[1:3]; sys.path.insert(0, R+'/tools/blendswap')
from blend import Blend, scene; from PIL import Image, ImageFilter
W = R+'/public/people/who/'; BASE = 'male_adult_12'; ix = json.load(open(W+'index.json')); w = ix['who'][BASE]; b = open(W+BASE+'.bin', 'rb').read(); n, ni = w['n'], w['i']; o = 0
def take(t, k, c):
    global o; a = np.frombuffer(b, t, k*c, o).reshape(k, c); o += a.nbytes; return a
P = take('f4', n, 3); U = take('f4', n, 2); I = take('u2', ni, 1)[:, 0].astype(int); N = take('i1', n, 4); J = take('u1', n, 4); K = take('u1', n, 4)
bi = I[w['g'][0][0]:][:w['g'][0][1]]; hi = np.unique(I[w['g'][1][0]:][:w['g'][1][1]]); OP = P[hi]; print('old head', OP.min(0).round(3), OP.max(0).round(3))
parts = {p[0]: p for p in scene(Blend(D+'/blenrig_4_zepam.blend'), 0, 1)}; M = lambda V: V@np.array([[1., 0, 0], [0, 0, -1], [0, 1, 0]]).T if 0 else np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1)
Z = M(parts['zepam_mesh'][1]); co, u, T = parts['zepam_mesh'][2:5]; h = Z[:, 1] > 1.66; hz = Z[h]; print('zepam', hz.min(0).round(3), hz.max(0).round(3))
up = OP[OP[:, 1] > 1.6]; s = np.ptp(hz[:, 2])/np.ptp(hz[:, 2]); s = float(sys.argv[3]) if len(sys.argv) > 3 else (np.ptp(up[:, 2])/np.ptp(hz[:, 2])*.5+.5); ty = up[:, 1].max()-hz[:, 1].max()*s-.004; tz = up[:, 2].min()-hz[:, 2].min()*s+.004
F = lambda V: V*s+[0, ty, tz]; Q = F(Z); print('scale', round(s, 3), 'eyes at', F(M(parts['eye_left'][1])).mean(0).round(3))
# only the head and the neck, and the neck follows the collar of the clothes
def near(A, B, k=1): return np.concatenate([np.argmin(((A[i:i+400, None]-B[None])**2).sum(2), 1) for i in range(0, len(A), 400)])
sel = (Q[:, 1] > 1.40) & (np.abs(Q[:, 0]) < .17); id_ = np.full(len(Q), -1); id_[sel] = np.arange(sel.sum()); H = Q[sel].copy(); m = near(H, OP); dist = np.linalg.norm(H-OP[m], axis=1)
good = (H[:, 1] > 1.63) | (dist < .026); f = np.clip((1.545-H[:, 1])/.06, 0, 1)[:, None]; H += (OP[m]-H)*f*.92
tri = id_[co[T]]; ok = (tri >= 0).all(1); ok[ok] = good[tri[ok]].all(1); tri, tu = tri[ok], u[T][ok]
wt = np.array([near(H[i:i+1], OP)[0] for i in range(0)]); m = near(H, OP); HJ, HK = J[hi][m], K[hi][m]; hv = H[:, 1] > 1.6; HJ = np.where(hv[:, None], [[5, 0, 0, 0]], HJ); HK = np.where(hv[:, None], [[255, 0, 0, 0]], HK)
A = np.zeros((len(H), 3)); fn = np.cross(H[tri[:, 1]]-H[tri[:, 0]], H[tri[:, 2]]-H[tri[:, 0]]); [np.add.at(A, tri[:, k], fn) for k in range(3)]; A /= np.maximum(np.linalg.norm(A, axis=1, keepdims=True), 1e-12)
V = [[H[i], [float(a), 1-float(c)] if 0 else (float(a), float(c)), A[i], HJ[i], HK[i]] for i, (a, c) in zip(tri.ravel(), tu.reshape(-1, 2))]
# the skin, with everything but the head left out of the picture
S = 1024; C = Image.open(D+'/zepam_color.jpg').convert('RGB').resize((S, S), Image.LANCZOS); from PIL import ImageDraw
mask = Image.new('L', (S, S)); d = ImageDraw.Draw(mask); [d.polygon([(a*S, (1-c)*S) for a, c in t], fill=255) for t in tu]; mask = mask.filter(ImageFilter.MaxFilter(9)); c = np.asarray(C).astype(float); ma = np.asarray(mask) > 0; tone = c[ma].mean(0); print('skin', tone.round(), 'face pixels', round(ma.mean(), 3))
G = np.asarray(Image.open(D+'/zepam_bump.jpg').convert('L').resize((S, S), Image.LANCZOS)).astype(float)/255; gx, gy = np.gradient(G, axis=1)*5, np.gradient(G, axis=0)*5; nm = np.stack([-gx, gy, np.ones_like(G)], 2); nm /= np.linalg.norm(nm, axis=2, keepdims=True); nm[~ma] = [0, 0, 1]; c[~ma] = tone; c = np.clip(c*float(sys.argv[4] if len(sys.argv) > 4 else 1.12), 0, 255)
# the eyes go into an unused corner
free = [(x, y) for y in range(0, S-128, 32) for x in range(0, S-128, 32) if not ma[y:y+128, x:x+128].any()]; ex, ey = free[0]; E = Image.open(D+'/eye.jpg').convert('RGB').resize((128, 128), Image.LANCZOS); c[ey:ey+128, ex:ex+128] = np.asarray(E); print('eye at', ex, ey)
for nme in ('eye_left', 'eye_right'):
    _, EV, eco, eu, ET, emn, sl, _ = parts[nme]; EV = F(M(EV)); ce = (EV.min(0)+EV.max(0))/2; eu = np.clip(eu, 0.01, .99); keep = emn == 0
    for t, k in zip(ET, emn):
        for q in t: p = EV[eco[q]]; a, e = eu[q]; V.append([p, ((ex+a*128)/S, 1-(ey+(1-e)*128)/S), (p-ce)/max(np.linalg.norm(p-ce), 1e-9), [5, 0, 0, 0], [255, 0, 0, 0]])
key = {}; nV = []; nI = []
for v in V:
    k = (*np.round(v[0], 4), *np.round(v[1], 4)); i = key.get(k)
    if i is None: i = key[k] = len(nV); nV.append(v)
    nI.append(i)
vflip = U[hi][:, 1].mean(); used = np.unique(bi); mp = np.full(n, -1); mp[used] = np.arange(len(used)); B0 = len(used)
P2 = np.concatenate([P[used], [v[0] for v in nV]]).astype('f4'); U2 = np.concatenate([U[used], [v[1] for v in nV]]).astype('f4'); N2 = np.concatenate([N[used], np.array([[*np.round(np.array(v[2])*127), 0] for v in nV])]).astype('i1'); J2 = np.concatenate([J[used], [v[3] for v in nV]]).astype('u1'); K2 = np.concatenate([K[used], [v[4] for v in nV]]).astype('u1'); I2 = np.concatenate([mp[bi], np.array(nI)+B0]).astype('u2')
open(W+'zepam.bin', 'wb').write(P2.tobytes()+U2.tobytes()+I2.tobytes()+N2.tobytes()+J2.tobytes()+K2.tobytes()); ix['who']['zepam'] = dict(n=len(P2), i=len(I2), g=[[0, len(bi), 'body'], [len(bi), len(nI), 'head']], j=w['j']); json.dump(ix, open(W+'index.json', 'w'), separators=(',', ':')); print('vertices', len(P2), 'triangles', len(I2)//3)
Image.fromarray(c.astype(np.uint8)).save(W+'zepam_head.jpg', quality=86); Image.fromarray(((nm*.5+.5)*255).astype(np.uint8)).save(W+'zepam_head_n.jpg', quality=84)
# the hands take the colour of the face
im = np.asarray(Image.open(W+BASE+'_body.jpg').convert('RGB')).astype(float); y, x = np.mgrid[:im.shape[0], :im.shape[1]]/im.shape[0]; hm = (y > .82) & ((x < .26) | (x > .74)) & (im[..., 0] > im[..., 2]*1.25) & (im.max(2) > 40); t2 = im[hm].mean(0); g = np.asarray(Image.fromarray((hm*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))).astype(float)[..., None]/255; im = im*(1-g)+np.clip(im*(tone*1.12/t2), 0, 255)*g; Image.fromarray(im.astype(np.uint8)).save(W+'zepam_body.jpg', quality=86); Image.open(W+BASE+'_body_n.jpg').save(W+'zepam_body_n.jpg', quality=82)
