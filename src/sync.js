// Turns Meta campaign rows into per-client daily entries, and builds the text report.
const cfg = require('./config');
const db = require('./db');
const meta = require('./meta');
const { decrypt } = require('./crypto');

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const hasLive = (c) => c.type === 'live' || c.type === 'both';
const hasPost = (c) => c.type === 'post' || c.type === 'both';
const money = (n) => '$' + (Number(n) || 0).toFixed(2);
const round2 = (n) => Math.round(n * 100) / 100;

function todayIn(tz = cfg.tz, date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
function hhmm(ms, tz = cfg.tz) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
}
// "DC Shop | 29" → "DC Shop"
const campaignPrefix = (name) => { const m = String(name).match(/^(.*?)\s*\|/); return (m ? m[1] : String(name)).trim(); };

const isAutoPost = (name) => /^post:/i.test(String(name || '')) || !name;
// Is this campaign a boost post (vs a live) for this client?
//  • post-only / live-only clients: everything is that kind;
//  • otherwise the scheduled run time decides: lives are boosted for a few hours (2–3h), posts for a
//    day or more — so 12 hours or less = live, longer or no end date = boost post;
//  • rows synced before run times were saved: the ad check (live video?) or Meta's "Post: …" name.
const LIVE_MAX_MINUTES = Number(process.env.LIVE_MAX_HOURS || 24) * 60; // a boost scheduled for a day or less = live
const NON_VIDEO = /^(PHOTO|SHARE|STATUS|LINK|EVENT|OFFER|APPLICATION|DOMAIN|MUSIC|NOTE|INVALID|PRIVACY_CHECK_FAIL)$/;
function isPostFor(client, it) {
  if (it.kindOverride === 'post' || it.kindOverride === 'live') return it.kindOverride === 'post'; // set by hand
  if (client.type === 'post') return true;
  // The schedule decides, even for "Live" clients: a 2–3 hour boost is a live, a boost of days is a post.
  if (typeof it.runMinutes === 'number') return it.runMinutes > LIVE_MAX_MINUTES;
  if (it.runMinutes === null) return it.boost !== 'live'; // no end date: post, unless the boosted video was a Facebook live
  if (client.type === 'live') return false; // older rows without a schedule
  if (it.boost === 'post' || it.boost === 'live') return it.boost === 'post';
  if (it.creative && NON_VIDEO.test(it.creative)) return true;
  return isAutoPost(it.name);
}

// Match order: the Facebook Page the ad promotes (name, then ID) → campaign name ("DC Shop | 29")
// → linked ad account. Lives and boost posts both match by Page first.
function matchClient(item, clients) {
  const active = clients.filter((c) => !c.archived);
  // A client can own several Pages: its name, its alternate name and every Page listed on it all count.
  const names = (c) => [c.name, c.match, ...(c.pages || [])].filter(Boolean).map(norm);
  if (item.page) {
    const byPage = active.find((c) => names(c).includes(norm(item.page)));
    if (byPage) return byPage;
  }
  if (item.pageId) {
    const byId = active.find((c) => names(c).includes(norm(item.pageId)));
    if (byId) return byId;
  }
  if (!isAutoPost(item.name)) {
    const prefix = norm(campaignPrefix(item.name));
    const byName = active.find((c) => names(c).includes(prefix));
    if (byName) return byName;
  }
  return active.find((c) => c.account && (norm(c.account) === norm(item.account) || c.account === item.accountId)) || null;
}

/**
 * Group campaign rows by client. For live clients, campaigns that start within
 * `gapMs` of the first campaign in a group count as one live.
 * items: [{name, account, accountId, spend, start(ms|null)}]
 */
// Add a campaign's results to a live / post total; mixed result types just become "results".
function addRes(t, it) {
  if (it.results !== undefined) t.hasRes = true; // row came from a sync that fetched results
  if (!(it.results > 0)) return;
  t.results = (t.results || 0) + it.results;
  t.resultType = !t.resultType || t.resultType === it.resultType ? it.resultType : 'result';
}

// Store results on a live / post only when the rows carried them (older saved rows don't).
function withRes(o, t) {
  delete o.results; delete o.resultType;
  if (t.hasRes) { o.results = t.results || 0; o.resultType = t.resultType || ''; }
  return o;
}

function buildPlan(items, clients, gapMs = cfg.liveGapMinutes * 60000) {
  const groups = new Map();
  const unmatched = new Map();
  for (const it of items) {
    if (!(it.spend > 0)) continue;
    const c = matchClient(it, clients);
    if (!c) {
      const auto = isAutoPost(it.name);
      const label = auto
        ? (it.page ? `Post boosts for Page "${it.page}"` : it.pageId ? `Post boosts for Page ID ${it.pageId} (name hidden)` : 'Post boosts (Page unknown)') + (it.account ? ' · ' + it.account : '')
        : (it.page ? `Lives for Page "${it.page}"` : campaignPrefix(it.name)) + (it.account ? ' · ' + it.account : '');
      const u = unmatched.get(label) || { label, page: it.page || it.pageId || (auto ? '' : campaignPrefix(it.name)), pageId: it.pageId || '', kind: auto ? 'post' : 'live', spend: 0, count: 0 };
      u.spend = round2(u.spend + it.spend); u.count++;
      unmatched.set(label, u);
      continue;
    }
    if (!groups.has(c.id)) groups.set(c.id, { client: c, items: [] });
    groups.get(c.id).items.push(it);
  }
  const targets = [];
  for (const { client, items: g } of groups.values()) {
    // Post clients: everything is post spend. Live clients: everything is lives.
    // Post + live clients: auto-named "Post: …" boosts are posts, named campaigns are lives.
    const toPost = (it) => isPostFor(client, it);
    const postItems = g.filter(toPost), liveItems = g.filter((it) => !toPost(it));
    const slots = [];
    liveItems.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
    for (const it of liveItems) {
      const last = slots[slots.length - 1];
      if (last && it.start != null && last.start != null && it.start - last.start <= gapMs) {
        last.spend = round2(last.spend + it.spend); last.count++; addRes(last, it); if (it.campaignId) last.ids.push(String(it.campaignId));
      } else { const sl = { start: it.start, spend: round2(it.spend), count: 1, ids: it.campaignId ? [String(it.campaignId)] : [] }; addRes(sl, it); slots.push(sl); }
    }
    let post = null;
    if (postItems.length) { post = { spend: round2(postItems.reduce((s, x) => s + x.spend, 0)), count: postItems.length, ids: postItems.map((it) => it.campaignId).filter(Boolean).map(String) }; postItems.forEach((it) => addRes(post, it)); }
    targets.push({ clientId: client.id, slots, post });
  }
  return { targets, unmatched: [...unmatched.values()].sort((a, b) => b.spend - a.spend) };
}

// Spend + progress for one client's entry.
function entryStats(c, e = {}) {
  let spend = 0, total = 0, done = 0;
  const lives = [];
  if (hasPost(c)) { const p = e.post || {}; spend += Number(p.spend) || 0; total++; if (p.on) done++; }
  if (hasLive(c)) {
    const n = e.liveCount ?? 1;
    for (let i = 1; i <= n; i++) {
      const l = (e.lives || {})['l' + i] || {};
      spend += Number(l.spend) || 0; total++; if (l.on) done++;
      lives.push(l);
    }
  }
  return { spend: round2(spend), total, done, lives };
}

