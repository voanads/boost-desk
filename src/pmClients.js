// «ស្ថានភាពភ្ញៀវ PM» — PM client status (owner (Vannak), 11 Dec 2026, approved preview).
//   «I made this to follow the real state of our work with each client: when we work well, they pay on time.»
//   · ADS BOX is the one place for customers, PM / MB, pay dates and «paid» (ABA slips): every 15 minutes Boost Desk pulls
//     the month's customers (GET /api/integrations/boost-desk/clients, read only, same ADS_BOX_KEY as the invoice feed).
//   · Each customer gets ONE priority, counted against today (not fixed dates like the old Excel file):
//       🔴 over  — not paid, pay date passed        🔴 soon — not paid, due in 0–3 days     🟠 week — not paid, due in 4–7 days
//       🟡 new   — new customer (ថ្មី…), first month  ⚪ miss — data missing (Page link, PM, MB, service, Boost Desk client)
//       🟢 ok    — everything else
//   · Next to it, the work Boost Desk did for that customer this month: days boosted, reports sent, orders, cost per order,
//     Telegram group — so «late» can be read with «how well did we work for them».
//   · PM notes (real status, reason, action, follow-up day, help needed) are kept here, in Boost Desk (owner, 11 Dec 2026).
// Owner / OM only (Admin). Off unless ADS_BOX_KEY is set.
const db = require('./db');
const sync = require('./sync');
const adsBox = require('./adsBox');

// The PM's choices, from the meeting file (Lists sheet) — anything else is refused.
const LISTS = {
  real: ['បន្តធម្មតា', 'ស្ទាក់ស្ទើរ', 'យឺតបង់', 'ចង់ឈប់', 'ឈប់ហើយ', 'បានបង់ (មិនទាន់កត់ក្នុងប្រព័ន្ធ)'],
  reason: ['តម្លៃខ្ពស់', 'លទ្ធផល Boost មិនល្អ', 'គ្មានថវិកា / លក់មិនដាច់', 'ឈប់លក់អនឡាញ / បិទហាង', 'ប្ដូរទៅអ្នកផ្ដល់សេវាផ្សេង',
    'ធ្វើ Boost ដោយខ្លួនឯង', 'សេវាកម្មយឺត / ឆ្លើយតបយឺត', 'ទាក់ទងមិនបាន', 'ភ្លេចបង់ / នឹងបង់', 'ផ្សេងៗ (សរសេរក្នុង Notes)'],
  help: ['ទេ', 'ចង់ឲ្យ OM ជួយ', 'ចង់ឲ្យ CEO ជួយ'],
};
const GROUPS = ['over', 'soon', 'week', 'new', 'miss', 'noab', 'ok'];   // noab: a Boost Desk client boosting this month with no ADS BOX customer

