// Rooms, chat and races. No network code in here: a "socket" is anything with
// send(string | Uint8Array) and close(), so the same hub runs behind the Vite
// dev server, the production server, and inside the browser when playing alone.

import { NEED } from '../src/specs.js';
import { World } from './world.js';

export const MAX = 12, STATE = 44, TICK = 50;
const VEH = ['suv', 'car', 'hatch', 'bike', 'truck', 'bus', 'rancher', 'nomad', 'regent', 'hyper', 'metro', 'hauler'];
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);
const int = (v, a, b) => Math.min(b, Math.max(a, Math.floor(Number(v)) || 0));

class Room {
  constructor(hub, code, pub, title) { this.hub = hub; this.code = code; this.pub = pub; this.title = title; this.p = new Map(); this.race = null; this.w = new World(this); this.timer = setInterval(() => this.tick(), TICK); this.timer.unref?.(); }
  all(o, not) { const s = JSON.stringify(o); for (const q of this.p.values()) if (q !== not) q.sock.send(s); }
  info(q) { return { id: q.id, name: q.name, veh: q.veh, paint: q.paint, ups: q.ups[q.veh], pw: q.pw, who: q.who, ward: q.ward, park: q.park }; }
  join(q) {
    let id = 1; while (this.p.has(id)) id++;
    q.id = id; q.room = this; q.state = null; q.fresh = false; this.w.join(q, q.save); this.p.set(id, q);
    q.sock.send(JSON.stringify({ t: 'hi', id, room: this.code, pub: this.pub, title: this.title, now: Date.now(), players: [...this.p.values()].filter((o) => o !== q).map((o) => this.info(o)), race: this.race && this.race.phase === 'join' ? this.notice() : null }));
    this.all({ t: 'in', ...this.info(q) }, q); this.w.me(q); q.sock.send(JSON.stringify(this.w.state()));
  }
  leave(q) {
    this.p.delete(q.id); this.w.leave(q); this.all({ t: 'out', id: q.id }); if (this.race) { this.race.run.delete(q.id); this.check(); }
    if (!this.p.size) { clearInterval(this.timer); this.hub.rooms.delete(this.code); }
  }
  tick() { // one packet per tick with everyone who moved
    const L = [...this.p.values()].filter((q) => q.fresh); if (L.length && this.p.size > 1) { const b = new Uint8Array(L.length * (STATE + 1)); L.forEach((q, i) => { b[i * (STATE + 1)] = q.id; b.set(q.state, i * (STATE + 1) + 1); q.fresh = false; }); for (const q of this.p.values()) if (L.length > 1 || L[0] !== q) q.sock.send(b); }
    const R = this.race, now = Date.now(); this.w.tick(now); if (!R) return;
    if (R.phase === 'join' && now >= R.at - 4200) { R.phase = 'run'; this.all({ t: 'grid', i: R.i, at: R.at, ids: [...R.run.keys()] }); }
    else if (R.phase === 'run' && now > Math.min(R.at + 900000, R.close || Infinity)) this.end();
  }
  notice() { const R = this.race; return { i: R.i, by: R.by, at: R.at, ids: [...R.run.keys()] }; }
  order() { return [...this.race.run.values()].sort((a, b) => (a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.n - a.n || a.t - b.t)).map((r) => ({ id: r.id, n: r.n, done: r.done })); }
  check() { const R = this.race; if (R && (!R.run.size || (R.phase === 'run' && [...R.run.values()].every((r) => r.done)))) this.end(); else if (R?.phase === 'run') this.all({ t: 'ord', o: this.order() }); }
  end() { this.all({ t: 'end', i: this.race.i, o: this.order() }); this.race = null; }
  msg(q, m) {
    const R = this.race, now = Date.now();
    if (m.t === 'veh') { if (m.who !== undefined) q.who = int(m.who, 0, 7); q.veh = VEH.includes(m.veh) && NEED[m.veh] <= q.jobs ? m.veh : q.veh; q.paint = int(m.paint, 0, 7); if (!m.keep) q.park = null; this.all({ t: 'veh', ...this.info(q) }, q); this.w.keep(q); }
    else if (m.t === 'chat') { const s = clean(m.s, 120); if (s && now - q.chatAt > 600) { q.chatAt = now; this.all({ t: 'chat', id: q.id, s }); } }
    else if (m.t === 'horn') { if (now - q.hornAt > 300) { q.hornAt = now; this.all({ t: 'horn', id: q.id }, q); } }
    else if (m.t === 'ping') q.sock.send(JSON.stringify({ t: 'pong', c: Number(m.c) || 0, s: now }));
    else if (m.t === 'race' && !R) { const solo = this.p.size === 1; this.race = { i: int(m.i, 0, 9), total: int(m.total, 1, 80), by: q.id, at: now + (solo ? 5200 : 16000), phase: 'join', run: new Map([[q.id, { id: q.id, n: 0, t: 0, done: 0 }]]) }; this.all({ t: 'race', ...this.notice() }); }
    else if (m.t === 'ready' && R?.phase === 'join' && !R.run.has(q.id)) { R.run.set(q.id, { id: q.id, n: 0, t: 0, done: 0 }); this.all({ t: 'race', ...this.notice() }); }
    else if (m.t === 'quit' && R?.run.delete(q.id)) this.check();
    else if (m.t === 'gate' && R?.phase === 'run') { const r = R.run.get(q.id); if (r && !r.done && now > R.at && int(m.n, 0, 80) === r.n + 1) { r.n++; r.t = now - R.at; if (r.n >= R.total) { r.done = r.t; if (!R.close) { R.close = now + 90000; if (R.run.size > 1) this.all({ t: 'close', at: R.close }); } } this.check(); } } else this.w.msg(q, m);
  }
}

