// «ស្ថានភាពភ្ញៀវ PM» Telegram alerts (owner (Vannak), 11 Dec 2026 — operations plan 6.2: «update and live»).
//   09:40  each PM: their 🔴🟠 customers with no action yet, follow-ups due today, Boost Desk clients not linked to ADS BOX
//   17:00  leaders (owner, CEO / COO / CMO): per PM, 🔴🟠 with an action; who asked for OM / CEO help; double risk
//   at once  leaders: a PM sets «ចង់ឲ្យ OM ជួយ» / «ចង់ឲ្យ CEO ជួយ» on a customer
// Plain text, the PM's / leader's own Telegram (Settings → Alerts to my Telegram). Off without the bot or ADS BOX.
const db = require('./db');
const cfg = require('./config');
const sync = require('./sync');
const telegram = require('./telegram');
const PMC = require('./pmClients');

const RED = new Set(['over', 'soon', 'week']);
const LEAD = new Set(['ceo', 'coo', 'cmo']);
const chatOf = async (id) => { const c = await db.getUserSetting(id, 'tgChat', null); return c && c.id ? String(c.id) : ''; };
const when = (r) => (r.daysLeft == null ? '' : r.daysLeft < 0 ? `ហួស ${-r.daysLeft} ថ្ងៃ` : r.daysLeft === 0 ? 'ថ្ងៃនេះ' : `នៅ ${r.daysLeft} ថ្ងៃ`);
const weak = (r) => r.work && (r.work.level === 'weak' || r.work.level === 'mid');
const line = (r) => `• ${r.name}${r.code ? ' · ' + r.code : ''} · ${when(r)}${weak(r) ? ' · ⚠ ការងារ' + (r.work.level === 'weak' ? 'ខ្សោយ' : 'មធ្យម') : ''}`;
const link = (path) => (cfg.baseUrl ? `\n${String(cfg.baseUrl).replace(/\/+$/, '')}${path}` : '');

// ---- pure text builders (tested in test/pmClientsRemind.test.js) ----
/** A PM's 09:40 message, or '' when there is nothing to do. */
function pmText(name, v, today) {
  const rows = v.rows || [], noAct = rows.filter((r) => RED.has(r.group) && !(r.note && r.note.action));
  const due = rows.filter((r) => r.note && r.note.follow && r.note.follow <= today && r.group !== 'ok');
  const unl = (v.bdClients || []).filter((c) => c.spend > 0 && !c.adsBox.length).length;
  if (!noAct.length && !due.length && !unl) return '';
  const out = [`📋 ភ្ញៀវរបស់ខ្ញុំ · ${name}`];
  if (noAct.length) out.push('', `🔴🟠 មិនទាន់មានសកម្មភាព (${noAct.length}) — បំពេញមុនម៉ោង 12:00៖`, ...noAct.slice(0, 15).map(line), ...(noAct.length > 15 ? [`… និង ${noAct.length - 15} ទៀត`] : []));
  if (due.length) out.push('', `📅 ដល់ថ្ងៃតាមដាន (${due.length})៖`, ...due.slice(0, 10).map((r) => `• ${r.name} — ${r.note.action || r.note.real || ''}`.replace(/ — $/, '')));
  if (unl) out.push('', `🔗 Client Boost ខែនេះ មិនភ្ជាប់ ADS BOX: ${unl} — ចុច 🗂 ហើយ «ភ្ជាប់»`);
  return out.join('\n') + link('/projectmanager#pmclients');
}
/** The leaders' 17:00 message, or '' when there are no customers. */
function leaderText(v) {
  const rows = (v.rows || []).filter((r) => r.client), by = {};
  for (const r of rows) {
    const pm = (r.client && r.client.ownerName) || r.pm, x = by[pm] = by[pm] || { red: 0, done: 0, double: 0 };
    if (RED.has(r.group)) { x.red++; if (r.note && r.note.action) x.done++; }
    if ((r.group === 'over' || r.group === 'soon') && weak(r)) x.double++;
  }
  const pms = Object.entries(by).filter(([, x]) => x.red).sort((a, b) => (a[1].done / a[1].red) - (b[1].done / b[1].red) || b[1].red - a[1].red);
  const help = rows.filter((r) => r.note && /ជួយ/.test(r.note.help || ''));
  const unl = (v.bdClients || []).filter((c) => c.spend > 0 && !c.adsBox.length).length;
  if (!pms.length && !help.length && !unl) return '';
  const red = pms.reduce((t, [, x]) => t + x.red, 0), done = pms.reduce((t, [, x]) => t + x.done, 0);
  const out = [`📊 ស្ថានភាពភ្ញៀវ PM · 17:00`, `🔴🟠 មានសកម្មភាព ${done} / ${red}${red ? ` (${Math.round(done / red * 100)}%)` : ''}`];
  if (pms.length) out.push('', ...pms.map(([pm, x]) => `${x.done === x.red ? '✅' : '⏳'} ${pm} · ${x.done}/${x.red}${x.double ? ` · ⚠ ហានិភ័យទ្វេ ${x.double}` : ''}`));
  if (help.length) out.push('', `🆘 ត្រូវការជំនួយ (${help.length})៖`, ...help.slice(0, 15).map((r) => `• ${r.name} (${(r.client && r.client.ownerName) || r.pm}) — ${r.note.help}${r.note.action ? ' · ' + r.note.action : ''}`));
  if (unl) out.push('', `🔗 Client Boost ខែនេះ មិនភ្ជាប់ ADS BOX: ${unl}`);
  return out.join('\n') + link('/admin#pmclients');
}
/** The instant message when a PM asks for help. */
function helpText(name, note, by) {
  return [`🆘 ${by} ${note.help}`, `ភ្ញៀវ: ${name}`, note.real ? `ស្ថានភាព: ${note.real}` : '', note.reason ? `មូលហេតុ: ${note.reason}` : '', note.action ? `សកម្មភាព: ${note.action}` : '', note.follow ? `ថ្ងៃតាមដាន: ${note.follow}` : '']
    .filter(Boolean).join('\n') + link('/admin#pmclients');
}

