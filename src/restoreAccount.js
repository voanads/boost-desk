// Bring back an account's missing clients from a backup (Admin → Settings → Database backup → Restore from a backup).
// 30 Nov 2026: an account was removed (Admin → Remove deletes its clients, saved days, invoices, synced rows and settings)
// and then let back in, empty. This puts back, from the backup file, ONLY what is missing now for that account:
//   · its clients that no longer exist, with their saved days, and its invoices that no longer exist;
//   · its synced Meta rows, sync log, Pages and campaign set-ups for days / items it has none of now;
//   · its settings (workbooks, tasks, KPIs, auto report, Live/Post choices…) that it has none of now;
//   · the tick of each ad account it still has (which ones are synced), as it was in the backup.
// Nothing that exists now is changed or removed (apart from those ticks), and no other account is touched. If the
// account itself is gone, it comes back too (and is let in again). One transaction; spend is matched again afterwards.
const db = require('./db');
const sync = require('./sync');

const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

async function plan(data) {
  const T = data.tables, out = [];
  const nowIds = new Set((await db.pool.query('SELECT id FROM clients')).rows.map((r) => r.id));
  const nowInv = new Set((await db.pool.query('SELECT id FROM invoices')).rows.map((r) => r.id));
  for (const u of T.users || []) {
    const lost = (T.clients || []).filter((c) => c.owner === u.fb_id && !nowIds.has(c.id));
    if (!lost.length) continue;
    const ids = new Set(lost.map((c) => c.id));
    out.push({
      id: u.fb_id, name: u.name, exists: !!(await db.getUser(u.fb_id)),
      clients: lost.length, clientNames: lost.map((c) => c.name).sort((a, b) => a.localeCompare(b)),
      days: (T.day_entries || []).filter((e) => ids.has(e.client_id)).length,
      invoices: (T.invoices || []).filter((x) => x.owner === u.fb_id && !nowInv.has(x.id)).length,
      backupAt: data.at,
    });
  }
  return out;
}

async function run(data, id, by = '') {
  const p = (await plan(data)).find((x) => x.id === String(id));
  if (!p) throw err('This backup has no missing clients for that account.');
  const done = await sync.exclusive(p.id, () => restore(data, p.id, by));
  if (!done) throw err('That account is syncing right now. Try again in a minute.', 409);
  const u = await db.getUser(p.id);
  if (u) { try { await sync.exclusive(p.id, () => sync.rematch(u)); } catch (e) { console.error('[restore account] rematch', u.name, e.message); } }
  return { ok: true, ...p, ...done };
}

async function restore(data, A, by) {
  const T = data.tables, c = await db.pool.connect(), colsOf = {};
  const cols = async (t) => (colsOf[t] = colsOf[t] || (await c.query(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [t])).rows);
  // rows that are missing go back in, read the same way scripts/restore.js reads them; rows that exist are left alone
  const add = async (t, rows, key) => {
    if (!rows.length) return 0;
    const cs = (await cols(t)).filter((x) => rows.some((r) => x.column_name in r));
    const expr = cs.map((x) => (/^jsonb?$/.test(x.data_type) && x.is_nullable === 'NO' ? `COALESCE(e->'${x.column_name}', 'null'::jsonb)${x.data_type === 'json' ? '::json' : ''}` : `r."${x.column_name}"`)).join(', ');
    let n = 0;
    for (let i = 0; i < rows.length; i += 500) n += (await c.query(`INSERT INTO "${t}" (${cs.map((x) => `"${x.column_name}"`).join(', ')}) SELECT ${expr} FROM jsonb_array_elements($1::jsonb) e, jsonb_populate_record(null::"${t}", e) r ON CONFLICT (${key.map((k) => `"${k}"`).join(', ')}) DO NOTHING`, [JSON.stringify(rows.slice(i, i + 500))])).rowCount;
    return n;
  };
  const out = {};
  try {
    await c.query('BEGIN');
    out.account = await add('users', T.users.filter((u) => u.fb_id === A), ['fb_id']);
    if (out.account) { // it was removed: let it in again
      const b = ((await c.query(`SELECT value FROM settings WHERE key='blockedIds'`)).rows[0] || {}).value;
      if (b && b[A]) { delete b[A]; await c.query(`UPDATE settings SET value=$1 WHERE key='blockedIds'`, [JSON.stringify(b)]); }
    }
    const nowIds = new Set((await c.query('SELECT id FROM clients')).rows.map((r) => r.id));
    const lost = T.clients.filter((x) => x.owner === A && !nowIds.has(x.id)), ids = new Set(lost.map((x) => x.id));
    out.clients = await add('clients', lost, ['id']);
    out.days = await add('day_entries', (T.day_entries || []).filter((e) => ids.has(e.client_id)), ['day', 'client_id']);
    // invoices: missing ones, unless their number has been used again since
    const used = new Set((await c.query('SELECT number FROM invoices')).rows.map((r) => r.number)), nowInv = new Set((await c.query('SELECT id FROM invoices')).rows.map((r) => r.id));
    const inv = (T.invoices || []).filter((x) => x.owner === A && !nowInv.has(x.id));
    out.invoices = await add('invoices', inv.filter((x) => !used.has(x.number)), ['id']);
    out.invoicesSkipped = inv.filter((x) => used.has(x.number)).map((x) => x.number);
    for (const t of ['clients', 'invoices']) { const s = (await c.query('SELECT pg_get_serial_sequence($1, $2) s', [t, 'id'])).rows[0].s; if (s) await c.query(`SELECT setval($1, GREATEST((SELECT COALESCE(MAX(id), 0) FROM "${t}"), 1))`, [s]); }
    if (Array.isArray(T.raw_rows)) out.syncedDays = await add('raw_rows', T.raw_rows.filter((r) => r.owner === A), ['owner', 'day']);
    for (const [t, key] of [['day_meta', ['owner', 'day']], ['pages_seen', ['owner', 'name']], ['campaign_setups', ['owner', 'campaign_id']], ['post_images', ['id']]]) await add(t, (T[t] || []).filter((x) => x.owner === A), key);
    out.settings = await add('settings', (T.settings || []).filter((s) => String(s.key).split(':')[0] === A), ['key']);
    // which ad accounts are synced: as chosen before (the ones still there)
    let ticks = 0;
    for (const a of (T.ad_accounts || []).filter((x) => x.owner === A)) ticks += (await c.query('UPDATE ad_accounts SET enabled=$3 WHERE owner=$1 AND id=$2 AND enabled<>$3', [A, a.id, !!a.enabled])).rowCount;
    out.adAccountTicks = ticks;
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  console.log(`[restore account] ${A} from backup ${data.at} by ${by}:`, JSON.stringify(out));
  return out;
}

module.exports = { plan, run };
