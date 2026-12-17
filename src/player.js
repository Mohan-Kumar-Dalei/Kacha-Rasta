import * as THREE from 'three';
import { TUNE, CITY } from './config.js';
import { TRICKS, STAND } from './motion.js';

// Hero movement. Velocity is integrated by hand per state; Rapier's
// character controller resolves collisions against the city.
//
// States: ground | air | swing | wall | zip | perch
//
// The swing is a real pendulum with a few deliberate cheats, the ones the big
// swinging games are known to use: the line is drawn to a real wall but pivots
// over the street, falling speed is turned into swing speed instead of being
// lost when the line goes tight, climbing bleeds less speed than it should,
// and the line shortens by itself when the street gets close.

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Vector3();
const DEG = Math.PI / 180;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const ease = THREE.MathUtils.smoothstep;

export class Player {
  constructor(physics, hero, webs) {
    this.physics = physics;
    this.hero = hero;
    this.webs = webs;
    const { collider, controller } = physics.createHero(0.38, 0.47);
    this.collider = collider;
    this.cc = controller;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.wish = new THREE.Vector3();
    this.facing = new THREE.Vector3(0, 0, 1);
    this.state = 'air';
    this.stateTime = 0;
    this.airTime = 0;
    this.anchor = new THREE.Vector3();      // where the pendulum pivots
    this.visAnchor = new THREE.Vector3();   // where the web sticks to the building
    this.ropeLen = 0;
    this.ropeTarget = 0;
    this.hand = 1;
    this.swingHeading = new THREE.Vector3(0, 0, -1);
    this.swingVar = 0;
    this.swingCount = 0;
    this.swingBuf = 0;
    this.leapVar = 0;
    this.flow = 0;          // 0..1, built by well-timed releases; raises the top speed
    this.retry = 0;
    this.coyote = 0;
    this.diving = 0;
    this.webZips = 0;
    this.webZipT = -1;
    this.charge = 0;        // charged jump, 0..1
    this.charging = false;
    this.landedAt = 99;
    this.skidding = false;
    this.wallN = new THREE.Vector3();
    this.wallHit = null;
    this.wallSpeed = 0;
    this.vaultT = 0;        // > 0 while clearing a roof edge: the wall can't catch us again
    this.grounded = false;
    this.zipTarget = new THREE.Vector3();
    this.zipN = new THREE.Vector3();
    this.zipKind = 'wall';
    this.zipFrom = 0;
    this.launchAt = -1;
    this.perchN = new THREE.Vector3(0, 0, 1);
    this.perchPos = new THREE.Vector3();
    this.perch = null;      // aim-assisted landing spot, refreshed a few times a second
    this._perchT = 0;
    this.trickT = -1;
    this.trickVariant = 0;
    this.rollT = -1;
    this.heroLandT = -1;
    this.slideT = -1;       // > 0 while sliding along the ground
    this.slideOutT = -1;    // getting back up after a slide
    this.shot = null;       // { side, target, t } while a web shot's arm is out
    this.listeners = [];
    this.swingPhase = 0;
    this._tilt = 0;
    this._hand = new THREE.Vector3();
    this._groundY = 0;
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn(type, data, this); }

  teleport(p) {
    this.pos.copy(p);
    this.vel.set(0, 0, 0);
    this.collider.setTranslation(p);
    this.flow = 0;
    this.setState('air');
    this.webs.off();
    this.hero.resetScarf();
  }

  setState(s) {
    if (this.state === 'ground' && s !== 'ground') this.cc.disableSnapToGround();
    if (s === 'ground') this.cc.enableSnapToGround(0.4);
    if (s === 'air' && this.state !== 'air') { this.airTime = 0; this.leapVar = (this.leapVar + 1) % 3; }
    if (s === 'ground' || s === 'swing' || s === 'wall' || s === 'perch') this.webZips = 0;
    if (s !== 'air') { this.webZipT = -1; this.swingBuf = 0; }
    if (s !== 'ground') { this.charging = false; this.charge = 0; this.skidding = false; this.slideT = -1; this.slideOutT = -1; }
    this.state = s;
    this.stateTime = 0;
  }

  get speed() { return this.state === 'ground' ? Math.hypot(this.vel.x, this.vel.z) : this.vel.length(); }
  get topSpeed() { return TUNE.swingMaxSpeed + this.flow * TUNE.flowSpeed; }

  // ---------------------------------------------------------------- physics
  _move(delta) {
    this.cc.computeColliderMovement(this.collider, delta);
    const m = this.cc.computedMovement();
    this.pos.x += m.x; this.pos.y += m.y; this.pos.z += m.z;
    this.collider.setTranslation(this.pos);
    this.grounded = this.cc.computedGrounded();
    this.wallHit = null;
    let best = Infinity;
    const n = this.cc.numComputedCollisions();
    for (let i = 0; i < n; i++) {
      const c = this.cc.computedCollision(i);
      if (!c) continue;
      const nn = c.normal1;
      if (Math.abs(nn.y) < 0.45) {
        // keep the most head-on wall (matters at inside corners)
        const h = Math.hypot(nn.x, nn.z) || 1;
        const score = (nn.x * delta.x + nn.z * delta.z) / h;
        if (score >= best) continue;
        best = score;
        this.wallHit = new THREE.Vector3(nn.x / h, 0, nn.z / h);
      } else if (nn.y < -0.6 && this.vel.y > 0) {
        this.vel.y = 0; // bumped a ceiling / overhang
      }
    }
  }

  _killInto(n) {
    const d = this.vel.dot(n);
    if (d < 0) this.vel.addScaledVector(n, -d);
  }

