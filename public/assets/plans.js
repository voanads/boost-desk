/* global module */
// «ផែនការ & Template» (owner, 16 Dec 2026): the 6 PM & MB action-plan templates T1–T6.
// One file for both sides: the template definitions and the maths (also required by the server: src/plans.js),
// and in the browser the card, the fillable forms and the read-only view (window.Plans).
(function (root) {
  'use strict';
  const SELF_RUN = ['Eng Khunmeng', 'Van Socheat']; // self-run teams: lower monthly targets (T1)
  const YN = [['', '–'], ['yes', 'បាទ/ចាស'], ['no', 'ទេ']];
  const DEFS = {
    T1: { id: 'T1', title: 'ផែនការក្រុមប្រចាំខែ', who: 'pm', period: 'month', when: 'PM បំពេញដើមខែ · ពិនិត្យថ្ងៃទី 5',
      head: [['team', 'ក្រុម'], ['pm', 'PM'], ['mb', 'MB']],
      grid: { key: 'kpi', title: 'គោលដៅខែនេះ', cols: [['target', 'គោលដៅ'], ['w1', 'សប្ដាហ៍ 1'], ['w2', 'សប្ដាហ៍ 2'], ['w3', 'សប្ដាហ៍ 3'], ['w4', 'សប្ដាហ៍ 4'], ['result', 'លទ្ធផល']],
        rows: [['renew', 'ចំណូលបន្តសេវា (Renewal)', '$'], ['new', 'ចំណូលភ្ញៀវថ្មី', '$'], ['ret', 'អត្រារក្សាភ្ញៀវ (Retention)', '%'], ['eff', 'ដោះស្រាយបញ្ហាក្នុងថ្ងៃ (ប្រសិទ្ធភាព)', '%']] },
      lists: [{ key: 'actions', title: 'សកម្មភាពសំខាន់ៗ ៣ ខែនេះ', n: 3 }],
      rows: [{ key: 'watch', title: 'ភ្ញៀវ ៣ ត្រូវតាមដាន', min: 3, max: 3, cols: [['client', 'ភ្ញៀវ', 'client'], ['reason', 'មូលហេតុ', 'text']] }] },
    T2: { id: 'T2', title: 'ផែនការសប្ដាហ៍', who: 'pm', period: 'week', when: 'ថ្ងៃច័ន្ទ 1:30 · ពិនិត្យថ្ងៃសុក្រ 4:00',
      head: [['team', 'ក្រុម'], ['from', 'ពីថ្ងៃ', 'date'], ['to', 'ដល់ថ្ងៃ', 'date']],
      nums: [['revTarget', 'គោលដៅចំណូលសប្ដាហ៍ ($)'], ['revActual', 'ចំណូលពិត ($)'], ['newTarget', 'គោលដៅភ្ញៀវថ្មីសប្ដាហ៍ ($)'], ['newActual', 'ភ្ញៀវថ្មីពិត ($)']],
      rows: [{ key: 'tasks', title: 'សកម្មភាពសប្ដាហ៍នេះ', min: 3, max: 5, cols: [['action', 'សកម្មភាព', 'text'], ['owner', 'អ្នកទទួលខុសត្រូវ', 'text'], ['due', 'ថ្ងៃកំណត់', 'date'], ['status', 'ស្ថានភាព', 'sel', [['', '–'], ['done', 'រួច'], ['not', 'មិនទាន់']]]] }] },
    T3: { id: 'T3', title: 'កំណត់ត្រាប្រជុំ 1:15', who: 'pm', period: 'day', when: '15 នាទី រៀងរាល់ថ្ងៃ',
      head: [['team', 'ក្រុម'], ['attendees', 'អ្នកចូលរួម']],
      rows: [{ key: 'issues', title: 'បញ្ហា', min: 1, max: 6, cols: [['issue', 'បញ្ហា', 'text'], ['client', 'ភ្ញៀវ', 'client'], ['fixer', 'អ្នកដោះស្រាយ', 'text'], ['closeBy', 'បិទមុន', 'text', '21:00'], ['closed', 'បិទក្នុងថ្ងៃ?', 'sel', YN]] }] },
    T4: { id: 'T4', title: 'តាមដានភ្ញៀវបន្ត', who: 'pm', period: 'month', when: 'ផ្ដល់ការបន្តថ្ងៃទី 20–25',
      head: [['team', 'ក្រុម']], nums: [['existing', 'ភ្ញៀវចាស់ខែនេះ'], ['renewed', 'ភ្ញៀវបានបន្ត']],
      rows: [{ key: 'clients', title: 'ភ្ញៀវ', min: 1, max: 80, cols: [['client', 'ភ្ញៀវ', 'client'], ['kind', 'ថ្មី/ចាស់', 'sel', [['', '–'], ['new', 'ថ្មី'], ['old', 'ចាស់']]], ['end', 'ថ្ងៃផុតកញ្ចប់', 'date'], ['weekly', 'Report សប្ដាហ៍', 'check'], ['offer', 'ផ្ដល់បន្ត 20–25', 'check'], ['pkg3', 'កញ្ចប់ 3 ខែ', 'check'], ['result', 'លទ្ធផល', 'sel', [['', '–'], ['renew', 'បន្ត'], ['hesitant', 'ស្ទាក់ស្ទើរ'], ['stop', 'ឈប់']]], ['note', 'មូលហេតុ / ចំណាំ', 'text']] }],
      tips: ['ភ្ញៀវស្ទាក់ស្ទើរ៖ ហៅទូរស័ព្ទក្នុង 48 ម៉ោង', 'ភ្ញៀវឈប់៖ កត់មូលហេតុ ហើយទាក់ទងវិញក្រោយ 30 ថ្ងៃ'] },
    T5: { id: 'T5', title: 'KPI ប្រចាំខែ', who: 'both', period: 'month', when: 'PM ឬ MB បំពេញ · COO ពិនិត្យថ្ងៃទី 5',
      head: [['name', 'ឈ្មោះ'], ['role', 'តួនាទី', 'sel', [['PM', 'PM'], ['MB', 'MB']]], ['team', 'ក្រុម']],
      rows: [{ key: 'kpi', title: 'KPI (ទម្ងន់សរុប 100%)', min: 6, max: 6, cols: [['kpi', 'KPI', 'text'], ['target', 'គោលដៅ', 'num'], ['actual', 'ពិត', 'num'], ['weight', 'ទម្ងន់ %', 'num']] }] },
    T6: { id: 'T6', title: 'ប្រជុំ 1:1 COO + PM', who: 'pm', period: 'day', when: '20 នាទី · រៀងរាល់ 2 សប្ដាហ៍',
      head: [['pm', 'PM'], ['team', 'ក្រុម'], ['next', 'ប្រជុំបន្ទាប់', 'date']],
      lists: [{ key: 'good', title: 'អ្វីដែលល្អ', n: 3 }, { key: 'missed', title: 'KPI មិនសម្រេច និងមូលហេតុ', n: 3 }, { key: 'fix', title: 'សកម្មភាពកែ 2 សប្ដាហ៍ខាងមុខ', n: 3 }, { key: 'help', title: 'ជំនួយពី COO', n: 3 }] },
  };
  const ORDER = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];
  // T5 rows from the leadership deck «KPI PM / KPI MB» (targets: CEO; (…) = self-run team; weights total 100%)
  const KPI_DEFAULTS = {
    PM: [['ចំណូលភ្ញៀវបន្ត ($)', 3000, 2000, 30], ['អត្រារក្សាអតិថិជន (%)', 90, 90, 20], ['ចំណូលភ្ញៀវថ្មី ($)', 800, 500, 15], ['ដោះស្រាយបញ្ហាក្នុងថ្ងៃ (%)', 95, 95, 15], ['សេវាភ្ញៀវតាមដំណាក់កាល (%)', 100, 100, 10], ['មកធ្វើការទាន់ម៉ោង 1:00 (%)', 95, 95, 10]],
    MB: [['មកធ្វើការទាន់ម៉ោង 8:00 (%)', 95, 95, 15], ['ការងារបញ្ចប់ទាន់ពេល (%)', 95, 95, 20], ['រកឃើញបញ្ហាមុនភ្ញៀវ (%)', 90, 90, 20], ['វីដេអូជូនភ្ញៀវ (% ភ្ញៀវមានវីដេអូ)', 100, 100, 20], ['អត្រារក្សាអតិថិជន ក្រុម (%)', 90, 90, 15], ['ចំណូលភ្ញៀវថ្មី ក្រុម ($)', 800, 500, 10]],
  };

  // ---- periods: month 2026-12 · ISO week 2026-W51 · day 2026-12-16 ----
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  function weekOf(day) { const d = new Date(day + 'T00:00:00Z'), wd = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - wd + 3); const y = d.getUTCFullYear(), jan4 = new Date(Date.UTC(y, 0, 4)); const w = 1 + Math.round(((d - jan4) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7); return `${y}-W${pad(w)}`; }
  function weekDays(wk) { const m = /^(\d{4})-W(\d{2})$/.exec(wk); if (!m) return null; const jan4 = new Date(Date.UTC(+m[1], 0, 4)), mon = new Date(jan4); mon.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (+m[2] - 1) * 7); const fri = new Date(mon); fri.setUTCDate(mon.getUTCDate() + 4); return { from: isoDay(mon), to: isoDay(fri) }; }
  function periodOf(kind, day) { return kind === 'month' ? day.slice(0, 7) : kind === 'week' ? weekOf(day) : day; }
  function validPeriod(kind, p) {
    const s = String(p || '');
    if (kind === 'month') return /^20\d{2}-(0[1-9]|1[0-2])$/.test(s);
    if (kind === 'week') return /^20\d{2}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(s);
    return /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) && !isNaN(Date.parse(s));
  }
  function periodLabel(kind, p) { if (kind === 'week') { const w = weekDays(p); return w ? `សប្ដាហ៍ ${Number(p.slice(6))} · ${w.from.slice(5)} → ${w.to.slice(5)}` : p; } return p; }

  // ---- maths: % achieved, colours, T3 / T4 / T5 summaries ----
  const num = (v) => { const t = String(v == null ? '' : v).replace(/[$,%\s]/g, ''); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
  const pctOf = (a, t) => { const x = num(a), y = num(t); return x == null || !y ? null : Math.round(x / y * 1000) / 10; };
  const tone = (p) => (p == null ? '' : p >= 100 ? 'ok' : p >= 80 ? 'warn' : 'bad');
  function calc(id, data) {
    const d = data || {}, out = { pct: {}, summary: [] }, rows = (k) => ((d.rows || {})[k] || []).filter((r) => r && Object.values(r).some((v) => v !== '' && v != null && v !== false));
    if (id === 'T1') { for (const [k, label] of DEFS.T1.grid.rows) { const g = (d.grid || {})[k] || {}; const p = pctOf(g.result, g.target); out.pct[k] = p; out.summary.push({ label, pct: p }); } }
    if (id === 'T2') { const t = rows('tasks'); out.summary.push({ label: 'សកម្មភាពរួច', value: `${t.filter((r) => r.status === 'done').length} / ${t.length}`, pct: t.length ? Math.round(t.filter((r) => r.status === 'done').length / t.length * 100) : null });
      const n = d.nums || {}; out.summary.push({ label: 'ចំណូលសប្ដាហ៍', pct: pctOf(n.revActual, n.revTarget) }, { label: 'ភ្ញៀវថ្មីសប្ដាហ៍', pct: pctOf(n.newActual, n.newTarget) }); }
    if (id === 'T3') { const t = rows('issues'), c = t.filter((r) => r.closed === 'yes').length; out.summary.push({ label: 'បិទក្នុងថ្ងៃ', value: `${c} / ${t.length}`, pct: t.length ? Math.round(c / t.length * 100) : null }); }
    if (id === 'T4') { const n = d.nums || {}; out.summary.push({ label: 'Retention', value: `${num(n.renewed) || 0} / ${num(n.existing) || 0}`, pct: pctOf(n.renewed, n.existing) }); }
    if (id === 'T5') { let w = 0, s = 0; for (const [i, r] of ((d.rows || {}).kpi || []).entries()) { const p = pctOf(r && r.actual, r && r.target), wt = num(r && r.weight) || 0; out.pct['kpi.' + i] = p; w += wt; if (p != null) s += p * wt / 100; }
      out.weight = w; out.summary.push({ label: 'ពិន្ទុសរុប', value: `${Math.round(s * 10) / 10}`, pct: w ? Math.round(s * 10) / 10 : null }, { label: 'ទម្ងន់សរុប', value: `${w}%`, warn: w !== 100 }); }
    return out;
  }
  // a saved form keeps only the fields of its template, as short text
  function clean(id, data) {
    const def = DEFS[id], d = data || {}, s = (v, n) => String(v == null ? '' : v).slice(0, n || 300), out = { head: {}, nums: {}, grid: {}, rows: {}, lists: {} };
    for (const [k] of def.head || []) out.head[k] = s((d.head || {})[k], 120);
    for (const [k] of def.nums || []) out.nums[k] = s((d.nums || {})[k], 20);
    if (def.grid) for (const [rk] of def.grid.rows) { out.grid[rk] = {}; for (const [ck] of def.grid.cols) out.grid[rk][ck] = s(((d.grid || {})[rk] || {})[ck], 20); }
    for (const r of def.rows || []) out.rows[r.key] = ((d.rows || {})[r.key] || []).slice(0, r.max).map((x) => { const o = {}; for (const [ck, , type] of r.cols) o[ck] = type === 'check' ? !!(x && x[ck]) : s(x && x[ck]); return o; });
    for (const l of def.lists || []) out.lists[l.key] = ((d.lists || {})[l.key] || []).slice(0, l.n).map((v) => s(v, 400));
    return out;
  }
  const api = { DEFS, ORDER, SELF_RUN, KPI_DEFAULTS, weekOf, weekDays, periodOf, validPeriod, periodLabel, pctOf, tone, calc, clean };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ======================= browser: the card, the forms, the read-only view =======================
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const today = () => { const d = new Date(Date.now() + 7 * 36e5); return d.toISOString().slice(0, 10); }; // Phnom Penh
  async function call(url, opts) { const r = await fetch('/api' + url, { method: (opts && opts.method) || 'GET', headers: { 'Content-Type': 'application/json' }, body: opts && opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j; }
  const pctHtml = (p) => (p == null ? '<span class="pl-pct">–</span>' : `<span class="pl-pct ${tone(p)}">${p}%</span>`);
  const summaryHtml = (id, data) => calc(id, data).summary.map((x) => `<span class="pl-sum${x.warn ? ' warn' : ''}"><span>${esc(x.label)}</span>${x.value ? `<b>${esc(x.value)}</b>` : ''}${x.pct !== undefined && x.label !== 'ទម្ងន់សរុប' ? pctHtml(x.pct) : ''}</span>`).join('');

  function field(name, value, type, opts, ro, list) {
    if (ro) return `<span class="pl-ro">${type === 'check' ? (value ? '✓' : '–') : type === 'sel' ? esc(((opts || []).find((o) => o[0] === value) || ['', value || '–'])[1]) : esc(value || '–')}</span>`;
    if (type === 'sel') return `<select data-f="${name}">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    if (type === 'check') return `<input type="checkbox" data-f="${name}"${value ? ' checked' : ''}>`;
    if (type === 'date') return `<input type="date" data-f="${name}" value="${esc(value)}">`;
    if (type === 'num') return `<input type="text" inputmode="decimal" data-f="${name}" value="${esc(value)}" maxlength="20">`;
    return `<input type="text" data-f="${name}" value="${esc(value)}" maxlength="300"${list ? ` list="${list}"` : ''}>`;
  }
  // the form, filled (data) and laid out; ro = read-only (Admin)
  function formHtml(id, data, ro, clients) {
    const def = DEFS[id], d = data || {}, c = calc(id, d), cl = clients && clients.length ? 'plClients' : '';
    let h = `<datalist id="plClients">${(clients || []).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
    h += `<div class="pl-head">${(def.head || []).map(([k, l, t, o]) => `<label><span>${esc(l)}</span>${field('head.' + k, (d.head || {})[k] || '', t || 'text', o, ro)}</label>`).join('')}${(def.nums || []).map(([k, l]) => `<label><span>${esc(l)}</span>${field('nums.' + k, (d.nums || {})[k] || '', 'num', null, ro)}</label>`).join('')}</div>`;
    if (def.grid) {
      const g = def.grid;
      h += `<section class="pl-sec"><h3>${esc(g.title)}</h3><div class="pl-tw"><table class="pl-t"><thead><tr><th scope="col">KPI</th>${g.cols.map(([, l]) => `<th scope="col">${esc(l)}</th>`).join('')}<th scope="col">%</th></tr></thead><tbody>${g.rows.map(([rk, rl, u]) => `<tr><th scope="row">${esc(rl)} <small>(${u})</small></th>${g.cols.map(([ck]) => `<td>${field(`grid.${rk}.${ck}`, ((d.grid || {})[rk] || {})[ck] || '', 'num', null, ro)}</td>`).join('')}<td>${pctHtml(c.pct[rk])}</td></tr>`).join('')}</tbody></table></div></section>`;
    }
    for (const r of def.rows || []) {
      const items = ((d.rows || {})[r.key] || []).slice(); while (items.length < r.min) items.push({});
      const t5 = id === 'T5';
      h += `<section class="pl-sec"><h3>${esc(r.title)}</h3><div class="pl-tw"><table class="pl-t" data-rows="${r.key}"><thead><tr><th scope="col">#</th>${r.cols.map(([, l]) => `<th scope="col">${esc(l)}</th>`).join('')}${t5 ? '<th scope="col">%</th><th scope="col">ពិន្ទុ</th>' : ''}</tr></thead><tbody>${items.map((x, i) => `<tr data-i="${i}"><th scope="row">${i + 1}</th>${r.cols.map(([ck, , type, opt]) => `<td data-l="${esc(r.cols.find((cc) => cc[0] === ck)[1])}">${field(`rows.${r.key}.${i}.${ck}`, x[ck] != null && x[ck] !== '' ? x[ck] : type === 'text' && typeof opt === 'string' ? opt : x[ck] || '', type === 'client' ? 'text' : type, Array.isArray(opt) ? opt : null, ro, type === 'client' ? cl : '')}</td>`).join('')}${t5 ? (() => { const p = c.pct['kpi.' + i], w = num(x.weight); return `<td>${pctHtml(p)}</td><td>${p != null && w != null ? Math.round(p * w / 10) / 10 : '–'}</td>`; })() : ''}</tr>`).join('')}</tbody></table></div>${!ro && items.length < r.max ? `<button type="button" class="ghost sm" data-addrow="${r.key}">+ បន្ថែមជួរ</button>` : ''}</section>`;
    }
    for (const l of def.lists || []) { const v = (d.lists || {})[l.key] || []; h += `<section class="pl-sec"><h3>${esc(l.title)}</h3><ol class="pl-list">${Array.from({ length: l.n }, (_, i) => `<li>${field(`lists.${l.key}.${i}`, v[i] || '', 'text', null, ro)}</li>`).join('')}</ol></section>`; }
    if (def.tips) h += `<ul class="pl-tips">${def.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    return h;
  }
  // read the form back into data
  function readForm(box, id) {
    const def = DEFS[id], d = { head: {}, nums: {}, grid: {}, rows: {}, lists: {} };
    for (const r of def.rows || []) d.rows[r.key] = [];
    for (const l of def.lists || []) d.lists[l.key] = [];
    box.querySelectorAll('[data-f]').forEach((el) => { const p = el.dataset.f.split('.'), v = el.type === 'checkbox' ? el.checked : el.value;
      if (p[0] === 'head' || p[0] === 'nums') d[p[0]][p[1]] = v;
      else if (p[0] === 'grid') { (d.grid[p[1]] = d.grid[p[1]] || {})[p[2]] = v; }
      else if (p[0] === 'rows') { const a = d.rows[p[1]]; (a[+p[2]] = a[+p[2]] || {})[p[3]] = v; }
      else if (p[0] === 'lists') d.lists[p[1]][+p[2]] = v; });
    return d;
  }

  // owner, 16 Dec 2026 (07:51): Admin fills T1–T6 as the meeting notes of each team; PMs and media buyers read them.
  let ctx = null;
  function dialog() { let dlg = document.getElementById('plDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'plDlg'; dlg.className = 'pl-dlg'; document.body.appendChild(dlg); dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-plclose]')) dlg.close(); }); } return dlg; }
  function periodInput(kind, p) { return kind === 'month' ? `<input type="month" id="plPer" value="${esc(p)}">` : kind === 'week' ? `<input type="week" id="plPer" value="${esc(p)}">` : `<input type="date" id="plPer" value="${esc(p)}">`; }
  const perWord = (kind) => (kind === 'month' ? 'ខែ' : kind === 'week' ? 'សប្ដាហ៍' : 'ថ្ងៃ');
  const stamp = (f) => (f && f.updated_at ? `✓ កត់ត្រា ${esc(String(f.updated_at).slice(0, 16).replace('T', ' '))}${f.updated_by ? ' · ' + esc(f.updated_by) : ''}` : 'មិនទាន់កត់ត្រា');
  const savedSel = (def, list, p) => (list && list.length ? `<label>កំណត់ត្រាមុនៗ <select id="plOld"><option value="">— ជ្រើស —</option>${list.map((r) => `<option value="${esc(r.period)}"${r.period === p ? ' selected' : ''}>${esc(periodLabel(def.period, r.period))}</option>`).join('')}</select></label>` : '');

  // ---- Admin: fill / edit one team's form ----
  async function openEdit(id, period, team, person) {
    const def = DEFS[id], p = period || periodOf(def.period, today()), dlg = dialog();
    dlg.innerHTML = '<div class="pl-in"><p class="hint">កំពុងបើក…</p></div>'; if (!dlg.open) dlg.showModal();
    const q = `team=${encodeURIComponent(team)}${person ? '&person=' + encodeURIComponent(person) : ''}`;
    let f; try { f = await call(`/admin/plans/form/${id}/${encodeURIComponent(p)}?${q}`); } catch (e) { dlg.innerHTML = `<div class="pl-in"><p>${esc(e.message)}</p><button type="button" data-plclose>បិទ</button></div>`; return; }
    if (f.needPerson) { dlg.innerHTML = `<div class="pl-in"><div class="pl-top"><div><span class="pl-tag">${id}</span><h2>${esc(def.title)} · ${esc(team)}</h2><p class="hint">ជ្រើសមនុស្ស</p></div><button type="button" class="ghost sm" data-plclose aria-label="បិទ">✕</button></div><div class="pl-people">${f.people.map((x) => `<button type="button" class="pl-b" data-plperson="${esc(x.key)}"><b>${esc(x.name)}</b><span class="hint">${esc(x.role)}</span></button>`).join('') || '<p class="hint">ក្រុមនេះគ្មាន PM / MB ទេ</p>'}</div></div>`;
      dlg.querySelectorAll('[data-plperson]').forEach((b) => b.onclick = () => openEdit(id, p, team, b.dataset.plperson)); return; }
    let data = f.data; const clients = f.clients || [], who = person ? (f.people.find((x) => x.key === person) || {}).name : '';
    dlg.innerHTML = `<form class="pl-in" id="plForm"><div class="pl-top"><div><span class="pl-tag">${id}</span><h2>${esc(def.title)} · ${esc(team)}${who ? ' · ' + esc(who) : ''}</h2><p class="hint">${esc(def.when)} · កំណត់ត្រាប្រជុំ · PM / MB មើលឃើញ</p></div><button type="button" class="ghost sm" data-plclose aria-label="បិទ">✕</button></div>
      <div class="pl-bar"><label>${perWord(def.period)} ${periodInput(def.period, p)}</label>${savedSel(def, f.saved, p)}<span class="pl-state">${stamp(f)}</span></div>
      <div class="pl-sums" id="plSums">${summaryHtml(id, data)}</div><div id="plBody">${formHtml(id, data, false, clients)}</div>
      <div class="pl-acts"><button type="button" class="ghost" data-plprint>🖨 បោះពុម្ព</button><span class="spacer"></span><button type="button" class="ghost" data-plclose>បិទ</button><button type="submit" class="primary">រក្សាទុក</button></div></form>`;
    const form = document.getElementById('plForm'), body = document.getElementById('plBody');
    const read = () => { data = readForm(body, id); document.getElementById('plSums').innerHTML = summaryHtml(id, data); };
    form.addEventListener('input', read);
    form.addEventListener('change', (ev) => { if ((ev.target.id === 'plPer' || ev.target.id === 'plOld') && ev.target.value) openEdit(id, ev.target.value, team, person); else { read(); body.innerHTML = formHtml(id, data, false, clients); } });
    form.addEventListener('click', (ev) => { const a = ev.target.closest('[data-addrow]'); if (a) { read(); (data.rows[a.dataset.addrow] = data.rows[a.dataset.addrow] || []).push({}); body.innerHTML = formHtml(id, data, false, clients); }
      if (ev.target.closest('[data-plprint]')) { read(); printForm(id, p, data, null, `${team}${who ? ' · ' + who : ''}`); } });
    form.onsubmit = async (ev) => { ev.preventDefault(); read(); const b = form.querySelector('[type=submit]'); b.disabled = true;
      try { const r = await call(`/admin/plans/form/${id}/${encodeURIComponent(p)}?${q}`, { method: 'PUT', body: { data } }); form.querySelector('.pl-state').innerHTML = stamp(r); ctx && ctx.toast && ctx.toast('បានរក្សាទុក · PM / MB មើលឃើញហើយ'); loadAdmin(); }
      catch (e) { ctx && ctx.toast ? ctx.toast(e.message) : alert(e.message); }
      b.disabled = false; };
  }
  // ---- PM / media buyer: read what was agreed ----
  async function openView(id, period) {
    const def = DEFS[id], dlg = dialog();
    dlg.innerHTML = '<div class="pl-in"><p class="hint">កំពុងបើក…</p></div>'; if (!dlg.open) dlg.showModal();
    let list, f; try { list = (await call(`/plans?t=${id}`)).rows; const p = period || (list[0] && list[0].period) || periodOf(def.period, today()); f = await call(`/plans/${id}/${encodeURIComponent(p)}`); f.period = f.period || p; }
    catch (e) { dlg.innerHTML = `<div class="pl-in"><p>${esc(e.message)}</p><button type="button" data-plclose>បិទ</button></div>`; return; }
    dlg.innerHTML = `<div class="pl-in"><div class="pl-top"><div><span class="pl-tag">${id}</span><h2>${esc(def.title)}</h2><p class="hint">${esc(def.when)} · កំណត់ត្រាប្រជុំ · មើលប៉ុណ្ណោះ</p></div><button type="button" class="ghost sm" data-plclose aria-label="បិទ">✕</button></div>
      <div class="pl-bar">${savedSel(def, list, f.period) || `<span class="hint">${esc(periodLabel(def.period, f.period))}</span>`}<span class="pl-state">${f.id ? stamp(f) : ''}</span></div>
      ${f.id ? `<div class="pl-sums">${summaryHtml(id, f.data)}</div>${formHtml(id, f.data, true, [])}` : '<p class="pl-empty">មិនទាន់មានកំណត់ត្រាប្រជុំសម្រាប់រយៈពេលនេះទេ។ ពេល COO កត់ត្រារួច វានឹងបង្ហាញនៅទីនេះ។</p>'}
      <div class="pl-acts">${f.id ? '<button type="button" class="ghost" data-plprint>🖨 បោះពុម្ព</button>' : ''}<span class="spacer"></span><button type="button" data-plclose>បិទ</button></div></div>`;
    const sel = document.getElementById('plOld'); if (sel) sel.onchange = () => sel.value && openView(id, sel.value);
    const pr = dlg.querySelector('[data-plprint]'); if (pr) pr.onclick = () => printForm(id, f.period, f.data, null, f.owner_name);
  }
  function printForm(id, period, data, who, meta) {
    const def = DEFS[id], w = window.open('', '_blank'); if (!w) return;
    w.document.write(`<!doctype html><html lang="km"><head><meta charset="utf-8"><title>${id} · ${esc(def.title)} · ${esc(period)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Kantumruy+Pro:wght@400;600&display=swap"><style>body{font-family:'Kantumruy Pro',system-ui,sans-serif;color:#111;margin:24px;font-size:12pt}h1{font-size:18pt;margin:0}.hint{color:#555}table{border-collapse:collapse;width:100%;margin:6px 0 14px}th,td{border:1px solid #999;padding:5px 7px;text-align:left;font-size:11pt}.pl-head{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 18px;margin:12px 0}.pl-head label{display:flex;flex-direction:column}.pl-head span{color:#555;font-size:10pt}.pl-sum{margin-right:16px}.pl-pct.ok{color:#047857}.pl-pct.warn{color:#B45309}.pl-pct.bad{color:#B91C1C}h3{font-size:13pt;margin:14px 0 4px}button,datalist{display:none}</style></head><body><h1>${id} · ${esc(def.title)}</h1><p class="hint">${esc(periodLabel(def.period, period))}${meta ? ' · ' + esc(meta) : who ? ' · ' + esc(who) : ''}</p><div>${summaryHtml(id, data)}</div>${formHtml(id, data, true, [])}</body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) {} }, 400);
  }
  // the PM / MB Dashboard card: read only
  async function loadCard() {
    const host = document.getElementById('plCard'); if (!host) return;
    let st; try { st = await call('/plans/status'); } catch (e) { host.hidden = true; return; }
    host.hidden = false;
    host.innerHTML = `<div class="pl-ch"><h2>ផែនការ & Template</h2><span class="hint">${esc(st.team || '')}${st.role ? ' · ' + esc(st.role) : ''} · កំណត់ត្រាប្រជុំពី COO · មើលប៉ុណ្ណោះ</span></div><div class="pl-btns">${ORDER.filter((id) => DEFS[id].who === 'both' || st.role !== 'MB').map((id) => { const s = st.templates[id] || {}; return `<button type="button" class="pl-b" data-plopen="${id}"><span class="pl-tag">${id}</span><b>${esc(DEFS[id].title)}</b><span class="hint">${esc(DEFS[id].when)}</span><span class="pl-st ${s.done ? 'ok' : s.last ? 'old' : 'todo'}">${s.done ? `✓ មានកំណត់ត្រា · ${esc(periodLabel(DEFS[id].period, s.period))}` : s.last ? `ចុងក្រោយ · ${esc(periodLabel(DEFS[id].period, s.last))}` : 'មិនទាន់មានកំណត់ត្រា'}</span></button>`; }).join('')}</div>`;
    host.querySelectorAll('[data-plopen]').forEach((b) => b.onclick = () => openView(b.dataset.plopen));
  }
  // ---- Admin page: pick a team, fill its 6 forms; the month's grid of every team below ----
  const adm = { month: today().slice(0, 7), team: '' };
  async function loadAdmin() {
    const host = document.getElementById('plAdmin'); if (!host) return;
    if (!host.innerHTML) host.innerHTML = '<p class="hint">កំពុងបើក…</p>';
    let d; try { d = await call(`/admin/plans?month=${adm.month}`); } catch (e) { host.innerHTML = `<p>${esc(e.message)}</p>`; return; }
    if (!adm.team || !d.teams.some((t) => t.name === adm.team)) adm.team = d.teams[0] ? d.teams[0].name : '';
    const T = d.teams.find((t) => t.name === adm.team), day = today();
    const latest = (t, id) => t.forms.filter((f) => f.template === id);
    const btns = T ? ORDER.map((id) => { const def = DEFS[id], cur = periodOf(def.period, day), fs = latest(T, id), done = fs.some((f) => f.period === cur) || (id === 'T5' && fs.length);
      return `<button type="button" class="pl-b" data-pledit="${id}"><span class="pl-tag">${id}</span><b>${esc(def.title)}</b><span class="hint">${esc(def.when)}</span><span class="pl-st ${done ? 'ok' : 'todo'}">${done ? `✓ ${id === 'T5' ? fs.length + ' នាក់' : 'កត់ត្រារួច · ' + esc(periodLabel(def.period, cur))}` : `ត្រូវកត់ត្រា · ${esc(periodLabel(def.period, cur))}`}${fs.length > 1 && id !== 'T5' ? ` · ខែនេះ ${fs.length} ដង` : ''}</span></button>`; }).join('') : '';
    const cell = (t, id) => { const fs = latest(t, id); if (!fs.length) return `<td><button type="button" class="pl-cell none" data-plgrid="${esc(t.name)}|${id}">–</button></td>`;
      const s = fs[0].summary.find((x) => x.pct != null); return `<td><button type="button" class="pl-cell" data-plgrid="${esc(t.name)}|${id}|${esc(fs[0].period)}">${DEFS[id].period === 'month' && id !== 'T5' ? '✓' : `${fs.length} ${id === 'T5' ? 'នាក់' : 'ដង'}`}${s ? ' ' + pctHtml(s.pct) : ''}</button></td>`; };
    host.innerHTML = `<div class="v2-fbar"><label class="v2-sel">ក្រុម <select id="plAdmTeam">${d.teams.map((t) => `<option${t.name === adm.team ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label><label class="v2-sel">ខែ <input type="month" id="plAdmMonth" value="${esc(adm.month)}"></label><span class="hint">កំណត់ត្រាប្រជុំ · PM និង MB ក្នុងក្រុមមើលឃើញ (មើលប៉ុណ្ណោះ)</span></div>
      ${T ? `<section class="panel pl-card"><div class="pl-ch"><h2>${esc(T.name)}</h2><span class="hint">PM ${esc(T.pms.join(' + ') || '–')}${T.people.some((p) => p.role === 'MB') ? ' · MB ' + esc(T.people.filter((p) => p.role === 'MB').map((p) => p.name).join(', ')) : ''}</span></div><div class="pl-btns">${btns}</div></section>` : '<p class="hint">មិនទាន់មានក្រុមទេ — បង្កើតក្រុមក្នុង Teams and people</p>'}
      <section class="panel v2-tbl"><div class="v2-th"><h2>ក្រុមទាំងអស់ · ${esc(adm.month)}</h2></div><div class="tablewrap"><table class="mtt adm-t pl-grid"><thead><tr><th scope="col">ក្រុម</th>${ORDER.map((id) => `<th scope="col">${id}<span class="hint">${esc(DEFS[id].title)}</span></th>`).join('')}</tr></thead><tbody>${d.teams.map((t) => `<tr class="${t.name === adm.team ? 'on' : ''}"><th scope="row"><b>${esc(t.name)}</b><span class="hint">${esc(t.pms.join(' + '))}</span></th>${ORDER.map((id) => cell(t, id)).join('')}</tr>`).join('')}</tbody></table></div></section>`;
    document.getElementById('plAdmTeam').onchange = (ev) => { adm.team = ev.target.value; loadAdmin(); };
    document.getElementById('plAdmMonth').onchange = (ev) => { if (ev.target.value) { adm.month = ev.target.value; loadAdmin(); } };
    host.querySelectorAll('[data-pledit]').forEach((b) => b.onclick = () => openEdit(b.dataset.pledit, null, adm.team));
    host.querySelectorAll('[data-plgrid]').forEach((b) => b.onclick = () => { const [tm, id, per] = b.dataset.plgrid.split('|'); adm.team = tm; openEdit(id, id === 'T5' ? null : per || null, tm); });
  }
  root.Plans = Object.assign(api, { init(c) { ctx = c; }, loadCard, loadAdmin, openEdit, openView, formHtml });
})(typeof window !== 'undefined' ? window : globalThis);
