import { LUX, JOBS, luxSpec } from './lux.js';
// Every vehicle. Metres, kilograms, newton-metres. Origin: on the ground,
// middle of the wheelbase; +z is forward, +x is the driver's left.
const ax = (z, track, r, w, o = {}) => ({ z, track, r, w, steer: 0, drive: 1, brake: 1, travel: 0.24, sag: 0.45, live: false, bar: 0.25, ...o });
export const SPECS = {
  hatch: {
    name: 'Pebble', kind: 'Hatchback', note: 'Light and quick, the easiest car on narrow tracks', mass: 1020, com: [0, 0.5, 0.06], size: [1.78, 1.53, 3.96],
    axles: [ax(1.245, 1.45, 0.318, 0.21, { steer: 1, share: 0.56, bar: 0.4 }), ax(-1.245, 1.45, 0.318, 0.21, { share: 0.44 })],
    hull: [[0.8, 0.26, 1.85, 0, 0.68, 0.1], [0.64, 0.26, 1.15, 0, 1.18, -0.3]],
    engine: { torque: 150, peak: 3900, idle: 850, red: 6400, cyl: 4, inertia: 0.16 }, gears: [3.7, 2.15, 1.42, 1.05, 0.82], final: 4.3, low: 1.5, fwd: 1, steerMax: 0.62, tyre: 0.96, mudK: 0.8, wade: 0.5, cda: 0.75, cam: [5.5, 1.95],
  },
  car: {
    name: 'Comet', kind: 'Rally Car', note: 'The fastest on dirt, happiest when sliding', mass: 1340, com: [0, 0.48, 0.05], size: [1.72, 1.46, 3.92],
    axles: [ax(1.237, 1.44, 0.328, 0.235, { steer: 1, share: 0.54, bar: 0.5, travel: 0.25 }), ax(-1.237, 1.44, 0.328, 0.235, { share: 0.46, bar: 0.35, travel: 0.25 })],
    hull: [[0.82, 0.26, 1.85, 0, 0.66, 0.07], [0.62, 0.24, 1.05, 0, 1.14, -0.4]],
    engine: { torque: 330, peak: 3800, idle: 900, red: 6800, cyl: 4, inertia: 0.18, turbo: 1 }, gears: [3.4, 2.1, 1.5, 1.15, 0.92, 0.76], final: 4.1, low: 1.4, steerMax: 0.6, tyre: 1.04, mudK: 0.86, wade: 0.5, cda: 0.72, cam: [5.6, 1.85],
  },
  suv: {
    name: 'Lionheart', kind: '4x4 SUV', note: 'A true off-roader with long suspension, low range and locking diffs', mass: 2650, com: [0, 0.8, 0.05], size: [2.0, 2.2, 4.93],
    axles: [ax(1.424, 1.7, 0.455, 0.3, { steer: 1, share: 0.52, travel: 0.36, live: true, bar: 0.1 }), ax(-1.424, 1.7, 0.455, 0.3, { share: 0.48, travel: 0.38, live: true, bar: 0.06 })],
    hull: [[0.9, 0.3, 2.35, 0, 0.98, -0.05], [0.72, 0.36, 1.3, 0, 1.6, -0.9]],
    engine: { torque: 430, peak: 2100, idle: 720, red: 4500, cyl: 4, inertia: 0.35, diesel: 1, turbo: 1 }, gears: [4.2, 2.4, 1.52, 1.12, 0.86], final: 4.0, low: 2.6, steerMax: 0.62, tyre: 1.08, mudK: 1.12, wade: 1.0, cda: 1.25, cam: [7.6, 2.8],
  },
  bike: {
    name: 'Scorpion', kind: 'Dirt Bike', note: 'Leans, jumps and slips through any gap', mass: 235, com: [0, 0.72, -0.02], size: [0.84, 1.28, 2.0], bike: true,
    axles: [ax(0.74, 0, 0.345, 0.1, { steer: 1, drive: 0, share: 0.48, travel: 0.3, brake: 1.2 }), ax(-0.74, 0, 0.34, 0.125, { share: 0.52, travel: 0.3, brake: 0.8 })],
    hull: [[0.16, 0.24, 0.55, 0, 0.72, 0], [0.2, 0.34, 0.22, 0, 1.25, -0.12]],
    engine: { torque: 42, peak: 6200, idle: 1500, red: 9600, cyl: 1, inertia: 0.02 }, gears: [2.5, 1.8, 1.4, 1.14, 0.96], final: 8.6, low: 1, steerMax: 0.5, tyre: 1.06, mudK: 1.0, wade: 0.6, cda: 0.55, cam: [4.0, 1.8],
  },
  truck: {
    name: 'Tusker', kind: '6x6 Truck', note: 'Slow, heavy and unstoppable in deep mud', mass: 8600, com: [0, 1.08, -0.2], size: [2.76, 3.27, 6.78],
    axles: [ax(2.052, 2.06, 0.55, 0.38, { steer: 1, share: 0.4, travel: 0.4, live: true, bar: 0.12 }), ax(-1.178, 2.02, 0.55, 0.42, { share: 0.3, travel: 0.4, live: true, bar: 0.12 }), ax(-2.448, 2.02, 0.55, 0.42, { share: 0.3, travel: 0.4, live: true, bar: 0.12 })],
    hull: [[0.95, 0.26, 3.2, 0, 1.15, -0.3], [1.1, 0.7, 0.75, 0, 1.9, 0.95], [1.28, 0.36, 1.95, 0, 1.6, -1.7]],
    engine: { torque: 1450, peak: 1400, idle: 560, red: 2700, cyl: 6, inertia: 2.2, diesel: 1, turbo: 1 }, gears: [7.6, 4.7, 3.0, 2.0, 1.38, 1.0], final: 5.6, low: 1.8, steerMax: 0.6, tyre: 1.06, mudK: 1.4, wade: 1.35, cda: 5.2, cam: [11.5, 4], air: 1,
  },
  bus: {
    name: 'Hill Express', kind: 'Bus', note: 'Long, heavy and loaded to the roof', mass: 8200, com: [0, 1.0, -0.15], size: [2.6, 3.05, 9.29],
    axles: [ax(2.113, 1.95, 0.54, 0.34, { steer: 1, share: 0.46, travel: 0.32, live: true, bar: 0.35 }), ax(-2.113, 1.84, 0.54, 0.46, { share: 0.54, travel: 0.32, live: true, bar: 0.35 })],
    hull: [[1.15, 0.36, 4.5, 0, 0.98, -0.42], [1.12, 0.7, 4.4, 0, 2.0, -0.42]],
    engine: { torque: 1150, peak: 1500, idle: 580, red: 2800, cyl: 6, inertia: 2, diesel: 1, turbo: 1 }, gears: [7.4, 4.5, 2.8, 1.85, 1.3, 1.0], final: 5.0, low: 1.6, steerMax: 0.66, tyre: 0.98, mudK: 0.92, wade: 1.0, cda: 5.6, cam: [13.5, 4.4], air: 1,
  },
};
// Models from BlendSwap. like: the vehicle above whose engine, sound and fittings they share
const more = (like, o) => ({ ...SPECS[like], like, ...o });
Object.assign(SPECS, {
  rancher: more('suv', { name: 'Rancher', kind: 'Pickup', note: 'An honest working pickup with a long bed', mass: 2350, com: [0, 0.72, 0.1], size: [1.96, 1.85, 5.78], axles: [ax(1.851, 1.63, 0.414, 0.28, { steer: 1, share: 0.55, travel: 0.3, bar: 0.2 }), ax(-1.734, 1.63, 0.414, 0.28, { share: 0.45, travel: 0.32, bar: 0.1 })], hull: [[0.9, 0.3, 2.75, 0, 0.85, 0], [0.75, 0.36, 0.95, 0, 1.45, 0.45]], tyre: 1.02, mudK: 1.0, wade: 0.8, cam: [8, 2.8] }),
  nomad: more('suv', { name: 'Nomad', kind: 'Overland 4x4', note: 'Roof rack, fog lamps and grip for the longest trails', mass: 2500, com: [0, 0.76, 0.05], size: [1.88, 2.0, 5.1], axles: [ax(1.564, 1.62, 0.445, 0.32, { steer: 1, share: 0.52, travel: 0.36, bar: 0.1 }), ax(-1.564, 1.62, 0.445, 0.32, { share: 0.48, travel: 0.38, bar: 0.06 })], hull: [[0.88, 0.3, 2.35, 0, 0.92, -0.05], [0.72, 0.36, 1.45, 0, 1.5, -0.7]], engine: { torque: 470, peak: 2300, idle: 720, red: 4800, cyl: 4, inertia: 0.33, diesel: 1, turbo: 1 }, mudK: 1.2 }),
  regent: more('suv', { name: 'Regent', kind: 'Luxury 4x4', note: 'Money on wheels, and still happy in the mud', mass: 2450, com: [0, 0.72, 0.05], size: [1.9, 1.89, 4.68], axles: [ax(1.403, 1.574, 0.381, 0.28, { steer: 1, share: 0.53, travel: 0.28, bar: 0.4 }), ax(-1.397, 1.574, 0.381, 0.28, { share: 0.47, travel: 0.28, bar: 0.3 })], hull: [[0.88, 0.3, 2.25, 0, 0.82, 0], [0.74, 0.36, 1.35, 0, 1.45, -0.55]], engine: { torque: 780, peak: 2600, idle: 650, red: 6400, cyl: 8, inertia: 0.3, turbo: 1 }, gears: [4.2, 2.6, 1.7, 1.25, 1, 0.8], final: 3.5, tyre: 1.1, wade: 0.8, cam: [7.2, 2.6] }),
  hyper: more('car', { name: 'Mirage', kind: 'Hypercar', note: 'Nothing is faster. Keep it on the tar', mass: 1650, com: [0, 0.4, -0.08], size: [2.0, 1.25, 4.64], axles: [ax(1.359, 1.72, 0.37, 0.28, { steer: 1, share: 0.46, travel: 0.14, bar: 0.8 }), ax(-1.359, 1.7, 0.37, 0.33, { share: 0.54, travel: 0.14, bar: 0.6 })], hull: [[0.92, 0.2, 2.2, 0, 0.55, 0], [0.62, 0.2, 0.95, 0, 0.95, -0.1]], engine: { torque: 1150, peak: 4200, idle: 900, red: 7200, cyl: 8, inertia: 0.16, turbo: 1 }, gears: [3.1, 2.1, 1.55, 1.2, 0.95, 0.75, 0.6], final: 3.2, tyre: 1.3, mudK: 0.6, wade: 0.35, cda: 0.62, cam: [6, 1.75] }),
  metro: more('bus', { name: 'City Liner', kind: 'City Bus', note: 'Twelve metres of patience', mass: 10800, com: [0, 1.0, -0.2], size: [2.56, 3.2, 12.6], axles: [ax(3.589, 2.14, 0.56, 0.34, { steer: 1, share: 0.42, travel: 0.28, bar: 0.4 }), ax(-3.58, 1.74, 0.56, 0.72, { share: 0.58, travel: 0.28, bar: 0.4 })], hull: [[1.2, 0.36, 6.1, 0, 0.95, -0.35], [1.15, 0.8, 6, 0, 2.1, -0.35]], cam: [16.5, 5] }),
  hauler: more('truck', { name: 'Long Haul', kind: 'Road Tractor', note: 'A motorway giant without its trailer', mass: 7800, com: [0, 1.0, 0.2], size: [2.56, 3.9, 6.2], axles: [ax(1.95, 2.11, 0.51, 0.33, { steer: 1, share: 0.6, travel: 0.3, bar: 0.3 }), ax(-1.95, 1.76, 0.51, 0.6, { share: 0.4, travel: 0.3, bar: 0.3 })], hull: [[1.0, 0.3, 2.9, 0, 0.85, 0], [1.25, 1.2, 1.2, 0, 2.2, 2.05]], mudK: 1.0, wade: 0.9, cam: [12, 4.6] }),
});
for (const id of LUX) SPECS[id] = more('car', luxSpec(id, ax));
SPECS.cycle = more('bike', { name: 'Cycle', kind: 'Cycle', size: [0.56, 1.1, 1.8], axles: [ax(0.54, 0, 0.34, 0.045, { steer: 1 }), ax(-0.5, 0, 0.34, 0.045)] }); // street life only
// How many finished jobs open each vehicle. Only the Lionheart is there from the start.
// how many jobs this player has finished, as far as the menu knows
export const jobsOf = (st) => (st.life ? st.life.all : st.acct && st.all) ? Infinity : st.life?.j ?? (st.acct ? st.jobs : 0) ?? 0;
export const NEED = { suv: 0, bike: 1, hatch: 2, rancher: 4, car: 6, nomad: 8, truck: 10, bus: 12, metro: 14, hauler: 16, regent: 20, hyper: 25, ...JOBS };
export const ORDER = [...new Set(['suv', 'brougham', 'bike', 'hatch', 'rancher', 'car', 'nomad', 'truck', 'bus', 'metro', 'hauler', 'regent', 'hyper', ...LUX])].sort((a, b) => NEED[a] - NEED[b]);
export const PAINTS = [0xc8371f, 0xe0a011, 0x1f5fa8, 0x2f6b3c, 0xe9e6dc, 0x23272b, 0x7c4a9c, 0xd9662b];
