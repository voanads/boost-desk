// Customer messages that arrive as "standby" (another app has the chat) are read like normal messages.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const db = require('../src/db');
const seen = [];
db.pool.query = async (text, params) => { seen.push([text, params]); if (/SELECT page_id FROM page_links/.test(text)) return { rows: [{ page_id: '111' }], rowCount: 1 }; if (/INSERT INTO page_order_hits/.test(text)) return { rowCount: 1, rows: [] }; return { rows: [], rowCount: 0 }; };
db.getSetting = async (k, d) => (k === 'ordersOwn' ? { on: true, since: '2000-01-01' } : k === 'ordersHashSalt' ? 'salt' : d);
db.setSetting = async () => {};
const po = require('../src/pageOrders');
(async () => {
  const n = await po.handleHook({ object: 'page', entry: [{ id: '111',
    standby: [{ sender: { id: '9' }, recipient: { id: '111' }, timestamp: Date.now(), message: { text: 'យកមួយ 088 980 5913' } }],
    messaging: [{ sender: { id: '8' }, recipient: { id: '111' }, timestamp: Date.now(), message: { text: 'hello' } }] }] });
  assert.strictEqual(n, 1, 'the standby message with a phone is an order');
  console.log('hookStandby ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
