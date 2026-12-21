// WorkDesk MCP — a read-only MCP endpoint (POST /mcp) so the owner's other app, WorkDesk Pro, can pull ONE Boost Desk
// user's ad accounts and clients (owner, 21 Dec 2026).
//
//   · Streamable HTTP, stateless (no session ids), JSON answers. GET and DELETE /mcp answer 405.
//   · Mounted in server.js BEFORE the login wall, the cookie session and the /api same-origin check: no cookie, no
//     redirect to /login. Its own rate limit, like /public-api.
//   · OFF (404) unless both are set: WORKDESK_MCP_KEY (24+ characters) and WORKDESK_MCP_USER (the user's Facebook ID,
//     users.fb_id — the id every workspace's data is keyed by; usernames and names can change, this can't).
//   · Auth: "Authorization: Bearer <WORKDESK_MCP_KEY>", compared in constant time on sha256 hashes. Wrong/missing → 401.
//   · Only that user's own ad accounts and clients — the same lists they see in Ad accounts and Clients — read with the
//     owner filter every Boost Desk query uses. Never tokens, encrypted values, cards, passwords or Telegram ids.
//   · Fields Boost Desk doesn't have (pixel, reach, contact, package, renewal, …) are left out, never made up.
const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const sync = require('../sync');
const net = require('../net');

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? undefined : Number(v));
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const hasLive = (c) => c.type === 'live' || c.type === 'both'; // same rules as sync.js
const hasPost = (c) => c.type === 'post' || c.type === 'both';
const actOf = (id) => String(id || '').replace(/^act_/, '');
// Facebook's account_status → the words WorkDesk expects; any other code stays numeric.
const STATUS = { 1: 'Active', 201: 'Active', 2: 'Disabled', 3: 'Unsettled' };
const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

function settings(env = process.env) {
  const key = String(env.WORKDESK_MCP_KEY || '').trim(), user = String(env.WORKDESK_MCP_USER || '').trim();
  return { key: key.length >= 24 ? key : '', user };
}

/** One ad account as WorkDesk wants it (row from accountsWithToday). Only these fields leave Boost Desk. */
function accountOut(a, clientsOf = {}) {
  const i = a.info || {}, code = num(i.statusCode), threshold = num(i.threshold), balance = num(i.balance), id = actOf(a.id);
  const cap = num(i.spendCap);
  return drop({
    ad_account_id: id,
    name: a.name || i.name || '',
    client_name: clientsOf[id] && clientsOf[id].length ? clientsOf[id].join(', ') : undefined,
    status: code === undefined ? undefined : STATUS[code] || code,
    currency: i.currency || undefined,
    timezone: i.timezone || undefined,
    balance,
    threshold,
    remain_threshold: threshold !== undefined ? r2(threshold - (balance || 0)) : undefined,
    total_spent: num(i.amountSpent),
    spent_today: num(i.todaySpend),
    spend_limit: cap > 0 ? cap : undefined,
    business_id: i.business && i.originalId && /^\d+$/.test(String(i.originalId)) ? String(i.originalId) : undefined,
    bm_name: i.business || undefined,
  });
}

