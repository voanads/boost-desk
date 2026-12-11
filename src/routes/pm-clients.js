// «ស្ថានភាពភ្ញៀវ PM» (owner (Vannak), 11 Dec 2026): every PM's ADS BOX customers with priority, the work done for them
// and the PM's notes. Owner / OM only (Admin). See src/pmClients.js.
const PMC = require('../pmClients');

module.exports = function mountPmClients(api, deps) {
  const { adminOnly, wrap } = deps;
  api.get('/admin/pm-clients', adminOnly, wrap(async (req, res) => res.json(await PMC.view())));
  // «⟳ ទាញពី ADS BOX»: pull now, then the page again
  api.post('/admin/pm-clients/refresh', adminOnly, wrap(async (req, res) => {
    try { await PMC.pull(); } catch (e) { return res.status(502).json({ error: e.message }); }
    res.json(await PMC.view());
  }));
  api.put('/admin/pm-clients/note', adminOnly, wrap(async (req, res) => {
    const b = req.body || {};
    try { res.json(await PMC.saveNote(b.key, b, req.user.buyer ? req.user.buyer.name : req.user.name)); }
    catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
};
