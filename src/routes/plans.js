// «ផែនការ & Template» routes. Owner, 16 Dec 2026 (07:51): the owner / COO fills T1–T6 in Admin as the meeting notes
// of each team; PMs and media buyers only read what was agreed (their team's forms, and their own T5 KPI).
// Pre-fill comes from the teams, the media buyers, the client lists and the ADS BOX list already in Boost Desk.
// Nothing here sends a message to anyone.
const PL = require('../plans');
const db = require('../db');
const { P } = PL;

module.exports = function mountPlans(api, deps) {
  const { adminOnly, getTeams, MB, roleMap, wrap } = deps;
  const fail = (res, e) => res.status(e.status || 500).json({ error: e.message });
  const today = () => require('../sync').todayIn();

  // every team: { name, pmIds, pms, mbs: [{ id, name }], people: [{ key, name, role }], selfRun }
  const LEADER_SEATS = ['CEO', 'CMO', 'COO'];
  async function allTeams() {
    const teams = (await getTeams()) || [], users = await db.allUsers(), roles = (await roleMap()) || {};
    let buyers = []; try { buyers = await MB().all(); } catch (_) {}
    const out = [], used = new Set();
    const make = (name, ids) => { ids.forEach((id) => used.add(id));
      const pms = users.filter((u) => ids.includes(u.fb_id)), mbs = buyers.filter((b) => ids.includes(b.addedById) || pms.some((u) => u.name === b.addedBy)).map((b) => ({ id: b.id, name: b.name }));
      return { name, pmIds: ids, pms: pms.map((u) => u.name), mbs, selfRun: pms.some((u) => P.SELF_RUN.includes(u.name)),
        people: [...pms.map((u) => ({ key: 'u:' + u.fb_id, name: u.name, role: 'PM' })), ...mbs.map((b) => ({ key: 'b:' + b.id, name: b.name, role: 'MB' }))] }; };
    for (const t of teams) if ((t.members || []).length) out.push(make(t.name, t.members));
    for (const u of users) if (roles[u.fb_id] === 'pm' && !used.has(u.fb_id)) out.push(make(u.name, [u.fb_id])); // a PM with no team yet
    // leader seats (CEO, CMO, COO) are not PM teams: only the 7 PM teams get T1–T6
    return out.filter((t) => !LEADER_SEATS.includes(String(t.name).trim().toUpperCase())).sort((a, b) => a.name.localeCompare(b.name));
  }
  const teamOfUser = async (user) => (await allTeams()).find((t) => t.pmIds.includes(user.fb_id)) || null;
  async function clientNames(team) { const out = new Set(); for (const id of team.pmIds) { try { for (const c of await db.listClients(id)) if (!c.archived) out.add(c.name); } catch (_) {} } return [...out].slice(0, 400); }
  async function adsBoxRows(team) { const out = []; for (const id of team.pmIds) { try { const u = (await db.allUsers()).find((x) => x.fb_id === id); out.push(...(((await require('../pmClients').view({ pm: { fbId: id, name: u ? u.name : '' } })).rows) || []).filter((r) => r.code)); } catch (_) {} } return out; }
  // a blank form, filled with what Boost Desk already knows about the team (and the person, for T5)
  async function prefill(team, t, period, person) {
    const d = { head: {}, nums: {}, grid: {}, rows: {}, lists: {} }, h = d.head, def = P.DEFS[t];
    if ((def.head || []).some((x) => x[0] === 'team')) h.team = team.name;
    if (t === 'T1') { h.pm = team.pms.join(' + '); h.mb = team.mbs.map((b) => b.name).join(', ');
      d.grid = { renew: { target: team.selfRun ? '2000' : '3000' }, new: { target: team.selfRun ? '500' : '800' }, ret: { target: '90' }, eff: { target: '95' } }; }
    if (t === 'T2') { const wd = P.weekDays(period) || {}; h.from = wd.from || ''; h.to = wd.to || ''; d.nums = { revTarget: '200', newTarget: '125' }; }
    if (t === 'T3') h.attendees = [...team.pms, ...team.mbs.map((b) => b.name)].join(', ');
    if (t === 'T4') { const rs = await adsBoxRows(team); d.rows.clients = rs.slice(0, 80).map((r) => ({ client: r.name, kind: r.group === 'new' ? 'new' : 'old', end: r.payDate || '' }));
      d.nums.existing = String(rs.filter((r) => r.group !== 'new').length || ''); }
    if (t === 'T5' && person) { h.name = person.name; h.role = person.role; d.rows.kpi = P.KPI_DEFAULTS[person.role].map(([kpi, tg, tgSelf, wt]) => ({ kpi, target: String(team.selfRun ? tgSelf : tg), actual: '', weight: String(wt) })); }
    if (t === 'T6') { h.pm = team.pms.join(' + '); const n = new Date(period + 'T00:00:00Z'); n.setUTCDate(n.getUTCDate() + 14); h.next = n.toISOString().slice(0, 10); }
    return d;
  }

  // ---- PM / media buyer: read only — their team's forms and their own T5 ----
  const myKeys = (user, team) => [team ? PL.keyOf('T1', team.name) : null, PL.keyOf('T5', '', user.buyer ? 'b:' + user.buyer.id : 'u:' + user.fb_id)].filter(Boolean);
  api.get('/plans/status', wrap(async (req, res) => {
    const team = await teamOfUser(req.user), keys = myKeys(req.user, team), rows = await PL.list(keys), day = today(), templates = {};
    for (const id of P.ORDER) { const cur = P.periodOf(P.DEFS[id].period, day), all = rows.filter((r) => r.template === id); templates[id] = { period: cur, done: all.some((r) => r.period === cur), last: all[0] ? all[0].period : null, count: all.length }; }
    res.json({ team: team ? team.name : '', role: req.user.buyer ? 'MB' : 'PM', templates, readOnly: true });
  }));
  api.get('/plans', wrap(async (req, res) => { const t = String(req.query.t || ''); if (t && !P.DEFS[t]) return res.status(400).json({ error: 'Unknown template.' });
    const team = await teamOfUser(req.user); res.json({ rows: await PL.list(myKeys(req.user, team), t || null) }); }));
  api.get('/plans/:t/:period', wrap(async (req, res) => {
    try { const { t, period } = req.params; PL.check(t, period); const team = await teamOfUser(req.user);
      const key = t === 'T5' ? myKeys(req.user, null)[0] : team ? PL.keyOf(t, team.name) : null, f = key ? await PL.get(key, t, period) : null;
      res.json(f ? { ...f, readOnly: true } : { id: null, data: null, readOnly: true }); }
    catch (e) { fail(res, e); }
  }));
  api.put('/plans/:t/:period', (req, res) => res.status(403).json({ error: 'មើលប៉ុណ្ណោះ — Admin ជាអ្នកកត់ត្រា។' }));

  // ---- Admin: fills every team's forms ----
  api.get('/admin/plans/teams', adminOnly, wrap(async (req, res) => res.json({ teams: (await allTeams()).map(({ name, pms, mbs, people }) => ({ name, pms, mbs: mbs.map((b) => b.name), people })) })));
  const pick = async (q) => { const teams = await allTeams(), team = teams.find((x) => x.name === String(q.team || '')); if (!team) { const e = new Error('Pick a team.'); e.status = 400; throw e; }
    const person = q.person ? team.people.find((p) => p.key === String(q.person)) : null; return { team, person }; };
  api.get('/admin/plans', adminOnly, wrap(async (req, res) => {
    try { const m = String(req.query.month || today().slice(0, 7)), forms = await PL.month(m), teams = await allTeams();
      res.json({ month: m, teams: teams.map((t) => ({ name: t.name, pms: t.pms, people: t.people, forms: forms.filter((f) => f.owner_key === PL.keyOf('T1', t.name) || t.people.some((p) => f.owner_key === PL.keyOf('T5', '', p.key))) })) }); }
    catch (e) { fail(res, e); }
  }));
  api.get('/admin/plans/form/:t/:period', adminOnly, wrap(async (req, res) => {
    try { const { t, period } = req.params; PL.check(t, period); const { team, person } = await pick(req.query);
      if (t === 'T5' && !person) return res.json({ id: null, data: null, people: team.people, needPerson: true });
      const key = PL.keyOf(t, team.name, person && person.key), f = await PL.get(key, t, period);
      const list = await PL.list([key], t);
      res.json({ ...(f || {}), id: f ? f.id : null, data: f ? f.data : await prefill(team, t, period, person), saved: list, people: team.people, clients: ['T1', 'T3', 'T4'].includes(t) ? await clientNames(team) : [] }); }
    catch (e) { fail(res, e); }
  }));
  api.put('/admin/plans/form/:t/:period', adminOnly, wrap(async (req, res) => {
    try { const { t, period } = req.params; PL.check(t, period); const { team, person } = await pick(req.query);
      if (t === 'T5' && !person) return res.status(400).json({ error: 'Pick a person.' });
      const key = PL.keyOf(t, team.name, person && person.key), meta = t === 'T5' ? { name: person.name, role: person.role, team: team.name } : { name: team.name, role: 'TEAM', team: team.name };
      res.json(await PL.save(key, meta, t, period, (req.body || {}).data, req.user.actingBy ? req.user.actingBy.name : req.user.name)); }
    catch (e) { fail(res, e); }
  }));
  api.get('/admin/plans/:id', adminOnly, wrap(async (req, res) => { const f = await PL.byId(req.params.id); if (!f) return res.status(404).json({ error: 'Not found.' }); res.json(f); }));
};
