# Between convert/lux/road.py and pack.mjs: python -I tools/cars/tidy.py conv/out glass|smooth|badge|hub <ids>
# glass: windows modelled as two sheets keep only the outer one, and every pane faces outwards
# smooth: shading worked out again, soft up to 45 degrees
import sys, json, numpy as np
D, how, ids = sys.argv[1], sys.argv[2], sys.argv[3:]
def load(id):
    J = json.load(open(f'{D}/{id}.json')); raw = open(f'{D}/{id}.raw', 'rb').read(); o = 0; R = []
    for k, v, t in J['parts']:
        A = np.frombuffer(raw, 'f4', v*12, o).reshape(-1, 12).copy(); o += v*48; I = np.frombuffer(raw, 'u4', t*3, o).reshape(-1, 3).astype(int); o += t*12; R.append([k, A, I])
    return J, R
def save(id, J, R):
    J['parts'] = [[k, len(A), len(I)] for k, A, I in R]; f = open(f'{D}/{id}.raw', 'wb')
    for k, A, I in R: f.write(A.astype('f4').tobytes()); f.write(I.astype('u4').tobytes())
    json.dump(J, open(f'{D}/{id}.json', 'w'))
def weld(A, I):
    Q = np.concatenate([np.round(A[:, :3]*4000), np.round(A[:, 3:6]*50), np.round(A[:, 6:8]*8192), np.round(A[:, 8:]*64)], 1); _, ix, inv = np.unique(Q, axis=0, return_index=True, return_inverse=True); return A[ix], inv.ravel()[I]
def faces(A, I):
    P = A[:, :3][I]; n = np.cross(P[:, 1]-P[:, 0], P[:, 2]-P[:, 0]); a = np.linalg.norm(n, axis=1); return P, n/np.maximum(a, 1e-12)[:, None], a/2
def glass(A, I):
    P, n, a = faces(A, I); I, P, n, a = (x[a > 1e-9] for x in (I, P, n, a)); c = P.mean(1); H = A[:, 1].max(); mid = np.array([0, H-.75, 0]); out = (n*(c-np.stack([0*c[:, 0], 0*c[:, 1]+mid[1], c[:, 2]*.8], 1))).sum(1) > 0
    # points spread over the outward faces, in cells of 4 cm: an inward face with one near it is the second sheet
    k = np.minimum(40, 1+(a/4e-4).astype(int)); rng = np.random.default_rng(1); f = np.repeat(np.arange(len(I)), k); u = rng.random((len(f), 2)); w = u.sum(1) > 1; u[w] = 1-u[w]; S = P[f, 0]+(P[f, 1]-P[f, 0])*u[:, :1]+(P[f, 2]-P[f, 0])*u[:, 1:]
    cell = lambda X: np.floor(X/.04).astype(int); have = set(map(tuple, cell(S[out[f]]))); near = lambda q: any((q[0]+x, q[1]+y, q[2]+z) in have for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1)); q = cell(S); hit = np.array([not out[f[i]] and near(q[i]) for i in range(len(f))]); part = np.bincount(f, hit, len(I))/np.bincount(f, minlength=len(I))
    keep = out | (part < .6); flip = ~out & keep; J = I[keep].copy(); fl = flip[keep]; A2 = A[J.ravel()].copy(); fr = np.repeat(fl, 3); A2[fr, 3:6] *= -1; K = np.arange(len(A2)).reshape(-1, 3); K[fl] = K[fl][:, ::-1]; print('   glass', len(I), '->', len(J), 'turned', int(fl.sum())); return weld(A2, K)
def smooth(A, I, lim=.7):
    P, n, a = faces(A, I); I, P, n, a = (x[a > 1e-10] for x in (I, P, n, a)); _, w = np.unique(np.round(A[:, :3]*3000), axis=0, return_inverse=True); w = w.ravel()[I]; order = np.argsort(w.ravel()); fa = np.repeat(np.arange(len(I)), 3)[order]; key = w.ravel()[order]; cut = np.flatnonzero(np.diff(key))+1; N = np.zeros((len(I)*3, 3))
    for g, o in zip(np.split(fa, cut), np.split(order, cut)):
        m = n[g]; N[o] = ((m@m.T > lim)*a[g][None])@m if len(g) < 400 else m
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); B = A[I.ravel()].copy(); B[:, 3:6] = N; return weld(B, np.arange(len(B)).reshape(-1, 3))
def badge(A, I, most=40): # small loose pieces in the middle of the hub
    _, w = np.unique(np.round(A[:, :3]*3000), axis=0, return_inverse=True); w = w.ravel()[I]; p = np.arange(w.max()+1)
    while 1:
        m = p[w].min(1); q = p.copy()
        for k in range(3): np.minimum.at(q, w[:, k], m)
        q = q[q]
        if (q == p).all(): break
        p = q
    L = p[w[:, 0]]; n = np.bincount(L, minlength=len(p)); r = np.zeros(len(p)); np.maximum.at(r, L, np.abs(A[I][:, :, 1:3]).max((1, 2))); out = (n[L] < most) & (r[L] < .06); print('   badge', int(out.sum())); return A, I[~out]
def hub(A, I, r=.045): # a printed badge on the hub cap: the cap takes one plain colour
    t = np.abs(A[I][:, :, 1:3]).max((1, 2)) < r; v = np.unique(I[t]); e = v[np.argmax(np.hypot(A[v, 1], A[v, 2]))]; A = A.copy(); A[v, 6:8] = A[e, 6:8]; print('   hub', int(t.sum())); return A, I
for id in ids:
    J, R = load(id); print(id, [(k, len(I)) for k, A, I in R])
    for r in R:
        if how == 'glass' and r[0] == 'glass': r[1], r[2] = glass(r[1], r[2])
        if how == 'badge' and r[0].startswith('rim'): r[1], r[2] = badge(r[1], r[2])
        if how == 'hub' and r[0].startswith('rim'): r[1], r[2] = hub(r[1], r[2])
        if how == 'smooth': r[1], r[2] = smooth(r[1], r[2])
    save(id, J, R)
