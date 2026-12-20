// The road cars (tools/lux). Every one has all-wheel drive, a low range and a locking diff like the rest.
import { D } from './luxdims.js';
// id: name, kind, note, jobs that open it, mass, torque, revs of the torque peak and the limit, cylinders, top gear, lamps [head x, y], [tail x, y], rear plate height
const L = {
  suv: ['Veera', '4x4 Off-roader', 'Short, upright and at home where the road ends', 0, 1850, 340, 1800, 4400, 4, 0.82, [0.5, 1.03], [0.78, 0.93], 0.62, { engine: { torque: 340, peak: 1800, idle: 720, red: 4400, cyl: 4, inertia: 0.3, diesel: 1, turbo: 1 }, gears: [4.2, 2.4, 1.52, 1.12, 0.86], final: 4.0, low: 2.6, mudK: 1.16, wade: 0.9, cda: 1.15, cam: [6.9, 2.5] }],
  brougham: ['Eldora', 'Eighties Saloon', 'Sofa seats, chrome and a lazy V8 from 1980', 0, 1960, 430, 2000, 4800, 8, 0.8, [0.68, 0.7], [0.86, 0.64], 0.58],
  kantig: ['Falke', 'Sports Saloon', 'Square, light and honest', 3, 1250, 290, 4200, 7200, 4, 0.8, [0.6, 0.66], [0.62, 0.74], 0.74],
  bavar: ['Kestrel', 'Street Coupe', 'Wide arches, deep rims and a willing straight six', 5, 1400, 360, 3900, 7200, 6, 0.78, [0.62, 0.62], [0.62, 0.76], 0.74],
  ridge: ['Ridge', 'Luxury SUV', 'City manners with real clearance under it', 7, 1800, 450, 2000, 6200, 4, 0.8, [0.68, 0.92], [0.76, 0.98], 0.66],
  dover: ['Dover', 'Grand Tourer', 'A gentleman of the sixties with wire wheels', 9, 1450, 390, 3800, 5800, 6, 0.85, [0.58, 0.72], [0.66, 0.74], 0.62],
  ion: ['Ion', 'Hybrid Sports', 'Quiet, sharp and already in tomorrow', 11, 1540, 570, 3700, 6500, 3, 0.75, [0.72, 0.64], [0.7, 0.82], 0.58],
  kaiser: ['Kaiser', 'Executive Saloon', 'Leather, calm and a great deal of torque', 13, 1850, 700, 2200, 6400, 8, 0.72, [0.7, 0.7], [0.72, 0.84], 0.84],
  turbino: ['Turbino', 'Classic Turbo', 'The boost comes late and all at once', 15, 1300, 343, 4000, 6800, 6, 0.82, [0.6, 0.72], [0.62, 0.6], 0.5],
  flugel: ['Flugel', 'Fifties Classic', 'Chrome, curves and a place in every museum', 17, 1300, 275, 4600, 6000, 6, 0.85, [0.62, 0.72], [0.62, 0.5], 0.4],
  marlin: ['Marlin', 'Grand Coupe', 'Eight cylinders in an evening suit', 18, 1880, 750, 1900, 7200, 8, 0.7, [0.72, 0.68], [0.66, 0.88], 0.72],
  bisonte: ['Bisonte', 'Super SUV', 'A sports car that never learned it was an SUV', 22, 2200, 850, 2300, 6800, 8, 0.72, [0.76, 0.86], [0.76, 1.06], 0.78],
  ring: ['Aurel', 'Mid-engine Coupe', 'Eight cylinders right behind your shoulders', 24, 1560, 430, 4500, 8000, 8, 0.75, [0.72, 0.62], [0.68, 0.76], 0.62],
  silber: ['Silber', 'Long-nose GT', 'You sit on the rear axle and steer the horizon', 26, 1570, 650, 1900, 7000, 8, 0.72, [0.74, 0.62], [0.68, 0.78], 0.42],
  oriel: ['Oriel', 'Luxury Saloon', 'A quiet room with a very large engine', 28, 2300, 850, 1800, 6000, 12, 0.72, [0.68, 0.72], [0.82, 0.8], 0.62],
  regal: ['Sovereign', 'Limousine', 'Arriving is the whole point', 30, 2450, 820, 1600, 6000, 12, 0.72, [0.72, 0.78], [0.76, 0.86], 0.82],
  tempesta: ['Tempesta', 'Supercar', 'Ten cylinders and not one polite note', 32, 1420, 560, 6500, 8500, 10, 0.72, [0.72, 0.6], [0.66, 0.72], 0.46],
  strada: ['Vento', 'Track Hypercar', 'Built for lap times and nothing else', 34, 1200, 800, 5500, 8500, 8, 0.7, [0.72, 0.58], [0.5, 0.7], 0.4],
  toro: ['Torrente', 'Winged Supercar', 'Twelve cylinders under a wing', 36, 1525, 720, 6750, 8700, 12, 0.7, [0.74, 0.62], [0.72, 0.72], 0.4],
  wasp: ['Wasp', 'Race Hypercar', 'A race car that somehow got a number plate', 38, 1400, 1000, 4000, 8500, 8, 0.68, [0.7, 0.6], [0.7, 0.6], 0.36],
  saga: ['Saga', 'Grand Hypercar', 'Four seats, and all of them pinned back', 40, 1850, 1400, 3000, 8000, 3, 0.64, [0.72, 0.66], [0.7, 0.78], 0.5],
  valkyr: ['Valkyr', 'Megacar', 'One horsepower for every kilogram', 42, 1360, 1370, 6000, 8250, 8, 0.6, [0.74, 0.62], [0.68, 0.72], 0.58],
};
export const LUX = Object.keys(L), JOBS = Object.fromEntries(LUX.map((k) => [k, L[k][3]]));
const tall = { turbino: 1.3, suv: 1.81, brougham: 1.46 }, high = { ridge: 1, bisonte: 1, suv: 1 };
// seats and wheels for the cars that came without an inside: [x, y, z] of the wheel
const OWN = { suv: [-0.36, 1.2, 0.3], brougham: [0.42, 0.94, 0.3], marlin: [0.38, 0.95, 0.42], bisonte: [0.39, 1.17, 0.5], ridge: [0.38, 1.15, 0.5], oriel: [0.39, 1.02, 0.55], wasp: [0.36, 0.7, 0.66], ring: [0.36, 0.8, 0.5], saga: [0.36, 0.76, 0.74] };
export function luxSpec(id, ax) {
  const [name, kind, note, , mass, torque, peak, red, cyl, top, , , , more] = L[id], d = D[id], W = Math.min(id === 'suv' ? 1.84 : 2.06, d.size[0]), H = tall[id] || d.size[1], len = d.size[2], zc = (d.z[0] + d.z[1]) / 2, up = high[id], t = id === 'suv' ? 0.34 : up ? 0.24 : 0.16, deck = H * 0.64, y0 = Math.max(0.2, d.low + 0.08);
  return { name, kind, note, mass, com: [0, H * 0.34, 0.02], size: [W, H, len],
    axles: [ax(d.wb / 2, d.f[0], d.f[1], Math.min(0.33, d.f[2]), { steer: 1, share: 0.46, travel: t, bar: id === 'suv' ? 0.1 : 0.7, live: id === 'suv' }), ax(-d.wb / 2, d.r[0], d.r[1], Math.min(0.34, d.r[2]), { share: 0.54, travel: t, bar: id === 'suv' ? 0.06 : 0.55, live: id === 'suv' })],
    hull: [[W * 0.45, (deck - y0) / 2, len * 0.465, 0, (deck + y0) / 2, zc], [W * 0.33, (H - deck) / 2, len * 0.2, 0, (H + deck) / 2, -0.15]],
    engine: { torque, peak, idle: 850, red, cyl, inertia: 0.17, turbo: torque / mass > 0.36 || cyl < 6 ? 1 : 0 }, gears: [3.3, 2.15, 1.55, 1.18, 0.94, top], final: red > 7600 ? 3.9 : red > 6600 ? 3.6 : 3.2, low: 1.6,
    tyre: up ? 1.12 : mass < 1650 && torque > 500 ? 1.28 : 1.14, mudK: up ? 1 : 0.65, wade: up ? 0.75 : 0.4, cda: up ? 0.95 : 0.66, cam: up ? [6.8, 2.4] : [6, 1.85], ...more };
}
// how the body, its lamps, the seat and the steering wheel sit
export function luxBody(id, arms) {
  const d = D[id], H = tall[id] || d.size[1], l = L[id], q = OWN[id], h = q ? { c: q, r: 0.175, a: 0.4, own: 1 } : { c: d.helm.c, r: Math.max(0.16, d.helm.r), a: d.helm.a, cap: 1 };
  const hip = [h.c[0], Math.max(d.low + 0.16, Math.min(h.c[1] - 0.36, H - 0.9)), h.c[2] - 0.5], floor = Math.max(-0.34, Math.min(-0.04, d.low + 0.2 - hip[1]));
  return { v: { lux: 1, paint: 'smoothstep(.12,.4,texture2D(roughnessMap,vRoughnessMapUv).r)', base: 0, coat: 1, rough: 0.2, arms, hip, head: [[...l[10], 0.055]], tail: [[...l[11], 0.055]], plates: [[0, l[12], -1], ...(H > 1.28 ? [[0, id === 'suv' ? 0.57 : 0.42, 1]] : [])] },
    helm: h, eye: [hip[0], Math.min(hip[1] + 0.645, H - 0.15), hip[2] + 0.03, -0.17], floor: [floor, 0.74], dash: q && [d.size[0] * 0.36, q[1] + 0.03, q[2] + 0.21] };
}
