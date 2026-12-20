# The clothes: run by body.py, which has made the body, its joints and its weights.
N0 = normals(Z, TV); REG = ZW @ np.array([1. if n.startswith(('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')) else 0 for n in BN])  # how much a hand
def pack_(name, groups, extra=None):
    """groups: [(material, points, uv, triangles, weights)]"""
    P_, U_, I_, N_, J_, K_, g_, o, ni = [], [], [], [], [], [], [], 0, 0
    for m, P, U, T, X in groups:
        uq, T2 = np.unique(T, return_inverse=True); T2 = T2.reshape(-1, 3); P, U, X = P[uq], U[uq], X[uq]; key = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel(); Nn = np.zeros((key.max()+1, 3)); f = np.cross(P[T2[:, 1]]-P[T2[:, 0]], P[T2[:, 2]]-P[T2[:, 0]]); [np.add.at(Nn, key[T2[:, k]], f) for k in range(3)]; Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-12)
        j, k = four(X); P_.append(P); U_.append(U); I_.append(T2.ravel()+o); N_.append(np.c_[np.round(Nn[key]*127), np.zeros(len(P))]); J_.append(j); K_.append(k); g_.append([ni, T2.size, m]); o += len(P); ni += T2.size
    c = np.concatenate; assert o < 65536; open(W+name+'.bin', 'wb').write(c(P_).astype('f4').tobytes()+c(U_).astype('f4').tobytes()+c(I_).astype('u2').tobytes()+c(N_).astype('i1').tobytes()+c(J_).astype('u1').tobytes()+c(K_).astype('u1').tobytes())
    ix['who'][name] = dict(n=o, i=ni, g=g_, j={k: [round(float(q), 4) for q in v] for k, v in J.items()}, **(extra or {})); print(name, 'points', o, 'triangles', ni//3, [(x[2], x[1]//3) for x in g_])
def corner(T, uvc): # one point per different corner
    k = np.c_[T.ravel(), np.round(uvc.reshape(-1, 2)*8192).astype(int)]; u, i, v = np.unique(k, axis=0, return_index=True, return_inverse=True); return u[:, 0], uvc.reshape(-1, 2)[i], v.reshape(-1, 3)
def clip(P, T, f, *A):
    """keeps the part where f > 0 and cuts cleanly along f = 0"""
    P, A, f, out, new = list(P), [list(a) for a in A], list(f), [], {}
    def cut(a, b):
        k = (min(a, b), max(a, b))
        if k not in new: a, b = k; t_ = f[a]/(f[a]-f[b]); P.append(P[a]+(P[b]-P[a])*t_); [q.append(q[a]+(q[b]-q[a])*t_) for q in A]; f.append(0.); new[k] = len(P)-1
        return new[k]
    for t3 in T:
        s = [f[i] > 0 for i in t3]; n = sum(s)
        if n == 3: out.append(list(t3))
        elif n:
            while not (s[0] and (not s[2]) if n == 1 else (s[0] and s[1])): t3 = [t3[1], t3[2], t3[0]]; s = [f[i] > 0 for i in t3]
            a, b, c = t3
            if n == 1: out.append([a, cut(a, b), cut(a, c)])
            else: p, q = cut(b, c), cut(a, c); out += [[a, b, p], [a, p, q]]
    return (np.array(P), np.array(out), *[np.array(q) for q in A])
def rim(P, T, *A, inn=None, depth=.008):
    """gives an open edge of cloth its thickness: the edge turns inward"""
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); s = {(a, b) for a, b in e.tolist()}; B_ = np.array([(a, b) for a, b in e.tolist() if (b, a) not in s]); n = normals(P, T); v, i = np.unique(B_, return_inverse=True); i = i.reshape(-1, 2)+len(P); Q = np.concatenate([P, P[v]-n[v]*depth]); a, b = B_.T; c, d = i.T
    return (Q, np.concatenate([T, np.stack([b, a, c], 1), np.stack([b, c, d], 1)]), *[np.concatenate([x, x[v]]) for x in A])
