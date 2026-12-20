import { GARAGES } from './city.js';

// Small things standing in the country. Pure data: the world generator keeps
// trees off them, solids.js gives them walls, buildings.js gives them a look.
// [type, x, z, yaw, variation]
export const PROPS = [
  ['garage', -97, 226, Math.PI / 2], ['dhaba', -24, 226, -Math.PI / 2], ['tower', -22, 250, 0], ['hut', -72, 274, Math.PI], ['container', -97, 250, 0.12, 0], ['container', -94, 259, 0.5, 1],
  ['pump', -44, 205, 0], ['tyres', -80, 203, 0], ['tyres', -40, 268, 1], ['tyres', -104, 212, 2], ['stone', -70, 196, 0.2], ['barrels', -86, 216, 0], ['barrels', -33, 214, 1], ['logs', -108, 240, 0.3],
  ['hut', -536, 300, 2.2], ['hut', -548, 322, 1.9], ['hut', -530, 338, 2.8], ['hay', -528, 318, 0], ['hay', -520, 306, 1], ['hut', 226, -70, -2.4], ['hut', 214, -88, -2.0], ['hay', 206, -72, 0],
  ['hut', 172, 520, 0.6], ['hut', 152, 516, 0.2], ['hay', 162, 528, 0], ['stone', 64, 232, 0], ['stone', -568, 168, 0], ['stone', -360, -272, 0], ['stone', 284, -214, 0],
  // a garage and a pump outside every city
  ['garage', GARAGES[1].x, GARAGES[1].z, 0], ['pump', GARAGES[1].x + 14, GARAGES[1].z + 6, 0], ['tyres', GARAGES[1].x - 10, GARAGES[1].z + 4, 0, 1],
  ['garage', GARAGES[2].x, GARAGES[2].z, 0], ['pump', GARAGES[2].x - 14, GARAGES[2].z + 6, 0], ['barrels', GARAGES[2].x - 10, GARAGES[2].z + 2, 0, 1],
  ['garage', GARAGES[3].x, GARAGES[3].z, Math.PI], ['pump', GARAGES[3].x - 14, GARAGES[3].z - 8, 0],
  // halts along the long roads
  ['hut', -903, -214, -1.4], ['hut', -900, -232, -1.9], ['logs', -908, -246, 0.6], ['hay', -896, -222, 0],
  ['hut', -428, -806, 2.9], ['dhaba', -398, -806, Math.PI], ['barrels', -410, -812, 0, 1], ['tower', -440, -800, 0.3],
  ['hut', 846, -526, 1.5], ['hut', 848, -508, 1.8], ['logs', 856, -536, 0.2], ['container', 846, -544, 0.4, 1],
  ['dhaba', 596, 528, 0], ['hut', 616, 526, 0.2], ['tyres', 584, 534, 0], ['hut', 396, 930, 0.2], ['hut', 416, 924, -0.1], ['hay', 428, 930, 0], ['hay', 434, 926, 0], ['hut', 440, 932, -0.5],
  ['hut', -540, 902, 0.2], ['hut', -522, 900, 0], ['container', -504, 902, 1.2, 0], ['barrels', -512, 906, 0],
];
