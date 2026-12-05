// ADS BOX pay dates: which send is due, which client, the PM's list and the words sent. No database needed.
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const AB = require('../src/adsBox');

// 3 sends: pay date (0–6 days), 7 days late (7–13), 14 days late (14–20); nothing before the pay date or after 20 days
assert.deepStrictEqual([-1, 0, 6, 7, 13, 14, 20, 21].map(AB.stageFor), [null, 1, 1, 2, 2, 3, 3, null]);

const bill = (o = {}) => ({ state: 'open', invoice_id: 5, pay_date: '2026-12-01', sent: {}, ...o });
assert.strictEqual(AB.pendingStage(bill(), '2026-12-01'), 1);
assert.strictEqual(AB.pendingStage(bill({ sent: { 1: { at: 'x' } } }), '2026-12-05'), null);    // send 1 done, send 2 not yet
assert.strictEqual(AB.pendingStage(bill({ sent: { 1: { at: 'x' } } }), '2026-12-08'), 2);
assert.strictEqual(AB.pendingStage(bill(), '2026-12-09'), 2);                                    // send 1 missed → send 2, not both
assert.strictEqual(AB.pendingStage(bill({ sent: { 1: {}, 2: {} } }), '2026-12-15'), 3);
assert.strictEqual(AB.pendingStage(bill({ state: 'paid' }), '2026-12-01'), null);                // paid in ADS BOX → never
assert.strictEqual(AB.pendingStage(bill({ invoice_id: null }), '2026-12-01'), null);

// matching: the ADS BOX code first, else the only client with that Page / name (not one that has another code)
const clients = [
  { id: 1, name: 'DC Shop', pages: ['DC Shop KH'], service: { adsBox: 'NSK104' } },
  { id: 2, name: 'Mony Cosmetic', pages: ['Mony Cosmetic Official'], service: {} },
  { id: 3, name: 'Twin A', pages: ['Twin'], service: {} }, { id: 4, name: 'Twin B', pages: ['Twin'], service: {} },
];
assert.strictEqual(AB.matchClient({ team_code: 'nsk104', page: 'other' }, clients).client.id, 1);
assert.strictEqual(AB.matchClient({ team_code: 'NSK200', page: 'Mony cosmetic official' }, clients).client.id, 2);
assert.strictEqual(AB.matchClient({ team_code: 'NSK200', page: 'Mony cosmetic official' }, clients).how, 'page');
assert.strictEqual(AB.matchClient({ team_code: 'NSK201', page: 'Twin' }, clients).client, null);       // two clients: nobody guesses
assert.strictEqual(AB.matchClient({ team_code: 'NSK202', page: 'DC Shop KH' }, clients).client, null); // DC Shop has another code
assert.strictEqual(AB.matchClient({ team_code: '', customer: 'Nobody' }, clients).client, null);

// the PM's list: sends grouped by time, customers with no group listed apart
const t = AB.listText('Dara', [
  { bill: { customer: 'Chantha Fashion', price: 200, invoice_no: 'IN26-1620' }, stage: 1, client: { name: 'Chantha', telegram: '-1001' } },
  { bill: { customer: 'Sokha Beauty', price: 150, invoice_no: 'IN26-1606' }, stage: 2, client: { name: 'Sokha', telegram: '-1002' } },
  { bill: { customer: 'Lucky Shop', price: 180, invoice_no: 'IN26-1630' }, stage: 1, client: { name: 'Lucky', telegram: '' } },
]);
assert.ok(t.includes('3 នាក់ · $530.00'));
assert.ok(t.includes('🧾 ដង 1 · ដល់ថ្ងៃបង់ (1)\n• Chantha Fashion · $200.00 · IN26-1620'));
assert.ok(t.includes('⏰ ដង 2 · ហួស 7 ថ្ងៃ (1)'));
assert.ok(t.includes('⚠️ មិនទាន់ភ្ជាប់គ្រុប Telegram (1)'));
assert.ok(AB.listText('Dara', [], true).startsWith('⏰ នៅមិនទាន់ផ្ញើ'));

// the words: send 1 = the account's message, sends 2 and 3 = the 7- / 14-day reminders with the invoice number
const inv = { number: 'IN26-1606', date: '2026-11-29', customer: 'Sokha', total: 150, items: [{ description: 'Page', qty: 1, price: 150 }] };
assert.strictEqual(AB.caption(1, inv, '2026-11-29', 'Hi {customer}, {date}, ${total}'), 'Hi Sokha, 29/11/2026, $150');
assert.ok(AB.caption(2, inv, '2026-11-29', '').includes('វិក្កយបត្រលេខ IN26-1606 ($150) ដែលត្រូវបង់ថ្ងៃទី 29/11/2026 បានហួស 7 ថ្ងៃហើយ'));
assert.ok(AB.caption(3, inv, '2026-11-29', '').includes('បានហួសថ្ងៃបង់ 14 ថ្ងៃហើយ'));

// ADS BOX invoices: paid follows ADS BOX; the link opens the customer by code
assert.strictEqual(AB.isAdsBoxInvoice({ adsBox: { line: 'x', code: 'NSK104' } }), true);
assert.strictEqual(AB.isAdsBoxInvoice({}), false);
assert.ok(AB.slipUrl({ adsBox: { line: 'x', code: 'NSK104' } }).endsWith('/customers?month=all&q=NSK104'));
assert.strictEqual(AB.on(), false);   // off without ADS_BOX_KEY
console.log('adsBox ok');
