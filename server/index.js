import http from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attach } from './ws.js';
import { admin } from './admin.js';

// `npm run build` then `npm start`: the game and its rooms on one port.
const root = join(fileURLToPath(new URL('..', import.meta.url)), 'dist'), port = Number(process.env.PORT) || 8080;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.json': 'application/json', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
const packed = new Map(); // gzipped once, kept
const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/api/admin') return void admin(req, res);
  let p; try { p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch { return res.writeHead(400).end(); }
  const f = join(root, p.endsWith(sep) || p === '/' ? 'index.html' : p); if (f !== root && !f.startsWith(root + sep)) return res.writeHead(403).end();
  let s; try { s = statSync(f); } catch {} if (!s?.isFile()) return res.writeHead(404).end('Not found');
  const type = MIME[extname(f)] || 'application/octet-stream', head = { 'content-type': type, 'cache-control': p.includes('assets') ? 'public, max-age=31536000, immutable' : 'no-cache', vary: 'accept-encoding' };
  if (MIME[extname(f)] && extname(f) !== '.webp' && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    const key = f + s.mtimeMs; let z = packed.get(key); if (!z) packed.set(key, (z = gzipSync(readFileSync(f))));
    return res.writeHead(200, { ...head, 'content-encoding': 'gzip', 'content-length': z.length }).end(z);
  }
  res.writeHead(200, { ...head, 'content-length': s.size }); createReadStream(f).pipe(res);
});
attach(server); server.listen(port, () => console.log(`KACCHA RASTA  http://localhost:${port}`));
