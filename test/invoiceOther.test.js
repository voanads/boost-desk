// One-off invoices (owner, 22 Dec 2026): customers in neither Boost Desk nor ADS BOX — PM and Admin, Paid marked here.
const assert = require('assert');
const fs = require('fs');
const r = fs.readFileSync(__dirname + '/../src/routes/invoices.js', 'utf8');
assert.ok(r.includes("mountOther('/invoices/other', null, false)"), 'PM route');
assert.ok(r.includes("mountOther('/admin/invoices/other', adminOnly, true)"), 'Admin route behind adminOnly');
assert.ok(r.includes('clientId: ONE_OFF') && r.includes('oneOff: true'), 'saved with client 0 + oneOff');
assert.ok(r.includes("const isOneOff = (inv) => !!(inv && inv.clientId === ONE_OFF && inv.oneOff)"), 'only one-off invoices reachable');
assert.ok(r.includes("error: 'Type the customer name.'"), 'customer name required');
assert.ok(r.includes('chatOk(req, chat)'), 'send only to an allowed group');
// the other routes must come before /invoices/:id style routes are irrelevant (different lengths), but /invoices/other POST must exist
assert.ok(/api\.post\(base, \.\.\.g/.test(r));
const s = fs.readFileSync(__dirname + '/../server.js', 'utf8');
assert.ok(s.includes("require('./src/routes/invoices')(null, api, { adminOnly, isDay, isFull, wrap })"));
const cs = fs.readFileSync(__dirname + '/../src/routes/client-status.js', 'utf8');
assert.ok(cs.includes("owner LIKE 'g:%'") && cs.includes('oneOff: !!(i.clientId === 0 && i.oneOff)'), 'Admin list shows one-offs');
const a = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8');
assert.ok(a.includes('async function openOtherInvoice(opts)') && a.includes("id=\"apOONew\"") && a.includes("$('payOONew')"));
assert.ok(a.includes('!(v.clientId === 0 && v.oneOff)'), 'one-offs not shown as «Removed client»');
console.log('invoice other ok');
