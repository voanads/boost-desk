// 📣 New offers to clients — admin website (src/broadcast.js does the work). Admins only; nothing is sent without a tap.
const broadcast = require('../broadcast');
const db = require('../db');

module.exports = function mount(api, { adminOnly, wrap }) {
  api.get('/admin/offers', adminOnly, wrap(async (req, res) => {
    const people = [];
    for (const u of await db.allUsers()) { const c = await db.getUserSetting(u.fb_id, 'tgChat', null); if (c && c.id) people.push({ id: u.fb_id, name: u.name }); }
    res.json({ targets: await broadcast.targets(), log: await broadcast.log(), running: broadcast.status(), people, me: req.user && req.user.fb_id });
  }));
  api.post('/admin/offers/test', adminOnly, wrap(async (req, res) => res.json(await broadcast.test(req.body || {}))));
  api.post('/admin/offers/send', adminOnly, wrap(async (req, res) => {
    const b = req.body || {};
    if (b.confirm !== 'SEND') return res.status(400).json({ error: 'Confirm the send first.' });
    res.json(await broadcast.start({ text: b.text, image: b.image, clientIds: b.clientIds, by: { id: req.user.fb_id, name: req.user.name } }));
  }));
  api.get('/admin/offers/status', adminOnly, wrap(async (req, res) => res.json({ running: broadcast.status() })));
};
