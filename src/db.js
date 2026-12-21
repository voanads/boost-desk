// Postgres access. Tables are created on startup.
// Every admin (Facebook login) has their own workspace: clients, ad accounts, synced days and
// settings all carry an `owner` (the admin's Facebook ID) and are only ever read for that owner.
const { Pool, types } = require('pg');
const cfg = require('./config');

types.setTypeParser(1082, (v) => v); // keep DATE as 'YYYY-MM-DD' strings (no timezone shifts)

const pool = new Pool({ connectionString: cfg.databaseUrl, ssl: cfg.pgSsl ? { rejectUnauthorized: false } : false, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000, statement_timeout: 60000 });
// an idle client that errors (e.g. Postgres restarts) must not crash the process
pool.on('error', (e) => console.error('[db] idle client error:', e.message));
// Every write (anything that is not a plain SELECT) moves writeGen on, before it starts and again once it is done.
// src/shared.js keys its shared reads by it, so a read that starts after a change never reuses an older read.
let writeGen = 0;
{
  const rawQuery = pool.query.bind(pool);
  pool.query = (text, ...rest) => {
    const sql = typeof text === 'string' ? text : (text && text.text) || '';
    if (/^\s*SELECT\b/i.test(sql)) return rawQuery(text, ...rest);
    writeGen++;
    const r = rawQuery(text, ...rest);
    if (r && typeof r.finally === 'function') r.finally(() => { writeGen++; }).catch(() => {});
    return r;
  };
}
const getWriteGen = () => writeGen;
const q = (text, params) => pool.query(text, params);

async function init() {
  await q(`
    CREATE TABLE IF NOT EXISTS users (
      fb_id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      token_enc TEXT NOT NULL,
      token_expires TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS clients (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      match TEXT NOT NULL DEFAULT '',             -- (legacy) single alternate name
      pages JSONB NOT NULL DEFAULT '[]',          -- Facebook Page names / IDs this client owns
      type TEXT NOT NULL DEFAULT 'live',          -- live | post | both
      budget NUMERIC(12,2) NOT NULL DEFAULT 0,    -- (unused)
      lives INT NOT NULL DEFAULT 2,               -- (unused)
      account TEXT NOT NULL DEFAULT '',           -- (unused) ad account fallback
      archived BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ad_accounts (
      id TEXT NOT NULL,                           -- act_123
      name TEXT NOT NULL DEFAULT '',
      enabled BOOLEAN NOT NULL DEFAULT true,      -- included in spend sync
      info JSONB NOT NULL DEFAULT '{}',           -- last snapshot (status, balance, …)
      seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS day_entries (
      day DATE NOT NULL,
      client_id INT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      data JSONB NOT NULL DEFAULT '{}',
      PRIMARY KEY (day, client_id)
    );
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS pages JSONB NOT NULL DEFAULT '[]';
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS telegram TEXT NOT NULL DEFAULT '';          -- client's own Telegram group chat id
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS telegram_title TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS pages_seen (
      name TEXT NOT NULL,                         -- Facebook Page names seen in synced campaigns
      last_seen DATE NOT NULL
    );
    CREATE TABLE IF NOT EXISTS job_runs (          -- one run per job and time slot across app copies (runOnce.js)
      name TEXT NOT NULL, slot BIGINT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (name, slot)
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS day_meta (
      day DATE NOT NULL,
      synced_at TIMESTAMPTZ,
      synced_by TEXT,
      unmatched JSONB NOT NULL DEFAULT '[]'
    );
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT '';
    ALTER TABLE ad_accounts ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT '';
    ALTER TABLE day_meta ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT '';
    ALTER TABLE pages_seen ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT '';
    CREATE INDEX IF NOT EXISTS clients_owner_idx ON clients (owner);
    CREATE TABLE IF NOT EXISTS raw_rows (           -- every campaign row a sync downloaded, matched or not
      owner TEXT NOT NULL,
      day DATE NOT NULL,
      rows JSONB NOT NULL DEFAULT '[]',
      PRIMARY KEY (owner, day)
    );
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS service JSONB NOT NULL DEFAULT '{}';
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS topics JSONB NOT NULL DEFAULT '{}';
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS plan JSONB NOT NULL DEFAULT '{}';     -- boost plan: { budget, lives, autoSend, lang }   -- Telegram topic per Page: { page: { id, title } }  -- service fee: price, pay day, description, bill-to details
    CREATE TABLE IF NOT EXISTS invoices (           -- service invoices (Payments tab)
      id SERIAL PRIMARY KEY,
      owner TEXT NOT NULL,
      client_id INT NOT NULL,
      number TEXT NOT NULL,
      date DATE NOT NULL,
      data JSONB NOT NULL,                          -- customer, company, phone, items, discount
      total NUMERIC(12,2) NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      sent_at TIMESTAMPTZ,
      paid_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS invoices_owner_date_idx ON invoices (owner, date);
    CREATE TABLE IF NOT EXISTS campaign_setups (    -- how each boost was set up (Live videos tab), fetched once
      owner TEXT NOT NULL,
      campaign_id TEXT NOT NULL,
      data JSONB NOT NULL,
      fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (owner, campaign_id)
    );
    CREATE TABLE IF NOT EXISTS post_images (        -- pictures of posts in boost plans (uploaded, or read from the post link)
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      mime TEXT NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS page_orders (        -- order counts per Facebook Page per day (from adsbox.biz); no customer data
      day DATE NOT NULL,
      page_id TEXT NOT NULL,
      page_name TEXT NOT NULL DEFAULT '',
      orders INT NOT NULL DEFAULT 0,
      new_c INT NOT NULL DEFAULT 0,
      old_c INT NOT NULL DEFAULT 0,
      total NUMERIC NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (day, page_id)
    );
    ALTER TABLE page_orders ADD COLUMN IF NOT EXISTS o_comment INT NOT NULL DEFAULT 0;   -- orders from live/post comments
    ALTER TABLE page_orders ADD COLUMN IF NOT EXISTS o_messenger INT NOT NULL DEFAULT 0; -- orders from Messenger chats
    ALTER TABLE page_orders ADD COLUMN IF NOT EXISTS o_ad INT NOT NULL DEFAULT 0;        -- orders from ads
    ALTER TABLE page_orders ADD COLUMN IF NOT EXISTS customers INT NOT NULL DEFAULT 0;
  `);
  await require('./adsBox').ensure();   // ADS BOX pay dates → invoices and sends (src/adsBox.js)
  await require('./pmClients').ensure();   // «ស្ថានភាពភ្ញៀវ PM» notes (src/pmClients.js)
  await migrateToWorkspaces();
}

