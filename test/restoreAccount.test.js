// Bring back a removed account's clients from a backup (src/restoreAccount.js), on a real database:
// account with clients → backup → Admin "Remove" (wipes it) → let in again, logs in (empty) and works a little → others
// keep working → restore → its clients, days, invoices, synced rows, settings and ad-account ticks are back; nothing
// that exists now was changed; other accounts untouched. Needs TEST_DATABASE_URL (tables are dropped first).
if (!process.env.TEST_DATABASE_URL) { console.log('restoreAccount: skipped (set TEST_DATABASE_URL to run)'); process.exit(0); }
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET ||= 'x'; process.env.ENCRYPTION_KEY ||= '0'.repeat(64); process.env.FB_APP_ID ||= '1'; process.env.FB_APP_SECRET ||= 'x';
delete process.env.BACKUP_KEY;
const assert = require('assert'), zlib = require('zlib');
const db = require('../src/db');

const A = '5000000001', B = '5000000002', C = '5000000003', D1 = '2026-11-20', D2 = '2026-11-21';
const q = (sql, p) => db.pool.query(sql, p).then((r) => r.rows);

(async () => {
  const { rows } = await db.pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public'`);
  if (rows.length) await db.pool.query(`DROP TABLE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  await db.init();
  await db.upsertUser(A, 'Kim Seavly', 'encA', null); await db.upsertUser(B, 'Other PM', 'encB', null); await db.upsertUser(C, 'Gone PM', 'encC', null);
  const a1 = await db.createClient(A, { name: 'Shop One', pages: ['P1'], type: 'post' }), a2 = await db.createClient(A, { name: 'Shop Two', pages: ['P2'] });
  const b1 = await db.createClient(B, { name: 'B Shop', pages: ['PB'] }), bGone = await db.createClient(B, { name: 'B deleted on purpose', pages: ['PX'] });
  const c1 = await db.createClient(C, { name: 'C Shop', pages: ['PC'] });
  for (const [cl, d, v] of [[a1, D1, 10], [a1, D2, 11], [a2, D1, 20], [b1, D1, 30], [c1, D2, 40]]) await db.putEntry(cl.owner, d, cl.id, { note: 'n' + v, post: { spend: v } });
  await q(`INSERT INTO invoices (owner, client_id, number, date, data, total) VALUES ($1,$2,'IN26-0101',$3,'{}',10), ($1,$2,'IN26-0102',$3,'{}',12)`, [A, a1.id, D1]);
  await q(`INSERT INTO ad_accounts (owner, id, name, enabled, info) VALUES ($1,'act_a1','A1',true,'{}'), ($1,'act_a2','A2',false,'{}')`, [A]);
  await db.putRaw(A, D1, [{ accountId: 'act_a1', campaignId: 'k1', name: 'Post: "x"', page: 'Nobody', spend: 4, start: 0 }]);
  await db.setUserSetting(A, `cwb:${a1.id}`, { notes: 'A notes', tasks: [{ id: 't', text: 'task' }] });
  await db.setUserSetting(A, 'autoReport', { on: true, time: '21:00' });
  await db.setUserSetting(A, 'fbExtras', [{ id: 'OLD', name: 'Old extra' }]);
  const before = {
    clients: await q('SELECT id, owner, name, pages, type FROM clients WHERE owner=$1 ORDER BY id', [A]),
    days: await q(`SELECT client_id, to_char(day,'YYYY-MM-DD') AS day, data FROM day_entries e JOIN clients c ON c.id=e.client_id WHERE c.owner=$1 ORDER BY 1, 2`, [A]),
    invoices: await q('SELECT id, number, client_id FROM invoices WHERE owner=$1 ORDER BY id', [A]),
    raw: await q(`SELECT to_char(day,'YYYY-MM-DD') AS day, rows FROM raw_rows WHERE owner=$1`, [A]),
  };
  const data = require('../src/unmerge').read((await require('../src/backup').make()).gz);

  // Admin → Remove for A and C (wipes and blocks), then A is let in again and logs in: an empty account
  for (const id of [A, C]) { await db.setBlocked(id, id === A ? 'Kim Seavly' : 'Gone PM', true); await db.removeUser(id); }
  await db.setBlocked(A, '', false);
  await db.upsertUser(A, 'Kim Seavly', 'encA2', null);
  await db.saveAccounts(A, [{ id: 'act_a1', name: 'A1' }, { id: 'act_a2', name: 'A2' }, { id: 'act_new', name: 'New' }]); // all ticked again
  await db.setUserSetting(A, 'fbExtras', [{ id: 'NEW', name: 'Shared since' }]); // made after the removal: must stay
  const aNew = await db.createClient(A, { name: 'Made after', pages: ['PN'] });
  await db.deleteClient(B, bGone.id); // another account deletes a client on purpose
  await q(`INSERT INTO invoices (owner, client_id, number, date, data, total) VALUES ($1,$2,'IN26-0102',$3,'{}',99)`, [B, b1.id, D2]); // a number used again since

  const R = require('../src/restoreAccount'), pl = await R.plan(data);
  const pa = pl.find((x) => x.id === A), pc = pl.find((x) => x.id === C);
  assert.ok(pa && pa.clients === 2 && pa.exists, 'A: 2 clients to bring back'); assert.deepStrictEqual(pa.clientNames, ['Shop One', 'Shop Two']);
  assert.ok(pc && !pc.exists, 'C is gone and can come back'); assert.ok(pl.find((x) => x.id === B), 'B\'s deleted client is offered too, but only if chosen');
  const r = await R.run(data, A, 'Owner');
  assert.strictEqual(r.clients, 2); assert.deepStrictEqual(r.invoicesSkipped, ['IN26-0102']);

  assert.deepStrictEqual(await q('SELECT id, owner, name, pages, type FROM clients WHERE owner=$1 AND id<>$2 ORDER BY id', [A, aNew.id]), before.clients, 'clients back as they were');
  assert.ok((await db.listClients(A)).some((x) => x.id === aNew.id), 'client made since stays');
  assert.deepStrictEqual(await q(`SELECT client_id, to_char(day,'YYYY-MM-DD') AS day, data FROM day_entries e JOIN clients c ON c.id=e.client_id WHERE c.owner=$1 AND c.id<>$2 ORDER BY 1, 2`, [A, aNew.id]), before.days, 'saved days back');
  assert.deepStrictEqual(await q('SELECT id, number, client_id FROM invoices WHERE owner=$1 ORDER BY id', [A]), before.invoices.filter((x) => x.number !== 'IN26-0102'), 'invoices back (not the one whose number was used again)');
  assert.deepStrictEqual(await q(`SELECT to_char(day,'YYYY-MM-DD') AS day, rows FROM raw_rows WHERE owner=$1`, [A]), before.raw, 'synced rows back');
  assert.deepStrictEqual(await db.getUserSetting(A, `cwb:${a1.id}`, null), { notes: 'A notes', tasks: [{ id: 't', text: 'task' }] }, 'workbook back');
  assert.deepStrictEqual(await db.getUserSetting(A, 'autoReport', null), { on: true, time: '21:00' }, 'auto report back');
  assert.deepStrictEqual(await db.getUserSetting(A, 'fbExtras', null), [{ id: 'NEW', name: 'Shared since' }], 'a setting made since is not overwritten');
  assert.deepStrictEqual(await q('SELECT id, enabled FROM ad_accounts WHERE owner=$1 ORDER BY id', [A]), [{ id: 'act_a1', enabled: true }, { id: 'act_a2', enabled: false }, { id: 'act_new', enabled: true }], 'ticks as before; new account kept');
  assert.deepStrictEqual((await db.listClients(B)).map((x) => x.id), [b1.id], 'B untouched (its deleted client not brought back)');
  assert.strictEqual(await db.getUser(C), null, 'C untouched');
  assert.ok(!(await R.plan(data)).some((x) => x.id === A), 'nothing more to bring back for A');

  // a removed account that never came back: restored and let in again
  const rc = await R.run(data, C, 'Owner');
  assert.strictEqual(rc.account, 1); assert.ok(await db.getUser(C)); assert.deepStrictEqual((await db.listClients(C)).map((x) => x.name), ['C Shop']);
  assert.ok(!((await db.getSetting('blockedIds', {})) || {})[C], 'C can sign in again');
  await db.pool.end();
  console.log('restoreAccount ok');
})().catch(async (e) => { console.error(e); try { await db.pool.end(); } catch (_) {} process.exit(1); });
