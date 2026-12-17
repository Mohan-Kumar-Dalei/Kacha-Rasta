import * as THREE from 'three';
import { CITY } from './config.js';
import { Rescue } from './rescue.js';

// RING RUSH: a timed course of rings strung along the streets. Each ring
// adds time; clear them all for a bonus based on what's left.

const RING_R = 4.6;

export class Missions {
  constructor(scene, city, hud, sound, score) {
    this.scene = scene;
    this.city = city;
    this.hud = hud;
    this.sound = sound;
    this.score = score;
    this.active = null;
    this.best = null;
    try { this.best = +localStorage.getItem('toofan.ringBest') || null; } catch { /* storage blocked */ }

    // start beacon on the intersection nearest the spawn roof
    const sp = city.spawnPoint();
    const snap = (v) => Math.round((v + CITY.half) / CITY.pitch) * CITY.pitch - CITY.half;
    this.beaconPos = new THREE.Vector3(snap(sp.x), 0, snap(sp.z));
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 400, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffa21f, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.copy(this.beaconPos).setY(200);
    scene.add(beam);
    const pad = new THREE.Mesh(new THREE.TorusGeometry(6, 0.3, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa21f).multiplyScalar(2) }));
    pad.rotation.x = Math.PI / 2;
    pad.position.copy(this.beaconPos).setY(0.4);
    scene.add(pad);
    this.beacon = [beam, pad];

    // the rescue mission starts from the next crossing along, inside the city
    const lim = CITY.half - CITY.pitch;
    const rx = Math.abs(this.beaconPos.x + CITY.pitch) < lim ? this.beaconPos.x + CITY.pitch : this.beaconPos.x - CITY.pitch;
    this.rescue = new Rescue(scene, city, hud, sound, score, new THREE.Vector3(rx, 0, this.beaconPos.z));

    this.ringGeo = new THREE.TorusGeometry(RING_R, 0.32, 10, 48);
    this.matNext = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9ff6ff).multiplyScalar(2.5) });
    this.matLater = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa21f).multiplyScalar(1.2), transparent: true, opacity: 0.55 });
    this.rings = [];
    this._prev = new THREE.Vector3();
    this._seg = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  nearStart(player) {
    const dx = player.pos.x - this.beaconPos.x, dz = player.pos.z - this.beaconPos.z;
    return !this.active && dx * dx + dz * dz < 14 * 14;
  }

  _buildCourse() {
    const { pitch } = CITY;
    const lim = CITY.half - pitch * 0.5;
    const pts = [this.beaconPos.clone()];
    let dir = Math.floor(Math.random() * 4);
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (let leg = 0; leg < 5; leg++) {
      // turn left/right (never back), stay inside the city
      for (let tries = 0; tries < 8; tries++) {
        const cand = leg === 0 ? dir : (dir + (Math.random() < 0.5 ? 1 : 3)) % 4;
        const n = 2 + Math.floor(Math.random() * 2);
        const last = pts[pts.length - 1];
        const nx = last.x + dirs[cand][0] * pitch * n, nz = last.z + dirs[cand][1] * pitch * n;
        if (Math.abs(nx) < lim && Math.abs(nz) < lim) { dir = cand; pts.push(new THREE.Vector3(nx, 0, nz)); break; }
      }
    }
    // rings every ~40 m along the path, heights rolling between 22 and 55 m
    const out = [];
    let k = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = a.distanceTo(b);
      const n = Math.max(1, Math.round(len / 40));
      for (let j = i === 0 ? 1 : 0; j <= n; j++) {
        if (i < pts.length - 2 && j === n) continue; // corners handled by the next leg
        const p = a.clone().lerp(b, j / n);
        p.y = 22 + 16 * (1 + Math.sin(k * 0.9));
        out.push(p);
        k++;
      }
    }
    return out;
  }

  start() {
    const course = this._buildCourse();
    this.rings = course.map((p, i) => {
      const m = new THREE.Mesh(this.ringGeo, this.matLater);
      m.position.copy(p);
      const next = course[i + 1] || p.clone().add(p.clone().sub(course[i - 1]));
      m.lookAt(next);
      this.scene.add(m);
      return m;
    });
    this.active = { idx: 0, time: 20, elapsed: 0 };
    this._refreshRings();
    this.beacon.forEach((b) => (b.visible = false));
    this.sound.play('start');
    this.hud.popup('RING RUSH!', true);
  }

  _refreshRings() {
    this.rings.forEach((r, i) => {
      r.visible = i >= this.active.idx && i < this.active.idx + 4;
      r.material = i === this.active.idx ? this.matNext : this.matLater;
    });
  }

  _end(win) {
    const a = this.active;
    this.rings.forEach((r) => this.scene.remove(r));
    this.rings = [];
    this.active = null;
    this.beacon.forEach((b) => (b.visible = true));
    this.hud.mission(null);
    if (win) {
      const bonus = 1000 + Math.round(a.time * 60);
      this.score.bonus('RING RUSH CLEAR', bonus);
      this.sound.play('win');
      if (!this.best || a.elapsed < this.best) {
        this.best = a.elapsed;
        try { localStorage.setItem('toofan.ringBest', String(this.best)); } catch { /* storage blocked */ }
        this.hud.popup(`NEW BEST ${a.elapsed.toFixed(1)}s`, true);
      }
    } else {
      this.hud.popup('OUT OF TIME', true);
      this.sound.play('fail');
    }
  }

  cancel() { if (this.active) this._end(false); this.rescue.cancel(); }

  get busy() { return !!this.active || !!this.rescue.active; }

  update(dt, player, inp, camera) {
    const a = this.active;
    if (this.rescue.active) { this._prev.copy(player.pos); return this.rescue.update(dt, player, inp, camera); }
    if (!a) {
      const near = this.nearStart(player), nearR = this.rescue.nearStart(player);
      this.hud.prompt(near ? 'Press G to start RING RUSH' : nearR ? 'Press G to start ROOFTOP RESCUE' : null);
      if (near && inp.interactPressed) { this.hud.prompt(null); this.start(); }
      else if (nearR && inp.interactPressed) { this.hud.prompt(null); this.rescue.start(player); }
      this.hud.waypoint(null);
      this._prev.copy(player.pos);
      return near || nearR;
    }
    a.time -= dt;
    a.elapsed += dt;
    // segment-vs-ring test so fast swings can't skip through
    const ring = this.rings[a.idx];
    if (ring && segDist(this._prev, player.pos, ring.position, this._seg, this._tmp) < RING_R) {
      a.idx++;
      a.time += 6;
      this.score.add('RING', 200);
      this.sound.play('ring');
      if (a.idx >= this.rings.length) { this._end(true); this._prev.copy(player.pos); return false; }
      ring.visible = false;
      this._refreshRings();
    }
    this._prev.copy(player.pos);
    const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.06;
    if (this.rings[a.idx]) this.rings[a.idx].scale.setScalar(pulse);
    if (a.time <= 0) { this._end(false); return false; }
    const next = this.rings[a.idx];
    const d = next.position.distanceTo(player.pos);
    this.hud.mission('RING RUSH', a.time.toFixed(1), `Ring ${a.idx + 1} / ${this.rings.length}${this.best ? `  ·  best ${this.best.toFixed(1)}s` : ''}`);
    this.hud.waypoint(next.position, camera, `${Math.round(d)} m`);
    this.hud.prompt(null);
    return false;
  }
}

// distance from point c to segment ab
function segDist(a, b, c, ab, ac) {
  ab.subVectors(b, a);
  ac.subVectors(c, a);
  const l2 = ab.lengthSq();
  const t = l2 > 0 ? Math.min(1, Math.max(0, ac.dot(ab) / l2)) : 0;
  return ac.addScaledVector(ab, -t).length();
}
