// Undo one account merge from the backup the app made just before it (Admin → Settings → Database backup → Undo a merge).
// 30 Nov 2026: a second account (its clients, days, ad accounts, invoices…) was merged into another by mistake, and the
// same-name step after the merge joined some of its clients with the target's. Restoring the whole database would also
// undo everyone else's work since then, so this restores ONLY what that merge touched, from the backup file:
//   · the merged-away account comes back as its own account, with its clients, saved days, invoices, ad accounts,
//     synced rows, settings (workbooks, tasks, KPIs…), media buyers, usernames, team, roles and Telegram groups;
//   · clients the same-name step joined are separated again (both sides back as they were in the backup);
//   · the target's Facebook accounts and ad accounts go back to the backup (accounts connected since are kept), and the
//     ad accounts that came with the merged account leave the target, with their synced rows.
// Everything else in the target, and every other account, is left as it is. All of it runs in one transaction.
// The backup must be the one made for that merge: at most 30 minutes before it (the merge makes it seconds before).
const zlib = require('zlib');
const db = require('./db');
const sync = require('./sync');
const backup = require('./backup');

const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const low = (s) => String(s || '').trim().toLowerCase();
const parts = (k) => String(k).split(':');
const swap = (key, from, into) => parts(key).map((p) => (p === from ? into : p)).join(':');
const MAX_GAP = 30 * 60e3;
const MERGED = new Set(['pageOwners', 'handoff']); // joined by the merge (not just moved): put back as the target had them
const baseOf = (k, id) => parts(k).filter((p) => p !== id).join(':').replace(/:.*/, '');

// The uploaded file: .json.gz, or .json.gz.enc (opened with this server's BACKUP_KEY).
function read(buf) {
  let raw = backup.open(buf, backup.backupKey()), data = null;
  try { raw = zlib.gunzipSync(raw); } catch (_) { /* plain JSON */ }
  try { data = JSON.parse(raw.toString('utf8')); } catch (_) { data = null; }
  if (!data || data.app !== 'boost-desk' || !data.tables || !Array.isArray(data.tables.clients)) throw err('This is not a Boost Desk backup file.');
  return data;
}

// The merges this backup can undo, with what would come back.
async function plan(data) {
  const T = data.tables, bAt = Date.parse(data.at), log = (await db.getSetting('mergeLog', [])) || [];
  const bSet = new Map((T.settings || []).map((s) => [s.key, s.value])), users = new Map((T.users || []).map((u) => [u.fb_id, u]));
  const out = [];
  for (const m of log) {
    const F = m.from && m.from.id, I = m.into && m.into.id, at = Date.parse(m.at);
    if (!F || !I || m.undoneAt || !(at >= bAt && at - bAt <= MAX_GAP) || !users.has(F) || (await db.getUser(F)) || !(await db.getUser(I))) continue;
    const cF = T.clients.filter((c) => c.owner === F), cI = T.clients.filter((c) => c.owner === I);
    const count = {}; for (const c of [...cF, ...cI]) count[low(c.name)] = (count[low(c.name)] || 0) + 1;
    const bEx = bSet.get(`${I}:fbExtras`) || [], curEx = (await db.getUserSetting(I, 'fbExtras', [])) || [];
    out.push({
      at: m.at, by: m.by || '', from: { id: F, name: users.get(F).name || m.from.name }, into: { id: I, name: m.into.name },
      clients: cF.length, clientNames: cF.map((c) => c.name).sort((a, b) => a.localeCompare(b)),
      separated: [...new Set(cF.filter((c) => count[low(c.name)] > 1).map((c) => c.name))],
      days: (T.day_entries || []).filter((e) => cF.some((c) => c.id === e.client_id)).length,
      adAccounts: (T.ad_accounts || []).filter((a) => a.owner === F).length,
      invoices: (T.invoices || []).filter((x) => x.owner === F).length,
      rawRows: Array.isArray(T.raw_rows),
      facebookBack: bEx.filter((e) => e.id !== F && !curEx.some((x) => x.id === e.id)).map((e) => e.name || e.id),
      backupAt: data.at,
    });
  }
  return out;
}

