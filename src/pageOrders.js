// Boost Desk counts orders itself (Nov 2026) instead of reading them from adsbox.biz.
//
// How: a team member connects the Facebook Pages they manage (Orders → Connect Pages). Boost Desk keeps each Page's
// token encrypted and subscribes the Page to this app, so Facebook sends every new Messenger message and comment to
// /hooks/meta. During a Live, the Live's comments are also read every minute (Facebook does not always send those).
//
// Rule (same as adsbox.biz): a phone in the message or comment = an order; since 1 Dec 2026 a returning customer (gave
// their phone on this Page on an earlier day) who writes again is an order too, without typing it again. One order per customer per Page per calendar day (Phnom Penh time):
// the same Facebook person, or the same phone, on the same day is one order; tomorrow is a new order.
//
// Only counts are kept. Never names, phones, addresses or message text: a customer is stored as a keyed hash of their
// phone (and of their Facebook id), so "new / old customer" and same-day duplicates can be told apart without
// keeping the number. Daily counts go into page_orders (source 'own'), so the Orders page, client pages, the Dashboard
// and cost per order keep working unchanged.
const crypto = require('crypto');
const cfg = require('./config');
const db = require('./db');
const meta = require('./meta');
const { encrypt, decrypt } = require('./crypto');
const { extractPhone } = require('./orderDetect');

const q = (text, params) => db.pool.query(text, params);
const GRAPH = `https://graph.facebook.com/${cfg.graphVersion}`;
const PAGE_SCOPES = 'pages_show_list,pages_messaging,pages_read_engagement,pages_manage_metadata,pages_read_user_content,business_management';
const FIELDS = 'messages,feed,standby';
// When another app (adsbox.biz's chatbot, a Page inbox tool…) has control of a Messenger chat, Facebook sends this app the
// customer's messages as "standby" instead of "messaging" — they were not counted before (1 Dec 2026: RD Page 53 vs 61).
const FIELDS_OLD = 'messages,feed';

async function init() {
  await q(`
    CREATE TABLE IF NOT EXISTS page_links (          -- Facebook Pages connected for order counting
      page_id TEXT PRIMARY KEY,
      page_name TEXT NOT NULL DEFAULT '',
      token_enc TEXT NOT NULL,
      connected_by TEXT NOT NULL DEFAULT '',
      connected_name TEXT NOT NULL DEFAULT '',
      connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      subscribed BOOLEAN NOT NULL DEFAULT false,
      last_event_at TIMESTAMPTZ,
      last_order_at TIMESTAMPTZ,
      last_error TEXT NOT NULL DEFAULT '',
      live_id TEXT NOT NULL DEFAULT '',
      live_since BIGINT NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS page_order_hits (     -- one row = one order; no customer data, only keyed hashes
      page_id TEXT NOT NULL,
      day DATE NOT NULL,
      cust_key TEXT NOT NULL,                        -- hash of the phone
      sender_key TEXT NOT NULL DEFAULT '',           -- hash of the Facebook person ('' when Facebook hides who commented)
      src TEXT NOT NULL,                             -- 'messenger' | 'comment'
      first_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (page_id, day, cust_key)
    );
    CREATE INDEX IF NOT EXISTS page_order_hits_sender ON page_order_hits (page_id, day, sender_key);
    CREATE TABLE IF NOT EXISTS page_customers (      -- first day each customer ordered on a Page (for new / old)
      page_id TEXT NOT NULL,
      cust_key TEXT NOT NULL,
      first_day DATE NOT NULL,
      PRIMARY KEY (page_id, cust_key)
    );
  `);
  // Switched on at release (Owner's choice, 20 Nov 2026): from today, orders come from Boost Desk, not adsbox.biz.
  // Days before this keep adsbox.biz's numbers. adsbox.biz itself was removed on 26 Nov 2026.
  if (!(await db.getSetting('ordersOwn', null))) await db.setSetting('ordersOwn', { on: true, since: today(), at: new Date().toISOString(), by: 'release' });
}

