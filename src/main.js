import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Ground, SIZE, HALF, CAMP } from './worldgen.js';
import { Vehicle, groups, GROUPS } from './vehicle.js';
import { addSolids, deckAt } from './solids.js';
import { Traffic } from './traffic.js';
import { Crowd } from './crowd.js';
import { SPECS, ORDER, NEED, jobsOf } from './specs.js';
import { Terrain } from './terrain.js';
import { Sky, makeWater, TIMES } from './sky.js';
import { Birds, Mist, Rays, Beams } from './alive.js';
import { Forest } from './forest.js';
import { buildProps } from './buildings.js';
import { City } from './citybuild.js';
import { buildVehicle, loadCars, fleet, have, fetchCar, seatOf } from './cars.js';
import { Board } from './door.js';
import { EYE } from './cabin.js';
import { loadPeople } from './people.js';
import { Homes, loadHomes } from './homes.js';
import { Walker, ANIMS } from './walker.js';
import { Avatar, Signs } from './avatar.js';
import { ARMS, loadGuns } from './guns.js';
import { ARM_IDS } from './arms.js';
import { Life } from './life.js';
import { Might } from './might.js';
import { Route } from './route.js';
import { Coast } from './coast.js';
import { AVE, CD, CITIES, CW, EW, GARAGES, GATES, LOTS, NS, PASS, POWERS, PLACES, home, wardAt } from './city.js';
import { rupees } from './shop.js';
import { tuned, fit, liftOf, bigOf, NONE } from './shop.js';
import { Effects } from './effects.js';
import { Sound } from './audio.js';
import { Net, Track, Lobby } from './net.js';
import { UI, $, clock } from './ui.js';
import { loading } from './loading.js';
import { clamp, lerp, smooth } from './noise.js';

const H = 1 / 120, V3 = THREE.Vector3, ui = new UI(), snd = new Sound(), Q = new URLSearchParams(location.search);
const save = (() => { try { return JSON.parse(localStorage.getItem('kr') || '{}'); } catch { return {}; } })();
const st = { veh: 'suv', paint: 0, time: 'cycle', who: 0, qual: 'auto', name: '', room: Q.get('room') || '', ...save, ...(Q.get('room') ? { room: Q.get('room') } : {}) };
const onlyOwn = () => { if (!SPECS[st.own] || NEED[st.own] > jobsOf(st)) st.own = 'suv'; if (!SPECS[st.veh] || NEED[st.veh] > jobsOf(st)) st.veh = st.own; }; onlyOwn(); // only what is unlocked can be driven
 if (!TIMES[st.time]) st.time = 'cycle'; if (!st.v3) { st.v3 = 1; st.time = 'cycle'; }
const keep = () => { try { localStorage.setItem('kr', JSON.stringify(st)); } catch { /* private window */ } };

// ---- renderer and graphics level ----
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: Q.get('gpu') === 'weak' ? 'low-power' : 'high-performance', stencil: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.type = THREE.PCFShadowMap;
const LEVEL = {
  low: { low: 1, aniso: 2, ruts: 512, lod: 0.6, shadow: 1024, shadowR: 30, sky: 256, trees: 40, treeCap: 420, bush: 260, grass: [[7000, 17, 2, 2], [5000, 70, 1, 3, 14]], px: 0.85, parts: 260 },
  med: { aniso: 4, ruts: 1024, lod: 0.9, shadow: 2048, shadowR: 46, sky: 640, trees: 66, treeCap: 900, bush: 800, grass: [[15000, 19, 3, 1.25], [16000, 64, 2, 2.4, 16], [15000, 170, 1, 3.2, 50], [1600, 34, 4, 1, 0, 1]], px: 1, parts: 520 },
  high: { aniso: 8, ruts: 2048, lod: 1.25, shadow: 2048, shadowR: 58, sky: 1024, trees: 100, treeCap: 1900, bush: 1700, grass: [[48000, 28, 3, 1], [48000, 95, 2, 2, 22], [44000, 230, 1, 2.6, 74], [5200, 55, 4, 1, 0, 1]], px: 1.5, parts: 900 },
};
const gpu = (() => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); })();
const level = LEVEL[st.qual] ? st.qual : /swiftshader|llvmpipe|basic render|hd graphics [2-5]\d{2,3}\b|mali|adreno/i.test(gpu) ? 'low' : /rtx|gtx|radeon rx|geforce|arc a|apple m/i.test(gpu) ? 'high' : 'med';
const q = LEVEL[level]; renderer.shadowMap.enabled = q.shadow > 0; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(56, 1, 0.12, 2600);
let scale = 1; const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, q.px) * scale); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', size); size();

// ---- build the world off the main thread ----
const prog = { world: 0, tex: 0 }, load = loading($('load')), show = (s) => { load.to(Math.min(99, prog.world * 60 + prog.tex * 35)); if (s) $('ltext').textContent = s; };
const job = (name, seed) => new Promise((ok, no) => { const w = new Worker(new URL('./gen.worker.js', import.meta.url), { type: 'module' }); w.onerror = (e) => no(new Error(e.message || 'worker')); w.onmessage = (e) => { if (e.data.done) { w.terminate(); prog[name] = 1; show(); ok(e.data.done); } else { prog[name] = e.data.p; show(); } }; w.postMessage({ job: name, seed }); });
const frame = () => new Promise((r) => { let d = 0; const f = () => { if (!d) { d = 1; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });

let foot = null, signs, fire = false, zoomIn = false; const arm = { id: null, t: 0, load: 0, mag: {} }; const look = { yaw: 0, pit: 0 };
let lobby = null, traffic = null, city, homes, stream, ground, terrain, sky, water, forest, fx, world, net, me, race = null, mode = 'menu', lamp = null;
const others = new Map(), bars = [], W = { world: null };

async function boot() {
  const [w, tex] = await Promise.all([job('world', 7), job('tex'), RAPIER.init(), loadPeople().catch((e) => console.warn('people', e)), loadCars(q.aniso, '/cars/', [st.veh]), loadHomes(q).catch((e) => console.warn('homes', e))]); W.world = w; ground = new Ground(w);
  show('Planting the jungle'); await frame();
  sky = new Sky(scene, renderer, q); sky.time(hourNow(), true);
  terrain = new Terrain(scene, ground, tex, renderer, q); water = makeWater(scene, terrain, sky); coast = new Coast(scene, ground, q); await frame();
  forest = new Forest(scene, ground, terrain, renderer, q, sky); buildProps(scene, ground); city = new City(scene, ground, q); homes = new Homes(scene, ground, LOTS, q); fx = new Effects(scene, q.parts); fx.light(sky);
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = H; stream = addSolids(RAPIER, world, ground); world.step();
  { const fl = {}; for (const [k, n] of [['hatch', 14], ['suv', 10], ['car', 8], ['bike', 18], ['cycle', 22], ['truck', 5], ['bus', 5], ['rancher', 10], ['nomad', 8], ['regent', 12], ['hyper', 12], ['metro', 4], ['hauler', 4]]) fl[k] = fleet(k, scene, n, q); traffic = new Traffic(ground, RAPIER, world, groups(GROUPS.car, GROUPS.car), level, fl, await Crowd.load(scene, q).catch((e) => console.warn('crowd', e))); }
  signs = new Signs(scene); daylight(true); mist = new Mist(scene, terrain, q.low ? 46 : q.parts > 600 ? 210 : 130); if (q.shadow && !q.low) beams = new Beams(scene, q.parts > 600 ? 20 : 11); birds = new Birds(scene, ground, q.low ? 24 : 60); if (!q.low) rays = new Rays(renderer); makeGates(); ui.makeMap(ground);
  spawnMenu(); terrain.update(me.v.pos.x, me.v.pos.z, true); show('Turning the key'); await frame();
  ui.menu(st, { who: () => { keep(); spawnMenu(); }, veh: async () => { keep(); const id = st.veh; if (!have(id)) { ui.wait(true); try { await fetchCar(id); } catch (e) { console.warn('car', e); } ui.wait(false); if (st.veh !== id || mode !== 'menu') return; if (!have(id)) { st.veh = st.own; ui.locks(); } } spawnMenu(); }, paint: () => { keep(); me.m.paint(st.paint); }, time: () => { keep(); daylight(true); }, acct: (a, name, pass) => lobby?.acct(a, name, pass), out: () => { st.acct = null; st.all = false; st.life = undefined; Object.assign(life.me, { m: 500, w: 0, u: {}, g: ['pistol'], p: [], pw: -1, s: false, j: 0 }); keep(); }, qual: () => { keep(); location.reload(); }, go });
  ui.help(w.races, { race: (i) => { openHelp(false); askRace(i); }, resume: () => openHelp(false), exit: toMenu });
  renderer.shadowMap.needsUpdate = true; await renderer.compileAsync(scene, cam).catch(() => {});
  load.end(); $('load').style.opacity = 0; setTimeout(() => { $('load').hidden = true; }, 600); $('menu').hidden = false; last = performance.now(); requestAnimationFrame(loop);
  ui.box(drivetrain); credits(); if (Q.has('go')) go(Q.get('room') ? { room: Q.get('room') } : { quick: 1 }); else waiting();
}
function credits() { // everyone whose work is in here (see the LICENSE files under public/)
  const C = $('credit'), a = (t, u) => Object.assign(document.createElement('a'), { textContent: t, href: u, target: '_blank', rel: 'noopener' }), list = (title, L) => { C.append(title + ': '); L.forEach(([t, u], i) => C.append(i ? ', ' : '', a(t, /^\d/.test(u) && u.length < 8 ? 'https://blendswap.com/blend/' + u : 'https://sketchfab.com/3d-models/' + u))); C.append('. '); };
  C.append('Models, changed for this game. ');
  list('Vehicles', [['Veera by aakash2__2', '31849'], ['Eldora, a 1980s saloon (CC BY 3.0)', '83568'], ['hatchback by Daniel Zhabotinsky', '055ff8a21b8d4d279debca089e2fafcd'], ['rally car by TARANTULA', '85614131e0dc4613a948472aaa935fc7'], ['dirt bike by Gianmarco.Caruso1', '230929231f8e44db920c9be0bc55456c'], ['truck by Arion Digital', '5d19c751b12849eeb390d637b2b686a1'], ['bus by Alt', 'ddfd0b9846c24a058874521e9d170bcb'], ['hypercar by hayone1', '23031'], ['luxury 4x4 by Tshwanelo', '21811'], ['city bus by hjmediastudios', '5741'], ['road tractor by Kartoffelphantom', '17233'], ['pickup by Artie61', '22268'], ['overland 4x4 by jermesa-studio', '35003'], ['Marlin by SergioRafaelH', 'e59dfecc00b349a0a4c55f448fc1164c'], ['Ion by 3DMAN', 'ca79b03c94f74510ab5c8c18bd5efe6e'], ['Kestrel by Martin Trafas', '762b90efd3dc413cb61c3e3c8097b8ac'], ['Falke by Artem P', '6d67d12a2abe4e119842f65e46fa2f67'], ['Torrente by BlackCube', '36eb1fa54a0d4be695d4cd90c30f4ff1'], ['Tempesta by jkazulyblanco', 'dc5d8c922ada44cc87d4bd4f7d147929'], ['Bisonte by Kai Xiang', '32964087f5d24c3e90482724ddfc2fef'], ['Valkyr by jkazulyblanco', '8d253a7f43404113838d72c7fc9cfa94'], ['Saga by ALIEEEN', '8bae74bd359940508717afb5c1f212a3'], ['Vento by hartwelkisaka', 'f3ada11a4618463cac2e082c008cc340'], ['Wasp by ALIEEEN', 'd805bec04cf5407fa7c036c20c726d39'], ['Aurel by IPfuentes', 'd999506c52cf4313aad5220f4af2da6c'], ['Turbino by Lionsharp Studios', '8568d9d14a994b9cae59499f0dbed21e'], ['Silber by Yan Carvalho', '661dcab94455463784651a3ebc63cfb9'], ['Kaiser by Peter_D', '119c5e10733142b197aa53b86f6aeb04'], ['Flugel by Lexyc16', '505241c829c540a4921533000736904e'], ['Sovereign by kurojishi', '1f614e803fc24946b83bdc2dd9926d62'], ['Dover by AngryBearr', 'bf1fe23e1578417ab11db67dc89fbe32'], ['Ridge by minghauLoh', 'e0bb09118ab84fe0a0530bd0df2fd74a'], ['Oriel by Fishboe', 'bf29aca039c447ab913608e3f6818875']]);
  list('Weapons', [['pistol by TORI106', '43bc09f5aace4346a8a2b6e1580fc03f'], ['submachine gun by rwroclav', '3d031dfeb2ad45beb19e89977225a631'], ['shotgun by VITALIY MARUSEV', '567b79c2367e4b0d8090a1bafd7cafcc'], ['rifle by FJH', '9084c3bae8224d338103997bc3101480'], ['sniper rifle by DJMaesen', 'cdefd833b4b5407ba32c53c9e7f50cae']]);
  list('Houses', [['old quarter by aswin.baskaran', '66bc17683176497894ee025972b6258d'], ['shanties by YadroGames', 'cf93dfd6da1640f08ebe051ba280426d'], ['brick house by jimbogies', 'c9ef0a360eff405682015c8813eee41d'], ['duplex by jimbogies', '9bce4b9490ce43b18900e2e99e8ebe66'], ['town house by Morrissey Alexander', '1c53f4f37fc44c32a8874464025aea48'], ['villa by denniswoo1993', 'fcdc99cbf8644673ac57ce575b08da4d'], ['mansion by Dreaming Dogg', 'c9d13217f4cc4f098d8c221a9dbbbc27'], ['family houses by tastyfish (CC0)', '21776']]);
  C.append('All of these under ', a('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'), '. People: ', a('Microsoft Rocketbox', 'https://github.com/microsoft/Microsoft-Rocketbox'), ' (MIT). Body of the driver Arjun and of the power suits: ', a('BlenRig4 Zepam by jpbouza', 'http://www.blendswap.com/blends/view/12627'), ', changed, ', a('CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/'), '. Motion: Quaternius (CC0) and the CMU motion capture database.');
}
// headlights only cost anything in the evening, when they matter
const dayHour = (p) => (p < 0.72 ? 5.6 + (p / 0.72) * 13.6 : (19.2 + ((p - 0.72) / 0.28) * 10.4) % 24); // nights pass faster than days
const hourNow = () => (window.HOUR !== undefined ? window.HOUR : Q.has('hour') ? Number(Q.get('hour')) : st.time === 'cycle' ? dayHour(((net?.id ? net.now() : Date.now()) / 60000 / 24) % 1) : TIMES[st.time].hour); // a day lasts 24 minutes
let mist, beams, birds, rays, dayT = 0; function daylight(now, dt = 0) { dayT -= dt; if (!now && dayT > 0) return; dayT = 1; if (sky.time(hourNow(), now)) fx.light(sky); evening(); }
function evening() { const on = sky.night > 0.35; if (on !== evening.on && me && mode === 'drive' && on) me.lights = true; evening.on = on; city.night(on); homes.night(on); if (on && !lamp) { lamp = new THREE.SpotLight(0xfff0d0, 0, 80, 0.6, 1, 1.3); scene.add(lamp, lamp.target); } else if (!on && lamp) { scene.remove(lamp, lamp.target); lamp = null; } }

// ---- vehicles ----
function makeMine(x, z, yaw) {
  if (me) { world.removeRigidBody(me.v.body); me.m.dispose(); snd.drop('me'); }
  const ups = life.me.u[st.veh] || NONE, f = fit(ups), v = new Vehicle(RAPIER, world, ground, st.veh, tuned(st.veh, ups)); v.deck = deckAt(ground.bridge); v.place(x, z, yaw, 0.4);
  const m = buildVehicle(st.veh, st.paint, (st.name || 'KR 07').toUpperCase(), { fine: level !== 'low', mine: true, who: st.who, pw: life.me.pw, mods: f, lift: liftOf(f) + SPECS[st.veh].axles[0].r * (bigOf(f) - 1), big: bigOf(f) }); scene.add(m.group);
  v.automatic(st.auto !== false); me = { v, m, look: `${st.who},${life.me.pw}`, safe: [], safeT: 0, bad: 0, wasAir: 0, water: 0, lights: sky.night > 0.35, c: v.wheels.map(() => 0), a: v.wheels.map(() => 0), p: new V3(), q: new THREE.Quaternion(), smokeT: 0 };
}
let stood = null; function posed() { // you, beside your vehicle
  stood?.dispose(); stood = null; me.m.crew(false); const g = me.v.pos, S = me.v.spec, far = (seatOf(st.veh)?.[0] || -1) < 0, w = far ? -(S.size[0] / 2 + 0.75) : S.size[0] / 2 + 0.55, l = far ? 0.45 : S.size[2] / 2 + 0.2, x = g.x + me.v.right[0] * w + me.v.fwd[0] * l, z = g.z + me.v.right[2] * w + me.v.fwd[2] * l; stood = new Avatar(scene, st.who, life.me.pw); stood.at = [x, ground.height(x, z), z];
}
function spawnMenu() { const g = SPECS[st.veh].size[2] > 5.6 ? -70 : -76; makeMine(g, 226, 1.15); camS.yaw = 1.9; camS.off = 0; cut(); stream(g, 226); const c = me.v.ctl; c.hand = 1; for (let i = 0; i < 260; i++) { me.v.step(H); world.step(); } me.v.read(); me.v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); me.v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); me.p.copy(me.v.pos); me.q.copy(me.v.rot); ; posed(); } // let it settle, then it stands still
// a parking place on your own street, and the same for coming back to it
const spawnHome = () => home(life.me.w, net?.id ? net.id - 1 : 0);
function toHome() { offBoard(); if (foot) leaveFoot(); const [x, z, y] = spawnHome(); me.v.place(x, z, y, 0.4); me.safe.length = 0; camS.yaw = y; camS.off = 0; cut(); }
// new parts or another vehicle: rebuilt on the spot
function refit() { if (board) { board.next = 1; return; } if (foot) leaveFoot(); const p = me.v.pos, y = Math.atan2(me.v.fwd[0], me.v.fwd[2]); makeMine(p.x, p.z, y); snd.thud(0.5, 1); }
const life = new Life({ send: (o) => net?.send(o), id: () => net?.id || 0, name: (id) => nameOf(id), people: () => [...others.values()].map((o) => [o.id, o.name]), veh: () => st.veh, paint: () => st.paint, pos: () => at(), now: () => net?.now() ?? Date.now(), close: () => life.show(false),
  way: (x, z, name) => { life.way = { x, z, name }; life.show(false); ui.note(`${name} is marked on the map`); },
  swap: async (veh) => { if (veh === st.veh) return; if (life.me.job) return ui.note('Finish or give up your job first'); if (!have(veh)) { ui.note(`Bringing out the ${SPECS[veh].name}`, 8); try { await fetchCar(veh); } catch { return ui.note('It could not be brought out. Try again.', 4); } if (mode !== 'drive') return; } st.veh = veh; keep(); refit(); net.send({ t: 'veh', veh, paint: st.paint }); life.key = ''; life.draw(); }, colour: (i) => { st.paint = i; keep(); me.m.paint(i); net.send({ t: 'veh', veh: st.veh, paint: i }); life.key = ''; life.draw(); } });
