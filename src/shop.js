import { SPECS } from './specs.js';

// What a garage can do to a vehicle. Shared by the game and the room server.
// A vehicle's fittings travel as one short string, a digit per line below.
export const UPS = [
  { id: 'engine', name: 'Engine tune', info: '12% more power with every stage', price: [400, 900, 2000] },
  { id: 'tyres', name: 'Off-road tyres', info: 'More grip, and less sinking in mud', price: [300, 700, 1500] },
  { id: 'lift', name: 'Suspension lift', info: 'More ground clearance, and deeper water', price: [350, 900] },
  { id: 'armour', name: 'Armour', info: 'Bull bar first, steel plates second. Takes more hits', price: [500, 1300] },
  { id: 'light', name: 'Light bar', info: 'A row of lamps on the roof', price: [150], not: ['bike'] },
];
export const NONE = '000000';
export const fit = (s) => { const o = {}; UPS.forEach((u, i) => { o[u.id] = Math.min(u.price.length, Math.max(0, Number(String(s || NONE)[i]) || 0)); }); return o; };
export const cleanUps = (s) => UPS.map((u, i) => Math.min(u.price.length, Math.max(0, Number(String(s || NONE)[i]) || 0))).join('');
export const liftOf = (f) => f.lift * 0.07;
export const bigOf = (f) => 1 + f.tyres * 0.035; // off-road tyres are taller too

// a vehicle's data sheet with its fittings counted in
export function tuned(id, s) {
  const S = SPECS[id], f = fit(s); if (!s || s === NONE) return S; const big = bigOf(f), up = liftOf(f) + SPECS[id].axles[0].r * (big - 1);
  return { ...S, mass: S.mass * (1 + f.armour * 0.03), tyre: (S.tyre ?? 1) * (1 + f.tyres * 0.045), mudK: (S.mudK ?? 1) * (1 + f.tyres * 0.14), wade: S.wade + up, com: [S.com[0], S.com[1] + up * 0.6, S.com[2]], hull: S.hull.map(([a, b, c, x, y, z]) => [a, b, c, x, y + up, z]),
    engine: { ...S.engine, torque: Math.round(S.engine.torque * (1 + f.engine * 0.12)) }, axles: S.axles.map((a) => ({ ...a, r: a.r * big, w: a.w * big })) };
}
export const rupees = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
