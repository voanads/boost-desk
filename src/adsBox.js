// Ads Box → Boost Desk invoices (owner, 4 Dec 2026): «Ads Box knows each customer's pay date and price, Boost Desk has the
// customer's Telegram group». Every morning Boost Desk asks Ads Box which customers' pay date has come (and are not paid),
// finds the same client here, and makes a DRAFT invoice with Ads Box's price. Nothing is sent to a customer: the PM who owns
// the client is told on their own Telegram, checks the invoice in Payments and taps Send (owner's choice: «ពិនិត្យសិន»).
//
//   · Ads Box side: GET {ADS_BOX_URL}/api/integrations/boost-desk/due?day=…&back=3 with ADS_BOX_KEY (read only).
//   · Which client: the client's "Ads Box code" (Payments → Service fee) = the customer's code (RVN125) or number; else the
//     same Facebook Page name (a client's Pages, or its name). Only one client may match, or it is skipped and reported.
//   · Each Ads Box sale gets one invoice at most (setting adsBoxDone + a unique index), even if the PM deletes the draft.
//   · Off when ADS_BOX_KEY is not set.
const db = require('./db');
const sync = require('./sync');
const telegram = require('./telegram');
const cfg = require('./config');

const BACK = 3;                 // days late still picked up (a missed morning is caught up)
const KEEP_DAYS = 120;          // how long a handled sale is remembered
const url = () => String(process.env.ADS_BOX_URL || 'https://ads-box.onrender.com').trim().replace(/\/+$/, '');
const key = () => String(process.env.ADS_BOX_KEY || '').trim();
const configured = () => key().length >= 24;
const money = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const daysSince = (today, day) => Math.round((Date.parse(today) - Date.parse(day)) / 864e5);

// "Kaka Online Shop II" / "kaka online shop ii " → "kakaonlineshopii" (Khmer letters and marks kept)
const norm = (s) => String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '');
const codeOf = (c) => String((c.service && c.service.adsBoxCode) || '').trim().toUpperCase();

// Which Boost Desk client each Ads Box row belongs to. clients = [{ id, owner, name, pages, archived, service }].
// Returns { hits: [{ row, client, by }], misses: [{ row, why, clients? }] }. Pure (tested in test/adsBox.test.js).
function match(rows, clients) {
  const live = clients.filter((c) => !c.archived);
  const hits = [], misses = [];
  for (const row of rows) {
    const code = String(row.team_code || '').trim().toUpperCase(), no = row.customer_no == null ? '' : String(row.customer_no);
    let found = live.filter((c) => codeOf(c) && (codeOf(c) === code || codeOf(c) === no));
    let by = 'code';
    if (!found.length) {
      const page = norm(row.page);
      // another Ads Box customer's code on this client means it is not this one
      found = page ? live.filter((c) => !codeOf(c) && (c.pages || []).concat(c.name).some((p) => !/^\d{6,}$/.test(String(p)) && norm(p) === page)) : [];
      by = 'page';
    }
    if (found.length === 1) hits.push({ row, client: found[0], by });
    else if (found.length > 1) misses.push({ row, why: 'many', clients: found.map((c) => c.name) });
    else misses.push({ row, why: 'none' });
  }
  return { hits, misses };
}

// Why a row cannot become an invoice (before the client is looked up), or '' when it can.
function unusable(row) {
  if (!row || !/^[0-9a-f-]{36}$/i.test(String(row.line_id || ''))) return 'bad';
  if (String(row.currency || 'USD').toUpperCase() !== 'USD') return 'currency';
  if (!(Number(row.price) > 0)) return 'price';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.pay_date || ''))) return 'bad';
  return '';
}

// The invoice for one Ads Box sale, in the shape db.createInvoice takes. Bill-to details saved on the client win.
function build(row, client) {
  const v = client.service || {}, str = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
  const period = row.service_start && row.service_end ? ` (${row.service_start} → ${row.service_end})` : '';
  const desc = str((v.description || row.service || 'Service') + period, 160);
  const price = Math.round(Number(row.price) * 100) / 100;
  return {
    clientId: client.id, date: row.pay_date, total: price,
    data: {
      customer: str(v.customer || row.customer || client.name, 120), company: str(v.company || row.page, 120), phone: str(v.phone, 40),
      items: [{ description: desc, qty: 1, price }], discount: 0,
      adsBox: { line: row.line_id, code: str(row.team_code || row.customer_no, 30), payDate: row.pay_date },
    },
  };
}

const label = (row) => [row.team_code || (row.customer_no != null ? '#' + row.customer_no : ''), row.customer, row.page && row.page !== row.customer ? row.page : ''].filter(Boolean).join(' · ');
const WHY = { none: 'រកមិនឃើញ Client ក្នុង Boost Desk', many: 'ត្រូវនឹង Client ច្រើន', price: 'គ្មានតម្លៃក្នុង Ads Box', currency: 'មិនមែនជាដុល្លារ', bad: 'ទិន្នន័យមិនត្រឹមត្រូវ' };

