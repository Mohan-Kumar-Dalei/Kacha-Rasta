// How long a connection to the rooms lasts. node tools/stay.mjs wss://kacha-rasta.vercel.app/api/ws [seconds]
import WebSocket from 'ws';
const [, , url, sec = 330] = process.argv, t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1); let n = 0, pong = 0, worst = 0, sum = 0;
const open = () => { const ws = new WebSocket(url), c = ++n; let p; ws.on('open', () => { console.log(T(), `#${c} open`); ws.send(JSON.stringify({ t: 'join', name: 'Test', veh: 'suv', paint: 0, room: 'STAYTEST', make: 1 })); p = setInterval(() => ws.send(JSON.stringify({ t: 'ping', c: Date.now() })), 1000); });
  ws.on('message', (d, b) => { if (b) return; const m = JSON.parse(d); if (m.t === 'pong') { const r = Date.now() - m.c; pong++; sum += r; if (r > worst) worst = r; } else console.log(T(), `#${c}`, String(d).slice(0, 160)); });
  ws.on('close', (k, r) => { clearInterval(p); console.log(T(), `#${c} closed ${k} ${r}`, `pings ${pong}, mean ${(sum / pong).toFixed(0)} ms, worst ${worst} ms`); pong = sum = worst = 0; if (Date.now() - t0 < sec * 1000) setTimeout(open, 300); }); ws.on('error', (e) => console.log(T(), e.message)); };
open(); setTimeout(() => { console.log('end', `pings ${pong}, mean ${(sum / pong).toFixed(0)} ms, worst ${worst} ms`); process.exit(); }, sec * 1000);
