# BlendSwap vehicles -> the same packed form as tools/cars/convert.py makes.
# python -I tools/blendswap/cars.py <tools folder> <downloads> ; then node tools/cars/pack.mjs conv/out public/cars <ids>
import sys, os; sys.path[:0] = [sys.argv[1]+'/blendswap', sys.argv[1]+'/cars']
src = open(sys.argv[1]+'/cars/convert.py').read(); exec(src[:src.index('smooth=lambda')])
from blend import Blend, scene; D = sys.argv[2]; from glb import G; from PIL import Image
enc = lambda c: np.clip(np.array(c, float), 0, 1)**(1/2.2)
def crease(W, t, k=.76):
    _, w = np.unique(np.round(W, 3), axis=0, return_inverse=True); w = w.ravel()[t]; f = np.cross(W[t[:, 1]]-W[t[:, 0]], W[t[:, 2]]-W[t[:, 0]]); A = np.zeros((w.max()+1, 3))
    for q in range(3): np.add.at(A, w[:, q], f)
    A /= np.maximum(np.linalg.norm(A, axis=1, keepdims=True), 1e-12); f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12); N = A[w]; hard = (N*f[:, None]).sum(2) < k; N[hard] = np.repeat(f[:, None], 3, 1)[hard]; return N.reshape(-1, 3)
