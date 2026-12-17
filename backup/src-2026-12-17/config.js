// Hero identity + all the tuning numbers in one place.
// Change the name/colours here to re-skin the hero.

export const HERO = {
  name: 'TOOFAN',
  tagline: 'Storm-line runner of Neon Bay',
  colors: {
    suit: 0x2a6670,      // storm-teal base
    panel: 0x16303a,     // darker armour panels
    glow: 0xffa21f,      // amber energy lines
    visor: 0x4cf2ff,     // cyan visor
    scarf: 0xff7a1a,     // saffron scarf
    line: 0x9ff6ff,      // storm-line (grapple) colour
  },
};

export const TUNE = {
  gravity: 26,
  runSpeed: 9,
  sprintSpeed: 17,
  groundAccel: 70,
  jumpSpeed: 11,
  sprintJumpSpeed: 12.5,
  coyoteTime: 0.12,

  airAccel: 16,
  airDrag: 0.015,
  terminalVel: 60,

  // swinging
  ropeMaxLen: 48,
  ropeMinLen: 10,
  ropeReelRate: 0.08,      // fraction of length reeled in per second at attach
  swingInputAccel: 11,
  swingPump: 15,           // tangential boost near the bottom of the arc
  swingMaxSpeed: 52,
  releaseBoostUp: 3,
  releaseBoostFwd: 4,
  jumpReleaseBoost: 9,
  swingRetryDelay: 0.18,
  anchorRange: 75,

  // walls
  wallRunSpeed: 12,
  wallSprintSpeed: 16,
  wallJumpOut: 12,
  wallJumpUp: 11,
  vaultUp: 10,
  vaultFwd: 7,

  // zip (point launch)
  zipSpeed: 55,
  zipRange: 90,
  zipLaunchUp: 15,
  zipLaunchFwd: 14,

  // landing
  rollSpeedThreshold: 16,
  heroLandThreshold: 30,
  rollTime: 0.55,
  heroLandTime: 0.45,

  // camera
  camDist: 5.8,
  camDistFast: 7.0,
  fovBase: 62,
  fovFast: 86,
  camAutoDelay: 0.9,
};

export const CITY = {
  blocks: 12,          // blocks per side
  lot: 52,             // block size (m)
  street: 18,          // street width (m)
  chunkBlocks: 3,      // blocks per chunk side (for culling/LOD)
  seed: 1337,
};
CITY.pitch = CITY.lot + CITY.street;
CITY.half = (CITY.blocks * CITY.pitch) / 2;
