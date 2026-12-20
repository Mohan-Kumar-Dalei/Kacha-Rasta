# Turns the downloaded models into what the game loads: wheels, badges and plates
# off, one picture set per vehicle, metres, +z ahead, +x to the driver's left.
from glb import G,pieces
import numpy as np,json,sys,os
from PIL import Image,ImageFilter
os.makedirs('conv/out',exist_ok=True)
class Out:
    def __init__(s,id,S=2048):s.id=id;s.S=S;s.C=Image.new('RGB',(S,S),(128,128,128));s.N=Image.new('RGB',(S,S),(128,128,255));s.M=Image.new('RGB',(S,S),(0,150,0));s.parts={};s.tile={}
    def put(s,key,x,y,w,col,nor=None,mr=None,rough=1,metal=1,edit=None):
        k=8
        def pad(im):
            im=im.convert('RGB').resize((w-2*k,w-2*k),Image.LANCZOS);o=Image.new('RGB',(w,w));o.paste(im.resize((w,w)),(0,0));o.paste(im,(k,k));a=np.array(o);a[:k]=a[k];a[-k:]=a[-k-1];a[:,:k]=a[:,k:k+1];a[:,-k:]=a[:,-k-1:-k];return Image.fromarray(a)
        if edit:col=edit(np.array(col.convert('RGB')).copy());col=Image.fromarray(col)
        s.C.paste(pad(col),(x,y));
        if nor:s.N.paste(pad(nor),(x,y))
        if mr:
            m=np.array(mr.convert('RGB')).astype(float);m[...,0]=0;m[...,1]*=rough;m[...,2]*=metal;s.M.paste(pad(Image.fromarray(m.clip(0,255).astype(np.uint8))),(x,y))
        else:s.M.paste((0,int(255*rough),int(255*metal)),(x,y,x+w,y+w))
        s.tile[key]=((x+k)/s.S,(y+k)/s.S,(w-2*k)/s.S)
    def flat(s,key,x,y,w,c,rough=.6,metal=0):s.C.paste(tuple(c),(x,y,x+w,y+w));s.M.paste((0,int(255*rough),int(255*metal)),(x,y,x+w,y+w));s.tile[key]=((x+w/2)/s.S,(y+w/2)/s.S,0)
    def uv(s,key,U):a,b,w=s.tile[key];return np.array([a,b])+U*w
    # rgba: tint and (for solid parts) how much of it is body paint, (for glass) opacity
    def add(s,part,P,N,U,I,rgba):
        if not len(I):return
        rgba=np.broadcast_to(np.asarray(rgba,float),(len(P),4));u=np.unique(I);m=np.full(len(P),-1);m[u]=np.arange(len(u));q=s.parts.setdefault(part,[[],[],[],[],[],0]);q[0].append(P[u]);q[1].append(N[u]);q[2].append(U[u]);q[3].append(rgba[u]);q[4].append(m[I]+q[5]);q[5]+=len(u)
    def save(s,info,q=86):
        d='conv/out/'+s.id;s.C.save(d+'_c.webp',quality=q,method=6);s.N.save(d+'_n.webp',quality=88,method=6);s.M.save(d+'_m.webp',quality=80,method=6);J={'info':info,'parts':[]};f=open(d+'.raw','wb')
        for k,(P,N,U,C,I,n) in s.parts.items():
            P,N,U,C,I=map(np.concatenate,(P,N,U,C,I));A=np.concatenate([P,N,U,C],1).astype(np.float32);R=np.concatenate([np.round(P*2000),np.round(N*60),np.round(U*8192),np.round(C*64)],1);_,ix,inv=np.unique(R,axis=0,return_index=True,return_inverse=True);I=inv.ravel()[I];I=I[(I[:,0]!=I[:,1])&(I[:,1]!=I[:,2])&(I[:,0]!=I[:,2])];f.write(A[ix].tobytes());f.write(I.astype(np.uint32).tobytes());J['parts'].append([k,len(ix),len(I)]);print(s.id,k,'verts',len(ix),'tris',len(I),'box',P.min(0).round(2),P.max(0).round(2))
        f.close();json.dump(J,open(d+'.json','w'))
def normals(P,I,it=0):
    _,w=np.unique(np.round(P,4),axis=0,return_inverse=True);w=w.ravel();n=w.max()+1;F=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]);A=np.zeros((n,3))
    for k in range(3):np.add.at(A,w[I[:,k]],F)
    E=np.concatenate([w[I[:,[0,1]]],w[I[:,[1,2]]],w[I[:,[2,0]]]])
    A/=np.maximum(np.linalg.norm(A,axis=1,keepdims=True),1e-9)
    for _ in range(it):
        B=A*1.0;np.add.at(B,E[:,0],A[E[:,1]]);np.add.at(B,E[:,1],A[E[:,0]]);A=B/np.maximum(np.linalg.norm(B,axis=1,keepdims=True),1e-9)
    return A[w]
