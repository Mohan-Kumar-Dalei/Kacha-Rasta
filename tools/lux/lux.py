# The road cars: GLB files -> the packed form that tools/cars/pack.mjs reads.
# python -I tools/lux/lux.py <folder with the .glb files> [ids]   (run from the work folder that holds conv/)
import sys,os;H=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[H+'/../cars']
import numpy as np
from glb import G,pieces
# f: file, d: which way its nose points, wb and len: real wheelbase and length in metres, no: materials left out (floors, badges, plates),
# pa: body paint, gl: windows, cal: brake callipers (they do not turn with the wheel), T: [material, tile size, colour of the paint on it],
# mat: own look of a material (colour, roughness, metal), see: how dark the windows are
CARS={
 'marlin':dict(f='e59df',d='-x',wb=2.83,len=4.87,no=(16,6),pa=(8,),gl=(12,),T=[[5,256],[13,256]],see=.93),
 'ion':dict(f='ca79b',d='-z',wb=2.8,len=4.69,no=(61,55,59,2,32),pa=(65,),gl=(34,44),mat={58:((.03,.03,.035),.2,0)},grey=1),
 'bavar':dict(f='762b9',d='+z',wb=2.7,len=4.43,no=(4,10),pa=(0,),gl=(14,),T=[[13,512],[9,256],[3,256],[12,512]],see=.93),
 'kantig':dict(f='6d67d',d='+z',wb=2.565,len=4.36,no=(8,10,22,23,24,25,29,30,31,32),non=('m3_logo','bmw_logo'),pa=(3,),gl=(17,19),cal=(0,),rw=1,back=(11,),mat={15:((.75,.04,.03),.1,0),16:((.95,.45,.05),.1,0),14:((.75,.04,.03),.1,0)}),
 'toro':dict(f='36eb1',d='+z',wb=2.7,len=4.94,no=(21,26,29),pa=(14,),gl=(9,),cal=(15,16),T=[[24,512],[27,256],[17,256],[13,512]]),
 'tempesta':dict(f='dc5d8',d='+z',wb=2.62,len=4.46,S=2048,T=[[7,1024,(.85,.3,.08)],[5,512],[6,1024,(.85,.3,.08)],[1,512],[3,512],[0,512]]),
 'bisonte':dict(f='32964',d='-z',wb=3.0,len=5.11,S=2048,gl=(2,),T=[[1,1024],[0,1024,(1,.8,.1)]],see=.93),
 'valkyr':dict(f='8d253',d='+z',wb=2.66,len=4.5,S=2048,T=[[0,1024],[1,1024],[5,1024,(.8,.06,.05)],[2,1024]]),
 'saga':dict(f='8bae7',d='-z',wb=3.0,len=4.98,no=(25,16,12,26),pa=(0,),gl=(6,),cal=(3,),T=[[17,512],[7,256],[18,256]]),
 'strada':dict(f='f3ada',d='+z',wb=2.67,len=4.74,no=(13,),pa=(5,),gl=(7,),hub=((.84,.40,1.15,.335,.25),(.82,.41,-1.52,.35,.31)),wheels='wasp',he=([.32,.66,.74],.17,.4)),
 'wasp':dict(f='d805b',d='+z',wb=2.67,len=4.6,S=2048,no=(15,),gl=(34,),cal=(14,),T=[[0,1024,(1,.8,0)],[1,1024],[32,512,(1,.8,0)],[36,512,(1,.8,0)],[10,512],[2,256],[19,256],[21,256],[24,256],[33,256]]),
 'ring':dict(f='d9995',d='+z',wb=2.65,len=4.43,no=(23,12),non=('audi_',),pa=(4,),gl=(5,),T=[[0,512]]),
 'turbino':dict(f='8568d',he=([.3,.79,.23],.19,.45),S=2048,d='+z',wb=2.272,len=4.29,rw=1,no=(0,2,3,10,13),pa=(9,),gl=(7,),T=[[1,512],[4,512],[6,512],[5,512],[8,256]]),
 'silber':dict(f='661dc',d='-x',wb=2.63,len=4.54,yaw=-10.4,rw=1,no=(0,),pa=(1,),gl=(28,),cal=(5,),mat={2:((.08,.08,.085),.6,0)}),
 'kaiser':dict(f='119c5',d='-z',wb=2.874,len=4.88,S=2048,pa=(9,),gl=(2,),cal=(0,),T=[[8,256],[12,1024],[3,256],[6,256],[14,512],[7,512],[13,256],[5,512],[15,512],[10,512]]),
 'flugel':dict(f='50524',d='+z',wb=2.4,len=4.52,no=(2,3),pa=(11,),gl=(5,),T=[[7,256]],see=.93),
 'regal':dict(f='1f614',d='+z',wb=3.295,len=5.54,rw=1,pa=(10,),gl=(13,),cal=(0,),T=[[1,512],[14,256]]),
 'dover':dict(f='bf1fe',d='+z',wb=2.49,len=4.57,no=(0,4,9),pa=(1,),gl=(7,),T=[[6,256],[14,256],[3,256],[5,256]],see=.93),
 'ridge':dict(f='e0bb0',d='+z',wb=2.66,len=4.36,S=2048,gl=(1,),T=[[4,1024,0],[5,1024],[3,512],[6,512]],see=.9),
 'oriel':dict(f='bf29a',d='-z',wb=3.2,len=5.35,no=(13,17,18,19,20,21,22),pa=(0,),gl=(6,),cal=(16,),T=[[15,512],[1,256]],see=.93)}
