import * as THREE from 'three';
import { Physics } from './physics.js';
import { City } from './city.js';
import { Hero } from './hero.js';
import { SkinBody } from './skinbody.js';
import { ClipBank } from './clips.js';
import { Webs } from './rope.js';
import { Targets } from './targets.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { Input } from './input.js';
import { makeShared } from './shaders.js';
import { World, WEATHER_NAMES } from './world.js';
import { installShot } from './devshot.js';
import { Post } from './post.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
import { Score } from './score.js';
import { Missions } from './missions.js';
import { installTouch } from './touch.js';

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');

const $ = (id) => document.getElementById(id);
const qualitySel = $('quality');
let quality = params.get('q') || readPref('quality', isTouch ? 'low' : 'high');
qualitySel.value = quality;

function readPref(k, d) { try { return localStorage.getItem('toofan.' + k) ?? d; } catch { return d; } }
function writePref(k, v) { try { localStorage.setItem('toofan.' + k, v); } catch { /* storage blocked */ } }

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);
const maxDpr = () => Math.min(devicePixelRatio, quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1);
let dpr = maxDpr();
renderer.setPixelRatio(dpr);
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(new THREE.Color('#2a1b38'), 0.0022);
const shared = makeShared(scene);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1400);
const world = new World(renderer, scene, camera, shared, quality);

// ---------- world ----------
const physics = await Physics.create();
const city = new City(scene, physics, shared, quality);
const hero = new Hero(scene);
if (!new URLSearchParams(location.search).has('mannequin')) {
  hero.skin = new SkinBody(hero);
  hero.skin.load('./models/toofan/toofan_body.gltf').catch((e) => { console.warn('TOOFAN body failed to load, keeping the mannequin', e); hero.skin = null; });
}
new ClipBank().load('./anim/moves').then((bank) => {
  const give = () => { if (hero.skin && hero.skin.ready) hero.skin.clips = bank; else if (hero.skin) setTimeout(give, 200); };
  give();
}).catch((e) => console.warn('Baked moves failed to load; the slide uses the procedural pose', e));
const webs = new Webs(scene, shared);
const player = new Player(physics, hero, webs);
player.bound = city.bound - 2;
const rig = new CameraRig(camera, physics);
const input = new Input(renderer.domElement);
if (isTouch) installTouch(input);
const spawn = city.spawnPoint();
const post = new Post(renderer, scene, camera, quality);
const sound = new Sound();
const hud = new Hud();
const score = new Score(hud, sound);
const missions = new Missions(scene, city, hud, sound, score);
let targets = null;
hero.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) o.castShadow = true; });
world.onThunder = (delay, loud) => sound.thunder(delay, loud);

function respawn() {
  if (DEMO) {
    // start above the central avenue, heading toward the Storm Spire
    player.teleport(new THREE.Vector3(0, 75, 340));
    rig.faceYaw(0);
    return;
  }
  player.teleport(spawn);
  rig.faceYaw(-Math.PI / 2);
}
respawn();
targets = new Targets(scene, physics, player, webs, score, sound);

const SFX = { attach: 'attach', release: 'release', jump: 'jump', walljump: 'jump', vault: 'jump', launch: 'jump', boost: 'superjump', superjump: 'superjump', zip: 'zip', webzip: 'webzip',
  trick: 'trick', wallrun: 'wall', slide: 'slide', slidejump: 'jump', roll: 'roll', heroland: 'heroland', miss: 'miss', step: 'step' };
player.on((type, data, p) => {
  score.onPlayer(type, data, p);
  if (SFX[type]) sound.play(SFX[type]);
  if (type === 'land') sound.play('land', data.impact);
  if (data.grade === 'perfect' || data.perfect) sound.play('perfect');
  // the camera sells the burst: the view widens and the hero pulls away from it
  if (type === 'webzip') rig.punch(14, 1.6);
  else if (type === 'launch') rig.punch(data.perfect ? 16 : 10, data.perfect ? 2 : 1.2);
  else if (type === 'zip') rig.punch(8, 0.8);
  else if (type === 'superjump' || type === 'boost') rig.punch(10, 1.4);
  else if (type === 'release') rig.punch(data.grade === 'perfect' ? 10 : data.jump ? 7 : 2, data.grade === 'perfect' ? 1.2 : 0.4);
  if (type === 'heroland') rig.addShake(0.9);
  else if (type === 'roll') rig.addShake(0.35);
  else if (type === 'land' && data.impact > 10) rig.addShake(0.2);
  else if (type === 'fell') respawn();
});

// ---------- menu ----------
let running = false;
$('loading').classList.add('hidden');
$('play').classList.remove('hidden');
qualitySel.addEventListener('change', () => { writePref('quality', qualitySel.value); location.reload(); });
const soundBox = $('sound');
soundBox.checked = readPref('sound', '1') === '1';
sound.setEnabled(soundBox.checked);
soundBox.addEventListener('change', () => { sound.setEnabled(soundBox.checked); writePref('sound', soundBox.checked ? '1' : '0'); });
function showBest() {
  const parts = [];
  if (score.best) parts.push(`Best score ${score.best.toLocaleString()}`);
  if (missions.best) parts.push(`Ring Rush best ${missions.best.toFixed(1)}s`);
  if (missions.rescue.best) parts.push(`Rescue best ${missions.rescue.best.toFixed(1)}s`);
  $('best').textContent = parts.join('  ·  ');
}
showBest();
const todSel = $('tod'), weatherSel = $('weather');
todSel.value = readPref('tod', 'auto');
weatherSel.value = readPref('weather', 'auto');
function applyTod() {
  world.cycle = todSel.value === 'auto';
  if (!world.cycle) world.setHour(parseFloat(todSel.value));
  writePref('tod', todSel.value);
}
function applyWeather(instant) {
  world.autoWeather = weatherSel.value === 'auto';
  if (!world.autoWeather) world.setWeather(weatherSel.value, instant);
  writePref('weather', weatherSel.value);
}
applyTod();
applyWeather(true);
if (params.get('t')) { world.cycle = false; world.setHour(parseFloat(params.get('t'))); }
if (params.get('w')) { world.autoWeather = false; world.setWeather(params.get('w'), true); }
todSel.addEventListener('change', applyTod);
weatherSel.addEventListener('change', () => applyWeather(false));
addEventListener('keydown', (e) => {
  if (!running) return;
  if (e.code === 'KeyT') { world.setHour(world.hour + 3); hud.popup(world.label()); }
  if (e.code === 'KeyY') {
    world.autoWeather = false;
    world.setWeather(WEATHER_NAMES[(WEATHER_NAMES.indexOf(world.weatherName) + 1) % WEATHER_NAMES.length]);
    hud.popup(world.label());
  }
});
const clockEl = $('clock');
const btnInteract = $('btn-interact');

