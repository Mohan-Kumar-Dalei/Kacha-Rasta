import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Physics } from './physics.js';
import { City } from './city.js';
import { Hero } from './hero.js';
import { SkinBody } from './skinbody.js';
import { Webs } from './rope.js';
import { makeShared } from './shaders.js';
import { World } from './world.js';
import { installShot } from './devshot.js';

// Dev-only page to look at the city and the hero before the game loop exists.

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(new THREE.Color('#2a1b38'), 0.0022);
const shared = makeShared(scene);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1500);

const world = new World(renderer, scene, camera, shared, 'high');
const qp = new URLSearchParams(location.search);
world.cycle = false; world.autoWeather = false;
world.setHour(parseFloat(qp.get('t') || '22'));
world.setWeather(qp.get('w') || 'clear', true);

const physics = await Physics.create();
const city = new City(scene, physics, shared, 'high');
const hero = new Hero(scene);
if (!new URLSearchParams(location.search).has('mannequin')) {
  hero.skin = new SkinBody(hero);
  hero.skin.load('./models/toofan/toofan_body.gltf').catch((e) => { console.warn('TOOFAN body failed to load, keeping the mannequin', e); hero.skin = null; });
}
const webs = new Webs(scene, shared);
const hook = new THREE.Vector3(), hookN = new THREE.Vector3(1, 0, 0);
const spawn = city.spawnPoint();
hero.root.position.copy(spawn).add(new THREE.Vector3(0, -0.6, 0));
hero.orient(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0.4), 100, 1);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const views = {
  aerial: () => { camera.position.set(260, 330, 420); controls.target.set(0, 40, 0); },
  roof: () => { camera.position.copy(spawn).add(new THREE.Vector3(-14, 6, -10)); controls.target.copy(spawn).add(new THREE.Vector3(60, 10, 40)); },
  street: () => { camera.position.set(city.park.cx - 40, 3, city.park.z0 - 9); controls.target.set(city.park.cx + 60, 25, city.park.z0 - 9); },
  side: () => { camera.position.copy(spawn).add(new THREE.Vector3(1.0, -0.2, -3.6)); controls.target.copy(spawn).add(new THREE.Vector3(0, -0.5, 0)); },
  hero: () => { camera.position.copy(spawn).add(new THREE.Vector3(3.2, 1.2, 2.2)); controls.target.copy(spawn).add(new THREE.Vector3(0, -0.4, 0)); },
};
let pose = 'idle';
const QP = new URLSearchParams(location.search);
const forcePose = QP.get('pose');
const poseSpeed = parseFloat(QP.get('speed') || '0');
function setView(v) {
  (views[v] || views.aerial)();
  pose = forcePose || (v === 'hero' ? 'swing' : 'idle');
  webs.off();
  if (pose === 'swing') webs.attach(hook.copy(spawn).add(new THREE.Vector3(-8, 30, 10)), hookN, 1);
  controls.update();
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
setView(new URLSearchParams(location.search).get('view') || 'aerial');

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  shared.uTime.value += dt;
  controls.update();
  city.update(dt, camera.position, 320);
  hero.animate(dt, { name: pose, speed: poseSpeed, vy: 0, t: 0.5, hand: 1, swingPhase: 0, ikL: pose === 'swing' ? hook : null });
  hero.updateScarf(dt);
  webs.update(dt, hero, camera.position);
  world.update(dt);
  world.renderReflection();
  renderer.render(scene, camera);
});
window.__ready = true;
window.__world = world;
window.__view = setView;
window.__hero = hero;
window.__cam = { camera, controls };
installShot(() => { world.renderReflection(); renderer.render(scene, camera); }, renderer.domElement);
window.__city = city;
window.__cam = { camera, controls };
