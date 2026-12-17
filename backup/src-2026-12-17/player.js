import * as THREE from 'three';
import { TUNE, CITY } from './config.js';

// Hero movement. Velocity is integrated by hand per state; Rapier's
// character controller resolves collisions against the city.
//
// States: ground | air | swing | wall | zip

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const DEG = Math.PI / 180;

export class Player {
  constructor(physics, hero, rope) {
    this.physics = physics;
    this.hero = hero;
    this.rope = rope;
    const { collider, controller } = physics.createHero(0.38, 0.47);
    this.collider = collider;
    this.cc = controller;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.wish = new THREE.Vector3();
    this.facing = new THREE.Vector3(0, 0, 1);
    this.state = 'air';
    this.stateTime = 0;
    this.anchor = new THREE.Vector3();
    this.ropeLen = 0;
    this.ropeTarget = 0;
    this.hand = 1;
    this.flipT = -1;
    this.flipVar = 0;
    this.swingHeading = new THREE.Vector3(0, 0, -1);
    this.retry = 0;
    this.coyote = 0;
    this.wallN = new THREE.Vector3();
    this.wallHit = null;
    this.grounded = false;
    this.zipTarget = new THREE.Vector3();
    this.zipN = new THREE.Vector3();
    this.zipLaunch = false;
    this.trickT = -1;
    this.trickVariant = 0;
    this.rollT = -1;
    this.heroLandT = -1;
    this.listeners = [];
    this._hand = new THREE.Vector3();
    this._groundY = 0;
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn(type, data, this); }

  teleport(p) {
    this.pos.copy(p);
    this.vel.set(0, 0, 0);
    this.collider.setTranslation(p);
    this.setState('air');
    this.rope.off();
    this.hero.resetScarf();
  }

  setState(s) {
    if (this.state === 'ground' && s !== 'ground') this.cc.disableSnapToGround();
    if (s === 'ground') this.cc.enableSnapToGround(0.4);
    this.state = s;
    this.stateTime = 0;
  }

  get speed() { return this.vel.length(); }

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

  heightAboveGround() {
    const hit = this.physics.raycast(this.pos, _d.set(0, -1, 0), 400);
    this._groundY = hit ? hit.y : 0;
    return hit ? hit.dist - 0.85 : 400;
  }

  step(dt, inp, cam) {
    this.stateTime += dt;
    this.retry -= dt;
    // camera-relative wish direction (horizontal, length <= 1)
    this.wish.set(0, 0, 0)
      .addScaledVector(cam.forwardH, inp.move.y)
      .addScaledVector(cam.rightH, inp.move.x);
    if (this.wish.lengthSq() > 1) this.wish.normalize();

    switch (this.state) {
      case 'ground': this._ground(dt, inp, cam); break;
      case 'air': this._air(dt, inp, cam); break;
      case 'swing': this._swing(dt, inp, cam); break;
      case 'wall': this._wall(dt, inp, cam); break;
      case 'zip': this._zip(dt, inp, cam); break;
    }
    if (this.pos.y < -30) this.emit('fell');
  }

  _ground(dt, inp, cam) {
    const T = TUNE;
    if (this.rollT >= 0 && (this.rollT += dt) > T.rollTime) this.rollT = -1;
    if (this.heroLandT >= 0 && (this.heroLandT += dt) > T.heroLandTime) this.heroLandT = -1;
    const sprint = inp.swingHeld || inp.sprintHeld;
    const target = _a.copy(this.wish).multiplyScalar(sprint ? T.sprintSpeed : T.runSpeed);
    if (this.heroLandT >= 0) target.set(0, 0, 0);
    const velH = _b.set(this.vel.x, 0, this.vel.z);
    const rolling = this.rollT >= 0 && velH.length() > target.length();
    if (!rolling) {
      const dv = target.sub(velH);
      const max = T.groundAccel * dt;
      if (dv.length() > max) dv.setLength(max);
      this.vel.x += dv.x; this.vel.z += dv.z;
    }
    this.vel.y = -4;

    if (inp.jumpPressed && this.heroLandT < 0) {
      this.vel.y = sprint ? T.sprintJumpSpeed : T.jumpSpeed;
      this.setState('air');
      this.emit('jump');
      this._move(_c.copy(this.vel).multiplyScalar(dt));
      return;
    }
    if (inp.zipPressed && this._tryZip(cam)) return;

    this._move(_c.copy(this.vel).multiplyScalar(dt));
    if (this.wallHit) {
      if (sprint && this.wish.dot(_d.copy(this.wallHit).negate()) > 0.6) { this._enterWall(this.wallHit); return; }
      this._killInto(this.wallHit);
    }
    if (!this.grounded) {
      this.coyote += dt;
      if (this.coyote > T.coyoteTime) { this.vel.y = 0; this.setState('air'); }
    } else this.coyote = 0;
    this._faceVel(dt, 14);
  }

