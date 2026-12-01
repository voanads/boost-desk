// Public Privacy Policy and Data Deletion pages (no login) — required by Meta to publish the Boost Desk app.
// /privacy, /terms and /data-deletion. Plain HTML, English + Khmer summary. Public app since 1 Dec 2026.
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Boost Desk (ADS BOX)</title><link rel="icon" href="/assets/logo.svg">
<style>body{margin:0;font-family:Inter,system-ui,-apple-system,sans-serif;background:#f6f7f9;color:#0f172a;line-height:1.6}
main{max-width:760px;margin:0 auto;padding:40px 20px 64px}h1{font-size:28px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 6px}
.muted{color:#64748b;font-size:14px}a{color:#1d4ed8}ul{padding-left:20px}.box{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:16px 18px;margin-top:20px}
header{display:flex;align-items:center;gap:10px;margin-bottom:24px}header img{width:36px;height:36px}</style></head>
<body><main><header><img src="/assets/logo.svg" alt=""><b>Boost Desk · ADS BOX</b></header>${body}</main></body></html>`;

const CONTACT = `<p>ADS BOX, TL05, Phum Preysor, Sangkat Dangkao, Khan Dangkao, Phnom Penh, Cambodia · <a href="https://adsbox.agency">adsbox.agency</a></p>`;

const privacy = page('Privacy Policy', `
<h1>Privacy Policy</h1><p class="muted">Last updated: 1 December 2026</p>
<p>Boost Desk is a web app made by ADS BOX, a Facebook advertising company in Cambodia. Advertising agencies and businesses use it to see their Facebook boost spend, report results to their clients, and count customer orders from their Facebook Pages. Anyone can sign up with Facebook. Each account (workspace) only sees the ad accounts and Pages its own Facebook login can access.</p>

<h2>What we receive from Meta, and why</h2>
<ul>
<li><b>Your Facebook profile</b> (public_profile): your name, Facebook ID and profile picture, to sign you in and show who did what in your workspace.</li>
<li><b>Ad accounts</b> (ads_read, business_management): the ad accounts you can access (also through your Business Manager), and their campaigns, daily spend, results, and for the ads you open, their picture, text and audience. Read only: Boost Desk never creates, changes or pauses ads.</li>
<li><b>Pages</b> (pages_show_list, business_management): the list of Pages you manage, so you can choose which Pages to connect and match ad spend to the right client.</li>
<li><b>Orders from Pages you connect</b> (pages_manage_metadata, pages_messaging, pages_read_user_content, pages_read_engagement): for each Page you choose to connect, Boost Desk subscribes to new Messenger messages and comments (including comments on Live videos and posts) and reads them as they arrive, only to count orders: a message or comment that contains a phone number counts as one order. Boost Desk does not send messages or reply to anyone.</li>
</ul>

<h2>What we keep</h2>
<ul>
<li>Your account: name, Facebook ID, picture, and your Facebook login token (stored encrypted).</li>
<li>Ad data: the ad accounts, campaigns and daily spend and results that were synced, and the clients, notes, plans, invoices and reports you create in Boost Desk.</li>
<li>Orders: only daily order counts per Page. We do <b>not</b> store message text, comments, customer names, phone numbers or addresses. To avoid counting one customer twice in a day and to tell new from returning customers, we keep a one-way keyed hash of the phone number and of the sender's Page-scoped ID; it cannot be turned back into the number or the person. Page access tokens are stored encrypted.</li>
</ul>

<h2>Who else handles the data</h2>
<p>We do not sell data and do not use it for advertising profiles. These service providers process it for us, only to run Boost Desk:</p>
<ul>
<li><b>Railway</b> (servers and database, Singapore region).</li>
<li><b>Telegram</b>: reports, plans and alerts are sent only to the Telegram groups and chats you choose to link.</li>
<li><b>Anthropic (Claude) or Google (Gemini)</b>: only if you use the AI advice features, the numbers and text needed for that answer (for example a client's spend, results and ad text) are sent to the AI provider to write the advice, under that provider's API terms.</li>
<li><b>Backup storage</b>: encrypted copies of the database, kept to recover from mistakes.</li>
</ul>
<p>ADS BOX staff can see workspaces only to give support or fix problems, and the owner of a team can see the workspaces of the people they add to that team.</p>

<h2>How long</h2>
<p>We keep your data while your account is active. If you remove the app or ask us to delete your data, we delete it within 30 days (see <a href="/data-deletion">Data deletion</a>). Older backup copies can still contain it until they are deleted.</p>

<h2>Your choices</h2>
<ul>
<li>Disconnect a Page at any time: Boost Desk → Orders → Pages → Remove, or Page settings → Business integrations → Boost Desk → Remove.</li>
<li>Remove the app: Facebook → Settings &amp; privacy → Settings → Business integrations → Boost Desk → Remove.</li>
<li>Ask for a copy or deletion of your data: see <a href="/data-deletion">Data deletion</a>.</li>
</ul>

<h2>Contact</h2>${CONTACT}
<p>See also the <a href="/terms">Terms of Service</a>.</p>
<div class="box"><b>សង្ខេបជាភាសាខ្មែរ</b><br>Boost Desk ជាកម្មវិធីរបស់ ADS BOX សម្រាប់ភ្នាក់ងារផ្សាយពាណិជ្ជកម្ម និងអាជីវកម្ម ដើម្បីមើលការចំណាយ Boost រាយការណ៍ជូនអតិថិជន និងរាប់ order ពី Page។ យើងអានទិន្នន័យផ្សាយពាណិជ្ជកម្មតែប៉ុណ្ណោះ (មិនកែប្រែ ads)។ សារ Messenger និង comment ត្រូវបានអានដើម្បីរាប់ order តែប៉ុណ្ណោះ ហើយយើងមិនរក្សាទុកអត្ថបទសារ ឈ្មោះ ឬលេខទូរស័ព្ទទេ។ យើងមិនលក់ទិន្នន័យទេ។ ដើម្បីលុបទិន្នន័យ សូមមើលទំព័រ Data deletion។</div>
`);

const terms = page('Terms of Service', `
<h1>Terms of Service</h1><p class="muted">Last updated: 1 December 2026</p>
<p>These terms apply to Boost Desk, a web app made by ADS BOX. By signing in you agree to them.</p>
<h2>Using Boost Desk</h2>
<ul>
<li>Sign in only with your own Facebook account, and connect only ad accounts and Pages you are allowed to manage.</li>
<li>You are responsible for what you and the people you add to your team do in your workspace, and for the reports and messages you send to your clients.</li>
<li>Follow Meta's Platform Terms and Advertising Policies. Do not use Boost Desk to collect personal data, to spam, or for anything illegal.</li>
</ul>
<h2>Your data</h2>
<p>Your data stays yours. We use it only to run Boost Desk, as described in the <a href="/privacy">Privacy Policy</a>. You can remove the app or ask us to delete your data at any time (<a href="/data-deletion">Data deletion</a>).</p>
<h2>Service</h2>
<p>We work to keep Boost Desk available and correct, but it is provided "as is": spend and order numbers come from Meta and can be late or change, so check important figures in Ads Manager. We may change or stop features, and may suspend accounts that break these terms.</p>
<h2>Contact</h2>${CONTACT}
`);

const deletion = page('Data deletion', `
<h1>Data deletion</h1><p class="muted">Boost Desk · ADS BOX</p>
<p>Boost Desk does not store message text, customer names, phone numbers or addresses from your Pages, only daily order counts and one-way hashes (see the <a href="/privacy">Privacy Policy</a>).</p>
<h2>To stop and delete data</h2>
<ol>
<li><b>Remove the app:</b> Facebook → Settings &amp; privacy → Settings → Business integrations (or Apps and websites) → Boost Desk → Remove. For a Page: Page settings → Business integrations → Remove. Boost Desk then can no longer read anything.</li>
<li><b>Ask us to delete what is stored:</b> send a message to the ADS BOX Facebook Page or contact us at the address below with your Facebook name and the Pages concerned. We delete your account, its clients, synced ad data, reports, Page tokens and the Pages' order counts and hashes within 30 days, and confirm when it is done.</li>
</ol>
<h2>Contact</h2>${CONTACT}
<div class="box"><b>ការលុបទិន្នន័យ</b><br>ដក app Boost Desk ចេញពី Facebook settings ឬផ្ញើសារមក Page ADS BOX ដោយប្រាប់ឈ្មោះគណនី ឬ Page។ យើងនឹងលុបទិន្នន័យក្នុងរយៈពេល ៣០ ថ្ងៃ។</div>
`);

module.exports = (app) => {
  app.get(['/privacy', '/privacy-policy'], (req, res) => res.set('Cache-Control', 'public, max-age=300').type('html').send(privacy));
  app.get('/data-deletion', (req, res) => res.set('Cache-Control', 'public, max-age=300').type('html').send(deletion));
  app.get(['/terms', '/terms-of-service'], (req, res) => res.set('Cache-Control', 'public, max-age=300').type('html').send(terms));
};
