// 📣 New offers: only picked clients get it, failures are counted, each PM hears once, and a bad picture is refused.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const db = require('../src/db');
const st = { 'pm1:tgChat': { id: 900 } }, saved = {};
db.getUserSetting = async (u, k, d) => (st[u + ':' + k] !== undefined ? st[u + ':' + k] : d);
db.getSetting = async (k, d) => (saved[k] !== undefined ? saved[k] : d);
db.setSetting = async (k, v) => { saved[k] = v; };
const b = require('../src/broadcast');
(async () => {
  const targets = async () => [{ id: 1, owner: 'pm1', pm: 'A', name: 'Shop 1' }, { id: 2, owner: 'pm1', pm: 'A', name: 'Shop 2' }, { id: 3, owner: 'pm2', pm: 'B', name: 'Shop 3' }];
  const sent = [], pmMsgs = [];
  const rec = await b.start({ text: 'ផ្ដល់ជូនថ្មី\nលម្អិត', clientIds: [1, 3], by: { name: 'Owner' } }, {
    targets, wait: true, noWait: true, chatOf: async (c) => 'g' + c.id,
    sendOne: async (chat) => { if (chat === 'g3') throw new Error('bot removed'); sent.push(chat); },
    send: async (msg, chat) => pmMsgs.push([chat, msg]),
  });
  assert.deepStrictEqual(sent, ['g1'], 'only picked clients; client 2 was not picked');
  assert.strictEqual(rec.sent, 1); assert.strictEqual(rec.failed, 1); assert.strictEqual(rec.fails[0].name, 'Shop 3');
  assert.strictEqual(pmMsgs.length, 1); assert.strictEqual(pmMsgs[0][0], '900'); assert.ok(pmMsgs[0][1].includes('Shop 1'));
  assert.strictEqual(saved.offersLog.length, 1);
  await assert.rejects(() => b.start({ text: '', clientIds: [1] }, { targets }), /caption/i);
  assert.throws(() => b.decodeImage('data:text/html;base64,AAAA'), /PNG/);
  assert.strictEqual(b.decodeImage('data:image/png;base64,iVBORw0KGgo=').buf.length, 8);
  console.log('broadcast ok');
})().catch((e) => { console.error(e); process.exit(1); });