async function tokenFor(user) {
  if (!user) throw new meta.MetaError('Nobody is logged in with Facebook yet. Log in once so the app can read Ads Manager.', { needsLogin: true });
  try { return decrypt(user.token_enc); }
  catch (_) { throw new meta.MetaError('Facebook login was saved with the old ENCRYPTION_KEY. Log out and log in with Facebook again (or set ENCRYPTION_KEY_OLD to the old key in Railway).', { needsLogin: true }); }
}

// Extra Facebook logins a person connected to their OWN workspace (Settings → Facebook accounts), so the ad accounts of
// their 2nd / 3rd Facebook account sync into the same clients: [{ id, name, token_enc, expires, addedAt, error }].
const extraLogins = async (owner) => { const v = await db.getUserSetting(owner, 'fbExtras', []); return Array.isArray(v) ? v : []; };
// Which login reads which ad account: accounts found through an extra login carry info.via = that Facebook ID.
async function tokenPicker(user) {
  const main = await tokenFor(user), ex = await extraLogins(user.fb_id);
  if (!ex.length) return () => main;
  const toks = {}; for (const e of ex) { try { toks[e.id] = decrypt(e.token_enc); } catch (_) { /* saved with an old key */ } }
  const via = Object.fromEntries((await db.listAccounts(user.fb_id)).map((a) => [a.id, (a.info || {}).via || '']));
  return (act) => toks[via[act]] || main;
}

async function refreshAccounts(user) {
  const token = await tokenFor(user);
  const owner = user.fb_id;
  const list = await meta.adAccounts(token);
  const keep = new Set(list.map((a) => a.id)), extras = await extraLogins(owner);
  if (extras.length) {
    const saved = await db.listAccounts(owner); let dirty = false;
    for (const e of extras) {
      const held = () => saved.filter((a) => (a.info || {}).via === e.id).forEach((a) => keep.add(a.id)); // a login that fails keeps its accounts
      const expired = e.expires && new Date(e.expires) < new Date();
      let more = null, err = expired ? 'This Facebook login has expired — connect it again.' : '';
      if (!expired) { try { more = await meta.adAccounts(decrypt(e.token_enc)); } catch (x) { err = x.message || 'Could not read this Facebook account.'; } }
      if (!more) { held(); if (e.error !== err) { e.error = err; dirty = true; } continue; }
      if (e.error) { delete e.error; dirty = true; }
      for (const a of more) { if (keep.has(a.id)) continue; keep.add(a.id); list.push({ ...a, via: e.id, viaName: e.name }); }
    }
    if (dirty) await db.setUserSetting(owner, 'fbExtras', extras);
  }
  await db.saveAccounts(owner, list);
  const gone = list.length ? await db.pruneAccounts(owner, [...keep]) : []; // removed from the Facebook account → gone from Boost Desk
  if (gone.length) { console.log(`[accounts] ${user.name}: ${gone.length} ad account(s) no longer on Facebook removed: ${gone.join(', ')}`); exclusive(owner, () => rematch(user)).catch(() => {}); }
  return list;
}

