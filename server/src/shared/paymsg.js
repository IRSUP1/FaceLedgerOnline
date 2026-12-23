// GENERATED from /shared/paymsg.js by scripts/sync-shared.js - edit the original.
/*
 * b117: a bKash / Nagad / Rocket "money received" message → what to write in the khata.
 *
 *   parsePayMsg(text, ownNumbers) → { provider: 'bkash'|'nagad'|'rocket'|'', amount (paisa), sender: '01XXXXXXXXX',
 *                                     trxId (upper case, '' if none), at (ms or null) }  |  null
 *
 * Only money RECEIVED: sending, Cash Out, Payment to, bill pay, recharge, an agent's Cash In, OTPs and offers give
 * null. The amount is the one by the "received" words (or labelled Amount) — never the Balance, Fee or Charge.
 * The rules are tables (RECEIVED / NOT_RECEIVED / PROVIDERS): a new message format is a new line there.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLPayMsg = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BN = '০১২৩৪৫৬৭৮৯';
  const ascii = (s) => String(s == null ? '' : s).replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

  /** Words that say money came IN. */
  const RECEIVED = [
    /\bmoney\s+received\b/i,
    /\bcash\s*in\s+received\b/i,
    /\byou\s+have\s+received\b/i,
    /\breceived\s+(?:payment\s+)?(?:tk|৳|bdt|\d)/i,
    /(?:tk|৳)\s*[\d,.]+\s+received\b/i,
    /\breceived\s+from\b/i,
    /\breceived\b/i,
    /পেয়েছেন/, /পেয়েছেন/, /গ্রহণ\s*করেছেন/, /জমা\s*হয়েছে/, /জমা\s*হয়েছে/,
  ];
  /** Messages about money going OUT, or no money at all: never a payment received. */
  const NOT_RECEIVED = [
    /\bsend\s*money\b(?![\s\S]*\breceived\b)/i,
    /\bcash\s*out\b/i,
    /\bpayment\s+(?:of\s+)?(?:tk|৳|bdt)?\s*[\d,.]*\s*to\b/i,
    /\bpaid\s+to\b/i,
    /\bbill\s*pay/i,
    /\brecharge\b/i,
    /\bmobile\s+recharge\b/i,
    /\bcash\s*in\b(?![\s\S]*\breceived\b)/i, // (an agent's Cash In to this phone; "Cash In received" is money in)
    /\b(?:otp|verification\s+code|pin\s+code|one[-\s]?time\s+(?:password|code))\b/i,
    /\b(?:offer|cashback|discount|win|chance|দারুণ|অফার|ক্যাশব্যাক)\b/i,
    /পাঠিয়েছেন|পাঠানো\s*হয়েছে|ক্যাশ\s*আউট|রিচার্জ|বিল\s*পে|ভেরিফিকেশন\s*কোড|ওটিপি/,
  ];
  /** Which service: its name, else the shape of its messages. */
  const PROVIDERS = [
    { id: 'bkash', name: /\bbkash\b|বিকাশ/i, shape: /\bTrxID\b/i },
    { id: 'nagad', name: /\bnagad\b|নগদ/i, shape: /\bTxnID\b[\s\S]*|\bSender\s*:/i },
    { id: 'rocket', name: /\brocket\b|রকেট|\bdbbl\b|dutch[-\s]?bangla/i, shape: /\bA\/C\s*:?\s*\d{12}\b|\bTxnId\s*:\s*\d{8,}/i },
  ];
  const TRX = /(TrxID|TrxId|Trx ID|TxnID|TxnId|Txn ID|TransID|ট্রানজেকশন আইডি|লেনদেন নং)\s*[:#.-]?\s*([A-Za-z0-9]{8,14})/i;
  const NOT_THIS_AMOUNT = /(balance|bal\.?|ব্যালেন্স|fee|ফি|charge|চার্জ|commission|কমিশন|vat|ভ্যাট)\s*[:.]?\s*(?:is\s*)?(?:tk\.?|৳|bdt|টাকা)?\s*$/i;
  const AMOUNT = /(?:(tk\.?|৳|bdt)\s*([\d][\d,]*(?:\.\d+)?))|(?:([\d][\d,]*(?:\.\d+)?)\s*(tk\b|৳|টাকা|bdt))/gi;
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  // (Bangla letters such as য় come composed or as য + ়: both sides compared in one form)
  const nfd = (r) => new RegExp(r.source.normalize('NFD'), r.flags);
  for (const list of [RECEIVED, NOT_RECEIVED]) list.forEach((r, i) => { list[i] = nfd(r); });
  for (const p of PROVIDERS) p.name = nfd(p.name);
  const TRX_N = nfd(TRX);
  const mobileOf = (s) => { const m = /^(?:\+?88)?(01[3-9]\d{8})\d?$/.exec(ascii(s).replace(/[\s\-().]/g, '')); return m ? m[1] : ''; };

  function parsePayMsg(text, ownNumbers) {
    const raw = String(text == null ? '' : text).slice(0, 4000).normalize('NFD');
    const t = ascii(raw).replace(/\s+/g, ' ').trim();
    if (!t) return null;
    if (!RECEIVED.some((r) => r.test(t))) return null;
    if (NOT_RECEIVED.some((r) => r.test(t))) return null;
    // the amount: labelled "Amount", else the one nearest after (then before) the received words
    const recAt = (() => { for (const r of RECEIVED) { const m = r.exec(t); if (m) return m.index; } return 0; })();
    const amts = [];
    AMOUNT.lastIndex = 0; let m;
    while ((m = AMOUNT.exec(t))) {
      const num = m[2] || m[3]; const before = t.slice(Math.max(0, m.index - 24), m.index);
      if (NOT_THIS_AMOUNT.test(before + (m[1] || ''))) continue;
      if (/\b(?:a\/c|ac|account|ref)\s*[:#]?\s*$/i.test(before)) continue;
      const v = Math.round(parseFloat(num.replace(/,/g, '')) * 100);
      if (!(v > 0)) continue;
      amts.push({ v, at: m.index, labelled: /\bamount\s*[:.]?\s*$/i.test(before) || /পরিমাণ\s*[:.]?\s*$/.test(before) });
    }
    if (!amts.length) return null;
    const lab = amts.find((a) => a.labelled);
    const after = amts.filter((a) => a.at >= recAt).sort((a, b) => a.at - b.at)[0];
    const before = amts.filter((a) => a.at < recAt).sort((a, b) => b.at - a.at)[0];
    const amount = (lab || (before && recAt - before.at < 40 && (!after || after.at - recAt > recAt - before.at) ? before : after) || before).v;
    if (!(amount > 0)) return null;
    // the sender: the first Bangladeshi mobile in it that is not the shop's own (Rocket: 12 digits, the first 11)
    const own = new Set((ownNumbers || []).map(mobileOf).filter(Boolean));
    let sender = '';
    const re = /(?<![\d])(?:\+?88)?(01[3-9]\d{8})(\d?)(?!\d)/g;
    let p;
    while ((p = re.exec(t.replace(/(\d)[\s-](?=\d)/g, '$1')))) { if (!own.has(p[1])) { sender = p[1]; break; } }
    const tr = TRX_N.exec(raw) || TRX_N.exec(t);
    const trxId = tr ? tr[2].toUpperCase() : '';
    // when: dd/mm/yyyy hh:mm (or dd-MON-yy hh:mm[:ss] am/pm)
    let at = null;
    const d1 = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\s*,?\s*(?:at\s*)?(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i.exec(t);
    const d2 = /\b(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{2,4})\s*,?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i.exec(t);
    const mk = (d, mo, y, h, mi, ap) => {
      y = +y; if (y < 100) y += 2000; h = +h;
      if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
      if (!(mo >= 1 && mo <= 12) || !(+d >= 1 && +d <= 31) || h > 23 || +mi > 59) return null;
      const x = new Date(y, mo - 1, +d, h, +mi).getTime(); return Number.isFinite(x) ? x : null;
    };
    if (d1) at = mk(d1[1], +d1[2], d1[3], d1[4], d1[5], d1[6]);
    else if (d2 && MON[d2[2].toLowerCase()]) at = mk(d2[1], MON[d2[2].toLowerCase()], d2[3], d2[4], d2[5], d2[6]);
    let provider = '';
    for (const pr of PROVIDERS) if (pr.name.test(raw)) { provider = pr.id; break; }
    if (!provider) for (const pr of PROVIDERS.slice().reverse()) if (pr.shape.test(raw)) { provider = pr.id; break; }
    return { provider, amount, sender, trxId, at };
  }

  return { parsePayMsg, mobileOf, RECEIVED, NOT_RECEIVED, PROVIDERS };
});
