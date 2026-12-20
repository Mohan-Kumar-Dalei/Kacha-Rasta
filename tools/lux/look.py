# What is in a downloaded car: python -I tools/lux/look.py <folder> <ids>
import sys,os;sys.path[:0]=[os.path.dirname(os.path.abspath(__file__))+'/../cars',os.path.dirname(os.path.abspath(__file__))]
from lux import *
for id in sys.argv[2:]:
    c=CARS[id];g=G(sys.argv[1]+'/'+c['f']+'.glb');pr,k,hubs=ready(g,c);ms=g.j.get('materials',[]);print('##',id,c['f'],'scale %.4f'%k,[[round(float(v),2) for v in h] for h in hubs])
    by={}
    for n,m,P,N,U,I in pr:by.setdefault(m,[]).append((n,P,I,U))
    for m,L in sorted(by.items(),key=lambda x:-sum(len(l[2]) for l in x[1])):
        s=surf(g,m);P=np.concatenate([l[1] for l in L]);U=np.concatenate([l[3] for l in L]);im=s['im'];d=''
        if im is not None:a=np.asarray(im.convert('RGB').resize((64,64)),float);d='%dpx avg%s sd%d uv%s'%(im.size[0],a.mean((0,1)).round().astype(int).tolist(),a.std((0,1)).max(),np.round([*U.min(0),*U.max(0)],1).tolist())
        print(m,s['n'][:20],[round(x,2) for x in s['c']],'G' if s['g'] else '','m%.1f r%.1f'%(s['me'],s['ro']),sum(len(l[2]) for l in L),'n%d'%len(L),L[0][0][:14],P.min(0).round(1).tolist(),P.max(0).round(1).tolist(),d)
