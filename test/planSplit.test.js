// Plan sent per post: the message is cut into head, one block per numbered post, and the totals.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const { splitPlan } = require('../src/plan');
const t = ['🎯 Boost plan — Shop', '', '1. Reel A', '    $20/day × 3 days = $60', '    🔗 https://fb.com/a', '2. Reel B (ស្រី)', '    $10/day × 3 days = $30', '', '💰 Total to pay: $90', '', 'Please pay first 🙏'].join('\n');
const p = splitPlan(t, 2);
assert.strictEqual(p.head, '🎯 Boost plan — Shop');
assert.deepStrictEqual(p.posts.map((x) => x.i), [0, 1]);
assert.ok(p.posts[0].text.startsWith('1. Reel A') && p.posts[0].text.includes('fb.com/a') && !p.posts[0].text.includes('Reel B'));
assert.ok(p.posts[1].text.includes('$30') && !p.posts[1].text.includes('Total'));
assert.ok(p.tail.startsWith('💰 Total to pay: $90') && p.tail.includes('Please pay'));
// an edited message that the PM rewrote without numbers is sent whole
assert.strictEqual(splitPlan('Hello, here is the plan', 2), null);
// a number past the plan's posts is not a post
assert.strictEqual(splitPlan('5. something', 2), null);
// A 3-day boost from 27 Nov runs 72 hours: 27, 28, 29 and ends on 30 Nov (owner, 1 Dec 2026).
const { message, totals } = require('../src/plan');
const pl = { lines: [{ post: 'Reel', daily: 20, days: 3, start: '2026-11-27' }] };
assert.ok(message({ name: 'Shop' }, pl, 'en').includes('(27 Nov – 30 Nov)'), message({ name: 'Shop' }, pl, 'en'));
assert.strictEqual(totals(pl).to, '2026-11-30');
console.log('planSplit ok');
