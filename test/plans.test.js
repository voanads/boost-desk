// «ផែនការ & Template» T1–T6 (owner, 16 Dec 2026): periods, % colours, T3 / T4 / T5 maths, clean data, routes read only for Admin
const assert = require('assert');
const fs = require('fs');
const P = require('../public/assets/plans.js');

assert.deepStrictEqual(P.ORDER, ['T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
// periods
assert.strictEqual(P.weekOf('2026-12-16'), '2026-W51');
assert.deepStrictEqual(P.weekDays('2026-W51'), { from: '2026-12-14', to: '2026-12-18' });
assert.strictEqual(P.weekOf('2027-01-01'), '2026-W53');
assert.ok(P.validPeriod('month', '2026-12') && !P.validPeriod('month', '2026-13'));
assert.ok(P.validPeriod('week', '2026-W51') && !P.validPeriod('week', '2026-51'));
assert.ok(P.validPeriod('day', '2026-12-16') && !P.validPeriod('day', '2026-12-16; drop'));
assert.strictEqual(P.periodOf('month', '2026-12-16'), '2026-12');
// colours: green ≥100, yellow 80–99, red <80
assert.strictEqual(P.tone(100), 'ok'); assert.strictEqual(P.tone(80), 'warn'); assert.strictEqual(P.tone(79.9), 'bad'); assert.strictEqual(P.tone(null), '');
assert.strictEqual(P.pctOf('$3,000', '3000'), 100); assert.strictEqual(P.pctOf('', '3000'), null); assert.strictEqual(P.pctOf('5', '0'), null);
// T1 % per row
assert.strictEqual(P.calc('T1', { grid: { renew: { target: '3000', result: '2400' } } }).pct.renew, 80);
// T3 same-day close % = closed ÷ all
const t3 = P.calc('T3', { rows: { issues: [{ issue: 'a', closed: 'yes' }, { issue: 'b', closed: 'no' }, { issue: 'c', closed: 'yes' }, {}] } }).summary[0];
assert.strictEqual(t3.value, '2 / 3'); assert.strictEqual(t3.pct, 67);
// T4 retention = renewed ÷ existing
assert.strictEqual(P.calc('T4', { nums: { existing: '20', renewed: '18' } }).summary[0].pct, 90);
// T5 score = % × weight, weights total 100
const t5 = P.calc('T5', { rows: { kpi: [{ target: '100', actual: '90', weight: '50' }, { target: '10', actual: '12', weight: '50' }] } });
assert.strictEqual(t5.summary[0].pct, 105); assert.strictEqual(t5.weight, 100); assert.strictEqual(t5.summary[1].warn, false);
assert.strictEqual(P.calc('T5', { rows: { kpi: [{ target: '1', actual: '1', weight: '60' }] } }).summary[1].warn, true);
assert.strictEqual(P.KPI_DEFAULTS.PM.reduce((t, r) => t + r[3], 0), 100); assert.strictEqual(P.KPI_DEFAULTS.MB.reduce((t, r) => t + r[3], 0), 100);
// clean keeps only the template's fields, cuts long text, caps rows
const c = P.clean('T2', { head: { team: 'x', evil: 'y' }, rows: { tasks: Array.from({ length: 9 }, () => ({ action: 'z'.repeat(500), hack: 1 })) } });
assert.strictEqual(c.head.evil, undefined); assert.strictEqual(c.rows.tasks.length, 5); assert.strictEqual(c.rows.tasks[0].action.length, 300); assert.strictEqual(c.rows.tasks[0].hack, undefined);
assert.strictEqual(P.clean('T4', { rows: { clients: [{ weekly: 'on' }] } }).rows.clients[0].weekly, true);
// routes: Admin can only read; no Telegram, nothing to clients
const r = fs.readFileSync(__dirname + '/../src/routes/plans.js', 'utf8'), s = fs.readFileSync(__dirname + '/../src/plans.js', 'utf8');
assert.ok(r.includes("api.put('/plans/:t/:period', (req, res) => res.status(403)"), 'PM/MB read only');
assert.ok(r.includes("api.put('/admin/plans/form/:t/:period', adminOnly"), 'Admin fills');
assert.ok(r.includes("LEADER_SEATS = ['CEO', 'CMO', 'COO']") && r.includes('!LEADER_SEATS.includes('), 'only the PM teams');
assert.ok(!/telegram|sendMessage/i.test(r + s));
assert.ok(s.includes('UNIQUE (owner_key, template, period)'));
console.log('plans ok');
