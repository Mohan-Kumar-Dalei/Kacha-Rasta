// Fetches the chosen free models from BlendSwap with the player's own API key.
// The key is typed in here, goes only to blendswap.com and is stored nowhere.
//   node tools/blendswap.mjs
import { writeFileSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
const OUT = new URL('../../KacchaRasta-mods/', import.meta.url), API = 'https://blendswap.com/api/v1/downloads';
const LIST = [[26079, 'sports'], [18853, 'lux-suv'], [21437, 'lux-sedan'], [16710, 'super'], [26775, 'old-sedan'], [31849, 'jeep'], [25471, 'suv2']];
const rl = createInterface({ input: process.stdin, output: process.stdout }), ask = (q) => new Promise((ok) => { rl.question(q, (a) => { rl.close(); console.log(); ok(a.trim()); }); rl._writeToOutput = () => {}; });
process.stdout.write('Paste your BlendSwap key and press Enter (it stays hidden): ');
const key = await ask(''); if (!/^bsk_/.test(key)) { console.log('That does not look like a BlendSwap key. It starts with bsk_'); process.exit(1); }
const link = (o) => { if (typeof o === 'string') return /^https:\/\//.test(o) && !/license|creativecommons|\/blend\/\d+$|profile/.test(o) ? o : null; if (o && typeof o === 'object') { for (const k of ['download_url', 'url', 'href']) if (typeof o[k] === 'string' && link(o[k])) return o[k]; for (const v of Object.values(o)) { const l = link(v); if (l) return l; } } return null; };
for (const [id, name] of LIST) {
  const to = ['blend', 'zip'].map((e) => new URL(`${name}.${e}`, OUT)); if (to.some((f) => existsSync(f))) { console.log(`${name}: already here`); continue; }
  try {
    let r = await fetch(API, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ asset_id: id }) }), b = Buffer.from(await r.arrayBuffer());
    if (!r.ok) { console.log(`${name}: refused (${r.status}) ${b.toString().slice(0, 200)}`); if (r.status === 401) break; continue; }
    if (b[0] === 0x7b) { const u = link(JSON.parse(b.toString())); if (!u) { console.log(`${name}: no link in the answer, keys: ${Object.keys(JSON.parse(b.toString()))}`); continue; } r = await fetch(u); if (!r.ok) { console.log(`${name}: file refused (${r.status})`); continue; } b = Buffer.from(await r.arrayBuffer()); }
    writeFileSync(to[b.subarray(0, 2).toString() === 'PK' ? 1 : 0], b); console.log(`${name}: ${(b.length / 1e6).toFixed(1)} MB saved`);
  } catch (e) { console.log(`${name}: ${e.message}`); }
}
console.log('Done. You can close this now.');