function addDays(day, n) {
  const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Meta sometimes fails big requests with #1/#2 "unexpected error": ask again for each half of the period.
async function spendRangeSplit(token, act, since, until, name, depth = 0, opts = {}) {
  try { return await meta.campaignSpendRange(token, act, since, until, name, opts); }
  catch (e) {
    if (!(e.code === 1 || e.code === 2) || since >= until || depth > 4) throw e;
    const days = Math.round((Date.parse(until) - Date.parse(since)) / 864e5), mid = addDays(since, Math.floor(days / 2));
    const a = await spendRangeSplit(token, act, since, mid, name, depth + 1, opts);
    const b = await spendRangeSplit(token, act, addDays(mid, 1), until, name, depth + 1, opts);
    return a.concat(b);
  }
}

// Pull campaign spend for every enabled ad account over [since, until].
// Put each account's results back in account order. An account that was never started — Meta said "slow down" and no new
// account was begun — is listed as an error too (30 Nov 2026): the save keeps the rows saved before for every account
// in the errors, so without this its clients' spend was wiped for the day (Team Ni saw no data on 29–30 Nov).
function collect(ids, names, started, itemsBy, errBy, checkBy, items, errors, checks) {
  for (let i = 0; i < ids.length; i++) {
    if (!started[i]) errBy[i].push({ account: names[ids[i]] || ids[i], message: 'Not read this time — Meta asked Boost Desk to slow down. The numbers saved before are kept; the next sync reads it.', skipped: true });
    items.push(...itemsBy[i]); errors.push(...errBy[i]); checks.push(...checkBy[i]);
  }
}
async function fetchRange(since, until, user, onProgress = () => {}) {
  const token = await tokenFor(user);
  const owner = user.fb_id;
  meta.rememberPageNames(await db.getSetting('pageNames', {}));
  // Always load this admin's current ad accounts first, so a sync only ever reads what they can access.
  const manual = !/^Auto (sync|report)$/.test(String(user.name || ''));
  // An auto sync skips this (7 Dec 2026): the new-campaign check reloads the ad account list every 5 minutes anyway.
  if (manual) {
    onProgress({ phase: 'accounts', done: 0, total: 0, account: 'loading your ad accounts…' });
    try { await refreshAccounts(user); } catch (e) { if (e.needsLogin) throw e; console.error('[sync] could not refresh ad accounts:', e.message); }
  }
  const ids = await db.enabledAccountIds(owner);
  const names = Object.fromEntries((await db.listAccounts(owner)).map((a) => [a.id, a.name]));
  const pick = await tokenPicker(user); // an ad account found through an extra Facebook login is read with that login
  const items = [];
  const errors = [];
  const checks = [], why = {}, diagN = { totalErr: 0, withTotal: 0, firstErr: '' };
  // Ad accounts Meta refused for permission (#200 "Cannot call API … on behalf of user"): tried again only
  // every 6 hours, so one lost account doesn't fill the logs every 5 minutes. A manual Sync always tries.
  const noAccess = (await db.getUserSetting(owner, 'acctNoAccess', {})) || {};
  let noAccessChanged = false;
  // Ad accounts are read a few at a time (28 Nov 2026): one by one, a sync of many accounts took 1–3.5 minutes. Meta's
  // limits are per ad account, so SYNC_PARALLEL (default 6) accounts at once is safe. Results keep the account order.
  // A Meta "slow down" stops new accounts from starting (as the old loop stopped); an expired login stops the sync.
  const PAR = Math.max(1, Math.min(8, Number(process.env.SYNC_PARALLEL) || 6));
  const itemsBy = ids.map(() => []), errBy = ids.map(() => []), checkBy = ids.map(() => []);
  let next = 0, doneN = 0, stop = false, fatal = null; const started = ids.map(() => false);
  const readAccount = async (i, id) => {
    const na = noAccess[id];
    if (na && !manual && Date.now() - Date.parse(na.at) < 6 * 3600e3) { errBy[i].push({ account: names[id] || id, message: na.message, noAccess: true }); return; }
    try {
      // Completeness check: the account's own total vs what we collect campaign by campaign.
      // The total is read FIRST: a live that is running keeps spending during the sync, so reading it
      // afterwards made the account look a dollar or two short when nothing was missing.
      let total = null;
      try { total = round2(await meta.accountSpendRange(pick(id), id, since, until)); } catch (e) { if (e.needsLogin || e.rateLimited) throw e; diagN.totalErr++; diagN.firstErr = diagN.firstErr || `${names[id] || id}: ${(e.code ? '#' + e.code + ' ' : '') + String(e.message || '').slice(0, 140)}`; }
      if (total > 0) diagN.withTotal++;
      // Nothing spent in the period (most accounts on a quiet day): no need to ask campaign by campaign (7 Dec 2026).
      let rows = total === 0 ? [] : await spendRangeSplit(pick(id), id, since, until, names[id]);
      // The account's total says campaigns are missing: ask again for every campaign status and merge.
      if (total != null && total - rows.reduce((t, r) => t + r.spend, 0) > Math.max(1, rows.length * 0.005)) {
        try {
          const more = await spendRangeSplit(pick(id), id, since, until, names[id], 0, { loose: true });
          if (more.reduce((t, r) => t + r.spend, 0) > rows.reduce((t, r) => t + r.spend, 0)) { console.log(`[sync] ${names[id] || id}: found more spend with all campaign statuses`); rows = more; }
          // Still short: Meta sometimes returns a cut-down answer for a long daily breakdown — ask week by week.
          if (total - rows.reduce((t, r) => t + r.spend, 0) > Math.max(1, total * 0.02) && since < until) {
            const weekly = [];
            for (let d = since; d <= until; d = addDays(d, 7)) { const e = addDays(d, 6) < until ? addDays(d, 6) : until; weekly.push(...await spendRangeSplit(pick(id), id, d, e, names[id], 0, { loose: true })); }
            if (weekly.reduce((t, r) => t + r.spend, 0) > rows.reduce((t, r) => t + r.spend, 0)) { console.log(`[sync] ${names[id] || id}: found more spend week by week`); rows = weekly; }
          }
          if (more.diag) why[id] = Object.entries(more.diag).map(([k, v]) => `${k} ${v}`).join(', ');
        } catch (e) { if (e.needsLogin || e.rateLimited) throw e; }
      }
      itemsBy[i] = rows;
      if (noAccess[id]) { delete noAccess[id]; noAccessChanged = true; }
      if (total != null) {
        const found = round2(rows.reduce((t, r) => t + r.spend, 0));
        if (why[id] && total - found > 1) console.log(`[sync] ${names[id] || id}: still missing ${round2(total - found)} — rows from Meta: ${why[id]}`);
        // Meta rounds each campaign-day to the cent, so many rows can differ from the total by a few cents.
        const tol = round2(Math.max(0.5, rows.length * 0.005));
        if (total > 0 || found > 0) checkBy[i].push({ account: names[id] || id, meta: total, found, missing: round2(total - found), tol, ...(why[id] && total - found > tol ? { why: why[id] } : {}) });
      }
    } catch (e) {
      if (e.needsLogin) { fatal = fatal || e; stop = true; return; }
      const perm = e.code === 200 || e.code === 10 || /cannot call api|permission|not authorized|does not exist/i.test(e.message || '');
      if (perm) {
        const first = !noAccess[id];
        noAccess[id] = { at: new Date().toISOString(), name: names[id] || id, message: (e.code ? `(#${e.code}) ` : '') + e.message }; noAccessChanged = true;
        if (first) console.error(`[sync] ${names[id] || id}: no permission —`, e.message); else console.log(`[sync] ${names[id] || id}: still no permission`);
      } else console.error(`[sync] ${names[id] || id} failed:`, e.code, e.message);
      errBy[i].push({ account: names[id] || id, message: (e.code ? `(#${e.code}) ` : '') + e.message, noAccess: perm });
      if (e.rateLimited) stop = true; // Meta says slow down: no new account is started
    }
  };
  const worker = async () => {
    while (!stop && next < ids.length) {
      const i = next++, id = ids[i]; started[i] = true;
      onProgress({ phase: 'accounts', done: doneN, total: ids.length, account: names[id] || id });
      try { await readAccount(i, id); } catch (e) { fatal = fatal || e; stop = true; }
      doneN++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(PAR, ids.length) }, worker));
  if (fatal) throw fatal;
  collect(ids, names, started, itemsBy, errBy, checkBy, items, errors, checks);
  if (noAccessChanged) await db.setUserSetting(owner, 'acctNoAccess', noAccess).catch(() => {});
  // A workspace with ticked ad accounts that reads nothing at all: say why in the log (it looked like "0 campaigns" with no error).
  if (!items.length && ids.length) { try { const ex = await extraLogins(owner), via = {}; for (const a of await db.listAccounts(owner)) if (a.enabled) { const k = (a.info || {}).via || 'main'; via[k] = (via[k] || 0) + 1; }
    console.log(`[sync] ${(await db.getUser(owner) || {}).name || owner}: nothing read from ${ids.length} ticked ad accounts ${since}..${until} — errors ${errors.length} (skipped as no-access ${errors.filter((e) => e.noAccess).length}), account totals failed ${diagN.totalErr}, accounts with spend ${diagN.withTotal}${diagN.firstErr ? ', first: ' + diagN.firstErr : ''}; read through: ${Object.entries(via).map(([k, n]) => `${k === 'main' ? 'own login' : (ex.find((e) => e.id === k) || {}).name || 'unknown login ' + k} ${n}`).join(', ')}; extra logins: ${ex.map((e) => `${e.name}${e.error ? ' (' + e.error + ')' : e.expires && new Date(e.expires) < new Date() ? ' (expired)' : ''}`).join(', ') || 'none'}`); } catch (_) {} }
  try { await db.setSetting('pageNames', meta.knownPageNames()); } catch (_) {}
  return { items, errors, checks };
}

