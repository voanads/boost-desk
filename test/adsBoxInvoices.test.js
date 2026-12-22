// Invoices made in ADS BOX → Boost Desk (owner, 22 Dec 2026): since cursor, no duplicates, cancelled, matching, «New customers».
const assert = require('assert');
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const fs = require('fs');
const X = require('../src/adsBoxInvoices');

// ---- since cursor ----
const page = (n) => Array.from({ length: n }, (_, i) => ({ id: 'id' + i, changed_at: '2026-12-22T00:00:0' + (i % 10) }));
assert.deepStrictEqual(X.nextCursor('', { invoices: page(200), next_since: 'c1' }, 200), { since: 'c1', more: true }, 'full page → read again at once');
assert.deepStrictEqual(X.nextCursor('c1', { invoices: page(3), next_since: 'c2' }, 200), { since: 'c2', more: false }, 'short page → stop');
assert.deepStrictEqual(X.nextCursor('c2', { invoices: [], next_since: '' }, 200), { since: 'c2', more: false }, 'no next_since → keep the old one');
assert.deepStrictEqual(X.nextCursor('c3', { invoices: page(200), next_since: 'c3' }, 200), { since: 'c3', more: false }, 'same cursor back → no endless loop');
assert.deepStrictEqual(X.nextCursor('c4', null, 200), { since: 'c4', more: false }, 'nothing back → keep');
const src = fs.readFileSync(__dirname + '/../src/adsBoxInvoices.js', 'utf8');
// the cursor is saved only after its page is stored, and a failed call keeps it
assert.ok(/for \(const r of dedupe\(res\.invoices \|\| \[\]\)\) \{ await upsert\(r, ctx\); got\+\+; \}\s*const n = nextCursor\(since, res\);\s*since = n\.since;\s*await db\.setSetting\(SETTING/.test(src), 'cursor saved after the page');
assert.ok(/catch \(e\) \{[^}]*ADS BOX asleep or down: the cursor stays/.test(src), 'failure keeps the cursor');
assert.ok(src.includes('since=${encodeURIComponent(since)}&limit=${LIMIT}'), 'list called with since + limit');

// ---- no duplicates ----
const d = X.dedupe([{ id: 'a', invoice_no: 'IN26-1', changed_at: '2026-12-22T01:00:00Z', total: 10 }, { id: 'a', invoice_no: 'IN26-1', changed_at: '2026-12-22T02:00:00Z', total: 12 }, { id: 'b', changed_at: '1' }, { invoice_no: 'no id' }]);
assert.strictEqual(d.length, 2, 'one per ADS BOX id, rows without id dropped');
assert.strictEqual(d.find((r) => r.id === 'a').total, 12, 'the latest change wins');
assert.ok(src.includes('ON CONFLICT (id) DO UPDATE'), 'kept once per id in the table');
assert.ok(src.includes("SELECT id, owner FROM invoices WHERE data->>'abInv' = $1"), 'the Boost Desk copy is made once per id');
assert.ok(src.includes("if (old && String(old.changed_at) > String(r.changed_at)) return 'older'"), 'an older copy never overwrites a newer one');
assert.ok(/r\.invoice_no \|\| \('ADS-'/.test(src) && !/nextInvoiceNumber/.test(src), 'ADS BOX number used, Boost Desk makes no new number');

// ---- void / paid ----
const n = X.normInvoice({ id: 'v1', invoice_no: 'IN26-1723', invoice_date: '2026-12-22', total: '50', deposit: '20', void: true, paid: 'yes', lines: [{ description: 'Boost', qty: 1, unit_price: 50, amount: 50 }] });
assert.strictEqual(n.void, true); assert.strictEqual(n.paid, false, 'paid only when exactly true');
assert.strictEqual(n.balance, 30, 'balance = total - deposit when missing');
assert.strictEqual(X.toSend(n), false, 'cancelled → not to send');
assert.strictEqual(X.toSend({ ...n, void: false, paid: true }), false, 'paid → not to send');
assert.strictEqual(X.toSend({ ...n, void: false, paid: false }), true);
assert.strictEqual(X.mirrorData(n).void, true, 'the copy is marked cancelled');
assert.ok(src.includes("if (r.void) return old ? 'void' : 'new-void'"), 'a cancelled one is never matched');
assert.ok(src.includes("if (r.void) throw Object.assign(new Error('This invoice was cancelled in ADS BOX — not sent.')"), 'never sent when cancelled');
assert.ok(src.includes("if (r.paid) throw Object.assign(new Error('ADS BOX already has this invoice paid — not sent.')"), 'never sent when paid');

// ---- matching: line_id, then customer_no, then team code, then Page ----
const clients = [
  { owner: 'pmA', id: 1, name: 'Shop One', pages: ['Shop One Page'], service: { adsBox: 'NSK104' } },
  { owner: 'pmA', id: 2, name: 'Rose', pages: ['Rose Beauty'], service: {} },
  { owner: 'pmB', id: 3, name: 'Moon', pages: ['Moon Store'], service: { adsBox: 'RVN201' } },
];
const ctx = { clients, lines: { L1: { owner: 'pmB', client_id: 3 } }, nos: { C9: { owner: 'pmA', client_id: 2 } } };
const base = X.normInvoice({ id: 'x', team_code: 'NSK104', page: 'Rose Beauty', customer_no: 'C9', line_id: 'L1' });
assert.deepStrictEqual([X.pickClient(base, ctx).client.id, X.pickClient(base, ctx).how], [3, 'line'], 'line_id first');
assert.deepStrictEqual([X.pickClient({ ...base, line_id: null }, ctx).client.id, X.pickClient({ ...base, line_id: null }, ctx).how], [2, 'customer_no'], 'then customer_no');
assert.deepStrictEqual(X.pickClient({ ...base, line_id: null, customer_no: null }, ctx).how, 'team_code', 'then team code');
assert.strictEqual(X.pickClient({ ...base, line_id: null, customer_no: null }, ctx).client.id, 1);
assert.deepStrictEqual([X.pickClient({ ...base, line_id: null, customer_no: null, team_code: '' }, ctx).client.id, X.pickClient({ ...base, line_id: null, customer_no: null, team_code: '' }, ctx).how], [2, 'page'], 'then Page');
assert.strictEqual(X.pickClient(X.normInvoice({ id: 'y', page: 'Nobody', customer_name: 'New one' }), ctx).client, null, 'no match → new customer');

// ---- «New customers» section ----
assert.strictEqual(X.teamOwner('NSK999', clients), 'pmA', 'code prefix → that PM');
assert.strictEqual(X.teamOwner('ZZZ1', clients), '', 'unknown team → nobody in particular');
const rows = [
  { id: 'n1', client_id: null, team_code: 'NSK500', invoice_date: '2026-12-20', invoice_no: 'IN26-1' },
  { id: 'n2', client_id: null, team_code: 'RVN500', invoice_date: '2026-12-21', invoice_no: 'IN26-2' },
  { id: 'n3', client_id: null, team_code: '', invoice_date: '2026-12-22', invoice_no: 'IN26-3' },
  { id: 'n4', client_id: 1, owner: 'pmA', team_code: 'NSK104', invoice_date: '2026-12-22', invoice_no: 'IN26-4' },
  { id: 'n5', client_id: null, owner: 'pmB', team_code: 'NSK600', invoice_date: '2026-12-22', invoice_no: 'IN26-5' },
];
assert.deepStrictEqual(X.newCustomersFor('pmA', rows, clients).map((r) => r.id), ['n3', 'n1'], 'their team + no team, newest first; matched and others\' left out');
assert.deepStrictEqual(X.newCustomersFor('pmB', rows, clients).map((r) => r.id), ['n5', 'n3', 'n2'], 'one a PM already sent stays theirs (same day: higher number first)');

// ---- the rest of Boost Desk ----
const ab = fs.readFileSync(__dirname + '/../src/adsBox.js', 'utf8');
assert.ok(ab.includes("data ? 'abInv' AND NOT coalesce((data->>'void')::boolean, false)"), 'no Boost Desk pay-date draft when ADS BOX made one this month');
assert.ok(ab.includes("(data#>>'{adsBox,line}' IS NULL AND to_char(date,'YYYY-MM') = $4)"), 'an invoice tied to another sale does not cover this one');
assert.ok(src.includes("CASE WHEN $3 <> '' THEN line_id=$3 ELSE to_char(pay_date,'YYYY-MM')=$4 END"), 'takes over only its own sale\'s bill');
const r = fs.readFileSync(__dirname + '/../src/routes/invoices.js', 'utf8');
assert.ok(r.includes("api.post('/adsbox-invoices/:id/send'") && r.includes("api.post('/adsbox-invoices/:id/link'"), 'New customers: send / link');
assert.ok(r.includes('if (inv.abInv) {   // made in ADS BOX'), 'Send on an ADS BOX invoice uses ADS BOX\'s file');
assert.ok(src.includes("if (r.line_id) await tellAdsBox(r, v)") && src.includes("reported: !r.line_id"), 'ADS BOX told only when line_id is known');
const jobs = fs.readFileSync(__dirname + '/../src/jobs.js', 'utf8');
assert.ok(jobs.includes("every('ADS BOX invoices', '*/5 * * * *'"), 'every 5 minutes');
assert.ok(src.includes("await bumpSeq(r.invoice_no);   // every ADS BOX number"), 'every ADS BOX number moves Boost Desk\'s running number');
console.log('adsBoxInvoices ok');