async function run(data, F, by = '') {
  const p = (await plan(data)).find((x) => x.from.id === String(F));
  if (!p) throw err('This backup cannot undo that merge (it must be the backup made just before it, and the account must still be merged).');
  const I = p.into.id;
  const done = await sync.exclusive(I, () => sync.exclusive(F, () => restore(data, F, I, by)));
  if (!done) throw err('That account is syncing right now. Try again in a minute.', 409);
  // match spend again on both sides (the saved Meta rows decide which client gets what)
  for (const id of [F, I]) { const u = await db.getUser(id); if (u) { try { await sync.exclusive(id, () => sync.rematch(u)); } catch (e) { console.error('[unmerge] rematch', u.name, e.message); } } }
  return { ok: true, ...p, ...done };
}

async function restore(data, F, I, by) {
  const T = data.tables, bDay = sync.todayIn(undefined, new Date(data.at));
  const B = new Map((T.settings || []).map((s) => [s.key, s.value]));
  const c = await db.pool.connect(), colsOf = {};
  const cols = async (t) => (colsOf[t] = colsOf[t] || (await c.query(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [t])).rows);
  // backed-up rows back in, the same way scripts/restore.js reads them (dates, JSON, pictures)
  const put = async (t, rows, key, update = true) => {
    if (!rows.length) return 0;
    const cs = (await cols(t)).filter((x) => rows.some((r) => x.column_name in r));
    const expr = cs.map((x) => (/^jsonb?$/.test(x.data_type) && x.is_nullable === 'NO' ? `COALESCE(e->'${x.column_name}', 'null'::jsonb)${x.data_type === 'json' ? '::json' : ''}` : `r."${x.column_name}"`)).join(', ');
    const upd = cs.filter((x) => !key.includes(x.column_name)).map((x) => `"${x.column_name}"=EXCLUDED."${x.column_name}"`).join(', ');
    const tail = ` ON CONFLICT (${key.map((k) => `"${k}"`).join(', ')}) DO ${update && upd ? 'UPDATE SET ' + upd : 'NOTHING'}`;
    for (let i = 0; i < rows.length; i += 500) await c.query(`INSERT INTO "${t}" (${cs.map((x) => `"${x.column_name}"`).join(', ')}) SELECT ${expr} FROM jsonb_array_elements($1::jsonb) e, jsonb_populate_record(null::"${t}", e) r${tail}`, [JSON.stringify(rows.slice(i, i + 500))]);
    return rows.length;
  };
  const get = async (k) => ((await c.query('SELECT value FROM settings WHERE key=$1', [k])).rows[0] || {}).value;
  const set = (k, v) => c.query('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [k, JSON.stringify(v)]);
  const del = (k) => c.query('DELETE FROM settings WHERE key=$1', [k]);
  const out = {};
  try {
    await c.query('BEGIN');
    // 1 · the account itself
    await put('users', T.users.filter((u) => u.fb_id === F), ['fb_id'], false);
    // 2 · clients: all of the merged account's, plus the target's that share a name with one (the same-name step may have
    //     joined them): each back exactly as in the backup, with its saved days and its invoices
    const cF = T.clients.filter((x) => x.owner === F), cI = T.clients.filter((x) => x.owner === I), count = {};
    for (const x of [...cF, ...cI]) count[low(x.name)] = (count[low(x.name)] || 0) + 1;
    const scope = [...cF, ...cI.filter((x) => count[low(x.name)] > 1)], ids = scope.map((x) => x.id), fIds = cF.map((x) => x.id);
    out.clients = await put('clients', scope, ['id']);
    await c.query('DELETE FROM day_entries WHERE client_id = ANY($1) AND day <= $2', [ids, bDay]);
    out.days = await put('day_entries', (T.day_entries || []).filter((e) => ids.includes(e.client_id)), ['day', 'client_id']);
    out.invoices = await put('invoices', (T.invoices || []).filter((x) => x.owner === F || ids.includes(x.client_id)), ['id']);
    await c.query('UPDATE invoices SET owner=$1 WHERE owner=$2 AND client_id = ANY($3)', [F, I, fIds]); // made since, for its clients
    const pics = (T.post_images || []).filter((x) => x.owner === F).map((x) => x.id);
    if (pics.length) await c.query('UPDATE post_images SET owner=$1 WHERE id = ANY($2)', [F, pics]);
    for (const t of ['clients', 'invoices']) { const s = (await c.query('SELECT pg_get_serial_sequence($1, $2) s', [t, 'id'])).rows[0].s; if (s) await c.query(`SELECT setval($1, GREATEST((SELECT COALESCE(MAX(id), 0) FROM "${t}"), 1))`, [s]); }
    // 3 · ad accounts: the merged account's back to it; the ones only it had leave the target; the target's own come back
    //     as in the backup (also ones removed since with a Facebook account), keeping ad accounts found since
    const aF = (T.ad_accounts || []).filter((a) => a.owner === F), aI = (T.ad_accounts || []).filter((a) => a.owner === I);
    const iHad = new Set(aI.map((a) => a.id)), fOnly = aF.map((a) => a.id).filter((id) => !iHad.has(id));
    await c.query('DELETE FROM ad_accounts WHERE owner=$1 AND id = ANY($2)', [I, fOnly]);
    out.adAccounts = await put('ad_accounts', aF, ['owner', 'id']);
    await put('ad_accounts', aI, ['owner', 'id'], false);
    const offInI = aI.filter((a) => !a.enabled && aF.some((x) => x.id === a.id && x.enabled)).map((a) => a.id); // the merge ticked these
    if (offInI.length) await c.query('UPDATE ad_accounts SET enabled=false WHERE owner=$1 AND id = ANY($2)', [I, offInI]);
    // 4 · synced Meta rows: back as in the backup up to its day; rows of the merged account's ad accounts synced into the
    //     target since then move to it
    if (Array.isArray(T.raw_rows)) {
      await put('raw_rows', T.raw_rows.filter((r) => r.owner === F), ['owner', 'day']);
      await c.query('DELETE FROM raw_rows WHERE owner=$1 AND day <= $2', [I, bDay]);
      await put('raw_rows', T.raw_rows.filter((r) => r.owner === I), ['owner', 'day']);
    }
    const fSet = new Set(fOnly);
    for (const r of (await c.query(`SELECT to_char(day,'YYYY-MM-DD') AS day, rows FROM raw_rows WHERE owner=$1${Array.isArray(T.raw_rows) ? ' AND day > $2' : ''}`, Array.isArray(T.raw_rows) ? [I, bDay] : [I])).rows) {
      const moved = (r.rows || []).filter((x) => fSet.has(x.accountId)); if (!moved.length) continue;
      await c.query('UPDATE raw_rows SET rows=$3 WHERE owner=$1 AND day=$2', [I, r.day, JSON.stringify((r.rows || []).filter((x) => !fSet.has(x.accountId)))]);
      await c.query('INSERT INTO raw_rows (owner, day, rows) VALUES ($1,$2,$3) ON CONFLICT (owner, day) DO UPDATE SET rows = raw_rows.rows || EXCLUDED.rows', [F, r.day, JSON.stringify(moved)]);
    }
    for (const [t, key] of [['day_meta', ['owner', 'day']], ['pages_seen', ['owner', 'name']], ['campaign_setups', ['owner', 'campaign_id']]]) await put(t, (T[t] || []).filter((x) => x.owner === F), key, false);
    // 5 · settings of the merged account (workbooks, tasks, KPIs, Facebook accounts…) back; the copies the merge made in
    //     the target go; the lists it joined go back to the target's own
    let nSet = 0;
    for (const [k, v] of B) {
      if (!parts(k).includes(F)) continue;
      await set(k, v); nSet++;
      const nk = swap(k, F, I);
      if (!B.has(nk)) await del(nk); else if (MERGED.has(baseOf(k, F))) await set(nk, B.get(nk));
    }
    for (const x of scope.filter((y) => y.owner === I)) { const k = `${I}:cwb:${x.id}`; if (B.has(k)) await set(k, B.get(k)); else await del(k); }
    out.settings = nSet;
    // the target's Facebook accounts: as in the backup, plus ones connected since (not the merged account's)
    const bEx = B.get(`${I}:fbExtras`) || [], fEx = new Set((B.get(`${F}:fbExtras`) || []).map((e) => e.id)), curEx = (await get(`${I}:fbExtras`)) || [];
    await set(`${I}:fbExtras`, [...bEx, ...curEx.filter((e) => e.id !== F && !bEx.some((b) => b.id === e.id) && !fEx.has(e.id))]);
    // 6 · people and shared lists
    const bMB = B.get('mediaBuyers') || [], mb = (await get('mediaBuyers')) || []; let ch = false;
    for (const b of mb) { const o = bMB.find((x) => x.id === b.id); if (o && o.addedById === F && b.addedById !== F) { b.addedById = F; b.addedBy = o.addedBy; ch = true; } }
    if (ch) await set('mediaBuyers', mb);
    for (const [k, v] of B) if (k.startsWith('login:') && v && v.fbId === F) { const cur = await get(k); if (cur && cur.fbId === I) await set(k, { ...cur, fbId: F }); }
    const bRoles = B.get('roles') || {}; if (bRoles[F] !== undefined) { const r = (await get('roles')) || {}; r[F] = bRoles[F]; await set('roles', r); }
    const bTeams = B.get('teams') || [], teams = (await get('teams')) || [], iHadTeam = bTeams.some((t) => (t.members || []).includes(I));
    const bt = bTeams.find((t) => (t.members || []).includes(F)), ct = bt && teams.find((t) => t.id === bt.id);
    if (ct) { for (const t of teams) t.members = (t.members || []).filter((m) => m !== F); ct.members.push(F); if (!iHadTeam && !(bt.members || []).includes(I)) ct.members = ct.members.filter((m) => m !== I); await set('teams', teams); }
    for (const k of ['fullAdmins', 'adminViewers']) { const bl = B.get(k); if (Array.isArray(bl) && bl.includes(F)) { const l = (await get(k)) || []; if (!l.includes(F)) await set(k, [...l, F]); } }
    const bSite = B.get('adminSite'), site = await get('adminSite');
    if (bSite && site && Array.isArray(bSite.people) && Array.isArray(site.people)) { let s = false; for (const x of site.people) { const o = bSite.people.find((y) => y.email === x.email); if (o && o.linkTo === F && x.linkTo === I) { x.linkTo = F; s = true; } } if (s) await set('adminSite', site); }
    const bChats = B.get('telegramChats'), chats = await get('telegramChats');
    if (Array.isArray(bChats) && Array.isArray(chats)) {
      let s = false;
      for (const ch2 of chats) {
        const o = bChats.find((x) => x.id === ch2.id); if (!o) continue;
        const bo = o.owners || (o.owner ? [o.owner] : []); if (!bo.includes(F)) continue;
        let owners = ch2.owners || (ch2.owner ? [ch2.owner] : []); if (!owners.includes(F)) owners = [...owners, F];
        if (!bo.includes(I)) owners = owners.filter((x) => x !== I);
        ch2.owners = owners; ch2.owner = owners[0]; s = true;
      }
      if (s) await set('telegramChats', chats);
    }
    const alias = (await get('fbAlias')) || {}, bAlias = B.get('fbAlias') || {}; delete alias[F];
    for (const [k, v] of Object.entries(bAlias)) if (v === F) alias[k] = F;
    await set('fbAlias', alias);
    const log = (await get('mergeLog')) || [];
    for (const m of log) if (m.from && m.from.id === F && m.into && m.into.id === I && !m.undoneAt) { m.undoneAt = new Date().toISOString(); m.undoneBy = by; }
    await set('mergeLog', log);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  console.log(`[unmerge] ${F} back out of ${I} by ${by}:`, JSON.stringify(out));
  return out;
}

module.exports = { read, plan, run, MAX_GAP };