/** Spend per client over [from, to] from the saved day entries, with the dashboard's live/post rules (no campaign rows read). */
async function spendBy(owner, clients, from, to) {
  const byId = new Map(clients.map((c) => [c.id, c])), out = {};
  for (const r of await db.monthEntries(owner, from, to)) {
    const c = byId.get(r.client_id); if (!c) continue;
    const e = r.data || {};
    let t = hasPost(c) ? Number((e.post || {}).spend) || 0 : 0;
    if (hasLive(c)) for (const l of Object.values(e.lives || {})) t += Number(l && l.spend) || 0;
    out[c.id] = r2((out[c.id] || 0) + t);
  }
  return out;
}
const messagesOf = (p) => (!p ? undefined : p.resultType === 'message' ? p.results || 0 : !(p.results > 0) ? 0 : undefined);
function pageUrl(c) {
  for (const p of [...(c.pages || []), c.match]) {
    const s = String(p || '').trim();
    if (/^https?:\/\/(www\.|m\.|web\.)?facebook\.com\//i.test(s)) return s;
    if (/^\d{5,20}$/.test(s)) return `https://www.facebook.com/${s}`;
  }
  return undefined;
}

function makeData(deps) {
  const today = () => sync.todayIn();
  const monthStart = (d) => d.slice(0, 8) + '01';
  const prevMonth = (d) => { const end = sync.addDays(monthStart(d), -1); return [monthStart(end), end]; };

  async function listAdAccounts(owner) {
    const list = await deps.accountsWithToday(owner);
    // Which clients' ads ran on each account in the last 30 days (Boost Desk's own match), biggest spender first.
    const clientsOf = {};
    try {
      const d = await sync.dashboard(owner, sync.addDays(today(), -29), today());
      const spendOn = {};
      for (const c of d.clients || []) if (!c.archived) for (const a of c.accounts || []) { const k = actOf(a.id); (spendOn[k] = spendOn[k] || []).push([c.name, a.spend || 0]); }
      for (const [k, xs] of Object.entries(spendOn)) clientsOf[k] = xs.sort((x, y) => y[1] - x[1]).map((x) => x[0]);
    } catch (_) { /* client_name is left out */ }
    return { accounts: list.map((a) => accountOut(a, clientsOf)) };
  }

  async function listClients(owner) {
    const clients = (await db.listClients(owner)).filter((c) => !c.archived);
    const t = today(), [pFrom, pTo] = prevMonth(t);
    const first = (await db.pool.query(`SELECT to_char(min(e.day),'YYYY-MM-DD') AS d FROM day_entries e JOIN clients c ON c.id=e.client_id WHERE c.owner=$1`, [owner])).rows[0]?.d || t;
    const [life, todayS, month, prev] = await Promise.all([
      spendBy(owner, clients, first, t), spendBy(owner, clients, t, t),
      sync.dashboard(owner, monthStart(t), t), sync.dashboard(owner, pFrom, pTo),
    ]);
    const byId = (d) => new Map((d.clients || []).map((c) => [c.id, c]));
    const m = byId(month), p = byId(prev);
    // Service fees invoiced to the client (Payments tab), by invoice date: this month and last month.
    const inv = (await db.pool.query(`SELECT client_id, SUM(CASE WHEN date >= $2 THEN total ELSE 0 END) AS cur, SUM(CASE WHEN date < $2 THEN total ELSE 0 END) AS prev
      FROM invoices WHERE owner=$1 AND date BETWEEN $3 AND $4 GROUP BY client_id`, [owner, monthStart(t), pFrom, t])).rows;
    const rev = new Map(inv.map((r) => [Number(r.client_id), r]));
    return {
      clients: clients.map((c) => drop({
        client_id: c.id,
        client_name: c.name,
        page_url: pageUrl(c),
        messages: messagesOf(m.get(c.id)),
        prev_messages: messagesOf(p.get(c.id)),
        revenue: r2(rev.get(c.id)?.cur || 0),
        prev_revenue: r2(rev.get(c.id)?.prev || 0),
        total_spent: life[c.id] || 0,
        spent_today: todayS[c.id] || 0,
      })),
    };
  }
  return { listAdAccounts, listClients };
}

function buildServer(owner, data) {
  const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
  const server = new McpServer({ name: 'boost-desk', version: '1.0.0' }, { capabilities: { tools: {} } });
  const tool = (name, description, fn) => server.registerTool(name, { description, inputSchema: {}, annotations: { readOnlyHint: true } }, async () => {
    try { return { content: [{ type: 'text', text: JSON.stringify(await fn(owner)) }] }; } catch (e) {
      console.error(`[workdesk mcp] ${name}:`, e.message);
      return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: 'Boost Desk could not read this right now.' }) }] };
    }
  });
  tool('list_ad_accounts', "The Boost Desk user's own ad accounts: status, balance, threshold, spend today and in total, business manager.", data.listAdAccounts);
  tool('list_clients', "The Boost Desk user's own active clients: Page, messages and service revenue this month vs last month, spend today and in total.", data.listClients);
  return server;
}

module.exports = function mountWorkdeskMcp(app, deps) {
  const cfg = settings();
  const data = makeData(deps);
  // OFF unless both env vars are set and the user exists (checked on every call: a removed user turns it off at once).
  const owner = async () => (cfg.key && cfg.user ? ((await db.getUser(cfg.user)) ? cfg.user : null) : null);
  const off = (res) => res.status(404).json({ error: 'Not found.' });
  const auth = (req) => {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(req.get('authorization') || '');
    return !!m && crypto.timingSafeEqual(hash(m[1]), hash(cfg.key));
  };
  app.use('/mcp', net.rateLimit(120, 60000, 'mcp'));
  app.all('/mcp', express.json({ limit: '1mb' }), async (req, res) => {
    try {
      const who = await owner();
      if (!who) return off(res);
      if (req.method !== 'POST') return res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
      if (!auth(req)) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });
      const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
      const server = buildServer(who, data);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => { transport.close().catch(() => {}); server.close().catch(() => {}); });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      console.error('[workdesk mcp]', e.message);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error.' }, id: null });
    }
  });
};
module.exports.settings = settings;
module.exports.accountOut = accountOut;
module.exports.pageUrl = pageUrl;
