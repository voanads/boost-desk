// 📣 New offers to clients (owner, 4 Dec 2026): an admin sends one picture + caption to the Telegram groups of the clients
// they pick, slowly (Telegram limits bots to about 20 messages a minute per group, 30 a second overall), then tells each PM
// which of their clients got it. One send at a time; every send is kept in the history (setting 'offersLog', last 30).
const db = require('./db');

const GAP_MS = 1500;
const LOG_KEY = 'offersLog';
let running = null; // { id, total, sent, failed, done }

// Clients that have a Telegram group, with their PM. Archived clients are left out.
async function targets() {
  const out = [];
  for (const u of await db.allUsers()) {
    // boosting = "boosting now" on the Dashboard (status level not idle), from the same client status
    let st = {}; try { st = Object.fromEntries((await require('./status').forOwner(u)).clients.map((x) => [x.id, x])); } catch (_) {}
    for (const c of await db.listClients(u.fb_id)) {
      if (c.archived || !c.telegram) continue;
      const s = st[c.id];
      out.push({ id: c.id, owner: u.fb_id, pm: u.name, name: c.name, group: c.telegram_title || '', type: c.type || 'live', boosting: !!(s && s.level !== 'idle'), lastBoost: (s && s.lastBoost) || '' });
    }
  }
  return out;
}

// image: { buf, type } or null. Sends a picture with the caption under it, or the caption alone.
async function sendOne(chat, text, image, tg = require('./telegram')) {
  if (image) await tg.sendPhoto(image.buf, text, String(chat));
  else await tg.send(text, String(chat));
}

// data:image/png;base64,… → { buf, type }; null when there is none. Throws on anything that is not a picture or is too big.
function decodeImage(dataUrl) {
  if (!dataUrl) return null;
  const m = String(dataUrl).match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw Object.assign(new Error('The picture must be a PNG, JPG or WEBP.'), { status: 400 });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) throw Object.assign(new Error('The picture is over 6 MB — export it smaller.'), { status: 400 });
  return { buf, type: m[1] };
}

const checkText = (text) => {
  const t = String(text || '').trim();
  if (!t) throw Object.assign(new Error('Write the caption first.'), { status: 400 });
  if (t.length > 3500) throw Object.assign(new Error('The caption is too long (3,500 characters at most).'), { status: 400 });
  return t;
};

async function log() { return (await db.getSetting(LOG_KEY, [])) || []; }

// Start a send. Returns at once; the job runs in the background. by: { id, name } of the admin.
async function start({ text, image, clientIds, by }, deps = {}) {
  if (running && !running.done) throw Object.assign(new Error('An offer is being sent now — wait until it finishes.'), { status: 409 });
  const t = checkText(text), img = decodeImage(image);
  const ids = new Set((clientIds || []).map(Number));
  const list = (await (deps.targets || targets)()).filter((c) => ids.has(Number(c.id)));
  if (!list.length) throw Object.assign(new Error('Pick at least one client with a Telegram group.'), { status: 400 });
  const id = 'o' + Date.now().toString(36);
  running = { id, total: list.length, sent: 0, failed: 0, fails: [], done: false };
  const job = (async () => {
    const got = {};
    for (const c of list) {
      try { await (deps.sendOne || sendOne)(await chatOf(c, deps), t, img); running.sent++; (got[c.owner] = got[c.owner] || []).push(c.name); }
      catch (e) { running.failed++; running.fails.push({ name: c.name, error: String(e.message || e).slice(0, 120) }); }
      if (!deps.noWait) await new Promise((r) => setTimeout(r, GAP_MS));
    }
    running.done = true;
    const rec = { id, at: new Date().toISOString(), by: by && by.name, text: t.slice(0, 400), picture: !!img, total: list.length, sent: running.sent, failed: running.failed, fails: running.fails.slice(0, 20), clients: list.map((c) => c.id) };
    const all = await log(); all.unshift(rec); await db.setSetting(LOG_KEY, all.slice(0, 30));
    await tellPms(got, t, deps).catch(() => {});
    return rec;
  })();
  if (deps.wait) return job;
  job.catch((e) => { console.error('[offers]', e.message); if (running) running.done = true; });
  return { id, total: list.length };
}

// The client's group chat id (targets() keeps only the title, so read the client again).
async function chatOf(c, deps) {
  if (deps.chatOf) return deps.chatOf(c);
  const row = (await db.listClients(c.owner)).find((x) => x.id === c.id);
  if (!row || !row.telegram) throw new Error('No Telegram group any more');
  return row.telegram;
}

// Each PM with a linked Telegram hears which of their clients got the offer.
async function tellPms(got, text, deps = {}) {
  const first = text.split('\n').find((l) => l.trim()) || '';
  for (const [owner, names] of Object.entries(got)) {
    const chat = await db.getUserSetting(owner, 'tgChat', null); if (!chat || !chat.id) continue;
    const msg = `📣 ADS BOX បានផ្ញើការផ្ដល់ជូនថ្មីទៅភ្ញៀវ ${names.length} នាក់របស់អ្នក៖\n${names.slice(0, 15).join(', ')}${names.length > 15 ? ' …' : ''}\n\n«${first.slice(0, 120)}»\n\nបើភ្ញៀវសួរ សូមជួយឆ្លើយផង 🙏`;
    await (deps.send || require('./telegram').send)(msg, String(chat.id));
  }
}

// A test: the same message to one person's own linked Telegram.
async function test({ text, image, to }) {
  const t = checkText(text), img = decodeImage(image);
  const chat = await db.getUserSetting(String(to || ''), 'tgChat', null);
  if (!chat || !chat.id) throw Object.assign(new Error('This person has not linked Telegram.'), { status: 409 });
  await sendOne(chat.id, t, img);
  return { ok: true };
}

const status = () => running;

module.exports = { targets, start, test, status, log, decodeImage, tellPms };