  _air(dt, inp, cam) {
    const T = TUNE;
    this.vel.y = Math.max(this.vel.y - T.gravity * dt, -T.terminalVel);
    if (this.wish.lengthSq() > 0.01) {
      const along = this.vel.x * this.wish.x + this.vel.z * this.wish.z;
      if (along < 16) this.vel.addScaledVector(this.wish, T.airAccel * dt);
    }
    this.vel.multiplyScalar(1 - T.airDrag * dt);
    if (this.trickT >= 0 && (this.trickT += dt) > 0.65) this.trickT = -1;

    if (inp.trickPressed && this.trickT < 0 && this.heightAboveGround() > 4) {
      this.trickT = 0;
      this.trickVariant = (this.trickVariant + 1) % 2;
      this.emit('trick');
    }
    if (inp.zipPressed && this._tryZip(cam)) return;
    if (inp.swingPressed || (inp.swingHeld && this.retry <= 0 && this.vel.y < 9)) {
      if (this._tryAttach(cam)) return;
      if (inp.swingPressed) this.emit('miss');
      this.retry = 0.2;
    }

    const prevVy = this.vel.y;
    this._move(_c.copy(this.vel).multiplyScalar(dt));
    if (this.wallHit) {
      const into = -this.vel.dot(this.wallHit);
      const want = this.wish.dot(_d.copy(this.wallHit).negate());
      if ((want > 0.3 || into > 0.55 * this.vel.length()) && this.pos.y > 2.5) { this._enterWall(this.wallHit); return; }
      // brushing a wall at speed while pushing forward: plant the feet and run along it
      const n = this.wallHit;
      const tx = this.vel.x - n.x * this.vel.dot(n), tz = this.vel.z - n.z * this.vel.dot(n);
      const tang = Math.hypot(tx, tz);
      if (tang > 8 && this.pos.y > 3 && this.wish.lengthSq() > 0.04 && (this.wish.x * tx + this.wish.z * tz) / tang > 0.5) {
        this._enterWall(n);
        return;
      }
      this._killInto(this.wallHit);
    }
    if (this.grounded && this.vel.y <= 0) { this._land(prevVy); return; }
    this._faceVel(dt, 8);
  }

  _land(prevVy) {
    const T = TUNE;
    const impact = -prevVy;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.trickT = -1;
    this.setState('ground');
    if (impact > T.heroLandThreshold && hs < 12) {
      this.heroLandT = 0;
      this.vel.set(0, 0, 0);
      this.emit('heroland', { impact });
    } else if (impact > T.rollSpeedThreshold || hs > 15) {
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
      this.facing.lerp(_d, 1 - Math.exp(-rate * dt)).normalize();
    }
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
    if (inZStreet && Math.abs(heading.z) > 0.55) heading.set(0, 0, Math.sign(heading.z));
    else if (inXStreet && Math.abs(heading.x) > 0.55) heading.set(Math.sign(heading.x), 0, 0);

    const speed = this.vel.length();
    const ideal = THREE.MathUtils.clamp(20 + speed * 0.45, 22, 44);
    const origin = _c.copy(this.pos).addScaledVector(UP, 0.6);
    let best = null;
    let bestScore = -Infinity;
    const dir = new THREE.Vector3();
    for (const yaw of [25, 45, 10, 62]) {
      for (const sign of [this.hand, -this.hand]) {
        const ang = yaw * sign * DEG;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const hx = heading.x * cs + heading.z * sn;
        const hz = -heading.x * sn + heading.z * cs;
        for (const pitch of [50, 62, 40, 72]) {
          const cp = Math.cos(pitch * DEG), sp = Math.sin(pitch * DEG);
          dir.set(hx * cp, sp, hz * cp);
          const hit = this.physics.raycast(origin, dir, T.anchorRange);
          if (!hit) continue;
          const dy = hit.y - this.pos.y;
          if (dy < 7) continue;
          const fwd = (hit.x - this.pos.x) * heading.x + (hit.z - this.pos.z) * heading.z;
          if (fwd < 3) continue;
          const score = -Math.abs(hit.dist - ideal) + fwd * 0.3 + (sign === this.hand ? 2 : 0) + Math.min(dy, 30) * 0.15;
          if (score > bestScore) { bestScore = score; best = hit; }
        }
      }
    }
    if (!best) return false;
    const visual = new THREE.Vector3(best.x + best.nx * 0.15, best.y + best.ny * 0.15, best.z + best.nz * 0.15);
    // Swing assist: the line is drawn to the real building point, but the
    // pendulum pivots closer to our line of travel so the arc carries us
    // down the street instead of slamming us sideways into the facade.
    const rx = visual.x - this.pos.x, rz = visual.z - this.pos.z;
    const along = rx * heading.x + rz * heading.z;
    const latX = rx - heading.x * along, latZ = rz - heading.z * along;
    this.anchor.set(visual.x - latX * 0.8, visual.y, visual.z - latZ * 0.8);
    // building on the right → right hand (side -1), on the left → left hand (side +1)
    const lateral = rx * -heading.z + rz * heading.x;
    this.hand = lateral > 0 ? -1 : 1;
    this.swingHeading.copy(heading);
    const dist = this.anchor.distanceTo(this.pos);
    this.ropeLen = dist;
    this.ropeTarget = Math.min(dist * 0.9, T.ropeMaxLen);
    this.vel.addScaledVector(heading, 3);
    if (this.state === 'wall') this.wallHit = null;
    this.setState('swing');
    this.trickT = -1;
    this.rope.attach(visual, _d.set(best.nx, best.ny, best.nz));
    this.emit('attach', { dist });
    return true;
  }

