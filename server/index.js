import http from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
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
attach(server);
server.on('error', (e) => { console.log(e.code === 'EADDRINUSE' ? `The game is already running: http://localhost:${port}` : e.message); if (e.code === 'EADDRINUSE' && process.env.KR_LOCAL) open(); else process.exitCode = 1; setTimeout(() => process.exit(), 800); });
function open() { if (process.platform === 'win32' && !process.env.KR_QUIET) spawn('cmd', ['/c', 'start', '', `http://localhost:${port}`], { detached: true, stdio: 'ignore' }).unref(); }
server.listen(port, () => {
  console.log(`\n  KACCHA RASTA is running.\n\n  On this computer:       http://localhost:${port}`); const L = Object.entries(networkInterfaces()).filter(([n]) => !/virtual|vethernet|vmware|wsl|loopback/i.test(n)).flatMap(([, a]) => a).filter((a) => a.family === 'IPv4' && !a.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(a.address));
  for (const a of L) console.log(`  Friends on your Wi-Fi:  http://${a.address}:${port}`);
  if (process.env.KR_LOCAL) { console.log('\n  Accounts and progress are kept in the data folder of this computer.\n  Keep this window open while you play. Close it to stop the game.\n'); open(); }
});
