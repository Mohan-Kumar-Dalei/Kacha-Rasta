# A small reader for Blender files (2.6 to 2.8): objects, meshes, materials and the
# modifiers that matter (mirror, array, subdivision). Blender itself is not needed.
import struct, gzip, numpy as np
class Blend:
    def __init__(s, path):
        b = open(path, 'rb').read()
        if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
        assert b[:7] == b'BLENDER'; s.b = b; s.ps = 8 if b[7:8] == b'-' else 4; s.e = '<' if b[8:9] == b'v' else '>'; s.ver = int(b[9:12]); o = 12; s.blocks = []; s.by = {}
        while o < len(b):
            code, size = b[o:o+4].rstrip(b'\0').decode('latin1'), struct.unpack(s.e+'i', b[o+4:o+8])[0]; old = struct.unpack(s.e+('Q' if s.ps == 8 else 'I'), b[o+8:o+8+s.ps])[0]; sd, nr = struct.unpack(s.e+'ii', b[o+8+s.ps:o+16+s.ps]); o += 16+s.ps
            if code == 'ENDB': break
            if code == 'DNA1': s.dna(b[o:o+size])
            else: r = (code, o, size, sd, nr); s.blocks.append(r); s.by[old] = r
            o += size
    def dna(s, d):
        o = 4
        def strs(o):
            n = struct.unpack(s.e+'i', d[o+4:o+8])[0]; o += 8; L = []
            for _ in range(n): e = d.index(b'\0', o); L.append(d[o:e].decode('latin1')); o = e+1
            return L, (o+3) & ~3
        s.names, o = strs(o); s.types, o = strs(o); o += 4; n = len(s.types); s.tlen = struct.unpack(s.e+f'{n}h', d[o:o+2*n]); o = (o+2*n+3) & ~3; n = struct.unpack(s.e+'i', d[o+4:o+8])[0]; o += 8; s.st = []
        for _ in range(n):
            t, c = struct.unpack(s.e+'hh', d[o:o+4]); o += 4; f = {}; at = 0
            for _ in range(c):
                ft, fn = struct.unpack(s.e+'hh', d[o:o+4]); o += 4; nm = s.names[fn]; dims = [int(q[:-1]) for q in nm.split('[')[1:]]; ptr = nm.startswith('*') or nm.startswith('(*'); k = 1
                for q in dims: k *= q
                f[nm.split('[')[0].strip('*()')] = (at, 'ptr' if ptr else s.types[ft], dims, k); at += (s.ps if ptr else s.tlen[ft])*k
            s.st.append((s.types[t], f, s.tlen[t]))
        s.sid = {t[0]: i for i, t in enumerate(s.st)}
    FMT = {'int': 'i', 'float': 'f', 'short': 'h', 'char': 'b', 'uchar': 'B', 'ushort': 'H', 'uint64_t': 'Q', 'int64_t': 'q', 'double': 'd', 'uint32_t': 'I', 'int8_t': 'b'}
    def all(s, code): return [S(s, r[3], r[1]) for r in s.blocks if r[0] == code]
    def at(s, p, i=0, typ=None):
        r = s.by.get(p)
        if not r: return None
        sd = s.sid[typ] if typ else r[3]; return S(s, sd, r[1]+i*s.st[sd][2])
    def arr(s, p, typ, field, n):
        r = s.by.get(p)
        if not r: return None
        sd = s.sid[typ]; at, ft, dims, k = s.st[sd][1][field]; sz = s.st[sd][2]; dt = np.dtype(s.e+{'i': 'i4', 'f': 'f4', 'h': 'i2', 'b': 'i1', 'B': 'u1'}[s.FMT[ft]]); raw = np.frombuffer(s.b, np.uint8, n*sz, r[1]).reshape(n, sz)[:, at:at+dt.itemsize*k]; return raw.copy().view(dt).reshape(n, k)
    def ptrs(s, p, n):
        r = s.by.get(p); return struct.unpack_from(s.e+f"{n}{'Q' if s.ps == 8 else 'I'}", s.b, r[1]) if r else []
    def items(s, lb):
        p = lb.first; out = []
        while p:
            q = s.at(p)
            if q is None: break
            out.append(q); p = q.next if 'next' in q.f else q.modifier.next
        return out