// ---- sending ----
const ready = () => telegram.hasBot() && require('./adsBox').on();
async function leaders() {
  const roles = (await db.getSetting('roles', {})) || {}, owner = await db.ownerId(), chats = new Set();
  for (const u of await db.allUsers()) if (u.fb_id === owner || LEAD.has(roles[u.fb_id])) { const c = await chatOf(u.fb_id); if (c) chats.add(c); }
  return [...chats];
}
async function runPm(log = console.log) {
  if (!ready()) return 0;
  const today = sync.todayIn(), roles = (await db.getSetting('roles', {})) || {}, owner = await db.ownerId();
  let sent = 0;
  for (const u of await db.allUsers()) {
    if (u.fb_id === owner || LEAD.has(roles[u.fb_id]) || roles[u.fb_id] === 'mb') continue;
    const chat = await chatOf(u.fb_id); if (!chat) continue;
    try { const msg = pmText(u.name, await PMC.view({ pm: { fbId: u.fb_id, name: u.name } }), today); if (msg) { await telegram.send(msg, chat); sent++; } }
    catch (e) { log('[pm-clients 09:40]', u.name, e.message); }
  }
  return sent;
}
async function runLeaders(log = console.log) {
  if (!ready()) return 0;
  const msg = leaderText(await PMC.view()); if (!msg) return 0;
  let sent = 0; for (const c of await leaders()) { try { await telegram.send(msg, c); sent++; } catch (e) { log('[pm-clients 17:00]', e.message); } }
  return sent;
}
/** A PM / MB note in one message for the leaders (owner, 13 Dec 2026). */
function noteText(name, note, by) {
  const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
  return [`📝 ${by} · ${name}`, [note.real, note.reason].filter(Boolean).join(' · '), note.action ? `សកម្មភាព: ${note.action}` : '', note.follow ? `តាមដាន: ${dmy(note.follow)}` : '']
    .filter(Boolean).join('\n') + link('/admin#pmclients');
}
const FIELDS = ['real', 'reason', 'action', 'follow'];
const changed = (note, prev) => FIELDS.some((f) => String(note[f] || '') !== String((prev && prev[f]) || ''));
const pending = new Map(); // key → timer: a PM fills the row field by field, so the leaders get the row once, 90 s after the last change
const WAIT_MS = 90e3;
async function nameOf(key) {
  const cid = /^client:(\d+)$/.exec(key);
  if (cid) return (await db.pool.query('SELECT name FROM clients WHERE id=$1', [Number(cid[1])])).rows[0]?.name || key;
  const last = await db.getSetting('pmClients', null), r = ((last && last.rows) || []).find((x) => PMC.noteKey(x) === key);
  return r ? `${r.customer || r.page || ''}${r.team_code ? ' · ' + r.team_code : ''}` : key;
}
/** After a PM / MB saves a note: a new help request → the leaders at once; any other change → the leaders once the row
 *  settles (90 s). prev = the row before (null for a first note). Never throws. */
async function onNote(key, note, prev, by) {
  try {
    if (!telegram.hasBot()) return;
    const helpNow = /ជួយ/.test(note.help || '') && (!prev || prev.help !== note.help);
    if (helpNow) {
      clearTimeout(pending.get(key)); pending.delete(key);
      const msg = helpText(await nameOf(key), note, by);
      for (const c of await leaders()) await telegram.send(msg, c).catch(() => {});
      return;
    }
    if (!changed(note, prev) || !(note.action || note.real || note.follow)) return;
    clearTimeout(pending.get(key));
    const t = setTimeout(async () => {
      pending.delete(key);
      try { const msg = noteText(await nameOf(key), note, by); for (const c of await leaders()) await telegram.send(msg, c).catch(() => {}); }
      catch (e) { console.log('[pm-clients note]', e.message); }
    }, WAIT_MS);
    if (t.unref) t.unref();
    pending.set(key, t);
  } catch (e) { console.log('[pm-clients help]', e.message); }
}

module.exports = { pmText, leaderText, helpText, noteText, changed, runPm, runLeaders, onNote };
