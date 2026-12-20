# The 4x4: the scanned body gives the shape; everything else is made clean here.
# Openings are cut along exact curves, panels are painted from drawn sheets
# (side, back, bonnet) and lamps, grille, bumper, bull bar and seals are modelled.
# Metres, +z ahead, +x to the driver's left, y = 0 on the ground.
import numpy as np
from PIL import Image,ImageDraw,ImageFilter

S=2048;W8=(1,1,1,0);PT=(1,1,1,1)
FRONT=[(-.274,1.33),(-.284,1.79),(.086,1.79),(.266,1.695),(.376,1.535),(.356,1.415),(.206,1.33)]
REAR=[(-.404,1.345),(-.414,1.805),(-1.109,1.81),(-1.119,1.365)]
QUART=[(-1.224,1.405),(-1.229,1.785),(-1.274,1.81),(-1.984,1.81),(-2.039,1.755),(-2.059,1.435),(-2.004,1.39)]
SHIELD=[(-.665,1.405),(-.605,1.735),(-.53,1.79),(.53,1.79),(.605,1.735),(.665,1.405)]
TAIL=[(-.64,1.375),(-.575,1.79),(-.53,1.82),(.53,1.82),(.575,1.79),(.64,1.375)]
WHEELS=(1.424,-1.424);WY=.455

def rounded(poly,r=.05,n=7):
    poly=[np.array(p,float) for p in poly];out=[]
    for i,p in enumerate(poly):
        a,b=poly[i-1]-p,poly[(i+1)%len(poly)]-p;la,lb=np.linalg.norm(a),np.linalg.norm(b);k=min(r,la*.45,lb*.45);A,B=p+a/la*k,p+b/lb*k
        for t in np.linspace(0,1,n):out.append((1-t)**2*A+2*t*(1-t)*p+t*t*B)
    q=np.array(out);keep=np.linalg.norm(q-np.roll(q,1,0),axis=1)>1e-4;return q[keep]
def signed(p,poly): # distance to a closed curve, positive inside
    d=np.full(len(p),9.);x,y=p.T;ins=np.zeros(len(p),bool);n=len(poly)
    for i in range(n):
        a,b=poly[i],poly[i-1];t=((p-a)@(b-a)/max((b-a)@(b-a),1e-12)).clip(0,1);d=np.minimum(d,np.linalg.norm(p-a-t[:,None]*(b-a),axis=1));ins^=((a[1]>y)!=(b[1]>y))&(x<(b[0]-a[0])*(y-a[1])/((b[1]-a[1]) or 1e-9)+a[0])
    return np.where(ins,d,-d)
def catmull(pts,n=10,closed=False):
    p=np.array(pts,float);m=len(p);out=[]
    for i in range(m if closed else m-1):
        g=lambda k:p[k%m] if closed else p[min(max(k,0),m-1)]
        a,b,c,d=g(i-1),g(i),g(i+1),g(i+2)
        for t in np.arange(n)/n:out.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    if not closed:out.append(p[-1])
    return np.array(out)

class Body:
    def __init__(s,P,I):_,ix,w=np.unique(np.round(P,5),axis=0,return_index=True,return_inverse=True);s.P=P[ix].astype(float);s.I=w.ravel()[I];s.tidy()
    def tidy(s):I=s.I;I=I[(I[:,0]!=I[:,1])&(I[:,1]!=I[:,2])&(I[:,0]!=I[:,2])];u=np.unique(I);m=np.full(len(s.P),-1);m[u]=np.arange(len(u));s.P=s.P[u];s.I=m[I]
    def smooth(s,it,where=None): # takes the scanner's ripple out without shrinking
        E=np.concatenate([s.I[:,[0,1]],s.I[:,[1,2]],s.I[:,[2,0]]]);E=np.concatenate([E,E[:,::-1]]);n=len(s.P);c=np.maximum(np.bincount(E[:,0],minlength=n),1)[:,None]
        for k in range(it*2):
            A=np.zeros_like(s.P)
            for a in range(3):A[:,a]=np.bincount(E[:,0],weights=s.P[E[:,1],a],minlength=n)
            d=(A/c-s.P)*(.5 if k%2==0 else -.53);s.P+=d if where is None else d*where[:,None]
    def cut(s,f,split=False): # removes where f>0, along the exact line f=0; split: keeps both sides
        f=np.where(abs(f)<1e-7,-1e-7,f);V=f[s.I]>0;k=V.sum(1);keep=[s.I[(k==0)|(k==3)] if split else s.I[k==0]];P=[s.P];n=len(s.P);made={}
        def mid(a,b):
            nonlocal n
            key=(min(a,b),max(a,b))
            if key not in made:t=f[a]/(f[a]-f[b]);P.append((s.P[a]*(1-t)+s.P[b]*t)[None]);made[key]=n;n+=1
            return made[key]
        T=[]
        for t,v in zip(s.I[(k>0)&(k<3)],V[(k>0)&(k<3)]):
            if v.sum()==1:j=int(np.argmax(v));a,b,c=t[j],t[(j+1)%3],t[(j+2)%3];p,q=mid(a,b),mid(a,c);T+=[(p,b,c),(p,c,q)];T+=[(a,p,q)]*split
            else:j=int(np.argmin(v));a,b,c=t[j],t[(j+1)%3],t[(j+2)%3];p,q=mid(a,b),mid(a,c);T.append((a,p,q));T+=[(p,b,c),(p,c,q)]*split
        s.P=np.concatenate(P);s.I=np.concatenate([keep[0],np.array(T,int).reshape(-1,3)]);s.tidy()
    def normals(s,it):
        F=np.cross(s.P[s.I[:,1]]-s.P[s.I[:,0]],s.P[s.I[:,2]]-s.P[s.I[:,0]]);N=np.zeros_like(s.P)
        for k in range(3):np.add.at(N,s.I[:,k],F)
        E=np.concatenate([s.I[:,[0,1]],s.I[:,[1,2]],s.I[:,[2,0]]]);N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
        for _ in range(it):B=N*1.;np.add.at(B,E[:,0],N[E[:,1]]);np.add.at(B,E[:,1],N[E[:,0]]);N=B/np.maximum(np.linalg.norm(B,axis=1,keepdims=True),1e-12)
        return N

