// ADS BOX → Boost Desk: customers' pay dates, invoices and reminders (owner (Vannak), 5 Dec 2026).
//   «Send to the customer 3 times: on the pay date, 7 days late and 14 days late if still not paid.»
//   · ADS BOX is the one place for customers, prices, pay dates and «paid» (its ABA slips). Boost Desk makes the invoice
//     and sends it to the customer's own Telegram group (the bot is already there).
//   · A PM taps a customer to see the invoice + message first (👁), then «📤 ផ្ញើ» — nothing goes to a customer by itself (owner, 5 Dec 2026).
//   · «Paid» is never marked in Boost Desk for these invoices: it follows ADS BOX (owner, 5 Dec 2026).
// Every day: 08:30 the list is pulled from ADS BOX and a draft invoice made for each new customer; 09:00 each PM gets the
// sends waiting today on their own Telegram, with a 📤 button each; 15:00 a reminder of what is still not sent; every
// 15 minutes ADS BOX is asked which customers paid (their invoice is marked paid and nothing more is sent).
// Off unless ADS_BOX_KEY is set (the same value as ADS BOX's BOOST_DESK_KEY).
const db = require('./db');
const sync = require('./sync');
const telegram = require('./telegram');
const invoice = require('./invoice');

const BACK = 21;            // days late still pulled (the 3rd send is due at 14; a week to catch up a missed day)
const KEEP_OPEN = 60;       // an open customer is still checked for «paid» this many days after the pay date
const MAX_BUTTONS = 40;   // Telegram allows up to 100 buttons; one per customer, no «send all» (owner, 2026-12-05)

const url = () => String(process.env.ADS_BOX_URL || 'https://ads-box.onrender.com').trim().replace(/\/+$/, '');
const key = () => { const k = String(process.env.ADS_BOX_KEY || '').trim(); return k.length >= 24 ? k : ''; };
const on = () => !!key();

