// Start – End column of the report picture: campaign dates from Meta, and how they read. No database or Meta.
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const { campaignDates } = require('../src/meta');
const { runText, overallRun } = require('../src/reportImage');

// Campaign with its own stop time; times carry the account's offset, so the local day is kept (not shifted to UTC).
assert.deepStrictEqual(campaignDates({ start_time: '2026-11-20T23:30:00+0700', stop_time: '2026-11-30T23:59:00+0700' }), { start: '2026-11-20', end: '2026-11-30' });
// No campaign stop: the latest ad set end counts, but only when every ad set has one.
assert.deepStrictEqual(campaignDates({ start_time: '2026-11-20T08:00:00+0700', adsets: { data: [{ start_time: '2026-11-19T08:00:00+0700', end_time: '2026-11-25T08:00:00+0700' }, { end_time: '2026-11-27T08:00:00+0700' }] } }), { start: '2026-11-19', end: '2026-11-27' });
assert.deepStrictEqual(campaignDates({ start_time: '2026-11-20T08:00:00+0700', adsets: { data: [{ end_time: '2026-11-25T08:00:00+0700' }, {}] } }), { start: '2026-11-20', end: null });
assert.deepStrictEqual(campaignDates({}), { start: null, end: null });

assert.deepStrictEqual(runText('2026-11-20', '2026-11-30', '2026-11-30'), { from: '20 Nov', to: '30 Nov' });
assert.deepStrictEqual(runText('2026-11-28', null, '2026-11-30'), { from: '28 Nov', to: 'Ongoing' });
assert.deepStrictEqual(runText('2025-12-20', '2026-01-05', '2026-01-05'), { from: '20 Dec 2025', to: '5 Jan 2026' });
assert.deepStrictEqual(runText('2025-12-20', null, '2026-11-30'), { from: '20 Dec 2025', to: 'Ongoing' });
assert.strictEqual(runText(null, null), null);

assert.deepStrictEqual(overallRun([{ start: '2026-11-20', end: '2026-11-30' }, { start: '2026-11-18', end: '2026-11-25' }]), ['2026-11-18', '2026-11-30']);
assert.deepStrictEqual(overallRun([{ start: '2026-11-20', end: '2026-11-30' }, { start: '2026-11-28', end: null }, {}]), ['2026-11-20', null]);
assert.deepStrictEqual(overallRun([{}]), [null, null]);
console.log('reportDates ok');
