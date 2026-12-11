// Scheduled jobs, all running quietly in the background (nothing shows in the app):
//   • every 5 min  — spots new ad accounts (loads their last 30 days) and newly created campaigns
//   • every hour   — refreshes today + yesterday
//   • 05:30 daily  — refreshes the last 30 days (Meta keeps finalising late spend)
//   • REPORT_TIME  — nightly Telegram team report
// Background syncs only run for admins who have tapped "Sync from Meta" at least once,
// never overlap with a manual sync, and skip admins whose Facebook login has expired.
const cron = require('node-cron');
const cfg = require('./config');
const db = require('./db');
const meta = require('./meta');
const sync = require('./sync');
const telegram = require('./telegram');

const log = (...a) => console.log(new Date().toISOString(), '[jobs]', ...a);
const AUTO_NAME = 'Auto sync';

// Has this admin tapped Sync from Meta at least once? (A brand-new admin stays empty until they do.)
async function hasSynced(owner) {
  return !!(await db.getUserSetting(owner, 'lastSyncCheck', null)) || (await db.listRaw(owner)).length > 0;
}
// The owner can switch auto sync off per account; default is on.
const autoSyncOn = async (owner) => (await db.getUserSetting(owner, 'autoSync', true)) !== false;

async function syncedAdmins() {
  const out = [];
  for (const user of await db.activeUsers()) {
    if ((await autoSyncOn(user.fb_id)) && (await hasSynced(user.fb_id))) out.push(user);
  }
  return out;
}

const noteRun = (owner, info) => db.setUserSetting(owner, 'autoSyncLast', { at: new Date().toISOString(), ...info });

const asAuto = (user) => ({ ...user, name: AUTO_NAME });

async function rangeFor(user, days, why) {
  const today = sync.todayIn();
  const since = sync.addDays(today, -(days - 1));
  const r = await sync.exclusive(user.fb_id, () => sync.syncRange(since, today, asAuto(user)));
  if (r) await noteRun(user.fb_id, { why, from: since, to: today, campaigns: r.campaigns, errors: r.errors.length });
  if (r) log(`${why}: ${user.name} ${since}→${today}, ${r.campaigns} campaigns${r.errors.length ? `, ${r.errors.length} account errors` : ''}`);
  return r;
}

// Compare each enabled ad account's active campaign IDs with the last check.
// Any ID not seen before = a new campaign → pull today + yesterday.
async function checkNewCampaigns(user) {
  if (sync.isBusy(user.fb_id)) return false;
  const token = await sync.tokenFor(user);
  // New ad accounts on this Facebook login: reload the account list, and load 30 days for a new one.
  const before = new Set((await db.listAccounts(user.fb_id)).map((a) => a.id));
  try { await sync.refreshAccounts(user); } catch (e) { if (e.needsLogin) throw e; log(`account list for ${user.name} failed:`, e.message); }
  const added = (await db.listAccounts(user.fb_id)).filter((a) => !before.has(a.id) && a.enabled), addedIds = new Set(added.map((a) => a.id));
  if (before.size && added.length) {
    log(`new ad account for ${user.name}: ${added.map((a) => a.name || a.id).join(', ')}`);
    await rangeFor(user, 30, 'new ad account');
  }
  const accounts = await db.enabledAccountIds(user.fb_id), pick = await sync.tokenPicker(user);
  const known = await db.getUserSetting(user.fb_id, 'activeCampaigns', null);
  const now = {};
  const fresh = [];
  // Read the accounts a few at a time (7 Dec 2026): one by one, 40 accounts took most of the 5 minutes and held up the today sync.
  const ok = {}, PAR = Math.max(1, Math.min(8, Number(process.env.SYNC_PARALLEL) || 6));
  let nx = 0;
  await Promise.all(Array.from({ length: Math.min(PAR, accounts.length) }, async () => {
    while (nx < accounts.length) {
      const act = accounts[nx++];
      try { now[act] = await meta.activeCampaignIds(pick(act), act); ok[act] = true; } catch (e) { now[act] = known?.[act] || []; }
    }
  }));
  for (const act of accounts) {
    if (!ok[act]) continue;
    if (!known || addedIds.has(act)) continue; // first run / a just-added account (already loaded above): just record a baseline
    const seen = new Set(known[act] || []);
    for (const id of now[act]) if (!seen.has(id)) fresh.push(id);
  }
  // Keep IDs from before so a paused-then-resumed campaign isn't treated as new.
  const merged = {};
  for (const act of new Set([...Object.keys(known || {}), ...Object.keys(now)])) {
    merged[act] = [...new Set([...(known?.[act] || []), ...(now[act] || [])])].slice(-2000);
  }
  await db.setUserSetting(user.fb_id, 'activeCampaigns', merged);
  await db.setUserSetting(user.fb_id, 'autoSyncChecked', new Date().toISOString());
  if (!fresh.length) return false;
  log(`new campaigns for ${user.name}: ${fresh.length}`);
  await rangeFor(user, 2, 'new campaign');
  return true;
}