rng = np.random.default_rng(5)
def waves(P, n, f, seed): r = np.random.default_rng(seed); s = 0; [s := s+np.sin((P@(r.normal(size=3)*f*(1+.35*i)))+r.uniform(0, 6.3))/n for i in range(n)]; return s
yh, nk, EC = EYE[:, 1].mean(), J['neck_01'], EYE.mean(0)
# ================ the suit: one closed skin of cloth, mask, gloves and boots ================
SP = smooth(Z, (Z[:, 1] < nk[1]) & (REG < .3), 5, k=.5); SP = SP+normals(SP, TV)*.0045; wrist = J['hand_l'][0]; ank = J['foot_l'][1]
cuff = np.clip(1-np.abs(np.abs(Z[:, 0])-(wrist-.07))/.012, 0, 1)*0+np.where((np.abs(Z[:, 0]) > wrist-.12) & (np.abs(Z[:, 0]) < wrist-.02), .004, 0); SP += N0*cuff[:, None] # gauntlets stand proud
shin = (Z[:, 1] < ank+.262) & (np.abs(Z[:, 0]) < .3); SP += N0*np.where(shin, .004, 0)[:, None]
mc = np.array([0, yh-.035, EC[2]-.095]); keep = ((Z[TV][:, :, 1] < mc[1]-.085).all(1)) & ((Z[TV][:, :, 1] > ank+.045).any(1)); body = TV[keep]
ep = [parts['eye_left'], parts['eye_right']]; HP, HT = Z, TV[(Z[TV][:, :, 1] > nk[1]+.015).all(1) & (np.abs(Z[TV][:, :, 0]) < .1).all(1)]
for p in ep: HT = np.concatenate([HT, p[2][p[4]]+len(HP)]); HP = np.concatenate([HP, G(p[1])+[0, lift, 0]])
NU, NV = 96, 64; dr, F = ball(HP, HT, mc, NU, NV, -1.18, np.pi/2)
for r in range(NV-2, -1, -1): F[r] = np.where(F[r] > 0, F[r], F[r+1])
th = np.linspace(-np.pi, np.pi, NU, endpoint=False); ph = np.linspace(-1.18, np.pi/2, NV)
F1 = blur(F, 1.1, 1.0); side = np.exp(-((np.abs(th)-1.75)/.42)**2)[None]*np.exp(-((ph-.1)/.5)**2)[:, None]; calm = F.copy(); c0 = [np.argmin(abs(th-s*a)) for s in (1, -1) for a in (1.05, 2.45)]
for s in (1, -1): # over the ears the cloth runs straight from the cheek to the back of the head
    a, b = np.argmin(abs(th-s*1.1)), np.argmin(abs(th-s*2.45)); lo, hi = min(a, b), max(a, b); k = np.linspace(0, 1, hi-lo+1)[None]; A_, B_ = F1[:, lo:lo+1], F1[:, hi:hi+1]; calm[:, lo:hi+1] = np.maximum(A_*(1-k)+B_*k, 0)*1.015+.004*np.sin(k*np.pi)
w = np.clip(side*1.6, 0, 1); F2 = F1*(1-w)+np.minimum(blur(calm, 2, 1.5), F1+.02)*w
mouth = np.exp(-(th/.5)**4)[None]*np.exp(-((ph+.42)/.22)**4)[:, None]; F3 = F2*(1-mouth)+blur(F2, 4, 3.4)*mouth; eyes = np.exp(-((np.abs(th)-.31)/.24)**4)[None]*np.exp(-((ph-.33)/.2)**4)[:, None]; F3 = F3*(1-eyes)+(blur(F3, 3, 2.6)+.003)*eyes
F3 = blur(F3, .8, .7); F3[-1] = F3[-1].mean(); MP = mc+(dr*(F3+.0075)[..., None]).reshape(-1, 3); MT = grid(NV, NU)
BO = []
for s in (1, -1): # boots: the toes become one, with a flat sole
    f = J['foot_l']*[s, 1, 1]; c = np.array([s*.094, .052, .062]); sel = TV[(Z[TV][:, :, 1] < ank+.075).all(1) & (Z[TV][:, :, 0]*s > 0).all(1)]; d2, Q = ball(Z, sel, c, 72, 40, -np.pi/2, np.pi/2); hole = Q == 0
    for r in range(1, 40): Q[r] = np.where(Q[r] > 0, Q[r], Q[r-1])
    Q = np.max([np.roll(Q, k, 1) for k in (-2, -1, 0, 1, 2)], 0); Q = blur(Q, 1.5, 1.2); Q[-1] = Q[-1].mean(); Q[0] = Q[0].mean(); q = c+(d2*(Q+.009)[..., None]).reshape(-1, 3); q[:, 1] = np.maximum(q[:, 1], -.014+.006*np.clip((q[:, 2]-.1)/.08, 0, 1)); BO.append((q, grid(40, 72)))
