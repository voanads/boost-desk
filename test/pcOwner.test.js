// «ស្ថានភាពភ្ញៀវ PM» owner view + PM/MB notes to the leaders (owner, 13 Dec 2026).
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://x'; process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(32);
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64); process.env.FB_APP_ID = process.env.FB_APP_ID || '1'; process.env.FB_APP_SECRET = process.env.FB_APP_SECRET || 'x';
const assert = require('assert');
const fs = require('fs');
const R = require('../src/pmClientsRemind');
const t = R.noteText('Brand VILY · NNI113', { real: 'យឺតបង់', reason: '', action: 'ទូរស័ព្ទរំលឹក', follow: '2026-12-15' }, 'Nuon Ni');
assert.ok(t.startsWith('📝 Nuon Ni · Brand VILY') && t.includes('សកម្មភាព: ទូរស័ព្ទរំលឹក') && t.includes('តាមដាន: 15/12'));
assert.strictEqual(R.changed({ real: 'a', action: '' }, { real: 'a', action: '' }), false);
assert.strictEqual(R.changed({ real: 'a', action: 'x' }, { real: 'a', action: '' }), true);
assert.strictEqual(R.changed({ real: 'a' }, null), true, 'a first note counts as a change');
const routes = fs.readFileSync(__dirname + '/../src/routes/pm-clients.js', 'utf8');
assert.ok(routes.includes("api.get('/pm-clients', wrap(") && routes.includes("api.put('/pm-clients/note', wrap("), 'MBs can read and write notes');
assert.ok(routes.includes("'/admin/pm-clients/ack'") && routes.includes('{ quiet: true }'), 'ack endpoint; a leader\'s own edit is quiet');
const app = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8'), html = fs.readFileSync(__dirname + '/../public/index.html', 'utf8');
assert.ok(app.includes('function paintPcOwner(') && html.includes('id="pcOwner"') && html.includes('id="pcAll"'));
console.log('pcOwner ok');
// the detailed table, simplified (owner, 13 Dec 2026): 4 columns, status filters in one row, PM as a select
const html2 = fs.readFileSync(__dirname + '/../public/index.html', 'utf8'), app2 = fs.readFileSync(__dirname + '/../public/assets/app.js', 'utf8');
assert.ok(html2.includes('<th>ភ្ញៀវ · PM · សេវា</th><th>ការងារខែនេះ</th>') && !html2.includes('<th>ការបង់ប្រាក់</th>') && html2.includes('id="pcPmSel"'));
assert.ok(app2.includes('class="pc-who"') && !app2.includes('<td colspan="6">'));
console.log('pc table ok');
// the note editor asks for two things only (owner, 13 Dec 2026): a status + one line, and 🆘; reason / follow are kept, not asked
assert.ok(app2.includes('data-sos') && app2.includes('type="hidden" data-f="reason"') && app2.includes('type="hidden" data-f="follow"') && !app2.includes("pcSel('reason'"));
console.log('pc note ok');
// Admin website menu grouped by job (owner, 14 Dec 2026: UX/UI redesign, Admin only)
assert.ok(app2.includes('function adminMenu()') && !app2.includes("grp('navGrpClients', 'Clients')")); // owner 14 Dec 22:24: the menu stays as before
console.log('admin menu ok');
// Admin Main Dashboard redesign (owner, 14 Dec 2026): do-now cards, today's numbers, a table of teams
assert.ok(app2.includes("classList.contains('admin-v2')") && app2.includes('data-v2go') && app2.includes('function loadV2Extra()'));
console.log('admin main v2 ok');
// Team reports redesign (Admin only): one filter bar with a team select, no tinted rows
assert.ok(app2.includes('id="arTeamSel"') && app2.includes("rp-st ${v2 ? 'info' : 'bad'}"));
console.log('allrep v2 ok');
// Payments + Live boosts redesign (Admin only): PM names from the server, one filter bar, tools in a menu
const cs2 = fs.readFileSync(__dirname + '/../src/routes/client-status.js', 'utf8');
assert.ok((cs2.match(/pm: u\.name/g) || []).length === 2 && app2.includes('function paintAllPayV2()') && app2.includes('function paintAllLiveV2()') && app2.includes('⋯ ADS BOX tools'));
console.log('pay/live v2 ok');
// Clients Board redesign (Admin only): team select, cards, words in the badges
assert.ok(app2.includes('id="bTeamSel"') && app2.includes('`${c.st.open} to do`'));
console.log('board v2 ok');
// Admin menu like the PM's: one group, one list, Settings last (owner, 14 Dec 2026 23:24)
assert.ok(app2.includes("btn('main'), btn('allrep'), btn('alllive'), btn('allpay'), btn('pmclients'), btn('plans'), btn('adaccts'), btn('admin'), $('waNav'), btn('settings')"));
console.log('admin menu like PM ok');
// ស្ថានភាពភ្ញៀវ PM redesign (Admin only): the 4 cards and a team table
assert.ok(app2.includes('const teamsHtml = v2') && app2.includes("v2Card('មិនទាន់មានសកម្មភាព'"));
console.log('pmclients v2 ok');
