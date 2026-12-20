import { CITIES, PLACES, GARAGES, GATES, KINDS, PASS, POWERS, wardAt } from './city.js';
import { UPS, fit, rupees } from './shop.js';
import { SPECS, ORDER, PAINTS, NEED } from './specs.js';
import { ARMS } from './arms.js';

// The player's side of money, work, government, homes, garage and powers: keeps
// what the server last said and draws the board that opens with P. It changes
// nothing by itself; every button only asks the server.
const $ = (id) => document.getElementById(id), el = (t, txt, o = {}) => { const e = document.createElement(t); if (txt !== undefined) e.textContent = txt; Object.assign(e, o); return e; };
const far = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 10) * 10 + ' m'), mins = (ms) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor((Math.max(0, ms) / 1000) % 60)).padStart(2, '0')}`;
const TABS = [['work', 'Work'], ['gov', 'Government'], ['home', 'Home and money'], ['garage', 'Garage'], ['arms', 'Weapons'], ['power', 'Powers']];

export class Life {
  // h: send(o), id(), name(id), people() -> [[id, name]], veh(), paint(), pos(), now(), way(x, z, name), swap(veh), colour(i)
  constructor(h) {
    this.h = h; this.me = { m: 500, w: 0, u: {}, g: ['pistol'], hp: 100, vhp: 100, pw: -1, p: [], s: false, j: 0, job: null }; this.w = { cm: 0, tax: 10, guns: true, fund: 0, boom: 0, since: 0, of: [], el: null, who: [] }; this.tab = 'work'; this.way = null; this.box = $('panel'); this.build();
  }
  get open() { return !this.box.hidden; }
  show(on, tab) { this.box.hidden = !on; if (on) { if (tab) this.tab = tab; this.key = ''; this.draw(); } else document.activeElement?.blur(); }
  ward(id) { return this.w.who.find((x) => x[0] === id)?.[1] ?? 0; }
  // where the player should be heading: a job first, then their own mark on the map
  goal() { const j = this.me.job; if (this.way) return this.way; if (j) { const p = PLACES[j.stage ? j.b : j.a]; return { x: p.x, z: p.z, name: p.name, job: j }; } return this.way; }
  nearGarage() { const p = this.h.pos(); let b = 1e9, g = null; for (const q of GARAGES) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < b) { b = d; g = q; } } return { d: b, g }; }
  build() {
    const tabs = this.box.querySelector('nav'); for (const [k, n] of TABS) { const b = el('button', n, { type: 'button' }); b.dataset.k = k; b.onclick = () => { this.tab = k; this.key = ''; this.draw(); }; tabs.append(b); } $('pclose').onclick = () => this.h.close();
    // the form for posting work is built once, so it keeps what is typed while the lists change
    const f = (this.form = el('form', undefined, { className: 'post' })), sel = (label, list) => { const l = el('label', label), s = el('select'); for (const [v, n] of list) s.append(el('option', n, { value: v })); l.append(s); f.append(l); return s; };
    f.append(el('h3', 'Give someone work')); const k = sel('Work', Object.entries(KINDS).map(([v, K]) => [v, K.name])), a = sel('From', PLACES.map((p) => [p.i, p.name])), b = sel('To', PLACES.map((p) => [p.i, p.name])); b.value = 9; const l = el('label', 'Pay in rupees'), pay = el('input', undefined, { type: 'number', min: 50, max: 20000, value: 200 }); l.append(pay); f.append(l, el('button', 'Post this job', { type: 'submit' }), el('small', 'The pay leaves your pocket now. Anyone on this server can take the job.')); f.onsubmit = (e) => { e.preventDefault(); this.h.send({ t: 'job', a: 'post', k: k.value, from: +a.value, to: +b.value, pay: +pay.value }); };
    const g = (this.giveF = el('form', undefined, { className: 'post' })); g.append(el('h3', 'Send money')); const gl = el('label', 'To'), gs = (this.gs = el('select')), al = el('label', 'Rupees'), am = el('input', undefined, { type: 'number', min: 1, value: 100 }); gl.append(gs); al.append(am); g.append(gl, al, el('button', 'Send', { type: 'submit' })); g.onsubmit = (e) => { e.preventDefault(); if (gs.value) this.h.send({ t: 'give', id: +gs.value, n: +am.value }); };
  }
  draw() {
    if (!this.open) return; const p = this.h.pos(), gar = this.nearGarage(), here = wardAt(p.x, p.z, 45), k = JSON.stringify([this.tab, this.me, this.w, gar.d < 24, here, this.h.people(), this.h.veh(), this.h.paint(), this.w.el && Math.ceil((this.w.el.at - this.h.now()) / 1000)]); if (k === this.key) return; this.key = k;
    for (const b of this.box.querySelectorAll('nav button')) b.setAttribute('aria-pressed', b.dataset.k === this.tab); $('pmoney').textContent = `${rupees(this.me.m)}, ${CITIES[this.me.w].name}`; const B = $('pbody'); const top = B.scrollTop; B.textContent = ''; this[this.tab](B, p, gar, here); B.scrollTop = top;
  }
  btn(txt, on, o = {}) { const b = el('button', txt, { type: 'button', ...o }); b.onclick = on; return b; }
  row(L, title, info, ...side) { const r = el('li'), t = el('div'); t.append(el('b', title), el('span', info)); r.append(t, ...side.filter(Boolean)); L.append(r); return r; }
  // ---- tabs ----
  work(B, p) {
    const j = this.me.job, send = this.h.send; if (j) { const A = PLACES[j.a], C = PLACES[j.b], c = el('div', undefined, { className: 'now' }); c.append(el('h3', KINDS[j.k].name), el('p', j.stage ? `Take it to ${C.name}, ${far(Math.hypot(C.x - p.x, C.z - p.z))} away. Stop inside the light.` : `Go to ${A.name} for the pick-up, ${far(Math.hypot(A.x - p.x, A.z - p.z))} away. Then take it to ${C.name}.`), this.btn('Give up this job', () => send({ t: 'job', a: 'drop' }))); B.append(c); }
    const L = el('ul'), v = this.h.veh(); B.append(el('h3', 'Work on the board'), L);
    const ok = (o) => !o.veh || o.veh.includes(v), gone = (o) => Math.hypot(PLACES[o.a].x - p.x, PLACES[o.a].z - p.z); for (const o of [...this.w.of].sort((x, y) => (ok(y) ? 1 : 0) - (ok(x) ? 1 : 0) || gone(x) - gone(y))) { const A = PLACES[o.a], C = PLACES[o.b], mine = o.by === this.h.id(), can = !o.veh || o.veh.includes(v); this.row(L, KINDS[o.k].name, `${A.name} to ${C.name}, ${far(Math.hypot(C.x - A.x, C.z - A.z))}. ${o.by ? `From ${mine ? 'you' : this.h.name(o.by)}` : o.gov ? 'From the government' : `Pick-up ${far(Math.hypot(A.x - p.x, A.z - p.z))} away`}${o.veh ? `. Needs: ${o.veh.map((x) => SPECS[x].name).join(' or ')}` : ''}`, el('strong', rupees(o.pay)), mine ? this.btn('Take back', () => send({ t: 'job', a: 'cancel', id: o.id })) : this.btn('Take', () => send({ t: 'job', a: 'take', id: o.id }), { disabled: !!j || !can })); }
    B.append(this.form);
  }
  gov(B) {
    const w = this.w, me = this.h.id(), E = w.el, send = this.h.send, now = this.h.now(), cm = w.cm ? (w.cm === me ? 'You are' : `${this.h.name(w.cm)} is`) : 'Nobody is';
    B.append(el('h3', `${cm} Chief Minister`), el('p', `Tax on work is ${w.tax}%. The treasury holds ${rupees(w.fund)}. Weapons are ${w.guns ? 'allowed' : 'banned'}.${w.boom > now ? ` The work grant runs for another ${mins(w.boom - now)}.` : ''}`));
    if (E) { const L = el('ul'); B.append(el('h3', E.phase === 'stand' ? `Election: ${mins(E.at - now)} left to stand` : `Voting: ${mins(E.at - now)} left`), L); E.c.forEach((id, i) => this.row(L, id === me ? 'You' : this.h.name(id), E.phase === 'vote' ? `${E.n[i]} ${E.n[i] === 1 ? 'vote' : 'votes'}` : `Lives in ${CITIES[this.ward(id)].name}`, E.phase === 'vote' && this.btn('Vote', () => send({ t: 'elect', a: 'vote', id })))); if (E.phase === 'stand' && !E.c.includes(me)) B.append(this.btn('Stand for election', () => send({ t: 'elect', a: 'stand' }), { className: 'main' })); }
    else if (w.cm !== me) { const left = w.cm ? w.since + 480000 - now : 0; B.append(this.btn(left > 0 ? `Next election in ${mins(left)}` : 'Call an election', () => send({ t: 'elect', a: 'call' }), { className: 'main', disabled: left > 0 }), el('p', 'You stand for Chief Minister when you call it. Others get 25 seconds to stand too, then everyone votes.')); }
    if (w.cm === me) {
      B.append(el('h3', 'Tax on work')); const t = el('div', undefined, { className: 'picks' }); for (const n of [0, 5, 10, 20, 30]) { const b = this.btn(n + '%', () => send({ t: 'cm', a: 'tax', n })); b.setAttribute('aria-pressed', n === w.tax); t.append(b); } B.append(t);
      const L = el('ul'); B.append(el('h3', 'Your orders'), L); this.row(L, 'Work grant', 'Every job pays 30% more for four minutes', el('strong', rupees(800)), this.btn('Order', () => send({ t: 'cm', a: 'boom' }), { disabled: w.fund < 800 })); this.row(L, 'Relief money', 'Shared among everyone living in the Old Quarter', el('strong', rupees(500)), this.btn('Order', () => send({ t: 'cm', a: 'relief' }), { disabled: w.fund < 500 })); this.row(L, 'Government work', 'Puts a well-paid job on the board', el('strong', rupees(600)), this.btn('Order', () => send({ t: 'cm', a: 'work' }), { disabled: w.fund < 600 })); this.row(L, 'Weapons', w.guns ? 'Everyone may carry a gun' : 'Nobody may use a gun', this.btn(w.guns ? 'Ban them' : 'Allow them', () => send({ t: 'cm', a: 'guns', on: !w.guns })));
    }
  }
  home(B, p, gar, here) {
    const L = el('ul'), send = this.h.send; B.append(el('h3', 'Where you live'), L); for (const C of CITIES) { const on = C.i === this.me.w; this.row(L, C.name, `${C.cls}. ${['Cheap and crowded. No income from property.', 'Earns you ₹25 a minute.', 'Earns you ₹90 a minute.'][C.i]}`, el('strong', on ? 'Your home' : C.i < this.me.w ? '' : rupees(C.price)), !on && C.i > this.me.w && this.btn(here === C.i ? 'Buy a home' : 'Show the way', () => (here === C.i ? send({ t: 'buy', w: 'home', i: C.i }) : this.h.way(C.x, C.z, C.name)), { disabled: here === C.i && this.me.m < C.price })); }
    B.append(this.btn('Ride home for ₹100', () => send({ t: 'buy', w: 'ride' }), { className: 'main', disabled: this.me.m < 100 })); const P = this.h.people(); const v = this.gs.value; this.gs.textContent = ''; for (const [id, n] of P) this.gs.append(el('option', n, { value: id })); if (v) this.gs.value = v; if (P.length) B.append(this.giveF);
  }
  garage(B, p, gar) {
    const here = gar.d < 24, v = this.h.veh(), S = SPECS[v], f = fit(this.me.u[v]), L = el('ul'); B.append(el('h3', `${S.name}, ${S.kind}`)); if (!here) B.append(el('p', `The nearest garage is ${far(gar.d)} away. Parts can only be fitted there.`), this.btn('Show the way', () => this.h.way(gar.g.x, gar.g.z, 'Garage'), { className: 'main' })); B.append(L);
    UPS.forEach((U, i) => { if (U.not?.includes(v)) return; const have = f[U.id], cost = U.price[have]; this.row(L, U.name, `${U.info}.${U.price.length > 1 ? ` Stage ${have} of ${U.price.length}` : ''}`, el('strong', cost === undefined ? 'Fitted' : rupees(cost)), cost !== undefined && this.btn('Fit', () => this.h.send({ t: 'buy', w: 'up', n: i }), { disabled: !here || this.me.m < cost })); });
    const P = el('div', undefined, { className: 'sw' }); PAINTS.forEach((c, i) => { const b = this.btn('', () => this.h.colour(i), { ariaLabel: `Colour ${i + 1}`, disabled: !here }); b.style.background = '#' + c.toString(16).padStart(6, '0'); b.setAttribute('aria-pressed', i === this.h.paint()); P.append(b); }); B.append(el('h3', 'Paint, free'), P);
    const V = el('div', undefined, { className: 'picks' }); for (const id of ORDER) { const shut = !this.me.all && NEED[id] > (this.me.j || 0), b = this.btn(shut ? `${SPECS[id].name}: ${NEED[id]} jobs` : SPECS[id].name, () => this.h.swap(id), { disabled: !here || shut }); b.setAttribute('aria-pressed', id === v); V.append(b); } B.append(el('h3', 'Take out another vehicle. Finished jobs open new ones'), V);
  }
  arms(B, p, gar) {
    const here = gar.d < 24, L = el('ul'); B.append(el('p', `You carry weapons yourself, on foot. Get out, then press the number to take one out and the same number to put it away.${this.w.guns ? '' : ' The Chief Minister has banned weapons for now.'}`)); if (!here) B.append(el('p', `Garages sell them. The nearest is ${far(gar.d)} away.`), this.btn('Show the way', () => this.h.way(gar.g.x, gar.g.z, 'Garage'), { className: 'main' })); B.append(L);
    Object.entries(ARMS).forEach(([id, A], i) => { const own = this.me.g.includes(id); this.row(L, `${i + 1}. ${A.n}`, `${A.sub}. ${A.mag} rounds, reaches ${A.reach} m.`, el('strong', own ? 'Yours' : rupees(A.price)), !own && this.btn('Buy', () => this.h.send({ t: 'buy', w: 'arm', id }), { disabled: !here || this.me.m < A.price })); });
  }
  power(B) {
    const L = el('ul'), me = this.me; B.append(el('p', 'A power is never handed over. Work first, then stand in its light and give up all your money, your home and nearly your life. After that it is yours for good, and a second power never replaces the first. Hold Tab to change between them.'), L);
    POWERS.forEach((P, i) => { const own = me.p.includes(i), on = me.pw === i; this.row(L, P.name, own ? `${P.what}. Yours for good.` : `${P.what}. ${P.hint}. Asks for ${P.jobs} finished jobs (you have ${me.j}) and at least ${rupees(P.cost)}.`, own ? this.btn(on ? 'Take it off' : 'Put it on', () => this.h.send({ t: 'power', a: 'use', i: on ? -1 : i })) : this.btn('Show the way', () => this.h.way(P.x, P.z, P.name))); });
    const G = GATES.find((g) => g.grand), Z = el('ul'); B.append(el('h3', 'Palm Heights'), Z); this.row(Z, 'Pass to the rich city', me.s ? 'You have one. The guards let you through.' : 'The guards turn everyone else away, also in the air. A job that leads there lets you in while it lasts.', el('strong', me.s ? 'Yours' : rupees(PASS)), !me.s && this.btn('Show the way', () => this.h.way(G.x, G.z + 12, 'Great gate')));
  }
}
