import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Player accounts, kept in one file beside the game (data/accounts.json).
// Passwords are never stored: only a salted scrypt hash. A browser that has
// signed in once keeps a random token, and only the token's hash is stored here.
const FILE = process.env.KR_ACCOUNTS || join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'accounts.json'), NAME = /^[A-Za-z0-9_]{3,14}$/;
const hash = (pass, salt) => new Promise((ok, no) => scrypt(pass.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k)))), sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);

export class Accounts {
  constructor(file = FILE) { this.file = file; this.wrong = new Map(); this.a = Object.create(null); this.off = file === null && this.constructor === Accounts; try { if (file && existsSync(file)) Object.assign(this.a, JSON.parse(readFileSync(file, 'utf8'))); } catch (e) { console.error('accounts', e.message); this.broken = true; } }
  key(n) { return String(n || '').toLowerCase(); }
  async enter(kind, name, pass) { // kind: 'new' or 'in'
    name = String(name || '').trim(); pass = String(pass || ''); const k = this.key(name), no = (err) => ({ ok: false, err });
    if (!NAME.test(name)) return no('Use 3 to 14 letters, numbers or _ for the name'); if (pass.length < 6 || pass.length > 64) return no('The password needs 6 to 64 characters'); if (this.off) return no('Accounts are not set up on this server yet. Play as a guest.'); if (this.broken) return no('The accounts file cannot be read');
    if (kind === 'new') { if (this.a[k]) return no('That name is taken'); const salt = randomBytes(16), h = await hash(pass, salt); if (this.a[k]) return no('That name is taken'); this.a[k] = { name, salt: salt.toString('hex'), hash: h.toString('hex'), tokens: [], save: null, made: Date.now() }; }
    else { const w = this.wrong.get(k) || { n: 0, at: 0 }; if (w.n >= 6 && Date.now() - w.at < 60000) return no('Too many wrong tries. Wait a minute.'); const A = this.a[k], h = await hash(pass, A ? Buffer.from(A.salt, 'hex') : Buffer.alloc(16)); if (!A || !same(h, Buffer.from(A.hash, 'hex'))) { this.wrong.set(k, { n: (Date.now() - w.at > 60000 ? 0 : w.n) + 1, at: Date.now() }); return no('Wrong name or password'); } this.wrong.delete(k); }
    const token = randomBytes(24).toString('hex'), A = this.a[k]; A.tokens = [...A.tokens, sha(token)].slice(-5); this.write(); return { ok: true, name: A.name, token, me: A.save && { who: A.save.who, veh: A.save.veh, paint: A.save.paint, j: A.save.j, all: A.save.all } };
  }
  check(name, token) { const A = this.a[this.key(name)]; return A && A.tokens.includes(sha(token)) ? A : null; }
  save(name, s) { const A = this.a[this.key(name)]; if (!A) return; A.save = s; this.write(this.key(name)); }
  look(name) { const A = this.a[this.key(name)]; return A ? { name: A.name, money: A.save?.m ?? null, jobs: A.save?.j || 0, waiting: A.gift || 0, all: !!(A.save?.all || A.open) } : null; }
  give(name, n) { const A = this.a[this.key(name)]; if (!A) return false; A.gift = (A.gift || 0) + n; this.write(); return true; }
  unlock(name) { const A = this.a[this.key(name)]; if (!A) return false; A.open = 1; this.write(); return true; }
  // what the developer sent, handed over once: n rupees, open: everything unlocked
  take(k) { const A = this.a[k], n = A?.gift || 0, open = !!A?.open; if (n || open) { A.gift = A.open = 0; this.write(); } return { n, open }; }
  waiting(L) { return L.filter((k) => this.a[k]?.gift > 0 || this.a[k]?.open); }
  write() { if (this.t) return; this.t = setTimeout(() => this.flush(), 1500); this.t.unref?.(); }
  flush() { clearTimeout(this.t); this.t = null; if (!this.file) return; try { mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(this.file + '.tmp', JSON.stringify(this.a)); renameSync(this.file + '.tmp', this.file); } catch (e) { console.error('accounts', e.message); } }
}
