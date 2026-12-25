// ADS BOX invoices → Boost Desk (owner, 22 Dec 2026).
//   «Every invoice made in ADS BOX shows up in Boost Desk by itself, ready to send, so the PM only presses Send.
//    Boost Desk does not make a second invoice or a second number for the same thing.»
// · Read every 5 minutes (and when a PM opens Payments) from ADS BOX's /invoices list with a since cursor. The cursor is
//   saved only after a page is stored, so a failed call (ADS BOX asleep) just tries again next time.
// · Kept once per ADS BOX invoice id (adsbox_invoices). A matched customer also gets a copy in Boost Desk's own invoices
//   table (data.abInv = the ADS BOX id) with ADS BOX's number, so it shows in Payments like any invoice and Boost Desk's
//   running number moves past it. The picture / PDF are ADS BOX's own files, fetched once and kept.
// · Matched by line_id, then customer_no (an earlier invoice of the same customer), then team code, then Page. No match →
//   «New customers from ADS BOX» in Payments: the PM links it to a client or picks the Telegram group by hand.
// · paid / void follow ADS BOX: never sent, shown greyed. After a send, ADS BOX is told (/sent) when line_id is known.
// · A customer who has an ADS BOX invoice for the month gets no Boost Desk pay-date draft from the ADS BOX pull (adsBox.js).
//   Boost Desk's own invoices for customers without an ADS BOX invoice are unchanged.
const db = require('./db');
const AB = require('./adsBox');
const telegram = require('./telegram');
const invoice = require('./invoice');

const LIMIT = 200;        // per call (ADS BOX allows up to 500)
const MAX_PAGES = 25;     // per run; the rest comes next run
const SETTING = 'adsBoxInvCursor';

// ---- pure helpers (tested in test/adsBoxInvoices.test.js) ----
const str = (x, n = 200) => String(x == null ? '' : x).trim().slice(0, n);
const num = (x) => (Number.isFinite(Number(x)) ? Math.round(Number(x) * 100) / 100 : 0);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
/** One ADS BOX invoice as Boost Desk keeps it, or null when it has no id. */
function normInvoice(r) {
  if (!r || !str(r.id)) return null;
  const lines = (Array.isArray(r.lines) ? r.lines : []).slice(0, 30).map((l) => ({ description: str(l.description, 300), qty: num(l.qty), unit_price: num(l.unit_price), amount: num(l.amount) }));
  const total = num(r.total), deposit = num(r.deposit);
  return {
    id: str(r.id, 80), invoice_no: str(r.invoice_no, 40), invoice_date: isDay(r.invoice_date) ? r.invoice_date : str(r.created_at).slice(0, 10),
    customer_name: str(r.customer_name), company_name: str(r.company_name), phone: str(r.phone, 60), currency: str(r.currency, 8).toUpperCase() || 'USD',
    lines, subtotal: num(r.subtotal), discount: num(r.discount), total, deposit, balance: r.balance == null ? num(total - deposit) : num(r.balance),
    paid: r.paid === true, void: r.void === true, voided_at: str(r.voided_at, 40) || null, created_at: str(r.created_at, 40), changed_at: str(r.changed_at, 40),
    issued_by_name: str(r.issued_by_name, 120), line_id: str(r.line_id, 80) || null, customer_no: r.customer_no == null ? null : str(r.customer_no, 40) || null,
    team_code: str(r.team_code, 40).toUpperCase(), page: str(r.page),
  };
}
/** The cursor after one page: ADS BOX's next_since (or the old one if it sent none), and whether to read again at once. */
function nextCursor(prev, res, limit = LIMIT) {
  const list = (res && Array.isArray(res.invoices)) ? res.invoices : [];
  const since = res && res.next_since ? String(res.next_since) : (prev || '');
  return { since, more: list.length >= limit && since !== (prev || '') };
}
/** Several pages can repeat an invoice (the cursor overlaps, or it changed): keep each id once, the latest change. */
function dedupe(list) {
  const by = new Map();
  for (const r of list.map(normInvoice).filter(Boolean)) { const old = by.get(r.id); if (!old || String(r.changed_at) >= String(old.changed_at)) by.set(r.id, r); }
  return [...by.values()];
}
/** Can a PM send it? Not when ADS BOX says paid or cancelled. */
const toSend = (r) => !!r && !r.paid && !r.void;
/** Boost Desk's invoice data for an ADS BOX invoice (the dialog, Payments and the Telegram message read it). */
function mirrorData(r) {
  return {
    customer: r.customer_name, company: r.company_name || r.page || '', phone: r.phone,
    items: r.lines.map((l) => ({ description: l.description, qty: l.qty, price: l.unit_price })), discount: r.discount,
    abInv: r.id, deposit: r.deposit, balance: r.balance, currency: r.currency, issuedBy: r.issued_by_name,
    void: r.void, ...(r.line_id ? { adsBox: { line: r.line_id, code: r.team_code } } : {}),
  };
}
/**
 * The Boost Desk client of an ADS BOX invoice. ctx = { clients, lines: {line_id → {owner, client_id}}, nos: {customer_no → {owner, client_id}} }.
 * Order (owner, 22 Dec 2026): line_id, then customer_no, then team code, then Page.
 */
