import { WebSocketServer } from 'ws';
import { Hub, STATE } from './room.js';
import { Accounts } from './accounts.js';

// Puts the game rooms on an existing http server at /ws.
export function attach(server) {
  const acc = new Accounts(), hub = new Hub(acc), wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  server.on('upgrade', (req, socket, head) => { if (new URL(req.url, 'http://x').pathname === '/ws') wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws)); });
  wss.on('connection', (ws) => {
    ws.binaryType = 'nodebuffer'; ws.alive = true;
    const h = hub.connect({ send: (d) => { if (ws.readyState === 1 && ws.bufferedAmount < 2e5) ws.send(d); }, close: () => ws.close() });
    ws.on('message', (d, bin) => h.message(bin ? d : d.toString('utf8'), bin)); ws.on('close', h.close); ws.on('error', () => {}); ws.on('pong', () => { ws.alive = true; });
  });
  const t = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, 15000); t.unref?.();
  server.on('close', () => { clearInterval(t); wss.close(); if (acc.t) acc.flush(); }); process.once('exit', () => { if (acc.t) acc.flush(); });
  return hub;
}
export { STATE };
