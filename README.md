# Boost Desk

Daily Facebook boost checklist for your agency. Your team logs in with Facebook, and the app reads Ads Manager directly through Meta's official Marketing API — no Supermetrics or other third-party service.

**Each admin has their own workspace.** When someone logs in with Facebook for the first time, their Boost Desk is empty. Tapping **Sync from Meta** loads only the ad accounts and spend that *their* Facebook login can see. Clients, synced days, reports and settings are never shared between admins. Telegram groups are private too: each account links a group by sending its own **/link CODE** in the group (shown in the client's Edit window), and only that account sees and can use it.

**What it does**

- **Motion** — rolling ticker numbers, "+$" flash when new spend arrives, LIVE NOW badge (live started < 2 h ago), chart tooltips, period slide, a small celebration when a report is sent or an invoice is paid, loading shimmer, sliding tab highlight. All motion turns off for people who set "reduce motion".
- **Dashboard (main page)** — tap a client to see each live (start time, campaigns, spend) and boost posts, day by day; Sync from Meta and "Spend not matched" live here too. Every client's spend for the day, pulled from Ads Manager. Live campaigns go to the client whose **Facebook Page** the ad promotes — the same way boost posts match — so a typo in the campaign name doesn't matter. If Meta hides the Page, the campaign name is used instead (`DC Shop | 29` → DC Shop). For live clients, campaigns that start within 30 minutes of each other count as one live (Live 1, Live 2, …). Ticks, live times and notes are saved.
- **Ad accounts** — every ad account you can access: status (with the reason if disabled), balance due, spend limit left, lifetime spend, and today's spend. Tick which accounts are included in the spend sync.
- **Clients** — name, one or more Facebook Pages (spend from any of them counts for that client) and type (live / post / both). Budgets are set by each client, so the app records what was actually spent.
- **Boost posts** — Meta names these automatically (`Post: "…"`), so the app looks up which Facebook Page each boosted post belongs to and gives the spend to the client with that Page name. This works even when one ad account boosts posts for many Pages. For *Post + live* clients, boosted posts go in the post row and named campaigns go in the live rows.
- **Tax in client reports** — client reports show the total plus 10% tax, e.g. `💰 Total: $211.95 +Tax 10% = $233.15`. Change it with `TAX_RATE` (0 turns it off).
- **Telegram** — the day's report is sent to your group automatically every night (default 21:00), after a fresh sync.
- **Background auto sync** (nothing to tap, nothing shown in the app) — every 5 minutes it checks for **newly created campaigns** and pulls their spend right away; every hour it refreshes today and yesterday; every morning at 05:30 it refreshes the last 30 days, since Meta keeps finalizing late spend. It only runs for admins who have tapped **Sync from Meta** at least once and whose Facebook login is still valid, and it never runs at the same time as a manual sync. Set `AUTO_SYNC=off` to turn it off for everyone.
- **Teams** — on the Admin tab the owner creates teams (e.g. a PM and their media buyers) and adds people; the Admin table then shows spend per team with team totals and % of all spend. Each person is in one team.
- **Profit** (Admin menu) — a monthly book, moved in from the old Ads & Profit Tracker: ad accounts with balance and threshold (tap **Fill from Meta** to copy them from your own ad accounts, the ones on your Ad accounts tab), client to-receive and boost deposits (លុយភ្ញៀវតម្កល់ប៊ូស), ABA, carry-over (taken out of the profit to split), and the profit split per person and service type. **Every person has their own Profit book.** Profit admins (the app owner, plus anyone set to Admin on the **Access** page) can pick anyone's book to look at it (view only), and only they change the split rules and the people list, which every book shares. On Access each person is Own book (the default for Facebook logins), Admin or No access. On first start it copies the old tracker's data into the owner's book once if `TRACKER_URL` and `TRACKER_EXPORT_KEY` are set.
- **Admin dashboard** — the owner, plus anyone the owner ticks under **Can see Admin** (Team & Telegram → Accounts & auto sync), gets an **Admin** tab with every account's spend for Today, Yesterday, Last 7 days, This month, Last month or This year: total across all accounts (+tax), live vs post, lives, clients with spend and last sync per account. Tap an account to see its clients.
- **Auto sync control (app owner only)** — on **Team & Telegram**, the owner sees every account that has logged in, and can turn auto sync on or off for each one (or all at once), see when it last ran, and tap **Run now**. The owner can also **Remove** an account: that deletes its clients, synced days and settings, logs it out, and blocks that Facebook account from logging in again (nothing in Facebook or Ads Manager is touched). Removed accounts are listed below with **Restore access**. Other admins don't see this panel. The owner is the admin with the most clients when the feature first starts; set `OWNER_FB_ID` in Railway to choose someone else.
- **Sync from Meta** — one tap pulls and saves the **last 30 days** (or the whole month when you're looking at an older date).
- **Dashboard** — every client's spend for **Today, Yesterday, Last 7 / 30 days, This month, Last month, This year, Last year or any custom range** (year view is grouped by month): live vs post spend, number of lives, spend per day, share of total, and a spend-per-day chart. Search by client or Page, filter by type, sort any column, tap a day or client to drill in.

The app only asks for `ads_read` (read-only) and `business_management`. It never changes your ads.

---

## 1. Create the Meta app (one time, ~10 minutes)

1. Go to **developers.facebook.com → My Apps → Create app**.
2. Choose the use case for **Marketing API / managing ads** (app type **Business**) and connect it to your Business portfolio.
3. Add the product **Facebook Login for Business**.
   - In **Settings**, add this to **Valid OAuth Redirect URIs**:
     `https://YOUR-DOMAIN/auth/facebook/callback`
   - In **Configurations → Create configuration**: choose **User access token**, and pick the permissions **ads_read** and **business_management**. Copy the **Configuration ID** into `FB_CONFIG_ID`.
   - (If your app uses classic **Facebook Login** instead, leave `FB_CONFIG_ID` empty — the app then asks for the scopes directly.)
4. **App settings → Basic**: copy **App ID** → `FB_APP_ID` and **App secret** → `FB_APP_SECRET`. Add your domain to **App domains**.
5. **App roles → Roles**: add each team member as **Tester** (or Developer). They accept the invite at developers.facebook.com/requests.

> While the app stays in **Development mode**, only people with a role in the app can log in. That's what you want for you and your team — no App Review needed. Each person sees the ad accounts their own Facebook account has access to.

## 2. Create the Telegram bot (optional)

1. In Telegram, message **@BotFather** → `/newbot` → copy the token into `TELEGRAM_BOT_TOKEN`.
2. Add the bot to your team group and send any message in the group.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id` (starts with `-100`) into `TELEGRAM_CHAT_ID`.

## 3. Deploy on Railway

1. Push this folder to a new GitHub repo, then in Railway: **New Project → Deploy from GitHub repo**.
2. In the same project: **New → Database → PostgreSQL**. Railway adds `DATABASE_URL` to your app (use a reference variable `${{Postgres.DATABASE_URL}}` if it doesn't).
3. **Settings → Networking → Generate domain**. Put that URL in `BASE_URL` and in the Meta redirect URI from step 1.
4. **Variables**: add everything from `.env.example`. Generate the two secrets with `openssl rand -hex 32` (run it twice).
5. Deploy. Tables are created automatically on first start.
6. Open the URL → **Continue with Facebook**. Your ad accounts load on the first login.

Run locally instead: `cp .env.example .env`, fill it in, then `npm install` and `node --env-file=.env server.js` (Node 20+). Use `BASE_URL=http://localhost:3000` and add `http://localhost:3000/auth/facebook/callback` as a redirect URI.

## 4. First use

1. **Clients** tab → add each client and their **Facebook Pages** (`DC Shop`, `CosMe`, `LR Shop`…). A client with two or three Pages gets all of them listed. After a sync, the Page picker suggests every Page name Meta reported. Pages that don't belong to any client show up on the Checklist with **New client** and **Add to client** buttons.
2. Lives and boost posts both match automatically by the client's Facebook Page name (then by campaign name). The **Ad account** field is only a fallback, for a client whose Page can't be looked up.
3. **Ad accounts** tab → **Refresh from Meta**, then untick accounts that aren't used for client boosts.
4. **Checklist** → **Sync from Meta**. Anything that didn't match a client is listed under *Spend not matched to a client*.

## Good to know

- **Facebook logins last about 60 days.** The Team tab shows when each login expires, and the Telegram report warns a week before. Just log in again.
- Background syncs and the nightly report use each admin's own login. Days refreshed in the background show **Auto sync** as "last synced by".
- Spend is in each ad account's currency (usually USD). Non-USD accounts show their currency on the Ad accounts tab.
- Meta limits how often apps can call the API. With ~20 ad accounts and hourly sync you're well within limits; if Meta asks you to slow down, the app says so and you can try again a few minutes later.
- Change `LIVE_GAP_MINUTES` if your lives are closer together or further apart than 30 minutes.

## WorkDesk MCP

A read-only [MCP](https://modelcontextprotocol.io) endpoint, `POST /mcp`, lets WorkDesk Pro read **one** Boost Desk user's own ad accounts and clients (the same lists that user sees in **Ad accounts** and **Clients** — never another user's data, never the Admin/Owner overview).

- Set `WORKDESK_MCP_KEY` (24+ characters, e.g. `openssl rand -hex 32`) and `WORKDESK_MCP_USER` (that user's Facebook ID, `users.fb_id`). If either is empty, the key is too short, or the user doesn't exist, `/mcp` answers 404.
- WorkDesk sends `Authorization: Bearer <WORKDESK_MCP_KEY>`; a missing or wrong key gets 401. Streamable HTTP, stateless, JSON answers; `GET`/`DELETE /mcp` answer 405. Rate limit: 120 calls a minute per address.
- Two tools, no arguments: `list_ad_accounts` → `{ "accounts": [...] }` and `list_clients` → `{ "clients": [...] }` (active clients). Fields Boost Desk doesn't keep are left out. No tokens, cards, passwords or Telegram ids are ever returned.

```bash
curl -s https://<your-app>/mcp -H "Authorization: Bearer $WORKDESK_MCP_KEY" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_clients","arguments":{}}}'
```

## Files

```
server.js            routes: Facebook login, API, pages
src/meta.js          Meta Graph / Marketing API client
src/sync.js          matching campaigns to clients, live grouping, report text
src/jobs.js          background auto sync (new campaigns, hourly, daily) + nightly Telegram report
src/db.js            Postgres tables and queries
src/crypto.js        encrypts Facebook tokens at rest (AES-256-GCM)
src/telegram.js      Telegram sender
public/              login page and the app (plain HTML/CSS/JS)
test/                npm test — checks live grouping on real campaign names
```

---

## Code layout (for developers)

- `server.js` — start-up, middleware (security headers, rate limits, sessions) and one line per area that mounts its routes, in order.
- `src/routes/*.js` — the routes of one area each (auth, sites, team, admin, clients, invoices, reports, orders, task menu…). Each exports `mount(app, api, deps)`; `deps` are the shared helpers from `server.js` (names declared later are passed as getters).
- `src/*.js` — the work itself: Meta sync (`sync.js`, `meta.js`), database (`db.js`), Telegram, invoices, AI, jobs, backups…
- `public/` — the web app (`index.html`, `assets/app.js`, `assets/app.css`); `extension/` — the AdsCheck browser extension (the download zip is built from it).
- Tests: `npm test` (the database tests need `TEST_DATABASE_URL`, an empty Postgres database); `npm run lint`. GitHub Actions runs both on every push.