def inpoly(p,poly):
    x,y=p.T;r=np.zeros(len(p),bool);n=len(poly)
    for i in range(n):
        a,b=poly[i],poly[i-1];c=((a[1]>y)!=(b[1]>y))&(x<(b[0]-a[0])*(y-a[1])/((b[1]-a[1]) or 1e-9)+a[0]);r^=c
    return r
def edgedist(p,poly):
    d=np.full(len(p),9.);n=len(poly)
    for i in range(n):
        a,b=np.array(poly[i]),np.array(poly[i-1]);t=((p-a)@(b-a)/((b-a)@(b-a))).clip(0,1);d=np.minimum(d,np.linalg.norm(p-a-t[:,None]*(b-a),axis=1))
    return d
def box(o,part,c,h,tile,rgba,top=None): # dark filler shapes; top: (hx,hz,dz) of a tapered top
    tx,tz,dz=top or (h[0],h[2],0);V=[]
    for y,(hx,hz,d) in((-h[1],(h[0],h[2],0)),(h[1],(tx,tz,dz))):
        for sx,sz in((-1,-1),(1,-1),(1,1),(-1,1)):V.append((c[0]+sx*hx,c[1]+y,c[2]+d+sz*hz))
    V=np.array(V,float);Q=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)];P=[];N=[];I=[]
    for q in Q:
        p=V[list(q)];n=np.cross(p[1]-p[0],p[2]-p[0]);n/=np.linalg.norm(n);k=len(P);P+=list(p);N+=[n]*4;I+=[(k,k+1,k+2),(k,k+2,k+3)]
    P,N,I=map(np.array,(P,N,I));
    if ((P.mean(0)-P[I[:,0]])*N[I[:,0]]).sum()>0:N=-N;I=I[:,::-1]
    o.add(part,P,N,o.uv(tile,np.zeros((len(P),2))),I,rgba)
smooth=lambda a,b,x:(lambda t:t*t*(3-2*t))(((x-a)/(b-a)).clip(0,1))

def hatch():
    o=Out('hatch');g=G('raw/hatch.glb');o.put(0,0,0,1024,g.img(0),g.img(2),g.img(1));o.put(2,1024,0,1024,g.img(3),g.img(5),g.img(4),metal=0);k=.0262
    for nm,m,P,N,U,I in g.prims():
        if nm.startswith('wheel'):continue
        P=np.stack([P[:,2],P[:,1]+57,-P[:,0]],1)*k+[0,.045,0];N=np.stack([N[:,2],N[:,1],-N[:,0]],1) # a turn about y keeps the winding
        if m==1:o.add('glass',P,N,np.zeros((len(P),2)),I,[.04,.06,.055,.45 if 'head' not in nm else .12])
        else:o.add('body',P,N,o.uv(m,U),I,[1,1,1,1 if m==0 else 0])
    o.save({})
def car():
    o=Out('car');g=G('raw/car.glb')
    def clean(a):
        for x0,y0,x1,y1 in((440,330,735,372),(828,380,892,708),(540,1000,850,1024)):a[y0:y1,x0:x1]=[214,214,212]
        return a
    def flaps(a):
        for x0,y0,x1,y1 in((405,138,505,175),(30,280,136,312)):a[y0:y1,x0:x1]=a[y1+2:y1+3,x0:x1]
        return a
    def im(m,k='c'):
        p=g.j['materials'][m]['pbrMetallicRoughness'].get('baseColorTexture' if k=='c' else 'metallicRoughnessTexture');return g.img(p['index'])
    nm=lambda m:g.img(g.j['materials'][m]['normalTexture']['index'])
    o.put(1,0,0,1024,im(1),rough=.35,metal=0,edit=clean);o.put(4,1024,0,1024,im(4),nm(4),im(4,'m'),edit=flaps);o.put(6,0,1024,512,im(6),None,im(6,'m'));o.put(9,512,1024,512,im(9),nm(9),rough=.25,metal=0);o.put(16,1024,1024,512,im(16),nm(16),rough=.22,metal=0);o.flat(0,1600,1100,64,(12,12,13),.8);o.flat(7,1700,1100,64,(14,14,15),.9)
    A9=np.array(im(9).convert('RGB').resize((256,256))).astype(float)/255
    for n,m,P,N,U,I in g.prims():
        if m in(3,5,8,10,11,12,13,14,15,17,18,19) or n.startswith('rim') or 'Heating' in n:continue
        P=P+[0,.06,0]
        if m==2:o.add('glass',P,N,U*0,I,[.02,.025,.03,.62]);continue
        if m==9: # clear lenses are glass, the amber ones stay solid
            c=A9[(U[:,1]%1*255).astype(int).clip(0,255),(U[:,0]%1*255).astype(int).clip(0,255)];sat=(c.max(1)-c.min(1))[I].mean(1)>.25;o.add('body',P,N,o.uv(9,U),I[sat],[1,1,1,0]);o.add('glass',P,N,U*0,I[~sat],[.75,.8,.82,.16]);continue
        o.add('body',P,N,o.uv(m,U),I,[1,1,1,1 if m==1 else 0])
    o.save({})