// ---- pure helpers (tested in test/adsBox.test.js) ----
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** Which send is due for a customer this many days after the pay date: 1 (0–6), 2 (7–13), 3 (14–20), else none. */
function stageFor(daysLate) {
  if (!(daysLate >= 0)) return null;
  return daysLate < 7 ? 1 : daysLate < 14 ? 2 : daysLate <= BACK - 1 ? 3 : null;
}
/** The send waiting for a bill today (a stage already sent is never sent again; a missed one is replaced by the later). */
function pendingStage(bill, today) {
  if (bill.state !== 'open' || !bill.invoice_id) return null;
  const s = stageFor(daysBetween(bill.pay_date, today));
  return s && !(bill.sent || {})[s] ? s : null;
}
const norm = (s) => String(s || '').toLowerCase().replace(/[\s._\-·|]+/g, '');
/** The Boost Desk client for an ADS BOX customer: its «ADS BOX code» (NSK104), else the only client with that Page / name. */
function matchClient(row, clients) {
  const code = String(row.team_code || '').trim().toUpperCase();
  if (code) {
    const hit = clients.filter((c) => String((c.service || {}).adsBox || '').trim().toUpperCase() === code);
    if (hit.length === 1) return { client: hit[0], how: 'code' };
    if (hit.length > 1) return { client: null, why: 'same code on ' + hit.length + ' clients' };
  }
  const want = [row.page, row.customer].map(norm).filter(Boolean);
  const hit = clients.filter((c) => !(c.service || {}).adsBox && !(c.service || {}).adsBoxAlso && [c.name, ...(c.pages || [])].map(norm).some((x) => x && want.includes(x)));
  if (hit.length === 1) return { client: hit[0], how: 'page' };
  return { client: null, why: hit.length ? hit.length + ' clients have this Page' : 'no client with this code or Page' };
}
const money = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const STAGE_ICON = { 1: '🧾', 2: '⏰', 3: '⛔' };
const STAGE_NAME = { 1: 'ដល់ថ្ងៃបង់', 2: 'ហួស 7 ថ្ងៃ', 3: 'ហួស 14 ថ្ងៃ (ដងចុងក្រោយ)' };
// The words sent with the invoice. Send 1 uses the account's own message (Payments → Invoice settings).
const STAGE_MESSAGE = {
  2: ['ជម្រាបសួរបង {customer} 🙏', '', 'វិក្កយបត្រលេខ {number} (${total}) ដែលត្រូវបង់ថ្ងៃទី {date} បានហួស 7 ថ្ងៃហើយ។', '',
    'សូមបងជួយបង់ ហើយផ្ញើរូបស្លីបមកក្នុងគ្រុបនេះផង។ បើបងបង់រួចហើយ សូមអភ័យទោស 🙏'].join('\n'),
  3: ['ជម្រាបសួរបង {customer} 🙏', '', 'វិក្កយបត្រលេខ {number} (${total}) បានហួសថ្ងៃបង់ 14 ថ្ងៃហើយ (ថ្ងៃទី {date})។', '',
    'ដើម្បីឲ្យសេវាកម្មដំណើរការបន្តដោយរលូន សូមបងជួយបង់ក្នុងថ្ងៃនេះ ឬប្រាប់ខាងប្អូនបើមានបញ្ហា។ អរគុណបង! 🙏'].join('\n'),
};
function caption(stage, inv, payDate, accountMessage) {
  const values = { ...invoice.messageValues(inv), date: dmy(payDate) };
  return invoice.fillMessage(stage === 1 ? accountMessage : STAGE_MESSAGE[stage], values);
}
/** The PM's morning (or 15:00) message: what to send today. items = [{ bill, stage, client }]. */
function listText(name, items, later = false) {
  const ready = items.filter((x) => x.client && x.client.telegram), noGroup = items.filter((x) => !x.client || !x.client.telegram);
  const total = items.reduce((t, x) => t + (Number(x.bill.price) || 0), 0);
  const lines = [later ? `⏰ នៅមិនទាន់ផ្ញើ · ${name}` : `🧾 ទារប្រាក់ថ្ងៃនេះ · ${name}`, `ទិន្នន័យពី ADS BOX · ${items.length} នាក់ · ${money(total)}`];
  for (const s of [1, 2, 3]) {
    const xs = ready.filter((x) => x.stage === s);
    if (xs.length) lines.push('', `${STAGE_ICON[s]} ដង ${s} · ${STAGE_NAME[s]} (${xs.length})`, ...xs.map((x) => `• ${x.bill.customer || x.client.name} · ${money(x.bill.price)} · ${x.bill.invoice_no || ''}`.replace(/ · $/, '')));
  }
  if (noGroup.length) lines.push('', `⚠️ មិនទាន់ភ្ជាប់គ្រុប Telegram (${noGroup.length}) — ភ្ជាប់ដោយ /link ក្នុង Clients › Edit៖`, ...noGroup.map((x) => `• ${x.bill.customer} · ${money(x.bill.price)}`));
  lines.push('', ready.length ? 'ចុចលើអតិថិជនម្នាក់ៗ ដើម្បីមើលវិក្កយបត្រ + សារ ជាមុន រួចចុច «📤 ផ្ញើ» ទៅគ្រុបអតិថិជន។ អតិថិជនដែលបង់ហើយ (ស្លីប ABA ក្នុង ADS BOX) មិនត្រូវផ្ញើទេ។' : 'សូមភ្ជាប់គ្រុបជាមុនសិន។');
  return lines.join('\n');
}

