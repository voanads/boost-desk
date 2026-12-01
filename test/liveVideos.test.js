// A Page whose /live_videos is refused (no Live Video API) is read through /videos: the LIVE video's comments count.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const db = require('../src/db'), meta = require('../src/meta'), { encrypt } = require('../src/crypto');
db.pool.query = async (text) => {
  if (/SELECT \* FROM page_links WHERE subscribed/.test(text)) return { rows: [{ page_id: '111', token_enc: encrypt('tok'), live_id: '', live_since: 0, last_error: '' }] };
  if (/SELECT page_id FROM page_links WHERE page_id/.test(text)) return { rows: [{ page_id: '111' }], rowCount: 1 };
  if (/INSERT INTO page_order_hits/.test(text)) return { rowCount: 1, rows: [] };
  return { rows: [], rowCount: 0 };
};
db.getSetting = async (k, d) => (k === 'ordersOwn' ? { on: true, since: '2000-01-01' } : k === 'ordersHashSalt' ? 'salt' : d);
db.setSetting = async () => {};
const calls = [];
meta.get = async (path) => {
  calls.push(path);
  if (/live_videos/.test(path)) throw new Error('(#10) To use Live Video API, your use of this endpoint must be reviewed and approved by Facebook.');
  if (/\/videos$/.test(path)) return { data: [{ id: 'v1', live_status: 'VOD' }, { id: 'v2', live_status: 'LIVE' }] };
  if (/v2\/comments/.test(path)) return { data: [{ id: 'c1', from: { id: '9' }, message: 'យក 1 ឈុត 096 525 9009', created_time: new Date().toISOString() }] };
  throw new Error('unexpected ' + path);
};
const po = require('../src/pageOrders');
(async () => {
  const n = await po.pollLives();
  assert.strictEqual(n, 1, 'one order from the Live comment');
  assert.ok(calls.some((c) => /\/111\/videos$/.test(c)) && calls.some((c) => /\/v2\/comments$/.test(c)), calls.join(' '));
  assert.strictEqual(po.liveStatus()['111'].via, 'videos');
  console.log('liveVideos ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
