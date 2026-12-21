// 19:00 PM reminder and 21:00 leaders scoreboard: internal Telegram text only.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const er = require('../src/eveningRemind');
const clients = [
  { name: 'A', level: 'ok', checked: true, report: 'sent', telegram: true },
  { name: 'B', level: 'warn', checked: false, report: 'due', telegram: true },
  { name: 'C', level: 'warn', checked: false, report: 'due', telegram: false }, // no group: can't be sent, not listed
  { name: 'D', level: 'idle', checked: false, report: '', telegram: true },
];
const n = er.numbers(clients, [{ kind: 'setup-price' }, { kind: 'unpaid' }, { kind: 'unpaid' }, { kind: 'report' }]);
assert.deepStrictEqual([n.active, n.unchecked.length, n.reports, n.sent, n.due.length, n.noPrice, n.unpaid], [3, 2, 3, 1, 1, 1, 2]);
const t = er.pmText(n, 'https://x');
assert.ok(t.includes('19:00') && t.includes('មិនទាន់ផ្ញើ 1') && t.includes('Checked 2 / 3') && t.includes('https://x/projectmanager#reports'));
assert.strictEqual(er.pmText(er.numbers([{ name: 'A', level: 'ok', checked: true, report: 'sent', telegram: true }], []), 'https://x'), null, 'nothing left: no message');
const L = er.leaderText([{ name: 'Sokhy', n }, { name: 'Idle', n: er.numbers([], []) }], '2026-12-11');
assert.ok(L.includes('Sokhy: Report 1/3 · Checked 1/3') && L.includes('សរុប៖ Report 1/3 (33%)') && !L.includes('Idle'));
assert.strictEqual(er.leaderText([], '2026-12-11'), null);
console.log('eveningRemind ok');
