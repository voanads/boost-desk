// «ស្ថានភាពភ្ញៀវ PM» (owner (Vannak), 11 Dec 2026): every PM's ADS BOX customers with priority, the work done for them
// and the PM's notes. Owner / OM only (Admin). See src/pmClients.js.
const PMC = require('../pmClients');

module.exports = function mountPmClients(api, deps) {
  const { adminOnly, wrap } = deps;
  // ---- the PM's own page (owner, 11 Dec 2026: «add it for PMs») — /projectmanager «ភ្ញៀវរបស់ខ្ញុំ» ----
  const me = (req) => ({ fbId: req.user.fb_id, name: req.user.name });
  const noBuyer = (req, res, next) => (req.user.buyer ? res.status(403).json({ error: 'For Project Managers.' }) : next());
  // a media buyer works in their PM's account: they see the same list and can write notes too (owner, 13 Dec 2026)
  api.get('/pm-clients', wrap(async (req, res) => res.json(await PMC.view({ pm: me(req) }))));
  api.put('/pm-clients/note', wrap(async (req, res) => {
    const b = req.body || {};
    if (!(await PMC.ownsKey(me(req), b.key))) return res.status(404).json({ error: 'This customer is not on your list.' });
    const by = req.user.buyer ? `${req.user.buyer.name} (MB)` : req.user.actingBy ? req.user.actingBy.name : req.user.name;
    try { res.json(await PMC.saveNote(b.key, b, by, { quiet: !!req.user.actingBy })); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
  api.post('/pm-clients/link', noBuyer, wrap(async (req, res) => {
    const b = req.body || {};
    if (!(await PMC.ownsKey(me(req), b.key))) return res.status(404).json({ error: 'This customer is not on your list.' });
    try { await PMC.link(req.user.fb_id, b.key, b.clientId); } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
    res.json(await PMC.view({ pm: me(req) }));
  }));
  // «ផ្ដាច់»: only the PM's own client
  api.post('/pm-clients/unlink', noBuyer, wrap(async (req, res) => {
    try { await PMC.unlink(req.user.fb_id, (req.body || {}).clientId); } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
    res.json(await PMC.view({ pm: me(req) }));
  }));
  // ---- owner / OM: every PM ----
  api.post('/admin/pm-clients/unlink', adminOnly, wrap(async (req, res) => {
    try { await PMC.unlinkAny((req.body || {}).clientId); } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
    res.json(await PMC.view());
  }));
  api.post('/admin/pm-clients/link', adminOnly, wrap(async (req, res) => {
    const b = req.body || {}, last = await require('../db').getSetting('pmClients', null);
    if (!((last && last.rows) || []).some((r) => PMC.noteKey(r) === b.key)) return res.status(404).json({ error: 'Unknown customer.' });
    try { await PMC.linkAny(b.key, b.clientId); } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
    res.json(await PMC.view());
  }));
  api.get('/admin/pm-clients', adminOnly, wrap(async (req, res) => res.json(await PMC.view())));
  // «⟳ ទាញពី ADS BOX»: pull now, then the page again
  api.post('/admin/pm-clients/refresh', adminOnly, wrap(async (req, res) => {
    try { await PMC.pull(); } catch (e) { return res.status(502).json({ error: e.message }); }
    res.json(await PMC.view());
  }));
  api.put('/admin/pm-clients/note', adminOnly, wrap(async (req, res) => {
    const b = req.body || {};
    try { res.json(await PMC.saveNote(b.key, b, req.user.buyer ? req.user.buyer.name : req.user.name, { quiet: true })); } // a leader's own edit
    catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
  // «✋ ខ្ញុំនឹងជួយ» (owner, 13 Dec 2026): a leader takes a PM's help request
  api.post('/admin/pm-clients/ack', adminOnly, wrap(async (req, res) => {
    try { res.json(await PMC.ackHelp((req.body || {}).key, req.user.name)); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
};