// One-time move from the shared setup to per-admin workspaces: everything that existed before
// belongs to the admin who had been using the app (the one who synced it).
async function migrateToWorkspaces() {
  const legacy = (await q(`SELECT
      (SELECT count(*) FROM clients WHERE owner='')::int +
      (SELECT count(*) FROM ad_accounts WHERE owner='')::int +
      (SELECT count(*) FROM day_meta WHERE owner='')::int +
      (SELECT count(*) FROM pages_seen WHERE owner='')::int AS n`)).rows[0].n;
  if (legacy > 0) {
    const users = (await q('SELECT fb_id, name FROM users ORDER BY updated_at ASC')).rows;
    const syncer = (await q(`SELECT synced_by, count(*) AS n FROM day_meta WHERE owner='' AND synced_by IS NOT NULL GROUP BY synced_by ORDER BY n DESC LIMIT 1`)).rows[0];
    const owner = (syncer && users.find((u) => u.name === syncer.synced_by)) || users[0];
    if (owner) {
      for (const t of ['clients', 'ad_accounts', 'day_meta', 'pages_seen']) await q(`UPDATE ${t} SET owner=$1 WHERE owner=''`, [owner.fb_id]);
      for (const key of ['pageOwners', 'lastSyncCheck']) {
        const r = (await q('SELECT value FROM settings WHERE key=$1', [key])).rows[0];
        if (r) {
          await q(`INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING`, [`${owner.fb_id}:${key}`, JSON.stringify(r.value)]);
          await q('DELETE FROM settings WHERE key=$1', [key]);
        }
      }
      console.log(`[db] existing data moved into ${owner.name}'s workspace`);
    }
  }
  // Primary keys that include the owner (so two admins can both have act_123 or the same day).
  const keys = { ad_accounts: ['owner', 'id'], day_meta: ['owner', 'day'], pages_seen: ['owner', 'name'] };
  for (const [table, cols] of Object.entries(keys)) {
    const cur = (await q(`SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum = ANY(i.indkey)
                          WHERE i.indrelid=$1::regclass AND i.indisprimary`, [table])).rows.map((r) => r.attname);
    if (cur.length !== cols.length || !cols.every((c) => cur.includes(c))) {
      await q(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${table}_pkey`);
      await q(`ALTER TABLE ${table} ADD PRIMARY KEY (${cols.join(', ')})`);
    }
  }
}

// ---- users ----
const upsertUser = (fbId, name, tokenEnc, expires) =>
  q(`INSERT INTO users (fb_id, name, token_enc, token_expires, updated_at) VALUES ($1,$2,$3,$4,now())
     ON CONFLICT (fb_id) DO UPDATE SET name=$2, token_enc=$3, token_expires=$4, updated_at=now()`, [fbId, name, tokenEnc, expires]);
const getUser = async (fbId) => (await q('SELECT * FROM users WHERE fb_id=$1', [fbId])).rows[0] || null;
// Admins whose login is still valid — scheduled jobs run once per admin, each on their own data.
const allUsers = async () => (await q('SELECT * FROM users ORDER BY lower(name)')).rows;

// The app owner controls auto sync for every account. OWNER_FB_ID wins; otherwise the owner is
// picked once (the admin with the most clients, then the most synced days) and remembered.
async function ownerId() {
  if (process.env.OWNER_FB_ID) return process.env.OWNER_FB_ID.trim();
  const saved = await getSetting('ownerId', null);
  if (saved) return saved;
  const r = (await q(`SELECT u.fb_id FROM users u
    ORDER BY (SELECT count(*) FROM clients c WHERE c.owner=u.fb_id) DESC,
             (SELECT count(*) FROM raw_rows r WHERE r.owner=u.fb_id) DESC, u.updated_at ASC LIMIT 1`)).rows[0];
  if (!r) return null;
  await setSetting('ownerId', r.fb_id);
  return r.fb_id;
}
// Remove an account and everything in its workspace (clients, days, ad accounts, settings).
async function removeUser(fbId) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('DELETE FROM clients WHERE owner=$1', [fbId]); // day_entries go with them
    for (const t of ['ad_accounts', 'day_meta', 'pages_seen', 'raw_rows', 'campaign_setups', 'invoices']) await c.query(`DELETE FROM ${t} WHERE owner=$1`, [fbId]);
    await c.query("DELETE FROM settings WHERE starts_with(key, $1)", [fbId + ':']);
    await c.query('DELETE FROM users WHERE fb_id=$1', [fbId]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
// Removed accounts can't log back in until the owner unblocks them.
const blockedUsers = () => getSetting('blockedIds', {});
async function setBlocked(fbId, name, on) {
  const b = await blockedUsers();
  if (on) b[fbId] = { name, at: new Date().toISOString() }; else delete b[fbId];
  await setSetting('blockedIds', b);
}
const activeUsers = async () =>
  (await q(`SELECT * FROM users WHERE token_expires IS NULL OR token_expires > now() ORDER BY updated_at DESC`)).rows;

// ---- clients ----
const clientRow = (r) => ({ ...r, budget: Number(r.budget), pages: Array.isArray(r.pages) ? r.pages : [], service: r.service && typeof r.service === 'object' ? r.service : {}, topics: r.topics && typeof r.topics === 'object' ? r.topics : {}, plan: r.plan && typeof r.plan === 'object' ? r.plan : {} });
const listClients = async (owner) => (await q('SELECT * FROM clients WHERE owner=$1 ORDER BY archived, lower(name)', [owner])).rows.map(clientRow);
async function createClient(owner, c) {
  const r = await q(`INSERT INTO clients (owner, name, match, pages, type, telegram, telegram_title) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [owner, c.name, c.match || '', JSON.stringify(c.pages || []), c.type || 'live', c.telegram || '', c.telegram_title || '']);
  return clientRow(r.rows[0]);
}
async function updateClient(owner, id, c) {
  const allowed = ['name', 'match', 'pages', 'type', 'archived', 'telegram', 'telegram_title', 'service', 'topics', 'plan'];
  const keys = Object.keys(c).filter((k) => allowed.includes(k));
  if (!keys.length) return null;
  const sets = keys.map((k, i) => `${k}=$${i + 3}`).join(', ');
  const r = await q(`UPDATE clients SET ${sets} WHERE id=$1 AND owner=$2 RETURNING *`, [id, owner, ...keys.map((k) => (k === 'pages' || k === 'service' || k === 'topics' || k === 'plan' ? JSON.stringify(c[k]) : c[k]))]);
  return r.rows[0] ? clientRow(r.rows[0]) : null;
}
// ---- invoices ----
const invRow = (r) => r && ({ id: r.id, clientId: r.client_id, number: r.number, date: r.date, ...r.data, total: Number(r.total), createdBy: r.created_by, createdAt: r.created_at, sentAt: r.sent_at, paidAt: r.paid_at });
const INV_COLS = "id, client_id, number, to_char(date,'YYYY-MM-DD') AS date, data, total, created_by, created_at, sent_at, paid_at";
// Invoice numbers are shared by every account (one company): IN<yy>-<running number>.
async function nextInvoiceNumber(date) {
  const r = await q(`INSERT INTO settings (key, value) VALUES ('invoiceSeq', '1'::jsonb)
                     ON CONFLICT (key) DO UPDATE SET value = to_jsonb((settings.value #>> '{}')::int + 1) RETURNING value`);
  return `IN${String(date).slice(2, 4)}-${String(Number(r.rows[0].value)).padStart(4, '0')}`;
}
// A typed number like "IN26-1468" moves the running number up to it, so the next invoice follows on.
async function bumpInvoiceSeq(number) {
  const m = String(number).match(/(\d+)\s*$/); if (!m) return;
  const n = parseInt(m[1], 10), cur = Number(await getSetting('invoiceSeq', 0)) || 0;
  if (n > cur && n < 1e7) await setSetting('invoiceSeq', n);
}
const invoiceNumberUsed = async (number, exceptId = 0) => (await q('SELECT 1 FROM invoices WHERE lower(number)=lower($1) AND id<>$2', [number, exceptId])).rowCount > 0;
async function renumberInvoice(owner, id, number) {
  await q('UPDATE invoices SET number=$3 WHERE owner=$1 AND id=$2', [owner, id, number]);
  await bumpInvoiceSeq(number);
  return getInvoice(owner, id);
}
async function createInvoice(owner, inv, by) {
  const number = inv.number || await nextInvoiceNumber(inv.date);
  if (inv.number) await bumpInvoiceSeq(inv.number);
  const r = await q(`INSERT INTO invoices (owner, client_id, number, date, data, total, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${INV_COLS}`,
    [owner, inv.clientId, number, inv.date, JSON.stringify(inv.data), inv.total, by || '']);
  return invRow(r.rows[0]);
}
const listInvoices = async (owner, from, to) => (await q(`SELECT ${INV_COLS} FROM invoices WHERE owner=$1 AND date BETWEEN $2 AND $3 ORDER BY date DESC, id DESC`, [owner, from, to])).rows.map(invRow);
const getInvoice = async (owner, id) => invRow((await q(`SELECT ${INV_COLS} FROM invoices WHERE owner=$1 AND id=$2`, [owner, id])).rows[0]);
const markInvoice = async (owner, id, { sent, paid }) => {
  if (sent !== undefined) await q('UPDATE invoices SET sent_at=$3 WHERE owner=$1 AND id=$2', [owner, id, sent ? new Date() : null]);
  if (paid !== undefined) await q('UPDATE invoices SET paid_at=$3 WHERE owner=$1 AND id=$2', [owner, id, paid ? new Date() : null]);
  return getInvoice(owner, id);
};
const deleteInvoice = (owner, id) => q('DELETE FROM invoices WHERE owner=$1 AND id=$2', [owner, id]);
const deleteClient = (owner, id) => q('DELETE FROM clients WHERE id=$1 AND owner=$2', [id, owner]);
const ownsClient = async (owner, id) => (await q('SELECT 1 FROM clients WHERE id=$1 AND owner=$2', [id, owner])).rowCount > 0;

// ---- ad accounts ----
async function saveAccounts(owner, list) {
  for (const a of list) {
    await q(`INSERT INTO ad_accounts (owner, id, name, info, seen_at) VALUES ($1,$2,$3,$4,now())
             ON CONFLICT (owner, id) DO UPDATE SET name=$3, info=$4, seen_at=now()`, [owner, a.id, a.name, a]);
  }
}
const listAccounts = async (owner) => (await q('SELECT * FROM ad_accounts WHERE owner=$1 ORDER BY enabled DESC, lower(name)', [owner])).rows;
const setAccountEnabled = (owner, id, enabled) => q('UPDATE ad_accounts SET enabled=$3 WHERE owner=$1 AND id=$2', [owner, id, !!enabled]);
const enabledAccountIds = async (owner) => (await q('SELECT id FROM ad_accounts WHERE owner=$1 AND enabled', [owner])).rows.map((r) => r.id);
// Ad accounts Meta no longer lists for this login are dropped (their rows stay in raw_rows but no longer count).
const pruneAccounts = async (owner, keepIds) => (await q('DELETE FROM ad_accounts WHERE owner=$1 AND NOT (id = ANY($2)) RETURNING id', [owner, keepIds])).rows.map((r) => r.id);

// ---- Facebook Pages seen in campaigns (for the "add Page" picker) ----
async function notePages(owner, names, day) {
  for (const n of new Set(names.filter(Boolean))) {
    await q(`INSERT INTO pages_seen (owner, name, last_seen) VALUES ($1,$2,$3)
             ON CONFLICT (owner, name) DO UPDATE SET last_seen=GREATEST(pages_seen.last_seen, $3)`, [owner, n, day]);
  }
}
const listPagesSeen = async (owner) =>
  (await q(`SELECT name, to_char(last_seen,'YYYY-MM-DD') AS last_seen FROM pages_seen WHERE owner=$1 ORDER BY last_seen DESC, name`, [owner])).rows;

// ---- settings (global) and per-admin settings ----
async function getSetting(key, fallback) {
  const r = (await q('SELECT value FROM settings WHERE key=$1', [key])).rows[0];
  return r ? r.value : fallback;
}
const setSetting = (key, value) =>
  q(`INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2`, [key, JSON.stringify(value)]);
const getUserSetting = (owner, key, fallback) => getSetting(`${owner}:${key}`, fallback);
const setUserSetting = (owner, key, value) => setSetting(`${owner}:${key}`, value);

// ---- days (always through the owner's clients) ----
async function getDay(owner, day) {
  const rows = (await q(`SELECT e.client_id, e.data FROM day_entries e JOIN clients c ON c.id=e.client_id
                         WHERE e.day=$1 AND c.owner=$2`, [day, owner])).rows;
  const meta = (await q('SELECT * FROM day_meta WHERE day=$1 AND owner=$2', [day, owner])).rows[0] || null;
  const entries = {};
  for (const r of rows) entries[r.client_id] = r.data;
  return { day, entries, meta };
}
// The owner is checked in SQL too: a client of another workspace reads as empty and is never written.
async function getEntry(owner, day, clientId) {
  if (!owner) throw new Error('getEntry needs the owner');
  return (await q(`SELECT e.data FROM day_entries e JOIN clients c ON c.id=e.client_id
                   WHERE e.day=$1 AND e.client_id=$2 AND c.owner=$3`, [day, clientId, owner])).rows[0]?.data || {};
}
async function putEntry(owner, day, clientId, data) {
  if (!owner) throw new Error('putEntry needs the owner');
  return q(`INSERT INTO day_entries (day, client_id, data)
            SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM clients WHERE id=$2 AND owner=$4)
            ON CONFLICT (day, client_id) DO UPDATE SET data=EXCLUDED.data`, [day, clientId, data, owner]);
}
const putDayMeta = (owner, day, syncedBy, unmatched) =>
  q(`INSERT INTO day_meta (owner, day, synced_at, synced_by, unmatched) VALUES ($1, $2, now(), $3, $4)
     ON CONFLICT (owner, day) DO UPDATE SET synced_at=now(), synced_by=$3, unmatched=$4`, [owner, day, syncedBy, JSON.stringify(unmatched)]);
// Saved campaign rows, so matching can be re-run when clients change (no Meta call needed).
// Campaigns the user set to Live or Post by hand ({ campaignId: 'live' | 'post' }) are stamped on every row read.
async function stampKinds(owner, rows) {
  const ov = (await getUserSetting(owner, 'kindOverride', {})) || {};
  for (const r of rows || []) { const k = r && r.campaignId && ov[r.campaignId]; if (k) r.kindOverride = k; else if (r) delete r.kindOverride; }
  return rows;
}
const getRaw = async (owner, day) => { const r = (await q('SELECT rows FROM raw_rows WHERE owner=$1 AND day=$2', [owner, day])).rows[0]?.rows || null; return r ? stampKinds(owner, r) : r; };
const putRaw = (owner, day, rows) =>
  q(`INSERT INTO raw_rows (owner, day, rows) VALUES ($1,$2,$3) ON CONFLICT (owner, day) DO UPDATE SET rows=$3`, [owner, day, JSON.stringify(rows)]);
// Rows of unticked (or removed) ad accounts are left out unless { all: true } — the tick decides what counts, past days too.
const listRaw = async (owner, from = '2000-01-01', to = '2999-12-31', { all = false } = {}) => {
  const days = (await q(`SELECT to_char(day,'YYYY-MM-DD') AS day, rows FROM raw_rows WHERE owner=$1 AND day BETWEEN $2 AND $3 ORDER BY day`, [owner, from, to])).rows;
  if (!all) { const on = new Set(await enabledAccountIds(owner)); for (const d of days) d.rows = (d.rows || []).filter((r) => !r.accountId || on.has(r.accountId)); }
  await stampKinds(owner, days.flatMap((d) => d.rows || []));
  return days;
};
const getSetups = async (owner, ids) => (ids.length ? (await q('SELECT campaign_id, data FROM campaign_setups WHERE owner=$1 AND campaign_id = ANY($2)', [owner, ids])).rows : []);
const putSetup = (owner, id, data) =>
  q(`INSERT INTO campaign_setups (owner, campaign_id, data) VALUES ($1,$2,$3) ON CONFLICT (owner, campaign_id) DO UPDATE SET data=$3, fetched_at=now()`, [owner, id, JSON.stringify(data)]);
const setDayUnmatched = (owner, day, unmatched) =>
  q(`UPDATE day_meta SET unmatched=$3 WHERE owner=$1 AND day=$2`, [owner, day, JSON.stringify(unmatched)]);
const monthEntries = async (owner, from, to) =>
  (await q(`SELECT to_char(e.day,'YYYY-MM-DD') AS day, e.client_id, e.data FROM day_entries e JOIN clients c ON c.id=e.client_id
            WHERE c.owner=$1 AND e.day BETWEEN $2 AND $3`, [owner, from, to])).rows;

// ---- post pictures (boost plans) ----
async function putPostImage(owner, mime, buf) {
  const id = require('crypto').randomBytes(12).toString('hex');
  await q('INSERT INTO post_images (id, owner, mime, data) VALUES ($1,$2,$3,$4)', [id, owner, mime, buf]);
  return id;
}
const getPostImage = async (owner, id) => (await q('SELECT mime, data FROM post_images WHERE id=$1 AND owner=$2', [String(id), owner])).rows[0] || null;

module.exports = {
  putPostImage, getPostImage,
  pool, init, getSetups, putSetup, getWriteGen,
  upsertUser, getUser, activeUsers, allUsers, ownerId, removeUser, blockedUsers, setBlocked,
  listClients, createClient, updateClient, deleteClient, ownsClient,
  createInvoice, listInvoices, getInvoice, markInvoice, deleteInvoice, renumberInvoice, invoiceNumberUsed,
  notePages, listPagesSeen, getSetting, setSetting, getUserSetting, setUserSetting,
  saveAccounts, listAccounts, setAccountEnabled, enabledAccountIds, pruneAccounts,
  getDay, getEntry, putEntry, putDayMeta, monthEntries, getRaw, putRaw, listRaw, setDayUnmatched, stampKinds,
};
