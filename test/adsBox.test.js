// Ads Box → draft invoices: matching Ads Box customers to clients, and the invoice made. No database needed.
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const A = require('../src/adsBox');

const L = (n) => `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`;
const row = (n, o = {}) => ({ line_id: L(n), customer_no: 100 + n, team_code: null, customer: 'Cust ' + n, page: 'Page ' + n, service: 'Boost Live',
  service_start: '2026-12-04', service_end: '2027-01-03', pay_date: '2026-12-04', price: 120, currency: 'USD', ...o });
const client = (id, o = {}) => ({ id, owner: 'pm' + id, name: 'Client ' + id, pages: [], archived: false, service: {}, telegram: '-100' + id, ...o });

// the Page name matches whatever the spacing and case
assert.strictEqual(A.norm(' Kaka Online-Shop II '), A.norm('kaka online shop ii'));
assert.strictEqual(A.norm('ហាង លក់'), 'ហាងលក់');

const clients = [
  client(1, { pages: ['Kaka Online Shop II'] }),                          // by Page
  client(2, { name: 'Double Horse Plywood' }),                            // by the client's own name
  client(3, { pages: ['Same Page'] }), client(4, { pages: ['same page'] }), // two clients with one Page → not guessed
  client(5, { pages: ['Coded Page'], service: { adsBoxCode: 'RVN125' } }), // by code
  client(6, { pages: ['Old Page'], archived: true }),                      // archived → never
  client(7, { pages: ['Other Code Page'], service: { adsBoxCode: 'EKM999' } }), // has another customer's code → not by Page
  client(8, { pages: ['123456789012'] }),                                  // a Page id is not a name
];
const r = A.match([
  row(1, { page: 'kaka online shop II' }),
  row(2, { page: 'Double Horse Plywood' }),
  row(3, { page: 'Same Page' }),
  row(4, { team_code: 'RVN125', page: 'Something else' }),
  row(5, { page: 'Old Page' }),
  row(6, { page: 'Other Code Page', team_code: 'VSC108' }),
  row(7, { page: '123456789012' }),
  row(8, { customer_no: 555, page: 'x' }),
], [...clients, client(9, { service: { adsBoxCode: '555' } })]);
const hit = Object.fromEntries(r.hits.map((h) => [h.row.line_id, [h.client.id, h.by]]));
assert.deepStrictEqual(hit[L(1)], [1, 'page']);
assert.deepStrictEqual(hit[L(2)], [2, 'page']);
assert.deepStrictEqual(hit[L(4)], [5, 'code']);
assert.deepStrictEqual(hit[L(8)], [9, 'code']);        // the customer number works as a code too
const miss = Object.fromEntries(r.misses.map((m) => [m.row.line_id, m.why]));
assert.strictEqual(miss[L(3)], 'many');
assert.strictEqual(miss[L(5)], 'none');
assert.strictEqual(miss[L(6)], 'none');
assert.strictEqual(miss[L(7)], 'none');
assert.deepStrictEqual(r.misses.find((m) => m.why === 'many').clients, ['Client 3', 'Client 4']);

// rows that cannot become an invoice
assert.strictEqual(A.unusable(row(1)), '');
assert.strictEqual(A.unusable(row(1, { price: null })), 'price');
assert.strictEqual(A.unusable(row(1, { price: 0 })), 'price');
assert.strictEqual(A.unusable(row(1, { currency: 'KHR' })), 'currency');
assert.strictEqual(A.unusable(row(1, { line_id: 'x' })), 'bad');
assert.strictEqual(A.unusable(row(1, { pay_date: null })), 'bad');

// the invoice: Ads Box's price and period; the client's saved bill-to details win
let inv = A.build(row(1, { team_code: 'RVN125', price: '125.5' }), client(1));
assert.strictEqual(inv.clientId, 1);
assert.strictEqual(inv.date, '2026-12-04');
assert.strictEqual(inv.total, 125.5);
assert.deepStrictEqual(inv.data.items, [{ description: 'Boost Live (2026-12-04 → 2027-01-03)', qty: 1, price: 125.5 }]);
assert.strictEqual(inv.data.customer, 'Cust 1');
assert.strictEqual(inv.data.company, 'Page 1');
assert.deepStrictEqual(inv.data.adsBox, { line: L(1), code: 'RVN125', payDate: '2026-12-04' });
inv = A.build(row(1), client(1, { service: { customer: 'Mr A', company: 'Shop A', phone: '012', description: 'សេវាកម្មគ្រប់គ្រង Page' } }));
assert.strictEqual(inv.data.customer, 'Mr A');
assert.strictEqual(inv.data.company, 'Shop A');
assert.strictEqual(inv.data.phone, '012');
assert.strictEqual(inv.data.items[0].description, 'សេវាកម្មគ្រប់គ្រង Page (2026-12-04 → 2027-01-03)');

// the messages
const pm = A.pmText('Ni', [{ number: 'IN26-1700', client: 'CC', total: 120, payDate: '2026-12-04', noGroup: true }]);
assert.ok(pm.includes('IN26-1700 · CC · $120.00') && pm.includes('មិនទាន់មានក្រុម Telegram') && pm.includes('#payments'));
const mt = A.missText([{ row: row(3, { team_code: 'VSC108' }), why: 'many', clients: ['Client 3', 'Client 4'] }]);
assert.ok(mt.includes('VSC108 · Cust 3 · Page 3 · $120.00') && mt.includes('Client 3, Client 4'));

// the request to Ads Box: key in the header, errors in plain words
process.env.ADS_BOX_KEY = 'k'.repeat(40); process.env.ADS_BOX_URL = 'https://adsbox.test/';
(async () => {
  let seen;
  const rows = await A.fetchDue('2026-12-04', async (u, o) => { seen = { u, o }; return { ok: true, status: 200, json: async () => ({ rows: [row(1)] }) }; });
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(seen.u, `https://adsbox.test/api/integrations/boost-desk/due?day=2026-12-04&back=${A.BACK}`);
  assert.strictEqual(seen.o.headers.authorization, 'Bearer ' + 'k'.repeat(40));
  await assert.rejects(A.fetchDue('2026-12-04', async () => ({ ok: false, status: 401 })), /same as BOOST_DESK_KEY/);
  await assert.rejects(A.fetchDue('2026-12-04', async () => ({ ok: false, status: 503 })), /no BOOST_DESK_KEY/);
  await assert.rejects(A.fetchDue('2026-12-04', async () => ({ ok: true, status: 200, json: async () => ({}) })), /unexpected/);
  assert.strictEqual(A.configured(), true);
  console.log('adsBox tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