const today = () => require('./sync').todayIn();
const dayOf = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
// The order day can start at another hour than midnight (owner, 1 Dec 2026: 22:00, like adsbox.biz's daily report "29 Nov
// 22:00 → 30 Nov 22:00" = 30 Nov). An order at or after that hour counts for the next day. Setting 'ordersDayStart' = hour.
const orderDay = (ms, h = 0) => dayOf(Number(ms) + (h > 0 && h < 24 ? (24 - h) * 3600e3 : 0));
let startCache = { h: 0, at: 0 };
async function startHour() { if (Date.now() - startCache.at > 300e3) startCache = { h: Number(await db.getSetting('ordersDayStart', 0)) || 0, at: Date.now() }; return startCache.h; }
const resetStartHour = () => { startCache.at = 0; };
async function mode() { return { ...((await db.getSetting('ordersOwn', null)) || {}), on: true }; } // always on: adsbox.biz was removed (26 Nov 2026)

// A random secret kept in the database, so hashes can't be turned back into phone numbers by trying every number.
let salt = null;
async function hashKey(kind, value) {
  if (!salt) {
    let s = await db.getSetting('ordersHashSalt', null);
    if (!s) { s = crypto.randomBytes(32).toString('hex'); await db.setSetting('ordersHashSalt', s); }
    salt = s;
  }
  return crypto.createHmac('sha256', salt).update(kind + ':' + value).digest('base64url').slice(0, 32);
}
async function verifyToken() {
  let t = await db.getSetting('metaHookToken', null);
  if (!t) { t = 'bdv_' + crypto.randomBytes(16).toString('base64url'); await db.setSetting('metaHookToken', t); }
  return t;
}