// JSON with object keys sorted, so two values compare equal whatever key order Postgres (jsonb) returned them in.
const stableJson = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((n) => [n, x[n]])) : x));
// Write one day's campaign rows into the client entries.
async function applyDay(day, items, errors, user, clients, { rematch = false } = {}) {
  const on = new Set(await db.enabledAccountIds(user.fb_id)); items = items.filter((r) => !r.accountId || on.has(r.accountId)); // unticked accounts never count
  await db.stampKinds(user.fb_id, items);
  if (!rematch) await db.notePages(user.fb_id, items.map((it) => it.page), day);
  const plan = buildPlan(items, clients);
  const syncedAt = new Date().toISOString();
  const touched = new Set();
  // The day's entries are read once (not once per client). A recount (rematch) writes only the entries whose numbers
  // changed, so re-running every saved day after a client edit no longer rewrites thousands of unchanged rows (28 Nov 2026).
  const { entries, meta } = await db.getDay(user.fb_id, day);
  if (errors == null) errors = (meta && meta.unmatched && meta.unmatched.errors) || [];
  const same = (e) => stableJson({ ...e, syncedAt: null });
  for (const t of plan.targets) {
    touched.add(t.clientId);
    const c = clients.find((x) => x.id === t.clientId);
    const e = entries[t.clientId] || (entries[t.clientId] = {}), before = rematch && e.syncedAt ? same(e) : null;
    // A "Live" client that also boosted a post (a boost of a day or more): it does both now.
    if (t.post && c && c.type === 'live') { await db.updateClient(user.fb_id, c.id, { type: 'both' }); c.type = 'both'; for (const x of clients) if (x.id === c.id) x.type = 'both'; }
    // …and a "Boost post" client with a campaign set to Live by hand: it does both too.
    if (t.slots.length && c && c.type === 'post') { await db.updateClient(user.fb_id, c.id, { type: 'both' }); c.type = 'both'; for (const x of clients) if (x.id === c.id) x.type = 'both'; }
    if (t.slots.length) {
      const lives = {};
      t.slots.forEach((sl, i) => {
        const prev = (e.lives || {})['l' + (i + 1)] || {};
        lives['l' + (i + 1)] = withRes({ ...prev, spend: sl.spend, on: true, campaigns: sl.count, ids: sl.ids, time: sl.start != null ? hhmm(sl.start) : prev.time || '' }, sl);
      });
      // Clear spend on slots Meta no longer reports.
      for (const k of Object.keys(e.lives || {})) if (!lives[k]) lives[k] = { ...e.lives[k], spend: 0, campaigns: 0 };
      e.lives = lives;
      e.liveCount = Math.max(e.liveCount ?? 0, t.slots.length);
    } else if (e.lives) { // no lives any more (e.g. moved to Post): clear their spend
      for (const k of Object.keys(e.lives)) e.lives[k] = { ...e.lives[k], spend: 0, campaigns: 0, ids: [] };
    }
    if (t.post) e.post = withRes({ ...(e.post || {}), spend: t.post.spend, on: true, campaigns: t.post.count, ids: t.post.ids }, t.post);
    else if (e.post && Number(e.post.spend) > 0) e.post = { ...e.post, spend: 0, campaigns: 0, ids: [] }; // posts moved to Live
    if (before !== null && before === same(e)) continue; // recount found the same numbers: keep the row as it is
    e.syncedAt = syncedAt;
    await db.putEntry(user.fb_id, day, t.clientId, e);
  }
  // Clients that had synced spend this day but no longer match (a Page was moved to another client,
  // a client was changed…): clear their synced spend so nothing is counted twice.
  for (const [cid, e] of Object.entries(entries)) {
    if (touched.has(Number(cid)) || !e.syncedAt) continue;
    for (const l of Object.values(e.lives || {})) { l.spend = 0; l.campaigns = 0; l.on = false; }
    if (e.post) { e.post.spend = 0; e.post.campaigns = 0; e.post.on = false; }
    delete e.syncedAt;
    await db.putEntry(user.fb_id, day, Number(cid), e);
  }
  if (rematch) { const um = { unmatched: plan.unmatched, errors }; if (!meta || stableJson(meta.unmatched) !== stableJson(um)) await db.setDayUnmatched(user.fb_id, day, um); }
  else await db.putDayMeta(user.fb_id, day, user.name || user.fb_id, { unmatched: plan.unmatched, errors });
  return { day, matched: plan.targets.length, unmatched: plan.unmatched, errors, campaigns: items.length };
}

// Learn which client owns each Page ID: a named campaign ("DC Shop | 29") matched by name tells us
// its Page belongs to that client, so auto-named "Post: …" boosts from the same Page match too —
// even when Meta hides the Page's name. Learned links are saved and reused on later syncs.
async function clientsWithLearnedPages(owner, items, { save = true } = {}) {
  const clients = await db.listClients(owner);
  const learned = await db.getUserSetting(owner, 'pageOwners', {}); // { pageId: clientId }
  for (const it of items) {
    if (!it.pageId || isAutoPost(it.name)) continue;
    if (it.page && clients.some((x) => !x.archived && [x.name, x.match, ...(x.pages || [])].filter(Boolean).map(norm).includes(norm(it.page)))) continue;
    const prefix = norm(campaignPrefix(it.name));
    const c = clients.find((x) => !x.archived && [x.name, x.match, ...(x.pages || [])].filter(Boolean).map(norm).includes(prefix));
    if (c) learned[it.pageId] = c.id;
  }
  // A Page the user linked by hand (name or ID on the client) always wins over a learned link.
  for (const c of clients) for (const p of c.pages || []) if (/^\d+$/.test(p)) learned[p] = c.id;
  if (save) await db.setUserSetting(owner, 'pageOwners', learned);
  const extra = {};
  for (const [pid, cid] of Object.entries(learned)) (extra[cid] = extra[cid] || []).push(pid);
  return clients.map((c) => (extra[c.id] ? { ...c, pages: [...new Set([...(c.pages || []), ...extra[c.id]])] } : c));
}

async function syncDay(day, user) {
  const { items, errors } = await fetchRange(day, day, user);
  const failed = new Set(errors.map((e) => e.account));
  let rows = items;
  if (failed.size) { const prev = (await db.getRaw(user.fb_id, day)) || []; rows = rows.concat(prev.filter((r) => failed.has(r.account))); }
  await db.putRaw(user.fb_id, day, rows);
  return applyDay(day, rows, errors, user, await clientsWithLearnedPages(user.fb_id, rows));
}
async function untickedToday(user, day) {
  const owner = user.fb_id, enabled = new Set(await db.enabledAccountIds(owner));
  const list = (await db.listAccounts(owner)).filter((a) => !enabled.has(a.id)).map((row) => ({ ...(row.info || {}), id: row.id, name: row.name }));
  if (!list.length) return;
  const pick = await tokenPicker(user);
  for (const a of list) {
    try { a.todaySpend = await meta.accountSpend(pick(a.id), a.id, day); a.todayAt = new Date().toISOString(); delete a.todayError; }
    catch (e) { a.todayError = e.message; if (e.rateLimited) break; }
  }
  await db.saveAccounts(owner, list);
}

// Before a report for today: pull this client's campaigns' spend for today straight from Meta and update the saved
// numbers (entry lines + raw rows), so the text matches the ads picture (which is always live) and the Dashboard.
// One insights call per ad account; errors leave the saved numbers as they were. Returns true when something changed.
async function freshenToday(user, clientId, day) {
  const owner = user.fb_id, e = await db.getEntry(owner, day, clientId);
  const ids = new Set();
  for (const l of Object.values(e.lives || {})) for (const id of l.ids || []) ids.add(String(id));
  for (const id of (e.post || {}).ids || []) ids.add(String(id));
  if (!ids.size) return false;
  const rawDays = await db.listRaw(owner, day, day), rows = (rawDays[0] || {}).rows || [];
  const accounts = {}; for (const r of rows) if (r.campaignId && r.accountId && ids.has(String(r.campaignId))) (accounts[r.accountId] = accounts[r.accountId] || new Set()).add(String(r.campaignId));
  if (!Object.keys(accounts).length) return false;
  const pick = await tokenPicker(user), fresh = {};
  for (const act of Object.keys(accounts)) {
    try { const by = await meta.adSpendByCampaign(pick(act), act, [...accounts[act]], day, day); for (const [id, v] of Object.entries(by)) fresh[id] = v; }
    catch (err) { if (err.needsLogin || err.rateLimited) throw err; }
  }
  if (!Object.keys(fresh).length) return false;
  let changed = false;
  const sum = (list, old) => { let t = 0, any = false; for (const id of list || []) { const r = rows.find((x) => String(x.campaignId) === String(id)); const v = fresh[String(id)] != null ? fresh[String(id)] : r ? Number(r.spend) || 0 : null; if (v == null) return old; t += v; any = true; } return any ? round2(t) : old; };
  for (const l of Object.values(e.lives || {})) { const v = sum(l.ids, l.spend); if (v !== l.spend) { l.spend = v; changed = true; } }
  if (e.post && e.post.ids) { const v = sum(e.post.ids, e.post.spend); if (v !== e.post.spend) { e.post.spend = v; changed = true; } }
  for (const id of Object.keys(fresh)) fresh[id] = round2(fresh[id]);
  for (const r of rows) if (r.campaignId && fresh[String(r.campaignId)] != null && fresh[String(r.campaignId)] !== Number(r.spend)) { r.spend = fresh[String(r.campaignId)]; changed = true; }
  if (changed) { await db.putEntry(owner, day, clientId, e); await db.putRaw(owner, day, rows); }
  return changed;
}