// Today sync every TODAY_SYNC_EVERY minutes (5, 10 or 15; default 5 — owner, 3 Dec 2026). It runs 2 minutes after each
// new-campaign check and skips :07, when the hourly sync already pulls today. If Meta answers "slow down" for a workspace,
// that workspace's today sync rests for 20 minutes (the hourly and 30-day syncs still run).
const TODAY_EVERY = [5, 10, 15].includes(Number(process.env.TODAY_SYNC_EVERY)) ? Number(process.env.TODAY_SYNC_EVERY) : 5;
function todayCron(every = TODAY_EVERY) {
  const mins = [];
  for (let m = 2; m < 60; m += every) if (m !== 7) mins.push(m);
  return `${mins.join(',')} * * * *`;
}
const RATE_RE = /\(#(4|17|32|613|80000|80003|80004)\)/;
const restUntil = new Map(); // owner → time (ms) its today sync may run again
async function todaySync(user) {
  if ((restUntil.get(user.fb_id) || 0) > Date.now()) return null;
  let r;
  try { r = await rangeFor(user, 1, 'today'); } catch (e) { if (e.rateLimited) restUntil.set(user.fb_id, Date.now() + 20 * 60e3); throw e; }
  if (r && r.errors.some((e) => RATE_RE.test(e.message || ''))) { restUntil.set(user.fb_id, Date.now() + 20 * 60e3); log(`today sync for ${user.name}: Meta asked to slow down — resting 20 minutes`); }
  return r;
}

// Run a job for every synced admin; errors are logged, never thrown. Workspaces go a few at a time (SYNC_WORKSPACES,
// default 3 — 7 Dec 2026: with 13 workspaces one by one, a round took so long that later workspaces went hours without
// a sync), and the one synced longest ago goes first, so none is always last. Each uses its own Facebook login.
async function forEachAdmin(job, label) {
  const users = await syncedAdmins();
  const last = {};
  for (const u of users) { try { last[u.fb_id] = Date.parse((await db.getUserSetting(u.fb_id, 'autoSyncLast', null))?.at) || 0; } catch (_) { last[u.fb_id] = 0; } }
  users.sort((x, y) => last[x.fb_id] - last[y.fb_id]);
  const PAR = Math.max(1, Math.min(6, Number(process.env.SYNC_WORKSPACES) || 3));
  let nx = 0;
  await Promise.all(Array.from({ length: Math.min(PAR, users.length) }, async () => {
    while (nx < users.length) await runOne(users[nx++]);
  }));
  async function runOne(user) {
    try { await job(user); } catch (e) {
      log(`${label} failed for ${user.name}:`, e.message);
      await noteRun(user.fb_id, { why: label, error: e.message }).catch(() => {});
      await require('./loginAlert').maybeAlert(user, e.message, sync.todayIn()).catch((x) => log('login alert failed:', x.message));
    }
  }
}

// Each admin's own report: refresh that admin's day, then send their summary.
// Admins without any clients are skipped.
async function sendDailyReport(day = sync.todayIn()) {
  const admins = await db.activeUsers();
  const sent = [];
  for (const user of admins) {
    if (!(await db.listClients(user.fb_id)).length) continue;
    let warn = '';
    try { await sync.exclusive(user.fb_id, () => sync.syncDay(day, asAuto(user))); } catch (e) { warn = `\n\n⚠️ Could not refresh from Meta: ${e.message}`; }
    if (user.token_expires && new Date(user.token_expires) - Date.now() < 7 * 864e5) {
      warn += `\n\n🔑 ${user.name}'s Facebook login expires ${new Date(user.token_expires).toLocaleDateString('en-GB')}. Log in again to keep syncing.`;
    }
    const head = admins.length > 1 ? `👤 ${user.name}\n` : '';
    try { await telegram.send(head + (await sync.buildReport(user.fb_id, day)) + warn); sent.push(user.name); }
    catch (e) { log(`daily report for ${user.name} failed:`, e.message); } // one failure must not stop the other reports
  }
  return sent;
}

function start(deps = {}) {
  const opts = { timezone: cfg.tz };
  const H = require('./health'), T = (name, fn) => () => H.track(name, fn).catch(() => {});
  // every copy of the app keeps its timers, but each run happens in one copy only (see runOnce.js)
  const every = (name, expr, fn, o) => cron.schedule(expr, require('./runOnce').once(name, fn), o);
  if (process.env.AUTO_SYNC !== 'off') {
    // One auto job at a time. A run going for over 25 minutes is treated as stuck, so it can't stop every sync after it.
    let running = null;
    const guard = (fn) => async () => {
      if (running && Date.now() - running.at < 25 * 60e3) return;
      if (running) log('an auto sync job has run for over 25 minutes — starting the next one anyway');
      const me = { at: Date.now() }; running = me;
      try { await fn(); } finally { if (running === me) running = null; }
    };
    H.register('New campaigns check', 5, 'every 5 minutes'); H.register('Hourly sync', 60, 'every hour at :07'); H.register('Today sync', 15, `every ${TODAY_EVERY} minutes`); /* 15: "late" only after 45 min, as the bigger syncs can hold it up */ H.register('30-day refresh', 1440, 'daily at 05:30');
    every('New campaigns check', '*/5 * * * *', guard(T('New campaigns check', async () => { await forEachAdmin(checkNewCampaigns, 'new-campaign check'); for (const u of await syncedAdmins()) { try { await require('./autoplan').run(u); } catch (e) { log(`auto boost plan failed for ${u.name}:`, e.message); } } })), opts);
    every('Hourly sync', '7 * * * *', guard(T('Hourly sync', () => forEachAdmin((u) => rangeFor(u, 2, 'hourly'), 'hourly sync'))), opts);
    // Today alone every few minutes in between, so the Dashboard and reports are never more than TODAY_EVERY minutes behind Meta.
    every('Today sync', todayCron(), guard(T('Today sync', () => forEachAdmin(todaySync, 'today sync'))), opts);
    every('30-day refresh', '30 5 * * *', guard(T('30-day refresh', () => forEachAdmin((u) => rangeFor(u, 30, 'daily 30-day'), '30-day sync'))), opts);
    log(`Background auto sync on (today every ${TODAY_EVERY} min, new campaigns every 5 min, hourly refresh, 30-day refresh at 05:30)`);
  }
  // Each account's own "auto daily report" (time chosen in the app): checked every minute.
  H.register('Auto reports', 1, 'every minute');
  every('Auto reports', '* * * * *', () => H.track('Auto reports', () => require('./extras').tick()).catch((e) => log('auto report failed:', e.message)), opts);
  // Boost Desk's own order counting: comments of a running Live on each connected Page, every minute
  // (Messenger messages and other comments arrive by webhook straight away).
  // Connect the team's client Pages for order counting with every saved Facebook login (new clients' Pages too).
  H.register('Connect client Pages (orders)', 180, 'every 3 hours');
  every('Connect client Pages (orders)', '17 */3 * * *', () => H.track('Connect client Pages (orders)', () => require('./pageOrders').autoConnect()).then((r) => { if (r && r.connected.length) log('client Pages connected:', r.connected.length); }).catch((e) => log('Connect client Pages failed:', e.message)), opts);
  setTimeout(() => require('./pageOrders').autoConnect().catch((e) => log('Connect client Pages failed:', e.message)), 90e3);
  setTimeout(() => require('./pageOrders').resubscribeAll().catch((e) => log('Resubscribe Pages failed:', e.message)), 150e3); // once: add standby (1 Dec 2026)
  H.register('Live comments (orders)', 1, 'every minute');
  every('Live comments (orders)', '* * * * *', () => H.track('Live comments (orders)', () => require('./pageOrders').pollLives()).then((n) => { if (n) log('orders from Live comments:', n); }).catch((e) => log('Live comments failed:', e.message)), opts);
  // AI: a plan for today for each active client, every morning at 06:40 (only when an AI key is set).
  // Catch-up: each hour 07:25–20:25, when today's plans were not made (missed run, restart, AI error); at most 3 tries a day.
  // AI: a weekly strategy for the clients each PM picked, Mondays at 07:00 (drafts for the team; nothing is sent to a client).
  // AI daily plans (06:40 + hourly catch-up) were removed (owner, 3 Dec 2026): only the AI the team taps
  // (advice, Ad Doctor, competitors, KPI) and the Monday weekly strategy stay — the morning plans were most of the AI bill.
  H.register('AI weekly strategies', 10080, 'Mondays at 07:00');
  every('AI weekly strategies', '0 7 * * 1', () => H.track('AI weekly strategies', () => require('./ai').weeklyPlans(log)).then((n) => { if (n) log('AI weekly strategies:', n); }).catch((e) => log('AI weekly strategies failed:', e.message)), opts);
  // System health: check every 5 minutes, alert the owner on Telegram.
  H.register('Database backup', 1440, 'daily at 03:20');
  // Media buyers get their every-day tasks again each morning at 08:00, with a fresh Done button.
  H.register('Media buyer tasks', 1440, 'daily at 08:00');
  every('Media buyer tasks', '0 8 * * *', () => H.track('Media buyer tasks', () => require('./buyers').morning(log)).then((n) => { if (n) log('media buyer tasks sent:', n); }).catch((e) => log('media buyer tasks failed:', e.message)), opts);
  // Invoices: sent 7+ days and not paid, or made 3+ days and never sent → the PM's own Telegram, with a "paid" button.
  // Morning workflow (owner, 30 Nov 2026): the media buyer is reminded at 09:30 (clients not checked) and 11:30 (yesterday's reports not sent)
  H.register('Morning check reminder', 1440, 'daily at 09:30'); H.register('Morning report reminder', 1440, 'daily at 11:30');
  every('Morning check reminder', '30 9 * * *', () => H.track('Morning check reminder', () => require('./morningRemind').run('check', log)).catch((e) => log('morning check reminder failed:', e.message)), opts);
  every('Morning report reminder', '30 11 * * *', () => H.track('Morning report reminder', () => require('./morningRemind').run('report', log)).catch((e) => log('morning report reminder failed:', e.message)), opts);
  // Evening reminders (owner, 11 Dec 2026): 19:00 each PM's own chat, 21:00 the leaders' scoreboard. Internal only.
  H.register('Evening PM reminder', 1440, 'daily at 19:00'); H.register('Leaders scoreboard', 1440, 'daily at 21:00');
  every('Evening PM reminder', '0 19 * * *', () => H.track('Evening PM reminder', () => require('./eveningRemind').runPm(log)).catch((e) => log('evening PM reminder failed:', e.message)), opts);
  every('Leaders scoreboard', '0 21 * * *', () => H.track('Leaders scoreboard', () => require('./eveningRemind').runLeaders(log)).catch((e) => log('leaders scoreboard failed:', e.message)), opts);
  H.register('Invoice reminders', 1440, 'daily at 09:10');
  every('Invoice reminders', '10 9 * * *', () => H.track('Invoice reminders', () => require('./invoiceRemind').run(log)).then((n) => { if (n) log('invoice reminders sent:', n); }).catch((e) => log('invoice reminders failed:', e.message)), opts);
  // ADS BOX pay dates (owner, 5 Dec 2026): 08:30 pull + draft invoices, 09:00 each PM's list (📤 per customer; sends on the
  // pay date, 7 and 14 days late), 15:00 what is still not sent, every 15 min «paid» from ADS BOX. Only with ADS_BOX_KEY.
  if (require('./adsBox').on()) {
    const AB = require('./adsBox');
    H.register('ADS BOX pull', 1440, 'daily at 08:30'); H.register('ADS BOX list to PMs', 1440, 'daily at 09:00 and 15:00'); H.register('ADS BOX paid check', 15, 'every 15 minutes');
    every('ADS BOX pull', '30 8 * * *', () => H.track('ADS BOX pull', () => AB.pull(log)).then((r) => { if (r.made) log('ADS BOX invoices made:', r.made); }).catch((e) => log('ADS BOX pull failed:', e.message)), opts);
    every('ADS BOX list to PMs', '0 9 * * *', () => H.track('ADS BOX list to PMs', async () => { try { await AB.pull(log); } catch (e) { log('ADS BOX pull (09:00 catch-up) failed:', e.message); } return AB.remind(false, log); }).then((n) => { if (n) log('ADS BOX lists sent:', n); }).catch((e) => log('ADS BOX list failed:', e.message)), opts);
    every('ADS BOX afternoon reminder', '0 15 * * *', () => H.track('ADS BOX list to PMs', () => AB.remind(true, log)).catch((e) => log('ADS BOX 15:00 reminder failed:', e.message)), opts);
    every('ADS BOX paid check', '*/15 * * * *', () => H.track('ADS BOX paid check', () => AB.checkPaid(log)).catch((e) => log('ADS BOX paid check failed:', e.message)), opts);
    // «ស្ថានភាពភ្ញៀវ PM» (owner, 11 Dec 2026): the month's customers from ADS BOX for the owner / OM page
    H.register('ADS BOX PM client status', 15, 'every 15 minutes');
    every('ADS BOX PM client status', '7-59/15 * * * *', () => H.track('ADS BOX PM client status', () => require('./pmClients').pull()).catch((e) => log('ADS BOX PM client status failed:', e.message)), opts);
    // «ស្ថានភាពភ្ញៀវ PM» Telegram (owner, 11 Dec 2026): 09:40 each PM's to-do, 17:00 the leaders' summary
    H.register('PM client status to PMs', 1440, 'daily at 09:40'); H.register('PM client status to leaders', 1440, 'daily at 17:00');
    every('PM client status to PMs', '40 9 * * *', () => H.track('PM client status to PMs', () => require('./pmClientsRemind').runPm(log)).then((n) => { if (n) log('PM client status sent to PMs:', n); }).catch((e) => log('PM client status to PMs failed:', e.message)), opts);
    every('PM client status to leaders', '0 17 * * *', () => H.track('PM client status to leaders', () => require('./pmClientsRemind').runLeaders(log)).catch((e) => log('PM client status to leaders failed:', e.message)), opts);
  }
  every('Database backup', '20 3 * * *', () => H.track('Database backup', async () => { const r = await require('./backup').run(telegram); if (r.error) throw new Error(r.error); log('backup sent:', r.sizeMb, 'MB'); }).catch((e) => log('backup failed:', e.message)), opts);

  // Settings → "Alerts to my Telegram": each person's own picks, once a day per thing.
  H.register('Personal alerts', 60, 'every hour at :25');
  every('Personal alerts', '25 * * * *', () => H.track('Personal alerts', () => require('./myalerts').run(require('./pm'))).then((n) => { if (n) log('personal alerts sent:', n); }).catch((e) => log('personal alerts failed:', e.message)), opts);

  // Handoff between media buyers (morning) and PMs (evening): brief 08:00, "before you leave" 16:45, digest 20:45.
  if (deps.handoff) {
    const HO = require('./handoff'), at = (t) => { const [h, m] = t.split(':').map(Number); return `${m} ${h} * * *`; };
    H.register('Morning brief', 1440, 'daily at ' + HO.TIMES.brief); H.register('Leave reminder', 1440, 'daily at ' + HO.TIMES.remind); H.register('Evening digest', 1440, 'daily at ' + HO.TIMES.digest);
    every('Morning brief', at(HO.TIMES.brief), () => H.track('Morning brief', () => HO.morningBrief(deps.handoff, log)).then((n) => { if (n) log('morning briefs sent:', n); }).catch((e) => log('morning brief failed:', e.message)), opts);
    every('Leave reminder', at(HO.TIMES.remind), () => H.track('Leave reminder', () => HO.leaveReminder(deps.handoff, log)).then((n) => { if (n) log('leave reminders sent:', n); }).catch((e) => log('leave reminder failed:', e.message)), opts);
    every('Evening digest', at(HO.TIMES.digest), () => H.track('Evening digest', () => HO.eveningDigest(deps.handoff, log)).then((n) => { if (n) log('evening digests sent:', n); }).catch((e) => log('evening digest failed:', e.message)), opts);
  }
  H.register('Health check', 5, 'every 5 minutes');
  every('Health check', '*/5 * * * *', T('Health check', () => H.checkAndAlert(db, telegram)), opts);
  // The 21:00 "Boost report" to the team group was removed on 19 Nov 2026 (owner's decision). The evening digest to each
  // PM, the per-client auto reports and Teams today cover it. sendDailyReport() stays for a manual run only.
}

// Owner's control panel: every account that has logged in, with its auto sync state.
async function statusAll() {
  const out = [];
  for (const u of await db.allUsers()) {
    out.push({
      id: u.fb_id, name: u.name, tokenExpires: u.token_expires,
      expired: !!(u.token_expires && new Date(u.token_expires) < new Date()),
      enabled: await autoSyncOn(u.fb_id),
      synced: await hasSynced(u.fb_id),
      busy: sync.isBusy(u.fb_id),
      accounts: (await db.enabledAccountIds(u.fb_id)).length,
      clients: (await db.listClients(u.fb_id)).filter((c) => !c.archived).length,
      lastRun: await db.getUserSetting(u.fb_id, 'autoSyncLast', null),
      lastCheck: await db.getUserSetting(u.fb_id, 'autoSyncChecked', null),
      adminView: (await db.getSetting('adminViewers', [])).includes(u.fb_id),
    });
  }
  return out;
}

const setEnabled = (owner, on) => db.setUserSetting(owner, 'autoSync', !!on);

// "Run now" from the owner panel: refresh today + yesterday for one account.
async function runNow(owner) {
  const user = await db.getUser(owner);
  if (!user) throw Object.assign(new Error('Account not found.'), { status: 404 });
  if (user.token_expires && new Date(user.token_expires) < new Date()) throw Object.assign(new Error(`${user.name}'s Facebook login has expired. They need to log in again.`), { status: 400 });
  if (!(await hasSynced(owner))) throw Object.assign(new Error(`${user.name} hasn't tapped Sync from Meta yet, so their workspace stays empty until they do.`), { status: 400 });
  if (sync.isBusy(owner)) throw Object.assign(new Error(`A sync is already running for ${user.name}.`), { status: 409 });
  rangeFor(user, 2, 'run now').catch(async (e) => { log('run now failed for', user.name, e.message); await noteRun(owner, { why: 'run now', error: e.message }).catch(() => {}); });
}

module.exports = { start, todayCron, sendDailyReport, checkNewCampaigns, syncedAdmins, rangeFor, statusAll, setEnabled, runNow };