if (st.life) { life.me.m = st.life.m ?? 500; life.me.w = st.life.w || 0; life.me.u = st.life.u || {}; life.me.g = st.life.g || ['pistol']; }
const at = () => (foot ? foot.w.pos : me.v.pos);

// ---- getting in: to the door, into the seat, door shut, off you go ----
const BAYS = [[7, -7], [-5, 9], [12, 4], [-12, -3], [2, 17], [5, -15], [18, -4], [-17, 8], [14, 14], [-9, -14], [-14, 18], [20, 10], [8, 25], [-22, -2]]; // places beside the first one
let board = null; const offBoard = () => { if (board) { board.free(); board = null; } };
function climbIn(from, yaw, done) { offBoard(); board = new Board({ scene, me, ground, snd, who: st.who, pw: life.me.pw, from, yaw, cam, done: () => { const again = board?.next; board = null; K.clear(); if (again) refit(); done?.(); } }); }
// ---- on foot ----
function stepOut() {
  if (board) return;
  const v = me.v; if (race?.phase === 'run' && race.mine) return ui.note('Not during a race'); if (v.speed > 4) return ui.note('Slow down first', 1.5); const yaw = Math.atan2(v.fwd[0], v.fwd[2]), S = v.spec, p = v.pos; let best = null; for (const [a, b] of [[1, 0.12], [-1, 0.12], [1, -0.3], [-1, -0.3], [0, -0.62]]) { const x = p.x + v.right[0] * a * (S.size[0] / 2 + 0.75) + v.fwd[0] * b * S.size[2], z = p.z + v.right[2] * a * (S.size[0] / 2 + 0.75) + v.fwd[2] * b * S.size[2], g = ground.height(x, z); if (Math.abs(g - p.y) < 1.8 && g > -1.6) { best = [x, z]; break; } } if (!best) return ui.note('No room to get out here', 1.5);
  v.winch = null; me.frozen = false; me.park = 0; me.m.crew(false); arm.id = null; cutWheel(); const w = new Walker(RAPIER, world, ground, deckAt(ground.bridge)); w.pw = life.me.pw; w.place(best[0], best[1], yaw); foot = { w, av: new Avatar(scene, st.who, life.me.pw), stride: 0, fist: 0, press: new Set() }; look.yaw = yaw + camS.off; look.pit = -0.12; cut(); K.clear(); snd.thud(0.16, 1); if (!st.walked) { st.walked = 1; keep(); ui.note('Click to look around with the mouse. Shift runs, Space jumps, E gets back in.', 6); }
}
function leaveFoot() { if (!foot) return; might?.toss(0); might?.burn(0, false); foot.w.free(); foot.av.dispose(); if (foot.line) net?.send({ t: 'line', p: null }); foot = null; arm.id = null; zoomIn = fire = false; if (me.frozen) { me.v.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); me.frozen = false; } stream(me.v.pos.x, me.v.pos.z); cutWheel(); if (me.look !== `${st.who},${life.me.pw}`) makeMine(me.v.pos.x, me.v.pos.z, Math.atan2(me.v.fwd[0], me.v.fwd[2])); me.m.crew(true); camS.yaw = Math.atan2(me.v.fwd[0], me.v.fwd[2]); camS.off = 0; cut(); K.clear(); snd.gust(0); }
// how far someone on foot is from the vehicle's side
function gap() { const p = foot.w.pos, v = me.v, S = v.spec, dx = p.x - v.pos.x, dz = p.z - v.pos.z, a = Math.abs(dx * v.right[0] + dz * v.right[2]) - S.size[0] / 2, b = Math.abs(dx * v.fwd[0] + dz * v.fwd[2]) - S.size[2] / 2; return Math.hypot(Math.max(0, a), Math.max(0, b)) + Math.max(0, Math.abs(p.y - v.pos.y) - 2.5); }
function getIn() { if (gap() > 2) return ui.note('Your vehicle is too far. Press R to call it.', 2); const w = foot.w.pos, p = [w.x, w.y, w.z], y = foot.w.yaw; leaveFoot(); climbIn(p, y); }
function nearestRoad(x, z) { let b = 1e9, o = null; for (const k in ground.lines) { const L = ground.lines[k]; for (let i = 0; i < L.length - 4; i += 4) { const d = (L[i] - x) ** 2 + (L[i + 2] - z) ** 2; if (d < b && L[i + 1] > 0.1) { b = d; o = [L[i], L[i + 2], Math.atan2(L[i + 4] - L[i], L[i + 6] - L[i + 2])]; } } } const c = wardAt(x, z, 10); if (c >= 0) { const C = CITIES[c], gx = NS.map(([v]) => [C.x + v + 2.4, clamp(z, C.z - CD + 8, C.z + CD - 8), 0]), gz = EW.map(([v]) => [clamp(x, C.x - CW + 8, C.x + CW - 8), C.z + v + 2.4, Math.PI / 2]); for (const q of [...gx, ...gz]) { const d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < b) { b = d; o = q; } } } return o; }
function callVehicle() { if (might?.held?.own) might.toss(0); const w = foot.w.pos, f = foot.w.fwd, n = ground.normal(w.x, w.z, {}, 3), o = n.y > 0.9 && wardAt(w.x, w.z, 6) < 0 && ground.height(w.x, w.z) > 0.2 ? [w.x + f[0] * 6, w.z + f[2] * 6, foot.w.yaw + Math.PI / 2] : nearestRoad(w.x, w.z); if (!o) return; me.v.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); me.frozen = false; me.park = 0; me.v.place(o[0], o[1], o[2], 0.4); me.safe.length = 0; ui.note(`Your vehicle is ${Math.round(Math.hypot(o[0] - w.x, o[1] - w.z))} m away`, 2.5); if (Math.hypot(o[0] - w.x, o[1] - w.z) > 40) life.way = { x: o[0], z: o[1], name: 'Your vehicle' }; }
let way = null, might = null, coast = null; function powers(dt) { might ||= new Might({ scene, traffic: () => traffic, me: () => me, foot: () => foot, look, ground, fx, signs, snd, pan, note: (...a) => ui.note(...a), net: () => net, others, wound, aimPoint, hit: gP, free: () => { me.v.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); me.frozen = false; me.park = 0; me.v.hold(false); } }); if (!traffic.struck) { traffic.struck = (f, n) => wound(f, n, 1); traffic.smoke = (x, y, z) => fx.smoke(x, y, z, 0, 1.6, 0, true); traffic.crash = (c, v) => { tA.set(c.x, c.y, c.z); snd.thud(Math.min(1, v * 0.05) / (1 + c.d * 0.03)); dust(c, 8, 3); }; } might.update(dt, !!foot && foot.w.pw === 1 && zoomIn && !arm.id && !busy()); }
function parkTick(dt) { // once it has come to rest the empty vehicle is fixed in place, even when the ground under it is put away
  if (me.frozen || might?.held?.own) return; me.park += dt; const far2 = Math.hypot(me.v.pos.x - foot.w.pos.x, me.v.pos.z - foot.w.pos.z) > 24; if ((me.v.held && me.park > 0.5) || me.park > 4 || far2) { if (!me.v.held) { me.v.place(me.v.pos.x, me.v.pos.z, Math.atan2(me.v.fwd[0], me.v.fwd[2]), 0.02); } me.v.body.setBodyType(RAPIER.RigidBodyType.Fixed, true); me.v.read(); me.v.ppos = { ...me.v.pos }; me.v.prot = { ...me.v.rot }; me.frozen = true; const p = me.v.pos, q = me.v.rot; net.send({ t: 'park', p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] }); }
}
// something to stand on for feet and shots to find
const wires = (p) => net.send({ t: 'line', p });
function walk(dt) {
  const w = foot.w, go = !busy() && !typing(), k = (...a) => (go && a.some((x) => K.has(x)) ? 1 : 0), P = foot.press, hit = (c) => go && P.has(c); stream(w.pos.x, w.pos.z); parkTick(dt); w.pw = life.me.pw; const swing = w.pw === 0 && !arm.id && zoomIn, run = k('ShiftLeft', 'ShiftRight') && !life.me.rite && !(arm.id && (fire || zoomIn)), aim = !!arm.id && w.state === 'ground' && !w.deep && !(run && Math.hypot(w.vel.x, w.vel.z) > 4.2);
  w.step(dt, { f: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), s: k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight'), run, jump: hit('Space'), up: k('Space'), down: k('KeyC', 'ControlLeft'), downP: hit('KeyC') || hit('ControlLeft'), power: !shrine() && (k('KeyF') || (go && swing)), powerP: w.pw === 0 && !shrine() && (hit('KeyF') || hit('Right')), zip: hit('KeyQ'), trick: hit('KeyX'), yaw: look.yaw, pitch: look.pit, aim, eye: cam.position }); P.clear(); foot.aim = aim;
  for (const e of w.events) HEAR[e]?.(w); w.events.length = 0; const strung = w.line || w.lines2; if (foot.line && !strung) { foot.line = false; wires(null); }
  if (w.hit > 6 && w.pos) { snd.thud(Math.min(0.7, w.hit * 0.03)); if (w.hit > 14) dust(w.pos, 14, 3); } w.hit = 0;
  const sp = Math.hypot(w.vel.x, w.vel.z), p = w.pos, wall = w.state === 'wall' && w.speed > 2, steps = w.state === 'ground' && w.slideT < 0 && w.landT < 0; if ((steps && sp > 0.4) || wall) { const v = wall ? w.speed : sp; foot.stride += v * dt / (v > 5 ? 1.35 : v > 2.4 ? 1.05 : 0.72); if (foot.stride > 1) { foot.stride %= 1; const mx = ground.surface(p.x, p.z); snd.foot(Math.min(1, 0.35 + v * 0.09), wall || mx.tar > 0.5 || mx[2] > 0.5); if (w.pw === 2 && sp > 14) for (let n = 0; n < 3; n++) fx.add(p.x, p.y + 0.3 + Math.random(), p.z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.35, 0.05, 0.05, 2, 1, 3, 2.4, 0.6, 0.9); } }
  if ((w.slideT >= 0 || w.skid) && Math.random() < dt * 40) fx.add(p.x, p.y + 0.1, p.z, (Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2, 0.6, 0.12, 0.9, -0.1, 1.8, 0.5, 0.42, 0.32, 0.22);
  if ((foot.trail = (foot.trail || 0) - dt) > 0) for (const q of [-0.42, 0.42]) { const c = Math.cos(w.yaw), z = Math.sin(w.yaw); fx.add(p.x + c * q - w.vel.x * 0.03, p.y + 0.9 - w.vel.y * 0.03, p.z - z * q - w.vel.z * 0.03, 0, 0, 0, 2.2, 0.13, 0.35, 0, 0.6, 1, 1, 1, 0.42 * Math.min(1, foot.trail * 2)); } // two streams of cloud left behind
  if (w.state === 'fly' && w.speed > 26 && Math.random() < dt * 40) fx.add(p.x - w.vel.x * 0.02, p.y + 0.9, p.z - w.vel.z * 0.02, 0, 0, 0, 0.8, 0.12, 0.5, 0, 0.5, 0.9, 0.92, 0.95, 0.12); snd.gust(w.state === 'ground' && w.pw !== 2 ? 0 : w.speed); me.p.copy(me.v.pos); me.q.copy(me.v.rot);
  foot.av.update(dt, { x: p.x, y: p.y, z: p.z, yaw: w.yaw, lean: w.lean, anim: foot.fist > 0 ? 'punch' : w.anim, rate: foot.fist > 0 ? 1.5 : w.rate, v: w.speed || 0, vy: w.vel.y, aim: aim ? clamp(look.pit, -0.95, 1.15) : null, arm: w.state === 'ground' || w.state === 'air' ? arm.id : null, hang: w.line, two: w.lines2, gaze: look.yaw, lift: !!might?.held, floor: (x, z) => w.foot(x, z) }); foot.fist -= dt; foot.av.show(camS.near > 0.7 && !(scoped() && camS.near < 2));
}
// a wave in the air, like the cloud behind a jet as it breaks through: yours and everyone else's
function wave(p, d, k) {
  const q = 1 / (1 + cam.position.distanceTo(tA.set(p.x, p.y, p.z)) * 0.02); snd.boom((0.35 + k * 0.07) * q, pan(tA)); whoosh(520 + k * 70, 0.6 * q, 0.6); signs.cone(p, d, k); const l = Math.hypot(d[0], d[2]) || 1e-3, ax = l < 0.02 ? [1, 0, 0] : [d[2] / l, 0, -d[0] / l], bx = [d[1] * ax[2] - d[2] * ax[1], d[2] * ax[0] - d[0] * ax[2], d[0] * ax[1] - d[1] * ax[0]];
  for (let i = 0; i < 30; i++) { const a = i * 0.2094 + Math.random() * 0.15, c = Math.cos(a), s = Math.sin(a), r = 1 + Math.random() * 0.4, v = 7 + k + Math.random() * 3, e = [0, 1, 2].map((n) => ax[n] * c + bx[n] * s); fx.add(p.x + e[0] * r - d[0], p.y + 0.95 + e[1] * r - d[1], p.z + e[2] * r - d[2], e[0] * v + d[0] * 16, e[1] * v + d[1] * 16, e[2] * v + d[2] * 16, 0.6 + Math.random() * 0.3, 0.3, 1.9, 0, 3, 0.95, 0.97, 1, 0.1); }
}
function dust(p, n, s) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + Math.random() * 0.2; fx.add(p.x + Math.cos(a) * 0.4, p.y + 0.15, p.z + Math.sin(a) * 0.4, Math.cos(a) * s, 0.7, Math.sin(a) * s, 0.9, 0.2, 1, -0.1, 1.8, 0.45, 0.36, 0.25, 0.25); } }
// what each move sounds and looks like, and what the others must be told
const whoosh = (f, k, d = 0.25) => snd.puff('bandpass', f, f * 0.35, 0.8, k, d), HEAR = {
  line: (w) => { snd.zip(); foot.line = true; const q = w.line || w.z; wires([q.x, q.y, q.z]); }, burst: (w) => { snd.zip(); whoosh(900, 0.3); foot.line = true; const [a, b] = w.lines2; wires([a.x, a.y, a.z, b.x, b.y, b.z]); }, miss: () => { const n = performance.now(); if (n - (foot.missAt || 0) > 2500) { foot.missAt = n; ui.note('Nothing near enough for the line to hold', 1.5); } },
  let: () => whoosh(700, 0.14), sweet: () => { whoosh(1400, 0.3, 0.4); snd.beep(990, 0.07, 0.05); }, jump: (w) => snd.puff('lowpass', 500, 200, 0.7, w.pw >= 0 ? 0.3 : 0.1, 0.2), leap: (w) => { whoosh(600, 0.35); dust(w.pos, 10, 2.5); }, bigleap: (w) => { snd.boom(0.35); whoosh(500, 0.5, 0.7); dust(w.pos, 22, 5); }, boom: () => snd.boom(0.6), fly: (w) => { snd.boom(0.3); dust(w.pos, 14, 4); if (!st.flew) { st.flew = 1; keep(); ui.note('Look where you want to go and hold W. Shift goes fast, each press of Space throws a wave and shoots you forward, C goes down, F stops flying.', 6); } }, drop: () => whoosh(500, 0.2),
  surge: (w) => { wave(w.pos, w.sd, w.waves); foot.trail = 1.8; }, dash: () => { snd.boom(0.3); whoosh(1100, 0.5, 0.35); }, trick: () => whoosh(800, 0.22, 0.3), slide: () => whoosh(400, 0.3, 0.6), slamstart: () => whoosh(1500, 0.5, 0.5), landed: () => snd.thud(0.4), wall: () => snd.foot(0.9, true), vault: () => whoosh(700, 0.2), slam: () => shake() };
