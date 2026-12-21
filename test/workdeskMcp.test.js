// WorkDesk MCP (src/routes/workdesk-mcp.js): POST /mcp over HTTP against the real server (spawned on a free port).
// Auth (no key, wrong key), OFF when either env var is missing / the key is short / the user is unknown, GET/DELETE 405,
// the user filter (another user's accounts and clients never appear, no secrets) and the shape of both tool results.
// Needs TEST_DATABASE_URL (see tenant.test.js).
if (!process.env.TEST_DATABASE_URL) { console.log('workdeskMcp: skipped (set TEST_DATABASE_URL to run)'); process.exit(0); }
const assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const KEY = 'wdk_' + 'a1b2c3d4'.repeat(6); // 52 characters
const base = { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, SESSION_SECRET: 'mcp-test', ENCRYPTION_KEY: '0'.repeat(64), FB_APP_ID: '1', FB_APP_SECRET: 'x', AUTO_SYNC: 'off', TELEGRAM_BOT_TOKEN: '', OWNER_FB_ID: '' };
Object.assign(process.env, { DATABASE_URL: base.DATABASE_URL, SESSION_SECRET: base.SESSION_SECRET, ENCRYPTION_KEY: base.ENCRYPTION_KEY, FB_APP_ID: '1', FB_APP_SECRET: 'x' });
const db = require('../src/db');
const sync = require('../src/sync');

const A = '3100000001', B = '3100000002';
const ACCOUNT_FIELDS = ['ad_account_id', 'name', 'client_name', 'status', 'currency', 'timezone', 'balance', 'threshold', 'remain_threshold', 'total_spent', 'spent_today', 'spend_limit', 'business_id', 'bm_name', 'pixel_id'];
const CLIENT_FIELDS = ['client_id', 'client_name', 'page_url', 'contact', 'client_type', 'status', 'months_active', 'package_type', 'renewal_date', 'products', 'reach', 'messages', 'revenue', 'prev_reach', 'prev_messages', 'prev_revenue', 'total_spent', 'spent_today', 'notes'];

async function boot(extra) {
  const PORT = 4100 + Math.floor(Math.random() * 800);
  const env = { ...base, BASE_URL: `http://localhost:${PORT}`, PORT: String(PORT), WORKDESK_MCP_KEY: '', WORKDESK_MCP_USER: '', ...extra };
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 80; i++) { try { await fetch(`http://localhost:${PORT}/login`); break; } catch (_) { await new Promise((r) => setTimeout(r, 250)); } }
  let id = 0;
  const rpc = async (method, params, key = KEY, httpMethod = 'POST') => {
    const r = await fetch(`http://localhost:${PORT}/mcp`, {
      method: httpMethod,
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: httpMethod === 'POST' ? JSON.stringify({ jsonrpc: '2.0', id: ++id, method, ...(params ? { params } : {}) }) : undefined,
    });
    const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch (_) { body = text; }
    return { status: r.status, body };
  };
  return { rpc, stop: () => { try { srv.kill(); } catch (_) {} }, log: () => log };
}
const init = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'workdesk-test', version: '1' } };
const callTool = async (rpc, name, args) => {
  const r = await rpc('tools/call', args === undefined ? { name } : { name, arguments: args });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const res = r.body.result; assert.ok(res && !res.isError, JSON.stringify(r.body));
  assert.strictEqual(res.content.length, 1); assert.strictEqual(res.content[0].type, 'text');
  return { parsed: JSON.parse(res.content[0].text), raw: res.content[0].text };
};

