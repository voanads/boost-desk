// «ស្ថានភាពភ្ញៀវ PM» (owner, 11 Dec 2026): one priority per ADS BOX customer against today, what data is missing, how well
// we worked for the client, and only the listed choices kept in a PM note.
process.env.DATABASE_URL ||= 'postgres://test/test';
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
const assert = require('assert');
const fs = require('fs');
const P = require('../src/pmClients');

const row = (x) => ({ line_id: 'L', team_code: 'NSK104', customer: 'A', facebook_url: 'https://fb.com/a', lead: ['PM'], assistant: ['MB'], service: 'Boost Live', status: 'បន្ត', pay_date: '2026-12-11', paid: false, days_left: 0, ...x });
// priorities: late, due 0–3, due 4–7, new, missing, fine — a paid customer is never late
assert.strictEqual(P.groupOf(row({ days_left: -1 }), []), 'over');
assert.strictEqual(P.groupOf(row({ days_left: 0 }), []), 'soon');
assert.strictEqual(P.groupOf(row({ days_left: 3 }), []), 'soon');
assert.strictEqual(P.groupOf(row({ days_left: 4 }), []), 'week');
assert.strictEqual(P.groupOf(row({ days_left: 7 }), []), 'week');
assert.strictEqual(P.groupOf(row({ days_left: 8 }), []), 'ok');
assert.strictEqual(P.groupOf(row({ days_left: -5, paid: true }), []), 'ok');
assert.strictEqual(P.groupOf(row({ days_left: 20, status: 'ថ្មីប៊ូស' }), []), 'new');
assert.strictEqual(P.groupOf(row({ days_left: -2, status: 'ថ្មីណែនាំ' }), []), 'over', 'late wins over new');
assert.strictEqual(P.groupOf(row({ days_left: 20 }), ['គ្មាន MB ជួយ']), 'miss');
// a new customer even with the invisible characters Khmer typing leaves (live 11 Dec 2026: 🟡 showed 0)
assert.ok(P.isNew('\u200bថ្មីប៊ូស') && P.isNew('ថ្មីណែនាំ\u200b') && P.isNew(' ថ្មី ') && !P.isNew('បន្ត') && !P.isNew(null));
assert.strictEqual(P.groupOf(row({ days_left: 20, paid: true, status: '\u200bថ្មីប៊ូស' }), []), 'new');
// a PM's name from ADS BOX matches their Boost Desk account: case, spaces and word order ignored
assert.strictEqual(P.nameKey('Noun Ni'), P.nameKey(' ni  NOUN '));
assert.notStrictEqual(P.nameKey('Van Socheat'), P.nameKey('Van Chivoan'));
// missing data
assert.deepStrictEqual(P.missingOf(row({}), true), []);
assert.deepStrictEqual(P.missingOf(row({ facebook_url: null, lead: [], assistant: [], service: null }), false),
  ['គ្មាន Link ផេក', 'គ្មាន PM', 'គ្មាន MB ជួយ', 'គ្មានសេវា', 'មិនទាន់ភ្ជាប់ Boost Desk']);
assert.deepStrictEqual(P.missingOf(row({ facebook_url: null, tiktok_url: 'https://tiktok.com/@a' }), true), [], 'a TikTok link counts');
// work: reports on the days with spend + Telegram group
assert.strictEqual(P.workOf(null).level, 'none');
assert.strictEqual(P.workOf({ spendDays: 0, reported: 0, telegram: true }).level, 'idle');
assert.strictEqual(P.workOf({ spendDays: 10, reported: 9, telegram: true }).level, 'good');
assert.strictEqual(P.workOf({ spendDays: 10, reported: 9, telegram: false }).level, 'mid', 'no group is not good');
assert.strictEqual(P.workOf({ spendDays: 10, reported: 2, telegram: true }).level, 'weak');
assert.strictEqual(P.workOf({ spendDays: 4, reported: 2, telegram: true }).rate, 0.5);
// notes: only listed choices, short action, real day
assert.deepStrictEqual(P.cleanNote({ real: 'យឺតបង់', reason: 'made up', action: ' ទូរស័ព្ទ ', follow: '2026-12-12', help: 'ចង់ឲ្យ OM ជួយ' }),
  { real: 'យឺតបង់', reason: '', action: 'ទូរស័ព្ទ', follow: '2026-12-12', help: 'ចង់ឲ្យ OM ជួយ' });
