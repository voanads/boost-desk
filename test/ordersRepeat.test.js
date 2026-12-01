// A returning customer (phone given on this Page on an earlier day) who writes again today is today's order; a stranger is not.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const db = require('../src/db');
const inserted = [];
db.pool.query = async (text, params) => {
  if (/SELECT page_id FROM page_links WHERE page_id/.test(text)) return { rows: [{ page_id: '111' }], rowCount: 1 };
  if (/SELECT cust_key FROM page_order_hits/.test(text)) return params[1] && known.has(params[1]) ? { rows: [{ cust_key: 'oldcust' }], rowCount: 1 } : { rows: [], rowCount: 0 };
  if (/INSERT INTO page_order_hits/.test(text)) { inserted.push(params); return { rowCount: 1, rows: [] }; }
  return { rows: [], rowCount: 0 };
};
db.getSetting = async (k, d) => (k === 'ordersOwn' ? { on: true, since: '2000-01-01' } : k === 'ordersHashSalt' ? 'salt' : d);
db.setSetting = async () => {};
const known = new Set();
const po = require('../src/pageOrders');
(async () => {
  const crypto = require('crypto'); known.add(crypto.createHmac('sha256', 'salt').update('fb:111:42').digest('base64url').slice(0, 32));
  assert.strictEqual(await po.record({ pageId: '111', senderId: '42', text: 'បងយកដដែល', src: 'messenger', at: Date.now() }), true, 'returning customer counts');
  assert.strictEqual(inserted[0][2], 'oldcust', 'counted as the same customer');
  assert.strictEqual(await po.record({ pageId: '111', senderId: '42', text: 'តម្លៃប៉ុន្មានបង?', src: 'messenger', at: Date.now() + 864e5 }), false, 'a returning customer only asking is not an order');
  const { isBuying } = require('../src/orderDetect');
  for (const [t, w] of Object.entries({ 'បងយកដដែល': true, 'យក 2ដប': true, F1: true, 'ផ្ញើតាមវីរៈប៊ុនថាំ ខេត្តកំពត': true, cf: true, 'ប៉ុន្មានដែរបង?': false, 'មានទេបង': false, 'សួស្តី': false, 'អរគុណបង': false, 'ទីតាំងនៅឯណា?': false })) assert.strictEqual(isBuying(t), w, t);
  assert.strictEqual(await po.record({ pageId: '111', senderId: '43', text: 'សួស្តី', src: 'messenger', at: Date.now() }), false, 'a stranger without a phone does not');
  assert.strictEqual(await po.record({ pageId: '111', senderId: '', text: 'hello', src: 'comment', at: Date.now() }), false, 'no phone, no person: nothing');
  assert.strictEqual(await po.record({ pageId: '111', senderId: '44', text: 'យក 096 525 9009', src: 'messenger', at: Date.now() }), true, 'a phone still counts');
  console.log('ordersRepeat ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