// ---- pure helpers (tested in test/pmClients.test.js) ----
// Khmer typing often leaves invisible zero-width characters around a word (the database trims spaces only), so they are
// dropped before comparing: «\u200bថ្មីប៊ូស» is still a new customer (live check, 11 Dec 2026: 🟡 showed 0).
const bare = (s) => String(s || '').replace(/[\s\u200b-\u200d\u2060\ufeff]/g, '');
const isNew = (status) => bare(status).startsWith('ថ្មី');
/** A person's name, for matching ADS BOX's «PM» to a Boost Desk account: case, spaces and word order ignored. */
// owner, 11 Dec 2026: «some customers use 2–3 Pages in Boost Desk, ADS BOX has only one». The first client linked to an
// ADS BOX code keeps it in service.adsBox (the invoice feed sends to that one); more Pages of the same customer are linked
// with service.adsBoxAlso — counted together here, never used by the invoice feed.
const codeOf = (c) => String((c.service || {}).adsBox || '').trim().toUpperCase();
const alsoOf = (c) => String((c.service || {}).adsBoxAlso || '').trim().toUpperCase();
/** The Boost Desk clients of an ADS BOX customer: the main one (matchClient, or the lowest id when two hold the code), then the extra Pages. */
function clientsFor(row, clients, matchClient) {
  const code = String(row.team_code || '').trim().toUpperCase(), m = matchClient(row, clients);
  const mains = code ? clients.filter((c) => codeOf(c) === code).sort((a, b) => a.id - b.id) : [];
  const main = m.client || mains[0] || null;
  if (!main) return { main: null, all: [], dup: false };
  const extra = code ? [...mains, ...clients.filter((c) => alsoOf(c) === code)].filter((c) => c.id !== main.id) : [];
  return { main, all: [main, ...new Map(extra.map((c) => [c.id, c])).values()], dup: mains.length > 1 };
}
/** Work of several clients added up (one customer, several Pages). */
function sumWork(ws) {
  const xs = ws.filter(Boolean); if (!xs.length) return null;
  const t = { spend: 0, spendDays: 0, reported: 0, lastReport: null, orders: null, telegram: false };
  for (const w of xs) {
    t.spend += w.spend || 0; t.spendDays += w.spendDays || 0; t.reported += w.reported || 0; t.telegram = t.telegram || !!w.telegram;
    if (w.lastReport && (!t.lastReport || w.lastReport > t.lastReport)) t.lastReport = w.lastReport;
    if (w.orders != null) t.orders = (t.orders || 0) + w.orders;
  }
  t.spend = Math.round(t.spend * 100) / 100; t.cpo = t.orders > 0 && t.spend > 0 ? Math.round(t.spend / t.orders * 100) / 100 : null;
  return t;
}
const nameKey = (s) => String(s || '').toLowerCase().replace(/[\u200b-\u200d\u2060\ufeff]/g, '').split(/[\s.]+/).filter(Boolean).sort().join(' ');
/** What is missing for a customer (ADS BOX data, or no Boost Desk client to read the work from). */
function missingOf(row, matched) {
  const out = [];
  if (!row.facebook_url && !row.tiktok_url) out.push('គ្មាន Link ផេក');
  if (!(row.lead || []).length) out.push('គ្មាន PM');
  if (!(row.assistant || []).length) out.push('គ្មាន MB ជួយ');
  if (!row.service) out.push('គ្មានសេវា');
  if (!row.pay_date) out.push('គ្មានថ្ងៃបង់');
  if (!matched) out.push('មិនទាន់ភ្ជាប់ Boost Desk');
  return out;
}
/** The one priority of a customer, against today: days_left = pay date − today. */
function groupOf(row, missing) {
  const d = row.days_left;
  if (!row.paid && d != null && d < 0) return 'over';
  if (!row.paid && d != null && d <= 3) return 'soon';
  if (!row.paid && d != null && d <= 7) return 'week';
  if (isNew(row.status)) return 'new';
  if (missing.length) return 'miss';
  return 'ok';
}
/** How well we worked for the client this month: reports sent on the days they had spend, Telegram group linked. */
function workOf(w) {
  if (!w) return { level: 'none' };
  const rate = w.spendDays ? w.reported / w.spendDays : null;
  const level = !w.spendDays ? 'idle' : rate >= 0.8 && w.telegram ? 'good' : rate >= 0.5 ? 'mid' : 'weak';
  return { ...w, rate, level };
}
/** A note from the page, checked: only the listed choices, a short action, a real day. */
function cleanNote(b) {
  const pick = (k) => (LISTS[k].includes(String(b[k] || '')) ? String(b[k]) : '');
  const follow = /^\d{4}-\d{2}-\d{2}$/.test(String(b.follow || '')) && !Number.isNaN(Date.parse(b.follow)) ? String(b.follow) : '';
  return { real: pick('real'), reason: pick('reason'), action: String(b.action || '').trim().slice(0, 300), follow, help: pick('help') };
}
const noteKey = (row) => (row.team_code ? 'code:' + String(row.team_code).trim().toUpperCase() : 'line:' + row.line_id);

