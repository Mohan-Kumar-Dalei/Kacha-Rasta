import { CITIES, PLACES, GARAGES, GATES, KINDS, PASS, POWERS, wardAt } from '../src/city.js';
import { UPS, NONE, cleanUps, fit } from '../src/shop.js';
import { ARMS } from '../src/arms.js';
import { NEED } from '../src/specs.js';
import { LUX } from '../src/lux.js';

// Life in one room: money, homes, work, the chief minister, the three powers
// and who gets hurt. Runs wherever the room runs, and is the only place that
// changes anyone's money. Players only ask.

const START = 500, MOST = 5000000, RITE = 10000, NEAR = 17, VEHS = ['suv', 'car', 'hatch', 'bike', 'truck', 'bus', 'rancher', 'nomad', 'regent', 'hyper', 'metro', 'hauler', ...LUX];
const int = (v, a, b) => Math.min(b, Math.max(a, Math.floor(Number(v)) || 0)), rnd = (a) => a[Math.floor(Math.random() * a.length)], money = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const HURT = { fist: [18, 380, 3.4], slam: [30, 900, 16], beam: [9, 110, 160] }; for (const [k, A] of Object.entries(ARMS)) HURT[k] = [A.dmg, A.rate * 800, A.reach]; // damage, shortest time between hits in ms, reach in metres
export const LAW = { tax: 30, boom: 800, relief: 500, work: 600, term: 480000 };

