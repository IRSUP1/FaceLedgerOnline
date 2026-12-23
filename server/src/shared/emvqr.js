// GENERATED from /shared/emvqr.js by scripts/sync-shared.js - edit the original.
/*
 * b117: is this QR text a Bangla QR (the EMVCo merchant QR used by bKash, Nagad, Rocket and the banks)?
 *
 *   check(text) → { kind: 'bangla', name, city }          — keep it, byte for byte (tags 80/81 hold an encrypted token)
 *              | { kind: 'onetime' }                      — tag 01 = "12": a QR made for one payment, with an amount
 *              | { kind: 'notpay' }                       — a web address, Wi-Fi, a contact card, a phone link, words
 *              | { kind: 'other', why }                   — something else (a provider's own format, or a damaged read)
 *
 * Bangla QR = TLV from start to end (2-digit tag, 2-digit length, value), starts "000201", ends "6304" + the CRC
 * (CRC-16/CCITT-FALSE over the UTF-8 bytes up to and including "6304", 4 upper-case hex digits), has a merchant
 * account tag 26–51, and tag 58 = "BD" / tag 53 = "050" when present. Name from tag 59, city from tag 60.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLEmvQr = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return Uint8Array.from(Buffer.from(s, 'utf8')); // (node without TextEncoder)
  }
  /** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final xor → "XXXX". */
  function crc16(s) {
    let c = 0xffff;
    for (const b of utf8(s)) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
    return c.toString(16).toUpperCase().padStart(4, '0');
  }
  /** "TTLLvalue…" → [{ tag, value }] or null when it is not TLV from start to end. Lengths count characters. */
  function tlv(s) {
    const out = []; let i = 0;
    while (i < s.length) {
      if (i + 4 > s.length) return null;
      const tag = s.slice(i, i + 2), len = s.slice(i + 2, i + 4);
      if (!/^\d\d$/.test(tag) || !/^\d\d$/.test(len)) return null;
      const n = +len; if (i + 4 + n > s.length) return null;
      out.push({ tag, value: s.slice(i + 4, i + 4 + n) }); i += 4 + n;
    }
    return out;
  }
  /** One tag-length-value piece (for building test payloads). */
  const piece = (tag, value) => tag + String(value.length).padStart(2, '0') + value;
  /** A whole payload from its pieces, the CRC added. */
  const withCrc = (body) => body + '6304' + crc16(body + '6304');
  const title = (s) => String(s || '').trim().toLowerCase().replace(/(^|[\s.\-'])([a-z])/g, (m, a, b) => a + b.toUpperCase());

  function check(text) {
    const s = String(text == null ? '' : text);
    const t = s.trim();
    if (!t) return { kind: 'notpay' };
    if (/^(https?:\/\/|www\.)/i.test(t) || /^(WIFI:|BEGIN:VCARD|MECARD:|tel:|mailto:|sms:|smsto:|geo:|market:|upi:)/i.test(t)) return { kind: 'notpay' };
    if (/^[\p{L}\p{M}\s.,;:'"!?()&-]+$/u.test(t)) return { kind: 'notpay' }; // (plain words)
    if (!s.startsWith('000201')) return { kind: 'other', why: 'start' };
    const parts = tlv(s);
    if (!parts) return { kind: 'other', why: 'tlv' };
    const last = parts[parts.length - 1];
    if (!last || last.tag !== '63' || last.value.length !== 4) return { kind: 'other', why: 'crc' };
    if (crc16(s.slice(0, s.length - 4)) !== last.value.toUpperCase()) return { kind: 'other', why: 'crc' };
    const get = (tag) => { const x = parts.find((p) => p.tag === tag); return x ? x.value : null; };
    if (!parts.some((p) => +p.tag >= 26 && +p.tag <= 51)) return { kind: 'other', why: 'account' };
    if (get('58') != null && get('58') !== 'BD') return { kind: 'other', why: 'country' };
    if (get('53') != null && get('53') !== '050') return { kind: 'other', why: 'currency' };
    if (get('01') === '12') return { kind: 'onetime' };
    return { kind: 'bangla', name: title(get('59') || ''), city: title(get('60') || '') };
  }

  return { check, crc16, tlv, piece, withCrc, title };
});
