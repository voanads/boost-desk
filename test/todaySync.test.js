// Today sync schedule (jobs.todayCron): every N minutes from :02, never at :07 (the hourly sync's minute).
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const { todayCron } = require('../src/jobs');
assert.strictEqual(todayCron(5), '2,12,17,22,27,32,37,42,47,52,57 * * * *');
assert.strictEqual(todayCron(10), '2,12,22,32,42,52 * * * *');
assert.strictEqual(todayCron(15), '2,17,32,47 * * * *');
for (const n of [5, 10, 15]) assert.ok(!todayCron(n).split(' ')[0].split(',').includes('7'));
console.log('todaySync ok');