  _swing(dt, inp, cam) {
    const T = TUNE;
    if (!inp.swingHeld) return this._release(false);
    if (inp.jumpPressed) return this._release(true);
    if (inp.zipPressed && this._tryZip(cam)) return;

    this.vel.y -= T.gravity * dt;
    // reel in toward the target length; never let the arc scrape the street
    if (this.ropeLen > this.ropeTarget) this.ropeLen += (this.ropeTarget - this.ropeLen) * Math.min(1, 3 * dt);
    this.ropeLen = Math.max(T.ropeMinLen * 0.5, Math.min(this.ropeLen, this.anchor.y - 2.5));

    const r = _a.subVectors(this.pos, this.anchor);
    const dist = r.length();
    const dir = r.divideScalar(dist || 1);
    // steer within the swing plane
    const w = _b.copy(this.wish).addScaledVector(dir, -this.wish.dot(dir));
    this.vel.addScaledVector(w, T.swingInputAccel * dt);
    // pump: add speed along the arc near the bottom
    const vt = _c.copy(this.vel).addScaledVector(dir, -this.vel.dot(dir));
    const vtl = vt.length();
    if (vtl > 1) {
      const bottom = THREE.MathUtils.clamp(-dir.y, 0, 1);
      const boost = T.swingPump * bottom * bottom * (this.wish.lengthSq() > 0.01 ? 1 : 0.6);
      this.vel.addScaledVector(vt, (boost * dt) / vtl);
    }
    if (this.vel.length() > T.swingMaxSpeed) this.vel.setLength(T.swingMaxSpeed);
    // without sideways steering, bleed off sideways drift so street swings run true
    const sh = this.swingHeading;
    const latDir = _b.set(-sh.z, 0, sh.x);
    if (Math.abs(this.wish.dot(latDir)) < 0.3) {
      const lat = this.vel.dot(latDir);
      this.vel.addScaledVector(latDir, -lat * (1 - Math.exp(-2.5 * dt)));
    }

    // integrate, then project onto the rope sphere
    const target = _d.copy(this.pos).addScaledVector(this.vel, dt);
    const off = target.sub(this.anchor);
    if (off.length() > this.ropeLen) off.setLength(this.ropeLen);
    const delta = off.add(this.anchor).sub(this.pos);
    const prevVy = this.vel.y;
    this._move(delta);

    const r2 = _a.subVectors(this.pos, this.anchor);
    const d2 = r2.length();
    r2.divideScalar(d2 || 1);
    const vr = this.vel.dot(r2);
    if (d2 >= this.ropeLen - 0.05 && vr > 0) this.vel.addScaledVector(r2, -vr);

    if (this.wallHit) {
      // head-on hits become a wall-run; glancing hits just slide along
      if (-this.vel.dot(this.wallHit) > 0.55 * this.vel.length()) { this.rope.release(); this._enterWall(this.wallHit); return; }
      this._killInto(this.wallHit);
    }
    if (this.grounded && this.vel.y <= 0) { this.rope.release(); this._land(prevVy); return; }
    // let go at the top of the arc (holding swing re-attaches automatically)
    const overTop = this.vel.y > 0 && this.pos.y > this.anchor.y - this.ropeLen * 0.5 && this.stateTime > 0.35;
    if (overTop || this.stateTime > 4.5) return this._release(false);
    this._faceVel(dt, 10);
  }

