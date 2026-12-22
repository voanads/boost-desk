// Payments: service fees and invoices (the Payments tab). Every route is scoped to the logged-in admin (req.user.fb_id).
// Mounted on the /api router by server.js at the same place it used to be, so route order is kept.
const db = require('../db');
const sync = require('../sync');
const telegram = require('../telegram');
const invoice = require('../invoice');

const ABI = require('../adsBoxInvoices');
module.exports = function mountInvoices(app, api, { adminOnly, isDay, isFull, wrap }) {
  const lastOfMonth = (ym) => `${ym}-${String(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
  const IMG = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
  async function invoiceProfile(owner) { return invoice.profileOf(await db.getUserSetting(owner, 'invoiceProfile', {})); }
  api.get('/payments', wrap(async (req, res) => {
    const ym = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : sync.todayIn().slice(0, 7);
    // invoices made in ADS BOX: read once when the PM opens Payments (not more than 8 s; the 5-minute job does the rest)
    if (ABI && require('../adsBox').on()) await Promise.race([ABI.sync().catch(() => {}), new Promise((ok) => setTimeout(ok, 8e3))]);
    const [clients, invoices] = await Promise.all([db.listClients(req.user.fb_id), db.listInvoices(req.user.fb_id, ym + '-01', lastOfMonth(ym))]);
    const abNew = require('../adsBox').on() ? await ABI.newCustomers(req.user.fb_id).catch(() => []) : [];
    const abGroups = abNew.length ? ((await db.getSetting('telegramChats', [])) || []).filter((c) => (c.owners || [c.owner]).includes(req.user.fb_id)).map((c) => ({ id: c.id, title: c.title || c.id })) : [];
    res.json({
      month: ym, today: sync.todayIn(),
      clients: clients.filter((c) => !c.archived).map((c) => ({ id: c.id, name: c.name, pages: c.pages, telegram: c.telegram, telegramTitle: c.telegram_title, service: c.service })),
      invoices, abNew, abGroups, bot: telegram.hasBot(), adsBoxUrl: require('../adsBox').on() ? require('../adsBox').url() : '',
      tgSent: Object.fromEntries(Object.entries(await sentInvoices(req.user.fb_id)).map(([k, v]) => [k, { at: v.at, to: v.to }])),
    });
  }));
  // Invoices sent to Telegram in the last 48 hours (a bot can delete its own messages only that long).
  async function sentInvoices(owner) {
    const all = (await db.getUserSetting(owner, 'sentInvoices', {})) || {}, out = {};
    for (const [k, v] of Object.entries(all)) if (v && Date.now() - Date.parse(v.at) < 48 * 3600e3) out[k] = v;
    return out;
  }
  api.post('/invoices/:id/unsend', wrap(async (req, res) => {
    const inv = await db.getInvoice(req.user.fb_id, Number(req.params.id)); if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    const all = await sentInvoices(req.user.fb_id), rec = all[inv.id];
    if (!rec) return res.status(404).json({ error: 'This invoice was not sent in the last 48 hours — delete it in Telegram instead (group admins can).' });
    let ok = 0;
    for (const m of rec.msgs) if (await telegram.remove(m.chat, m.id)) ok++;
    delete all[inv.id]; await db.setUserSetting(req.user.fb_id, 'sentInvoices', all);
    await db.markInvoice(req.user.fb_id, inv.id, { sent: false });
    res.json({ ok: true, deleted: ok, failed: rec.msgs.length - ok });
  }));
  const withMessage = async (owner) => { const saved = await db.getUserSetting(owner, 'invoiceProfile', {}); return { ...(await invoiceProfile(owner)), message: saved.message || invoice.DEFAULT_MESSAGE, defaultMessage: invoice.DEFAULT_MESSAGE }; };
  api.get('/invoice-profile', wrap(async (req, res) => res.json(await withMessage(req.user.fb_id))));
  api.put('/invoice-profile', wrap(async (req, res) => {
    const b = req.body || {}, cur = await db.getUserSetting(req.user.fb_id, 'invoiceProfile', {}), next = { ...cur };
    for (const k of ['company', 'address1', 'address2', 'phone', 'bankName', 'accountName', 'accountNo', 'seller', 'issuedBy']) if (b[k] != null) next[k] = String(b[k]).trim().slice(0, 160);
    for (const k of ['logo', 'qr', 'sign']) if (b[k] != null) { if (b[k] !== '' && (!IMG.test(b[k]) || b[k].length > 450000)) return res.status(400).json({ error: 'Pictures must be PNG or JPG, up to about 300 KB each.' }); next[k] = b[k]; }
    if (b.message != null) { const m = String(b.message).replace(/\r/g, '').slice(0, 900); next.message = m.trim() && m !== invoice.DEFAULT_MESSAGE ? m : ''; }
    await db.setUserSetting(req.user.fb_id, 'invoiceProfile', next);
    if (b.nextNumber != null && (await isFull(req))) { const n = parseInt(b.nextNumber, 10); if (n > 0 && n < 1e7) await db.setSetting('invoiceSeq', n - 1); }
    res.json(await withMessage(req.user.fb_id));
  }));
  const autoNumber = async (date) => `IN${String(date || sync.todayIn()).slice(2, 4)}-${String((Number(await db.getSetting('invoiceSeq', 0)) || 0) + 1).padStart(4, '0')}`;
  const cleanNumber = (v) => String(v == null ? '' : v).replace(/[^\p{L}\p{N} ._/#-]+/gu, '').trim().slice(0, 30);
  api.get('/invoice-next', wrap(async (req, res) => res.json({ next: (Number(await db.getSetting('invoiceSeq', 0)) || 0) + 1, number: await autoNumber(isDay(req.query.date) ? req.query.date : ''), canSet: await isFull(req) })));
  function cleanInvoice(b, c) {
    const str = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 6).map((it) => ({ description: str(it.description, 160), qty: Math.max(0, Number(it.qty) || 0), price: Math.max(0, Number(it.price) || 0) })).filter((it) => it.description || it.price);
    const data = { customer: str(b.customer, 120) || c.service.customer || c.name, company: str(b.company, 120), phone: str(b.phone, 40), items, discount: Math.max(0, Number(b.discount) || 0) };
    const t = invoice.totals(data); data.discount = t.discount;
    return { data, total: t.total };
  }
  // ---- One-off invoices (owner, 22 Dec 2026): for a customer who is in neither Boost Desk nor ADS BOX ----
  // Saved like any invoice, with client_id 0 and data.oneOff. Same running number, same PDF and picture. «Paid» is marked here
  // (ADS BOX does not know these customers). Sent to a Telegram group the person picks, or downloaded and sent by hand.
  // PM: /api/invoices/other/... (their own) · Admin website: /api/admin/invoices/other/... (any owner's, with ?owner=).
  const ONE_OFF = 0;
  const isOneOff = (inv) => !!(inv && inv.clientId === ONE_OFF && inv.oneOff);
  async function chatsFor(user, admin) {
    const all = (await db.getSetting('telegramChats', [])) || [], byId = new Map(all.map((c) => [c.id, c]));
    if (admin) return all.map((c) => ({ id: c.id, title: c.title || c.id }));
    const ids = new Set(all.filter((c) => (c.owners || [c.owner]).includes(user.fb_id)).map((c) => c.id));
    try { for (const c of await db.listClients(user.fb_id)) if (c.telegram) ids.add(c.telegram); } catch (_) {}
    return [...ids].map((id) => ({ id, title: (byId.get(id) || {}).title || id }));
  }
  function cleanOther(b) {
    const str = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 6).map((it) => ({ description: str(it.description, 160), qty: Math.max(0, Number(it.qty) || 0), price: Math.max(0, Number(it.price) || 0) })).filter((it) => it.description || it.price);
    const data = { customer: str(b.customer, 120), company: str(b.company, 120), phone: str(b.phone, 40), items, discount: Math.max(0, Number(b.discount) || 0), oneOff: true, telegram: str(b.telegram, 80) };
    const t = invoice.totals(data); data.discount = t.discount;
    return { data, total: t.total };
  }
  const setData = (owner, id, patch) => db.pool.query('UPDATE invoices SET data = data || $3::jsonb WHERE owner=$1 AND id=$2', [owner, id, JSON.stringify(patch)]);
  function mountOther(base, guard, admin) {
    const g = guard ? [guard] : [];
    const ownerOf = (req) => (admin && req.query.owner ? String(req.query.owner).slice(0, 120) : req.user.fb_id);
    const one = async (req, res) => {
      const owner = ownerOf(req), inv = await db.getInvoice(owner, Number(req.params.id));
      if (!isOneOff(inv)) { res.status(404).json({ error: 'Invoice not found.' }); return null; }
      return { owner, inv };
    };
    const chatOk = async (req, chat) => !chat || (await chatsFor(req.user, admin)).some((c) => c.id === chat);
    api.get(base + '/chats', ...g, wrap(async (req, res) => res.json({ chats: await chatsFor(req.user, admin), bot: telegram.hasBot() })));
    api.get(base + '/next', ...g, wrap(async (req, res) => res.json({ number: await autoNumber(isDay(req.query.date) ? req.query.date : '') })));
    api.post(base + '/preview', ...g, wrap(async (req, res) => {
      const b = req.body || {}; if (!isDay(b.date)) return res.status(400).json({ error: 'Pick the invoice date.' });
      const { data } = cleanOther(b), number = cleanNumber(b.number) || await autoNumber(b.date);
      res.set('content-type', 'image/png').set('cache-control', 'no-store').send(await invoice.png({ ...data, customer: data.customer || 'Customer', number, date: b.date }, await db.getUserSetting(req.user.fb_id, 'invoiceProfile', {})));
    }));
    api.post(base, ...g, wrap(async (req, res) => {
      const b = req.body || {}; if (!isDay(b.date)) return res.status(400).json({ error: 'Pick the invoice date.' });
      const { data, total } = cleanOther(b);
      if (!data.customer) return res.status(400).json({ error: 'Type the customer name.' });
      if (!data.items.length) return res.status(400).json({ error: 'Add at least one line with a description or price.' });
      if (!(await chatOk(req, data.telegram))) return res.status(400).json({ error: 'Pick one of your Telegram groups.' });
      let number = cleanNumber(b.number);
      if (number && number === await autoNumber(b.date)) number = '';
      if (number && await db.invoiceNumberUsed(number)) return res.status(409).json({ error: `Invoice number ${number} is already used. Type a different one.` });
      res.json(await db.createInvoice(req.user.fb_id, { clientId: ONE_OFF, date: b.date, data, total, number }, req.user.actingBy ? req.user.actingBy.name : req.user.name));
    }));
    api.get(base + '/:id', ...g, wrap(async (req, res) => { const x = await one(req, res); if (x) res.json(x.inv); }));
    api.get(base + '/:id/pdf', ...g, wrap(async (req, res) => {
      const x = await one(req, res); if (!x) return;
      res.set('content-type', 'application/pdf').set('content-disposition', `${req.query.download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(invFile(x.inv))}`).send(await invoice.pdf(x.inv, await db.getUserSetting(x.owner, 'invoiceProfile', {})));
    }));
    api.get(base + '/:id/png', ...g, wrap(async (req, res) => {
      const x = await one(req, res); if (!x) return;
      res.set('content-type', 'image/png').set('cache-control', 'no-store').send(await invoice.png(x.inv, await db.getUserSetting(x.owner, 'invoiceProfile', {})));
    }));
    api.patch(base + '/:id', ...g, wrap(async (req, res) => {
      const x = await one(req, res); if (!x) return; const b = req.body || {};
      if (b.number !== undefined) {
        const number = cleanNumber(b.number);
        if (!number) return res.status(400).json({ error: 'Type the invoice number.' });
        if (await db.invoiceNumberUsed(number, x.inv.id)) return res.status(409).json({ error: `Invoice number ${number} is already used. Type a different one.` });
        if (number !== x.inv.number) await db.renumberInvoice(x.owner, x.inv.id, number);
      }
      if (b.telegram !== undefined) { const chat = String(b.telegram || '').slice(0, 80); if (!(await chatOk(req, chat))) return res.status(400).json({ error: 'Pick one of your Telegram groups.' }); await setData(x.owner, x.inv.id, { telegram: chat }); }
      res.json(await db.markInvoice(x.owner, x.inv.id, { paid: b.paid === undefined ? undefined : !!b.paid }));
    }));
    api.post(base + '/:id/send', ...g, wrap(async (req, res) => {
      const x = await one(req, res); if (!x) return;
      const chat = String((req.body || {}).chat || x.inv.telegram || '').slice(0, 80);
      if (!chat) return res.status(400).json({ error: 'Pick the Telegram group to send it to.' });
      if (!(await chatOk(req, chat))) return res.status(400).json({ error: 'Pick one of your Telegram groups.' });
      const saved = await db.getUserSetting(x.owner, 'invoiceProfile', {});
      const buf = await invoice.png(x.inv, saved, 1654), caption = invoice.fillMessage(saved.message, invoice.messageValues(x.inv, null)), track = [];
      await telegram.sendPhoto(buf, caption, chat, track);
      const title = ((await chatsFor(req.user, admin)).find((c) => c.id === chat) || {}).title || chat;
      if (track.length) {
        const all = await sentInvoices(x.owner), old = all[x.inv.id] ? all[x.inv.id].msgs : [];
        all[x.inv.id] = { at: new Date().toISOString(), to: title, msgs: [...old, ...track].slice(-20) };
        await db.setUserSetting(x.owner, 'sentInvoices', all);
      }
      if (chat !== x.inv.telegram) await setData(x.owner, x.inv.id, { telegram: chat });
      res.json({ ...(await db.markInvoice(x.owner, x.inv.id, { sent: true })), sentTo: title });
    }));
    api.delete(base + '/:id', ...g, wrap(async (req, res) => {
      const x = await one(req, res); if (!x) return;
      await db.deleteInvoice(x.owner, x.inv.id); res.json({ ok: true });
    }));
  }
  mountOther('/invoices/other', null, false);
  if (adminOnly) mountOther('/admin/invoices/other', adminOnly, true);
  // ---- Invoices made in ADS BOX (owner, 22 Dec 2026): src/adsBoxInvoices.js ----
  async function abFile(res, id, type, name, download) {
    try {
      const buf = await ABI.file(id, type);
      res.set('content-type', type === 'pdf' ? 'application/pdf' : 'image/png').set('cache-control', 'private, max-age=300');
      if (type === 'pdf') res.set('content-disposition', `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name || 'invoice.pdf')}`);
      res.send(buf);
    } catch (e) { res.status(e.status || 502).json({ error: e.status === 410 ? 'This invoice was cancelled in ADS BOX.' : 'ADS BOX did not send the invoice picture — try again in a minute.' }); }
  }
  // «New customers from ADS BOX»: only the ones this PM can see (their team, or no known team)
  const abMine = async (req, res) => {
    const id = String(req.params.id || '').slice(0, 80), list = await ABI.newCustomers(req.user.fb_id);
    const r = list.find((x) => x.id === id); if (!r) { res.status(404).json({ error: 'Invoice not found.' }); return null; }
    return r;
  };
  api.get('/adsbox-invoices/:id/png', wrap(async (req, res) => { const r = await abMine(req, res); if (r) abFile(res, r.id, 'png'); }));
  api.get('/adsbox-invoices/:id/pdf', wrap(async (req, res) => { const r = await abMine(req, res); if (r) abFile(res, r.id, 'pdf', `Invoice ${r.number}.pdf`.replace(/[\\/:*?"<>|]/g, ''), req.query.download); }));
  api.post('/adsbox-invoices/:id/link', wrap(async (req, res) => {
    const r = await abMine(req, res); if (!r) return;
    try { res.json(await ABI.link(r.id, req.user.fb_id, (req.body || {}).clientId)); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
  api.post('/adsbox-invoices/:id/send', wrap(async (req, res) => {
    const r = await abMine(req, res); if (!r) return;
    const chat = String((req.body || {}).chat || '').slice(0, 80), all = (await db.getSetting('telegramChats', [])) || [];
    const mine = all.filter((c) => (c.owners || [c.owner]).includes(req.user.fb_id));
    for (const c of await db.listClients(req.user.fb_id)) if (c.telegram && !mine.some((x) => x.id === c.telegram)) mine.push({ id: c.telegram, title: c.telegram_title || c.telegram });
    const g = mine.find((c) => c.id === chat); if (!g) return res.status(400).json({ error: 'Pick one of your Telegram groups.' });
    try { res.json(await ABI.send(r.id, { chat: g.id, chatTitle: g.title || g.id, owner: req.user.fb_id, by: req.user.actingBy ? req.user.actingBy.name : req.user.name })); }
    catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
  if (adminOnly) {
    api.get('/admin/adsbox-invoices', adminOnly, wrap(async (req, res) => {
      await ABI.ensure();
      const rows = (await db.pool.query(`SELECT id FROM adsbox_invoices WHERE client_id IS NULL AND NOT void AND NOT paid ORDER BY invoice_date DESC NULLS LAST LIMIT 100`)).rows;
      const list = [];
      for (const x of rows) { const one = (await db.pool.query("SELECT row, note, sent, assigned, assigned_how FROM adsbox_invoices WHERE id=$1", [x.id])).rows[0]; list.push(ABI.view({ ...one.row, note: one.note, sent: one.sent, assigned: one.assigned, assigned_how: one.assigned_how })); }
      // the PMs an Admin can give a new customer to (everyone who has clients)
      const cnt = Object.fromEntries((await db.pool.query("SELECT owner, count(*)::int AS n FROM clients WHERE NOT archived GROUP BY owner")).rows.map((r) => [r.owner, r.n]));
      const pms = (await db.allUsers()).filter((u) => cnt[u.fb_id] > 0).map((u) => ({ id: u.fb_id, name: u.name, clients: cnt[u.fb_id] })).sort((a, b) => a.name.localeCompare(b.name));
      res.json({ ...(await ABI.status()), unmatched: list, pms });
    }));
    // Admin / COO gives a new customer to one PM: only that PM sees it in Payments (owner, 22 Dec 2026)
    api.post('/admin/adsbox-invoices/:id/assign', adminOnly, wrap(async (req, res) => {
      try { res.json(await ABI.assign(String(req.params.id).slice(0, 80), String((req.body || {}).owner || '').slice(0, 120))); }
      catch (e) { res.status(e.status || 500).json({ error: e.message }); }
    }));
    api.post('/admin/adsbox-invoices/sync', adminOnly, wrap(async (req, res) => {
      try { res.json({ ok: true, ...(await ABI.sync()), ...(await ABI.status()) }); } catch (e) { res.status(502).json({ error: e.message }); }
    }));
  }
  api.post('/invoices/preview', wrap(async (req, res) => { // PNG of an invoice that isn't saved yet
    const b = req.body || {}, c = (await db.listClients(req.user.fb_id)).find((x) => x.id === Number(b.clientId));
    if (!c) return res.status(404).json({ error: 'Client not found.' });
    if (!isDay(b.date)) return res.status(400).json({ error: 'Pick the invoice date.' });
    const { data } = cleanInvoice(b, c);
    const next = cleanNumber(b.number) || await autoNumber(b.date);
    res.set('content-type', 'image/png').set('cache-control', 'no-store').send(await invoice.png({ ...data, number: next, date: b.date }, await db.getUserSetting(req.user.fb_id, 'invoiceProfile', {})));
  }));
  api.post('/invoices', wrap(async (req, res) => {
    const b = req.body || {}, c = (await db.listClients(req.user.fb_id)).find((x) => x.id === Number(b.clientId));
    if (!c) return res.status(404).json({ error: 'Client not found.' });
    if (!isDay(b.date)) return res.status(400).json({ error: 'Pick the invoice date.' });
    // owner, 22 Dec 2026: a client whose invoice for the month was made in ADS BOX gets no second one here — it is edited in ADS BOX
    const ab = (await db.pool.query(`SELECT number FROM invoices WHERE owner=$1 AND client_id=$2 AND data ? 'abInv' AND NOT coalesce((data->>'void')::boolean, false)
      AND to_char(date,'YYYY-MM') = $3 LIMIT 1`, [req.user.fb_id, c.id, String(b.date).slice(0, 7)])).rows[0];
    if (ab) return res.status(409).json({ error: `${c.name} already has ${ab.number} from ADS BOX this month — edit it in ADS BOX (void it there and make it again).`, adsBox: ab.number });
    const { data, total } = cleanInvoice(b, c);
    if (!data.items.length) return res.status(400).json({ error: 'Add at least one line with a description or price.' });
    // A typed invoice number is used as it is; left as suggested (or empty), the next running number is taken.
    let number = cleanNumber(b.number);
    if (number && number === await autoNumber(b.date)) number = '';
    if (number && await db.invoiceNumberUsed(number)) return res.status(409).json({ error: `Invoice number ${number} is already used. Type a different one.` });
    res.json(await db.createInvoice(req.user.fb_id, { clientId: c.id, date: b.date, data, total, number }, req.user.name));
  }));
  const invFile = (inv) => `${String(inv.company || inv.customer || 'Invoice').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'Invoice'} ${inv.number}.pdf`;
  api.get('/invoices/:id/pdf', wrap(async (req, res) => {
    const inv = await db.getInvoice(req.user.fb_id, Number(req.params.id)); if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    if (inv.abInv) return abFile(res, inv.abInv, 'pdf', invFile(inv), req.query.download);
    const buf = await invoice.pdf(inv, await db.getUserSetting(req.user.fb_id, 'invoiceProfile', {}));
    res.set('content-type', 'application/pdf').set('content-disposition', `${req.query.download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(invFile(inv))}`).send(buf);
  }));
  api.get('/invoices/:id/png', wrap(async (req, res) => {
    const inv = await db.getInvoice(req.user.fb_id, Number(req.params.id)); if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    if (inv.abInv) return abFile(res, inv.abInv, 'png');
    res.set('content-type', 'image/png').set('cache-control', 'no-store').send(await invoice.png(inv, await db.getUserSetting(req.user.fb_id, 'invoiceProfile', {})));
  }));
  api.post('/invoices/:id/send', wrap(async (req, res) => {
    const inv = await db.getInvoice(req.user.fb_id, Number(req.params.id)); if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    const c = (await db.listClients(req.user.fb_id)).find((x) => x.id === inv.clientId);
    if (!c || !c.telegram) return res.status(400).json({ error: `${c ? c.name : 'This client'} has no Telegram group yet. Pick one in the Clients tab.` });
    if (inv.replacedBy) return res.status(409).json({ error: `Replaced by ${inv.replacedBy} from ADS BOX — send that one.` });
    if (inv.abInv) {   // made in ADS BOX: ADS BOX's own picture, never when paid or cancelled; ADS BOX is told after
      const r = await ABI.send(inv.abInv, { chat: c.telegram, chatTitle: c.telegram_title || c.telegram, owner: req.user.fb_id, by: req.user.actingBy ? req.user.actingBy.name : req.user.name });
      return res.json({ ...(await db.getInvoice(req.user.fb_id, inv.id)), sentTo: r.to });
    }
    // The invoice goes to the group as a picture (opens right in the chat); the PDF stays available in the app.
    const buf = await invoice.png(inv, await db.getUserSetting(req.user.fb_id, 'invoiceProfile', {}), 1654);
    // Message sent with the picture: the account's own template (Invoice settings), or the default Khmer reminder.
    const saved = await db.getUserSetting(req.user.fb_id, 'invoiceProfile', {});
    const caption = invoice.fillMessage(saved.message, invoice.messageValues(inv, c.service && c.service.day));
    const track = [];
    await telegram.sendPhoto(buf, caption, c.telegram, track);
    if (track.length) {
      const all = await sentInvoices(req.user.fb_id), old = all[inv.id] ? all[inv.id].msgs : [];
      all[inv.id] = { at: new Date().toISOString(), to: c.telegram_title || c.telegram, msgs: [...old, ...track].slice(-20) };
      await db.setUserSetting(req.user.fb_id, 'sentInvoices', all);
    }
    res.json({ ...(await db.markInvoice(req.user.fb_id, inv.id, { sent: true })), sentTo: c.telegram_title || c.telegram });
  }));
  api.patch('/invoices/:id', wrap(async (req, res) => {
    const inv = await db.getInvoice(req.user.fb_id, Number(req.params.id)); if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    const b = req.body || {};
    // owner (Vannak), 5 Dec 2026: an ADS BOX invoice is «paid» when its ABA slip is in ADS BOX (src/adsBox.js), and keeps its number
    if (inv.abInv && (b.paid !== undefined || b.number !== undefined)) return res.status(409).json({ error: 'This invoice was made in ADS BOX: its number and «paid» follow ADS BOX.' });
    if (require('../adsBox').isAdsBoxInvoice(inv) && (b.paid !== undefined || b.number !== undefined)) {
      return res.status(409).json({ error: 'This invoice comes from ADS BOX: it turns paid by itself when the ABA slip is entered in ADS BOX.', slipUrl: require('../adsBox').slipUrl(inv) });
    }
    if (b.number !== undefined) {
      const number = cleanNumber(b.number);
      if (!number) return res.status(400).json({ error: 'Type the invoice number.' });
      if (await db.invoiceNumberUsed(number, inv.id)) return res.status(409).json({ error: `Invoice number ${number} is already used. Type a different one.` });
      if (number !== inv.number) await db.renumberInvoice(req.user.fb_id, inv.id, number);
    }
    res.json(await db.markInvoice(req.user.fb_id, inv.id, { paid: b.paid === undefined ? undefined : !!b.paid }));
  }));
  api.delete('/invoices/:id', wrap(async (req, res) => {
    const one = await db.getInvoice(req.user.fb_id, Number(req.params.id));
    if (one && one.abInv) return res.status(409).json({ error: 'This invoice was made in ADS BOX — cancel it there; it disappears from «to send» by itself.' });
    await db.deleteInvoice(req.user.fb_id, Number(req.params.id));
    // an ADS BOX invoice that is deleted is not offered for sending any more
    await db.pool.query("UPDATE adsbox_bills SET state='deleted', closed_at=now() WHERE owner=$1 AND invoice_id=$2 AND state='open'", [req.user.fb_id, Number(req.params.id)]).catch(() => {});
    res.json({ ok: true });
  }));
};
