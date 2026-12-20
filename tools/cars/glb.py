import json,struct,numpy as np,io
from PIL import Image
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class G:
    def __init__(s,p):
        b=open(p,'rb').read();n=struct.unpack('<I',b[12:16])[0];s.j=json.loads(b[20:20+n]);s.b=b[28+n:]
    def acc(s,i):
        a=s.j['accessors'][i];v=s.j['bufferViews'][a['bufferView']];t=CT[a['componentType']];c=NC[a['type']];o=v.get('byteOffset',0)+a.get('byteOffset',0);sz=np.dtype(t).itemsize*c;st=v.get('byteStride') or sz
        if st==sz:return np.frombuffer(s.b,t,a['count']*c,o).reshape(-1,c)
        raw=np.frombuffer(s.b,np.uint8,(a['count']-1)*st+sz,o);ix=(np.arange(a['count'])[:,None]*st+np.arange(sz));return raw[ix].copy().view(t).reshape(-1,c)
    def img(s,tex):
        im=s.j['images'][s.j['textures'][tex]['source']];v=s.j['bufferViews'][im['bufferView']];o=v.get('byteOffset',0);return Image.open(io.BytesIO(s.b[o:o+v['byteLength']]))
    def prims(s):
        out=[]
        def L(q):
            if 'matrix' in q:return np.array(q['matrix'],float).reshape(4,4).T
            t,r,c=q.get('translation',[0,0,0]),q.get('rotation',[0,0,0,1]),q.get('scale',[1,1,1]);x,y,z,w=r
            R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])*np.array(c);M=np.eye(4);M[:3,:3]=R;M[:3,3]=t;return M
        def go(i,M,pn):
            q=s.j['nodes'][i];W=M@L(q);nm=q.get('name',pn)
            if 'mesh' in q:
                for p in s.j['meshes'][q['mesh']]['primitives']:
                    if p.get('mode',4)!=4:continue
                    A=p['attributes'];P=s.acc(A['POSITION']).astype(float)@W[:3,:3].T+W[:3,3];Ni=np.linalg.pinv(W[:3,:3])
                    N=s.acc(A['NORMAL']).astype(float)@Ni if 'NORMAL' in A else None
                    if N is not None:N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
                    U=s.acc(A['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in A else np.zeros((len(P),2))
                    I=s.acc(p['indices']).reshape(-1,3).astype(np.int64) if 'indices' in p else np.arange(len(P)).reshape(-1,3)
                    if np.linalg.det(W[:3,:3])<0:I=I[:,::-1]
                    out.append((nm,p.get('material',0),P,N,U,I))
            for c in q.get('children',[]):go(c,W,nm)
        for i in s.j['scenes'][s.j.get('scene',0)]['nodes']:go(i,np.eye(4),'')
        return out
def pieces(P,I,d=3):
    n=len(P);_,w=np.unique(np.round(P,d),axis=0,return_inverse=True);w=w.ravel();lab=np.arange(w.max()+1);E=np.concatenate([w[I[:,[0,1]]],w[I[:,[1,2]]]])
    while 1:
        m=np.minimum(lab[E[:,0]],lab[E[:,1]]);o=lab.copy();np.minimum.at(lab,E[:,0],m);np.minimum.at(lab,E[:,1],m);lab=lab[lab]
        if (o==lab).all():break
    return lab[w]
