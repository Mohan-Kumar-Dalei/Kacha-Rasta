import RAPIER from '@dimforge/rapier3d-compat';

// Thin wrapper over Rapier: static city colliders + raycasts + the hero's
// kinematic character controller. There are no dynamic bodies — the hero's
// motion (swing, wall-run, etc.) is integrated by hand in player.js.

export class Physics {
  static async create() {
    await RAPIER.init();
    return new Physics();
  }

  constructor() {
    this.R = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this._ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    this.heroCollider = null;
  }

  addBox(cx, cy, cz, hx, hy, hz) {
    const desc = this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz);
    return this.world.createCollider(desc);
  }

  createHero(radius, halfHeight) {
    const desc = this.R.ColliderDesc.capsule(halfHeight, radius).setTranslation(0, 50, 0);
    this.heroCollider = this.world.createCollider(desc);
    const cc = this.world.createCharacterController(0.04);
    cc.setUp({ x: 0, y: 1, z: 0 });
    cc.setSlideEnabled(true);
    cc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    cc.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    cc.enableAutostep(0.6, 0.3, false);
    this.cc = cc;
    return { collider: this.heroCollider, controller: cc };
  }

  // Refresh the broad phase after adding colliders (queries use it).
  refresh() {
    this.world.step();
  }

  /**
   * Cast a ray; returns {point, normal, dist} or null. dir must be normalized.
   */
  raycast(origin, dir, maxDist) {
    const r = this._ray;
    r.origin.x = origin.x; r.origin.y = origin.y; r.origin.z = origin.z;
    r.dir.x = dir.x; r.dir.y = dir.y; r.dir.z = dir.z;
    const hit = this.world.castRayAndGetNormal(r, maxDist, true, undefined, undefined, this.heroCollider);
    if (!hit) return null;
    const t = hit.timeOfImpact;
    return {
      x: origin.x + dir.x * t,
      y: origin.y + dir.y * t,
      z: origin.z + dir.z * t,
      nx: hit.normal.x, ny: hit.normal.y, nz: hit.normal.z,
      dist: t,
    };
  }
}