class S:
    def __init__(s, B, sd, o): s.B, s.o, s.sd = B, o, sd; s.t, s.f, s.n = B.st[sd]
    def __contains__(s, k): return k in s.f
    def __getattr__(s, k):
        at, t, dims, n = s.f[k]; B = s.B; o = s.o+at
        if t == 'ptr': v = struct.unpack_from(B.e+f"{n}{'Q' if B.ps == 8 else 'I'}", B.b, o); return v if dims else v[0]
        if t == 'char' and dims: return B.b[o:o+n].split(b'\0')[0].decode('latin1')
        if t in B.FMT: v = struct.unpack_from(B.e+f'{n}{B.FMT[t]}', B.b, o); return v if dims else v[0]
        return S(B, B.sid[t], o)
MOD = {5: 'mirror', 1: 'subsurf', 12: 'array', 33: 'solidify', 13: 'edgesplit', 11: 'boolean', 3: 'curve', 4: 'build', 24: 'bevel'}
def colour(B, m):
    """colour, roughness, metal, see-through and picture of a material"""
    c = [m.r, m.g, m.b]; ro, me, al, pic, em = .5, 0., m.alpha if 'alpha' in m else 1, None, 0
    if m.use_nodes and m.nodetree and B.ver > 266:
        best = -1
        for n in B.items(B.at(m.nodetree).nodes):
            k = n.idname; sc = {'ShaderNodeBsdfPrincipled': 5, 'ShaderNodeBsdfDiffuse': 4, 'ShaderNodeGroup': 2, 'ShaderNodeBsdfGlossy': 3, 'ShaderNodeEmission': 3, 'ShaderNodeBsdfGlass': 3, 'ShaderNodeBsdfAnisotropic': 3}.get(k, -1)
            if k == 'ShaderNodeTexImage' and n.id: pic = B.at(n.id).name
            if k == 'ShaderNodeBsdfGlass' or k == 'ShaderNodeBsdfTransparent': al = min(al, .4)
            if sc > best:
                for i in B.items(n.inputs):
                    v = B.at(i.default_value, 0, {0: 'bNodeSocketValueFloat', 2: 'bNodeSocketValueRGBA'}[i.type]) if i.default_value and i.type in (0, 2) else None
                    if v is None: continue
                    if i.name in ('Color', 'Base Color') and v.t == 'bNodeSocketValueRGBA': c = list(v.value[:3]); best = sc
                    if i.name == 'Roughness' and v.t == 'bNodeSocketValueFloat': ro = v.value
                    if i.name == 'Metallic' and v.t == 'bNodeSocketValueFloat': me = v.value
                if k in ('ShaderNodeBsdfGlossy', 'ShaderNodeBsdfAnisotropic') and best == sc: me = .9
                if k == 'ShaderNodeEmission' and best == sc: em = 1
    return dict(name=m.id.name[2:], c=c, ro=ro, me=me, al=al, pic=pic, em=em)
def subdivide(V, F, U, M):
    """one round of Catmull-Clark on polygons (lists), corner pictures kept"""
    n = len(V); nc = np.array([len(f) for f in F]); co = np.concatenate(F); st = np.concatenate([[0], np.cumsum(nc)[:-1]]); fi = np.repeat(np.arange(len(F)), nc); nx = np.arange(len(co))+1; nx[st+nc-1] = st; pv = np.arange(len(co))-1; pv[st] = st+nc-1
    fp = np.add.reduceat(V[co], st)/nc[:, None]; fu = np.add.reduceat(U, st)/nc[:, None]; a, b = co, co[nx]; key = np.minimum(a, b)*n+np.maximum(a, b); uk, ei = np.unique(key, return_inverse=True); ne = len(uk); ec = np.bincount(ei, minlength=ne); ea, eb = uk//n, uk % n
    es = np.zeros((ne, 3)); np.add.at(es, ei, fp[fi]); mid = (V[ea]+V[eb])/2; E = np.where((ec == 2)[:, None], (V[ea]+V[eb]+es)/4, mid)
    val = np.bincount(co, minlength=n); Q = np.zeros((n, 3)); np.add.at(Q, co, fp[fi]); R = np.zeros((n, 3)); ev = np.bincount(np.concatenate([ea, eb]), minlength=n); np.add.at(R, ea, mid); np.add.at(R, eb, mid); nz = np.maximum(val, 1)[:, None]; P = (Q/nz+2*R/np.maximum(ev, 1)[:, None]+(nz-3)*V)/nz
    bd = ec != 2; BS = np.zeros((n, 3)); bc = np.zeros(n); np.add.at(BS, ea[bd], mid[bd]); np.add.at(BS, eb[bd], mid[bd]); np.add.at(bc, ea[bd], 1); np.add.at(bc, eb[bd], 1); isb = bc > 0; P[isb] = np.where((bc[isb] == 2)[:, None], (BS[isb]/np.maximum(bc[isb], 1)[:, None]+V[isb])/2, V[isb]); P[val == 0] = V[val == 0]
    W = np.concatenate([P, E, fp]); q = np.stack([co, n+ei, n+ne+fi, n+ei[pv]], 1); um = (U+U[nx])/2; uu = np.stack([U, um, fu[fi], um[pv]], 1).reshape(-1, 2); return W, list(q), uu, M[fi]