// the ground shakes around you: VOLT by hand, SKYWARD by falling on it
function shake() { const w = foot.w; slam(w.pos.x, w.pos.y, w.pos.z); net.send({ t: 'slam', p: [w.pos.x, w.pos.y, w.pos.z] }); for (const o of others.values()) if (o.seen && Math.hypot(o.pos.x - w.pos.x, o.pos.z - w.pos.z) < 15) net.send({ t: 'hit', id: o.id, w: 'slam' }); }
function power() { // F, for the powers that work on a press
  const w = foot.w; if (w.pw < 0) return ui.note('You have no power yet. Press P and choose Powers to find one.', 3); if (w.pw === 1) return w.toggleFly(); const now = performance.now(); if (now - (foot.slamAt || 0) < 1400) return; foot.slamAt = now; foot.fist = 0.45; shake();
}
function slam(x, y, z) { signs.ring(x, y, z, 15); const d = cam.position.distanceTo(tA.set(x, y, z)); snd.boom(1 / (1 + d * 0.03), pan(tA)); for (let n = 0; n < 40; n++) { const a = n * 0.157 + Math.random() * 0.1, s = 6 + Math.random() * 8; fx.add(x + Math.cos(a), y + 0.2, z + Math.sin(a), Math.cos(a) * s, 1 + Math.random() * 3, Math.sin(a) * s, 1.4, 0.35, 1.8, 0.3, 2.2, 0.5, 0.4, 0.28, 0.35); } }

