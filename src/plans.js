// «ផែនការ & Template» (owner, 16 Dec 2026): the 6 PM & MB action-plan templates T1–T6 — one saved form per person,
// template and period (month / ISO week / day). The definitions and the maths are shared with the browser:
// public/assets/plans.js. Nothing here sends a message to anyone.
const db = require('./db');
const P = require('../public/assets/plans.js');

let ready = null;
const ensure = () => (ready = ready || db.pool.query(`CREATE TABLE IF NOT EXISTS plan_forms (
    id         SERIAL PRIMARY KEY,
    owner_key  TEXT NOT NULL,            -- 'u:<fb_id>' a PM · 'b:<buyer id>' a media buyer
    owner_name TEXT NOT NULL DEFAULT '',
    role       TEXT NOT NULL DEFAULT 'PM',
    team       TEXT NOT NULL DEFAULT '',
    template   TEXT NOT NULL,            -- T1 … T6
    period     TEXT NOT NULL,            -- 2026-12 · 2026-W51 · 2026-12-16
    data       JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT NOT NULL DEFAULT '',
    UNIQUE (owner_key, template, period))`).then(() => db.pool.query('CREATE INDEX IF NOT EXISTS plan_forms_period ON plan_forms (template, period)')));

// owner, 16 Dec 2026 (07:51): «Admin fills T1–T6 as my meeting notes; PM & MB only see them». A form belongs to a team
// (T1–T4, T6) or, for T5 KPI, to one person in it (a PM 'u:<fb_id>' or a media buyer 'b:<buyer id>').
const keyOf = (t, team, person) => (t === 'T5' ? 'p:' + person : 'team:' + team);
function check(t, period) {
  const def = P.DEFS[t]; if (!def) { const e = new Error('Unknown template.'); e.status = 400; throw e; }
  if (!P.validPeriod(def.period, period)) { const e = new Error('Wrong period.'); e.status = 400; throw e; }
  return def;
}
const row = (r) => r && { id: r.id, owner_key: r.owner_key, owner_name: r.owner_name, role: r.role, team: r.team, template: r.template, period: r.period, data: r.data, updated_at: r.updated_at, updated_by: r.updated_by };

async function get(key, t, period) { await ensure(); check(t, period); return row((await db.pool.query('SELECT * FROM plan_forms WHERE owner_key=$1 AND template=$2 AND period=$3', [key, t, period])).rows[0]); }
async function list(keys, t) { await ensure(); return (await db.pool.query('SELECT id, owner_key, template, period, updated_at, updated_by FROM plan_forms WHERE owner_key = ANY($1) AND ($2::text IS NULL OR template=$2) ORDER BY period DESC LIMIT 300', [keys, t || null])).rows; }
async function save(key, meta, t, period, data, by) {
  await ensure(); check(t, period);
  const clean = P.clean(t, data);
  if (JSON.stringify(clean).length > 40000) { const e = new Error('Too long.'); e.status = 413; throw e; }
  const r = await db.pool.query(`INSERT INTO plan_forms (owner_key, owner_name, role, team, template, period, data, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (owner_key, template, period) DO UPDATE SET data=EXCLUDED.data, owner_name=EXCLUDED.owner_name, role=EXCLUDED.role, team=EXCLUDED.team, updated_at=now(), updated_by=EXCLUDED.updated_by RETURNING *`,
  [key, meta.name || '', meta.role || 'TEAM', meta.team || '', t, period, clean, by || '']);
  return row(r.rows[0]);
}

// Admin: everyone's forms that fall in one month (T2 weeks that start in it, T3/T6 days in it), newest first, with the maths
async function month(m) {
  await ensure(); if (!P.validPeriod('month', m)) { const e = new Error('Wrong month.'); e.status = 400; throw e; }
  const rs = (await db.pool.query(`SELECT id, owner_key, owner_name, role, team, template, period, data, updated_at FROM plan_forms
    WHERE period = $1 OR period LIKE $2 OR (template = 'T2' AND period LIKE $3) ORDER BY period DESC, updated_at DESC`, [m, m + '-%', m.slice(0, 4) + '-W%'])).rows;
  return rs.filter((r) => r.template !== 'T2' || (P.weekDays(r.period) || {}).from.slice(0, 7) === m)
    .map((r) => ({ id: r.id, owner_key: r.owner_key, owner_name: r.owner_name, role: r.role, team: r.team, template: r.template, period: r.period, updated_at: r.updated_at, summary: P.calc(r.template, r.data).summary }));
}
async function byId(id) { await ensure(); return row((await db.pool.query('SELECT * FROM plan_forms WHERE id=$1', [Number(id) || 0])).rows[0]); }

module.exports = { ensure, keyOf, check, get, list, save, month, byId, P };