AX={'+z':np.eye(3),'-z':np.diag([-1.,1,-1]),'-x':np.array([[0,0,1.],[0,1,0],[-1,0,0]]),'+x':np.array([[0,0,-1.],[0,1,0],[1,0,0]])}
srgb=lambda c:tuple(float(12.92*v if v<.0031308 else 1.055*v**(1/2.4)-.055) for v in np.clip(np.array(c[:3],float),0,1))
def surf(g,m):
    ms=g.j.get('materials',[]);M=ms[m] if m<len(ms) else {};b=M.get('pbrMetallicRoughness',{});e=M.get('extensions',{}).get('KHR_materials_pbrSpecularGlossiness')or{}
    t=e.get('diffuseTexture') or b.get('baseColorTexture');n=M.get('normalTexture');r=b.get('metallicRoughnessTexture');c=e.get('diffuseFactor') or b.get('baseColorFactor') or [1,1,1,1]
    f=lambda t:g.img(t['index']) if t else None
    return dict(n=M.get('name',''),c=[*srgb(c),c[3]],im=f(t),no=f(n),mr=f(r),me=0 if e else b.get('metallicFactor',1),ro=1-e.get('glossinessFactor',1) if e else b.get('roughnessFactor',1),g=M.get('alphaMode')=='BLEND')
# round things that stand on the ground, one near every corner: the tyres
def tyres(pr,k):
    if os.environ.get('SHOW'):print('tyres?')
    C=[]
    for n,m,P,N,U,I in pr:
        l=pieces(P*k,I,3);o=np.argsort(l[I[:,0]],kind='stable');a=l[I[:,0]][o];cut=np.flatnonzero(np.diff(a))+1
        for t in np.split(I[o],cut):
            if len(t)<24:continue
            p=P[np.unique(t)]*k;lo,hi=p.min(0),p.max(0);s=hi-lo
            if .5<s[1]<.95 and abs(s[1]-s[2])<.05*s[1] and .08<s[0]<.55 and abs((lo+hi)[0]/2)>.4:C.append((lo[1],*((lo+hi)/2),max(s[1],s[2])/2,s[0]))
    return C