// ---- weapons: carried by the person, never by the vehicle ----
const scoped = () => foot && foot.aim && zoomIn && ARMS[arm.id]?.scope;
function takeOut(id) {
  if (!foot) return ui.note('Get out first. You carry the weapons, not the vehicle.', 2.5); if (!id || arm.id === id) { arm.id = null; arm.load = 0; snd.click(1); return; } if (!life.w.guns) return ui.note('The Chief Minister has banned weapons', 2); if (!life.me.g.includes(id)) return ui.note(`You do not own a ${ARMS[id].n.toLowerCase()}. Garages sell them: press P and choose Weapons.`, 3);
  loadGuns(id); arm.id = id; arm.load = 0; arm.t = 0.35; arm.mag[id] ??= ARMS[id].mag; snd.click(2); if (!st.armed) { st.armed = 1; keep(); ui.note('Click to shoot, right mouse button to aim closely, R to reload.', 5); }
}
function reload() { const A = ARMS[arm.id]; if (!A || arm.load > 0 || arm.mag[arm.id] === A.mag) return; arm.load = A.load; snd.click(3); }
function punch() { if (might?.strike()) return; if (foot.fist > 0 || foot.w.state !== 'ground') return; foot.fist = 0.5; foot.w.yaw = look.yaw; whoosh(900, 0.16, 0.14); const p = foot.w.pos; for (const o of others.values()) if (o.seen) { const x = o.pos.x - p.x, z = o.pos.z - p.z, d = Math.hypot(x, z); if (d < (o.foot ? 1.7 : 3) && (x * Math.sin(look.yaw) + z * Math.cos(look.yaw)) / (d || 1) > 0.5) { net.send({ t: 'hit', id: o.id, w: 'fist' }); snd.thud(0.4); return; } }
  let b = null, e = 2.1; for (const f of traffic.folk) if (f.cx !== undefined && f.hp > 0) { const x = f.cx - p.x, z = f.cz - p.z, d = Math.hypot(x, z); if (d < e && Math.abs(f.cy - p.y) < 1.4 && (x * Math.sin(look.yaw) + z * Math.cos(look.yaw)) / (d || 1) > 0.35) { e = d; b = f; } }
  if (b) setTimeout(() => { if (foot && b.cx !== undefined) wound(b, foot.w.pw >= 0 ? 60 : 34, 1.35); }, 190);
}
// someone in the street is hurt by you: they bleed, fall, and everyone else sees it too
const PAIN = { pistol: 38, smg: 22, shotgun: 16, rifle: 42, sniper: 130 };
function wound(f, n, h) {
  const p = at(), w = [f.cx, f.cy, f.cz], end = traffic.hurt(f, n, p.x, p.z, true); net.send({ t: 'npc', p: [...w, n] }); snd.thud(end ? 0.6 : 0.4);
  for (let i = 0; i < 7; i++) fx.add(w[0], w[1] + h, w[2], (Math.random() - 0.5) * 2, Math.random() * 1.6, (Math.random() - 0.5) * 2, 0.5, 0.03 + Math.random() * 0.04, 0.12, 5, 1, 0.22, 0.012, 0.01, 0.8); scare(p, 22); return end;
}
// the guards of Palm Heights do not run: they shoot back
function guards(dt) {
  const t = at(), up = foot ? 1.1 : 0.8; for (const f of traffic.folk) {
    if (!f.guard || f.hp <= 0 || f.cx === undefined || !(f.cross > 0)) continue; const d = Math.hypot(f.cx - t.x, f.cz - t.z); if (d > 70) continue; f.ax = t.x; f.az = t.z; if ((f.shot -= dt) > 0) continue; f.shot = 0.7 + Math.random() * 0.6;
    gO.set(f.cx + Math.sin(f.face) * 0.6, f.cy + 1.42, f.cz + Math.cos(f.face) * 0.6); gP.set(t.x, t.y + up, t.z); gD.subVectors(gP, gO); const l = gD.length(); gD.divideScalar(l || 1); if (rayWorld(gO, gD, l) < l - 2.4) continue;
    const sure = Math.random() < clamp(0.72 - d * 0.009, 0.15, 0.7); if (!sure) { gP.x += (Math.random() - 0.5) * 2.4; gP.y += Math.random(); } bang(gM.copy(gO), gP, 'pistol', 0.8 / (1 + d * 0.03), pan(gM), sure); if (sure) net.send({ t: 'ouch' });
  }
}
// the edge of Palm Heights: nobody passes without a pass, by road, on foot or through the air
const ajob = () => { const j = life.me.job; return !!j && (PLACES[j.a].c === 2 || PLACES[j.b].c === 2); }, allowed = () => life.me.s || life.me.w === 2 || ajob(), inRich = (p) => wardAt(p.x, p.z, -2) === 2 && p.z - CITIES[2].z < CD + AVE.l - 13; let outside = null, warnT = 0;
function border(dt) {
  warnT -= dt; const p = at(); if (allowed() || !inRich(p)) { outside = [p.x, p.y, p.z]; return; }
  if (!outside || Math.hypot(outside[0] - p.x, outside[2] - p.z) > 30) { const C = CITIES[2]; outside = [C.x, 0, C.z + CD + AVE.l + 12]; } const [x, y, z] = outside;
  if (foot) { const w = foot.w, v = w.vel, dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz) || 1; w.pos.x = x + (dx / l) * 0.3; w.pos.z = z + (dz / l) * 0.3; w.pos.y = Math.max(y, w.floor(w.pos.x, w.pos.z)); w.col.setTranslation({ x: w.pos.x, y: w.pos.y + 0.86, z: w.pos.z }); v.x = (dx / l) * 5; v.z = (dz / l) * 5; if (w.state === 'swing' || w.state === 'zip' || w.state === 'wall') w.to('air'); }
  else { const f = me.v.fwd; me.v.place(x, z, Math.atan2(f[0], f[2]), 0.15); me.safe.length = 0; }
  if (warnT <= 0) { warnT = 3; snd.beep(240, 0.25, 0.25); ui.note(`Guard: nobody enters Palm Heights without a pass. A pass costs ${rupees(PASS)}. Buy it at a gate with B.`, 5); for (const g of traffic.folk) if (g.guard && g.hp > 0) { g.ax = p.x; g.az = p.z; g.watch = 6; } }
}
const atGate = () => { const p = at(); return !life.me.s && life.me.w !== 2 && GATES.some((g) => g.c === 2 && Math.hypot(p.x - g.x, p.z - g.z) < 60); };
// ---- a power, and its price ----
const shrine = () => { if (!foot) return null; const p = foot.w.pos, i = POWERS.findIndex((P) => Math.hypot(P.x - p.x, P.z - p.z) < 4); return i >= 0 && !life.me.p?.includes(i) ? { i, P: POWERS[i] } : null; };
function vow(dt) {
  const s = shrine(), R = life.me.rite;
  if (R) { const p = foot?.w.pos, left = Math.max(0, (R.at - net.now()) / 1000), P = POWERS[R.i]; ui.big(`Stay in the light. It is taking everything you have: ${left.toFixed(0)}`, true); vow.on = 1; if (p) for (let n = 0; n < 3; n++) { const a = Math.random() * 6.28, c = new THREE.Color(P.glow); fx.add(p.x + Math.cos(a) * 0.9, p.y + 0.1, p.z + Math.sin(a) * 0.9, -Math.cos(a) * 0.8, 2.4, -Math.sin(a) * 0.8, 1.1, 0.05, 0.03, -0.4, 0.4, c.r * 4, c.g * 4, c.b * 4, 0.9); } return; }
  if (vow.on) { vow.on = 0; if (!race) ui.big(''); } if (!s || !K.has('KeyF') || busy()) { vow.t = 0; return; } vow.t = (vow.t || 0) + dt; if (vow.t > 1.5) { vow.t = -2; net.send({ t: 'power', a: 'claim', i: s.i }); }
}
// ---- the wheels: hold Q for weapons, Tab for powers, point with the mouse, let go ----
let wheel = null; const cutWheel = () => { if (!wheel) return; clearTimeout(wheel.t); wheel = null; ui.wheel(null); };
function spinWheel(k) {
  if (wheel) return; const G = k === 'KeyQ'; wheel = { k, x: 0, y: 0, open: false, t: setTimeout(() => {
    if (!wheel) return; wheel.open = true;
    wheel.items = G ? [{ id: null, n: 'Empty hands', s: 'Fists' }, ...ARM_IDS.map((id) => { const own = life.me.g.includes(id); return { id, n: ARMS[id].n, s: own ? `${arm.mag[id] ?? ARMS[id].mag} / ${ARMS[id].mag}` : `${rupees(ARMS[id].price)} at a garage`, off: !own }; })]
      : [{ i: -1, n: 'No power', s: 'Your own clothes' }, ...POWERS.map((P, i) => { const own = life.me.p?.includes(i); return { i, n: P.name, s: own ? P.what : `${P.jobs} jobs and ${rupees(P.cost)}`, off: !own, c: '#' + P.glow.toString(16).padStart(6, '0') }; })];
    wheel.sel = Math.max(0, wheel.items.findIndex((o) => (G ? o.id === arm.id : o.i === life.me.pw))); ui.wheel(wheel);
  }, G ? 170 : 60) };
}
function stopWheel(k) {
  if (!wheel || wheel.k !== k) return; const w = wheel, G = k === 'KeyQ'; cutWheel(); if (!w.open) { if (G && foot) foot.press.add('KeyQ'); return; } const o = w.items[w.sel]; if (!o) return;
  if (o.off) return ui.note(G ? `You do not own a ${o.n.toLowerCase()}. Garages sell them.` : `${o.n} is not yours yet. Finish ${POWERS[o.i].jobs} jobs, save ${rupees(POWERS[o.i].cost)}, and give it all up in its light.`, 4);
  if (G) { if (o.id !== arm.id) takeOut(o.id); } else if (o.i !== life.me.pw) net.send({ t: 'power', a: 'use', i: o.i });
}
function pointWheel(dx, dy) { const w = wheel; w.x = clamp(w.x + dx, -90, 90); w.y = clamp(w.y + dy, -90, 90); if (Math.hypot(w.x, w.y) < 22) return; const n = w.items.length, a = (Math.atan2(w.x, -w.y) / 6.2832 + 1 + 0.5 / n) % 1, s = Math.floor(a * n) % n; if (s !== w.sel) { w.sel = s; snd.click(1); ui.wheel(w); } }
function rayPlayers(o, d, far) { // the nearest other player along a ray
  let best = null; for (const t of others.values()) { if (!t.seen) continue; let h = null; tB.subVectors(t.pos, o); const along = tB.dot(d); if (along < -8 || along > far + 8) continue;
    if (t.foot) { for (const y of [0.35, 0.8, 1.25, 1.6]) { tB.subVectors(t.pos, o); tB.y += y; const a = tB.dot(d), m = tB.addScaledVector(d, -a).length(); if (a > 0 && m < 0.36) h = Math.min(h ?? 1e9, a); } }
    else { tQ.copy(t.q).invert(); const p = tB.subVectors(o, t.pos).applyQuaternion(tQ).clone(), e = tC.copy(d).applyQuaternion(tQ), [w, ht, l] = t.S.size; let a = -1e9, b = 1e9; for (const [x, dx, lo, hi] of [[p.x, e.x, -w / 2, w / 2], [p.y, e.y, 0.15, ht], [p.z, e.z, -l / 2, l / 2]]) { const i = (lo - x) / (dx || 1e-9), j = (hi - x) / (dx || 1e-9); a = Math.max(a, Math.min(i, j)); b = Math.min(b, Math.max(i, j)); } if (a <= b && b > 0) h = Math.max(0, a); }
    if (h !== null && h < far && (!best || h < best.d)) best = { d: h, o: t }; } return best;
}
function rayWorld(o, d, far) { const h = world.castRay(new RAPIER.Ray(o, d), far, true, undefined, groups(GROUPS.car, GROUPS.solid)); let D = h ? h.timeOfImpact : far; for (let t = 1; t < D; t += 0.5 + t * 0.012) if (o.y + d.y * t < Math.max(0, ground.height(o.x + d.x * t, o.z + d.z * t))) { D = t; break; } return D; }
const gO = new V3(), gD = new V3(), gP = new V3(), gM = new V3(), gA3 = new V3();
// where a shot from the middle of the screen lands
function aimPoint(far, spread = 0) { cam.getWorldDirection(gD); if (spread) { gA3.set((Math.random() + Math.random() - 1), (Math.random() + Math.random() - 1), 0).multiplyScalar(spread).applyQuaternion(cam.quaternion); gD.add(gA3).normalize(); } gO.copy(cam.position).addScaledVector(gD, (camS.near || 0) * 0.9); const w = rayWorld(gO, gD, far), h = rayPlayers(gO, gD, w), c = traffic.ray(gO, gD, h ? h.d : w); gP.copy(gO).addScaledVector(gD, c ? c.d : h ? h.d : w); return { h: c ? null : h, c, w, air: !h && !c && w >= far }; }
function guns(dt) {
  if (arm.id && !life.w.guns) { arm.id = null; ui.note('The Chief Minister has banned weapons', 2); } const A = ARMS[arm.id], on = !!A && !!foot && !busy(), aim = on && foot.aim; arm.t -= dt; if (arm.load > 0 && (arm.load -= dt) <= 0) { arm.load = 0; arm.mag[arm.id] = A.mag; snd.click(1); } const sc = !!scoped(); $('aim').hidden = !aim || sc; $('scope').hidden = !sc; ui.ammo(A && foot ? arm.id : null, foot && A, arm.mag[arm.id] ?? 0, arm.load > 0);
  if (!aim || !fire || arm.t > 0 || arm.load > 0) return; if (!A.auto) fire = false; if (arm.mag[arm.id] <= 0) return reload(); arm.mag[arm.id]--; arm.t = A.rate;
  const n = A.pellets || 1, hurt = new Map(), got = new Map(), moving = Math.hypot(foot.w.vel.x, foot.w.vel.z) > 1 ? 1.7 : 1, from = foot.av.gun ? foot.av.tip : foot.w.pos; gM.copy(from); for (let i = 0; i < n; i++) { const { h, c, air } = aimPoint(A.reach, (n > 1 ? A.spread : A.spread * moving * (zoomIn ? 0.35 : 1))); bang(gM, gP, arm.id, i ? 0 : 1, 0, air || h || c); if (h) got.set(h.o.id, (got.get(h.o.id) || 0) + 1); if (c) { const e = hurt.get(c.f) || [0, 1.2]; e[0] += (PAIN[arm.id] || 30) * (c.head ? 3 : 1); if (c.head) e[1] = 1.6; hurt.set(c.f, e); } } for (const [f, [k, y]] of hurt) wound(f, k, y); foot.av.kick = 1;
  net.send({ t: 'shot', p: [gM.x, gM.y, gM.z, gP.x, gP.y, gP.z], w: ARM_IDS.indexOf(arm.id) }); for (const [id, k] of got) net.send({ t: 'hit', id, w: arm.id, n: k }); { const a = Math.min(1.3, look.pit + A.kick) - look.pit, b = (Math.random() - 0.5) * A.kick * 0.5; look.pit += a; look.yaw += b; look.ru = (look.ru || 0) + a; look.rs = (look.rs || 0) + b; } scare(foot.w.pos, 60);
  if (got.size || hurt.size) { $('aim').className = 'hit'; setTimeout(() => { $('aim').className = ''; }, 110); snd.beep(1500, 0.05, 0.08); } if (arm.mag[arm.id] <= 0) setTimeout(reload, 250);
}
const scare = (p, r) => traffic?.scare(p, r);
// what the streets have to mind: you, your vehicle, and everyone else's
const BODY = [], HUM = new Map(), bodies = () => {
  BODY.length = 0; BODY.mid = foot ? foot.w.pos : me.v.pos; const car = (S, p, f, v) => { const r = S.size[0] / 2 + 0.1, l = Math.max(0, S.size[2] / 2 - r), n = Math.max(1, Math.ceil(l / r)); for (let i = -n; i <= n; i++) BODY.push({ x: p.x + (f[0] * l * i) / n, z: p.z + (f[2] * l * i) / n, r, v }); };
  if (foot) BODY.push({ x: foot.w.pos.x, z: foot.w.pos.z, r: foot.w.pos.y - ground.height(foot.w.pos.x, foot.w.pos.z) > 2.2 ? -9 : 0.35, v: Math.hypot(foot.w.vel?.x || 0, foot.w.vel?.z || 0) * 0.5 }); car(me.v.spec, me.v.pos, me.v.fwd, me.frozen ? 0 : me.v.speed);
  for (const o of others.values()) if (o.seen && o.d < 300) { if (o.foot) BODY.push({ x: o.pos.x, z: o.pos.z, r: 0.35, v: o.sp * 0.5 }); else if (o.f) car(o.S, o.pos, o.f, o.sp); } return BODY;
};
// the two nearest engines of the traffic can be heard
const street = {
  horn(c) { tA.set(c.x, c.y, c.z); snd.horn(c.kind, 0.7 / (1 + c.d * 0.08), pan(tA)); },
  hum(on) { const L = on.filter((c) => c.d < 55 && c.kind !== 'cycle').sort((a, b) => a.d - b.d).slice(0, 2); for (const [c, k] of HUM) if (!L.includes(c)) { snd.drop(k); HUM.delete(c); } for (const c of L) { if (!HUM.has(c)) HUM.set(c, [...HUM.values()].includes('t1') ? 't2' : 't1'); const E = SPECS[c.kind].engine; tA.set(c.x, c.y, c.z); snd.drive(HUM.get(c), c.kind, E.cyl, E.idle + (c.v || 0) * E.red * 0.05, c.go > 0.2 ? 0.25 : 0, 0.5 / (1 + c.d * c.d * 0.006), pan(tA)); } },
};
function bang(a, b, id, k, p, clean) { signs.trace(a, b); const big = id === 'shotgun' || id === 'sniper'; if (k) { snd.shot(k, p, id); fx.add(a.x, a.y, a.z, 0, 0, 0, 0.06, big ? 0.22 : 0.12, 0.25, 0, 0, 5, 3.6, 1.6, 0.9); fx.add(a.x, a.y, a.z, 0, 0.5, 0, 0.5, 0.06, 0.35, -0.3, 1, 0.6, 0.6, 0.6, 0.16); } if (!clean) for (let i = 0; i < 5; i++) fx.add(b.x, b.y, b.z, (Math.random() - 0.5) * 2.4, 1 + Math.random() * 2, (Math.random() - 0.5) * 2.4, 0.5, 0.04 + Math.random() * 0.06, 0.4, 3, 1.4, 0.5, 0.42, 0.32, 0.4); }
function spawnAt() { const i = (net.id - 1) % 12, L = ground.lines.loop, a = Math.atan2(L[8] - L[0], L[10] - L[2]); return [CAMP.x - 8 + (i % 4) * 6.5, CAMP.z + 2 + ((i / 4) | 0) * 11, a]; }

function waiting() { lobby?.close(); lobby = new Lobby((l) => ui.rooms(l)); }
// how: { quick } any public server, { make, pub } a new one, { room, must } a known code
async function go(how = { quick: 1 }) {
  if (mode !== 'menu') return; mode = 'join'; onlyOwn(); if (how.must && how.room) st.room = how.room; keep(); lobby?.close(); lobby = null; snd.start(); const b = $('go').querySelector('[type=submit]'); b.textContent = 'Joining';
  net = new Net({ hi: onHi, msg: onMsg, state: (id, s) => others.get(id)?.track.add(s), status: (s) => ui.note(s), full: (m) => { mode = 'menu'; ui.locks(); waiting(); alert(m.t === 'none' ? `There is no server with the code ${m.room}. Check the code, or create a private server.` : m.t === 'far' ? 'That server cannot be reached from here right now. Try the code again in a minute.' : m.t === 'down' ? 'The account server does not answer. Try again in a minute.' : 'This server already has 12 players. Try another one.'); } });
  await net.join({ name: st.name || 'Driver', ...how, veh: st.veh, paint: st.paint, who: st.who, acct: st.acct, save: st.life }); const from = stood?.at, look0 = stood ? Math.atan2(cam.position.x - from[0], cam.position.z - from[2]) : 0; stood?.dispose(); stood = null; if (!have(st.veh)) try { await fetchCar(st.veh); } catch { st.veh = st.own = 'suv'; }
  $('menu').hidden = true; $('hud').hidden = false; mode = 'drive';
  if (Q.has('auto') || !from) { const [x, z, y] = Q.has('auto') ? spawnAt() : spawnHome(); makeMine(x, z, y); camS.yaw = y; camS.off = 0; cut(); }
  else { // from where you stand in the menu. With others on the server, each has a place of their own along the same meadow
    const n = net.id && !net.local ? (net.id - 1) % 12 : 0, moved = n || me.m.id !== st.veh; if (moved) { let at0 = [me.v.pos.x, me.v.pos.z]; if (n) for (const [dx, dz] of BAYS.slice(n - 1)) { const x = -76 + dx, z = 226 + dz, h = ground.height(x, z), N = ground.normal(x, z, {}, 3); if (h > 0.3 && N.y > 0.93) { at0 = [x, z]; break; } } makeMine(at0[0], at0[1], 1.15); stream(at0[0], at0[1]); const c = me.v.ctl; c.hand = 1; for (let i = 0; i < 200; i++) { me.v.step(H); world.step(); } me.v.read(); me.p.copy(me.v.pos); me.q.copy(me.v.rot); posed(); from.splice(0, 3, ...stood.at); stood.dispose(); stood = null; }
    camS.yaw = Math.atan2(me.v.fwd[0], me.v.fwd[2]); camS.off = 0; camS.pit = 0; cut(); if (n) camera(0.016); climbIn(from, look0);
  }
  ui.note(net.local ? 'No server found, so you are playing alone. P opens the city board, Esc shows the controls.' : how.make && !net.pub ? `Your private server is ready. Friends join with the code ${net.room}` : 'P opens the city board for work, Esc shows the controls.', how.make ? 12 : 6); if (net.room && !net.local && !net.pub) ui.chat('', `Server code: ${net.room}`);
}
function toMenu() { offBoard(); leaveFoot(); life.show(false); $('map').hidden = true; life.way = null; life.me.job = null; life.me.rite = null; outside = null; net.leave(); for (const id of [...others.keys()]) gone(id); endRace(); openHelp(false); $('hud').hidden = true; $('menu').hidden = false; mode = 'menu'; ui.locks(); spawnMenu(); waiting(); }