function pmText(name, made) {
  return [`🧾 Ads Box · ភ្ញៀវដល់ថ្ងៃបង់ · ${name}`, '', `វិក្កយបត្រថ្មី ${made.length} រង់ចាំអ្នកពិនិត្យ (មិនទាន់ផ្ញើទៅភ្ញៀវទេ)៖`,
    ...made.slice(0, 20).map((m) => `• ${m.number} · ${m.client} · ${money(m.total)} · ថ្ងៃបង់ ${m.payDate}${m.noGroup ? ' · ⚠️ មិនទាន់មានក្រុម Telegram' : ''}`),
    '', `ពិនិត្យ ហើយចុច Send ក្នុង Boost Desk → Payments៖ ${cfg.baseUrl}/#payments`].join('\n');
}
function missText(misses) {
  return [`⚠️ Ads Box · ភ្ញៀវដល់ថ្ងៃបង់ ${misses.length} នាក់ មិនទាន់បង្កើតវិក្កយបត្របាន៖`,
    ...misses.slice(0, 25).map((m) => `• ${label(m.row)} · ${money(m.row.price)} — ${WHY[m.why] || m.why}${m.clients ? ` (${m.clients.slice(0, 3).join(', ')})` : ''}`),
    '', 'ដាក់ «Ads Box code» ក្នុង Client (Payments → Service fee) ដើម្បីភ្ជាប់ ហើយវានឹងបង្កើតនៅពេលទាញលើកក្រោយ។'].join('\n');
}

async function fetchDue(day, fetchImpl = fetch) {
  const r = await fetchImpl(`${url()}/api/integrations/boost-desk/due?day=${encodeURIComponent(day)}&back=${BACK}`,
    { headers: { authorization: `Bearer ${key()}`, accept: 'application/json' }, signal: AbortSignal.timeout(30e3) });
  if (r.status === 401) throw new Error('Ads Box refused the key — ADS_BOX_KEY must be the same as BOOST_DESK_KEY in Ads Box.');
  if (r.status === 503) throw new Error('Ads Box has no BOOST_DESK_KEY set yet.');
  if (!r.ok) throw new Error(`Ads Box answered ${r.status}.`);
  const body = await r.json();
  if (!body || !Array.isArray(body.rows)) throw new Error('Ads Box sent something unexpected.');
  return body.rows;
}

let running = null;
// One pull: make the drafts, tell each PM and (once per sale) the app owner about the ones that could not be matched.
function run(opts = {}) { return running || (running = pull(opts).finally(() => { running = null; })); }
async function pull({ log = () => {}, fetchImpl, notify = true } = {}) {
  const today = sync.todayIn(), result = { at: new Date().toISOString(), day: today, made: [], missed: [], skipped: 0, error: null };
  if (!configured()) { result.error = 'ADS_BOX_KEY is not set.'; return result; }
  try {
    const rows = await fetchDue(today, fetchImpl);
    const done = (await db.getSetting('adsBoxDone', {})) || {}, warned = (await db.getSetting('adsBoxWarned', {})) || {};
    const fresh = rows.filter((r) => !done[r.line_id]);
    result.skipped = rows.length - fresh.length;
    const bad = [], ok = [];
    for (const r of fresh) { const why = unusable(r); (why ? bad : ok).push(why ? { row: r, why } : r); }
    const users = await db.allUsers(), clients = [], userOf = {};
    for (const u of users) { userOf[u.fb_id] = u; for (const c of await db.listClients(u.fb_id)) clients.push(c); }
    const { hits, misses } = match(ok, clients);
    const byOwner = {};
    for (const { row, client } of hits) {
      // the unique index (invoices_adsbox_line) is the last word if two copies of the app pull at once
      const had = (await db.pool.query("SELECT id FROM invoices WHERE data->'adsBox'->>'line' = $1", [row.line_id])).rows[0];
      if (had) { done[row.line_id] = today; result.skipped++; continue; }
      let inv;
      try { inv = await db.createInvoice(client.owner, build(row, client), 'Ads Box'); }
      catch (e) { if (e.code === '23505') { done[row.line_id] = today; result.skipped++; continue; } throw e; }
      done[row.line_id] = today;
      const m = { id: inv.id, owner: client.owner, number: inv.number, client: client.name, total: inv.total, payDate: row.pay_date, noGroup: !client.telegram };
      result.made.push(m); (byOwner[client.owner] = byOwner[client.owner] || []).push(m);
    }
    for (const k of Object.keys(done)) if (daysSince(today, done[k]) > KEEP_DAYS) delete done[k];
    await db.setSetting('adsBoxDone', done);
    result.missed = [...bad, ...misses].map((m) => ({ line: m.row.line_id, label: label(m.row), price: Number(m.row.price) || 0, payDate: m.row.pay_date, why: m.why, clients: m.clients || null }));
    if (notify && telegram.hasBot()) {
      for (const [owner, made] of Object.entries(byOwner)) {
        try { const chat = await db.getUserSetting(owner, 'tgChat', null); if (chat && chat.id) await telegram.send(pmText((userOf[owner] || {}).name || '', made), chat.id); }
        catch (e) { log('Ads Box: telling the PM failed:', e.message); }
      }
      const newMiss = [...bad, ...misses].filter((m) => !warned[m.row.line_id]);
      if (newMiss.length) {
        try {
          const boss = await db.ownerId(), chat = boss ? await db.getUserSetting(boss, 'tgChat', null) : null;
          if (chat && chat.id) { await telegram.send(missText(newMiss), chat.id); for (const m of newMiss) warned[m.row.line_id] = today; }
        } catch (e) { log('Ads Box: telling the owner failed:', e.message); }
      }
      for (const k of Object.keys(warned)) if (daysSince(today, warned[k]) > KEEP_DAYS) delete warned[k];
      await db.setSetting('adsBoxWarned', warned);
    }
  } catch (e) { result.error = e.name === 'TimeoutError' ? 'Ads Box did not answer in 30 seconds.' : e.message; log('Ads Box pull failed:', result.error); }
  await db.setSetting('adsBoxLast', result).catch(() => {});
  return result;
}

module.exports = { configured, url, norm, match, unusable, build, pmText, missText, fetchDue, run, BACK };