def suv(Out,G,normals):
    o=Out('suv');g=G('raw/suv.glb');P=[];I=[];n=0
    for _,m,p,_,u,i in g.prims():P.append(p);I.append(i+n);n+=len(p)
    B=Body(np.concatenate(P)+np.array([0,.045,-.154]),np.concatenate(I))
    sheets(o);uv=lambda k,n=1:np.broadcast_to(o.uv(k,np.zeros((1,2))),(n,2))

    # ---- small modelling tools ----
    def mesh(part,V,Q,tile,rgba,flat=False):
        V=np.array(V,float);Q=np.array(Q,int)
        if flat:V=V[Q].reshape(-1,3);Q=np.arange(len(V)).reshape(-1,3)
        N=normals(V,Q) if not flat else np.repeat((lambda F:F/np.maximum(np.linalg.norm(F,axis=1,keepdims=True),1e-12))(np.cross(V[1::3]-V[0::3],V[2::3]-V[0::3])),3,0);o.add(part,V,N,uv(tile,len(V)),Q,rgba)
    def grid(part,R,tile,rgba,out=None,wrap=False): # rows of points; out: which way the face looks
        R=np.array(R,float);a,b,_=R.shape;Q=[]
        for i in range(a-1):
            for j in range(b if wrap else b-1):k=i*b+j;l=i*b+(j+1)%b;Q+=[(k,l,k+b),(l,l+b,k+b)]
        Q=np.array(Q);V=R.reshape(-1,3);N=normals(V,Q)
        if out is not None and (N@np.array(out,float)).mean()<0:Q=Q[:,::-1]
        mesh(part,V,Q,tile,rgba)
    def tube(pts,r,tile,rgba=W8,seg=10,closed=False,part='body',flatten=1.,caps=True):
        p=np.array(pts,float);m=len(p);T=np.roll(p,-1,0)-np.roll(p,1,0)
        if not closed:T[0]=p[1]-p[0];T[-1]=p[-1]-p[-2]
        T/=np.linalg.norm(T,axis=1,keepdims=True);u=np.cross(T[0],[0,1,0] if abs(T[0][1])<.9 else [1,0,0]);R=[]
        for i in range(m):
            u=u-T[i]*(u@T[i]);u/=np.linalg.norm(u);v=np.cross(T[i],u);R.append([p[i]+r*(np.cos(a)*u+np.sin(a)*v*flatten) for a in np.linspace(0,2*np.pi,seg,endpoint=False)])
        if closed:R.append(R[0])
        V=np.array(R);A=V.shape[0];Q=[]
        for i in range(A-1):
            for j in range(seg):k=i*seg+j;l=i*seg+(j+1)%seg;Q+=[(k,k+seg,l),(l,k+seg,l+seg)]
        V=V.reshape(-1,3);c=np.repeat(p if not closed else np.vstack([p,p[:1]]),seg,0);Q=np.array(Q);N=normals(V,Q)
        if ((V-c)*N).sum()<0:Q=Q[:,::-1]
        mesh(part,V,Q,tile,rgba)
        if caps and not closed:
            for e,d in((0,-1),(m-1,1)):
                V2=np.vstack([p[e]+T[e]*d*r*.35,R[e]]);Q2=[(0,1+j,1+(j+1)%seg) for j in range(seg)];q=np.array(Q2);nn=np.cross(V2[q[0][1]]-V2[0],V2[q[0][2]]-V2[0]);q=q if nn@T[e]*d>0 else q[:,::-1];mesh(part,V2,q,tile,rgba)
    def turned(c,prof,tile,rgba,seg=20,part='body',out=(0,0,1),sx=1,tilt=0): # a round thing, axis along z
        R=[]
        for r,z in prof:R.append([(c[0]+np.cos(a)*r*sx,c[1]+np.sin(a)*r,c[2]+z+tilt*np.cos(a)*r*sx) for a in np.linspace(0,2*np.pi,seg,endpoint=False)])
        grid(part,R,tile,rgba,out,True)
    def block(c,h,tile,rgba=W8,b=.012,part='body',top=1.): # box with rounded long edges
        x,y,z=h;ring=[(-x,-y+b),(-x+b,-y),(x-b,-y),(x,-y+b),(x*top,y-b),(x*top-b,y),(-x*top+b,y),(-x*top,y-b)];V=[];Q=[]
        for k,s in((-z,1-b/x*1.0),(-z+b,1),(z-b,1),(z,1-b/x*1.0)):V+=[(c[0]+a*s,c[1]+d*(1-b/y if s<1 else 1),c[2]+k) for a,d in ring]
        for i in range(3):
            for j in range(8):k=i*8+j;l=i*8+(j+1)%8;Q+=[(k,l,k+8),(l,l+8,k+8)]
        for j in range(1,7):Q+=[(0,j+1,j),(24,24+j,25+j)]
        mesh(part,V,Q,tile,rgba,True)

    # ---- the scan: smoothed, then cut open ----
    B.cut(-B.P[:,0]);B.P[B.P[:,0]<.004,0]=0;n=len(B.P);B=Body(np.concatenate([B.P,B.P*[-1,1,1]]),np.concatenate([B.I,B.I[:,::-1]+n])) # the left half is the clean one
    B.smooth(10);Pg=lambda:(B.P,abs(B.P[:,0]))
    fit={}
    def surface(name,poly,u,w,side,sel): # the curved sheet a window lies in
        P=B.P;d=signed(P[:,u],rounded(poly));q=P[sel(P)&(d<0)&(d>-.06)];f=lambda a:np.stack([np.ones(len(a)),a[:,0],a[:,1],a[:,0]**2,a[:,1]**2,a[:,0]*a[:,1]]+([a[:,0]**4] if w==2 else []),1);ok=np.ones(len(q),bool)
        for _ in range(8):k=np.linalg.lstsq(f(q[ok][:,u]),q[ok][:,w],rcond=None)[0];e=(q[:,w]-f(q[:,u])@k)*side;ok=(e>-.02)&(e<.03)
        fit[name]=(poly,u,w,side,lambda a,k=k:f(np.atleast_2d(a))@k,sel);print(name,'fit err',np.abs(e[ok]).mean().round(4),len(q))
    for s in(1,-1):
        for nm,poly in(('front',FRONT),('rear',REAR),('quart',QUART)):surface((nm,s),poly,[2,1],0,s,lambda P,s=s:P[:,0]*s>.6)
    surface('shield',SHIELD,[0,1],2,1,lambda P:(P[:,2]>.05)&(P[:,2]<.85)&(P[:,1]>1.34));surface('tail',TAIL,[0,1],2,-1,lambda P:P[:,2]<-1.95)
    rim={}
    for nm,(poly,u,w,side,F,sel) in fit.items(): # the true body edge round each window, then what is near it lies flat for the seal
        P=B.P;R=rounded(poly,.06,9);d=signed(P[:,u],R);q=np.where(sel(P)&(d<-.004)&(d>-.075))[0];Q=P[q][:,u];e=P[q,w]-F(Q);m=abs(e)<.09;q,Q,e=q[m],Q[m],e[m];D=np.linalg.norm(Q[:,None]-R[None],axis=2);S=R*1.
        dl=np.array([np.median(e[D[:,i]<max(.045,np.sort(D[:,i])[10])]) for i in range(len(R))]);arc=np.linalg.norm(R[:,None]-R[None],axis=2);K=np.exp(-(arc/.05)**2);dl=(K@dl)/K.sum(1)*(nm!='shield' and nm[0]!='front');rim[nm]=(R,dl)
        t=dl[D.argmin(1)];k=1-((-d[q]-.035)/.04).clip(0,1);B.P[q,w]+=(F(Q)+t-P[q,w])*k;print(nm,'edge',dl.min().round(3),dl.max().round(3))
    for nm,(poly,u,w,side,F,sel) in fit.items():
        P=B.P;B.cut(np.minimum(signed(P[:,u],rounded(poly)),{0:P[:,0]*side-.45,2:P[:,2]*side-(.05 if side>0 else 1.9)}[w]))
    P,a=Pg();B.cut(np.minimum.reduce([np.where(P[:,2]>-.12,.63,.725)-a,P[:,1]-.60,2.6-P[:,1],P[:,2]+2.135,.56-P[:,2],np.where(P[:,2]>-.2,fit['shield'][4](P[:,[0,1]])-P[:,2]-.03+9*(P[:,1]<1.36),9)])) # whatever the scanner saw through the windows
    P,a=Pg();B.cut(np.minimum.reduce([.775-a,P[:,1]-1.20,1.43-P[:,1],P[:,2]-.10,.585-P[:,2]]))
    P,a=Pg();B.cut(np.minimum.reduce([.770-a,P[:,1]-.72,1.36-P[:,1],P[:,2]+1.2,.585-P[:,2]]))
    P,a=Pg();B.cut(np.minimum.reduce([.645-a,.145-P[:,2],P[:,2]+2.11,P[:,1]-1.70]));P=B.P;B.cut(np.minimum(P[:,1]-1.985,.35-P[:,2])) # roof
    zw=lambda y:np.interp(y,[1.415,1.535,1.695,1.79],[.356,.376,.266,.086])
    P,a=Pg();B.cut(np.minimum.reduce([P[:,1]-1.425,P[:,2]-zw(P[:,1])-.012,.66-P[:,2],np.where(P[:,1]<1.47,.785,.87)-a])) # windscreen pillars and header: built new below
    for wz in WHEELS:
        P,a=Pg();B.cut(np.minimum(.480-np.hypot(P[:,1]-WY,P[:,2]-wz),a-.5));P,a=Pg();B.cut(np.minimum.reduce([.80-a,.76-abs(P[:,2]-wz),.70-P[:,1]]));P=B.P;B.cut(np.minimum(.47-P[:,1],.80-abs(P[:,2]-wz)))
    P=B.P;B.cut(np.minimum.reduce([.585-P[:,1],P[:,2]+2.06,1.2-P[:,2]]));P=B.P;B.cut(.50-P[:,1])
    P=B.P;B.cut(np.minimum.reduce([.74-abs(P[:,0]),P[:,2]+2.2,1.9-P[:,2],1.0-P[:,1]])) # underside and bay
    lo=np.array([(0,2.155),(.3,2.15),(.55,2.125),(.72,2.095),(.81,2.04),(.868,1.96),(.893,1.88),(.905,1.80)]);hi=np.array([(0,2.135),(.3,2.13),(.55,2.105),(.70,2.075),(.78,2.03),(.822,1.96),(.842,1.88),(.852,1.80)])
    P,a=Pg();zt=np.interp(a,hi[:,0],hi[:,1]);B.cut(np.where(P[:,1]<1.108,np.minimum(P[:,2]-1.865,1.108-P[:,1]),np.minimum.reduce([P[:,2]-zt-.004,P[:,2]-1.865,P[:,1]-1.10])))
    P,a=Pg();B.cut(np.minimum.reduce([1.108-P[:,1],P[:,2]-1.865])) # the whole nose is built new

    # ---- paint it from the sheets ----
    def dark(P): # plastic parts of the scan: intake, cowl, washers, mirrors, rear bumper
        x,y,z=P.T;a=abs(x);A=np.minimum.reduce
        return [A([.715-a,np.maximum(.955-z,A([.56-a,1.075-z])),z-.45,np.maximum(1.405-y,z-.94),y-1.2]),A([.060-np.hypot(a-.748,z-.957),y-1.29]),A([a-.905,y-1.25,z-.3]),A([.787-y,-2.03-z]),A([.812-y,z+2.05,1.9-z])]
    for i in range(5):B.cut(np.clip(dark(B.P)[i],-.2,.2),True)
    N=B.normals(2);c=B.P[B.I].mean(1);nt=N[B.I].mean(1);inw=((np.array([0,1.35,-.5])-c)*nt).sum(1)/np.linalg.norm(np.array([0,1.35,-.5])-c,axis=1);B.I=B.I[~((inw>.25)&(c[:,1]>1.2)&(c[:,1]<1.9)&(c[:,2]<.60)&(c[:,2]>-2.2)&(abs(c[:,0])<np.where((c[:,2]>.22)&(c[:,1]<1.50),.765,.84)))];B.tidy() # inner faces: the cabin has its own
    N=B.normals(12);P=B.P;T=P[B.I];c=T.mean(1);nt=N[B.I].mean(1);x,y,z=c.T;ax=abs(x);an=abs(nt)
    k=np.where((an[:,0]>=an[:,1]*.75)&(an[:,0]>=an[:,2]*.8),0,np.where(an[:,1]>=an[:,2],2,1)) # 0 side 1 front/back 2 top
    k=np.where((ax>.83)&(y<1.1),0,k);k=np.where((y<.812)&(z>-2.2),0,k);k=np.where((k==1)&(z>-1.9),3,k);k=np.where((k==2)&(z<.40),3,k)
    k=np.where(np.max(dark(c)[:4],0)>0,4,k)
    for q in range(5):
        for s in((1,-1) if q==0 else (0,)):
            m=(k==q)&((x*s>0) if q==0 else True)
            if not m.any():continue
            J=B.I[m]
            if q==0:U=o.uv('L' if s>0 else 'R',np.stack([(2.5-P[:,2])/5,(1.96-P[:,1])/5],1))
            elif q==1:U=o.uv('back',np.stack([(P[:,0]+1)/2,(1.96-P[:,1])/2],1))
            elif q==2:U=o.uv('top',np.stack([(P[:,0]+.95)/1.9,(2.2-P[:,2])/1.9],1))
            else:U=np.array(uv('p' if q==3 else 'pl',len(P)))
            o.add('body',P,N,U,J,PT)

    # ---- glass and seals ----
    for nm,(poly,u,w,side,F,sel) in fit.items():
        R,dl=rim[nm];cen=R.mean(0);rows=[]
        for t in np.linspace(0,1,10):
            q=cen+(R-cen)*(t if t else .001)*1.004;p=np.zeros((len(q),3));p[:,u]=q;p[:,w]=F(q)+dl*t*t-side*.010;rows.append(p)
        d=[0,0,0];d[w]=side;grid('glass',rows,'w',[.05,.06,.065,.34],d,True)
        q=R;t=np.roll(q,-1,0)-np.roll(q,1,0);t/=np.linalg.norm(t,axis=1,keepdims=True);nn=np.stack([t[:,1],-t[:,0]],1);nn*=np.sign((nn*(q-cen)).sum(1,keepdims=True));rows=[]
        for off,up in((-.014,-.013),(-.012,.002),(-.004,.008),(.010,.0085),(.022,.006),(.028,-.001),(.029,-.012)):
            e=q+nn*off;p=np.zeros((len(e),3));p[:,u]=e;p[:,w]=F(e)+dl+side*up;rows.append(p)
        grid('body',rows,'k',W8,d,True)

    # ---- a clean roof ----
    zs=np.linspace(.161,-2.144,48);xs=np.linspace(-.665,.665,33);rz=np.interp(zs,[-2.144,-2.004,-1.854,-.804,-.654,-.504,-.354,-.204,-.054,.096,.161],[1.892,1.933,1.946,1.953,1.945,1.930,1.916,1.902,1.886,1.863,1.850]);gx,gz=np.meshgrid(xs,zs)
    gy=rz[:,None]-.052*(abs(gx)/.665)**5-.006+.006*((abs(np.sin(gx*23.6))>.8)&(abs(gx)<.5)&(gz<-.15)&(gz>-1.95));grid('body',np.stack([gx,gy,gz],-1),'p',PT,(0,1,0))
    # windscreen pillars and header: one skin between the screen, the door window and the roof
    for s in(1,-1):
        def edge(poly,off,pts,n): # points along a rounded outline, pushed outwards
            q=rounded(poly,.06,9);c=q.mean(0);t=catmull(pts,12);t=np.array([np.interp(np.linspace(0,1,n),np.linspace(0,1,len(t)),t[:,i]) for i in(0,1)]).T;return np.array([(lambda j:q[j]+(q[j]-c)/np.linalg.norm(q[j]-c)*off)(np.linalg.norm(q-p,axis=1).argmin()) for p in t])
        FS,FW=fit['shield'][4],fit[('front',s)][4];lerp=lambda a,b,n:np.array(a)+(np.array(b)-np.array(a))*np.linspace(0,1,n)[:,None]
        a1=np.vstack([lerp((.682,1.385),(.624,1.735),16),[(.618,1.760),(.604,1.782),(.580,1.800),(.552,1.809)],lerp((.50,1.811),(0,1.811),14)]);A=np.stack([s*a1[:,0],a1[:,1],FS(np.stack([s*a1[:,0],a1[:,1]],1))-.005],1)
        yy=np.linspace(1.385,1.735,16);zz=np.interp(yy,[1.385,1.415,1.46,1.535,1.60,1.695,1.735],[.355,.376,.392,.394,.358,.282,.218]);b1=np.stack([zz,yy],1);b2=np.array([(.178,1.768),(.135,1.795),(.10,1.812)]);q=np.vstack([b1,b2]);Bp=np.stack([FW(q)+s*.001,q[:,1],q[:,0]],1)
        rx=np.array([.668]+list(np.linspace(.655,0,14)));ry=np.interp(.161,zs[::-1],rz[::-1])-.052*(rx/.665)**5-.006;Bp=np.vstack([Bp,np.stack([s*rx,ry,np.full(15,.158)],1)]);rows=[]
        assert len(A)==len(Bp),(len(A),len(Bp))
        for t in np.linspace(0,1,8):
            d=np.array([s*.6,.25,.75]);b=np.where(np.arange(len(A))<19,.014,.006)[:,None]*4*t*(1-t);rows.append(A*(1-t)+Bp*t+d*b)
        grid('body',rows,'p',PT,(s*.5,.3,.8))
        ins=np.array([-s*.55,-.30,-.70])*.040 # its trim inside the cabin
        grid('body',[A*(1-t)+Bp*t+ins*(1+.5*np.sin(np.pi*t)) for t in np.linspace(-.12,1.12,8)],'k',W8,(-s*.5,-.3,-.8))
    for s in(1,-1):tube([(s*.668,np.interp(z,zs[::-1],rz[::-1])-.050,z) for z in np.linspace(.15,-2.13,30)],.011,'k',seg=8)

    # ---- nose: lip, valance, grille, lamps ----
    def plan(h): # the nose seen from above at height h, left half outwards; metres from the middle
        t=np.clip((1.10-h)/.22,-.2,1.4);q=catmull(hi*(1-t)+lo*t,8);return q
    def sweep(prof,sel,tile,rgba,part='body'):
        for s in(1,-1):
            R=[]
            for h,out in prof:
                q=plan(h);d=np.gradient(q,axis=0);d/=np.linalg.norm(d,axis=1,keepdims=True);nn=np.stack([-d[:,1],d[:,0]],1);nn*=np.sign(nn[:,1:2]+nn[:,0:1]);e=q+nn*out;ii=sel(plan(.99));R.append(np.stack([s*e[ii,0],np.full(ii.sum(),h),e[ii,1]],1))
            grid(part,R,tile,rgba,(s*.2,0,1))
    X=lambda a,b:lambda q:(q[:,0]>=a-1e-6)&(q[:,0]<=b+1e-6)
    full=lambda q:np.ones(len(q),bool);sweep([(1.120,-.012),(1.117,-.001),(1.110,.005),(1.088,.007),(1.080,.003),(1.078,-.03)],full,'p',PT)
    sweep([(.905,-.04),(.902,.000),(.896,.006),(.83,.010),(.800,.006),(.790,-.03)],full,'p',PT)
    end=lambda q:q[:,1]<=1.905;sweep([(1.09,.003),(.89,.004)],end,'p',PT)
    sweep([(1.08,-.055),(.90,-.055)],full,'k',W8)
    for h in(.935,.965,.995,1.025,1.055):sweep([(h-.0085,-.03),(h-.0085,-.004),(h-.005,.0),(h+.005,.0),(h+.0085,-.004),(h+.0085,-.03)],lambda q:q[:,0]<=.40,'st',W8)
    for s in(1,-1):
        for xx,tl in((.415,'pl'),(.0,'st')):
            zc=np.interp(xx,lo[:,0],lo[:,1]);block((s*xx,.99,zc-.028),(.013,.092,.03),tl,b=.005)
    sweep([(1.078,-.05),(1.070,-.008),(1.062,-.004),(1.060,-.04)],lambda q:(q[:,0]>=.42)&(q[:,1]>1.9),'st',W8);sweep([(.922,-.04),(.920,-.004),(.910,-.006),(.904,-.04)],lambda q:(q[:,0]>=.42)&(q[:,1]>1.9),'st',W8)
    for s in(1,-1):
        for xx in(.515,.685):
            zc=np.interp(xx,(lo[:,0]+hi[:,0])/2,(lo[:,1]+hi[:,1])/2);tl=-.10 if xx<.6 else -.30
            turned((s*xx,.991,zc-.012),[(.069,0),(.064,-.012),(.05,-.030),(.03,-.043),(.012,-.049)],'cr',W8,24,sx=1.12,tilt=s*tl);turned((s*xx,.991,zc-.035),[(.014,-.01),(.014,.012),(.009,.018),(.0005,.019)],'lens',[1.4,1.35,1.2,0],12)
            turned((s*xx,.991,zc-.011),[(.0005,.0),(.069,0),(.074,-.004)],'glass',[.8,.85,.9,.10],24,part='glass',sx=1.12,tilt=s*tl)
        zc=np.interp(.6,lo[:,0],lo[:,1]);block((s*.60,.99,zc-.035),(.012,.085,.018),'st',b=.004)
    sweep([(1.062,-.012),(1.05,-.004),(.94,-.004),(.918,-.012)],lambda q:(q[:,0]>=.425)&(q[:,0]<=.775),'w',[.75,.8,.85,.16],'glass')
    amber=lambda q:(q[:,0]>=.785)&(q[:,1]>=1.895);sweep([(1.066,-.03),(1.062,-.002),(1.055,.002),(.93,.003),(.918,-.002),(.914,-.03)],amber,'am',W8)
    post=lambda q:(q[:,0]>=.768)&(q[:,0]<=.797);sweep([(1.08,-.002),(.90,-.002)],post,'pl',W8)

    # ---- bumper, bull bar, spot lamps ----
    def bar(prof,out,zmin,tile):
        for s in(1,-1):
            R=[];q=plan(.86);q=q[q[:,1]>=zmin];d=np.gradient(q,axis=0);d/=np.linalg.norm(d,axis=1,keepdims=True);nn=np.stack([-d[:,1],d[:,0]],1);nn*=np.sign(nn[:,1:2]+nn[:,0:1])
            for h,u in prof:e=q+nn*(u+out);R.append(np.stack([s*e[:,0],np.full(len(e),h),e[:,1]],1))
            grid('body',R,tile,W8,(s*.2,0,1))
    bar([(.790,-.10),(.790,.035),(.784,.050),(.770,.058),(.69,.062),(.625,.054),(.608,.040),(.600,.015),(.600,-.12)],.0,1.85,'pl')
    bar([(.712,.060),(.710,.066),(.702,.066),(.700,.060)],.0,1.95,'k')
    for s in(1,-1):
        q=plan(.86);e=q[q[:,1]>=1.85][-1];block((s*(e[0]+.0),.695,e[1]+.012),(.052,.094,.014),'pl',b=.01)
        U=catmull([(s*.30,.50,2.265),(s*.30,.60,2.325),(s*.30,.80,2.352),(s*.30,.98,2.325),(s*.30,1.09,2.265),(s*.30,1.135,2.19)],8);tube(U,.027,'st2',seg=12)
        hoop=catmull([(s*.30,1.075,2.278),(s*.50,1.078,2.250),(s*.70,1.076,2.195),(s*.85,1.066,2.09),(s*.925,1.03,1.975),(s*.935,.985,1.935),(s*.925,.935,1.965),(s*.87,.895,2.085),(s*.72,.872,2.20),(s*.50,.850,2.275),(s*.30,.815,2.348)],8);tube(hoop,.018,'st2',seg=10)
        block((s*.30,.66,2.24),(.012,.10,.10),'st2',b=.004)
        turned((s*.155,.895,2.385),[(.0005,-.062),(.035,-.058),(.060,-.028),(.066,0),(.066,.018),(.060,.020)],'k',W8,24,out=(0,0,-1));turned((s*.155,.895,2.392),[(.060,0),(.045,-.022),(.015,-.034),(.0005,-.035)],'cr',W8,24);turned((s*.155,.895,2.398),[(.0005,.004),(.04,.002),(.061,-.002)],'w',[.9,.95,1,.14],24,part='glass');block((s*.155,.830,2.375),(.010,.030,.010),'k',b=.003)
        tow=catmull([(s*.42,.625,2.17),(s*.42,.63,2.225),(s*.42,.60,2.25),(s*.42,.57,2.225),(s*.42,.585,2.17)],6);tube(tow,.011,'red',seg=8)
    for h,zz in((1.085,2.27),(.812,2.352),(.56,2.30)):tube([(x,h,zz+.004*(1-(x/.3)**2)) for x in np.linspace(-.3,.3,7)],.022 if h>.6 else .018,'st2',seg=12)

    # ---- wheel arches, steps, handles, mirrors, wipers ----
    H=B.P
    for s in(1,-1):
        for wz in WHEELS:
            A=np.radians(np.linspace(28 if wz>0 else 12,168,40));xx=[]
            for a in A:
                q=(np.hypot(H[:,2]-wz-.50*np.cos(a),H[:,1]-WY-.50*np.sin(a))<.03)&(H[:,0]*s>.8);xx.append(H[q,0].max() if (q.any() and s>0) else -H[q,0].min() if q.any() else np.nan)
            xx=np.array(xx);ok=~np.isnan(xx);c=np.polyfit(A[ok],xx[ok],4);xx=np.polyval(c,A);tube([(s*(v-.012),WY+.482*np.sin(a),wz+.482*np.cos(a)) for a,v in zip(A,xx)],.014,'k',seg=8)
            R=[[(s*v,WY+r*np.sin(a),wz+r*np.cos(a)) for a in np.radians(np.linspace(-5,185,30))] for v,r in((.905,.483),(.80,.50),(.5,.505))];grid('body',R,'k',W8,(0,-1,0))
            grid('body',[[(s*.5,WY+r*np.sin(a),wz+r*np.cos(a)) for a in np.radians(np.linspace(-5,185,20))] for r in(.02,.505)],'k',W8,(s,0,0))
        block((s*.885,.575,.0),(.060,.030,.86),'pl',b=.014)
        for zz in(-.72,-.36,0,.36,.72):block((s*.885,.606,zz),(.045,.003,.10),'k',b=.002)
        for zz in(-.115,-1.035):
            q=(abs(H[:,2]-zz)<.06)&(abs(H[:,1]-1.145)<.03)&(H[:,0]*s>.7);v=np.percentile(H[q,0]*s,60);block((s*(v+.010),1.146,zz),(.012,.017,.075),'pl',b=.008);block((s*(v+.002),1.146,zz-.0),(.006,.030,.095),'k',b=.005)
        q=(H[:,0]*s>.93)&(H[:,1]>1.30)&(H[:,1]<1.47)&(H[:,2]>.3)&(H[:,2]<.7);m=H[q];zr=np.percentile(m[:,2],3);print('mirror',s,m.min(0).round(3),m.max(0).round(3));x0,x1=.905,abs(m[:,0]).max()-.012;y0,y1=m[:,1].min()+.014,m[:,1].max()-.012
        ring=rounded([(x0,y0),(x1,y0),(x1,y1),(x0,y1)],.03,5);cc=ring.mean(0);grid('body',[[(s*(cc[0]+(p[0]-cc[0])*t),cc[1]+(p[1]-cc[1])*t,zr-.006+(p[0]-cc[0])*t*.10) for p in ring] for t in(.001,.5,1)],'mir',W8,(0,0,-1),True)
        # wipers
        a0=np.array([s*.10-.12,1.40]);a1=a0+np.array([.50,.085])*(1 if s>0 else 1);F=fit['shield'][4];L=[(p[0],p[1],float(F(p)[0])+.020) for p in np.linspace(a0,a1,9)];tube(L,.006,'k',seg=6);tube([(a0[0]+.05,1.372,float(F(a0-[0,.03])[0])+.03),tuple(np.array(L[4])+[0,0,.012])],.007,'k',seg=6)
    # raised air intake up the right-hand pillar
    L=catmull([(-.80,1.165,1.60),(-.868,1.170,1.50),(-.884,1.185,1.30),(-.882,1.225,1.06),(-.874,1.32,.88),(-.856,1.45,.735),(-.825,1.60,.60),(-.800,1.72,.535),(-.790,1.84,.52),(-.790,1.90,.52)],10);tube(L,.040,'pl',seg=14)
    turned((-.790,1.945,.545),[(.0005,-.075),(.045,-.072),(.058,-.045),(.060,.02),(.058,.055),(.052,.058)],'pl',W8,18,out=(0,0,-1));turned((-.790,1.945,.590),[(.0005,0),(.053,0)],'k',W8,18);[block((-.790,1.945+q,.597),(.050,.004,.004),'pl',b=.002) for q in(-.03,-.01,.01,.03)]
    for p in(22,48,68):q=L[p];d=L[p+1]-L[p-1];d/=np.linalg.norm(d);tube([q-d*.012,q+d*.012],.045,'k',seg=14)
    # dark body inside, only for the lighter versions seen from far away
    for c,h in(((0,1.355,-.874),(.70,.10,1.28)),((0,1.60,-.95),(.60,.17,1.12)),((0,.97,-.874),(.78,.30,1.28))):block(c,h,'k',part='fill',b=.02)
    for c,h in(((0,.86,1.30),(.60,.24,.50)),((0,.70,.05),(.78,.07,.82)),((0,.74,-1.10),(.54,.12,1.10)),((0,.645,0),(.46,.05,2.0))):block(c,h,'k',b=.02)
    o.save({},q=90)

