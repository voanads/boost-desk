// Morning workflow reminders (src/morningRemind.js text): only what is left, nothing when all done.
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const { text } = require('../src/morningRemind');

const C = [
  { name: 'A', level: 'warn', checked: null, type: 'post', yReport: 'due' },
  { name: 'B', level: 'ok', checked: { by: 'MB' }, type: 'live', yReport: 'due' },
  { name: 'C', level: 'ok', checked: { by: 'MB' }, type: 'both', yReport: 'sent' },
  { name: 'D', level: 'idle', checked: null, type: 'post', yReport: 'due' }, // not boosting: never counted
];
const chk = text('check', C);
assert.ok(/1 \/ 3/.test(chk) && /\bA\b/.test(chk) && !/\bD\b/.test(chk), 'check: 1 of 3 boosting clients left');
assert.strictEqual(text('check', C.map((c) => ({ ...c, checked: { by: 'x' } }))), null, 'all checked → no message');
const rep = text('report', C);
assert.ok(/Post៖ A/.test(rep) && /Live៖ B/.test(rep) && !/\bC\b/.test(rep), 'report: split Post / Live, sent ones left out');
assert.strictEqual(text('report', C.map((c) => ({ ...c, yReport: 'sent' }))), null);
assert.strictEqual(text('report', []), null);
console.log('morningRemind ok');