AP2 = np.concatenate([SP, MP]+[b[0] for b in BO]); AT = np.concatenate([body, MT+len(SP)]+[b[1]+len(SP)+len(MP)+i*len(BO[0][0]) for i, b in enumerate(BO)])
head1 = np.zeros((len(MP), NB)); up1 = np.clip((MP[:, 1]-(nk[1]+.04))/.06, 0, 1); head1[:, bi['Head']] = up1; head1[:, bi['neck_01']] = 1-up1
foot1 = [weigh(b[0], src=Z, sw=ZW) for b in BO]; AW2 = np.concatenate([ZW, head1]+foot1); AP2[:, 1] += .014; DY = np.array([0, .014, 0])
dims = dict(ankle=float(ank), wrist=float(wrist), pelvis=float(J['pelvis'][1]), neck=float(nk[1]), head=float(J['Head'][1]), eye=float(yh+.014), ex=float(abs(EYE[0, 0])))
pack_('power', [('suit', AP2, AP2[:, :2].copy(), AT, AW2)], dict(dims=dims))
# ================ every day: T-shirt, jeans, shoes ================
hem, slv = J['pelvis'][1]-.075, J['upperarm_l'][0]+.17; X, Y, Q3 = Z.T; tors = (np.abs(X) < slv+.03) & (Y > hem-.04) & ((Y < nk[1]+.06) | (np.abs(X) > .1))
TP = smooth(Z, tors, 45, k=.55); dn = np.clip((J['spine_03'][1]-Y)/.3, 0, 1); dn = dn*dn*(3-2*dn)*(np.abs(X) < .24); ar = np.clip((np.abs(X)-.22)/.14, 0, 1); n1 = normals(TP, TV); ease = .0105+.017*dn+.011*ar
fold = waves(Z*[1, .55, 1], 5, 34, 3)*(.0035*dn+.003*ar)+.0035*dn*np.sin(Y*58+np.abs(X)*26+3*np.sin(X*9))*np.clip((J['spine_02'][1]+.02-Y)/.12, 0, 1); TP = TP+n1*(ease+fold)[:, None]
d = ((TP-Z)*N0).sum(1); TP += N0*np.maximum(0, .008-d)[:, None]*tors[:, None]
T_ = TV[tors[TV].all(1)]; used, T_ = np.unique(T_, return_inverse=True); T_ = T_.reshape(-1, 3); P_, X_ = TP[used], ZW[used]
neck = lambda P: np.sqrt((P[:, 0]/.083)**2+((P[:, 2]-nk[2]-.012)/.088)**2)-1+10*(P[:, 1] < nk[1]-.12)
for f in (lambda P: P[:, 1]-hem-.012*np.cos(np.arctan2(P[:, 0], P[:, 2])*2), lambda P: slv-np.abs(P[:, 0])+10*(P[:, 1] < 1.3), neck): P_, T_, X_ = clip(P_, T_, f(P_), X_)
P_, T_, X_ = rim(P_, T_, X_); fn = np.cross(P_[T_[:, 1]]-P_[T_[:, 0]], P_[T_[:, 2]]-P_[T_[:, 0]]); back = fn[:, 2] < 0; C3_ = P_[T_]; uv = np.stack([(C3_[..., 0]+.5)*.5+np.where(back, .5, 0)[:, None], (C3_[..., 1]-.82)/.8], -1); c_, u_, t_ = corner(T_, np.clip(uv, .002, .998)); shirt = ('shirt', P_[c_]+DY, u_, t_, X_[c_])
# trousers and shoes of one of the dressed people, brought to these legs
w12 = ix['who']['male_adult_12']; raw = open(W+'male_adult_12.bin', 'rb').read(); n, ni = w12['n'], w12['i']; o = 0
def take(ty, k, c):
    global o; a = np.frombuffer(raw, ty, k*c, o).reshape(k, c); o += a.nbytes; return a
