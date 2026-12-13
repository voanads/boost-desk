// One Telegram message per shift (owner, 13 Dec 2026): PM 13:00, leaders 17:00; the old 09:30 / 11:30 / 09:40 / 15:00 / 19:00 / 21:00 jobs are gone.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const fs = require('fs');
const S = require('../src/shiftRemind');
const clients = [
  { name: 'A', level: 'bad', yReport: 'due', telegram: true },
  { name: 'B', level: 'warn', yReport: 'sent', telegram: true },
  { name: 'C', level: 'idle', yReport: 'due', telegram: true },
];
const part = S.pmPart(clients, [{ kind: 'setup-price' }, { kind: 'unpaid' }]);
assert.ok(part.includes('Urgent 1៖ A') && part.includes('មិនទាន់ផ្ញើ 1៖ A') && part.includes('គ្មានតម្លៃសេវា 1'));
assert.strictEqual(S.pmPart([{ name: 'B', level: 'ok', yReport: 'sent', telegram: true }], []), '');
assert.strictEqual(S.pmText('Ni', '', ''), '', 'nothing to say: no message');
const t = S.pmText('Ni', part, '📋 ភ្ញៀវរបស់ខ្ញុំ · Ni\n\n🔴🟠 មិនទាន់មានសកម្មភាព (1)\n• X\nhttps://x/projectmanager#pmclients');
assert.ok(t.startsWith('☀️ ការងាររសៀល · Ni') && t.includes('🔴🟠') && !t.includes('📋') && !t.includes('#pmclients'));
assert.strictEqual(S.leaderText('', ''), '');
assert.strictEqual(S.leaderText('a', 'b'), 'a\n\nb');
const jobs = fs.readFileSync(__dirname + '/../src/jobs.js', 'utf8');
for (const gone of ['Morning check reminder', 'Morning report reminder', 'Evening PM reminder', 'Leaders scoreboard', 'ADS BOX afternoon reminder', 'PM client status to PMs', 'PM client status to leaders', 'Invoice reminders'])
  assert.ok(!jobs.includes(`every('${gone}'`), gone + ' is off');
assert.ok(jobs.includes("every('PM 13:00 message', '0 13 * * *'") && jobs.includes("every('Leaders 17:00 message', '0 17 * * *'"));
console.log('shiftRemind ok');
// the Dashboard shows the shifts: MB 08:00–17:00, PM 13:00–21:00, yesterday's reports by 10:30
const app = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8');
assert.ok(app.includes("'13:00 – 21:00' : '08:00 – 17:00'") && app.includes("{ id: 'Rep', time: '10:30'"));
console.log('shift times ok');
