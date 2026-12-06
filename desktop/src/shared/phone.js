// GENERATED from /shared/phone.js by scripts/sync-shared.js - edit the original.
/* Bangladesh phone numbers and SMS text helpers. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLPhone = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BN = '০১২৩৪৫৬৭৮৯';

  /** Normalise to 8801XXXXXXXXX (13 digits) or return null if not a valid BD mobile. */
  function normalizeBD(input) {
    if (!input) return null;
    let s = String(input).replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[^\d+]/g, '');
    if (s.startsWith('+')) s = s.slice(1);
    if (s.startsWith('00')) s = s.slice(2);
    if (/^01[3-9]\d{8}$/.test(s)) s = '88' + s;
    else if (/^1[3-9]\d{8}$/.test(s)) s = '880' + s;
    return /^8801[3-9]\d{8}$/.test(s) ? s : null;
  }

  /**
   * The number a shop account is known by (FaceLedger Online). Accepts 01XXXXXXXXX, 8801XXXXXXXXX and
   * +8801XXXXXXXXX, with Bangla digits, spaces or dashes; valid = 11 digits starting 01[3-9].
   * Returns the one stored form, +8801XXXXXXXXX, or null.
   */
  function accountBD(input) {
    if (input == null) return null;
    const s = String(input).replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[\s\-().]/g, '');
    const m = /^(?:\+?88)?(01[3-9]\d{8})$/.exec(s);
    return m ? '+88' + m[1] : null;
  }
  /** +8801711223344 -> 01711-223344 (always English digits). Anything else is returned as typed. */
  function displayBD(input) {
    const n = accountBD(input);
    return n ? n.slice(3, 8) + '-' + n.slice(8) : String(input || '');
  }

  /** Fill {placeholders}. Unknown placeholders are left as-is. */
  // Bangla names for the blanks in a message, so the owner can write the template in Bangla
  const BN_VARS = { 'নাম': 'name', 'বাকি': 'due', 'দোকান': 'shop', 'ফোন': 'phone', 'ভাই': 'honor', 'আপা': 'honor', 'ভাই/আপা': 'honor' };
  function fillTemplate(tpl, vars) {
    const out = String(tpl).normalize('NFC').replace(/\{([^{}\s]+)\}/g, (m, k0) => {
      const k = BN_VARS[k0.normalize('NFC')] || BN_VARS[k0] || k0;
      return vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m;
    });
    return out.replace(/ {2,}/g, ' ').replace(/ ,/g, ',').trim(); // (an empty blank leaves no double space)
  }

  /** SMS parts: GSM-7 160/153, Unicode (Bangla) 70/67 per part. */
  function smsParts(text) {
    const unicode = /[^\x00-\x7F]/.test(text);
    const len = String(text).length; // (UTF-16 units, as the phone network counts them)
    const single = unicode ? 70 : 160, multi = unicode ? 67 : 153;
    const parts = len <= single ? 1 : Math.ceil(len / multi);
    return { unicode, length: len, parts, cap: parts === 1 ? single : parts * multi };
  }

  return { normalizeBD, accountBD, displayBD, fillTemplate, smsParts };
});
