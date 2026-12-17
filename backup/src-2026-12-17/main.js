import * as THREE from 'three';
import { Physics } from './physics.js';
import { City } from './city.js';
import { Hero } from './hero.js';
import { SkinBody } from './skinbody.js';
import { Rope } from './rope.js';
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
const rope = new Rope(scene, shared);
const player = new Player(physics, hero, rope);
const rig = new CameraRig(camera, physics);
const input = new Input(renderer.domElement);
const spawn = city.spawnPoint();
const post = new Post(renderer, scene, camera, quality);
const sound = new Sound();
const hud = new Hud();
const score = new Score(hud, sound);
const missions = new Missions(scene, city, hud, sound, score);
hero.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) o.castShadow = true; });
world.onThunder = (delay, loud) => sound.thunder(delay, loud);

function respawn() {
  if (DEMO) {
    // start above the central avenue, heading toward the Storm Spire
    player.teleport(new THREE.Vector3(0, 70, 330));
    rig.faceYaw(0);
    return;
  }
  player.teleport(spawn);
  rig.faceYaw(-Math.PI / 2);
}
respawn();

const SFX = { attach: 'attach', release: 'release', jump: 'jump', walljump: 'jump', vault: 'jump', launch: 'jump', zip: 'zip',
  trick: 'trick', wallrun: 'wall', roll: 'roll', heroland: 'heroland', miss: 'miss', step: 'step' };
player.on((type, data, p) => {
  score.onPlayer(type, data, p);
  if (SFX[type]) sound.play(SFX[type]);
  if (type === 'land') sound.play('land', data.impact);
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
const DEMO_ROUTE = [[0, -330], [280, -330], [280, 330], [0, 330]];
function demoInput(inp, dt) {
  demoT += dt;
  // steer toward a loop of avenue corners, expressed in camera space
  const [wx, wz] = DEMO_ROUTE[demoWp];
  const dx = wx - player.pos.x, dz = wz - player.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 45) demoWp = (demoWp + 1) % DEMO_ROUTE.length;
  const go = demoT > 0.5 ? 1 : 0;
  inp.move.y = go * (dx * rig.forwardH.x + dz * rig.forwardH.z) / d;
  inp.move.x = go * (dx * rig.rightH.x + dz * rig.rightH.z) / d;
  const held = demoT > 0.5;
  inp.swingPressed = held && !demoWas;
  inp.swingHeld = held;
  demoWas = held;
}

// ---------- loop ----------
const timer = new THREE.Timer();
let frameAvg = 16;
let dprCooldown = 0;
const STEP = 1 / 60;

renderer.setAnimationLoop((t) => {
  timer.update(t);
  const dt = Math.min(timer.getDelta(), 1 / 20);
  shared.uTime.value += dt;

  const inp = input.poll(dt);
  if (DEMO) demoInput(inp, dt);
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
  }
  player.updateVisual(dt, camera.position);
  rig.update(dt, player);
  city.update(dt, camera.position, quality === 'low' ? 240 : 380);
  world.update(dt);
  clockEl.textContent = world.label();
  if (running) {
    missions.update(dt, player, inp, camera);
    score.update(dt, player);
  }
  hud.setSpeed(player.speed);
  sound.wind(player.speed, player.state !== 'ground');
  sound.rain(shared.uRain.value);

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

window.__game = { player, rig, city, renderer, missions, score, world, shared, scene, camera, hero };
installShot(() => { world.renderReflection(); post.render(scene, camera); }, renderer.domElement);
