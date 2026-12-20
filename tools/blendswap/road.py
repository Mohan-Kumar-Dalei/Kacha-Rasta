# The 4x4 and the eighties saloon from BlendSwap, with their own wheels, in the form of tools/lux:
# python -I tools/blendswap/road.py <tools folder> <folder of .blend files> <id> ; then node tools/cars/pack.mjs conv/out public/cars <id>
import sys; A = sys.argv; sys.argv = [A[0], A[1], A[2], '-']; exec(open(A[1]+'/blendswap/cars.py', encoding='utf-8').read().split("if __name__ ==")[0])
CARS = {
 'suv': dict(f='thar', wb=2.45, skip=('Cutter', 'Plane.005', 'Wheel_alloys', 'Mahindra', '4x4', 'Thar', 'm_HAWK'), keep=('Wheel_alloys final',), paint=('Car Paint',), glass=('Glass_Black',), tyre=('Wheel_Tyre',), rim=('Wheel_alloys final', 'Disc Brake'), level=1),
 'brougham': dict(f='cad', wb=3.086, skip=('Ground', 'Tire.005', 'Tire.006', 'Tire.007', 'Tire.008', 'Emblem', 'Duck', 'Plate', 'plate'), keep=(), paint=('Paint',), glass=('Window',), tyre=('Tire',), rim=('Wheel',), level=1, helm='steeringwheel'),
}
def run(id):
    c = CARS[id]; B = Blend(D+'/'+c['f']+'.blend'); o = out(id); o.flat('paint', 192, 192, 64, (255, 255, 255), .3, 0); o.M.paste((255, 76, 0), (192, 192, 256, 256)); o.flat('tread', 128, 64, 64, (255, 255, 255), .92, 0)
    pr = [p for p in scene(B, c['level'], B.all('SC')[0].lay) if p[0].startswith(c['keep'] or ('\0',)) or not (p[0].startswith(c['skip']) or p[0] == 'Plane')]
    pr = [p for p in pr if np.abs(p[1]).max() < 12]; M = np.array([[1., 0, 0], [0, 0, 1], [0, -1, 0]]); pr = [(p[0], p[1]@M.T, *p[2:]) for p in pr]
    W = np.concatenate([p[1] for p in pr if p[0].startswith(c['tyre']) and 'Spare' not in p[0]]); hub = {}
    for s in (1, -1):
        for e in (1, -1):
            mid = (W.min(0)+W.max(0))/2; q = W[((W[:, 0]-mid[0])*s > 0) & ((W[:, 2]-mid[2])*e > 0)]; lo, hi = q.min(0), q.max(0); hub[s, e] = [*((lo+hi)/2), (hi[1]-lo[1]+hi[2]-lo[2])/4, hi[0]-lo[0]]
    k = c['wb']/(hub[1, 1][2]-hub[1, -1][2]); y0 = min(h[1]-h[3] for h in hub.values()); z0 = (hub[1, 1][2]+hub[1, -1][2])/2; x0 = (hub[1, 1][0]+hub[-1, 1][0])/2; mv = np.array([x0, y0, z0]); print(id, 'scale', round(k, 4), {a: np.round((np.array(h[:3])-mv)*k, 3).tolist()+[round(h[3]*k, 3), round(h[4]*k, 3)] for a, h in hub.items()})
    H = (np.array(hub[1, 1][:3])-mv)*k; box = []; helm = None
    for n, W, co, U, T, mn, sl, left in pr:
        P = (W-mv)*k; wh = 'tyre' if n.startswith(c['tyre']) and 'Spare' not in n else 'rim' if n.startswith(c['rim']) else None
        if c.get('helm') and n.startswith(c['helm']): lo, hi = P.min(0), P.max(0); m = (lo+hi)/2; helm = dict(c=m.round(3).tolist(), r=round(float(hi[0]-lo[0])/2, 3), a=round(float(np.arcsin(min(1, (hi[2]-lo[2])/(hi[0]-lo[0])))), 3))
        N = None
        for i in range(max(1, len(sl))):
            t = T[np.minimum(mn, len(sl)-1) == i]
            if not len(t): continue
            s = sl[i]; m = s['name'] if s else ''; q = co[t]; Pc = P[q].reshape(-1, 3); Nc = crease(P, q); I = np.arange(len(Pc)).reshape(-1, 3); col = s['c'] if s else (.04, .04, .042); part = 'body'; key = 'satin'; a = 0
            if wh:
                tc = P[t0 if False else q].mean(1); ok = (tc[:, 0] > 0) & (tc[:, 2] > 0)
                if not ok.any(): continue
                I = I[ok]; Pc = Pc-[H[0], H[1], H[2]]; part = wh; key, col = ('tread', (.028, .028, .03)) if wh == 'tyre' or m.startswith('Tire') else ('metal', (.62, .63, .65))
                if m == 'TireBand': col = (.75, .75, .73)
                if wh == 'rim' and m.startswith('Tire'): part = 'tyre'
            elif m.startswith(c['paint']): part, key, col, a = 'trim', 'paint', (1, 1, 1), 1
            elif m.startswith(c['glass']): part, key, col, a = 'glass', 'glass', (.02, .024, .028), .95 if id == 'suv' else .5
            elif m.startswith(('Glass_Red', 'Brake')): key, col = 'gloss', (.45, .012, .01)
            elif m.startswith(('Glass_Clear', 'Light', 'Headlight')): part, key, col, a = 'glass', 'glass', (.75, .8, .85), .3
            elif m.startswith(('OrangeCover', 'Blink')): key, col = 'gloss', (.8, .25, .01)
            elif m.startswith(('Metal_Chrome', 'Chrome', 'Front', 'Mirror')): key, col = 'chrome', (.72, .73, .75)
            elif m.startswith('Plastic_Silver'): key, col = 'metal', (.45, .46, .48)
            elif m.startswith('Interior'): key, col = 'dull', (.16, .035, .03)
            elif m.startswith('Wood'): key, col = 'gloss', (.12, .045, .02)
            elif m.startswith('Tire'): key, col = 'tread', (.028, .028, .03)
            elif max(col) < .03: col = (.022, .022, .024)
            if not wh: box += [Pc.min(0), Pc.max(0)]
            if part == 'glass' and m.startswith('Glass_Clear') and Pc[:, 2].mean() < -1 and not wh: part, key, col, a = 'body', 'gloss', (.42, .012, .01), 0
            if id == 'brougham' and not wh and part == 'body' and key in ('chrome', 'gloss', 'metal', 'dull'): # the cabin: no mirrors in there, and the front of it makes room for the game's own dash
                if n.startswith(c['helm']): continue
                tc = Pc[I].mean(1); inn = (np.abs(tc[:, 0]) < .74) & (tc[:, 1] < 1.0) & (tc[:, 1] > .4) & (tc[:, 2] > -1.5) & (tc[:, 2] < .85); J = I[inn & ~((tc[:, 2] > .12) & (tc[:, 1] > .62))]; I = I[~inn]
                if len(J): o.add('fill', Pc, Nc, o.uv('dull', np.zeros((len(Pc), 2))), J, [*enc((.13, .03, .026)), 0])
                if not len(I): continue
            if id == 'brougham' and part == 'body': part = 'grill' if n.startswith(('radiator', 'OrangeCover', 'HeadlightCover')) else 'fill' if n.startswith(('instrumentpanel', 'Cube', 'Transmission', 'ignition', 'Circle')) else part # each with its own share of the triangles
            o.add(part, Pc, Nc, o.uv(key, np.zeros((len(Pc), 2))), I, [*enc(col), a])
        if not wh and (np.abs(P).max() > 2.9): print('  far out', n, P.min(0).round(2), P.max(0).round(2))
    lo, hi = np.min(box, 0), np.max(box, 0); f, r = hub[1, 1], hub[1, -1]; tr = lambda e: [round((hub[1, e][0]-hub[-1, e][0])*k, 3), round(hub[1, e][3]*k, 3), round(hub[1, e][4]*k, 3)]
    b = np.concatenate([p for p in o.parts['body'][0]+o.parts['trim'][0]]); low = b[np.abs(b[:, 0]) < .6][:, 1].min()
    info = dict(size=(hi-lo).round(3).tolist(), z=[round(float(lo[2]), 3), round(float(hi[2]), 3)], low=round(float(max(.12, low)), 3), f=tr(1), r=tr(-1), wb=c['wb'], helm=helm, n=sum(len(i) for p in o.parts.values() for i in p[4])); print(info); o.save(info); return o
o = run(A[3])