def place(B, ob):
    """where an object stands; files from 4.0 on keep only its parts"""
    if 'obmat' in ob: return np.array(ob.obmat).reshape(4, 4).T
    sx = np.array(ob.size)*np.array(ob.dscale); M = np.eye(4); M[:3, 3] = np.array(ob.loc)+np.array(ob.dloc)
    if ob.rotmode == 0: w, x, y, z = np.array(ob.quat)/(np.linalg.norm(ob.quat) or 1); R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
    else: a, b, c = ob.rot; ca, sa, cb, sb, cc, sc = np.cos(a), np.sin(a), np.cos(b), np.sin(b), np.cos(c), np.sin(c); R = np.array([[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]])@np.array([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]])@np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]])
    M[:3, :3] = R*sx; p = B.at(ob.parent) if ob.parent else None
    return place(B, p)@np.array(ob.parentinv).reshape(4, 4).T@M if p else M
def layer(B, cd, name, typ, dt, w, n):
    """one named layer of custom data"""
    for i in range(cd.totlayer):
        q = B.at(cd.layers, i)
        if q.type == typ and (name is None or q.name == name): r = B.by.get(q.data); return np.frombuffer(B.b, dt, n*w, r[1]).reshape(n, w) if r else None
def polys(B, m):
    """points, face starts, face sizes, materials, corners and corner uv, whatever the file's age"""
    n = m.totvert
    if 'totpoly' not in m: # before 2.63
        k = m.totface; V = B.arr(m.mvert, 'MVert', 'co', n).astype(float); Q = np.stack([B.arr(m.mface, 'MFace', f'v{i}', k)[:, 0] for i in (1, 2, 3, 4)], 1).astype(np.int64); lt = np.where(Q[:, 3] > 0, 4, 3); keep = (np.arange(4)[None] < lt[:, None]).ravel(); uv = B.arr(m.mtface, 'MTFace', 'uv', k).astype(float).reshape(-1, 2) if m.mtface else np.zeros((k*4, 2))
        return V, np.concatenate([[0], np.cumsum(lt)[:-1]]), lt, B.arr(m.mface, 'MFace', 'mat_nr', k)[:, 0].astype(int), Q.ravel()[keep], uv[keep]
    np_, nl = m.totpoly, m.totloop
    if 'poly_offset_indices' in m and m.poly_offset_indices: # from 3.6 on
        o = np.frombuffer(B.b, 'i4', np_+1, B.by[m.poly_offset_indices][1]).astype(np.int64); mi = layer(B, m.pdata, 'material_index', 11, 'i4', 1, np_); uv = layer(B, m.ldata, None, 49, 'f4', 2, nl)
        return layer(B, m.vdata, 'position', 48, 'f4', 3, n).astype(float), o[:-1], np.diff(o), mi[:, 0].astype(int) if mi is not None else np.zeros(np_, int), layer(B, m.ldata, '.corner_vert', 11, 'i4', 1, nl)[:, 0].astype(np.int64), uv.astype(float) if uv is not None else np.zeros((nl, 2))
    U = B.arr(m.mloopuv, 'MLoopUV', 'uv', nl) if m.mloopuv else None; U = U.astype(float) if U is not None else np.zeros((nl, 2))
    return B.arr(m.mvert, 'MVert', 'co', n).astype(float), B.arr(m.mpoly, 'MPoly', 'loopstart', np_)[:, 0], B.arr(m.mpoly, 'MPoly', 'totloop', np_)[:, 0], B.arr(m.mpoly, 'MPoly', 'mat_nr', np_)[:, 0].astype(int), B.arr(m.mloop, 'MLoop', 'v', nl)[:, 0].astype(np.int64), U
