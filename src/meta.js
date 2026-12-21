// Minimal client for Meta's Graph / Marketing API.
const crypto = require('crypto');
const cfg = require('./config');

const GRAPH = `https://graph.facebook.com/${cfg.graphVersion}`;

class MetaError extends Error {
  constructor(message, { code, needsLogin, rateLimited, status } = {}) {
    super(message);
    this.code = code; this.needsLogin = !!needsLogin; this.rateLimited = !!rateLimited; this.status = status;
  }
}

const proof = (token) => crypto.createHmac('sha256', cfg.fbAppSecret).update(token).digest('hex');

async function get(pathOrUrl, params = {}, token) {
  const url = new URL(pathOrUrl.startsWith('http') ? pathOrUrl : GRAPH + pathOrUrl);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (token && !url.searchParams.has('access_token')) {
    url.searchParams.set('access_token', token);
    url.searchParams.set('appsecret_proof', proof(token));
  }
  // Meta's temporary errors (#1 / #2 "unexpected error", HTTP 5xx, network blips) get two more tries.
  let res, body;
  for (let attempt = 0; ; attempt++) {
    try { const t0 = Date.now(); res = await fetch(url, { signal: AbortSignal.timeout(60e3) }); /* a call Meta never answers must not hang a sync (7 Dec 2026) */ body = await res.json().catch(() => ({})); try { const h = require('./health'); h.noteMetaHeaders(res.headers); h.noteService('Meta API', res.status < 500, Date.now() - t0, res.status >= 500 ? 'HTTP ' + res.status : ''); } catch (_) {} }
    catch (err) { if (attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1) ** 2)); continue; } throw new MetaError('Could not reach Meta: ' + err.message, { code: 'network' }); }
    const c = body && body.error && body.error.code;
    const transient = c === 1 || c === 2 || (body && body.error && body.error.is_transient) || res.status >= 500;
    if ((!res.ok || (body && body.error)) && transient && attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1) ** 2)); continue; }
    break;
  }
  if (!res.ok || body.error) {
    const e = body.error || {};
    const code = e.code;
    throw new MetaError(e.error_user_msg || e.message || `Meta API error (HTTP ${res.status})`, {
      code, status: res.status,
      needsLogin: code === 190 || code === 102 || e.type === 'OAuthException' && res.status === 401,
      rateLimited: [4, 17, 32, 613, 80000, 80003, 80004].includes(code),
    });
  }
  return body;
}

// Follow paging.next until done (with a safety cap).
async function getAll(path, params, token, cap = 50) {
  const out = [];
  let body = await get(path, params, token);
  for (let i = 0; ; i++) {
    out.push(...(body.data || []));
    const next = body.paging && body.paging.next;
    if (!next || i >= cap) break;
    const u = new URL(next); u.searchParams.delete('access_token'); u.searchParams.delete('appsecret_proof');
    body = await get(u.toString(), {}, token); // re-attach token + proof on every page
  }
  return out;
}

// ---- OAuth ----
// Only what Meta App Review approved (21 Dec 2026): ads_read, business_management, pages_show_list, pages_read_engagement
// (+ public_profile, always). Asking for a permission the app isn't approved for makes Facebook refuse the login for
// people outside the app's roles. pages_messaging, pages_manage_metadata and pages_read_user_content (order counting)
// stay on Orders → Pages → Connect Pages only, until approved. FB_LOGIN_SCOPES overrides this list without a code change.
const LOGIN_SCOPES = process.env.FB_LOGIN_SCOPES || 'ads_read,business_management,pages_show_list,pages_read_engagement';
function loginUrl(state, opts = {}) {
  // Same shape as the link Facebook accepted in testing: client_id, redirect_uri, response_type, scope, state.
  // (config_id is not used — Facebook rejected every link that carried it for this app.)
  const q = [
    ['client_id', cfg.fbAppId],
    ['redirect_uri', `${cfg.baseUrl}/auth/facebook/callback`],
    ['response_type', 'code'],
    // Page permissions too (20 Nov 2026): Boost Desk connects the team's client Pages for order counting by itself.
    // loginUrl(state, { noPages: true }) leaves them out (fallback if Facebook refuses them for someone).
    ['scope', opts.noPages ? 'ads_read,business_management' : LOGIN_SCOPES],
    ['state', state],
  ].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&').replace(/%2C/g, ',');
  return `https://www.facebook.com/${cfg.graphVersion}/dialog/oauth?${q}`;
}

async function exchangeCode(code) {
  const short = await get('/oauth/access_token', {
    client_id: cfg.fbAppId, client_secret: cfg.fbAppSecret,
    redirect_uri: `${cfg.baseUrl}/auth/facebook/callback`, code,
  });
  // Swap for a long-lived token (~60 days).
  const long = await get('/oauth/access_token', {
    grant_type: 'fb_exchange_token', client_id: cfg.fbAppId, client_secret: cfg.fbAppSecret,
    fb_exchange_token: short.access_token,
  });
  const expires = long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null;
  return { token: long.access_token || short.access_token, expires };
}