// ---- other players ----
const coming = new Map(); // players whose car is still on its way here
function came(p) {
  gone(p.id); if (!have(p.veh)) { coming.set(p.id, p); fetchCar(p.veh).then(() => coming.get(p.id) === p && came(p), () => coming.get(p.id) === p && came({ ...p, veh: 'suv' })); return; } const f = fit(p.ups), m = buildVehicle(p.veh, p.paint, p.name.toUpperCase(), { fine: level !== 'low', who: p.who, pw: p.pw, mods: f, lift: liftOf(f) + SPECS[p.veh].axles[0].r * (bigOf(f) - 1), big: bigOf(f) }), S = SPECS[p.veh]; scene.add(m.group); m.group.visible = false;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -200 - p.id * 9, 0)), g = groups(GROUPS.car, GROUPS.car);
  for (const [hx, hy, hz, x, y, z] of S.hull) world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0.3).setRestitution(0.05).setCollisionGroups(g), body);
  others.set(p.id, { ...p, m, body, S, track: new Track(), ang: 0, pos: new V3(), q: new THREE.Quaternion(), sp: 0, seen: false, vel: [0, 0, 0], cp: new V3(), cq: new THREE.Quaternion() });
}
function gone(id) { coming.delete(id); const o = others.get(id); if (!o) return; o.m.dispose(); o.av?.dispose(); world.removeRigidBody(o.body); snd.drop(id); ui.untag(id); others.delete(id); }
const nameOf = (id) => (id === 0 ? 'The guards' : id === net.id ? st.name || 'Driver' : others.get(id)?.name || '?');
function onHi(m) { for (const id of [...others.keys()]) gone(id); m.players.forEach(came); if (m.race) race = { ...m.race, phase: 'join' }; }
function onMsg(m) {
  if (m.t === 'me') { const hurt = m.hp + m.vhp < life.me.hp + life.me.vhp - 2, pw = life.me.pw, first = m.p.length > (life.me.p?.length ?? 0) && onMsg.seen; onMsg.seen = 1; if (st.acct && !m.acct && !net.local) { st.acct = null; ui.note('Your sign-in has run out. Sign in again from the menu to load your account.', 6); } if (onMsg.seen > 1 && m.j > life.me.j) { const n = ORDER.filter((v) => NEED[v] > life.me.j && NEED[v] <= m.j); if (n.length) setTimeout(() => ui.note(`Unlocked: ${n.map((v) => SPECS[v].name).join(' and ')}. Take it out at any garage.`, 8), 2500); } onMsg.seen = 2; if (!m.all && NEED[st.veh] > m.j) { st.veh = 'suv'; refit(); } Object.assign(life.me, m); st.life = { m: m.m, w: m.w, u: m.u, g: m.g, p: m.p, ap: m.pw, s: m.s, j: m.j, all: m.all }; net.me.save = st.life; keep(); if (hurt) { $('hud').classList.add('hurt'); setTimeout(() => $('hud').classList.remove('hurt'), 160); snd.thud(0.3, !foot); } if (pw !== m.pw && !foot && mode === 'drive' && me.look !== `${st.who},${m.pw}`) refit(); if (pw !== m.pw && foot) { foot.av.dispose(); foot.av = new Avatar(scene, st.who, m.pw); if (m.pw >= 0) { snd.boom(first ? 1 : 0.3); if (first) slam(foot.w.pos.x, foot.w.pos.y, foot.w.pos.z); ui.note((first ? `${POWERS[m.pw].name} is yours for good. ` : '') + ['Hold F or the right mouse button to swing, let go on the way up. Q zips to a ledge, Space pulls you forward.', 'Press F to fly. Hold Space for a great leap, hold Shift in the air to glide, Q slams down.', 'Hold Shift to run like lightning. F shakes the ground.'][m.pw], 9); } } life.draw(); }
  else if (m.t === 'world') { life.w = m; life.draw(); } else if (m.t === 'say') ui.note(m.s, 4); else if (m.t === 'news') ui.chat('', m.s); else if (m.t === 'fitted') { refit(); ui.note('Fitted', 1.5); } else if (m.t === 'home') { life.show(false); toHome(); ui.note('Home again', 2); }
  else if (m.t === 'park') { const o = others.get(m.id); if (o) o.park = { p: m.p, q: m.q }; } else if (m.t === 'line') { const o = others.get(m.id); if (o) { o.line = m.p && { x: m.p[0], y: m.p[1], z: m.p[2] }; o.two = m.p?.length === 6 ? [o.line, { x: m.p[3], y: m.p[4], z: m.p[5] }] : null; if (m.p && o.seen) snd.zip(1 / (1 + o.pos.distanceTo(cam.position) * 0.06), pan(o.pos)); } }
  else if (m.t === 'shot') { const o = others.get(m.id); if (m.p?.length === 6) { gM.fromArray(m.p); if (o?.av?.gun) { gM.copy(o.av.tip); o.av.kick = 1; } gP.fromArray(m.p, 3); bang(gM, gP, ARM_IDS[m.w] || 'pistol', 1 / (1 + gM.distanceTo(cam.position) * 0.02), pan(gM)); } }
  else if (m.t === 'npc') { if (m.p?.length === 4) { const f = traffic.close(m.p[0], m.p[2], 3), o = others.get(m.id); if (f) traffic.hurt(f, m.p[3], o?.pos.x ?? m.p[0] + 1, o?.pos.z ?? m.p[2], false); } }
  else if (m.t === 'kick') { toMenu(); ui.note('You signed in somewhere else, so this game was closed.', 6); }
  else if (m.t === 'slam') { if (m.p) { slam(...m.p); const d = Math.hypot(me.v.pos.x - m.p[0], me.v.pos.z - m.p[2]); if (d < 15 && !me.frozen) { const k = (1 - d / 15) * me.v.spec.mass, j = (me.v.pos.x - m.p[0]) / (d || 1), l = (me.v.pos.z - m.p[2]) / (d || 1); me.v.hold(false); me.v.body.applyImpulse({ x: j * k * 3.5, y: k * 4, z: l * k * 3.5 }, true); } if (foot) { const w = foot.w, e = Math.hypot(w.pos.x - m.p[0], w.pos.z - m.p[2]); if (e < 15) { w.to('air'); w.vel.y = 7 * (1 - e / 15); w.vel.x += (w.pos.x - m.p[0]) / (e || 1) * 8; w.vel.z += (w.pos.z - m.p[2]) / (e || 1) * 8; } } } }
  else if (m.t === 'beam') { if (m.p) { const A = new V3(m.p[0], m.p[1], m.p[2]), B = new V3(m.p[3], m.p[4], m.p[5]); signs.trace(A, B, true); for (let i = 0; i < 4; i++) fx.add(B.x, B.y, B.z, (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5, 0.4, 0.05, 0.02, 6, 1, 4, 1.2, 0.2, 1, 1); } }
  else if (m.t === 'down') { if (m.id === net.id) { toHome(); ui.big(m.by ? `${nameOf(m.by)} knocked you out` : 'The guards shot you down', true); for (const g of traffic.folk) g.cross = 0; setTimeout(() => !race && ui.big(''), 3500); } else { const o = others.get(m.id); if (o?.seen) for (let i = 0; i < 12; i++) fx.smoke(o.pos.x, o.pos.y + 1, o.pos.z, (Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3, !m.foot); } }
  else if (m.t === 'in') { came(m); ui.chat('', `${m.name} joined`); } else if (m.t === 'out') { ui.chat('', `${nameOf(m.id)} left`); gone(m.id); } else if (m.t === 'veh') came(m);
  else if (m.t === 'chat') ui.chat(nameOf(m.id), m.s);
  else if (m.t === 'horn') { const o = others.get(m.id); if (o?.seen) { const d = o.pos.distanceTo(cam.position); if (d < 200) snd.horn(o.veh, 1 / (1 + d * 0.06), pan(o.pos)); } }
  else if (m.t === 'race') { const fresh = race?.phase !== 'join'; race = { ...m, phase: 'join', mine: m.ids.includes(net.id) }; if (fresh && m.by !== net.id) { snd.beep(660, 0.3); ui.chat('', `${nameOf(m.by)} started a race: ${W.world.races[m.i].name}`); } }
  else if (m.t === 'grid') startRace(m);
  else if (m.t === 'ord' && race) { race.order = m.o; }
  else if (m.t === 'close') { if (race?.mine && !race.over) ui.note('The winner has finished. 90 seconds left.', 4); }
  else if (m.t === 'end') finish(m);
}

// ---- races ----
let gA, gB;
function makeGates() {
  const mk = (c, banner) => {
    const G = new THREE.Group(), m = (col, e = 0) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, emissive: col, emissiveIntensity: e }), y = m(c, 0.35), k = m(0x1b1b18), red = m(0xf3f0e6, 0.2);
    for (const s of [-5.2, 5.2]) for (let i = 0; i < 9; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 10), i % 2 ? k : y); p.position.set(s, i * 0.6 - 0.1, 0); p.castShadow = true; G.add(p); }
    if (banner) { const b = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.7, 0.06), y); b.position.y = 4.95; b.castShadow = true; G.add(b); for (let i = -4; i <= 4; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.08), i % 2 ? k : red); s.position.set(i * 1.12, 4.95, 0); G.add(s); } }
    G.visible = false; scene.add(G); return G;
  }; gA = mk(0xf2b705, true); gB = mk(0xf3f0e6, false);
}
function setGate(G, g) { G.visible = !!g; if (!g) return; G.position.set(g[0], g[3] - 0.1, g[1]); G.rotation.y = g[2]; }
function askRace(i) { if (race) return ui.note('A race is already running'); net.send({ t: 'race', i, total: W.world.races[i].gates.length - 1 }); }
function startRace(m) {
  const R = W.world.races[m.i], slot = m.ids.indexOf(net.id); if (slot < 0) { race = { ...m, phase: 'watch' }; return; }
  race = { ...m, phase: 'run', mine: true, g: 1, total: R.gates.length - 1, order: m.ids.map((id) => ({ id, n: 0, done: 0 })), beep: 4 }; const g = R.gates[0], k = 7 + Math.floor(slot / 2) * (SPECS[st.veh].size[2] + 5), s = slot % 2 ? -2.3 : 2.3, c = Math.cos(g[2]), n = Math.sin(g[2]); leaveFoot(); life.show(false);
  me.v.place(g[0] - n * k + c * s, g[1] - c * k - n * s, g[2], 0.3); camS.yaw = g[2]; camS.off = 0; cut(); setGate(gA, R.gates[1]); setGate(gB, R.gates[2]);
}
function endRace() { race = null; setGate(gA); setGate(gB); ui.race(); ui.big(''); }
function finish(m) { const was = race?.mine; endRace(); const L = m.o.filter((r) => r.done); if (!L.length) return was && ui.note('Race over'); L.forEach((r, i) => ui.chat('', `${i + 1}. ${nameOf(r.id)}  ${clock(r.done)}`)); if (was) { const i = L.findIndex((r) => r.id === net.id); ui.big(i === 0 ? (L.length > 1 ? `You won! ${clock(L[0].done)}` : `Finished in ${clock(L[0].done)}`) : i > 0 ? `Place ${i + 1}, ${clock(L[i].done)}` : 'Race over', true); setTimeout(() => !race && ui.big(''), 7000); } }
function raceTick() {
  if (!race) return; const now = net.now();
  if (race.phase === 'join') { const s = Math.max(0, Math.ceil((race.at - 4200 - now) / 1000)); ui.race(W.world.races[race.i].name, `${s} s`, race.mine ? `${race.ids.length} ready` : 'Press J to join'); return; }
  if (!race.mine) return ui.race();
  const R = W.world.races[race.i], t = now - race.at;
  if (t < 0) { const n = Math.ceil(-t / 1000); if (n !== race.beep && n <= 3) { race.beep = n; snd.beep(440, 0.16, 0.25); } ui.big(n <= 3 ? String(n) : ''); }
  else { if (race.beep) { race.beep = 0; snd.beep(880, 0.5, 0.28); } if (!race.over) ui.big(t < 900 ? 'GO' : ''); }
  if (!race.over && t > 0) { const g = R.gates[race.g], p = me.v.pos; if (g && Math.hypot(p.x - g[0], p.z - g[1]) < 7.5) { net.send({ t: 'gate', n: race.g }); race.g++; snd.beep(race.g > race.total ? 1100 : 760, 0.18, 0.2); if (race.g > race.total) { race.over = t; setGate(gA); setGate(gB); ui.big(clock(t), true); } else { setGate(gA, R.gates[race.g]); setGate(gB, R.gates[race.g + 1]); } } }
  const pos = race.order.findIndex((r) => r.id === net.id) + 1; ui.race(race.order.length > 1 ? `Position ${pos}/${race.order.length}` : R.name, clock(Math.max(0, race.over || t)), `${Math.min(race.g - 1, race.total)}/${race.total}`);
}

