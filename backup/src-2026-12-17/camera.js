import * as THREE from 'three';
import { TUNE } from './config.js';

// Third-person spring-arm camera: lags behind at speed, widens FOV, swings
// round behind the hero's velocity when you aren't steering it, and pulls
// in when a building gets between it and the hero.

const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class CameraRig {
  constructor(camera, physics) {
    this.camera = camera;
    this.physics = physics;
    this.yaw = 0;
    this.pitch = -0.18;
    this.idle = 10;
    this.dist = TUNE.camDist;
    this.target = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.forwardH = new THREE.Vector3(0, 0, -1);
    this.rightH = new THREE.Vector3(1, 0, 0);
    this.aimDir = new THREE.Vector3(0, 0, -1);
    this.shake = 0;
    this.roll = 0;
    this._v = new THREE.Vector3();
    this._init = false;
  }

  look(dx, dy) {
    if (dx === 0 && dy === 0) return;
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -1.25, 0.95);
    this.idle = 0;
  }

  addShake(a) { this.shake = Math.min(1, this.shake + a); }

  faceYaw(yaw) { this.yaw = yaw; }

  // Directions used by the player for camera-relative input. Call before physics.
  updateBasis() {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    this.forwardH.set(-sy, 0, -cy);
    this.rightH.set(cy, 0, -sy);
    this.camera.getWorldDirection(this.aimDir);
  }

  update(dt, player) {
    const T = TUNE;
    this.idle += dt;
    const v = player.vel;
    const speed = v.length();
    const hs = Math.hypot(v.x, v.z);
    const airborne = player.state !== 'ground';

    // auto-follow behind the direction of travel
    const followDelay = airborne ? T.camAutoDelay : 1.6;
    if (this.idle > followDelay && hs > (airborne ? 6 : 3) && player.state !== 'wall') {
      const want = Math.atan2(-v.x, -v.z);
      const rate = airborne ? 2.2 : 1.2;
      this.yaw += angDiff(this.yaw, want) * (1 - Math.exp(-rate * dt));
      const wantPitch = THREE.MathUtils.clamp(-0.16 + v.y * 0.006, -0.55, 0.15);
      this.pitch = damp(this.pitch, wantPitch, 1.5, dt);
    }

    const k = THREE.MathUtils.clamp((speed - 8) / 35, 0, 1);
    const focus = this._v.copy(player.pos);
    focus.y += 1.2;
    if (!this._init) { this.target.copy(focus); this._init = true; }
    this.target.x = damp(this.target.x, focus.x, 24, dt);
    this.target.z = damp(this.target.z, focus.z, 24, dt);
    this.target.y = damp(this.target.y, focus.y, 14, dt);

    this.dist = damp(this.dist, THREE.MathUtils.lerp(T.camDist, T.camDistFast, k), 3, dt);
    const fov = THREE.MathUtils.lerp(T.fovBase, T.fovFast, k);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = damp(this.camera.fov, fov, 4, dt);
      this.camera.updateProjectionMatrix();
    }

    const cp = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    // spring arm collision
    let dist = this.dist;
    const back = this._v.copy(this.forward).negate();
    const hit = this.physics.raycast(this.target, back, dist + 0.4);
    if (hit) dist = Math.max(0.6, hit.dist - 0.4);

    const cam = this.camera;
    cam.position.copy(this.target).addScaledVector(back, dist);
    // a slight shoulder offset reads better than dead centre
    cam.position.addScaledVector(this.rightH, 0.45);
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.6;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 1.8);
    }
    const look = this._v.copy(this.target).addScaledVector(this.rightH, 0.45).addScaledVector(this.forward, 4);
    cam.lookAt(look);
    // lean into turns while swinging
    const lateral = player.state === 'swing' ? THREE.MathUtils.clamp(v.dot(this.rightH) * 0.004, -0.08, 0.08) : 0;
    this.roll = damp(this.roll, lateral, 3, dt);
    cam.rotateZ(-this.roll);
  }
}
