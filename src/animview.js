import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ClipBank, BONES, newPose } from './clips.js';
import { installShot } from './devshot.js';

// Dev-only: contact sheets of baked clips on the hero's body.
const W = 200, H = 220;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9aa0a8);
scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(2, 4, 3); scene.add(sun);
scene.add(new THREE.GridHelper(6, 12, 0x555555, 0x777777));
const cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 50);
const g = await new GLTFLoader().loadAsync('./models/toofan/toofan_body.gltf');
scene.add(g.scene);
const bones = {};
g.scene.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isMesh) { o.frustumCulled = false; o.material = new THREE.MeshStandardMaterial({ color: 0x3d6f9a, roughness: 0.6, normalMap: o.material.normalMap }); } });
const bindP = bones.pelvis.position.clone();
const bank = await new ClipBank().load('./anim/' + (new URLSearchParams(location.search).get('set') || 'preview'));
const pose = newPose();
export function show(name, t) {
  bank.sample(name, t, pose);
  BONES.forEach((b, i) => bones[b].quaternion.fromArray(pose, i * 4));
  bones.pelvis.position.set(bindP.x + pose[88], bindP.y + pose[89], bindP.z + pose[90]);
}
// rows: [clip, from, to]; every row gets `cols` evenly spaced frames
window.__sheet = async (file, rows, { cols = 8, view = 'side', dist = 4.6, y = 0.95 } = {}) => {
  const sheet = document.createElement('canvas');
  sheet.width = W * cols; sheet.height = H * rows.length;
  const c = sheet.getContext('2d');
  c.font = '13px sans-serif';
  rows.forEach((r, j) => {
    const [name, a = 0, b = bank.clips[name].dur, v = view] = Array.isArray(r) ? r : [r];
    for (let i = 0; i < cols; i++) {
      const t = a + ((b - a) * i) / (cols - 1);
      show(name, t);
      g.scene.updateMatrixWorld(true);
      const p = bones.pelvis.getWorldPosition(new THREE.Vector3());
      const d = { side: [1, 0.12, 0], left: [-1, 0.12, 0], front: [0, 0.12, 1], back: [0, 0.25, -1], q: [0.75, 0.2, 0.65] }[v];
      cam.position.set(p.x + d[0] * dist, y + d[1] * dist, p.z + d[2] * dist); cam.lookAt(p.x, y, p.z);
      renderer.render(scene, cam);
      c.drawImage(renderer.domElement, i * W, j * H);
      c.fillStyle = '#000'; c.fillText((i ? '' : name + ' ') + t.toFixed(2), i * W + 5, j * H + 15);
    }
  });
  const r = await fetch('/__shot?name=' + file, { method: 'POST', body: sheet.toDataURL('image/jpeg', 0.8) });
  return r.text();
};
window.__bank = bank;
installShot(() => renderer.render(scene, cam), renderer.domElement);
window.__ready = true;