// ---------- counting ----------
const dirty = new Set(); let flushTimer = null;
// One message or comment. Returns true when it became a new order.
async function record({ pageId, senderId, text, src, at }) {
  pageId = String(pageId || ''); senderId = String(senderId || '');
  if (!pageId || (senderId && senderId === pageId)) return false; // the Page's own replies never count
  const phone = extractPhone(text || '');
  if (!phone && !senderId) return false; // no phone and no known person: nothing to count
  const link = (await q('SELECT page_id FROM page_links WHERE page_id=$1', [pageId])).rows[0]; if (!link) return false;
  const day = orderDay(at || Date.now(), await startHour()), m = await mode();
  if (!m.on || (m.since && day < m.since)) return false;
  const sender = senderId ? await hashKey('fb', pageId + ':' + senderId) : '';
  // Returning customer (owner's choice, 1 Dec 2026 — the same as adsbox.biz): someone who gave their phone on this Page on an
  // earlier day and writes again today is today's order too, without typing the phone again — but only when the message
  // shows they are buying (orderDetect.isBuying); a question, a photo or a sticker alone is not an order.
  let cust = phone ? await hashKey('phone', phone) : '';
  if (!cust && !require('./orderDetect').isBuying(text)) return false; // a returning customer only counts when buying
  if (!cust) { const k = (await q('SELECT cust_key FROM page_order_hits WHERE page_id=$1 AND sender_key=$2 AND day < $3 ORDER BY day DESC LIMIT 1', [pageId, sender, day])).rows[0]; if (!k) return false; cust = k.cust_key; }
  // Same Facebook person already ordered on this Page today (maybe with another phone) → still one order.
  if (sender && (await q('SELECT 1 FROM page_order_hits WHERE page_id=$1 AND day=$2 AND sender_key=$3 LIMIT 1', [pageId, day, sender])).rowCount) return false;
  const ins = await q(`INSERT INTO page_order_hits (page_id, day, cust_key, sender_key, src) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [pageId, day, cust, sender, src === 'comment' ? 'comment' : 'messenger']);
  if (!ins.rowCount) return false;
  await q('INSERT INTO page_customers (page_id, cust_key, first_day) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [pageId, cust, day]);
  await q('UPDATE page_links SET last_order_at=now() WHERE page_id=$1', [pageId]);
  dirty.add(pageId + '|' + day);
  if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = null; flush().catch((e) => console.error('[own orders] count:', e.message)); }, 3000);
  return true;
}
// Re-count the touched Page-days into page_orders (the table every screen reads).
async function flush() {
  const list = [...dirty]; dirty.clear();
  for (const k of list) { const [pageId, day] = k.split('|'); await rollup(pageId, day); }
  if (list.length) await db.setSetting('ordersLastImport', { at: new Date().toISOString(), rows: list.length, source: 'own' });
}
async function rollup(pageId, day) {
  const r = (await q(`SELECT count(*)::int AS orders,
      count(*) FILTER (WHERE c.first_day = h.day)::int AS new_c,
      count(*) FILTER (WHERE h.src = 'comment')::int AS oc,
      count(*) FILTER (WHERE h.src = 'messenger')::int AS om
    FROM page_order_hits h LEFT JOIN page_customers c ON c.page_id = h.page_id AND c.cust_key = h.cust_key
    WHERE h.page_id = $1 AND h.day = $2`, [pageId, day])).rows[0];
  const name = ((await q('SELECT page_name FROM page_links WHERE page_id=$1', [pageId])).rows[0] || {}).page_name || '';
  await q(`INSERT INTO page_orders (day, page_id, page_name, orders, new_c, old_c, total, source, o_comment, o_messenger, o_ad, customers, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,0,'own',$7,$8,0,$4,now())
           ON CONFLICT (day, page_id) DO UPDATE SET page_name=COALESCE(NULLIF($3,''), page_orders.page_name), orders=$4, new_c=$5, old_c=$6, total=0, source='own', o_comment=$7, o_messenger=$8, o_ad=0, customers=$4, updated_at=now()`,
    [day, pageId, name, r.orders, r.new_c, r.orders - r.new_c, r.oc, r.om]);
  const st = (await db.getSetting('ordersDayState', {})) || {}; if (st[day] !== 'fresh') { st[day] = 'fresh'; await db.setSetting('ordersDayState', st); }
}
// When counting starts on a Page today, today's old adsbox.biz number for it is replaced by Boost Desk's own count.
async function startPageDay(pageId) { const m = await mode(); if (m.on) await rollup(pageId, orderDay(Date.now(), await startHour())); }

// ---------- Facebook webhook (/hooks/meta) ----------
function signatureOk(raw, header) {
  if (!raw || !header || !String(header).startsWith('sha256=')) return false;
  const want = 'sha256=' + crypto.createHmac('sha256', cfg.fbAppSecret).update(raw).digest('hex');
  return want.length === String(header).length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(String(header)));
}
// Webhook counts per day (in memory, saved every few minutes): how many customer messages came as messaging / standby.
const hookStats = {}; let statTimer = null;
function stat(k) {
  const d = dayOf(Date.now()); (hookStats[d] = hookStats[d] || {})[k] = (hookStats[d][k] || 0) + 1;
  if (!statTimer) statTimer = setTimeout(async () => { statTimer = null; try { const all = (await db.getSetting('ordersHookStats', {})) || {};
    for (const [day, v] of Object.entries(hookStats)) { all[day] = { ...(all[day] || {}) }; for (const [x, c] of Object.entries(v)) all[day][x] = (all[day][x] || 0) + c; delete hookStats[day]; }
    for (const day of Object.keys(all).sort().slice(0, -14)) delete all[day]; await db.setSetting('ordersHookStats', all); } catch (_) {} }, 120e3);
}
// Admin check against another order list (e.g. adsbox.biz's report): which of these phones Boost Desk counted, on which
// Page and day. Phones are only hashed and compared, never stored or returned.
async function matchPhones(phones, from, to) {
  const out = [];
  for (const raw of phones.slice(0, 500)) {
    const ph = require('./orderDetect').normalizePhone(String(raw)); if (!ph) { out.push(null); continue; }
    const k = await hashKey('phone', ph);
    out.push((await q(`SELECT page_id, day::text AS day, src, first_at FROM page_order_hits WHERE cust_key=$1 AND day BETWEEN $2 AND $3 ORDER BY first_at`, [k, from, to])).rows
      .map((r) => ({ page: r.page_id, day: r.day, src: r.src, at: new Intl.DateTimeFormat('en-GB', { timeZone: cfg.tz, hour: '2-digit', minute: '2-digit' }).format(r.first_at) })));
  }
  return out;
}
// Admin check (times and source only, never customer data): every order counted on one Page on one day.
async function hits(pageId, day) {
  return (await q(`SELECT first_at, src FROM page_order_hits WHERE page_id=$1 AND day=$2 ORDER BY first_at`, [String(pageId), day])).rows
    .map((r) => ({ at: new Intl.DateTimeFormat('en-GB', { timeZone: cfg.tz, hour: '2-digit', minute: '2-digit' }).format(r.first_at), src: r.src }));
}
async function handleHook(body) {
  if (!body || body.object !== 'page') return 0;
  let n = 0;
  for (const e of body.entry || []) {
    const pageId = String(e.id || '');
    if (pageId) await q('UPDATE page_links SET last_event_at=now() WHERE page_id=$1', [pageId]).catch(() => {});
    for (const [kind, list] of [['messaging', e.messaging], ['standby', e.standby]]) for (const m of list || []) {
      if (!m.message || m.message.is_echo || !m.message.text) continue;
      stat(kind);
      if (await record({ pageId: (m.recipient && m.recipient.id) || pageId, senderId: m.sender && m.sender.id, text: m.message.text || '', src: 'messenger', at: m.timestamp })) { n++; stat(kind + 'Orders'); }
    }
    for (const c of e.changes || []) {
      const v = c.value || {};
      if (c.field !== 'feed' || v.item !== 'comment' || v.verb !== 'add') continue;
      stat('comments');
      if (await record({ pageId, senderId: v.from && v.from.id, text: v.message || '', src: 'comment', at: v.created_time ? Number(v.created_time) * 1000 : Date.now() })) { n++; stat('commentOrders'); }
    }
  }
  return n;
}

// ---------- Live comments (every minute) ----------
// The Live running now on a Page. /live_videos needs Meta's Live Video API approval, which this app does not have yet, so
// Facebook refuses it for most Pages (#10). Then the Page's video list is read instead: a Live is a video whose live_status
// is LIVE, and its comments can be read with the Page's own token (1 Dec 2026: Live comment orders were mostly missed).
const liveVia = new Map(), videosAt = new Map(), liveOn = new Set(), LATER = Symbol('later'); // page_id → 'live_videos' | 'videos'
async function currentLive(pageId, token) {
  if (liveVia.get(pageId) !== 'videos') {
    try { const b = await meta.get(`/${pageId}/live_videos`, { broadcast_status: ['LIVE'], fields: 'id', limit: 3 }, token); liveVia.set(pageId, 'live_videos'); return (b.data || [])[0] || null; }
    catch (e) { if (!isLiveReview(e.message)) throw e; liveVia.set(pageId, 'videos'); }
  }
  // not live: look every 3 minutes (350+ Pages); live: every minute
  if (!liveOn.has(pageId) && Date.now() - (videosAt.get(pageId) || 0) < 170e3) return LATER;
  videosAt.set(pageId, Date.now());
  let b; try { b = await meta.get(`/${pageId}/videos`, { fields: 'id,live_status', limit: 5 }, token); }
  catch (e) { liveNote(pageId, 'error', e.message); liveBlocked.set(pageId, Date.now() + 6 * 3600e3); return LATER; } // never marks the Page as broken
  const v0 = (b.data || []).find((x) => x.live_status === 'LIVE'); if (v0) liveOn.add(pageId); else liveOn.delete(pageId);
  const v = v0;
  if (v) liveNote(pageId, 'found', v.id);
  return v ? { id: v.id } : null;
}
// What the Live reading did lately (for admins, Orders health): found / comments read / errors, per Page.
const liveLog = {};
function liveNote(pageId, kind, info) { const o = liveLog[pageId] = liveLog[pageId] || {}; o[kind + 'N'] = (o[kind + 'N'] || 0) + 1; o[kind + 'At'] = new Date().toISOString(); o[kind + 'Info'] = String(info || '').slice(0, 160); o.via = liveVia.get(pageId) || ''; }
const liveStatus = () => liveLog;
// For each connected Page with a Live running now, read the comments since the last check.
// Until Meta approves the Live Video API for this app, Facebook refuses /live_videos for most Pages (#10). That is not a
// Page problem: comments on a Live still arrive through the feed webhook. So it is not shown as an error, and those
// Pages are skipped for 6 hours instead of being asked every minute.
const liveBlocked = new Map(); // page_id → until (ms)
const isLiveReview = (msg) => /live-video-api|reviewed and approved/i.test(String(msg || ''));
let polling = false;
async function pollLives() {
  if (polling) return 0; // the last minute's round is still going
  const m = await mode(); if (!m.on) return 0;
  polling = true; let n = 0;
  try {
  for (const p of (await q('SELECT * FROM page_links WHERE subscribed')).rows) {
    if ((liveBlocked.get(p.page_id) || 0) > Date.now()) continue;
    let token; try { token = decrypt(p.token_enc); } catch (_) { continue; }
    try {
      const live = await currentLive(p.page_id, token); if (live === LATER) continue;
      if (!live) { if (p.live_id) await q(`UPDATE page_links SET live_id='', live_since=0 WHERE page_id=$1`, [p.page_id]); continue; }
      const since = p.live_id === live.id ? Number(p.live_since) || 0 : 0;
      let newest = since, url = null, pages = 0;
      do {
        const body = url ? await meta.get(url, {}, token) : await meta.get(`/${live.id}/comments`, { fields: 'id,from{id},message,created_time', order: 'reverse_chronological', limit: 100, filter: 'stream' }, token);
        let older = false;
        for (const c of body.data || []) {
          const t = Date.parse(c.created_time) || 0;
          if (t <= since) { older = true; break; }
          newest = Math.max(newest, t);
          liveNote(p.page_id, 'comment', live.id); if (extractPhone(c.message || '')) liveNote(p.page_id, 'phone', ''); if (!c.from) liveNote(p.page_id, 'nofrom', '');
          if (await record({ pageId: p.page_id, senderId: c.from && c.from.id, text: c.message, src: 'comment', at: t })) { n++; liveNote(p.page_id, 'order', ''); }
        }
        url = !older && body.paging && body.paging.next ? (() => { const u = new URL(body.paging.next); u.searchParams.delete('access_token'); u.searchParams.delete('appsecret_proof'); return u.toString(); })() : null;
      } while (url && ++pages < 10);
      await q(`UPDATE page_links SET live_id=$2, live_since=$3, last_error='' WHERE page_id=$1`, [p.page_id, live.id, newest]);
    } catch (e) {
      liveNote(p.page_id, 'error', e.message);
      if (liveVia.get(p.page_id) === 'videos') { liveBlocked.set(p.page_id, Date.now() + 3600e3); continue; } // the fallback never marks the Page as broken
      if (isLiveReview(e.message)) { liveBlocked.set(p.page_id, Date.now() + 6 * 3600e3); if (p.last_error) await q(`UPDATE page_links SET last_error='' WHERE page_id=$1`, [p.page_id]); continue; }
      await q('UPDATE page_links SET last_error=$2 WHERE page_id=$1', [p.page_id, String(e.message).slice(0, 300)]);
    }
  }
  return n;
  } finally { polling = false; }
}

// ---------- connecting Pages ----------
function connectUrl(state) {
  const qs = [['client_id', cfg.fbAppId], ['redirect_uri', `${cfg.baseUrl}/auth/facebook/callback`], ['response_type', 'code'], ['scope', PAGE_SCOPES], ['state', state]]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `https://www.facebook.com/${cfg.graphVersion}/dialog/oauth?${qs}`;
}
async function post(path, params, token) {
  const body = new URLSearchParams({ ...params, access_token: token, appsecret_proof: crypto.createHmac('sha256', cfg.fbAppSecret).update(token).digest('hex') });
  const res = await fetch(GRAPH + path, { method: 'POST', body });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error((j.error && (j.error.error_user_msg || j.error.message)) || 'Facebook answered HTTP ' + res.status);
  return j;
}
async function del(path, token) {
  const res = await fetch(`${GRAPH}${path}?access_token=${encodeURIComponent(token)}&appsecret_proof=${crypto.createHmac('sha256', cfg.fbAppSecret).update(token).digest('hex')}`, { method: 'DELETE' });
  return res.ok;
}
// standby needs the field ticked for this app on Meta; if Facebook refuses it, the Page is still subscribed without it.
async function subscribe(pageId, token) {
  try { await post(`/${pageId}/subscribed_apps`, { subscribed_fields: FIELDS }, token); return 'standby'; }
  catch (e) { await post(`/${pageId}/subscribed_apps`, { subscribed_fields: FIELDS_OLD }, token); return 'old'; }
}
// Once: subscribe the Pages connected before standby was added to it too.
async function resubscribeAll() {
  if ((await db.getSetting('pageFieldsV', 0)) >= 2) return null;
  const out = { standby: 0, old: 0, failed: 0 };
  for (const p of (await q('SELECT page_id, token_enc FROM page_links WHERE subscribed')).rows) {
    try { out[await subscribe(p.page_id, decrypt(p.token_enc))]++; } catch (_) { out.failed++; }
  }
  await db.setSetting('pageFieldsV', 2); await db.setSetting('pageFieldsResult', { ...out, at: new Date().toISOString() });
  console.log('[own orders] resubscribed Pages:', JSON.stringify(out));
  return out;
}
// After the person allowed the Page permissions: every Page they manage is saved and subscribed.
async function connectFromUserToken(userToken, person) {
  const granted = ((await meta.get('/me/permissions', {}, userToken)).data || []).filter((p) => p.status === 'granted').map((p) => p.permission);
  const missing = ['pages_messaging', 'pages_read_engagement', 'pages_manage_metadata'].filter((p) => !granted.includes(p));
  const pages = await myPages(userToken);
  const out = { connected: [], failed: [], missing };
  for (const p of pages) {
    if (!p.access_token) continue;
    const r = await savePage(p, person);
    (r.subscribed ? out.connected : out.failed).push({ id: p.id, name: p.name, error: r.error });
  }
  return out;
}
async function myPages(userToken) {
  const pages = []; let after = '';
  for (let i = 0; i < 20; i++) {
    const b = await meta.get('/me/accounts', { fields: 'id,name,access_token', limit: 100, ...(after ? { after } : {}) }, userToken);
    pages.push(...(b.data || []));
    after = b.paging && b.paging.next && b.paging.cursors ? b.paging.cursors.after : ''; if (!after) break;
  }
  return pages;
}
async function savePage(p, person) {
  let subscribed = false, error = '';
  try { await subscribe(p.id, p.access_token); subscribed = true; } catch (e) { error = e.message; }
  await q(`INSERT INTO page_links (page_id, page_name, token_enc, connected_by, connected_name, connected_at, subscribed, last_error)
           VALUES ($1,$2,$3,$4,$5,now(),$6,$7)
           ON CONFLICT (page_id) DO UPDATE SET page_name=$2, token_enc=$3, connected_by=$4, connected_name=$5, connected_at=now(), subscribed=$6, last_error=$7`,
    [p.id, String(p.name || '').slice(0, 150), encrypt(p.access_token), person.id, String(person.name || '').slice(0, 100), subscribed, error.slice(0, 300)]);
  if (subscribed) await startPageDay(p.id).catch(() => {});
  return { subscribed, error };
}

// ---------- automatic connecting (20 Nov 2026) ----------
// The normal Facebook login now also asks for the Page permissions. With every saved login of the team (main logins and
// the extra Facebook accounts of each workspace), Boost Desk connects the client Pages it can: only Pages that are boosted
// for a client (seen in synced campaigns of the last 30 days) or written in a client's Settings — never personal Pages.
// Runs after each login and every 3 hours, so a new client's Page is picked up by itself.
async function clientPageIds() {
  const ids = new Map(); // id → name
  const since = require('./sync').addDays(today(), -30);
  for (const r of (await q(`SELECT rows FROM raw_rows WHERE day >= $1`, [since])).rows) for (const x of r.rows || []) if (x.pageId && /^\d{5,}$/.test(String(x.pageId))) ids.set(String(x.pageId), ids.get(String(x.pageId)) || x.page || '');
  for (const c of (await q(`SELECT pages FROM clients WHERE NOT archived`)).rows) for (const p of c.pages || []) if (/^\d{5,}$/.test(String(p))) ids.set(String(p), ids.get(String(p)) || '');
  return ids;
}
let autoRunning = false;
async function autoConnect({ only } = {}) {
  if (autoRunning) return null; autoRunning = true;
  try {
    const m = await mode(); if (!m.on) return null;
    const want = await clientPageIds();
    const have = new Map((await q('SELECT page_id, subscribed, last_error FROM page_links')).rows.map((r) => [r.page_id, r]));
    const logins = [];
    for (const u of await db.activeUsers()) {
      if (only && u.fb_id !== only) { /* still read its extra logins below */ } else { try { logins.push({ token: decrypt(u.token_enc), person: { id: u.fb_id, name: u.name } }); } catch (_) { /* old key */ } }
      const ex = await db.getUserSetting(u.fb_id, 'fbExtras', []);
      for (const e of Array.isArray(ex) ? ex : []) {
        if (only && e.id !== only && u.fb_id !== only) continue;
        if (e.expires && Date.parse(e.expires) < Date.now()) continue;
        try { logins.push({ token: decrypt(e.token_enc), person: { id: u.fb_id, name: `${u.name} (${e.name})` } }); } catch (_) { /* old key */ }
      }
    }
    const out = { at: new Date().toISOString(), logins: logins.length, withPages: 0, connected: [], failed: [] };
    for (const l of logins) {
      try {
        const granted = ((await meta.get('/me/permissions', {}, l.token)).data || []).filter((p) => p.status === 'granted').map((p) => p.permission);
        if (!granted.includes('pages_messaging') || !granted.includes('pages_manage_metadata')) continue;
        out.withPages++;
        for (const p of await myPages(l.token)) {
          if (!p.access_token || !want.has(String(p.id))) continue;
          const h = have.get(String(p.id)); if (h && h.subscribed && !h.last_error) continue;
          const r = await savePage(p, l.person); have.set(String(p.id), { subscribed: r.subscribed, last_error: r.error });
          (r.subscribed ? out.connected : out.failed).push({ id: p.id, name: p.name, by: l.person.name, error: r.error });
        }
      } catch (e) { /* this login can't be read now (expired / removed); the next one may */ }
    }
    if (!only) await db.setSetting('ordersAutoLast', { ...out, connected: out.connected.length, failed: out.failed.length });
    if (out.connected.length) console.log('[own orders] auto-connected Pages:', out.connected.map((p) => p.name).join(', '));
    return out;
  } finally { autoRunning = false; }
}
// Client Pages boosted in the last 7 days that no connected login can count yet (shown to admins on Orders → Pages).
async function notConnected() {
  const since = require('./sync').addDays(today(), -7), seen = new Map();
  for (const r of (await q(`SELECT rows FROM raw_rows WHERE day >= $1`, [since])).rows) for (const x of r.rows || []) if (x.pageId && /^\d{5,}$/.test(String(x.pageId)) && (Number(x.spend) || 0) > 0) seen.set(String(x.pageId), x.page || seen.get(String(x.pageId)) || '');
  const have = new Set((await q('SELECT page_id FROM page_links WHERE subscribed')).rows.map((r) => r.page_id));
  const names = (await db.getSetting('pageNames', {})) || {}; // Page names Boost Desk learned from Meta
  return [...seen].filter(([id]) => !have.has(id)).map(([id, name]) => ({ id, name: name || names[id] || 'Page ' + id })).sort((a, b) => a.name.localeCompare(b.name));
}
async function disconnect(pageId) {
  const p = (await q('SELECT token_enc FROM page_links WHERE page_id=$1', [pageId])).rows[0]; if (!p) return false;
  try { await del(`/${pageId}/subscribed_apps`, decrypt(p.token_enc)); } catch (_) { /* still forget it here */ }
  await q('DELETE FROM page_links WHERE page_id=$1', [pageId]);
  return true;
}
// Pages for the Orders page. Admins see all; others see the Pages they connected.
async function list(fbId, all) {
  const rows = (await q(`SELECT l.page_id, l.page_name, l.connected_name, l.connected_by, l.connected_at, l.subscribed, l.last_event_at, l.last_order_at, l.last_error, (l.live_id <> '') AS live,
      coalesce((SELECT count(*) FROM page_order_hits h WHERE h.page_id = l.page_id AND h.day = $1), 0)::int AS today
    FROM page_links l ${all ? '' : 'WHERE l.connected_by = $2'} ORDER BY l.page_name`, all ? [orderDay(Date.now(), await startHour())] : [orderDay(Date.now(), await startHour()), fbId])).rows;
  return { mode: await mode(), pages: rows, hookUrl: `${cfg.baseUrl}/hooks/meta`, verifyToken: all ? await verifyToken() : undefined,
    notConnected: all ? await notConnected() : undefined, auto: all ? await db.getSetting('ordersAutoLast', null) : undefined };
}

module.exports = { orderDay, resetStartHour, matchPhones, liveStatus, hits, resubscribeAll, autoConnect, init, mode, record, flush, handleHook, signatureOk, verifyToken, pollLives, connectUrl, connectFromUserToken, disconnect, list, PAGE_SCOPES };