def mesh(B, ob, level=1):
    """triangles of one object in its own space: points, corner uv, material slot"""
    m = B.at(ob.data)
    if not m.totvert or not (m.totpoly if 'totpoly' in m else m.totface): return None
    V, ls, lt, mn, lv, U = polys(B, m)
    ix = np.concatenate([np.arange(a, a+c) for a, c in zip(ls, lt)]); F = [lv[a:a+c] for a, c in zip(ls, lt)]; U = U[ix]; OM = place(B, ob); left = 0
    for md in B.items(ob.modifiers):
        k = MOD.get(md.modifier.type); mo = md.modifier.mode
        if not mo & 3: continue
        if k == 'mirror':
            T = np.eye(4)
            if md.mirror_ob: T = np.linalg.inv(place(B, B.at(md.mirror_ob)))@OM
            TI = np.linalg.inv(T)
            for ax in range(3):
                if not md.flag & (8 << ax): continue
                L = V@T[:3, :3].T+T[:3, 3]; L[:, ax] *= -1; W = L@TI[:3, :3].T+TI[:3, 3]; nv = len(V); near = np.linalg.norm(W-V, axis=1) < max(md.tolerance, 1e-5)*2; mp = np.where(near, np.arange(nv), np.arange(nv)+nv); st = np.cumsum([0]+[len(f) for f in F]); F2 = [mp[f[::-1]] for f in F]; U = np.concatenate([U]+[U[a:b][::-1] for a, b in zip(st[:-1], st[1:])]); V = np.concatenate([V, W]); F += F2; mn = np.concatenate([mn, mn])
        elif k == 'array' and len(F) < 60000:
            c = md.count if md.fit_type == 0 else 1; off = np.zeros(3); ext = V.max(0)-V.min(0); T = np.eye(4)
            if md.offset_type & 1: off += md.offset
            if md.offset_type & 2: off += np.array(md.scale)*ext
            T[:3, 3] = off
            if md.offset_type & 4 and md.offset_ob: T = np.linalg.inv(OM)@place(B, B.at(md.offset_ob))@T
            V0, F0, U0, m0, nv = V, F, U, mn, len(V); A = np.eye(4)
            for i in range(1, min(c, 80)): A = A@T; V = np.concatenate([V, V0@A[:3, :3].T+A[:3, 3]]); F = F+[f+nv*i for f in F0]; U = np.concatenate([U, U0]); mn = np.concatenate([mn, m0])
        elif k == 'subsurf':
            for _ in range(min(level, max(md.levels, md.renderLevels))):
                if len(F) < 25000: V, F, U, mn = subdivide(V, F, U, mn)
        elif k in ('solidify', 'boolean', 'curve'): left += 1
    nc = np.array([len(f) for f in F]); co = np.concatenate(F); st = np.concatenate([[0], np.cumsum(nc)[:-1]]); tri = [];
    for k in range(1, nc.max()-1): w = np.where(nc > k+1)[0]; tri.append(np.stack([st[w], st[w]+k, st[w]+k+1, w], 1))
    tri = np.concatenate(tri); return V, co, U, tri[:, :3], mn[tri[:, 3]], left
def scene(B, level=1, layers=None):
    """every visible mesh as (name, points, uv, normal-ready corners, material)"""
    out = []; mats = {}; cache = {}
    def slots(ob):
        m = B.at(ob.data); own = B.ptrs(ob.mat, ob.totcol) if ob.totcol else []; bits = B.by.get(ob.matbits); bits = B.b[bits[1]:bits[1]+ob.totcol] if bits else b''; L = []
        for i, p in enumerate(B.ptrs(m.mat, m.totcol)):
            if i < len(bits) and bits[i] and own[i]: p = own[i]
            if p and p not in mats: mats[p] = colour(B, B.at(p))
            L.append(mats.get(p))
        return L or [None]
    def put(ob, M, pre=''):
        if ob.type == 1 and ob.data:
            k = ob.o
            if k not in cache: cache[k] = mesh(B, ob, level)
            if cache[k] is None: return
            V, co, U, T, mn, left = cache[k]; W = V@M[:3, :3].T+M[:3, 3]; T2 = T[:, ::-1] if np.linalg.det(M[:3, :3]) < 0 else T; out.append((pre+ob.id.name[2:], W, co, U, T2, mn, slots(ob), left))
        elif ob.dup_group and ob.transflag & 256:
            g = B.at(ob.dup_group)
            for go in B.items(g.gobject):
                o2 = B.at(go.ob)
                if o2: D = np.eye(4); D[:3, 3] = -np.array(g.dupli_ofs); put(o2, M@D@place(B, o2), ob.id.name[2:]+'/')
    for ob in B.all('OB'):
        if (ob.restrictflag if 'restrictflag' in ob else ob.visibility_flag if 'visibility_flag' in ob else 0) & 5: continue
        if layers is not None and B.ver < 280 and not ob.lay & layers: continue
        put(ob, place(B, ob))
    return out