assert.strictEqual(P.cleanNote({ follow: '12/12/2026' }).follow, '');
assert.strictEqual(P.cleanNote({ action: 'x'.repeat(400) }).action.length, 300);
// a note follows the customer code across months (else the sale)
assert.strictEqual(P.noteKey({ team_code: ' nsk104 ', line_id: 'L' }), 'code:NSK104');
assert.strictEqual(P.noteKey({ team_code: null, line_id: 'abc' }), 'line:abc');
// owner / OM only, mounted, pulled every 15 minutes
const routes = fs.readFileSync(__dirname + '/../src/routes/pm-clients.js', 'utf8');
assert.ok((routes.match(/adminOnly/g) || []).length >= 4, 'every route is admin only');
assert.ok(fs.readFileSync(__dirname + '/../server.js', 'utf8').includes("require('./src/routes/pm-clients')"));
assert.ok(fs.readFileSync(__dirname + '/../src/jobs.js', 'utf8').includes("require('./pmClients').pull()"));
// PMs: their own list, notes only on it, link only to their own client; buyers kept out
// owner, 13 Dec 2026: MBs read the list and write notes too; linking stays with the PM
assert.ok(/api\.get\('\/pm-clients', wrap/.test(routes) && /api\.put\('\/pm-clients\/note', wrap/.test(routes) && /api\.post\('\/pm-clients\/link', noBuyer/.test(routes));
assert.ok((routes.match(/This customer is not on your list/g) || []).length === 2, 'note and link check the PM\'s own list');
// review 11 Dec 2026: «ភ្ជាប់» never overwrites another code nor puts one code on two clients; «ផ្ដាច់» exists; light ownership check
const src = fs.readFileSync(__dirname + '/../src/pmClients.js', 'utf8');
assert.ok(/if \(have\) throw/.test(src) && /id <> \$1 AND upper\(btrim\(service->>'adsBox'\)\) = \$2/.test(src), 'link refuses an overwrite and a second client with the code');
assert.ok(/async function unlink\(/.test(src) && /'\/pm-clients\/unlink', noBuyer/.test(routes) && /'\/admin\/pm-clients\/unlink', adminOnly/.test(routes));
assert.ok(!/PMC\.view\(\{ pm: me\(req\) \}\);\n\s+if \(!v\.rows/.test(routes) && (routes.match(/PMC\.ownsKey/g) || []).length === 2, 'note / link check ownership without building the page');
assert.ok(/'all', given\)/.test(src), 'page orders read once');
const app = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8');
assert.ok(/pcSafeUrl\(r\.link\)/.test(app) && /\[=\+\\-@/.test(app), 'safe Page link and CSV cells');
// one ADS BOX customer, several Boost Desk Pages (owner, 11 Dec 2026): main + extra Pages, work added up
const AB = require('../src/adsBox');
const cl = (id, name, sv = {}) => ({ id, name, owner: 'o', pages: [name], service: sv });
const cs = [cl(1, 'Shop A', { adsBox: 'X1' }), cl(2, 'Shop A 2', { adsBoxAlso: 'X1' }), cl(3, 'Shop A 3', { adsBoxAlso: 'X1' }), cl(4, 'Other')];
const g = P.clientsFor({ team_code: 'x1', customer: 'A', page: 'A' }, cs, AB.matchClient);
assert.deepStrictEqual([g.main.id, ...g.all.map((c) => c.id)], [1, 1, 2, 3]);
assert.strictEqual(AB.matchClient({ team_code: 'X1' }, cs).client.id, 1, 'the invoice feed still finds exactly the main client');
assert.strictEqual(AB.matchClient({ team_code: '', page: 'Shop A 2', customer: 'z' }, cs).client, null, 'an extra Page is not page-matched to another customer');
const two = P.clientsFor({ team_code: 'Y' }, [cl(7, 'b', { adsBox: 'Y' }), cl(5, 'a', { adsBox: 'Y' })], AB.matchClient);
assert.ok(two.dup && two.main.id === 5 && two.all.length === 2, 'a code on two clients: lowest id is main, flagged');
assert.strictEqual(P.clientsFor({ team_code: 'Z' }, cs, AB.matchClient).main, null);
const sw = P.sumWork([{ spend: 10, spendDays: 2, reported: 1, lastReport: '2026-12-09', orders: 4, telegram: false }, { spend: 30, spendDays: 3, reported: 3, lastReport: '2026-12-10', orders: 6, telegram: true }, null]);
assert.deepStrictEqual([sw.spend, sw.spendDays, sw.reported, sw.lastReport, sw.orders, sw.telegram, sw.cpo], [40, 5, 4, '2026-12-10', 10, true, 4]);
assert.strictEqual(P.sumWork([null]), null);
assert.ok(P.GROUPS.includes('noab'), 'Boost Desk clients without an ADS BOX customer have their own group');
console.log('pmClients ok');