def truck():
    o=Out('truck');g=G('raw/truck.glb')
    def star(a):
        h=1024/246;x0,y0,x1,y1=[int(v*h) for v in(20,204,47,232)];a[y0:y1,x0:x1]=a[y0-14:y0-13,x0:x1];return a
    o.put(0,0,0,1024,g.img(0),edit=star,rough=.62,metal=0);o.put(1,1024,0,1024,g.img(1),rough=.66,metal=0);o.put(2,0,1024,1024,g.img(2),rough=.62,metal=0)
    for n,m,P,N,U,I in g.prims():
        if m==3:continue
        if m==4: # only what is not a wheel: there is nothing to keep except the spare, which the game draws itself
            continue
        P=P/100+[0,0,-.5325];o.add('body',P,N,o.uv(m,U),I,[1,1,1,1])
    o.save({})
def bus():
    o=Out('bus');g=G('raw/bus.glb')
    for i,(x,y) in{0:(0,0),2:(1024,0),3:(0,1024)}.items():
        m=g.j['materials'][i];p=m['pbrMetallicRoughness']
        def ed(a,i=i):
            if i==2:a[int(90/246*1024):int(128/246*1024),int(113/246*1024):int(147/246*1024)]=[200,200,196];a[330:378,484:598]=a[326:327,540:541];a[420:458,372:474]=a[462:463,380:381]
            return a
        o.put(i,x,y,1024,g.img(p['baseColorTexture']['index']),g.img(m['normalTexture']['index']),g.img(p['metallicRoughnessTexture']['index']),edit=ed)
    for n,m,P,N,U,I in g.prims():
        if m==1:continue
        P=P/100+[0,.05,-.4135]
        t=P[I];c=t.mean(1);I=I[~((c[:,2]>4.16)&(abs(c[:,0])<.12)&(c[:,1]>1.15)&(c[:,1]<1.38)&((t.max(1)-t.min(1)).max(1)<.23))]
        if m==4:o.add('glass',P,N,U*0,I,[.10,.13,.14,.3]);continue
        o.add('body' if m!=2 else 'trim',P,N,o.uv(m,U),I,[1,1,1,0 if m==2 else 1])
    o.save({})
BADGES={1342,1343,1344,1345,1346,1347,1348,1349,1350,1351,1352,1353,1357,1358,1359,1360,1361,1362,1364,1369,1370,1371,1374,1382,1383,1384,1385,1387,1388,1390,1391,1392,1393,1394,1627,1628,1629,1366,1367,1368,1372,1373,1395,1396,1397,1398,1438,1439,1440,1441,1451,1602,1603,1604,1624,1625,1626}|{j+d for j in range(1516,1540,4) for d in(2,3)}
def bike():
    o=Out('bike',64);g=G('raw/bike.glb');k=.0667;o.flat('a',0,0,64,(255,255,255),.5,0);F=np.array([5.29,5.0]);R=np.array([27.47,5.0]);mat=g.j['materials'];n=0
    for i,(nm,m,P,N,U,I) in enumerate(g.prims()):
        c3=P.mean(0);wh=False
        for c in(F,R):
            if np.hypot(P[:,0]-c[0],P[:,1]-c[1]).max()<5.7 and abs(P[:,2]+6.34).max()<1.25:wh=True
        if wh or i in BADGES:continue
        p=mat[m].get('pbrMetallicRoughness',{});c=np.array(p.get('baseColorFactor',[1,1,1,1])[:3]);met=p.get('metallicFactor',1)
        a=np.linalg.norm(np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]),axis=1).sum()/2
        paint=1 if a>7 and c.max()<.04 and c3[1]>8.6 else 0
        Q=np.stack([P[:,2]+6.34,P[:,1],-(P[:,0]-16.38)],1)*k;M=np.stack([N[:,2],N[:,1],-N[:,0]],1) if N is not None else normals(Q,I)
        # ahead of the steering axis: turns with the bars
        axis=(P[:,0]-9.2)+(P[:,1]-17.2)*-.47 # axis line through the steering head, leaning back
        col=np.where(c.max()<.04,np.maximum(c,.025),c)
        s=c3[0]-(9.6-(17.6-c3[1])*.36);fork=(s<.15 and c3[0]<12.6) or (c3[1]>16.6 and c3[0]<13)
        o.add('fork' if fork else 'body',Q,M,o.uv('a',U*0),I,[*(col**(1/2.2)),paint]);n+=len(I)
    o.save({})
def suv():
    import suv as M;M.suv(Out,G,normals)
for f in sys.argv[1:] or ['hatch','car','truck','bus','bike','suv']:globals()[f]()