p12, u12, i12, _, j12, k12 = take('f4', n, 3).astype(float), take('f4', n, 2).astype(float), take('u2', ni, 1)[:, 0].astype(int), take('i1', n, 4), take('u1', n, 4).astype(int), take('u1', n, 4)/255.
X12 = np.zeros((n, NB)); np.add.at(X12, (np.arange(n)[:, None], j12), k12); g0 = w12['g'][0]; t12 = i12[g0[0]:g0[0]+g0[1]].reshape(-1, 3); J12 = {k: np.array(v) for k, v in w12['j'].items()}; arms = X12@np.array([1. if k.startswith(('upperarm', 'lowerarm', 'hand', 'clavicle', 'thumb', 'index', 'middle', 'ring', 'pinky')) else 0 for k in BN])
q12 = warp(p12, X12, J12, J); lg = (arms[t12] < .2).all(1) & (q12[t12][:, :, 1] < J['pelvis'][1]+.10).all(1); uc = u12[t12].mean(1); uy = 1-uc[:, 1]; lg &= (q12[t12][:, :, 1].mean(1) < .16) | ((uy < .43) & ((uc[:, 0] < .29) | (uc[:, 0] > .72))); t12 = t12[lg]; # the trousers and shoes, without the jacket
un = np.unique(t12); q12[:, 1] -= q12[un, 1].min(); bel = (Z[:, 1] < J['pelvis'][1]+.1) & (Z[:, 1] > .1) & (REG < .1)
hp = un[q12[un, 1] > .2]; qn = normals(q12, t12); q_, _ = near(q12[hp], Z[bel], 3); zi = np.where(bel)[0][q_[:, 0]]; gap = ((q12[hp]-Z[zi])*N0[zi]).sum(1); print('trousers moved out by at most', np.maximum(0, .006-gap).max().round(3)); q12[hp] += N0[zi]*np.maximum(0, .006-gap)[:, None]
gap = ((q12[hp]-Z[zi])*N0[zi]).sum(1); und = np.clip((q12[hp, 1]-hem+.0)/.05, 0, 1); q12[hp] -= N0[zi]*((gap+.022)*und)[:, None] # flat under the shirt
jeans = ('body', q12, u12, t12, X12)
# bare skin: the head, the neck and the arms, and nothing else
inS = lambda P: ((neck(P) < .1) | (P[:, 1] > nk[1]+.055)) & (np.abs(P[:, 0]) < .115) & (P[:, 1] > nk[1]-.09) | (np.abs(P[:, 0]) > slv-.035); st = inS(Z)[TV].all(1); tri, tu = TV[st], UV[TR[st]]
S = 1024; C = Image.open(D+'/zepam_color.jpg').convert('RGB').resize((S, S), Image.LANCZOS); mask = Image.new('L', (S, S)); d_ = ImageDraw.Draw(mask); [d_.polygon([(a*S, (1-c)*S) for a, c in t3], fill=255) for t3 in tu]; mask = mask.filter(ImageFilter.MaxFilter(7)); c = np.asarray(C).astype(float).copy(); ma = np.asarray(mask) > 0; tone = c[ma].mean(0)
Gm = np.asarray(Image.open(D+'/zepam_bump.jpg').convert('L').resize((S, S), Image.LANCZOS)).astype(float)/255; gx, gy = np.gradient(Gm, axis=1)*5, np.gradient(Gm, axis=0)*5; nm = np.stack([-gx, gy, np.ones_like(Gm)], 2); nm /= np.linalg.norm(nm, axis=2, keepdims=True); nm[~ma] = [0, 0, 1]; c[~ma] = tone; g_ = c.mean(2, keepdims=True); c = np.clip((g_+(c-g_)*.82)*1.06, 0, 255)
ex, ey = [(x, y) for y in range(0, S-96, 16) for x in range(0, S-96, 16) if not ma[y:y+96, x:x+96].any()][0]; c[ey:ey+96, ex:ex+96] = np.asarray(Image.open(D+'/eye.jpg').convert('RGB').resize((96, 96), Image.LANCZOS))
c_, u_, t_ = corner(tri, tu); sk_ = [Z[c_], u_, t_, ZW[c_]]
for p in ep:
    ev, eco, eu, eT, em = G(p[1])+[0, lift, 0], p[2], p[3], p[4], p[5]; eT = eT[em == em.min()]; q = np.clip(eu[eT], .01, .99); q = np.stack([(ex+q[..., 0]*96)/S, 1-(ey+(1-q[..., 1])*96)/S], -1); a_, b_, t2 = corner(eco[eT], q); x_ = np.zeros((len(a_), NB)); x_[:, bi['Head']] = 1; sk_[2] = np.concatenate([sk_[2], t2+len(sk_[0])]); sk_[0] = np.concatenate([sk_[0], ev[a_]]); sk_[1] = np.concatenate([sk_[1], b_]); sk_[3] = np.concatenate([sk_[3], x_])