// One sync at a time per admin — the Sync button and background syncs share this.
// owner → { at } of the sync running now. One older than 20 minutes is treated as stuck (7 Dec 2026: auto sync stopped
// for 1.5 hours) — the next sync may start, and the stuck one can no longer clear the new one's mark.
const busy = new Map(), STUCK_MS = 20 * 60e3;
const isBusy = (owner) => { const b = busy.get(owner); return !!b && Date.now() - b.at < STUCK_MS; };
async function exclusive(owner, fn) {
  if (isBusy(owner)) return null;
  if (busy.has(owner)) console.error('[sync] a sync stuck for over 20 minutes — starting a new one');
  const mark = { at: Date.now() };
  busy.set(owner, mark);
  try { return await fn(); } finally { if (busy.get(owner) === mark) busy.delete(owner); }
}

// Re-match every saved day after clients change — uses the saved campaign rows, no Meta call.
async function rematch(user) {
  const t0 = Date.now();
  const days = await db.listRaw(user.fb_id, undefined, undefined, { all: true }); // applyDay drops the unticked accounts itself
  const all = days.flatMap((d) => d.rows);
  const clients = await clientsWithLearnedPages(user.fb_id, all);
  for (const d of days) await applyDay(d.day, d.rows, null, user, clients, { rematch: true }); // null: keep the day's saved errors
  return { days: days.length, ms: Date.now() - t0 };
}

// Backfill several days with one API call per account (Meta allows up to ~37 months back).
async function syncRange(since, until, user, onProgress = () => {}) {
  const { items, errors, checks } = await fetchRange(since, until, user, onProgress);
  await db.setUserSetting(user.fb_id, 'lastSyncCheck', { from: since, to: until, at: new Date().toISOString(), checks });
  const clients = await clientsWithLearnedPages(user.fb_id, items);
  const byDay = {};
  for (const it of items) (byDay[it.day] = byDay[it.day] || []).push(it);
  const results = [];
  const allDays = [];
  for (let d = since; d <= until; d = addDays(d, 1)) allDays.push(d);
  const failed = new Set(errors.map((e) => e.account));
  for (const [i, d] of allDays.entries()) {
    onProgress({ phase: 'saving', done: i, total: allDays.length, account: '' });
    let rows = byDay[d] || [];
    if (failed.size) { const prev = (await db.getRaw(user.fb_id, d)) || []; rows = rows.concat(prev.filter((r) => failed.has(r.account))); }
    await db.putRaw(user.fb_id, d, rows);
    results.push(await applyDay(d, rows, errors, user, clients));
  }
  return {
    days: results.length,
    campaigns: items.length,
    matched: results.reduce((s, r) => s + r.matched, 0),
    daysWithSpend: results.filter((r) => r.campaigns).length,
    errors,
    checks,
  };
}

// Per-client totals over [from, to] for the dashboard.
// Pages ask for the same dashboard several times at once (status, to-do, handoff, orders): those calls share one run.
const dashboard = (owner, from, to) => require('./shared').shared(`dashboard|${owner}|${from}|${to}`, () => dashboardNow(owner, from, to));
async function dashboardNow(owner, from, to) {
  const clients = await db.listClients(owner);
  const rows = await db.monthEntries(owner, from, to); // [{day, client_id, data}]
  const per = new Map(clients.map((c) => [c.id, {
    id: c.id, name: c.name, type: c.type, pages: [...new Set([c.name, c.match, ...(c.pages || [])].filter(Boolean))],
    budget: c.budget, archived: c.archived, telegram: c.telegram || '', days: 0, lives: 0, liveSpend: 0, postSpend: 0, spend: 0, overDays: 0, daily: {}, results: 0, resultType: '', resSpend: 0,
    accounts: [], // the ad accounts that ran this client's ads in the range: [{ id, name, spend }]
  }]));
  const byDay = {}, campClient = new Map(); // campaign id → client id, from the saved entries
  for (const r of rows) {
    const c = clients.find((x) => x.id === r.client_id);
    const p = per.get(r.client_id);
    if (!c || !p) continue;
    const e = r.data || {};
    for (const l of Object.values(e.lives || {})) for (const id of (l && l.ids) || []) campClient.set(String(id), r.client_id);
    for (const id of ((e.post || {}).ids) || []) campClient.set(String(id), r.client_id);
    const post = hasPost(c) ? Number((e.post || {}).spend) || 0 : 0;
    let live = 0, lives = 0;
    // Cost per result counts boost posts only. resSpend = post spend from days synced with results,
    // so cost per result isn't inflated by older days.
    if (hasLive(c)) for (const l of Object.values(e.lives || {})) { const v = Number(l && l.spend) || 0; live += v; if (v > 0) lives++; }
    if (post) { addRes(p, e.post || {}); if ('results' in (e.post || {})) p.resSpend = round2(p.resSpend + post); }
    const total = round2(post + live);
    if (!total) continue;
    p.days++; p.lives += lives; p.liveSpend = round2(p.liveSpend + live); p.postSpend = round2(p.postSpend + post);
    p.spend = round2(p.spend + total); p.daily[r.day] = total;
    if (c.budget && total > c.budget + 0.009) p.overDays++;
    byDay[r.day] = round2((byDay[r.day] || 0) + total);
  }
  // Which ad account each client's campaigns ran on (from the saved campaign rows of the range).
  if (campClient.size) {
    try {
      const acc = new Map(); // client id → { accountId → { id, name, spend } }
      for (const d of await db.listRaw(owner, from, to)) for (const r of d.rows || []) {
        const cid = campClient.get(String(r.campaignId)); if (cid == null || !r.accountId) continue;
        const m = acc.get(cid) || acc.set(cid, new Map()).get(cid); const a = m.get(r.accountId) || m.set(r.accountId, { id: r.accountId, name: r.account || r.accountId, spend: 0 }).get(r.accountId);
        a.spend = round2(a.spend + (Number(r.spend) || 0)); if (r.account) a.name = r.account;
      }
      for (const [cid, m] of acc) { const p = per.get(cid); if (p) p.accounts = [...m.values()].sort((a, b) => b.spend - a.spend); }
    } catch (e) { console.log('[dashboard] accounts per client skipped:', e.message); }
  }
  const list = [...per.values()].map((p) => ({ ...p, planned: round2(p.days * p.budget), diff: round2(p.spend - p.days * p.budget) }));
  list.sort((a, b) => b.spend - a.spend || a.name.localeCompare(b.name));
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push({ day: d, spend: byDay[d] || 0 });
  const totals = list.reduce((t, p) => ({ spend: round2(t.spend + p.spend), planned: round2(t.planned + p.planned), live: round2(t.live + p.liveSpend), post: round2(t.post + p.postSpend), lives: t.lives + p.lives, active: t.active + (p.spend > 0 ? 1 : 0) }), { spend: 0, planned: 0, live: 0, post: 0, lives: 0, active: 0 });
  return { from, to, clients: list, days, totals };
}

const niceDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const isWholeMonth = (from, to) => from.slice(8) === '01' && from.slice(0, 7) === to.slice(0, 7) && addDays(to, 1).slice(8) === '01';
const fmt = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Report for one client: a single day (every live + posts) or a range (total + day by day).
// Client reports show the total plus tax (TAX_RATE %, default 10). Rounded to the cent in whole cents.
const TAX_RATE = Number.isFinite(Number(process.env.TAX_RATE)) && process.env.TAX_RATE !== '' ? Number(process.env.TAX_RATE) : 10;
function totalWithTax(total) {
  if (!(total > 0) || !TAX_RATE) return `💰 Total: ${fmt(total)}`;
  const cents = Math.round(total * 100);
  const withTax = Math.round(cents * (100 + TAX_RATE) / 100) / 100;
  return `💰 Total: ${fmt(cents / 100)} +Tax ${TAX_RATE}% = ${fmt(withTax)}`;
}

const isWholeYear = (from, to) => from.slice(5) === '01-01' && to.slice(5) === '12-31' && from.slice(0, 4) === to.slice(0, 4);
const periodName = (from, to) => (isWholeYear(from, to) ? from.slice(0, 4) : isWholeMonth(from, to) ? monthName(from) : shortDay(from) + ' – ' + shortDay(to));
const byMonthLabel = (ym) => new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

// kind: '' = lives and posts, 'live' = lives only, 'post' = boost posts only (the Dashboard's Live / Post filter).
// parts (one-day reports): only these lines, e.g. ['l1', 'l3', 'post'] — the ones ticked on the Dashboard.
// ---- one Page of a client (for clients whose Pages report to different Telegram topics) ----
// scope: { page } = only that Page; { exclude: [pages] } = everything except those Pages.
function onPage(r, page, names) {
  const n = norm(page);
  return (r.page && norm(r.page) === n) || (r.pageId && (r.pageId === page || (names[r.pageId] && norm(names[r.pageId]) === n)));
}
async function scopeRows(owner, c, from, to, scope, onlyIds = null, notIds = null) {
  const all = (await db.listRaw(owner, from, to)).flatMap((d) => (d.rows || []).map((r) => ({ ...r, day: r.day || d.day })));
  const clients = await clientsWithLearnedPages(owner, all, { save: false });
  const names = { ...(await db.getSetting('pageNames', {})) };
  for (const r of all) if (r.page && r.pageId && !names[r.pageId]) names[r.pageId] = r.page;
  const me = clients.find((x) => x.id === c.id) || c;
  return all.filter((r) => {
    if (!(Number(r.spend) > 0)) return false;
    const m = matchClient(r, clients); if (!m || m.id !== c.id) return false;
    if (onlyIds && !onlyIds.has(String(r.campaignId))) return false;
    if (notIds && notIds.has(String(r.campaignId))) return false;
    if (scope.page) return onPage(r, scope.page, names);
    return !(scope.exclude || []).some((p) => onPage(r, p, names));
  }).map((r) => ({ ...r, _client: me }));
}
// Same shape as saved day entries ({ day, data: { lives, post } }), built from one Page's campaigns.
async function scopeEntries(owner, c, from, to, scope, onlyIds = null, notIds = null) {
  const rows = await scopeRows(owner, c, from, to, scope, onlyIds, notIds);
  const byDay = {};
  for (const r of rows) (byDay[r.day] = byDay[r.day] || []).push(r);
  return Object.keys(byDay).sort().map((day) => {
    const t = buildPlan(byDay[day], [rows[0]._client]).targets[0] || { slots: [], post: null };
    const lives = {};
    t.slots.forEach((sl, i) => { lives['l' + (i + 1)] = { spend: sl.spend, time: sl.start != null ? hhmm(sl.start) : '', ids: sl.ids }; });
    return { day, client_id: c.id, data: { lives, post: t.post ? { spend: t.post.spend, ids: t.post.ids } : undefined } };
  });
}
// Campaign IDs behind ticked lines on a saved day (l1, l2, post).
async function partIds(owner, day, clientId, parts) {
  const e = await db.getEntry(owner, day, Number(clientId)), ids = new Set();
  for (const k of parts) for (const id of (k === 'post' ? (e.post || {}).ids : ((e.lives || {})[k] || {}).ids) || []) ids.add(String(id));
  return ids;
}

