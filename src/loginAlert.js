// When a PM's Facebook login stops working (password changed, session ended, expired), auto sync fails silently and the
// day's spend and orders stop coming in (Nang Sokhy, 30 Nov 2026: a day at $0). The PM gets one Telegram message a day in
// their own linked chat, telling them to log in again. Only to the PM, never to clients.
const db = require('./db');

const DEAD = /session has been invalidated|Error validating access token|has expired|changed (their|the) password|login has expired|code 190|OAuthException/i;
const isDeadLogin = (msg) => DEAD.test(String(msg || ''));
const text = (name) => `⚠️ Boost Desk មិនអាចទាញទិន្នន័យពី Facebook បានទេ ព្រោះ Facebook login របស់ ${name || 'អ្នក'} ផុតកំណត់ហើយ។\n\nសូមធ្វើឥឡូវ៖\n1. បើក Boost Desk ហើយចុច Log out\n2. Log in ដោយ Facebook ម្តងទៀត ហើយចុច Allow គ្រប់សិទ្ធិ Page\n\nបើមិនធ្វើទេ ចំណាយ និង Order របស់ភ្ញៀវថ្ងៃនេះ នឹងមិនចូល Boost Desk ទេ។`;

// error: the sync error message. day: today (Phnom Penh). Returns true when a message was sent.
async function maybeAlert(user, error, day, send = (t, chat) => require('./telegram').send(t, chat)) {
  if (!user || !isDeadLogin(error)) return false;
  if ((await db.getUserSetting(user.fb_id, 'loginAlertDay', '')) === day) return false; // once a day
  const chat = await db.getUserSetting(user.fb_id, 'tgChat', null); if (!chat || !chat.id) return false;
  await send(text(user.name), String(chat.id));
  await db.setUserSetting(user.fb_id, 'loginAlertDay', day);
  return true;
}

module.exports = { isDeadLogin, maybeAlert, text };
