// What each weapon is like. Shared by the player's own screen and the server, which
// alone decides what a hit does. Distances in metres, times in seconds.
// hold: where the other hand goes and where the shot leaves, from the trigger hand.
export const ARMS = {
  pistol: { n: 'Pistol', sub: 'Light and quick to draw', price: 0, dmg: 14, rate: 0.2, mag: 15, load: 1.4, reach: 90, spread: 0.012, kick: 0.018, off: [0, 0, 0], tip: [0, 0.07, 0.16] },
  smg: { n: 'Submachine gun', sub: 'Sprays fast, best up close', price: 6000, dmg: 9, rate: 0.075, auto: 1, mag: 30, load: 1.9, reach: 110, spread: 0.024, kick: 0.01, off: [0, 0.02, 0.255], tip: [0, 0.078, 0.54] },
  shotgun: { n: 'Shotgun', sub: 'Eight pellets, devastating at short range', price: 9000, dmg: 9, pellets: 8, rate: 0.85, mag: 6, load: 2.6, reach: 45, spread: 0.055, kick: 0.07, off: [0, 0.005, 0.48], tip: [0, 0.05, 0.9] },
  rifle: { n: 'Assault rifle', sub: 'Steady at middle range', price: 16000, dmg: 15, rate: 0.1, auto: 1, mag: 30, load: 2.2, reach: 220, spread: 0.011, kick: 0.016, off: [0, 0.05, 0.3], tip: [0, 0.078, 0.66] },
  sniper: { n: 'Sniper rifle', sub: 'Scope, one heavy shot at a time', price: 28000, dmg: 75, rate: 1.4, mag: 5, load: 3, reach: 600, spread: 0.0008, kick: 0.09, scope: 1, off: [0, 0.04, 0.32], tip: [0, 0.085, 0.93] },
};
export const ARM_IDS = Object.keys(ARMS);