nl = parts['zepam_nails']; nv = G(nl[1])+[0, lift, 0]; nT = nl[2][nl[4]]; nT = nT[(nv[nT][:, :, 1] > 1).all(1)]; un_, nT = np.unique(nT, return_inverse=True); nT = nT.reshape(-1, 3); sk_[2] = np.concatenate([sk_[2], nT+len(sk_[0])]); sk_[1] = np.concatenate([sk_[1], np.repeat([[(ex-6)/S, 1-(ey+8)/S]], len(un_), 0)]); sk_[3] = np.concatenate([sk_[3], weigh(nv[un_], src=Z, sw=ZW)]); sk_[0] = np.concatenate([sk_[0], nv[un_]])
pack_('zepam', [jeans, ('head', sk_[0]+DY, sk_[1], sk_[2], sk_[3]), shirt])
Image.fromarray(c.astype(np.uint8)).save(W+'zepam_head.jpg', quality=88); Image.fromarray(((nm*.5+.5)*255).astype(np.uint8)).save(W+'zepam_head_n.jpg', quality=84); import shutil; [shutil.copy(W+'male_adult_12_body'+e, W+'zepam_body'+e) for e in ('.jpg', '_n.jpg')]
# the cloth of the shirt: washed navy cotton with a line of mountains across the chest
y, x = np.mgrid[:S, :S]/S; rs = np.random.default_rng(2); big = np.asarray(Image.fromarray((rs.random((24, 24))*255).astype(np.uint8)).resize((S, S), Image.BICUBIC)).astype(float)/255; fine = rs.random((S, S)); im = np.array([30, 44, 66])[None, None]*(0.9+.16*big[..., None]+.12*(fine[..., None]-.5)); wx, wy = (x*2-.5), (1-y)*.8+.82; by = nk[1]-.19
for k, (a0, col, f) in enumerate(((.045, (222, 160, 54), 31), (.028, (226, 222, 208), 47))):
    ridge = by-.05*k+a0*np.abs(((wx*f/6.28+.25*k) % 1)-.5)*2*(1-np.abs(wx)/.16)+.004*np.sin(wx*160); on = (x < .5) & (np.abs(wx) < .125-.02*k) & (np.abs(wy-ridge) < .0042); im[on] = np.array(col)*(.9+.15*fine[on][:, None])
Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(W+'zepam_shirt.jpg', quality=86); H = np.asarray(Image.fromarray((rs.random((170, 170))*255).astype(np.uint8)).resize((S, S), Image.BICUBIC)).astype(float)/255*1.2+big*14+.25*np.sin(x*S*1.57)*np.sin(y*S*1.57); gx, gy = np.gradient(H, axis=1), np.gradient(H, axis=0); nm = np.stack([-gx, gy, np.full_like(H, 1.)], 2); nm /= np.linalg.norm(nm, axis=2, keepdims=True); Image.fromarray(((nm*.5+.5)*255).astype(np.uint8)).save(W+'zepam_shirt_n.jpg', quality=84)
json.dump(ix, open(W+'index.json', 'w'), separators=(',', ':'))
