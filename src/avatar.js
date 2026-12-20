import * as THREE from 'three';
import { Person, charLook, reach, turn } from './people.js';
import { pose, spin, TRICKS } from './poses.js';
import { ARMS, gunMesh, gunLod } from './guns.js';

// Someone on foot, as everyone sees them: the body in motion, what is in the
// hands, and the lines a THREADLINE player throws.
const V = THREE.Vector3, _a = new V(), _b = new V(), _c = new V(), _d = new V(), _e = new V(), _f = new V(), _g = new V(), _l = new V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), UP = new V(0, 1, 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
let lineM, lineG; const strand = (scene) => { lineM ||= new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.12 }); lineG ||= new THREE.CylinderGeometry(0.011, 0.011, 1, 5); const m = new THREE.Mesh(lineG, lineM); m.visible = false; m.frustumCulled = false; scene.add(m); return m; };
const string = (m, a, b) => { _d.subVectors(b, a); const n = _d.length() || 1; m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.y = n; m.quaternion.setFromUnitVectors(UP, _d.divideScalar(n)); m.visible = true; };
const STOCK = { rifle: 0.289, shotgun: 0.325, smg: 0.25, sniper: 0.292 }; // trigger hand to butt
const CLIP = { wallup: 'sprint', wallside: 'sprint' }, HELD = { wallup: 1, wallside: 1 };

const LEGS = ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'];