  _release(jump) {
    const T = TUNE;
    const f = _a.set(this.vel.x, 0, this.vel.z);
    if (f.lengthSq() > 0.01) f.normalize();
    if (this.vel.y > -3) {
      this.vel.y += T.releaseBoostUp;
      this.vel.addScaledVector(f, T.releaseBoostFwd);
    }
    if (jump) this.vel.y += T.jumpReleaseBoost;
    this.rope.release();
    this.setState('air');
    this.retry = T.swingRetryDelay;
    this.hand = -this.hand;
    // stylish release: fast swings sometimes roll into a flip (visual only)
    const rs = this.vel.length();
    if (rs > 20 && Math.random() < (jump ? 0.85 : 0.4)) { this.flipT = 0; this.flipVar = Math.random() < 0.6 ? 0 : 1; }
    this.emit('release', { speed: rs, jump });
  }

  // ---------------------------------------------------------------- walls
  _enterWall(n) {
    this.wallN.set(n.x, 0, n.z).normalize();
    this._killInto(this.wallN);
    this.trickT = -1;
    // keep the momentum we arrived with: fast sideways → run along the wall
    const t = _a.crossVectors(UP, this.wallN).normalize();
    const along = this.vel.dot(t);
    this.wallMode = Math.abs(along) > 6 && Math.abs(along) > Math.abs(this.vel.y) * 0.7 ? 'side' : 'up';
    if (this.wallMode === 'side') {
      this.wallDir = Math.sign(along);
      this.wallSpeed = THREE.MathUtils.clamp(Math.abs(along), TUNE.wallRunSpeed, 34);
      this.wallVy = Math.max(this.vel.y * 0.5, 3.5); // small hop up as the feet plant
    }
    this.setState('wall');
    this.emit('wallrun');
  }

  // Run along the wall, Spider-style: momentum carries, the path arcs gently,
  // outside corners are wrapped and inside corners turn onto the new wall.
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
      if (wrap && Math.abs(wrap.ny) < 0.45 && wrap.nx * run.x + wrap.nz * run.z > 0.7 && this.pos.y > 3) {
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
      if (this.wallVy > 1) { this.vel.addScaledVector(n, -T.vaultFwd * 0.6).addScaledVector(UP, T.vaultUp * 0.6); this.emit('vault'); }
      this.setState('air');
      return;
    }
    n.set(hit.nx, 0, hit.nz).normalize();

    const jumpOff = () => {
      this.vel.copy(run).multiplyScalar(this.wallSpeed * 0.95).addScaledVector(n, T.wallJumpOut).addScaledVector(UP, T.wallJumpUp);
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
      this.vel.set(0, Math.max(this.wallSpeed * 0.7, T.wallRunSpeed), 0);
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
    // inside corner: a new wall straight ahead → turn onto it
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
        // over the top edge: vault onto the roof
        this.vel.copy(n).multiplyScalar(-T.vaultFwd).addScaledVector(UP, T.vaultUp);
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
    };
    if (inp.jumpPressed) return jumpOff();
    if (inp.swingPressed) { jumpOff(); this._tryAttach(cam); return; }
    if (inp.zipPressed && this._tryZip(cam)) return;

