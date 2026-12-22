// Payments page redesign (owner, 22 Dec 2026 — «Payments (PM) · before / after» preview, approved «Live»).
const assert = require('assert');
const fs = require('fs');
const a = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8');
const h = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
const body = a.slice(a.indexOf('  function renderPayments() {'), a.indexOf('\n  }\n', a.indexOf('  function renderPayments() {')));
// groups by what to do next
assert.ok(body.includes("const group = stage === 'wait' ? 'wait' : stage === 'paid' ? 'paid' : days <= 0 ? 'now' : 'soon';"), 'now / coming up / waiting / paid');
// status says how late, not «Invoice ready»
assert.ok(!body.includes("'Invoice ready'"), 'no more «Invoice ready»');
assert.ok(body.includes('`Not sent · ${dayN(late)} late`') && body.includes('`No invoice · ${dayN(late)} late`') && body.includes('`Ready · send by ${short(x.due)}`'));
// Delete only on an invoice never sent or paid, and never on an ADS BOX one
assert.ok(body.includes("if (v && !v.sentAt && !v.paidAt && !v.abInv) it.push(`<hr><button type=\"button\" role=\"menuitem\" class=\"danger\" data-delinv="), 'Delete only unsent Boost Desk invoices');
assert.ok(!/Service fee removed — delete the invoice/.test(body), 'paid invoices are not asked to be deleted');
// a second invoice in the month asks first; flags for 2 invoices and a price that differs
assert.ok(body.includes('already has ${has.join(\', \')} this month. Make another invoice?'));
assert.ok(body.includes('invoices this month</b>') && body.includes('≠ price'));
// one next-step button + ⋯ menu
assert.ok(body.includes('<details class="pmore">') && body.includes("Check first"));
// cards and filter
for (const k of ['now', 'soon', 'wait', 'paid']) assert.ok(h.includes(`data-pf="${k}"`), 'card ' + k);
assert.ok(h.includes('id="payFilters"') && h.includes('id="payOtherCount"'));
console.log('payments page ok');
