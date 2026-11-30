// Undo a merge from the backup made just before it (src/unmerge.js), on a real database:
// two accounts → backup → merge + same-name join (as Admin does) → changes made afterwards → undo → everything the merge
// touched is back as in the backup, and the changes made afterwards are kept.
// Needs TEST_DATABASE_URL (see tenant.test.js); its tables are dropped first.
if (!process.env.TEST_DATABASE_URL) { console.log('unmerge: skipped (set TEST_DATABASE_URL to run)'); process.exit(0); }
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
delete process.env.BACKUP_KEY;
const assert = require('assert');
const db = require('../src/db');

const F = '4000000001', I = '4000000002', D1 = '2026-11-20', D2 = '2026-11-21';
const q = (sql, p) => db.pool.query(sql, p).then((r) => r.rows);

(async () => {
  const { rows } = await db.pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public'`);
  if (rows.length) await db.pool.query(`DROP TABLE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  await db.init();
  await db.setSetting('ownerId', I);
  await db.upsertUser(F, 'Kim Seavly', 'encF', null);
  await db.upsertUser(I, 'Main PM', 'encI', null);

  // · the second account (F): three clients, one with the same name as one of the target's
  const fShop = await db.createClient(F, { name: 'Shop A', pages: ['Page FA'], type: 'post' });
  const fOne = await db.createClient(F, { name: 'Only F1', pages: ['Page F1'] });
  const fTwo = await db.createClient(F, { name: 'Only F2', pages: ['Page F2'] });
  // · the target (I): two clients
  const iShop = await db.createClient(I, { name: 'Shop A', pages: ['Page IA'], type: 'live' });
  const iOnly = await db.createClient(I, { name: 'Only I', pages: ['Page I'] });
  // saved days (typed by hand, so a recount leaves them alone)
  for (const [c, d, v] of [[fShop, D1, 11], [fShop, D2, 12], [fOne, D1, 21], [fTwo, D2, 31], [iShop, D2, 41], [iOnly, D1, 51]]) await db.putEntry(c.owner, d, c.id, { note: `n${v}`, post: { spend: v } });
  await db.setSetting(`${F}:cwb:${fShop.id}`, { notes: 'F shop notes', tasks: [{ id: 't1', text: 'F task' }] });
  await db.setSetting(`${I}:cwb:${iShop.id}`, { notes: 'I shop notes', tasks: [] });
  await db.setSetting(`${F}:kindOverride`, { 9001: 'post' });
  await q(`INSERT INTO invoices (owner, client_id, number, date, data, total) VALUES ($1,$2,'IN26-0001',$3,'{}',10), ($4,$5,'IN26-0002',$3,'{}',20)`, [F, fOne.id, D1, I, iOnly.id]);
  // ad accounts: one only F has, one both have (unticked in I, ticked in F), one only I has, and one I reaches through an extra Facebook login
  await q(`INSERT INTO ad_accounts (owner, id, name, enabled, info) VALUES ($1,'act_f1','F one',true,'{}'), ($1,'act_both','Both',true,'{}'), ($2,'act_i1','I one',true,'{}'), ($2,'act_both','Both',false,'{}'), ($2,'act_x1','Via X',true,'{"via":"X1"}')`, [F, I]);
  const row = (acc, spend) => ({ accountId: acc, campaignId: acc + '9', name: 'Post: "x"', page: 'Nobody', spend, start: 0 });
  await db.putRaw(F, D1, [row('act_f1', 5), row('act_both', 1)]);
  await db.putRaw(I, D1, [row('act_i1', 7), row('act_both', 1)]);
  await db.putRaw(I, D2, [row('act_x1', 3)]);
  await db.setUserSetting(I, 'fbExtras', [{ id: 'X1', name: 'Extra X', token_enc: 'encX' }]);
  await db.setSetting('teams', [{ id: 't1', name: 'Team Kim', members: [F] }, { id: 't2', name: 'Team Main', members: [I] }]);
  await db.setSetting('mediaBuyers', [{ id: 'mb1', name: 'Buyer', addedById: F, addedBy: 'Kim Seavly' }]);
  await db.setSetting('login:kim', { username: 'kim', fbId: F, role: 'pm' });
  await db.setSetting('telegramChats', [{ id: '-100', title: 'Kim group', owners: [F], owner: F }]);
  await db.setSetting('roles', { [F]: 'pm' });

  const snap = async () => ({
    clients: (await q('SELECT id, owner, name, pages, type FROM clients WHERE owner = ANY($1) ORDER BY id', [[F, I]])),
    days: (await q(`SELECT client_id, to_char(day,'YYYY-MM-DD') AS day, data FROM day_entries ORDER BY client_id, day`)),
    invoices: (await q('SELECT id, owner, client_id FROM invoices ORDER BY id')),
    accounts: (await q('SELECT owner, id, enabled FROM ad_accounts ORDER BY owner, id')),
    raw: (await q(`SELECT owner, to_char(day,'YYYY-MM-DD') AS day, rows FROM raw_rows ORDER BY owner, day`)),
  });
  const before = await snap();

  // backup → merge → same-name join, exactly as Admin → Merge does
  const data = require('../src/unmerge').read(require('zlib').gzipSync(Buffer.from(JSON.stringify(await (async () => { const b = await require('../src/backup').make(); return JSON.parse(require('zlib').gunzipSync(b.gz).toString()); })()))));
  await new Promise((r) => setTimeout(r, 20));
  await require('../src/merge').run(F, I, 'Owner');
  const noop = () => {}, fakeApi = { get: noop, post: noop, put: noop, patch: noop, delete: noop };
  const { dedupeClients } = require('../src/routes/strategy-merge')(null, fakeApi, { AI: () => ({}), ownClient: async () => true, wrap: (f) => f });
  const dd = await dedupeClients(await db.getUser(I));
  assert.strictEqual(dd.removed, 1, 'the same-name step joined the two "Shop A"');
  assert.strictEqual(await db.getUser(F), null, 'merged account is gone');

  // changes made after the merge: an extra Facebook login removed (with its ad accounts), a new client, a new day
  await db.setUserSetting(I, 'fbExtras', ((await db.getUserSetting(I, 'fbExtras', [])) || []).filter((e) => e.id !== 'X1'));
  await q(`DELETE FROM ad_accounts WHERE owner=$1 AND info->>'via'='X1'`, [I]);
  const iNew = await db.createClient(I, { name: 'New after', pages: ['Page N'] });
  await db.putEntry(I, D2, iNew.id, { note: 'new' });

  // undo
  const U = require('../src/unmerge'), pl = await U.plan(data);
  assert.strictEqual(pl.length, 1, 'the backup can undo this merge'); assert.strictEqual(pl[0].from.name, 'Kim Seavly');
  assert.deepStrictEqual(pl[0].separated, ['Shop A']); assert.deepStrictEqual(pl[0].facebookBack, ['Extra X']);
  const r = await U.run(data, F, 'Owner');
  assert.ok(r.ok);
  const after = await snap();

  assert.ok(await db.getUser(F), 'the account is back');
  assert.deepStrictEqual(after.clients.filter((c) => c.owner === F), before.clients.filter((c) => c.owner === F), 'its clients are back, as they were');
  assert.deepStrictEqual(after.clients.filter((c) => c.owner === I && c.id !== iNew.id), before.clients.filter((c) => c.owner === I), 'the target\'s clients are as they were (the joined one separated)');
  assert.ok(after.clients.some((c) => c.id === iNew.id && c.owner === I), 'a client made after the merge stays');
  const daysOf = (s) => s.days.filter((d) => d.client_id !== iNew.id);
  assert.deepStrictEqual(daysOf(after), before.days, 'saved days back on the right clients');
  assert.ok(after.days.some((d) => d.client_id === iNew.id), 'a day saved after the merge stays');
  assert.deepStrictEqual(after.invoices, before.invoices, 'invoices back with their owners');
  assert.deepStrictEqual(after.accounts, before.accounts, 'ad accounts back (also the extra login\'s, removed after the merge), ticks as before');
  assert.deepStrictEqual(after.raw, before.raw, 'synced Meta rows back on each side');
  assert.deepStrictEqual(((await db.getUserSetting(I, 'fbExtras', [])) || []).map((e) => e.id), ['X1'], 'target\'s Facebook accounts: the merged one gone, the removed one back');
  assert.deepStrictEqual(await db.getSetting(`${F}:cwb:${fShop.id}`, null), { notes: 'F shop notes', tasks: [{ id: 't1', text: 'F task' }] }, 'workbook back');
  assert.strictEqual(await db.getSetting(`${I}:cwb:${fShop.id}`, null), null, 'the merge\'s copy of it gone');
  assert.deepStrictEqual(await db.getSetting(`${I}:cwb:${iShop.id}`, null), { notes: 'I shop notes', tasks: [] }, 'target\'s own workbook as it was');
  assert.deepStrictEqual(await db.getUserSetting(F, 'kindOverride', null), { 9001: 'post' });
  assert.deepStrictEqual((await db.getSetting('teams', [])).map((t) => t.members), [[F], [I]], 'teams as before');
  assert.strictEqual((await db.getSetting('mediaBuyers', []))[0].addedById, F, 'media buyer back under the account');
  assert.strictEqual((await db.getSetting('login:kim', {})).fbId, F, 'username signs in to the account again');
  assert.deepStrictEqual((await db.getSetting('telegramChats', []))[0].owners, [F], 'Telegram group back');
  assert.strictEqual((await db.getSetting('roles', {}))[F], 'pm', 'role back');
  assert.ok(!((await db.getSetting('fbAlias', {})) || {})[F], 'Facebook login opens the account again');
  assert.deepStrictEqual(await U.plan(data), [], 'the same merge cannot be undone twice');
  assert.ok(((await db.getSetting('mergeLog', [])) || [])[0].undoneAt, 'merge log says it was undone');
  await db.pool.end();
  console.log('unmerge ok');
})().catch(async (e) => { console.error(e); try { await db.pool.end(); } catch (_) {} process.exit(1); });