// Lines left out of a longer report ('!day:key' in parts) and the campaign IDs behind them.
function splitParts(parts) {
  const all = parts || [], drop = new Set(all.filter((x) => x[0] === '!').map((x) => x.slice(1))), pick = all.filter((x) => x[0] !== '!');
  return { pick: pick.length ? pick : null, drop };
}
async function dropIds(owner, clientId, drop) {
  const ids = new Set();
  for (const k of drop) { const [day, key] = k.split(':'); for (const id of await partIds(owner, day, clientId, [key])) ids.add(id); }
  return ids;
}
// Owner, 17 Dec 2026: every client report opens with a polite Khmer greeting that names the day the PM filtered —
// «ម្សិលមិញ» for yesterday, «ថ្ងៃនេះ» for today, else the date (a range has its dates on the 🗓 line below).
function reportGreeting(from, to, today = todayIn()) {
  let when = '';
  if (from === to) {
    if (from === today) when = 'ថ្ងៃនេះ';
    else if (from === addDays(today, -1)) when = 'ម្សិលមិញ';
    else { const [, m, d] = String(from).split('-'); when = `ថ្ងៃទី ${Number(d)}/${Number(m)}`; }
  }
  return `សួស្ដីបង🙏នេះជារបាយការណ៍ការប៊ូស${when}បង🙏`;
}
// opts.orders (default true): add the client's orders (counted by Boost Desk) — per day in a range, with cost per order.
async function clientReport(owner, clientId, from, to, kind = '', parts = null, scope = null, opts = {}) {
  const c = (await db.listClients(owner)).find((x) => x.id === Number(clientId));
  let od = null; // { orders, daily: { day: n } } for this client, when orders were counted
  if (opts.orders !== false) { try { const bc = await require('./orders').byClient(owner, from, to); od = (bc.clients || {})[Number(clientId)] || null; if (od && !(od.orders > 0)) od = null; } catch (_) { od = null; } }
  const perOrder = (spend, n) => n > 0 && spend > 0 ? ` · ${fmt(spend / n)} per order` : '';
  if (!c) { const e = new Error('Client not found.'); e.status = 404; throw e; }
  const sp = splitParts(parts), drop = sp.drop; parts = sp.pick;
  let rows;
  if (scope) { // one Page (or the rest): rebuilt from the synced campaigns; ticked lines become campaign IDs
    rows = await scopeEntries(owner, c, from, to, scope, parts && parts.length && from === to ? await partIds(owner, from, c.id, parts) : null, drop.size ? await dropIds(owner, c.id, drop) : null);
    parts = null;
  } else rows = (await db.monthEntries(owner, from, to)).filter((r) => r.client_id === c.id).sort((a, b) => a.day.localeCompare(b.day));
  const lines = []; let spent = 0;
  const L = hasLive(c) && kind !== 'post', P = hasPost(c) && kind !== 'live';
  const head = `📊 ${c.name}${scope && scope.page ? ' · ' + scope.page : ''} — ${kind === 'post' ? 'Boost post report' : kind === 'live' ? 'Live report' : 'Boost report'}`;
  if (from === to) {
    const e = (rows[0] || {}).data || {};
    // a report for today is a snapshot: say the time, because the day's boosts may still be running
    const asOf = from === todayIn() ? ` · as of ${new Intl.DateTimeFormat('en-GB', { timeZone: cfg.tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())}` : '';
    lines.push(reportGreeting(from, to), '', head, `🗓 ${niceDay(from)}${asOf}`, '');
    let total = 0;
    const pick = parts && parts.length ? new Set(parts) : null;
    if (L) {
      const lives = Object.entries(e.lives || {}).sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)));
      for (const [k, l] of lives) {
        if (!(Number(l.spend) > 0) || (pick && !pick.has(k)) || drop.has(from + ':' + k)) continue;
        total += Number(l.spend);
        lines.push(`🔴 Live ${k.slice(1)}${l.time ? ' (' + l.time + ')' : ''}: ${fmt(l.spend)}`);
      }
    }
    if (P && Number((e.post || {}).spend) > 0 && (!pick || pick.has('post')) && !drop.has(from + ':post')) { total += Number(e.post.spend); lines.push(`📌 Boost post: ${fmt(e.post.spend)}`); }
    spent = total;
    if (!total) lines.push('No boost spend on this day.');
    lines.push('', totalWithTax(total));
    if (od) lines.push(`🛒 Orders: ${od.orders}${perOrder(total, od.orders)}`);
    if (e.note) lines.push(`📝 ${e.note}`);
  } else {
    lines.push(reportGreeting(from, to), '', head, `🗓 ${periodName(from, to)}`, '');
    let total = 0, live = 0, post = 0, lives = 0, days = 0;
    const daily = [];
    const long = (Date.parse(to) - Date.parse(from)) / 864e5 > 62; // long periods are listed month by month
    const monthly = {};
    for (const r of rows) {
      const e = r.data || {};
      let dl = 0, dn = 0, dp = 0;
      if (L) for (const [k, l] of Object.entries(e.lives || {})) { if (!scope && drop.has(r.day + ':' + k)) continue; const v = Number(l && l.spend) || 0; if (v > 0) { dl += v; dn++; } }
      if (P && (scope || !drop.has(r.day + ':post'))) dp = Number((e.post || {}).spend) || 0;
      const t = dl + dp;
      if (!t) continue;
      days++; total += t; live += dl; post += dp; lives += dn;
      const parts = [];
      if (dn) parts.push(`${dn} live${dn > 1 ? 's' : ''}`);
      if (dp) parts.push('post');
      const on = od && od.daily ? od.daily[r.day] || 0 : 0;
      daily.push(`• ${shortDay(r.day)}: ${fmt(t)}${parts.length ? ' (' + parts.join(' + ') + ')' : ''}${od ? ` · ${on} order${on === 1 ? '' : 's'}` : ''}`);
      const m = monthly[r.day.slice(0, 7)] || (monthly[r.day.slice(0, 7)] = { t: 0, n: 0, d: 0, p: 0 });
      m.t += t; m.n += dn; m.d++; m.p += dp;
    }
    if (long) daily.splice(0, daily.length, ...Object.keys(monthly).sort().map((ym) => { const m = monthly[ym]; return `• ${byMonthLabel(ym)}: ${fmt(m.t)} (${m.d} day${m.d === 1 ? '' : 's'}${m.n ? ` · ${m.n} live${m.n === 1 ? '' : 's'}` : ''}${m.p ? ' · posts' : ''})`; }));
    spent = total;
    if (!total) lines.push('No boost spend in this period.');
    else {
      lines.push(totalWithTax(total));
      const sub = [];
      if (L && (live > 0 || !P)) sub.push(`🔴 Lives: ${fmt(live)} (${lives} live${lives === 1 ? '' : 's'})`);
      if (P && (post > 0 || !L)) sub.push(`📌 Boost posts: ${fmt(post)}`);
      if (od) sub.push(`🛒 Orders: ${od.orders}${perOrder(total, od.orders)}`);
      lines.push(...sub, `📅 ${days} day${days === 1 ? '' : 's'} with boosts`, '', ...daily);
    }
  }
  return { text: lines.join('\n'), spend: round2(spent), client: { id: c.id, name: c.name, telegram: c.telegram, telegramTitle: c.telegram_title } };
}

// Team summary: every client's total for a day or a range.
async function summaryReport(owner, from, to) {
  if (from === to) return buildReport(owner, from);
  const d = await dashboard(owner, from, to);
  const list = d.clients.filter((c) => c.spend > 0);
  const lines = [`📊 Boost summary — ${periodName(from, to)}`, ''];
  for (const c of list) lines.push(`• ${c.name}: ${fmt(c.spend)}${c.lives ? ` · ${c.lives} live${c.lives > 1 ? 's' : ''}` : ''}`);
  if (!list.length) lines.push('No boost spend in this period.');
  lines.push('', `💰 Total: ${fmt(d.totals.spend)} · ${list.length} client${list.length === 1 ? '' : 's'}`);
  return lines.join('\n');
}

async function buildReport(owner, day) {
  const clients = (await db.listClients(owner)).filter((c) => !c.archived);
  const { entries, meta: m } = await db.getDay(owner, day);
  const nice = new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const lines = [`📊 Boost report — ${nice}`, ''];
  let T = 0;
  for (const c of clients) {
    const e = entries[c.id] || {};
    const s = entryStats(c, e);
    if (!s.spend && !s.done) continue;
    T += s.spend;
    lines.push(`• ${c.name}: ${money(s.spend)}`);
    const parts = [];
    if (hasPost(c)) parts.push(`Post ${money((e.post || {}).spend)}`);
    s.lives.forEach((l, i) => { if (l.spend || l.on) parts.push(`L${i + 1}${l.time ? ' (' + l.time + ')' : ''} ${money(l.spend)}`); });
    if (parts.length) lines.push('   ' + parts.join(' · '));
    if (e.note) lines.push('   📝 ' + e.note);
  }
  if (lines.length === 2) lines.push('No boost spend recorded.');
  lines.push('', `Total: ${money(T)}`);
  const un = m?.unmatched?.unmatched || [];
  if (un.length) lines.push(`Not matched to a client: ${money(un.reduce((s, u) => s + u.spend, 0))}`);
  return lines.join('\n');
}

