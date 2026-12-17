import * as THREE from 'three';
import { CITY, TUNE } from './config.js';

// Things to shoot, and the web shots themselves.
//
// Patrol drones hover over the streets. Shots are fast globs with a short
// silk tail; aim assist picks the drone nearest the crosshair and leads it.
// Three hits wrap a drone up and it drops.

const DRONES = 14;
const HITS = 3;
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Targets {
  constructor(scene, physics, player, webs, score, sound) {
    Object.assign(this, { scene, physics, player, webs, score, sound });
    this.ammo = TUNE.shotMax;
    this.reload = 0;
    this.cool = 0;
    this.locked = null;

    // ---- drones ----
    const hull = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.35, metalness: 0.7 });
    const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b30).multiplyScalar(2.6) });
    this.silk = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.8, transparent: true, opacity: 0.92 });
    const core = new THREE.SphereGeometry(0.42, 18, 12), ring = new THREE.TorusGeometry(0.24, 0.035, 6, 20);
    const lens = new THREE.SphereGeometry(0.13, 12, 8), arm = new THREE.CylinderGeometry(0.035, 0.035, 0.75, 6);
    const wrap = new THREE.TorusGeometry(0.4, 0.07, 5, 20);
    this.drones = [];
    for (let i = 0; i < DRONES; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(core, hull); body.scale.y = 0.55; g.add(body);
      const e = new THREE.Mesh(lens, eye); e.position.z = 0.36; g.add(e);
      const rotors = [];
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const a = new THREE.Mesh(arm, hull);
        a.position.set(x * 0.38, 0.05, z * 0.38); a.quaternion.setFromUnitVectors(UP, _a.set(x, 0, z).normalize()); g.add(a);
        const r = new THREE.Mesh(ring, hull); r.position.set(x * 0.66, 0.1, z * 0.66); r.rotation.x = Math.PI / 2; g.add(r); rotors.push(r);
      }
      const wraps = [];
      for (let k = 0; k < HITS; k++) {
        const w = new THREE.Mesh(wrap, this.silk);
        w.rotation.set(Math.random() * 3, Math.random() * 3, 0); w.scale.setScalar(1 + k * 0.12); w.visible = false; g.add(w); wraps.push(w);
      }
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(g);
      const d = { g, eye: e, wraps, rotors, hits: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), home: new THREE.Vector3(), shake: 0, dead: 0, seed: Math.random() * 100, axis: 'x' };
      this._place(d, true);
      this.drones.push(d);
    }

    // ---- shots ----
    const glob = new THREE.SphereGeometry(0.09, 8, 6);
    const tail = new THREE.CylinderGeometry(0.012, 0.05, 1, 5).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    const white = new THREE.MeshBasicMaterial({ color: 0xf2f5f8 });
    this.shots = Array.from({ length: 12 }, () => {
      const m = new THREE.Group();
      const t = new THREE.Mesh(tail, white);
      m.add(new THREE.Mesh(glob, white), t);
      m.visible = false;
      scene.add(m);
      return { m, tail: t, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, drone: null };
    });
    this.shotI = 0;
  }

  // hover over a street, near the player but not on top of them
  _place(d, first) {
    const { pitch, half, blocks } = CITY;
    const p = this.player.pos;
    for (let tries = 0; tries < 12; tries++) {
      const line = Math.round((p.x + half) / pitch) + Math.floor(Math.random() * 7) - 3;
      const lineZ = Math.round((p.z + half) / pitch) + Math.floor(Math.random() * 7) - 3;
      if (line < 1 || line > blocks - 1 || lineZ < 1 || lineZ > blocks - 1) continue;
      d.axis = Math.random() < 0.5 ? 'x' : 'z';
      d.home.set(line * pitch - half, 14 + Math.random() * 34, lineZ * pitch - half);
      d.home[d.axis] += (Math.random() - 0.5) * pitch;
      if (first || d.home.distanceTo(p) > 60) break;
    }
    d.pos.copy(d.home);
    d.hits = 0; d.dead = 0; d.shake = 0;
    d.wraps.forEach((w) => (w.visible = false));
    d.eye.visible = true;
    d.g.visible = true;
  }

  _aim(cam) {
    const eye = cam.camera.position;
    let best = null, bestDot = 0.965;
    for (const d of this.drones) {
      if (d.dead) continue;
      const dist = _a.subVectors(d.pos, eye).length();
      if (d.pos.distanceTo(this.player.pos) > TUNE.shotRange) continue;
      const dot = _a.divideScalar(dist).dot(cam.aimDir) + (d === this.locked ? 0.006 : 0);
      if (dot < bestDot) continue;
      const block = this.physics.raycast(eye, _a, dist - 1);
      if (block && block.dist > 8) continue;
      bestDot = dot; best = d;
    }
    return best;
  }

  _fire(cam) {
    const eye = cam.camera.position;
    const d = this.locked;
    const point = new THREE.Vector3();
    if (d) point.copy(d.pos);
    else {
      const hit = this.physics.raycast(eye, cam.aimDir, 160);
      if (hit && hit.dist > eye.distanceTo(this.player.pos) + 1) point.set(hit.x, hit.y, hit.z);
      else point.copy(eye).addScaledVector(cam.aimDir, 120);
    }
    const side = this.player.fireArm(point);
    const s = this.shots[this.shotI++ % this.shots.length];
    this.player.hero.handWorld(side, s.pos);
    // start from in front of the hand so the glob never clips the arm
    s.vel.subVectors(point, s.pos).normalize();
    s.pos.addScaledVector(s.vel, 0.3);
    s.vel.multiplyScalar(TUNE.shotSpeed);
    s.life = 1.2; s.drone = d; s.age = 0;
    s.m.visible = true;
    this.ammo--;
    this.reload = TUNE.shotReload * 1.6;
    this.cool = TUNE.shotCooldown;
    this.sound.play('shot');
  }

  _hit(d, dir) {
    d.hits++;
    d.shake = 1;
    d.vel.addScaledVector(dir, 7);
    if (d.wraps[d.hits - 1]) d.wraps[d.hits - 1].visible = true;
    this.sound.play('splat');
    if (d.hits >= HITS) {
      d.dead = 0.001;
      d.eye.visible = false;
      d.vel.addScaledVector(dir, 5);
      this.score.add('DRONE WEBBED', 200);
      this.sound.play('down');
    } else this.score.add('', 20, false);
  }

  update(dt, inp, cam, time) {
    this.cool -= dt;
    if ((this.reload -= dt) <= 0 && this.ammo < TUNE.shotMax) { this.ammo++; this.reload = TUNE.shotReload; }
    this.locked = this._aim(cam);
    const busy = this.player.state === 'zip' || this.player.webZipT >= 0;
    if (inp.shootHeld && this.cool <= 0 && !busy) {
      if (this.ammo > 0) this._fire(cam);
      else if (inp.shootPressed) { this.sound.play('miss'); this.cool = 0.2; }
    }

    for (const d of this.drones) {
      if (d.dead) {
        // wrapped up: tumble down and lie there for a while
        d.dead += dt;
        const floor = this.physics.raycast(d.pos, _a.set(0, -1, 0), 100);
        d.vel.y -= 24 * dt;
        if (floor && floor.dist < 0.45 && d.vel.y < 0) { d.vel.y *= -0.25; d.vel.x *= 0.6; d.vel.z *= 0.6; d.pos.y = floor.y + 0.42; }
        else { d.g.rotation.x += 5 * dt; d.g.rotation.z += 3.4 * dt; }
        d.pos.addScaledVector(d.vel, dt);
        if (d.dead > 14) this._place(d, false);
      } else {
        // patrol along the street, with a lazy bob; knocks spring back
        const t = time * 0.45 + d.seed;
        _b.copy(d.home); _b[d.axis] += Math.sin(t) * 16; _b.y += Math.sin(t * 2.3) * 1.2;
        d.vel.addScaledVector(_c.subVectors(_b, d.pos), 6 * dt).multiplyScalar(1 - Math.min(1, 2.6 * dt));
        d.pos.addScaledVector(d.vel, dt);
        d.shake = Math.max(0, d.shake - dt * 2);
        _c.subVectors(this.player.pos, d.pos);
        const yaw = Math.atan2(_c.x, _c.z);
        d.g.rotation.set(Math.sin(time * 40) * 0.25 * d.shake + d.vel.z * 0.02, yaw, Math.cos(time * 37) * 0.25 * d.shake - d.vel.x * 0.02);
        if (d.home.distanceToSquared(this.player.pos) > 330 * 330) this._place(d, false);
      }
      d.g.position.copy(d.pos);
      for (const r of d.rotors) r.rotation.z += dt * (d.dead ? 2 : 40);
    }

    for (const s of this.shots) {
      if (s.life <= 0) continue;
      s.life -= dt; s.age += dt;
      const d = s.drone;
      if (d && !d.dead) s.vel.copy(_a.subVectors(d.pos, s.pos).normalize()).multiplyScalar(TUNE.shotSpeed);
      const step = s.vel.length() * dt;
      const dir = _a.copy(s.vel).normalize();
      let gone = false;
      if (d && !d.dead && s.pos.distanceTo(d.pos) < step + 0.5) { this._hit(d, _b.copy(dir)); gone = true; }
      else {
        const hit = this.physics.raycast(s.pos, dir, step + 0.05);
        if (hit) { this.webs.splat(_b.set(hit.x, hit.y, hit.z), _c.set(hit.nx, hit.ny, hit.nz), 0.7); this.sound.play('splat'); gone = true; }
      }
      if (gone || s.life <= 0) { s.life = 0; s.m.visible = false; continue; }
      if (!d) s.vel.y -= 9 * dt;
      s.pos.addScaledVector(dir, step);
      s.m.position.copy(s.pos);
      s.m.quaternion.copy(_q.setFromUnitVectors(_b.set(0, 0, 1), dir));
      s.tail.scale.z = Math.min(3.5, s.age * TUNE.shotSpeed * 0.8 + 0.2);
    }
  }
}
