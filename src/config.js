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
    shoe: 0x1d3640,      // trainer uppers
    sole: 0xd8dde0,      // trainer soles
  },
};

export const TUNE = {
  // air: light on the way up, a moment of hang, then weight
  gravityUp: 23,
  gravityHang: 15,
  gravity: 29,
  gravityDive: 46,
  terminalVel: 46,
  diveTerminal: 72,
  airAccel: 16,
  airDrag: 0.015,

  // ground
  runSpeed: 9,
  sprintSpeed: 17,
  groundAccel: 30,
  runOut: 7,               // how fast extra landing speed fades while running
  skidDecel: 30,
  jumpSpeed: 11,
  sprintJumpSpeed: 13,
  chargeJumpSpeed: 27,
  chargeTime: 0.75,
  boostWindow: 0.2,        // jump this soon after a fast landing for a boost
  coyoteTime: 0.12,

  // swinging
  swingGravityDown: 33,
  swingGravityUp: 20,
  swingHighFrom: 50,       // between these heights the free climb of a swing runs out
  swingHighTo: 95,
  ropeMaxLen: 48,
  ropeMinLen: 9,
  reelSpeed: 16,
  ropeCatch: 15,           // higher = the line goes tight more abruptly
  catchKeep: 0.85,         // share of falling speed turned into swing speed
  swingClearance: 4.2,     // lowest point of the arc above the street
  swingTurn: 1.35,
  swingPump: 15,
  swingMaxSpeed: 37,
  flowSpeed: 11,           // extra top speed at full flow
  swingTop: 0.8,           // sine of the angle where a held swing lets go
  sweetMin: 24,            // climb angle (degrees) of a perfect release
  sweetMax: 46,
  releaseUp: 5,
  releaseFwd: 6,
  jumpRelease: 7,
  swingRetryDelay: 0.16,
  swingBuffer: 0.3,        // a missed press keeps trying this long while held
  autoSwingVy: 1,          // holding swing catches the next line after the top of the arc
  anchorRange: 75,

  // web zip: the quick burst in mid-air
  webZipCount: 2,
  webZipRange: 95,
  webZipSpeed: 29,
  webZipAdd: 7,

  // walls
  wallRunSpeed: 12,
  wallSprintSpeed: 16,
  wallJumpOut: 12,
  wallJumpUp: 12,
  vaultUp: 10,
  vaultFwd: 8,

  // zip to a point, perch, launch
  zipSpeed: 62,
  zipAccel: 170,
  zipRange: 90,
  zipLaunchUp: 16,
  zipLaunchFwd: 20,
  launchPerfect: 1.45,
  launchWindow: 0.22,

  // ground slide: C while running fast; jump out of it for a long low hop
  slideMinSpeed: 7.5,
  slideBoost: 2.5,
  slideDecel: 6.5,
  slideTurn: 1.4,
  slideTime: 1.15,         // longest slide
  slideMinTime: 0.35,      // shortest slide once started
  slideOutTime: 0.45,      // getting back up
  slideJumpUp: 10,
  slideJumpFwd: 5,

  // landing
  rollSpeedThreshold: 17,
  heroLandThreshold: 30,
  rollTime: 0.55,
  heroLandTime: 0.6,

  // web shots
  shotSpeed: 130,
  shotRange: 85,
  shotCooldown: 0.16,
  shotMax: 8,
  shotReload: 0.45,

  // camera
  camDist: 4.5,
  camDistFast: 4.7,
  fovBase: 60,
  fovFast: 77,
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
