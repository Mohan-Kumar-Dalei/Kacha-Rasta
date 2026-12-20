import { gunShape } from './guns.js';
import { SPECS, ORDER, PAINTS, NEED, jobsOf } from './specs.js';
import { TIMES } from './sky.js';
import { HALF, N, SIZE, TRAILS } from './worldgen.js';
import { AVE, CITIES, CW, CD, NS, EW, LOTS, PLACES, KINDS } from './city.js';
import { rupees } from './shop.js';
import { CHARS } from './people.js';

export const $ = (id) => document.getElementById(id);
const el = (t, txt, o = {}) => { const e = document.createElement(t); if (txt !== undefined) e.textContent = txt; Object.assign(e, o); return e; };
export const clock = (ms) => `${Math.floor(ms / 60000)}:${((ms / 1000) % 60).toFixed(1).padStart(4, '0')}`;

const KEYS = [['Driving', [['W S', 'Forward, brake and reverse'], ['A D', 'Steer'], ['Space', 'Handbrake'], ['G', 'Automatic or manual gears'], ['Shift Q', 'Manual: gear up, gear down (N and R below 1)'], ['V', 'Four-wheel drive on or off'], ['Z', 'Diff lock on or off'], ['X', 'Low range on or off'], ['F', 'Attach the winch, press again to release'], ['R', 'Set the vehicle upright'], ['C', 'Change camera, also from the driver’s seat'], ['H', 'Horn'], ['L', 'Lights'], ['E', 'Get out']]],
  ['On foot', [['W A S D', 'Walk'], ['Shift', 'Run'], ['Space', 'Jump'], ['E', 'Get in your vehicle'], ['R', 'Call your vehicle, or reload the weapon in your hand'], ['Q', 'Hold for the weapon wheel, point with the mouse, let go'], ['Tab', 'Hold for the power wheel'], ['1 2 3 4 5', 'Pistol, submachine gun, shotgun, rifle, sniper rifle. Press again to put it away'], ['Click', 'Shoot, or punch with empty hands'], ['Right click', 'Aim closely, and click to shoot while you hold it']]],
  ['THREADLINE', [['F', 'Hold to swing from a line, let go on the way up. The right mouse button does the same'], ['Q', 'Tap: zip to the ledge you look at, then Space to launch off it'], ['Space', 'Hold on the ground for a high jump. In the air, pull forward on two lines'], ['W Shift', 'Into a wall: run up it. Along a wall: run along it'], ['C', 'Dive in the air, slide on the ground'], ['X', 'Somersault'], ['G', 'Pull the vehicle or person you look at to you, even from far away, and lift it. Click throws it, G puts it down'], ['Click', 'A punch that sends vehicles flying']]],
  ['SKYWARD', [['F', 'Fly, or stop flying'], ['Shift', 'Fly fast. In the air without flying, glide'], ['Space', 'Hold on the ground for a great leap. Press it again in the air for a wave and the highest jump. While flying, every press is a wave that shoots you forward'], ['Right click', 'Hold to burn with your eyes'], ['G', 'Lift the vehicle or person in front of you. Click throws it, G puts it down'], ['Click', 'A punch that sends vehicles flying'], ['Q', 'Tap: slam down from the air'], ['X', 'Somersault']]],
  ['VOLT', [['Shift', 'Run like lightning'], ['F', 'Shake the ground'], ['Space', 'Hold on the ground for a high jump. Press it again in the air for a wave and the highest jump'], ['G', 'Lift the vehicle or person in front of you. Click throws it, G puts it down'], ['Click', 'A punch that sends vehicles flying'], ['C', 'Slide']]],
  ['Everywhere', [['P', 'City board: work, money, government, garage'], ['M', 'Map. Click any place for a line along the roads to it'], ['T', 'Chat'], ['J', 'Join a race'], ['N', 'Sound on or off'], ['Mouse', 'Look around, no button needed. Wheel to zoom'], ['Esc', 'This page']]]];

export class UI {
  constructor() { this.tags = new Map(); this.say = $('say'); this.noteT = 0; }