  // Turn the horizontal velocity toward `dir` without losing speed.
  _steer(dir, rate, dt) {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs < 0.5) return;
    const cur = Math.atan2(this.vel.x, this.vel.z), want = Math.atan2(dir.x, dir.z);
    const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
    if (Math.abs(d) > 2.6) return; // pulling straight back brakes instead
    const a = cur + clamp(d, -rate * dt, rate * dt);
    this.vel.x = Math.sin(a) * hs; this.vel.z = Math.cos(a) * hs;
  }

  _softCap(cap, dt) {
    const s = this.vel.length();
    if (s > cap) this.vel.multiplyScalar(1 - Math.min(0.5, ((s - cap) / s) * 2.2 * dt));
  }

  groundBelow(x, y, z, max = 400) {
    const hit = this.physics.raycast(_e.set(x, y, z), DOWN, max);
    return hit ? hit.y : -Infinity;
  }

  heightAboveGround() {
    const hit = this.physics.raycast(this.pos, DOWN, 400);
    this._groundY = hit ? hit.y : 0;
    return hit ? hit.dist - 0.85 : 400;
  }

  step(dt, inp, cam) {
    this.stateTime += dt;
    this.retry -= dt;
    this.vaultT -= dt;
    this.landedAt += dt;
    if (this.shot && (this.shot.t += dt) > 0.32) this.shot = null;
    // camera-relative wish direction (horizontal, length <= 1)
    this.wish.set(0, 0, 0)
      .addScaledVector(cam.forwardH, inp.move.y)
      .addScaledVector(cam.rightH, inp.move.x);
    if (this.wish.lengthSq() > 1) this.wish.normalize();
    if ((this._perchT -= dt) <= 0) { this._perchT = 0.08; this.perch = this._findPerch(cam); }
    if (this.state === 'ground' || this.state === 'perch') this.flow = Math.max(0, this.flow - dt * 0.35);
    else this.flow = Math.max(0, this.flow - dt * 0.03);

    switch (this.state) {
      case 'ground': this._ground(dt, inp, cam); break;
      case 'air': this._air(dt, inp, cam); break;
      case 'swing': this._swing(dt, inp, cam); break;
      case 'wall': this._wall(dt, inp, cam); break;
      case 'zip': this._zip(dt, inp, cam); break;
      case 'perch': this._perched(dt, inp, cam); break;
    }
    if (this.pos.y < -30) this.emit('fell');
  }

  // ---------------------------------------------------------------- ground
  _ground(dt, inp, cam) {
    const T = TUNE;
    if (this.rollT >= 0 && (this.rollT += dt) > T.rollTime) this.rollT = -1;
    if (this.heroLandT >= 0 && (this.heroLandT += dt) > T.heroLandTime) this.heroLandT = -1;
    if (this.slideOutT >= 0 && (this.slideOutT += dt) > T.slideOutTime) this.slideOutT = -1;
    if (this.slideT >= 0) return this._slide(dt, inp, cam);
    const sprint = inp.swingHeld || inp.sprintHeld;
    const locked = this.heroLandT >= 0;
    const moving = this.wish.lengthSq() > 0.01 && !locked;
    const target = this.charging ? T.runSpeed * 0.8 : sprint ? T.sprintSpeed : T.runSpeed;
    const hs = Math.hypot(this.vel.x, this.vel.z);

    // slide: drop low and keep the speed
    if (inp.divePressed && hs > T.slideMinSpeed && !locked && this.rollT < 0 && !this.charging) {
      const k = Math.min(hs + T.slideBoost, T.sprintSpeed + 4) / hs;
      this.vel.x *= k; this.vel.z *= k;
      this.slideT = 0;
      this.slideOutT = -1;
      this.emit('slide');
      return this._slide(dt, inp, cam);
    }

    this.skidding = false;
    if (moving) {
      const dot = hs > 0.5 ? (this.vel.x * this.wish.x + this.vel.z * this.wish.z) / hs : 1;
      if (hs > 4 && dot < -0.5) {
        // reversing at speed: slide to a stop first
        this._brake(T.skidDecel, dt);
        this.skidding = hs > 7;
      } else {
        this._steer(this.wish, hs > 12 ? 5.5 : 11, dt);
        const want = target * this.wish.length();
        // landing speed is carried into the run and only bleeds away slowly
        const s = hs < want ? Math.min(want, hs + T.groundAccel * dt) : Math.max(want, hs - T.runOut * dt);
        if (hs > 0.5) { this.vel.x *= s / hs; this.vel.z *= s / hs; }
        else { this.vel.x = this.wish.x * s; this.vel.z = this.wish.z * s; }
      }
    } else if (this.rollT < 0) {
      this.skidding = hs > 8 && !locked;
      this._brake(locked ? 90 : hs > 8 ? T.skidDecel : 55, dt);
    }
    this.vel.y = -2; // keep in touch with the ground (more than the 4 cm skin per step would push through it)

    // jump: a tap hops at once; holding it while sprinting winds up a big one
    if (inp.jumpPressed && !locked) {
      if (this.landedAt < T.boostWindow && this._cameFast) return this._jump(T.sprintJumpSpeed + 3, 7, 'boost');
      if (sprint) { this.charging = true; this.charge = 0; }
      else return this._jump(T.jumpSpeed, 0, 'jump');
    }
    if (this.charging) {
      this.charge = Math.min(1, this.charge + dt / T.chargeTime);
      if (!inp.jumpHeld) {
        const k = this.charge < 0.22 ? 0 : this.charge;
        return this._jump(lerp(T.sprintJumpSpeed, T.chargeJumpSpeed, k), k * 4, k > 0.5 ? 'superjump' : 'jump');
      }
    }
    if (inp.zipPressed && this._tryZip(cam)) return;

    this._move(_c.copy(this.vel).multiplyScalar(dt));
    if (this.wallHit) {
      if (sprint && moving && this.wish.dot(_d.copy(this.wallHit).negate()) > 0.5) { this._enterWall(this.wallHit); return; }
      this._killInto(this.wallHit);
    }
    if (!this.grounded) {
      this.coyote += dt;
      if (this.coyote > T.coyoteTime) { this.vel.y = 0; this.setState('air'); }
    } else this.coyote = 0;
    this._faceVel(dt, 14);
  }

  _slide(dt, inp, cam) {
    const T = TUNE;
    this.slideT += dt;
    if (this.wish.lengthSq() > 0.01) this._steer(this.wish, T.slideTurn, dt);
    this._brake(T.slideDecel, dt);
    this.vel.y = -2;
    if (inp.jumpPressed) {
      this.slideT = -1;
      return this._jump(T.slideJumpUp, T.slideJumpFwd, 'slidejump');
    }
    if (inp.zipPressed && this._tryZip(cam)) return;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.slideT > T.slideTime || hs < 4 || (this.slideT > T.slideMinTime && !inp.diveHeld)) {
      this.slideT = -1;
      this.slideOutT = 0;
    }
    this._move(_c.copy(this.vel).multiplyScalar(dt));
    if (this.wallHit) this._killInto(this.wallHit);
    if (!this.grounded) {
      this.coyote += dt;
      if (this.coyote > TUNE.coyoteTime) { this.vel.y = 0; this.setState('air'); }
    } else this.coyote = 0;
    this._faceVel(dt, 6);
  }

  _brake(a, dt) {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const k = hs > 0 ? Math.max(0, hs - a * dt) / hs : 0;
    this.vel.x *= k; this.vel.z *= k;
  }

  _jump(up, fwd, type) {
    this.vel.y = up;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (fwd && hs > 1) { this.vel.x += (this.vel.x / hs) * fwd; this.vel.z += (this.vel.z / hs) * fwd; }
    this.setState('air');
    this.emit(type);
    this._move(_c.copy(this.vel).multiplyScalar(1 / 60));
  }

  // ---------------------------------------------------------------- air
  _air(dt, inp, cam) {
    const T = TUNE;
    this.airTime += dt;
    const moving = this.wish.lengthSq() > 0.01;
    this.diving += ((inp.diveHeld && this.vel.y < 8 ? 1 : 0) - this.diving) * (1 - Math.exp(-7 * dt));
    if (this.webZipT >= 0 && (this.webZipT += dt) > 0.42) this.webZipT = -1;

    // hang at the top of the arc, then drop with weight
    let g = this.vel.y > 4 ? T.gravityUp : this.vel.y > -5 ? T.gravityHang : T.gravity;
    if (this.diving > 0.3) g = T.gravityDive;
    else if (this.webZipT >= 0) g *= 0.35;
    this.vel.y -= g * dt;
    const term = lerp(T.terminalVel, T.diveTerminal, this.diving);
    if (this.vel.y < -term) this.vel.y += (-term - this.vel.y) * Math.min(1, 3 * dt);
    if (moving) {
      this._steer(this.wish, 1.7, dt);
      const along = this.vel.x * this.wish.x + this.vel.z * this.wish.z;
      if (along < 16) this.vel.addScaledVector(this.wish, T.airAccel * dt);
    }
    this.vel.multiplyScalar(1 - T.airDrag * dt);
    this._softCap(this.topSpeed + 14, dt);

    if (this.trickT >= 0) {
      this.trickT += dt;
      if (this.trickT > TRICKS[this.trickVariant].time) this.trickT = -1;
    } else if (inp.trickPressed && this.heightAboveGround() > 4) this._trick(this._pickTrick(inp), true);

    if (inp.zipPressed && this._tryZip(cam)) return;
    if (inp.jumpPressed && this.airTime > 0.12 && this._webZip(cam)) { /* carries on in the air */ }
    // a press that finds nothing to hold is kept for a moment while the button
    // stays down, so a line fired a beat early still catches the next wall
    if (inp.swingPressed) this.swingBuf = T.swingBuffer;
    else if (!inp.swingHeld && this.swingBuf > 0) { this.swingBuf = 0; this.emit('miss'); }
    const auto = inp.swingHeld && this.retry <= 0 && this.airTime > 0.22 && this.vel.y < T.autoSwingVy;
    const buffered = this.swingBuf > 0 && this.retry <= 0;
    if (inp.swingPressed || auto || buffered) {
      if (this._tryAttach(cam)) { this.swingBuf = 0; return; }
      this.retry = inp.swingPressed || buffered ? 0.05 : 0.12;
    }
    if (this.swingBuf > 0 && (this.swingBuf -= dt) <= 0) this.emit('miss');

    const prevVy = this.vel.y;
    this._move(_c.copy(this.vel).multiplyScalar(dt));
    if (this.wallHit && this.vaultT <= 0) {
      const n = this.wallHit;
      const into = -this.vel.dot(n);
      const want = this.wish.dot(_d.copy(n).negate());
      if ((want > 0.3 || into > 0.55 * this.vel.length()) && this.pos.y > 2.5) { this._enterWall(n); return; }
      // brushing a wall at speed while pushing forward: plant the feet and run along it
      const tx = this.vel.x + n.x * into, tz = this.vel.z + n.z * into;
      const tang = Math.hypot(tx, tz);
      if (tang > 8 && this.pos.y > 3 && this.wish.lengthSq() > 0.04 && (this.wish.x * tx + this.wish.z * tz) / tang > 0.5) {
        this._enterWall(n);
        return;
      }
      this._killInto(n);
    }
    if (this.grounded && this.vel.y <= 0) { this._land(prevVy); return; }
    this._faceVel(dt, 8);
  }

  // stick direction picks the trick; no direction cycles through them
  _pickTrick(inp) {
    if (inp.move.x > 0.5 || inp.move.x < -0.5) return this.trickVariant === 3 ? 1 : 3;
    if (inp.move.y < -0.5) return 2;
    if (inp.move.y > 0.5) return this.trickVariant === 0 && this.heightAboveGround() > 25 ? 4 : 0;
    return (this.trickVariant + 1) % TRICKS.length;
  }

  _trick(variant, scored) {
    this.trickT = 0;
    this.trickVariant = variant;
    if (scored) this.emit('trick', { name: TRICKS[variant].name });
  }

  _land(prevVy) {
    const T = TUNE;
    const impact = -prevVy;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.trickT = -1;
    this.diving = 0;
    this.setState('ground');
    this.landedAt = 0;
    this._cameFast = impact > 12 || hs > 14;
    this.hero.impact(impact);
    if (impact > T.heroLandThreshold && hs < 14) {
      this.heroLandT = 0;
      this.vel.set(0, 0, 0);
      this.emit('heroland', { impact });
    } else if (impact > T.rollSpeedThreshold) {
      this.rollT = 0;
      this.emit('roll', { impact });
    } else {
      this.emit('land', { impact });
    }
  }

  _faceVel(dt, rate) {
    const hx = this.vel.x, hz = this.vel.z;
    if (hx * hx + hz * hz > 0.25) {
      _d.set(hx, 0, hz).normalize();
      if (_d.dot(this.facing) < -0.98) _d.x += 0.1;
      this.facing.lerp(_d, 1 - Math.exp(-rate * dt)).normalize();
    }
  }

  // Quick burst forward: one line from each wrist, both hands yank.
  _webZip(cam) {
    const T = TUNE;
    if (this.webZips >= T.webZipCount) return false;
    const f = _a.copy(this.wish.lengthSq() > 0.04 ? this.wish : cam.forwardH).normalize();
    const origin = _b.copy(this.pos).addScaledVector(UP, 0.4);
    const r = _c.set(-f.z, 0, f.x);
    const pts = [];
    for (const s of [-1, 1]) { // -1 = left of the heading, +1 = right
      let best = null;
      for (const [yaw, pitch] of [[16, 6], [28, 10], [9, 2], [42, 14], [4, 0]]) {
        const cy = Math.cos(yaw * DEG), sy = Math.sin(yaw * DEG) * s, cp = Math.cos(pitch * DEG);
        _d.set((f.x * cy + r.x * sy) * cp, Math.sin(pitch * DEG), (f.z * cy + r.z * sy) * cp);
        const hit = this.physics.raycast(origin, _d, T.webZipRange);
        if (hit && hit.dist > 9) { best = hit; break; }
      }
      pts.push(best);
    }
    if (!pts[0] && !pts[1]) { this.emit('miss'); return false; }
    const L = pts[0] || pts[1], R = pts[1] || pts[0];
    this.zipL = new THREE.Vector3(L.x, L.y, L.z);
    this.zipR = new THREE.Vector3(R.x, R.y, R.z);
    this.webs.attach(this.zipL, _d.set(L.nx, L.ny, L.nz), 1, 0.3);
    this.webs.attach(this.zipR, _d.set(R.nx, R.ny, R.nz), -1, 0.3);
    const along = Math.max(0, this.vel.x * f.x + this.vel.z * f.z);
    const s = Math.min(Math.max(along + T.webZipAdd, T.webZipSpeed), this.topSpeed + 6);
    this.vel.x = f.x * s; this.vel.z = f.z * s;
    this.vel.y = Math.max(this.vel.y * 0.25, 1.5);
    this.webZips++;
    this.webZipT = 0;
    this.trickT = -1;
    this.diving = 0;
    this.retry = 0.25;
    this.emit('webzip');
    return true;
  }

  // ---------------------------------------------------------------- swing
  _tryAttach(cam) {
    const T = TUNE;
    const velH = _a.set(this.vel.x, 0, this.vel.z);
    const heading = _b;
    if (this.wish.lengthSq() > 0.04) heading.copy(this.wish).normalize();
    else if (velH.lengthSq() > 9) heading.copy(velH).normalize();
    else heading.copy(cam.forwardH);
    heading.multiplyScalar(0.65).addScaledVector(cam.forwardH, 0.35).normalize();
    // street assist: over a street, swing along it instead of into a facade
    const { pitch, half, street } = CITY;
    const lx = (((this.pos.x + half) % pitch) + pitch) % pitch;
    const lz = (((this.pos.z + half) % pitch) + pitch) % pitch;
    const inZStreet = Math.min(lx, pitch - lx) < street * 0.5 + 2;
    const inXStreet = Math.min(lz, pitch - lz) < street * 0.5 + 2;
    let axis = null; // centre line of the street we are lined up with
    if (inZStreet && Math.abs(heading.z) > 0.6) { heading.set(0, 0, Math.sign(heading.z)); axis = 'x'; }
    else if (inXStreet && Math.abs(heading.x) > 0.6) { heading.set(Math.sign(heading.x), 0, 0); axis = 'z'; }

    const speed = this.vel.length();
    const high = ease(this.pos.y, T.swingHighFrom, T.swingHighTo);
    const ideal = clamp(19 + speed * 0.5, 22, 44);
    const origin = _c.copy(this.pos).addScaledVector(UP, 0.6);
    let best = null;
    let bestScore = -Infinity;
    const dir = new THREE.Vector3();
    for (const yaw of [22, 38, 10, 58]) {
      for (const sign of [this.hand, -this.hand]) {
        const ang = yaw * sign * DEG;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const hx = heading.x * cs + heading.z * sn;
        const hz = -heading.x * sn + heading.z * cs;
        for (const el of [52, 62, 42, 72]) {
          const cp = Math.cos(el * DEG), sp = Math.sin(el * DEG);
          dir.set(hx * cp, sp, hz * cp);
          const hit = this.physics.raycast(origin, dir, T.anchorRange);
          if (!hit) continue;
          const dy = hit.y - this.pos.y;
          if (dy < 7 || Math.abs(hit.x) > this.bound || Math.abs(hit.z) > this.bound) continue;
          const fwd = (hit.x - this.pos.x) * heading.x + (hit.z - this.pos.z) * heading.z;
          if (fwd < 3) continue;
          const score = -Math.abs(hit.dist - ideal) + fwd * 0.3 + (sign === this.hand ? 3 : 0) + Math.min(dy, 34) * lerp(0.2, -0.25, high);
          if (score > bestScore) { bestScore = score; best = hit; }
        }
      }
    }
    if (!best) return false;
    this.visAnchor.set(best.x + best.nx * 0.12, best.y + best.ny * 0.12, best.z + best.nz * 0.12);
    const rx = this.visAnchor.x - this.pos.x, rz = this.visAnchor.z - this.pos.z;
    const along = rx * heading.x + rz * heading.z;
    const latX = rx - heading.x * along, latZ = rz - heading.z * along;
    // the pendulum pivots almost over our own line of travel, easing toward the
    // middle of the street, so the arc runs down the street and not into a wall
    this.anchor.set(this.visAnchor.x - latX * 0.88, this.visAnchor.y, this.visAnchor.z - latZ * 0.88);
    if (axis) {
      const centre = Math.round((this.pos[axis] + half) / pitch) * pitch - half;
      this.anchor[axis] = lerp(this.anchor[axis], centre, 0.55);
    }
    // building on the right -> right hand (-1), on the left -> left hand (+1)
    const lateral = rx * -heading.z + rz * heading.x;
    this.hand = lateral > 0 ? -1 : 1;
    this.swingHeading.copy(heading);
    const dist = this.anchor.distanceTo(this.pos);
    this.ropeLen = dist;
    const floor = this._floorAhead(heading, this.anchor.y);
    this.ropeTarget = clamp(Math.min(dist * 0.93, T.ropeMaxLen, this.anchor.y - floor - T.swingClearance), T.ropeMinLen, T.ropeMaxLen);
    // a small tug along the street as the line catches
    if (this.vel.x * heading.x + this.vel.z * heading.z < 24) this.vel.addScaledVector(heading, 4);
    if (this.state === 'wall') this.wallHit = null;
    this.swingCount++;
    this.swingVar = speed > 30 && this.swingCount % 3 === 2 ? 2 : this.swingCount % 2;
    this.diveIn = this.diving;
    this.diving = 0;
    this.setState('swing');
    this.swingPhase = -1;
    this.trickT = -1;
    this.webs.attach(this.visAnchor, _d.set(best.nx, best.ny, best.nz), this.hand);
    this.emit('attach', { dist });
    return true;
  }

  // highest ground (or low roof) the arc will pass over
  _floorAhead(heading, top) {
    let f = -Infinity;
    for (const d of [0, 10, 22]) f = Math.max(f, this.groundBelow(this.pos.x + heading.x * d, Math.min(this.pos.y + 1, top), this.pos.z + heading.z * d));
    return f === -Infinity ? 0 : f;
  }

  _swing(dt, inp, cam) {
    const T = TUNE;
    if (inp.jumpPressed) return this._release('jump');
    if (!inp.swingHeld) return this._release('let');
    if (inp.zipPressed && this._tryZip(cam)) return;
    const moving = this.wish.lengthSq() > 0.04;

    // falling gains speed a little faster than climbing gives it back
    // (the extra runs out high above the street, or a held swing would climb for ever)
    const high = ease(this.pos.y, T.swingHighFrom, T.swingHighTo);
    this.vel.y -= (this.vel.y < 0 ? T.swingGravityDown : lerp(T.swingGravityUp, T.swingGravityDown + 3, high)) * dt;

    // steering bends the whole swing, pivot included, so turns hold their speed
    if (moving) {
      const before = Math.atan2(this.vel.x, this.vel.z);
      this._steer(this.wish, T.swingTurn, dt);
      const turn = Math.atan2(this.vel.x, this.vel.z) - before;
      if (Math.abs(turn) > 1e-5 && Math.abs(turn) < 1) {
        const ax = this.anchor.x - this.pos.x, az = this.anchor.z - this.pos.z, cs = Math.cos(turn), sn = Math.sin(turn);
        this.anchor.x = this.pos.x + ax * cs + az * sn;
        this.anchor.z = this.pos.z - ax * sn + az * cs;
        this.swingHeading.applyAxisAngle(UP, turn);
      }
      const fwd = this.wish.x * this.swingHeading.x + this.wish.z * this.swingHeading.z;
      if (fwd < -0.5) this.vel.multiplyScalar(1 - 0.5 * dt); // pulling back bleeds speed
    }
    this._avoid(dt);

    // reel in toward the target; keep the bottom of the arc off the street
    const floor = this._floorAhead(_e.copy(this.swingHeading), this.anchor.y);
    const maxLen = Math.max(T.ropeMinLen * 0.6, this.anchor.y - floor - T.swingClearance * 0.7);
    const want = Math.min(this.ropeTarget, maxLen);
    if (this.ropeLen > want) this.ropeLen = Math.max(want, this.ropeLen - Math.min((this.ropeLen - want) * 3, T.reelSpeed) * dt);

    const r = _a.subVectors(this.pos, this.anchor);
    const dir = r.divideScalar(r.length() || 1);
    // pump: speed along the arc near the bottom
    const vt = _c.copy(this.vel).addScaledVector(dir, -this.vel.dot(dir));
    const vtl = vt.length();
    if (vtl > 1) {
      const bottom = clamp(-dir.y, 0, 1);
      const boost = T.swingPump * bottom * bottom * (moving ? 1 : 0.6) * clamp((lerp(this.topSpeed, 26, high) - vtl) / 10, 0, 1);
      this.vel.addScaledVector(vt, (boost * dt) / vtl);
    }
    this._softCap(this.topSpeed, dt);
    // without sideways steering, bleed off sideways drift so street swings run true
    const sh = this.swingHeading;
    const latDir = _b.set(-sh.z, 0, sh.x);
    if (Math.abs(this.wish.dot(latDir)) < 0.3) {
      const lat = this.vel.dot(latDir);
      this.vel.addScaledVector(latDir, -lat * (1 - Math.exp(-2.5 * dt)));
    }

    // the line catches like stretchy silk: outward speed fades over a few frames
    // and most of it is turned along the arc instead of vanishing
    const out = this.vel.dot(dir);
    if (this.pos.distanceTo(this.anchor) >= this.ropeLen - 0.05 && out > 0) {
      const keep = out * Math.exp(-T.ropeCatch * dt);
      const tangent = _c.copy(this.vel).addScaledVector(dir, -out);
      let tl = tangent.length();
      if (tl < 3) { tangent.copy(sh).addScaledVector(dir, -sh.dot(dir)); tl = tangent.length() || 1; tangent.multiplyScalar(0.01 / tl); tl = 0.01; }
      const energy = Math.sqrt(tl * tl + T.catchKeep * (out * out - keep * keep));
      this.vel.copy(tangent).multiplyScalar(energy / tl).addScaledVector(dir, keep);
      this.ropeLen += keep * dt;
    }

    // integrate, then project onto the rope sphere
    const target = _d.copy(this.pos).addScaledVector(this.vel, dt);
    const off = target.sub(this.anchor);
    if (off.length() > this.ropeLen) off.setLength(this.ropeLen);
    const prevVy = this.vel.y;
    this._move(off.add(this.anchor).sub(this.pos));

    if (this.wallHit) {
      // head-on hits become a wall-run; glancing hits push off and keep their speed
      const into = -this.vel.dot(this.wallHit), sp = this.vel.length();
      if (into > 0.5 * sp) { this.webs.release(); this._enterWall(this.wallHit); return; }
      this._killInto(this.wallHit);
      this.vel.setLength(Math.max(this.vel.length(), sp * 0.96)).addScaledVector(this.wallHit, 3);
      this.anchor.addScaledVector(this.wallHit, 4 * dt);
    }
    if (this.grounded && this.vel.y <= 0) { this.webs.release(); this._land(Math.max(prevVy, -10)); return; }

    // -1 behind the pivot, 0 under it, +1 at the top of the far side
    const hs = Math.hypot(this.vel.x, this.vel.z) || 1;
    const ahead = ((this.pos.x - this.anchor.x) * this.vel.x + (this.pos.z - this.anchor.z) * this.vel.z) / hs;
    const ph = clamp(ahead / (this.ropeLen * 0.8), -1, 1);
    this.swingPhase += (ph - this.swingPhase) * (1 - Math.exp(-14 * dt));
    const overTop = this.vel.y > 0 && ahead > this.ropeLen * lerp(T.swingTop, 0.6, high) && this.stateTime > 0.35;
    const stalled = this.stateTime > 0.5 && this.vel.y > 0 && this.vel.length() < 7;
    if (overTop || stalled || this.stateTime > 5) return this._release('auto');
    this._faceVel(dt, 10);
  }

  // Feelers either side of the heading: drift away from a corner before hitting it.
  _avoid(dt) {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs < 8) return;
    const fx = this.vel.x / hs, fz = this.vel.z / hs, look = hs * 0.7;
    const feel = (s) => {
      const cs = Math.cos(0.2 * s), sn = Math.sin(0.2 * s);
      const h = this.physics.raycast(this.pos, _e.set(fx * cs - fz * sn, 0, fx * sn + fz * cs), look);
      return h ? 1 - h.dist / look : 0;
    };
    const r = feel(1), l = feel(-1); // +1 = right of travel
    const push = (l > 0 && r === 0 ? l : r > 0 && l === 0 ? -r : 0) * T_AVOID;
    if (!push) return;
    this.vel.x += -fz * push * dt; this.vel.z += fx * push * dt;
    this.anchor.x += -fz * push * 0.4 * dt; this.anchor.z += fx * push * 0.4 * dt;
  }

  // Letting go. Where on the arc it happens decides what you get:
  // low = flat and fast, middle = the sweet spot, high = height and hang time.
  _release(how) {
    const T = TUNE;
    const f = _a.set(this.vel.x, 0, this.vel.z);
    const hs = f.length();
    if (hs > 0.01) f.divideScalar(hs);
    const climb = Math.atan2(this.vel.y, hs) / DEG;
    let grade = '';
    if (this.vel.y > -3 && this.stateTime > 0.25) {
      if (how === 'auto') {
        this.vel.y += T.releaseUp * 0.5 * (1 - ease(this.pos.y, T.swingHighFrom, T.swingHighTo));
      } else if (climb >= T.sweetMin && climb <= T.sweetMax) {
        grade = 'perfect';
        this.vel.y += T.releaseUp;
        this.vel.addScaledVector(f, T.releaseFwd);
        this.flow = Math.min(1, this.flow + 0.22);
      } else if (climb < T.sweetMin) {
        grade = 'fast';
        this.vel.y += T.releaseUp * 0.3;
        this.vel.addScaledVector(f, T.releaseFwd * 0.9);
      } else {
        grade = 'high';
        this.vel.y += T.releaseUp * 1.1;
        this.vel.addScaledVector(f, T.releaseFwd * 0.2);
      }
      if (how === 'jump') this.vel.y += T.jumpRelease;
    }
    this._softCap(this.topSpeed + 8, 1);
    this.webs.release();
    this.setState('air');
    this.retry = T.swingRetryDelay;
    this.hand = -this.hand;
    const rs = this.vel.length();
    // momentum spills into a flip now and then; always after a strong jump-off
    if (rs > 20 && this.vel.y > 9 && (how === 'jump' ? Math.random() < 0.8 : Math.random() < 0.35)) this._trick([0, 2, 3, 1][Math.floor(Math.random() * 4)], false);
    this.emit('release', { speed: rs, jump: how === 'jump', grade });
  }

  // ---------------------------------------------------------------- walls
  _enterWall(n) {
    const T = TUNE;
    this.wallN.set(n.x, 0, n.z).normalize();
    const into = Math.max(0, -this.vel.dot(this.wallN));
    this._killInto(this.wallN);
    this.trickT = -1;
    this.diving = 0;
    const t = _a.crossVectors(UP, this.wallN).normalize();
    const along = this.vel.dot(t);
    // keep the momentum we arrived with: fast sideways runs along, head-on runs up
    this.wallMode = Math.abs(along) > 6 && Math.abs(along) > into * 0.8 ? 'side' : 'up';
    if (this.wallMode === 'side') {
      this.wallDir = Math.sign(along);
      this.wallSpeed = clamp(Math.hypot(along, into * 0.5), T.wallRunSpeed, 34);
      this.wallVy = clamp(this.vel.y * 0.5, 2.5, 9); // a small hop up as the feet plant
    } else {
      this.wallSpeed = clamp(Math.max(this.vel.y, 0) + into * 0.7, T.wallRunSpeed, 27);
    }
    this.setState('wall');
    this.hero.impact(Math.min(into, 14));
    this.emit('wallrun');
  }

  // Run along the wall: momentum carries, the path arcs gently, outside
  // corners are wrapped and inside corners turn onto the new wall.
  _wallSide(dt, inp, cam) {
    const T = TUNE;
    const n = this.wallN;
    const t = _a.crossVectors(UP, n).normalize();
    const run = _b.copy(t).multiplyScalar(this.wallDir);
    const hit = this.physics.raycast(this.pos, _d.copy(n).negate(), this.stateTime < 0.2 ? 1.8 : 1.3);
    if (!hit || Math.abs(hit.ny) > 0.45) {
      // outside corner? look back around the edge for the next face
      const origin = _c.copy(this.pos).addScaledVector(n, -1.4).addScaledVector(run, 0.4);
      const wrap = this.physics.raycast(origin, _d.copy(run).negate(), 2.6);
      if (wrap && Math.abs(wrap.ny) < 0.45 && wrap.nx * run.x + wrap.nz * run.z > 0.7 && this.pos.y > 3 && this.wish.dot(n) < 0.5) {
        const oldN = _c.copy(n);
        this.wallN.set(wrap.nx, 0, wrap.nz).normalize();
        const t2 = _d.crossVectors(UP, this.wallN).normalize();
        this.wallDir = Math.sign(-oldN.dot(t2)) || 1;
        this._move(oldN.multiplyScalar(-1.3).addScaledVector(run, 0.5));
        this.stateTime = 0.05;
        this.emit('wallrun');
        return;
      }
      this.vel.copy(run).multiplyScalar(this.wallSpeed).addScaledVector(UP, this.wallVy);
      if (this.wallVy > 1) { this.vel.addScaledVector(n, -T.vaultFwd * 0.6).addScaledVector(UP, T.vaultUp * 0.6); this.vaultT = 0.35; this.emit('vault'); }
      this.setState('air');
      return;
    }
    n.set(hit.nx, 0, hit.nz).normalize();

    const jumpOff = () => {
      this.vel.copy(run).multiplyScalar(this.wallSpeed * 1.05).addScaledVector(n, T.wallJumpOut).addScaledVector(UP, T.wallJumpUp);
      this.facing.copy(this.vel).setY(0).normalize();
      this.setState('air');
      this.emit('walljump');
    };
    if (inp.jumpPressed) return jumpOff();
    if (inp.swingPressed) { jumpOff(); this._tryAttach(cam); return; }
    if (inp.zipPressed && this._tryZip(cam)) return;

    const along = this.wish.dot(run);
    const into = this.wish.dot(_c.copy(n).negate());
    // steering into the wall turns the run upward
    if (into > 0.75 && along < 0.25 && this.stateTime > 0.25) {
      this.wallMode = 'up';
      this.wallSpeed = Math.max(this.wallSpeed * 0.8, T.wallRunSpeed);
      this.vel.set(0, this.wallSpeed, 0);
      return;
    }
    // pulling away / back drops off
    if (this.wish.lengthSq() > 0.04 && along < -0.5) {
      this.vel.copy(run).multiplyScalar(this.wallSpeed * 0.4).addScaledVector(n, 5).addScaledVector(UP, 2);
      this.setState('air');
      return;
    }
    const sp = inp.swingHeld || inp.sprintHeld ? T.wallSprintSpeed + 4 : T.wallRunSpeed + 2;
    const keep = this.wish.lengthSq() > 0.04 || inp.swingHeld || inp.sprintHeld;
    this.wallSpeed += ((keep ? sp : 4) - this.wallSpeed) * (1 - Math.exp(-(keep ? 0.9 : 2.5) * dt));
    // gentle arc: light gravity early, real gravity once the run gets long
    const gK = this.stateTime < 1.8 ? 0.2 : 0.2 + (this.stateTime - 1.8) * 0.9;
    this.wallVy = Math.max(this.wallVy - T.gravity * Math.min(1, gK) * dt, -14);
    this.vel.copy(run).multiplyScalar(this.wallSpeed).addScaledVector(UP, this.wallVy);
    const prevN = _c.copy(n);
    this._move(_d.copy(this.vel).multiplyScalar(dt).addScaledVector(n, -0.05));
    // inside corner: a new wall straight ahead -> turn onto it
    const wh = this.wallHit;
    if (wh && wh.x * run.x + wh.z * run.z < -0.6 && wh.dot(prevN) < 0.5) {
      this.wallN.set(wh.x, 0, wh.z).normalize();
      const t2 = _a.crossVectors(UP, this.wallN).normalize();
      this.wallDir = Math.sign(prevN.dot(t2)) || 1;
      this.emit('wallrun');
    }
    if (this.stateTime > 3.2 && this.wallVy < -10) { this.vel.addScaledVector(n, 3); this.setState('air'); return; }
    if (this.grounded && this.wallVy <= 0.5 && this.stateTime > 0.15) { this.setState('ground'); this.emit('land', { impact: 0 }); }
  }

  _wall(dt, inp, cam) {
    if (this.wallMode === 'side') return this._wallSide(dt, inp, cam);
    const T = TUNE;
    const n = this.wallN;
    const t = _a.crossVectors(UP, n).normalize();
    // still touching a wall?
    const hit = this.physics.raycast(this.pos, _d.copy(n).negate(), 1.0);
    if (!hit) {
      if (this.vel.y > 1) {
        // over the top edge: the climb turns into a leap across the roof
        const up = clamp(this.vel.y * 0.55, T.vaultUp * 0.7, T.vaultUp * 1.3);
        this.vel.copy(n).multiplyScalar(-Math.max(T.vaultFwd, this.vel.y * 0.5)).addScaledVector(UP, up);
        this.vaultT = 0.35;
        this.setState('air');
        this.emit('vault');
      } else this.setState('air');
      return;
    }
    if (Math.abs(hit.ny) < 0.45) this.wallN.set(hit.nx, 0, hit.nz).normalize();

    const jumpOff = () => {
      const along = this.vel.dot(t);
      this.vel.copy(n).multiplyScalar(T.wallJumpOut).addScaledVector(UP, T.wallJumpUp).addScaledVector(t, along * 0.6);
      this.facing.copy(n);
      this.setState('air');
      this.emit('walljump');
      if (Math.random() < 0.6) this._trick(2, false); // backflip off the wall
    };
    if (inp.jumpPressed) return jumpOff();
    if (inp.swingPressed) { jumpOff(); this._tryAttach(cam); return; }
    if (inp.zipPressed && this._tryZip(cam)) return;

    const into = this.wish.dot(_b.copy(n).negate());
    const side = this.wish.dot(t);
    const held = inp.swingHeld || inp.sprintHeld;
    const sp = held ? T.wallSprintSpeed : T.wallRunSpeed;
    const target = _c.set(0, 0, 0);
    if ((this.wish.lengthSq() > 0.04 && into > -0.3) || (held && this.wish.lengthSq() <= 0.04)) {
      // arriving speed carries up the wall and settles into the running pace
      this.wallSpeed += (sp - this.wallSpeed) * (1 - Math.exp(-1.1 * dt));
      const up = this.wish.lengthSq() > 0.04 ? Math.max(into, 0) : 1;
      target.addScaledVector(UP, up * this.wallSpeed).addScaledVector(t, side * sp);
    } else if (this.wish.lengthSq() > 0.04) {
      this.vel.copy(n).multiplyScalar(5).addScaledVector(UP, 2);
      this.setState('air');
      return;
    } else {
      this.wallSpeed = sp;
      target.y = -0.6; // cling, slowly sliding
    }
    this.vel.lerp(target, 1 - Math.exp(-(this.stateTime < 0.3 ? 14 : 7) * dt));
    this._killInto(n);
    this._move(_d.copy(this.vel).multiplyScalar(dt).addScaledVector(n, -0.05));
    if (this.grounded && this.vel.y <= 0.5 && this.stateTime > 0.15) { this.setState('ground'); this.emit('land', { impact: 0 }); }
  }

  // ---------------------------------------------------------------- zip to a point, perch, launch
  // Aim assist: look around the crosshair and prefer roof edges near it.
  _findPerch(cam) {
    const T = TUNE;
    if (this.state === 'zip') return this.perch;
    const eye = cam.camera.position, aim = cam.aimDir;
    const camDist = eye.distanceTo(this.pos);
    const right = cam.rightH, up = _a.crossVectors(right, aim).normalize();
    let best = null, bestScore = -Infinity;
    for (const [x, y] of [[0, 0], [0, 0.07], [0, -0.07], [0.08, 0], [-0.08, 0], [0.08, 0.08], [-0.08, 0.08], [0, 0.15], [0.17, 0.05], [-0.17, 0.05]]) {
      const dir = _b.copy(aim).addScaledVector(right, x).addScaledVector(up, y).normalize();
      const hit = this.physics.raycast(eye, dir, T.zipRange + camDist);
      if (!hit || hit.dist < camDist + 5 || Math.abs(hit.x) > this.bound || Math.abs(hit.z) > this.bound) continue;
      const spot = { kind: 'wall', x: hit.x, y: hit.y, z: hit.z, nx: hit.nx, ny: hit.ny, nz: hit.nz };
      if (hit.ny > 0.7) { if (hit.y < 2) continue; spot.kind = 'roof'; }
      else {
        const top = this.physics.raycast(_c.set(hit.x - hit.nx * 0.5, hit.y + 12, hit.z - hit.nz * 0.5), DOWN, 14);
        if (top && top.ny > 0.7 && top.dist > 0.3) { spot.kind = 'edge'; spot.y = top.y; }
      }
      _c.set(spot.x, spot.y, spot.z).sub(eye).normalize();
      const score = _c.dot(aim) * 60 + (spot.kind === 'edge' ? 1.1 : spot.kind === 'roof' ? 0.3 : 0);
      if (score > bestScore) { bestScore = score; best = spot; }
    }
    return best;
  }

  _tryZip(cam) {
    const p = this._findPerch(cam);
    this.perch = p;
    if (!p) { this.emit('miss'); return false; }
    this.zipKind = p.kind;
    this.zipN.set(p.nx, p.ny, p.nz);
    this.zipHit = new THREE.Vector3(p.x, p.y, p.z);
    this.zipTarget.copy(this.zipHit);
    if (p.kind === 'edge') {
      this.perchN.set(p.nx, 0, p.nz).normalize();
      this.perchPos.copy(this.zipHit).addScaledVector(this.perchN, -0.28).setY(p.y + STAND);
      this.zipTarget.addScaledVector(this.zipN, 0.7).setY(p.y + 1.1);
    } else if (p.kind === 'roof') this.zipTarget.y += 1.0;
    else this.zipTarget.addScaledVector(this.zipN, 0.5);
    this.launchAt = -1;
    this.zipFrom = this.pos.distanceTo(this.zipTarget);
    this.trickT = -1;
    this.diving = 0;
    if (this.state === 'swing') this.webs.release();
    this.setState('zip');
    this.webs.attach(this.zipHit, this.zipN, 1);
    this.webs.attach(this.zipHit, this.zipN, -1);
    this.emit('zip');
    return true;
  }

  _zip(dt, inp) {
    const T = TUNE;
    if (inp.jumpPressed) this.launchAt = this.stateTime;
    const d = _a.subVectors(this.zipTarget, this.pos);
    const dist = d.length();
    if (dist < 1.4 || this.stateTime > 3) return this._zipArrive();
    d.divideScalar(dist);
    if (this.stateTime < 0.1) { // the lines are still flying out
      this.vel.multiplyScalar(1 - 5 * dt); this.vel.y -= 6 * dt;
      this._move(_b.copy(this.vel).multiplyScalar(dt));
      this._zipV = Math.max(14, this.vel.dot(d));
    } else {
      this._zipV = Math.min(T.zipSpeed, this._zipV + T.zipAccel * dt);
      this.vel.copy(d).multiplyScalar(this._zipV);
      this._move(_b.copy(d).multiplyScalar(Math.min(dist, this._zipV * dt)));
    }
    this._faceVel(dt, 12);
    if (this.wallHit && this.stateTime > 0.15) {
      if (dist < 5) this._zipArrive();
      else if (-this.wallHit.dot(d) > 0.4) { this.webs.release(); this._enterWall(this.wallHit); } // something was in the way
    }
  }

  _zipArrive() {
    this.webs.release();
    const since = this.launchAt < 0 ? 99 : this.stateTime - this.launchAt;
    if (this.zipKind === 'wall') {
      this._move(_b.subVectors(this.zipTarget, this.pos)); // close the last bit so the feet reach the wall
      this.vel.set(0, 0, 0);
      this._enterWall(this.zipN);
      return;
    }
    if (since < 90) return this._launch(since < TUNE.launchWindow);
    if (this.zipKind === 'roof') { this.vel.multiplyScalar(0.25).setY(-2); this.setState('air'); return; }
    this.vel.set(0, 0, 0);
    this.facing.copy(this.perchN);
    this.setState('perch');
    this.hero.impact(10);
    this.emit('perch');
  }

  _perched(dt, inp, cam) {
    const T = TUNE;
    const k = 1 - Math.exp(-18 * dt);
    this.pos.lerp(this.perchPos, k);
    this.collider.setTranslation(this.pos);
    this.vel.set(0, 0, 0);
    if (inp.jumpPressed) return this._launch(this.stateTime < T.launchWindow);
    if (inp.swingPressed) { this._launch(false, 0.6); this._tryAttach(cam); return; }
    if (inp.zipPressed && this._tryZip(cam)) return;
    if (this.stateTime > 0.25 && this.wish.lengthSq() > 0.1) {
      const out = this.wish.dot(this.perchN);
      if (out > 0.3 || inp.diveHeld) { this.vel.copy(this.perchN).multiplyScalar(6).setY(4); this.setState('air'); }
      else { this.pos.addScaledVector(this.perchN, -0.35); this.collider.setTranslation(this.pos); this.facing.copy(this.wish).normalize(); this.setState('ground'); }
    }
  }

  // Fling off the point. Pressing jump right as you arrive gives the most.
  _launch(perfect, k = 1) {
    const T = TUNE;
    const f = _b.copy(this.wish.lengthSq() > 0.04 ? this.wish : this.state === 'zip' ? _a.copy(this.vel).setY(0) : this.perchN);
    if (f.lengthSq() < 0.01) f.copy(this.facing);
    f.normalize();
    const m = k * (perfect ? T.launchPerfect : 1);
    this.vel.copy(f).multiplyScalar(T.zipLaunchFwd * m).addScaledVector(UP, T.zipLaunchUp * (perfect ? 1.12 : 1) * k);
    this.facing.copy(f);
    this.pos.y += 0.15;
    this.collider.setTranslation(this.pos);
    if (perfect) this.flow = Math.min(1, this.flow + 0.2);
    this.setState('air');
    if (perfect && k === 1) this._trick(Math.random() < 0.5 ? 0 : 1, false);
    this.emit('launch', { perfect });
  }

  // ---------------------------------------------------------------- web shots
  // Throw out an arm toward `target`; the free one while a line is held.
  fireArm(target) {
    const side = this.state === 'swing' ? -this.hand : (this._shotSide = -(this._shotSide || 1));
    this.shot = { side, target, t: 0 };
    if (this.state === 'ground' && this.speed < 2) this.facing.set(target.x - this.pos.x, 0, target.z - this.pos.z).normalize();
    return side;
  }

  // ---------------------------------------------------------------- visuals
  updateVisual(dt, camPos) {
    const hero = this.hero;
    const p = this._p || (this._p = {});
    Object.assign(p, {
      name: 'idle', speed: 0, vy: this.vel.y, t: 0, hand: this.hand, variant: this.trickVariant,
      slope: 0, planeD: STAND, wallSide: 0, fall: 0, dive: 0, reach: 0, charge: 0, dist: undefined,
      ikL: null, ikR: null, handPos: null, shoot: this.shot, swingVar: this.swingVar, leapVar: this.leapVar,
    });
    const up = _a.copy(UP);
    const fwd = _b.copy(this.facing);
    let rate = 12;
    const root = hero.root.position.copy(this.pos);
    if (this.state !== 'ground') { this._prevYaw = undefined; this._bank = 0; this._prevHs = undefined; }
    if (this.state !== 'air') this._tilt += (0 - this._tilt) * (1 - Math.exp(-10 * dt));
    switch (this.state) {
      case 'ground': {
        const hs = Math.hypot(this.vel.x, this.vel.z);
        p.charge = this.charging ? 0.35 + 0.65 * this.charge : 0;
        if (this.heroLandT >= 0) { p.name = 'heroland'; p.t = this.heroLandT; rate = 20; }
        else if (this.slideT >= 0) { p.name = 'slide'; p.t = this.slideT; p.speed = hs; rate = 16; }
        else if (this.slideOutT >= 0) { p.name = 'slide-out'; p.t = this.slideOutT; p.speed = hs; }
        else if (this.rollT >= 0) { p.name = 'roll'; p.t = this.rollT / TUNE.rollTime; p.speed = hs; }
        else if (this.skidding) { p.name = 'skid'; p.slope = -0.35; p.speed = hs; }
        else if (hs > 0.6) {
          p.name = 'run'; p.speed = hs;
          // bank into turns, lean into acceleration and back against braking
          const yaw = Math.atan2(this.facing.x, this.facing.z);
          let dy = yaw - (this._prevYaw ?? yaw);
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          const bank = clamp((dy / Math.max(dt, 1e-3)) * hs * 0.026, -0.5, 0.5);
          this._bank = (this._bank || 0) + (bank - (this._bank || 0)) * (1 - Math.exp(-8 * dt));
          const acc = clamp((hs - (this._prevHs ?? hs)) / Math.max(dt, 1e-3), -40, 40);
          this._acc = (this._acc || 0) + (acc - (this._acc || 0)) * (1 - Math.exp(-7 * dt));
          p.slope = 0.05 + 0.07 * Math.min(1, hs / 16) + clamp(this._acc * 0.008, -0.2, 0.25);
          const left = _c.crossVectors(UP, this.facing).normalize();
          up.addScaledVector(left, this._bank);
          p.planeD = STAND;
        }
        if (p.slope) up.addScaledVector(this.facing, Math.tan(p.slope)).normalize();
        this._prevYaw = Math.atan2(this.facing.x, this.facing.z);
        this._prevHs = hs;
        break;
      }
      case 'air': {
        const sp = this.vel.length();
        p.speed = sp;
        const hv = _c.set(this.vel.x, 0, this.vel.z);
        const hl = hv.length();
        if (hl > 0.8) hv.divideScalar(hl); else hv.copy(this.facing);
        // pitch of the body away from upright: a light lean while rising, flat on
        // the wind in a long fall, all the way over along the velocity in a dive
        const down = Math.atan2(-this.vel.y, Math.max(hl, 0.5));
        p.fall = ease(-this.vel.y, 9, 30);
        p.dive = this.diving;
        p.reach = this.vel.y < 6 && this.airTime > 0.25 && p.fall < 0.4 ? clamp(this.airTime - 0.25, 0, 1) : 0;
        let tilt = lerp(this.vel.y > 0 ? -0.12 : 0.2, 1.25, p.fall);
        tilt = lerp(tilt, Math.min(2.85, Math.PI / 2 + down), this.diving);
        if (this.trickT >= 0) { p.name = 'trick'; p.t = this.trickT / TRICKS[this.trickVariant].time; tilt = 0; rate = 10; }
        else if (this.webZipT >= 0) { p.name = 'webzip'; p.t = this.webZipT; tilt = 0.95; p.ikL = this.webZipT < 0.3 ? this.zipL : null; p.ikR = this.webZipT < 0.3 ? this.zipR : null; }
        else { p.name = 'air'; p.t = this.stateTime; }
        this._tilt += (tilt - this._tilt) * (1 - Math.exp(-(p.name === 'webzip' ? 12 : 5.5) * dt));
        const c = Math.cos(this._tilt), s = Math.sin(this._tilt);
        up.copy(UP).multiplyScalar(c).addScaledVector(hv, s);
        fwd.copy(hv).multiplyScalar(c).addScaledVector(UP, -s);
        rate = 14;
        break;
      }
      case 'swing': {
        p.name = 'swing';
        p.speed = this.vel.length();
        // hang from the line we can see, not from the hidden pivot
        up.copy(this.visAnchor).sub(this.pos).normalize().multiplyScalar(0.55);
        up.addScaledVector(_c.subVectors(this.anchor, this.pos).normalize(), 0.45);
        // the pull of the swing leans the body into turns
        if (this.vel.lengthSq() > 1) fwd.copy(this.vel);
        p.swingPhase = this.swingPhase;
        if (this.hand > 0) p.ikL = this.visAnchor; else p.ikR = this.visAnchor;
        p.handPos = this._hand;
        rate = lerp(6, 11, ease(this.stateTime, 0, 0.35));
        break;
      }
      case 'wall': {
        p.speed = this.vel.length();
        let off = 0.05;
        if (this.wallMode === 'side' && p.speed > 1) {
          // feet on the wall, body standing out from it and tipped up a little
          p.name = 'wall-run';
          const h = _c.copy(this.vel).setY(0).normalize();
          const left = _d.crossVectors(UP, h);
          p.wallSide = this.wallN.dot(left) < 0 ? 1 : -1;
          const tip = 0.5 + clamp(this.wallVy * 0.02, -0.15, 0.15);
          up.copy(this.wallN).multiplyScalar(Math.cos(tip)).addScaledVector(UP, Math.sin(tip));
          fwd.copy(this.vel);
          p.planeD = STAND; off = STAND * Math.cos(tip) - 0.42;
        } else if (p.speed > 2.5) {
          p.name = 'wall-run';
          const dir = _c.copy(this.vel).normalize();
          p.slope = 0.42 * Math.max(0, dir.y);
          up.copy(this.wallN).multiplyScalar(Math.cos(p.slope)).addScaledVector(dir, Math.sin(p.slope));
          fwd.copy(this.vel);
          off = STAND - 0.42;
        } else {
          p.name = 'wall-cling';
          fwd.copy(this.wallN).negate();
        }
        this._off = (this._off || 0) + (off - (this._off || 0)) * (1 - Math.exp(-14 * dt));
        root.addScaledVector(this.wallN, this._off);
        rate = 13;
        break;
      }
      case 'zip': {
        p.name = 'zip';
        p.t = this.stateTime;
        p.dist = this.pos.distanceTo(this.zipTarget);
        p.ikL = p.ikR = this.zipHit;
        const d = _c.subVectors(this.zipTarget, this.pos).normalize();
        const h = _d.copy(d).setY(0);
        if (h.lengthSq() < 0.01) h.copy(this.facing);
        h.normalize();
        // body strung out along the line, coming upright to land
        const el = Math.atan2(d.y, Math.hypot(d.x, d.z));
        const a = lerp(0, (Math.PI / 2 - el) * 0.85, ease(p.dist, 3, 14) * ease(this.stateTime, 0.05, 0.25));
        up.copy(UP).multiplyScalar(Math.cos(a)).addScaledVector(h, Math.sin(a));
        fwd.copy(h).multiplyScalar(Math.cos(a)).addScaledVector(UP, -Math.sin(a));
        rate = 14;
        break;
      }
      case 'perch':
        p.name = 'perch';
        fwd.copy(this.perchN);
        rate = 14;
        break;
    }
    if (this.state !== 'wall') this._off = 0.1;
    hero.orient(up, fwd, rate, dt);
    hero.animate(dt, p);
    if (p.step) this.emit('step');
    hero.updateScarf(dt);
    hero.handWorld(this.hand, this._hand);
    this.webs.update(dt, hero, camPos);
    this.heightAboveGround();
    hero.setShadow(this._groundY, this.pos.y);
  }
}

const T_AVOID = 26;