const me = (token) => get('/me', { fields: 'id,name' }, token);

// ---- Ad accounts ----
const STATUS = {
  1: 'Active', 2: 'Disabled', 3: 'Unsettled', 7: 'Pending risk review', 8: 'Pending settlement',
  9: 'In grace period', 100: 'Pending closure', 101: 'Closed', 201: 'Active', 202: 'Closed',
};
const DISABLE_REASON = {
  0: '', 1: 'Ads integrity policy', 2: 'Ads IP review', 3: 'Risk payment', 4: 'Gray account shut down',
  5: 'Ads AFC review', 6: 'Business integrity RAR', 7: 'Permanent close', 8: 'Unused reseller account',
  9: 'Unused account', 10: 'Umbrella ad account', 11: 'Business manager integrity policy',
  12: 'Misrepresented ad account', 13: 'AOAB deshare legal entity', 14: 'CTX thread review',
  15: 'Compromised ad account',
};

const ACCOUNT_FIELDS = 'id,name,account_status,disable_reason,balance,amount_spent,spend_cap,adtrust_dsl,owner,currency,timezone_name,business{id,name}';
const FALLBACK_ACCOUNT_FIELDS = 'id,name,account_status,disable_reason,balance,amount_spent,spend_cap,currency,timezone_name,business{id,name}';
// adspaymentcycle.threshold_amount is the account's automatic-payment ("billing") threshold — the
// balance at which Meta charges the card — in minor units. It's an internal edge that Meta returns
// only for some apps/tokens; if asking for it fails (unknown field, no permission on the edge), we
// retry with the plain field set so the account list always loads. Genuine login / rate-limit errors
// still surface, since they'd fail the retry too.
const THRESHOLD_FIELD = 'adspaymentcycle{threshold_amount,billing_period},funding_source_details';

function mapAccount(a) {
  // balance, amount_spent and spend_cap come in minor units (cents) as strings.
  const cycle = Array.isArray(a.adspaymentcycle?.data) ? a.adspaymentcycle.data[0] : null;
  const fsd = a.funding_source_details;
  const card = fsd && typeof fsd === 'object' ? (fsd.display_string || (fsd.brand && fsd.last_4 ? `${fsd.brand} •••• ${fsd.last_4}` : '')) : '';
  return {
    id: a.id,
    name: a.name,
    status: STATUS[a.account_status] || `Status ${a.account_status}`,
    statusCode: a.account_status,
    disableReason: DISABLE_REASON[a.disable_reason] ?? '',
    balance: Number(a.balance || 0) / 100,
    amountSpent: Number(a.amount_spent || 0) / 100,
    spendCap: Number(a.spend_cap || 0) / 100,
    dailyLimit: a.adtrust_dsl != null && Number(a.adtrust_dsl) > 0 ? Number(a.adtrust_dsl) : null,
    threshold: cycle && cycle.threshold_amount != null && Number(cycle.threshold_amount) > 0 ? Number(cycle.threshold_amount) / 100 : null,
    currency: a.currency,
    timezone: a.timezone_name,
    business: a.business?.name || '',
    originalId: a.business?.id || a.owner || '',
    ...(card ? { card } : {}),
  };
}

async function adAccounts(token) {
  try {
    const rows = await getAll('/me/adaccounts', { fields: `${ACCOUNT_FIELDS},${THRESHOLD_FIELD}`, limit: 100 }, token);
    return rows.map(mapAccount);
  } catch (e) {
    if (e.needsLogin || e.rateLimited) throw e; // real problems, not the optional threshold edge
    try {
      const rows = await getAll('/me/adaccounts', { fields: ACCOUNT_FIELDS, limit: 100 }, token);
      return rows.map(mapAccount);
    } catch (e2) {
      if (e2.needsLogin || e2.rateLimited) throw e2;
      const rows = await getAll('/me/adaccounts', { fields: FALLBACK_ACCOUNT_FIELDS, limit: 100 }, token);
      return rows.map(mapAccount);
    }
  }
}

// One ad account by ID (for adding an account by hand). Throws if this login can't open it.
async function adAccount(token, actId) {
  try { return mapAccount(await get(`/${actId}`, { fields: `${ACCOUNT_FIELDS},${THRESHOLD_FIELD}` }, token)); }
  catch (e) {
    if (e.needsLogin || e.rateLimited) throw e;
    try { return mapAccount(await get(`/${actId}`, { fields: ACCOUNT_FIELDS }, token)); }
    catch (e2) { if (e2.needsLogin || e2.rateLimited) throw e2; return mapAccount(await get(`/${actId}`, { fields: FALLBACK_ACCOUNT_FIELDS }, token)); }
  }
}
async function accountSpend(token, actId, day) {
  const d = await get(`/${actId}/insights`, { fields: 'spend', time_range: { since: day, until: day } }, token);
  return Number(d.data?.[0]?.spend || 0);
}