// ---- ADS BOX calls ----
async function call(path, body) {
  let last;
  for (let i = 0; i < 2; i++) {   // ADS BOX on Render may be waking up: one more try
    try {
      const res = await fetch(url() + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(60e3),
        headers: { authorization: 'Bearer ' + key(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const j = await res.json().catch(() => ({}));
      if (res.ok) return j;
      last = new Error(`ADS BOX ${path}: ${j.error || 'HTTP ' + res.status}`);
      if (res.status < 500) break;
    } catch (e) { last = new Error(`ADS BOX ${path}: ${e.message}`); }
  }
  throw last;
}

// A file (the invoice picture or PDF): rendered by ADS BOX each time, so allow up to 60 seconds.
async function callFile(path) {
  const res = await fetch(url() + path, { signal: AbortSignal.timeout(60e3), headers: { authorization: 'Bearer ' + key() } });
  if (!res.ok) throw Object.assign(new Error(`ADS BOX ${path.split('?')[0]}: HTTP ${res.status}`), { status: res.status === 404 ? 410 : 502 });
  return Buffer.from(await res.arrayBuffer());
}

// ---- storage ----
const ensure = () => db.pool.query(`CREATE TABLE IF NOT EXISTS adsbox_bills (    -- one row per ADS BOX sale whose pay date has come
    line_id TEXT PRIMARY KEY, owner TEXT NOT NULL, client_id INT NOT NULL, invoice_id INT, invoice_no TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL DEFAULT '', customer TEXT NOT NULL DEFAULT '', page TEXT NOT NULL DEFAULT '', service TEXT NOT NULL DEFAULT '',
    pay_date DATE NOT NULL, price NUMERIC(12,2) NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open',   -- open | paid | stopped | void | missing | expired
    sent JSONB NOT NULL DEFAULT '{}',                                                                   -- { "1": { at, by, reported } }
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ)`);
const COLS = "line_id, owner, client_id, invoice_id, invoice_no, code, customer, page, service, to_char(pay_date,'YYYY-MM-DD') AS pay_date, price, state, sent";
const bills = async (where = "state='open'", args = []) => (await db.pool.query(`SELECT ${COLS} FROM adsbox_bills WHERE ${where}`, args)).rows.map((r) => ({ ...r, price: Number(r.price) }));
const allClients = async () => (await db.pool.query("SELECT * FROM clients WHERE NOT archived AND owner <> ''")).rows
  .map((r) => ({ ...r, pages: Array.isArray(r.pages) ? r.pages : [], service: r.service && typeof r.service === 'object' ? r.service : {} }));

// 08:30 — new customers whose pay date has come: a draft invoice each (once per sale).
async function pull(log = () => {}) {
  if (!on()) return { made: 0 };
  await ensure();
  // ADS BOX's own invoices first, so a customer who has one this month gets no second (Boost Desk) draft
  try { await require('./adsBoxInvoices').sync(log); } catch (e) { log('ADS BOX invoices read before pull failed:', e.message); }
  const feed = await call(`/api/integrations/boost-desk/due?back=${BACK}`);
  const known = new Set((await db.pool.query('SELECT line_id FROM adsbox_bills')).rows.map((r) => r.line_id));
  const clients = await allClients(), unmatched = [];
  let made = 0;
  for (const row of feed.rows || []) {
    if (known.has(row.line_id)) continue;
    const m = matchClient(row, clients);
    if (!m.client) { unmatched.push({ customer: row.customer, code: row.team_code, page: row.page, lead: (row.lead || []).join(', '), pay_date: row.pay_date, why: m.why }); continue; }
    const c = m.client, sv = c.service || {}, price = Number(row.price) > 0 ? Number(row.price) : Number(sv.price) || 0;
    if (!(price > 0)) { unmatched.push({ customer: row.customer, code: row.team_code, page: row.page, lead: (row.lead || []).join(', '), pay_date: row.pay_date, why: 'no price in ADS BOX' }); continue; }
    try {
      if (m.how === 'page' && row.team_code) await db.updateClient(c.owner, c.id, { service: { ...sv, adsBox: String(row.team_code).toUpperCase() } });   // remembered; the PM can change it
      // An invoice made in ADS BOX for this customer and month (owner, 22 Dec 2026): use it, no Boost Desk draft and no second number.
      const abMade = (await db.pool.query(`SELECT id, number FROM invoices WHERE owner=$1 AND client_id=$2 AND data ? 'abInv' AND NOT coalesce((data->>'void')::boolean, false)
        AND (data#>>'{adsBox,line}' = $3 OR (data#>>'{adsBox,line}' IS NULL AND to_char(date,'YYYY-MM') = $4)) ORDER BY (data#>>'{adsBox,line}' = $3) DESC NULLS LAST, date DESC LIMIT 1`, [c.owner, c.id, row.line_id, String(row.pay_date).slice(0, 7)])).rows[0];
      if (abMade) {
        await db.pool.query(`INSERT INTO adsbox_bills (line_id, owner, client_id, invoice_id, invoice_no, code, customer, page, service, pay_date, price)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (line_id) DO NOTHING`,
        [row.line_id, c.owner, c.id, abMade.id, abMade.number, row.team_code || '', row.customer || c.name, row.page || '', row.service || '', row.pay_date, price]);
        continue;
      }
      const data = { customer: sv.customer || row.customer || c.name, company: sv.company || row.page || '', phone: sv.phone || '',
        items: [{ description: row.service || sv.description || 'សេវាកម្ម', qty: 1, price }], discount: 0, adsBox: { line: row.line_id, code: row.team_code || '' } };
      const inv = await db.createInvoice(c.owner, { clientId: c.id, date: row.pay_date, data, total: price }, 'ADS BOX');
      await db.pool.query(`INSERT INTO adsbox_bills (line_id, owner, client_id, invoice_id, invoice_no, code, customer, page, service, pay_date, price)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (line_id) DO NOTHING`,
        [row.line_id, c.owner, c.id, inv.id, inv.number, row.team_code || '', row.customer || c.name, row.page || '', row.service || '', row.pay_date, price]);
      made++;
    } catch (e) { log('ADS BOX invoice failed for', row.customer, e.message); }
  }
  await db.setSetting('adsBoxUnmatched', { at: new Date().toISOString(), rows: unmatched.slice(0, 200) });
  await db.setSetting('adsBoxLastPull', { at: new Date().toISOString(), rows: (feed.rows || []).length, made });
  return { made, unmatched: unmatched.length };
}

// Every 15 minutes — who paid (or stopped) in ADS BOX: their invoice follows, nothing more is sent. Also reports sends
// that ADS BOX did not get yet.
async function checkPaid(log = () => {}) {
  if (!on()) return 0;
  await ensure();
  const today = sync.todayIn(), open = await bills();
  let closed = 0;
  for (let i = 0; i < open.length; i += 500) {
    const part = open.slice(i, i + 500), r = await call('/api/integrations/boost-desk/status', { line_ids: part.map((b) => b.line_id) });
    const st = Object.fromEntries((r.rows || []).map((x) => [x.line_id, x.state]));
    for (const b of part) {
      const s = st[b.line_id] || 'unpaid';
      const next = s !== 'unpaid' ? s : daysBetween(b.pay_date, today) > KEEP_OPEN ? 'expired' : null;
      if (!next) continue;
      if (next === 'paid' && b.invoice_id) await db.markInvoice(b.owner, b.invoice_id, { paid: true });
      await db.pool.query("UPDATE adsbox_bills SET state=$2, closed_at=now() WHERE line_id=$1 AND state='open'", [b.line_id, next]);
      closed++;
    }
  }
  for (const b of await bills("sent::text LIKE '%\"reported\": false%'")) {
    for (const [s, v] of Object.entries(b.sent || {})) if (v && v.reported === false) await report(b, Number(s), v).catch((e) => log('ADS BOX report failed:', e.message));
  }
  return closed;
}
async function report(b, stage, v) {
  await call('/api/integrations/boost-desk/sent', { line_id: b.line_id, stage, invoice_no: b.invoice_no, sent_at: v.at, sent_by: v.by || null, chat_title: v.to || null });
  await db.pool.query(`UPDATE adsbox_bills SET sent = jsonb_set(sent, $2::text[], (sent->$3) || '{"reported": true}'::jsonb) WHERE line_id=$1`, [b.line_id, `{${stage}}`, String(stage)]);
}

// What each PM has to send today.
async function waiting(owner = null) {
  const today = sync.todayIn(), list = await bills(owner ? "state='open' AND owner=$1" : "state='open'", owner ? [owner] : []);
  const byOwner = {};
  for (const b of list) {
    const s = pendingStage(b, today); if (!s) continue;
    (byOwner[b.owner] = byOwner[b.owner] || []).push({ bill: b, stage: s });
  }
  for (const [o, items] of Object.entries(byOwner)) {
    const cl = Object.fromEntries((await db.listClients(o)).map((c) => [c.id, c]));
    for (const x of items) x.client = cl[x.bill.client_id] || null;
    items.sort((a, b) => b.stage - a.stage || a.bill.pay_date.localeCompare(b.bill.pay_date));
  }
  return byOwner;
}

// 09:00 (later = false) and 15:00 (later = true): each PM's list on their own Telegram, with a 📤 button per customer.
async function remind(later = false, log = () => {}) {
  if (!on() || !telegram.hasBot()) return 0;
  await ensure();
  try { await checkPaid(log); } catch (e) { log('ADS BOX paid check failed:', e.message); }   // never ask someone who just paid
  let n = 0;
  for (const [owner, items] of Object.entries(await waiting())) {
    try {
      const chat = await db.getUserSetting(owner, 'tgChat', null); if (!chat || !chat.id) continue;
      const user = (await db.allUsers()).find((u) => u.fb_id === owner);
      const ready = items.filter((x) => x.client && x.client.telegram);
      const buttons = [];
      for (const x of ready.slice(0, MAX_BUTTONS)) buttons.push([{ text: `👁 ${STAGE_ICON[x.stage]} ${x.bill.customer || x.client.name}`.slice(0, 60), data: `ab:v:${x.bill.line_id}:${x.stage}` }]);
      buttons.push([{ text: '🔗 ADS BOX · អតិថិជនហួសថ្ងៃបង់', url: url() + '/customers?view=overdue&month=all' }]);
      let text = listText(user ? user.name : 'PM', items, later);
      if (ready.length > MAX_BUTTONS) text += `\n… និង ${ready.length - MAX_BUTTONS} ទៀត — ផ្ញើពី Payments ក្នុង Boost Desk`;
      await telegram.sendButtons(text, chat.id, buttons); n++;
    } catch (e) { log('ADS BOX list failed for', owner, e.message); }
  }
  return n;
}

// What send 1, 2 or 3 of one bill would post: checks ADS BOX first (a paid customer is not asked), then draws the invoice.
async function prepare(b, stage) {
  const st = (await call('/api/integrations/boost-desk/status', { line_ids: [b.line_id] })).rows || [];
  const s = (st[0] && st[0].state) || 'unpaid';
  if (s !== 'unpaid') {
    if (s === 'paid' && b.invoice_id) await db.markInvoice(b.owner, b.invoice_id, { paid: true });
    await db.pool.query("UPDATE adsbox_bills SET state=$2, closed_at=now() WHERE line_id=$1 AND state='open'", [b.line_id, s]);
    return { skipped: s };
  }
  const fresh = (await bills('line_id=$1', [b.line_id]))[0];
  if (!fresh || fresh.state !== 'open' || (fresh.sent || {})[stage]) return { skipped: 'sent' };
  const c = (await db.listClients(b.owner)).find((x) => x.id === b.client_id);
  if (!c || !c.telegram) return { skipped: 'nogroup' };
  const inv = await db.getInvoice(b.owner, b.invoice_id); if (!inv) return { skipped: 'noinvoice' };
  const saved = await db.getUserSetting(b.owner, 'invoiceProfile', {});
  if (inv.abInv && inv.void) return { skipped: 'void' };
  // an invoice made in ADS BOX goes out as ADS BOX's own picture (owner, 22 Dec 2026)
  const png = inv.abInv ? await require('./adsBoxInvoices').file(inv.abInv, 'png') : await invoice.png(inv, saved, 1654);
  return { fresh, c, inv, png, text: caption(stage, inv, b.pay_date, saved.message || invoice.DEFAULT_MESSAGE), to: c.telegram_title || c.telegram };
}

// The PM's preview (owner, 2026-12-05: «PM ចុចលើអតិថិជនម្នាក់ៗមើលមុន និងចុចផ្ញើ»): the exact picture and message, in the PM's
// own chat, with one «📤 ផ្ញើ» button. Nothing goes to the customer here.
async function previewBill(b, stage, chatId) {
  const p = await prepare(b, stage); if (p.skipped) return p;
  await telegram.sendPhoto(p.png, p.text, chatId);
  await telegram.sendButtons(`👆 មើលមុន · ${b.customer || p.c.name} · ដង ${stage}/3\nនឹងផ្ញើទៅគ្រុប «${p.to}»។ ពិនិត្យរួច ចុច «📤 ផ្ញើ»។`, chatId,
    [[{ text: `📤 ផ្ញើទៅ ${p.to}`.slice(0, 60), data: `ab:s:${b.line_id}:${stage}` }]]);
  return { preview: true, to: p.to };
}

// Send one bill's invoice (send 1, 2 or 3) to the customer's group, after the PM's preview.
async function sendBill(b, stage, by) {
  const p = await prepare(b, stage); if (p.skipped) return p;
  const { fresh, inv, to } = p, track = [];
  await telegram.sendPhoto(p.png, p.text, p.c.telegram, track);
  const v = { at: new Date().toISOString(), by: by || '', to, reported: false };
  await db.pool.query('UPDATE adsbox_bills SET sent = sent || $2::jsonb WHERE line_id=$1', [b.line_id, JSON.stringify({ [stage]: v })]);
  if (stage === 1 || !inv.sentAt) await db.markInvoice(b.owner, b.invoice_id, { sent: true });
  if (track.length) {   // the Payments tab's «Unsend» works for 48 hours, as for any invoice
    const all = (await db.getUserSetting(b.owner, 'sentInvoices', {})) || {}, old = all[inv.id] ? all[inv.id].msgs : [];
    all[inv.id] = { at: v.at, to, msgs: [...old, ...track].slice(-20) }; await db.setUserSetting(b.owner, 'sentInvoices', all);
  }
  await report({ ...fresh }, stage, v).catch(() => {});   // retried by checkPaid() when ADS BOX did not answer
  return { sent: true, to };
}

// Taps on the PM's list: «ab:v:<sale>:<1-3>» shows the preview, «ab:s:<sale>:<1-3>» (under the preview) sends it.
// One customer per tap, only from the PM's own chat.
// «ab:all» (send every customer at once) was removed: the PM checks and taps each customer (owner, 2026-12-05).
async function onTelegram(fresh) {
  for (const t of (fresh && fresh.taps) || []) {
    if (t.data === 'ab:all') { telegram.answerTap(t.qid, 'សូមចុចលើអតិថិជនម្ដងម្នាក់ ដើម្បីមើលមុន'); continue; }
    const one = String(t.data).match(/^ab:([sv]):([0-9a-f-]{36}):([123])$/i), view = one && (one[1] === 'v' || !String(t.text || '').startsWith('👆'));   // a 📤 on an older list (no preview yet) shows the preview first
    if (!one) continue;
    try {
      if (!on()) { telegram.answerTap(t.qid, 'ADS BOX មិនទាន់ភ្ជាប់'); continue; }
      const b = (await bills('line_id=$1', [one[2].toLowerCase()]))[0];
      if (!b) { telegram.answerTap(t.qid, 'រកមិនឃើញអតិថិជននេះ'); continue; }
      const list = [{ bill: b, stage: Number(one[3]) }];
      const owner = list[0] && list[0].bill.owner, chat = owner && (await db.getUserSetting(owner, 'tgChat', null));
      if (!list.length) { telegram.answerTap(t.qid, 'គ្មានអ្វីត្រូវផ្ញើទេ'); continue; }
      if (!chat || String(chat.id) !== String(t.chat)) { telegram.answerTap(t.qid, 'មានតែ PM ម្ចាស់អតិថិជនទេ ដែលអាចផ្ញើបាន។'); continue; }
      telegram.answerTap(t.qid, view ? 'កំពុងបង្ហាញ…' : 'កំពុងផ្ញើ…');
      const done = [], skipped = [];
      for (const x of list) {
        try {
          const r = view ? await previewBill(x.bill, x.stage, t.chat) : await sendBill(x.bill, x.stage, t.name || '');
          if (r.preview) continue;
          if (r.sent) done.push(`✅ ${x.bill.invoice_no} · ${x.bill.customer} · ដង ${x.stage} → ${r.to}`);
          else skipped.push(`• ${x.bill.customer}: ${{ paid: 'បានបង់ហើយ (ADS BOX) — មិនផ្ញើ', stopped: 'ឈប់ (ADS BOX) — មិនផ្ញើ', void: 'ការលក់ត្រូវលុប — មិនផ្ញើ', sent: 'បានផ្ញើរួចហើយ', nogroup: 'មិនទាន់ភ្ជាប់គ្រុប' }[r.skipped] || r.skipped}`);
        } catch (e) { skipped.push(`• ${x.bill.customer}: ${e.message}`); }
      }
      if (view && !done.length && !skipped.length) continue;
      await telegram.send([...done, ...(skipped.length ? ['', ...skipped] : [])].join('\n') || 'គ្មានអ្វីត្រូវផ្ញើទេ', t.chat).catch(() => {});
    } catch (e) { telegram.answerTap(t.qid, 'សូមសាកម្ដងទៀត'); console.error('[ads box] tap:', e.message); }
  }
}

// For the Payments tab and Admin: is this invoice one of ADS BOX's (paid follows ADS BOX)?
const isAdsBoxInvoice = (inv) => !!(inv && inv.adsBox && inv.adsBox.line);
const slipUrl = (inv) => url() + '/customers?month=all' + (inv && inv.adsBox && inv.adsBox.code ? '&q=' + encodeURIComponent(inv.adsBox.code) : '');

module.exports = { on, url, call, callFile, stageFor, pendingStage, matchClient, listText, caption, STAGE_MESSAGE, pull, checkPaid, remind, onTelegram, sendBill, previewBill, isAdsBoxInvoice, slipUrl, ensure };
