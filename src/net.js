import { Hub, STATE } from '../server/room.js';

// Talks to the room server. Each player simulates their own vehicle and sends
// it 20 times a second; others are shown a moment in the past, smoothly
// interpolated. With no server the same room code runs right here, so racing
// alone still works.
const q16 = (v, s) => Math.max(-32767, Math.min(32767, Math.round(v * s)));

// The rooms are on the same address as the page, unless the page is hosted apart from
// them (Vercel): then VITE_SERVER names the game server, e.g. wss://my-game.onrender.com
const FAR = import.meta.env?.VITE_SERVER, SERVER = FAR ? FAR.replace(/^http/, 'ws').replace(/\/+$/, '') + '/api/ws' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`, WAIT = FAR || location.protocol === 'https:' ? 20000 : 4000;
const dial = () => { const ws = new WebSocket(SERVER); ws.binaryType = 'arraybuffer'; return ws; }, shut = (ws) => { if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); } };
export class Net {
  constructor(on) { this.on = on; this.id = 0; this.offset = 0; this.rtt = 0; this.buf = new ArrayBuffer(STATE); this.dv = new DataView(this.buf); this.next = 0; this.local = false; }
  join(me) {
    return new Promise((ok) => {
      this.me = me; let done = false; const fin = () => { if (!done) { done = true; ok(this); } }; this.fin = fin;
      const alone = () => { if (done || this.local) return; this.local = true; this.ws = null; const h = new Hub().connect({ send: (d) => queueMicrotask(() => this.recv(d)), close() {} }); this.tx = (d, b) => h.message(d, b); this.send({ t: 'join', ...me }); };
      const t = setTimeout(() => { shut(this.ws); alone(); }, WAIT); this.clear = () => clearTimeout(t); try { this.reach(0, () => { clearTimeout(t); alone(); }); } catch { alone(); }
    });
  }
  use(ws) { this.ws = ws; this.tx = (d) => { if (ws.readyState === 1) ws.send(d); }; }
  // Gets into a room: the old seat if there is one, else a new one. Where several copies
  // of the server run, the right one may take a few tries.
  reach(n, fail) {
    clearTimeout(this.rt); const ws = dial(); this.use(ws); let open = false; const hop = (ms) => { shut(ws); this.rt = setTimeout(() => this.reach(n + 1, fail), ms); }, join = () => this.send({ t: 'join', ...this.me, alone: n > 8 ? 1 : 0 });
    ws.onopen = () => { open = true; if (this.key && n < 4) this.send({ t: 'resume', key: this.key, full: 1 }); else join(); };
    ws.onmessage = (e) => { if (typeof e.data === 'string' && e.data.length < 80) { const m = JSON.parse(e.data); if (m.t === 'gone') { if (this.swap && n < 3) return hop(300); this.key = null; return join(); } if (m.t === 'moved') return hop(400); } this.recv(e.data); };
    ws.onclose = () => { if (fail && !this.id && !open) return fail(); this.id ? this.lost() : hop(1500); };
  }
  // The line broke, or went silent. The game runs on by itself meanwhile, so the player
  // hears of it only when it takes long, and once.
  lost() {
    this.id = 0; for (const k of ['st', 'pt']) clearTimeout(this[k]); shut(this.ws); if (!this.say) this.say = setTimeout(() => { this.told = 1; this.on.status('The server does not answer. You can keep playing, it will come back by itself.'); }, 12000); this.rt = setTimeout(() => this.reach(0), 100);
  }
  well() { clearTimeout(this.say); this.say = null; if (this.told) { this.told = 0; this.on.status('Connected again'); } }
  // Moves to a fresh connection while the old one still works: nobody notices.
  renew(n = 0) {
    if (!this.id || this.local) return; const ws = dial(), again = () => { shut(ws); if (n < 14) this.st = setTimeout(() => this.renew(n + 1), 900); }; ws.onopen = () => ws.send(JSON.stringify({ t: 'resume', key: this.key })); ws.onclose = again;
    ws.onmessage = (e) => { if (typeof e.data !== 'string' || JSON.parse(e.data).t !== 'back') return again(); shut(this.ws); this.use(ws); this.mute = 0; ws.onmessage = (q) => this.recv(q.data); ws.onclose = () => this.lost(); this.plan(); };
  }
  plan() { clearTimeout(this.st); if (this.swap) this.st = setTimeout(() => this.renew(), this.swap); }
  leave() { this.id = 0; for (const k of ['pt', 'rt', 'st', 'say']) clearTimeout(this[k]); if (this.ws) { if (this.ws.readyState === 1) this.send({ t: 'bye' }); shut(this.ws); } }
  send(o) { if (o.t === 'veh') Object.assign(this.me, { veh: o.veh ?? this.me.veh, paint: o.paint ?? this.me.paint }); this.tx?.(JSON.stringify(o), false); }
  now() { return Date.now() + this.offset; } // server clock
  recv(d) {
    this.mute = 0;
    if (typeof d !== 'string') return this.states(d);
    const m = JSON.parse(d);
    if (m.t === 'hi') { this.clear?.(); this.id = m.id; this.well(); this.key = m.key; this.swap = m.swap; this.plan(); this.pub = m.pub; this.title = m.title; Object.assign(this.me, { room: m.room, pub: m.pub, quick: 0, must: 0, make: 0 }); this.offset = m.now - Date.now(); this.room = m.room; this.on.hi(m); this.fin(); this.ping(); }
    else if (m.t === 'pong') { const r = performance.now() - m.c; if (!this.rtt || r < this.rtt * 1.5) this.offset += (m.s + r / 2 - Date.now() - this.offset) * 0.4; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; }
    else if (m.t === 'full' || m.t === 'none' || m.t === 'down' || m.t === 'far') { this.clear?.(); shut(this.ws); this.on.full(m); } else this.on.msg(m);
  }
  // a server that says nothing three times in a row is gone, whatever the socket believes
  ping() { clearTimeout(this.pt); if (!this.local && (this.mute = (this.mute || 0) + 1) > 3) { this.mute = 0; return this.lost(); } this.send({ t: 'ping', c: performance.now() }); this.pt = setTimeout(() => this.id && this.ping(), 1500); }
  // v: own Vehicle
  push(v, flags) {
    const t = performance.now(); if (!this.id || t < this.next) return; this.next = t + (this.local ? 200 : 50) - Math.min(20, Math.max(0, t - this.next)); const d = this.dv, p = v.pos, r = v.rot;
    d.setUint32(0, t, true); d.setFloat32(4, p.x, true); d.setFloat32(8, p.y, true); d.setFloat32(12, p.z, true); d.setInt16(16, q16(r.x, 32767), true); d.setInt16(18, q16(r.y, 32767), true); d.setInt16(20, q16(r.z, 32767), true); d.setInt16(22, q16(r.w, 32767), true);
    d.setInt16(24, q16(v.vel.x, 200), true); d.setInt16(26, q16(v.vel.y, 200), true); d.setInt16(28, q16(v.vel.z, 200), true); d.setInt8(30, Math.round(v.st * 120)); d.setUint8(31, flags); d.setUint8(32, Math.min(255, (v.rpm / v.spec.engine.red) * 220)); d.setUint8(33, v.thr * 255);
    for (let i = 0; i < 6; i++) d.setUint8(34 + i, v.wheels[i] ? Math.max(0, Math.min(255, (v.wheels[i].c / v.wheels[i].travel) * 200)) : 0);
    let w = 0, s = 0; for (const q of v.wheels) { w += q.w; s = Math.max(s, Math.abs(q.slip)); } d.setInt16(40, q16(w / v.wheels.length, 100), true); d.setUint8(42, Math.min(255, s * 20)); d.setUint8(43, v.contacts); this.tx(this.buf.slice(0), true);
  }
  // w: own Walker; anim: which clip, at what rate, how far it leans
  walk(w, flags, anim, pitch, arm = 0) {
    const t = performance.now(); if (!this.id || t < this.next) return; this.next = t + (this.local ? 200 : 50) - Math.min(20, Math.max(0, t - this.next)); const d = this.dv, p = w.pos, v = w.vel, a = w.yaw / 2;
    d.setUint32(0, t, true); d.setFloat32(4, p.x, true); d.setFloat32(8, p.y, true); d.setFloat32(12, p.z, true); d.setInt16(16, 0, true); d.setInt16(18, q16(Math.sin(a), 32767), true); d.setInt16(20, 0, true); d.setInt16(22, q16(Math.cos(a), 32767), true); d.setInt16(24, q16(v.x, 200), true); d.setInt16(26, q16(v.y, 200), true); d.setInt16(28, q16(v.z, 200), true);
    d.setInt8(30, Math.round(pitch * 80)); d.setUint8(31, flags | 4); d.setUint8(32, anim); d.setUint8(33, Math.max(0, Math.min(255, w.rate * 60 + 60))); for (let i = 34; i < 40; i++) d.setUint8(i, 0); d.setInt8(34, Math.round(Math.max(-1.6, Math.min(1.6, w.lean[1])) * 75)); d.setUint8(35, arm); d.setInt16(40, q16(w.lean[0], 1000), true); d.setUint8(42, 0); d.setUint8(43, 0); this.tx(this.buf.slice(0), true);
  }
  states(b) {
    const u = b instanceof ArrayBuffer ? new Uint8Array(b) : b, d = new DataView(u.buffer, u.byteOffset, u.byteLength);
    for (let o = 0; o + STATE < u.byteLength + 1 && o < u.byteLength; o += STATE + 1) { const id = u[o]; if (id === this.id) continue; const k = o + 1, f = (i) => d.getFloat32(k + i, true), s = (i) => d.getInt16(k + i, true); this.on.state(id, { t: d.getUint32(k, true), p: [f(4), f(8), f(12)], q: [s(16) / 32767, s(18) / 32767, s(20) / 32767, s(22) / 32767], v: [s(24) / 200, s(26) / 200, s(28) / 200], st: d.getInt8(k + 30) / 120, fl: u[k + 31], rpm: u[k + 32] / 220, thr: u[k + 33] / 255, c: [...u.subarray(k + 34, k + 40)].map((x) => x / 200), w: s(40) / 100, slip: u[k + 42] / 20, con: u[k + 43], anim: u[k + 32], rate: (u[k + 33] - 60) / 60, lean: s(40) / 1000, roll: d.getInt8(k + 34) / 75, arm: u[k + 35] }); }
  }
}

// The menu's view of the server: who is running a public world right now.
export class Lobby {
  constructor(on) { this.on = on; this.up = false; this.open(); }
  open() {
    if (this.off) return; if (globalThis.document?.hidden) { this.t = setTimeout(() => this.open(), 1500); return; } const again = () => { const was = this.up; this.up = false; if (!was) this.on(null); clearTimeout(this.t); this.t = setTimeout(() => this.open(), was ? 400 : 5000); };
    try { const ws = (this.ws = new WebSocket(SERVER)); ws.onopen = () => { this.up = true; this.ask(); }; ws.onmessage = (e) => { if (typeof e.data !== 'string') return; const m = JSON.parse(e.data); if (m.t === 'rooms') this.on(m.list); else if (m.t === 'acct') this.done?.(m); }; ws.onclose = () => { if (!this.off) again(); }; } catch { again(); }
  }
  // a: 'in' to sign in, 'new' to make an account
  acct(a, name, pass) { return new Promise((ok) => { if (this.ws?.readyState !== 1) return ok({ ok: false, err: 'No game server answers. Accounts need one.' }); this.done = ok; this.ws.send(JSON.stringify({ t: 'acct', a, name, pass })); setTimeout(() => ok({ ok: false, err: 'The server did not answer' }), 8000); }); }
  ask() { if (this.off || this.ws.readyState !== 1) return; if (globalThis.document?.hidden) return this.ws.close(); // a menu nobody looks at keeps no server awake
    this.ws.send('{"t":"list"}'); clearTimeout(this.t); this.t = setTimeout(() => this.ask(), 2500); }
  close() { this.off = true; clearTimeout(this.t); if (this.ws) { this.ws.onclose = null; this.ws.close(); } }
}

// Snapshots of one other player, played back ~110 ms late.
export class Track {
  constructor() { this.b = []; this.off = null; this.p = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.s = null; this.delay = 110; }
  add(s) { const now = performance.now(), o = now - s.t; if (this.off === null || Math.abs(o - this.off) > 3000) { this.off = o; this.b.length = 0; } this.off = o < this.off ? o : this.off + Math.min(o - this.off, 400) * 0.01; if (this.b.length && s.t <= this.b[this.b.length - 1].t) return; this.b.push(s); if (this.b.length > 24) this.b.shift(); }
  sample() {
    const B = this.b; if (!B.length) return null; const t = performance.now() - this.off - this.delay; while (B.length > 2 && B[1].t <= t) B.shift();
    const a = B[0], b = B[1]; let s = a;
    if (b && t >= a.t) { // curve through both ends using their speeds
      const h = (b.t - a.t) / 1000, u = Math.min(1, (t - a.t) / (b.t - a.t)), u2 = u * u, u3 = u2 * u; const far = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) > 30;
      for (let i = 0; i < 3; i++) this.p[i] = far ? b.p[i] : (2 * u3 - 3 * u2 + 1) * a.p[i] + (u3 - 2 * u2 + u) * h * a.v[i] + (3 * u2 - 2 * u3) * b.p[i] + (u3 - u2) * h * b.v[i];
      const d = a.q.reduce((n, x, i) => n + x * b.q[i], 0) < 0 ? -1 : 1; let l = 0; for (let i = 0; i < 4; i++) { this.q[i] = a.q[i] + (b.q[i] * d - a.q[i]) * u; l += this.q[i] ** 2; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) this.q[i] /= l;
      s = { ...b, st: a.st + (b.st - a.st) * u, w: a.w + (b.w - a.w) * u, rpm: a.rpm + (b.rpm - a.rpm) * u, c: b.c.map((x, i) => a.c[i] + (x - a.c[i]) * u) };
      const e = Math.min(0.2, Math.max(0, (t - b.t) / 1000)); for (let i = 0; i < 3; i++) this.p[i] += b.v[i] * e;
    } else { const e = Math.min(0.25, Math.max(0, (t - a.t) / 1000)); for (let i = 0; i < 3; i++) this.p[i] = a.p[i] + a.v[i] * e; this.q = a.q.slice(); }
    return (this.s = s);
  }
}