function pickClient(r, ctx) {
  const byKey = (k) => k && ctx.clients.find((c) => c.owner === k.owner && c.id === k.client_id);
  const a = r.line_id && byKey((ctx.lines || {})[r.line_id]); if (a) return { client: a, how: 'line' };
  const b = r.customer_no && byKey((ctx.nos || {})[r.customer_no]); if (b) return { client: b, how: 'customer_no' };
  const m = AB.matchClient({ team_code: r.team_code, page: r.page, customer: r.customer_name }, ctx.clients);
  if (m.client) return { client: m.client, how: m.how === 'code' ? 'team_code' : 'page' };
  return { client: null, why: m.why };
}
/** Which PM's team a code like «NSK104» belongs to: the one owner whose clients use that letter prefix, else ''. */
function teamOwner(code, clients) {
  const pre = (s) => (String(s || '').toUpperCase().match(/^[A-Z]+/) || [''])[0];
  const p = pre(code); if (!p) return '';
  const owners = new Set(clients.filter((c) => pre((c.service || {}).adsBox) === p || pre((c.service || {}).adsBoxAlso) === p).map((c) => c.owner));
  return owners.size === 1 ? [...owners][0] : '';
}
// Names typed in ADS BOX can differ by a letter from Boost Desk's («Nuon Ni» / «Noun Ni»): letters only, one slip allowed.
const nameKey = (s) => String(s || '').toLowerCase().replace(/[^a-z\u1780-\u17ff]/g, '');
function near(a, b) {   // a swap or one letter more / less / different (optimal string alignment distance ≤ 1)
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length] <= 1;
}
/** The Boost Desk PM who made it in ADS BOX (issued_by_name), else ''. users = [{ fb_id, name, clients }] (clients = how many). */
function issuerOwner(name, users) {
  const k = nameKey(name); if (!k) return '';
  let hit = users.filter((u) => nameKey(u.name) === k);
  if (!hit.length) hit = users.filter((u) => near(nameKey(u.name), k));
  if (hit.length > 1) hit = hit.filter((u) => u.clients > 0);   // the owner's own login and their PM login can share a name
  return hit.length === 1 ? hit[0].fb_id : '';
}
/**
 * Which PM a new customer goes to (owner, 22 Dec 2026: «so PMs of different teams don't mix up customers»):
 * the team of its ADS BOX code, else the PM who made the invoice in ADS BOX, else nobody — Admin / COO picks the PM.
 */
function whoFor(r, clients, users) {
  const t = teamOwner(r.team_code, clients); if (t) return { owner: t, how: 'team' };
  const i = issuerOwner(r.issued_by_name, users); if (i) return { owner: i, how: 'issuer' };
  return { owner: '', how: '' };
}
/** «New customers from ADS BOX» for one PM: only the ones given to them (or that they already sent), newest first. */
function newCustomersFor(owner, rows) {
  return rows.filter((r) => !r.client_id && (r.assigned === owner || (!r.assigned && r.owner === owner)))
    .sort((a, b) => String(b.invoice_date).localeCompare(String(a.invoice_date)) || String(b.invoice_no).localeCompare(String(a.invoice_no)));
}