// Campaign-level spend for one day, with each campaign's start time.
async function campaignSpend(token, actId, day, accountName = '') {
  return campaignSpendRange(token, actId, day, day, accountName);
}

// Every status, so finished / archived / deleted boosts are included (Meta skips them by default).
const CAMPAIGN_STATUSES = ['ACTIVE', 'PAUSED', 'DELETED', 'ARCHIVED', 'IN_PROCESS', 'WITH_ISSUES'];
const AD_STATUSES = ['ACTIVE', 'PAUSED', 'DELETED', 'ARCHIVED', 'PENDING_REVIEW', 'DISAPPROVED', 'PREAPPROVED',
  'PENDING_BILLING_INFO', 'CAMPAIGN_PAUSED', 'ADSET_PAUSED', 'IN_PROCESS', 'WITH_ISSUES'];

// Try with the "all statuses" filter; if Meta rejects that filter, run the plain query instead.
async function allStatuses(path, params, filter, token) {
  try { return await getAll(path, { ...params, filtering: [...(params.filtering || []), filter] }, token); }
  catch (e) {
    if (e.needsLogin || e.rateLimited || e.code !== 100) throw e;
    return getAll(path, params, token);
  }
}

// Total spend of the whole ad account for a period — used to check nothing was missed.
async function accountSpendRange(token, actId, since, until) {
  const d = await get(`/${actId}/insights`, { fields: 'spend', time_range: { since, until } }, token);
  return Number(d.data?.[0]?.spend || 0);
}

// Campaign spend per day over a date range (one API call per account, daily breakdown).
// Statuses Meta can give a campaign that the normal filter leaves out (billing problems, review, paused ad sets…).
const CAMPAIGN_STATUSES_EXTRA = ['PENDING_REVIEW', 'DISAPPROVED', 'PREAPPROVED', 'PENDING_BILLING_INFO', 'CAMPAIGN_PAUSED', 'ADSET_PAUSED'];
// loose: also ask for those statuses and with no status filter at all, and merge (used when the account's own
// total says spend is missing).
async function campaignSpendRange(token, actId, since, until, accountName = '', { loose = false } = {}) {
  const params = {
    level: 'campaign', fields: 'campaign_id,campaign_name,spend,reach,impressions,actions,video_thruplay_watched_actions',
    time_range: { since, until }, time_increment: 1, limit: 500,
  };
  let rows = await allStatuses(`/${actId}/insights`, params, { field: 'campaign.effective_status', operator: 'IN', value: CAMPAIGN_STATUSES }, token);
  const diag = { campaign: rows.length };
  if (loose) {
    // Merge by campaign + day, keeping the row with the most spend: some accounts answer the first query with
    // the right campaigns and days but spend 0, while another query has the real spend for the same rows.
    const at = new Map(rows.map((r, i) => [r.campaign_id + '|' + r.date_start, i]));
    const add = (list) => {
      let n = 0;
      for (const r of list || []) {
        const k = r.campaign_id + '|' + r.date_start, i = at.get(k);
        if (i == null) { at.set(k, rows.length); rows.push(r); n++; }
        else if ((Number(r.spend) || 0) > (Number(rows[i].spend) || 0)) { rows[i] = r; n++; }
      }
      return n;
    };
    const note = (k, e) => { diag[k] = 'error: ' + (e.code ? '#' + e.code + ' ' : '') + String(e.message || '').slice(0, 90); };
    try { diag.extra = add(await getAll(`/${actId}/insights`, { ...params, filtering: [{ field: 'campaign.effective_status', operator: 'IN', value: CAMPAIGN_STATUSES_EXTRA }] }, token)); } catch (e) { if (e.needsLogin || e.rateLimited) throw e; note('extra', e); }
    try { diag.plain = add(await getAll(`/${actId}/insights`, params, token)); } catch (e) { if (e.needsLogin || e.rateLimited) throw e; note('plain', e); }
    // Last try: ad level, added up per campaign and day (Meta sometimes answers per ad when per campaign is empty).
    try {
      const ads = await allStatuses(`/${actId}/insights`, { ...params, level: 'ad', fields: 'ad_id,campaign_id,campaign_name,spend,reach,impressions,actions,video_thruplay_watched_actions' },
        { field: 'ad.effective_status', operator: 'IN', value: AD_STATUSES }, token);
      const agg = {};
      for (const a of ads) {
        const k = a.campaign_id + '|' + a.date_start, x = agg[k] || (agg[k] = { campaign_id: a.campaign_id, campaign_name: a.campaign_name, date_start: a.date_start, date_stop: a.date_stop, spend: 0, reach: 0, impressions: 0, actions: {}, thru: {} });
        x.spend += Number(a.spend) || 0; x.reach += Number(a.reach) || 0; x.impressions += Number(a.impressions) || 0;
        for (const ac of a.actions || []) x.actions[ac.action_type] = (x.actions[ac.action_type] || 0) + (Number(ac.value) || 0);
        for (const ac of a.video_thruplay_watched_actions || []) x.thru[ac.action_type] = (x.thru[ac.action_type] || 0) + (Number(ac.value) || 0);
      }
      const list = Object.values(agg).map((x) => ({ ...x, spend: String(Math.round(x.spend * 100) / 100), actions: Object.entries(x.actions).map(([action_type, value]) => ({ action_type, value })), video_thruplay_watched_actions: Object.entries(x.thru).map(([action_type, value]) => ({ action_type, value })) }));
      diag.adRows = ads.length; diag.ad = add(list);
    } catch (e) { if (e.needsLogin || e.rateLimited) throw e; note('ad', e); }
    rows = rows.slice();
  }
  const withSpend = rows.filter((r) => Number(r.spend) > 0);
  if (loose) { // what the rows look like, to find out why spend goes missing
    diag.withSpend = withSpend.length;
    diag.rawSum = Math.round(rows.reduce((t, r) => t + (Number(r.spend) || 0), 0) * 100) / 100;
    const r0 = rows[0]; if (r0) diag.sample = `${r0.date_start}..${r0.date_stop} spend=${JSON.stringify(r0.spend)} keys=${Object.keys(r0).join('/')}`;
  }
  const ids = [...new Set(withSpend.map((r) => r.campaign_id))];
  const starts = {}, goals = {}, runs = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    // Campaign start times via the account's campaign list (the multi-ID "?ids=" lookup is retired).
    const camps = await allStatuses(`/${actId}/campaigns`, {
      fields: 'id,start_time,created_time,stop_time,adsets.limit(5){optimization_goal,start_time,end_time}',
      filtering: [{ field: 'id', operator: 'IN', value: chunk }], limit: 100,
    }, { field: 'effective_status', operator: 'IN', value: loose ? [...CAMPAIGN_STATUSES, ...CAMPAIGN_STATUSES_EXTRA] : CAMPAIGN_STATUSES }, token);
    for (const c of camps) {
      starts[c.id] = c.start_time || c.created_time || null; goals[c.id] = (c.adsets?.data || []).map((a) => a.optimization_goal).find(Boolean) || '';
      // Scheduled run time in minutes (longest ad set; null = runs with no end date).
      let run = 0;
      for (const a of c.adsets?.data || []) {
        const st = parseTime(a.start_time || c.start_time), en = parseTime(a.end_time || c.stop_time);
        if (st == null || en == null) { run = null; break; }
        run = Math.max(run, Math.round((en - st) / 60000));
      }
      if (!(c.adsets?.data || []).length) { const st = parseTime(c.start_time), en = parseTime(c.stop_time); run = st != null && en != null ? Math.round((en - st) / 60000) : null; }
      runs[c.id] = run;
    }
  }
  const pages = await campaignPages(token, actId, ids);
  const out = withSpend.map((r) => ({
    day: r.date_start,
    account: accountName || actId, accountId: actId,
    name: r.campaign_name, campaignId: r.campaign_id, spend: Number(r.spend),
    start: parseTime(starts[r.campaign_id]),
    page: pages[r.campaign_id]?.name || '',
    pageId: pages[r.campaign_id]?.id || '',
    creative: pages[r.campaign_id]?.type || '', // PHOTO / VIDEO / SHARE …
    runMinutes: r.campaign_id in runs ? runs[r.campaign_id] : undefined, // scheduled length: lives 2–3h, posts a day or more
    boost: pages[r.campaign_id]?.boost || '', // 'live' when the boosted video was a Facebook live, 'post' otherwise
    ...campaignResult(r, goals[r.campaign_id]),
    ...engagement(r),
  }));
  out.diag = diag;
  return out;
}