// ---- input ----
const K = new Set(), inp = { s: 0 }; let drag = null;
const typing = () => /INPUT|SELECT/.test(document.activeElement?.tagName), busy = () => !$('help').hidden || !$('map').hidden || life.open;
addEventListener('keydown', (e) => {
  if (typing()) { if (e.key === 'Escape' && life.open) life.show(false); if (document.activeElement === ui.say) { if (e.key === 'Enter') { const s = ui.say.value.trim(); if (s) net.send({ t: 'chat', s }); ui.say.value = ''; } if (e.key === 'Enter' || e.key === 'Escape') { ui.say.hidden = true; ui.say.blur(); } } return; }
  if (mode !== 'drive' || (board && e.code !== 'Escape')) return; const k = e.code; if (k !== 'Escape') grab(); if (/^(Arrow|Space|Tab)/.test(k)) e.preventDefault(); if (e.repeat) return; K.add(k);
  if (k === 'Escape') { if (life.open) life.show(false); else if (!$('map').hidden) $('map').hidden = true; else openHelp($('help').hidden); }
  else if (k === 'KeyP') { if (document.pointerLockElement) document.exitPointerLock(); $('map').hidden = true; if ($('help').hidden) life.show(!life.open, life.open ? null : nearGarage() ? 'garage' : 'work'); } else if (k === 'KeyM') { openMap($('map').hidden); } else if (busy()) return;
  else if (/^Digit[1-5]$/.test(k)) takeOut(ARM_IDS[+k[5] - 1]); else if (k === 'KeyE') { if (foot) getIn(); else stepOut(); }
  else if (k === 'Tab' || (foot && k === 'KeyQ')) spinWheel(k); else if (k === 'KeyB' && atGate()) net.send({ t: 'buy', w: 'pass' });
  else if (foot && /^(Space|Key[FRCGVZX]|Shift|Control)/.test(k)) { foot.press.add(k); if (k === 'KeyF' && foot.w.pw !== 0 && !shrine()) power(); else if (k === 'KeyG') { if (arm.id) takeOut(arm.id); might?.grab(); } else if (k === 'KeyR') { if (arm.id) reload(); else callVehicle(); } }
  else if (drivetrain(k)) return;
  else if (k === 'KeyC') { camS.mode = (camS.mode + 1) % 5; camS.off = camS.pit = 0; cut(); ui.note(['Chase camera', 'Close camera', 'Driver camera', 'Bonnet camera', 'Suspension camera'][camS.mode], 1.5); }
  else if (k === 'KeyR') { if (me.v.up[1] < 0.5 && !me.v.right180) rightUp(); else recover(); } else if (k === 'KeyF') winch(); else if (k === 'KeyH') { snd.horn(st.veh); net.send({ t: 'horn' }); } else if (k === 'KeyL') me.lights = !me.lights;
  else if (k === 'KeyN') ui.note(snd.toggle() ? 'Sound on' : 'Sound off', 1.5); else if (k === 'KeyT' || k === 'Enter') { e.preventDefault(); ui.say.hidden = false; ui.say.focus(); K.clear(); }
  else if (k === 'KeyJ' && race?.phase === 'join' && !race.mine) net.send({ t: 'ready' });
});
// gears, four-wheel drive, diff lock and low range, each on its own switch
function drivetrain(k) {
  const v = me.v, bike = v.spec.bike, say = (s) => { snd.thud(0.22, 1); ui.note(s, 2); return true; };
  if (k === 'KeyG') { v.automatic(!v.auto); st.auto = v.auto; keep(); return say(v.auto ? 'Automatic gears' : 'Manual gears. Shift goes up, Q goes down.'); }
  if (k === 'ShiftLeft' || k === 'ShiftRight' || k === 'KeyQ') { const was = v.auto, ok = v.shift(k === 'KeyQ' ? -1 : 1); if (was) { st.auto = false; keep(); } if (!ok) return say('Slow down first'); snd.thud(0.14, 1); if (was) ui.note('Manual gears. Press G for automatic.', 2); return true; }
  if (bike || !/Key[VZX]/.test(k)) return false;
  if (k === 'KeyV') { v.drive(!v.awd); return say(v.awd ? 'Four-wheel drive on' : `Four-wheel drive off: only the ${v.spec.fwd ? 'front' : 'rear'} wheels pull`); }
  if (k === 'KeyZ') { v.lock = !v.lock; return say(v.lock ? 'Diff lock on: every driven wheel turns together' : 'Diff lock off'); }
  v.low = !v.low; return say(v.low ? 'Low range on: more pull, less speed' : 'Low range off');
}
addEventListener('keyup', (e) => { K.delete(e.code); stopWheel(e.code); }); addEventListener('blur', () => { K.clear(); cutWheel(); });
const mouseLook = () => mode === 'drive' && foot, nearGarage = () => GARAGES.some((g) => Math.hypot(g.x - at().x, g.z - at().z) < 24);
function openMap(on) { if (on && document.pointerLockElement) document.exitPointerLock(); life.show(false); $('map').hidden = !on; K.clear(); }
// While you play, the mouse is hidden and belongs to the game: moving it looks
// around, no button needed. Any panel gives it back. Where the browser refuses
// the lock, the pointer is still hidden and still turns the view.
let held = false, seen = null; const locked = () => document.pointerLockElement === $('gl'), grab = () => { if (held && !locked()) try { $('gl').requestPointerLock()?.catch?.(() => {}); } catch { /* the hidden pointer still works */ } };
function turnView(dx, dy, k) { // by so many pixels, k radians each
  if (wheel?.open) return pointWheel(dx, dy);
  if (mouseLook()) { look.yaw -= dx * k; look.pit = clamp(look.pit - dy * k, -1.25, 1.3); return; }
  const o = camS.off - dx * k; camS.off = mode === 'drive' && camS.mode === 2 ? clamp(o, -2.4, 2.4) : wrap(o); camS.pit = clamp(camS.pit + dy * k * 0.67, -0.35, 0.95); camS.hold = 1.6;
}
document.documentElement.addEventListener('pointerleave', () => { seen = null; });
function holdMouse(dt) {
  if (held && seen && !drag && !locked()) { const m = innerWidth * 0.04, x = seen[0] < m ? seen[0] / m - 1 : seen[0] > innerWidth - m ? 1 - (innerWidth - seen[0]) / m : 0; if (x) turnView(x * dt, 0, 2.2); } // at the edge of the window the view keeps turning
  const want = mode === 'drive' && !busy(); if (want === held) return; held = want; seen = null; document.body.classList.toggle('play', want); if (want) grab(); else if (locked()) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => { if (!locked() && held) setTimeout(() => { if (held && !locked() && !busy() && document.hasFocus()) openHelp(true); }, 60); }); // the browser keeps Esc for itself while the mouse is held
$('gl').addEventListener('pointerdown', (e) => { document.activeElement?.blur?.(); if (mode === 'drive' && !foot) grab(); if (mouseLook()) { press(e.buttons); grab(); } drag = [e.clientX, e.clientY]; try { $('gl').setPointerCapture(e.pointerId); } catch { /* the mouse is already locked */ } }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { press(n === 'pointerup' ? e.buttons : 0); if (!e.buttons) drag = null; }); addEventListener('contextmenu', (e) => { if (mode === 'drive') e.preventDefault(); }); addEventListener('blur', () => press(0));
// a second button pressed while the first is held arrives only as a movement, so
// every mouse event is read for which buttons are down now
let BT = 0; function press(b) { b = mouseLook() ? b & 3 : 0; const on = b & ~BT, off = BT & ~b; BT = b; if (on & 2) { zoomIn = true; foot.press.add('Right'); } if (off & 2) zoomIn = false; if (off & 1) fire = false; if (!b) fire = zoomIn = false; if (on & 1 && !wheel?.open) { if (arm.id) fire = true; else punch(); } }
$('gl').addEventListener('pointermove', (e) => {
  if ((e.buttons & 3) !== BT && mouseLook()) press(e.buttons);
  const lock = locked(), last = drag || (held ? seen : null); if (held) seen = [e.clientX, e.clientY]; if (drag) drag = [e.clientX, e.clientY]; if (!lock && !last) return;
  const dx = clamp(lock ? e.movementX : e.clientX - last[0], -220, 220), dy = clamp(lock ? e.movementY : e.clientY - last[1], -220, 220); if (!dx && !dy) return;
  turnView(dx, dy, mouseLook() ? (lock ? 0.0023 : 0.005) * (cam.fov / 58) : lock ? 0.0026 : 0.006);
});
$('mini').addEventListener('click', () => mode === 'drive' && openMap(true)); $('panel').addEventListener('click', (e) => { if (e.target === $('panel')) life.show(false); });
$('gl').addEventListener('wheel', (e) => { camS.zoom = clamp(camS.zoom * (1 + Math.sign(e.deltaY) * 0.09), 0.5, 2.2); }, { passive: true });
$('map').querySelector('canvas').addEventListener('click', (e) => { // mark a place to drive to
  const r = e.target.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * SIZE - HALF, z = ((e.clientY - r.top) / r.height) * SIZE - HALF, w = life.way; if (w && Math.hypot(w.x - x, w.z - z) < 45) { life.way = null; return; }
  const near = [...PLACES, ...GARAGES.map((g) => ({ ...g, name: 'Garage' })), ...POWERS].map((p) => [Math.hypot(p.x - x, p.z - z), p]).sort((a, b) => a[0] - b[0])[0]; life.way = near[0] < 45 ? { x: near[1].x, z: near[1].z, name: near[1].name } : { x, z, name: 'Your mark' }; snd.beep(700, 0.08, 0.1); ui.note(`Follow the blue line to ${life.way.name === 'Your mark' ? 'your mark' : life.way.name}. Click the mark again to remove it.`, 4);
});
function openHelp(on) { if (on && document.pointerLockElement) document.exitPointerLock(); life.show(false); $('help').hidden = !on; K.clear(); if (on) { $('resume').focus({ preventScroll: true }); $('help').scrollTop = 0; } else document.activeElement?.blur(); }
function recover(auto) {
  const v = me.v, p = v.pos, now = performance.now(), again = now - (me.lastR || 0) < 4000; me.lastR = now; let at = null;
  if ((again || auto === 'deep' || v.water > 0.3) && me.safe.length) at = me.safe[Math.max(0, me.safe.length - 3)]; if (again) me.safe.length = Math.max(1, me.safe.length - 3);
  const yaw = Math.atan2(v.fwd[0], v.fwd[2]); if (at) v.place(at[0], at[1], at[2], 0.5); else v.place(p.x, p.z, yaw, 0.6); if (at) cut();
}
// overturned: hook the line to a tree (or a ground stake) on the far side and roll it back
function rightUp() {
  const v = me.v, U = v.up, F = v.fwd, p = v.pos; v.winch = null; let ax = -U[2], az = U[0]; const side = v.right[1] > 0 ? -1 : 1; if (Math.hypot(ax, az) < 0.35) { ax += F[0] * side; az += F[2] * side; } const l = Math.hypot(ax, az) || 1, dx = -az / l, dz = ax / l; // cross(axis, up)
  const r = (v.right180 = me.flip = { t: 0, side, p: null, at: null }); if (v.spec.bike) return ui.note('Picking the bike up', 2);
  let b = 1e9; const T = ground.trees; for (let i = 0; i < T.length; i += 6) { const x = T[i] - p.x, z = T[i + 2] - p.z; if (Math.abs(x) > 26 || Math.abs(z) > 26) continue; const d = Math.hypot(x, z), c = (x * dx + z * dz) / d; if (d > 4 && d < 26 && c > 0.8 && d * (1.8 - c) < b) { b = d * (1.8 - c); r.at = [T[i], T[i + 1] + 1.1, T[i + 2]]; } }
  if (!r.at) { const x = p.x + dx * (v.spec.size[2] + 3), z = p.z + dz * (v.spec.size[2] + 3); r.at = [x, ground.height(x, z) + 0.35, z]; r.stake = true; }
  const [w, h] = v.spec.size; let hi = -1e9; for (const s of [-1, 1]) for (const y of [h * 0.3, h * 0.85]) { const Y = s * w * 0.5 * v.right[1] + y * U[1]; if (Y > hi) { hi = Y; r.p = [s * w * 0.5, y, 0]; } }
  snd.thud(0.3, 1); ui.note('Rolled over. The winch is pulling you upright.', 4);
}
function winch() {
  const v = me.v; if (v.winch) { v.winch = null; return ui.note('Winch released', 1.5); } if (v.spec.bike) return ui.note('The bike has no winch. Press R instead.', 2);
  let b = 1e9, w = null; const T = ground.trees, R = ground.rocks, p = v.pos, f = v.fwd, test = (x, y, z) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < 5 || d > 36) return; const a = (dx * f[0] + dz * f[2]) / d; if (a < 0.45) return; const s = d * (1.7 - a); if (s < b) { b = s; w = { x, y, z, len: Math.hypot(dx, y - p.y, dz), pull: true, load: 0 }; } };
  for (let i = 0; i < T.length; i += 6) if (Math.abs(T[i] - p.x) < 36) test(T[i], T[i + 1] + 0.9, T[i + 2]); for (let i = 0; i < R.length; i += 8) if (Math.abs(R[i] - p.x) < 36 && R[i + 3] > 0.9) test(R[i], R[i + 1] + 0.4, R[i + 2]);
  if (!w) return ui.note('No tree or rock ahead to pull on', 2); v.winch = w; snd.thud(0.3, 1); ui.note('Winch pulling. Press F to release.');
}
function controls(dt) {
  const c = me.v.ctl, go = mode === 'drive' && !foot && !busy() && !(race?.phase === 'run' && race.mine && net.now() < race.at), k = (...a) => (go && a.some((x) => K.has(x)) ? 1 : 0);
  let t = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), s = k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight'), h = k('Space'); const pad = go && navigator.getGamepads?.().find?.((p) => p?.connected);
  if (pad) { const x = -pad.axes[0], g = (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0); if (Math.abs(x) > 0.12) s = x; if (Math.abs(g) > 0.04) t = g; if (pad.buttons[0]?.pressed) h = 1; }
  const r = s === 0 ? 6 : Math.sign(s) !== Math.sign(inp.s) ? 8 : 3.4; inp.s += clamp(s - inp.s, -r * dt, r * dt); c.throttle = t; c.steer = inp.s; c.hand = mode !== 'drive' || foot || board || (mode === 'drive' && !go) ? 1 : h; c.pitch = t;
  if (Q.has('auto')) auto(c);
}
// ?auto=loop : drives itself along a trail, for testing
let ai = 2; function auto(c) { if (Q.get('auto') === 'off') return; const L = ground.lines[Q.get('auto')] || ground.lines.loop, n = L.length / 4, v = me.v; if (mode !== 'drive') return; if (ai === 2 && !me.auto) { me.auto = 1; ai = Number(Q.get('at')) || 2; v.place(L[ai * 4], L[ai * 4 + 2], Math.atan2(L[ai * 4 + 8] - L[ai * 4], L[ai * 4 + 10] - L[ai * 4 + 2])); cut(); } while (Math.hypot(L[ai * 4] - v.pos.x, L[ai * 4 + 2] - v.pos.z) < 5 + Math.abs(v.vf) * 0.45) ai = (ai + 1) % n; const dx = L[ai * 4] - v.pos.x, dz = L[ai * 4 + 2] - v.pos.z; c.steer = clamp(Math.atan2(v.right[0] * dx + v.right[2] * dz, v.fwd[0] * dx + v.fwd[2] * dz) * 2.2, -1, 1); c.throttle = v.vf > (Number(Q.get('v')) || 11) ? 0 : 1; c.hand = 0; }