// ---- storage ----
let ready = null;
const ensure = () => (ready = ready || db.pool.query(`CREATE TABLE IF NOT EXISTS adsbox_invoices (   -- one row per ADS BOX invoice id
    id TEXT PRIMARY KEY, invoice_no TEXT NOT NULL DEFAULT '', invoice_date DATE, row JSONB NOT NULL DEFAULT '{}',
    paid BOOLEAN NOT NULL DEFAULT false, void BOOLEAN NOT NULL DEFAULT false, changed_at TEXT NOT NULL DEFAULT '',
    line_id TEXT, customer_no TEXT, team_code TEXT NOT NULL DEFAULT '',
    owner TEXT, client_id INT, how TEXT NOT NULL DEFAULT '', bd_invoice_id INT, note TEXT NOT NULL DEFAULT '',
    sent JSONB,                      -- { at, by, to, chat, reported } for sends from «New customers» (no Boost Desk copy)
    png BYTEA, pdf BYTEA, file_of TEXT NOT NULL DEFAULT '',   -- ADS BOX's own picture / PDF, kept; file_of = the changed_at they were drawn for
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
  ALTER TABLE adsbox_invoices ADD COLUMN IF NOT EXISTS assigned TEXT;              -- the PM a new customer is given to
  ALTER TABLE adsbox_invoices ADD COLUMN IF NOT EXISTS assigned_how TEXT NOT NULL DEFAULT '';   -- team | issuer | admin
  CREATE INDEX IF NOT EXISTS adsbox_invoices_line ON adsbox_invoices (line_id);
  CREATE INDEX IF NOT EXISTS adsbox_invoices_open ON adsbox_invoices (client_id) WHERE client_id IS NULL;`).catch((e) => { ready = null; throw e; }));
const COLS = "id, assigned, assigned_how, invoice_no, to_char(invoice_date,'YYYY-MM-DD') AS invoice_date, row, paid, void, changed_at, line_id, customer_no, team_code, owner, client_id, how, bd_invoice_id, note, sent, file_of, (png IS NOT NULL) AS has_png";
const shape = (x) => x && ({ ...x.row, ...x, row: undefined });
const getRow = async (id) => shape((await db.pool.query(`SELECT ${COLS} FROM adsbox_invoices WHERE id=$1`, [id])).rows[0]);
const allClients = async () => (await db.pool.query("SELECT * FROM clients WHERE NOT archived AND owner <> ''")).rows
  .map((r) => ({ ...r, pages: Array.isArray(r.pages) ? r.pages : [], service: r.service && typeof r.service === 'object' ? r.service : {} }));
async function matchCtx() {
  await AB.ensure();
  const lines = {}, nos = {};
  for (const b of (await db.pool.query('SELECT line_id, owner, client_id FROM adsbox_bills')).rows) lines[b.line_id] = { owner: b.owner, client_id: b.client_id };
  for (const x of (await db.pool.query('SELECT line_id, customer_no, owner, client_id FROM adsbox_invoices WHERE client_id IS NOT NULL')).rows) {
    if (x.line_id && !lines[x.line_id]) lines[x.line_id] = { owner: x.owner, client_id: x.client_id };
    if (x.customer_no && !nos[x.customer_no]) nos[x.customer_no] = { owner: x.owner, client_id: x.client_id };
  }
  const clients = await allClients(), count = {};
  for (const c of clients) count[c.owner] = (count[c.owner] || 0) + 1;
  return { clients, lines, nos, users: (await db.allUsers()).map((u) => ({ fb_id: u.fb_id, name: u.name, clients: count[u.fb_id] || 0 })) };
}