// "Result" the way Ads Manager counts it: the action that matches the ad set's optimisation goal.
const RESULT_BY_GOAL = {
  CONVERSATIONS: ['onsite_conversion.messaging_conversation_started_7d', 'message'],
  REPLIES: ['onsite_conversion.messaging_conversation_started_7d', 'message'],
  POST_ENGAGEMENT: ['post_engagement', 'engagement'],
  THRUPLAY: ['@thruplay', 'ThruPlay'],
  VIDEO_VIEWS: ['video_view', 'video view'],
  LINK_CLICKS: ['link_click', 'link click'],
  LANDING_PAGE_VIEWS: ['landing_page_view', 'landing page view'],
  PAGE_LIKES: ['like', 'Page like'],
  LEAD_GENERATION: ['lead', 'lead'],
  QUALITY_LEAD: ['lead', 'lead'],
  OFFSITE_CONVERSIONS: ['offsite_conversion.fb_pixel_purchase', 'purchase'],
  REACH: ['@reach', 'person reached'],
  IMPRESSIONS: ['@impressions', 'impression'],
};
function campaignResult(r, goal) {
  const act = (type) => { const a = (r.actions || []).find((x) => x.action_type === type); return a ? Number(a.value) || 0 : 0; };
  let [type, label] = RESULT_BY_GOAL[goal] || [];
  if (!type) { // unknown goal: fall back to messages, then engagement
    if (act('onsite_conversion.messaging_conversation_started_7d')) [type, label] = RESULT_BY_GOAL.CONVERSATIONS;
    else if (act('post_engagement')) [type, label] = RESULT_BY_GOAL.POST_ENGAGEMENT;
    else return { results: 0, resultType: '' };
  }
  let n = 0;
  if (type === '@thruplay') n = Number((r.video_thruplay_watched_actions || [])[0]?.value || 0);
  else if (type === '@reach') n = Number(r.reach || 0);
  else if (type === '@impressions') n = Number(r.impressions || 0);
  else n = act(type);
  return { results: n, resultType: label };
}

