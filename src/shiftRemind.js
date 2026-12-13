// One Telegram message per person per shift (owner, 13 Dec 2026 — «send only the important messages»).
//   MB 08:00–17:00: the 08:00 morning brief (src/handoff.js) carries the morning work; 16:45 «before you leave» note.
//   PM 13:00–21:00: ONE message at 13:00 (this file) — urgent clients, yesterday's reports still unsent, clients with no
//                   service price, and «ភ្ញៀវរបស់ខ្ញុំ» (🔴🟠 without an action, follow-ups due, unlinked) — then the ADS BOX list.
//   Leaders: ONE message at 17:00 (this file) — the team scoreboard and «ស្ថានភាពភ្ញៀវ PM» together.
// Internal only: nothing goes to clients. Instant messages (help asked, Facebook login lost, health) stay as they are.
const db = require('./db');
const sync = require('./sync');
const telegram = require('./telegram');
const cfg = require('./config');

const LEAD = new Set(['ceo', 'coo', 'cmo']);
const MAX = 6;
const names = (xs) => xs.slice(0, MAX).map((c) => c.name).join(', ') + (xs.length > MAX ? ` +${xs.length - MAX}` : '');
const chatOf = async (id) => { const c = await db.getUserSetting(id, 'tgChat', null); return c && c.id ? String(c.id) : ''; };
const base = () => String(cfg.baseUrl || '').replace(/\/+$/, '');

/** The PM's own part of the 13:00 message ('' when nothing needs them). clients = status rows, items = pm.todo items. */
function pmPart(clients, items) {
  const on = (clients || []).filter((c) => c.level !== 'idle');
  const urgent = on.filter((c) => c.level === 'bad'), yDue = on.filter((c) => c.yReport === 'due' && c.telegram);
  const noPrice = (items || []).filter((x) => x.kind === 'setup-price').length;
  const out = [];
  if (urgent.length) out.push(`🔴 Urgent ${urgent.length}៖ ${names(urgent)}`);
  if (yDue.length) out.push(`📨 Report ម្សិលមិញ មិនទាន់ផ្ញើ ${yDue.length}៖ ${names(yDue)}`);
  if (noPrice) out.push(`💲 ភ្ញៀវ Boost គ្មានតម្លៃសេវា ${noPrice}`);
  return out.join('\n');
}
/** The whole 13:00 message for one PM, or ''. clientsText = pmClientsRemind.pmText output ('' when nothing). */
function pmText(name, part, clientsText) {
  if (!part && !clientsText) return '';
  const head = [`☀️ ការងាររសៀល · ${name}`];
  if (part) head.push(part);
  const body = clientsText ? clientsText.replace(/^📋[^\n]*\n?/, '').replace(/\n?https?:\/\/\S+$/, '').trim() : '';
  return [head.join('\n'), body].filter(Boolean).join('\n\n') + (base() ? `\n\n${base()}/projectmanager#dashboard` : '');
}
/** The leaders' 17:00 message: scoreboard + client status, or ''. */
function leaderText(score, clients) {
  const parts = [score, clients].filter(Boolean);
  return parts.length ? parts.join('\n\n') : '';
}

async function runPm(log = console.log) {
  if (!telegram.hasBot()) return 0;
  const roles = (await db.getSetting('roles', {})) || {}, owner = await db.ownerId(), today = sync.todayIn();
  const AB = require('./adsBox').on(), PCR = require('./pmClientsRemind'), PMC = require('./pmClients');
  let sent = 0;
  for (const u of await db.allUsers()) {
    if (u.fb_id === owner || LEAD.has(roles[u.fb_id]) || roles[u.fb_id] === 'mb') continue;
    const chat = await chatOf(u.fb_id); if (!chat) continue;
    try {
      const st = await require('./status').forOwner({ fb_id: u.fb_id, name: u.name });
      let items = []; try { items = (await require('./pm').todo({ fb_id: u.fb_id, name: u.name })).items || []; } catch (_) {}
      let ct = ''; if (AB) { try { ct = PCR.pmText(u.name, await PMC.view({ pm: { fbId: u.fb_id, name: u.name } }), today); } catch (e) { log('[shift 13:00] clients', u.name, e.message); } }
      const msg = pmText(u.name, pmPart(st.clients, items), ct);
      if (msg) { await telegram.send(msg, chat); sent++; }
    } catch (e) { log('[shift 13:00]', u.name, e.message); }
  }
  return sent;
}
async function runLeaders(log = console.log) {
  if (!telegram.hasBot()) return 0;
  const ER = require('./eveningRemind');
  let score = ''; try { score = await ER.scoreText(log); } catch (e) { log('[shift 17:00] score', e.message); }
  let ct = ''; if (require('./adsBox').on()) { try { ct = require('./pmClientsRemind').leaderText(await require('./pmClients').view()); } catch (e) { log('[shift 17:00] clients', e.message); } }
  const msg = leaderText(score, ct); if (!msg) return 0;
  const roles = (await db.getSetting('roles', {})) || {}, owner = await db.ownerId(), chats = new Set();
  for (const u of await db.allUsers()) if (u.fb_id === owner || LEAD.has(roles[u.fb_id])) { const c = await chatOf(u.fb_id); if (c) chats.add(c); }
  let sent = 0; for (const c of chats) { try { await telegram.send(msg, c); sent++; } catch (e) { log('[shift 17:00]', e.message); } }
  return sent;
}
module.exports = { pmPart, pmText, leaderText, runPm, runLeaders };