// ---- camera ----
const camS = { mode: 0, yaw: 0, off: 0, pit: 0, zoom: 1, hold: 0, p: new V3(), l: new V3(), y: 0, cut: true }, cut = () => { camS.cut = true; }; const pan = (p) => clamp(new V3().subVectors(p, cam.position).normalize().dot(new V3(1, 0, 0).applyQuaternion(cam.quaternion)), -1, 1) * 0.7;
const tA = new V3(), tB = new V3(), tC = new V3(), tQ = new THREE.Quaternion();
function camera(dt) {
  const seat = camS.mode === 2 && mode === 'drive' && !foot, nr = (seat && EYE[me.m.id][4]) || 0.12; me.m.inside(seat); if (cam.near !== nr) { cam.near = nr; cam.updateProjectionMatrix(); }
  const v = me.v, S = v.spec, [D, HT] = S.cam, p = me.p, f = tC.set(0, 0, 1).applyQuaternion(me.q), up = tB.set(0, 1, 0).applyQuaternion(me.q), c = camS, jump = c.cut; c.cut = false;
  if (window.VIEW) { const w = window.VIEW; cam.position.set(w[0], ground.height(w[0], w[2]) + w[1], w[2]); cam.lookAt(w[3], ground.height(w[3], w[5]) + w[4], w[5]); if (cam.fov !== 56) { cam.fov = 56; cam.updateProjectionMatrix(); } return; } // free view for testing
  if (mode === 'drive' && foot) { // over the shoulder, turned by the mouse
    if (look.ru || look.rs) { const k = 1 - Math.exp(-8 * dt), u = (look.ru || 0) * k, v = (look.rs || 0) * k; look.pit -= u; look.yaw -= v; look.ru = look.ru < 1e-4 ? 0 : look.ru - u; look.rs = look.ru ? (look.rs || 0) - v : 0; } // the kick settles: the sight comes back to where it was
    const w = foot.w, a = look.yaw, cp = Math.cos(look.pit), dx = Math.sin(a) * cp, dy = Math.sin(look.pit), dz = Math.cos(a) * cp, aimed = foot.aim, close = aimed && zoomIn, sc = scoped(), want = (sc ? 0.15 : close ? 1.35 : aimed ? 2.2 : w.state === 'fly' || w.state === 'swing' || w.state === 'zip' ? 5.2 + w.speed * 0.05 : w.state === 'wall' ? 4.8 : w.state === 'air' && w.pw >= 0 ? 4.4 + Math.min(40, w.speed) * 0.05 : w.pw === 2 ? 3.6 + w.speed * 0.06 : 3.5) * (aimed ? 1 : c.zoom), off = sc ? 0.1 : aimed ? 0.5 : 0.32; c.fy = jump ? w.pos.y : lerp(c.fy ?? w.pos.y, w.pos.y, 1 - Math.exp(-(w.state === 'ground' ? 14 : 40) * dt)); tA.set(w.pos.x, c.fy + 1.56, w.pos.z); tA.x -= Math.cos(a) * off; tA.z += Math.sin(a) * off;
    tB.set(-dx, -dy + (sc ? 0 : 0.06), -dz).normalize(); const h = world.castRay(new RAPIER.Ray(tA, tB), want + 0.3, true, undefined, groups(GROUPS.car, GROUPS.solid)); let d = Math.min(want, h ? Math.max(0.25, h.timeOfImpact - 0.25) : want); for (let n = 1; n <= 5; n++) { const t = (d * n) / 5; if (tA.y + tB.y * t < Math.max(0.1, ground.height(tA.x + tB.x * t, tA.z + tB.z * t)) + 0.22) { d = Math.max(0.3, t - d / 5); break; } } c.near = jump || !(c.near > 0) ? d : d < c.near ? d : lerp(c.near, d, 1 - Math.exp(-6 * dt)); cam.position.copy(tA).addScaledVector(tB, c.near); cam.lookAt(tC.copy(cam.position).add(tB.set(dx, dy, dz))); fov((sc ? 11 : close ? 34 : aimed ? 50 : 58) + (aimed ? 0 : Math.min(16, (w.speed || 0) * 0.3))); c.yaw = a; c.off = 0; return;
  }
  if (mode === 'menu' || mode === 'join') { const a = c.yaw + c.off, d = (D * 0.82 + 1.6) * c.zoom, y = 0.9 + S.size[1] * 0.42 + c.pit * d * 0.6; cam.position.set(p.x + Math.sin(a) * d, p.y + y, p.z + Math.cos(a) * d); cam.position.y = Math.max(cam.position.y, ground.height(cam.position.x, cam.position.z) + 0.4); cam.lookAt(p.x, p.y + S.size[1] * 0.4, p.z); fov(44); return; }
  if (!drag) { c.hold -= dt; if (c.hold < 0 && v.speed > 1.5) { c.off *= Math.exp(-2.4 * dt); c.pit *= Math.exp(-2.4 * dt); } }
  if (c.mode === 2) { // from the driver's seat: the head leans a little with the forces
    const E = EYE[me.m.id], o = clamp(c.off, -2.4, 2.4), e = c.head ??= new V3(), g = c.vel ??= v.vel ? new V3().copy(v.vel) : new V3(); tA.copy(v.vel).sub(g).divideScalar(Math.max(dt, 0.008)); g.copy(v.vel); tA.applyQuaternion(tQ.copy(me.q).invert()); if (jump) { e.set(0, 0, 0); tA.set(0, 0, 0); } e.lerp(tB.set(clamp(-tA.x * 0.004, -0.035, 0.035), clamp(-tA.y * 0.0025, -0.03, 0.03), clamp(-tA.z * 0.004, -0.04, 0.04)), 1 - Math.exp(-7 * dt));
    cam.position.set(E[0] + e.x - Math.sign(E[0]) * Math.max(0, Math.abs(o) - 1) * 0.1, E[1] + e.y, E[2] + e.z + Math.max(0, Math.abs(o) - 1) * 0.06).applyQuaternion(me.m.shell.quaternion).add(me.m.shell.position).applyQuaternion(me.q).add(p); cam.quaternion.copy(me.q).multiply(me.m.shell.quaternion).multiply(tQ.setFromAxisAngle(tA.set(0, 1, 0), Math.PI + o)).multiply(tQ.setFromAxisAngle(tA.set(1, 0, 0), (E[3] ?? -0.2) - c.pit * 0.8)); fov(72); return;
  }
  if (c.mode === 3) { // on the bonnet
    const B = S.bike ? [0, 1.5, 0.12] : [0, S.size[1] * (S.mass > 5000 ? 0.83 : 0.86), S.mass > 5000 ? S.size[2] * 0.5 - 0.1 : S.size[2] * 0.16]; cam.position.set(...B).applyQuaternion(me.q).add(p); cam.quaternion.copy(me.q).multiply(tQ.setFromAxisAngle(tA.set(0, 1, 0), Math.PI + c.off)).multiply(tQ.setFromAxisAngle(tA.set(1, 0, 0), -0.06 - c.pit * 0.5)); fov(68); return;
  }
  if (c.mode === 4) { // beside the front wheel, watching the suspension
    const r = S.axles[0].r, x = S.bike ? 1.5 : S.size[0] * 0.5 + 0.55 + r * 1.7; tA.set(x, r * 1.35 + c.pit, S.axles[0].z - 0.2 - r * 2.2 * c.zoom).applyQuaternion(me.q).add(p); const g = ground.height(tA.x, tA.z) + 0.25; if (tA.y < g) tA.y = g; cam.position.lerp(tA, jump ? 1 : 1 - Math.exp(-18 * dt)); tA.set(S.bike ? 0 : S.axles[0].track * 0.42, r * 1.1, S.axles[0].z).applyQuaternion(me.q).add(p); c.l.lerp(tA, jump ? 1 : 1 - Math.exp(-22 * dt)); cam.lookAt(c.l); fov(48); return;
  }
  const near = c.mode === 1 ? 0.68 : 1, d = D * near * c.zoom, hgt = HT * (near < 1 ? 0.8 : 1) * (0.6 + 0.4 * c.zoom), sp = v.speed; let want = Math.atan2(f.x, f.z); if (sp > 3 && v.vf > 0) { const m = Math.atan2(v.vel.x, v.vel.z); want += wrap(m - want) * 0.35; }
  c.yaw += wrap(want - c.yaw) * (jump ? 1 : 1 - Math.exp(-(1.2 + Math.min(3.2, sp * 0.28)) * dt)); const a = c.yaw + c.off; c.y = jump ? p.y : lerp(c.y, p.y, 1 - Math.exp(-9 * dt));
  const pk = c.pit, hd = d * Math.cos(pk * 0.9); cam.position.set(p.x - Math.sin(a) * hd, c.y + hgt + Math.sin(pk) * d, p.z - Math.cos(a) * hd); let low = -1e9; for (const u of [1, 0.75, 0.5]) { const gx = lerp(p.x, cam.position.x, u), gz = lerp(p.z, cam.position.z, u), g = (Math.max(0, ground.height(gx, gz)) + 0.55 - (c.y + S.size[1] * 0.7) * (1 - u)) / u; low = Math.max(low, g); } c.low = jump ? low : c.low > low ? Math.max(low, c.low - 4 * dt) : Math.min(low, c.low + 30 * dt); cam.position.y = Math.max(cam.position.y, c.low);
  tA.set(p.x + Math.sin(a) * D * 0.35, c.y + S.size[1] * 0.62, p.z + Math.cos(a) * D * 0.35); cam.lookAt(tA); fov(56 + Math.min(14, sp * 0.34)); void up;
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), fov = (f) => { if (Math.abs(cam.fov - f) > 0.05) { cam.fov += (f - cam.fov) * 0.12; cam.updateProjectionMatrix(); } };

// ---- winch line ----
const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 6), new THREE.MeshStandardMaterial({ color: 0xd9662b, roughness: 0.7 })); rope.visible = false; scene.add(rope); const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.4, metalness: 0.8 })); stake.visible = false; scene.add(stake);
function drawRope() { const f = me.v.right180, w = f?.at ? { x: f.at[0], y: f.at[1], z: f.at[2] } : me.v.winch; rope.visible = !!w; stake.visible = !!(w && f?.stake); if (!w) return; if (stake.visible) stake.position.set(w.x, w.y - 0.1, w.z); if (f?.at) tA.set(...f.p); else tA.set(0, 0.85, me.v.spec.size[2] * 0.5 + 0.05); tA.applyQuaternion(me.q).add(me.p); tB.set(w.x, w.y, w.z); rope.position.addVectors(tA, tB).multiplyScalar(0.5); tC.subVectors(tB, tA); rope.scale.y = tC.length(); rope.quaternion.setFromUnitVectors(tB.set(0, 1, 0), tC.normalize()); }

