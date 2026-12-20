import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Hub, STATE } from './room.js';
import { store } from './mongo.js';

if (!process.env.VERCEL) { const own = fileURLToPath(new URL('../.env', import.meta.url)); if (existsSync(own)) process.loadEnvFile(own); } // the game's own settings, wherever it is started from
// Puts the game rooms on an existing http server at /api/ws.
export function attach(server, { swap = Number(process.env.KR_SWAP) || 0, all = false } = {}) {
  const acc = store(), hub = new Hub(acc, swap), wss = new WebSocketServer({ ...(all ? { server } : { noServer: true }), maxPayload: 2048 });
  if (!all) server.on('upgrade', (req, socket, head) => { if (new URL(req.url, 'http://x').pathname === '/api/ws') wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws)); });
  wss.on('connection', (ws) => {
    ws.binaryType = 'nodebuffer'; ws.alive = true;
    const h = hub.connect({ send: (d) => { if (ws.readyState === 1 && ws.bufferedAmount < 2e5) ws.send(d); }, close: () => ws.close() });
    ws.on('message', (d, bin) => h.message(bin ? d : d.toString('utf8'), bin)); ws.on('close', h.drop); ws.on('error', () => {}); ws.on('pong', () => { ws.alive = true; });
  });
  const t = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, 15000), u = setInterval(() => hub.beat(), 5000); t.unref?.(); u.unref?.();
  server.on('close', () => { clearInterval(t); clearInterval(u); wss.close(); if (acc.t) acc.flush(); }); process.once('exit', () => { if (acc.t) acc.flush(); });
  return hub;
}
export { STATE };
