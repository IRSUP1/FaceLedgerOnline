// GENERATED from /shared/productscan.js by scripts/sync-shared.js - edit the original.
/*
 * "Scan product": turning what the camera read on a pack into the Add product form.
 *
 * The renderer reads the words on the pack (Tesseract, on the phone, English + Bangla) and the barcode;
 * this file is the plain-JavaScript part after that, so it can be tested on its own:
 *   readTsv(tsv)          Tesseract's word table -> lines (text, letter height, confidence, place)
 *   parsePack(lines)      -> { name, size, mrp } : brand + product line, "1 L" / "500 g", the MRP in paisa
 *   mergeReads(list)      the best answer over several pictures of the same pack
 *   guessCategory(name)   a best guess from keywords (CATEGORIES below: edit freely)
 *   productCode(value)    a barcode / QR value that is a plain product code, else ''
 * Nothing here leaves the phone.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLProductScan = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BN = '০১২৩৪৫৬৭৮৯';
  const ascii = (s) => String(s || '').replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

  /** Small built-in keyword table: category (English / Bangla) and words that point to it. */
  const CATEGORIES = [
    { en: 'Oil & ghee', bn: 'তেল ও ঘি', words: ['oil', 'তেল', 'ghee', 'ঘি', 'soybean', 'সয়াবিন', 'mustard', 'সরিষা', 'sunflower', 'palm', 'পাম', 'vanaspati', 'ডালডা', 'dalda'] },
    { en: 'Rice', bn: 'চাল', words: ['rice', 'চাল', 'চাউল', 'basmati', 'বাসমতি', 'miniket', 'মিনিকেট', 'nazirshail', 'নাজিরশাইল', 'chinigura', 'চিনিগুঁড়া', 'polao', 'পোলাও'] },
    { en: 'Flour & atta', bn: 'আটা ও ময়দা', words: ['atta', 'আটা', 'flour', 'ময়দা', 'maida', 'suji', 'সুজি', 'semolina'] },
    { en: 'Lentils', bn: 'ডাল', words: ['dal', 'daal', 'ডাল', 'lentil', 'lentils', 'masoor', 'মসুর', 'moog', 'মুগ', 'chickpea', 'বুট', 'ছোলা'] },
    { en: 'Spices', bn: 'মসলা', words: ['spice', 'spices', 'masala', 'মসলা', 'মশলা', 'turmeric', 'হলুদ', 'chili', 'chilli', 'মরিচ', 'cumin', 'জিরা', 'coriander', 'ধনিয়া', 'ধনে', 'garam', 'গরম'] },
    { en: 'Biscuits & snacks', bn: 'বিস্কুট ও নাস্তা', words: ['biscuit', 'biscuits', 'বিস্কুট', 'cookie', 'cookies', 'cracker', 'chips', 'চিপস', 'chanachur', 'চানাচুর', 'cake', 'কেক', 'noodles', 'নুডলস', 'wafer', 'chocolate', 'চকলেট'] },
    { en: 'Tea & coffee', bn: 'চা ও কফি', words: ['tea', 'চা', 'coffee', 'কফি'] },
    { en: 'Sugar & salt', bn: 'চিনি ও লবণ', words: ['sugar', 'চিনি', 'salt', 'লবণ', 'লবন'] },
    { en: 'Dairy', bn: 'দুধ ও দুগ্ধজাত', words: ['milk', 'দুধ', 'butter', 'মাখন', 'yogurt', 'yoghurt', 'দই', 'cheese', 'পনির', 'dairy'] },
    { en: 'Drinks', bn: 'পানীয়', words: ['juice', 'জুস', 'drink', 'drinks', 'water', 'পানি', 'cola', 'soda', 'lassi', 'লাচ্ছি'] },
    { en: 'Toiletries', bn: 'প্রসাধনী', words: ['soap', 'সাবান', 'shampoo', 'শ্যাম্পু', 'toothpaste', 'টুথপেস্ট', 'lotion', 'লোশন', 'cream', 'ক্রিম', 'facewash', 'hair', 'চুল', 'body'] },
    { en: 'Cleaning', bn: 'পরিষ্কারক', words: ['detergent', 'ডিটারজেন্ট', 'washing', 'dishwash', 'dish', 'bleach', 'cleaner', 'toilet', 'floor', 'vim', 'ভিম'] },
    { en: 'Baby care', bn: 'শিশুর যত্ন', words: ['diaper', 'diapers', 'ডায়াপার', 'baby', 'বেবি'] },
  ];

  // words that are on every pack but are never the product's name
  const NOT_NAME = ['mrp', 'm.r.p', 'price', 'tk', 'taka', 'net', 'wt', 'weight', 'ingredients', 'manufactured', 'mfd', 'mfg', 'exp',
    'expiry', 'best', 'before', 'batch', 'ltd', 'ltd.', 'limited', 'company', 'fortified', 'vitamin', 'www', 'http', 'bsti', 'made', 'bangladesh',
    'contents', 'marketed', 'distributed', 'নিট', 'ওজন', 'মূল্য', 'সর্বোচ্চ', 'খুচরা', 'উৎপাদন', 'মেয়াদ', 'প্রস্তুতকারক', 'লিমিটেড', 'উপাদান', 'টাকা', 'বাজারজাতকারক'];

  // "1 L", "500g", "২৫০ গ্রাম"… (ASCII units must not run on into a word: "1 Lux" is not a size)
  const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(ml|mls|ltr|ltrs|litres?|liters?|l|kgs?|gms?|grams?|gm|g|pcs|pc|pieces?|লিটার|লি\.|মিলি(?:লিটার)?|কেজি|গ্রাম|গ্রা\.|পিস|টি)(?![A-Za-z])/i;
  const UNIT = (u) => {
    const x = u.toLowerCase().replace(/\.$/, '');
    if (/^(l|ltr|ltrs|litres?|liters?|লিটার|লি)$/.test(x)) return 'L';
    if (/^(ml|mls|মিলি|মিলিলিটার)$/.test(x)) return 'ml';
    if (/^(kgs?|কেজি)$/.test(x)) return 'kg';
    if (/^(g|gm|gms|grams?|গ্রাম|গ্রা)$/.test(x)) return 'g';
    if (/^(pcs|pc|pieces?|পিস|টি)$/.test(x)) return 'pcs';
    return x;
  };
  /** The pack size, written the shop's way: "1 L", "500 g", "1 kg", "250 ml". */
  function findSize(text) {
    const m = ascii(text).match(SIZE_RE);
    if (!m) return '';
    const n = Number(m[1].replace(',', '.'));
    if (!(n > 0) || n > 100000) return '';
    return `${Number(n.toFixed(3))} ${UNIT(m[2])}`;
  }

  // "MRP Tk 185", "M.R.P. ৳185", "সর্বোচ্চ খুচরা মূল্য ৳৮৫" (the reader often sees ৳ as ট), "৳ 185", "185 টাকা"
  const LABEL = '(?:M\\.?\\s?R\\.?\\s?P\\.?|Max(?:imum)?\\.?\\s*Retail\\s*Price|Retail\\s*Price|Price|সর্বোচ্চ\\s*খুচরা\\s*মূল্য|খুচরা\\s*মূল্য|মূল্য|দাম)';
  const CUR = '(?:৳|ট|Tk\\.?|TK\\.?|Taka|টাকা|Rs\\.?)';
  const NUM = '((?:\\d{1,3}(?:,\\d{3})+|\\d{1,6})(?:\\.\\d{1,2})?)'; // 1,200 = one thousand two hundred
  const MRP_LABELLED = new RegExp(`${LABEL}[^\\d]{0,14}?${CUR}?\\s*${NUM}`, 'i');
  const MRP_CURRENCY = new RegExp(`(?:৳|Tk\\.?\\s|TK\\.?\\s|Tk\\.)\\s*${NUM}|${NUM}\\s*(?:টাকা|Taka)`, 'i');
  /** The MRP in paisa (0 = not found). */
  function findMrp(text) {
    const s = ascii(text);
    const m = s.match(MRP_LABELLED) || s.match(MRP_CURRENCY);
    if (!m) return 0;
    const v = Number(String(m[1] || m[2]).replace(/,/g, ''));
    return v >= 1 && v <= 100000 ? Math.round(v * 100) : 0;
  }

  /** Tesseract's TSV word table -> lines in reading order. */
  function readTsv(tsv) {
    const lines = new Map();
    for (const row of String(tsv || '').split('\n')) {
      const c = row.split('\t');
      if (c[0] !== '5' || c.length < 12) continue;
      const text = c.slice(11).join(' ').trim(), conf = Number(c[10]);
      if (!text || !(conf >= 0)) continue;
      const key = `${c[2]}.${c[3]}.${c[4]}`;
      const w = { text, x: +c[6], y: +c[7], w: +c[8], h: +c[9], conf };
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push(w);
    }
    const out = [];
    for (const words of lines.values()) {
      words.sort((a, b) => a.x - b.x);
      const hs = words.map((w) => w.h).sort((a, b) => a - b);
      out.push({ text: words.map((w) => w.text).join(' '), words, h: hs[Math.floor(hs.length / 2)], conf: words.reduce((s, w) => s + w.conf, 0) / words.length, y: Math.min(...words.map((w) => w.y)), x: Math.min(...words.map((w) => w.x)) });
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x);
  }

  const LETTERS = /[A-Za-zঀ-৿]/g;
  const isWordy = (w) => { const t = w.text.replace(/[^\p{L}\p{M}\d.&'-]/gu, ''); const n = (t.match(LETTERS) || []).length; return w.conf >= 50 && n >= 2 && n >= t.length * 0.6; };
  const caps = (t) => (/^[A-Z][A-Z'&-]{3,}$/.test(t) ? t[0] + t.slice(1).toLowerCase() : t); // TEER -> Teer (ACI stays ACI)
  const lineHasNotName = (text) => text.toLowerCase().split(/\s+/).some((w) => NOT_NAME.includes(w.replace(/[:.,]+$/, '')));

  /** One picture's words -> { name, size, mrp, conf }. */
  function parsePack(lines) {
    const all = lines.map((l) => l.text).join('\n');
    const size = findSize(all), mrp = findMrp(all);
    // the name: the biggest clean line (the brand), plus the next big line close to it (the product line)
    const cands = lines.map((l) => {
      if (lineHasNotName(l.text)) return null;
      const words = l.words ? l.words.filter(isWordy).filter((w) => !SIZE_RE.test(ascii(w.text))) : l.text.split(/\s+/).map((text) => ({ text, conf: l.conf, h: l.h }));
      const text = words.map((w) => w.text.replace(/^[^\p{L}\p{M}\d]+|[^\p{L}\p{M}\d.&'-]+$/gu, '')).filter(Boolean).join(' ').replace(SIZE_RE, '').trim();
      const conf = words.length ? words.reduce((s, w) => s + w.conf, 0) / words.length : l.conf;
      const n = (text.match(LETTERS) || []).length;
      if (n < 2 || (n < 3 && conf < 85)) return null; // "ll" from stripes is not a name
      return { text, h: l.h, y: l.y, conf };
    }).filter(Boolean);
    if (!cands.length) return { name: '', size, mrp, conf: 0 };
    const byH = cands.slice().sort((a, b) => b.h - a.h);
    const top = byH[0], pick = [top];
    const order = cands.slice().sort((a, b) => a.y - b.y), i = order.indexOf(top);
    for (const j of [i + 1, i - 1]) { // a neighbour line nearly as big
      const n = order[j];
      if (n && n.h >= top.h * 0.45 && pick.length < 2) pick.push(n);
    }
    pick.sort((a, b) => a.y - b.y);
    const name = pick.map((p) => p.text.split(/\s+/).map(caps).join(' ')).join(' ').replace(/\s{2,}/g, ' ').trim().slice(0, 80);
    return { name, size, mrp, conf: pick.reduce((s, p) => s + p.conf, 0) / pick.length };
  }

  /**
   * The two ways of reading one picture (dark letters / light letters on a band) -> one set of lines: where
   * both read a line at the same place, the clearer reading stays; lines only one of them saw are added.
   */
  function mergeLines(a, b) {
    const out = (a || []).slice();
    const score = (l) => l.conf * Math.min(1, ((l.text.match(LETTERS) || []).length) / 4);
    for (const l of b || []) {
      const cy = l.y + l.h / 2;
      const i = out.findIndex((o) => Math.abs(o.y + o.h / 2 - cy) < Math.max(o.h, l.h) * 0.5);
      if (i < 0) out.push(l); else if (score(l) > score(out[i])) out[i] = l;
    }
    return out.sort((x, y) => x.y - y.y || x.x - y.x);
  }

  /** Several pictures of the pack -> the answer seen most often (ties: the clearer one). */
  function mergeReads(reads) {
    const vote = (key) => {
      const m = new Map();
      for (const r of reads) {
        const v = r[key]; if (!v) continue;
        const k = typeof v === 'string' ? v.toLowerCase().replace(/\s+/g, '') : v;
        const e = m.get(k) || { v, n: 0, c: 0 }; e.n += 1; e.c += r.conf || 0; if ((r.conf || 0) > (e.best || 0)) { e.best = r.conf || 0; e.v = v; } m.set(k, e);
      }
      // seen most often; a fuller name (brand + product line) beats the brand alone when seen as often
      const score = (e) => e.n + (typeof e.v === 'string' ? 0.4 * Math.min(3, e.v.trim().split(/\s+/).length - 1) : 0);
      let best = null; for (const e of m.values()) if (!best || score(e) > score(best) || (score(e) === score(best) && e.c > best.c)) best = e;
      return best ? best.v : key === 'mrp' ? 0 : '';
    };
    return { name: vote('name'), size: vote('size'), mrp: vote('mrp') };
  }

  /** A category from words in the name ('' = no guess). lang: 'bn' gives the Bangla label. */
  function guessCategory(name, lang, table) {
    const words = String(name || '').toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
    for (const c of table || CATEGORIES) if (c.words.some((w) => words.includes(w))) return lang === 'bn' ? c.bn : c.en;
    return '';
  }

  const eanOk = (d) => { // EAN-8 / UPC-A / EAN-13 / GTIN-14 check digit
    const n = d.split('').map(Number), last = n.pop();
    let s = 0; n.reverse().forEach((x, i) => { s += x * (i % 2 === 0 ? 3 : 1); });
    return (10 - (s % 10)) % 10 === last;
  };
  /** A barcode / QR value that is a plain product code ('' for a web link, text, or a misread EAN). */
  function productCode(value) {
    const v = ascii(String(value || '').trim());
    if (!v || v.length > 40 || /\s/.test(v) || /:\/\/|^www\.|@/i.test(v)) return '';
    if (/^\d+$/.test(v)) return [8, 12, 13, 14].includes(v.length) ? (eanOk(v) ? v : '') : (v.length >= 6 ? v : '');
    return /^[A-Za-z0-9-]{4,30}$/.test(v) && /\d/.test(v) ? v : '';
  }

  return { CATEGORIES, readTsv, parsePack, mergeLines, mergeReads, findSize, findMrp, guessCategory, productCode };
});
