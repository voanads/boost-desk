// The order day can start at 22:00: an order at 22:00 or later counts for the next day (Phnom Penh time).
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const cfg = require('../src/config'); cfg.tz = 'Asia/Phnom_Penh';
const { orderDay } = require('../src/pageOrders');
const at = (s) => Date.parse(s + '+07:00');
assert.strictEqual(orderDay(at('2026-11-29T21:59:00'), 22), '2026-11-29');
assert.strictEqual(orderDay(at('2026-11-29T22:00:00'), 22), '2026-11-30');
assert.strictEqual(orderDay(at('2026-11-30T21:59:00'), 22), '2026-11-30');
assert.strictEqual(orderDay(at('2026-11-29T23:30:00'), 0), '2026-11-29', 'midnight start: the calendar day');
console.log('orderDay ok');