// Comments and message conversations a campaign brought in (Live videos tab).
function engagement(r) {
  const act = (type) => { const a = (r.actions || []).find((x) => x.action_type === type); return a ? Number(a.value) || 0 : 0; };
  return { comments: act('comment'), messages: act('onsite_conversion.messaging_conversation_started_7d') };
}

// How a boost was set up: objective, goal, budget, run time, audience, placements, plus the post it promoted.
// Budgets come in cents. One call per ad account for up to 50 campaigns.
const GENDER = { 1: 'Men', 2: 'Women' };
const cents = (v) => (v == null || v === '' ? null : Number(v) / 100);
function describeTargeting(t = {}) {
  const g = t.geo_locations || {};
  const km = (x) => (x.radius ? ` +${x.radius} ${x.distance_unit === 'mile' ? 'mi' : 'km'}` : '');
  const places = [
    ...(g.cities || []).map((c) => c.name + km(c)),
    ...(g.regions || []).map((r) => r.name),
    ...(g.custom_locations || []).map((c) => (c.name || c.address_string || 'Pin') + km(c)),
    ...(g.zips || []).map((z) => z.name || z.key),
    ...(g.countries || []).map((c) => (c === 'KH' ? 'Cambodia' : c)),
  ];
  const interests = [];
  for (const f of t.flexible_spec || []) for (const k of ['interests', 'behaviors', 'life_events', 'work_positions', 'education_statuses']) for (const x of f[k] || []) interests.push(x.name);
  for (const x of t.interests || []) interests.push(x.name);
  const genders = (t.genders || []).map((x) => GENDER[x]).filter(Boolean);
  const plat = [];
  const fb = { feed: 'Facebook Feed', video_feeds: 'Video feeds', facebook_reels: 'Facebook Reels', story: 'Stories', marketplace: 'Marketplace', search: 'Search', instream_video: 'In-stream videos', right_hand_column: 'Right column' };
  for (const p of t.facebook_positions || []) plat.push(fb[p] || p);
  for (const p of t.instagram_positions || []) plat.push('Instagram ' + p.replace(/_/g, ' '));
  if (!plat.length) for (const p of t.publisher_platforms || []) plat.push(p === 'facebook' ? 'Facebook' : p === 'instagram' ? 'Instagram' : p === 'messenger' ? 'Messenger' : p === 'audience_network' ? 'Audience Network' : p);
  return {
    places: [...new Set(places)], ageMin: t.age_min || null, ageMax: t.age_max || null,
    gender: genders.length === 1 ? genders[0] : 'All', interests: [...new Set(interests)].slice(0, 20),
    placements: plat.length ? [...new Set(plat)] : ['Advantage+ placements'],
    advantage: !!(t.targeting_automation && t.targeting_automation.advantage_audience),
    customAudiences: (t.custom_audiences || []).map((a) => a.name).filter(Boolean),
  };
}
async function campaignSetups(token, actId, campaignIds) {
  const out = {};
  for (let i = 0; i < campaignIds.length; i += 50) {
    const chunk = campaignIds.slice(i, i + 50);
    const camps = await allStatuses(`/${actId}/campaigns`, {
      fields: 'id,name,objective,start_time,stop_time,daily_budget,lifetime_budget,'
        + 'adsets.limit(3){optimization_goal,daily_budget,lifetime_budget,start_time,end_time,targeting},'
        + 'ads.limit(1){creative{thumbnail_url,image_url,title,body,effective_object_story_id}}',
      filtering: [{ field: 'id', operator: 'IN', value: chunk }], limit: 50,
    }, { field: 'effective_status', operator: 'IN', value: CAMPAIGN_STATUSES }, token);
    for (const c of camps) {
      const as = (c.adsets?.data || [])[0] || {};
      const cr = (c.ads?.data || [])[0]?.creative || {};
      const start = as.start_time || c.start_time || null, end = as.end_time || c.stop_time || null;
      out[c.id] = {
        id: c.id, name: c.name, objective: c.objective || '', goal: as.optimization_goal || '',
        lifetimeBudget: cents(as.lifetime_budget ?? c.lifetime_budget), dailyBudget: cents(as.daily_budget ?? c.daily_budget),
        start, end, minutes: start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 60000) : null,
        targeting: describeTargeting(as.targeting),
        thumb: cr.thumbnail_url || cr.image_url || '', text: (cr.body || cr.title || '').slice(0, 200), post: cr.effective_object_story_id || '',
      };
    }
  }
  return out;
}