export class Avatar {
  constructor(scene, ch, pw) { // ch: which of the characters; pw: the power whose suit they wear, or -1
    this.scene = scene; this.pw = pw; this.P = new Person(charLook(ch, pw)); if (this.P.cape) scene.add(this.P.cape.m); this.g = this.P.group; this.P.lean.position.y = 0.95; this.P.root.position.y -= 0.95; scene.add(this.g); this.gun = null; this.line = strand(scene); this.line2 = strand(scene); this.c = Math.random() * 9; this.kick = 0; this.tip = new V(); this.aimed = 0; this.low = 0;
  }
  arm(id) { if ((this.gun?.name || null) === (id || null)) return; this.gun?.removeFromParent(); this.gun = id ? gunMesh(id) : null; if (this.gun) this.scene.add(this.gun); }
  // o: { x, y, z, yaw, lean: [tilt, roll], anim, rate, v, vy, aim (angle up, or null), arm (weapon id), hang (line), two ([left, right] line ends), gaze (camera yaw), floor(x, z), far }
  update(dt, o) {
    const P = this.P, g = this.g, { yaw, anim, rate } = o, [tilt, roll] = o.lean, s = Math.sin(yaw), c = Math.cos(yaw), shot = o.arm && ARMS[o.arm]; this.c += dt; let { x, y, z } = o; this.kick = Math.max(0, this.kick - dt * 6);
    if (HELD[anim]) { // feet on the wall, not in it
      const a = anim === 'wallup' ? Math.sin(tilt) : Math.sin(roll), k = -Math.sign(a) * Math.max(0, Math.abs(a) * 0.95 - 0.34); if (anim === 'wallup') { x -= s * k; z -= c * k; } else { x += c * k; z -= s * k; } }
    g.position.set(x, y, z); g.rotation.set(0, yaw, 0); P.lean.rotation.set(tilt, 0, roll); const trick = anim.startsWith('trick') ? TRICKS[+anim[5]] : anim === 'roll' ? TRICKS[0] : null; if (trick) P.lean.rotation[trick.axis] += trick.turns * Math.PI * 2 * spin(clamp(rate, 0, 1));
    const body = pose(anim, { u: rate, v: o.v, vy: o.vy, c: this.c, hand: 1, lean: tilt }), up = anim === 'climb';
    P.grip = shot ? 0.92 : body ? (anim === 'fly' && rate > 0.4) || anim.startsWith('swing') || anim === 'zip' || anim === 'burst' ? 0.85 : 0.35 : anim === 'sprint' || HELD[anim] ? 0.75 : 0.3;
    if (body) { this.low = 0; if (this.feet) this.feet.t = this.feet.w = 0; P.hold(dt, body[0], body[1]); g.updateMatrixWorld(true); }
    else {
      const name = CLIP[anim] || (up ? 'idle' : anim); P.play(name, up ? 0.3 : rate, anim === 'land' ? 0.06 : 0.2); P.rate = up ? 0.3 : rate; let adj = null; if (o.aim !== null) adj = { spine_02: [-o.aim * 0.3, shot && o.arm !== 'pistol' ? -0.5 : -0.12, 0], neck_01: [0, shot && o.arm !== 'pistol' ? 0.25 : 0, 0], Head: [-o.aim * 0.35, shot && o.arm !== 'pistol' ? 0.2 : 0, 0] }; else if (o.gaze !== undefined && /idle|walk|run|stroll/.test(anim)) { const d = clamp(wrap(o.gaze - yaw), -1.5, 1.5); this.look = (this.look || 0) + ((Math.abs(wrap(o.gaze - yaw)) > 2.2 ? 0 : d * 0.7) - (this.look || 0)) * Math.min(1, 5 * dt); adj = { spine_03: [0, this.look * 0.2, 0], neck_01: [0, this.look * 0.35, 0], Head: [0, this.look * 0.4, 0] }; }
      this.ease = (this.ease || 0) + ((anim === 'idle' ? 1 : 0) - (this.ease || 0)) * (1 - Math.exp(-10 * dt)); if (this.ease > 0.005) { const e = 0.1 * this.ease; Object.assign((adj ||= {}), { thigh_l: [0, 0, -e], thigh_r: [0, 0, e], foot_l: [0, 0, e], foot_r: [0, 0, -e] }); } // feet under the hips, at ease
      const still = anim === 'idle' && o.floor && !o.far; P.update(dt, adj); if (!still && this.low) { this.low *= Math.exp(-12 * dt); g.position.y += this.low; } g.updateMatrixWorld(true); if (still) this.stand(o, s, c, dt); else if (this.feet) { const F = this.feet; F.t = 0; F.w = Math.max(0, F.w - dt / 0.2); if (F.w) { LEGS.forEach((n, i) => P.b[n].quaternion.slerp(F.b[i], F.w)); g.updateMatrixWorld(true); } }
    }
    if (o.lift) for (const q of [1, -1]) { const k = q > 0 ? 'l' : 'r'; reach(P, 'upperarm_' + k, 'lowerarm_' + k, 'hand_' + k, new V(x + c * q * 0.36 + s * 0.1, y + 2.04, z - s * q * 0.36 + c * 0.1), new V(c * q + s * 0.3, -0.3, -s * q + c * 0.3)); } // holding something up
    if (up) { // hand over hand: each hand and foot takes a hold, lets go, and reaches past the other
      this.ph = ((((this.ph || 0) + dt * rate * 1.15) % 1) + 1) % 1; const at = (side, h, f) => new V(x + c * side + s * f, y + h, z - s * side + c * f), step = (u) => { u = ((u % 1) + 1) % 1; return u < 0.65 ? 1 - u / 0.65 : (u - 0.65) / 0.35; }, lift = (u) => { u = ((u % 1) + 1) % 1; return u < 0.65 ? 0 : Math.sin(((u - 0.65) / 0.35) * Math.PI); };
      for (const [k, q, w] of [['l', 1, 0], ['r', -1, 0.5]]) { const a = this.ph + w, b = a + 0.5; reach(P, 'upperarm_' + k, 'lowerarm_' + k, 'hand_' + k, at(q * 0.24, 1.42 + 0.42 * step(a), 0.31 - 0.13 * lift(a)), new V(c * q * 0.9 - s * 0.4, -0.7, -s * q * 0.9 - c * 0.4)); reach(P, 'thigh_' + k, 'calf_' + k, 'foot_' + k, at(q * 0.17, 0.12 + 0.4 * step(b), 0.2 - 0.12 * lift(b)), new V(c * q * 0.7 + s * 0.6, 0.5, -s * q * 0.7 + c * 0.6)); }
    }
    this.arm(shot ? o.arm : null); if (this.gun) { this.gun.visible = g.visible; gunLod(this.gun, o.far ? 1 : 0); this.carry(o, shot, s, c, dt); }
    if (this.P.cape) { const C = this.P.cape; C.m.visible = g.visible; if (g.visible && !o.far) { g.updateMatrixWorld(true); C.update(P, dt, Math.min(30, o.v || 0)); } }
    const T = o.two, hang = !T && o.hang; this.line.visible = this.line2.visible = false;
    if (T && g.visible) { for (const [k, m, p] of [['l', this.line, T[0]], ['r', this.line2, T[1]]]) { _b.set(p.x, p.y, p.z); if (anim === 'zip' || rate < 0.2) this.point(k, _b, c, s); P.bone('middle_01_' + k, _a); string(m, _a, _b); } }
    else if (hang && g.visible) { const k = anim[5] === 'R' ? 'r' : 'l'; _b.set(hang.x, hang.y, hang.z); this.point(k, _b, c, s); P.bone('middle_01_' + k, _a); string(this.line, _a, _b); }
  }
  // an arm stretched towards a far point
  point(k, to, c, s) { const P = this.P, q = k === 'l' ? 1 : -1; P.bone('upperarm_' + k, _a); _l.subVectors(to, _a).normalize(); reach(P, 'upperarm_' + k, 'lowerarm_' + k, 'hand_' + k, _a.clone().addScaledVector(_l, 0.555), new V(c * q, 0.1, -s * q)); this.palm(k, _l); }
  palm(k, dir) { const P = this.P, b = P.b['hand_' + k]; b.getWorldPosition(_e); P.bone('middle_01_' + k, _f).sub(_e).normalize(); turn(b, _q.setFromUnitVectors(_f, _g.copy(dir).normalize())); }
  // Both feet take their place on the ground and keep it: the body may breathe
  // and sway above them, but a planted foot does not move until the body has
  // gone or turned away from it.
  stand(o, s, c, dt) {
    const P = this.P, F = (this.feet ||= { t: 0, go: 0, w: 0, b: LEGS.map(() => new THREE.Quaternion()), n: LEGS.map(() => new THREE.Quaternion()), l: { p: new V(), q: new THREE.Quaternion(), h: 0 }, r: { p: new V(), q: new THREE.Quaternion(), h: 0 } }); F.t += dt; F.w = Math.min(1, F.w + dt / 0.2); LEGS.forEach((n, i) => F.n[i].copy(P.b[n].quaternion)); const fresh = F.t < 0.3; let off = 0;
    for (const k of ['l', 'r']) { const f = F[k]; P.bone('foot_' + k, _a); _a.y -= o.y; P.b['foot_' + k].getWorldQuaternion(_q); if (fresh) { f.p.copy(_a); f.q.copy(_q); } else { off = Math.max(off, Math.hypot(_a.x - f.p.x, _a.z - f.p.z), f.q.angleTo(_q) * 0.25); if (F.go) { const e = 1 - Math.exp(-9 * dt); f.p.lerp(_a, e); f.q.slerp(_q, e); } } }
    F.go = F.go ? off > 0.015 : !fresh && off > 0.09; const K = 1 - Math.exp(-12 * dt); for (const k of ['l', 'r']) { const f = F[k]; f.h += (clamp(o.floor(f.p.x, f.p.z) - o.y, -0.35, 0.35) - f.h) * K; }
    const low = Math.min(0, F.l.h, F.r.h) - 0.018; this.low += (low - this.low) * K; P.group.position.y += this.low; P.group.updateMatrixWorld(true);
    for (const k of ['l', 'r']) { const f = F[k], b = P.b['foot_' + k]; reach(P, 'thigh_' + k, 'calf_' + k, 'foot_' + k, new V(f.p.x, o.y + f.p.y + f.h, f.p.z), new V(s, 0.1, c)); b.parent.getWorldQuaternion(_q); b.quaternion.copy(_q.invert().multiply(f.q)); b.updateMatrixWorld(true); }
    LEGS.forEach((n, i) => { const b = P.b[n]; if (F.w < 1) b.quaternion.copy(F.n[i].slerp(b.quaternion, F.w)); F.b[i].copy(b.quaternion); }); if (F.w < 1) P.group.updateMatrixWorld(true);
  }
  // the weapon at the shoulder and both hands on it, or held low while running
  carry(o, A, s, c, dt) {
    const P = this.P, G = this.gun, long = o.arm !== 'pistol', on = o.aim !== null; this.aimed += ((on ? 1 : 0) - this.aimed) * Math.min(1, 14 * dt); const k = this.aimed, up = on ? (this.up = o.aim) : this.up || 0, cp = Math.cos(up), sp = Math.sin(up); P.bone('upperarm_r', _a); P.bone('upperarm_l', _b);
    _c.set(s * cp, sp, c * cp); _d.set(c * 0.8 + s * 0.45, -0.42, -s * 0.8 + c * 0.45).normalize(); if (!long) _d.set(s * 0.5, -0.86, c * 0.5).normalize(); const dir = new V().copy(_d).lerp(_c, k).normalize();
    const left = new V(c, 0, -s), hand = new V(), low = new V(); if (long) { hand.copy(_a).addScaledVector(left, 0.075).addScaledVector(_c, STOCK[o.arm] + 0.065).add(_e.set(0, -0.055, 0)); low.copy(_a).addScaledVector(left, 0.0).add(_e.set(s * 0.24, -0.33, c * 0.24)); } else { hand.copy(_a).add(_b).multiplyScalar(0.5).addScaledVector(_c, 0.55).add(_e.set(0, 0.07, 0)).addScaledVector(left, -0.05); low.copy(P.bone('hand_r', _e)).addScaledVector(dir, 0.06); }
    hand.lerp(low, 1 - k).addScaledVector(dir, -this.kick * 0.05 * (long ? 1 : 0.6)); _m.lookAt(dir, _e.set(0, 0, 0), UP); G.quaternion.setFromRotationMatrix(_m); if (this.kick) G.quaternion.multiply(_q.setFromAxisAngle(_e.set(1, 0, 0), -this.kick * 0.09)); G.position.copy(hand);
    if (long || k > 0.03) reach(P, 'upperarm_r', 'lowerarm_r', 'hand_r', _e.copy(hand).addScaledVector(dir, -0.062).addScaledVector(left, -0.012).clone(), new V(-c * 0.75, -1, s * 0.75)); this.palm('r', _l.copy(dir).addScaledVector(UP, -0.35));
    if (long || k > 0.4) { const off = new V(...A.off).applyQuaternion(G.quaternion).add(hand); if (!long) off.addScaledVector(left, 0.035).y -= 0.02; reach(P, 'upperarm_l', 'lowerarm_l', 'hand_l', _e.copy(off).addScaledVector(dir, -0.065).addScaledVector(left, 0.035).add(_f.set(0, long ? -0.05 : -0.02, 0)).clone(), new V(c * 0.5, -1, -s * 0.5)); this.palm('l', _l.copy(dir).multiplyScalar(0.8).addScaledVector(left, long ? -0.35 : -0.5).addScaledVector(UP, long ? 0.45 : 0.1)); }
    this.tip.set(...A.tip).applyQuaternion(G.quaternion).add(G.position);
  }
  show(on) { this.g.visible = on; if (!on) { this.line.visible = this.line2.visible = false; if (this.gun) this.gun.visible = false; if (this.P.cape) { this.P.cape.m.visible = false; this.P.cape.fresh = 1; } } }
  dispose() { this.P.dispose(); this.gun?.removeFromParent(); this.line.removeFromParent(); this.line2.removeFromParent(); }
}

