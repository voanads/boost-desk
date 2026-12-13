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
