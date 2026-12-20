import { MongoClient } from 'mongodb';
import { Accounts } from './accounts.js';

// The same accounts, kept in MongoDB, so they outlive the server and are shared by
// all its copies. It also notes which copy of the server runs which room.
const ALIVE = 25000, SENT = { $or: [{ gift: { $gt: 0 } }, { open: 1 }] };
export class CloudAccounts extends Accounts {
  constructor(open) { super(null); this.open = open; this.dbp = null; this.me = Math.random().toString(36).slice(2) + Date.now().toString(36); this.dirty = new Set(); this.others = []; this.seen = 0; }
  async c(n) { return (await (this.dbp ||= Promise.resolve(this.open()).catch((e) => { this.dbp = null; throw e; }))).collection(n); } // a failed connection is tried again next time
  async pull(k) { if (this.dirty.has(k)) await this.flush(); const d = await (await this.c('accounts')).findOne({ _id: k }); if (d) { const { _id, ...A } = d; this.a[k] = A; } else delete this.a[k]; }
  async enter(kind, name, pass) {
    const k = this.key(String(name || '').trim()); await this.pull(k); const r = await super.enter(kind, name, pass); if (!r.ok) return r; const A = this.a[k], C = await this.c('accounts');
    if (kind === 'new') try { await C.insertOne({ _id: k, ...A }); } catch (e) { if (e.code !== 11000) throw e; delete this.a[k]; return { ok: false, err: 'That name is taken' }; } else await C.updateOne({ _id: k }, { $set: { tokens: A.tokens } });
    return r;
  }
  async check(name, token) { const k = this.key(name); await this.pull(k); return super.check(k, token); }
  write(k) { if (k) this.dirty.add(k); super.write(); }
  async flush() { clearTimeout(this.t); this.t = null; const L = [...this.dirty]; this.dirty.clear(); try { const C = await this.c('accounts'); await Promise.all(L.map((k) => this.a[k]?.save && C.updateOne({ _id: k }, { $set: { save: this.a[k].save } }))); } catch (e) { console.error('accounts', e.message); L.forEach((k) => this.dirty.add(k)); super.write(); } }
  async look(name) { const k = this.key(name); await this.pull(k); return super.look(k); }
  async give(name, n) { const k = this.key(name), r = await (await this.c('accounts')).updateOne({ _id: k }, { $inc: { gift: n } }); return r.matchedCount > 0; }
  async unlock(name) { return (await (await this.c('accounts')).updateOne({ _id: this.key(name) }, { $set: { open: 1 } })).matchedCount > 0; }
  async take(k) { const d = await (await this.c('accounts')).findOneAndUpdate({ _id: k, ...SENT }, { $set: { gift: 0, open: 0 } }, { returnDocument: 'before' }); return { n: d?.gift || 0, open: !!d?.open }; }
  async waiting(L) { return (await (await this.c('accounts')).find({ _id: { $in: L }, ...SENT }, { projection: { _id: 1 } }).toArray()).map((d) => d._id); }
  // true when this copy of the server may run the room, false when another one does
  async claim(code, info) { try { await (await this.c('rooms')).updateOne({ _id: code, $or: [{ inst: this.me }, { at: { $lt: Date.now() - ALIVE } }] }, { $set: { ...info, inst: this.me, at: Date.now() } }, { upsert: true }); return true; } catch (e) { if (e.code === 11000) return false; throw e; } }
  async free(code) { await (await this.c('rooms')).deleteOne({ _id: code, inst: this.me }); }
  async list() { if (Date.now() - this.seen > 3000) { this.seen = Date.now(); this.others = (await (await this.c('rooms')).find({ pub: true, at: { $gt: Date.now() - ALIVE }, inst: { $ne: this.me } }).limit(40).toArray()).map((r) => ({ code: r._id, title: r.title, n: r.n, max: 12, race: !!r.race })); } return this.others; }
}
let one = null;
export function store() {
  if (process.env.MONGODB_URI && !process.env.KR_LOCAL) return (one ||= new CloudAccounts(() => new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 4, serverSelectionTimeoutMS: 6000 }).connect().then((c) => c.db(process.env.MONGODB_DB || 'kaccha_rasta'))));
  return (one ||= new Accounts(process.env.VERCEL ? null : undefined));
}
