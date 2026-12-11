// A Gmail admin can work as a PM (owner, 11 Dec 2026): the login wall swaps in the PM's account, and opening /admin ends it.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const db = require('../src/db');
const users = { pm1: { fb_id: 'pm1', name: 'Sokhy', token_expires: null } };
db.getUser = async (id) => users[id] || null;
const seenSet = []; db.setUserSetting = async (u, k) => { if (k === 'lastSeen') seenSet.push(u); };
const people = [{ email: 'boss@gmail.com', name: 'Boss', linkTo: '' }];
const uses = [], noop = () => {};
require('../src/routes/sites')({ get: noop, post: noop, use: (fn) => uses.push(fn) }, null, { lastSeenMem: new Map(), sitePerson: async (e) => people.find((p) => p.email === e) || null, wrap: (f) => f });
const wall = uses[uses.length - 1];
const run = (path, session) => new Promise((resolve) => {
  const req = { path, method: 'GET', session }, res = { status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); }, redirect(to) { resolve({ to }); } };
  wall(req, res, () => resolve({ user: req.user }));
});
(async () => {
  let r = await run('/api/clients', { gEmail: 'boss@gmail.com' });
  assert.strictEqual(r.code, 403, 'a Gmail admin alone does not reach PM routes');
  r = await run('/api/auto-sync', { gEmail: 'boss@gmail.com' });
  assert.ok(r.user && r.user.google, 'Admin routes outside /api/admin are open to Gmail admins');
  const s = { gEmail: 'boss@gmail.com', asPm: 'pm1' };
  r = await run('/api/clients', s);
  assert.strictEqual(r.user.fb_id, 'pm1'); assert.strictEqual(r.user.actingBy.name, 'Boss'); assert.ok(!r.user.google, 'works as the PM');
  r = await run('/projectmanager', s); assert.strictEqual(r.user.fb_id, 'pm1');
  r = await run('/admin', s); assert.ok(r.user.google, 'opening the admin website ends it'); assert.strictEqual(s.asPm, null);
  r = await run('/api/clients', { gEmail: 'gone@gmail.com', asPm: 'pm1' });
  assert.strictEqual(r.code, 401, 'a removed Gmail person cannot work as anyone');
  users.me1 = { fb_id: 'me1', name: 'Boss FB' };
  const s2 = { fbId: 'me1', gEmail: 'boss@gmail.com', asPm: 'pm1' };
  r = await run('/api/clients', s2); assert.strictEqual(r.user.fb_id, 'pm1', 'also when signed in with Facebook too');
  r = await run('/admin', s2); assert.strictEqual(r.user.fb_id, 'me1'); assert.strictEqual(s2.asPm, null);
  assert.ok(!seenSet.includes('pm1'), 'working as a PM does not update the PM\'s last seen');
  console.log('workAs ok');
})().catch((e) => { console.error(e); process.exit(1); });
