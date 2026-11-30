// Break-even cost per order (src/cpoMax.js): which days count as a loss. No database.
const assert = require('assert');
const { judge, clean, MIN_SPEND } = require('../src/cpoMax');

assert.strictEqual(clean('3'), 3); assert.strictEqual(clean('2.505'), 2.51); assert.strictEqual(clean(0), null); assert.strictEqual(clean('abc'), null); assert.strictEqual(clean(-1), null);
assert.strictEqual(judge(null, 100, 10), null, 'no break-even set → nothing');
assert.strictEqual(judge(3, MIN_SPEND - 1, 1), null, 'too little spend to judge');
assert.strictEqual(judge(3, 30, 10), null, 'exactly at break-even is fine');
assert.deepStrictEqual(judge(3, 42, 10), { kind: 'over', cpo: 4.2, pct: 40 }, 'above break-even');
assert.strictEqual(judge(3, 42, 10, 25), null, 'spend on Pages with orders is what counts (like the app)');
assert.deepStrictEqual(judge(3, 9, 0), { kind: 'none', spend: 9 }, 'three orders\' worth and no order');
assert.strictEqual(judge(3, 8, 0), null, 'less than three orders\' worth with none: too early to say');
console.log('cpoMax ok');