function start() {
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (isTouch) $('touch').classList.remove('hidden');
  running = true;
  input.enabled = true;
  input.requestLock();
  sound.unlock();
}
function pause() {
  running = false;
  $('menu').classList.remove('hidden');
  $('play').textContent = 'RESUME';
  showBest();
  if (document.pointerLockElement) document.exitPointerLock();
}
$('play').addEventListener('click', start);
$('pause-btn').addEventListener('click', pause);
renderer.domElement.addEventListener('click', () => { if (running && !input.locked) input.requestLock(); });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && running && !isTouch && !DEMO) pause();
});
if (DEMO) start();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight);
  world.setSize(innerWidth, innerHeight);
});

// ---------- demo autopilot (for screenshots / attract mode) ----------
let demoT = 0;
let demoWas = false;
let demoWp = 0;
let demoOff = 0;
const DEMO_ROUTE = [[0, -280], [280, -280], [280, 280], [0, 280]];
function demoInput(inp, dt) {
  demoT += dt;
  // steer toward a loop of avenue corners, expressed in camera space
  const [wx, wz] = DEMO_ROUTE[demoWp];
  const dx = wx - player.pos.x, dz = wz - player.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  if (d < 45) demoWp = (demoWp + 1) % DEMO_ROUTE.length;
  inp.move.y = (dx * rig.forwardH.x + dz * rig.forwardH.z) / d;
  inp.move.x = (dx * rig.rightH.x + dz * rig.rightH.z) / d;
  const climb = Math.atan2(player.vel.y, Math.hypot(player.vel.x, player.vel.z)) * 57.3;
  demoOff -= dt;
  if (player.state === 'swing' && player.stateTime > 0.5 && climb > 36) demoOff = 0.55;
  const held = demoT > 0.5 && demoOff <= 0;
  inp.swingPressed = held && !demoWas;
  inp.swingHeld = held;
  demoWas = held;
}

// ---------- loop ----------
const timer = new THREE.Timer();
let frameAvg = 16;
let dprCooldown = 0;
const STEP = 1 / 60;

// one step of everything that moves; `inp` is this frame's input
function advance(dt, inp) {
  shared.uTime.value += dt;
  if (running) {
    if (inp.pausePressed) pause();
    if (inp.respawnPressed) { missions.cancel(); respawn(); }
    rig.look(inp.lookX, inp.lookY);
    rig.updateBasis();
    const n = Math.max(1, Math.ceil(dt / STEP - 0.01));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      player.step(h, inp, rig);
      inp.jumpPressed = inp.swingPressed = inp.zipPressed = inp.trickPressed = false;
    }
    targets.update(dt, inp, rig, shared.uTime.value);
  }
  player.updateVisual(dt, camera.position);
  rig.update(dt, player);
  city.update(dt, camera.position, quality === 'low' ? 240 : 380);
  world.update(dt);
  clockEl.textContent = world.label();
  if (running) {
    const canAct = missions.update(dt, player, inp, camera);
    if (isTouch) {
      btnInteract.classList.toggle('hidden', !canAct);
      const label = missions.rescue.active ? 'GRAB' : 'START';
      if (btnInteract.textContent !== label) btnInteract.textContent = label;
    }
    score.update(dt, player);
  }
  hud.setSpeed(player.speed);
  hud.action(player, targets, camera);
  sound.wind(player.speed, player.state !== 'ground');
  sound.rain(shared.uRain.value);
}

window.__game = { player, rig, city, renderer, missions, score, world, shared, scene, camera, hero, targets, webs, advance, demoInput, start, physics, post, input };
installShot(() => { world.renderReflection(); post.render(scene, camera); }, renderer.domElement);

renderer.setAnimationLoop((t) => {
  timer.update(t);
  if (window.__game.frozen) return; // a dev script is stepping the game itself
  const dt = Math.min(timer.getDelta(), 1 / 20);
  const inp = input.poll(dt);
  if (DEMO) demoInput(inp, dt);
  advance(dt, inp);
  world.renderReflection();
  post.render(scene, camera);

  // adaptive resolution
  frameAvg += (dt * 1000 - frameAvg) * 0.05;
  dprCooldown -= dt;
  if (dprCooldown <= 0) {
    const set = (v) => { dpr = v; renderer.setPixelRatio(dpr); post.setSize(innerWidth, innerHeight); world.setSize(innerWidth, innerHeight); };
    if (frameAvg > 21 && dpr > 0.6) { set(Math.max(0.6, dpr - 0.15)); dprCooldown = 2; }
    else if (frameAvg < 14 && dpr < maxDpr()) { set(Math.min(maxDpr(), dpr + 0.1)); dprCooldown = 4; }
  }
});