// Pillars of light: where to go, and where a power waits. Tracers and shock rings too.
export class Signs {
  constructor(scene) {
    this.scene = scene; this.live = []; const beam = (col, r, h) => { const g = new THREE.CylinderGeometry(r, r, h, 24, 1, true); g.translate(0, h / 2, 0); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(col) }, h: { value: h }, k: { value: 1 } }, vertexShader: 'varying float y; varying vec3 n,e; void main(){ y=position.y; vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; e=-p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 c; uniform float h,k; varying float y; varying vec3 n,e; void main(){ float f=abs(dot(normalize(n),normalize(e))); gl_FragColor=vec4(c,(.5*pow(1.-y/h,2.)+.5*exp(-y*1.2))*pow(f,1.8)*.55*k); }' }), o = new THREE.Mesh(g, m); o.visible = false; o.renderOrder = 4; scene.add(o); return o; };
    this.goal = beam(0xffc21a, 1.6, 70); this.pw = [0x2fe0c0, 0xffa53a, 0xffe640].map((c) => beam(c, 1.1, 26));
    this.tm = new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }); this.tg = new THREE.CylinderGeometry(0.018, 0.018, 1, 4); this.rg = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
  }
  put(o, ground, p, far) { o.visible = !!p; if (p) { o.position.set(p.x, Math.max(0, ground.height(p.x, p.z)) - 0.3, p.z); o.material.uniforms.k.value = far; } }
  trace(a, b, red) { const m = new THREE.Mesh(this.tg, red ? (this.rm ||= new THREE.MeshBasicMaterial({ color: 0xff3a1c, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })) : this.tm); if (red) m.scale.x = m.scale.z = 2.5; _d.subVectors(b, a); const l = _d.length(); if (l < 0.5) return; m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.y = l; m.quaternion.setFromUnitVectors(UP, _d.divideScalar(l)); this.scene.add(m); this.live.push({ m, t: red ? 0.15 : 0.06, T: 0.06 }); }
  ring(x, y, z, r) { const m = new THREE.Mesh(this.rg, new THREE.MeshBasicMaterial({ color: 0xffec9a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.position.set(x, y + 0.3, z); this.scene.add(m); this.live.push({ m, t: 0.55, T: 0.55, r }); }
  // the cloud a jet pulls round itself at the speed of sound: a dense white cone from the waist
  // back to a sharp bright rim, hollow behind so that whoever flies is still seen from there.
  // at: a position that moves with them; d: the way they go
  cone(at, d, k = 1) {
    this.cg ||= (() => { const L = []; for (let i = 0; i <= 26; i++) { const u = i / 26; L.push(new THREE.Vector2(0.02 + 2.4 * Math.pow(u, 0.92), -1.45 * Math.pow(u, 1.12))); } for (let i = 1; i <= 8; i++) { const u = 1 - i / 8; L.push(new THREE.Vector2(0.001 + 2.4 * u, -1.45 + 0.22 * (1 - u * u))); } return new THREE.LatheGeometry(L, 72); })();
    const dir = new V(...d).normalize(), m = new THREE.Mesh(this.cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, s: { value: Math.random() * 50 } }, vertexShader: 'varying float w; varying vec3 o; void main(){ w=uv.y; o=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float t,s; varying float w; varying vec3 o; float h(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); } float N(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); } void main(){ float r=length(o.xz)/2.42, cap=step(.766,w), a=atan(o.z,o.x); vec3 p=vec3(o.x*1.3,o.y*1.3-t*3.,o.z*1.3)+s; float c=N(p)*.6+N(p*2.6)*.28+N(p*6.)*.12, st=N(vec3(cos(a)*7.,r*1.4-t*2.,sin(a)*7.)+s); float side=mix(.5,.95,smoothstep(.05,.9,r))*(.72+.4*c)*(.86+.22*st), back=.05+.72*pow(r,3.2)*(.7+.5*c); float d=mix(side,back,cap)+.18*smoothstep(.86,.95,r); d*=smoothstep(0.,.05,r+t*.2)*(1.-smoothstep(.9+.07*st,1.,r)); float gone=smoothstep(.45,1.,t); d*=smoothstep(gone*1.15-.25,gone*1.15+.1,c+.12)*(1.-gone*.75)*smoothstep(0.,.07,t); vec3 col=mix(vec3(.70,.76,.85),vec3(1.),clamp(.25+.75*r*r+.35*(c-.5),0.,1.)); gl_FragColor=vec4(col,clamp(d,0.,.97)*.5); }' }));
    m.renderOrder = 5; m.frustumCulled = false; m.quaternion.setFromUnitVectors(UP, dir); this.scene.add(m); this.live.push({ m, t: 1, T: 1, cone: { at, dir, k, p: new V(at.x, at.y + 0.95, at.z) } });
  }
  update(dt) { this.live = this.live.filter((l) => { l.t -= dt; if (l.t <= 0) { l.m.removeFromParent(); if (l.r || l.cone) l.m.material.dispose(); return false; } if (l.cone) { const c = l.cone, u = 1 - l.t / l.T; if (u < 0.62) c.p.set(c.at.x, c.at.y + 0.95, c.at.z); l.m.position.copy(c.p).addScaledVector(c.dir, 0.35 - u * 0.9); l.m.scale.setScalar((0.35 + 0.65 * Math.min(1, Math.pow(u / 0.16, 0.6)) + 0.35 * u) * (0.8 + 0.05 * c.k)); l.m.material.uniforms.t.value = u; return true; } if (l.r) { const u = 1 - l.t / l.T; l.m.scale.setScalar(1 + l.r * Math.sqrt(u)); l.m.material.opacity = 0.8 * (1 - u); } return true; }); }
}