def ready(g,c):
    A=AX[c['d']];y=np.radians(c.get('yaw',0));R=np.array([[np.cos(y),0,np.sin(y)],[0,1,0],[-np.sin(y),0,np.cos(y)]])@A
    pr=[(n,m,P@R.T,N@R.T if N is not None else None,U,I) for n,m,P,N,U,I in g.prims() if len(I) and m not in c.get('no',()) and not any(n.startswith(q) for q in c.get('non',()))]
    P=np.concatenate([p[2][np.unique(p[5])] for p in pr]);lo,hi=P.min(0),P.max(0);k=c['len']/(hi-lo)[2]*c.get('kk',1);mid=(lo+hi)/2;pr=[(n,m,(P-[mid[0],0,mid[2]]),N,U,I) for n,m,P,N,U,I in pr]
    T=tyres(pr,k);H=[]
    for sz in(1,-1):
        for sx in(1,-1):
            q=[t for t in T if t[1]*sx>0 and t[3]*sz>0]
            if not q:H.append((0,0,0,0,0));continue
            b=max(q,key=lambda t:t[4]);q=[t for t in q if abs(t[2]-b[2])<.03 and abs(t[3]-b[3])<.03 and t[4]>b[4]*.85];x0,x1=min(t[1]-t[5]/2 for t in q),max(t[1]+t[5]/2 for t in q);H.append(((x0+x1)/2,b[2],b[3],b[4],x1-x0))
    if c.get('yaw') and not c.get('_y') and H[2][3] and H[3][3]:
        c=dict(c,_y=1,yaw=c['yaw']+np.degrees(np.arctan2(H[2][2]-H[3][2],H[2][0]-H[3][0])));return ready(g,c)
    if c.get('hub'):a,b=c['hub'];H=[a,(-a[0],*a[1:]),b,(-b[0],*b[1:])]
    e=(H[2][0]+H[3][0])/2/k;pr=[(n,m,P-[e,0,0],N,U,I) for n,m,P,N,U,I in pr];H=[(h[0]-e*k,*h[1:]) for h in H]
    if c.get('rw'):b=H[2];z=(H[0][2]+H[1][2])/2;x=(H[0][0]-H[1][0])/2;H=[(x,b[1],z,b[3],b[4]),(-x,b[1],z,b[3],b[4]),b,H[3]]
    return pr,k,H
# what can be seen from outside, or from the driver's seat: a rough depth picture made of points
def seen(Q,I,own,solid,eye):
    C=Q[I];pts=np.concatenate([C.mean(1),*[(C[:,i]*.6+C[:,(i+1)%3]*.25+C[:,(i+2)%3]*.15) for i in range(3)]]);pts=np.concatenate([pts,C[:,0],(C[:,0]+C[:,1])/2,(C[:,1]+C[:,2])/2,(C[:,0]+C[:,2])/2]);n=len(I);so=np.tile(solid,8);vis=np.zeros(n,bool)
    def view(u,v,d,cell,tol):
        a=np.floor(u/cell).astype(int);b=np.floor(v/cell).astype(int);a-=a.min();b-=b.min();w=a.max()+1;ix=a+b*w;D=np.full(w*(b.max()+1),1e9);np.minimum.at(D,ix[so],d[so]);ok=d<=D[ix]+tol;np.logical_or.at(vis,np.tile(np.arange(n),8)[ok],True)
    for az in range(0,360,30):
        for el in(-8,12,35,62):
            a,e=np.radians(az),np.radians(el);f=np.array([np.sin(a)*np.cos(e),np.sin(e),np.cos(a)*np.cos(e)]);rr=np.array([np.cos(a),0,-np.sin(a)]);up=np.cross(f,rr);view(pts@rr,pts@up,-(pts@f),.018,.02)
    if eye is not None:
        q=pts-eye;R=np.linalg.norm(q,axis=1);m=R<3.5;az=np.arctan2(q[:,0],q[:,2]);el=np.arcsin(q[:,1]/np.maximum(R,1e-6));q2=np.where(m,R,1e6);so0=so;so=so&m;view(az,el,q2,.02,.03);so=so0
    return vis

import json
SM={'body':0}
def crease(P,t,k=.76):
    _,w=np.unique(np.round(P,3),axis=0,return_inverse=True);w=w.ravel()[t];f=np.cross(P[t[:,1]]-P[t[:,0]],P[t[:,2]]-P[t[:,0]]);A=np.zeros((w.max()+1,3))
    for q in range(3):np.add.at(A,w[:,q],f)
    A/=np.maximum(np.linalg.norm(A,axis=1,keepdims=True),1e-12);f/=np.maximum(np.linalg.norm(f,axis=1,keepdims=True),1e-12);N=A[w];h=(N*f[:,None]).sum(2)<k;N[h]=np.repeat(f[:,None],3,1)[h];return N.reshape(-1,3)
