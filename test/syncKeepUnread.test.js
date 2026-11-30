// Sync (src/sync.js collect): an ad account never started because Meta said "slow down" must be listed as an error,
// so the save keeps its rows from before instead of wiping its clients' spend (Team Ni, 29–30 Nov 2026).
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const { collect } = require('../src/sync');

const ids = ['act_1', 'act_2', 'act_3', 'act_4'], names = { act_1: 'A', act_2: 'B', act_3: 'C', act_4: 'D' };
const itemsBy = [[{ account: 'A', spend: 5 }], [], [{ account: 'C', spend: 2 }], []];
const errBy = [[], [{ account: 'B', message: 'rate limit' }], [], []];
const checkBy = [[], [], [], []];
const items = [], errors = [], checks = [];
collect(ids, names, [true, true, true, false], itemsBy, errBy, checkBy, items, errors, checks);
assert.deepStrictEqual(items.map((r) => r.account), ['A', 'C'], 'rows kept in account order');
assert.deepStrictEqual(errors.map((e) => e.account), ['B', 'D'], 'the account never started (D) counts as failed, so its old rows are kept');
assert.ok(errors[1].skipped && /slow down/.test(errors[1].message));
// every account started: nothing added
const e2 = []; collect(ids, names, [true, true, true, true], [[], [], [], []], [[], [], [], []], [[], [], [], []], [], e2, []);
assert.strictEqual(e2.length, 0);
console.log('syncKeepUnread ok');
