// «ផែនការ & Template» routes (owner, 16 Dec 2026). PMs and media buyers fill their own forms; Admin reads every team's,
// never edits them. Pre-fill comes from the teams, the media buyers, the client list and the ADS BOX list already in Boost Desk.
const PL = require('../plans');
const db = require('../db');
const { P } = PL;

module.exports = function mountPlans(api, deps) {
  const { adminOnly, getTeams, MB, wrap } = deps;
  const fail = (res, e) => res.status(e.status || 500).json({ error: e.message });
  const today = () => require('../sync').todayIn();
  async function context(user) {
    const w = PL.who(user), teams = (await getTeams()) || [], t = teams.find((x) => (x.members || []).includes(w.pmId));
    const team = t ? t.name : w.pmName;
    const people = t ? (await db.allUsers()).filter((u) => t.members.includes(u.fb_id)).map((u) => u.name) : [w.pmName];
    let mbs = []; try { mbs = (await MB().all()).filter((b) => b.addedById === w.pmId || b.addedBy === w.pmName).map((b) => b.name); } catch (_) {}
    const selfRun = P.SELF_RUN.some((n) => people.includes(n) || n === w.pmName);
    return { w, team, pms: people, mbs, selfRun };
  }
  async function clientNames(pmId) { try { return (await db.listClients(pmId)).filter((c) => !c.archived).map((c) => c.name).slice(0, 400); } catch (_) { return []; } }
  async function adsBoxRows(ctx) { try { return ((await require('../pmClients').view({ pm: { fbId: ctx.w.pmId, name: ctx.w.pmName } })).rows || []).filter((r) => r.code); } catch (_) { return []; } }
  // a blank form, filled with what Boost Desk already knows
  async function prefill(ctx, t, period) {
    const d = { head: {}, nums: {}, grid: {}, rows: {}, lists: {} }, h = d.head, def = P.DEFS[t];
    if ('team' in Object.fromEntries((def.head || []).map((x) => [x[0], 1]))) h.team = ctx.team;
    if (t === 'T1') { h.pm = ctx.pms.join(' + '); h.mb = ctx.mbs.join(', ');
      d.grid = { renew: { target: ctx.selfRun ? '2000' : '3000' }, new: { target: ctx.selfRun ? '500' : '800' }, ret: { target: '90' }, eff: { target: '95' } }; }
    if (t === 'T2') { const wd = P.weekDays(period) || {}; h.from = wd.from || ''; h.to = wd.to || ''; d.nums = { revTarget: '200', newTarget: '125' }; }
    if (t === 'T3') h.attendees = [...ctx.pms, ...ctx.mbs].join(', ');
    if (t === 'T4') { const rs = await adsBoxRows(ctx); d.rows.clients = rs.slice(0, 80).map((r) => ({ client: r.name, kind: r.group === 'new' ? 'new' : 'old', end: r.payDate || '' }));
      d.nums.existing = String(rs.filter((r) => r.group !== 'new').length || ''); }
    if (t === 'T5') { h.name = ctx.w.name; h.role = ctx.w.role; d.rows.kpi = P.KPI_DEFAULTS[ctx.w.role].map(([kpi, tg, tgSelf, wt]) => ({ kpi, target: String(ctx.selfRun ? tgSelf : tg), actual: '', weight: String(wt) })); }
    if (t === 'T6') { h.pm = ctx.w.pmName; const n = new Date(period + 'T00:00:00Z'); n.setUTCDate(n.getUTCDate() + 14); h.next = n.toISOString().slice(0, 10); }
    return d;
  }

  // the card: this period's state of each template
  api.get('/plans/status', wrap(async (req, res) => {
    const ctx = await context(req.user), day = today(), list = await PL.mine(ctx.w), templates = {};
    for (const id of P.ORDER) { const p = P.periodOf(P.DEFS[id].period, day); templates[id] = { period: p, done: list.some((r) => r.template === id && r.period === p) }; }
    res.json({ team: ctx.team, role: ctx.w.role, name: ctx.w.name, templates });
  }));
  api.get('/plans', wrap(async (req, res) => { const t = String(req.query.t || ''); if (t && !P.DEFS[t]) return res.status(400).json({ error: 'Unknown template.' }); res.json({ rows: await PL.mine(PL.who(req.user), t || null) }); }));
  api.get('/plans/:t/:period', wrap(async (req, res) => {
    try { const { t, period } = req.params; PL.check(t, period); const ctx = await context(req.user), f = await PL.get(ctx.w, t, period);
      res.json({ ...(f || {}), id: f ? f.id : null, data: f ? f.data : await prefill(ctx, t, period), clients: ['T1', 'T3', 'T4'].includes(t) ? await clientNames(ctx.w.pmId) : [] }); }
    catch (e) { fail(res, e); }
  }));
  api.put('/plans/:t/:period', wrap(async (req, res) => {
    try { const { t, period } = req.params, ctx = await context(req.user), by = req.user.actingBy ? req.user.actingBy.name : ctx.w.name;
      res.json(await PL.save(ctx.w, ctx.team, t, period, (req.body || {}).data, by)); }
    catch (e) { fail(res, e); }
  }));
  // ---- Admin: read only ----
  api.get('/admin/plans', adminOnly, wrap(async (req, res) => {
    try {
      const m = String(req.query.month || today().slice(0, 7)), forms = await PL.month(m), people = {};
      for (const f of forms) { const p = (people[f.owner_key] = people[f.owner_key] || { key: f.owner_key, name: f.owner_name, role: f.role, team: f.team, forms: [] }); p.forms.push(f); }
      // every PM in a team shows, even before their first form
      for (const t of (await getTeams()) || []) for (const u of (await db.allUsers()).filter((x) => (t.members || []).includes(x.fb_id))) if (!people['u:' + u.fb_id]) people['u:' + u.fb_id] = { key: 'u:' + u.fb_id, name: u.name, role: 'PM', team: t.name, forms: [] };
      res.json({ month: m, people: Object.values(people).sort((a, b) => String(a.team).localeCompare(String(b.team)) || (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'PM' ? -1 : 1)) });
    } catch (e) { fail(res, e); }
  }));
  api.get('/admin/plans/:id', adminOnly, wrap(async (req, res) => { const f = await PL.byId(req.params.id); if (!f) return res.status(404).json({ error: 'Not found.' }); res.json(f); }));
  api.put('/admin/plans/:id', adminOnly, (req, res) => res.status(403).json({ error: 'Read only — the PM or MB fills this form.' }));
};