# a ring that leans back, in front of one of the front seats: the steering wheel
def helm(B,k):
    best=None
    for m,P,N,U,I,l in B:
        for q in np.unique(l):
            p=P[np.unique(I[l==q])]
            if len(p)<60:continue
            c=(p.min(0)+p.max(0))/2
            if not(.22<abs(c[0])<.55 and .45<c[1]<1.45 and -.5<c[2]<1.3) or np.ptp(p[:,0])>.45 or np.ptp(p[:,0])<.28:continue
            q=p-p.mean(0);w,V=np.linalg.eigh(q.T@q/len(q));n=V[:,0];n=n*np.sign(n[2] or 1);a=np.arctan2(-n[1],n[2]);
            if w[0]>.12*w[1] or abs(w[2]-w[1])>.35*w[2] or not 0<a<1.1:continue
            r=np.ptp(p[:,0])/2;v=(abs(n[0]),)
            if best is None or r>best[1]:best=([round(float(x),3) for x in c],r,round(float(a),3))
    return best
# writing and emblems painted over
def _w0(a):g=(a[...,1]>a[...,0]+20)|((a[...,1]>40)&(a[...,0]<60));y=(a[...,0]>200)&(a[...,2]<60);a[~(g|y)]=(255,208,0);return a
def _w1(a):b=(a.max(2)>165)|(a.max(2)-a.min(2)>40);a[b]=(95,95,95);return a
def _b0(a):
    h,w=a.shape[:2];q=a[int(.53*h):int(.76*h),int(.43*w):int(.62*w)];q[~((q[...,0]>230)&(q[...,1]>190)&(q[...,2]<60))]=(10,10,10);return a
_g=lambda a:np.repeat((a.mean(2,keepdims=True)*.6),3,2)
EDIT={('wasp',0):_w0,('wasp',1):_w1,('bisonte',0):_b0,('wasp',10):_g,('saga',17):_g}
# parts taken off: (materials or None, box from, box to, smallest and largest part), metres from the middle
CUT={'toro':[((20,),(-.6,.3,-9),(.6,1.2,-1.7),0,.9)],'silber':[(None,(-.2,.3,1.85),(.2,.8,9),.07,.3),(None,(-.12,.6,-9),(.12,1,-1.9),.03,.2)],'flugel':[((10,),(-.16,.3,1.7),(.16,.8,9),.06,.32)],
 'ridge':[((7,),(-.6,.6,1.6),(.6,1.2,9),0,.14),((7,),(-.6,.6,-9),(.6,1.3,-1.5),0,.14)],'oriel':[((4,),(-.6,.65,-9),(.6,1.2,-2.5),0,.3),((4,),(-.3,.7,2),(.3,1.2,9),0,.3)],'strada':[(None,(-.1,.5,1.9),(.1,.9,9),.03,.16)]}
