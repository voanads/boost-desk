// Evening reminders (owner, 11 Dec 2026). Internal Telegram only — nothing goes to clients.
//   19:00 · each PM, in their own chat: today's reports not sent yet, clients not checked, clients with no service price,
//           unpaid invoices — only when something is left, with a link to send them from Boost Desk.
//   21:00 · the leaders (owner + CEO / COO / CMO with a linked chat): one table, a line per PM.
const db = require('./db');
const telegram = require('./telegram');
const cfg = require('./config');

const MAX_NAMES = 6;
const names = (xs) => xs.slice(0, MAX_NAMES).map((c) => c.name).join(', ') + (xs.length > MAX_NAMES ? ` +${xs.length - MAX_NAMES}` : '');

// One PM's numbers from their client status rows and to-do items.
function numbers(clients, items) {
  const on = (clients || []).filter((c) => c.level !== 'idle');
  const spent = (clients || []).filter((c) => c.report === 'due' || c.report === 'sent');
  const due = spent.filter((c) => c.report === 'due' && c.telegram);
  const k = (kind) => (items || []).filter((x) => x.kind === kind);
  return {
    active: on.length, unchecked: on.filter((c) => !c.checked), reports: spent.length, due,
    sent: spent.filter((c) => c.report === 'sent').length, noPrice: k('setup-price').length, unpaid: k('unpaid').length,
  };
}
function pmText(n, base) {
  const lines = [];
  if (n.due.length) lines.push(`📨 របាយការណ៍ថ្ងៃនេះមិនទាន់ផ្ញើ ${n.due.length} client៖ ${names(n.due)}`);
  if (n.unchecked.length) lines.push(`👀 មិនទាន់ Checked ${n.unchecked.length} / ${n.active}៖ ${names(n.unchecked)}`);
  if (n.noPrice) lines.push(`💲 ភ្ញៀវ Boost គ្មានតម្លៃសេវា ${n.noPrice}`);
  if (n.unpaid) lines.push(`🧾 វិក្កយបត្រមិនទាន់បង់ ${n.unpaid} — បើភ្ញៀវបានបង់ហើយ សូមចុច Paid`);
  if (!lines.length) return null;
  return `⏰ 19:00 · ការងារនៅសល់ថ្ងៃនេះ\n${lines.join('\n')}\n\nផ្ញើរបាយការណ៍ពី Boost Desk › Reports › ✈ Send all\n${base}/projectmanager#reports`;
}
const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '–');
function leaderText(rows, day) {
  const list = rows.filter((r) => r.n.active || r.n.reports).sort((a, b) => (a.n.sent / (a.n.reports || 1)) - (b.n.sent / (b.n.reports || 1)));
  if (!list.length) return null;
  const tot = list.reduce((s, r) => ({ sent: s.sent + r.n.sent, reports: s.reports + r.n.reports, chk: s.chk + r.n.active - r.n.unchecked.length, active: s.active + r.n.active, noPrice: s.noPrice + r.n.noPrice, unpaid: s.unpaid + r.n.unpaid }), { sent: 0, reports: 0, chk: 0, active: 0, noPrice: 0, unpaid: 0 });
  const line = (r) => `• ${r.name}: Report ${r.n.sent}/${r.n.reports} · Checked ${r.n.active - r.n.unchecked.length}/${r.n.active}${r.n.noPrice ? ` · គ្មានតម្លៃ ${r.n.noPrice}` : ''}${r.n.unpaid ? ` · មិនទាន់បង់ ${r.n.unpaid}` : ''}`;
  return `📊 ពិន្ទុក្រុម · ${day} · 21:00\nសរុប៖ Report ${tot.sent}/${tot.reports} (${pct(tot.sent, tot.reports)}) · Checked ${tot.chk}/${tot.active} (${pct(tot.chk, tot.active)}) · គ្មានតម្លៃ ${tot.noPrice} · មិនទាន់បង់ ${tot.unpaid}\n\n${list.map(line).join('\n')}`;
}
const chatOf = async (id) => { const c = await db.getUserSetting(id, 'tgChat', null); return c && c.id ? String(c.id) : ''; };
async function collect(log, yesterday) {
  const status = require('./status'), pm = require('./pm'), roles = (await db.getSetting('roles', {})) || {};
  const out = [];
  for (const u of await db.allUsers()) {
    if (roles[u.fb_id] === 'mb') continue;
    try {
      const s = await status.forOwner({ fb_id: u.fb_id, name: u.name });
      let items = []; try { items = (await pm.todo({ fb_id: u.fb_id, name: u.name })).items || []; } catch (_) {}
      out.push({ id: u.fb_id, name: u.name, role: roles[u.fb_id] || '', n: numbers(yesterday ? (s.clients || []).map((c) => ({ ...c, report: c.yReport })) : s.clients, items) });
    } catch (e) { log(`[evening] ${u.name}:`, e.message); }
  }
  return out;
}
async function runPm(log = console.log) {
  if (!telegram.hasBot()) return 0; let sent = 0;
  for (const r of await collect(log)) {
    const msg = pmText(r.n, cfg.baseUrl), chat = msg && (await chatOf(r.id));
    if (!chat) continue;
    try { await telegram.send(msg, chat); sent++; } catch (e) { log(`[evening pm] ${r.name}:`, e.message); }
  }
  return sent;
}
async function runLeaders(log = console.log) {
  if (!telegram.hasBot()) return 0;
  const rows = await collect(log), owner = await db.ownerId(), lead = new Set(['ceo', 'coo', 'cmo']);
  const msg = leaderText(rows.filter((r) => !lead.has(r.role) && r.id !== owner), require('./sync').todayIn());
  if (!msg) return 0;
  const chats = new Set(); for (const r of rows) if (r.id === owner || lead.has(r.role)) { const c = await chatOf(r.id); if (c) chats.add(c); }
  let sent = 0; for (const c of chats) { try { await telegram.send(msg, c); sent++; } catch (e) { log('[evening leaders]', e.message); } }
  return sent;
}
/** The leaders' scoreboard as text, for the one 17:00 message (owner, 13 Dec 2026): yesterday's reports (MB sends them by
 *  09:30) and today's checks, a line per PM. */
async function scoreText(log = console.log) {
  const rows = await collect(log, true), owner = await db.ownerId(), lead = new Set(['ceo', 'coo', 'cmo']);
  const t = leaderText(rows.filter((r) => !lead.has(r.role) && r.id !== owner), require('./sync').todayIn());
  return t ? t.replace('· 21:00', '· 17:00 (Report ម្សិលមិញ)') : '';
}
module.exports = { numbers, pmText, leaderText, scoreText, runPm, runLeaders };
