// Rooms, chat and races. No network code in here: a "socket" is anything with
// send(string | Uint8Array) and close(), so the same hub runs behind the Vite
// dev server, the production server, and inside the browser when playing alone.

import { NEED } from '../src/specs.js';
import { LUX } from '../src/lux.js';
import { World } from './world.js';

export const MAX = 12, STATE = 44, TICK = 50;
const VEH = ['suv', 'car', 'hatch', 'bike', 'truck', 'bus', 'rancher', 'nomad', 'regent', 'hyper', 'metro', 'hauler', ...LUX];
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);
const int = (v, a, b) => Math.min(b, Math.max(a, Math.floor(Number(v)) || 0));

class Room {
  constructor(hub, code, pub, title) { this.hub = hub; this.code = code; this.pub = pub; this.title = title; this.p = new Map(); this.race = null; this.w = new World(this); this.timer = setInterval(() => this.tick(), TICK); this.timer.unref?.(); }
  all(o, not) { const s = JSON.stringify(o); for (const q of this.p.values()) if (q !== not) q.sock.send(s); }
  info(q) { return { id: q.id, name: q.name, veh: q.veh, paint: q.paint, ups: q.ups[q.veh], pw: q.pw, who: q.who, ward: q.ward, park: q.park }; }
  join(q) {
    let id = 1; while (this.p.has(id)) id++;
    q.id = id; q.room = this; q.state = null; q.fresh = false; this.w.join(q, q.save); this.p.set(id, q);
    this.hello(q); this.all({ t: 'in', ...this.info(q) }, q); this.w.me(q); q.sock.send(JSON.stringify(this.w.state()));
  }
  hello(q) { q.sock.send(JSON.stringify({ t: 'hi', id: q.id, room: this.code, pub: this.pub, title: this.title, now: Date.now(), key: q.key, swap: this.hub.swap, players: [...this.p.values()].filter((o) => o !== q).map((o) => this.info(o)), race: this.race && this.race.phase === 'join' ? this.notice() : null })); }
  leave(q) {
    this.p.delete(q.id); this.w.leave(q); this.all({ t: 'out', id: q.id }); if (this.race) { this.race.run.delete(q.id); this.check(); }
    if (!this.p.size) { clearInterval(this.timer); this.hub.rooms.delete(this.code); this.hub.acc?.free?.(this.code).catch(() => {}); }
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
    if (m.t === 'veh') { if (m.who !== undefined) q.who = int(m.who, 0, 7); q.veh = VEH.includes(m.veh) && (q.all || NEED[m.veh] <= q.jobs) ? m.veh : q.veh; q.paint = int(m.paint, 0, 7); if (!m.keep) q.park = null; this.all({ t: 'veh', ...this.info(q) }, q); this.w.keep(q); }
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
  constructor(acc = null, swap = 0) { this.rooms = new Map(); this.acc = acc; this.on = new Map(); this.keys = new Map(); this.swap = swap; this.far = []; } // acc: the accounts, where there is a real server
  list() { return [...this.rooms.values()].filter((r) => r.pub).sort((a, b) => b.p.size - a.p.size).slice(0, 40).map((r) => ({ code: r.code, title: r.title, n: r.p.size, max: MAX, race: !!r.race })).concat(this.far.filter((r) => !this.rooms.has(r.code))); }
  // every few seconds: say which rooms run here, and hand over money the developer sent
  async beat() {
    const A = this.acc; if (!A || this.busy) return; this.busy = true; try {
      if (A.claim) for (const r of this.rooms.values()) await A.claim(r.code, { pub: r.pub, title: r.title, n: r.p.size, race: !!r.race });
      const L = [...this.on.keys()]; if (L.length) for (const k of await A.waiting(L)) await this.gift(this.on.get(k));
    } catch (e) { console.error('beat', e.message); } this.busy = false;
  }
  async gift(q) { if (!q?.room || !q.acct) return; const { n, open } = await this.acc.take(q.acct); if (!n && !open) return; if (!q.room) { if (n) await this.acc.give(q.acct, n); if (open) await this.acc.unlock(q.acct); return; } const W = q.room.w; if (n) W.add(q, n); if (open) W.unlock(q); W.me(q); W.say(q, [n && `The developer sent you ₹${n.toLocaleString('en-IN')}`, open && 'The developer unlocked every vehicle, weapon and power for you'].filter(Boolean).join('. ')); }
  connect(sock) {
    let q = { sock, room: null, name: 'Driver', veh: 'suv', paint: 0, chatAt: 0, hornAt: 0, budget: 120, last: Date.now() }; const gone = (o) => { clearTimeout(o.gone); this.keys.delete(o.key); o.room?.leave(o); o.room = null; if (o.acct && this.on.get(o.acct) === o) this.on.delete(o.acct); };
    return {
      message: async (d, binary) => {
        if (q.sock !== sock) return; const now = Date.now(); q.budget = Math.min(120, q.budget + (now - q.last) * 0.06); q.last = now; if ((q.budget -= 1) < 0) return; // at most ~60 messages a second
        if (binary) { if (d.byteLength === STATE && q.room) { q.state = new Uint8Array(d); q.fresh = true; } return; }
        let m; try { if (d.length > 1600) return; m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return;
        if (m.t === 'list' && !q.room) { if (this.acc?.list) this.acc.list().then((L) => { this.far = L; }, () => {}); return sock.send(JSON.stringify({ t: 'rooms', list: this.list() })); }
        if (m.t === 'bye') return gone(q);
        if (m.t === 'resume' && !q.room && !q.joining) { // the same player on a fresh connection
          const o = this.keys.get(String(m.key)); if (!o?.room) return sock.send('{"t":"gone"}'); const was = o.sock; clearTimeout(o.gone); o.sock = sock; q = o; if (m.full) { o.room.hello(o); o.room.w.me(o); sock.send(JSON.stringify(o.room.w.state())); } else sock.send('{"t":"back"}'); was.close(); return;
        }
        if (m.t === 'acct' && !q.room) { if (!this.acc) return sock.send('{"t":"acct","ok":false,"err":"Accounts need the game server"}'); if (q.busy || (q.tries = (q.tries || 0) + 1) > 20) return; q.busy = true; this.acc.enter(m.a === 'new' ? 'new' : 'in', m.name, m.pass).catch(() => ({ ok: false, err: 'Something went wrong. Try again.' })).then((r) => { q.busy = false; sock.send(JSON.stringify({ t: 'acct', ...r })); }); return; }
        if (m.t === 'join' && !q.room) {
          if (q.joining) return; q.joining = true; const no = (t, c = code) => { sock.send(JSON.stringify({ t, room: c })); sock.close(); }; let code = clean(m.room, 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
          try {
          const A = m.acct && this.acc ? await this.acc.check(m.acct.name, m.acct.token) : null; q.who = int(m.who, 0, 7); q.acct = null;
          if (A) { const k = A.name.toLowerCase(), old = this.on.get(k); if (old && old !== q) { old.sock.send('{"t":"kick"}'); const s = old.room && old.keepNow?.(); if (s) { A.save = s; this.acc.save(k, s); } gone(old); old.sock.close(); } this.on.set(k, q); q.acct = k; m.name = A.name; if (A.save) m.save = A.save; }
          q.name = clean(m.name, 14) || 'Driver'; q.veh = VEH.includes(m.veh) ? m.veh : 'suv'; q.paint = int(m.paint, 0, 7); q.save = m.save;
          let pub = !!m.pub;
          if (m.quick) { const o = [...this.rooms.values()].filter((r) => r.pub && r.p.size < MAX).sort((a, b) => b.p.size - a.p.size)[0]; code = o ? o.code : 'OPEN'; pub = true; } // the fullest public server with a free seat
          else if (m.make || !code) do code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); while (this.rooms.has(code));
          let r = this.rooms.get(code); const title = code === 'OPEN' ? 'Open world' : `${q.name}'s server`;
          if (!r && this.acc?.claim && !(await this.acc.claim(code, { pub, title, n: 1 }))) { if (!m.alone) return no('moved'); if (m.must) return no('far'); code = `${code.slice(0, 8)}${Math.floor(Math.random() * 900) + 100}`; m.must = 0; } // another copy of the server runs it
          if (q.dead) return; r = this.rooms.get(code); if (!r) { if (m.must) { this.acc?.free?.(code).catch(() => {}); return no('none'); } if (this.rooms.size > 200) return no('full'); this.rooms.set(code, (r = new Room(this, code, pub, title))); }
          if (r.p.size >= MAX) return no('full'); q.key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); this.keys.set(q.key, q); r.join(q); if (q.acct) await this.gift(q);
          } catch (e) { console.error('join', e.message); if (!q.room) no('down'); } finally { q.joining = false; }
        } else if (q.room) q.room.msg(q, m);
      },
      close: () => { if (q.sock === sock) { q.dead = true; gone(q); } },
      // the line went dead: keep the player's place for a moment, they may come back
      drop: () => { if (q.sock !== sock) return; q.dead = true; if (!q.room) return gone(q); const o = q; clearTimeout(o.gone); o.gone = setTimeout(() => { if (o.sock === sock) gone(o); }, 9000); },
    };
  }
}
