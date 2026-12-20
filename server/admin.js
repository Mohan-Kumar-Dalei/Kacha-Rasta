import { createHash, timingSafeEqual } from 'node:crypto';
import { store } from './mongo.js';

// The developer's page (admin.html) talks to this: look up a player, give game money.
// It stays shut until ADMIN_PASSWORD is set on the server, with at least 12 characters.
const sha = (s) => createHash('sha256').update(String(s)).digest(), MOST = 10000000; let wrong = 0, since = 0;
export async function admin(req, res) {
  const out = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); }, key = process.env.ADMIN_PASSWORD || '';
  try {
    if (req.method !== 'POST') return out(405, { err: 'Use the page' }); if (key.length < 12) return out(503, { err: 'Set ADMIN_PASSWORD on the server first, with at least 12 characters' });
    let m = req.body; if (!m || typeof m !== 'object') { let s = ''; for await (const d of req) { s += d; if (s.length > 2000) return out(413, { err: 'Too long' }); } m = JSON.parse(s); }
    const now = Date.now(); if (now - since > 60000) { since = now; wrong = 0; } if (wrong >= 8) return out(429, { err: 'Too many wrong tries. Wait a minute.' }); if (!timingSafeEqual(sha(m.pass), sha(key))) { wrong++; return out(401, { err: 'Wrong password' }); }
    const acc = store(), name = String(m.name || '').trim(); if (!/^[A-Za-z0-9_]{3,14}$/.test(name)) return out(400, { err: 'Type the player\'s account name' }); if (acc.off) return out(503, { err: 'Set MONGODB_URI on the server first' });
    if (m.do === 'give') { const n = Math.floor(Number(m.amount)); if (!(n >= 1 && n <= MOST)) return out(400, { err: `Type an amount from 1 to ${MOST.toLocaleString('en-IN')}` }); if (!(await acc.give(name, n))) return out(404, { err: 'No account has that name' }); console.log(`admin: ${n} to ${name}`); }
    if (m.do === 'open') { if (!(await acc.unlock(name))) return out(404, { err: 'No account has that name' }); console.log(`admin: everything unlocked for ${name}`); }
    const p = await acc.look(name); return p ? out(200, { ok: true, ...p }) : out(404, { err: 'No account has that name' });
  } catch (e) { console.error('admin', e.message); out(500, { err: 'The server could not do that. Try again.' }); }
}
