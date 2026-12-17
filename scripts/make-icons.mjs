// Draws the app icons (TOOFAN's storm bolt) as PNGs into public/icons.
// Plain Node, no packages: `npm run icons`.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = path.resolve('public/icons');

// the chest emblem from skinbody.js, y up
const BOLT = [[0.015, 0.06], [-0.04, -0.005], [-0.002, -0.005], [-0.018, -0.065], [0.042, 0.01], [0.004, 0.01], [0.03, 0.06]];

const inPoly = (x, y, pts) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const distSeg = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
const distPoly = (x, y, pts) => {
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) d = Math.min(d, distSeg(x, y, pts[i], pts[(i + 1) % pts.length]));
  return inPoly(x, y, pts) ? -d : d;
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// colour at a point of the unit square (0..1, y down); `pad` shrinks the art
// for maskable icons, which get cropped to a circle by the phone
function shade(u, v, pad, rounded) {
  const x = (u - 0.5) / (1 - 2 * pad), y = (0.5 - v) / (1 - 2 * pad);
  // background: deep night purple with a warm glow in the middle
  const r = Math.hypot(u - 0.5, v - 0.45);
  let c = mix([42, 27, 56], [12, 9, 22], Math.min(1, r * 1.6));
  // cyan ring, like a web line wrapped round
  const ring = Math.abs(Math.hypot(x, y) - 0.38);
  c = mix(c, [159, 246, 255], Math.max(0, 1 - ring / 0.018) * 0.9);
  c = mix(c, [159, 246, 255], Math.max(0, 1 - ring / 0.07) * 0.18);
  // the bolt, scaled to fill the ring, with an amber glow behind it
  const s = 4.6, bx = x / s + 0.001, by = y / s - 0.0025;
  const d = distPoly(bx, by, BOLT) * s;
  c = mix(c, [255, 162, 31], Math.max(0, 1 - Math.max(0, d) / 0.09) * 0.35);
  if (d < 0) c = mix([255, 214, 140], [255, 140, 20], Math.min(1, (0.25 - y) * 1.6));
  else c = mix(c, [255, 162, 31], Math.max(0, 1 - d / 0.008));
  // rounded corners for the plain icons
  let a = 255;
  if (rounded) {
    const q = 0.2, ex = Math.max(0, Math.abs(u - 0.5) - (0.5 - q)), ey = Math.max(0, Math.abs(v - 0.5) - (0.5 - q));
    a = Math.hypot(ex, ey) > q ? 0 : 255;
  }
  return [c[0], c[1], c[2], a];
}

function draw(size, pad, rounded) {
  const SS = 3, px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const acc = [0, 0, 0, 0];
    for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
      const c = shade((i + (si + 0.5) / SS) / size, (j + (sj + 0.5) / SS) / size, pad, rounded);
      for (let k = 0; k < 4; k++) acc[k] += c[k];
    }
    for (let k = 0; k < 4; k++) px[(j * size + i) * 4 + k] = Math.round(acc[k] / (SS * SS));
  }
  return png(size, size, px);
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const hdr = Buffer.alloc(13);
  hdr.writeUInt32BE(w, 0); hdr.writeUInt32BE(h, 4); hdr[8] = 8; hdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(OUT, { recursive: true });
const jobs = [
  ['icon-192.png', 192, 0, true],
  ['icon-512.png', 512, 0, true],
  ['icon-maskable-512.png', 512, 0.1, false],
  ['apple-touch-icon.png', 180, 0.04, false],
];
for (const [name, size, pad, rounded] of jobs) {
  fs.writeFileSync(path.join(OUT, name), draw(size, pad, rounded));
  console.log('wrote', path.join('public/icons', name));
}
