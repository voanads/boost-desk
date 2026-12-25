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
// one PM only (owner, 22 Dec 2026: «so PMs of different teams don't mix up customers»)
const users = [{ fb_id: 'pmA', name: 'Noun Ni', clients: 40 }, { fb_id: 'pmB', name: 'Run Vannak', clients: 37 }, { fb_id: 'own1', name: 'Van Chivoan', clients: 2 }, { fb_id: 'own2', name: 'Van Chivoan', clients: 0 }];
assert.strictEqual(X.issuerOwner('Nuon Ni', users), 'pmA', 'one letter swapped in ADS BOX still finds the PM');
assert.strictEqual(X.issuerOwner('run vannak', users), 'pmB', 'case and spaces do not matter');
assert.strictEqual(X.issuerOwner('Van Chivoan', users), 'own1', 'two logins with one name: the one with clients');
assert.strictEqual(X.issuerOwner('Phat Sophy', users), '', 'Sales (not a Boost Desk user) → nobody');
assert.strictEqual(X.issuerOwner('Noun', users), '', 'too short to guess');
assert.deepStrictEqual(X.whoFor({ team_code: 'NSK9', issued_by_name: 'Run Vannak' }, clients, users), { owner: 'pmA', how: 'team' }, 'team code first');
assert.deepStrictEqual(X.whoFor({ team_code: '', issued_by_name: 'Run Vannak' }, clients, users), { owner: 'pmB', how: 'issuer' }, 'then who made it');
assert.deepStrictEqual(X.whoFor({ team_code: '', issued_by_name: 'Yen Sandy' }, clients, users), { owner: '', how: '' }, 'made by Sales → Admin picks');
const rows = [
  { id: 'n1', client_id: null, assigned: 'pmA', invoice_date: '2026-12-20', invoice_no: 'IN26-1' },
  { id: 'n2', client_id: null, assigned: 'pmB', invoice_date: '2026-12-21', invoice_no: 'IN26-2' },
  { id: 'n3', client_id: null, assigned: null, invoice_date: '2026-12-22', invoice_no: 'IN26-3' },
  { id: 'n4', client_id: 1, owner: 'pmA', assigned: 'pmA', invoice_date: '2026-12-22', invoice_no: 'IN26-4' },
  { id: 'n5', client_id: null, assigned: null, owner: 'pmB', invoice_date: '2026-12-22', invoice_no: 'IN26-5' },
  { id: 'n6', client_id: null, assigned: 'pmA', invoice_date: '2026-12-22', invoice_no: 'IN26-6' },
];
assert.deepStrictEqual(X.newCustomersFor('pmA', rows).map((r) => r.id), ['n6', 'n1'], 'only the ones given to this PM, newest first; not-given and linked ones left out');
assert.deepStrictEqual(X.newCustomersFor('pmB', rows).map((r) => r.id), ['n5', 'n2'], 'one this PM already sent stays theirs');
assert.deepStrictEqual(X.newCustomersFor('pmC', rows), [], 'a PM of another team sees none of them');
assert.ok(src.includes("CASE WHEN assigned_how='admin' THEN assigned ELSE nullif($3,'') END"), 'an Admin\'s choice is never overwritten by the next read');
const rt = fs.readFileSync(__dirname + '/../src/routes/invoices.js', 'utf8');
assert.ok(rt.includes("api.post('/admin/adsbox-invoices/:id/assign', adminOnly"), 'Admin / COO gives it to a PM');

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
// owner, 22 Dec 2026: «once it is made in ADS BOX, Boost Desk cannot make a new one — only Edit (in ADS BOX)»
assert.ok(r.includes("already has ${ab.number} from ADS BOX this month — edit it in ADS BOX"), 'server refuses a second invoice for that client and month');
const appJs = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8');
assert.ok(appJs.includes("if (x.fee && v && !ab) it.push("), 'no «another invoice» on a client whose invoice came from ADS BOX');
assert.ok(appJs.includes("'/invoices?q=' + encodeURIComponent(v.number)"), 'Edit opens that invoice on ADS BOX\'s Invoices page');
// owner, 25 Dec 2026: an invoice a PM made never waits for Admin — a number clash is copied and flagged, not held back
assert.ok(!src.includes("is already used by a Boost Desk invoice"), 'no more holding back on a number clash');
assert.ok(src.includes('numberClash = { client:') && src.includes("...(numberClash ? { numberClash } : {})"), 'the copy carries the clash');
assert.ok(!appJs.includes('is used twice</b>'), 'owner: Boost Desk numbers are not used, so no clash warning for PMs');
console.log('adsBoxInvoices ok');
