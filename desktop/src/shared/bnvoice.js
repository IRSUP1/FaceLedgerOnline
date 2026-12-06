// GENERATED from /shared/bnvoice.js by scripts/sync-shared.js - edit the original.
/*
 * What a dokani says, as numbers: "দুই কেজি চাল" -> { qty: 2, unit: 'kg', name: 'চাল' },
 * "পাঁচশো টাকা" -> { amount: 500 }. Bangla number words (১–৯৯ each have their own word), শো / হাজার /
 * লাখ, আধা / দেড় / আড়াই / সাড়ে / সোয়া / পৌনে, and digits in either script (the recogniser often writes
 * numbers as digits). The app always shows what it understood before using it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLVoice = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const W = 'এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ বিশ '
    + 'একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আঠাশ উনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ উনচল্লিশ চল্লিশ '
    + 'একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ উনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন উনষাট ষাট '
    + 'একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি উনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর উনআশি আশি '
    + 'একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টআশি উননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই';
  const norm = (s) => String(s || '').normalize('NFC').replace(/[‌‍]/g, '').replace(/ঊ/g, 'উ').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const NUM = new Map(norm(W).split(' ').map((w, i) => [w, i + 1]));
  // everyday variants
  for (const [w, n] of [['দু', 2], ['দুটো', 2], ['দুইটা', 2], ['একটা', 1], ['একটি', 1], ['তিনটা', 3], ['চারটা', 4], ['ছ', 6], ['শূন্য', 0], ['আটাশ', 28], ['ঊনিশ', 19]]) NUM.set(norm(w), n);
  const FRACT = new Map([['আধা', 0.5], ['আধ', 0.5], ['হাফ', 0.5], ['দেড়', 1.5], ['আড়াই', 2.5]].map(([w, n]) => [norm(w), n]));
  const PLUS = new Map([['সাড়ে', 0.5], ['সোয়া', 0.25], ['পৌনে', -0.25]].map(([w, n]) => [norm(w), n]));
  const UNITS = new Map([['কেজি', 'kg'], ['কিলো', 'kg'], ['কেজির', 'kg'], ['kg', 'kg'], ['গ্রাম', 'g'], ['g', 'g'], ['লিটার', 'L'], ['লিটারের', 'L'], ['মিলি', 'ml'],
    ['পিস', 'pcs'], ['টা', 'pcs'], ['টি', 'pcs'], ['খানা', 'pcs'], ['প্যাকেট', 'pack'], ['হালি', 'hali'], ['ডজন', 'dozen']].map(([w, u]) => [norm(w), u]));
  const TAKA = new Set(['টাকা', 'টাকার', 'tk', 'taka'].map(norm));

  /** One word as a number: digits, a number word, a word with টা / টি stuck on, or "পাঁচশো" (×100). */
  function wordNum(w) {
    if (/^\d+(\.\d+)?$/.test(w)) return { n: +w };
    if (NUM.has(w)) return { n: NUM.get(w) };
    if (FRACT.has(w)) return { n: FRACT.get(w) };
    const m = w.match(/^(.+?)(শো|শ|শত)$/);
    if (m) { const b = m[1] === '' ? 1 : NUM.has(m[1]) ? NUM.get(m[1]) : FRACT.has(m[1]) ? FRACT.get(m[1]) : /^\d+$/.test(m[1]) ? +m[1] : null; if (b != null) return { n: b * 100, hundred: true }; }
    const t = w.match(/^(.+?)(টা|টি|টো)$/); if (t && NUM.has(t[1])) return { n: NUM.get(t[1]), unit: 'pcs' };
    if (w === 'একশো' || w === 'শো' || w === 'শ') return { n: 100, hundred: true };
    return null;
  }

  /** Reads a number from words[i…]; returns { value, next, unit? } or null. */
  function readNumber(words, i) {
    let total = 0, cur = 0, any = false, plus = 0, unit = null;
    for (; i < words.length; i++) {
      const w = words[i];
      if (PLUS.has(w)) { plus = PLUS.get(w); continue; }
      if (w === 'হাজার') { total += (cur || 1) * 1000; cur = 0; any = true; continue; }
      if (w === 'লাখ' || w === 'লক্ষ') { total += (cur || 1) * 100000; cur = 0; any = true; continue; }
      if (w === 'শো' || w === 'শ' || w === 'শত') { cur = (cur || 1) * 100; any = true; continue; }
      const x = wordNum(w);
      if (!x) break;
      cur += x.n; any = true; if (x.unit) unit = x.unit;
    }
    if (!any) return null;
    const v = total + cur;
    return { value: plus && v ? v + plus : v, next: i, unit };
  }

  /** Words of a spoken phrase (lower-case, digits as 0-9, punctuation gone). */
  const words = (text) => norm(text).toLowerCase().replace(/[,।?!"'“”]/g, ' ').replace(/(\d)([^\d\s.])/g, '$1 $2').split(/\s+/).filter(Boolean);

  /** "পাঁচশো টাকা" / "৫০০" / "দুই হাজার পাঁচশো" -> 500 / 500 / 2500 (taka), or null */
  function amount(text) {
    const ws = words(text);
    for (let i = 0; i < ws.length; i++) { const r = readNumber(ws, i); if (r && r.value > 0) return r.value; }
    return null;
  }

  /** "দুই কেজি চাল" -> { qty: 2, unit: 'kg', name: 'চাল' }; "চাল দুই কেজি" works too; "পাঁচশো টাকা" -> { amount: 500 } */
  function parse(text) {
    const ws = words(text);
    if (!ws.length) return null;
    if (ws.some((w) => TAKA.has(w))) { const a = amount(text); if (a != null) { const rest = ws.filter((w) => !TAKA.has(w) && !readNumber([w], 0)).join(' '); return { amount: a, name: rest }; } }
    let qty = null, unit = null, nameWords = [];
    for (let i = 0; i < ws.length;) {
      const r = qty == null ? readNumber(ws, i) : null;
      if (r) { qty = r.value; unit = r.unit; i = r.next; if (i < ws.length && UNITS.has(ws[i])) { unit = UNITS.get(ws[i]); i++; } continue; }
      if (UNITS.has(ws[i]) && qty != null && !unit) { unit = UNITS.get(ws[i]); i++; continue; }
      nameWords.push(ws[i]); i++;
    }
    if (unit === 'hali') { qty = (qty || 1) * 4; unit = 'pcs'; }
    if (unit === 'dozen') { qty = (qty || 1) * 12; unit = 'pcs'; }
    return { qty: qty == null ? 1 : qty, unit, name: nameWords.join(' '), said: qty != null };
  }

  /** A spoken quantity in the product's own unit: 500 g of a kg product -> 0.5 */
  function inUnit(qty, said, productUnit) {
    const pu = String(productUnit || '').toLowerCase();
    if (said === 'g' && /^kg|কেজি/.test(pu)) return qty / 1000;
    if (said === 'kg' && /^g$|গ্রাম/.test(pu)) return qty * 1000;
    if (said === 'ml' && /^l$|^ltr|লিটার/.test(pu)) return qty / 1000;
    return qty;
  }

  return { parse, amount, inUnit, words };
});
