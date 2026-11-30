// Break-even cost per order (src/cpoMax.js): read all for this workspace, set one client's.
const db = require('../db');
const cpoMax = require('../cpoMax');

module.exports = function mountCpoMax(api, { wrap }) {
  api.get('/cpo-max', wrap(async (req, res) => res.json(await cpoMax.all(req.user.fb_id))));
  api.put('/clients/:id/cpo-max', wrap(async (req, res) => {
    if (!(await db.ownsClient(req.user.fb_id, Number(req.params.id)))) return res.status(404).json({ error: 'Client not found.' });
    const b = req.body || {};
    if (b.value != null && b.value !== '' && !cpoMax.clean(b.value)) return res.status(400).json({ error: 'Type the break-even cost per order in dollars, e.g. 3 or 2.50.' });
    res.json({ value: await cpoMax.set(req.user.fb_id, req.params.id, b.value) });
  }));
};