// ---- each frame ----
let last = 0, acc = 0, T = 0, hudT = 0, slow = 0, fpsA = 16, capT = 0, cap = 1, frames = 0, odd = 0;
function wheelsFx(v, dt, mine, o) {
  const f = mine ? v.fwd : o.f, sp = mine ? Math.abs(v.vf) : o.sp, yaw = Math.atan2(f[0], f[2]);
  const list = mine ? v.wheels : o.wheels, d2 = mine ? 0 : o.d * o.d;
  for (const w of list) {
    if (!w.grounded) continue; const st0 = yaw + (w.steer || 0), moving = sp > 0.15 || Math.abs(w.slip) > 0.4; if (!moving) continue;
    if (w.soft && d2 < 900) terrain.mud.press(w.px, w.pz, st0, w.a.w * 0.5, Math.max(0.13, sp * dt * 0.55), w.sink, Math.abs(w.slip));
    const depth = w.hard > 0.5 || w.surf === 2 ? 0 : [0.42, 0.95, 0, 0.7, 0.36][w.surf]; if (depth) terrain.ruts.stamp(w.px, w.pz, yaw + wrap((w.steer || 0)) , Math.max(0.24, sp * dt * 0.75), w.a.w * 0.52, Math.min(1, depth + (w.dig || 0) * 0.5), depth * 0.7, w.mud > 0.3 ? 1 : 0);
    fx.wheel({ x: w.px, y: ground.height(w.px, w.pz), z: w.pz, fx: Math.sin(st0), fz: Math.cos(st0), surf: w.surf, mud: w.mud, slip: w.slip, speed: sp, r: w.r, w: w.a.w }, dt);
  }
}
function physics(dt) {
  if (mode === 'menu') return; if (!foot) stream(me.v.pos.x, me.v.pos.z); acc = Math.min(acc + dt, H * 7); const steps = Math.floor(acc / H + 1e-9); let n = 0; while (acc >= H) { acc -= H; traffic.step(Math.min(1, ++n / steps)); for (const o of others.values()) if (o.seen) { const k = o.foot; if (!k || o.park) { o.body.setNextKinematicTranslation(k ? o.cp : o.pos); o.body.setNextKinematicRotation(k ? o.cq : o.q); } } if (!me.frozen && !might?.held?.own) me.v.step(H); world.step(); } if (me.frozen || might?.held?.own) return;
  const v = me.v, a = acc / H; me.p.copy(v.ppos).lerp(tA.copy(v.pos), a); me.q.copy(v.prot).slerp(tQ.copy(v.rot), a);
}
function mine(dt) {
  const v = me.v, m = me.m; me.m.group.position.copy(me.p); me.m.group.quaternion.copy(me.q); v.wheels.forEach((w, i) => { me.c[i] = w.c - w.sink * 0; me.a[i] = w.ang; }); m.update(me.c, me.a, v.st); m.cab?.set(v.st, v.vf * 3.6, v.rpm); m.lights(me.lights, v.brk > 0.1 && mode === 'drive');
  if (lamp) { lamp.intensity = me.lights ? 120 : 0; tA.set(0, 1, v.spec.size[2] * 0.5).applyQuaternion(me.q).add(me.p); lamp.position.copy(tA); lamp.target.position.set(0, -1.2, 16).applyQuaternion(me.q).add(tA); }
  // dirt builds up with the ground you drive on and washes off in water
  const d = m.dirt; let mud = 0, dust = 0; for (const w of v.wheels) if (w.grounded) { mud += w.mud * (Math.abs(w.slip) * 0.4 + v.speed * 0.12); dust += w.surf === 0 || w.surf === 3 ? v.speed * 0.02 : 0; } if (mode === 'drive') { d.y = clamp(d.y + mud * dt * 0.012 - v.water * dt * 0.35, 0, 1); d.x = clamp(d.x + dust * dt * 0.012 - v.water * dt * 0.5, 0.06, 0.8); }
  if (v.impact > 0) { snd.thud((v.impact - 1) * 0.16 * (v.spec.mass > 5000 ? 1.4 : 1), v.impact > 3.4); v.impact = 0; } if (me.wasAir > 0.35 && !v.air) snd.thud(0.5 + me.wasAir * 0.3); me.wasAir = v.air;
  if (v.water > 0.12 && me.water <= 0.12 && v.speed > 3) { fx.splash(v.pos.x, v.pos.z, clamp(v.speed / 10, 0.3, 1)); snd.thud(0.35); } me.water = v.water;
  me.smokeT -= dt; const S = v.spec; if (S.engine.diesel && v.thr > 0.75 && me.smokeT < 0 && v.rpm < S.engine.red * 0.8) { me.smokeT = 0.05; const E = st.veh === 'truck' ? [-0.98, 3.2, 0.84] : S.like === 'truck' ? [-1.1, 2.6, 0.5] : (S.like || st.veh) === 'bus' ? [-0.8, 0.6, -4.7] : [-0.5, 0.5, -2.2]; tA.set(...E).applyQuaternion(me.q).add(me.p); fx.smoke(tA.x, tA.y, tA.z, v.vel.x * 0.5, 1.3, v.vel.z * 0.5, st.veh !== 'suv'); }
  if (mode !== 'menu') wheelsFx(v, dt, true); snd.drive('me', st.veh, S.engine.cyl, v.rpm, v.thr, foot ? 0 : mode === 'drive' ? 1 : 0.35, 0); const w0 = v.wheels.reduce((a, b) => (Math.abs(b.slip) > Math.abs(a.slip) ? b : a)); { const mx = [0, 0, 0, 0, 0]; let tar = 0, n = 0; for (const w of v.wheels) if (w.grounded) { n++; tar += w.tar; for (let i = 0; i < 5; i++) mx[i] += w.mix[i]; } for (let i = 0; i < 5; i++) mx[i] /= n || 1; snd.surface(mode === 'menu' || foot ? 0 : v.speed, mx, tar / (n || 1), mode === 'menu' ? 0 : Math.hypot(w0.slip, w0.slipLat), v.water, v.air > 0.1, v.spec.mass > 5000); snd.winch(!!(v.winch?.pull || v.right180), v.winch ? v.winch.load : 0.7); }
  if (mode !== 'drive' || foot) return; me.safeT -= dt; if (me.safeT < 0) { me.safeT = 0.8; if (v.up[1] > 0.86 && v.contacts >= v.wheels.length - 1 && v.water < 0.12) { me.safe.push([v.pos.x, v.pos.z, Math.atan2(v.fwd[0], v.fwd[2])]); if (me.safe.length > 24) me.safe.shift(); } }
  const bad = v.water > 0.75 || Math.abs(v.pos.x) > HALF - 12 || Math.abs(v.pos.z) > HALF - 12 ? 'deep' : !v.right180 && v.up[1] < (S.bike ? 0.4 : 0.42) && v.speed < 2.5 ? 'roof' : ''; me.bad = bad ? me.bad + dt : 0; if (bad === 'deep' && me.bad > 2.5) { me.bad = 0; recover(bad); ui.note('Too deep. Moved you back to dry land.', 2); } else if (bad === 'roof' && me.bad > 1.1) { me.bad = 0; rightUp(); } if (me.flip?.fail) { me.flip = null; recover(); } else if (me.flip && !v.right180) { me.flip = null; snd.thud(0.5, 1); ui.note('Back on your wheels', 2); }
}
function theirs(dt) {
  const tags = []; for (const o of others.values()) {
    const s = o.track.sample(); if (!s) continue; const P = o.track.p, Z = o.track.q; o.pos.set(P[0], P[1], P[2]); o.q.set(Z[0], Z[1], Z[2], Z[3]); if (!o.seen) { o.seen = true; o.body.setTranslation(o.pos, true); } const ft = (o.foot = !!(s.fl & 4)); if (ft) { // walking: the vehicle stands where it was left
      o.d = o.pos.distanceTo(cam.position); if (!o.av) { o.av = new Avatar(scene, o.who, o.pw); o.m.crew(false); o.f = [0, 0, 1]; } o.f = [2 * o.q.y * o.q.w, 0, 1 - 2 * o.q.y * o.q.y]; { const wv = ANIMS[s.anim] === 'wave'; if (wv && !o.waved && o.d < 320) { const l = Math.hypot(...s.v) || 1; wave(o.pos, l > 1 ? s.v.map((x) => x / l) : [0, 1, 0], 4); } o.waved = wv; } o.av.show(o.d < 320); if (o.d < 320) o.av.update(dt, { x: o.pos.x, y: o.pos.y, z: o.pos.z, yaw: 2 * Math.atan2(o.q.y, o.q.w), lean: [s.lean, s.roll], anim: ANIMS[s.anim] || 'idle', rate: s.rate, v: Math.hypot(...s.v), vy: s.v[1], aim: s.fl & 8 ? s.st * 1.5 : null, arm: ARM_IDS[s.arm - 1], hang: o.line, two: o.two, far: o.d > 22 }); o.sp = Math.hypot(...s.v); snd.drive(o.id, o.veh, o.S.engine.cyl, o.S.engine.idle, 0, 0, 0); const k = o.park; o.m.group.visible = !!k; if (k) { o.cp.fromArray(k.p); o.cq.fromArray(k.q); o.m.group.position.copy(o.cp); o.m.group.quaternion.copy(o.cq); if (o.cp.distanceTo(cam.position) < 260) o.m.update(o.m.wheels.map((w) => w.a.travel * w.a.sag), o.m.wheels.map(() => o.ang), 0); } o.m.rigs.visible = false; o.m.lights(false, false); tags.push(o); continue; }
    if (o.av) { o.av.dispose(); o.av = null; o.park = null; o.m.crew(true); } o.m.group.visible = true; o.m.group.position.copy(o.pos); o.m.group.quaternion.copy(o.q);
    const d = o.pos.distanceTo(cam.position); o.d = d; o.sp = Math.hypot(...s.v); o.ang = (o.ang + s.w * dt) % 6.2832; o.m.rigs.visible = d < 70; const tr = o.m.wheels.map((w, i) => s.c[i] * w.a.travel); if (d < 260) o.m.update(tr, tr.map(() => o.ang), s.st); if (d < 25) o.m.cab?.set(s.st, o.sp * 3.6, 900 + o.sp * 110); o.m.lights(s.fl & 1, s.fl & 2);
    tC.set(0, 0, 1).applyQuaternion(o.q); o.f = [tC.x, tC.y, tC.z];
    if (d < 90 && s.con) { o.wheels ||= o.m.wheels.map((w) => ({ a: w.a, r: w.a.r, hard: 0, grounded: true })); o.wheels.forEach((w, i) => { tA.copy(o.m.wheels[i].piv.position).applyQuaternion(o.q).add(o.pos); w.px = tA.x; w.pz = tA.z; const mix = ground.surface(tA.x, tA.z); w.mud = mix[1]; w.soft = mix.tar < 0.5 && (mix[1] > 0.12 || mix[3] > 0.3); w.sink = mix[1] * 0.15 + mix[3] * 0.04; w.surf = mix.tar > 0.7 ? 2 : mix.indexOf(Math.max(...mix)); w.slip = s.slip; w.steer = w.a.steer * s.st; }); wheelsFx(null, dt, false, o); o.m.dirt.y = clamp(o.m.dirt.y + o.wheels[0].mud * dt * 0.05, 0, 1); }
    const E = o.S.engine; snd.drive(o.id, o.veh, E.cyl, Math.max(E.idle, s.rpm * E.red), s.thr, d < 130 ? 0.8 / (1 + d * d * 0.004) : 0, pan(o.pos)); tags.push(o);
  }
  for (const o of tags) { const t = ui.tag(o.id, o.name), H = life.w.who.find((x) => x[0] === o.id); ui.tagHp(t, H ? (o.foot ? H[3] : H[4]) ?? 100 : 100); const n = o.name + (life.w.cm === o.id ? ', CM' : '') + (o.pw >= 0 ? `, ${POWERS[o.pw].name}` : ''); if (t.firstChild.textContent !== n) t.firstChild.textContent = n; tA.copy(o.pos); tA.y += o.foot ? 2.1 : o.S.size[1] + 0.7; const near = o.d < 160; tA.project(cam); t.style.display = near && tA.z < 1 ? '' : 'none'; t.style.transform = `translate(${((tA.x + 1) / 2) * innerWidth}px,${((1 - tA.y) / 2) * innerHeight}px) translate(-50%,-100%)`; t.style.opacity = o.d < 90 ? 1 : 1 - (o.d - 90) / 70; }
}
const SHOWN = []; function folkBars() { // health over people you have hurt, are aiming at, or who are after you
  SHOWN.length = 0; if (mode !== 'drive') return ui.bars(SHOWN); const c = foot?.aim && arm.id ? (cam.getWorldDirection(gD), gO.copy(cam.position), traffic.ray(gO, gD, 60)?.f) : null;
  for (const f of traffic.folk) if (f.cx !== undefined && f.hp > 0 && (f.seen > 0 || f.cross > 0 || f === c) && SHOWN.length < 12) { tA.set(f.cx, f.cy + 2.02, f.cz); if (tA.distanceTo(cam.position) > 70) continue; tA.project(cam); if (tA.z < 1) SHOWN.push([((tA.x + 1) / 2) * innerWidth, ((1 - tA.y) / 2) * innerHeight, f.hp / f.max, f.guard ? 'Guard' : '']); } ui.bars(SHOWN);
}
function pace(ms) { // hold the frame rate by trading resolution, then grass
  if (ms > 180) return; fpsA += (ms - fpsA) * 0.06; slow += ms; capT -= ms; if (slow < 700 || document.hidden) return; slow = 0;
  if ((fpsA > 19.5 || (vs > 11.5 && late > 0.12)) && scale > 0.6) { scale = Math.max(0.6, scale * 0.9); cap = scale; capT = 14000; size(); } else if (fpsA < 17.3 && scale < 1 && (capT < 0 || scale < cap * 0.95)) { scale = Math.min(1, scale * 1.06); size(); }
  else if (fpsA > 24 && !forest.thin()) odd = 1;
}
// An uneven frame rate looks like a stutter, however high it is. On a fast
// screen that cannot be kept up with, every second picture is drawn, evenly.
let vs = 16.7, beat = 0, late = 0, half = 1, back = 0, tries = 0;
function even(now, ms) {
  late += ((ms > vs * half * 1.45 ? 1 : 0) - late) * 0.02; if (vs > 11.5) return; if (half === 1 && late > 0.06 && now > back) { half = 2; late = 0; tries++; back = now + 25000 * tries; } else if (half === 2 && now > back) { half = 1; late = 0; back = now + 1500; }
}
function loop(now) {
  requestAnimationFrame(loop); const gap = now - beat; beat = now; if (gap > 3 && gap < 40) vs += (gap - vs) * (gap < vs ? 0.1 : 0.004); if (half === 2 && now - last < vs * 1.6) return; even(now, now - last); const ms = now - last, dt = clamp(ms / 1000, 0.001, 0.1); holdMouse(dt); last = now; T += dt; frames++; tick(dt); pace(ms);
}
function tick(dt) {
  controls(dt); physics(dt); if (foot) walk(dt); if (net?.id && mode === 'drive') { theirs(dt); if (foot) net.walk(foot.w, foot.aim ? 8 : 0, Math.max(0, ANIMS.indexOf(foot.fist > 0 ? 'punch' : foot.w.anim)), look.pit, foot.w.state === 'ground' || foot.w.state === 'air' ? ARM_IDS.indexOf(arm.id) + 1 : 0); else net.push(me.v, (me.lights ? 1 : 0) | (me.v.brk > 0.1 ? 2 : 0)); raceTick(); } mine(dt); camera(dt); if (board) { if (board.update(dt * (window.SLOW ?? 1))) board.view(cam); } if (mode === 'drive') { guns(dt); powers(dt); guards(dt); border(dt); vow(dt); signs.update(dt); folkBars(); } else if (stood) stood.update(dt, { x: stood.at[0], y: stood.at[1], z: stood.at[2], yaw: Math.atan2(cam.position.x - stood.at[0], cam.position.z - stood.at[2]), lean: [0, 0], anim: 'idle', rate: 1, v: 0, vy: 0, aim: null, floor: (x, z) => ground.height(x, z) }); daylight(false, dt);
  { const on = mode === 'drive', g = on && !(race?.phase === 'run' && race.mine) ? life.goal() : null, p = at(), d = g ? Math.hypot(g.x - p.x, g.z - p.z) : 0; if (g && !g.job && d < 14) { life.way = null; ui.note(`You have reached ${g.name === 'Your mark' ? 'your mark' : g.name}`, 2); } signs.put(signs.goal, ground, g, clamp(d / 30, 0.25, 1)); (way ||= new Route(scene, ground, deckAt(ground.bridge))).update(dt, g, p, !!foot && foot.w.pos.y - ground.height(p.x, p.z) > 25); POWERS.forEach((P, i) => signs.put(signs.pw[i], ground, on && !life.me.p?.includes(i) ? P : null, 0.9)); } drawRope();
  cam.updateMatrixWorld(); fx.update(dt, ground); terrain.update(cam.position.x, cam.position.z); const F = foot ? foot.w.pos : me.p; terrain.ruts.update(F.x, F.z); terrain.soften(F.x, F.z); forest.update(cam.position, T, cam.getWorldDirection(tB)); water.update(T); coast.update(T, dt, cam, fx, snd, sky); city.update(cam.position); homes.update(cam); traffic.update(dt, (net ? net.now() : Date.now()) / 1000, cam.position, mode === 'menu' ? [] : bodies(), sky.night > 0.35, street); snd.ambient(dt);
  tA.copy(F).addScaledVector(cam.getWorldDirection(tB).setY(0).normalize(), mode === 'menu' ? 0 : q.shadowR * 0.35); sky.follow(tA); if (!odd || frames & 1) renderer.shadowMap.needsUpdate = true;
  sky.tick(dt); mist.update(T, cam.position, sky); beams?.update(T, cam, sky); birds.update(dt, T, cam.position, sky); renderer.render(scene, cam); rays?.draw(cam, sky);
  hudT -= dt; if (mode === 'drive' && hudT < 0) {
    hudT = 0.05; $('dash').hidden = !!foot; if (!foot) ui.dash(me.v, me.lights); const g0 = life.goal(), P = at(); ui.life(life, g0 ? Math.hypot(g0.x - P.x, g0.z - P.z) : 0); ui.health(life.me.hp, life.me.vhp, !!foot); life.draw(); const sh = shrine(); ui.hint(...(busy() || life.me.rite ? ['', ''] : sh ? ['F', `Hold to give up everything for ${sh.P.name}: ${sh.P.jobs} finished jobs (you have ${life.me.j || 0}), at least ${rupees(sh.P.cost)}, your home and your health`] : atGate() ? ['B', `Buy a pass to Palm Heights for ${rupees(PASS)}`] : foot ? (gap() < 2 ? ['E', `Get in the ${SPECS[st.veh].name}`] : ['', '']) : nearGarage() && me.v.speed < 3 ? ['P', 'Open the garage'] : ['', ''])); const O = [...others.values()].filter((o) => o.seen).map((o) => ({ x: o.pos.x, z: o.pos.z, yaw: Math.atan2(o.f?.[0] || 0, o.f?.[2] || 1) })), g = race?.phase === 'run' && race.mine && !race.over ? W.world.races[race.i].gates[race.g] : g0 ? [g0.x, g0.z] : null, self = foot ? { pos: foot.w.pos, fwd: foot.w.fwd } : me.v; if (foot) O.push({ x: me.v.pos.x, z: me.v.pos.z, yaw: Math.atan2(me.v.fwd[0], me.v.fwd[2]) }); ui.mini(self, O, g, way); if (!$('map').hidden) ui.bigMap(self, O, g, [...GARAGES.map((q) => ['', q.x, q.z, '#7fb3c9']), ...POWERS.filter((q, i) => !life.me.p?.includes(i)).map((q) => [q.name, q.x, q.z, '#ff9a5a'])], way);
    if (frames % 9 === 0 || !ui.wk) { ui.who([[st.name || 'Driver', foot ? 'On foot' : SPECS[st.veh].name, true], ...[...others.values()].map((o) => [o.name, o.seen ? `${o.foot ? 'On foot' : SPECS[o.veh].name}, ${Math.round(o.pos.distanceTo(foot ? tA.copy(foot.w.pos) : me.p))} m` : SPECS[o.veh].name, false])]); $('net').textContent = `${net.local ? 'Offline' : `${net.pub ? net.title : `Private server ${net.room}`}, ping ${Math.round(net.rtt)} ms`}, ${Math.round(1000 / fpsA)} fps`; }
  }
}
Object.assign(window, { KR: { get board() { return board; }, get me() { return me; }, get foot() { return foot; }, life, look, K, stepOut, getIn, takeOut, arm, set fire(v) { fire = v; }, set zoom(v) { zoomIn = v; }, others, st, tick, get race() { return race; }, get net() { return net; }, camS, press, wound, get wheel() { return wheel; }, get ground() { return ground; }, renderer, cam, level, gpu, get scale() { return scale; }, get fps() { return 1000 / fpsA; }, cut, sky: () => sky, terrain: () => terrain, forest: () => forest, fx: () => fx, city: () => city, traffic: () => traffic } });
void smooth; boot().catch((e) => { console.error(e); $('ltext').textContent = 'Something went wrong: ' + e.message; });