TILE = {'dull': (0, .85, 0), 'satin': (1, .45, 0), 'gloss': (2, .12, 0), 'metal': (3, .3, .9), 'chrome': (4, .1, 1), 'glass': (5, .05, 0)}
def out(id, S=256):
    o = Out(id, S)
    for k, (i, r, m) in TILE.items(): o.flat(k, (i % 4)*64, (i//4)*64, 64, (255, 255, 255), r, m)
    return o
def build(id, path, M, skip, mat, level=1, keep=None):
    B = Blend(D+'/'+path); o = out(id); box = []
    for n, W, co, U, T, mn, sl, _ in scene(B, level):
        if any(n.startswith(s) for s in skip) or (keep and not keep(n, W)): continue
        P = W@M[0].T*M[1]+M[2]; box.append(P.min(0)); box.append(P.max(0))
        for k, s in enumerate(sl):
            t = T[mn == k] if k < len(sl)-1 else T[mn >= k]
            if not len(t): continue
            r = mat(n, s['name'] if s else 'NONE', s)
            if r is None: continue
            part, tile, c, a = r; q = co[t]; Pc = P[q].reshape(-1, 3); I = np.arange(len(Pc)).reshape(-1, 3); ok = np.linalg.norm(np.cross(Pc[1::3]-Pc[::3], Pc[2::3]-Pc[::3]), axis=1) > 1e-9; I = I[ok]
            if len(I): o.add(part, Pc, crease(P, q), o.uv(tile, np.zeros((len(Pc), 2))), I, [*enc(c), a])
    print(id, np.min(box, 0).round(2), np.max(box, 0).round(2)); o.save({}); return o
# axes of the game (left, up, ahead) in the model's own
FX = lambda s: np.array([[0, -s, 0], [0, 0, 1], [s, 0, 0]], float); FY = lambda s: np.array([[-s, 0, 0], [0, 0, 1], [0, s, 0]], float)
def generic(paint, glass=(), drop=(), dark=.93):
    def f(n, m, s):
        if any(m.startswith(d) for d in drop): return None
        if any(m.startswith(d) for d in paint): return 'body', 'satin', (1, 1, 1), 1
        if s is None: return 'body', 'satin', (.05, .05, .055), 0
        c = s['c']; lum = max(c)
        if any(m.startswith(g) for g in glass): return 'glass', 'glass', (.02, .025, .03), dark
        return 'body', 'chrome' if s['me'] > .7 and lum > .3 else 'metal' if s['me'] > .7 else 'gloss' if s['ro'] < .12 and lum > .1 else 'satin', c, 0
    return f
if __name__ == '__main__':
    only = sys.argv[3:]
    if not only or 'hyper' in only:
        k = .742; th = 0; B = Blend(D+'/divo/BugattiDivo.blend'); ob = [p for p in scene(B, 0) if p[0] == 'tire'][0][1]; fr, re = ob[ob[:, 0] < 0], ob[ob[:, 0] > 0]; a, b = (fr.min(0)+fr.max(0))/2, (re.min(0)+re.max(0))/2; d = (a-b)[:2]; d /= np.linalg.norm(d); R = np.array([[-d[1], d[0], 0], [0, 0, 1], [d[0], d[1], 0]]); mid = (a+b)/2; mid[2] = ob[:, 2].min(); print('wheelbase', np.linalg.norm(a-b)*k, 'r', (ob[:, 2].max()-ob[:, 2].min())/2*k)
        hw = np.abs(((ob-mid)@R.T)[:, 0]).max()*k; print('half track out', hw)
        build('hyper', 'divo/BugattiDivo.blend', (R, k, -R@mid*k), ('tire', 'Spokes', 'barrel', 'Bolt', 'CentreCap', 'brakes', 'Centre disc', 'Floor', 'Light', 'HexFloor', 'Mirror_plane', 'W16EngineBolt', 'Plate', 'FrontLogo', 'Circle.002', 'Cube.', 'Curve', 'Plane', 'Text'), generic(('BMD_CarPaint',), ('glass', 'default', 'headLight'), ('logo', 'blue', 'Emit', 'Floor', 'hologram')), 1, lambda n, W: W[:, 1].mean() < 1.6 and np.abs(W).max() < 6)
    if not only or 'regent' in only:
        k = 1.27; paint = ('Material.006', 'Material.003', 'Material.004', 'Material.005', 'Material.007', 'Material.008', 'Material.002', 'Material.010', 'Material.042', 'Material.023', 'Material.024'); gl = tuple('Material.0%d' % i for i in (11, 12, 13, 14, 15))
        g = generic(paint, gl, ('Material.009', 'Material.045', 'Material.053')); build('regent', 'gwagen/g class.blend', (FY(-1), k, np.array([0, .03*k, -.35*k])), ('tyre', 'mag', 'brake', 'Circle.006', 'Circle.019', 'Circle.004', 'Cylinder.004', 'Cylinder.005', 'Plane.006', 'Cube.021', 'Cube.014', 'Cube.006'), g, 1, lambda n, W: n != 'Circle')
    if not only or 'rancher' in only:
        k = .3; build('rancher', 'pickup/truck rim tire1.blend', (FX(-1), k, np.array([0, 1.39*k, -.05*k])), ('TREAD', 'rim finish', 'CHEVY', 'Plane.002', 'SHADOW'), generic(('Material',) if 0 else ('Material\0',), ('black plastic.000',), ('Material.003', 'Material.004', 'Material.006')) if 0 else (lambda g: lambda n, m, s: ('body', 'satin', (1, 1, 1), 1) if m == 'Material' else ('glass', 'glass', (.02, .025, .03), .93) if 'WIND' in n else None if n == 'Plane' else g(n, m, s))(generic((), (), ('Material.003', 'Material.004', 'Material.006'))), 1)
    if not only or 'metro' in only:
        k = 1.26; build('metro', 'bus/hjmediastudios_-_city_bus.blend', (FY(1), k, np.array([0, 1.18*k, -.327*k])), ('Circle.000', 'Circle.003', 'Cylinder', 'Circle.002', 'Circle.006'), (lambda g: lambda n, m, s: ('body', 'satin', (1, 1, 1), 1) if m in ('Bus Main', 'Banner', 'White Grille') else ('body', 'satin', (.45, .42, .12), 0) if m == 'Front Sign' else ('body', 'satin', (.35, .33, .3), 0) if m == 'Engine' else g(n, m, s))(generic((), ('Glass', 'Window Glass', 'Printed Glass', 'Sign Glass'), ('Light', 'Plate', 'Filament', 'Lamp Glass'), .82)), 0, lambda n, W: np.abs(W).max() < 5.4)
    if not only or 'hauler' in only:
        B = Blend(D+'/lorry/DAF XF 105_BlendSwap.blend'); im = [i for i in B.all('IM') if 'DAF' in i.id.name][0]; p = B.at(im.packedfile); r = B.by[p.data]; open('conv/daf.dds', 'wb').write(B.b[r[1]:r[1]+p.size]); T0 = Image.open('conv/daf.dds').convert('RGB'); from PIL import ImageDraw; dr = ImageDraw.Draw(T0); [dr.rectangle(r, fill=c) for r, c in (((38, 643, 97, 658), (28, 30, 33)), ((255, 643, 302, 658), (28, 30, 33)), ((4, 355, 30, 422), (12, 12, 14)), ((566, 694, 596, 709), (226, 227, 230)), ((972, 610, 1003, 624), (176, 175, 172)))]; print('daf', T0.size); T0.resize((1024, 1024)).save('conv/daf.png'); o = Out('hauler', 1024); o.C.paste(T0.resize((1024, 1024), Image.LANCZOS), (0, 0)); o.M.paste((0, 120, 20), (0, 0, 1024, 1024)); M = FY(1); mv = np.array([0, 0, -.22])
        for n, W, co, U, T, mn, sl, _ in scene(B, 0):
            if n not in ('Fahrerhaus', 'Fahrgestell', 'Cube.001', 'Fenster', 'Spiegel'): continue
            P = W@M.T+mv; t = T[mn == 0] if n != 'Fenster' else T; Pc = P[co[t]].reshape(-1, 3); u = U[t.ravel()]; u = np.stack([u[:, 0], 1-u[:, 1]], 1); g = n == 'Fenster'; o.add('glass' if g else 'body', Pc, crease(P, co[t], .6), u, np.arange(len(Pc)).reshape(-1, 3), [.2, .22, .25, .9] if g else [1, 1, 1, 1]); print(n, Pc.min(0).round(2), Pc.max(0).round(2))
        o.save({})
    if not only or 'nomad' in only:
        g = G(D+'/suv/a.glb'); k = .66; o = Out('nomad', 2048); im = lambda t: g.img(t); o.put('paint', 0, 0, 1024, im(10), im(9), im(11)); o.put('prim', 1024, 0, 1024, im(7), im(6), im(8)); o.put('in', 0, 1024, 1024, im(1), im(0), im(2)); o.put('wheel', 1024, 1024, 640, im(21), im(20), im(22)); o.flat('glass', 1700, 1100, 64, (255, 255, 255), .05, 0); o.flat('lamp', 1800, 1100, 64, (235, 235, 240), .1, .3); mv = np.array([0, 0, -.035*k]); C = {3: ('body', 'paint', [1, 1, 1, 1]), 2: ('body', 'prim', [1, 1, 1, 0]), 0: ('body', 'in', [1, 1, 1, 0]), 1: ('body', 'in', [.1, .1, .1, 0]), 6: ('body', 'wheel', [1, 1, 1, 0]), 4: ('glass', 'glass', [.25, .28, .3, .42])}
        for n, m, P, N, U, I in g.prims():
            if n.startswith(('wheel_F', 'wheel_R', 'brake')) or m == 5 or np.ptp(P, 0).max() < .01: continue
            p, t, c = C[m]; V = U % 1.0001; o.add(p, P*k+mv, N, o.uv(t, V) if t != 'glass' else o.uv(t, V*0), I, c)
        o.save({})