  menu(st, on) {
    const press = (box, v) => [...box.querySelectorAll('button')].forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(v)));
    for (const id of ORDER) { const b = el('button', undefined, { type: 'button' }); b.dataset.v = id; b.append(el('img', undefined, { src: `/cars/pics/${id}.webp`, alt: '', loading: 'lazy' }), el('b', SPECS[id].name), el('span', SPECS[id].kind)); b.onclick = () => { if (st.veh === id) return; st.veh = id; this.locks(); on.veh(); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }; $('vehs').append(b); }
    $('vehs').onwheel = (e) => { $('vehs').scrollLeft += e.deltaY + e.deltaX; e.preventDefault(); e.stopPropagation(); };
    addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.code]; if (!d || $('menu').hidden || document.activeElement?.tagName === 'INPUT') return; const L = [...$('vehs').children], i = L.findIndex((b) => b.dataset.v === st.veh); L[(i + d + L.length) % L.length].click(); });
    const show = (p) => { const s = $('side'), shut = !s.hidden && s.dataset.p === p; s.hidden = shut; s.dataset.p = p; for (const b of $('tabs').children) b.setAttribute('aria-expanded', !shut && b.dataset.p === p); }; for (const b of $('tabs').children) { b.setAttribute('aria-expanded', false); b.onclick = () => show(b.dataset.p); } if (st.room) show('rooms');
    const who = $('driver'), face = () => { who.textContent = ''; const step = (d, t, l) => Object.assign(el('button', t, { type: 'button', ariaLabel: l }), { onclick: () => { st.who = (st.who + d + CHARS.length) % CHARS.length; face(); on.who(); } }), m = el('span'); m.append(el('small', 'Driver'), el('b', CHARS[st.who]?.name || CHARS[0].name)); who.append(step(-1, '‹', 'Previous driver'), m, step(1, '›', 'Next driver')); }; this.face = face; face();
    this.locks = () => { const j = jobsOf(st); if (NEED[st.veh] <= j) st.own = st.veh; for (const b of $('vehs').children) { const n = NEED[b.dataset.v], k = n > j; b.dataset.lock = k ? 1 : ''; b.lastChild.textContent = k ? `Locked: ${n} ${n === 1 ? 'job' : 'jobs'}` : SPECS[b.dataset.v].kind; } press($('vehs'), st.veh); this.spec(st, on); this.ready(st); }; this.locks();
    const set = (box, list, key, fn) => { for (const [v, n] of list) { const b = el('button', n, { type: 'button' }); b.dataset.v = v; b.onclick = () => { st[key] = v; press(box, v); fn(); }; box.append(b); } press(box, st[key]); };
    set($('times'), Object.entries(TIMES).map(([k, v]) => [k, v.name]), 'time', on.time);
    set($('quals'), [['auto', 'Auto'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']], 'qual', on.qual);
    this.account(st, on); $('name').value = st.name; $('room').value = st.room || '';
    const tab = (t) => { for (const b of document.querySelectorAll('#rooms [data-tab]')) b.setAttribute('aria-pressed', b.dataset.tab === t); $('pub').hidden = t !== 'pub'; $('prv').hidden = t !== 'prv'; }; for (const b of document.querySelectorAll('#rooms [data-tab]')) b.onclick = () => tab(b.dataset.tab); if (st.room) tab('prv');
    const name = () => { st.name = $('name').value.trim() || 'Driver'; document.activeElement?.blur(); }, code = () => { const c = $('room').value.trim().toUpperCase(); if (!c) return $('room').focus(); name(); on.go({ room: c, must: 1 }); };
    $('mkpub').onclick = () => { name(); on.go({ make: 1, pub: 1 }); }; $('mkprv').onclick = () => { name(); on.go({ make: 1 }); }; $('joinprv').onclick = code; $('room').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); code(); } }; this.pick = (c) => { name(); on.go({ room: c, must: 1 }); };
    $('go').onsubmit = (e) => { e.preventDefault(); name(); on.go({ quick: 1 }); };
  }
  account(st, on) {
    const box = $('acct'), draw = (msg = '') => {
      box.querySelectorAll(':scope > div').forEach((x) => x.remove()); const d = el('div'); box.append(d);
      if (st.acct) { d.append(el('p', `Signed in as ${st.acct.name}. Your progress is kept on the game server.`), Object.assign(el('button', 'Sign out', { type: 'button' }), { onclick: () => { on.out(); this.locks(); draw(); } })); $('name').value = st.name = st.acct.name; $('name').disabled = true; return; }
      $('name').disabled = false; const n = el('input', undefined, { placeholder: 'Account name', maxLength: 14, ariaLabel: 'Account name', autocomplete: 'username' }), p = el('input', undefined, { type: 'password', placeholder: 'Password', maxLength: 64, ariaLabel: 'Password', autocomplete: 'current-password' }), row = el('div', undefined, { className: 'code' }), say = el('small', msg || 'Sign in to keep your money, home and powers. Or just play as a guest.');
      const run = async (a) => { say.textContent = 'One moment'; const r = await on.acct(a, n.value, p.value); p.value = ''; if (!r?.ok) { say.textContent = r?.err || 'Open the menu again and retry'; return; } st.acct = { name: r.name, token: r.token }; st.life = undefined; if (r.me) { st.who = r.me.who ?? st.who; if (SPECS[r.me.veh]) st.veh = r.me.veh; st.jobs = r.me.j || 0; st.all = !!r.me.all; st.paint = r.me.paint ?? st.paint; } else { st.jobs = 0; st.all = false; } this.locks(); on.veh(); draw(); };
      p.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); run('in'); } }; row.append(Object.assign(el('button', 'Sign in', { type: 'button' }), { onclick: () => run('in') }), Object.assign(el('button', 'Create account', { type: 'button' }), { onclick: () => run('new') })); d.append(n, p, row, say);
    }; draw();
  }
  rooms(list) { // null: no server answered
    const k = JSON.stringify(list); if (k === this.rk2) return; this.rk2 = k; const L = $('list'); L.textContent = '';
    if (!list?.length) return L.append(el('li', list ? 'No public servers yet. Create one, or press Play.' : 'No server found. Play starts a world of your own.', { className: 'none' }));
    for (const r of list) { const i = el('li'), b = el('button', undefined, { type: 'button', disabled: r.n >= r.max }); b.append(el('b', r.title), el('span', `${r.n}/${r.max}`)); b.onclick = () => this.pick(r.code); i.append(b); L.append(i); }
  }
  // the drivetrain switches beside the speedometer; a click does the same as the key
  box(on) { this.sw = {}; for (const [k, code] of [['G', 'KeyG'], ['V', 'KeyV'], ['Z', 'KeyZ'], ['X', 'KeyX']]) { const b = el('button', undefined, { type: 'button', tabIndex: -1 }), t = el('span'); b.append(t, el('kbd', k)); b.onclick = () => { b.blur(); on(code); }; $('box').append(b); this.sw[k] = [b, t]; } }
  // a locked vehicle may be looked at, but the drive starts in the last one that is yours
  ready(st) { $('go').querySelector('[type=submit]').textContent = NEED[st.veh] > jobsOf(st) ? `Play in the ${SPECS[st.own || 'suv'].name}` : 'Play'; }
  wait(on) { const b = $('go').querySelector('[type=submit]'); if (on) { b.dataset.was = b.textContent; b.textContent = 'Bringing it out'; } else if (b.dataset.was) { b.textContent = b.dataset.was; delete b.dataset.was; } }
  spec(st, on) {
    const S = SPECS[st.veh], box = $('spec'), n = NEED[st.veh], j = jobsOf(st), row = el('div'), d = el('dl'); box.textContent = ''; box.append(el('h2', S.name)); if (n > j) box.append(el('p', `Locked. Finish ${n} ${n === 1 ? 'job' : 'jobs'} to drive it. You have done ${j}.`, { className: 'lock' })); box.append(el('p', S.note)); this.face?.();
    const drv = S.bike ? '2x1' : S.axles.length === 3 ? '6x6' : '4x4', tr = Math.round(Math.max(...S.axles.map((a) => a.travel)) * 100);
    for (const [k, v] of [['Weight', S.mass >= 1000 ? (S.mass / 1000).toFixed(1) + ' t' : S.mass + ' kg'], ['Torque', S.engine.torque + ' Nm'], ['Suspension', tr + ' cm'], ['Drive', drv]]) { const q = el('div'); q.append(el('dt', k), el('dd', v)); d.append(q); } row.append(d);
    const sw = el('div', undefined, { className: 'sw' }); PAINTS.forEach((c, i) => { const b = el('button', undefined, { type: 'button', ariaLabel: `Colour ${i + 1}` }); b.style.background = '#' + c.toString(16).padStart(6, '0'); b.setAttribute('aria-pressed', i === st.paint); b.onclick = () => { st.paint = i; sw.querySelectorAll('button').forEach((q, j) => q.setAttribute('aria-pressed', j === i)); on.paint(); }; sw.append(b); }); row.append(sw); box.append(row);
  }
  help(races, on) { for (const [h, L] of KEYS) { const d = el('dl'); $('keys').append(el('h2', h), d); for (const [k, v] of L) { const t = el('dt'); for (const q of /click/i.test(k) ? [k] : k.split(' ')) t.append(el('kbd', q), ' '); d.append(t, el('dd', v)); } } races.forEach((R, i) => { const b = el('button', undefined, { type: 'button' }); b.append(el('b', R.name), el('span', R.info)); b.onclick = () => on.race(i); $('races').append(b); }); $('resume').onclick = on.resume; $('exit').onclick = on.exit; }

  note(s, t = 3) { $('note').textContent = s; $('note').classList.add('on'); clearTimeout(this.nt); this.nt = setTimeout(() => $('note').classList.remove('on'), t * 1000); }
  life(L, dist) { const set = (k, s) => { if (this[k] !== s) { this[k] = s; return true; } }, g = L.goal(); if (set('cs', rupees(L.me.m))) $('cash').textContent = rupees(L.me.m); const w = CITIES[L.me.w].name + (L.w.cm === L.h.id() && L.w.cm ? ', Chief Minister' : ''); if (set('lv', w)) $('lives').textContent = w; const t = !g ? '' : `${g.job ? `${KINDS[g.job.k].name}: ${g.job.stage ? 'deliver to' : 'pick up at'} ` : ''}${g.name}, ${dist > 950 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'}`; if (set('tk', t)) $('task').textContent = t; }
  health(h, v, foot) { const a = Math.round(h), b = Math.round(v), key = [a, b, foot].join(); if (this.hk === key) return; this.hk = key; $('vp').hidden = foot; $('ammo').hidden = !foot; for (const [id, k, s] of [['hp', a, 'Health'], ['vp', b, 'Vehicle']]) { const e = $(id); e.firstChild.style.width = k + '%'; e.className = 'bar' + (k < 35 ? ' low' : ''); e.lastChild.textContent = `${s} ${k}`; } }
  bars(L) { const P = (this.hb ||= []); for (let i = 0; i < Math.max(P.length, L.length); i++) { let b = P[i]; if (!b) { b = el('div', undefined, { className: 'fb' }); b.append(el('span'), el('i')); b.lastChild.append(el('u')); $('tags').append(b); P.push(b); } const o = L[i]; b.hidden = !o; if (!o) continue; b.style.transform = `translate(${o[0]}px,${o[1]}px) translate(-50%,-100%)`; b.lastChild.firstChild.style.width = o[2] * 100 + '%'; if (b.firstChild.textContent !== o[3]) b.firstChild.textContent = o[3]; } }
  tagHp(t, h) { if (t.hp === h) return; t.hp = h; t.lastChild.style.display = h >= 100 ? 'none' : ''; t.lastChild.firstChild.style.width = h + '%'; }
  wheel(w) { // a ring of choices
    const c = $('wheel'); c.hidden = !w; if (!w) return; const g = c.getContext('2d'), R = 250, n = w.items.length, TAU = Math.PI * 2; g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, R * 2, R * 2); g.textAlign = 'center'; g.textBaseline = 'middle'; const F = 'Bahnschrift, "Segoe UI", sans-serif';
    w.items.forEach((o, i) => {
      const a = (i / n) * TAU - Math.PI / 2, h = Math.PI / n - 0.018, on = i === w.sel; g.beginPath(); g.arc(R, R, on ? 244 : 236, a - h, a + h); g.arc(R, R, 108, a + h, a - h, true); g.closePath(); g.fillStyle = on ? 'rgba(242,183,5,.94)' : 'rgba(20,21,15,.74)'; g.fill(); if (o.c) { g.beginPath(); g.arc(R, R, 112, a - h, a + h); g.lineWidth = 5; g.strokeStyle = o.c; g.globalAlpha = o.off ? 0.35 : 1; g.stroke(); g.globalAlpha = 1; }
      const x = R + Math.cos(a) * 174, y = R + Math.sin(a) * 174; g.fillStyle = on ? '#191917' : o.off ? 'rgba(243,240,230,.5)' : '#f3f0e6'; g.font = `700 19px ${F}`; const W = o.n.split(' '), h2 = Math.ceil(W.length / 2), L = W.length > 1 && g.measureText(o.n).width > 120 ? [W.slice(0, h2).join(' '), W.slice(h2).join(' ')] : [o.n]; L.forEach((s, k) => g.fillText(s, x, y - (L.length - 1) * 10 + k * 20));
    });
    const o = w.items[w.sel]; g.beginPath(); g.arc(R, R, 100, 0, TAU); g.fillStyle = 'rgba(20,21,15,.74)'; g.fill(); if (!o) return; g.fillStyle = '#f2b705'; g.font = `700 20px ${F}`; g.fillText(o.n, R, R - 22, 180); g.fillStyle = '#f3f0e6'; g.font = `400 15px ${F}`; const L = ['']; for (const s of o.s.split(' ')) { const k = L.length - 1; if (g.measureText(L[k] + ' ' + s).width > 160) L.push(s); else L[k] = (L[k] + ' ' + s).trim(); } L.forEach((s, q) => g.fillText(s, R, R + 6 + q * 18));
  }
  hint(k, s) { const q = k + s; if (q === this.hq) return; this.hq = q; const h = $('hint'); h.textContent = ''; if (k) h.append(el('kbd', k), ' ' + s); }
  ammo(id, a, n, load) { // the weapon in hand: its shape, its name and the rounds left
    const c = $('ammo').firstChild; if (this.gi !== id) { c.hidden = true; if (!id || gunShape(id, c)) { this.gi = id; c.hidden = !id; } }
    const q = a ? a.n + n + load : ''; if (q === this.aq) return; this.aq = q; $('gunname').textContent = a ? a.n : 'No weapon in hand'; $('rounds').textContent = !a ? '' : load ? 'Loading' : `${n} / ${a.mag}`;
  }
  big(s, text) { const b = $('big'); if (b.textContent !== s) b.textContent = s; b.className = text ? 'text' : ''; }
  chat(name, s) { const p = el('p'); if (name) p.append(el('b', name + ' '), s); else p.textContent = s; $('chat').append(p); while ($('chat').children.length > 7) $('chat').firstChild.remove(); setTimeout(() => { p.style.opacity = 0; setTimeout(() => p.remove(), 600); }, 14000); }
  who(list) { const key = JSON.stringify(list); if (key === this.wk) return; this.wk = key; $('who').textContent = ''; for (const [n, x, me] of list) { const l = el('li', n, { className: me ? 'me' : '' }); l.append(el('span', x)); $('who').append(l); } }
  race(a, b, c) { const r = $('race'); r.hidden = !a; if (!a) return; const k = a + b + c; if (k === this.rk) return; this.rk = k; r.textContent = ''; r.append(el('span', a), el('b', b), el('span', c)); }
  tag(id, name) { let t = this.tags.get(id); if (!t) { t = el('div'); t.append(el('span', name), el('i')); t.lastChild.append(el('u')); t.lastChild.style.display = 'none'; $('tags').append(t); this.tags.set(id, t); } return t; }
  untag(id) { this.tags.get(id)?.remove(); this.tags.delete(id); }

  dash(v, lights) {
    const set = (k, s) => { if (this[k] !== s) { this[k] = s; return true; } }, kmh = Math.round(Math.abs(v.vf) * 3.6), u = v.rpm / v.spec.engine.red;
    if (set('k', kmh)) $('kmh').textContent = kmh; const g = v.gear < 0 ? 'R' : !v.gear || (v.auto && v.ctl.throttle === 0 && kmh < 1) ? 'N' : (v.auto ? 'D' : '') + v.gear; if (set('g', g)) $('gear').textContent = g;
    if (set('bx', [v.auto, v.awd, v.lock, v.low, v.id].join())) { const B = (k, s, on, hide) => { this.sw[k][0].setAttribute('aria-pressed', on); this.sw[k][1].textContent = s; this.sw[k][0].hidden = !!hide; }, S = v.spec; B('G', v.auto ? 'Automatic' : 'Manual', !v.auto); B('V', v.awd ? (S.axles.length > 2 ? '6x6 on' : '4WD on') : (S.axles.length > 2 ? '6x6 off' : '4WD off'), v.awd, S.bike); B('Z', v.lock ? 'Diff lock on' : 'Diff lock off', v.lock, S.bike); B('X', v.low ? 'Low range on' : 'Low range off', v.low, S.bike); }
    const r = $('rev').firstChild; r.style.transform = `scaleX(${Math.min(1, u).toFixed(3)})`; if (set('h', u > 0.9)) r.className = u > 0.9 ? 'hot' : '';
    const f = [v.winch && 'WINCH', lights && 'LIGHTS', v.water > 0.35 && 'DEEP WATER'].filter(Boolean), fk = f.join(); if (set('f', fk)) { $('flags').textContent = ''; for (const s of f) $('flags').append(el('span', s)); }
    this.susp(v);
  }
  // each wheel's spring, drawn where the wheel is: a coil that squeezes
  susp(v) {
    const c = $('susp'), g = c.getContext('2d'), A = v.spec.axles, W = c.width, H = c.height; g.clearRect(0, 0, W, H); const rows = A.length, rh = H / rows;
    v.wheels.forEach((w) => {
      const x = w.s ? W / 2 + (w.s > 0 ? -1 : 1) * W * 0.28 : W / 2, y0 = rh * w.ai + 8, h = rh - 16, u = Math.min(1, w.c / w.travel), top = y0 + u * h * 0.52, hot = u > 0.9, col = !w.grounded ? 'rgba(243,240,230,.5)' : hot ? '#e2452f' : '#f2b705';
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.45)'; const path = () => { g.beginPath(); const n = rows > 2 ? 4 : 8, k = rows > 2 ? 8 : 11; for (let i = 0; i <= n; i++) g.lineTo(x + (i === 0 || i === n ? 0 : i % 2 ? k : -k), top + ((y0 + h - 12 - top) * i) / n); g.stroke(); }; g.lineWidth = rows > 2 ? 5 : 7; path(); g.lineWidth = rows > 2 ? 2.5 : 3.5; g.strokeStyle = col; path();
      g.fillStyle = '#f3f0e6'; g.fillRect(x - 15, top - 5, 30, 4); g.fillStyle = w.grounded ? '#191917' : 'rgba(25,25,23,.4)'; g.fillRect(x - 9, y0 + h - 12, 18, 14); g.fillStyle = Math.abs(w.slip) > 1.5 ? '#e2452f' : '#f3f0e6'; g.fillRect(x - 9, y0 + h - 12 + Math.max(0, 14 - Math.min(14, (w.N / (w.mw * 9.81)) * 7)), 18, Math.min(14, (w.N / (w.mw * 9.81)) * 7));
    });
  }

  // ---- map ----
  makeMap(ground) {
    const M = SIZE / 2, c = document.createElement('canvas'); c.width = c.height = M; const g = c.getContext('2d'), im = g.createImageData(M, M), d = im.data, H = ground.H, S = ground.S;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const o = j * 2 * N + i * 2, h = H[o], sh = Math.max(0.45, Math.min(1.5, 1 + (H[o + 2 < H.length ? o + 2 : o] - h + H[Math.min(H.length - 1, o + 2 * N)] - h) * -0.16)), s = o * 4, a = [S[s] / 255, S[s + 1] / 255, S[s + 2] / 255, S[s + 3] / 255], q = Math.max(0, 1 - a[0] - a[1] - a[2] - a[3]), C = [[186, 148, 98], [84, 56, 36], [142, 136, 126], [222, 190, 132], [104, 124, 66]], k = (j * M + i) * 4;
      for (let n = 0; n < 3; n++) d[k + n] = h < 0 ? [58, 110, 128][n] * (1 + Math.max(-0.5, h * 0.1)) : (a[0] * C[0][n] + a[1] * C[1][n] + a[2] * C[2][n] + a[3] * C[3][n] + q * C[4][n]) * sh; d[k + 3] = 255;
    }
    g.putImageData(im, 0, 0); g.lineCap = g.lineJoin = 'round';
    for (const T of TRAILS) { const L = ground.lines[T.name]; if (!L) continue; for (const [w, col] of [[T.far ? 8 : 6, 'rgba(40,28,16,.55)'], [T.far ? 5 : 3, '#f3dfb0']]) { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); for (let i = 0; i < L.length; i += 4) g.lineTo((L[i] + HALF) / 2, (L[i + 2] + HALF) / 2); g.stroke(); } }
    const P = (v) => (v + HALF) / 2; for (const C of CITIES) for (const [n, w, v] of [...NS.map((s) => [...s, 1]), ...EW.map((s) => [...s, 0])]) { g.lineWidth = w / 2; g.strokeStyle = '#4b4a47'; g.beginPath(); if (v) { g.moveTo(P(C.x + n), P(C.z - CD)); g.lineTo(P(C.x + n), P(C.z + CD)); } else { g.moveTo(P(C.x - CW), P(C.z + n)); g.lineTo(P(C.x + CW), P(C.z + n)); } g.stroke(); } { const C = CITIES[AVE.c]; g.lineWidth = 4.5; g.beginPath(); g.moveTo(P(C.x), P(C.z + CD)); g.lineTo(P(C.x), P(C.z + CD + AVE.l)); g.stroke(); }
    for (const b of LOTS) { if (b.t === 'ahata' || b.w < 3) continue; g.fillStyle = { jhuggi: '#a8593c', makaan: '#d9b98a', dukaan: '#c98b4a', rozgar: '#2f5fa8', sachiv: '#f3e3bd', bangla: '#f3f0e6', tower: '#7fb3c9', adda: '#2f5fa8' }[b.t] || '#ccc'; const q = Math.abs(Math.cos(b.yaw)) > 0.5, w = (q ? b.w : b.d) / 2, d = (q ? b.d : b.w) / 2; g.fillRect(P(b.x) - w / 2, P(b.z) - d / 2, w, d); }
    this.map = c;
  }
  spot(g, x, y, yaw, col, s) { g.save(); g.translate(x, y); g.rotate(-yaw + Math.PI); g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.68, s * 0.8); g.lineTo(0, s * 0.42); g.lineTo(-s * 0.68, s * 0.8); g.closePath(); g.fillStyle = col; g.strokeStyle = '#191917'; g.lineWidth = s * 0.28; g.stroke(); g.fill(); g.restore(); }
  trace(g, L, i, at, w) { if (!L) return; g.lineJoin = g.lineCap = 'round'; for (const [k, c] of [[w * 1.8, '#0b2a5c'], [w, '#39a0ff']]) { g.lineWidth = k; g.strokeStyle = c; g.beginPath(); for (let n = i; n < L.length; n++) g.lineTo(...at(L[n][0], L[n][1])); g.stroke(); } }
  mini(v, others, gate, way) {
    const c = $('mini'), g = c.getContext('2d'), W = c.width, k = 1.15, yaw = Math.atan2(v.fwd[0], v.fwd[2]); g.save(); g.beginPath(); g.arc(W / 2, W / 2, W / 2, 0, 7); g.clip(); g.fillStyle = '#5f6b3c'; g.fillRect(0, 0, W, W); g.translate(W / 2, W * 0.62); g.rotate(yaw - Math.PI); g.scale(k, k); const mx = v.pos.x, mz = v.pos.z; g.drawImage(this.map, -(mx + HALF) / 2 , -(mz + HALF) / 2);
    const at = (x, z) => [(x - mx) / 2, (z - mz) / 2]; if (way?.path) this.trace(g, way.path, way.i, at, 3.5); if (gate) { const [x, y] = at(gate[0], gate[1]), l = Math.hypot(x, y), q = l > 62 ? 62 / l : 1; g.fillStyle = '#f2b705'; g.strokeStyle = '#191917'; g.lineWidth = 2; g.beginPath(); g.arc(x * q, y * q, 6, 0, 7); g.fill(); g.stroke(); }
    for (const o of others) { const [x, y] = at(o.x, o.z); this.spot(g, x, y, o.yaw, '#ffffff', 6); } this.spot(g, 0, 0, yaw, '#e2452f', 8); g.restore();
  }
  bigMap(v, others, goal, marks = [], way) {
    const c = $('map').querySelector('canvas'), g = c.getContext('2d'), k = c.width / SIZE, P = (n) => (n + HALF) * k; g.imageSmoothingQuality = 'high'; g.drawImage(this.map, 0, 0, c.width, c.height); g.textAlign = 'center'; g.lineJoin = 'round';
    const word = (n, x, z, s, col) => { g.font = `${s > 24 ? 800 : 600} ${s}px "Bahnschrift","Arial Narrow",sans-serif`; g.lineWidth = s * 0.3; g.strokeStyle = 'rgba(25,25,23,.85)'; g.strokeText(n, P(x), P(z)); g.fillStyle = col; g.fillText(n, P(x), P(z)); };
    if (way?.path) this.trace(g, way.path, way.i, (x, z) => [P(x), P(z)], 5); for (const p of PLACES) if (!p.city) { g.fillStyle = '#f2b705'; g.strokeStyle = '#191917'; g.lineWidth = 2; g.beginPath(); g.arc(P(p.x), P(p.z), 4, 0, 7); g.fill(); g.stroke(); word(p.name, p.x, p.z - 30, 20, '#f3f0e6'); }
    for (const [n, x, z] of [['Mud bog', 34, 414], ['Dunes', -430, 460], ['Deep mire', -228, 780], ['Jungle bog', -548, 750], ['Waterfall', 486, 270], ['The Sea', 40, 1620]]) word(n, x, z, 20, '#f3f0e6'); for (const C of CITIES) { word(C.name, C.x, C.z - CD - 28, 31, '#f2b705'); word(C.cls, C.x, C.z + CD + 66, 20, '#f3f0e6'); }
    for (const [n, x, z, col] of marks) { g.fillStyle = col; g.strokeStyle = '#191917'; g.lineWidth = 2; g.fillRect(P(x) - 5, P(z) - 5, 10, 10); g.strokeRect(P(x) - 5, P(z) - 5, 10, 10); if (n) word(n, x, z + 66, 18, '#ffc9a0'); }
    if (goal) { g.fillStyle = '#e2452f'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(P(goal[0]), P(goal[1]), 8, 0, 7); g.fill(); g.stroke(); }
    for (const o of others) this.spot(g, P(o.x), P(o.z), o.yaw, '#fff', 9); this.spot(g, P(v.pos.x), P(v.pos.z), Math.atan2(v.fwd[0], v.fwd[2]), '#e2452f', 12);
  }
}
export { SIZE };
