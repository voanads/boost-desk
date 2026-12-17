// Owner, 17 Dec 2026: every client report opens with «សួស្ដីបង🙏នេះជារបាយការណ៍ការប៊ូស…បង🙏», naming the filtered day.
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const { reportGreeting } = require('../src/sync');
const today = '2026-12-17';
assert.strictEqual(reportGreeting('2026-12-16', '2026-12-16', today), 'សួស្ដីបង🙏នេះជារបាយការណ៍ការប៊ូសម្សិលមិញបង🙏');
assert.strictEqual(reportGreeting('2026-12-17', '2026-12-17', today), 'សួស្ដីបង🙏នេះជារបាយការណ៍ការប៊ូសថ្ងៃនេះបង🙏');
assert.strictEqual(reportGreeting('2026-12-14', '2026-12-14', today), 'សួស្ដីបង🙏នេះជារបាយការណ៍ការប៊ូសថ្ងៃទី 14/12បង🙏');
assert.strictEqual(reportGreeting('2026-12-01', '2026-12-16', today), 'សួស្ដីបង🙏នេះជារបាយការណ៍ការប៊ូសបង🙏');
assert.strictEqual(reportGreeting('2027-01-01', '2027-01-01', '2027-01-02'), 'សួស្ដីបង🙏នេះជារបាយការណ៍ការប៊ូសម្សិលមិញបង🙏'); // across the year
console.log('reportGreeting ok');
