// A PM whose Facebook login stopped working gets one Telegram message a day in their own chat.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const db = require('../src/db');
const st = { 'p1:tgChat': { id: 555 } };
db.getUserSetting = async (u, k, d) => (st[u + ':' + k] !== undefined ? st[u + ':' + k] : d);
db.setUserSetting = async (u, k, v) => { st[u + ':' + k] = v; };
const la = require('../src/loginAlert');
(async () => {
  const sent = [], send = async (t, c) => sent.push([t, c]);
  const err = 'Error validating access token: The session has been invalidated because the user changed their password';
  assert.strictEqual(la.isDeadLogin('Meta says slow down'), false);
  assert.strictEqual(await la.maybeAlert({ fb_id: 'p1', name: 'Sokhy' }, err, '2026-12-01', send), true);
  assert.strictEqual(sent[0][1], '555'); assert.ok(sent[0][0].includes('Sokhy'));
  assert.strictEqual(await la.maybeAlert({ fb_id: 'p1', name: 'Sokhy' }, err, '2026-12-01', send), false, 'once a day');
  assert.strictEqual(await la.maybeAlert({ fb_id: 'p1', name: 'Sokhy' }, err, '2026-12-02', send), true, 'again the next day');
  assert.strictEqual(await la.maybeAlert({ fb_id: 'p2', name: 'X' }, err, '2026-12-02', send), false, 'no linked chat: nothing');
  assert.strictEqual(await la.maybeAlert({ fb_id: 'p1', name: 'Sokhy' }, 'timeout', '2026-12-03', send), false, 'other errors: nothing');
  console.log('loginAlert ok');
})().catch((e) => { console.error(e); process.exit(1); });