def build(D,id):
    exec(open(H+'/../cars/convert.py').read().split('smooth=lambda')[0],globals()) if 'Out' not in globals() else None
    c=CARS[id];g=G(D+'/'+c['f']+'.glb');S0=c.get('S',1024);pr,k,hubs=ready(g,c)
    k*=c['wb']/(hubs[0][2]-hubs[2][2]);f=c['wb']/(hubs[0][2]-hubs[2][2]);hubs=[[v*f for v in h] for h in hubs];y0=min(h[1]-h[3] for h in hubs);z0=(hubs[0][2]+hubs[2][2])/2
    o=Out(id,S0);tile={};n=0
    def flat(r,m):
        nonlocal n
        q=(int(round(min(1,max(0,r))*8)),int(round(min(1,max(0,m))*2)));key='f%d_%d'%q
        if key not in o.tile:o.flat(key,(n%32)*32 if S0==1024 else (n%64)*32,S0-32-32*(n//32),32,(255,255,255),max(.05,q[0]/8),q[1]/2);n+=1
        return key
    # shelves of square tiles
    x=y=h=0;T={}
    for t in sorted(c.get('T',[]),key=lambda t:-t[1]):
        w=t[1]
        if x+w>S0:x=0;y+=h;h=0
        s=surf(g,t[0]);im=s['im'];mr=s['mr'];assert y+w<=S0,(id,'atlas full',t);key='t%d'%t[0];col=im.convert('RGB') if im else Image.new('RGB',(64,64),(255,255,255))
        if (id,t[0]) in EDIT:col=Image.fromarray(EDIT[id,t[0]](np.asarray(col).astype(int).copy()).clip(0,255).astype(np.uint8))
        if mr:o.put(key,x,y,w,col,s['no'],mr,s['ro'],s['me'])
        else:o.put(key,x,y,w,col,s['no'],None,s['ro'],s['me'])
        if len(t)>2:
            a=np.asarray(o.C.crop((x,y,x+w,y+w))).astype(float)/255;b=a.max(2);st=(b-a.min(2))/np.maximum(b,.02)
            if t[2]:
                R=np.array(t[2],float);u=a/np.maximum(np.linalg.norm(a,axis=2,keepdims=True),.02);v=R/np.linalg.norm(R);m=((u@v-.93)/.04).clip(0,1)*((b-.12)/.12).clip(0,1)*((st-.35)/.2).clip(0,1)
            else:m=((b-.2)/.08).clip(0,1)*((.22-st)/.1).clip(0,1)
            M=np.asarray(o.M.crop((x,y,x+w,y+w))).copy();M[...,0]=(m*255).astype(np.uint8);o.M.paste(Image.fromarray(M),(x,y));print(' ',id,'paint on',t[0],round(float(m.mean()),2))
        T[t[0]]=key;x+=w;h=max(h,w)
    # red channel of the third picture: where the body paint is. Plain paint has its own small tile.
    o.flat('paint',S0-32,S0-64,32,(255,255,255),.3,0);o.M.paste((255,76,0),(S0-32,S0-64,S0,S0-32))
    av={}
    def look(m):
        if m in av:return av[m]
        s=surf(g,m);q=c.get('mat',{}).get(m);col=np.array(s['c'][:3]);r,me=s['ro'],s['me']
        if s['im'] is not None:col=col*np.asarray(s['im'].convert('RGB').resize((64,64)),float).mean((0,1))/255
        if s['mr'] is not None:a=np.asarray(s['mr'].convert('RGB').resize((32,32)),float).mean((0,1))/255;r*=a[1];me*=a[2]
        if c.get('grey') and abs(s['c'][0]-.91)<.02 and me==0 and not any(w in s['n'] for w in('disc','dash')):col=np.array([.1,.1,.105])
        if id in('wasp','saga') and col.max()<.6 and abs(col[0]-col[1])>.03:col=np.full(3,col.mean()*.7)
        if q:col,r,me=np.array(q[0]),q[1],q[2]
        av[m]=(s,col,r,me);return av[m]
    body=[];FL,RL=hubs[0],hubs[2];tm=set()
    for nm,m,P,N,U,I in pr:
        P=P*k;l=pieces(P,I,3)[I[:,0]]
        for q in np.unique(l):
            p=P[np.unique(I[l==q])];lo,hi=p.min(0),p.max(0)
            for h in hubs:
                if h[0]*(lo+hi)[0]>0 and abs((lo+hi)[2]/2-h[2])<h[3] and max(abs(hi[1]-lo[1]-2*h[3]),abs(hi[2]-lo[2]-2*h[3]))<.05:tm.add(m)
    cnt={'rim':0,'tyre':0,'rimr':0,'tyrer':0,'body':0,'glass':0};wide=abs(FL[4]-RL[4])>.015 or abs(FL[3]-RL[3])>.008
    he=None;B=[]
    for nm,m,P,N,U,I in pr:
        Q=P*k-[0,y0,z0];u=Q[np.unique(I)]
        if u[:,2].max()<-.6 or u[:,1].max()<.5:continue
        B.append((m,Q,N,U,I,pieces(Q,I,3)[I[:,0]]))
    he=c.get('he') or helm(B,k);B=None;tot=sum(len(p[5]) for p in pr);keepT=None
    if tot>60000:
        off=0;Q=[];J=[];so=[]
        for nm,m,P,N,U,I in pr:Q.append(P*k-[0,y0,z0]);J.append(I+off);off+=len(P);s=surf(g,m);so.append(np.full(len(I),not(m in c.get('gl',()) or s['g'])))
        sx=np.sign(he[0][0]) if he else 1;ez=(he[0][2]-.52) if he else -.2;v=seen(np.concatenate(Q),np.concatenate(J),None,np.concatenate(so),np.array([sx*.36,(he[0][1]+.3) if he else 1.05,ez]));keepT=np.split(v,np.cumsum([len(p[5]) for p in pr])[:-1]);print(' ',id,'seen',int(v.sum()),'of',len(v))
    if c.get('wheels'):
        w=CARS[c['wheels']];g2=G(D+'/'+w['f']+'.glb');p2,k2,h2=ready(g2,w)
    bad=[];al_=np.concatenate([p[2][np.unique(p[5])] for p in pr])*k;ends=(al_[:,2].min()-z0,al_[:,2].max()-z0)
    for pi,(nm,m,P,N,U,I) in enumerate(pr):
        P=P*k;l=pieces(P,I,3)[I[:,0]];part=np.zeros(len(I),int);lab=np.unique(l)
        for q in lab:
            t=l==q;p=P[np.unique(I[t])];lo,hi=p.min(0),p.max(0)
            z=hi-lo;mz=(lo+hi)[2]/2-z0
            if abs((lo+hi)[0]/2)<.03 and .03<z[0]<.24 and .35*z[0]<max(z[1],z[2])<1.5*z[0] and min(z)<.07 and (mz>ends[1]-.95 or mz<ends[0]+.5) and (lo[1]-y0>.42) and m not in c.get('gl',()):part[t]=9;bad.append((nm[:12],m,z.round(2).tolist(),round(float(mz),2)));continue
            a_,b_=lo-[0,y0,z0],hi-[0,y0,z0]
            if m not in c.get('pa',()) and b_[2]<ends[0]+.45 and abs(a_+b_)[0]/2<.4 and a_[1]>.6 and z.max()<.07 or any((not ms_ or m in ms_) and (a_>=l0).all() and (b_<=l1).all() and s0<=z.max()<=s1 for ms_,l0,l1,s0,s1 in CUT.get(id,())):part[t]=9;bad.append((m,z.round(2).tolist()));continue
            for i,h in enumerate(hubs):
                s=np.sign(h[0]);d=np.hypot(p[:,1]-h[1],p[:,2]-h[2]).max();xs=p[:,0]*s;X=abs(h[0])
                rw=c.get('rw') and i<2
                if d<h[3]*(1.2 if rw else 1.02) and xs.min()>X-h[4]/2-.16-(.1 if rw else 0) and xs.max()<X+h[4]/2+(.15 if rw else .06) and m not in c.get('keep',()):
                    if m in c.get('cal',()) or c.get('wheels'):part[t]=9
                    elif i in((2,) if c.get('rw') else (0,2)):part[t]=(1 if i==0 or c.get('rw') else 3)+(1 if m in tm and d>h[3]*.8 else 0)
                    else:part[t]=9
                    break
        s,col,r,me=look(m);gl=m in c.get('gl',()) or s['g'] and m not in T and m not in c.get('pa',())
        ta=None
        if m in T and s['g'] and s['im'].mode=='RGBA':
            al=np.asarray(s['im'].getchannel('A').resize((256,256)),float)/255;uc=U[I].mean(1)%1;ta=al[(uc[:,1]*255).astype(int),(uc[:,0]*255).astype(int)];clear=ta<.85
            if clear.any():
                J=I[clear&(part==0)];
                if len(J):
                    Q=P-[0,y0,z0];Pc=Q[J].reshape(-1,3);Nc=N[J].reshape(-1,3);aa=np.repeat(ta[clear&(part==0)],3);px=np.asarray(s['im'].convert('RGB').resize((256,256)),float)/255;cc=px[(uc[clear&(part==0)][:,1]*255).astype(int),(uc[clear&(part==0)][:,0]*255).astype(int)];cc=np.repeat(cc,3,0);o.add('glass',Pc,Nc,o.uv(flat(.05,0),np.zeros((len(Pc),2))),np.arange(len(Pc)).reshape(-1,3),np.concatenate([cc*.6,np.maximum(aa,.45)[:,None]],1));cnt['glass']+=len(J)
                part[clear&(part==0)]=9
        if m in c.get('back',()):
            t=(P[I].mean(1)[:,2]-z0<-1)&(part==0)&(keepT[pi] if keepT is not None else True);J=I[t];Q=P-[0,y0,z0];Pc=Q[J].reshape(-1,3);o.add('body',Pc,N[J].reshape(-1,3),o.uv(flat(.15,0),np.zeros((len(Pc),2))),np.arange(len(Pc)).reshape(-1,3),[.72,.05,.04,0]);part[t]=9
        for pt in(0,1,2,3,4):
            J=I[(part==pt)&(keepT[pi] if pt==0 and keepT is not None else True)]
            if not len(J) or (pt>2 and not wide):continue
            h=FL if pt<3 and not c.get('rw') else RL;Q=P-([0,y0,z0] if pt==0 else [h[0],h[1],h[2]]);name=['glass' if gl else 'body','rim','tyre','rimr','tyrer'][pt];ok=np.linalg.norm(np.cross(Q[J[:,1]]-Q[J[:,0]],Q[J[:,2]]-Q[J[:,0]]),axis=1)>1e-9;J=J[ok]
            if not len(J):continue
            cnt[name]+=len(J);Pc=Q[J].reshape(-1,3);Nc=N[J].reshape(-1,3) if N is not None else crease(Q,J);I2=np.arange(len(Pc)).reshape(-1,3)
            if m in T and not(gl and pt==0 and m in c.get('gl',())):
                u=U[J].copy();u-=np.floor(u.mean(1,keepdims=True)+1e-6) if np.ptp(u)>1.02 or u.min()<-.01 or u.max()>1.01 else 0;u=u.clip(0,1).reshape(-1,2);w=np.ones(4);w[:3]=[min(1,x) for x in s['c'][:3]]
                o.add(name,Pc,Nc,o.uv(T[m],u),I2,w)
            elif gl and pt==0:
                win=m in c.get('gl',());o.add('glass',Pc,Nc,o.uv(flat(.05,0),np.zeros((len(Pc),2))),I2,[.05,.055,.06,c.get('see',.62)] if win else [*col.clip(0,1),.8 if m in c.get('mat',{}) else float(np.clip(s['c'][3],.12,.5))])
            else:
                pa=m in c.get('pa',()) and pt==0;o.add('trim' if pa else name,Pc,Nc,o.uv('paint' if pa else flat(r,me),np.zeros((len(Pc),2))),I2,[1,1,1,1] if pa else [*col.clip(0,1),0])
    if c.get('wheels'): # this one came without wheels
        g=g2;av.clear();T={};f2=w['wb']/(h2[0][2]-h2[2][2]);h=[v*f2 for v in h2[0]];k2*=f2
        for nm,m,P,N,U,I in p2:
            P=P*k2;l=pieces(P,I,3)[I[:,0]]
            for q in np.unique(l):
                J=I[l==q];p=P[np.unique(J)];d=np.hypot(p[:,1]-h[1],p[:,2]-h[2]).max()
                if p[:,0].min()<h[0]-h[4]/2-.16 or p[:,0].max()>h[0]+h[4]/2+.06 or d>h[3]*1.02 or m in w['cal']:continue
                s,col,r,me=look(m);ty=d>h[3]*.9
                for i,H2 in((0,FL),(2,RL)):
                    z=H2[3]/h[3];Q=(P-h[:3])*[z*H2[4]/h[4],z,z];Pc=Q[J].reshape(-1,3);nm=('tyre' if ty else 'rim')+('r' if i else '');cnt[nm]+=len(J)
                    o.add(nm,Pc,N[J].reshape(-1,3),o.uv(flat(.8 if ty else r,0 if ty else me),np.zeros((len(Pc),2))),np.arange(len(Pc)).reshape(-1,3),[*((.1,.1,.1) if ty else col.clip(0,1)),0])
    A=np.concatenate([np.concatenate(q[0]) for n,q in o.parts.items() if n in('body','glass','trim')]);lo,hi=A.min(0),A.max(0)
    info=dict(size=[round(float(np.abs(A[A[:,1]<.75][:,0]).max()*2),3),round(float(hi[1]),3),round(float(hi[2]-lo[2]),3)],z=[round(float(lo[2]),3),round(float(hi[2]),3)],low=round(float(lo[1]),3),f=[round(float(FL[0]*2),3),round(float(FL[3]),3),round(float(FL[4]),3)],r=[round(float(RL[0]*2),3),round(float(RL[3]),3),round(float(RL[4]),3)],wb=c['wb'],helm=he and dict(c=he[0],r=round(float(he[1]),3),a=he[2]),n=cnt)
    print(' ',id,'badges off',len(bad),bad[:9]);print(id,json.dumps(info));o.save(info)
if __name__=='__main__':
    for id in sys.argv[2:] or CARS:
        try:build(sys.argv[1],id)
        except Exception as e:
            import traceback;print(id,'FAILED',traceback.format_exc()[-600:])