(async () => {
  await db.init();
  await db.upsertUser(A, 'MCP A', 'enc-token-A', null); await db.upsertUser(B, 'MCP B', 'enc-token-B', null);
  for (const o of [A, B]) {
    await db.pool.query('DELETE FROM clients WHERE owner=$1', [o]); await db.pool.query('DELETE FROM ad_accounts WHERE owner=$1', [o]);
    await db.pool.query('DELETE FROM invoices WHERE owner=$1', [o]);
  }
  const today = sync.todayIn();
  const ca = await db.createClient(A, { name: 'A Shop', pages: ['112233445566'], type: 'both' });
  const ca2 = await db.createClient(A, { name: 'A Old', pages: ['A Old Page'] }); await db.updateClient(A, ca2.id, { archived: true });
  const cb = await db.createClient(B, { name: 'B Shop', pages: ['998877665544'], type: 'post' });
  await db.saveAccounts(A, [{ id: 'act_111', name: 'A Account', statusCode: 1, status: 'Active', balance: 12.5, amountSpent: 900, spendCap: 0, threshold: 50, currency: 'USD', timezone: 'Asia/Phnom_Penh', business: 'A BM', originalId: '5550001', card: 'VISA •••• 4242', token: 'EAAsecret' }]);
  await db.saveAccounts(A, [{ id: 'act_112', name: 'A Disabled', statusCode: 2, balance: 0, amountSpent: 10, currency: 'USD', timezone: 'Asia/Phnom_Penh' }]);
  await db.saveAccounts(B, [{ id: 'act_222', name: 'B Account', statusCode: 1, balance: 3, amountSpent: 5, currency: 'USD', timezone: 'Asia/Phnom_Penh' }]);
  await db.putEntry(A, today, ca.id, { post: { spend: 7.25, results: 14, resultType: 'message', ids: ['c1'] }, lives: { l1: { spend: 2.75, ids: ['c2'] } } });
  await db.putEntry(B, today, cb.id, { post: { spend: 99, results: 3, resultType: 'message', ids: ['c3'] } });
  await db.putRaw(A, today, [{ campaignId: 'c1', accountId: 'act_111', account: 'A Account', spend: 7.25 }, { campaignId: 'c2', accountId: 'act_111', account: 'A Account', spend: 2.75 }]);
  await db.putRaw(B, today, [{ campaignId: 'c3', accountId: 'act_222', account: 'B Account', spend: 99 }]);
  await db.pool.query(`INSERT INTO invoices (owner, client_id, number, date, data, total) VALUES ($1,$2,'MCP-1',$3,'{}',40), ($4,$5,'MCP-2',$3,'{}',70)`, [A, ca.id, today, B, cb.id]);
  await db.pool.end();

  // ---- OFF: key or user missing, key too short, unknown user → 404 for everyone ----
  for (const [label, extra] of [['no key', { WORKDESK_MCP_USER: A }], ['no user', { WORKDESK_MCP_KEY: KEY }],
    ['short key', { WORKDESK_MCP_KEY: 'short-key-1234567890', WORKDESK_MCP_USER: A }], ['unknown user', { WORKDESK_MCP_KEY: KEY, WORKDESK_MCP_USER: '3199999999' }]]) {
    const s = await boot(extra);
    try {
      const key = extra.WORKDESK_MCP_KEY || KEY;
      assert.strictEqual((await s.rpc('initialize', init, key)).status, 404, `${label}: off`);
      assert.strictEqual((await s.rpc('initialize', init, null)).status, 404, `${label}: off without a key too`);
    } catch (e) { console.error(s.log().slice(-2000)); throw e; } finally { s.stop(); }
  }

  // ---- ON ----
  const s = await boot({ WORKDESK_MCP_KEY: KEY, WORKDESK_MCP_USER: A });
  try {
    const { rpc } = s;
    const noKey = await rpc('initialize', init, null);
    assert.strictEqual(noKey.status, 401, 'no key'); assert.deepStrictEqual(noKey.body, { error: 'Unauthorized' });
    assert.strictEqual((await rpc('initialize', init, KEY + 'x')).status, 401, 'wrong key');
    assert.strictEqual((await rpc('initialize', init, 'Basic ' + KEY)).status, 401, 'not a Bearer key');
    assert.strictEqual((await rpc(null, null, KEY, 'GET')).status, 405, 'GET');
    assert.strictEqual((await rpc(null, null, KEY, 'DELETE')).status, 405, 'DELETE');

    const i = await rpc('initialize', init);
    assert.strictEqual(i.status, 200, JSON.stringify(i.body)); assert.strictEqual(i.body.result.serverInfo.name, 'boost-desk');
    const tl = await rpc('tools/list', {});
    assert.strictEqual(tl.status, 200);
    assert.deepStrictEqual(tl.body.result.tools.map((t) => t.name).sort(), ['list_ad_accounts', 'list_clients'], 'exactly two tools');

    // list_ad_accounts — with {} and with no arguments at all
    for (const args of [{}, undefined]) {
      const { parsed, raw } = await callTool(rpc, 'list_ad_accounts', args);
      assert.deepStrictEqual(Object.keys(parsed), ['accounts']);
      assert.deepStrictEqual(parsed.accounts.map((a) => a.ad_account_id).sort(), ['111', '112'], 'only A\'s accounts');
      for (const a of parsed.accounts) {
        for (const k of Object.keys(a)) assert.ok(ACCOUNT_FIELDS.includes(k), `unexpected account field ${k}`);
        assert.match(a.ad_account_id, /^\d+$/);
        assert.ok(['Active', 'Disabled', 'Unsettled', 'Restricted', 'Billing Hold'].includes(a.status) || typeof a.status === 'number');
      }
      const a = parsed.accounts.find((x) => x.ad_account_id === '111');
      assert.deepStrictEqual(a, { ad_account_id: '111', name: 'A Account', client_name: 'A Shop', status: 'Active', currency: 'USD', timezone: 'Asia/Phnom_Penh', balance: 12.5, threshold: 50, remain_threshold: 37.5, total_spent: 900, spent_today: 10, business_id: '5550001', bm_name: 'A BM' });
      assert.strictEqual(parsed.accounts.find((x) => x.ad_account_id === '112').status, 'Disabled');
      for (const bad of ['222', 'B Account', 'EAAsecret', '4242', 'enc-token', 'card', 'token']) assert.ok(!raw.includes(bad), `leaked ${bad}`);
    }

    // list_clients
    for (const args of [{}, undefined]) {
      const { parsed, raw } = await callTool(rpc, 'list_clients', args);
      assert.deepStrictEqual(Object.keys(parsed), ['clients']);
      assert.deepStrictEqual(parsed.clients.map((c) => c.client_name), ['A Shop'], 'only A\'s active clients');
      const c = parsed.clients[0];
      for (const k of Object.keys(c)) assert.ok(CLIENT_FIELDS.includes(k), `unexpected client field ${k}`);
      assert.strictEqual(c.client_id, ca.id);
      assert.strictEqual(c.page_url, 'https://www.facebook.com/112233445566');
      assert.strictEqual(c.spent_today, 10); assert.strictEqual(c.total_spent, 10);
      assert.strictEqual(c.messages, 14); assert.strictEqual(c.revenue, 40); assert.strictEqual(c.prev_revenue, 0);
      for (const bad of ['B Shop', '998877665544', 'A Old', 'telegram', 'enc-token']) assert.ok(!raw.includes(bad), `leaked ${bad}`);
    }
    console.log('workdeskMcp: auth, off switches, user filter and tool shapes pass');
  } catch (e) { console.error(e); console.error('--- server log ---\n' + s.log().slice(-3000)); process.exitCode = 1; } finally { s.stop(); }
})().catch((e) => { console.error(e); process.exit(1); });
