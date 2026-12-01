// Admin panel: users, health, settings, Page pictures
// Moved out of server.js unchanged; server.js mounts it at the same place, so route order is kept.
const cfg = require('../config');
const crypto = require('crypto');
const db = require('../db');
const health = require('../health');
const jobs = require('../jobs');
const meta = require('../meta');
const orders = require('../orders');
const sync = require('../sync');
const telegram = require('../telegram');

module.exports = function mountAdminPanel(app, api, deps) {
  const { LEAD, ROLES, adminOnly, adminViewers, fullAdmins, getTeams, isFull, ownerOnly, roleMap, roleOf, sha, wrap } = deps;
  // ---- Admin panel: users, health, settings ----
  api.get('/admin/users', adminOnly, wrap(async (req, res) => {
    const owner = await db.ownerId(), viewers = await adminViewers(), teams = await getTeams();
    const status = await jobs.statusAll();
    const users = await db.allUsers();
    const out = [];
    for (const st of status) {
      const u = users.find((x) => x.fb_id === st.id) || {};
      const t = teams.find((x) => x.members.includes(st.id));
      out.push({ ...st, role: st.id === owner ? 'owner' : viewers.has(st.id) ? 'admin' : 'member', company: await roleOf(st.id), team: t ? t.name : '', lastLogin: u.updated_at || null,
        lastSeen: await db.getUserSetting(st.id, 'lastSeen', null), autoReport: await db.getUserSetting(st.id, 'autoReport', null) });
    }
    out.sort((a, b) => ({ owner: 0, admin: 1, member: 2 }[a.role] - { owner: 0, admin: 1, member: 2 }[b.role]) || String(a.name).localeCompare(String(b.name)));
    const full = await isFull(req), fa = await fullAdmins(); for (const u of out) if (u.role !== 'owner' && fa.has(u.id) && !LEAD.has(u.company)) u.company = 'full'; // CEO/COO/CMO keep their title; 'full' is for others with owner rights
    res.json({ users: out, canEdit: full, me: req.user.fb_id, autoSyncServer: process.env.AUTO_SYNC !== 'off', blocked: full ? await db.blockedUsers() : {} });
  }));
  api.put('/admin/role/:id', ownerOnly, wrap(async (req, res) => {
    const id = req.params.id; if (id === req.user.fb_id) return res.status(400).json({ error: 'You can\'t change your own role.' });
    if (id === (await db.ownerId())) return res.status(400).json({ error: 'The app owner\'s role can\'t be changed.' });
    if (!(await db.getUser(id))) return res.status(404).json({ error: 'Account not found.' });
    const role = String((req.body || {}).role || ''), map = await roleMap();
    // ceo / coo see everything (admin viewers); pm and the older "member" see only their own clients; full = everything the owner can do.
    const v = await adminViewers(); if (role === 'admin' || LEAD.has(role) || role === 'full') v.add(id); else v.delete(id);
    const fa = await fullAdmins(); if (role === 'full' || LEAD.has(role)) fa.add(id); else fa.delete(id); await db.setSetting('fullAdmins', [...fa]);
    if (ROLES.includes(role)) map[id] = role; else if (role === 'full') map[id] = 'ceo'; else delete map[id];
    await db.setSetting('roles', map); await db.setSetting('adminViewers', [...v]); res.json({ ok: true, role: role === 'full' ? 'full' : await roleOf(id) });
  }));
  // Everything that needs attention, worst first.
  // Owner only: the bot sends one message to a team member's own Telegram (the chat they linked in Settings).
  // For one-off notes such as a review's to-do list per PM (owner's request, 30 Nov 2026). Never to clients.
  api.get('/admin/pm-chats', ownerOnly, wrap(async (req, res) => {
    const out = []; for (const u of await db.allUsers()) { const c = await db.getUserSetting(u.fb_id, 'tgChat', null); out.push({ id: u.fb_id, name: u.name, linked: !!(c && c.id) }); }
    res.json({ users: out });
  }));
  api.post('/admin/send-pm', ownerOnly, wrap(async (req, res) => {
    const to = String((req.body || {}).to || ''), text = String((req.body || {}).text || '').trim();
    if (!to || !text || text.length > 3800) return res.status(400).json({ error: 'Pick a person and write a message (at most 3800 characters).' });
    const c = await db.getUserSetting(to, 'tgChat', null); if (!c || !c.id) return res.status(409).json({ error: 'This person has not linked Telegram.' });
    await require('../telegram').send(text, String(c.id));
    console.log(`[send-pm] ${req.user.name} → ${to} (${text.length} chars)`);
    res.json({ ok: true });
  }));
  // Owner only: send a client's boost plan, exactly as the client would get it, to one team member's own Telegram (a test).
  // body: { to: fbId of the person, name: client name (or clientId + owner) }. Nothing is marked as sent.
  api.post('/admin/plan-test', ownerOnly, wrap(async (req, res) => {
    const b = req.body || {}, to = String(b.to || ''), nm = String(b.name || '').trim().toLowerCase();
    const ch = await db.getUserSetting(to, 'tgChat', null); if (!ch || !ch.id) return res.status(409).json({ error: 'This person has not linked Telegram.' });
    let hit = null;
    for (const u of await db.allUsers()) { if (b.owner && u.fb_id !== String(b.owner)) continue;
      for (const c of await db.listClients(u.fb_id)) if ((b.clientId ? c.id === Number(b.clientId) : String(c.name).trim().toLowerCase() === nm) && c.plan && (c.plan.lines || []).length) { hit = { owner: u.fb_id, c }; break; }
      if (hit) break; }
    if (!hit) return res.status(404).json({ error: 'No client with a boost plan by that name.' });
    await require('../plan').send(hit.owner, hit.c, { testChat: String(ch.id) });
    res.json({ ok: true, client: hit.c.name, posts: hit.c.plan.lines.length });
  }));
  // Owner only: the last invoice number used (the next one follows it). For a number given outside Boost Desk.
  api.get('/admin/invoice-seq', ownerOnly, wrap(async (req, res) => res.json({ last: Number(await db.getSetting('invoiceSeq', 0)) || 0 })));
  api.put('/admin/invoice-seq', ownerOnly, wrap(async (req, res) => {
    const n = parseInt((req.body || {}).last, 10); if (!(n >= 0 && n < 1e7)) return res.status(400).json({ error: 'Give the last invoice number used.' });
    const next = `IN${String(require('../sync').todayIn()).slice(2, 4)}-${String(n + 1).padStart(4, '0')}`;
    if (await db.invoiceNumberUsed(next)) return res.status(409).json({ error: `${next} is already used — pick a higher number.` });
    await db.setSetting('invoiceSeq', n); console.log(`[invoice-seq] ${req.user.name} set the last invoice number to ${n}`);
    res.json({ last: n, next });
  }));
  // Owner only (1 Dec 2026): give the invoices not sent to the client yet (and not paid) the next running numbers, in date
  // order, so the numbers run in order. Sent invoices keep theirs: the client already has that number. dry: only show the plan.
  api.post('/admin/renumber-unsent', ownerOnly, wrap(async (req, res) => {
    const rows = (await db.pool.query(`SELECT owner, id, number, to_char(date,'YYYY-MM-DD') AS date FROM invoices WHERE sent_at IS NULL AND paid_at IS NULL ORDER BY date, id`)).rows;
    let seq = Number(await db.getSetting('invoiceSeq', 0)) || 0; const plan = [];
    for (const r of rows) { let next; do { seq++; next = `IN${r.date.slice(2, 4)}-${String(seq).padStart(4, '0')}`; } while (await db.invoiceNumberUsed(next)); plan.push({ owner: r.owner, id: r.id, date: r.date, from: r.number, to: next }); }
    if ((req.body || {}).dry !== false) return res.json({ dry: true, plan });
    for (const p of plan) await db.renumberInvoice(p.owner, p.id, p.to);
    console.log(`[renumber-unsent] ${req.user.name}: ${plan.length} invoices`);
    res.json({ done: true, plan });
  }));
  api.get('/admin/health', adminOnly, wrap(async (req, res) => {
    const items = [], now = Date.now(), day = 864e5, today = sync.todayIn();
    const add = (level, area, title, detail, action) => items.push({ level, area, title, detail, action: action || null });
    const status = await jobs.statusAll();
    for (const u of status) {
      const exp = u.tokenExpires ? Date.parse(u.tokenExpires) : 0;
      if (u.expired) add('bad', 'Login', `${u.name}'s Facebook login has expired`, 'Nothing syncs for this account until they log in to Boost Desk again.', null);
      else if (exp && exp - now < 7 * day) add('warn', 'Login', `${u.name}'s Facebook login expires in ${Math.max(1, Math.round((exp - now) / day))} day(s)`, 'Ask them to log out and log in again to renew it.', null);
      const lr = u.lastRun;
      if (lr && lr.error) add('bad', 'Sync', `Auto sync failed for ${u.name}`, `${lr.error} · ${new Date(lr.at).toLocaleString('en-GB', { timeZone: cfg.tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`, { kind: 'run', id: u.id });
      else if (lr && lr.errors) add('warn', 'Sync', `${u.name}: ${lr.errors} ad account(s) failed in the last sync`, 'Check Ad accounts for disabled or unpaid accounts.', { kind: 'run', id: u.id });
      if (!u.expired && u.enabled && !u.synced) add('info', 'Sync', `${u.name} has never synced`, 'Auto sync starts after they tap Sync from Meta once.', null);
      if (!u.expired && u.enabled && u.synced && lr && lr.at && now - Date.parse(lr.at) > 3 * 3600e3) add('warn', 'Sync', `No auto sync for ${u.name} in ${Math.round((now - Date.parse(lr.at)) / 3600e3)} hours`, 'Usually it runs every hour.', { kind: 'run', id: u.id });
      const na = Object.values((await db.getUserSetting(u.id, 'acctNoAccess', {})) || {});
      if (na.length) add('warn', 'Sync', `${u.name}: ${na.length} ad account(s) Boost Desk can't read`, `${na.map((x) => x.name).join(', ')} — Meta says no permission. Untick it in Ad accounts, or ask the account's owner to give ${u.name} access again. Boost Desk retries every 6 hours.`, null);
      const ar = await db.getUserSetting(u.id, 'autoReportLast', null);
      try { const gaps = await require('../pm').setup(u.id), np = gaps.filter((x) => x.missing.includes('price')), no = gaps.filter((x) => x.missing.includes('orders'));
        if (gaps.length) add('info', 'Setup', `${u.name}: ${gaps.length} boosting client${gaps.length === 1 ? '' : 's'} not fully set up`, [np.length ? `No service price (no invoice): ${np.slice(0, 6).map((x) => x.name).join(', ')}${np.length > 6 ? ` +${np.length - 6}` : ''}` : '', no.length ? `Spend but 0 orders counted: ${no.slice(0, 6).map((x) => x.name).join(', ')}${no.length > 6 ? ` +${no.length - 6}` : ''}` : ''].filter(Boolean).join(' · '), null); } catch (_) {}
      if (ar && ar.failed && ar.failed.length) add('bad', 'Reports', `${ar.failed.length} auto report(s) failed for ${u.name}`, ar.failed.slice(0, 3).map((f) => `${f.name}: ${f.error}`).join(' · '), null);
    }
    if (!telegram.hasBot()) add('bad', 'Telegram', 'The Telegram bot is not set up', 'Add TELEGRAM_BOT_TOKEN in Railway so reports can be sent.', null);
    { // Boost Desk counts orders itself (adsbox.biz removed 26 Nov 2026)
      const pg = (await db.pool.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE NOT subscribed OR last_error <> '')::int AS bad FROM page_links`)).rows[0];
      if (!pg.n) add('info', 'Orders', 'No Facebook Page is connected for orders', 'Orders → Connect Pages, so Boost Desk can count orders from Messenger and comments.', { kind: 'orders' });
      else if (pg.bad) add('warn', 'Orders', `${pg.bad} connected Page${pg.bad === 1 ? ' has' : 's have'} a problem`, 'Open Orders → Pages to see which one and connect it again.', { kind: 'orders' });
    }
    let plansOk = '';
    try { // AI daily plans (src/ai.js morningPlans): saved per run, so a restart does not hide a failed morning
      const st = await require('../ai').plansStatus(), hr = Number(new Date().toLocaleString('en-GB', { timeZone: require('../config').tz || 'Asia/Phnom_Penh', hour: '2-digit', hour12: false }));
      if ((await require('../ai').publicConfig()).hasKey) {
        if ((!st || st.day !== today) && hr >= 7) add('warn', 'AI', 'AI daily plans have not run today', 'They run at 06:40; Boost Desk tries again every hour until 20:25.', null);
        else if (st && st.day === today && st.failed && !st.made) add('warn', 'AI', `AI daily plans failed today (${st.failed} client${st.failed === 1 ? '' : 's'})`, `${st.firstError || 'Unknown error'} · tries ${st.tries || 1} of 3`, null);
        else if (st && st.day === today && st.failed) add('info', 'AI', `AI daily plans: ${st.made} made, ${st.failed} failed`, st.firstError || '', null);
        else if (st && st.day === today) plansOk = `AI daily plans made for ${st.made} client${st.made === 1 ? '' : 's'} today`;
      }
    } catch (_) {}
    let escOk = '';
    try { // urgent escalations go to the COO (src/escalation.js)
      const esc = await require('../escalation').resolve();
      if (!esc.coo.length) add('warn', 'Alerts', 'No COO set — urgent alerts go to the CEO / leaders', 'Give someone the COO role in Admin → Users.', null);
      else if (esc.fallback) add('warn', 'Alerts', `${esc.coo.map((p) => p.name).join(', ')} (COO) has not linked Telegram`, 'Urgent alerts go to the other leaders until the COO links Telegram in Settings → Telegram account → Link my Telegram.', null);
      else escOk = `Urgent alerts go to the COO (${esc.coo.filter((p) => p.chat).map((p) => p.name).join(', ')})`;
    } catch (_) {}
    if (process.env.AUTO_SYNC === 'off') add('warn', 'Sync', 'Auto sync is switched off on the server', 'AUTO_SYNC=off is set in Railway.', null);
    const order = { bad: 0, warn: 1, info: 2 };
    items.sort((a, b) => order[a.level] - order[b.level]);
    const ok = [];
    if (telegram.hasBot()) ok.push('Telegram bot is set up');
    if (escOk) ok.push(escOk);
    if (plansOk) ok.push(plansOk);
    const running = status.filter((u) => u.enabled && u.synced && !u.expired).length;
    ok.push(`Auto sync running for ${running} of ${status.length} account(s)`);
    res.json({ items, ok, checkedAt: new Date().toISOString(), today });
  }));
  // System health (server, database, jobs, outside services, errors) and owner alerts.
  api.get('/admin/system', adminOnly, wrap(async (req, res) => {
    const snap = await health.snapshot(db);
    const chat = await db.getSetting('alertChat', null), isOwner = await isFull(req);
    res.json({ ...snap, problems: health.problems(snap), alerts: { on: !!(chat && chat.id), name: chat ? chat.name : '', at: chat ? chat.at : null, bot: await telegram.username(), code: isOwner ? await deps.linkCode(req.user.fb_id) : '', canEdit: isOwner } });
  }));
  api.delete('/admin/alerts', ownerOnly, wrap(async (req, res) => { await db.setSetting('alertChat', null); res.json({ ok: true }); }));
  api.post('/admin/alerts/test', ownerOnly, wrap(async (req, res) => {
    const chat = await db.getSetting('alertChat', null); if (!chat || !chat.id) return res.status(400).json({ error: 'Connect your Telegram first.' });
    await telegram.send('🩺 Boost Desk test alert — alerts are working.', chat.id); res.json({ ok: true });
  }));
  // ---- Facebook Page profile pictures: /api/page-pic/<page id> sends the browser to the picture (kept 12 hours) ----
  const picCache = new Map(); // page id -> { url | null, at }
  const picWait = new Map();
  async function pagePicUrl(id, prefer) {
    const hit = picCache.get(id);
    if (hit && Date.now() - hit.at < (hit.url ? 12 : 2) * 3600e3) return hit.url;
    if (picWait.has(id)) return picWait.get(id);
    const job = (async () => {
      const owner = await db.ownerId(), users = await db.activeUsers();
      const order = [prefer, owner, ...users.map((u) => u.fb_id)].filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 4);
      let url = null;
      for (const uid of order) {
        try { const u = await db.getUser(uid); if (!u) continue; const r = await meta.get(`/${id}/picture`, { redirect: 0, type: 'normal', width: 120, height: 120 }, await sync.tokenFor(u)); url = (r.data && !r.data.is_silhouette && r.data.url) || null; break; }
        catch (_) { /* try the next person's login */ }
      }
      picCache.set(id, { url, at: Date.now() }); if (picCache.size > 3000) picCache.delete(picCache.keys().next().value);
      return url;
    })().finally(() => picWait.delete(id));
    picWait.set(id, job);
    return job;
  }
  api.get('/page-pic/:id', wrap(async (req, res) => {
    const id = String(req.params.id); if (!/^\d{5,20}$/.test(id)) return res.status(404).end();
    const url = await pagePicUrl(id, req.user.google ? null : req.user.fb_id);
    if (!url) { res.set('Cache-Control', 'private, max-age=3600'); return res.status(404).end(); }
    res.set('Cache-Control', 'private, max-age=21600').redirect(302, url);
  }));
};
