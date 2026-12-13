// «ស្ថានភាពភ្ញៀវ PM» Telegram texts (owner, 11 Dec 2026): PM 09:40 to-do, leaders 17:00 summary, instant help request.
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const fs = require('fs');
const R = require('../src/pmClientsRemind');
const row = (x) => ({ name: 'A', code: 'C1', group: 'over', daysLeft: -3, pm: 'PM One', client: { ownerName: 'Kim' }, work: { level: 'weak' }, note: null, ...x });
const v = { rows: [row({}), row({ name: 'B', group: 'week', daysLeft: 5, work: { level: 'good' }, note: { action: 'call', follow: '2026-12-11', help: 'ចង់ឲ្យ OM ជួយ' } }), row({ name: 'C', group: 'ok', daysLeft: 20 })],
  bdClients: [{ spend: 10, adsBox: [] }, { spend: 0, adsBox: [] }, { spend: 5, adsBox: [{}] }] };
const pm = R.pmText('Kim', v, '2026-12-11');
assert.ok(pm.includes('មិនទាន់មានសកម្មភាព (1)') && pm.includes('• A · C1 · ហួស 3 ថ្ងៃ · ⚠ ការងារខ្សោយ'), 'late, no action, weak work');
assert.ok(pm.includes('ដល់ថ្ងៃតាមដាន (1)') && pm.includes('• B — call'), 'follow-up due today');
assert.ok(pm.includes('មិនភ្ជាប់ ADS BOX: 1'), 'only clients boosting this month count');
assert.strictEqual(R.pmText('Kim', { rows: [row({ group: 'ok' })], bdClients: [] }, '2026-12-11'), '', 'nothing to do → no message');
const ld = R.leaderText(v);
assert.ok(ld.includes('🔴🟠 មានសកម្មភាព 1 / 2 (50%)') && ld.includes('⏳ Kim · 1/2 · ⚠ ហានិភ័យទ្វេ 1'), 'per PM with double risk');
assert.ok(ld.includes('🆘 ត្រូវការជំនួយ (1)') && ld.includes('• B (Kim) — ចង់ឲ្យ OM ជួយ · call'));
assert.ok(R.helpText('A · C1', { help: 'ចង់ឲ្យ CEO ជួយ', real: 'ចង់ឈប់', action: 'meet' }, 'Kim').startsWith('🆘 Kim ចង់ឲ្យ CEO ជួយ\nភ្ញៀវ: A · C1\nស្ថានភាព: ចង់ឈប់'));
const jobs = fs.readFileSync(__dirname + '/../src/jobs.js', 'utf8');
// owner, 13 Dec 2026: these messages now ride in the one 13:00 PM and 17:00 leaders messages (src/shiftRemind.js)
assert.ok(jobs.includes("require('./shiftRemind').runPm") && jobs.includes("require('./shiftRemind').runLeaders"));
const shift = require('fs').readFileSync(__dirname + '/../src/shiftRemind.js', 'utf8');
assert.ok(shift.includes("require('./pmClientsRemind')") && shift.includes('PCR.pmText(') && shift.includes(".leaderText(await require('./pmClients').view())"));
assert.ok(fs.readFileSync(__dirname + '/../src/pmClients.js', 'utf8').includes("require('./pmClientsRemind').onNote(key, n, prevHelp, byName)"), 'help request sent when a note is saved');
console.log('pmClientsRemind ok');