export class World {
  constructor(room) { this.room = room; this.cm = 0; this.since = 0; this.tax = 10; this.guns = true; this.fund = 1500; this.boom = 0; this.elect = null; this.offers = []; this.no = 1; this.dirty = true; this.at = this.pay = Date.now(); this.sent = 0; this.stock(); }
  each(f) { for (const q of this.room.p.values()) f(q); }
  say(q, s) { q.sock.send(JSON.stringify({ t: 'say', s })); }
  news(s) { this.room.all({ t: 'news', s }); }
  pos(q) { if (!q.state) return null; const d = new DataView(q.state.buffer, q.state.byteOffset); return { x: d.getFloat32(4, true), y: d.getFloat32(8, true), z: d.getFloat32(12, true), v: Math.hypot(d.getInt16(24, true), d.getInt16(28, true)) / 200, foot: !!(d.getUint8(31) & 4) }; }
  // ---- players ----
  join(q, save) {
    const s = save && typeof save === 'object' ? save : {}; q.money = int(s.m ?? START, 0, MOST); q.ward = int(s.w, 0, 2); q.ups = {}; for (const v of VEHS) q.ups[v] = cleanUps(s.u?.[v] || NONE);
    q.arms = Object.keys(ARMS).filter((k) => !ARMS[k].price || (Array.isArray(s.g) && s.g.includes(k))); q.pows = Array.isArray(s.p) ? [0, 1, 2].filter((i) => s.p.includes(i)) : []; q.pw = q.pows.includes(s.ap) ? s.ap : -1; q.pass = !!s.s || q.ward === 2; q.jobs = int(s.j, 0, 1e6); q.all = false; if (q.acct && s.all) this.unlock(q); if (!q.all && NEED[q.veh] > q.jobs) q.veh = 'suv'; q.rite = null; q.guardAt = 0; if (q.acct) { if (s.who !== undefined) q.who = int(s.who, 0, 7); } q.keepNow = () => this.data(q); q.hp = 100; q.vhp = 100; q.hurt = 0; q.safe = Date.now() + 6000; q.job = null; q.hitAt = 0; q.park = null; this.dirty = true;
  }
  unlock(q) { q.all = true; q.arms = Object.keys(ARMS); q.pows = POWERS.map((_, i) => i); q.pass = true; this.dirty = true; } // the developer's gift: everything but the garage's fittings
  data(q) { return { all: q.all, m: q.money, w: q.ward, u: q.ups, g: q.arms, p: q.pows, ap: q.pw, s: q.pass, j: q.jobs, who: q.who, veh: q.veh, paint: q.paint }; }
  keep(q) { if (q.acct && this.room.p.get(q.id) === q) this.room.hub.acc?.save(q.acct, this.data(q)); }
  leave(q) {
    if (q.acct) this.room.hub.acc?.save(q.acct, this.data(q)); this.offers = this.offers.filter((o) => o.by !== q.id); if (q.job) this.back(q.job.o); this.each((o) => { if (o.job?.o.by === q.id) { o.job = null; this.say(o, 'The person who hired you has left'); this.me(o); } });
    if (this.cm === q.id) { this.cm = 0; this.news(`${q.name} is no longer Chief Minister`); } if (this.elect) { this.elect.c = this.elect.c.filter((i) => i !== q.id); delete this.elect.v[q.id]; } this.dirty = true;
  }
  me(q) { const j = q.job; q.sock.send(JSON.stringify({ t: 'me', m: q.money, w: q.ward, u: q.ups, g: q.arms, hp: Math.round(q.hp), vhp: Math.round(q.vhp), pw: q.pw, p: q.pows, s: q.pass, j: q.jobs, all: q.all, acct: !!q.acct, rite: q.rite && { i: q.rite.i, at: q.rite.at }, job: j ? { ...j.o, stage: j.stage, by: j.o.by, until: j.until } : null })); this.keep(q); }
  add(q, n) { q.money = int(q.money + n, 0, MOST); }
  state() { return { t: 'world', cm: this.cm, tax: this.tax, guns: this.guns, fund: Math.round(this.fund), boom: this.boom, since: this.since, of: this.offers, el: this.elect && { phase: this.elect.phase, at: this.elect.at, c: this.elect.c, n: this.elect.c.map((i) => Object.values(this.elect.v).filter((x) => x === i).length) }, who: [...this.room.p.values()].map((q) => [q.id, q.ward, q.pw, Math.round(q.hp), Math.round(q.vhp)]) }; }
  // ---- work ----
  trip(k, a) { // a job of kind k from place a to somewhere a good way off
    const K = KINDS[k], A = PLACES[a], far = PLACES.filter((p) => p.i !== a && Math.hypot(p.x - A.x, p.z - A.z) > 420 && (k === 'dawai' ? !p.city : k === 'sawari' || k === 'tiffin' ? p.city || Math.random() < 0.4 : true)), B = rnd(far), d = Math.hypot(B.x - A.x, B.z - A.z);
    return { id: this.no++, k, a, b: B.i, pay: Math.round((70 + d * K.rate * 0.42) / 10) * 10, veh: K.veh, by: 0, ends: Date.now() + 240000 + Math.random() * 240000 };
  }
  stock() { const now = Date.now(); this.offers = this.offers.filter((o) => o.by || o.ends > now); const free = this.offers.filter((o) => !o.by).length; this.each((q) => this.suit(q)); for (let i = free; i < 7; i++) { const near = i === 0 || !this.offers.some((o) => !PLACES[o.a].city); this.offers.push(this.trip(rnd(Object.keys(KINDS)), near ? rnd(PLACES.filter((p) => !p.city)).i : rnd(PLACES).i)); this.dirty = true; } }
  suit(q) { // everyone finds something their vehicle can do, starting close by
    const p = this.pos(q); if (!p || q.job) return; const near = (o) => Math.hypot(PLACES[o.a].x - p.x, PLACES[o.a].z - p.z); if (this.offers.filter((o) => o.by !== q.id && (!o.veh || o.veh.includes(q.veh)) && near(o) < 620).length >= 2) return;
    const a = PLACES.map((P) => [Math.hypot(P.x - p.x, P.z - p.z), P.i]).sort((x, y) => x[0] - y[0]).slice(0, 3); this.offers.push(this.trip(rnd(Object.keys(KINDS).filter((k) => !KINDS[k].veh || KINDS[k].veh.includes(q.veh))), rnd(a)[1])); if (this.offers.length > 30) { const i = this.offers.findIndex((o) => !o.by && !o.gov); this.offers.splice(i, 1); } this.dirty = true;
  }
  back(o) { if (o.by && !this.room.p.has(o.by)) return; this.offers.unshift({ ...o, ends: Date.now() + 240000 }); this.dirty = true; }
  done(q) {
    const { o, until } = q.job, now = Date.now(), quick = now < until, gross = o.pay * (quick ? 1.2 : 1) * (now < this.boom ? 1.3 : 1), cut = o.by ? 0 : gross * (this.tax / 100), net = Math.round(gross - cut); this.fund += cut; this.add(q, net); q.job = null; q.jobs++;
    this.say(q, `Job done. You earned ${money(net)}${quick ? ' with a bonus for speed' : ''}${cut > 1 ? `, after ${this.tax}% tax` : ''}`); if (o.by) { const b = this.room.p.get(o.by); if (b) this.say(b, `${q.name} finished the job you posted`); } this.me(q); this.dirty = true;
  }
  // ---- once or a few times a second ----
  tick(now) {
    if (now - this.at < 200) return; const dt = (now - this.at) / 1000; this.at = now; this.stock();
    this.each((q) => {
      const p = this.pos(q); if (!p) return;
      if (q.job) { const j = q.job, T = PLACES[j.stage ? j.o.b : j.o.a]; if (Math.hypot(p.x - T.x, p.z - T.z) < NEAR && p.v < 4) { if (j.stage) this.done(q); else { j.stage = 1; const B = PLACES[j.o.b]; j.until = now + (Math.hypot(B.x - T.x, B.z - T.z) / 8.5) * 1000 + 25000; this.say(q, `Picked up. Take it to ${B.name}`); this.me(q); } } }
      if (q.rite) this.give(q, p, now, dt);
      if (!q.rite && (q.hp < 100 || q.vhp < 100) && now - q.hurt > 6000) { const a = Math.round(q.hp / 10), b = Math.round(q.vhp / 10); q.hp = Math.min(100, q.hp + 8 * dt); q.vhp = Math.min(100, q.vhp + 5 * dt); if (Math.round(q.hp / 10) !== a || Math.round(q.vhp / 10) !== b) { this.me(q); this.dirty = true; } }
    });
    if (now - this.pay > 60000) { this.pay = now; this.each((q) => { const r = [0, 25, 90][q.ward]; let s = r; if (this.cm === q.id && this.fund >= 60) { this.fund -= 60; s += 60; this.dirty = true; } if (s) { this.add(q, s); this.me(q); } }); }
    this.vote(now); if (this.dirty && now - this.sent > 240) { this.dirty = false; this.sent = now; this.room.all(this.state()); }
  }
  // ---- earning a power ----
  // Nobody is handed one. You must have worked for it, and then stand in the light
  // while it takes everything you own and very nearly your life. After that it is yours for good.
  short(q, i) { const P = POWERS[i]; return q.pows.includes(i) ? 'You already have this power' : q.jobs < P.jobs ? `${P.name} asks for ${P.jobs} finished jobs. You have done ${q.jobs}.` : q.money < P.cost ? `${P.name} asks for a sacrifice of at least ${money(P.cost)}. You have ${money(q.money)}.` : ''; }
  give(q, p, now, dt) {
    const i = q.rite.i, P = POWERS[i]; if (!p.foot || Math.hypot(p.x - P.x, p.z - P.z) > 4.5) { q.rite = null; q.hurt = now; this.say(q, 'You stepped out of the light. The power is gone for now.'); return this.me(q); }
    q.hp = Math.max(1, q.hp - (99 / (RITE / 1000)) * dt); if (now < q.rite.at) return this.me(q);
    q.rite = null; q.hp = 1; q.hurt = now - 4000; q.money = 0; q.ward = 0; q.pass = false; q.pows = [...q.pows, i].sort(); q.pw = i; this.news(`${q.name} gave up everything and earned the power of ${P.name}`); this.me(q); this.room.all({ t: 'veh', ...this.room.info(q) }, q); this.dirty = true;
  }
  // ---- the election ----
  vote(now) {
    const E = this.elect; if (!E || now < E.at) return; this.dirty = true;
    if (E.phase === 'stand') { if (!E.c.length) { this.elect = null; return this.news('Nobody stood for election'); } if (E.c.length === 1) return this.win(E.c[0]); E.phase = 'vote'; E.at = now + 30000; return this.news('Voting is open. Press P and choose Government'); }
    const n = E.c.map((i) => [i, Object.values(E.v).filter((x) => x === i).length]), top = Math.max(...n.map((x) => x[1])); if (!n.length) { this.elect = null; return; } this.win(rnd(n.filter((x) => x[1] === top))[0]);
  }
  win(id) { this.elect = null; this.cm = id; this.since = Date.now(); this.dirty = true; this.news(`${this.room.p.get(id)?.name || 'Someone'} is the new Chief Minister`); }
  // ---- requests ----
  msg(q, m) {
    const now = Date.now(), p = this.pos(q), say = (s) => this.say(q, s);
    if (m.t === 'job') {
      if (m.a === 'take') { if (q.job) return say('Finish your present job first'); const o = this.offers.find((x) => x.id === int(m.id, 0, 1e9)); if (!o) return say('That job has gone'); if (o.by === q.id) return say('You posted this job yourself'); if (o.veh && !o.veh.includes(q.veh)) return say('This job needs another kind of vehicle'); this.offers = this.offers.filter((x) => x !== o); q.job = { o, stage: 0, until: 0 }; say(`Go to ${PLACES[o.a].name} for the pick-up`); this.me(q); this.stock(); this.dirty = true; }
      else if (m.a === 'drop' && q.job) { this.back(q.job.o); q.job = null; this.me(q); }
      else if (m.a === 'post') { const a = int(m.from, 0, PLACES.length - 1), b = int(m.to, 0, PLACES.length - 1), pay = int(m.pay, 50, 20000), k = KINDS[m.k] ? m.k : 'dak'; if (a === b) return say('Choose two different places'); if (q.money < pay) return say('You do not have that much money'); if (this.offers.filter((o) => o.by === q.id).length >= 3) return say('You already have three jobs on the board'); this.add(q, -pay); this.offers.unshift({ id: this.no++, k, a, b, pay, veh: null, by: q.id, ends: 0 }); this.news(`${q.name} is hiring: ${KINDS[k].name}, ${money(pay)}`); this.me(q); this.dirty = true; }
      else if (m.a === 'cancel') { const o = this.offers.find((x) => x.id === int(m.id, 0, 1e9) && x.by === q.id); if (o) { this.offers = this.offers.filter((x) => x !== o); this.add(q, o.pay); this.me(q); this.dirty = true; } }
    } else if (m.t === 'buy') {
      if (m.w === 'home') { const C = CITIES[int(m.i, 0, 2)]; if (C.i <= q.ward) return; if (q.money < C.price) return say(`A home in ${C.name} costs ${money(C.price)}`); if (!p || wardAt(p.x, p.z, 45) !== C.i) return say(`Drive to ${C.name} to buy a home there`); this.add(q, -C.price); q.ward = C.i; if (C.i === 2) q.pass = true; this.news(`${q.name} has moved to ${C.name}`); this.me(q); this.dirty = true; }
      else if (m.w === 'pass') { if (q.pass) return say('You already have a pass'); if (!p || !GATES.some((g) => g.c === 2 && Math.hypot(p.x - g.x, p.z - g.z) < 70)) return say('Passes are sold by the guards at the gates of Palm Heights'); if (q.money < PASS) return say(`A pass costs ${money(PASS)}. You have ${money(q.money)}.`); this.add(q, -PASS); q.pass = true; this.me(q); say('Here is your pass. It never runs out. Welcome to Palm Heights.'); }
      else if (m.w === 'up') {
        const i = int(m.n, 0, UPS.length - 1), U = UPS[i], have = fit(q.ups[q.veh])[U.id], cost = U.price[have]; if (cost === undefined || U.not?.includes(q.veh)) return; if (!p || !GARAGES.some((g) => Math.hypot(p.x - g.x, p.z - g.z) < 24)) return say('Bring the vehicle to a garage first'); if (q.money < cost) return say(`That costs ${money(cost)}`);
        this.add(q, -cost); const s = [...q.ups[q.veh]]; s[i] = String(have + 1); q.ups[q.veh] = s.join(''); this.me(q); this.room.all({ t: 'veh', ...this.room.info(q) }, q); q.sock.send(JSON.stringify({ t: 'fitted', n: i }));
      } else if (m.w === 'arm') { const A = Object.hasOwn(ARMS, m.id) && ARMS[m.id]; if (!A || q.arms.includes(m.id)) return; if (!p || !GARAGES.some((g) => Math.hypot(p.x - g.x, p.z - g.z) < 24)) return say('Go to a garage to buy weapons'); if (q.money < A.price) return say(`That costs ${money(A.price)}`); this.add(q, -A.price); q.arms.push(m.id); this.me(q); say(`${A.n} bought`);
      } else if (m.w === 'ride') { if (q.money < 100) return say('A lift home costs ₹100'); this.add(q, -100); this.me(q); q.sock.send(JSON.stringify({ t: 'home', w: q.ward })); }
    } else if (m.t === 'give') { const o = this.room.p.get(int(m.id, 0, 99)), n = int(m.n, 1, MOST); if (!o || o === q) return; if (q.money < n) return say('You do not have that much money'); this.add(q, -n); this.add(o, n); this.me(q); this.me(o); this.say(o, `${q.name} sent you ${money(n)}`); say(`Sent ${money(n)} to ${o.name}`); }
    else if (m.t === 'elect') {
      const E = this.elect; if (m.a === 'call') { if (E) return; if (this.cm && this.cm !== q.id && now - this.since < LAW.term) return say('The Chief Minister still has time left in office'); const solo = this.room.p.size === 1; this.elect = { phase: 'stand', at: now + (solo ? 3000 : 25000), c: [q.id], v: {} }; if (!solo) this.news(`${q.name} has called an election. Press P to stand against them`); }
      else if (m.a === 'stand' && E?.phase === 'stand' && !E.c.includes(q.id)) { E.c.push(q.id); this.news(`${q.name} is standing for Chief Minister`); } else if (m.a === 'vote' && E?.phase === 'vote' && E.c.includes(int(m.id, 0, 99))) { E.v[q.id] = int(m.id, 0, 99); if (Object.keys(E.v).length >= this.room.p.size) E.at = now; } this.dirty = true;
    } else if (m.t === 'cm' && this.cm === q.id) {
      const spend = (n) => { if (this.fund < n) { say(`The treasury needs ${money(n)} for that`); return false; } this.fund -= n; this.dirty = true; return true; };
      if (m.a === 'tax') { this.tax = int(m.n, 0, LAW.tax); this.news(`Tax on work is now ${this.tax}%`); this.dirty = true; } else if (m.a === 'guns') { this.guns = !!m.on; this.news(this.guns ? 'Weapons are allowed again' : 'The Chief Minister has banned weapons'); this.dirty = true; }
      else if (m.a === 'boom' && spend(LAW.boom)) { this.boom = now + 240000; this.news('Work grant: every job pays 30% more for four minutes'); }
      else if (m.a === 'relief') { const L = [...this.room.p.values()].filter((o) => o.ward === 0); if (!L.length) return say('Nobody lives in the Old Quarter just now'); if (spend(LAW.relief)) { for (const o of L) { this.add(o, LAW.relief / L.length); this.me(o); } this.news(`Relief money paid to ${L.length} in the Old Quarter`); } }
      else if (m.a === 'work' && spend(LAW.work)) { const o = this.trip('dak', rnd(PLACES).i); o.pay = LAW.work; o.gov = 1; this.offers.unshift(o); this.news(`Government work on the board: ${money(LAW.work)}`); }
    } else if (m.t === 'hit') {
      const H = Object.hasOwn(HURT, m.w) && HURT[m.w], o = this.room.p.get(int(m.id, 0, 99)), b = o && this.pos(o); if (!H || !o || o === q || !p || !b || now - q.hitAt < H[1] || now < o.safe) return; if (!this.guns && m.w !== 'fist') return; if (m.w === 'beam' && q.pw !== 1) return; if (m.w === 'slam' && !q.pows.some((i) => i > 0)) return; if (ARMS[m.w] && (!p.foot || !q.arms.includes(m.w))) return; if (Math.hypot(p.x - b.x, p.z - b.z) > H[2] + 8) return;
      const D = H[0] * int(m.n ?? 1, 1, ARMS[m.w]?.pellets || 1); q.hitAt = now; o.hurt = now; this.dirty = true; const k = b.foot ? 'hp' : 'vhp'; o[k] -= b.foot ? D : (D * 0.6) / (1 + fit(o.ups[o.veh]).armour * 0.6);
      if (o[k] <= 0) { const n = Math.min(1000, Math.round(o.money * 0.1)); this.add(o, -n); this.add(q, n); o.hp = o.vhp = 100; o.safe = now + 9000; this.room.all({ t: 'down', id: o.id, by: q.id, foot: b.foot }); this.news(`${q.name} knocked out ${o.name}${n ? ` and took ${money(n)}` : ''}`); this.me(q); } this.me(o);
    } else if (m.t === 'power') {
      const i = int(m.i, -1, 2); if (m.a === 'use' && i !== q.pw && (i < 0 || q.pows.includes(i))) { q.pw = i; this.me(q); this.room.all({ t: 'veh', ...this.room.info(q) }, q); this.dirty = true; }
      else if (m.a === 'claim' && i >= 0 && !q.rite) { const P = POWERS[i], no = this.short(q, i); if (!p?.foot || Math.hypot(p.x - P.x, p.z - P.z) > 4.5) return say('Stand in the light first'); if (no) return say(no); q.rite = { i, at: now + RITE }; this.me(q); this.news(`${q.name} is giving up everything for ${P.name}`); }
    } else if (m.t === 'ouch' && now - q.guardAt > 350 && now > q.safe && p) { // shot by the guards of Palm Heights, as this player's own game saw it
      q.guardAt = now; q.hurt = now; const k = p.foot ? 'hp' : 'vhp'; q[k] -= p.foot ? 11 : 4; this.dirty = true; if (q[k] <= 0) { const n = Math.round(q.money * 0.05); this.add(q, -n); q.hp = q.vhp = 100; q.safe = now + 9000; this.room.all({ t: 'down', id: q.id, by: 0, foot: p.foot }); this.news(`${q.name} was shot down by the guards of ${CITIES[2].name}`); } this.me(q);
    }
    else if (m.t === 'park' && Array.isArray(m.p) && Array.isArray(m.q)) { q.park = { p: m.p.slice(0, 3).map(Number), q: m.q.slice(0, 4).map(Number) }; if (![...q.park.p, ...q.park.q].every(Number.isFinite)) q.park = null; else this.room.all({ t: 'park', id: q.id, ...q.park }, q); }
    else if ((m.t === 'shot' || m.t === 'slam' || m.t === 'line' || m.t === 'npc' || m.t === 'beam') && now - (q[m.t] || 0) > 50) { q[m.t] = now; const v = Array.isArray(m.p) ? m.p.slice(0, 6).map((x) => Math.round(Number(x) * 100) / 100) : null; if (!v || v.every(Number.isFinite)) this.room.all({ t: m.t, id: q.id, p: v, w: int(m.w, 0, 9) }, q); }
  }
}
