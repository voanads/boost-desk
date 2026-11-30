// Break-even cost per order per client (owner's survey answer, 27 Nov 2026): "client A boosts with a CPO of $3 to break
// even — above $3 is a loss". The PM sets it once on the client; the Cost per order box then shows above / under it, and
// yesterday's full day above it becomes a to-do (and "to watch"). Kept in one user setting per workspace:
//   cpoMax = { "<clientId>": 3, ... }
const db = { get: (...a) => require('./db').getUserSetting(...a), set: (...a) => require('./db').setUserSetting(...a) };

const MIN_SPEND = 5; // a day with less spend than this says too little to judge
const clean = (v) => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) && n > 0 && n <= 10000 ? n : null; };
async function all(owner) { const m = (await db.get(owner, 'cpoMax', null)) || {}; const out = {}; for (const [k, v] of Object.entries(m)) { const n = clean(v); if (n && /^\d+$/.test(k)) out[k] = n; } return out; }
async function set(owner, clientId, value) {
  const m = await all(owner), n = clean(value), id = String(Number(clientId));
  if (n) m[id] = n; else delete m[id];
  await db.set(owner, 'cpoMax', m);
  return n;
}
// One client's day judged against its break-even: null when there is nothing to say.
function judge(max, spend, orders, ordSpend) {
  if (!max || !(spend >= MIN_SPEND)) return null;
  if (!(orders > 0)) return spend >= max * 3 ? { kind: 'none', spend } : null; // spent three orders' worth and got none
  const cpo = Math.round(((ordSpend != null ? ordSpend : spend) / orders) * 100) / 100;
  return cpo > max ? { kind: 'over', cpo, pct: Math.round((cpo - max) / max * 100) } : null;
}
module.exports = { all, set, judge, clean, MIN_SPEND };
