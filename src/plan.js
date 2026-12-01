// Post boost plan per client: the posts to boost ($ a day × days, start date), optional tax, and a
// message to send the client before boosting so they can pay first. After it starts, post spend
// since the first start date is tracked against the plan.
const cfg = require('./config');
const db = require('./db');
const sync = require('./sync');
const telegram = require('./telegram');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n) => '$' + round2(n).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(round2(n)) ? 0 : 2, maximumFractionDigits: 2 });
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_KM = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
const dayTxt = (d, km) => `${Number(d.slice(8, 10))} ${(km ? MON_KM : MON)[Number(d.slice(5, 7)) - 1]}`;
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// Clean what the app sends. lines: [{ post, daily, days, start }]
// Facebook gives post titles with numbered HTML codes (&#x178f; = ត) — turn them back into letters.
const unent = (x) => String(x == null ? '' : x).replace(/&#x([0-9a-f]{1,6});/gi, (m, h) => { const n = parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }).replace(/&#(\d{1,7});/g, (m, d) => { const n = Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; });
function clean(b, cur = {}) {
  const p = { ...cur };
  if (Array.isArray(b.lines)) p.lines = b.lines.slice(0, 30).map((l) => ({
    post: unent(l.post || '').replace(/&amp;/g, '&').trim().slice(0, 160),
    link: /^https:\/\/[^\s]{4,400}$/.test(String(l.link || '').trim()) ? String(l.link).trim() : '',
    img: /^[a-f0-9]{24}$/.test(String(l.img || '')) ? String(l.img) : '',
    // more posts boosted under the same budget: [{ link, img }]
    extra: (Array.isArray(l.extra) ? l.extra : []).slice(0, 6).map((x) => ({ link: /^https:\/\/[^\s]{4,400}$/.test(String((x || {}).link || '').trim()) ? String(x.link).trim() : '', img: /^[a-f0-9]{24}$/.test(String((x || {}).img || '')) ? String(x.img) : '' })).filter((x) => x.link || x.img),
    daily: Math.min(1e5, Math.max(0, round2(l.daily))),
    days: Math.min(365, Math.max(1, parseInt(l.days, 10) || 1)),
    start: isDay(l.start) ? l.start : '',
    // the ad account this post is boosted from (optional) — for the team, never shown to the client
    account: /^(act_)?\d{1,20}$/.test(String(l.account || '')) ? String(l.account) : '',
    accountName: String(l.accountName || '').trim().slice(0, 120),
    sent: /^\d{4}-\d{2}-\d{2}T/.test(String(l.sent || '')) ? String(l.sent).slice(0, 24) : '', // when this post was sent to the client
    auto: ['meta', 'name'].includes(l.auto) ? l.auto : '', // added by itself from a Meta campaign (src/autoplan.js); cleared once a person changes the line
    camp: /^[\w-]{3,40}$/.test(String(l.camp || '')) ? String(l.camp) : '', // the Meta campaign this post is (set when added from "found on Meta"): gives the post its own spend
  })).filter((l) => l.daily > 0);
  // Editing the plan keeps "sent to the client" on the posts that did not change (the form does not carry it).
  if (Array.isArray(b.lines) && b.sentAt !== null) { const key = (l) => [l.post, l.link, l.daily, l.days, l.start].join('|'), was = new Map(((cur.lines || []).filter((l) => l.sent)).map((l) => [key(l), l.sent])); for (const l of p.lines) if (!l.sent && was.has(key(l))) l.sent = was.get(key(l)); }
  // "added by itself" stays on a line a person did not change (the form does not carry it), and goes once they do
  if (Array.isArray(b.lines)) { const was = new Map((cur.lines || []).filter((l) => l.auto && l.camp).map((l) => [l.camp, l])); for (const l of p.lines) { const o = l.camp && was.get(l.camp); l.auto = o && o.daily === l.daily && o.days === l.days && (o.start || '') === l.start ? o.auto : ''; } }
  if (b.tax != null) p.tax = !!b.tax;
  if (b.hidden != null) p.hidden = !!b.hidden;
  if (b.lang != null) p.lang = b.lang === 'km' ? 'km' : 'en';
  if (b.sentAt !== undefined) p.sentAt = b.sentAt || null;
  return p;
}

function totals(plan) {
  const lines = (plan && plan.lines) || [];
  const budget = round2(lines.reduce((t, l) => t + l.daily * l.days, 0));
  const rate = plan && plan.tax ? sync.TAX_RATE : 0, tax = round2(budget * rate / 100);
  const starts = lines.map((l) => l.start).filter(isDay).sort();
  const ends = lines.filter((l) => isDay(l.start)).map((l) => addDays(l.start, l.days - 1)).sort();
  return { budget, rate, tax, total: round2(budget + tax), from: starts[0] || '', to: ends[ends.length - 1] || '' };
}

// Post spend since the plan's first start date (nothing before it starts).
async function progress(owner, c, today = sync.todayIn()) {
  const t = totals(c.plan); if (!t.budget) return null;
  let spent = 0;
  if (t.from && t.from <= today) {
    const d = await sync.dashboard(owner, t.from, today < t.to || !t.to ? today : t.to);
    const x = (d.clients || []).find((y) => y.id === c.id); spent = round2(x ? x.postSpend : 0);
  }
  return { ...t, spent, pct: Math.round(spent / t.budget * 100), started: !!t.from && t.from <= today, done: !!t.to && t.to < today };
}

// One post's line of the plan: "1. name / $10/day × 7 days = $70 (from 1 Nov) / 🔗 link".
function lineText(l, i, km, team) {
  const name = unent(l.post || '').replace(/&amp;/g, '&') || (km ? `Post ទី${i + 1}` : `Post ${i + 1}`);
  const end = l.start ? addDays(l.start, Math.max(1, Number(l.days) || 1) - 1) : '';
  const when = l.start ? (km ? ` (${dayTxt(l.start, true)} – ${dayTxt(end, true)})` : ` (${dayTxt(l.start)} – ${dayTxt(end)})`) : '';
  const link = [l.link, ...(l.extra || []).map((x) => x.link)].filter(Boolean).map((u) => `\n    🔗 ${u}`).join('')
    + (team && l.account ? `\n    💳 ${l.accountName || l.account}` : '');
  return km ? `${i + 1}. ${name}\n    ${money(l.daily)} / ថ្ងៃ × ${l.days} ថ្ងៃ = ${money(l.daily * l.days)}${when}${link}`
    : `${i + 1}. ${name}\n    ${money(l.daily)}/day × ${l.days} day${l.days === 1 ? '' : 's'} = ${money(l.daily * l.days)}${when}${link}`;
}
function message(c, plan, lang = 'en', team = false) {
  const km = lang === 'km', t = totals(plan);
  const lines = plan.lines.map((l, i) => lineText(l, i, km, team));
  return km ? [
    `🎯 ផែនការ Boost Post — ${c.name}`, '', ...lines, '',
    t.rate ? `ថវិកាផ្សាយ: ${money(t.budget)}` : '', t.rate ? `ពន្ធ ${t.rate}%: ${money(t.tax)}` : '',
    `💰 សរុបត្រូវបង់: ${money(t.total)}`, '', 'សូមបង់ប្រាក់មុន ដើម្បីចាប់ផ្តើម Boost 🙏',
  ].filter((x, i, a) => x !== '' || (a[i - 1] !== '' && i)).join('\n') : [
    `🎯 Boost plan — ${c.name}`, '', ...lines, '',
    t.rate ? `Ad budget: ${money(t.budget)}` : '', t.rate ? `Tax ${t.rate}%: ${money(t.tax)}` : '',
    `💰 Total to pay: ${money(t.total)}`, '', 'Please pay first so we can start boosting 🙏',
  ].filter((x, i, a) => x !== '' || (a[i - 1] !== '' && i)).join('\n');
}

// Cut a plan message into its head, one block per numbered post ("1. name" + its indented lines) and the rest (totals).
// n = how many posts the plan has. Returns null when the text has no numbered post lines (then it is sent whole).
function splitPlan(text, n) {
  const L = String(text || '').split('\n'), starts = [];
  L.forEach((ln, k) => { const m = ln.match(/^(\d{1,2})\.\s/); if (m && Number(m[1]) >= 1 && Number(m[1]) <= n) starts.push({ k, i: Number(m[1]) - 1 }); });
  if (!starts.length) return null;
  const posts = []; let end = L.length;
  starts.forEach((st, x) => {
    let stop = x + 1 < starts.length ? starts[x + 1].k : L.length;
    if (x + 1 === starts.length) { for (let k = st.k + 1; k < L.length; k++) if (!L[k].trim()) { stop = k; break; } end = stop; }
    posts.push({ i: st.i, text: L.slice(st.k, stop).join('\n').trim() });
  });
  return { head: L.slice(0, starts[0].k).join('\n').trim(), posts, tail: L.slice(end).join('\n').trim() };
}

// to: 'client' (their group) or 'team' (the team group).
// topic: a destination "<group>:<thread>" inside the client's group (one of its topics) — optional.
// only: indexes of the lines to send (the posts just added, for example); without it the whole plan goes.
const subset = (plan, only) => { const all = (plan && plan.lines) || [], ix = Array.isArray(only) ? [...new Set(only.map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n < all.length).sort((a, b) => a - b) : null; return ix && ix.length && ix.length < all.length ? { plan: { ...plan, lines: ix.map((n) => all[n]) }, ix } : { plan, ix: all.map((_, n) => n) }; };
// A plan sent to the client's group by mistake can be taken back (28 Nov 2026): every message of the last send is kept in
// plan.sentMsgs = { at, chat, ids }. Telegram lets a bot delete its own messages for 48 hours only.
const DELETE_HOURS = 48;
const canUnsend = (plan, now = Date.now()) => { const s = plan && plan.sentMsgs; return !!(s && Array.isArray(s.ids) && s.ids.length && now - Date.parse(s.at) < DELETE_HOURS * 36e5); };
// Delete the last plan sent to the client's group. Returns the plan as it is afterwards (that send no longer counts as sent).
async function unsend(owner, c) {
  const plan = c.plan || {}, s = plan.sentMsgs;
  if (!s || !Array.isArray(s.ids) || !s.ids.length) throw Object.assign(new Error('There is no sent plan to delete.'), { status: 400 });
  if (!canUnsend(plan)) throw Object.assign(new Error(`Telegram only lets Boost Desk delete its messages for ${DELETE_HOURS} hours. Delete them in the Telegram group yourself.`), { status: 400 });
  let deleted = 0, failed = 0;
  for (const id of s.ids) { if (await telegram.remove(s.chat, id)) deleted++; else failed++; }
  const next = { ...plan, sentMsgs: null, sentAt: plan.sentAt === s.at ? null : plan.sentAt || null, lines: (plan.lines || []).map((l) => (l.sent === s.at ? { ...l, sent: '' } : l)) };
  await db.updateClient(owner, c.id, { plan: next });
  return { deleted, failed, plan: next };
}
// text: the message as the PM edited it before sending — sent instead of the one Boost Desk writes.
// replace: delete the plan sent last time first, so the client only sees the new one.
async function send(owner, c, { to = 'client', lang, topic = '', only = null, text: edited = '', replace = false, testChat = '' } = {}) {
  if (testChat) to = 'test'; // a test send to one person's own Telegram: nothing is saved as sent
  let full = c.plan; const sub = subset(full, only), track = to === 'client' ? [] : null; c = { ...c, plan: sub.plan };
  if (!totals(c.plan).budget) throw new Error('Add at least one post with a daily budget first.');
  let chat = to === 'test' ? String(testChat) : to === 'team' ? cfg.telegramChatId : c.telegram;
  if (to === 'client' && topic) {
    const group = String(c.telegram || '').split(':')[0];
    if (!/^-?\d+:\d+$/.test(topic) || topic.split(':')[0] !== group) throw new Error('That topic is not in this client\'s group.');
    chat = topic;
  }
  if (!chat) throw new Error(to === 'team' ? 'No team group is set up (TELEGRAM_CHAT_ID in Railway).' : 'This client has no Telegram group yet — pick one in Client settings.');
  // only now that the new plan can go: the old one is taken out of the group first
  if (replace && to === 'client' && canUnsend(full)) full = (await unsend(owner, { ...c, plan: full })).plan;
  const lg = lang || c.plan.lang || 'en', km = lg === 'km', team = to === 'team', text = edited || message(c, c.plan, lg, team);
  const imgs = [];
  // Per line: its picture plus the pictures of its extra links (all boosted under that line's budget).
  for (const [i, l] of c.plan.lines.entries()) {
    const pics = [];
    for (const id of [l.img, ...(l.extra || []).map((x) => x.img)].filter(Boolean)) { const im = await db.getPostImage(owner, id); if (im) pics.push(im); }
    if (pics.length) imgs.push({ i, pics });
  }
  // Each post goes as its own photo (or album) with that post's text right under it (owner, 1 Dec 2026), the edited text
  // too: the message is cut at its numbered lines ("1. …", "2. …"). Posts without a picture and the totals follow as text.
  const parts = splitPlan(text, c.plan.lines.length);
  if (!imgs.length || !parts) {
    if (imgs.length) for (const im of imgs) await telegram.sendAlbum(im.pics, `${im.i + 1}.`, chat, track); // text could not be cut
    await telegram.send(text, chat, track);
  } else {
    const pic = new Map(imgs.map((x) => [x.i, x.pics])); let pending = parts.head, first = true;
    for (const b of parts.posts) {
      if (!pic.has(b.i)) { pending = [pending, b.text].filter(Boolean).join('\n'); continue; }
      const cap = first && pending && (pending + '\n\n' + b.text).length <= 1024 ? pending + '\n\n' + b.text : b.text;
      if (pending && cap === b.text) await telegram.send(pending, chat, track);
      await telegram.sendAlbum(pic.get(b.i), cap, chat, track); pending = ''; first = false;
    }
    const tail = [pending, parts.tail].filter(Boolean).join('\n\n'); if (tail) await telegram.send(tail, chat, track);
  }
  if (to === 'client') { const now = new Date().toISOString(), sentIx = new Set(sub.ix); // remember which posts the client was sent
    const sentMsgs = { at: now, chat: String(chat), ids: track.map((t) => t.id).slice(0, 60) };
    await db.updateClient(owner, c.id, { plan: { ...full, lines: full.lines.map((l, n) => (sentIx.has(n) ? { ...l, sent: now } : l)), sentAt: now, sentMsgs } });
    return { ok: true, sentMsgs }; }
  return { ok: true };
}

module.exports = { splitPlan, clean, totals, progress, message, send, subset, unent, unsend, canUnsend, DELETE_HOURS };
