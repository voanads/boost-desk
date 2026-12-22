// Owner, 13 Dec 2026: «Paid» is kept in ADS BOX only — no 09:10 invoice reminders, no Mark paid buttons, no unpaid to-dos.
const assert = require('assert');
const fs = require('fs');
const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8');
assert.ok(!/every\('Invoice reminders'/.test(read('src/jobs.js')), 'the 09:10 invoice reminder job is off');
assert.ok(/const UNPAID_OFF = true/.test(read('src/pm.js')), 'Boost Desk invoices are not to-dos as unpaid');
const app = read('public/assets/app.js');
// Owner, 22 Dec 2026: the exception — invoices for another customer (not in ADS BOX) are marked paid in Boost Desk.
// Every 'Mark paid' left in app.js must sit on a one-off invoice button (data-oopaid / data-apoopaid / #invPaid).
const markLines = app.split('\n').filter((l) => /'Mark paid'/.test(l));
assert.ok(markLines.every((l) => /data-oopaid|data-apoopaid|id="invPaid"/.test(l)), 'Mark paid only on one-off invoices');
assert.ok(!/data-appaid="/.test(app), 'no ✓ Paid button in Admin › Payments');
assert.ok(/unpaid: await adsBoxDue\(user\)/.test(read('src/routes/auto-report-handoff.js')), 'PM Dashboard ⑥ reads ADS BOX');
console.log('noPaid ok');
