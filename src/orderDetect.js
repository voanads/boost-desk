// Finds a customer's phone number in a Messenger message or a comment — the same rules adsbox.biz uses
// (how_we_detected_order, Nov 2026), ported from PHP. Rule: no phone = no order. Pure functions, no database.

const KHMER_DIGITS = { '០': '0', '១': '1', '២': '2', '៣': '3', '៤': '4', '៥': '5', '៦': '6', '៧': '7', '៨': '8', '៩': '9' };

// Khmer numerals → 0-9, and a letter O next to a digit → 0 ("O12345678", "12O345678"). A word like "Orussey" is left alone.
function normalizeDigits(s) {
  return String(s || '')
    .replace(/[០-៩]/g, (c) => KHMER_DIGITS[c])
    .replace(/(?<=\d)[Oo]|[Oo](?=\d)/g, '0');
}

// One comparable form: "+855 12 345 678", "85512345678" and "012-345-678" all become "012345678".
// Anything that does not start with 0 is not a Cambodian phone (prices, dates, ids, product codes) → ''.
function normalizePhone(phone) {
  let p = normalizeDigits(phone).replace(/\D/g, '');
  if (!p) return '';
  if (p.startsWith('855') && p.length >= 11) p = '0' + p.slice(3); // only when long enough to really be +855 (so "855000" stays a price)
  return p[0] === '0' ? p : '';
}

// First match wins, like the adsbox.biz webhook.
const PATTERNS = [
  /\b(0\d{8,9})\b/,                              // 0xxxxxxxx(x)
  /[^\d](0\d{8,9})(?:[^\d]|$)/,                  // after a non-digit
  /^(0\d{8,9})(?!\d)/,                           // at the start (not the first digits of a longer number)
  /\b(0\d{2}[\s\-]?\d{3}[\s\-]?\d{3,4})\b/,      // with spaces or dashes
  /(\+855\s?\d{2}\s?\d{3}\s?\d{3,4})/,           // +855 12 345 678
  /\b(855\d{8,9})\b/,                            // 85512345678
  /\b(\d{3}[\s\-.]\d{3}[\s\-.]\d{3,4})\b/,       // xxx-xxx-xxx(x)
];
const MIN = 9, MAX = 12;

function extractPhone(text) {
  const s = normalizeDigits(text);
  if (!s.trim()) return null;
  for (const re of PATTERNS) {
    const m = s.match(re); if (!m) continue;
    const p = normalizePhone(m[1]);
    if (p.length >= MIN && p.length <= MAX) return p;
  }
  return null;
}

// A returning customer counts as an order only when the message shows they are buying (owner, 1 Dec 2026): an order word,
// a quantity, a product code, or where to send it. A question ("ប៉ុន្មាន?", "មានទេ?"), a photo or a sticker alone does not.
const BUY = [
  /យក|ទិញ|ក[ុម]*ម៉ង់|ម៉ង់|បញ្ជាទិញ|ចង់បាន|ថែម|ដដែល|ដូចមុន|ដូចលើកមុន|ផ្ញើមក|ផ្ញើឲ្យ|ផ្ញើអោយ|ផ្ញើទៅ|ដឹកមក|ដឹកទៅ|បង់ប្រាក់|ផ្ទេរ|វេរ/,
  /វី?រ[ៈះ]?\s*ប៊ុន\s*ថាំ|វិរៈ|J\s*&\s*T|JNT|ខេត្ត|ស្រុក|ភូមិ|ឃុំ|សង្កាត់|ផ្លូវ\s*\d|ផ្ទះលេខ|ទីតាំង/i,
  /\b(order|buy|cf|confirm)\b/i,
  /\d+\s*(ដប|ឈុត|កញ្ចប់|ប្រអប់|គីឡូ|kg|ដុំ|ចាន|កែវ|អាវ|ខោ|គូ|ផ្លែ|កំប៉ុង|pcs|set)/i,
  /(^|\s)[A-Za-z]{1,2}\s?\d{1,3}(\s|$)/, // a product code from the Live: F1, A12, B 3
];
const ASK = /[?？]\s*$|ប៉ុន្មាន\s*[?？]?\s*$|មានទេ|អត់ទេ|ឬទេ|ម៉េច|យ៉ាងម៉េច|ណាខ្លះ/;
function isBuying(text) {
  const t = normalizeDigits(text || '').trim(); if (!t) return false;
  if (!BUY.some((re) => re.test(t))) return false;
  return !(ASK.test(t) && !/យក|ទិញ|ក[ុម]*ម៉ង់|ម៉ង់/.test(t)); // "a question with no order word" is still a question
}

module.exports = { normalizeDigits, normalizePhone, extractPhone, isBuying };