// Totals for several accounts together where each Meta campaign counts once — used for team and
// all-account totals on the Admin dashboard, because two people can sync the same ad account.
async function uniqueTotals(owners, from, to, gapMs = cfg.liveGapMinutes * 60000) {
  const seen = new Set(), sessions = new Set(), names = new Set();
  let spend = 0, live = 0, post = 0;
  for (const owner of owners) {
    const all = (await db.listRaw(owner, from, to)).flatMap((d) => (d.rows || []).map((r) => ({ ...r, day: r.day || d.day })));
    if (!all.length) continue;
    const clients = await clientsWithLearnedPages(owner, all, { save: false });
    const liveBy = {};
    for (const r of all) {
      if (!(Number(r.spend) > 0)) continue;
      const c = matchClient(r, clients); if (!c) continue;
      const key = `${r.accountId}|${r.day}|${r.campaignId || r.name + '|' + (r.start || '')}`;
      const toPost = isPostFor(c, r);
      if (!toPost) (liveBy[c.id + '|' + r.day] = liveBy[c.id + '|' + r.day] || []).push({ key, start: r.start });
      if (seen.has(key)) continue;
      seen.add(key); names.add(norm(c.name));
      spend += Number(r.spend); if (toPost) post += Number(r.spend); else live += Number(r.spend);
    }
    // a live = campaigns that start within the live gap; the same live seen by two people counts once
    for (const list of Object.values(liveBy)) {
      list.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
      let cur = null;
      const flush = () => { if (cur) sessions.add(cur.keys.sort().join(',')); };
      for (const it of list) {
        if (cur && it.start != null && cur.start != null && it.start - cur.start <= gapMs) cur.keys.push(it.key);
        else { flush(); cur = { start: it.start, keys: [it.key] }; }
      }
      flush();
    }
  }
  return { spend: round2(spend), live: round2(live), post: round2(post), lives: sessions.size, clients: names.size };
}

// Spend per Facebook Page for each client over [from, to], from the saved campaign rows.
// { clientId: [{ page, live, post, spend, campaigns }] } — biggest Page first.
async function pageSpend(owner, from, to) {
  const all = (await db.listRaw(owner, from, to)).flatMap((d) => (d.rows || []).map((r) => ({ ...r, day: r.day || d.day })));
  if (!all.length) return {};
  const clients = await clientsWithLearnedPages(owner, all, { save: false });
  // Page names: from the row, else any name learned since (other rows, Meta lookups, names typed in the app).
  const names = { ...(await db.getSetting('pageNames', {})) };
  for (const r of all) if (r.page && r.pageId && !names[r.pageId]) names[r.pageId] = r.page;
  const out = {};
  for (const r of all) {
    const v = Number(r.spend) || 0; if (!(v > 0)) continue;
    const c = matchClient(r, clients); if (!c) continue;
    const toPost = isPostFor(c, r);
    const name = r.page || (r.pageId && names[r.pageId]) || '';
    const page = name || (r.pageId ? 'Page ' + r.pageId : 'Page unknown');
    const m = (out[c.id] = out[c.id] || {});
    const p = (m[page] = m[page] || { page, pageId: r.pageId || '', named: !!name, live: 0, post: 0, spend: 0, campaigns: 0, list: {} });
    if (toPost) p.post = round2(p.post + v); else p.live = round2(p.live + v);
    p.spend = round2(p.spend + v); p.campaigns++;
    // Each campaign behind the Page, so the app can show what was counted as live or post and why.
    const key = r.campaignId || r.name;
    const it = (p.list[key] = p.list[key] || { id: r.campaignId || '', name: r.name || '', live: !toPost, spend: 0, run: r.runMinutes === undefined ? 'unknown' : r.runMinutes, start: r.start ?? null, days: 0, set: r.kindOverride || '' });
    it.spend = round2(it.spend + v); it.days++;
  }
  for (const id of Object.keys(out)) out[id] = Object.values(out[id]).map((p) => ({ ...p, list: Object.values(p.list).sort((a, b) => b.spend - a.spend) })).sort((a, b) => b.spend - a.spend);
  // Page name Meta won't give us: guess it from how its campaigns are named ("CosMe | 17" → "CosMe").
  for (const list of Object.values(out)) for (const p of list) {
    if (p.named) continue;
    const votes = {};
    for (const x of p.list) { if (isAutoPost(x.name)) continue; const pre = campaignPrefix(x.name).trim(); if (pre && pre.length <= 60 && !/^\d+$/.test(pre)) votes[pre] = (votes[pre] || 0) + x.spend; }
    const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    if (best) p.guess = best[0];
  }
  return out;
}

// Spend per Page comes from the raw Meta campaigns; the client's total comes from the saved daily entries (what
// the Dashboard shows). Scale the Pages so they add up to that total, so every page of the app agrees.
function scalePages(pages, total) {
  const raw = pages.reduce((t, p) => t + (Number(p.spend) || 0), 0);
  if (!(raw > 0)) return pages;
  const f = (Number(total) || 0) / raw;
  if (Math.abs(f - 1) < 0.0005) return pages;
  return pages.map((p) => ({ ...p, spend: round2(p.spend * f), live: round2((p.live || 0) * f), post: round2((p.post || 0) * f), list: (p.list || []).map((x) => ({ ...x, spend: round2(x.spend * f) })) }));
}
// Cost per order counts only the spend on Pages that got orders. If some orders can't be tied to a Page,
// the whole spend is used (better a bit high than too cheap).
function orderSpend(pages, orders, total) {
  if (!(orders > 0)) return 0;
  const attributed = pages.reduce((t, p) => t + (p.orders || 0), 0);
  if (attributed < orders) return round2(total);
  return round2(pages.filter((p) => p.orders > 0).reduce((t, p) => t + (Number(p.spend) || 0), 0));
}
// Spend whose Page isn't linked to any client (per Page).
async function unmatchedSpend(owner, from, to) {
  const all = (await db.listRaw(owner, from, to)).flatMap((d) => (d.rows || []).map((r) => ({ ...r, day: r.day || d.day })));
  if (!all.length) return { spend: 0, pages: [] };
  const clients = await clientsWithLearnedPages(owner, all, { save: false });
  const names = { ...(await db.getSetting('pageNames', {})) };
  const m = {}; let spend = 0;
  for (const r of all) {
    const v = Number(r.spend) || 0; if (!(v > 0) || matchClient(r, clients)) continue;
    const page = r.page || (r.pageId && names[r.pageId]) || (r.pageId ? 'Page ' + r.pageId : 'Page unknown');
    const x = m[page] || (m[page] = { page, pageId: r.pageId || '', spend: 0, camps: {} });
    x.spend += v; spend += v; const k = r.campaignId || r.name; x.camps[k] = (x.camps[k] || 0) + v;
  }
  return { spend: round2(spend), pages: Object.values(m).map((x) => ({ page: x.page, pageId: x.pageId, spend: round2(x.spend), camps: Object.entries(x.camps).map(([k, v]) => [String(k), round2(v)]) })).sort((a, b) => b.spend - a.spend) };
}

module.exports = { reportGreeting, collect, totalWithTax, scopeEntries, extraLogins, tokenPicker, freshenToday, scalePages, orderSpend, unmatchedSpend, splitParts, dropIds, scopeRows, partIds, isPostFor, pageSpend, matchClient, clientsWithLearnedPages, isAutoPost, uniqueTotals, TAX_RATE, isBusy, exclusive, rematch, clientReport, summaryReport, dashboard, buildPlan, entryStats, syncDay, syncRange, addDays, refreshAccounts, buildReport, todayIn, hhmm, tokenFor, campaignPrefix };