// Ad-level numbers for a report picture: one row per ad, like the Ads tab in Ads Manager.
// Spend per campaign, summed from the ad rows (the same rows the report picture adds up), so text and picture agree to the cent.
async function adSpendByCampaign(token, actId, campaignIds, since, until) {
  const out = {};
  for (let i = 0; i < campaignIds.length; i += 50) {
    const chunk = campaignIds.slice(i, i + 50);
    const rows = await allStatuses(`/${actId}/insights`, { level: 'ad', fields: 'campaign_id,spend', time_range: { since, until }, filtering: [{ field: 'campaign.id', operator: 'IN', value: chunk }], limit: 500 },
      { field: 'ad.effective_status', operator: 'IN', value: AD_STATUSES }, token);
    for (const r of rows) out[String(r.campaign_id)] = (out[String(r.campaign_id)] || 0) + (Number(r.spend) || 0);
  }
  return out;
}
// A campaign's run as Ads Manager shows it: { start, end } as 'YYYY-MM-DD' in the ad account's time zone (Meta sends
// times with the account's offset, so the first 10 characters are the local day). end is null when it has no end date
// ("Ongoing"). The ad sets' own schedules count when the campaign itself has none.
function campaignDates(c) {
  const sets = c.adsets?.data || [];
  const day = (t) => (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null);
  const starts = [day(c.start_time), ...sets.map((a) => day(a.start_time))].filter(Boolean).sort();
  let end = day(c.stop_time);
  if (!end && sets.length) {
    const ends = sets.map((a) => day(a.end_time));
    end = ends.every(Boolean) ? ends.sort().pop() : null;
  }
  return { start: starts[0] || null, end };
}
async function adInsights(token, actId, campaignIds, since, until) {
  const out = [];
  let reach = 0;
  for (let i = 0; i < campaignIds.length; i += 50) {
    const chunk = campaignIds.slice(i, i + 50);
    const filt = [{ field: 'campaign.id', operator: 'IN', value: chunk }];
    const rows = await allStatuses(`/${actId}/insights`, {
      level: 'ad', fields: 'ad_id,ad_name,campaign_id,spend,impressions,reach,actions,video_thruplay_watched_actions',
      time_range: { since, until }, filtering: filt, limit: 500,
    }, { field: 'ad.effective_status', operator: 'IN', value: AD_STATUSES }, token);
    const goals = {};
    const camps = await allStatuses(`/${actId}/campaigns`, { fields: 'id,start_time,stop_time,adsets.limit(25){optimization_goal,start_time,end_time}', filtering: [{ field: 'id', operator: 'IN', value: chunk }], limit: 100 },
      { field: 'effective_status', operator: 'IN', value: CAMPAIGN_STATUSES }, token);
    const dates = {};
    for (const c of camps) {
      goals[c.id] = (c.adsets?.data || []).map((a) => a.optimization_goal).find(Boolean) || '';
      dates[c.id] = campaignDates(c);
    }
    const thumbs = {};
    const adIds = rows.map((r) => r.ad_id).filter(Boolean);
    for (let j = 0; j < adIds.length; j += 50) {
      try {
        const ads = await allStatuses(`/${actId}/ads`, { fields: 'id,creative{thumbnail_url,image_url}', filtering: [{ field: 'id', operator: 'IN', value: adIds.slice(j, j + 50) }], limit: 100 },
          { field: 'effective_status', operator: 'IN', value: AD_STATUSES }, token);
        for (const a of ads) thumbs[a.id] = a.creative?.thumbnail_url || a.creative?.image_url || '';
      } catch (e) { if (e.needsLogin) throw e; }
    }
    for (const r of rows) {
      out.push({
        adId: r.ad_id, name: r.ad_name, campaignId: r.campaign_id, spend: Number(r.spend || 0),
        impressions: Number(r.impressions || 0), reach: Number(r.reach || 0), thumb: thumbs[r.ad_id] || '',
        ...campaignResult(r, goals[r.campaign_id]), ...engagement(r),
        ...(dates[r.campaign_id] || { start: null, end: null }),
      });
    }
    // Reach across these ads without double counting people (like Ads Manager's total row).
    try {
      const t = await get(`/${actId}/insights`, { fields: 'reach', time_range: { since, until }, filtering: filt }, token);
      if (reach !== null) reach += Number(t.data?.[0]?.reach || 0);
    } catch (e) { if (e.needsLogin) throw e; reach = null; }
  }
  return { ads: out, reach };
}