// Boost Desk's running number moves past a normal ADS BOX number (IN26-1723), so its own next invoice never repeats it.
// A number typed by hand far ahead of the series (or in another shape) leaves the series alone.
async function bumpSeq(number) {
  const m = String(number).match(/^IN\d{2}-(\d{1,6})$/i); if (!m) return;
  const n = parseInt(m[1], 10), cur = Number(await db.getSetting('invoiceSeq', 0)) || 0;
  if (n > cur && n <= cur + 500) await db.setSetting('invoiceSeq', n);
}
// The copy in Boost Desk's invoices table (owner + client), made once per ADS BOX id.
async function mirror(r, client, how) {
  const same = (await db.pool.query("SELECT id, owner FROM invoices WHERE data->>'abInv' = $1 LIMIT 1", [r.id])).rows[0];
  let invId = same ? same.id : null;
  if (!invId) {
    // The same number on a Boost Desk invoice (both systems give out IN26 numbers): owner, 25 Dec 2026 — an invoice a PM
    // made never waits for Admin, so it is copied anyway and flagged. An unsent Boost Desk invoice of the same client with
    // that number is the same bill: it is marked replaced, so only the ADS BOX one is sent.
    const others = r.invoice_no ? (await db.pool.query(`SELECT i.id, i.owner, i.client_id, i.sent_at, i.paid_at, c.name AS client FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
      WHERE lower(i.number)=lower($1) AND coalesce(i.data->>'abInv','') <> $2`, [r.invoice_no, r.id])).rows : [];
    let numberClash = null;
    for (const o of others) {
      if (o.owner === client.owner && o.client_id === client.id && !o.sent_at && !o.paid_at) await db.pool.query('UPDATE invoices SET data = data || $3::jsonb WHERE owner=$1 AND id=$2', [o.owner, o.id, JSON.stringify({ replacedBy: r.invoice_no })]);
      else numberClash = { client: o.client || 'another client', sent: !!o.sent_at, paid: !!o.paid_at };
    }
    const ins = await db.pool.query('INSERT INTO invoices (owner, client_id, number, date, data, total, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [client.owner, client.id, r.invoice_no || ('ADS-' + r.id.slice(0, 8)), r.invoice_date, JSON.stringify({ ...mirrorData(r), ...(numberClash ? { numberClash } : {}) }), r.total, 'ADS BOX · ' + (r.issued_by_name || '')]);
    invId = ins.rows[0].id;
    if (r.paid) await db.markInvoice(client.owner, invId, { paid: true });
  }
  await db.pool.query('UPDATE adsbox_invoices SET owner=$2, client_id=$3, how=$4, bd_invoice_id=$5, note=\'\', updated_at=now() WHERE id=$1', [r.id, client.owner, client.id, how, invId]);
  await takeOverBill(r, client, invId);
  return invId;
}
// The ADS BOX pull's pay-date bill for the same sale (or an unsent automatic draft of the same customer and month) now
// points at the ADS BOX invoice; the unsent draft is kept but marked replaced, so only one invoice is sent.
async function takeOverBill(r, client, invId) {
  const ym = String(r.invoice_date).slice(0, 7);
  // an invoice tied to a sale covers that sale only; one with no sale (a new customer) covers that customer's month
  const bills = (await db.pool.query(`SELECT line_id, invoice_id FROM adsbox_bills WHERE state='open' AND owner=$1 AND client_id=$2
    AND (CASE WHEN $3 <> '' THEN line_id=$3 ELSE to_char(pay_date,'YYYY-MM')=$4 END)`, [client.owner, client.id, r.line_id || '', ym])).rows;
  for (const b of bills) {
    if (b.invoice_id === invId) continue;
    const old = b.invoice_id && await db.getInvoice(client.owner, b.invoice_id);
    if (old && !old.abInv && !old.sentAt) await db.pool.query(`UPDATE invoices SET data = data || $3::jsonb WHERE owner=$1 AND id=$2`, [client.owner, old.id, JSON.stringify({ replacedBy: r.invoice_no })]);
    if (!old || !old.sentAt || b.line_id === r.line_id) await db.pool.query('UPDATE adsbox_bills SET invoice_id=$2, invoice_no=$3 WHERE line_id=$1', [b.line_id, invId, r.invoice_no]);
  }
}
// One ADS BOX invoice in: kept once by id; a newer change updates it (the copy, paid, cancelled, the files).
async function upsert(r, ctx) {
  const old = await getRow(r.id);
  if (old && String(old.changed_at) > String(r.changed_at)) return 'older';
  await bumpSeq(r.invoice_no);   // every ADS BOX number (matched or not, even cancelled) is taken: Boost Desk's next one follows it
  await db.pool.query(`INSERT INTO adsbox_invoices (id, invoice_no, invoice_date, row, paid, void, changed_at, line_id, customer_no, team_code)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    ON CONFLICT (id) DO UPDATE SET invoice_no=EXCLUDED.invoice_no, invoice_date=EXCLUDED.invoice_date, row=EXCLUDED.row, paid=EXCLUDED.paid,
      void=EXCLUDED.void, changed_at=EXCLUDED.changed_at, line_id=EXCLUDED.line_id, customer_no=EXCLUDED.customer_no, team_code=EXCLUDED.team_code,
      png = CASE WHEN adsbox_invoices.changed_at = EXCLUDED.changed_at THEN adsbox_invoices.png END,
      pdf = CASE WHEN adsbox_invoices.changed_at = EXCLUDED.changed_at THEN adsbox_invoices.pdf END, updated_at=now()`,
  [r.id, r.invoice_no, isDay(r.invoice_date) ? r.invoice_date : null, JSON.stringify(r), r.paid, r.void, r.changed_at, r.line_id, r.customer_no, r.team_code]);
  if (old && old.bd_invoice_id) {   // the copy follows ADS BOX: lines, totals, paid, cancelled (its number stays unless free)
    const inv = await db.getInvoice(old.owner, old.bd_invoice_id);
    if (inv) {
      await db.pool.query('UPDATE invoices SET date=$3, total=$4, data = data || $5::jsonb WHERE owner=$1 AND id=$2', [old.owner, inv.id, r.invoice_date, r.total, JSON.stringify(mirrorData(r))]);
      if (r.invoice_no && r.invoice_no !== inv.number && !(await db.invoiceNumberUsed(r.invoice_no, inv.id))) await db.renumberInvoice(old.owner, inv.id, r.invoice_no);
      if (r.paid !== !!inv.paidAt) await db.markInvoice(old.owner, inv.id, { paid: r.paid });
      return old ? 'updated' : 'new';
    }
  }
  if (r.void) return old ? 'void' : 'new-void';   // a cancelled invoice is kept (greyed), never matched or sent
  const m = pickClient(r, ctx);
  if (m.client) {
    await mirror(r, m.client, m.how);
    if (r.line_id && !ctx.lines[r.line_id]) ctx.lines[r.line_id] = { owner: m.client.owner, client_id: m.client.id };
    if (r.customer_no && !ctx.nos[r.customer_no]) ctx.nos[r.customer_no] = { owner: m.client.owner, client_id: m.client.id };
  }
  else await giveTo(r, ctx, m.why);
  return old ? 'updated' : 'new';
}

// ---- the read (every 5 minutes, and when a PM opens Payments) ----
let running = null;
function sync(log = () => {}) { return (running = running || run(log).finally(() => { running = null; })); }
async function run(log) {
  if (!AB.on()) return { off: true };
  await ensure();
  const cur = (await db.getSetting(SETTING, {})) || {};
  let since = cur.since || '', got = 0, pages = 0;
  const ctx = await matchCtx();
  try {
    for (; pages < MAX_PAGES; pages++) {
      const res = await AB.call(`/api/integrations/boost-desk/invoices?since=${encodeURIComponent(since)}&limit=${LIMIT}`);
      for (const r of dedupe(res.invoices || [])) { await upsert(r, ctx); got++; }
      const n = nextCursor(since, res);
      since = n.since;
      await db.setSetting(SETTING, { since, at: new Date().toISOString(), got: (cur.got || 0) + got, error: '' });   // saved only after the page is stored
      if (!n.more) break;
    }
  } catch (e) {   // ADS BOX asleep or down: the cursor stays where the last stored page left it
    await db.setSetting(SETTING, { ...cur, since, error: e.message.slice(0, 300), errorAt: new Date().toISOString() });
    log('ADS BOX invoices read failed:', e.message);
    throw e;
  } finally {
    await rematch(ctx).catch((e) => log('ADS BOX invoices rematch failed:', e.message));
    await reportPending(log).catch(() => {});
  }
  return { got, pages: pages + 1 };
}
// A new customer goes to one PM only (team code, else who made it in ADS BOX); an Admin's choice is never overwritten.
async function giveTo(r, ctx, why) {
  const w = whoFor(r, ctx.clients, ctx.users);
  await db.pool.query(`UPDATE adsbox_invoices SET note=$2, assigned = CASE WHEN assigned_how='admin' THEN assigned ELSE nullif($3,'') END,
    assigned_how = CASE WHEN assigned_how='admin' THEN assigned_how ELSE $4 END WHERE id=$1 AND client_id IS NULL`, [r.id, why || '', w.owner, w.how]);
}
// Unmatched ones get another try each run (a client may have been linked since).
async function rematch(ctx) {
  const open = (await db.pool.query(`SELECT ${COLS} FROM adsbox_invoices WHERE client_id IS NULL AND owner IS NULL AND NOT void AND NOT paid`)).rows.map(shape);
  for (const r of open) { const m = pickClient(r, ctx); if (m.client) await mirror(r, m.client, m.how); else if (r.assigned_how !== 'admin') await giveTo(r, ctx, m.why); }
}
// Admin / COO gives a new customer to a PM ('' = back to «not given yet»).
async function assign(id, owner) {
  await ensure();
  const users = await db.allUsers();
  if (owner && !users.some((u) => u.fb_id === owner)) throw Object.assign(new Error('Pick a PM.'), { status: 400 });
  const r = await db.pool.query(`UPDATE adsbox_invoices SET assigned=nullif($2,''), assigned_how=CASE WHEN $2='' THEN '' ELSE 'admin' END, updated_at=now()
    WHERE id=$1 AND client_id IS NULL RETURNING id`, [id, owner || '']);
  if (!r.rowCount) throw Object.assign(new Error('Invoice not found (or already linked to a client).'), { status: 404 });
  return { ok: true };
}

// ---- files (ADS BOX's own picture and PDF, kept once fetched) ----
async function file(id, type) {
  await ensure();
  const col = type === 'pdf' ? 'pdf' : 'png';
  const x = (await db.pool.query(`SELECT void, changed_at, ${col} AS buf FROM adsbox_invoices WHERE id=$1`, [id])).rows[0];
  if (!x) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
  if (x.buf) return x.buf;
  if (x.void) throw Object.assign(new Error('This invoice was cancelled in ADS BOX.'), { status: 410 });
  const buf = await AB.callFile(`/api/integrations/boost-desk/invoice-file?id=${encodeURIComponent(id)}&type=${col}`);
  await db.pool.query(`UPDATE adsbox_invoices SET ${col}=$2, file_of=changed_at WHERE id=$1 AND changed_at=$3`, [id, buf, x.changed_at]);
  return buf;
}

// ---- send (the PM pressed Send) ----
/** The words with the invoice: the account's own message; with a deposit, «total» is what is left to pay. */
function captionFor(r, profile) {
  const inv = { number: r.invoice_no, date: r.invoice_date, customer: r.customer_name, company: r.company_name || r.page, total: r.deposit > 0 ? r.balance : r.total, discount: r.discount,
    items: r.lines.map((l) => ({ description: l.description, qty: l.qty, price: l.unit_price })) };
  return invoice.fillMessage((profile || {}).message || invoice.DEFAULT_MESSAGE, invoice.messageValues(inv));
}
// Refuses a paid / cancelled one (asks ADS BOX's latest first, so a just-paid customer is not asked).
async function send(id, { chat, chatTitle, owner, by }) {
  await Promise.race([sync().catch(() => {}), new Promise((ok) => setTimeout(ok, 10e3))]);   // ADS BOX's latest paid / cancelled first (not more than 10 s)
  const r = await getRow(id);
  if (!r) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
  if (r.void) throw Object.assign(new Error('This invoice was cancelled in ADS BOX — not sent.'), { status: 409 });
  if (r.paid) throw Object.assign(new Error('ADS BOX already has this invoice paid — not sent.'), { status: 409 });
  if (!chat) throw Object.assign(new Error('Pick the Telegram group first.'), { status: 400 });
  const png = await file(id, 'png'), profile = await db.getUserSetting(owner, 'invoiceProfile', {}), track = [];
  await telegram.sendPhoto(png, captionFor(r, profile), chat, track);
  const v = { at: new Date().toISOString(), by: by || '', to: chatTitle || chat, chat, reported: !r.line_id };
  if (r.bd_invoice_id) {
    await db.markInvoice(r.owner, r.bd_invoice_id, { sent: true });
    if (track.length) {   // «Unsend» in Payments works for 48 hours, as for any invoice
      const all = (await db.getUserSetting(r.owner, 'sentInvoices', {})) || {}, old = all[r.bd_invoice_id] ? all[r.bd_invoice_id].msgs : [];
      all[r.bd_invoice_id] = { at: v.at, to: v.to, msgs: [...old, ...track].slice(-20) }; await db.setUserSetting(r.owner, 'sentInvoices', all);
    }
  }
  await db.pool.query('UPDATE adsbox_invoices SET sent=$2, owner=coalesce(owner,$3), updated_at=now() WHERE id=$1', [id, JSON.stringify(v), owner]);
  if (r.line_id) await tellAdsBox(r, v).catch(() => {});   // retried every run until ADS BOX answers
  return { sent: true, to: v.to };
}
// ADS BOX /sent, as for its own pay-date sends: the stage is the pay-date bill's (1 on the pay date, 2 or 3 when late).
async function tellAdsBox(r, v) {
  const bill = (await db.pool.query("SELECT line_id, state, sent, to_char(pay_date,'YYYY-MM-DD') AS pay_date, invoice_id FROM adsbox_bills WHERE line_id=$1", [r.line_id])).rows[0];
  const stage = (bill && AB.pendingStage({ ...bill, invoice_id: bill.invoice_id || r.bd_invoice_id }, require('./sync').todayIn())) || 1;
  await AB.call('/api/integrations/boost-desk/sent', { line_id: r.line_id, stage, invoice_no: r.invoice_no, sent_at: v.at, sent_by: v.by || null, chat_title: v.to || null });
  if (bill) await db.pool.query('UPDATE adsbox_bills SET sent = sent || $2::jsonb WHERE line_id=$1', [r.line_id, JSON.stringify({ [stage]: { at: v.at, by: v.by, to: v.to, reported: true } })]);
  await db.pool.query(`UPDATE adsbox_invoices SET sent = sent || '{"reported": true}'::jsonb WHERE id=$1`, [r.id]);
}
async function reportPending(log) {
  for (const r of (await db.pool.query(`SELECT ${COLS} FROM adsbox_invoices WHERE line_id IS NOT NULL AND sent->>'reported' = 'false'`)).rows.map(shape)) {
    await tellAdsBox(r, r.sent).catch((e) => log('ADS BOX /sent failed:', e.message));
  }
}

// ---- for the Payments page ----
async function byBdInvoice(owner, bdId) { await ensure(); return shape((await db.pool.query(`SELECT ${COLS} FROM adsbox_invoices WHERE owner=$1 AND bd_invoice_id=$2`, [owner, bdId])).rows[0]); }
async function newCustomers(owner) {
  await ensure();
  const rows = (await db.pool.query(`SELECT ${COLS} FROM adsbox_invoices WHERE client_id IS NULL ORDER BY invoice_date DESC NULLS LAST LIMIT 300`)).rows.map(shape);
  return newCustomersFor(owner, rows).slice(0, 100).map(view);
}
const view = (r) => ({ id: r.id, number: r.invoice_no, date: r.invoice_date, customer: r.customer_name, company: r.company_name, page: r.page, phone: r.phone,
  team: r.team_code, currency: r.currency, total: r.total, deposit: r.deposit, balance: r.balance, paid: r.paid, void: r.void, by: r.issued_by_name,
  note: r.note, sent: r.sent ? { at: r.sent.at, to: r.sent.to } : null, lineId: r.line_id, assigned: r.assigned || '', assignedHow: r.assigned_how || '' });
// The PM links a new customer to one of their clients: the copy is made, the team code remembered for next time.
async function link(id, owner, clientId) {
  const r = await getRow(id);
  if (!r) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
  if (r.client_id) throw Object.assign(new Error('Already linked to a client.'), { status: 409 });
  const c = (await allClients()).find((x) => x.owner === owner && x.id === Number(clientId));
  if (!c) throw Object.assign(new Error('Pick one of your clients.'), { status: 400 });
  if (r.team_code && !(c.service || {}).adsBox) await db.updateClient(owner, c.id, { service: { ...c.service, adsBox: r.team_code } });
  const invId = await mirror(r, c, 'pm');
  return { ok: true, invoiceId: invId };
}
async function status() {
  await ensure();
  const cur = (await db.getSetting(SETTING, {})) || {};
  const n = (await db.pool.query(`SELECT count(*)::int AS all, count(*) FILTER (WHERE client_id IS NULL AND NOT void AND NOT paid)::int AS unmatched,
    count(*) FILTER (WHERE void)::int AS void, count(*) FILTER (WHERE paid)::int AS paid FROM adsbox_invoices`)).rows[0];
  return { on: AB.on(), at: cur.at || null, error: cur.error || '', errorAt: cur.errorAt || null, ...n };
}

module.exports = { normInvoice, nextCursor, dedupe, toSend, mirrorData, pickClient, teamOwner, issuerOwner, whoFor, newCustomersFor, captionFor, assign,
  ensure, sync, file, send, link, byBdInvoice, newCustomers, status, view, LIMIT };
