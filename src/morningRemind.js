// Morning workflow reminders (owner's workflow, 30 Nov 2026). The media buyer opens the day:
//   ① check every boosting client by 09:30 · ② ③ send yesterday's report + today's update to Post, then Live clients by 11:30.
// At 09:30 and 11:30 the team's media buyers (or the PM when the team has none) get one Telegram message, only when
// something is still left. Nothing is sent to clients.
const db = require('./db');
const telegram = require('./telegram');

const MAX_NAMES = 8;
// The message for one team, or null when nothing is left. `clients` = /clients-status rows.
function text(kind, clients) {
  const on = (clients || []).filter((c) => c.level !== 'idle');
  const names = (xs) => xs.slice(0, MAX_NAMES).map((c) => c.name).join(', ') + (xs.length > MAX_NAMES ? ` +${xs.length - MAX_NAMES}` : '');
  if (kind === 'check') {
    const left = on.filter((c) => !c.checked);
    if (!left.length) return null;
    return `⏰ 09:30 · ① Check ភ្ញៀវ\nនៅមាន ${left.length} / ${on.length} client មិនទាន់ Checked៖\n${names(left)}\n\nបើក Boost Desk › Dashboard › ព្រឹក · ពិនិត្យ`;
  }
  if (kind === 'report') {
    const due = on.filter((c) => c.yReport === 'due'), post = due.filter((c) => c.type !== 'live'), live = due.filter((c) => c.type === 'live');
    if (!due.length) return null;
    return `⏰ 11:30 · ② ③ Report ម្សិលមិញ\nនៅមិនទាន់ផ្ញើ ${due.length} client${post.length ? `\n• Post៖ ${names(post)}` : ''}${live.length ? `\n• Live៖ ${names(live)}` : ''}\n\nបើក client › Send report`;
  }
  return null;
}
async function run(kind, log = console.log) {
  const status = require('./status'), buyers = require('./buyers');
  let sent = 0;
  for (const u of await db.allUsers()) {
    try {
      const s = await status.forOwner({ fb_id: u.fb_id, name: u.name }), msg = text(kind, s.clients);
      if (!msg) continue;
      const mbs = (await buyers.list()).filter((b) => b.addedById === u.fb_id && b.chat).map((b) => String(b.chat));
      const chats = mbs.length ? mbs : (await status.teamChats(u.fb_id)).map((x) => x.chat).slice(0, 1);
      for (const chat of [...new Set(chats)]) { await telegram.send(msg, chat); sent++; }
    } catch (e) { log(`[morning ${kind}] ${u.name}:`, e.message); }
  }
  return sent;
}
module.exports = { text, run };