// Ad Doctor (src/adDoctor.js): per ad, the numbers that say WHY an ad is weak — frequency, CPM, CTR, link clicks — plus the
// ad's own picture, text and the audience of its ad set. Read-only (ads_read), only for the campaigns asked for.
async function adDiagnostics(token, actId, campaignIds, since, until) {
  const out = [];
  for (let i = 0; i < campaignIds.length; i += 50) {
    const chunk = campaignIds.slice(i, i + 50);
    const rows = await allStatuses(`/${actId}/insights`, {
      level: 'ad', fields: 'ad_id,ad_name,campaign_id,campaign_name,spend,impressions,reach,frequency,cpm,ctr,clicks,inline_link_clicks,actions,video_thruplay_watched_actions',
      time_range: { since, until }, filtering: [{ field: 'campaign.id', operator: 'IN', value: chunk }], limit: 500,
    }, { field: 'ad.effective_status', operator: 'IN', value: AD_STATUSES }, token);
    const info = {}, adIds = rows.map((r) => r.ad_id).filter(Boolean);
    for (let j = 0; j < adIds.length; j += 50) {
      try {
        const ads = await allStatuses(`/${actId}/ads`, { fields: 'id,effective_status,creative{thumbnail_url,image_url,body,title,object_type},adset{optimization_goal,targeting}', filtering: [{ field: 'id', operator: 'IN', value: adIds.slice(j, j + 50) }], limit: 100 },
          { field: 'effective_status', operator: 'IN', value: AD_STATUSES }, token);
        for (const a of ads) info[a.id] = a;
      } catch (e) { if (e.needsLogin) throw e; }
    }
    for (const r of rows) {
      const a = info[r.ad_id] || {}, cr = a.creative || {}, as = a.adset || {};
      out.push({
        adId: r.ad_id, name: r.ad_name || '', campaignId: r.campaign_id, campaign: r.campaign_name || '', account: actId, status: a.effective_status || '',
        spend: Number(r.spend || 0), impressions: Number(r.impressions || 0), reach: Number(r.reach || 0), frequency: Number(r.frequency || 0),
        cpm: Number(r.cpm || 0), ctr: Number(r.ctr || 0), clicks: Number(r.clicks || 0), linkClicks: Number(r.inline_link_clicks || 0),
        thumb: cr.thumbnail_url || cr.image_url || '', image: cr.image_url || cr.thumbnail_url || '', text: String(cr.body || cr.title || '').slice(0, 400), format: cr.object_type || '',
        goal: as.optimization_goal || '', targeting: describeTargeting(as.targeting),
        ...campaignResult(r, as.optimization_goal), ...engagement(r),
      });
    }
  }
  return out;
}

// Was this video a Facebook live? 'live' | 'post' | '' (Meta wouldn't say). Cached for the process.
const videoKindCache = new Map();
async function videoKind(id, token) {
  if (videoKindCache.has(id)) return videoKindCache.get(id);
  let k = '';
  try {
    const v = await get(`/${id}`, { fields: 'live_status' }, token);
    k = v.live_status ? 'live' : (v.id ? 'post' : '');
  } catch (e) {
    if (e.needsLogin || e.rateLimited) throw e;
    // A photo or text post id isn't a video: Meta answers "nonexisting field" for it — that's a post.
    if (/nonexisting field|live_status/i.test(e.message)) k = 'post';
  }
  videoKindCache.set(id, k);
  return k;
}

