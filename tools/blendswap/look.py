import sys, numpy as np; sys.path.insert(0, sys.argv[1]); from blend import Blend, scene
for p in sys.argv[2:]:
    B = Blend(p); sc = B.all('SC')[0]; print('\n==', p.split('\\')[-1], B.ver, 'lay', bin(sc.lay)); ms = {}
    try: P = scene(B, 1, sc.lay)
    except Exception as e: import traceback; traceback.print_exc(); continue
    for n, W, co, U, T, mn, sl, left in sorted(P, key=lambda q: -len(q[4]))[:int(40)]:
        a, b = W.min(0), W.max(0); print(f'{n[:26]:26} {len(T):7}', np.round(a, 2), np.round(b, 2), [s and s['name'][:14] for s in sl][:5], left or '')
    for q in P:
        for s in q[6]:
            if s: ms[s['name']] = s
    print(len(P), 'parts', sum(len(q[4]) for q in P), 'tris'); [print('  ', s['name'][:20], np.round(s['c'], 2), round(s['ro'], 2), round(s['me'], 2), round(s['al'], 2), s['pic'] or '') for s in list(ms.values())[:30]]