    const into = this.wish.dot(_b.copy(n).negate());
    const side = this.wish.dot(t);
    const sp = inp.swingHeld || inp.sprintHeld ? T.wallSprintSpeed : T.wallRunSpeed;
    const target = _c.set(0, 0, 0);
    if (this.wish.lengthSq() > 0.04 && into > -0.3) {
      target.addScaledVector(UP, Math.max(into, 0) * sp).addScaledVector(t, side * sp);
    } else if (this.wish.lengthSq() > 0.04) {
      this.vel.copy(n).multiplyScalar(5).addScaledVector(UP, 2);
      this.setState('air');
      return;
    } else {
      target.y = -1; // cling, slowly sliding
    }
    this.vel.lerp(target, 1 - Math.exp(-6 * dt));
    this._killInto(n);
    const delta = _d.copy(this.vel).multiplyScalar(dt).addScaledVector(n, -0.05);
    this._move(delta);
    if (this.grounded && this.vel.y <= 0.5 && this.stateTime > 0.15) { this.setState('ground'); this.emit('land', { impact: 0 }); }
  }

  // ---------------------------------------------------------------- zip
  _tryZip(cam) {
    const T = TUNE;
    const camDist = cam.camera.position.distanceTo(this.pos);
    const hit = this.physics.raycast(cam.camera.position, cam.aimDir, T.zipRange + camDist);
    if (!hit || hit.dist < camDist + 2) { this.emit('miss'); return false; }
    this.zipLaunch = false;
    this.zipN.set(hit.nx, hit.ny, hit.nz);
    this.zipTarget.set(hit.x, hit.y, hit.z);
    if (hit.ny > 0.7) {
      this.zipTarget.y += 0.9;
      this.zipLaunch = true;
    } else if (Math.abs(hit.ny) < 0.45) {
      // close to a roof edge? then launch over it
      const probe = _a.set(hit.x - hit.nx * 1.0, hit.y + 4, hit.z - hit.nz * 1.0);
      const top = this.physics.raycast(probe, _b.set(0, -1, 0), 6);
      if (top && top.ny > 0.7 && top.dist > 0.2) {
        this.zipTarget.set(hit.x + hit.nx * 0.6, top.y + 0.9, hit.z + hit.nz * 0.6);
        this.zipLaunch = true;
      } else {
        this.zipTarget.addScaledVector(this.zipN, 0.5);
      }
    }
    {
      const f = cam.forwardH, hx = hit.x - this.pos.x, hz = hit.z - this.pos.z;
      this.hand = hx * -f.z + hz * f.x > 0 ? -1 : 1;
    }
    this.setState('zip');
    this.rope.attach(_c.set(hit.x, hit.y, hit.z), this.zipN);
    this.emit('zip');
    return true;
  }

  _zip(dt) {
    const T = TUNE;
    const d = _a.subVectors(this.zipTarget, this.pos);
    const dist = d.length();
    if (dist < 1.6 || this.stateTime > 2.5) return this._zipArrive(d);
    d.divideScalar(dist);
    const ramp = Math.min(1, this.stateTime * 6 + 0.3);
    this.vel.copy(d).multiplyScalar(T.zipSpeed * ramp);
    const step = Math.min(dist, T.zipSpeed * ramp * dt);
    this._move(_b.copy(d).multiplyScalar(step));
    this._faceVel(dt, 12);
    if (this.wallHit && dist < 4) this._zipArrive(d);
  }

  _zipArrive(d) {
    const T = TUNE;
    this.rope.release();
    if (this.zipLaunch) {
      const f = _b.set(d.x, 0, d.z);
      if (f.lengthSq() < 0.01) f.copy(this.facing);
      f.normalize();
      this.vel.copy(f).multiplyScalar(T.zipLaunchFwd).addScaledVector(UP, T.zipLaunchUp);
      this.setState('air');
      this.emit('launch');
    } else if (Math.abs(this.zipN.y) < 0.45) {
      this.vel.set(0, 0, 0);
      this._enterWall(this.zipN);
    } else {
      this.setState('air');
    }
  }

  // ---------------------------------------------------------------- visuals
  updateVisual(dt, camPos) {
    const hero = this.hero;
    const p = { name: 'idle', speed: 0, vy: this.vel.y, t: 0, hand: this.hand, variant: this.trickVariant };
    const up = _a.copy(UP);
    const fwd = _b.copy(this.facing);
    let rate = 12;
    hero.root.position.copy(this.pos);
    if (this.state !== 'air') this.flipT = -1;
    if (this.state !== 'ground') { this._prevYaw = undefined; this._bank = 0; }
    switch (this.state) {
      case 'ground': {
        const hs = Math.hypot(this.vel.x, this.vel.z);
        if (this.heroLandT >= 0) p.name = 'heroland';
        else if (this.rollT >= 0) { p.name = 'roll'; p.t = this.rollT / TUNE.rollTime; }
        else if (hs > 0.6) {
          p.name = 'run'; p.speed = hs;
          // bank into turns like a sprinter on a bend, lean into acceleration
          const yaw = Math.atan2(this.facing.x, this.facing.z);
          let dy = yaw - (this._prevYaw ?? yaw);
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          const yawRate = dy / Math.max(dt, 1e-3);
          const bank = THREE.MathUtils.clamp(yawRate * hs * 0.03, -0.5, 0.5);
          this._bank = (this._bank || 0) + (bank - (this._bank || 0)) * (1 - Math.exp(-8 * dt));
          const left = _c.crossVectors(UP, this.facing).normalize();
          up.addScaledVector(left, this._bank).addScaledVector(this.facing, 0.05 * Math.min(1, hs / 14)).normalize();
        }
        this._prevYaw = Math.atan2(this.facing.x, this.facing.z);
        break;
      }
      case 'air': {
        if (this.flipT >= 0) this.flipT += dt;
        if (this.flipT > 0.6) this.flipT = -1;
        if (this.trickT >= 0) { p.name = 'trick'; p.t = this.trickT / 0.65; }
        else if (this.flipT >= 0) { p.name = 'trick'; p.t = this.flipT / 0.6; p.variant = this.flipVar; }
        else p.name = 'air';
        // the body follows the flight path: upright while rising, then tips
        // forward into a head-first dive as the fall speeds up
        const sp = this.vel.length();
        if (sp > 3 && p.name === 'air') {
          const fall = THREE.MathUtils.smoothstep(-this.vel.y, 4, 26);
          const hv = _c.set(this.vel.x, 0, this.vel.z);
          const hl = hv.length();
          if (hl > 0.5) hv.divideScalar(hl); else hv.copy(this.facing);
          const vd = _d.copy(this.vel).divideScalar(sp);
          // rising: lean back a touch against the arc; falling: head leads along the velocity
          up.copy(UP).addScaledVector(hv, -0.15 * (1 - fall) + 0.2 * fall).lerp(vd, 0.75 * fall).normalize();
          fwd.copy(hv).lerp(_d.set(0, -1, 0), fall * 0.85);
          p.fall = fall;
        }
        p.t = p.name === 'air' ? this.stateTime : p.t;
        rate = 5;
        break;
      }
      case 'swing': {
        p.name = 'swing';
        up.subVectors(this.anchor, this.pos).normalize();
        if (this.vel.lengthSq() > 1) fwd.copy(this.vel);
        // where are we on the arc? -1 behind the pivot, 0 under it, +1 past it
        const hl = Math.hypot(this.vel.x, this.vel.z) || 1;
        const ahead = ((this.pos.x - this.anchor.x) * this.vel.x + (this.pos.z - this.anchor.z) * this.vel.z) / hl;
        p.swingPhase = ahead / (this.ropeLen * 0.6);
        p.ikTarget = this.rope.anchor;
        p.handPos = this._hand;
        rate = 10;
        break;
      }
      case 'wall': {
        p.speed = this.vel.length();
        if (this.wallMode === 'side' && p.speed > 1) {
          // along the wall: feet on the wall, body tilted up from it, head into the arc
          p.name = 'wall-run';
          p.speed = this.wallSpeed;
          // which side is the wall on? (+1 = hero's left). Hero left = up x forward.
          const left = _c.crossVectors(UP, _d.copy(this.vel).setY(0).normalize());
          p.wallSide = this.wallN.dot(left) < 0 ? 1 : -1;
          up.copy(this.wallN).addScaledVector(UP, 0.55 + THREE.MathUtils.clamp(this.wallVy * 0.03, -0.25, 0.25)).normalize();
          fwd.copy(this.vel);
        } else if (p.speed > 1) {
          p.name = 'wall-run';
          // running up: body flat out from the wall; running sideways: lean back a little
          const side = Math.hypot(this.vel.x, this.vel.z) / p.speed;
          up.copy(this.wallN).addScaledVector(UP, side * 0.35).normalize();
          fwd.copy(this.vel);
        } else {
          p.name = 'wall-cling';
          fwd.copy(this.wallN).negate();
        }
        hero.root.position.addScaledVector(this.wallN, p.speed > 1 ? 0.45 : 0.05);
        rate = 14;
        break;
      }
      case 'zip':
        p.name = 'zip';
        p.ikTarget = this.zipTarget;
        fwd.subVectors(this.zipTarget, this.pos);
        rate = 16;
        break;
    }
    hero.orient(up, fwd, rate, dt);
    hero.animate(dt, p);
    if (p.step) this.emit('step');
    hero.updateScarf(dt);
    const handSide = this.hand;
    this.rope.update(dt, hero.handWorld(handSide, this._hand), camPos);
    this.heightAboveGround();
    hero.setShadow(this._groundY, this.pos.y);
  }
}
