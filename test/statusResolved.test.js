// Client status: "ដោះស្រាយរួច" (src/status.js applyResolved) and the cost-per-result jump guard (src/pm.js cprJump).
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const { applyResolved } = require('../src/status');
const { cprJump } = require('../src/pm');

const R = [{ kind: 'plan', level: 'bad' }, { kind: 'report-y', level: 'warn' }];
// not resolved: nothing changes
assert.deepStrictEqual(applyResolved(R, null, 20).reasons, R);
// resolved with both problems there: back to normal
let a = applyResolved(R, { kinds: ['plan', 'report-y'], over: 20.5 }, 25);
assert.strictEqual(a.reasons.length, 0, 'resolved → normal'); assert.strictEqual(a.handled.length, 2);
// overspend grew by more than $10 since → urgent again
a = applyResolved(R, { kinds: ['plan', 'report-y'], over: 20.5 }, 31);
assert.deepStrictEqual(a.reasons.map((x) => x.kind), ['plan'], 'plan worse → urgent again');
// for a big overspend the bar is 20%: $100 → $115 still handled, $121 not
assert.strictEqual(applyResolved(R, { kinds: ['plan'], over: 100 }, 115).reasons.some((x) => x.kind === 'plan'), false);
assert.strictEqual(applyResolved(R, { kinds: ['plan'], over: 100 }, 121).reasons.some((x) => x.kind === 'plan'), true);
// a new problem that was not there when resolved still counts
a = applyResolved([...R, { kind: 'acct-pay', level: 'bad' }], { kinds: ['plan', 'report-y'], over: 20 }, 20);
assert.deepStrictEqual(a.reasons.map((x) => x.kind), ['acct-pay'], 'new problem → still urgent');

// cost per result: the "+5222%" case (few results / tiny past cost) says nothing
assert.strictEqual(cprJump({ results: 2, resSpend: 2.43 }, { results: 400, resSpend: 9.2 }), null, 'too few results today');
assert.strictEqual(cprJump({ results: 10, resSpend: 12.17 }, { results: 400, resSpend: 9.2 }), null, 'past spend under $10 / jump over 1000%');
assert.strictEqual(cprJump({ results: 10, resSpend: 20, resultType: 'message' }, { results: 40, resSpend: 40, resultType: 'video_view' }), null, 'different result types');
assert.strictEqual(cprJump({ results: 10, resSpend: 20 }, { results: 40, resSpend: 40 }), 100, 'a real doubling still shows');
assert.strictEqual(cprJump({ results: 10, resSpend: 10 }, { results: 40, resSpend: 40 }), 0);
console.log('statusResolved ok');
