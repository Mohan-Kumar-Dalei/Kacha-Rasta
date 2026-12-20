// The measurements of the road cars, taken from the packed files: node tools/lux/table.mjs > src/luxdims.js
import fs from 'fs'; import zlib from 'zlib';
const ids = fs.readdirSync('public/cars').filter((f) => f.endsWith('.bin')), out = [];
for (const f of ids) { const b = zlib.gunzipSync(fs.readFileSync('public/cars/' + f)), n = b.readUInt32LE(0), I = JSON.parse(b.subarray(4, 4 + n).toString().trim()).info; if (!I?.wb) continue; out.push(`  ${f.slice(0, -4)}: { size: ${JSON.stringify(I.size)}, z: ${JSON.stringify(I.z)}, low: ${I.low}, f: ${JSON.stringify(I.f)}, r: ${JSON.stringify(I.r)}, wb: ${I.wb}${I.helm ? `, helm: ${JSON.stringify(I.helm)}` : ''} },`); }
console.log(`// Made by tools/lux/table.mjs: size, nose and tail, clearance, track, wheel radius and width front and rear, wheelbase, steering wheel\nexport const D = {\n${out.join('\n')}\n};`);