export class Hub {
  constructor(acc = null) { this.rooms = new Map(); this.acc = acc; this.on = new Map(); } // acc: the accounts, where there is a real server
  list() { return [...this.rooms.values()].filter((r) => r.pub).sort((a, b) => b.p.size - a.p.size).slice(0, 40).map((r) => ({ code: r.code, title: r.title, n: r.p.size, max: MAX, race: !!r.race })); }
  connect(sock) {
    const q = { sock, room: null, name: 'Driver', veh: 'suv', paint: 0, chatAt: 0, hornAt: 0, budget: 120, last: Date.now() };
    return {
      message: (d, binary) => {
        const now = Date.now(); q.budget = Math.min(120, q.budget + (now - q.last) * 0.06); q.last = now; if ((q.budget -= 1) < 0) return; // at most ~60 messages a second
        if (binary) { if (d.byteLength === STATE && q.room) { q.state = new Uint8Array(d); q.fresh = true; } return; }
        let m; try { if (d.length > 1600) return; m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return;
        if (m.t === 'list' && !q.room) return sock.send(JSON.stringify({ t: 'rooms', list: this.list() }));
        if (m.t === 'acct' && !q.room) { if (!this.acc) return sock.send('{"t":"acct","ok":false,"err":"Accounts need the game server"}'); if (q.busy || (q.tries = (q.tries || 0) + 1) > 20) return; q.busy = true; this.acc.enter(m.a === 'new' ? 'new' : 'in', m.name, m.pass).catch(() => ({ ok: false, err: 'Something went wrong. Try again.' })).then((r) => { q.busy = false; sock.send(JSON.stringify({ t: 'acct', ...r })); }); return; }
        if (m.t === 'join' && !q.room) {
          const A = m.acct && this.acc?.check(m.acct.name, m.acct.token); q.who = int(m.who, 0, 7); q.acct = null;
          if (A) { const k = A.name.toLowerCase(), old = this.on.get(k); if (old && old !== q) { old.sock.send('{"t":"kick"}'); this.acc.save(k, old.keepNow?.() || A.save); old.room?.leave(old); old.room = null; old.sock.close(); } this.on.set(k, q); q.acct = k; m.name = A.name; if (A.save) m.save = A.save; }
          q.name = clean(m.name, 14) || 'Driver'; q.veh = VEH.includes(m.veh) ? m.veh : 'suv'; q.paint = int(m.paint, 0, 7); q.save = m.save;
          let code = clean(m.room, 12).toUpperCase().replace(/[^A-Z0-9]/g, ''), pub = !!m.pub;
          if (m.quick) { const o = [...this.rooms.values()].filter((r) => r.pub && r.p.size < MAX).sort((a, b) => b.p.size - a.p.size)[0]; code = o ? o.code : 'OPEN'; pub = true; } // the fullest public server with a free seat
          else if (m.make || !code) do code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); while (this.rooms.has(code));
          let r = this.rooms.get(code); const no = (t) => { sock.send(JSON.stringify({ t, room: code })); sock.close(); };
          if (!r) { if (m.must) return no('none'); if (this.rooms.size > 200) return no('full'); this.rooms.set(code, (r = new Room(this, code, pub, code === 'OPEN' ? 'Open world' : `${q.name}'s server`))); }
          if (r.p.size >= MAX) return no('full'); r.join(q);
        } else if (q.room) q.room.msg(q, m);
      },
      close: () => { q.room?.leave(q); q.room = null; if (q.acct && this.on.get(q.acct) === q) this.on.delete(q.acct); },
    };
  }
}