// ---- storage ----
const ensure = () => db.pool.query(`CREATE TABLE IF NOT EXISTS pm_client_notes (   -- the PM's notes per ADS BOX customer (code, else sale)
    key TEXT PRIMARY KEY, real TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '', action TEXT NOT NULL DEFAULT '',
    follow DATE, help TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
  // «ខ្ញុំនឹងជួយ» (owner, 13 Dec 2026): who among the leaders took a help request, and when
  .then(() => db.pool.query("ALTER TABLE pm_client_notes ADD COLUMN IF NOT EXISTS ack_by TEXT NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS ack_at TIMESTAMPTZ"))
  // owner, 13 Dec 2026: «Noun Ni» is the right name — fix the notes written under the old one (PM and MB «… (MB)» both)
  .then(() => db.pool.query("UPDATE pm_client_notes SET by_name = replace(by_name, 'Nuon Ni', 'Noun Ni'), ack_by = replace(ack_by, 'Nuon Ni', 'Noun Ni') WHERE by_name LIKE '%Nuon Ni%' OR ack_by LIKE '%Nuon Ni%'"));

/** Every 15 minutes (and «⟳» on the page): the month's customers from ADS BOX, kept as the last good list. */
async function pull() {
  if (!adsBox.on()) return { rows: 0 };
  try {
    const feed = await adsBox.call('/api/integrations/boost-desk/clients');
    await db.setSetting('pmClients', { at: new Date().toISOString(), day: feed.day, rows: feed.rows || [] });
    await db.setSetting('pmClientsError', null);
    return { rows: (feed.rows || []).length };
  } catch (e) {
    await db.setSetting('pmClientsError', { at: new Date().toISOString(), error: e.message });
    throw e;
  }
}

/** This month's work per Boost Desk client: days with spend, days a report was sent, last report day, orders. */
async function workByClient(clients, from, to) {
  const ids = clients.map((c) => c.id), out = {};
  if (!ids.length) return out;
  const rows = (await db.pool.query(`SELECT client_id, to_char(day,'YYYY-MM-DD') AS day, data FROM day_entries
                                      WHERE client_id = ANY($1::int[]) AND day BETWEEN $2 AND $3`, [ids, from, to])).rows;
  for (const c of clients) out[c.id] = { spend: 0, spendDays: 0, reported: 0, lastReport: null, orders: null, telegram: !!c.telegram };
  for (const r of rows) {
    const w = out[r.client_id], e = r.data || {}; if (!w) continue;
    const live = Object.values(e.lives || {}).reduce((t, l) => t + (Number(l && l.spend) || 0), 0), spend = live + (Number((e.post || {}).spend) || 0);
    if (spend > 0.0049) { w.spend += spend; w.spendDays++; }
    if (e.reportSent && e.reportSent.at) { w.reported++; if (!w.lastReport || r.day > w.lastReport) w.lastReport = r.day; }
  }
  const owners = [...new Set(clients.map((c) => c.owner))];
  // the month's Page orders are read once and handed to each owner (review 11 Dec 2026: one read per owner before)
  let given = []; try { given = (await db.pool.query('SELECT day::text AS day, page_id, page_name, orders, new_c, old_c, total FROM page_orders WHERE day BETWEEN $1 AND $2', [from, to])).rows; } catch (_) { /* no orders table */ }
  for (const o of given.length ? owners : []) {
    let oc = { clients: {} }; try { oc = await require('./orders').byClient(o, from, to, 'all', given); } catch (_) { /* orders not connected */ }
    for (const [id, x] of Object.entries(oc.clients || {})) if (out[id] && x && x.orders != null) out[id].orders = Number(x.orders) || 0;
  }
  for (const w of Object.values(out)) { w.spend = Math.round(w.spend * 100) / 100; w.cpo = w.orders > 0 && w.spend > 0 ? Math.round(w.spend / w.orders * 100) / 100 : null; }
  return out;
}

/** The page: the last list from ADS BOX with each customer's priority, work and note. */
/** opts.pm = { fbId, name }: only that PM's customers — those on their Boost Desk clients, or with their name as «PM» in ADS BOX. */
async function view(opts = {}) {
  const last = await db.getSetting('pmClients', null), err = await db.getSetting('pmClientsError', null);
  const base = { on: adsBox.on(), ...(opts.pm ? {} : { url: adsBox.url() }), lists: LISTS, groups: GROUPS, at: last ? last.at : null, day: last ? last.day : null, error: err && (!last || err.at > last.at) ? err : null };
  if (!last) return { ...base, rows: [] };
  const today = sync.todayIn(), from = today.slice(0, 8) + '01';
  const clients = (await db.pool.query("SELECT * FROM clients WHERE NOT archived AND owner <> ''")).rows
    .map((r) => ({ ...r, pages: Array.isArray(r.pages) ? r.pages : [], service: r.service && typeof r.service === 'object' ? r.service : {} }));
  const userName = Object.fromEntries((await db.pool.query('SELECT fb_id, name FROM users')).rows.map((u) => [u.fb_id, u.name || '']));
  const notes = Object.fromEntries((await db.pool.query("SELECT key, real, reason, action, to_char(follow,'YYYY-MM-DD') AS follow, help, by_name, updated_at, ack_by, ack_at FROM pm_client_notes")).rows.map((n) => [n.key, n]));
  const matched = (last.rows || []).map((row) => { const g = clientsFor(row, clients, adsBox.matchClient); return { row, m: { client: g.main }, g }; });
  // every Boost Desk client in view (a PM: their own) is checked against ADS BOX too (owner, 11 Dec 2026: «all the clients in
  // Boost Desk, ticked against ADS BOX — how many are not linked?»)
  const pm = opts.pm, scoped = clients.filter((c) => !pm || c.owner === pm.fbId);
  // a PM: work for their own clients only (review 11 Dec 2026: every PM's clients were computed and thrown away)
  const linked = matched.filter((x) => x.m.client && (!pm || x.g.all.some((c) => c.owner === pm.fbId))).flatMap((x) => x.g.all);
  const work = await workByClient([...new Map([...linked, ...scoped].map((c) => [c.id, c])).values()], from, today);
  // days_left is counted again against today, so a list pulled yesterday still sorts right
  const daysLeft = (r) => (r.pay_date ? Math.round((Date.parse(r.pay_date) - Date.parse(today)) / 864e5) : null);
  const rows = matched.map(({ row, m, g }) => {
    const r = { ...row, days_left: daysLeft(row) }, missing = missingOf(r, !!m.client), key = noteKey(r), n = notes[key];
    return {
      key, line_id: r.line_id, code: r.team_code || '', name: r.customer || r.page || '', page: r.page || '', link: r.facebook_url || r.tiktok_url || '',
      service: r.service || '', status: String(r.status || '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').trim(), price: r.price, currency: r.currency, payDate: r.pay_date, daysLeft: r.days_left,
      paid: !!r.paid, slip: r.slip || null, pm: (r.lead || []).join(', ') || '(គ្មាន PM)', mb: (r.assistant || []).join(', ') || '(គ្មាន)',
      sends: r.sends || [], missing, group: groupOf(r, missing),
      client: m.client ? { id: m.client.id, name: m.client.name, owner: m.client.owner, ownerName: userName[m.client.owner] || '' } : null,
      pages: g.all.map((c) => ({ id: c.id, name: c.name, owner: c.owner, main: c.id === g.main.id })), dupCode: g.dup,
      work: workOf(m.client ? sumWork(g.all.map((c) => work[c.id])) : null),
      note: n ? { real: n.real, reason: n.reason, action: n.action, follow: n.follow || '', help: n.help, by: n.by_name, at: n.updated_at, ack: n.ack_by ? { by: n.ack_by, at: n.ack_at } : null } : null,
    };
  });
  // Boost Desk clients boosting this month that no ADS BOX customer covers: in the table too (owner, 11 Dec 2026)
  const covered = new Set(rows.flatMap((r) => r.pages.map((c) => c.id)));
  for (const c of scoped) {
    const w = work[c.id]; if (covered.has(c.id) || !w || !(w.spend > 0)) continue;
    const key = 'client:' + c.id, n = notes[key];
    rows.push({ key, line_id: null, code: '', name: c.name, page: '', link: '', service: '', status: '', price: null, currency: null, payDate: null, daysLeft: null,
      paid: false, slip: null, pm: userName[c.owner] || '', mb: '', sends: [], missing: [], group: 'noab', bdOnly: true,
      client: { id: c.id, name: c.name, owner: c.owner, ownerName: userName[c.owner] || '' }, pages: [{ id: c.id, name: c.name, owner: c.owner, main: true }], dupCode: false,
      work: workOf(w), note: n ? { real: n.real, reason: n.reason, action: n.action, follow: n.follow || '', help: n.help, by: n.by_name, at: n.updated_at, ack: n.ack_by ? { by: n.ack_by, at: n.ack_at } : null } : null });
  }
  const mine = pm ? rows.filter((r) => (r.client && r.pages.some((c) => c.owner === pm.fbId)) || (!r.client && r.pm.split(', ').some((x) => nameKey(x) && nameKey(x) === nameKey(pm.name)))) : rows;
  const rank = Object.fromEntries(GROUPS.map((g, i) => [g, i]));
  mine.sort((a, b) => rank[a.group] - rank[b.group] || (a.daysLeft ?? 999) - (b.daysLeft ?? 999) || a.name.localeCompare(b.name));
  const byClient = {};
  for (const r of rows) if (r.client && !r.bdOnly) for (const c of r.pages) (byClient[c.id] = byClient[c.id] || []).push({ key: r.key, code: r.code, name: r.name, group: r.group, main: c.main });
  const codeCount = {}; for (const c of clients) { const k = String((c.service || {}).adsBox || '').trim().toUpperCase(); if (k) codeCount[k] = (codeCount[k] || 0) + 1; }
  const codesInAdsBox = new Set((last.rows || []).map((r) => String(r.team_code || '').trim().toUpperCase()).filter(Boolean));
  const bdClients = scoped.map((c) => {
    const w = work[c.id] || {}, ab = byClient[c.id] || [];
    const code = codeOf(c) || alsoOf(c);
    return { id: c.id, name: c.name, owner: c.owner, ownerName: userName[c.owner] || '', code, extraPage: !codeOf(c) && !!alsoOf(c), codeShared: codeOf(c) ? (codeCount[code] || 0) > 1 : false,
      codeKnown: code ? codesInAdsBox.has(code) : false, adsBox: ab,
      spend: w.spend || 0, spendDays: w.spendDays || 0, telegram: !!c.telegram };
  }).sort((a, b) => (a.adsBox.length > 0) - (b.adsBox.length > 0) || b.spend - a.spend || a.name.localeCompare(b.name));
  return { ...base, today, rows: mine, bdClients };
}

/** opts.quiet: a leader's own edit (Admin) — no Telegram to the leaders about it. */
async function saveNote(key, body, byName, opts = {}) {
  if (!/^(code|line|client):[\w-]{1,60}$/.test(String(key || ''))) throw Object.assign(new Error('Unknown customer.'), { status: 400 });
  const n = cleanNote(body || {});
  const prev = (await db.pool.query("SELECT real, reason, action, to_char(follow,'YYYY-MM-DD') AS follow, help, ack_by, ack_at FROM pm_client_notes WHERE key=$1", [key])).rows[0] || null;
  const keepAck = prev && prev.help === n.help && /ជួយ/.test(n.help); // a new or withdrawn help request clears «ខ្ញុំនឹងជួយ»
  await db.pool.query(`INSERT INTO pm_client_notes (key, real, reason, action, follow, help, by_name, updated_at, ack_by, ack_at) VALUES ($1,$2,$3,$4,$5,$6,$7,now(),$8,$9)
    ON CONFLICT (key) DO UPDATE SET real=$2, reason=$3, action=$4, follow=$5, help=$6, by_name=$7, updated_at=now(), ack_by=$8, ack_at=$9`,
  [key, n.real, n.reason, n.action, n.follow || null, n.help, String(byName || '').slice(0, 120), keepAck ? prev.ack_by : '', keepAck ? prev.ack_at : null]);
  // PM / MB notes and help requests → the leaders' Telegram (owner, 13 Dec 2026: «when MB & PM write an action or ask for help, tell me»)
  if (!opts.quiet) require('./pmClientsRemind').onNote(key, n, prev, byName);
  return { ...n, by: byName, at: new Date().toISOString(), ack: keepAck ? { by: prev.ack_by, at: prev.ack_at } : null };
}
/** «✋ ខ្ញុំនឹងជួយ»: a leader takes a help request; the PM sees who. */
async function ackHelp(key, byName) {
  const r = await db.pool.query("UPDATE pm_client_notes SET ack_by=$2, ack_at=now() WHERE key=$1 AND help LIKE '%ជួយ%' RETURNING ack_by, ack_at", [String(key || ''), String(byName || '').slice(0, 120)]);
  if (!r.rows[0]) throw Object.assign(new Error('No help request on this customer.'), { status: 404 });
  return { by: r.rows[0].ack_by, at: r.rows[0].ack_at };
}

/** «ភ្ជាប់» (owner, 11 Dec 2026): a PM links an ADS BOX customer (by its code) to one of their own Boost Desk clients, so the
 *  work numbers show. Kept on the client (service.adsBox), the same place the invoice feed matches on. */
async function link(owner, key, clientId) {
  const code = /^code:([A-Z0-9-]{2,40})$/.exec(String(key || ''));
  if (!code) throw Object.assign(new Error('This customer has no ADS BOX code — add it in ADS BOX first.'), { status: 400 });
  const c = (await db.listClients(owner)).find((x) => x.id === Number(clientId) && !x.archived);
  if (!c) throw Object.assign(new Error('Client not found.'), { status: 404 });
  // review 11 Dec 2026 (🔴): the code is also what the ADS BOX invoice feed matches on, so never overwrite a client's other
  // code (that customer would lose their invoices) and never put one code on two clients (both would be unmatched)
  const have = codeOf(c) || alsoOf(c);
  if (have === code[1]) return { clientId: c.id, code: code[1] };
  if (have) throw Object.assign(new Error(`«${c.name}» ភ្ជាប់ ${have} រួចហើយ — ចុច «ផ្ដាច់» ជាមុនសិន`), { status: 409 });
  // the code already on another client: this one is another Page of the same customer (owner, 11 Dec 2026) — kept apart from
  // service.adsBox, so the invoice feed still finds exactly one client for the code
  // the customer may already be on a client by Page name (no code yet): that client keeps it — the code is written on it first,
  // so the new client becomes an extra Page instead of taking the customer away (found in testing, 11 Dec 2026)
  const last = await db.getSetting('pmClients', null), row = ((last && last.rows) || []).find((r) => noteKey(r) === key);
  if (row) {
    const all = (await db.pool.query("SELECT * FROM clients WHERE NOT archived AND owner <> ''")).rows
      .map((r) => ({ ...r, pages: Array.isArray(r.pages) ? r.pages : [], service: r.service && typeof r.service === 'object' ? r.service : {} }));
    const g = clientsFor(row, all, adsBox.matchClient);
    if (g.main && g.main.id !== c.id && codeOf(g.main) !== code[1] && !alsoOf(g.main)) {
      await db.updateClient(g.main.owner, g.main.id, { service: { ...(g.main.service || {}), adsBox: code[1] } });
      console.log('[pm-clients] code', code[1], 'written on its Page-matched client', g.main.id);
    }
  }
  const other = (await db.pool.query("SELECT name FROM clients WHERE NOT archived AND id <> $1 AND upper(btrim(service->>'adsBox')) = $2", [c.id, code[1]])).rows[0];
  const field = other ? 'adsBoxAlso' : 'adsBox';
  await db.updateClient(owner, c.id, { service: { ...(c.service || {}), [field]: code[1] } });
  console.log('[pm-clients] link', code[1], '→ client', c.id, 'owner', owner, other ? '(another Page of ' + other.name + ')' : '');
  return { clientId: c.id, code: code[1], extraPage: !!other };
}

/** «ផ្ដាច់»: take the ADS BOX code off a client (a wrong link), so it can be linked again. */
async function unlink(owner, clientId) {
  const c = (await db.listClients(owner)).find((x) => x.id === Number(clientId));
  if (!c) throw Object.assign(new Error('Client not found.'), { status: 404 });
  const sv = { ...(c.service || {}) }, had = sv.adsBox || sv.adsBoxAlso || ''; delete sv.adsBox; delete sv.adsBoxAlso;
  await db.updateClient(owner, c.id, { service: sv });
  console.log('[pm-clients] unlink', had, '← client', c.id, 'owner', owner);
  return { clientId: c.id, code: had };
}
const ownerOf = async (clientId) => (await db.pool.query('SELECT owner FROM clients WHERE id=$1', [Number(clientId)])).rows[0]?.owner || null;

/** Is this ADS BOX customer on the PM's list? (light: no work numbers, no orders) */
async function ownsKey(pm, key) {
  const cid = /^client:(\d{1,12})$/.exec(String(key || ''));
  if (cid) return (await db.pool.query('SELECT 1 FROM clients WHERE id=$1 AND owner=$2', [Number(cid[1]), pm.fbId])).rows.length > 0;
  const last = await db.getSetting('pmClients', null); if (!last || !key) return false;
  const clients = (await db.pool.query("SELECT * FROM clients WHERE NOT archived AND owner <> ''")).rows
    .map((r) => ({ ...r, pages: Array.isArray(r.pages) ? r.pages : [], service: r.service && typeof r.service === 'object' ? r.service : {} }));
  return (last.rows || []).some((row) => {
    if (noteKey(row) !== key) return false;
    const g = clientsFor(row, clients, adsBox.matchClient);
    return g.main ? g.all.some((c) => c.owner === pm.fbId) : (row.lead || []).some((x) => nameKey(x) && nameKey(x) === nameKey(pm.name));
  });
}

/** Owner / OM: link any client (its owner is looked up). */
async function linkAny(key, clientId) {
  const owner = await ownerOf(clientId);
  if (!owner) throw Object.assign(new Error('Client not found.'), { status: 404 });
  return link(owner, key, clientId);
}
async function unlinkAny(clientId) {
  const owner = await ownerOf(clientId);
  if (!owner) throw Object.assign(new Error('Client not found.'), { status: 404 });
  return unlink(owner, clientId);
}

module.exports = { clientsFor, sumWork, codeOf, alsoOf, ownsKey, unlink, unlinkAny, linkAny, link, nameKey, bare, LISTS, GROUPS, isNew, missingOf, groupOf, workOf, cleanNote, noteKey, ensure, pull, view, saveNote, ackHelp };
