// GENERATED from /shared/textmatch.js by scripts/sync-shared.js - edit the original.
/*
 * Finding a product by either of its names, the way a dokani types:
 *   - English or Bangla, any case, part of a word; Bangla digits = English digits
 *   - Banglish: "soyabin" finds "সয়াবিন", "chal" finds "চাল", "tel" finds "তেল"
 * bnToLatin() spells Bangla in Latin letters (a simple phonetic map), and phonetic() squeezes both sides
 * to a rough sound key (sh/s, bh/b, a/o, i/e/y, doubled letters…), so near spellings meet.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLTextMatch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
  const asciiDigits = (s) => String(s || '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

  const CONS = {
    'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng', 'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n',
    'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh', 'ণ': 'n', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n',
    'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'bh', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh',
    'স': 's', 'হ': 'h', '\u09DC': 'r', '\u09DD': 'rh', '\u09DF': 'y', 'ৎ': 't',
  };
  const VOWEL = { 'অ': 'o', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'ঋ': 'ri', 'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou' };
  const SIGN = { 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou' };
  const HASANTA = '্';

  /** Bangla -> Latin letters, roughly as people type Banglish (সয়াবিন -> soyabin, চাল -> chal). */
  function bnToLatin(text) {
    // য় ড় ঢ় come as a letter + a dot (U+09BC): one letter each here
    const s = normBn(text).replace(/\u09AF\u09BC/g, '\u09DF').replace(/\u09A1\u09BC/g, '\u09DC').replace(/\u09A2\u09BC/g, '\u09DD');
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i], nx = s[i + 1];
      if (CONS[ch]) {
        out += CONS[ch];
        // the hidden "o" after a consonant: not before a vowel sign or ্, not at a word's end
        if (nx && !SIGN[nx] && nx !== HASANTA && nx !== '\u09BC' && nx !== 'ঁ' && nx !== 'ং' && nx !== 'ঃ' && /[ঀ-৿]/.test(nx)) out += 'o';
      } else if (VOWEL[ch]) out += VOWEL[ch];
      else if (SIGN[ch]) out += SIGN[ch];
      else if (ch === 'ং') out += 'ng';
      else if (ch === 'ঃ' || ch === 'ঁ' || ch === HASANTA || ch === '‌' || ch === '‍') out += '';
      else if (/[০-৯]/.test(ch)) out += asciiDigits(ch);
      else out += ch;
    }
    return out.toLowerCase();
  }

  /** A rough sound key: what is left when spelling differences are taken out. */
  function phonetic(word) {
    return String(word || '').toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/ph/g, 'f').replace(/([kgcjtdpb])h/g, '$1').replace(/sh/g, 's').replace(/ch/g, 'c').replace(/z/g, 'j').replace(/q/g, 'k').replace(/v/g, 'b').replace(/w/g, 'o').replace(/x/g, 'ks')
      .replace(/ee|ea|ie/g, 'i').replace(/oo|ou/g, 'u')
      .replace(/[ao]/g, 'a').replace(/[iey]/g, 'i')
      .replace(/(.)\1+/g, '$1');
  }

  /**
   * One spelling for the same Bangla letters, before comparing or keeping as a key: য় / ড় / ঢ় typed as one
   * letter or as letter + dot (NFC makes both letter + dot), ৎ typed as ত্ + ZWJ, and ZWJ / ZWNJ dropped.
   */
  const normBn = (s) => String(s || '').normalize('NFC').replace(/\u09A4\u09CD\u200D/g, '\u09CE').replace(/[\u200C\u200D]/g, '');
  const norm = (s) => asciiDigits(normBn(s)).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  /** The key two names are the same by (duplicate checks): "সয়াবিন তেল" typed either way, any case/spaces. */
  const sameKey = (s) => norm(s).replace(/\s+/g, ' ');

  /** The words a product can be found by: both names as written, the Bangla one in Latin letters, and sound keys. */
  function keysOf(...names) {
    const words = new Set(), sounds = new Set();
    for (const n of names) {
      for (const w of norm(n).split(' ').filter(Boolean)) {
        words.add(w);
        const lat = /[ঀ-৿]/.test(w) ? bnToLatin(w) : w;
        if (lat !== w) words.add(lat);
        const k = phonetic(lat); if (k) sounds.add(k);
      }
    }
    return { words: [...words], sounds: [...sounds], text: names.map(norm).filter(Boolean).join(' | ') };
  }

  /** How well a query matches a product's keys: 0 = no match; higher is better. */
  function score(q, keys) {
    const qn = norm(q); if (!qn) return 0;
    if (keys.text.split(' | ').includes(qn)) return 100;
    if (keys.text.split(' | ').some((t) => t.startsWith(qn))) return 90;
    const toks = qn.split(' ');
    const has = (k) => keys.words.some((w) => w.startsWith(k)) ? 2 : keys.words.some((w) => w.includes(k)) ? 1 : 0;
    const direct = toks.map(has);
    if (direct.every((x) => x === 2)) return toks.length === 1 ? 80 : 75;
    if (direct.every((x) => x > 0)) return 65;
    // Banglish / near spellings: by sound, from the start of a word
    const snd = toks.map((k) => phonetic(/[ঀ-৿]/.test(k) ? bnToLatin(k) : k));
    if (qn.replace(/\s/g, '').length >= 3 && snd.every((k) => k.length >= 3 && keys.sounds.some((w) => w.startsWith(k) || (k.length >= 4 && near(k, w.slice(0, k.length + 1)))))) return 45;
    return 0;
  }
  function near(a, b) { // one letter off
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    return e + (a.length - i) + (b.length - j) <= 1;
  }

  /** People (Khata, pickers): name in Bangla / English / Banglish, or part of the phone number in either digits. */
  function matchPerson(q, name, phone) {
    const qn = norm(q); if (!qn) return true;
    const qd = qn.replace(/[^0-9]/g, '');
    if (qd.length >= 3 && qd.length === qn.replace(/\s/g, '').length) return String(phone || '').replace(/[^0-9]/g, '').includes(qd) || norm(name).includes(qn);
    return score(q, keysOf(name)) > 0;
  }

  return { bnToLatin, phonetic, keysOf, score, asciiDigits, norm, normBn, sameKey, matchPerson };
});