// Which Facebook Page each campaign promotes, so auto-named "Post: …" boosts can be matched
// to a client by Page. Page names come from the ad account's promoted-Pages list first (works
// even for client Pages you don't manage), then from the Page itself.
const pageNameCache = new Map(); // only successful lookups are cached
async function campaignPages(token, actId, campaignIds) {
  const pageOf = {}, typeOf = {}, videosOf = {}, storyOf = {};
  if (!campaignIds.length) return pageOf;
  try {
    for (let i = 0; i < campaignIds.length; i += 50) {
      const chunk = campaignIds.slice(i, i + 50);
      const ads = await allStatuses(`/${actId}/ads`, {
        fields: 'campaign_id,creative{actor_id,effective_object_story_id,object_type,video_id,object_story_spec{page_id,video_data{video_id}}},adset{promoted_object{page_id}}',
        filtering: [{ field: 'campaign.id', operator: 'IN', value: chunk }], limit: 500,
      }, { field: 'effective_status', operator: 'IN', value: AD_STATUSES }, token);
      for (const ad of ads) {
        const c = ad.creative || {};
        const pid = ad.adset?.promoted_object?.page_id || c.object_story_spec?.page_id || c.actor_id
          || String(c.effective_object_story_id || '').split('_')[0];
        if (pid && !pageOf[ad.campaign_id]) pageOf[ad.campaign_id] = String(pid);
        if (pid && c.effective_object_story_id && !storyOf[pid]) storyOf[String(pid)] = String(c.effective_object_story_id);
        if (c.object_type) { const t = typeOf[ad.campaign_id]; typeOf[ad.campaign_id] = !t || t === c.object_type ? c.object_type : (c.object_type === 'VIDEO' || t === 'VIDEO' ? 'VIDEO' : t); }
        // The video behind the ad: its own id, or the second half of the boosted post id (video posts share it).
        const vid = c.video_id || c.object_story_spec?.video_data?.video_id;
        const story = String(c.effective_object_story_id || '').split('_')[1];
        if (vid || story) (videosOf[ad.campaign_id] = videosOf[ad.campaign_id] || new Set()).add(String(vid || story));
      }
    }
  } catch (e) {
    if (e.needsLogin || e.rateLimited) throw e;
    console.error(`[meta] ${actId}: could not read ads for Page lookup:`, e.message);
  }
  let needed = [...new Set(Object.values(pageOf))].filter((p) => !pageNameCache.has(p));
  if (needed.length) { await loadPageDirectory(token); needed = needed.filter((p) => !pageNameCache.has(p)); }
  if (needed.length) {
    try {
      const promoted = await getAll(`/${actId}/promote_pages`, { fields: 'id,name', limit: 200 }, token);
      for (const p of promoted) if (p.name) pageNameCache.set(String(p.id), p.name);
    } catch (e) {
      if (e.needsLogin || e.rateLimited) throw e;
      console.error(`[meta] ${actId}: promote_pages failed:`, e.message);
    }
    for (const p of needed.filter((x) => !pageNameCache.has(x))) {
      try { const n = (await get(`/${p}`, { fields: 'name' }, token)).name; if (n) pageNameCache.set(p, n); }
      catch (e) { if (e.needsLogin || e.rateLimited) throw e; }
    }
    // Last try: the boosted post itself says which Page posted it ("from": { name }).
    for (const p of needed.filter((x) => !pageNameCache.has(x) && storyOf[x])) {
      try { const f = (await get(`/${storyOf[p]}`, { fields: 'from' }, token)).from; if (f && f.name && String(f.id) === p) pageNameCache.set(p, f.name); }
      catch (e) { if (e.needsLogin || e.rateLimited) throw e; }
    }
  }
  const out = Object.fromEntries(Object.entries(pageOf).map(([cid, pid]) => [cid, { id: pid, name: pageNameCache.get(pid) || '' }]));
  for (const [cid, t] of Object.entries(typeOf)) (out[cid] = out[cid] || { id: '', name: '' }).type = t;
  // Live or post? Ask Meta whether the boosted video was a Facebook live broadcast.
  for (const [cid, set] of Object.entries(videosOf)) {
    if (typeOf[cid] && typeOf[cid] !== 'VIDEO') { (out[cid] = out[cid] || { id: '', name: '' }).boost = 'post'; continue; }
    let kind = '';
    for (const v of set) { const k = await videoKind(v, token); if (k === 'live') { kind = 'live'; break; } if (k === 'post') kind = 'post'; }
    if (kind) (out[cid] = out[cid] || { id: '', name: '' }).boost = kind;
  }
  return out;
}

// IDs of the account's currently active campaigns — one cheap call, used to spot new campaigns.
async function activeCampaignIds(token, actId) {
  const rows = await getAll(`/${actId}/campaigns`, {
    fields: 'id', filtering: [{ field: 'effective_status', operator: 'IN', value: ['ACTIVE', 'IN_PROCESS'] }], limit: 500,
  }, token);
  return rows.map((r) => r.id);
}

// Names of every Page you can see through Business portfolios (owned + client Pages shared
// with the business) and Pages you manage directly. Doesn't need access to the Page itself.
let directoryLoadedAt = 0;
async function loadPageDirectory(token, force = false) {
  if (!force && Date.now() - directoryLoadedAt < 10 * 60 * 1000) return; // at most every 10 min
  directoryLoadedAt = Date.now();
  const add = (list) => { for (const p of list || []) if (p && p.id && p.name) pageNameCache.set(String(p.id), p.name); };
  const soft = async (fn) => { try { return await fn(); } catch (e) { if (e.needsLogin || e.rateLimited) throw e; console.error('[meta] page directory:', e.message); return []; } };
  add(await soft(() => getAll('/me/accounts', { fields: 'id,name', limit: 200 }, token)));
  const businesses = await soft(() => getAll('/me/businesses', { fields: 'id,name', limit: 100 }, token));
  for (const b of businesses) {
    add(await soft(() => getAll(`/${b.id}/owned_pages`, { fields: 'id,name', limit: 200 }, token)));
    add(await soft(() => getAll(`/${b.id}/client_pages`, { fields: 'id,name', limit: 200 }, token)));
  }
}
const knownPageNames = () => Object.fromEntries(pageNameCache);
const rememberPageNames = (map, force = false) => { for (const [id, n] of Object.entries(map || {})) if (n && (force || !pageNameCache.has(id))) pageNameCache.set(id, n); };

// Graph returns "2026-09-29T13:28:04+0700"; add the colon so Date.parse is reliable.
function parseTime(s) {
  if (!s) return null;
  const t = Date.parse(String(s).replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(t) ? null : t;
}

module.exports = { get, campaignDates, adAccount, videoKind, adInsights, adDiagnostics, adSpendByCampaign, campaignSetups, describeTargeting, campaignResult, activeCampaignIds, loadPageDirectory, knownPageNames, rememberPageNames, MetaError, loginUrl, exchangeCode, me, adAccounts, accountSpend, accountSpendRange, campaignSpend, campaignSpendRange };
