// Report picture: a table of the client's ads for the period (results, cost per result, spend,
// impressions, reach, messages), drawn as SVG and turned into a PNG to send with the Telegram report.
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { svgText, fit } = require('./textpath');
const db = require('./db');
const meta = require('./meta');
const sync = require('./sync');

const FONTS = ['Inter_400Regular.ttf', 'Inter_600SemiBold.ttf', 'NotoSansKhmer_400Regular.ttf', 'NotoSansKhmer_600SemiBold.ttf']
  .map((f) => path.join(__dirname, '..', 'fonts', f));

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
const cut = (s, n) => { const a = [...String(s || '')]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
const plural = (n, t) => (n === 1 ? t : t === 'person reached' ? 'people reached' : t + 's');

// The client's campaigns in the period (from saved sync rows), grouped by ad account.
async function clientCampaigns(owner, clientId, from, to, kind = '', only = null, notIds = null) {
  const c = (await db.listClients(owner)).find((x) => x.id === Number(clientId));
  if (!c) return { client: null, byAccount: {} };
  const all = (await db.listRaw(owner, from, to)).flatMap((d) => (d.rows || []).map((r) => ({ ...r, day: r.day || d.day })));
  const clients = await sync.clientsWithLearnedPages(owner, all, { save: false });
  const byAccount = {}; let posts = 0, livesN = 0;
  for (const r of all) {
    if (!(Number(r.spend) > 0) || !r.campaignId || !r.accountId) continue;
    const m = sync.matchClient(r, clients);
    if (!m || m.id !== c.id) continue;
    if (kind && (sync.isPostFor(c, r) ? 'post' : 'live') !== kind) continue; // Live / Post filter
    if (only && !only.has(String(r.campaignId))) continue; // only the ticked lives / posts
    if (notIds && notIds.has(String(r.campaignId))) continue; // lines left out of a longer report
    if (sync.isPostFor(c, r)) posts++; else livesN++;
    (byAccount[r.accountId] = byAccount[r.accountId] || new Set()).add(String(r.campaignId));
  }
  return { client: c, byAccount, live: livesN > 0 && !posts, posts, lives: livesN }; // live: every campaign in the picture is a Live
}

async function fetchThumb(url) {
  if (!url) return '';
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
    const res = await fetch(url, { signal: ctl.signal }); clearTimeout(t);
    if (!res.ok) return '';
    const type = res.headers.get('content-type') || 'image/jpeg';
    if (!/^image\/(jpeg|png|webp|gif)/.test(type)) return '';
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch (_) { return ''; }
}

// Ads for one client and period, straight from Meta.
async function clientAds(user, clientId, from, to, kind = '', parts = null, scope = null) {
  const sp = sync.splitParts(parts), notIds = sp.drop.size ? await sync.dropIds(user.fb_id, clientId, sp.drop) : null; parts = sp.pick;
  if (scope) { // one Page of the client (its own Telegram topic)
    const client = (await db.listClients(user.fb_id)).find((x) => x.id === Number(clientId));
    if (!client) { const e = new Error('Client not found.'); e.status = 404; throw e; }
    const rows = await sync.scopeRows(user.fb_id, client, from, to, scope, parts && parts.length && from === to ? await sync.partIds(user.fb_id, from, clientId, parts) : null, notIds);
    const byAccount = {}; let posts = 0, livesN = 0;
    for (const r of rows) {
      if (!r.campaignId || !r.accountId) continue;
      if (kind && (sync.isPostFor(client, r) ? 'post' : 'live') !== kind) continue;
      if (sync.isPostFor(client, r)) posts++; else livesN++;
      (byAccount[r.accountId] = byAccount[r.accountId] || new Set()).add(String(r.campaignId));
    }
    return { ...(await adsFor(user, scope.page ? { ...client, name: `${client.name} · ${scope.page}` } : client, byAccount, from, to)), live: livesN > 0 && !posts };
  }
  // Ticked lines (one-day reports): keep only the campaigns behind those lives / the post.
  let only = null;
  if (parts && parts.length && from === to) {
    const e = await db.getEntry(user.fb_id, from, Number(clientId));
    only = new Set();
    for (const k of parts) for (const id of (k === 'post' ? (e.post || {}).ids : ((e.lives || {})[k] || {}).ids) || []) only.add(String(id));
    if (!only.size) return { client: (await db.listClients(user.fb_id)).find((x) => x.id === Number(clientId)), ads: [], reach: 0 }; // campaign list not saved for this day: no picture rather than a wrong one
  }
  const { client, byAccount, live } = await clientCampaigns(user.fb_id, clientId, from, to, kind, only, notIds);
  if (!client) { const e = new Error('Client not found.'); e.status = 404; throw e; }
  return { ...(await adsFor(user, client, byAccount, from, to)), live };
}
// Meta can refuse one ad account for this login ("Cannot call API for app … on behalf of user …", #200/#10:
// access to the ad account was removed, or a Business blocks the app). Then try the login of another Boost Desk
// person who has the same ad account, and if nobody can read it, leave that account's ads out of the picture.
const denied = (e) => e && !e.needsLogin && !e.rateLimited && ([200, 10, 100, 190].includes(Number(e.code)) || /cannot call api|permission|on behalf of user/i.test(e.message || ''));
async function insightsAnyToken(user, act, ids, from, to) {
  const mine = (await sync.tokenPicker(user))(act);
  try { return await meta.adInsights(mine, act, ids, from, to); }
  catch (e) {
    if (!denied(e)) throw e;
    const plain = String(act).replace(/^act_/, '');
    const others = (await db.pool.query('SELECT DISTINCT owner FROM ad_accounts WHERE (id=$1 OR id=$2) AND owner<>$3', ['act_' + plain, plain, user.fb_id])).rows.map((r) => r.owner);
    for (const id of others) {
      const u = await db.getUser(id); if (!u || !u.token_enc || (u.token_expires && new Date(u.token_expires) < new Date())) continue;
      try { return await meta.adInsights(await sync.tokenFor(u), act, ids, from, to); } catch (e2) { if (!denied(e2)) throw e2; }
    }
    const err = new Error(`Meta doesn't let your Facebook login read ad account ${plain} any more (access removed or the Business blocks this app).`);
    err.skip = true; throw err;
  }
}
async function adsFor(user, client, byAccount, from, to) {
  const ads = []; let reach = 0; const skipped = [];
  for (const [act, ids] of Object.entries(byAccount)) {
    let r;
    try { r = await insightsAnyToken(user, act, [...ids], from, to); }
    catch (e) { if (e.skip) { skipped.push(String(act).replace(/^act_/, '')); continue; } throw e; }
    ads.push(...r.ads.filter((a) => a.spend > 0 || a.impressions > 0));
    reach = reach === null || r.reach === null ? null : reach + r.reach;
  }
  ads.sort((a, b) => b.spend - a.spend);
  if (!ads.length && skipped.length) { const e = new Error(`Meta doesn't let your Facebook login read ad account ${skipped.join(', ')} any more, so the ads picture can't be made. Ask the ad account owner to add you back (or log in again).`); e.status = 400; throw e; }
  return { client, ads, reach, skipped };
}

function periodTitle(from, to) {
  const d = (x, o) => new Date(x + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
  if (from === to) return d(from, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return d(from, { day: 'numeric', month: 'short' }) + ' – ' + d(to, { day: 'numeric', month: 'short', year: 'numeric' });
}

// '20 Nov', or '20 Nov 2025' when the run crosses a year. Day strings are 'YYYY-MM-DD'.
function shortDay(d, withYear) {
  return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
}
// refYear: the report's year; an Ongoing run that began in another year shows its start year.
function runText(start, end, refYear = '') {
  if (!start) return null;
  const yr = (end || refYear || start).slice(0, 4) !== start.slice(0, 4);
  return { from: shortDay(start, yr), to: end ? shortDay(end, yr) : 'Ongoing' };
}
// The total row: earliest start – latest end (Ongoing if any campaign has no end date).
function overallRun(ads) {
  const starts = ads.map((a) => a.start).filter(Boolean).sort();
  if (!starts.length) return [null, null];
  const open = ads.some((a) => a.start && !a.end);
  return [starts[0], open ? null : ads.map((a) => a.end).filter(Boolean).sort().pop()];
}
async function dateCell(x, y, start, end, txt, refYear, weight = 400) {
  const r = runText(start, end, refYear);
  if (!r) return txt(x, y, '—', { size: 15, fill: '#8a8d91' });
  return txt(x, y, `${r.from} – ${r.to}`, { size: 15, weight, fill: '#1c1e21' });
}

// Draw the table. Up to 12 ads are listed; the total row always covers every ad.
async function render({ client, ads, reach }, from, to, { live = false } = {}) {
  const shown = ads.slice(0, 12), more = ads.length - shown.length;
  const thumbs = await Promise.all(shown.map((a) => fetchThumb(a.thumb)));
  // W0 is the old 1200px layout; the Start – End column (owner, 1 Dec 2026) adds DW after the Ad column.
  const W0 = 1200, DW = 180, W = W0 + DW, pad = 28, headH = 96, colH = 46, rowH = 64, totH = 62, footH = more > 0 ? 34 : 14;
  const H = headH + colH + shown.length * rowH + totH + footH + pad;
  const cols = [
    { k: 'ad', label: 'Ad', x: pad + 16, w: 380, align: 'start' },
    { k: 'res', label: 'Results', x: 590, align: 'end' },
    { k: 'cpr', label: 'Cost per result', x: 720, align: 'end' },
    { k: 'spend', label: 'Amount spent', x: 850, align: 'end' },
    { k: 'imp', label: 'Impressions', x: 965, align: 'end' },
    { k: 'reach', label: 'Reach', x: 1060, align: 'end' },
    { k: 'msg', label: 'Messages', x: W0 - pad - 16, align: 'end' },
  ];
  // A Live report shows the comments each ad brought in instead of messages (owner, 20 Nov 2026).
  // Column order asked for: Results, Comments, Cost per result, Amount spent, Impressions, Reach.
  if (live) { const xs = { res: 570, cpr: 810, spend: 930, imp: 1045, reach: W0 - pad - 16 }; cols.pop(); for (const c of cols) if (xs[c.k]) c.x = xs[c.k]; cols.splice(2, 0, { k: 'cm', label: 'Comments', x: 675, align: 'end' }); }
  for (const c of cols) if (c.k !== 'ad') c.x += DW;
  cols.splice(1, 0, { k: 'date', label: 'Start – End', x: live ? 505 : 520, align: 'start' });
  const X = Object.fromEntries(cols.map((c) => [c.k, c.x]));
  const tot = ads.reduce((t, a) => ({ cm: t.cm + (a.comments || 0), spend: t.spend + a.spend, imp: t.imp + a.impressions, msg: t.msg + (a.messages || 0), res: t.res + (a.results || 0), type: !a.results ? t.type : !t.type || t.type === a.resultType ? a.resultType : 'result' }), { cm: 0, spend: 0, imp: 0, msg: 0, res: 0, type: '' });
  const txt = (x, y, s, { size = 17, weight = 400, fill = '#1c1e21', anchor = 'start' } = {}) => svgText(s, x, y, { size, weight, fill, anchor });
  const names = await Promise.all(shown.map((a) => fit(a.name, live ? 380 : 400, 16, 600)));
  const title = await fit(client.name, 620, 22, 600);
  let y = headH;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3B82F6"/><stop offset="1" stop-color="#2563EB"/></linearGradient>
  ${shown.map((_, i) => `<clipPath id="c${i}"><rect x="${pad + 16}" y="${headH + colH + i * rowH + 10}" width="44" height="44" rx="8"/></clipPath>`).join('')}</defs>
  <rect width="${W}" height="${H}" fill="#f0f2f5"/>
  <rect x="${pad / 2}" y="${pad / 2}" width="${W - pad}" height="${H - pad}" rx="18" fill="#ffffff"/>
  <rect x="${pad + 4}" y="${pad + 6}" width="44" height="44" rx="12" fill="url(#g)"/>
  ${await txt(pad + 26, pad + 36, 'A', { size: 22, weight: 600, fill: '#fff', anchor: 'middle' })}
  ${await txt(pad + 62, pad + 26, title, { size: 22, weight: 600 })}
  ${await txt(pad + 62, pad + 50, `Ads · ${periodTitle(from, to)}`, { size: 15, fill: '#65676b' })}
  ${await txt(W - pad - 16, pad + 26, 'Ads Box', { size: 16, weight: 600, fill: '#2563EB', anchor: 'end' })}
  ${await txt(W - pad - 16, pad + 48, `${ads.length} ad${ads.length === 1 ? '' : 's'}`, { size: 14, fill: '#65676b', anchor: 'end' })}
  <rect x="${pad}" y="${y}" width="${W - 2 * pad}" height="${colH}" fill="#f5f6f7"/>
  <line x1="${pad}" y1="${y + colH}" x2="${W - pad}" y2="${y + colH}" stroke="#dadde1"/>
  ${(await Promise.all(cols.map((c) => txt(c.x, y + 29, c.label, { size: 14, weight: 600, fill: '#444950', anchor: c.align })))).join('')}`;
  y += colH;
  for (const [i, a] of shown.entries()) {
    const cpr = a.results > 0 ? a.spend / a.results : null;
    if (i % 2) svg += `<rect x="${pad}" y="${y}" width="${W - 2 * pad}" height="${rowH}" fill="#fafbfc"/>`;
    svg += thumbs[i]
      ? `<image x="${pad + 16}" y="${y + 10}" width="44" height="44" preserveAspectRatio="xMidYMid slice" clip-path="url(#c${i})" href="${thumbs[i]}" xlink:href="${thumbs[i]}"/>`
      : `<rect x="${pad + 16}" y="${y + 10}" width="44" height="44" rx="8" fill="#e4e6eb"/>`;
    svg += await txt(pad + 72, y + 30, names[i], { size: 16, weight: 600 });
    svg += await txt(pad + 72, y + 51, a.results > 0 ? plural(a.results, a.resultType) : (a.resultType || 'No results yet'), { size: 13, fill: '#65676b' });
    svg += await dateCell(X.date, y + 38, a.start, a.end, txt, to);
    svg += await txt(X.res, y + 38, a.results > 0 ? int(a.results) : '—', { weight: 600, fill: a.results > 0 ? '#1c1e21' : '#8a8d91', anchor: 'end' });
    svg += await txt(X.cpr, y + 38, cpr != null ? money(cpr) : '—', { fill: cpr != null ? '#1c1e21' : '#8a8d91', anchor: 'end' });
    svg += await txt(X.spend, y + 38, money(a.spend), { weight: 600, anchor: 'end' });
    svg += await txt(X.imp, y + 38, int(a.impressions), { anchor: 'end' });
    svg += await txt(X.reach, y + 38, a.reach ? int(a.reach) : '—', { anchor: 'end' });
    if (live) svg += await txt(X.cm, y + 38, a.comments ? int(a.comments) : '—', { fill: a.comments ? '#1c1e21' : '#8a8d91', anchor: 'end' });
    else svg += await txt(X.msg, y + 38, a.messages ? int(a.messages) : '—', { fill: a.messages ? '#1c1e21' : '#8a8d91', anchor: 'end' });
    svg += `<line x1="${pad}" y1="${y + rowH}" x2="${W - pad}" y2="${y + rowH}" stroke="#ebedf0"/>`;
    y += rowH;
  }
  svg += `<rect x="${pad}" y="${y}" width="${W - 2 * pad}" height="${totH}" fill="#f0edff"/>`;
  svg += await txt(pad + 16, y + 28, `Total · ${ads.length} ad${ads.length === 1 ? '' : 's'}`, { size: 16, weight: 600 });
  svg += await txt(pad + 16, y + 48, tot.res ? plural(tot.res, tot.type || 'result') : '', { size: 13, fill: '#65676b' });
  svg += await dateCell(X.date, y + 38, ...overallRun(ads), txt, to, 600);
  svg += await txt(X.res, y + 38, tot.res ? int(tot.res) : '—', { weight: 600, anchor: 'end' });
  svg += await txt(X.cpr, y + 38, tot.res ? money(tot.spend / tot.res) : '—', { weight: 600, anchor: 'end' });
  svg += await txt(X.spend, y + 38, money(tot.spend), { weight: 600, fill: '#2563EB', anchor: 'end', size: 18 });
  svg += await txt(X.imp, y + 38, int(tot.imp), { weight: 600, anchor: 'end' });
  svg += await txt(X.reach, y + 38, reach ? int(reach) : '—', { weight: 600, anchor: 'end' });
  if (live) svg += await txt(X.cm, y + 38, tot.cm ? int(tot.cm) : '—', { weight: 600, anchor: 'end' });
  else svg += await txt(X.msg, y + 38, tot.msg ? int(tot.msg) : '—', { weight: 600, anchor: 'end' });
  y += totH;
  if (more > 0) svg += await txt(pad + 16, y + 24, `+ ${more} more ad${more === 1 ? '' : 's'} included in the total`, { size: 13, fill: '#65676b' });
  svg += '</svg>';
  const png = new Resvg(svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: Math.round(W * 1.5) } }).render().asPng();
  return png;
}

// PNG for a client's report, or null when there are no ads with spend.
async function clientReportImage(user, clientId, from, to, kind = '', parts = null, scope = null) {
  const data = await clientAds(user, clientId, from, to, kind, parts, scope);
  if (!data.ads.length) return null;
  // a Live report: every campaign in the picture is a Live (whatever was ticked) — then Comments is shown instead of Messages
  return render(data, from, to, { live: !!data.live });
}

module.exports = { clientReportImage, render, clientCampaigns, runText, overallRun };