# ---- the drawn sheets: colour, relief and finish ----
def sheets(o):
    k=2 # drawn twice as large, then reduced
    col=lambda v:(v,v,v);PAINT=col(188);TRIM=(34,35,37);RUB=(14,14,15)
    def sheet(key,x0,y0,w,h,u0,v0,sc,draw):
        C=Image.new('RGB',(w*k,h*k),PAINT);M=Image.new('RGB',(w*k,h*k),(255,86,0));H=Image.new('L',(w*k,h*k),200);dc,dm,dh=map(ImageDraw.Draw,(C,M,H));T=lambda p:[((a-u0)*sc*k*(-1 if key in 'LR' else 1),(v0-b)*sc*k) for a,b in p]
        def area(p,c,rough,metal=0,paint=0,depth=200):
            q=T(p);dc.polygon(q,fill=c);dm.polygon(q,fill=(255*paint,int(rough*255),int(metal*255)));dh.polygon(q,fill=depth)
        def line(p,w2=.0055,c=26,d=60):
            q=T(p);W=max(1,int(w2*sc*k));dc.line(q,fill=(c,c,c),width=W,joint='curve');dm.line(q,fill=(255,200,0),width=W,joint='curve');dh.line(q,fill=d,width=W+2,joint='curve')
        draw(area,line);C=C.resize((w,h),Image.LANCZOS);M=M.resize((w,h),Image.LANCZOS);e=np.array(H.filter(ImageFilter.GaussianBlur(1.6*k)).resize((w,h),Image.LANCZOS)).astype(float)/255;gy,gx=np.gradient(e);n=np.stack([-gx*3.2,-gy*3.2,np.ones_like(e)],-1);n/=np.linalg.norm(n,axis=-1,keepdims=True)
        o.C.paste(C,(x0,y0));o.M.paste(M,(x0,y0));o.N.paste(Image.fromarray((n*127.5+127.5).clip(0,255).astype(np.uint8)),(x0,y0));o.tile[key]=(x0/S,y0/S,sc*(5 if key in 'LR' else 2 if key=='back' else 1.9)/S)
    circ=lambda cz,cy,r,a0=0,a1=360,n=70:[(cz+r*np.cos(np.radians(a)),cy+r*np.sin(np.radians(a))) for a in np.linspace(a0,a1,n)]
    grow=lambda poly,d:[tuple(p) for p in (lambda R:(lambda c:c+(R-c)*(1+d/np.linalg.norm(R-c,axis=1,keepdims=True)))(R.mean(0)))(rounded(poly,.06))]
    def lamp(area,line,x0,x1):
        area(grow([(x0,.895),(x1,.895),(x1,1.228),(x0,1.228)],.006),RUB,.6)
        for y0,y1,c in((.905,1.066,(150,10,12)),(1.072,1.122,(214,216,214)),(1.128,1.218,(226,104,14))):
            area([(x0,y0),(x1,y0),(x1,y1),(x0,y1)],c,.12)
            for q in np.arange(y0+.012,y1-.006,.014):line([(x0+.004,q),(x1-.004,q)],.0022,0 if False else int(c[0]*.55) if c[0]==c[1] else 70,150)
    def side(right):
        def draw(area,line):
            low=[(2.6,.40),(2.6,.812),(-2.6,.812),(-2.6,.40)];area(low,TRIM,.72,depth=186);line([(2.6,.812),(-2.6,.812)],.004,20,110)
            for z in WHEELS:area(circ(z+(.010 if z>0 else -.015),.445,.640),TRIM,.72,depth=186);line(circ(z+(.010 if z>0 else -.015),.445,.640,4,176),.005,20,90)
            line([(2.6,.655),(-2.6,.655)],.004,16,120)
            A=[(.74,.50),(.737,1.16),(.69,1.275),(.50,1.565),(.36,1.755),(.25,1.855),(-.30,1.875)];C=[(-.30,1.875),(-1.17,1.882),(-1.172,1.30),(-1.185,1.14),(-1.13,1.02)]
            glassy=[(-.244,1.30),(-.10,1.318),(.206,1.320),(.365,1.41),(.385,1.538),(.272,1.704),(.088,1.802),(-.05,1.812),(-.16,1.848),(-1.145,1.848),(-1.152,1.318)];area(glassy,(20,20,21),.35,depth=196)
            area(grow(QUART,.034),(20,20,21),.35,depth=196)
            for p in(A,C,[(-.302,.50),(-.302,1.875)]):line(p)
            line([(2.2,1.886),(-2.2,1.895)],.006,30,70);line([(.70,1.262),(-2.28,1.275)],.003,120,150) # gutter, waist
            for q in range(7):line([(-2.125,1.45+q*.03),(-2.175,1.452+q*.03)],.008,20,60)
            area([(-2.10,.905),(-2.19,.905),(-2.19,.955),(-2.10,.955)],(120,8,10),.15)
            for d in(1,):lamp(area,line,-2.325,-2.60)
            if not right:line([tuple(p) for p in rounded([(-1.72,1.05),(-1.94,1.05),(-1.94,1.235),(-1.72,1.235)],.035)]+[(-1.72,1.15)],.0045)
        return draw
    def back(area,line):
        area([(-1.1,.3),(1.1,.3),(1.1,.772),(-1.1,.772)],TRIM,.7,depth=186);line([(-.76,.778),(.76,.778)],.008,16,60)
        for s in(1,-1):line([(s*.735,.78),(s*.738,1.20),(s*.675,1.52),(s*.60,1.862)]);lamp(area,line,s*.752,s*.90)
        line([(-.60,1.862),(.60,1.862)]);line([(-.735,1.137),(.735,1.137)],.008)
        line([tuple(p) for p in rounded([(-.41,.915),(.41,.915),(.39,1.118),(-.39,1.118)],.05)]*1+[(-.41+.05,.915)],.003,110,130);area(grow([(-.09,1.085),(.09,1.085),(.09,1.112),(-.09,1.112)],.002),RUB,.5)
        area([(-.60,.60),(.60,.60),(.60,.63),(-.60,.63)],RUB,.85,depth=150)
    def top(area,line):
        area([(-.715,.2),(.715,.2),(.70,.955),(.53,.975),(.53,1.055),(-.53,1.055),(-.53,.975),(-.70,.955)],(22,22,23),.75,depth=190)
        for s in(1,-1):area(circ(s*.745,.965,.055),(22,22,23),.6);line([(s*.748,1.02),(s*.742,1.5),(s*.735,2.2)]);line([(s*.36,1.12),(s*.40,2.1)],.004,150,150)
    sc=S/5;sheet('L',0,0,S,610,2.5,1.96,sc,side(False));sheet('R',0,620,S,610,2.5,1.96,sc,side(True));sheet('back',0,1240,820,620,-1,1.96,410,back);sheet('top',830,1240,780,780,-.95,2.2,780/1.9,top)
    for i,(key,c,r,m,p) in enumerate((('p',PAINT,.34,0,1),('pl',TRIM,.66,0,0),('k',RUB,.82,0,0),('w',(255,255,255),.5,0,0),('cr',(236,238,240),.12,1,0),('st',(96,99,102),.38,.8,0),('st2',(46,48,50),.42,.55,0),('am',(232,112,14),.12,0,0),('red',(150,14,14),.4,0,0),('lens',(240,240,236),.1,0,0),('mir',(225,230,235),.04,1,0),('glass',(255,255,255),.1,0,0))):
        x,y=1640+(i%4)*96,1250+(i//4)*96;o.flat(key,x,y,90,c,r,m);b=o.M.crop((x,y,x+90,y+90));g=np.array(b);g[...,0]=255*p;o.M.paste(Image.fromarray(g),(x,y))
